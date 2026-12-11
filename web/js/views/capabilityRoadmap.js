// Capability-Roadmap: Business Capabilities auf der Zeitachse (Ausbau ab/bis, Zielreifegrad, Status),
// filterbar nach Ebene L0–L3 und nach Teilbaum. Ohne eigene Termine kann der Zeitraum aus den Projekten
// der Capability abgeleitet werden; die Projekte lassen sich als eigene Zeilen einblenden.
import { store } from '../store.js';
import { el, sortedCapabilities, buildTimelineChart, scrollTimelineToday } from '../helpers.js';
import { CAPABILITY_ROADMAP_STATUSES } from '../schema.js';

const MAX_LEVEL = 3; // L0 bis L3; tiefere Ebenen zählen zu L3
const state = { levels: new Set([0, 1, 2, 3]), root: '', fromProjects: true, showProjects: false };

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

export function renderCapabilityRoadmap(container) {
  container.innerHTML = '';
  const w = el('div', { class: 'view capability-roadmap' });
  w.appendChild(el('h2', { text: 'Capability-Roadmap' }));
  w.appendChild(el('p', { class: 'hint', text: 'Ausbau der Business Capabilities auf der Zeitachse. Zeitraum, Zielreifegrad und Status pflegst du im Steckbrief der Capability (Ausbau ab/bis, Zielreifegrad, Roadmap-Status) oder per Excel. L0 ist die oberste Ebene.' }));

  const capabilities = sortedCapabilities(store.list('capabilities'));
  const levels = levelMap(capabilities);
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
  w.appendChild(el('div', { class: 'pm-toolbar cap-rm-filter' }, [el('span', { class: 'pm-toolbar-label', text: 'Ebenen:' }), ...levelBoxes]));
  w.appendChild(el('div', { class: 'pm-toolbar' }, [
    el('span', { class: 'pm-toolbar-label', text: 'Teilbaum:' }), rootSel,
    option('fromProjects', 'Zeitraum aus Projekten, wenn keiner gepflegt'),
    option('showProjects', 'Projekte zeigen')
  ]));
  w.appendChild(el('div', { class: 'cap-rm-legend' }, [
    ...CAPABILITY_ROADMAP_STATUSES.map((s) => el('span', { class: 'cap-rm-key' }, [el('span', { class: `cap-rm-swatch ${STATUS_CLASS[s]}` }), s])),
    el('span', { class: 'cap-rm-key' }, [el('span', { class: 'cap-rm-swatch cap-rm-derived' }), 'aus Projekten abgeleitet']),
    el('span', { class: 'cap-rm-key' }, [el('span', { class: 'cap-rm-swatch cap-rm-proj' }), 'Projekt'])
  ]));

  const inTree = state.root ? subtree(capabilities, state.root) : null;
  const selected = capabilities.filter((c) => state.levels.has(Math.min(levels.get(c.id), MAX_LEVEL)) && (!inTree || inTree.has(c.id)));
  const items = [];
  const undated = [];
  selected.forEach((c) => {
    const level = levels.get(c.id);
    const linked = projects.filter((p) => (p.capabilityIds || []).includes(c.id) && validDate(p.startDate) && validDate(p.endDate));
    let start = validDate(c.plannedStart);
    let end = validDate(c.plannedEnd);
    let cls = STATUS_CLASS[c.roadmapStatus] || 'cap-rm-planned';
    let source = 'gepflegt';
    if (start && !end) end = start;
    if (end && !start) start = end;
    if (start && end && end < start) [start, end] = [end, start];
    if (!start && state.fromProjects && linked.length) {
      start = new Date(Math.min(...linked.map((p) => validDate(p.startDate).getTime())));
      end = new Date(Math.max(...linked.map((p) => validDate(p.endDate).getTime())));
      cls = 'cap-rm-derived';
      source = `aus ${linked.length} Projekt${linked.length === 1 ? '' : 'en'}`;
    }
    if (!start) { undated.push(c); return; }
    const maturity = c.maturity ? `Reife ${c.maturity}${c.targetMaturity ? ` → ${c.targetMaturity}` : ''}` : (c.targetMaturity ? `Zielreife ${c.targetMaturity}` : '');
    const sub = [`L${level}`, maturity, c.roadmapStatus || ''].filter(Boolean).join(' · ');
    items.push({
      kind: 'bar', label: c.name, sublabel: sub, start, end, statusClass: cls, indent: Math.min(level, MAX_LEVEL) * 0.9,
      rowClass: `cap-rm-row cap-rm-row-l${Math.min(level, MAX_LEVEL)}`,
      barText: c.targetMaturity ? `${c.name} → Reife ${c.targetMaturity}` : c.name,
      tooltip: `${c.name} (L${level}): ${iso(start)} – ${iso(end)} · ${source}${c.roadmapStatus ? ` · ${c.roadmapStatus}` : ''}`
    });
    if (state.showProjects) {
      linked.forEach((p) => {
        const ps = validDate(p.startDate);
        const pe = validDate(p.endDate);
        items.push({ kind: 'bar', label: `Projekt: ${p.name}`, start: ps, end: pe < ps ? ps : pe,
          statusClass: 'cap-rm-proj', indent: Math.min(level, MAX_LEVEL) * 0.9 + 1.2,
          rowClass: 'cap-rm-project', barText: p.name, tooltip: `Projekt ${p.name}: ${iso(ps)} – ${iso(pe)}${p.status ? ` · ${p.status}` : ''}` });
      });
    }
  });

  w.appendChild(el('p', { class: 'hint cap-rm-count', text: `${items.filter((i) => !i.rowClass?.includes('cap-rm-project')).length} von ${selected.length} Capabilities mit Zeitraum` }));
  const chart = items.length ? buildTimelineChart(items) : null;
  if (!chart) {
    w.appendChild(el('p', { class: 'hint', text: selected.length ? 'Für die gewählten Capabilities ist noch kein Zeitraum gepflegt.' : 'Keine Capabilities für diesen Filter.' }));
  } else {
    w.appendChild(chart.element);
    scrollTimelineToday(chart.element, chart.todayIdx);
  }
  if (undated.length) {
    w.appendChild(el('p', { class: 'hint cap-rm-undated' }, [
      'Ohne Zeitraum: ',
      ...undated.flatMap((c, i) => [i ? ', ' : '', el('a', { href: `#/item/capabilities/${c.id}`, text: c.name })])
    ]));
  }
  container.appendChild(w);
}
