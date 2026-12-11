// Szenarien (Marktanalyse 11.12.2026, Vorschlag 13): Kopie des Ist anlegen, im Szenario-Modus mit allen Ansichten
// bearbeiten, mit dem Ist vergleichen und übernehmen (Admin; Drei-Wege-Abgleich mit Konfliktprüfung auf dem Server).
import { api, ApiError } from '../api.js';
import { store } from '../store.js';
import { el, formatDate } from '../helpers.js';
import { notify } from '../notify.js';
import { sheetFor, COMMON_FIELDS } from '../schema.js';

const fmtTs = (ts) => (ts ? formatDate(new Date(ts * 1000).toISOString()) : '–');
const label = (coll) => (sheetFor(coll) || { plural: coll }).plural;

function fieldLabel(coll, key) {
  const sheet = sheetFor(coll);
  const f = (sheet && sheet.fields.find((x) => x.key === key)) || COMMON_FIELDS.find((x) => x.key === key);
  return f ? f.label : key;
}

function show(value) {
  if (value === undefined || value === null || value === '') return '–';
  if (Array.isArray(value)) return `${value.length} Einträge`;
  if (typeof value === 'object') return '…';
  return String(value).length > 60 ? `${String(value).slice(0, 59)}…` : String(value);
}

// Umschalten zwischen Ist und Szenario lädt die App neu, damit alle Ansichten den gewählten Stand zeigen.
export function switchTo(id) {
  if (store.hasUnsavedChanges() && !confirm('Es werden noch Änderungen gespeichert. Trotzdem wechseln?')) return;
  store.setScenario(id);
  location.hash = id ? '#/' : '#/scenarios';
  location.reload();
}

export function scenarioBanner() {
  const s = store.scenario();
  if (!s) return null;
  return el('div', { class: 'scenario-banner', id: 'scenarioBanner' }, [
    el('strong', { text: `Szenario «${s.name}»` }),
    s.status === 'offen' ? ' – Änderungen betreffen nur das Szenario, nicht das Ist. ' : ' – bereits übernommen, nur lesen. ',
    el('a', { href: '#/scenarios', text: 'Vergleichen' }), ' · ',
    el('button', { class: 'btn small keep', text: 'Zurück zum Ist', onclick: () => switchTo(null) })
  ]);
}

export function createScenariosView(tenant) {
  const canEdit = tenant.role !== 'viewer';
  const isAdmin = tenant.role === 'admin';
  return function render(container) {
    const w = el('div', { class: 'view' });
    w.appendChild(el('h2', { text: 'Szenarien' }));
    w.appendChild(el('p', { class: 'hint', text: 'Ein Szenario ist eine Kopie des aktuellen Stands. Du bearbeitest es mit allen Ansichten wie das Ist, vergleichst es mit dem Ist und übernimmst es, wenn es entschieden ist. Übernehmen kann ein Admin; der bisherige Stand bleibt im Verlauf.' }));
    const current = store.scenario();
    w.appendChild(el('p', { class: 'scenario-mode' }, current
      ? [`Du bearbeitest gerade das Szenario «${current.name}». `, el('button', { class: 'btn small keep', text: 'Zurück zum Ist', onclick: () => switchTo(null) })]
      : ['Du arbeitest im Ist.']));

    if (canEdit && !current) {
      const name = el('input', { type: 'text', id: 'scenarioName', placeholder: 'Name, z. B. «Zielbild 2030 – Variante Cloud»', minlength: '2', required: 'true' });
      const desc = el('input', { type: 'text', id: 'scenarioDesc', placeholder: 'Beschreibung (optional)' });
      const form = el('form', { class: 'inline-form' }, [name, desc, el('button', { type: 'submit', class: 'btn primary', text: '+ Szenario aus Ist' })]);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (store.hasUnsavedChanges()) { notify('Es werden noch Änderungen gespeichert, bitte kurz warten.', 'error'); return; }
        try {
          await api.post(api.t('scenarios'), { name: name.value.trim(), description: desc.value.trim() });
          notify('Szenario angelegt.', 'success');
          load();
        } catch (err) { notify(err.message, 'error'); }
      });
      w.appendChild(form);
    }
    const listHost = el('div');
    const compareHost = el('div', { id: 'scenarioCompare' });
    w.append(listHost, compareHost);
    container.appendChild(w);

    async function load() {
      let res;
      try { res = await api.get(api.t('scenarios')); } catch (err) { notify(err.message, 'error'); return; }
      listHost.innerHTML = '';
      if (!res.scenarios.length) {
        listHost.appendChild(el('p', { class: 'hint', text: 'Noch keine Szenarien.' }));
        return;
      }
      listHost.appendChild(el('table', { class: 'data-table scenario-list' }, [
        el('thead', {}, [el('tr', {}, ['Szenario', 'Status', 'Änderungen', 'Angelegt', 'Zuletzt geändert', ''].map((h) => el('th', { text: h })))]),
        el('tbody', {}, res.scenarios.map((s) => {
          const total = Object.values(s.changes || {}).reduce((a, b) => a + b, 0);
          return el('tr', { 'data-id': String(s.id) }, [
            el('td', {}, [el('strong', { text: s.name }), s.description ? el('div', { class: 'hint', text: s.description }) : null]),
            el('td', { text: s.status }),
            el('td', { text: String(total) }),
            el('td', { text: `${fmtTs(s.createdAt)} ${s.createdBy || ''}` }),
            el('td', { text: `${fmtTs(s.updatedAt)} ${s.updatedBy || ''}` }),
            el('td', { class: 'nowrap' }, [
              current && current.id === s.id ? el('span', { class: 'badge status-active', text: 'in Bearbeitung' })
                : el('button', { class: 'btn small keep', text: s.status === 'offen' && canEdit ? 'Bearbeiten' : 'Ansehen', onclick: () => switchTo(s.id) }),
              ' ',
              el('button', { class: 'btn small keep', text: 'Mit Ist vergleichen', onclick: () => compare(s) }),
              ' ',
              isAdmin && s.status === 'offen' ? el('button', { class: 'btn small primary', text: 'Übernehmen', onclick: () => applyScenario(s) }) : null,
              ' ',
              canEdit && !(current && current.id === s.id) ? el('button', { class: 'btn small danger', text: 'Löschen', onclick: async () => {
                if (!confirm(`Szenario «${s.name}» löschen? Das Ist bleibt unverändert.`)) return;
                try { await api.del(api.t(`scenarios/${s.id}`)); load(); compareHost.innerHTML = ''; } catch (err) { notify(err.message, 'error'); }
              } }) : null
            ])
          ]);
        }))
      ]));
    }

    async function compare(s) {
      let res;
      try { res = await api.get(api.t(`scenarios/${s.id}/compare`)); } catch (err) { notify(err.message, 'error'); return; }
      compareHost.innerHTML = '';
      compareHost.appendChild(el('h3', { text: `Vergleich Ist ↔ «${s.name}»` }));
      if (res.istChanged) compareHost.appendChild(el('p', { class: 'hint', text: 'Das Ist wurde seit dem Anlegen des Szenarios geändert. Beim Übernehmen werden nur die Änderungen des Szenarios übertragen; was im Ist inzwischen dazukam, bleibt.' }));
      if (res.conflicts.length) {
        compareHost.appendChild(el('div', { class: 'fs-panel scenario-conflicts' }, [
          el('h4', { text: `${res.conflicts.length} Konflikt(e)` }),
          el('ul', {}, res.conflicts.map((c) => el('li', { text: `${label(c.collection)}: ${c.name}${c.field ? ` – ${fieldLabel(c.collection, c.field)}` : ''} (${c.reason})` })))
        ]));
      }
      const colls = Object.keys(res.diff);
      if (!colls.length) {
        compareHost.appendChild(el('p', { class: 'hint', text: 'Keine Unterschiede zum Ist.' }));
        return;
      }
      compareHost.appendChild(el('table', { class: 'data-table scenario-summary' }, [
        el('thead', {}, [el('tr', {}, ['Bereich', 'Neu', 'Entfernt', 'Geändert'].map((h) => el('th', { text: h })))]),
        el('tbody', {}, colls.map((k) => el('tr', {}, [el('td', { text: label(k) }),
          el('td', { text: String(res.diff[k].added.length) }), el('td', { text: String(res.diff[k].removed.length) }),
          el('td', { text: String(res.diff[k].changed.length) })])))
      ]));
      const rows = [];
      colls.forEach((k) => {
        const d = res.diff[k];
        d.added.forEach((x) => rows.push(el('tr', {}, [el('td', { text: label(k) }), el('td', { text: x.name }), el('td', { class: 'added', text: 'neu im Szenario' }), el('td', { text: '' })])));
        d.removed.forEach((x) => rows.push(el('tr', {}, [el('td', { text: label(k) }), el('td', { text: x.name }), el('td', { class: 'removed', text: 'im Szenario entfernt' }), el('td', { text: '' })])));
        d.changed.forEach((x) => rows.push(el('tr', {}, [el('td', { text: label(k) }), el('td', { text: x.name }), el('td', { class: 'changed', text: 'geändert' }),
          el('td', {}, x.fields.map((f) => el('div', { text: `${fieldLabel(k, f)}: ${show(x.before[f])} → ${show(x.after[f])}` })))])));
      });
      compareHost.appendChild(el('table', { class: 'data-table scenario-diff' }, [
        el('thead', {}, [el('tr', {}, ['Bereich', 'Objekt', 'Änderung', 'Details (Ist → Szenario)'].map((h) => el('th', { text: h })))]),
        el('tbody', {}, rows)
      ]));
    }

    async function applyScenario(s, force = false) {
      if (!force && !confirm(`Szenario «${s.name}» ins Ist übernehmen? Der bisherige Stand bleibt im Verlauf.`)) return;
      try {
        const res = await api.post(api.t(`scenarios/${s.id}/apply`), { force });
        notify(`Szenario übernommen${res.conflicts ? ` (${res.conflicts} Konflikte, Szenario gewinnt)` : ''}.`, 'success');
        if (!store.scenario()) await store.init();
        load();
        compare(s);
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.body && err.body.conflicts) {
          await compare(s);
          if (confirm(`${err.message} Die Konflikte stehen unten. Trotzdem übernehmen (Szenario gewinnt)?`)) applyScenario(s, true);
          return;
        }
        notify(err.message, 'error');
      }
    }

    load();
  };
}
