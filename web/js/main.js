import { store } from './store.js';
import { api, ApiError } from './api.js';
import { notify } from './notify.js';
import { renderLogin, renderPasswordForm } from './views/account.js';
import { createExcelView } from './views/excel.js';
import { createUsersView, createHistoryView } from './views/users.js';
import { createTenantsView, createAccountsView, renderSystemAudit } from './views/system.js';
import { router } from './router.js';
import { render as renderCapabilityMap } from './views/capabilityMap.js';
import { render as renderApplications } from './views/applications.js';
import { render as renderCapabilities } from './views/capabilities.js';
import { render as renderProjects } from './views/projects.js';
import { render as renderRoadmap } from './views/roadmap.js';
import { renderCapabilityRoadmap } from './views/capabilityRoadmap.js';
import { render as renderZielbild } from './views/zielbild.js';
import { render as renderTimeMatrix } from './views/timeMatrix.js';
import { render as renderCriticality } from './views/criticality.js';
import { render as renderRedundancy } from './views/redundancy.js';
import { render as renderComponents } from './views/components.js';
import { render as renderRisks } from './views/risks.js';
import { render as renderDependencies } from './views/dependencies.js';
import { render as renderAlignment } from './views/alignment.js';
import { render as renderCosts } from './views/costs.js';
import { render as renderVendors } from './views/vendors.js';
import { render as renderSegments } from './views/segments.js';
import { render as renderManagementOverview } from './views/managementOverview.js';
import { render as renderEpics } from './views/epics.js';
import { createProcessMapView, createProcessMatrixView } from './views/processes.js';
import { FACT_SHEETS } from './schema.js';
import { createFactSheetView, renderInventory, renderItem } from './views/factsheet.js';
import {
  renderDashboard, renderInterfaceMap, renderPortfolio, renderUsageMatrix, renderStrategy
} from './views/reports.js';
import { renderImpact, renderDataQuality, renderContracts, renderRegulatory } from './views/insights.js';
import { createScenariosView, scenarioBanner } from './views/scenarios.js';

function sheetView(collection) {
  return createFactSheetView(FACT_SHEETS.find((f) => f.collection === collection));
}

function registerRoutes(user, tenant) {
  router.register('/dashboard', renderDashboard, 'Dashboard', 'Management');
  router.register('/management-roadmap', renderManagementOverview, 'Management-Roadmap', 'Management');
  router.register('/inventory', renderInventory, 'Inventar & Suche', 'Management', { prefix: true });
  router.register('/item', renderItem, 'Steckbrief', 'Management', { prefix: true, hidden: true });

  router.register('/', renderCapabilityMap, 'Capability Map', 'Kern');
  router.register('/applications', renderApplications, 'Applications', 'Kern');
  router.register('/capabilities', renderCapabilities, 'Business Capabilities', 'Kern');
  router.register('/domains', sheetView('domains'), 'Domains', 'Kern');
  router.register('/segments', renderSegments, 'Segmente', 'Kern');
  router.register('/projects', renderProjects, 'Projects', 'Kern');
  router.register('/epics', renderEpics, 'Epics', 'Kern');
  router.register('/roadmap', renderRoadmap, 'Roadmap', 'Kern');
  router.register('/capability-roadmap', renderCapabilityRoadmap, 'Capability-Roadmap', 'Kern');
  router.register('/zielbild', renderZielbild, 'Zielbild', 'Kern');
  router.register('/decisions', sheetView('decisions'), 'Architekturentscheide (ADR)', 'Kern');
  router.register('/scenarios', createScenariosView(tenant), 'Szenarien', 'Kern');

  router.register('/objectives', sheetView('objectives'), 'Strategische Ziele', 'Strategie & Geschäft');
  router.register('/strategy', renderStrategy, 'Strategie-Übersicht', 'Strategie & Geschäft');
  router.register('/processes', sheetView('processes'), 'Prozesse & Wertströme', 'Strategie & Geschäft');
  router.register('/process-map', createProcessMapView(tenant.role), 'Prozesslandkarte', 'Strategie & Geschäft');
  router.register('/process-matrix', createProcessMatrixView(tenant.role), 'Prozess-Capability-Matrix', 'Strategie & Geschäft');
  router.register('/organizations', sheetView('organizations'), 'Organisationen', 'Strategie & Geschäft');
  router.register('/usage-matrix', renderUsageMatrix, 'Nutzungs-Matrix', 'Strategie & Geschäft');

  router.register('/time-matrix', renderTimeMatrix, 'TIME Matrix', 'Portfolio (APM)');
  router.register('/criticality', renderCriticality, 'Geschäftskritikalität', 'Portfolio (APM)');
  router.register('/redundancy', renderRedundancy, 'Redundanz-Analyse', 'Portfolio (APM)');
  router.register('/portfolio', renderPortfolio, 'Portfolio-Bubble-Chart', 'Portfolio (APM)');
  router.register('/platforms', sheetView('platforms'), 'Plattformen', 'Portfolio (APM)');

  router.register('/interfaces', sheetView('interfaces'), 'Schnittstellen', 'Integration & Daten');
  router.register('/interface-map', renderInterfaceMap, 'Schnittstellen-Landkarte', 'Integration & Daten');
  router.register('/data-objects', sheetView('dataObjects'), 'Datenobjekte', 'Integration & Daten');

  router.register('/obsolescence', renderComponents, 'Obsoleszenz-Radar', 'Technologie & Risiko (TRM)');
  router.register('/risks', renderRisks, 'Sicherheit & Risiken', 'Technologie & Risiko (TRM)');
  router.register('/dependencies', renderDependencies, 'Abhängigkeits-Analyse', 'Technologie & Risiko (TRM)');
  router.register('/impact', renderImpact, 'Impact-Analyse', 'Technologie & Risiko (TRM)');
  router.register('/regulatory', renderRegulatory, 'Regulatorik Energie', 'Technologie & Risiko (TRM)');
  router.register('/ai-systems', sheetView('aiSystems'), 'KI-Register', 'Technologie & Risiko (TRM)');
  router.register('/tech-categories', sheetView('techCategories'), 'Technologie-Kategorien', 'Technologie & Risiko (TRM)');

  router.register('/alignment', renderAlignment, 'Strategische Ausrichtung', 'Projekte (PPM)');

  router.register('/costs', renderCosts, 'Kostenübersicht', 'Kosten');
  router.register('/contracts', renderContracts, 'Verträge & Fristen', 'Kosten');

  router.register('/vendors', renderVendors, 'Vendor Management', 'Vendoren');

  if (tenant) router.register('/excel', createExcelView(tenant.role), 'Excel Import/Export', 'Daten');
  router.register('/data-quality', renderDataQuality, 'Datenqualität & Aktualität', 'Daten');
  router.register('/password', (c) => renderPasswordForm(c, { onDone: () => notify('Passwort geändert.', 'success') }), 'Passwort ändern', 'Konto');
  if (tenant && tenant.role === 'admin') {
    router.register('/users', createUsersView(user, tenant.name), 'Benutzer', 'Administration');
    router.register('/history', createHistoryView(store), 'Verlauf & Protokoll', 'Administration');
  }
  if (user.isSuperadmin) {
    router.register('/tenants', createTenantsView(() => {}), 'Mandanten', 'System');
    router.register('/accounts', createAccountsView(user), 'Alle Konten & Zugriff', 'System');
    router.register('/system-audit', renderSystemAudit, 'Systemprotokoll', 'System');
  }
}

const ROLE_LABELS = { admin: 'Admin', editor: 'Bearbeiter', viewer: 'Leser' };
const authHost = document.getElementById('auth');
const layout = document.getElementById('layout');

function showAuth(render) {
  layout.hidden = true;
  authHost.hidden = false;
  authHost.innerHTML = '';
  render(authHost);
}

async function boot() {
  let user;
  try {
    user = await api.get('me');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      showAuth((c) => renderLogin(c, () => location.reload()));
      return;
    }
    showAuth((c) => { c.textContent = `Server nicht erreichbar: ${err.message}`; });
    return;
  }
  if (user.mustChangePassword) {
    showAuth((c) => renderPasswordForm(c, { forced: true, onDone: () => location.reload() }));
    return;
  }

  const tenant = pickTenant(user.tenants);
  if (!tenant && !user.isSuperadmin) {
    showAuth((c) => { c.innerHTML = ''; c.appendChild(noTenantPage()); });
    return;
  }
  if (tenant) {
    api.setTenant(tenant.id);
    store.setUser(user.username);
    await store.init();
  }
  authHost.hidden = true;
  layout.hidden = false;
  const sc = tenant ? store.scenario() : null;
  document.body.classList.toggle('readonly', Boolean(tenant) && (tenant.role === 'viewer' || (sc && sc.status !== 'offen')));
  if (sc) router.setHeader(scenarioBanner);
  setupTenantBox(user, tenant);
  setupSidebar(user, tenant);
  if (tenant) {
    registerRoutes(user, tenant);
  } else {
    // System admin without any tenant yet: only the system pages.
    router.register('/', createTenantsView(() => location.reload()), 'Mandanten', 'System');
    router.register('/accounts', createAccountsView(user), 'Alle Konten & Zugriff', 'System');
    router.register('/system-audit', renderSystemAudit, 'Systemprotokoll', 'System');
    router.register('/password', (c) => renderPasswordForm(c, { onDone: () => notify('Passwort geändert.', 'success') }), 'Passwort ändern', 'Konto');
  }
  router.start(document.getElementById('app'), document.getElementById('nav'));
}

const TENANT_KEY = 'mythen-tenant';

function pickTenant(tenants) {
  if (!tenants.length) return null;
  const saved = Number(localStorage.getItem(TENANT_KEY));
  return tenants.find((t) => t.id === saved) || tenants[0];
}

function noTenantPage() {
  const box = document.createElement('div');
  box.className = 'auth-page';
  const inner = document.createElement('div');
  inner.className = 'entity-form auth-form';
  inner.innerHTML = '<h2>Kein Mandant</h2><p class="hint">Dein Konto ist noch keinem Mandanten zugeordnet. Bitte wende dich an einen Administrator.</p>';
  const logout = document.createElement('button');
  logout.className = 'btn keep';
  logout.textContent = 'Abmelden';
  logout.addEventListener('click', async () => { await api.post('logout').catch(() => {}); location.reload(); });
  inner.appendChild(logout);
  box.appendChild(inner);
  return box;
}

function setupTenantBox(user, tenant) {
  const box = document.getElementById('tenantBox');
  box.innerHTML = '';
  if (!tenant) return;
  if (user.tenants.length === 1) {
    const name = document.createElement('div');
    name.className = 'tenant-name';
    name.textContent = tenant.name;
    box.appendChild(name);
    return;
  }
  const label = document.createElement('label');
  label.className = 'tenant-label';
  label.textContent = 'Mandant';
  label.htmlFor = 'tenantSelect';
  const select = document.createElement('select');
  select.id = 'tenantSelect';
  user.tenants.forEach((t) => {
    const opt = document.createElement('option');
    opt.value = String(t.id);
    opt.textContent = t.name;
    select.appendChild(opt);
  });
  select.value = String(tenant.id);
  select.addEventListener('change', () => {
    if (store.hasUnsavedChanges() && !confirm('Es werden noch Änderungen gespeichert. Trotzdem wechseln?')) {
      select.value = String(tenant.id);
      return;
    }
    localStorage.setItem(TENANT_KEY, select.value);
    location.hash = '#/';
    location.reload();
  });
  box.append(label, select);
}

function setupSidebar(user, tenant) {
  const box = document.getElementById('userBox');
  box.innerHTML = '';
  const name = document.createElement('div');
  name.className = 'user-name';
  name.textContent = `${user.username} · ${user.isSuperadmin ? 'Systemadmin' : ROLE_LABELS[tenant.role]}`;
  const logout = document.createElement('button');
  logout.className = 'btn small keep';
  logout.textContent = 'Abmelden';
  logout.addEventListener('click', async () => {
    if (store.hasUnsavedChanges() && !confirm('Es werden noch Änderungen gespeichert. Trotzdem abmelden?')) return;
    await api.post('logout').catch(() => {});
    location.reload();
  });
  box.append(name, logout);

  const status = document.getElementById('saveStatus');
  let errorToast = null;
  store.onStatus((s, detail) => {
    if (s === 'saving') status.textContent = 'Speichert …';
    if (s === 'saved') {
      status.textContent = 'Gespeichert';
      if (errorToast) { errorToast.remove(); errorToast = null; }
    }
    if (s === 'error') {
      status.textContent = 'Nicht gespeichert';
      if (!errorToast) {
        errorToast = notify(`Speichern fehlgeschlagen: ${detail}`, 'error', {
          sticky: true,
          action: { label: 'Nochmals', onClick: () => { errorToast.remove(); errorToast = null; store.retrySave(); } }
        });
      }
    }
    if (s === 'conflict') {
      status.textContent = 'Konflikt';
      notify(detail, 'error', { sticky: true, action: { label: 'Neu laden', onClick: () => location.reload() } });
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (store.hasUnsavedChanges()) e.preventDefault();
  });

  if (!tenant || tenant.role === 'viewer') return;
  document.getElementById('editTools').hidden = false;
  if (store.scenario()) document.getElementById('resetBtn').hidden = true;

  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([store.exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ea-manager-data.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('importInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (!confirm('Alle Daten werden durch die JSON-Datei ersetzt. Der bisherige Stand bleibt im Verlauf. Fortfahren?')) return;
      const text = await file.text();
      store.importData(text);
      window.dispatchEvent(new Event('hashchange'));
      notify('JSON importiert.', 'success');
    } catch (err) {
      notify('Import fehlgeschlagen: ' + err.message, 'error');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('resetBtn').addEventListener('click', async () => {
    if (!confirm(`Alle Daten von "${tenant.name}" werden durch die Musterdaten ersetzt. Der bisherige Stand bleibt im Verlauf. Fortfahren?`)) return;
    try {
      await store.loadSample();
      window.dispatchEvent(new Event('hashchange'));
      notify('Musterdaten geladen.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  });
}

boot();
