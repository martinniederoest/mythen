import { store } from '../store.js';
import { el, badge, matrixGrid } from '../helpers.js';

const LEVELS = ['Low', 'Medium', 'High'];

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Strategische Ausrichtung' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Projekte nach Wertbeitrag (strategischer Wert) und Umsetzungsrisiko. Unten rechts = hoher Wert, geringes Risiko.' }));

  const projects = store.list('projects');
  const classified = projects.filter((p) => p.strategicValue && p.riskLevel);
  const unclassified = projects.filter((p) => !p.strategicValue || !p.riskLevel);

  const rowLevels = [...LEVELS].reverse();
  const grid = matrixGrid(
    LEVELS.map((v) => `Wert: ${v}`),
    rowLevels.map((r) => `Risiko: ${r}`),
    (cell, ri, ci) => {
      const riskLevel = rowLevels[ri];
      const valueLevel = LEVELS[ci];
      const projs = classified.filter((p) => p.riskLevel === riskLevel && p.strategicValue === valueLevel);
      if (!projs.length) {
        cell.appendChild(el('span', { class: 'hint', text: '–' }));
      } else {
        projs.forEach((p) => cell.appendChild(badge(p.name, p.status)));
      }
    }
  );

  wrapper.appendChild(grid);

  if (unclassified.length) {
    wrapper.appendChild(el('h3', { text: 'Ohne Bewertung' }));
    const row = el('div', { class: 'capability-badges' });
    unclassified.forEach((p) => row.appendChild(badge(p.name, p.status)));
    wrapper.appendChild(row);
  }

  container.appendChild(wrapper);
}
