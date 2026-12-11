// Capability-Roadmap: je Business Capability die zugeordneten IT-Systeme (Applikationen) mit ihren
// Lifecycle-Phasen (Plan → Aktiv → Phase-out → End of Life) auf einer Zeitachse; filterbar nach Ebene L0–L3
// und Teilbaum. Optional der geplante Ausbau der Capability selbst und ihre Projekte.
import { store } from '../store.js';
import { el, sortedCapabilities, buildTimelineChart, scrollTimelineToday } from '../helpers.js';
import { CAPABILITY_ROADMAP_STATUSES } from '../schema.js';

const MAX_LEVEL = 3; // L0 bis L3; tiefere Ebenen zählen zu L3
const state = { levels: new Set([0, 1, 2, 3]), root: '', onlyWithSystems: false, showBuildout: false, showProjects: false, includeChildren: false };

const STATUS_CLASS = { Geplant: 'cap-rm-planned', 'In Umsetzung': 'cap-rm-active', Umgesetzt: 'cap-rm-done', Zurückgestellt: 'cap-rm-hold' };

function levelMap(capabilities) {
  const byId = new Map(capabilities.map((c) => [c.id, c]));
  const out = new Map();
  capabilities.forEach((c) => {
    let depth = 0;
    let cur = c;
    const seen = new Set([c.id]);
    while (cur.parentId && byId.has(cur.parentId) && !seen.has(cur.parentId)) {
      seen.add(cur.parentId);
      cur = byId.get(cur.parentId);
      depth += 1;
    }
    out.set(c.id, depth);
  });
  return out;
}

function subtree(capabilities, rootId) {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    capabilities.forEach((c) => {
      if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) { ids.add(c.id); grew = true; }
    });
  }
  return ids;
}

function validDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const iso = (d) => d.toISOString().slice(0, 10);

const PHASES = [
  { key: 'planned', label: 'Plan', cls: 'status-plan' },
  { key: 'activeFrom', label: 'Aktiv', cls: 'status-active' },
  { key: 'phaseOutFrom', label: 'Phase-out', cls: 'status-phaseout' },
  { key: 'retiredFrom', label: 'End of Life', cls: 'status-retired' }
];
const LIFECYCLE_LABEL = { Plan: 'Plan', Active: 'Aktiv', PhaseOut: 'Phase-out', Retired: 'End of Life' };

const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);

// Lifecycle einer Applikation als Abschnitte; offene Phasen laufen bis zum Ende der Zeitachse (horizon),
// «End of Life» wird als kurzer Abschnitt von 3 Monaten gezeigt.
export function lifecycleSegments(app, horizon) {
  const dates = PHASES.map((p) => ({ ...p, date: validDate((app.lifecycleDates || {})[p.key]) })).filter((p) => p.date);
  dates.sort((a, b) => a.date - b.date);
  return dates.map((p, i) => {
    const start = monthStart(p.date);
    let end;
    if (p.key === 'retiredFrom') end = addMonths(start, 2);
    else if (dates[i + 1]) end = addMonths(monthStart(dates[i + 1].date), -1);
    else end = horizon;
    if (end < start) end = start;
    return { start, end, statusClass: p.cls, text: p.label,
      tooltip: `${app.name}: ${p.label} ab ${iso(p.date)}${dates[i + 1] ? ` bis ${iso(dates[i + 1].date)}` : ''}` };
  });
}

export function renderCapabilityRoadmap(container) {
  container.innerHTML = '';
  const w = el('div', { class: 'view capability-roadmap' });
  w.appendChild(el('h2', { text: 'Capability-Roadmap' }));
  w.appendChild(el('p', { class: 'hint', text: 'Je Business Capability die zugeordneten IT-Systeme mit ihrem Lifecycle auf der Zeitachse. Die Daten kommen aus den Lifecycle-Daten der Applikationen (Geplant, Aktiv ab, Phase-out ab, Ausser Betrieb ab) und ihrer Zuordnung zu Capabilities. L0 ist die oberste Ebene.' }));

  const capabilities = sortedCapabilities(store.list('capabilities'));
  const levels = levelMap(capabilities);
  const applications = store.list('applications');
  const projects = store.list('projects');

  // Filter
  const levelBoxes = [0, 1, 2, 3].map((l) => {
    const box = el('input', { type: 'checkbox', id: `cap-rm-l${l}`, 'data-level': String(l) });
    box.checked = state.levels.has(l);
    box.addEventListener('change', () => {
      if (box.checked) state.levels.add(l); else state.levels.delete(l);
      renderCapabilityRoadmap(container);
    });
    const count = capabilities.filter((c) => Math.min(levels.get(c.id), MAX_LEVEL) === l).length;
    return el('label', { class: 'checkbox-label', for: `cap-rm-l${l}` }, [box, ` L${l} (${count})`]);
  });
  const rootSel = el('select', { 'aria-label': 'Teilbaum wählen' }, [
    el('option', { value: '', text: 'Alle Capabilities' }),
    ...capabilities.filter((c) => levels.get(c.id) < MAX_LEVEL).map((c) => el('option', { value: c.id, text: `${'— '.repeat(levels.get(c.id))}L${levels.get(c.id)} ${c.name}` }))
  ]);
  rootSel.value = capabilities.some((c) => c.id === state.root) ? state.root : '';
  rootSel.addEventListener('change', () => { state.root = rootSel.value; renderCapabilityRoadmap(container); });
  const option = (key, label) => {
    const box = el('input', { type: 'checkbox', id: `cap-rm-${key}` });
    box.checked = state[key];
    box.addEventListener('change', () => { state[key] = box.checked; renderCapabilityRoadmap(container); });
    return el('label', { class: 'checkbox-label', for: `cap-rm-${key}` }, [box, ` ${label}`]);
  };
  w.appendChild(el('div', { class: 'pm-toolbar cap-rm-filter' }, [el('span', { class: 'pm-toolbar-label', text: 'Ebenen:' }), ...levelBoxes,
    el('span', { class: 'pm-toolbar-label', text: 'Teilbaum:' }), rootSel]));
  w.appendChild(el('div', { class: 'pm-toolbar' }, [
    option('includeChildren', 'Systeme der Unter-Capabilities einrechnen'),
    option('onlyWithSystems', 'Nur Capabilities mit Systemen'),
    option('showBuildout', 'Ausbau der Capability zeigen'),
    option('showProjects', 'Projekte zeigen')
  ]));
  w.appendChild(el('div', { class: 'cap-rm-legend' }, [
    ...PHASES.map((p) => el('span', { class: 'cap-rm-key' }, [el('span', { class: `cap-rm-swatch ${p.cls}` }), p.label])),
    state.showBuildout ? el('span', { class: 'cap-rm-key' }, [el('span', { class: 'cap-rm-swatch cap-rm-active' }), 'Ausbau der Capability']) : null,
    state.showProjects ? el('span', { class: 'cap-rm-key' }, [el('span', { class: 'cap-rm-swatch cap-rm-proj' }), 'Projekt']) : null
  ]));

  // Zeitachse: alle Lifecycle-Daten, bis mindestens 2 Jahre nach heute
  const allDates = applications.flatMap((a) => Object.values(a.lifecycleDates || {}).map(validDate).filter(Boolean));
  const today = monthStart(new Date());
  const horizon = new Date(Math.max(addMonths(today, 24).getTime(), ...allDates.map((d) => addMonths(monthStart(d), 6).getTime())));

  const inTree = state.root ? subtree(capabilities, state.root) : null;
  const selected = capabilities.filter((c) => state.levels.has(Math.min(levels.get(c.id), MAX_LEVEL)) && (!inTree || inTree.has(c.id)));
  const items = [];
  let shownCaps = 0;
  let systemRows = 0;
  const without = [];
  selected.forEach((c) => {
    const level = levels.get(c.id);
    const lv = Math.min(level, MAX_LEVEL);
    const scope = state.includeChildren ? subtree(capabilities, c.id) : new Set([c.id]);
    const apps = applications.filter((a) => (a.capabilityIds || []).some((id) => scope.has(id)))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    if (!apps.length && state.onlyWithSystems) return;
    shownCaps += 1;
    if (!apps.length) without.push(c);
    const maturity = c.maturity ? `Reife ${c.maturity}${c.targetMaturity ? ` → ${c.targetMaturity}` : ''}` : '';
    const sub = [`L${level}`, `${apps.length} System${apps.length === 1 ? '' : 'e'}`, maturity].filter(Boolean).join(' · ');
    let start = validDate(c.plannedStart);
    let end = validDate(c.plannedEnd) || start;
    if (start && end && end < start) [start, end] = [end, start];
    if (state.showBuildout && start) {
      items.push({ kind: 'bar', label: c.name, sublabel: sub, start, end, statusClass: STATUS_CLASS[c.roadmapStatus] || 'cap-rm-planned',
        indent: lv * 0.9, rowClass: `cap-rm-row cap-rm-cap cap-rm-row-l${lv}`, barText: `Ausbau${c.targetMaturity ? ` → Reife ${c.targetMaturity}` : ''}`,
        tooltip: `${c.name}: Ausbau ${iso(start)} – ${iso(end)}${c.roadmapStatus ? ` · ${c.roadmapStatus}` : ''}` });
    } else {
      items.push({ kind: 'header', label: c.name, sublabel: sub, indent: lv * 0.9, rowClass: `cap-rm-cap cap-rm-row-l${lv}` });
    }
    apps.forEach((a) => {
      const segments = lifecycleSegments(a, horizon);
      const status = LIFECYCLE_LABEL[a.lifecycleStatus] || a.lifecycleStatus || '';
      if (!segments.length) {
        items.push({ kind: 'header', label: `${a.name} (ohne Lifecycle-Daten)`, indent: lv * 0.9 + 1.2, rowClass: 'cap-rm-system cap-rm-nodates' });
        return;
      }
      systemRows += 1;
      items.push({ kind: 'bar', label: a.name, sublabel: status ? `Status: ${status}` : '', segments,
        start: segments[0].start, end: segments[segments.length - 1].end, indent: lv * 0.9 + 1.2, rowClass: 'cap-rm-system' });
    });
    if (state.showProjects) {
      projects.filter((p) => (p.capabilityIds || []).some((id) => scope.has(id)) && validDate(p.startDate) && validDate(p.endDate)).forEach((p) => {
        const ps = validDate(p.startDate);
        const pe = validDate(p.endDate);
        items.push({ kind: 'bar', label: `Projekt: ${p.name}`, start: ps, end: pe < ps ? ps : pe, statusClass: 'cap-rm-proj',
          indent: lv * 0.9 + 1.2, rowClass: 'cap-rm-project', barText: p.name,
          tooltip: `Projekt ${p.name}: ${iso(ps)} – ${iso(pe)}${p.status ? ` · ${p.status}` : ''}` });
      });
    }
  });

  w.appendChild(el('p', { class: 'hint cap-rm-count', text: `${shownCaps} Capabilities, ${systemRows} Systemzeilen mit Lifecycle` }));
  // die Zeitachse soll bis zum Horizont reichen, auch wenn nur Kopfzeilen da sind
  const chart = items.length
    ? buildTimelineChart([...items, { kind: 'bar', label: '', start: today, end: horizon, statusClass: 'cap-rm-axis', rowClass: 'cap-rm-axis-row', barText: '' }])
    : null;
  if (!chart) {
    w.appendChild(el('p', { class: 'hint', text: 'Keine Capabilities für diesen Filter.' }));
  } else {
    w.appendChild(chart.element);
    scrollTimelineToday(chart.element, chart.todayIdx);
  }
  if (without.length) {
    w.appendChild(el('p', { class: 'hint cap-rm-undated' }, [
      'Ohne zugeordnetes System: ',
      ...without.flatMap((c, i) => [i ? ', ' : '', el('a', { href: `#/item/capabilities/${c.id}`, text: c.name })])
    ]));
  }
  container.appendChild(w);
}
