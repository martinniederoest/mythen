// Geschäftsprozesse über 3 Ebenen: Prozesslandkarte (Ebene 1 → 2 → 3 mit Capabilities) und die Mapping-Matrix
// Capabilities ↔ Prozesse. Eine Capability darf in beliebig vielen Prozessen vorkommen (n:m über capabilityIds).
import { store } from '../store.js';
import { el, sortedCapabilities, capabilityLabel } from '../helpers.js';
import { depthOf, MAX_PROCESS_LEVELS } from '../schema.js';
import { itemLink } from './factsheet.js';
import { processExcelPanel } from './excel.js';

function childrenOf(processes, parentId) {
  return processes.filter((p) => (p.parentId || null) === parentId).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

// Prozesse in Baum-Reihenfolge mit Ebene
export function processTree() {
  const processes = store.list('processes');
  const ids = new Set(processes.map((p) => p.id));
  const out = [];
  const seen = new Set();
  const walk = (parentId, level) => {
    childrenOf(processes, parentId).forEach((p) => {
      if (seen.has(p.id)) return;
      seen.add(p.id);
      out.push({ process: p, level });
      walk(p.id, level + 1);
    });
  };
  walk(null, 1);
  processes.filter((p) => !seen.has(p.id) && p.parentId && !ids.has(p.parentId)).forEach((p) => out.push({ process: p, level: 1 }));
  return out;
}

function capChips(process) {
  const caps = (process.capabilityIds || []).map((id) => store.get('capabilities', id)).filter(Boolean);
  if (!caps.length) return null;
  return el('div', { class: 'pm-caps' }, caps.map((c) => el('a', { class: 'tag', href: `#/item/capabilities/${c.id}`, text: c.name })));
}

export function createProcessMapView(role) {
  return function render(container) {
    const w = el('div', { class: 'view' });
    w.appendChild(el('h2', { text: 'Prozesslandkarte' }));
    w.appendChild(el('p', { class: 'hint', text: `Geschäftsprozesse in ${MAX_PROCESS_LEVELS} Ebenen mit den Capabilities, die sie unterstützen. Erfassen und ändern unter «Prozesse & Wertströme», Zuordnen in der «Prozess-Capability-Matrix».` }));
    const processes = store.list('processes');
    const tooDeep = processes.filter((p) => depthOf(processes, p.id) > MAX_PROCESS_LEVELS);
    if (tooDeep.length) {
      w.appendChild(el('p', { class: 'form-error', text: `Mehr als ${MAX_PROCESS_LEVELS} Ebenen: ${tooDeep.map((p) => p.name).join(', ')}. Bitte den übergeordneten Prozess anpassen.` }));
    }
    const roots = childrenOf(processes, null);
    if (!roots.length) w.appendChild(el('p', { class: 'hint', text: 'Noch keine Prozesse erfasst.' }));
    const grid = el('div', { class: 'pm-grid' });
    roots.forEach((l1) => {
      const col = el('div', { class: 'pm-l1' }, [
        el('div', { class: 'pm-head' }, [el('span', { class: 'pm-level', text: 'Ebene 1' }), itemLink('processes', l1), el('span', { class: 'hint', text: ` · ${l1.type || ''}` })]),
        capChips(l1)
      ]);
      childrenOf(processes, l1.id).forEach((l2) => {
        const box = el('div', { class: 'pm-l2' }, [
          el('div', { class: 'pm-head' }, [el('span', { class: 'pm-level', text: 'Ebene 2' }), itemLink('processes', l2)]),
          capChips(l2)
        ]);
        const l3s = childrenOf(processes, l2.id);
        if (l3s.length) {
          box.appendChild(el('ul', { class: 'pm-l3' }, l3s.map((l3) => el('li', {}, [
            el('span', { class: 'pm-level', text: 'Ebene 3' }), itemLink('processes', l3), capChips(l3)
          ]))));
        }
        col.appendChild(box);
      });
      grid.appendChild(col);
    });
    w.appendChild(grid);
    w.appendChild(el('h3', { text: 'Excel nur für Geschäftsprozesse' }));
    w.appendChild(processExcelPanel(role));
    container.appendChild(w);
  };
}

export function createProcessMatrixView(role) {
  const canEdit = role !== 'viewer';
  return function render(container) {
    const w = el('div', { class: 'view' });
    w.appendChild(el('h2', { text: 'Prozess-Capability-Matrix' }));
    w.appendChild(el('p', { class: 'hint', text: canEdit
      ? 'Häkchen setzen, um eine Capability einem Prozess zuzuordnen. Eine Capability kann in mehreren Prozessen vorkommen.'
      : 'Welche Capability unterstützt welchen Prozess.' }));
    const capabilities = sortedCapabilities(store.list('capabilities'));
    const rows = processTree();
    if (!rows.length || !capabilities.length) {
      w.appendChild(el('p', { class: 'hint', text: 'Es braucht mindestens einen Prozess und eine Capability.' }));
      container.appendChild(w);
      return;
    }
    const usage = (capId) => store.list('processes').filter((p) => (p.capabilityIds || []).includes(capId)).length;
    const table = el('table', { class: 'usage-matrix pm-matrix' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: 'Prozess' }),
        ...capabilities.map((c) => el('th', { class: 'rot', title: capabilityLabel(c, capabilities) }, [el('span', {}, [itemLink('capabilities', c)])]))])]),
      el('tbody', {}, rows.map(({ process, level }) => el('tr', { class: `pm-row-l${Math.min(level, 3)}` }, [
        el('td', { class: 'pm-name', style: `padding-left:${0.45 + (level - 1) * 1.2}rem` }, [itemLink('processes', process)]),
        ...capabilities.map((c) => {
          const on = (process.capabilityIds || []).includes(c.id);
          const box = el('input', { type: 'checkbox', 'aria-label': `${process.name} – ${c.name}`, 'data-process': process.id, 'data-capability': c.id });
          box.checked = on;
          box.disabled = !canEdit;
          box.addEventListener('change', () => {
            const current = store.get('processes', process.id).capabilityIds || [];
            const next = box.checked ? [...new Set([...current, c.id])] : current.filter((id) => id !== c.id);
            store.update('processes', process.id, { capabilityIds: next });
            box.closest('td').classList.toggle('hit', box.checked);
            footer.querySelector(`[data-cap="${c.id}"]`).textContent = String(usage(c.id));
          });
          return el('td', { class: on ? 'hit' : '' }, [box]);
        })
      ]))),
    ]);
    const footer = el('tfoot', {}, [el('tr', {}, [el('th', { text: 'Anzahl Prozesse' }),
      ...capabilities.map((c) => el('th', { 'data-cap': c.id, text: String(usage(c.id)) }))])]);
    table.appendChild(footer);
    w.appendChild(el('div', { class: 'matrix-scroll' }, [table]));
    const unmapped = capabilities.filter((c) => !usage(c.id));
    if (unmapped.length) {
      w.appendChild(el('p', { class: 'hint', text: `Capabilities ohne Prozess: ${unmapped.map((c) => c.name).join(', ')}` }));
    }
    container.appendChild(w);
  };
}
