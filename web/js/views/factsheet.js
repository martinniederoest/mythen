// Generische Fact-Sheet-Seiten: Erfassung für die neuen Typen, Inventar über alle Typen und der Steckbrief je Objekt.
import { store } from '../store.js';
import { el, badge, formatDate, formatCurrency, multiSelectCheckboxes, getCheckedValues } from '../helpers.js';
import {
  FACT_SHEETS, COMMON_FIELDS, sheetFor, nameOf, getValue, setValue, completeness, incomingRelations, isFilled,
  depthOf, subtreeHeight, isDescendant, freshness, CONFIRM_MONTHS
} from '../schema.js';
import { contextDiagram } from './diagram.js';

export function itemLink(collection, item) {
  const sheet = sheetFor(collection);
  return el('a', { href: `#/item/${collection}/${item.id}`, class: 'fs-link', text: nameOf(item, sheet) || '(ohne Name)' });
}

function sortedByName(items, sheet) {
  return [...items].sort((a, b) => nameOf(a, sheet).localeCompare(nameOf(b, sheet), 'de'));
}

// ---- Anzeige eines Werts
export function displayValue(field, value) {
  if (!isFilled(value)) return el('span', { class: 'hint', text: '–' });
  if (field.kind === 'ref' || field.kind === 'refs') {
    const ids = Array.isArray(value) ? value : [value];
    const items = ids.map((id) => store.get(field.target, id)).filter(Boolean);
    if (!items.length) return el('span', { class: 'hint', text: '–' });
    const span = el('span');
    items.forEach((it, i) => {
      if (i) span.appendChild(document.createTextNode(', '));
      span.appendChild(itemLink(field.target, it));
    });
    return span;
  }
  if (field.kind === 'date') return el('span', { text: formatDate(value) });
  if (field.kind === 'number' && /kosten|budget/i.test(field.label)) return el('span', { text: formatCurrency(value) });
  if (field.kind === 'select') return valueBadge(String(value));
  if (field.kind === 'tags') return tagList(value);
  return el('span', { class: field.kind === 'textarea' ? 'pre-line' : '', text: String(value) });
}

// Farbe der Werte: bestehende Status-Farben, deutsche Werte der neuen Bereiche darauf abgebildet, sonst neutral.
const KNOWN_STATUS = new Set(['accepted', 'active', 'critical', 'done', 'eliminate', 'high', 'invest', 'low', 'medium',
  'migrate', 'mitigated', 'ok', 'open', 'phaseout', 'plan', 'planned', 'retired', 'tolerate', 'warning']);
const STATUS_MAP = {
  Geplant: 'Planned', 'Auf Kurs': 'Ok', 'Gefährdet': 'Warning', Verfehlt: 'Critical', Erreicht: 'Done',
  Standard: 'Ok', 'Zulässig': 'Low', Auslaufend: 'Warning', Verboten: 'Critical',
  'Öffentlich': 'Low', Intern: 'Medium', Vertraulich: 'High', 'Streng vertraulich': 'Critical', Ja: 'Warning'
};
export function valueBadge(value) {
  const status = STATUS_MAP[value] || value.replace(/[^A-Za-z]/g, '');
  return badge(value, KNOWN_STATUS.has(status.toLowerCase()) ? status : 'Unknown');
}

export function tagList(tags) {
  return el('span', { class: 'tag-list' }, (tags || []).map((t) => el('span', { class: 'tag', text: t })));
}

// ---- Eingabefelder
function fieldInput(field, value, ownId) {
  const id = `f-${field.key.replace('.', '-')}`;
  if (field.kind === 'refs') {
    const sheet = sheetFor(field.target);
    const items = sortedByName(store.list(field.target), sheet).filter((i) => i.id !== ownId)
      .map((i) => ({ id: i.id, name: nameOf(i, sheet) }));
    const box = multiSelectCheckboxes(items, value || [], id);
    return { node: box, read: () => getCheckedValues(box) };
  }
  if (field.kind === 'ref' || field.kind === 'select') {
    const select = el('select', { id });
    select.appendChild(el('option', { value: '', text: '–' }));
    if (field.kind === 'ref') {
      const sheet = sheetFor(field.target);
      const all = store.list(field.target);
      // Hierarchie mit Höchsttiefe (Prozesse: 3 Ebenen): nur Eltern, unter denen das Objekt samt Kindern Platz hat
      const fits = (i) => !field.maxDepth || (!isDescendant(all, i.id, ownId)
        && depthOf(all, i.id) + 1 + (ownId ? subtreeHeight(all, ownId) : 0) <= field.maxDepth);
      sortedByName(all, sheet).filter((i) => i.id !== ownId && fits(i))
        .forEach((i) => select.appendChild(el('option', { value: i.id, text: nameOf(i, sheet) })));
    } else {
      field.options.forEach((o) => select.appendChild(el('option', { value: o, text: o })));
    }
    select.value = value || (field.kind === 'select' && field.default ? field.default : '');
    return { node: select, read: () => select.value || (field.kind === 'ref' ? null : '') };
  }
  if (field.kind === 'textarea') {
    const ta = el('textarea', { id, rows: '3' });
    ta.value = value || '';
    return { node: ta, read: () => ta.value.trim() };
  }
  if (field.kind === 'tags') {
    const input = el('input', { id, type: 'text', placeholder: 'mit Komma trennen' });
    input.value = (value || []).join(', ');
    return { node: input, read: () => [...new Set(input.value.split(',').map((t) => t.trim()).filter(Boolean))] };
  }
  if (field.kind === 'int' || field.kind === 'number') {
    const attrs = { id, type: 'number', step: field.kind === 'int' ? '1' : 'any' };
    if (field.min !== undefined) attrs.min = String(field.min);
    if (field.max !== undefined) attrs.max = String(field.max);
    const input = el('input', attrs);
    input.value = value === '' || value === null || value === undefined ? '' : String(value);
    return { node: input, read: () => (input.value === '' ? (field.kind === 'number' ? 0 : '') : Number(input.value)) };
  }
  const input = el('input', { id, type: field.kind === 'date' ? 'date' : 'text' });
  input.value = value || '';
  if (field.required) input.required = true;
  return { node: input, read: () => input.value.trim() };
}

export function buildForm({ title, fields, item, onSubmit, onCancel }) {
  fields = fields.filter((f) => !f.readonly);
  const inputs = fields.map((f) => ({ field: f, ...fieldInput(f, item ? getValue(item, f.key) : undefined, item?.id) }));
  const form = el('form', { class: 'entity-form' }, [
    el('h3', { text: title }),
    ...inputs.map(({ field, node }) => el('div', { class: 'form-row' }, [
      el('label', { for: node.id || '', text: field.label + (field.required ? ' *' : '') }), node
    ])),
    el('div', { class: 'form-actions' }, [
      el('button', { type: 'submit', class: 'btn primary', text: 'Speichern' }),
      onCancel ? el('button', { type: 'button', class: 'btn', text: 'Abbrechen', onclick: onCancel }) : null
    ])
  ]);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const patch = {};
    for (const { field, read } of inputs) {
      const v = read();
      if (field.required && !isFilled(v)) {
        alertField(form, `${field.label} fehlt.`);
        return;
      }
      setValue(patch, field.key, v);
      if (field.key.includes('.')) {
        const outer = field.key.split('.')[0];
        patch[outer] = { ...(item ? item[outer] : {}), ...patch[outer] };
      }
    }
    onSubmit(patch);
  });
  return form;
}

function alertField(form, text) {
  let msg = form.querySelector('.form-error');
  if (!msg) {
    msg = el('p', { class: 'form-error', role: 'alert' });
    form.querySelector('.form-actions').before(msg);
  }
  msg.textContent = text;
}

function defaults(sheet) {
  const item = {};
  sheet.fields.forEach((f) => {
    if (f.kind === 'refs') setValue(item, f.key, []);
    else if (f.kind === 'ref') setValue(item, f.key, null);
    else if (f.kind === 'select') setValue(item, f.key, f.default || '');
    else if (f.kind === 'number') setValue(item, f.key, 0);
    else setValue(item, f.key, '');
  });
  item.tags = [];
  item.responsible = '';
  item.accountable = '';
  return item;
}

// Fortlaufende Nummer wie ADR-7 (höchste vorhandene Nummer + 1, nie wiederverwendet innerhalb der Daten)
export function nextCode(sheet) {
  const prefix = `${sheet.autoCode}-`;
  const max = Math.max(0, ...store.list(sheet.collection).map((i) => Number(String(i.code || '').startsWith(prefix) ? String(i.code).slice(prefix.length) : 0) || 0));
  return `${prefix}${max + 1}`;
}

// ---- Erfassungsseite für einen neuen Typ (Liste + Formular)
export function createFactSheetView(sheet) {
  const listFields = sheet.fields.filter((f) => f.key !== 'name' && f.key !== 'code' && f.kind !== 'textarea').slice(0, 4);
  return function render(container) {
    const wrapper = el('div', { class: 'view' });
    wrapper.appendChild(el('h2', { text: sheet.plural }));
    if (sheet.hint) wrapper.appendChild(el('p', { class: 'hint', text: sheet.hint }));
    const formHost = el('div', { class: 'form-host' });
    const listHost = el('div');
    wrapper.append(el('button', { class: 'btn primary', text: `+ ${sheet.label}`, onclick: () => showForm(null) }), formHost, listHost);
    container.appendChild(wrapper);

    function renderList() {
      listHost.innerHTML = '';
      const codeNo = (i) => Number(String(i.code || '').split('-')[1]) || 0;
      const items = sheet.autoCode ? [...store.list(sheet.collection)].sort((a, b) => codeNo(a) - codeNo(b))
        : sortedByName(store.list(sheet.collection), sheet);
      if (!items.length) {
        listHost.appendChild(el('p', { class: 'hint', text: 'Noch keine Einträge.' }));
        return;
      }
      listHost.appendChild(el('table', { class: 'data-table' }, [
        el('thead', {}, [el('tr', {}, ['Name', ...listFields.map((f) => f.label), 'Vollständigkeit', ''].map((h) => el('th', { text: h })))]),
        el('tbody', {}, items.map((item) => el('tr', {}, [
          el('td', {}, [item.code ? el('span', { class: 'badge fs-type', text: item.code }) : null, ' ', itemLink(sheet.collection, item)]),
          ...listFields.map((f) => el('td', {}, [displayValue(f, getValue(item, f.key))])),
          el('td', {}, [scoreBar(completeness(item, sheet).score)]),
          el('td', { class: 'nowrap' }, [
            el('button', { class: 'btn small', text: 'Bearbeiten', onclick: () => showForm(item) }),
            el('button', { class: 'btn small danger', text: 'Löschen', onclick: () => {
              if (!confirm(`"${nameOf(item, sheet)}" wirklich löschen? Verweise darauf werden entfernt.`)) return;
              store.remove(sheet.collection, item.id);
              renderList();
            } })
          ])
        ])))
      ]));
    }

    function showForm(item) {
      formHost.innerHTML = '';
      formHost.appendChild(buildForm({
        title: item ? `Bearbeiten: ${nameOf(item, sheet)}` : `Neu: ${sheet.label}`,
        fields: [...sheet.fields, ...COMMON_FIELDS],
        item,
        onCancel: () => { formHost.innerHTML = ''; },
        onSubmit: (patch) => {
          if (item) store.update(sheet.collection, item.id, patch);
          else store.add(sheet.collection, { ...defaults(sheet), ...(sheet.autoCode ? { code: nextCode(sheet) } : {}), ...patch });
          formHost.innerHTML = '';
          renderList();
        }
      }));
      formHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    renderList();
  };
}

export function scoreBar(score) {
  const cls = score >= 80 ? 'good' : score >= 50 ? 'mid' : 'low';
  return el('span', { class: 'score', title: `${score} % vollständig` }, [
    el('span', { class: `score-bar score-${cls}` }, [el('span', { class: 'score-fill', style: `width:${score}%` })]),
    el('span', { class: 'score-text', text: `${score} %` })
  ]);
}

// ---- Inventar: alle Objekte aller Typen mit Suche und Filtern
export function renderInventory(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Inventar' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Alle Objekte aller Bereiche an einem Ort. Ein Klick auf den Namen öffnet den Steckbrief mit Beziehungen, Tags, Verantwortlichen und Kommentaren.' }));

  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const search = el('input', { type: 'search', placeholder: 'Suchen (Name, Beschreibung, Tags) …', value: params.get('q') || '' });
  const typeSel = el('select', {}, [el('option', { value: '', text: 'Alle Typen' }), ...FACT_SHEETS.map((f) => el('option', { value: f.collection, text: f.plural }))]);
  typeSel.value = params.get('type') || '';
  const allTags = [...new Set(FACT_SHEETS.flatMap((f) => store.list(f.collection).flatMap((i) => i.tags || [])))].sort();
  const tagSel = el('select', {}, [el('option', { value: '', text: 'Alle Tags' }), ...allTags.map((t) => el('option', { value: t, text: t }))]);
  tagSel.value = params.get('tag') || '';
  const qualitySel = el('select', {}, [
    el('option', { value: '', text: 'Jede Vollständigkeit' }),
    el('option', { value: 'low', text: 'unter 50 %' }),
    el('option', { value: 'mid', text: '50–79 %' }),
    el('option', { value: 'good', text: 'ab 80 %' })
  ]);
  const noOwner = el('input', { type: 'checkbox', id: 'inv-noowner' });
  const filters = el('div', { class: 'inline-form' }, [search, typeSel, tagSel, qualitySel,
    el('label', { class: 'checkbox-label', for: 'inv-noowner' }, [noOwner, ' ohne Verantwortliche'])]);
  const count = el('p', { class: 'hint' });
  const host = el('div');
  wrapper.append(filters, count, host);
  container.appendChild(wrapper);

  function rows() {
    const q = search.value.trim().toLowerCase();
    const out = [];
    FACT_SHEETS.forEach((sheet) => {
      if (typeSel.value && typeSel.value !== sheet.collection) return;
      store.list(sheet.collection).forEach((item) => {
        if (tagSel.value && !(item.tags || []).includes(tagSel.value)) return;
        if (noOwner.checked && isFilled(item.responsible)) return;
        if (q) {
          const hay = [nameOf(item, sheet), item.description, item.owner, item.responsible, ...(item.tags || [])].join(' ').toLowerCase();
          if (!hay.includes(q)) return;
        }
        const c = completeness(item, sheet);
        const band = c.score >= 80 ? 'good' : c.score >= 50 ? 'mid' : 'low';
        if (qualitySel.value && qualitySel.value !== band) return;
        out.push({ sheet, item, c });
      });
    });
    return out.sort((a, b) => nameOf(a.item, a.sheet).localeCompare(nameOf(b.item, b.sheet), 'de'));
  }

  function draw() {
    const list = rows();
    count.textContent = `${list.length} Objekte`;
    host.innerHTML = '';
    host.appendChild(el('table', { class: 'data-table' }, [
      el('thead', {}, [el('tr', {}, ['Name', 'Typ', 'Verantwortlich', 'Tags', 'Vollständigkeit'].map((h) => el('th', { text: h })))]),
      el('tbody', {}, list.slice(0, 500).map(({ sheet, item, c }) => el('tr', {}, [
        el('td', {}, [itemLink(sheet.collection, item)]),
        el('td', { text: sheet.label }),
        el('td', { text: item.responsible || item.owner || '–' }),
        el('td', {}, [tagList(item.tags)]),
        el('td', { title: c.missing.length ? `Fehlt: ${c.missing.join(', ')}` : 'vollständig' }, [scoreBar(c.score)])
      ])))
    ]));
  }
  [search, typeSel, tagSel, qualitySel, noOwner].forEach((n) => n.addEventListener('input', draw));
  draw();
}

// ---- Steckbrief eines Objekts: #/item/<collection>/<id>
export function renderItem(container) {
  const [, , collection, id] = location.hash.slice(1).split('?')[0].split('/');
  const sheet = sheetFor(collection);
  const item = sheet ? store.get(collection, id) : null;
  const wrapper = el('div', { class: 'view' });
  container.appendChild(wrapper);
  if (!item) {
    wrapper.appendChild(el('h2', { text: 'Nicht gefunden' }));
    wrapper.appendChild(el('p', { class: 'hint', text: 'Dieses Objekt gibt es nicht (mehr).' }));
    return;
  }
  const c = completeness(item, sheet);
  wrapper.appendChild(el('p', { class: 'breadcrumb' }, [
    el('a', { href: `#${sheet.route}`, text: sheet.plural }), ' › ', el('a', { href: '#/inventory', text: 'Inventar' })
  ]));
  wrapper.appendChild(el('h2', {}, [nameOf(item, sheet), ' ', el('span', { class: 'badge fs-type', text: sheet.label })]));
  const fresh = freshness(item);
  wrapper.appendChild(el('div', { class: 'fs-quality' }, [
    scoreBar(c.score),
    c.missing.length ? el('span', { class: 'hint', text: ` Fehlt: ${c.missing.join(', ')}` }) : el('span', { class: 'ok', text: ' vollständig' }),
    el('span', { class: `fresh fresh-${fresh.state}`, text: ` · ${fresh.label}` }),
    el('button', { class: 'btn small confirm-btn', text: 'Angaben bestätigen', title: `Bestätigt, dass die Angaben aktuell sind (gilt ${CONFIRM_MONTHS} Monate)`, onclick: () => {
      store.confirm(collection, id);
      window.dispatchEvent(new Event('hashchange'));
    } })
  ]));
  if (collection === 'applications') wrapper.appendChild(contextDiagram(item));

  const grid = el('div', { class: 'fs-grid' });
  const attrs = el('table', { class: 'data-table fs-attrs' }, [
    el('tbody', {}, [...sheet.fields, ...COMMON_FIELDS].map((f) => el('tr', {}, [
      el('th', { text: f.label }), el('td', {}, [displayValue(f, getValue(item, f.key))])
    ])))
  ]);
  const incoming = incomingRelations(store.snapshot(), collection, id);
  const rel = el('div', { class: 'fs-panel' }, [
    el('h3', { text: `Verweise auf dieses Objekt (${incoming.length})` }),
    incoming.length
      ? el('ul', { class: 'fs-rel' }, incoming.map((r) => el('li', {}, [
        el('span', { class: 'hint', text: `${r.sheet.label} · ${r.field.label}: ` }), itemLink(r.sheet.collection, r.item)
      ])))
      : el('p', { class: 'hint', text: 'Keine.' })
  ]);
  grid.append(el('div', { class: 'fs-panel' }, [el('h3', { text: 'Attribute' }), attrs]), rel);
  wrapper.appendChild(grid);

  // Bearbeiten: neue Typen vollständig, bestehende Typen die Zusatzattribute (übrige Felder auf ihrer Seite)
  const editable = sheet.generic ? [...sheet.fields, ...COMMON_FIELDS] : [...sheet.fields.filter((f) => f.extra), ...COMMON_FIELDS];
  const editHost = el('div', { class: 'form-host' });
  wrapper.appendChild(el('div', { class: 'form-actions' }, [
    el('button', { class: 'btn primary', text: sheet.generic ? 'Bearbeiten' : 'Zusatzangaben bearbeiten', onclick: () => {
      editHost.innerHTML = '';
      editHost.appendChild(buildForm({
        title: `Bearbeiten: ${nameOf(item, sheet)}`,
        fields: editable,
        item,
        onCancel: () => { editHost.innerHTML = ''; },
        onSubmit: (patch) => { store.update(collection, id, patch); window.dispatchEvent(new Event('hashchange')); }
      }));
    } }),
    sheet.generic ? null : el('a', { class: 'btn', href: `#${sheet.route}`, text: `Übrige Felder auf «${sheet.plural}» bearbeiten` })
  ]));
  wrapper.appendChild(editHost);

  // Kommentare
  const comments = el('div', { class: 'fs-panel' }, [el('h3', { text: 'Kommentare' })]);
  (item.comments || []).forEach((cm) => {
    comments.appendChild(el('div', { class: 'comment' }, [
      el('div', { class: 'hint', text: `${cm.author || '–'} · ${new Date(cm.ts).toLocaleString('de-CH')}` }),
      el('div', { class: 'pre-line', text: cm.text }),
      el('button', { class: 'btn small danger', text: 'Löschen', onclick: () => {
        if (!confirm('Kommentar löschen?')) return;
        store.removeComment(collection, id, cm.id);
        window.dispatchEvent(new Event('hashchange'));
      } })
    ]));
  });
  if (!(item.comments || []).length) comments.appendChild(el('p', { class: 'hint', text: 'Noch keine Kommentare.' }));
  const ta = el('textarea', { rows: '2', placeholder: 'Kommentar schreiben …' });
  const cform = el('form', { class: 'entity-form comment-form' }, [ta, el('div', { class: 'form-actions' }, [el('button', { type: 'submit', class: 'btn primary', text: 'Kommentieren' })])]);
  cform.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!ta.value.trim()) return;
    store.addComment(collection, id, ta.value.trim());
    window.dispatchEvent(new Event('hashchange'));
  });
  comments.appendChild(cform);
  wrapper.appendChild(comments);
}
