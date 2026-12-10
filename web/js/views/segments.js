import { store } from '../store.js';
import { el } from '../helpers.js';

export function render(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Segmente' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Frei definierbare Segmente zur Klassifizierung von Applikationen (z.B. System Operations, Market Operations). Jedes Segment gehört zu einer Domain (Seite «Domains»).' }));

  const formHost = el('div', { class: 'form-host' });
  const listHost = el('div');

  wrapper.appendChild(el('button', { class: 'btn primary', text: '+ Segment', onclick: () => showForm(null) }));
  wrapper.appendChild(listHost);
  wrapper.appendChild(formHost);
  container.appendChild(wrapper);

  function renderList() {
    listHost.innerHTML = '';
    const segments = store.list('segments');
    const applications = store.list('applications');
    const domains = store.list('domains');
    const groups = [...domains, { id: null, name: 'Ohne Domain' }];
    groups.forEach((d) => {
      const segs = segments.filter((s) => (s.domainId || null) === d.id
        || (d.id === null && s.domainId && !domains.some((x) => x.id === s.domainId)));
      if (d.id === null && !segs.length) return;
      listHost.appendChild(el('h3', { class: 'domain-heading', text: d.name }));
      const list = el('ul', { class: 'capability-tree' });
      if (!segs.length) list.appendChild(el('li', { class: 'hint', text: 'Noch keine Segmente.' }));
      segs.forEach((s) => {
        const count = applications.filter((a) => a.segmentId === s.id).length;
        list.appendChild(el('li', {}, [
          el('span', { text: `${s.name} (${count} Applikation${count === 1 ? '' : 'en'})` }),
          el('button', { class: 'btn small', text: 'Edit', onclick: () => showForm(s) }),
          el('button', { class: 'btn small danger', text: 'Delete', onclick: () => onDelete(s) })
        ]));
      });
      listHost.appendChild(list);
    });
  }

  function onDelete(segment) {
    if (!confirm(`"${segment.name}" wirklich löschen? Applikationen verlieren die Zuordnung.`)) return;
    store.remove('segments', segment.id);
    renderList();
  }

  function showForm(segment) {
    formHost.innerHTML = '';
    const isEdit = Boolean(segment);
    const data = segment || { name: '', domainId: null };

    const nameInput = el('input', { type: 'text', value: data.name, required: 'true' });
    const domainSelect = el('select', {}, [el('option', { value: '', text: '– keine –' }),
      ...store.list('domains').map((d) => el('option', { value: d.id, text: d.name }))]);
    domainSelect.value = data.domainId || '';

    const form = el('form', { class: 'entity-form' }, [
      el('h3', { text: isEdit ? `Edit: ${segment.name}` : 'Neues Segment' }),
      el('div', { class: 'form-row' }, [el('label', { text: 'Name' }), nameInput]),
      el('div', { class: 'form-row' }, [el('label', { text: 'Domain' }), domainSelect]),
      el('div', { class: 'form-actions' }, [
        el('button', { type: 'submit', class: 'btn primary', text: 'Save' }),
        el('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => { formHost.innerHTML = ''; } })
      ])
    ]);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = { name: nameInput.value.trim(), domainId: domainSelect.value || null };
      if (!payload.name) return;
      if (isEdit) store.update('segments', segment.id, payload);
      else store.add('segments', payload);
      formHost.innerHTML = '';
      renderList();
    });

    formHost.appendChild(form);
  }

  renderList();
}
