export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (value !== null && value !== undefined) node.setAttribute(key, value);
  });
  (Array.isArray(children) ? children : [children]).forEach((child) => {
    if (child === null || child === undefined) return;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  });
  return node;
}

export function statusClass(status) {
  return `status-${status.toLowerCase()}`;
}

export function badge(text, status) {
  return el('span', { class: `badge ${statusClass(status)}`, text });
}

export function formatDate(dateStr) {
  if (!dateStr) return '–';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('de-CH', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function capabilityLabel(cap, capabilities) {
  let depth = 0;
  let current = cap;
  while (current.parentId) {
    depth += 1;
    current = capabilities.find((c) => c.id === current.parentId);
    if (!current) break;
  }
  return '— '.repeat(depth) + cap.name;
}

export function sortedCapabilities(capabilities) {
  const byParent = {};
  capabilities.forEach((c) => {
    const key = c.parentId || 'root';
    if (!byParent[key]) byParent[key] = [];
    byParent[key].push(c);
  });
  const result = [];
  function walk(parentKey) {
    (byParent[parentKey] || []).forEach((c) => {
      result.push(c);
      walk(c.id);
    });
  }
  walk('root');
  return result;
}

export function multiSelectCheckboxes(items, selectedIds, name) {
  const container = el('div', { class: 'checkbox-list' });
  items.forEach((item) => {
    const id = `${name}-${item.id}`;
    const checkbox = el('input', { type: 'checkbox', id, value: item.id });
    checkbox.checked = selectedIds.includes(item.id);
    const label = el('label', { for: id, text: item.name });
    container.appendChild(el('div', { class: 'checkbox-item' }, [checkbox, label]));
  });
  return container;
}

export function getCheckedValues(container) {
  return Array.from(container.querySelectorAll('input[type=checkbox]:checked')).map((cb) => cb.value);
}

export function timeQuadrant(app) {
  const tech = Number(app.technicalFit) || 0;
  const biz = Number(app.businessFit) || 0;
  if (!tech || !biz) return null;
  const techGood = tech >= 3;
  const bizGood = biz >= 3;
  if (techGood && bizGood) return 'Invest';
  if (!techGood && bizGood) return 'Migrate';
  if (techGood && !bizGood) return 'Tolerate';
  return 'Eliminate';
}

export function eolUrgency(dateStr) {
  if (!dateStr) return 'Unknown';
  const target = new Date(dateStr);
  const now = new Date();
  const months = (target.getFullYear() - now.getFullYear()) * 12 + (target.getMonth() - now.getMonth());
  if (months < 6) return 'Critical';
  if (months < 18) return 'Warning';
  return 'OK';
}

export function formatCurrency(value) {
  const num = Number(value) || 0;
  return num.toLocaleString('de-CH', { style: 'currency', currency: 'CHF', maximumFractionDigits: 0 });
}

const SEGMENT_PALETTE = ['#2563eb', '#7c3aed', '#0891b2', '#059669', '#d97706', '#db2777', '#4b5563', '#65a30d'];

export function segmentColor(segmentId, segments) {
  const idx = segments.findIndex((s) => s.id === segmentId);
  if (idx === -1) return '#9ca3af';
  return SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length];
}

const DOMAIN_PALETTE = ['#0f766e', '#1d4ed8', '#9333ea', '#b45309', '#be123c', '#4d7c0f'];

export function domainColor(domainId, domains) {
  const idx = domains.findIndex((d) => d.id === domainId);
  if (idx === -1) return '#9ca3af';
  return DOMAIN_PALETTE[idx % DOMAIN_PALETTE.length];
}

// Domain eines Segments (oder null)
export function domainOfSegment(segmentId, segments, domains) {
  const seg = segments.find((s) => s.id === segmentId);
  return seg ? domains.find((d) => d.id === seg.domainId) || null : null;
}

// Segmente in der Reihenfolge ihrer Domains, Segmente ohne Domain am Schluss
export function segmentsByDomain(segments, domains) {
  const rank = (s) => {
    const i = domains.findIndex((d) => d.id === s.domainId);
    return i === -1 ? domains.length : i;
  };
  return [...segments].sort((a, b) => rank(a) - rank(b));
}

export function segmentBadge(text, segmentId, segments) {
  const span = el('span', { class: 'badge segment-badge', text });
  span.style.background = segmentColor(segmentId, segments);
  return span;
}

function addMonths(date, n) {
  return new Date(date.getFullYear(), date.getMonth() + n, 1);
}

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// items: { kind: 'header', label, color? } | { kind: 'bar', label, start: Date, end: Date, statusClass, tooltip? }
export function buildTimelineChart(items) {
  const barItems = items.filter((it) => it.kind === 'bar');
  if (!barItems.length) return null;

  const today = new Date();
  let minDate = new Date(Math.min(...barItems.map((it) => it.start.getTime()), today.getTime()));
  let maxDate = new Date(Math.max(...barItems.map((it) => it.end.getTime()), today.getTime()));
  minDate = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
  maxDate = new Date(maxDate.getFullYear(), maxDate.getMonth(), 1);
  const totalMonths = (maxDate.getFullYear() - minDate.getFullYear()) * 12 + (maxDate.getMonth() - minDate.getMonth()) + 1;
  const todayIdx = (today.getFullYear() - minDate.getFullYear()) * 12 + (today.getMonth() - minDate.getMonth());

  const container = el('div', { class: 'roadmap' });
  container.style.setProperty('--roadmap-months', totalMonths);

  const header = el('div', { class: 'roadmap-row roadmap-header' });
  header.appendChild(el('div', { class: 'roadmap-label' }));
  const headerTrack = el('div', { class: 'roadmap-track' });
  for (let i = 0; i < totalMonths; i += 1) {
    const m = addMonths(minDate, i);
    headerTrack.appendChild(el('div', { class: 'roadmap-month' + (i === todayIdx ? ' roadmap-today' : ''), text: monthKey(m) }));
  }
  header.appendChild(headerTrack);
  container.appendChild(header);

  items.forEach((item) => {
    if (item.kind === 'header') {
      const row = el('div', { class: 'roadmap-row roadmap-section' + (item.rowClass ? ` ${item.rowClass}` : '') });
      const label = item.sublabel
        ? el('div', { class: 'roadmap-section-label' }, [el('div', { text: item.label }), el('div', { class: 'roadmap-label-sub', text: item.sublabel })])
        : el('div', { class: 'roadmap-section-label', text: item.label });
      if (item.color) label.style.borderLeftColor = item.color;
      if (item.indent) label.style.paddingLeft = `${0.6 + item.indent}rem`;
      row.appendChild(label);
      // empty track: the section row gets the full scroll width, so its sticky label stays visible
      row.appendChild(el('div', { class: 'roadmap-track roadmap-track-empty' }));
      container.appendChild(row);
      return;
    }

    const row = el('div', { class: 'roadmap-row' + (item.rowClass ? ` ${item.rowClass}` : '') });
    let labelEl;
    if (item.sublabel) {
      labelEl = el('div', { class: 'roadmap-label roadmap-label-stacked' }, [
        el('div', { class: 'roadmap-label-main', text: item.label }),
        el('div', { class: 'roadmap-label-sub', text: item.sublabel })
      ]);
    } else {
      labelEl = el('div', { class: 'roadmap-label', text: item.label });
    }
    if (item.indent) labelEl.style.paddingLeft = `${0.6 + item.indent}rem`;
    row.appendChild(labelEl);
    const track = el('div', { class: 'roadmap-track' });
    for (let i = 0; i < totalMonths; i += 1) {
      const cell = el('div', { class: 'roadmap-month' + (i === todayIdx ? ' roadmap-today' : '') });
      cell.style.gridRow = '1';
      track.appendChild(cell);
    }
    const idx = (d) => (d.getFullYear() - minDate.getFullYear()) * 12 + (d.getMonth() - minDate.getMonth());
    // Mehrere Abschnitte je Zeile (z. B. Lifecycle-Phasen einer Applikation) oder ein einzelner Balken
    const segments = item.segments || [{ start: item.start, end: item.end, statusClass: item.statusClass, text: item.barText ?? item.label, tooltip: item.tooltip || item.label }];
    segments.forEach((seg) => {
      const bar = el('div', { class: `roadmap-bar ${seg.statusClass}${item.segments ? ' roadmap-seg' : ''}`, text: seg.text ?? '', title: seg.tooltip || seg.text || item.label });
      bar.style.gridColumn = `${idx(seg.start) + 1} / ${Math.max(idx(seg.end), idx(seg.start)) + 2}`;
      bar.style.gridRow = '1';
      track.appendChild(bar);
    });
    row.appendChild(track);
    container.appendChild(row);
  });

  return { element: container, todayIdx };
}

export function scrollTimelineToday(element, todayIdx) {
  if (todayIdx === null || todayIdx === undefined) return;
  setTimeout(() => {
    const monthCell = element.querySelector('.roadmap-month');
    if (!monthCell) return;
    const colWidth = monthCell.getBoundingClientRect().width;
    element.scrollLeft = Math.max(0, (todayIdx - 2) * colWidth);
  }, 0);
}

export function matrixGrid(colLabels, rowLabels, cellFn) {
  const grid = el('div', { class: 'matrix-grid' });
  grid.style.gridTemplateColumns = `140px repeat(${colLabels.length}, 1fr)`;
  grid.appendChild(el('div', { class: 'matrix-corner' }));
  colLabels.forEach((c) => grid.appendChild(el('div', { class: 'matrix-col-label', text: c })));
  rowLabels.forEach((r, ri) => {
    grid.appendChild(el('div', { class: 'matrix-row-label', text: r }));
    colLabels.forEach((c, ci) => {
      const cell = el('div', { class: 'matrix-cell' });
      cellFn(cell, ri, ci, r, c);
      grid.appendChild(cell);
    });
  });
  return grid;
}
