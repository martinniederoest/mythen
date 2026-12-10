import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge, sortedCapabilities, capabilityLabel, multiSelectCheckboxes, getCheckedValues, formatDate } from '../helpers.js';

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Epics' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Übergreifende Initiativen, die mehrere Applikationen, Business Capabilities und Projekte verbinden.' }));

  const formHost = el('div', { class: 'form-host' });
  const listHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Epic', onclick: () => showForm(null) }));
  wrapper.appendChild(listHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function renderList() {
    listHost.innerHTML = '';
    const epics = store.list('epics');
    const capabilities = store.list('capabilities');
    const applications = store.list('applications');
    const projects = store.list('projects');

    if (!epics.length) {
      listHost.appendChild(el('p', { class: 'hint', text: 'Noch keine Epics vorhanden.' }));
      return;
    }

    epics.forEach((epic) => {
      const linkedApps = epic.applicationIds.map((id) => applications.find((a) => a.id === id)).filter(Boolean);
      const linkedCaps = epic.capabilityIds.map((id) => capabilities.find((c) => c.id === id)).filter(Boolean);
      const linkedProjects = epic.projectIds.map((id) => projects.find((p) => p.id === id)).filter(Boolean);

      const card = el('div', { class: 'epic-card' });
      card.appendChild(el('div', { class: 'epic-card-header' }, [
        el('h3', {}, [itemLink('epics', epic)]),
        el('div', {}, [
          el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(epic) }),
          el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(epic) })
        ])
      ]));
      if (epic.description) card.appendChild(el('p', { class: 'hint', text: epic.description }));
      if (epic.startDate || epic.endDate) {
        card.appendChild(el('p', { class: 'hint', text: `Zeitraum: ${formatDate(epic.startDate)} – ${formatDate(epic.endDate)}` }));
      }

      card.appendChild(epicSection('Applikationen', linkedApps.map((a) => badge(a.name, a.lifecycleStatus))));
      card.appendChild(epicSection('Business Capabilities', linkedCaps.map((c) => badge(capabilityLabel(c, capabilities), 'Medium'))));
      card.appendChild(epicSection('Projekte', linkedProjects.map((p) => badge(p.name, p.status))));

      listHost.appendChild(card);
    });
  }

  function epicSection(title, badges) {
    const section = el('div', { class: 'epic-section' });
    section.appendChild(el('div', { class: 'epic-section-label', text: title }));
    if (!badges.length) {
      section.appendChild(el('span', { class: 'hint', text: '–' }));
    } else {
      const row = el('div', { class: 'capability-badges' });
      badges.forEach((b) => row.appendChild(b));
      section.appendChild(row);
    }
    return section;
  }

  function onDelete(epic) {
    if (!confirm(`"${epic.name}" wirklich löschen?`)) return;
    store.remove('epics', epic.id);
    renderList();
  }

  function showForm(epic) {
    formHost.innerHTML = '';
    const isEdit = Boolean(epic);
    const data = epic || { name: '', description: '', startDate: '', endDate: '', capabilityIds: [], applicationIds: [], projectIds: [] };
    const capabilities = sortedCapabilities(store.list('capabilities'));
    const applications = store.list('applications');
    const projects = store.list('projects');

    const nameInput = el('input', { type: 'text', value: data.name, required: 'true' });
    const descInput = el('textarea', { text: data.description });
    const startInput = el('input', { type: 'date', value: data.startDate || '' });
    const endInput = el('input', { type: 'date', value: data.endDate || '' });
    const capChecklist = multiSelectCheckboxes(
      capabilities.map((c) => ({ id: c.id, name: capabilityLabel(c, capabilities) })),
      data.capabilityIds,
      'epic-cap'
    );
    const appChecklist = multiSelectCheckboxes(applications, data.applicationIds, 'epic-app');
    const projectChecklist = multiSelectCheckboxes(projects, data.projectIds, 'epic-proj');

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${epic.name}` : 'Neues Epic' }),
      formRow('Name', nameInput),
      formRow('Description', descInput),
      formRow('Start date', startInput),
      formRow('End date', endInput),
      formRow('Applikationen', appChecklist),
      formRow('Business Capabilities', capChecklist),
      formRow('Projekte', projectChecklist),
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
        startDate: startInput.value,
        endDate: endInput.value,
        capabilityIds: getCheckedValues(capChecklist),
        applicationIds: getCheckedValues(appChecklist),
        projectIds: getCheckedValues(projectChecklist)
      };
      if (!payload.name) return;
      if (isEdit) store.update('epics', epic.id, payload);
      else store.add('epics', payload);
      formHost.innerHTML = '';
      renderList();
    });

    formHost.appendChild(form);
  }

  function formRow(labelText, inputEl) {
    return el('div', { class: 'form-row' }, [el('label', { text: labelText }), inputEl]);
  }

  renderList();
}
