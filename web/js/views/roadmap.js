import { store } from '../store.js';
import { el, sortedCapabilities, capabilityLabel, buildTimelineChart, scrollTimelineToday } from '../helpers.js';
import { projectPhaseSegments } from './projects.js';

function successorLabel(app) {
  if (!app.successorApplicationId) return null;
  const successor = store.get('applications', app.successorApplicationId);
  return successor ? ` → ${successor.name}` : null;
}

let capabilityFilter = '';

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Roadmap' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Applikations-Lifecycle und Projekt-Laufzeiten auf einer gemeinsamen Zeitachse.' }));

  const capabilities = sortedCapabilities(store.list('capabilities'));
  const filterSelect = el('select', {}, [
    el('option', { value: '', text: 'Alle Capabilities' }),
    ...capabilities.map((c) => {
      const opt = el('option', { value: c.id, text: capabilityLabel(c, capabilities) });
      if (c.id === capabilityFilter) opt.selected = true;
      return opt;
    })
  ]);
  filterSelect.addEventListener('change', () => { capabilityFilter = filterSelect.value; render(container); });
  wrapper.appendChild(el('div', { class: 'form-row' }, [el('label', { text: 'Filter nach Capability' }), filterSelect]));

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
  let applications = store.list('applications');
  let projects = store.list('projects');

  if (capabilityFilter) {
    applications = applications.filter((a) => a.capabilityIds.includes(capabilityFilter));
    projects = projects.filter((p) => p.capabilityIds.includes(capabilityFilter));
  }

  const items = [];

  applications.forEach((a) => {
    const dates = Object.values(a.lifecycleDates).filter(Boolean).map((d) => new Date(d));
    if (!dates.length) return;
    const start = new Date(Math.min(...dates));
    const end = new Date(Math.max(...dates));
    items.push({
      kind: 'bar',
      label: a.name + (successorLabel(a) || ''),
      start,
      end,
      statusClass: `status-${a.lifecycleStatus.toLowerCase()}`,
      tooltip: `${a.name}: ${start.toISOString().slice(0, 10)} – ${end.toISOString().slice(0, 10)}`
    });
  });

  projects.forEach((p) => {
    // mit erfassten Phasen: Konzept, Beschaffung, Realisierung als Abschnitte
    const phases = projectPhaseSegments(p);
    if (phases.length) {
      items.push({ kind: 'bar', label: p.name, segments: phases, start: phases[0].start, end: phases[phases.length - 1].end });
      return;
    }
    if (!p.startDate || !p.endDate) return;
    const start = new Date(p.startDate);
    const end = new Date(p.endDate);
    items.push({
      kind: 'bar',
      label: p.name,
      start,
      end,
      statusClass: `status-${p.status.toLowerCase()}`,
      tooltip: `${p.name}: ${start.toISOString().slice(0, 10)} – ${end.toISOString().slice(0, 10)}`
    });
  });

  return buildTimelineChart(items);
}
