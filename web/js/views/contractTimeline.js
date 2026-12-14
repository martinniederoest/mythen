// Verträge & Lifecycle (Wunsch Martin 14.12.2026): je Applikation auf einer Zeitachse
//  - Lifecycle-Phasen (Plan → Aktiv → Phase-out → End of Life),
//  - Vertragslaufzeit mit Kündigungstermin und Vertragsende (eigener Vertrag oder Vertrag des Vendors),
//  - Start Beschaffung Nachfolgelösung bis zur Ablösung,
//  - optional End-of-Life der eingesetzten IT-Komponenten.
// Darunter eine Tabelle mit Hinweisen (z. B. Vertrag läuft über End of Life, Beschaffung startet zu spät).
import { store } from '../store.js';
import { el, badge, formatDate, buildTimelineChart, scrollTimelineToday, domainOfSegment } from '../helpers.js';
import { itemLink } from './factsheet.js';
import { lifecycleSegments } from './capabilityRoadmap.js';
import { noticeDeadline } from './insights.js';

const state = { segment: '', onlyDated: true, showRetired: false, showTech: true, sort: 'contract' };

const LIFECYCLE_LABEL = { Plan: 'Plan', Active: 'Aktiv', PhaseOut: 'Phase-out', Retired: 'End of Life' };
const SORTS = [
  ['contract', 'Vertragsende'], ['eol', 'End of Life'], ['procurement', 'Start Beschaffung'], ['name', 'Name']
];

function validDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const monthsBetween = (a, b) => (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());

// Vertrag der Applikation; ohne eigenes Vertragsende gilt der früheste Vertrag ihrer Vendoren
export function contractOf(app) {
  if (app.contractEnd) return { end: app.contractEnd, months: app.noticeMonths, source: 'Applikation' };
  const vendors = (app.vendorIds || []).map((id) => store.get('vendors', id)).filter((v) => v && v.contractEnd)
    .sort((a, b) => String(a.contractEnd).localeCompare(String(b.contractEnd)));
  if (!vendors.length) return null;
  return { end: vendors[0].contractEnd, months: vendors[0].noticeMonths, source: `Vendor ${vendors[0].name}`, vendor: vendors[0] };
}

// früheste End-of-Life-Angabe der IT-Komponenten einer Applikation
function techEol(app) {
  const comps = (app.componentIds || []).map((id) => store.get('components', id)).filter((c) => c && validDate(c.eolDate))
    .sort((a, b) => String(a.eolDate).localeCompare(String(b.eolDate)));
  return comps.length ? { date: comps[0].eolDate, component: comps[0] } : null;
}

export function timelineRow(app, today = new Date()) {
  const lc = app.lifecycleDates || {};
  const contract = contractOf(app);
  const deadline = contract ? noticeDeadline(contract.end, contract.months) : null;
  const successor = app.successorApplicationId ? store.get('applications', app.successorApplicationId) : null;
  const eol = lc.retiredFrom || '';
  const notes = [];
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);
  const in24 = addMonths(t, 24);
  if (contract && eol && contract.end > eol) {
    const m = monthsBetween(new Date(eol), new Date(contract.end));
    notes.push({ cls: 'Medium', text: m > 0 ? `Vertrag läuft ${m} Mt. über End of Life` : 'Vertrag endet nach End of Life' });
  }
  if (app.procurementStart && deadline && app.procurementStart > deadline) {
    notes.push({ cls: 'High', text: 'Beschaffung startet nach dem Kündigungstermin' });
  }
  if (app.procurementStart && eol && app.procurementStart > eol) {
    notes.push({ cls: 'Critical', text: 'Beschaffung startet nach End of Life' });
  }
  const endsSoon = (contract && new Date(contract.end) <= in24 && new Date(contract.end) >= t) || (eol && new Date(eol) <= in24 && new Date(eol) >= t);
  if (endsSoon && !app.procurementStart && !successor && app.lifecycleStatus !== 'Retired') {
    notes.push({ cls: 'High', text: 'Ende in 24 Mt., keine Nachfolge-Beschaffung' });
  }
  if (deadline && new Date(deadline) < t && contract && new Date(contract.end) >= t) {
    notes.push({ cls: 'Critical', text: 'Kündigungstermin verpasst' });
  }
  if ((eol || app.lifecycleStatus === 'PhaseOut') && !contract) {
    notes.push({ cls: 'Low', text: 'Vertragsende fehlt' });
  }
  return { app, contract, deadline, successor, eol, phaseOut: lc.phaseOutFrom || '', tech: techEol(app), notes };
}

function sortKey(r) {
  if (state.sort === 'eol') return r.eol || '9999';
  if (state.sort === 'procurement') return r.app.procurementStart || '9999';
  if (state.sort === 'name') return r.app.name.toLowerCase();
  return (r.contract && r.contract.end) || '9999';
}

// Zeile 2 je Applikation: Vertrag (obere Spur), Beschaffung Nachfolgelösung (untere Spur) und Termine als Marken
function contractSegments(r, horizon, chartStart) {
  const segs = [];
  const app = r.app;
  const lc = app.lifecycleDates || {};
  const end = r.contract ? validDate(r.contract.end) : null;
  if (end) {
    const begin = validDate(lc.activeFrom) || validDate(lc.planned) || chartStart;
    const s = monthStart(begin < end ? begin : end);
    segs.push({ start: s, end: monthStart(end), statusClass: 'ct-contract', text: 'Vertrag',
      tooltip: `${app.name}: Vertrag bis ${formatDate(r.contract.end)} (${r.contract.source})` });
  }
  const proc = validDate(app.procurementStart);
  if (proc) {
    const succActive = r.successor ? validDate((r.successor.lifecycleDates || {}).activeFrom) : null;
    let until = succActive || end || validDate(r.eol) || addMonths(proc, 6);
    if (until < proc) until = addMonths(proc, 1);
    segs.push({ start: monthStart(proc), end: monthStart(until), statusClass: 'ct-procurement', text: 'Beschaffung',
      tooltip: `${app.name}: Start Beschaffung Nachfolgelösung ${formatDate(app.procurementStart)}${r.successor ? ` → ${r.successor.name}` : ''}` });
  }
  const deadline = validDate(r.deadline);
  if (deadline) {
    segs.push({ start: monthStart(deadline), end: monthStart(deadline), statusClass: 'ct-mark ct-notice', text: 'K',
      tooltip: `${app.name}: kündigen bis ${formatDate(r.deadline)}` });
  }
  if (end) {
    segs.push({ start: monthStart(end), end: monthStart(end), statusClass: 'ct-mark ct-end', text: 'VE',
      tooltip: `${app.name}: Vertragsende ${formatDate(r.contract.end)} (${r.contract.source})` });
  }
  if (state.showTech && r.tech) {
    const d = monthStart(new Date(r.tech.date));
    segs.push({ start: d, end: d, statusClass: 'ct-mark ct-tech', text: 'T',
      tooltip: `${r.tech.component.name}: End-of-Life ${formatDate(r.tech.date)}` });
  }
  return segs.filter((sg) => sg.start <= horizon);
}

export function renderContractTimeline(container) {
  container.innerHTML = '';
  const w = el('div', { class: 'view contract-timeline' });
  w.appendChild(el('h2', { text: 'Verträge & Lifecycle' }));
  w.appendChild(el('p', { class: 'hint', text: 'Je Applikation der Lifecycle bis End of Life und darunter Vertrag, Kündigungstermin (K), Vertragsende (VE) und der Start der Beschaffung der Nachfolgelösung. Hat eine Applikation kein eigenes Vertragsende, gilt der früheste Vertrag ihrer Vendoren. Erfassung im Steckbrief der Applikation (Gruppe Vertrag).' }));

  const segments = store.list('segments');
  const domains = store.list('domains');
  const segSel = el('select', { 'aria-label': 'Segment wählen' }, [
    el('option', { value: '', text: 'Alle Segmente' }),
    ...segments.map((s) => {
      const d = domainOfSegment(s.id, segments, domains);
      return el('option', { value: s.id, text: d ? `${d.name} · ${s.name}` : s.name });
    })
  ]);
  segSel.value = segments.some((s) => s.id === state.segment) ? state.segment : '';
  segSel.addEventListener('change', () => { state.segment = segSel.value; renderContractTimeline(container); });
  const sortSel = el('select', { 'aria-label': 'Sortierung' }, SORTS.map(([v, l]) => el('option', { value: v, text: l })));
  sortSel.value = state.sort;
  sortSel.addEventListener('change', () => { state.sort = sortSel.value; renderContractTimeline(container); });
  const option = (key, label) => {
    const box = el('input', { type: 'checkbox', id: `ct-${key}` });
    box.checked = state[key];
    box.addEventListener('change', () => { state[key] = box.checked; renderContractTimeline(container); });
    return el('label', { class: 'checkbox-label', for: `ct-${key}` }, [box, ` ${label}`]);
  };
  w.appendChild(el('div', { class: 'pm-toolbar' }, [
    el('span', { class: 'pm-toolbar-label', text: 'Segment:' }), segSel,
    el('span', { class: 'pm-toolbar-label', text: 'Sortieren nach:' }), sortSel
  ]));
  w.appendChild(el('div', { class: 'pm-toolbar' }, [
    option('onlyDated', 'Nur mit Vertrags-, End-of-Life- oder Beschaffungsdatum'),
    option('showRetired', 'Ausser Betrieb genommene zeigen'),
    option('showTech', 'End-of-Life der IT-Komponenten (T)')
  ]));

  const today = new Date();
  let apps = store.list('applications');
  if (!state.showRetired) apps = apps.filter((a) => a.lifecycleStatus !== 'Retired');
  if (state.segment) apps = apps.filter((a) => a.segmentId === state.segment);
  let rows = apps.map((a) => timelineRow(a, today));
  if (state.onlyDated) rows = rows.filter((r) => r.contract || r.eol || r.app.procurementStart);
  rows.sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || a.app.name.localeCompare(b.app.name, 'de'));

  const t0 = new Date(today);
  t0.setHours(0, 0, 0, 0);
  const in12 = addMonths(t0, 12);
  const kpi = (label, value) => el('div', { class: 'kpi' }, [el('div', { class: 'kpi-value', text: String(value) }), el('div', { class: 'kpi-label', text: label })]);
  w.appendChild(el('div', { class: 'kpis' }, [
    kpi('Applikationen', rows.length),
    kpi('Vertragsende in 12 Monaten', rows.filter((r) => r.contract && new Date(r.contract.end) >= t0 && new Date(r.contract.end) <= in12).length),
    kpi('End of Life in 12 Monaten', rows.filter((r) => r.eol && new Date(r.eol) >= t0 && new Date(r.eol) <= in12).length),
    kpi('Beschaffung Nachfolge geplant', rows.filter((r) => r.app.procurementStart).length),
    kpi('Mit Hinweis', rows.filter((r) => r.notes.length).length)
  ]));

  const phaseKeys = [['status-plan', 'Plan'], ['status-active', 'Aktiv'], ['status-phaseout', 'Phase-out'], ['status-retired', 'End of Life'],
    ['ct-contract', 'Vertrag'], ['ct-procurement', 'Beschaffung Nachfolgelösung']];
  w.appendChild(el('div', { class: 'cap-rm-legend' }, [
    ...phaseKeys.map(([cls, label]) => el('span', { class: 'cap-rm-key' }, [el('span', { class: `cap-rm-swatch ${cls}` }), label])),
    el('span', { class: 'cap-rm-key' }, [el('span', { class: 'ct-key ct-notice', text: 'K' }), 'Kündigungstermin']),
    el('span', { class: 'cap-rm-key' }, [el('span', { class: 'ct-key ct-end', text: 'VE' }), 'Vertragsende']),
    state.showTech ? el('span', { class: 'cap-rm-key' }, [el('span', { class: 'ct-key ct-tech', text: 'T' }), 'End-of-Life IT-Komponente']) : null
  ]));

  // Zeitachse: von 12 Monaten vor heute bis zum spätesten Datum (mind. 3 Jahre)
  const allDates = rows.flatMap((r) => [r.contract && r.contract.end, r.eol, r.app.procurementStart, r.phaseOut, state.showTech && r.tech && r.tech.date]
    .concat(Object.values(r.app.lifecycleDates || {}))).map(validDate).filter(Boolean);
  const chartStart = addMonths(monthStart(t0), -12);
  const horizon = new Date(Math.max(addMonths(monthStart(t0), 36).getTime(), ...allDates.map((d) => addMonths(monthStart(d), 3).getTime())));
  const items = [];
  rows.forEach((r) => {
    const a = r.app;
    const status = LIFECYCLE_LABEL[a.lifecycleStatus] || a.lifecycleStatus || '';
    const life = lifecycleSegments(a, horizon).map((s) => (s.start < chartStart ? { ...s, start: chartStart } : s)).filter((s) => s.end >= chartStart);
    const sub = [status, r.eol ? `EoL ${formatDate(r.eol)}` : '', r.successor ? `→ ${r.successor.name}` : ''].filter(Boolean).join(' · ');
    if (life.length) {
      items.push({ kind: 'bar', label: a.name, sublabel: sub, segments: life, start: life[0].start, end: life[life.length - 1].end, rowClass: 'ct-app' });
    } else {
      items.push({ kind: 'header', label: `${a.name} (ohne Lifecycle-Daten)`, sublabel: sub, rowClass: 'ct-app cap-rm-nodates' });
    }
    const cs = contractSegments(r, horizon, chartStart).map((s) => (s.start < chartStart ? { ...s, start: chartStart } : s)).filter((s) => s.end >= chartStart);
    const contractSub = [r.contract ? `VE ${formatDate(r.contract.end)}` : 'kein Vertragsende', a.procurementStart ? `Beschaffung ab ${formatDate(a.procurementStart)}` : ''].filter(Boolean).join(' · ');
    if (cs.length) {
      items.push({ kind: 'bar', label: 'Vertrag & Beschaffung', sublabel: contractSub, segments: cs, start: cs[0].start, end: cs[cs.length - 1].end, indent: 1, rowClass: 'ct-contract-row' });
    }
  });

  if (!rows.length) {
    w.appendChild(el('p', { class: 'hint', text: 'Keine Applikationen für diesen Filter. Vertragsende und Start Beschaffung im Steckbrief der Applikation erfassen.' }));
  } else {
    const chart = buildTimelineChart([...items,
      { kind: 'bar', label: '', start: chartStart, end: horizon, statusClass: 'cap-rm-axis', rowClass: 'cap-rm-axis-row', barText: '' }]);
    chart.element.id = 'contractTimeline';
    w.appendChild(chart.element);
    scrollTimelineToday(chart.element, chart.todayIdx);
  }

  w.appendChild(el('h3', { text: 'Übersicht' }));
  const fd = (v) => (v ? formatDate(v) : '–');
  w.appendChild(rows.length ? el('table', { class: 'data-table contract-timeline-table' }, [
    el('thead', {}, [el('tr', {}, ['Applikation', 'Lifecycle', 'Phase-out ab', 'End of Life', 'Vertragsende', 'Quelle', 'Kündigen bis',
      'Start Beschaffung', 'Nachfolger', 'IT-Komponente EoL', 'Hinweise'].map((h) => el('th', { text: h })))]),
    el('tbody', {}, rows.map((r) => el('tr', {}, [
      el('td', {}, [itemLink('applications', r.app)]),
      el('td', { text: LIFECYCLE_LABEL[r.app.lifecycleStatus] || r.app.lifecycleStatus || '–' }),
      el('td', { text: fd(r.phaseOut) }), el('td', { text: fd(r.eol) }),
      el('td', { text: r.contract ? fd(r.contract.end) : '–' }),
      el('td', {}, [r.contract ? (r.contract.vendor ? itemLink('vendors', r.contract.vendor) : r.contract.source) : '–']),
      el('td', { text: fd(r.deadline) }), el('td', { text: fd(r.app.procurementStart) }),
      el('td', {}, [r.successor ? itemLink('applications', r.successor) : '–']),
      el('td', { text: r.tech ? `${fd(r.tech.date)} (${r.tech.component.name})` : '–' }),
      el('td', { class: 'ct-notes' }, r.notes.length ? r.notes.map((n) => badge(n.text, n.cls)) : ['–'])
    ])))
  ]) : el('p', { class: 'hint', text: 'Keine Einträge.' }));
  container.appendChild(w);
}
