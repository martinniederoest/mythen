import { api, ApiError } from './api.js';

const DATA_VERSION = 1;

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
  ['components', 'vendors', 'riskFindings', 'segments', 'epics'].forEach((key) => {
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
  (parsed.applications || []).forEach((a) => {
    if (!a.businessCriticality) a.businessCriticality = 'Low';
    if (a.technicalFit === undefined) a.technicalFit = '';
    if (a.businessFit === undefined) a.businessFit = '';
    if (a.annualCost === undefined) a.annualCost = 0;
    if (a.successorApplicationId === undefined) a.successorApplicationId = null;
    if (!Array.isArray(a.vendorIds)) a.vendorIds = [];
    if (!Array.isArray(a.componentIds)) a.componentIds = [];
    if (a.segmentId === undefined) a.segmentId = null;
  });
  (parsed.projects || []).forEach((p) => {
    if (!p.strategicValue) p.strategicValue = 'Medium';
    if (!p.riskLevel) p.riskLevel = 'Medium';
  });
  parsed.version = DATA_VERSION;
  return parsed;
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

async function init() {
  const res = await api.get(api.t('data'));
  serverVersion = res.version;
  state = res.data;
  if (state.version !== DATA_VERSION || !Array.isArray(state.epics) || !Array.isArray(state.segments)) {
    state = migrate(state);
  }
  return { updatedAt: res.updatedAt, updatedBy: res.updatedBy };
}

async function flush() {
  if (saving || conflict) return;
  saving = true;
  emit('saving');
  try {
    while (dirty) {
      dirty = false;
      const res = await api.put(api.t('data'), { version: serverVersion, data: state });
      serverVersion = res.version;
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

  save();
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
  save();
}

function importData(jsonString) {
  const parsed = JSON.parse(jsonString);
  const required = ['capabilities', 'applications', 'projects', 'zielbilder'];
  for (const key of required) {
    if (!Array.isArray(parsed[key])) throw new Error(`Invalid data: missing "${key}" array`);
  }
  state = migrate(parsed);
  save();
}

// Load the sample data of the "Muster AG" from the server into the current tenant (previous state stays in history).
async function loadSample() {
  if (hasUnsavedChanges()) throw new Error('Es werden noch Änderungen gespeichert, bitte kurz warten.');
  await api.post(api.t('sample'));
  await init();
}

export const store = {
  LIFECYCLE_STATUSES,
  PROJECT_STATUSES,
  CRITICALITY_LEVELS,
  COMPONENT_CATEGORIES,
  SEVERITY_LEVELS,
  RISK_STATUSES,
  STRATEGIC_VALUES,
  list,
  get,
  add,
  update,
  remove,
  addZielbildEntry,
  removeZielbildEntry,
  exportData,
  importData,
  loadSample,
  replaceAll,
  init,
  onStatus,
  retrySave,
  hasUnsavedChanges
};
