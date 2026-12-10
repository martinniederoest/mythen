import { store } from '../store.js';
import { el, badge, sortedCapabilities, capabilityLabel, formatDate } from '../helpers.js';

let mode = 'current';
let selectedZielbildId = null;

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Capability Map' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Alle Dimensionen entlang der Business Capabilities.' }));

  const zielbilder = store.list('zielbilder');
  if (!selectedZielbildId && zielbilder.length) selectedZielbildId = zielbilder[0].id;

  const toolbar = el('div', { class: 'toolbar' });
  const modes = [
    ['current', 'Current State'],
    ['target', 'Target (Zielbild)'],
    ['projects', 'Projects']
  ];
  modes.forEach(([value, label]) => {
    toolbar.appendChild(el('button', {
      class: 'btn toggle' + (mode === value ? ' active' : ''),
      text: label,
      onclick: () => { mode = value; render(container); }
    }));
  });

  if (mode === 'target') {
    if (!zielbilder.length) {
      toolbar.appendChild(el('span', { class: 'hint', text: ' Kein Zielbild vorhanden – unter "Zielbild" eines anlegen.' }));
    } else {
      const select = el('select', {}, zielbilder.map((z) => {
        const opt = el('option', { value: z.id, text: `${z.name} (${z.targetDate ? formatDate(z.targetDate) : 'n/a'})` });
        if (z.id === selectedZielbildId) opt.selected = true;
        return opt;
      }));
      select.addEventListener('change', () => { selectedZielbildId = select.value; render(container); });
      toolbar.appendChild(select);
    }
  }

  wrapper.appendChild(toolbar);
  wrapper.appendChild(buildMap());
  container.appendChild(wrapper);
}

function buildMap() {
  const capabilities = store.list('capabilities');
  const sorted = sortedCapabilities(capabilities);
  const applications = store.list('applications');
  const projects = store.list('projects');
  const zielbild = mode === 'target' ? store.get('zielbilder', selectedZielbildId) : null;

  const list = el('div', { class: 'capability-map' });

  if (!sorted.length) {
    list.appendChild(el('p', { class: 'hint', text: 'Noch keine Capabilities angelegt.' }));
    return list;
  }

  sorted.forEach((cap) => {
    const row = el('div', { class: 'capability-row' });
    row.appendChild(el('div', { class: 'capability-name', text: capabilityLabel(cap, capabilities) }));
    const badges = el('div', { class: 'capability-badges' });

    if (mode === 'current') {
      applications
        .filter((a) => a.capabilityIds.includes(cap.id))
        .forEach((a) => badges.appendChild(badge(a.name, a.lifecycleStatus)));
    } else if (mode === 'target') {
      if (zielbild) {
        zielbild.entries
          .filter((e) => e.capabilityId === cap.id)
          .forEach((e) => {
            const app = applications.find((a) => a.id === e.applicationId);
            if (app) badges.appendChild(badge(app.name + (e.note ? ` (${e.note})` : ''), 'Plan'));
          });
      }
    } else if (mode === 'projects') {
      projects
        .filter((p) => p.capabilityIds.includes(cap.id))
        .forEach((p) => badges.appendChild(badge(p.name, p.status)));
    }

    if (!badges.children.length) badges.appendChild(el('span', { class: 'hint', text: '–' }));
    row.appendChild(badges);
    list.appendChild(row);
  });

  return list;
}
