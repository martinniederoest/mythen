import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge, sortedCapabilities, capabilityLabel, multiSelectCheckboxes, getCheckedValues, formatDate, buildTimelineChart, scrollTimelineToday } from '../helpers.js';
import { PROJECT_PHASES, PHASE_KEYS } from '../schema.js';

function validDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Phasen eines Projekts mit gültigen Daten; fehlt «bis», gilt das Projektende (sonst nur der Startmonat)
export function projectPhaseSegments(p) {
  const ph = p.phaseDates || {};
  const out = [];
  PROJECT_PHASES.forEach((phase) => {
    const start = validDate(ph[`${phase.key}From`]);
    let end = validDate(ph[`${phase.key}To`]) || validDate(p.endDate) || start;
    if (!start) return;
    if (end < start) end = start;
    const from = ph[`${phase.key}From`];
    const to = ph[`${phase.key}To`];
    out.push({ start, end, statusClass: phase.cls, text: phase.short,
      tooltip: `${p.name}: ${phase.label} ${formatDate(from)}${to ? ` – ${formatDate(to)}` : ''}` });
  });
  return out;
}

// Kurztext der Phasen für Tabellen
function phaseSummary(p) {
  const ph = p.phaseDates || {};
  const parts = PROJECT_PHASES.filter((x) => ph[`${x.key}From`] || ph[`${x.key}To`]).map((x) =>
    el('span', { class: `phase-chip ${x.cls}`, title: x.label, text: `${x.short} ${ph[`${x.key}From`] ? formatDate(ph[`${x.key}From`]) : '?'} – ${ph[`${x.key}To`] ? formatDate(ph[`${x.key}To`]) : '?'}` }));
  return parts.length ? parts : ['–'];
}

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Projects' }));

  const formHost = el('div', { class: 'form-host' });
  const tableHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Project', onclick: () => showForm(null) }));
  wrapper.appendChild(tableHost);
  wrapper.appendChild(formHost);
  const phaseHost = el('div');
  wrapper.appendChild(phaseHost);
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
        el('th', { text: 'Phasen' }),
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
        el('td', { class: 'phase-cell' }, phaseSummary(p)),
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
    renderPhases(projects);
  }

  // Projektphasen auf der Zeitachse: je Projekt Konzept, Beschaffung und Realisierung
  function renderPhases(projects) {
    phaseHost.innerHTML = '';
    phaseHost.appendChild(el('h3', { text: 'Projektphasen' }));
    phaseHost.appendChild(el('div', { class: 'cap-rm-legend' }, PROJECT_PHASES.map((x) =>
      el('span', { class: 'cap-rm-key' }, [el('span', { class: `cap-rm-swatch ${x.cls}` }), x.label]))));
    const items = [];
    const without = [];
    projects.slice().sort((a, b) => String(a.startDate || '9999').localeCompare(String(b.startDate || '9999'))).forEach((p) => {
      const segments = projectPhaseSegments(p);
      if (!segments.length) { without.push(p); return; }
      items.push({ kind: 'bar', label: p.name, sublabel: [p.status, p.startDate || p.endDate ? `${formatDate(p.startDate)} – ${formatDate(p.endDate)}` : ''].filter(Boolean).join(' · '),
        segments, start: segments[0].start, end: segments[segments.length - 1].end, rowClass: 'phase-row' });
    });
    const chart = buildTimelineChart(items);
    if (chart) {
      chart.element.id = 'projectPhases';
      phaseHost.appendChild(chart.element);
      scrollTimelineToday(chart.element, chart.todayIdx);
    } else {
      phaseHost.appendChild(el('p', { class: 'hint', text: 'Noch keine Phasen erfasst. Im Formular (Edit) Konzept-, Beschaffungs- und Realisierungsphase mit Von/Bis angeben.' }));
    }
    if (chart && without.length) {
      phaseHost.appendChild(el('p', { class: 'hint' }, ['Ohne Phasen: ', ...without.flatMap((p, i) => [i ? ', ' : '', itemLink('projects', p)])]));
    }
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
    const phaseValues = data.phaseDates || {};
    const phaseInputs = {};
    PHASE_KEYS.forEach((k) => {
      phaseInputs[k] = el('input', { type: 'date', value: phaseValues[k] || '', 'data-phase': k, 'aria-label': k });
    });
    const phaseRows = PROJECT_PHASES.map((x) => el('div', { class: 'form-row phase-input' }, [
      el('label', { text: x.label }),
      el('div', { class: 'phase-range' }, [phaseInputs[`${x.key}From`], el('span', { text: 'bis' }), phaseInputs[`${x.key}To`]])
    ]));
    const phaseError = el('p', { class: 'form-error', role: 'alert', hidden: true });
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
      el('p', { class: 'hint', text: 'Projektphasen (je Von/Bis). Leere Start-/Enddaten werden aus den Phasen übernommen.' }),
      ...phaseRows,
      phaseError,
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
      const phaseDates = Object.fromEntries(PHASE_KEYS.map((k) => [k, phaseInputs[k].value]));
      const wrong = PROJECT_PHASES.find((x) => phaseDates[`${x.key}From`] && phaseDates[`${x.key}To`] && phaseDates[`${x.key}To`] < phaseDates[`${x.key}From`]);
      if (wrong) {
        phaseError.hidden = false;
        phaseError.textContent = `${wrong.label}: «bis» liegt vor «von».`;
        return;
      }
      const filled = Object.values(phaseDates).filter(Boolean).sort();
      const payload = {
        name: nameInput.value.trim(),
        description: descInput.value.trim(),
        status: statusSelect.value,
        startDate: startInput.value || filled[0] || '',
        endDate: endInput.value || filled[filled.length - 1] || '',
        phaseDates,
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
