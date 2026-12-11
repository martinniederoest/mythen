// Kontextdiagramm je Applikation (SVG): liefernde Systeme links, beziehende rechts, Capabilities oben,
// Plattform und Komponenten unten. Klick auf ein Element öffnet seinen Steckbrief.
import { store } from '../store.js';
import { el } from '../helpers.js';

const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  if (text !== undefined) node.textContent = text;
  return node;
}
const short = (s, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function box(g, x, y, w, h, label, cls, href, title) {
  const a = svg('a', { href });
  a.appendChild(svg('rect', { x, y, width: w, height: h, rx: 6, class: `cd-box ${cls}` }));
  a.appendChild(svg('text', { x: x + w / 2, y: y + h / 2 + 4, 'text-anchor': 'middle', class: 'cd-text' }, short(label, Math.floor(w / 7))));
  a.appendChild(svg('title', {}, title || label));
  g.appendChild(a);
}

export function contextDiagram(app) {
  const interfaces = store.list('interfaces');
  const incoming = interfaces.filter((i) => i.consumerApplicationId === app.id && store.get('applications', i.providerApplicationId));
  const outgoing = interfaces.filter((i) => i.providerApplicationId === app.id && store.get('applications', i.consumerApplicationId));
  const caps = (app.capabilityIds || []).map((id) => store.get('capabilities', id)).filter(Boolean);
  const bottom = [
    ...(app.platformId && store.get('platforms', app.platformId) ? [{ coll: 'platforms', item: store.get('platforms', app.platformId), cls: 'cd-platform' }] : []),
    ...(app.componentIds || []).map((id) => store.get('components', id)).filter(Boolean).map((c) => ({ coll: 'components', item: c, cls: 'cd-component' }))
  ];
  const rows = Math.max(incoming.length, outgoing.length, 1);
  const W = 900;
  const BW = 190;
  const BH = 34;
  const top = caps.length ? 70 : 20;
  const midH = Math.max(rows * 46, 80);
  const H = top + midH + (bottom.length ? 80 : 20);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'context-diagram', role: 'img', 'aria-label': `Kontextdiagramm ${app.name}` });
  root.appendChild(svg('defs')).appendChild(Object.assign(svg('marker', { id: 'cd-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }), {}))
    .appendChild(svg('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'cd-arrowhead' }));
  const g = svg('g');
  root.appendChild(g);
  const cx = W / 2 - BW / 2;
  const cy = top + midH / 2 - 25;
  // Capabilities oben
  const capW = Math.min(170, (W - 20) / Math.max(caps.length, 1) - 10);
  caps.forEach((c, i) => {
    const x = 10 + i * (capW + 10);
    box(g, x, 12, capW, 30, c.name, 'cd-cap', `#/item/capabilities/${c.id}`, `Capability: ${c.name}`);
    g.appendChild(svg('line', { x1: x + capW / 2, y1: 42, x2: W / 2, y2: cy, class: 'cd-line cd-line-cap' }));
  });
  // Schnittstellen
  const place = (items, side) => items.forEach((itf, i) => {
    const other = store.get('applications', side === 'in' ? itf.providerApplicationId : itf.consumerApplicationId);
    const y = top + (midH / items.length) * (i + 0.5) - BH / 2;
    const x = side === 'in' ? 10 : W - BW - 10;
    box(g, x, y, BW, BH, other.name, 'cd-app', `#/item/applications/${other.id}`, `${other.name} – Schnittstelle ${itf.name}`);
    const [x1, x2] = side === 'in' ? [x + BW, cx] : [cx + BW, x];
    g.appendChild(svg('line', { x1, y1: y + BH / 2, x2, y2: cy + 25, class: 'cd-line', 'marker-end': 'url(#cd-arrow)' }));
    const label = svg('text', { x: (x1 + x2) / 2, y: (y + BH / 2 + cy + 25) / 2 - 4, 'text-anchor': 'middle', class: 'cd-label' }, short(itf.name, 26));
    g.appendChild(label);
  });
  place(incoming, 'in');
  place(outgoing, 'out');
  // Zentrum
  const center = svg('g');
  center.appendChild(svg('rect', { x: cx, y: cy, width: BW, height: 50, rx: 8, class: 'cd-box cd-center' }));
  center.appendChild(svg('text', { x: W / 2, y: cy + 30, 'text-anchor': 'middle', class: 'cd-text cd-center-text' }, short(app.name, 26)));
  g.appendChild(center);
  // unten
  const bw = Math.min(170, (W - 20) / Math.max(bottom.length, 1) - 10);
  bottom.forEach((b, i) => {
    const x = 10 + i * (bw + 10);
    const y = top + midH + 30;
    box(g, x, y, bw, 30, b.item.name, b.cls, `#/item/${b.coll}/${b.item.id}`);
    g.appendChild(svg('line', { x1: x + bw / 2, y1: y, x2: W / 2, y2: cy + 50, class: 'cd-line cd-line-tech' }));
  });
  const legend = el('p', { class: 'hint', text: 'Links liefernde, rechts beziehende Systeme (Pfeil = Datenfluss); oben Capabilities, unten Plattform und Komponenten.' });
  return el('div', { class: 'fs-panel context-panel' }, [
    el('h3', { text: 'Kontextdiagramm' }),
    root,
    legend,
    el('a', { class: 'btn small', href: `#/impact?app=${app.id}`, text: 'Impact-Analyse: Was ist betroffen, wenn dieses System ausfällt?' })
  ]);
}
