// Auswertungen aus der Marktanalyse (11.12.2026): Impact-Analyse, Datenqualität & Aktualität,
// Verträge & Fristen, Regulatorik Energie (kritische Systeme, Lückenliste ISG-Meldepflicht).
import { store } from '../store.js';
import { el, badge, formatCurrency, formatDate, domainOfSegment } from '../helpers.js';
import {
  FACT_SHEETS, sheetFor, completeness, freshness, CONFIRM_MONTHS, COMMON_FIELDS, requiredKeys, defaultRequiredKeys
} from '../schema.js';
import { itemLink, scoreBar } from './factsheet.js';
import { impactOf } from '../analysis.js';
import { notify } from '../notify.js';

function view(title, hint) {
  const w = el('div', { class: 'view' });
  w.appendChild(el('h2', { text: title }));
  if (hint) w.appendChild(el('p', { class: 'hint', text: hint }));
  return w;
}

function table(headers, rows, cls = '') {
  return el('table', { class: `data-table ${cls}` }, [
    el('thead', {}, [el('tr', {}, headers.map((h) => el('th', { text: h })))]),
    el('tbody', {}, rows)
  ]);
}

function param(name) {
  const q = location.hash.split('?')[1] || '';
  return new URLSearchParams(q).get(name);
}

const sortByName = (items) => [...items].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de'));
const canEdit = () => !document.body.classList.contains('readonly');

// ---------------------------------------------------------------- 1 Impact-Analyse
export function renderImpact(container) {
  const w = view('Impact-Analyse', 'Wähle ein System: Was ist betroffen, wenn es ausfällt oder abgelöst wird? Folgewirkung über Schnittstellen (Datenbezüger), Datenobjekte, Prozesse, Capabilities, Organisationen und Projekte.');
  const apps = sortByName(store.list('applications'));
  if (!apps.length) {
    w.appendChild(el('p', { class: 'hint', text: 'Noch keine Applikationen erfasst.' }));
    container.appendChild(w);
    return;
  }
  const sel = el('select', { id: 'impactApp' }, apps.map((a) => el('option', { value: a.id, text: a.name })));
  sel.value = apps.some((a) => a.id === param('app')) ? param('app') : apps[0].id;
  const trans = el('input', { type: 'checkbox', id: 'impactTransitive' });
  trans.checked = true;
  const host = el('div', { class: 'impact-result' });
  w.append(el('div', { class: 'inline-form' }, [
    el('label', { text: 'System ' }), sel,
    el('label', { class: 'check' }, [trans, ' Folgewirkung über mehrere Stufen'])
  ]), host);
  container.appendChild(w);

  function draw() {
    host.innerHTML = '';
    const r = impactOf(store.snapshot(), sel.value, { transitive: trans.checked });
    if (!r) return;
    const noAlt = r.capabilities.filter((c) => c.noAlternative);
    host.appendChild(el('div', { class: 'kpis' }, [
      kpi('Betroffene Systeme', r.affectedApps.length),
      kpi('Schnittstellen direkt', r.incoming.length + r.outgoing.length),
      kpi('Datenobjekte', r.dataObjects.length),
      kpi('Capabilities', r.capabilities.length, noAlt.length ? `${noAlt.length} ohne Ausweichsystem` : null),
      kpi('Prozesse', r.processes.length),
      kpi('Organisationen', r.organizations.length),
      kpi('Projekte', r.projects.length)
    ]));
    host.appendChild(impactGraphic(r));

    const sec = (title, node) => host.appendChild(el('div', { class: 'fs-panel' }, [el('h3', { text: title }), node]));
    const empty = (t) => el('p', { class: 'hint', text: t });
    sec('Betroffene Systeme (beziehen Daten)', r.affectedApps.length ? table(['System', 'Stufe', 'über Schnittstelle', 'Kritikalität'],
      r.affectedApps.map((a) => el('tr', { class: 'impact-app' }, [
        el('td', {}, [itemLink('applications', a.app)]),
        el('td', { text: a.depth === 1 ? 'direkt' : `${a.depth}. Stufe` }),
        el('td', {}, [itemLink('interfaces', a.via)]),
        el('td', {}, [a.app.businessCriticality ? badge(a.app.businessCriticality, a.app.businessCriticality) : '–'])
      ]))) : empty('Kein System bezieht Daten von diesem System.'));
    sec('Liefernde Systeme (Kontext)', r.incoming.length ? el('ul', {}, r.incoming.map((i) => {
      const p = store.get('applications', i.providerApplicationId);
      return el('li', {}, [p ? itemLink('applications', p) : '?', ' – ', itemLink('interfaces', i)]);
    })) : empty('Keine eingehenden Schnittstellen.'));
    sec('Datenobjekte', r.dataObjects.length ? el('ul', {}, r.dataObjects.map((d) => el('li', {}, [itemLink('dataObjects', d)]))) : empty('Keine Datenobjekte an den Schnittstellen erfasst.'));
    sec('Business Capabilities', r.capabilities.length ? table(['Capability', 'Ausweichsysteme'], r.capabilities.map((c) => el('tr', {}, [
      el('td', {}, [itemLink('capabilities', c.item)]),
      el('td', {}, c.noAlternative ? [badge('kein Ausweichsystem', 'Critical')] : c.alternatives.flatMap((a, i) => [i ? ', ' : '', itemLink('applications', a)]))
    ]))) : empty('Keine Capabilities zugeordnet.'));
    sec('Prozesse', r.processes.length ? el('ul', {}, r.processes.map((p) => el('li', {}, [itemLink('processes', p.item), p.direct ? '' : el('span', { class: 'hint', text: ' (über Capability)' })]))) : empty('Keine Prozesse betroffen.'));
    sec('Organisationen', r.organizations.length ? el('ul', {}, r.organizations.map((o) => el('li', {}, [itemLink('organizations', o)]))) : empty('Keine Organisationen zugeordnet.'));
    sec('Projekte', r.projects.length ? el('ul', {}, r.projects.map((p) => el('li', {}, [itemLink('projects', p)]))) : empty('Keine Projekte betroffen.'));
    if (r.aiSystems.length) sec('KI-Systeme', el('ul', {}, r.aiSystems.map((s) => el('li', {}, [itemLink('aiSystems', s)]))));
    if (r.decisions.length) sec('Architekturentscheide', el('ul', {}, r.decisions.map((d) => el('li', {}, [itemLink('decisions', d)]))));
  }
  sel.addEventListener('change', () => { history.replaceState(null, '', `#/impact?app=${sel.value}`); draw(); });
  trans.addEventListener('change', draw);
  draw();
}

function kpi(label, value, sub) {
  const body = [el('div', { class: 'kpi-value', text: String(value) }), el('div', { class: 'kpi-label', text: label })];
  if (sub) body.push(el('div', { class: 'kpi-sub', text: sub }));
  return el('div', { class: 'kpi' }, body);
}

// Spalten-Grafik: System → betroffene Systeme je Stufe → Capabilities → Prozesse → Organisationen
function impactGraphic(r) {
  const col = (title, items, coll, cls) => el('div', { class: 'impact-col' }, [
    el('h4', { text: `${title} (${items.length})` }),
    ...items.slice(0, 40).map((x) => el('a', { class: `impact-chip ${cls || ''}`, href: `#/item/${coll}/${x.id}`, text: x.name || x.title || '–' })),
    items.length > 40 ? el('span', { class: 'hint', text: `… und ${items.length - 40} weitere` }) : ''
  ]);
  const depths = [...new Set(r.affectedApps.map((a) => a.depth))];
  const cols = [col('System', [r.app], 'applications', 'impact-root')];
  depths.forEach((d) => cols.push(col(d === 1 ? 'Direkt betroffen' : `${d}. Stufe`, r.affectedApps.filter((a) => a.depth === d).map((a) => a.app), 'applications')));
  cols.push(col('Capabilities', r.capabilities.map((c) => c.item), 'capabilities', 'impact-cap'));
  cols.push(col('Prozesse', r.processes.map((p) => p.item), 'processes', 'impact-proc'));
  cols.push(col('Organisationen', r.organizations, 'organizations', 'impact-org'));
  return el('div', { class: 'impact-graphic' }, cols.flatMap((c, i) => (i ? [el('div', { class: 'impact-arrow', text: '→' }), c] : [c])));
}

// ---------------------------------------------------------------- 2 Datenqualität & Aktualität
function allItems() {
  return FACT_SHEETS.filter((s) => s.collection !== 'zielbilder')
    .flatMap((sheet) => store.list(sheet.collection).map((item) => ({ sheet, item, c: completeness(item, sheet), f: freshness(item) })));
}

function quality(rows) {
  if (!rows.length) return { score: null, fresh: null };
  const score = Math.round(rows.reduce((s, r) => s + r.c.score, 0) / rows.length);
  const fresh = Math.round((rows.filter((r) => r.f.state === 'ok').length / rows.length) * 100);
  return { score, fresh };
}

// Domain eines Objekts: über das Segment (Applikationen, Segmente) bzw. die Domain selbst
function domainOf(row, segments, domains) {
  const { sheet, item } = row;
  if (sheet.collection === 'domains') return item;
  if (sheet.collection === 'segments') return domains.find((d) => d.id === item.domainId) || null;
  if (item.segmentId) return domainOfSegment(item.segmentId, segments, domains);
  if (item.applicationId) {
    const app = store.get('applications', item.applicationId);
    if (app && app.segmentId) return domainOfSegment(app.segmentId, segments, domains);
  }
  return null;
}

export function renderDataQuality(container) {
  const w = view('Datenqualität & Aktualität', `Vollständigkeit der Pflichtfelder und Aktualität: Ein Objekt gilt als veraltet, wenn es länger als ${CONFIRM_MONTHS} Monate nicht bestätigt wurde. Bestätigen kann man im Steckbrief («Angaben bestätigen»).`);
  const rows = allItems();
  const me = (store.getUser() || '').toLowerCase();
  const segments = store.list('segments');
  const domains = store.list('domains');
  const total = quality(rows);
  w.appendChild(el('div', { class: 'kpis' }, [
    kpi('Ø Vollständigkeit', total.score === null ? '–' : `${total.score} %`),
    kpi('Aktuell bestätigt', total.fresh === null ? '–' : `${total.fresh} %`, `${rows.filter((r) => r.f.state === 'stale').length} veraltet, ${rows.filter((r) => r.f.state === 'never').length} nie bestätigt`),
    kpi('Ohne Verantwortliche', rows.filter((r) => !r.item.responsible).length)
  ]));

  // Meine offenen Punkte
  const mine = rows.filter((r) => me && String(r.item.responsible || '').toLowerCase().split(/[,;]\s*/).some((n) => n.trim() === me) && (r.c.score < 100 || r.f.state !== 'ok'));
  const mineBox = el('div', { class: 'fs-panel', id: 'myOpenItems' }, [el('h3', { text: `Meine offenen Punkte (${mine.length})` })]);
  mineBox.appendChild(mine.length ? table(['Objekt', 'Typ', 'Fehlt', 'Aktualität', ''], mine.map((r) => el('tr', {}, [
    el('td', {}, [itemLink(r.sheet.collection, r.item)]),
    el('td', { text: r.sheet.label }),
    el('td', { text: r.c.missing.join(', ') || '–' }),
    el('td', { text: r.f.label }),
    el('td', {}, [canEdit() ? confirmButton(r, () => renderAgain(container)) : ''])
  ]))) : el('p', { class: 'hint', text: me ? `Keine offenen Punkte für «${store.getUser()}» (Feld Verantwortlich).` : 'Nicht angemeldet.' }));
  w.appendChild(mineBox);

  // je Typ
  const byType = FACT_SHEETS.filter((s) => s.collection !== 'zielbilder').map((sheet) => ({ sheet, rows: rows.filter((r) => r.sheet === sheet) }));
  w.appendChild(el('h3', { text: 'Je Bereich' }));
  w.appendChild(table(['Bereich', 'Anzahl', 'Ø Vollständigkeit', 'Aktuell', 'Ohne Verantwortliche', 'Pflichtfelder'], byType.map(({ sheet, rows: rs }) => {
    const q = quality(rs);
    return el('tr', {}, [
      el('td', {}, [el('a', { href: `#${sheet.route}`, text: sheet.plural })]),
      el('td', { text: String(rs.length) }),
      el('td', {}, [q.score === null ? '–' : scoreBar(q.score)]),
      el('td', {}, [q.fresh === null ? '–' : scoreBar(q.fresh)]),
      el('td', { text: String(rs.filter((r) => !r.item.responsible).length) }),
      el('td', { class: 'small', text: requiredKeys(sheet).map((k) => fieldLabel(sheet, k)).join(', ') })
    ]);
  }), 'dq-types'));

  // je Domain
  const domainRows = [...domains.map((d) => ({ name: d.name, rows: rows.filter((r) => (domainOf(r, segments, domains) || {}).id === d.id) })),
    { name: 'ohne Domain', rows: rows.filter((r) => !domainOf(r, segments, domains)) }].filter((d) => d.rows.length);
  w.appendChild(el('h3', { text: 'Score je Domain' }));
  w.appendChild(el('p', { class: 'hint', text: 'Zuordnung über das Segment (Applikationen, Segmente, KI-Systeme über ihre Applikation).' }));
  w.appendChild(table(['Domain', 'Objekte', 'Ø Vollständigkeit', 'Aktuell'], domainRows.map((d) => {
    const q = quality(d.rows);
    return el('tr', {}, [el('td', { text: d.name }), el('td', { text: String(d.rows.length) }), el('td', {}, [scoreBar(q.score)]), el('td', {}, [scoreBar(q.fresh)])]);
  }), 'dq-domains'));

  // je verantwortliche Person
  const people = new Map();
  rows.forEach((r) => {
    const names = String(r.item.responsible || '').split(/[,;]\s*/).map((n) => n.trim()).filter(Boolean);
    (names.length ? names : ['(niemand)']).forEach((n) => { if (!people.has(n)) people.set(n, []); people.get(n).push(r); });
  });
  w.appendChild(el('h3', { text: 'Score je verantwortliche Person' }));
  w.appendChild(table(['Person', 'Objekte', 'Ø Vollständigkeit', 'Aktuell', 'Offene Punkte'], [...people.entries()].sort((a, b) => quality(a[1]).score - quality(b[1]).score).map(([n, rs]) => {
    const q = quality(rs);
    return el('tr', {}, [el('td', { text: n }), el('td', { text: String(rs.length) }), el('td', {}, [scoreBar(q.score)]), el('td', {}, [scoreBar(q.fresh)]),
      el('td', { text: String(rs.filter((r) => r.c.score < 100 || r.f.state !== 'ok').length) })]);
  }), 'dq-people'));

  // Grösste Lücken
  const worst = rows.filter((r) => r.c.score < 100).sort((a, b) => a.c.score - b.c.score).slice(0, 30);
  w.appendChild(el('h3', { text: 'Grösste Lücken' }));
  w.appendChild(table(['Objekt', 'Typ', 'Vollständigkeit', 'Fehlt'], worst.map((x) => el('tr', {}, [
    el('td', {}, [itemLink(x.sheet.collection, x.item)]), el('td', { text: x.sheet.label }), el('td', {}, [scoreBar(x.c.score)]), el('td', { text: x.c.missing.join(', ') })
  ]))));

  // Veraltet
  const stale = rows.filter((r) => r.f.state === 'stale').slice(0, 50);
  if (stale.length) {
    w.appendChild(el('h3', { text: `Veraltet (länger als ${CONFIRM_MONTHS} Monate nicht bestätigt)` }));
    w.appendChild(table(['Objekt', 'Typ', 'Verantwortlich', 'Bestätigt am'], stale.map((r) => el('tr', {}, [
      el('td', {}, [itemLink(r.sheet.collection, r.item)]), el('td', { text: r.sheet.label }), el('td', { text: r.item.responsible || '–' }), el('td', { text: formatDate(r.item.confirmedAt) })
    ]))));
  }

  if (canEdit()) w.appendChild(requiredFieldsEditor(() => renderAgain(container)));
  container.appendChild(w);
}

function renderAgain(container) {
  container.innerHTML = '';
  renderDataQuality(container);
}

function fieldLabel(sheet, key) {
  return (sheet.fields.find((f) => f.key === key) || COMMON_FIELDS.find((f) => f.key === key) || { label: key }).label;
}

function confirmButton(row, after) {
  const b = el('button', { class: 'btn small', text: 'Bestätigen' });
  b.addEventListener('click', () => { store.confirm(row.sheet.collection, row.item.id); notify('Bestätigt.', 'success'); after(); });
  return b;
}

// Pflichtfelder je Typ festlegen (gilt für den ganzen Mandanten)
function requiredFieldsEditor(after) {
  const sheets = FACT_SHEETS.filter((s) => s.collection !== 'zielbilder');
  const sel = el('select', { id: 'reqType' }, sheets.map((s) => el('option', { value: s.collection, text: s.plural })));
  const boxes = el('div', { class: 'req-fields' });
  const panel = el('details', { class: 'fs-panel', id: 'requiredFields' }, [
    el('summary', { text: 'Pflichtfelder je Typ festlegen' }),
    el('p', { class: 'hint', text: 'Welche Felder zählen für die Vollständigkeit? Gilt für alle Benutzer dieses Mandanten.' }),
    el('div', { class: 'inline-form' }, [sel]), boxes
  ]);
  function draw() {
    const sheet = sheetFor(sel.value);
    const current = new Set(requiredKeys(sheet));
    const fields = [...sheet.fields.filter((f) => !f.readonly), ...COMMON_FIELDS.filter((f) => f.key === 'responsible' || f.key === 'accountable')];
    boxes.innerHTML = '';
    fields.forEach((f) => {
      const cb = el('input', { type: 'checkbox', value: f.key });
      cb.checked = current.has(f.key);
      boxes.appendChild(el('label', { class: 'check' }, [cb, ` ${f.label}`]));
    });
    const save = el('button', { class: 'btn small', text: 'Speichern' });
    const reset = el('button', { class: 'btn small secondary', text: 'Standard' });
    save.addEventListener('click', () => {
      const keys = [...boxes.querySelectorAll('input:checked')].map((c) => c.value);
      if (!keys.length) { notify('Mindestens ein Feld wählen.', 'error'); return; }
      const map = { ...(store.getSettings().requiredFields || {}), [sheet.collection]: keys };
      store.setSettings({ requiredFields: map });
      notify('Pflichtfelder gespeichert.', 'success');
      after();
    });
    reset.addEventListener('click', () => {
      const map = { ...(store.getSettings().requiredFields || {}) };
      delete map[sheet.collection];
      store.setSettings({ requiredFields: map });
      notify(`Standard: ${defaultRequiredKeys(sheet).length} Felder.`, 'success');
      after();
    });
    boxes.appendChild(el('div', { class: 'form-actions' }, [save, reset]));
  }
  sel.addEventListener('change', draw);
  draw();
  return panel;
}

// ---------------------------------------------------------------- 5 Verträge & Fristen
export function noticeDeadline(contractEnd, noticeMonths) {
  if (!contractEnd) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(contractEnd));
  if (!m) return null;
  // Monate abziehen; gibt es den Tag im Zielmonat nicht (31.06.), gilt der letzte Tag des Monats
  const total = Number(m[1]) * 12 + Number(m[2]) - 1 - (Number(noticeMonths) || 0);
  const y = Math.floor(total / 12);
  const mon = total % 12;
  const last = new Date(Date.UTC(y, mon + 1, 0)).getUTCDate();
  const day = Math.min(Number(m[3]), last);
  return `${y}-${String(mon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function contractRows() {
  const out = [];
  store.list('applications').filter((a) => a.lifecycleStatus !== 'Retired').forEach((a) => {
    if (!a.contractEnd && !a.licenseCost) return;
    const vendors = (a.vendorIds || []).map((id) => store.get('vendors', id)).filter(Boolean);
    out.push({ coll: 'applications', item: a, kind: 'Applikation', vendor: vendors.map((v) => v.name).join(', '), end: a.contractEnd, months: a.noticeMonths, cost: Number(a.licenseCost) || 0 });
  });
  store.list('vendors').forEach((v) => {
    if (!v.contractEnd) return;
    out.push({ coll: 'vendors', item: v, kind: 'Vendor', vendor: v.name, end: v.contractEnd, months: v.noticeMonths, cost: Number(v.annualCost) || 0 });
  });
  out.forEach((r) => { r.deadline = noticeDeadline(r.end, r.months); });
  return out.sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')));
}

function deadlineState(deadline, today) {
  if (!deadline) return { cls: '', label: 'ohne Datum' };
  const days = Math.round((new Date(deadline) - today) / 86400000);
  if (days < 0) return { cls: 'Critical', label: `verpasst (${-days} Tage)` };
  if (days <= 90) return { cls: 'High', label: `in ${days} Tagen` };
  if (days <= 180) return { cls: 'Medium', label: `in ${Math.round(days / 30)} Monaten` };
  return { cls: 'Low', label: `in ${Math.round(days / 30)} Monaten` };
}

export function renderContracts(container) {
  const w = view('Verträge & Fristen', 'Vertragsende, Kündigungsfrist und Lizenzkosten je Applikation und Vendor. Kündigungstermin = Vertragsende minus Kündigungsfrist. Erfassung im Steckbrief (Gruppe Vertrag).');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rows = contractRows();
  const soon = rows.filter((r) => r.deadline && new Date(r.deadline) >= today && (new Date(r.deadline) - today) / 86400000 <= 180);
  const missed = rows.filter((r) => r.deadline && new Date(r.deadline) < today && new Date(r.end) >= today);
  w.appendChild(el('div', { class: 'kpis' }, [
    kpi('Verträge erfasst', rows.filter((r) => r.end).length),
    kpi('Kündigungstermin in 6 Monaten', soon.length),
    kpi('Termin verpasst, Vertrag läuft', missed.length),
    kpi('Lizenzkosten pro Jahr', formatCurrency(rows.filter((r) => r.coll === 'applications').reduce((s, r) => s + r.cost, 0)))
  ]));

  // Kalender: nächste 24 Monate, je Monat die Kündigungstermine
  const cal = el('div', { class: 'contract-calendar', id: 'contractCalendar' });
  for (let i = 0; i < 24; i += 1) {
    const m = new Date(today.getFullYear(), today.getMonth() + i, 1);
    const key = m.toISOString().slice(0, 7);
    const local = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    const due = rows.filter((r) => r.deadline && r.deadline.slice(0, 7) === local);
    cal.appendChild(el('div', { class: `cal-month${due.length ? ' has' : ''}`, 'data-month': key }, [
      el('div', { class: 'cal-head', text: m.toLocaleDateString('de-CH', { month: 'short', year: 'numeric' }) }),
      ...due.map((r) => el('a', { class: 'cal-entry', href: `#/item/${r.coll}/${r.item.id}`, title: `Vertragsende ${formatDate(r.end)}`, text: `${r.deadline.slice(8, 10)}. ${r.item.name}` }))
    ]));
  }
  w.appendChild(el('h3', { text: 'Kündigungskalender (24 Monate)' }));
  w.appendChild(cal);

  w.appendChild(el('h3', { text: 'Alle Verträge' }));
  w.appendChild(rows.length ? table(['Objekt', 'Art', 'Vendor', 'Vertragsende', 'Kündigungsfrist', 'Kündigen bis', 'Status', 'Kosten/Jahr'], rows.map((r) => {
    const st = deadlineState(r.deadline, today);
    return el('tr', {}, [
      el('td', {}, [itemLink(r.coll, r.item)]), el('td', { text: r.kind }), el('td', { text: r.vendor || '–' }),
      el('td', { text: formatDate(r.end) || '–' }), el('td', { text: r.months ? `${r.months} Mt.` : '–' }),
      el('td', { text: formatDate(r.deadline) || '–' }), el('td', {}, [r.deadline ? badge(st.label, st.cls) : '–']),
      el('td', { text: r.cost ? formatCurrency(r.cost) : '–' })
    ]);
  }), 'contracts-table') : el('p', { class: 'hint', text: 'Noch keine Verträge erfasst.' }));

  // Kosten je Capability (Betriebs- und Lizenzkosten anteilig auf die zugeordneten Capabilities verteilt)
  const capCost = new Map();
  store.list('applications').filter((a) => a.lifecycleStatus !== 'Retired').forEach((a) => {
    const caps = a.capabilityIds || [];
    const cost = (Number(a.annualCost) || 0) + (Number(a.licenseCost) || 0);
    if (!caps.length || !cost) return;
    caps.forEach((id) => {
      const e = capCost.get(id) || { cost: 0, apps: [] };
      e.cost += cost / caps.length;
      e.apps.push(a);
      capCost.set(id, e);
    });
  });
  const capRows = [...capCost.entries()].map(([id, e]) => ({ cap: store.get('capabilities', id), ...e })).filter((r) => r.cap).sort((a, b) => b.cost - a.cost);
  w.appendChild(el('h3', { text: 'Kosten je Capability' }));
  w.appendChild(el('p', { class: 'hint', text: 'Jährliche Betriebs- und Lizenzkosten der Applikationen, gleichmässig auf ihre Capabilities verteilt.' }));
  w.appendChild(capRows.length ? table(['Capability', 'Kosten/Jahr', 'Applikationen'], capRows.map((r) => el('tr', {}, [
    el('td', {}, [itemLink('capabilities', r.cap)]), el('td', { text: formatCurrency(Math.round(r.cost)) }),
    el('td', {}, r.apps.flatMap((a, i) => [i ? ', ' : '', itemLink('applications', a)]))
  ])), 'cap-costs') : el('p', { class: 'hint', text: 'Keine Kosten erfasst.' }));
  container.appendChild(w);
}

// ---------------------------------------------------------------- 6 Regulatorik Energie
export const REG_FIELDS = [
  ['systemType', 'IT/OT'], ['protectionNeed', 'Schutzbedarf'], ['ictLevel', 'Schutzniveau IKT-Minimalstandard'],
  ['criticalInfrastructure', 'Kritische Infrastruktur'], ['rtoHours', 'RTO'], ['rpoHours', 'RPO'], ['emergencyContact', 'Notfall-Kontakt'],
  ['responsible', 'Verantwortlich']
];

export function isCritical(a) {
  return a.criticalInfrastructure === 'Ja' || a.protectionNeed === 'Sehr hoch' || a.businessCriticality === 'Critical';
}

export function regulatoryGaps(a) {
  return REG_FIELDS.filter(([k]) => a[k] === undefined || a[k] === null || a[k] === '').map(([, l]) => l);
}

export function renderRegulatory(container) {
  const w = view('Regulatorik Energie', 'Kritische Systeme mit Schutzbedarf, Schutzniveau nach IKT-Minimalstandard (A/B/C), RTO/RPO, IT/OT und Notfall-Kontakt. Die Lückenliste zeigt, wo für die Meldepflicht bei Cyberangriffen (ISG, Meldung an das BACS innert 24 Stunden) Angaben fehlen. Kritisch = kritische Infrastruktur «Ja», Schutzbedarf «Sehr hoch» oder Geschäftskritikalität «Critical».');
  const apps = store.list('applications').filter((a) => a.lifecycleStatus !== 'Retired');
  const critical = sortByName(apps.filter(isCritical));
  const gaps = critical.map((a) => ({ a, gaps: regulatoryGaps(a) })).filter((r) => r.gaps.length);
  w.appendChild(el('div', { class: 'kpis' }, [
    kpi('Kritische Systeme', critical.length, `${apps.length} Applikationen im Einsatz`),
    kpi('davon OT', critical.filter((a) => a.systemType === 'OT').length),
    kpi('Mit Lücken', gaps.length),
    kpi('Ohne Notfall-Kontakt', critical.filter((a) => !a.emergencyContact).length)
  ]));
  w.appendChild(el('h3', { text: 'Kritische Systeme' }));
  w.appendChild(critical.length ? table(['System', 'IT/OT', 'Schutzbedarf', 'Schutzniveau', 'Krit. Infrastruktur', 'RTO', 'RPO', 'Notfall-Kontakt'], critical.map((a) => el('tr', {}, [
    el('td', {}, [itemLink('applications', a)]), el('td', { text: a.systemType || '–' }), el('td', { text: a.protectionNeed || '–' }),
    el('td', { text: a.ictLevel || '–' }), el('td', { text: a.criticalInfrastructure || '–' }),
    el('td', { text: a.rtoHours ? `${a.rtoHours} h` : '–' }), el('td', { text: a.rpoHours ? `${a.rpoHours} h` : '–' }),
    el('td', { text: a.emergencyContact || '–' })
  ])), 'critical-systems') : el('p', { class: 'hint', text: 'Keine kritischen Systeme markiert.' }));
  w.appendChild(el('h3', { text: 'Lückenliste Meldepflicht' }));
  w.appendChild(gaps.length ? table(['System', 'Fehlende Angaben'], gaps.map((r) => el('tr', {}, [
    el('td', {}, [itemLink('applications', r.a)]), el('td', { text: r.gaps.join(', ') })
  ])), 'reg-gaps') : el('p', { class: 'hint', text: 'Keine Lücken bei den kritischen Systemen.' }));
  const unclassified = apps.filter((a) => !a.protectionNeed && !a.criticalInfrastructure);
  if (unclassified.length) {
    w.appendChild(el('h3', { text: `Noch nicht eingestuft (${unclassified.length})` }));
    w.appendChild(el('p', { class: 'hint', text: 'Ohne Schutzbedarf und ohne Angabe zur kritischen Infrastruktur.' }));
    w.appendChild(el('ul', { class: 'compact-list' }, sortByName(unclassified).map((a) => el('li', {}, [itemLink('applications', a)]))));
  }
  container.appendChild(w);
}
