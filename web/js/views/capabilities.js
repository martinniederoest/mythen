import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, sortedCapabilities, capabilityLabel } from '../helpers.js';

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Business Capabilities' }));

  const formHost = el('div', { class: 'form-host' });
  const listHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Capability', onclick: () => showForm(null) }));
  wrapper.appendChild(listHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function renderList() {
    listHost.innerHTML = '';
    const capabilities = store.list('capabilities');
    const sorted = sortedCapabilities(capabilities);
    const list = el('ul', { class: 'capability-tree' });
    sorted.forEach((cap) => {
      list.appendChild(el('li', {}, [
        el('span', {}, [capabilityLabel(cap, capabilities).slice(0, -cap.name.length || undefined), itemLink('capabilities', cap)]),
        el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(cap) }),
        el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(cap) })
      ]));
    });
    listHost.appendChild(list);
  }

  function onDelete(cap) {
    if (!confirm(`"${cap.name}" wirklich löschen? Verknüpfungen werden entfernt.`)) return;
    store.remove('capabilities', cap.id);
    renderList();
  }

  function showForm(cap) {
    formHost.innerHTML = '';
    const isEdit = Boolean(cap);
    const data = cap || { name: '', parentId: null, description: '' };
    const capabilities = sortedCapabilities(store.list('capabilities')).filter((c) => c.id !== (cap && cap.id));

    const nameInput = el('input', { type: 'text', value: data.name, required: 'true' });
    const descInput = el('textarea', { text: data.description });
    const parentSelect = el('select', {}, [
      el('option', { value: '', text: '(top level)' }),
      ...capabilities.map((c) => {
        const opt = el('option', { value: c.id, text: capabilityLabel(c, capabilities) });
        if (c.id === data.parentId) opt.selected = true;
        return opt;
      })
    ]);

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${cap.name}` : 'New Capability' }),
      formRow('Name', nameInput),
      formRow('Description', descInput),
      formRow('Parent capability', parentSelect),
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
        parentId: parentSelect.value || null
      };
      if (!payload.name) return;
      if (isEdit) store.update('capabilities', cap.id, payload);
      else store.add('capabilities', payload);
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
