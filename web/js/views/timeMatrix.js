import { store } from '../store.js';
import { el, badge, matrixGrid, timeQuadrant } from '../helpers.js';

const QUADRANT_INFO = {
  Migrate: { row: 0, col: 0 },
  Invest: { row: 0, col: 1 },
  Eliminate: { row: 1, col: 0 },
  Tolerate: { row: 1, col: 1 }
};

export function render(container) {
  container.innerHTML = '';
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'TIME Matrix' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Klassifizierung nach fachlicher (Business Fit) und technischer (Technical Fit) Eignung. Werte werden je Applikation gepflegt.' }));

  const applications = store.list('applications');
  const classified = applications.filter((a) => timeQuadrant(a));
  const unclassified = applications.filter((a) => !timeQuadrant(a));

  const grid = matrixGrid(
    ['Technical Fit: niedrig', 'Technical Fit: hoch'],
    ['Business Fit: hoch', 'Business Fit: niedrig'],
    (cell, ri, ci) => {
      const quadrantName = Object.keys(QUADRANT_INFO).find((q) => QUADRANT_INFO[q].row === ri && QUADRANT_INFO[q].col === ci);
      cell.classList.add('matrix-cell', `quadrant-${quadrantName.toLowerCase()}`);
      cell.appendChild(el('div', { class: 'matrix-cell-title', text: quadrantName }));
      const apps = classified.filter((a) => timeQuadrant(a) === quadrantName);
      if (!apps.length) {
        cell.appendChild(el('span', { class: 'hint', text: '–' }));
      } else {
        apps.forEach((a) => cell.appendChild(badge(a.name, a.lifecycleStatus)));
      }
    }
  );

  wrapper.appendChild(grid);

  if (unclassified.length) {
    wrapper.appendChild(el('h3', { text: 'Ohne Bewertung' }));
    wrapper.appendChild(el('p', { class: 'hint', text: 'Diese Applikationen haben noch keinen Technical/Business Fit hinterlegt (unter Applications bearbeiten).' }));
    const list = el('div', { class: 'capability-badges' });
    unclassified.forEach((a) => list.appendChild(badge(a.name, a.lifecycleStatus)));
    wrapper.appendChild(list);
  }

  container.appendChild(wrapper);
}
