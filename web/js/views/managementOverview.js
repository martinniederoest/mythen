import { store } from '../store.js';
import { el, buildTimelineChart, scrollTimelineToday, segmentColor, sortedCapabilities, capabilityLabel, segmentsByDomain, domainOfSegment } from '../helpers.js';

function successorLabel(app) {
  if (!app.successorApplicationId) return null;
  const successor = store.get('applications', app.successorApplicationId);
  return successor ? ` → ${successor.name}` : null;
}

function capabilityNames(capabilityIds, capabilities) {
  const names = capabilityIds
    .map((id) => capabilities.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) => capabilityLabel(c, capabilities).trim());
  return names.length ? `Capabilities: ${names.join(', ')}` : null;
}

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Management-Roadmap' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Applikations-Lifecycle je Segment, alle Projekte sowie Epics auf einer gemeinsamen Zeitachse, jeweils mit zugehörigen Business Capabilities. Aktualisiert sich automatisch anhand der aktuellen Daten.' }));

  const chart = buildChart();
  if (!chart) {
    wrapper.appendChild(el('p', { class: 'hint', text: 'Keine Elemente mit vollständigen Datumsangaben vorhanden.' }));
  } else {
    wrapper.appendChild(chart.element);
    scrollTimelineToday(chart.element, chart.todayIdx);
  }
  container.appendChild(wrapper);
}

function buildChart() {
  const applications = store.list('applications');
  const projects = store.list('projects');
  const segments = store.list('segments');
  const capabilities = sortedCapabilities(store.list('capabilities'));

  const items = [];

  const domains = store.list('domains');
  const segmentColumns = [...segmentsByDomain(segments, domains), { id: '__none', name: 'Ohne Segment' }];
  segmentColumns.forEach((segment) => {
    const apps = applications.filter((a) => (a.segmentId || '__none') === segment.id);
    const appItems = apps.map((a) => {
      const dates = Object.values(a.lifecycleDates).filter(Boolean).map((d) => new Date(d));
      if (!dates.length) return null;
      const start = new Date(Math.min(...dates));
      const end = new Date(Math.max(...dates));
      const capNames = capabilityNames(a.capabilityIds, capabilities);
      return {
        kind: 'bar',
        label: a.name + (successorLabel(a) || ''),
        sublabel: capNames,
        start,
        end,
        statusClass: `status-${a.lifecycleStatus.toLowerCase()}`,
        tooltip: `${a.name}: ${start.toISOString().slice(0, 10)} – ${end.toISOString().slice(0, 10)}${capNames ? ` | ${capNames}` : ''}`
      };
    }).filter(Boolean);

    if (!appItems.length) return;
    const domain = domainOfSegment(segment.id, segments, domains);
    items.push({ kind: 'header', label: domain ? `${domain.name} · ${segment.name}` : segment.name, color: segment.id === '__none' ? '#9ca3af' : segmentColor(segment.id, segments) });
    items.push(...appItems);
  });

  const projectItems = projects
    .filter((p) => p.startDate && p.endDate)
    .map((p) => {
      const start = new Date(p.startDate);
      const end = new Date(p.endDate);
      const capNames = capabilityNames(p.capabilityIds, capabilities);
      const appNames = p.applicationIds
        .map((id) => applications.find((a) => a.id === id))
        .filter(Boolean)
        .map((a) => a.name);
      const sublabelParts = [capNames, appNames.length ? `Applikationen: ${appNames.join(', ')}` : null].filter(Boolean);
      return {
        kind: 'bar',
        label: p.name,
        sublabel: sublabelParts.length ? sublabelParts.join(' | ') : null,
        start,
        end,
        statusClass: `status-${p.status.toLowerCase()}`,
        tooltip: `${p.name}: ${start.toISOString().slice(0, 10)} – ${end.toISOString().slice(0, 10)}${sublabelParts.length ? ` | ${sublabelParts.join(' | ')}` : ''}`
      };
    });

  if (projectItems.length) {
    items.push({ kind: 'header', label: 'Projekte', color: 'var(--accent)' });
    items.push(...projectItems);
  }

  const epics = store.list('epics');
  const epicItems = epics.map((epic) => {
    const linkedApps = epic.applicationIds.map((id) => applications.find((a) => a.id === id)).filter(Boolean);
    const linkedProjects = epic.projectIds.map((id) => projects.find((p) => p.id === id)).filter(Boolean);

    let start;
    let end;
    let derived = false;
    if (epic.startDate && epic.endDate) {
      start = new Date(epic.startDate);
      end = new Date(epic.endDate);
    } else {
      const dates = [];
      linkedApps.forEach((a) => Object.values(a.lifecycleDates).filter(Boolean).forEach((d) => dates.push(new Date(d))));
      linkedProjects.forEach((p) => {
        if (p.startDate) dates.push(new Date(p.startDate));
        if (p.endDate) dates.push(new Date(p.endDate));
      });
      if (!dates.length) return null;
      start = new Date(Math.min(...dates));
      end = new Date(Math.max(...dates));
      derived = true;
    }
    const capNames = capabilityNames(epic.capabilityIds, capabilities);
    const sublabelParts = [
      capNames,
      linkedApps.length ? `Applikationen: ${linkedApps.map((a) => a.name).join(', ')}` : null,
      linkedProjects.length ? `Projekte: ${linkedProjects.map((p) => p.name).join(', ')}` : null
    ].filter(Boolean);

    return {
      kind: 'bar',
      label: epic.name,
      sublabel: sublabelParts.length ? sublabelParts.join(' | ') : null,
      start,
      end,
      statusClass: 'status-epic',
      tooltip: `${epic.name}: ${start.toISOString().slice(0, 10)} – ${end.toISOString().slice(0, 10)}${sublabelParts.length ? ` | ${sublabelParts.join(' | ')}` : ''}${derived ? ' (Zeitspanne abgeleitet aus verknüpften Applikationen/Projekten)' : ''}`
    };
  }).filter(Boolean);

  if (epicItems.length) {
    items.push({ kind: 'header', label: 'Epics', color: '#4f46e5' });
    items.push(...epicItems);
  }

  return buildTimelineChart(items);
}
