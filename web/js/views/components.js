import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge, eolUrgency, formatDate } from '../helpers.js';

const URGENCY_ORDER = ['Critical', 'Warning', 'OK', 'Unknown'];

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Obsoleszenz-Radar' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'IT-Komponenten (Datenbanken, Frameworks, Betriebssysteme), sortiert nach Dringlichkeit bis End-of-Life / End-of-Support.' }));

  const formHost = el('div', { class: 'form-host' });
  const tableHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Komponente', onclick: () => showForm(null) }));
  wrapper.appendChild(tableHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function renderTable() {
    tableHost.innerHTML = '';
    const components = store.list('components');
    const applications = store.list('applications');
    const sorted = [...components].sort((a, b) => {
      const relevantA = a.eolDate || a.eosDate;
      const relevantB = b.eolDate || b.eosDate;
      return URGENCY_ORDER.indexOf(eolUrgency(relevantA)) - URGENCY_ORDER.indexOf(eolUrgency(relevantB));
    });

    const table = el('table', { class: 'data-table' });
    table.appendChild(el('thead', {}, [
      el('tr', {}, [
        el('th', { text: 'Name' }),
        el('th', { text: 'Kategorie' }),
        el('th', { text: 'End-of-Life' }),
        el('th', { text: 'End-of-Support' }),
        el('th', { text: 'Dringlichkeit' }),
        el('th', { text: 'Genutzt von' }),
        el('th', { text: '' })
      ])
    ]));
    const tbody = el('tbody');
    sorted.forEach((c) => {
      const usedBy = applications.filter((a) => (a.componentIds || []).includes(c.id)).map((a) => a.name).join(', ');
      const urgency = eolUrgency(c.eolDate || c.eosDate);
      tbody.appendChild(el('tr', {}, [
        el('td', {}, [itemLink('components', c)]),
        el('td', { text: c.category }),
        el('td', { text: formatDate(c.eolDate) }),
        el('td', { text: formatDate(c.eosDate) }),
        el('td', {}, [badge(urgency, urgency)]),
        el('td', { text: usedBy || '–' }),
        el('td', {}, [
          el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(c) }),
          el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(c) })
        ])
      ]));
    });
    table.appendChild(tbody);
    tableHost.appendChild(table);
  }

  function onDelete(c) {
    if (!confirm(`"${c.name}" wirklich löschen?`)) return;
    store.remove('components', c.id);
    renderTable();
  }

  function showForm(component) {
    formHost.innerHTML = '';
    const isEdit = Boolean(component);
    const data = component || { name: '', category: store.COMPONENT_CATEGORIES[0], eolDate: '', eosDate: '', riskNotes: '' };

    const nameInput = el('input', { type: 'text', value: data.name, required: 'true' });
    const categorySelect = el('select', {}, store.COMPONENT_CATEGORIES.map((cat) => {
      const opt = el('option', { value: cat, text: cat });
      if (cat === data.category) opt.selected = true;
      return opt;
    }));
    const eolInput = el('input', { type: 'date', value: data.eolDate || '' });
    const eosInput = el('input', { type: 'date', value: data.eosDate || '' });
    const notesInput = el('textarea', { text: data.riskNotes });

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${component.name}` : 'Neue Komponente' }),
      formRow('Name', nameInput),
      formRow('Kategorie', categorySelect),
      formRow('End-of-Life', eolInput),
      formRow('End-of-Support', eosInput),
      formRow('Risiko-Notizen', notesInput),
      el('div', { class: 'form-actions' }, [
        el('button', { type: 'submit', class: 'btn primary', text: 'Save' }),
        el('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => { formHost.innerHTML = ''; } })
      ])
    ]);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        name: nameInput.value.trim(),
        category: categorySelect.value,
        eolDate: eolInput.value,
        eosDate: eosInput.value,
        riskNotes: notesInput.value.trim()
      };
      if (!payload.name) return;
      if (isEdit) store.update('components', component.id, payload);
      else store.add('components', payload);
      formHost.innerHTML = '';
      renderTable();
    });

    formHost.appendChild(form);
  }

  function formRow(labelText, inputEl) {
    return el('div', { class: 'form-row' }, [el('label', { text: labelText }), inputEl]);
  }

  renderTable();
}
