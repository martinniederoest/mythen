import { store } from '../store.js';
import { el, badge, sortedCapabilities, capabilityLabel } from '../helpers.js';

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Redundanz-Analyse' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Capabilities mit mehreren aktiven Applikationen sind Kandidaten für eine Konsolidierung.' }));

  const capabilities = sortedCapabilities(store.list('capabilities'));
  const applications = store.list('applications');

  let redundantCount = 0;
  const list = el('div', { class: 'capability-map' });

  capabilities.forEach((cap) => {
    const activeApps = applications.filter((a) => a.capabilityIds.includes(cap.id) && a.lifecycleStatus === 'Active');
    if (activeApps.length < 2) return;
    redundantCount += 1;
    const row = el('div', { class: 'capability-row redundant' });
    row.appendChild(el('div', { class: 'capability-name', text: capabilityLabel(cap, capabilities) }));
    const badges = el('div', { class: 'capability-badges' });
    activeApps.forEach((a) => badges.appendChild(badge(a.name, a.lifecycleStatus)));
    row.appendChild(badges);
    list.appendChild(row);
  });

  if (!redundantCount) {
    wrapper.appendChild(el('p', { class: 'hint', text: 'Keine Redundanzen gefunden – jede Capability hat höchstens eine aktive Applikation.' }));
  } else {
    wrapper.appendChild(list);
  }

  container.appendChild(wrapper);
}
