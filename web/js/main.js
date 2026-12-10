import { store } from './store.js';
import { api, ApiError } from './api.js';
import { notify } from './notify.js';
import { renderLogin, renderPasswordForm } from './views/account.js';
import { createExcelView } from './views/excel.js';
import { createUsersView, createHistoryView } from './views/users.js';
import { router } from './router.js';
import { render as renderCapabilityMap } from './views/capabilityMap.js';
import { render as renderApplications } from './views/applications.js';
import { render as renderCapabilities } from './views/capabilities.js';
import { render as renderProjects } from './views/projects.js';
import { render as renderRoadmap } from './views/roadmap.js';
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

function registerRoutes(user) {
  router.register('/management-roadmap', renderManagementOverview, 'Management-Roadmap', 'Management');

  router.register('/', renderCapabilityMap, 'Capability Map', 'Kern');
  router.register('/applications', renderApplications, 'Applications', 'Kern');
  router.register('/capabilities', renderCapabilities, 'Business Capabilities', 'Kern');
  router.register('/segments', renderSegments, 'Segmente', 'Kern');
  router.register('/projects', renderProjects, 'Projects', 'Kern');
  router.register('/epics', renderEpics, 'Epics', 'Kern');
  router.register('/roadmap', renderRoadmap, 'Roadmap', 'Kern');
  router.register('/zielbild', renderZielbild, 'Zielbild', 'Kern');

  router.register('/time-matrix', renderTimeMatrix, 'TIME Matrix', 'Portfolio (APM)');
  router.register('/criticality', renderCriticality, 'Geschäftskritikalität', 'Portfolio (APM)');
  router.register('/redundancy', renderRedundancy, 'Redundanz-Analyse', 'Portfolio (APM)');

  router.register('/obsolescence', renderComponents, 'Obsoleszenz-Radar', 'Technologie & Risiko (TRM)');
  router.register('/risks', renderRisks, 'Sicherheit & Risiken', 'Technologie & Risiko (TRM)');
  router.register('/dependencies', renderDependencies, 'Abhängigkeits-Analyse', 'Technologie & Risiko (TRM)');

  router.register('/alignment', renderAlignment, 'Strategische Ausrichtung', 'Projekte (PPM)');

  router.register('/costs', renderCosts, 'Kostenübersicht', 'Kosten');

  router.register('/vendors', renderVendors, 'Vendor Management', 'Vendoren');

  router.register('/excel', createExcelView(user), 'Excel Import/Export', 'Daten');
  router.register('/password', (c) => renderPasswordForm(c, { onDone: () => notify('Passwort geändert.', 'success') }), 'Passwort ändern', 'Konto');
  if (user.role === 'admin') {
    router.register('/users', createUsersView(user), 'Benutzer', 'Administration');
    router.register('/history', createHistoryView(store), 'Verlauf & Protokoll', 'Administration');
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

  await store.init();
  authHost.hidden = true;
  layout.hidden = false;
  document.body.classList.toggle('readonly', user.role === 'viewer');
  setupSidebar(user);
  registerRoutes(user);
  router.start(document.getElementById('app'), document.getElementById('nav'));
}

function setupSidebar(user) {
  const box = document.getElementById('userBox');
  box.innerHTML = '';
  const name = document.createElement('div');
  name.className = 'user-name';
  name.textContent = `${user.username} · ${ROLE_LABELS[user.role]}`;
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

  if (user.role === 'viewer') return;
  document.getElementById('editTools').hidden = false;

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

  document.getElementById('resetBtn').addEventListener('click', () => {
    if (!confirm('Alle Daten werden durch die Demo-Daten ersetzt. Der bisherige Stand bleibt im Verlauf. Fortfahren?')) return;
    store.resetToSeed();
    window.dispatchEvent(new Event('hashchange'));
  });
}

boot();
