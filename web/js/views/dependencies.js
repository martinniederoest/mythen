import { store } from '../store.js';
import { el, badge, capabilityLabel } from '../helpers.js';

let selectedComponentId = null;

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Abhängigkeits-Analyse' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Auswirkungsanalyse: welche Applikationen, Capabilities und Projekte sind betroffen, wenn eine IT-Komponente ausfällt oder abgekündigt wird?' }));

  const components = store.list('components');
  if (!selectedComponentId && components.length) selectedComponentId = components[0].id;

  if (!components.length) {
    wrapper.appendChild(el('p', { class: 'hint', text: 'Keine Komponenten vorhanden – unter "Obsoleszenz-Radar" eine anlegen.' }));
    container.appendChild(wrapper);
    return;
  }

  const select = el('select', {}, components.map((c) => {
    const opt = el('option', { value: c.id, text: `${c.name} (${c.category})` });
    if (c.id === selectedComponentId) opt.selected = true;
    return opt;
  }));
  select.addEventListener('change', () => { selectedComponentId = select.value; render(container); });
  wrapper.appendChild(el('div', { class: 'form-row' }, [el('label', { text: 'IT-Komponente' }), select]));

  wrapper.appendChild(buildImpact());
  container.appendChild(wrapper);
}

function buildImpact() {
  const applications = store.list('applications');
  const capabilities = store.list('capabilities');
  const projects = store.list('projects');
  const riskFindings = store.list('riskFindings');
  const epics = store.list('epics');

  const impactedApps = applications.filter((a) => (a.componentIds || []).includes(selectedComponentId));
  const impactedAppIds = impactedApps.map((a) => a.id);
  const impactedCapIds = new Set();
  impactedApps.forEach((a) => a.capabilityIds.forEach((cid) => impactedCapIds.add(cid)));
  const impactedCaps = capabilities.filter((c) => impactedCapIds.has(c.id));
  const impactedProjects = projects.filter((p) => p.applicationIds.some((aid) => impactedAppIds.includes(aid)) || p.capabilityIds.some((cid) => impactedCapIds.has(cid)));
  const impactedProjectIds = impactedProjects.map((p) => p.id);
  const impactedEpics = epics.filter((e) =>
    e.applicationIds.some((aid) => impactedAppIds.includes(aid)) ||
    e.capabilityIds.some((cid) => impactedCapIds.has(cid)) ||
    e.projectIds.some((pid) => impactedProjectIds.includes(pid))
  );
  const relatedRisks = riskFindings.filter((r) => r.targetType === 'component' && r.targetId === selectedComponentId);

  const result = el('div', { class: 'impact-cascade' });

  result.appendChild(buildSection('Betroffene Applikationen', impactedApps.map((a) => badge(a.name, a.lifecycleStatus))));
  result.appendChild(buildSection('Betroffene Capabilities', impactedCaps.map((c) => badge(capabilityLabel(c, capabilities), 'Medium'))));
  result.appendChild(buildSection('Betroffene Projekte', impactedProjects.map((p) => badge(p.name, p.status))));
  result.appendChild(buildSection('Betroffene Epics', impactedEpics.map((e) => badge(e.name, 'Medium'))));
  result.appendChild(buildSection('Bekannte Risiken zu dieser Komponente', relatedRisks.map((r) => badge(`${r.title} (${r.severity})`, r.severity))));

  return result;
}

function buildSection(title, badges) {
  const section = el('div', { class: 'impact-section' });
  section.appendChild(el('h3', { text: title }));
  if (!badges.length) {
    section.appendChild(el('p', { class: 'hint', text: 'Keine.' }));
  } else {
    const row = el('div', { class: 'capability-badges' });
    badges.forEach((b) => row.appendChild(b));
    section.appendChild(row);
  }
  return section;
}
