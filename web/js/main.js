import { store } from './store.js';
import { api, ApiError } from './api.js';
import { notify } from './notify.js';
import { renderLogin, renderPasswordForm } from './views/account.js';
import { createExcelView } from './views/excel.js';
import { createUsersView, createHistoryView } from './views/users.js';
import { createTenantsView, createAccountsView, renderSystemAudit, renderBackups } from './views/system.js';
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
import { renderContractTimeline } from './views/contractTimeline.js';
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
  router.register('/contract-timeline', renderContractTimeline, 'Verträge & Lifecycle', 'Kern');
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
  if (!api.session.sso) router.register('/password', (c) => renderPasswordForm(c, { onDone: () => notify('Passwort geändert.', 'success') }), 'Passwort ändern', 'Konto');
  if (tenant && tenant.role === 'admin') {
    router.register('/users', createUsersView(user, tenant.name), 'Benutzer', 'Administration');
    router.register('/history', createHistoryView(store), 'Verlauf & Protokoll', 'Administration');
  }
  if (user.isSuperadmin) {
    router.register('/tenants', createTenantsView(() => {}), 'Mandanten', 'System');
    router.register('/accounts', createAccountsView(user), 'Alle Konten & Zugriff', 'System');
    router.register('/system-audit', renderSystemAudit, 'Systemprotokoll', 'System');
    router.register('/backups', renderBackups, 'Sicherungen', 'System');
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

// Testumgebung: roter Balken auf jeder Seite (MYTHEN_ENV_LABEL auf dem Server), damit man sie nie verwechselt.
async function showEnvironment() {
  try {
    const res = await fetch('healthz', { cache: 'no-store' });
    const { environment } = await res.json();
    if (!environment) return;
    const bar = document.createElement('div');
    bar.className = 'env-banner';
    bar.id = 'envBanner';
    bar.textContent = `${environment} – Änderungen hier gehen nicht ins echte Mythen`;
    document.body.prepend(bar);
    document.body.classList.add('has-env-banner');
    document.title = `[${environment}] ${document.title}`;
  } catch { /* ohne Balken weiter */ }
}

// Freigabe-Knopf im roten Balken (nur Systemadmin, nur Testumgebung): startet in GitHub den Ablauf «Freigabe»,
// der Tests und Stand prüft, merged und auf agadi.ch/mythen ausrollt.
async function addReleaseButton(envReady) {
  let st;
  try { st = await api.get('admin/release'); } catch { return; }
  await envReady;
  const bar = document.getElementById('envBanner');
  if (!bar || bar.querySelector('.release-btn, .release-note')) return;
  if (!st.available) {
    const note = document.createElement('span');
    note.className = 'release-note';
    note.textContent = ` · Freigabe nicht möglich: ${st.reason}`;
    bar.appendChild(note);
    return;
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'release-btn';
  btn.textContent = 'Auf Produktion übernehmen';
  btn.addEventListener('click', async () => {
    const short = st.commit.slice(0, 7);
    if (!confirm(`Diesen Stand (${short}) auf das echte Mythen übernehmen?\n\nGitHub prüft zuerst die Tests und ob dies der aktuelle Stand ist, übernimmt ihn dann und rollt in ca. 5 Minuten aus. Vorher wird gesichert.`)) return;
    btn.disabled = true;
    try {
      const res = await api.post('admin/release');
      const done = document.createElement('span');
      done.className = 'release-note';
      done.append(' · Freigabe gestartet – in ca. 5 Minuten live. ');
      const link = document.createElement('a');
      link.href = res.actionsUrl;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Verlauf in GitHub';
      done.appendChild(link);
      btn.replaceWith(done);
    } catch (err) {
      btn.disabled = false;
      alert(`Freigabe nicht gestartet: ${err.message}`);
    }
  });
  bar.append(' ', btn);
}

async function boot() {
  const envReady = showEnvironment();
  let user;
  try {
    user = await api.get('me');
    api.session.sso = user.authMode === 'databricks';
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

  if (user.isSuperadmin) addReleaseButton(envReady);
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
    router.register('/backups', renderBackups, 'Sicherungen', 'System');
    if (!api.session.sso) router.register('/password', (c) => renderPasswordForm(c, { onDone: () => notify('Passwort geändert.', 'success') }), 'Passwort ändern', 'Konto');
  }
  router.start(document.getElementById('app'), document.getElementById('nav'));
  if (tenant) store.startPolling();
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
  if (!api.session.sso) inner.appendChild(logout);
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

// «Ansicht aktualisieren» zeigt fremde Änderungen sofort; ohne Klick bleibt ein offenes Formular unberührt.
function refreshAction() {
  return { label: 'Ansicht aktualisieren', onClick: () => window.dispatchEvent(new Event('hashchange')) };
}

const COLL_LABELS = Object.fromEntries(FACT_SHEETS.map((f) => [f.collection, f.label]));
function conflictText(c) {
  const what = `${COLL_LABELS[c.collection] || c.collection} «${c.name}»`;
  if (c.kind === 'field') {
    const sheet = FACT_SHEETS.find((f) => f.collection === c.collection);
    const field = (sheet && sheet.fields.find((f) => f.key === c.field)) || { label: c.field };
    const show = (v) => (v === undefined || v === null || v === '' ? 'leer' : Array.isArray(v) ? `${v.length} Einträge` : String(v));
    return `${what}, ${field.label}: andere Person «${show(c.theirs)}», du «${show(c.mine)}»`;
  }
  return c.kind === 'removed_changed' ? `${what}: du hast es gelöscht, die andere Person geändert` : `${what}: die andere Person hat es gelöscht, du geändert (bleibt erhalten)`;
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
  box.append(name);
  if (!api.session.sso) box.append(logout);

  const status = document.getElementById('saveStatus');
  let errorToast = null;
  let newBuildShown = false;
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
    if (s === 'retrying') status.textContent = 'Verbindung unterbrochen – speichert gleich erneut …';
    if (s === 'offline' && !errorToast) {
      status.textContent = 'Nicht gespeichert';
      errorToast = notify('Der Server ist gerade nicht erreichbar (z. B. während eines Updates). Deine Änderungen bleiben hier und werden gespeichert, sobald er wieder da ist. Seite bitte nicht schliessen.', 'error', { sticky: true });
    }
    if (s === 'merged') {
      const { by, conflicts } = detail;
      if (!conflicts.length) {
        notify(`Zusammengeführt mit den Änderungen von ${by}.`, 'success', { action: refreshAction() });
      } else {
        const lines = conflicts.slice(0, 5).map(conflictText).join(' · ');
        notify(`${by} hat gleichzeitig dieselben Angaben geändert. Es gilt deine Eingabe; der Stand von ${by} ist im Verlauf. ${lines}${conflicts.length > 5 ? ` · und ${conflicts.length - 5} weitere` : ''}`,
          'error', { sticky: true, action: refreshAction() });
      }
    }
    if (s === 'remoteChange') notify(`${detail.by || 'Jemand'} hat Änderungen gespeichert.`, 'success', { action: refreshAction() });
    if (s === 'newBuild' && !newBuildShown) {
      newBuildShown = true;
      notify('Eine neue Version der App ist da. Bitte neu laden, sobald «Gespeichert» steht.', 'success', {
        sticky: true, action: { label: 'Jetzt neu laden', onClick: () => { if (!store.hasUnsavedChanges()) location.reload(); } }
      });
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
