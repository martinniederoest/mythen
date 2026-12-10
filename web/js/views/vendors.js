import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge, formatCurrency, formatDate } from '../helpers.js';

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Vendor Management' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Übersicht aller IT-Dienstleister zur Reduzierung von Verträgen und Komplexität.' }));

  const formHost = el('div', { class: 'form-host' });
  const tableHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Vendor', onclick: () => showForm(null) }));
  wrapper.appendChild(tableHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function renderTable() {
    tableHost.innerHTML = '';
    const vendors = store.list('vendors');
    const applications = store.list('applications');

    const table = el('table', { class: 'data-table' });
    table.appendChild(el('thead', {}, [
      el('tr', {}, [
        el('th', { text: 'Name' }),
        el('th', { text: 'Kritikalität' }),
        el('th', { text: 'Qualität' }),
        el('th', { text: 'Vertragsende' }),
        el('th', { text: 'Jahreskosten' }),
        el('th', { text: 'Applikationen' }),
        el('th', { text: '' })
      ])
    ]));
    const tbody = el('tbody');
    vendors.forEach((v) => {
      const apps = applications.filter((a) => (a.vendorIds || []).includes(v.id));
      const flag = apps.length > 1 ? ' ⚠ mehrere Apps – Konsolidierung prüfen' : '';
      tbody.appendChild(el('tr', {}, [
        el('td', {}, [itemLink('vendors', v)]),
        el('td', {}, [badge(v.criticality, v.criticality)]),
        el('td', { text: '★'.repeat(Number(v.qualityRating) || 0) || '–' }),
        el('td', { text: formatDate(v.contractEnd) }),
        el('td', { text: formatCurrency(v.annualCost) }),
        el('td', { text: (apps.map((a) => a.name).join(', ') || '–') + flag }),
        el('td', {}, [
          el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(v) }),
          el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(v) })
        ])
      ]));
    });
    table.appendChild(tbody);
    tableHost.appendChild(table);
  }

  function onDelete(v) {
    if (!confirm(`"${v.name}" wirklich löschen?`)) return;
    store.remove('vendors', v.id);
    renderTable();
  }

  function showForm(vendor) {
    formHost.innerHTML = '';
    const isEdit = Boolean(vendor);
    const data = vendor || { name: '', criticality: 'Medium', qualityRating: 3, contractEnd: '', annualCost: 0 };

    const nameInput = el('input', { type: 'text', value: data.name, required: 'true' });
    const criticalitySelect = el('select', {}, store.CRITICALITY_LEVELS.map((lvl) => {
      const opt = el('option', { value: lvl, text: lvl });
      if (lvl === data.criticality) opt.selected = true;
      return opt;
    }));
    const qualityInput = el('input', { type: 'number', min: '1', max: '5', value: data.qualityRating });
    const contractEndInput = el('input', { type: 'date', value: data.contractEnd || '' });
    const costInput = el('input', { type: 'number', min: '0', step: '1000', value: data.annualCost });

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${vendor.name}` : 'Neuer Vendor' }),
      formRow('Name', nameInput),
      formRow('Kritikalität', criticalitySelect),
      formRow('Qualitäts-Rating (1-5)', qualityInput),
      formRow('Vertragsende', contractEndInput),
      formRow('Jahreskosten', costInput),
      el('div', { class: 'form-actions' }, [
        el('button', { type: 'submit', class: 'btn primary', text: 'Save' }),
        el('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => { formHost.innerHTML = ''; } })
      ])
    ]);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        name: nameInput.value.trim(),
        criticality: criticalitySelect.value,
        qualityRating: Number(qualityInput.value) || 0,
        contractEnd: contractEndInput.value,
        annualCost: Number(costInput.value) || 0
      };
      if (!payload.name) return;
      if (isEdit) store.update('vendors', vendor.id, payload);
      else store.add('vendors', payload);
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
