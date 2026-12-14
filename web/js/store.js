import { api, ApiError } from './api.js';
import { mergeLocal } from './merge.js';
import { FACT_SHEETS, getValue, setValue, DEFAULT_DOMAINS, SEGMENT_DOMAIN, setRequiredFields, PHASE_KEYS } from './schema.js';

const DATA_VERSION = 5;

const LIFECYCLE_STATUSES = ['Plan', 'Active', 'PhaseOut', 'Retired'];
const PROJECT_STATUSES = ['Planned', 'Active', 'Done'];
const CRITICALITY_LEVELS = ['Low', 'Medium', 'High', 'Critical'];
const COMPONENT_CATEGORIES = ['Database', 'Framework', 'OS', 'Middleware', 'Language', 'Infrastructure'];
const SEVERITY_LEVELS = ['Low', 'Medium', 'High', 'Critical'];
const RISK_STATUSES = ['Open', 'Mitigated', 'Accepted'];
const STRATEGIC_VALUES = ['Low', 'Medium', 'High'];

function uid() {
  return crypto.randomUUID();
}

const DEFAULT_SEGMENT_NAMES = ['System Operations', 'Operational Planning & Optimization', 'Market Operations', 'Data & Development'];

function migrate(parsed) {
  FACT_SHEETS.map((f) => f.collection).forEach((key) => {
    if (!Array.isArray(parsed[key])) parsed[key] = [];
  });
  parsed.epics.forEach((epic) => {
    if (!Array.isArray(epic.capabilityIds)) epic.capabilityIds = [];
    if (!Array.isArray(epic.applicationIds)) epic.applicationIds = [];
    if (!Array.isArray(epic.projectIds)) epic.projectIds = [];
    if (epic.startDate === undefined) epic.startDate = '';
    if (epic.endDate === undefined) epic.endDate = '';
  });
  if (!parsed.segments.length) {
    parsed.segments = DEFAULT_SEGMENT_NAMES.map((name) => ({ id: uid(), name }));
  }
  // Datenversion 3: Domains über den Segmenten. Bestehende Daten bekommen die Standard-Domains, bekannte
  // Segmente werden zugeordnet.
  if ((parsed.version || 1) < 3 && !parsed.domains.length) {
    parsed.domains = DEFAULT_DOMAINS.map((d) => ({ id: uid(), ...d }));
    parsed.segments.forEach((seg) => {
      const domain = parsed.domains.find((d) => d.name === SEGMENT_DOMAIN[seg.name]);
      if (seg.domainId === undefined || seg.domainId === null) seg.domainId = domain ? domain.id : null;
    });
  }
  parsed.segments.forEach((seg) => { if (seg.domainId === undefined) seg.domainId = null; });
  (parsed.applications || []).forEach((a) => {
    if (!a.businessCriticality) a.businessCriticality = 'Low';
    if (a.technicalFit === undefined) a.technicalFit = '';
    if (a.businessFit === undefined) a.businessFit = '';
    if (a.annualCost === undefined) a.annualCost = 0;
    if (a.successorApplicationId === undefined) a.successorApplicationId = null;
    if (!Array.isArray(a.vendorIds)) a.vendorIds = [];
    if (!Array.isArray(a.componentIds)) a.componentIds = [];
    if (a.segmentId === undefined) a.segmentId = null;
    // Datenversion 5: Start Beschaffung Nachfolgelösung (bestehende Werte bleiben)
    if (a.procurementStart === undefined) a.procurementStart = '';
  });
  (parsed.projects || []).forEach((p) => {
    if (!p.strategicValue) p.strategicValue = 'Medium';
    if (!p.riskLevel) p.riskLevel = 'Medium';
    // Datenversion 5: Konzept-, Beschaffungs- und Realisierungsphase je mit Von/Bis
    const ph = p.phaseDates && typeof p.phaseDates === 'object' ? p.phaseDates : {};
    p.phaseDates = Object.fromEntries(PHASE_KEYS.map((k) => [k, ph[k] || '']));
  });
  parsed.version = DATA_VERSION;
  return parsed;
}

function needsMigration(data) {
  return data.version !== DATA_VERSION || FACT_SHEETS.some((f) => !Array.isArray(data[f.collection]));
}

// ---- Persistence: the shared dataset lives on the server (GET/PUT api/data). Changes are kept in memory at once
// and sent in the background; saves run one after another so the version check stays correct.
let state = null;
let serverVersion = null;
let saving = false;
let dirty = false;
let conflict = false;
const listeners = new Set();

function emit(status, detail) {
  listeners.forEach((fn) => fn(status, detail));
}

function onStatus(fn) {
  listeners.add(fn);
}

// Szenario-Modus: Statt des Ist bearbeitet die ganze App eine Kopie (Szenario). Gewählt pro Browser-Tab.
let scenarioInfo = null;
const scenarioKey = () => `mythen-scenario-${api.tenant()}`;

function dataPath() {
  return api.t(scenarioInfo ? `scenarios/${scenarioInfo.id}/data` : 'data');
}

function scenario() {
  return scenarioInfo;
}

function setScenario(id) {
  if (id) sessionStorage.setItem(scenarioKey(), String(id));
  else sessionStorage.removeItem(scenarioKey());
}

async function init() {
  const wanted = Number(sessionStorage.getItem(scenarioKey())) || null;
  scenarioInfo = wanted ? { id: wanted } : null;
  let res;
  try {
    res = await api.get(dataPath());
  } catch (err) {
    if (!scenarioInfo || !(err instanceof ApiError) || err.status !== 404) throw err;
    setScenario(null);
    scenarioInfo = null;
    res = await api.get(dataPath());
  }
  if (scenarioInfo) scenarioInfo = res.scenario;
  serverVersion = res.version;
  state = res.data;
  if (needsMigration(state)) {
    state = migrate(state);
  }
  applySettings();
  return { updatedAt: res.updatedAt, updatedBy: res.updatedBy };
}

// Fehler, bei denen sich ein neuer Versuch lohnt: Server startet gerade neu (Update), Netz kurz weg.
function isTransient(err) {
  return !(err instanceof ApiError) || [0, 502, 503, 504].includes(err.status);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let retryDelay = 0;

async function flush() {
  if (saving || conflict) return;
  saving = true;
  emit('saving');
  let since = 0;
  try {
    while (dirty) {
      dirty = false;
      const sent = JSON.stringify(state);
      let res;
      try {
        res = await api.put(dataPath(), { version: serverVersion, data: state });
        retryDelay = 0;
      } catch (err) {
        dirty = true;
        if (!isTransient(err)) throw err;
        // Speichern wird wiederholt (2 s, 4 s … höchstens 30 s); erst nach einer Minute als Fehler melden.
        since = since || Date.now();
        retryDelay = Math.min(retryDelay ? retryDelay * 2 : 2000, 30000);
        emit(Date.now() - since > 60000 ? 'offline' : 'retrying', err.message);
        await sleep(retryDelay);
        continue;
      }
      serverVersion = res.version;
      if (res.merged) {
        // Jemand anderes hatte inzwischen gespeichert: Der Server hat beides zusammengeführt.
        const local = JSON.stringify(state);
        state = local === sent ? res.data : mergeLocal(JSON.parse(sent), state, res.data);
        if (local !== sent) dirty = true;
        applySettings();
        emit('merged', { by: res.mergedWith, conflicts: res.conflicts || [] });
      }
    }
    emit('saved');
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      conflict = true;
      emit('conflict', err.message);
    } else {
      dirty = true;
      emit('error', err.message);
    }
  } finally {
    saving = false;
  }
}

// Offene Browser fragen alle 30 s nach, ob jemand gespeichert hat oder eine neue App-Version läuft.
let build = null;
let pollTimer = null;

async function poll() {
  let st;
  try { st = await api.get(api.t('data/state')); } catch { return; }
  if (build === null) build = st.build;
  else if (st.build !== build) emit('newBuild', st.build);
  if (scenarioInfo || dirty || saving || conflict || st.version <= serverVersion) return;
  try {
    const res = await api.get(api.t('data'));
    if (dirty || saving || res.version <= serverVersion) return;
    state = needsMigration(res.data) ? migrate(res.data) : res.data;
    serverVersion = res.version;
    applySettings();
    emit('remoteChange', { by: res.updatedBy });
  } catch { /* nächster Versuch in 30 s */ }
}

function startPolling(intervalMs = 30000) {
  if (pollTimer) return;
  poll();
  pollTimer = setInterval(poll, intervalMs);
}

function save() {
  dirty = true;
  flush();
}

function retrySave() {
  if (dirty) flush();
}

function hasUnsavedChanges() {
  return dirty || saving;
}

function list(collection) {
  return state[collection];
}

function get(collection, id) {
  return state[collection].find((item) => item.id === id) || null;
}

function add(collection, item) {
  const newItem = { ...item, id: uid() };
  state[collection].push(newItem);
  save();
  return newItem;
}

function update(collection, id, patch) {
  const item = get(collection, id);
  if (!item) return null;
  Object.assign(item, patch);
  save();
  return item;
}

function remove(collection, id) {
  state[collection] = state[collection].filter((item) => item.id !== id);

  if (collection === 'capabilities') {
    state.capabilities.forEach((c) => { if (c.parentId === id) c.parentId = null; });
    state.applications.forEach((a) => { a.capabilityIds = a.capabilityIds.filter((cid) => cid !== id); });
    state.projects.forEach((p) => { p.capabilityIds = p.capabilityIds.filter((cid) => cid !== id); });
    state.zielbilder.forEach((z) => { z.entries = z.entries.filter((e) => e.capabilityId !== id); });
    state.epics.forEach((e) => { e.capabilityIds = e.capabilityIds.filter((cid) => cid !== id); });
  }
  if (collection === 'applications') {
    state.projects.forEach((p) => { p.applicationIds = p.applicationIds.filter((aid) => aid !== id); });
    state.zielbilder.forEach((z) => { z.entries = z.entries.filter((e) => e.applicationId !== id); });
    state.applications.forEach((a) => { if (a.successorApplicationId === id) a.successorApplicationId = null; });
    state.riskFindings = state.riskFindings.filter((r) => !(r.targetType === 'application' && r.targetId === id));
    state.epics.forEach((e) => { e.applicationIds = e.applicationIds.filter((aid) => aid !== id); });
  }
  if (collection === 'projects') {
    state.epics.forEach((e) => { e.projectIds = e.projectIds.filter((pid) => pid !== id); });
  }
  if (collection === 'components') {
    state.applications.forEach((a) => { a.componentIds = a.componentIds.filter((cid) => cid !== id); });
    state.riskFindings = state.riskFindings.filter((r) => !(r.targetType === 'component' && r.targetId === id));
  }
  if (collection === 'vendors') {
    state.applications.forEach((a) => { a.vendorIds = a.vendorIds.filter((vid) => vid !== id); });
  }
  if (collection === 'segments') {
    state.applications.forEach((a) => { if (a.segmentId === id) a.segmentId = null; });
  }
  // All other references (new fact sheet types and extra attributes) are cleaned up from the schema.
  FACT_SHEETS.forEach((sheet) => {
    (state[sheet.collection] || []).forEach((item) => {
      sheet.fields.forEach((f) => {
        if (f.target !== collection) return;
        const v = getValue(item, f.key);
        if (f.kind === 'ref' && v === id) setValue(item, f.key, null);
        if (f.kind === 'refs' && Array.isArray(v) && v.includes(id)) setValue(item, f.key, v.filter((x) => x !== id));
      });
    });
  });

  save();
}

let currentUser = '';

function getUser() {
  return currentUser;
}

// Datenpflege: Verantwortliche bestätigen, dass ein Objekt aktuell ist
function confirm(collection, id) {
  const item = get(collection, id);
  if (!item) return null;
  item.confirmedAt = new Date().toISOString().slice(0, 10);
  item.confirmedBy = currentUser;
  save();
  return item;
}

// Einstellungen des Mandanten im Datenstand (z. B. Pflichtfelder je Typ)
function getSettings() {
  return (state && state.settings) || {};
}

function setSettings(patch) {
  state.settings = { ...getSettings(), ...patch };
  applySettings();
  save();
}

function applySettings() {
  setRequiredFields(getSettings().requiredFields || {});
}

function setUser(name) {
  currentUser = name;
}

function addComment(collection, id, text) {
  const item = get(collection, id);
  if (!item) return null;
  if (!Array.isArray(item.comments)) item.comments = [];
  const comment = { id: uid(), author: currentUser, ts: new Date().toISOString(), text };
  item.comments.push(comment);
  save();
  return comment;
}

function removeComment(collection, id, commentId) {
  const item = get(collection, id);
  if (!item || !Array.isArray(item.comments)) return;
  item.comments = item.comments.filter((c) => c.id !== commentId);
  save();
}

function snapshot() {
  return state;
}

function addZielbildEntry(zielbildId, entry) {
  const z = get('zielbilder', zielbildId);
  if (!z) return null;
  const newEntry = { ...entry, id: uid() };
  z.entries.push(newEntry);
  save();
  return newEntry;
}

function removeZielbildEntry(zielbildId, entryId) {
  const z = get('zielbilder', zielbildId);
  if (!z) return;
  z.entries = z.entries.filter((e) => e.id !== entryId);
  save();
}

function exportData() {
  return JSON.stringify(state, null, 2);
}

function replaceAll(data) {
  state = data;
  applySettings();
  save();
}

function importData(jsonString) {
  const parsed = JSON.parse(jsonString);
  const required = ['capabilities', 'applications', 'projects', 'zielbilder'];
  for (const key of required) {
    if (!Array.isArray(parsed[key])) throw new Error(`Invalid data: missing "${key}" array`);
  }
  state = migrate(parsed);
  applySettings();
  save();
}

// Load the sample data of the "Muster AG" from the server into the current tenant (previous state stays in history).
async function loadSample() {
  if (hasUnsavedChanges()) throw new Error('Es werden noch Änderungen gespeichert, bitte kurz warten.');
  if (scenarioInfo) throw new Error('Im Szenario nicht möglich. Wechsle zuerst zurück zum Ist.');
  await api.post(api.t('sample'));
  await init();
}

function getServerVersion() {
  return serverVersion;
}

export const store = {
  serverVersion: getServerVersion,
  LIFECYCLE_STATUSES,
  PROJECT_STATUSES,
  CRITICALITY_LEVELS,
  COMPONENT_CATEGORIES,
  SEVERITY_LEVELS,
  RISK_STATUSES,
  STRATEGIC_VALUES,
  list,
  get,
  getSettings,
  setSettings,
  startPolling,
  poll,
  scenario,
  setScenario,
  add,
  update,
  remove,
  addZielbildEntry,
  removeZielbildEntry,
  exportData,
  importData,
  loadSample,
  setUser,
  getUser,
  confirm,
  addComment,
  removeComment,
  snapshot,
  replaceAll,
  init,
  onStatus,
  retrySave,
  hasUnsavedChanges
};
