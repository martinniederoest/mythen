// Zusätzliche Reports nach dem Vorbild von SAP LeanIX: Dashboard, Schnittstellen-Landkarte, Portfolio,
// Datenqualität, Nutzungs-Matrix (Prozesse/Organisationen) und Strategie.
import { store } from '../store.js';
import { el, badge, formatCurrency, eolUrgency, timeQuadrant, segmentColor, domainOfSegment, domainColor } from '../helpers.js';
import { FACT_SHEETS, sheetFor, nameOf, completeness, LEVELS, LIFECYCLE_STATUSES } from '../schema.js';
import { itemLink, scoreBar } from './factsheet.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  children.forEach((c) => node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
  return node;
}

const LIFECYCLE_COLORS = { Plan: '#f59e0b', Active: '#16a34a', PhaseOut: '#ea580c', Retired: '#6b7280' };
const LEVEL_COLORS = { Low: '#16a34a', Medium: '#f59e0b', High: '#ea580c', Critical: '#dc2626' };

function view(title, hint) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: title }));
  if (hint) wrapper.appendChild(el('p', { class: 'hint', text: hint }));
  return wrapper;
}

function kpi(label, value, sub, href) {
  const body = [el('div', { class: 'kpi-value', text: String(value) }), el('div', { class: 'kpi-label', text: label })];
  if (sub) body.push(el('div', { class: 'kpi-sub', text: sub }));
  return href ? el('a', { class: 'kpi', href }, body) : el('div', { class: 'kpi' }, body);
}

function stackedBar(counts, colors) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  return el('div', {}, [
    el('div', { class: 'stack' }, Object.entries(counts).filter(([, n]) => n).map(([k, n]) =>
      el('span', { class: 'stack-part', title: `${k}: ${n}`, style: `width:${(n / total) * 100}%;background:${colors[k] || '#9ca3af'}` }))),
    el('div', { class: 'stack-legend' }, Object.entries(counts).map(([k, n]) =>
      el('span', {}, [el('i', { style: `background:${colors[k] || '#9ca3af'}` }), `${k} ${n}`])))
  ]);
}

function countBy(items, key, keys) {
  const out = {};
  keys.forEach((k) => { out[k] = 0; });
  items.forEach((i) => { const k = i[key] || '–'; out[k] = (out[k] || 0) + 1; });
  return out;
}

// ---------------------------------------------------------------- Dashboard
export function renderDashboard(container) {
  const w = view('Dashboard', 'Die wichtigsten Kennzahlen der Architektur auf einen Blick.');
  const apps = store.list('applications');
  const comps = store.list('components');
  const risks = store.list('riskFindings');
  const projects = store.list('projects');
  const objectives = store.list('objectives');
  const ifaces = store.list('interfaces');
  const activeApps = apps.filter((a) => a.lifecycleStatus !== 'Retired');
  const cost = activeApps.reduce((s, a) => s + (Number(a.annualCost) || 0), 0);
  const eolCritical = comps.filter((c) => eolUrgency(c.eosDate || c.eolDate) === 'Critical');
  const openRisks = risks.filter((r) => r.status === 'Open');
  const all = FACT_SHEETS.flatMap((s) => store.list(s.collection).map((i) => completeness(i, s).score));
  const quality = all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : 0;
  const eliminate = apps.filter((a) => timeQuadrant(a) === 'Eliminate' && a.lifecycleStatus !== 'Retired');

  w.appendChild(el('div', { class: 'kpis' }, [
    kpi('Applikationen im Einsatz', activeApps.length, `${apps.length} insgesamt`, '#/applications'),
    kpi('IT-Kosten pro Jahr', formatCurrency(cost), 'Applikationen ohne Retired', '#/costs'),
    kpi('Schnittstellen', ifaces.length, null, '#/interface-map'),
    kpi('Komponenten mit Support-Ende < 6 Mt.', eolCritical.length, null, '#/obsolescence'),
    kpi('Offene Risiken', openRisks.length, `${openRisks.filter((r) => r.severity === 'Critical' || r.severity === 'High').length} hoch/kritisch`, '#/risks'),
    kpi('Laufende Projekte', projects.filter((p) => p.status === 'Active').length, `${projects.length} insgesamt`, '#/projects'),
    kpi('Strategische Ziele gefährdet', objectives.filter((o) => o.status === 'Gefährdet' || o.status === 'Verfehlt').length, `${objectives.length} Ziele`, '#/strategy'),
    kpi('Datenqualität', `${quality} %`, 'Durchschnittliche Vollständigkeit', '#/data-quality')
  ]));

  const panels = el('div', { class: 'dash-grid' });
  panels.appendChild(el('div', { class: 'fs-panel' }, [el('h3', { text: 'Applikationen nach Lifecycle' }), stackedBar(countBy(apps, 'lifecycleStatus', LIFECYCLE_STATUSES), LIFECYCLE_COLORS)]));
  panels.appendChild(el('div', { class: 'fs-panel' }, [el('h3', { text: 'Applikationen nach Kritikalität' }), stackedBar(countBy(apps, 'businessCriticality', LEVELS), LEVEL_COLORS)]));
  const time = { Invest: 0, Tolerate: 0, Migrate: 0, Eliminate: 0 };
  activeApps.forEach((a) => { const q = timeQuadrant(a); if (q) time[q] += 1; });
  panels.appendChild(el('div', { class: 'fs-panel' }, [el('h3', { text: 'TIME-Einstufung' }), stackedBar(time, { Invest: '#16a34a', Tolerate: '#2563eb', Migrate: '#ea580c', Eliminate: '#dc2626' })]));
  const domains = store.list('domains');
  const segments = store.list('segments');
  const byDomain = {};
  const domainColors = { 'Ohne Domain': '#9ca3af' };
  domains.forEach((d) => { byDomain[d.name] = 0; domainColors[d.name] = domainColor(d.id, domains); });
  activeApps.forEach((a) => {
    const d = domainOfSegment(a.segmentId, segments, domains);
    const k = d ? d.name : 'Ohne Domain';
    byDomain[k] = (byDomain[k] || 0) + 1;
  });
  panels.appendChild(el('div', { class: 'fs-panel' }, [el('h3', { text: 'Applikationen im Einsatz nach Domain' }), stackedBar(byDomain, domainColors)]));
  panels.appendChild(el('div', { class: 'fs-panel' }, [el('h3', { text: 'Risiken nach Schweregrad' }), stackedBar(countBy(openRisks, 'severity', LEVELS), LEVEL_COLORS)]));
  w.appendChild(panels);

  const todo = el('div', { class: 'fs-panel' }, [el('h3', { text: 'Handlungsbedarf' })]);
  const items = [
    ...eolCritical.map((c) => ['IT-Komponente ohne Support (bald)', 'components', c]),
    ...eliminate.map((a) => ['Applikation in «Eliminate»', 'applications', a]),
    ...openRisks.filter((r) => r.severity === 'Critical').map((r) => ['Kritisches offenes Risiko', 'riskFindings', r]),
    ...apps.filter((a) => a.businessCriticality === 'Critical' && !a.responsible).map((a) => ['Kritische Applikation ohne Verantwortliche', 'applications', a])
  ];
  todo.appendChild(items.length
    ? el('ul', { class: 'fs-rel' }, items.map(([why, coll, it]) => el('li', {}, [el('span', { class: 'hint', text: `${why}: ` }), itemLink(coll, it)])))
    : el('p', { class: 'ok', text: 'Nichts Dringendes.' }));
  w.appendChild(todo);
  container.appendChild(w);
}

// ---------------------------------------------------------------- Schnittstellen-Landkarte
export function renderInterfaceMap(container) {
  const w = view('Schnittstellen-Landkarte', 'Applikationen im Kreis, Pfeile zeigen den Datenfluss von der liefernden zur beziehenden Applikation. Farbe der Pfeile = Kritikalität der Schnittstelle.');
  const ifaces = store.list('interfaces');
  const apps = store.list('applications');
  const segments = store.list('segments');
  const filter = el('select', {}, [el('option', { value: '', text: 'Alle Applikationen' }),
    ...apps.filter((a) => ifaces.some((i) => i.providerApplicationId === a.id || i.consumerApplicationId === a.id))
      .map((a) => el('option', { value: a.id, text: a.name }))]);
  const host = el('div', { class: 'svg-host' });
  const table = el('div');
  w.append(el('div', { class: 'inline-form' }, [el('label', { text: 'Fokus:' }), filter]), host, table);
  container.appendChild(w);

  function draw() {
    const focus = filter.value;
    const list = ifaces.filter((i) => !focus || i.providerApplicationId === focus || i.consumerApplicationId === focus);
    const ids = [...new Set(list.flatMap((i) => [i.providerApplicationId, i.consumerApplicationId]).filter(Boolean))];
    const nodes = ids.map((id) => apps.find((a) => a.id === id)).filter(Boolean);
    host.innerHTML = '';
    if (!nodes.length) {
      host.appendChild(el('p', { class: 'hint', text: 'Keine Schnittstellen erfasst.' }));
    } else {
      const size = 720;
      const r = size / 2 - 130;
      const cx = size / 2;
      const cy = size / 2;
      const pos = {};
      nodes.forEach((n, i) => {
        const a = (2 * Math.PI * i) / nodes.length - Math.PI / 2;
        pos[n.id] = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), a };
      });
      const root = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'iface-svg', role: 'img', 'aria-label': 'Schnittstellen-Landkarte' });
      const defs = svg('defs');
      Object.entries(LEVEL_COLORS).forEach(([k, color]) => {
        defs.appendChild(svg('marker', { id: `arrow-${k}`, viewBox: '0 0 10 10', refX: '10', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' },
          [svg('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: color })]));
      });
      root.appendChild(defs);
      list.forEach((i) => {
        const p = pos[i.providerApplicationId];
        const c = pos[i.consumerApplicationId];
        if (!p || !c) return;
        const level = i.businessCriticality || 'Medium';
        const dx = c.x - p.x;
        const dy = c.y - p.y;
        const len = Math.hypot(dx, dy) || 1;
        const sx = p.x + (dx / len) * 12;
        const sy = p.y + (dy / len) * 12;
        const ex = c.x - (dx / len) * 14;
        const ey = c.y - (dy / len) * 14;
        const mx = (sx + ex) / 2 + (cx - (sx + ex) / 2) * 0.25;
        const my = (sy + ey) / 2 + (cy - (sy + ey) / 2) * 0.25;
        const path = svg('path', { d: `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`, fill: 'none', stroke: LEVEL_COLORS[level], 'stroke-width': '2', 'marker-end': `url(#arrow-${level})`, opacity: '0.85' });
        path.appendChild(svg('title', {}, [`${i.name}: ${nameOf(apps.find((a) => a.id === i.providerApplicationId), sheetFor('applications'))} → ${nameOf(apps.find((a) => a.id === i.consumerApplicationId), sheetFor('applications'))} (${i.technology}, ${i.frequency})`]));
        root.appendChild(path);
      });
      nodes.forEach((n) => {
        const { x, y, a } = pos[n.id];
        const g = svg('a', { href: `#/item/applications/${n.id}` });
        g.appendChild(svg('circle', { cx: x, cy: y, r: '10', fill: segmentColor(n.segmentId, segments), stroke: '#fff', 'stroke-width': '2' }));
        const right = Math.cos(a) >= 0;
        const label = svg('text', { x: x + (right ? 16 : -16), y: y + 4, 'text-anchor': right ? 'start' : 'end', class: 'iface-label' }, [n.name]);
        g.appendChild(label);
        root.appendChild(g);
      });
      host.appendChild(root);
    }
    table.innerHTML = '';
    table.appendChild(el('table', { class: 'data-table' }, [
      el('thead', {}, [el('tr', {}, ['Schnittstelle', 'Liefert', 'Bezieht', 'Datenobjekte', 'Technologie', 'Häufigkeit', 'Kritikalität'].map((h) => el('th', { text: h })))]),
      el('tbody', {}, list.map((i) => {
        const prov = store.get('applications', i.providerApplicationId);
        const cons = store.get('applications', i.consumerApplicationId);
        return el('tr', {}, [
          el('td', {}, [itemLink('interfaces', i)]),
          el('td', {}, [prov ? itemLink('applications', prov) : '–']),
          el('td', {}, [cons ? itemLink('applications', cons) : '–']),
          el('td', { text: (i.dataObjectIds || []).map((d) => store.get('dataObjects', d)?.name).filter(Boolean).join(', ') || '–' }),
          el('td', { text: i.technology || '–' }),
          el('td', { text: i.frequency || '–' }),
          el('td', {}, [badge(i.businessCriticality || '–', i.businessCriticality || 'Low')])
        ]);
      }))
    ]));
  }
  filter.addEventListener('change', draw);
  draw();
}

// ---------------------------------------------------------------- Portfolio (Bubble-Chart mit wählbaren Achsen)
const MEASURES = {
  technicalFit: { label: 'Technical Fit (1-5)', get: (a) => Number(a.technicalFit) || null, min: 0.5, max: 5.5 },
  businessFit: { label: 'Business Fit (1-5)', get: (a) => Number(a.businessFit) || null, min: 0.5, max: 5.5 },
  criticality: { label: 'Geschäftskritikalität', get: (a) => LEVELS.indexOf(a.businessCriticality) + 1 || null, min: 0.5, max: 4.5, ticks: LEVELS },
  annualCost: { label: 'Jahreskosten (CHF)', get: (a) => Number(a.annualCost) || 0, auto: true },
  userCount: { label: 'Anzahl Nutzende', get: (a) => Number(a.userCount) || 0, auto: true },
  interfaces: { label: 'Anzahl Schnittstellen', get: (a) => store.list('interfaces').filter((i) => i.providerApplicationId === a.id || i.consumerApplicationId === a.id).length, auto: true }
};
const COLORINGS = {
  lifecycleStatus: { label: 'Lifecycle', get: (a) => a.lifecycleStatus, colors: LIFECYCLE_COLORS },
  businessCriticality: { label: 'Kritikalität', get: (a) => a.businessCriticality, colors: LEVEL_COLORS },
  time: { label: 'TIME', get: (a) => timeQuadrant(a) || '–', colors: { Invest: '#16a34a', Tolerate: '#2563eb', Migrate: '#ea580c', Eliminate: '#dc2626' } },
  domain: {
    label: 'Domain',
    get: (a) => domainOfSegment(a.segmentId, store.list('segments'), store.list('domains'))?.name || '–',
    get colors() {
      const domains = store.list('domains');
      return Object.fromEntries([...domains.map((d) => [d.name, domainColor(d.id, domains)]), ['–', '#9ca3af']]);
    }
  },
  hostingType: { label: 'Betriebsart', get: (a) => a.hostingType || '–', colors: { 'On-Premise': '#4b5563', 'Private Cloud': '#7c3aed', IaaS: '#0891b2', PaaS: '#2563eb', SaaS: '#059669' } }
};

export function renderPortfolio(container) {
  const w = view('Portfolio-Analyse', 'Applikationen als Blasen: Achsen, Blasengrösse und Farbe frei wählbar (wie der Portfolio-Report in LeanIX).');
  const mk = (opts, value) => {
    const s = el('select', {}, Object.entries(opts).map(([k, o]) => el('option', { value: k, text: o.label })));
    s.value = value;
    return s;
  };
  const xSel = mk(MEASURES, 'technicalFit');
  const ySel = mk(MEASURES, 'businessFit');
  const sizeSel = mk(MEASURES, 'annualCost');
  const colorSel = mk(COLORINGS, 'lifecycleStatus');
  const hideRetired = el('input', { type: 'checkbox', id: 'pf-retired', checked: 'true' });
  w.appendChild(el('div', { class: 'inline-form' }, [
    el('label', { text: 'X:' }), xSel, el('label', { text: 'Y:' }), ySel, el('label', { text: 'Grösse:' }), sizeSel,
    el('label', { text: 'Farbe:' }), colorSel, el('label', { class: 'checkbox-label', for: 'pf-retired' }, [hideRetired, ' ohne Retired'])
  ]));
  const host = el('div', { class: 'svg-host' });
  w.appendChild(host);
  container.appendChild(w);

  function draw() {
    const apps = store.list('applications').filter((a) => !(hideRetired.checked && a.lifecycleStatus === 'Retired'));
    const X = MEASURES[xSel.value];
    const Y = MEASURES[ySel.value];
    const S = MEASURES[sizeSel.value];
    const C = COLORINGS[colorSel.value];
    const pts = apps.map((a) => ({ a, x: X.get(a), y: Y.get(a), s: S.get(a) || 0, c: C.get(a) })).filter((p) => p.x !== null && p.y !== null);
    const range = (M, vals) => (M.auto ? [0, Math.max(1, ...vals) * 1.1] : [M.min, M.max]);
    const [x0, x1] = range(X, pts.map((p) => p.x));
    const [y0, y1] = range(Y, pts.map((p) => p.y));
    const sMax = Math.max(1, ...pts.map((p) => p.s));
    const W = 820; const H = 520; const L = 70; const B = 50; const T = 20; const R = 20;
    const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
    const sy = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'portfolio-svg', role: 'img', 'aria-label': 'Portfolio' });
    root.appendChild(svg('rect', { x: L, y: T, width: W - L - R, height: H - B - T, fill: '#fafafa', stroke: '#e2e5ea' }));
    const ticks = (M, a0, a1) => (M.ticks ? M.ticks.map((t, i) => [i + 1, t]) : Array.from({ length: 5 }, (_, i) => {
      const v = a0 + ((a1 - a0) * i) / 4;
      return [v, M.auto && v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v * 10) / 10)];
    }));
    ticks(X, x0, x1).forEach(([v, t]) => {
      root.appendChild(svg('line', { x1: sx(v), x2: sx(v), y1: T, y2: H - B, stroke: '#eef0f3' }));
      root.appendChild(svg('text', { x: sx(v), y: H - B + 18, 'text-anchor': 'middle', class: 'axis-text' }, [t]));
    });
    ticks(Y, y0, y1).forEach(([v, t]) => {
      root.appendChild(svg('line', { x1: L, x2: W - R, y1: sy(v), y2: sy(v), stroke: '#eef0f3' }));
      root.appendChild(svg('text', { x: L - 8, y: sy(v) + 4, 'text-anchor': 'end', class: 'axis-text' }, [t]));
    });
    root.appendChild(svg('text', { x: (L + W - R) / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis-title' }, [X.label]));
    root.appendChild(svg('text', { x: 16, y: (T + H - B) / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 16 ${(T + H - B) / 2})` }, [Y.label]));
    // Gleiche Position: Blasen leicht versetzen, damit Namen lesbar bleiben.
    const seen = {};
    pts.forEach((p) => {
      const key = `${p.x}|${p.y}`;
      const n = seen[key] || 0;
      seen[key] = n + 1;
      p.dy = n * 16;
    });
    [...pts].sort((p, q) => q.s - p.s).forEach((p) => {
      const rad = 6 + Math.sqrt(p.s / sMax) * 28;
      const g = svg('a', { href: `#/item/applications/${p.a.id}` });
      const cy = sy(p.y) + p.dy;
      const circle = svg('circle', { cx: sx(p.x), cy, r: rad, fill: C.colors[p.c] || '#9ca3af', 'fill-opacity': '0.6', stroke: C.colors[p.c] || '#9ca3af' });
      circle.appendChild(svg('title', {}, [`${p.a.name}\n${X.label}: ${p.x}\n${Y.label}: ${p.y}\n${S.label}: ${p.s}\n${C.label}: ${p.c}`]));
      g.appendChild(circle);
      g.appendChild(svg('text', { x: sx(p.x), y: cy + 3, 'text-anchor': 'middle', class: 'bubble-label' }, [p.a.name]));
      root.appendChild(g);
    });
    host.innerHTML = '';
    host.appendChild(root);
    host.appendChild(el('div', { class: 'stack-legend' }, Object.entries(C.colors).map(([k, col]) => el('span', {}, [el('i', { style: `background:${col}` }), k]))));
    const missing = apps.length - pts.length;
    if (missing) host.appendChild(el('p', { class: 'hint', text: `${missing} Applikation(en) ohne Werte für die gewählten Achsen werden nicht gezeigt.` }));
  }
  [xSel, ySel, sizeSel, colorSel, hideRetired].forEach((n) => n.addEventListener('change', draw));
  draw();
}

// ---------------------------------------------------------------- Datenqualität
export function renderDataQuality(container) {
  const w = view('Datenqualität', 'Vollständigkeit je Bereich und die Objekte mit den meisten Lücken. Verantwortliche zählen mit – wie Subscriptions und Completion in LeanIX.');
  const rows = FACT_SHEETS.map((sheet) => {
    const items = store.list(sheet.collection);
    const scores = items.map((i) => completeness(i, sheet).score);
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const noOwner = items.filter((i) => !i.responsible).length;
    return { sheet, count: items.length, avg, noOwner };
  });
  w.appendChild(el('table', { class: 'data-table' }, [
    el('thead', {}, [el('tr', {}, ['Bereich', 'Anzahl', 'Ø Vollständigkeit', 'Ohne Verantwortliche', ''].map((h) => el('th', { text: h })))]),
    el('tbody', {}, rows.map((r) => el('tr', {}, [
      el('td', {}, [el('a', { href: `#${r.sheet.route}`, text: r.sheet.plural })]),
      el('td', { text: String(r.count) }),
      el('td', {}, [r.avg === null ? '–' : scoreBar(r.avg)]),
      el('td', { text: String(r.noOwner) }),
      el('td', {}, [el('a', { href: `#/inventory?type=${r.sheet.collection}`, text: 'im Inventar' })])
    ])))
  ]));
  const worst = FACT_SHEETS.flatMap((sheet) => store.list(sheet.collection).map((item) => ({ sheet, item, c: completeness(item, sheet) })))
    .filter((x) => x.c.score < 100).sort((a, b) => a.c.score - b.c.score).slice(0, 30);
  w.appendChild(el('h3', { text: 'Grösste Lücken' }));
  w.appendChild(el('table', { class: 'data-table' }, [
    el('thead', {}, [el('tr', {}, ['Objekt', 'Typ', 'Vollständigkeit', 'Fehlt'].map((h) => el('th', { text: h })))]),
    el('tbody', {}, worst.map((x) => el('tr', {}, [
      el('td', {}, [itemLink(x.sheet.collection, x.item)]),
      el('td', { text: x.sheet.label }),
      el('td', {}, [scoreBar(x.c.score)]),
      el('td', { text: x.c.missing.join(', ') })
    ])))
  ]));
  container.appendChild(w);
}

// ---------------------------------------------------------------- Nutzungs-Matrix
export function renderUsageMatrix(container) {
  const w = view('Nutzungs-Matrix', 'Welche Applikation unterstützt welchen Prozess bzw. wird von welcher Organisation genutzt.');
  const modeSel = el('select', {}, [el('option', { value: 'processes', text: 'Prozesse × Applikationen' }), el('option', { value: 'organizations', text: 'Organisationen × Applikationen' })]);
  const host = el('div', { class: 'matrix-scroll' });
  w.append(el('div', { class: 'inline-form' }, [modeSel]), host);
  container.appendChild(w);
  function draw() {
    const coll = modeSel.value;
    const key = coll === 'processes' ? 'processIds' : 'organizationIds';
    const rowsData = store.list(coll);
    const apps = store.list('applications').filter((a) => a.lifecycleStatus !== 'Retired');
    host.innerHTML = '';
    if (!rowsData.length) {
      host.appendChild(el('p', { class: 'hint', text: 'Noch keine Einträge – erfasse zuerst Prozesse bzw. Organisationen.' }));
      return;
    }
    host.appendChild(el('table', { class: 'data-table usage-matrix' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: '' }), ...apps.map((a) => el('th', { class: 'rot' }, [el('span', {}, [itemLink('applications', a)])]))])]),
      el('tbody', {}, rowsData.map((r) => el('tr', {}, [
        el('th', {}, [itemLink(coll, r)]),
        ...apps.map((a) => {
          const used = (a[key] || []).includes(r.id);
          return el('td', { class: used ? 'hit' : '', title: used ? `${a.name} – ${r.name}` : '' }, [used ? el('span', { class: 'dot', style: `background:${LIFECYCLE_COLORS[a.lifecycleStatus]}` }) : '']);
        })
      ])))
    ]));
  }
  modeSel.addEventListener('change', draw);
  draw();
}

// ---------------------------------------------------------------- Strategie
export function renderStrategy(container) {
  const w = view('Strategie-Übersicht', 'Strategische Ziele mit Fortschritt, den Projekten, die darauf einzahlen, und den betroffenen Capabilities.');
  const objectives = store.list('objectives');
  if (!objectives.length) w.appendChild(el('p', { class: 'hint', text: 'Noch keine strategischen Ziele erfasst.' }));
  const colors = { Geplant: '#6b7280', 'Auf Kurs': '#16a34a', Gefährdet: '#f59e0b', Verfehlt: '#dc2626', Erreicht: '#2563eb' };
  objectives.forEach((o) => {
    const projects = (o.projectIds || []).map((id) => store.get('projects', id)).filter(Boolean);
    const caps = (o.capabilityIds || []).map((id) => store.get('capabilities', id)).filter(Boolean);
    const budget = projects.reduce((s, p) => s + (Number(p.budget) || 0), 0);
    const card = el('div', { class: 'fs-panel strategy-card' }, [
      el('div', { class: 'strategy-head' }, [
        itemLink('objectives', o),
        el('span', { class: 'badge', style: `background:${colors[o.status] || '#6b7280'};color:#fff`, text: o.status || '–' })
      ]),
      el('div', { class: 'hint', text: [o.kpi && `KPI: ${o.kpi}`, o.targetDate && `Ziel: ${new Date(o.targetDate).toLocaleDateString('de-CH')}`].filter(Boolean).join(' · ') }),
      scoreBar(Number(o.progress) || 0),
      el('div', { class: 'strategy-cols' }, [
        el('div', {}, [el('h4', { text: `Projekte (${projects.length})${budget ? ` · Budget ${formatCurrency(budget)}` : ''}` }),
          el('ul', { class: 'fs-rel' }, projects.map((p) => el('li', {}, [itemLink('projects', p), ' ', badge(p.status, p.status)])))]),
        el('div', {}, [el('h4', { text: `Capabilities (${caps.length})` }),
          el('ul', { class: 'fs-rel' }, caps.map((c) => el('li', {}, [itemLink('capabilities', c)])))])
      ])
    ]);
    w.appendChild(card);
  });
  const orphan = store.list('projects').filter((p) => p.status !== 'Done' && !objectives.some((o) => (o.projectIds || []).includes(p.id)));
  if (orphan.length) {
    w.appendChild(el('h3', { text: 'Projekte ohne strategisches Ziel' }));
    w.appendChild(el('ul', { class: 'fs-rel' }, orphan.map((p) => el('li', {}, [itemLink('projects', p)]))));
  }
  container.appendChild(w);
}
