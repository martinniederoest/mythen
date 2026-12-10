import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge } from '../helpers.js';

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Sicherheit & Risiken' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Sicherheitsrisiken und Compliance-Lücken, zugeordnet zu IT-Komponenten oder Applikationen.' }));

  const formHost = el('div', { class: 'form-host' });
  const tableHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Risiko', onclick: () => showForm(null) }));
  wrapper.appendChild(tableHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function targetName(finding) {
    const collection = finding.targetType === 'component' ? 'components' : 'applications';
    const target = store.get(collection, finding.targetId);
    return target ? target.name : '–';
  }

  function renderTable() {
    tableHost.innerHTML = '';
    const findings = store.list('riskFindings');
    const table = el('table', { class: 'data-table' });
    table.appendChild(el('thead', {}, [
      el('tr', {}, [
        el('th', { text: 'Titel' }),
        el('th', { text: 'Schweregrad' }),
        el('th', { text: 'Ziel' }),
        el('th', { text: 'Status' }),
        el('th', { text: '' })
      ])
    ]));
    const tbody = el('tbody');
    findings.forEach((f) => {
      tbody.appendChild(el('tr', {}, [
        el('td', {}, [itemLink('riskFindings', f)]),
        el('td', {}, [badge(f.severity, f.severity)]),
        el('td', { text: `${targetName(f)} (${f.targetType === 'component' ? 'Komponente' : 'Applikation'})` }),
        el('td', {}, [badge(f.status, f.status)]),
        el('td', {}, [
          el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(f) }),
          el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(f) })
        ])
      ]));
    });
    table.appendChild(tbody);
    tableHost.appendChild(table);
  }

  function onDelete(f) {
    if (!confirm(`"${f.title}" wirklich löschen?`)) return;
    store.remove('riskFindings', f.id);
    renderTable();
  }

  function showForm(finding) {
    formHost.innerHTML = '';
    const isEdit = Boolean(finding);
    const data = finding || { title: '', severity: 'Medium', description: '', targetType: 'component', targetId: '', status: 'Open' };
    const components = store.list('components');
    const applications = store.list('applications');

    const titleInput = el('input', { type: 'text', value: data.title, required: 'true' });
    const descInput = el('textarea', { text: data.description });
    const severitySelect = el('select', {}, store.SEVERITY_LEVELS.map((s) => {
      const opt = el('option', { value: s, text: s });
      if (s === data.severity) opt.selected = true;
      return opt;
    }));
    const statusSelect = el('select', {}, store.RISK_STATUSES.map((s) => {
      const opt = el('option', { value: s, text: s });
      if (s === data.status) opt.selected = true;
      return opt;
    }));
    const targetTypeSelect = el('select', {}, [
      el('option', { value: 'component', text: 'Komponente' }),
      el('option', { value: 'application', text: 'Applikation' })
    ]);
    targetTypeSelect.value = data.targetType;

    const targetSelect = el('select', {});
    function populateTargetOptions() {
      targetSelect.innerHTML = '';
      const items = targetTypeSelect.value === 'component' ? components : applications;
      items.forEach((item) => {
        const opt = el('option', { value: item.id, text: item.name });
        if (item.id === data.targetId) opt.selected = true;
        targetSelect.appendChild(opt);
      });
    }
    populateTargetOptions();
    targetTypeSelect.addEventListener('change', populateTargetOptions);

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${finding.title}` : 'Neues Risiko' }),
      formRow('Titel', titleInput),
      formRow('Beschreibung', descInput),
      formRow('Schweregrad', severitySelect),
      formRow('Status', statusSelect),
      formRow('Ziel-Typ', targetTypeSelect),
      formRow('Ziel', targetSelect),
      el('div', { class: 'form-actions' }, [
        el('button', { type: 'submit', class: 'btn primary', text: 'Save' }),
        el('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => { formHost.innerHTML = ''; } })
      ])
    ]);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!targetSelect.value) return;
      const payload = {
        title: titleInput.value.trim(),
        description: descInput.value.trim(),
        severity: severitySelect.value,
        status: statusSelect.value,
        targetType: targetTypeSelect.value,
        targetId: targetSelect.value
      };
      if (!payload.title) return;
      if (isEdit) store.update('riskFindings', finding.id, payload);
      else store.add('riskFindings', payload);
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
