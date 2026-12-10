import { store } from '../store.js';
import { el, badge, sortedCapabilities, capabilityLabel, matrixGrid, segmentColor, segmentBadge, formatDate } from '../helpers.js';

let selectedZielbildId = null;

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Zielbild' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Zukünftige Applikations-Zuordnung je Capability als benanntes Zielbild.' }));

  const zielbilder = store.list('zielbilder');
  if (!selectedZielbildId && zielbilder.length) selectedZielbildId = zielbilder[0].id;

  const rerender = () => render(container);
  wrapper.appendChild(buildNewForm(rerender));

  if (zielbilder.length) {
    const select = el('select', {}, zielbilder.map((z) => {
      const opt = el('option', { value: z.id, text: `${z.name} (${z.targetDate ? formatDate(z.targetDate) : 'n/a'})` });
      if (z.id === selectedZielbildId) opt.selected = true;
      return opt;
    }));
    select.addEventListener('change', () => { selectedZielbildId = select.value; render(container); });
    wrapper.appendChild(el('div', { class: 'form-row' }, [el('label', { text: 'Zielbild' }), select]));

    wrapper.appendChild(el('button', {
      class: 'btn small danger',
      text: 'Zielbild löschen',
      onclick: () => {
        if (!confirm('Zielbild wirklich löschen?')) return;
        store.remove('zielbilder', selectedZielbildId);
        selectedZielbildId = null;
        render(container);
      }
    }));

    const zielbild = store.get('zielbilder', selectedZielbildId);
    if (zielbild) {
      wrapper.appendChild(buildLandscape(zielbild));
      wrapper.appendChild(buildEntryEditor(zielbild, () => render(container)));
    }
  } else {
    wrapper.appendChild(el('p', { class: 'hint', text: 'Noch kein Zielbild vorhanden.' }));
  }

  container.appendChild(wrapper);
}

function buildNewForm(onChange) {
  const nameInput = el('input', { type: 'text', placeholder: 'z.B. Zielbild 2028' });
  const dateInput = el('input', { type: 'date' });
  const form = el('form', { class: 'entity-form inline' }, [
    el('div', { class: 'form-row' }, [el('label', { text: 'Neues Zielbild: Name' }), nameInput]),
    el('div', { class: 'form-row' }, [el('label', { text: 'Zieldatum' }), dateInput]),
    el('button', { type: 'submit', class: 'btn primary', text: '+ Zielbild anlegen' })
  ]);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!nameInput.value.trim()) return;
    const z = store.add('zielbilder', { name: nameInput.value.trim(), targetDate: dateInput.value, entries: [] });
    selectedZielbildId = z.id;
    onChange();
  });
  return form;
}

function buildLandscape(zielbild) {
  const section = el('div', { class: 'view-section landscape-section' });
  section.appendChild(el('h3', { text: `Grafische Übersicht: ${zielbild.name}` }));
  section.appendChild(el('p', { class: 'hint', text: 'Ziel-Applikationen je Business Capability (Zeilen) und Segment (Spalten).' }));

  if (!zielbild.entries.length) {
    section.appendChild(el('p', { class: 'hint', text: 'Noch keine Zuordnungen für dieses Zielbild vorhanden – siehe Tabelle unten.' }));
    return section;
  }

  const allCapabilities = sortedCapabilities(store.list('capabilities'));
  const applications = store.list('applications');
  const segments = store.list('segments');

  const rows = allCapabilities.filter((cap) => zielbild.entries.some((e) => e.capabilityId === cap.id));
  const usedSegmentIds = new Set(
    zielbild.entries
      .map((e) => applications.find((a) => a.id === e.applicationId))
      .filter(Boolean)
      .map((a) => a.segmentId || '__none')
  );
  const columns = segments.filter((s) => usedSegmentIds.has(s.id));
  if (usedSegmentIds.has('__none')) columns.push({ id: '__none', name: 'Ohne Segment' });

  const grid = matrixGrid(
    columns.map((c) => c.name),
    rows.map((cap) => capabilityLabel(cap, allCapabilities)),
    (cell, ri, ci) => {
      const cap = rows[ri];
      const col = columns[ci];
      const matching = zielbild.entries.filter((e) => {
        if (e.capabilityId !== cap.id) return false;
        const app = applications.find((a) => a.id === e.applicationId);
        if (!app) return false;
        return col.id === '__none' ? !app.segmentId : app.segmentId === col.id;
      });
      if (!matching.length) {
        cell.appendChild(el('span', { class: 'hint', text: '–' }));
        return;
      }
      matching.forEach((e) => {
        const app = applications.find((a) => a.id === e.applicationId);
        const card = el('div', { class: 'landscape-card' });
        card.style.borderLeftColor = segmentColor(app.segmentId, segments);
        card.appendChild(el('div', { class: 'landscape-card-name', text: app.name }));
        card.appendChild(badge(app.lifecycleStatus, app.lifecycleStatus));
        if (e.note) card.appendChild(el('div', { class: 'hint', text: e.note }));
        cell.appendChild(card);
      });
    }
  );

  section.appendChild(el('div', { class: 'matrix-scroll' }, [grid]));
  return section;
}

function buildEntryEditor(zielbild, onChange) {
  const container = el('div', { class: 'zielbild-editor' });
  const capabilities = sortedCapabilities(store.list('capabilities'));
  const applications = store.list('applications');
  const segments = store.list('segments');

  function appOptionLabel(a) {
    const segment = segments.find((s) => s.id === a.segmentId);
    return segment ? `${a.name} (${segment.name})` : `${a.name} (ohne Segment)`;
  }

  const capSelect = el('select', {}, capabilities.map((c) => el('option', { value: c.id, text: capabilityLabel(c, capabilities) })));
  const appSelect = el('select', {}, applications.map((a) => el('option', { value: a.id, text: appOptionLabel(a) })));
  const noteInput = el('input', { type: 'text', placeholder: 'Notiz (optional)' });

  const addForm = el('form', { class: 'entity-form inline' }, [
    el('div', { class: 'form-row' }, [el('label', { text: 'Capability' }), capSelect]),
    el('div', { class: 'form-row' }, [el('label', { text: 'Ziel-Applikation' }), appSelect]),
    el('div', { class: 'form-row' }, [el('label', { text: 'Notiz' }), noteInput]),
    el('button', { type: 'submit', class: 'btn primary', text: '+ Zuordnung hinzufügen' })
  ]);
  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!capSelect.value || !appSelect.value) return;
    store.addZielbildEntry(zielbild.id, { capabilityId: capSelect.value, applicationId: appSelect.value, note: noteInput.value.trim() });
    onChange();
  });

  const table = el('table', { class: 'data-table' });
  table.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Capability' }), el('th', { text: 'Ziel-Applikation' }), el('th', { text: 'Segment' }), el('th', { text: 'Notiz' }), el('th', { text: '' })])]));
  const tbody = el('tbody');
  zielbild.entries.forEach((entry) => {
    const cap = capabilities.find((c) => c.id === entry.capabilityId);
    const app = applications.find((a) => a.id === entry.applicationId);
    const segment = app ? segments.find((s) => s.id === app.segmentId) : null;
    tbody.appendChild(el('tr', {}, [
      el('td', { text: cap ? capabilityLabel(cap, capabilities) : '–' }),
      el('td', { text: app ? app.name : '–' }),
      el('td', {}, segment ? [segmentBadge(segment.name, segment.id, segments)] : ['–']),
      el('td', { text: entry.note || '–' }),
      el('td', {}, [el('button', {
        class: 'btn small danger',
        text: 'Entfernen',
        onclick: () => { store.removeZielbildEntry(zielbild.id, entry.id); onChange(); }
      })])
    ]));
  });
  table.appendChild(tbody);

  container.appendChild(el('h3', { text: `Zuordnungen: ${zielbild.name}` }));
  container.appendChild(table);
  container.appendChild(addForm);
  return container;
}
