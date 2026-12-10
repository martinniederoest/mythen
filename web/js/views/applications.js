import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge, sortedCapabilities, capabilityLabel, multiSelectCheckboxes, getCheckedValues, timeQuadrant, formatCurrency, segmentBadge, domainOfSegment, segmentsByDomain } from '../helpers.js';

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Applications' }));

  const formHost = el('div', { class: 'form-host' });
  const tableHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Application', onclick: () => showForm(null) }));
  wrapper.appendChild(tableHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function renderTable() {
    tableHost.innerHTML = '';
    const apps = store.list('applications');
    const capabilities = store.list('capabilities');
    const segments = store.list('segments');
    const domains = store.list('domains');
    const table = el('table', { class: 'data-table' });
    table.appendChild(el('thead', {}, [
      el('tr', {}, [
        el('th', { text: 'Name' }),
        el('th', { text: 'Owner' }),
        el('th', { text: 'Domain' }),
        el('th', { text: 'Segment' }),
        el('th', { text: 'Lifecycle' }),
        el('th', { text: 'Kritikalität' }),
        el('th', { text: 'TIME' }),
        el('th', { text: 'Kosten/Jahr' }),
        el('th', { text: 'Capabilities' }),
        el('th', { text: '' })
      ])
    ]));
    const tbody = el('tbody');
    apps.forEach((app) => {
      const capNames = app.capabilityIds
        .map((id) => capabilities.find((c) => c.id === id))
        .filter(Boolean)
        .map((c) => c.name)
        .join(', ');
      const quadrant = timeQuadrant(app);
      const segment = segments.find((s) => s.id === app.segmentId);
      tbody.appendChild(el('tr', {}, [
        el('td', {}, [itemLink('applications', app)]),
        el('td', { text: app.owner || '–' }),
        el('td', { text: domainOfSegment(app.segmentId, segments, domains)?.name || '–' }),
        el('td', {}, segment ? [segmentBadge(segment.name, segment.id, segments)] : ['–']),
        el('td', {}, [badge(app.lifecycleStatus, app.lifecycleStatus)]),
        el('td', {}, [badge(app.businessCriticality || 'Low', app.businessCriticality || 'Low')]),
        el('td', {}, quadrant ? [badge(quadrant, quadrant)] : ['–']),
        el('td', { text: formatCurrency(app.annualCost) }),
        el('td', { text: capNames || '–' }),
        el('td', {}, [
          el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(app) }),
          el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(app) })
        ])
      ]));
    });
    table.appendChild(tbody);
    tableHost.appendChild(table);
  }

  function onDelete(app) {
    if (!confirm(`"${app.name}" wirklich löschen?`)) return;
    store.remove('applications', app.id);
    renderTable();
  }

  function showForm(app) {
    formHost.innerHTML = '';
    const isEdit = Boolean(app);
    const data = app || {
      name: '', description: '', owner: '', lifecycleStatus: 'Plan',
      lifecycleDates: { planned: '', activeFrom: '', phaseOutFrom: '', retiredFrom: '' },
      capabilityIds: [], businessCriticality: 'Medium', technicalFit: '', businessFit: '',
      annualCost: 0, successorApplicationId: null, vendorIds: [], componentIds: [], segmentId: null
    };
    const capabilities = sortedCapabilities(store.list('capabilities'));
    const otherApplications = store.list('applications').filter((a) => a.id !== (app && app.id));
    const vendors = store.list('vendors');
    const components = store.list('components');
    const segments = store.list('segments');

    const nameInput = el('input', { type: 'text', value: data.name, required: 'true' });
    const descInput = el('textarea', { text: data.description });
    const ownerInput = el('input', { type: 'text', value: data.owner });
    const statusSelect = el('select', {}, store.LIFECYCLE_STATUSES.map((s) => {
      const opt = el('option', { value: s, text: s });
      if (s === data.lifecycleStatus) opt.selected = true;
      return opt;
    }));
    const plannedInput = el('input', { type: 'date', value: data.lifecycleDates.planned || '' });
    const activeFromInput = el('input', { type: 'date', value: data.lifecycleDates.activeFrom || '' });
    const phaseOutInput = el('input', { type: 'date', value: data.lifecycleDates.phaseOutFrom || '' });
    const retiredInput = el('input', { type: 'date', value: data.lifecycleDates.retiredFrom || '' });
    const capChecklist = multiSelectCheckboxes(
      capabilities.map((c) => ({ id: c.id, name: capabilityLabel(c, capabilities) })),
      data.capabilityIds,
      'app-cap'
    );

    const criticalitySelect = el('select', {}, store.CRITICALITY_LEVELS.map((lvl) => {
      const opt = el('option', { value: lvl, text: lvl });
      if (lvl === (data.businessCriticality || 'Medium')) opt.selected = true;
      return opt;
    }));
    const technicalFitInput = el('input', { type: 'number', min: '1', max: '5', value: data.technicalFit || '' });
    const businessFitInput = el('input', { type: 'number', min: '1', max: '5', value: data.businessFit || '' });
    const fitErrorEl = el('div', { class: 'form-error' });
    const clearFitError = () => { fitErrorEl.textContent = ''; };
    technicalFitInput.addEventListener('input', clearFitError);
    businessFitInput.addEventListener('input', clearFitError);
    const costInput = el('input', { type: 'number', min: '0', step: '1000', value: data.annualCost || 0 });
    const successorSelect = el('select', {}, [
      el('option', { value: '', text: '(keiner)' }),
      ...otherApplications.map((a) => {
        const opt = el('option', { value: a.id, text: a.name });
        if (a.id === data.successorApplicationId) opt.selected = true;
        return opt;
      })
    ]);
    const vendorChecklist = multiSelectCheckboxes(vendors, data.vendorIds || [], 'app-vendor');
    const componentChecklist = multiSelectCheckboxes(components, data.componentIds || [], 'app-component');
    const segmentSelect = el('select', {}, [
      el('option', { value: '', text: '(kein Segment)' }),
      ...segmentsByDomain(segments, store.list('domains')).map((s) => {
        const dom = store.list('domains').find((d) => d.id === s.domainId);
        const opt = el('option', { value: s.id, text: dom ? `${dom.name} · ${s.name}` : s.name });
        if (s.id === data.segmentId) opt.selected = true;
        return opt;
      })
    ]);

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${app.name}` : 'New Application' }),
      formRow('Name', nameInput),
      formRow('Description', descInput),
      formRow('Owner', ownerInput),
      formRow('Segment', segmentSelect),
      formRow('Lifecycle status', statusSelect),
      formRow('Planned from', plannedInput),
      formRow('Active from', activeFromInput),
      formRow('Phase-out from', phaseOutInput),
      formRow('Retired from', retiredInput),
      formRow('Nachfolge-Applikation', successorSelect),
      formRow('Capabilities', capChecklist),
      formRow('Geschäftskritikalität', criticalitySelect),
      formRow('Technical Fit (1-5)', technicalFitInput),
      formRow('Business Fit (1-5)', businessFitInput),
      fitErrorEl,
      formRow('Kosten pro Jahr', costInput),
      formRow('Vendoren', vendorChecklist),
      formRow('IT-Komponenten', componentChecklist),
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
        owner: ownerInput.value.trim(),
        lifecycleStatus: statusSelect.value,
        lifecycleDates: {
          planned: plannedInput.value,
          activeFrom: activeFromInput.value,
          phaseOutFrom: phaseOutInput.value,
          retiredFrom: retiredInput.value
        },
        capabilityIds: getCheckedValues(capChecklist),
        businessCriticality: criticalitySelect.value,
        technicalFit: technicalFitInput.value ? Number(technicalFitInput.value) : '',
        businessFit: businessFitInput.value ? Number(businessFitInput.value) : '',
        annualCost: Number(costInput.value) || 0,
        successorApplicationId: successorSelect.value || null,
        vendorIds: getCheckedValues(vendorChecklist),
        componentIds: getCheckedValues(componentChecklist),
        segmentId: segmentSelect.value || null
      };
      if (!payload.name) return;
      const fitInRange = (v) => v === '' || (v >= 1 && v <= 5);
      if (!fitInRange(payload.technicalFit) || !fitInRange(payload.businessFit)) {
        fitErrorEl.textContent = 'Technical Fit und Business Fit müssen zwischen 1 und 5 liegen.';
        return;
      }
      if (isEdit) store.update('applications', app.id, payload);
      else store.add('applications', payload);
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
