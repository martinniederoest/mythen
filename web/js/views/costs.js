import { store } from '../store.js';
import { el, badge, formatCurrency, sortedCapabilities, capabilityLabel, timeQuadrant, segmentBadge, segmentsByDomain, domainOfSegment, domainColor } from '../helpers.js';

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Kostenübersicht' }));

  const applications = store.list('applications');
  const capabilities = sortedCapabilities(store.list('capabilities'));
  const segments = store.list('segments');

  wrapper.appendChild(buildTco(applications));
  wrapper.appendChild(buildCostPerCapability(applications, capabilities));
  wrapper.appendChild(buildCostPerDomain(applications, segments));
  wrapper.appendChild(buildCostPerSegment(applications, segments));
  wrapper.appendChild(buildSavingsPotential(applications));

  container.appendChild(wrapper);
}

function buildTco(applications) {
  const section = el('div', { class: 'view-section' });
  section.appendChild(el('h3', { text: 'TCO je Applikation' }));
  section.appendChild(el('p', { class: 'hint', text: 'Geschätzte jährliche Gesamtkosten (Betrieb inkl. zugrundeliegender Infrastruktur), absteigend sortiert.' }));

  const sorted = [...applications].sort((a, b) => (Number(b.annualCost) || 0) - (Number(a.annualCost) || 0));
  const total = sorted.reduce((sum, a) => sum + (Number(a.annualCost) || 0), 0);

  const table = el('table', { class: 'data-table' });
  table.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Applikation' }), el('th', { text: 'Lifecycle' }), el('th', { text: 'Jahreskosten' })])]));
  const tbody = el('tbody');
  sorted.forEach((a) => {
    tbody.appendChild(el('tr', {}, [
      el('td', { text: a.name }),
      el('td', {}, [badge(a.lifecycleStatus, a.lifecycleStatus)]),
      el('td', { text: formatCurrency(a.annualCost) })
    ]));
  });
  tbody.appendChild(el('tr', {}, [
    el('td', { text: 'Total', class: 'total-row' }),
    el('td', {}),
    el('td', { text: formatCurrency(total), class: 'total-row' })
  ]));
  table.appendChild(tbody);
  section.appendChild(table);
  return section;
}

function buildCostPerCapability(applications, capabilities) {
  const section = el('div', { class: 'view-section' });
  section.appendChild(el('h3', { text: 'Kosten pro Business Capability' }));
  section.appendChild(el('p', { class: 'hint', text: 'Applikationen, die mehrere Capabilities unterstützen, werden mit ihren vollen Kosten in jeder zugeordneten Capability gezählt (Vereinfachung, keine Kostenaufteilung).' }));

  const table = el('table', { class: 'data-table' });
  table.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Capability' }), el('th', { text: 'Applikationen' }), el('th', { text: 'Summe Jahreskosten' })])]));
  const tbody = el('tbody');
  capabilities.forEach((cap) => {
    const apps = applications.filter((a) => a.capabilityIds.includes(cap.id));
    if (!apps.length) return;
    const sum = apps.reduce((s, a) => s + (Number(a.annualCost) || 0), 0);
    tbody.appendChild(el('tr', {}, [
      el('td', { text: capabilityLabel(cap, capabilities) }),
      el('td', { text: apps.map((a) => a.name).join(', ') }),
      el('td', { text: formatCurrency(sum) })
    ]));
  });
  table.appendChild(tbody);
  section.appendChild(table);
  return section;
}

function buildCostPerDomain(applications, segments) {
  const domains = store.list('domains');
  const section = el('div', { class: 'view-section' });
  section.appendChild(el('h3', { text: 'Kosten pro Domain' }));
  section.appendChild(el('p', { class: 'hint', text: 'Summe der Jahreskosten aller Applikationen je Domain (über die Segmente).' }));
  const table = el('table', { class: 'data-table' });
  table.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Domain' }), el('th', { text: 'Segmente' }), el('th', { text: 'Applikationen' }), el('th', { text: 'Summe Jahreskosten' })])]));
  const tbody = el('tbody');
  [...domains, { id: '__none', name: 'Ohne Domain' }].forEach((d) => {
    const apps = applications.filter((a) => (domainOfSegment(a.segmentId, segments, domains)?.id || '__none') === d.id);
    const segs = segments.filter((s) => (d.id === '__none' ? !domains.some((x) => x.id === s.domainId) : s.domainId === d.id));
    if (d.id === '__none' && !apps.length) return;
    const sum = apps.reduce((s, a) => s + (Number(a.annualCost) || 0), 0);
    const badgeEl = el('span', { class: 'badge segment-badge', text: d.name });
    badgeEl.style.background = d.id === '__none' ? '#9ca3af' : domainColor(d.id, domains);
    tbody.appendChild(el('tr', {}, [
      el('td', {}, [badgeEl]),
      el('td', { text: segs.map((s) => s.name).join(', ') || '–' }),
      el('td', { text: String(apps.length) }),
      el('td', { text: formatCurrency(sum) })
    ]));
  });
  table.appendChild(tbody);
  section.appendChild(table);
  return section;
}

function buildCostPerSegment(applications, segments) {
  const section = el('div', { class: 'view-section' });
  section.appendChild(el('h3', { text: 'Kosten pro Segment' }));
  section.appendChild(el('p', { class: 'hint', text: 'Summe der Jahreskosten aller Applikationen je Segment.' }));

  const domains = store.list('domains');
  const columns = [...segmentsByDomain(segments, domains), { id: '__none', name: 'Ohne Segment' }];
  const table = el('table', { class: 'data-table' });
  table.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Domain' }), el('th', { text: 'Segment' }), el('th', { text: 'Applikationen' }), el('th', { text: 'Summe Jahreskosten' })])]));
  const tbody = el('tbody');
  columns.forEach((seg) => {
    const apps = applications.filter((a) => (a.segmentId || '__none') === seg.id);
    if (!apps.length) return;
    const sum = apps.reduce((s, a) => s + (Number(a.annualCost) || 0), 0);
    tbody.appendChild(el('tr', {}, [
      el('td', { text: domainOfSegment(seg.id, segments, domains)?.name || '–' }),
      el('td', {}, [seg.id === '__none' ? el('span', { class: 'hint', text: seg.name }) : segmentBadge(seg.name, seg.id, segments)]),
      el('td', { text: apps.map((a) => a.name).join(', ') }),
      el('td', { text: formatCurrency(sum) })
    ]));
  });
  table.appendChild(tbody);
  section.appendChild(table);
  return section;
}

function buildSavingsPotential(applications) {
  const section = el('div', { class: 'view-section' });
  section.appendChild(el('h3', { text: 'Einsparpotenzial' }));
  section.appendChild(el('p', { class: 'hint', text: 'Applikationen im Phase-Out/Retired-Status oder in der TIME-Kategorie "Eliminate" – potenzielle Kosteneinsparung bei Abschaltung.' }));

  const candidates = applications.filter((a) => ['PhaseOut', 'Retired'].includes(a.lifecycleStatus) || timeQuadrant(a) === 'Eliminate');
  const total = candidates.reduce((s, a) => s + (Number(a.annualCost) || 0), 0);

  if (!candidates.length) {
    section.appendChild(el('p', { class: 'hint', text: 'Aktuell keine Kandidaten.' }));
    return section;
  }

  const table = el('table', { class: 'data-table' });
  table.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Applikation' }), el('th', { text: 'Grund' }), el('th', { text: 'Jahreskosten' })])]));
  const tbody = el('tbody');
  candidates.forEach((a) => {
    const reasons = [];
    if (['PhaseOut', 'Retired'].includes(a.lifecycleStatus)) reasons.push(a.lifecycleStatus);
    if (timeQuadrant(a) === 'Eliminate') reasons.push('TIME: Eliminate');
    tbody.appendChild(el('tr', {}, [
      el('td', { text: a.name }),
      el('td', { text: reasons.join(', ') }),
      el('td', { text: formatCurrency(a.annualCost) })
    ]));
  });
  tbody.appendChild(el('tr', {}, [
    el('td', { text: 'Total Einsparpotenzial', class: 'total-row' }),
    el('td', {}),
    el('td', { text: formatCurrency(total), class: 'total-row' })
  ]));
  table.appendChild(tbody);
  section.appendChild(table);
  return section;
}
