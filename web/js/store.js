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

function seedData() {
  const capSysOpsPlanning = { id: uid(), name: 'System Operations Planning', parentId: null, description: 'Planning and coordination of system operations.' };
  const capShortTermForecast = { id: uid(), name: 'Short Term Forecast', parentId: null, description: 'Short-term operational forecasting.' };
  const capBizOnboard = { id: uid(), name: 'Grid Outage Management', parentId: capSysOpsPlanning.id, description: 'Managing planned and unplanned grid outages.' };
  const capFinance = { id: uid(), name: 'Finance', parentId: null, description: 'Financial management.' };
  const capBilling = { id: uid(), name: 'Billing', parentId: capFinance.id, description: 'Invoicing and billing.' };

  const capabilities = [capSysOpsPlanning, capShortTermForecast, capBizOnboard, capFinance, capBilling];

  const compOracle = { id: uid(), name: 'Oracle DB 11g', category: 'Database', eolDate: '2024-12-31', eosDate: '2025-06-30', riskNotes: 'Vendor support ended.' };
  const compDotnet = { id: uid(), name: '.NET Framework 4.8', category: 'Framework', eolDate: '2027-01-01', eosDate: '', riskNotes: '' };
  const compWin2016 = { id: uid(), name: 'Windows Server 2016', category: 'OS', eolDate: '2027-01-11', eosDate: '', riskNotes: '' };

  const components = [compOracle, compDotnet, compWin2016];

  const vendorAcme = { id: uid(), name: 'Acme Software AG', criticality: 'High', qualityRating: 3, contractEnd: '2027-12-31', annualCost: 120000 };
  const vendorCloudy = { id: uid(), name: 'Cloudy Solutions', criticality: 'Medium', qualityRating: 4, contractEnd: '2026-06-30', annualCost: 45000 };

  const vendors = [vendorAcme, vendorCloudy];

  const segSystemOps = { id: uid(), name: 'System Operations' };
  const segPlanning = { id: uid(), name: 'Operational Planning & Optimization' };
  const segMarket = { id: uid(), name: 'Market Operations' };
  const segData = { id: uid(), name: 'Data & Development' };

  const segments = [segSystemOps, segPlanning, segMarket, segData];

  const appCrm = {
    id: uid(), name: 'CRM System', description: 'Legacy CRM system.', owner: 'Sales IT',
    lifecycleStatus: 'PhaseOut', lifecycleDates: { planned: '2022-01-01', activeFrom: '2022-06-01', phaseOutFrom: '2026-01-01', retiredFrom: '2027-06-01' },
    capabilityIds: [capBizOnboard.id],
    businessCriticality: 'High', technicalFit: 2, businessFit: 4, annualCost: 180000,
    successorApplicationId: null, vendorIds: [vendorAcme.id], componentIds: [compOracle.id, compDotnet.id],
    segmentId: segMarket.id
  };
  const appCrmNext = {
    id: uid(), name: 'CRM Next', description: 'Replacement CRM platform.', owner: 'Sales IT',
    lifecycleStatus: 'Plan', lifecycleDates: { planned: '2026-01-01', activeFrom: '2026-09-01', phaseOutFrom: '', retiredFrom: '' },
    capabilityIds: [capBizOnboard.id],
    businessCriticality: 'High', technicalFit: 5, businessFit: 5, annualCost: 90000,
    successorApplicationId: null, vendorIds: [vendorCloudy.id], componentIds: [],
    segmentId: segMarket.id
  };
  const appBilling = {
    id: uid(), name: 'Billing Engine', description: 'Core billing system.', owner: 'Finance IT',
    lifecycleStatus: 'Active', lifecycleDates: { planned: '2019-01-01', activeFrom: '2019-06-01', phaseOutFrom: '', retiredFrom: '' },
    capabilityIds: [capBilling.id],
    businessCriticality: 'Critical', technicalFit: 4, businessFit: 4, annualCost: 65000,
    successorApplicationId: null, vendorIds: [], componentIds: [compWin2016.id],
    segmentId: segSystemOps.id
  };

  appCrm.successorApplicationId = appCrmNext.id;

  const applications = [appCrm, appCrmNext, appBilling];

  const projects = [
    {
      id: uid(), name: 'CRM Replacement Program', description: 'Migrate from CRM System to CRM Next.',
      status: 'Active', startDate: '2026-01-01', endDate: '2027-06-30',
      capabilityIds: [capBizOnboard.id], applicationIds: [appCrm.id, appCrmNext.id],
      strategicValue: 'High', riskLevel: 'Medium'
    }
  ];

  const zielbilder = [
    {
      id: uid(),
      name: 'Zielbild 2027',
      targetDate: '2027-12-31',
      entries: [
        { id: uid(), capabilityId: capBizOnboard.id, applicationId: appCrmNext.id, note: '' },
        { id: uid(), capabilityId: capBilling.id, applicationId: appBilling.id, note: 'Stays unchanged' }
      ]
    }
  ];

  const riskFindings = [
    { id: uid(), title: 'Oracle DB 11g unsupported', severity: 'High', description: 'No vendor patches since EoS.', targetType: 'component', targetId: compOracle.id, status: 'Open' }
  ];

  const epics = [
    {
      id: uid(), name: 'CRM Modernization', description: 'Cross-cutting initiative to modernize customer-facing systems.',
      startDate: '2026-01-01', endDate: '2027-06-30',
      capabilityIds: [capBizOnboard.id],
      applicationIds: [appCrm.id, appCrmNext.id],
      projectIds: [projects[0].id]
    }
  ];

  return { version: DATA_VERSION, capabilities, applications, projects, zielbilder, components, vendors, riskFindings, segments, epics };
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
  const res = await api.get('data');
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
      const res = await api.put('data', { version: serverVersion, data: state });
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

function resetToSeed() {
  state = seedData();
  save();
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
  resetToSeed,
  replaceAll,
  init,
  onStatus,
  retrySave,
  hasUnsavedChanges
};
