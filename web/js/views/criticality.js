import { store } from '../store.js';
import { itemLink } from './factsheet.js';
import { el, badge, sortedCapabilities, capabilityLabel, segmentBadge } from '../helpers.js';

const ORDER = ['Critical', 'High', 'Medium', 'Low'];

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Geschäftskritikalität' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Übersicht, welche Applikationen essenziell für den laufenden Betrieb sind.' }));

  const applications = store.list('applications');
  const capabilities = store.list('capabilities');
  const segments = store.list('segments');

  ORDER.forEach((level) => {
    const apps = applications.filter((a) => (a.businessCriticality || 'Low') === level);
    if (!apps.length) return;
    wrapper.appendChild(el('h3', {}, [badge(level, level), ` ${apps.length} Applikation(en)`]));
    const table = el('table', { class: 'data-table' });
    table.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Name' }), el('th', { text: 'Owner' }), el('th', { text: 'Segment' }), el('th', { text: 'Lifecycle' }), el('th', { text: 'Capabilities' })])]));
    const tbody = el('tbody');
    apps.forEach((a) => {
      const capNames = a.capabilityIds.map((id) => capabilities.find((c) => c.id === id)).filter(Boolean).map((c) => capabilityLabel(c, capabilities)).join(', ');
      const segment = segments.find((s) => s.id === a.segmentId);
      tbody.appendChild(el('tr', {}, [
        el('td', {}, [itemLink('applications', a)]),
        el('td', { text: a.owner || '–' }),
        el('td', {}, segment ? [segmentBadge(segment.name, segment.id, segments)] : ['–']),
        el('td', {}, [badge(a.lifecycleStatus, a.lifecycleStatus)]),
        el('td', { text: capNames || '–' })
      ]));
    });
    table.appendChild(tbody);
    wrapper.appendChild(table);
  });

  container.appendChild(wrapper);
}
