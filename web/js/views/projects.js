import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge, sortedCapabilities, capabilityLabel, multiSelectCheckboxes, getCheckedValues, formatDate } from '../helpers.js';

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Projects' }));

  const formHost = el('div', { class: 'form-host' });
  const tableHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Project', onclick: () => showForm(null) }));
  wrapper.appendChild(tableHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function renderTable() {
    tableHost.innerHTML = '';
    const projects = store.list('projects');
    const table = el('table', { class: 'data-table' });
    table.appendChild(el('thead', {}, [
      el('tr', {}, [
        el('th', { text: 'Name' }),
        el('th', { text: 'Status' }),
        el('th', { text: 'Start' }),
        el('th', { text: 'End' }),
        el('th', { text: 'Strat. Wert' }),
        el('th', { text: 'Risiko' }),
        el('th', { text: '' })
      ])
    ]));
    const tbody = el('tbody');
    projects.forEach((p) => {
      tbody.appendChild(el('tr', {}, [
        el('td', {}, [itemLink('projects', p)]),
        el('td', {}, [badge(p.status, p.status)]),
        el('td', { text: formatDate(p.startDate) }),
        el('td', { text: formatDate(p.endDate) }),
        el('td', {}, p.strategicValue ? [badge(p.strategicValue, p.strategicValue)] : ['–']),
        el('td', {}, p.riskLevel ? [badge(p.riskLevel, p.riskLevel)] : ['–']),
        el('td', {}, [
          el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(p) }),
          el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(p) })
        ])
      ]));
    });
    table.appendChild(tbody);
    tableHost.appendChild(table);
  }

  function onDelete(p) {
    if (!confirm(`"${p.name}" wirklich löschen?`)) return;
    store.remove('projects', p.id);
    renderTable();
  }

  function showForm(project) {
    formHost.innerHTML = '';
    const isEdit = Boolean(project);
    const data = project || { name: '', description: '', status: 'Planned', startDate: '', endDate: '', capabilityIds: [], applicationIds: [], strategicValue: 'Medium', riskLevel: 'Medium' };
    const capabilities = sortedCapabilities(store.list('capabilities'));
    const applications = store.list('applications');

    const nameInput = el('input', { type: 'text', value: data.name, required: 'true' });
    const descInput = el('textarea', { text: data.description });
    const statusSelect = el('select', {}, store.PROJECT_STATUSES.map((s) => {
      const opt = el('option', { value: s, text: s });
      if (s === data.status) opt.selected = true;
      return opt;
    }));
    const startInput = el('input', { type: 'date', value: data.startDate || '' });
    const endInput = el('input', { type: 'date', value: data.endDate || '' });
    const capChecklist = multiSelectCheckboxes(
      capabilities.map((c) => ({ id: c.id, name: capabilityLabel(c, capabilities) })),
      data.capabilityIds,
      'proj-cap'
    );
    const appChecklist = multiSelectCheckboxes(applications, data.applicationIds, 'proj-app');
    const strategicValueSelect = el('select', {}, store.STRATEGIC_VALUES.map((v) => {
      const opt = el('option', { value: v, text: v });
      if (v === data.strategicValue) opt.selected = true;
      return opt;
    }));
    const riskLevelSelect = el('select', {}, store.STRATEGIC_VALUES.map((v) => {
      const opt = el('option', { value: v, text: v });
      if (v === data.riskLevel) opt.selected = true;
      return opt;
    }));

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${project.name}` : 'New Project' }),
      formRow('Name', nameInput),
      formRow('Description', descInput),
      formRow('Status', statusSelect),
      formRow('Start date', startInput),
      formRow('End date', endInput),
      formRow('Strategischer Wert', strategicValueSelect),
      formRow('Risikolevel', riskLevelSelect),
      formRow('Capabilities', capChecklist),
      formRow('Applications', appChecklist),
      el('div', { class: 'form-actions' }, [
        el('button', { type: 'submit', class: 'btn primary', text: 'Save' }),
        el('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => { formHost.innerHTML = ''; } })
      ])
    ]);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        name: nameInput.value.trim(),
        description: descInput.value.trim(),
        status: statusSelect.value,
        startDate: startInput.value,
        endDate: endInput.value,
        capabilityIds: getCheckedValues(capChecklist),
        applicationIds: getCheckedValues(appChecklist),
        strategicValue: strategicValueSelect.value,
        riskLevel: riskLevelSelect.value
      };
      if (!payload.name) return;
      if (isEdit) store.update('projects', project.id, payload);
      else store.add('projects', payload);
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
