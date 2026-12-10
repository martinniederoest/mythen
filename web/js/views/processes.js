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

const OPEN_KEY = 'mythen.processMap.open';
const CAPS_KEY = 'mythen.processMap.caps';

function loadOpen() {
  try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]')); } catch { return new Set(); }
}
function saveOpen(open) {
  try { localStorage.setItem(OPEN_KEY, JSON.stringify([...open])); } catch { /* voll oder gesperrt */ }
}

function norm(text) {
  return String(text || '').toLocaleLowerCase('de');
}

// Prozesslandkarte als auf- und zuklappbarer Baum. Ausgelegt auf viele Prozesse (z. B. 10 / 50 / 200 je Ebene):
// zugeklappte Äste werden gar nicht erst gezeichnet, die Suche zeigt nur Treffer samt übergeordneten Prozessen.
export function createProcessMapView(role) {
  return function render(container) {
    const w = el('div', { class: 'view process-map' });
    w.appendChild(el('h2', { text: 'Prozesslandkarte' }));
    w.appendChild(el('p', { class: 'hint', text: `Geschäftsprozesse in ${MAX_PROCESS_LEVELS} Ebenen mit den Capabilities, die sie unterstützen. Mit ▸ einzelne Prozesse auf- und zuklappen, mit den Knöpfen ganze Ebenen. Erfassen und ändern unter «Prozesse & Wertströme», Zuordnen in der «Prozess-Capability-Matrix».` }));
    const processes = store.list('processes');
    const tooDeep = processes.filter((p) => depthOf(processes, p.id) > MAX_PROCESS_LEVELS);
    if (tooDeep.length) {
      w.appendChild(el('p', { class: 'form-error', text: `Mehr als ${MAX_PROCESS_LEVELS} Ebenen: ${tooDeep.map((p) => p.name).join(', ')}. Bitte den übergeordneten Prozess anpassen.` }));
    }

    // Kinder einmal vorberechnen (schnell auch bei Hunderten von Prozessen)
    const ids = new Set(processes.map((p) => p.id));
    const kids = new Map();
    processes.forEach((p) => {
      const parent = p.parentId && ids.has(p.parentId) && p.parentId !== p.id ? p.parentId : null;
      if (!kids.has(parent)) kids.set(parent, []);
      kids.get(parent).push(p);
    });
    kids.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'de')));
    const childrenOfId = (id) => kids.get(id) || [];
    const levelOf = new Map();
    const walkLevels = (id, level, guard) => childrenOfId(id).forEach((p) => {
      if (guard.has(p.id)) return;
      guard.add(p.id);
      levelOf.set(p.id, level);
      walkLevels(p.id, level + 1, guard);
    });
    walkLevels(null, 1, new Set());
    const counts = [1, 2, 3].map((l) => [...levelOf.values()].filter((v) => (l < 3 ? v === l : v >= 3)).length);
    const capName = new Map(store.list('capabilities').map((c) => [c.id, c.name]));

    let open = loadOpen();
    let showCaps = localStorage.getItem(CAPS_KEY) !== 'off';
    let query = '';

    const tree = el('div', { class: 'pm-tree', role: 'tree' });
    const status = el('span', { class: 'hint pm-status' });

    const levelButtons = [1, 2, 3].map((l) => el('button', { type: 'button', class: 'btn small', 'data-level': String(l),
      text: l === 1 ? 'Nur Ebene 1' : l === 2 ? 'Bis Ebene 2' : 'Alle Ebenen',
      title: l === 1 ? 'Alles zuklappen' : l === 2 ? 'Ebene 1 aufklappen, Ebene 2 zu' : 'Alles aufklappen',
      onclick: () => {
        open = new Set([...levelOf.entries()].filter(([id, lv]) => lv < l && childrenOfId(id).length).map(([id]) => id));
        saveOpen(open);
        draw();
      } }));
    const search = el('input', { type: 'search', class: 'pm-search', placeholder: 'Prozess oder Capability suchen …', 'aria-label': 'Prozesse suchen' });
    let timer;
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { query = norm(search.value.trim()); draw(); }, 150);
    });
    const capsBox = el('input', { type: 'checkbox', id: 'pm-show-caps' });
    capsBox.checked = showCaps;
    capsBox.addEventListener('change', () => {
      showCaps = capsBox.checked;
      try { localStorage.setItem(CAPS_KEY, showCaps ? 'on' : 'off'); } catch { /* egal */ }
      draw();
    });

    w.appendChild(el('div', { class: 'pm-toolbar' }, [
      el('span', { class: 'pm-toolbar-label', text: 'Ebenen:' }), ...levelButtons, search,
      el('label', { class: 'checkbox-label', for: 'pm-show-caps' }, [capsBox, ' Capabilities zeigen']), status
    ]));
    w.appendChild(el('p', { class: 'hint pm-counts', text: `Ebene 1: ${counts[0]} · Ebene 2: ${counts[1]} · Ebene 3: ${counts[2]} Prozesse` }));
    if (!processes.length) w.appendChild(el('p', { class: 'hint', text: 'Noch keine Prozesse erfasst.' }));
    w.appendChild(tree);

    function matches(p) {
      if (!query) return true;
      if (norm(p.name).includes(query)) return true;
      return (p.capabilityIds || []).some((id) => norm(capName.get(id)).includes(query));
    }

    function chips(p) {
      if (!showCaps) return null;
      const names = (p.capabilityIds || []).filter((id) => capName.has(id));
      if (!names.length) return null;
      return el('span', { class: 'pm-caps' }, names.map((id) => el('a', { class: 'tag', href: `#/item/capabilities/${id}`, text: capName.get(id) })));
    }

    // visible: bei Suche nur Treffer und ihre Vorfahren (dann alles dazwischen aufgeklappt)
    function node(p, level, visible) {
      const children = childrenOfId(p.id).filter((c) => !visible || visible.has(c.id));
      const isOpen = visible ? true : open.has(p.id);
      const toggle = children.length
        ? el('button', { type: 'button', class: 'pm-toggle', 'aria-expanded': String(isOpen),
          'aria-label': `${p.name} ${isOpen ? 'zuklappen' : 'aufklappen'}`, text: isOpen ? '▾' : '▸' })
        : el('span', { class: 'pm-toggle pm-leaf', 'aria-hidden': 'true' });
      const hit = query && matches(p);
      const row = el('div', { class: `pm-row${hit ? ' pm-hit' : ''}` }, [
        toggle,
        el('span', { class: `pm-level pm-level-${Math.min(level, 3)}`, text: `Ebene ${level}` }),
        itemLink('processes', p),
        childrenOfId(p.id).length ? el('span', { class: 'pm-count', text: String(childrenOfId(p.id).length) , title: 'Anzahl Unterprozesse' }) : null,
        chips(p)
      ]);
      const box = el('div', { class: `pm-node pm-node-l${Math.min(level, 3)}`, role: 'treeitem', 'aria-level': String(level), 'data-id': p.id }, [row]);
      if (children.length) box.setAttribute('aria-expanded', String(isOpen));
      if (isOpen && children.length) {
        box.appendChild(el('div', { class: 'pm-children', role: 'group' }, children.map((c) => node(c, level + 1, visible))));
      }
      if (children.length && !visible) {
        toggle.addEventListener('click', () => {
          if (open.has(p.id)) open.delete(p.id); else open.add(p.id);
          saveOpen(open);
          box.replaceWith(node(p, level, null));
        });
      }
      return box;
    }

    function draw() {
      let visible = null;
      if (query) {
        visible = new Set();
        const byId = new Map(processes.map((p) => [p.id, p]));
        processes.filter(matches).forEach((p) => {
          let cur = p;
          const guard = new Set();
          while (cur && !guard.has(cur.id)) {
            guard.add(cur.id);
            visible.add(cur.id);
            cur = cur.parentId ? byId.get(cur.parentId) : null;
          }
        });
      }
      const roots = childrenOfId(null).filter((p) => !visible || visible.has(p.id));
      tree.replaceChildren(...roots.map((p) => node(p, 1, visible)));
      const hits = query ? processes.filter(matches).length : null;
      status.textContent = query ? `${hits} Treffer` : '';
      if (query && !hits) tree.appendChild(el('p', { class: 'hint', text: 'Keine Treffer.' }));
    }
    draw();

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
      el('tbody', {}, rows.map(({ process, level }) => el('tr', { class: `pm-row-l${Math.min(level, 3)}`, 'data-level': String(level), 'data-name': norm(process.name) }, [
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
    // Filter für viele Prozesse: nur bis zu einer Ebene und/oder nach Name
    const levelSel = el('select', { 'aria-label': 'Ebenen anzeigen' }, [
      el('option', { value: '3', text: 'Alle Ebenen' }), el('option', { value: '2', text: 'Ebene 1–2' }), el('option', { value: '1', text: 'Nur Ebene 1' })]);
    const search = el('input', { type: 'search', class: 'pm-search', placeholder: 'Prozess suchen …', 'aria-label': 'Prozesse filtern' });
    const info = el('span', { class: 'hint pm-status' });
    const filter = () => {
      const max = Number(levelSel.value);
      const q = norm(search.value.trim());
      let shown = 0;
      table.querySelectorAll('tbody tr').forEach((tr) => {
        const ok = Number(tr.dataset.level) <= max && (!q || tr.dataset.name.includes(q));
        tr.hidden = !ok;
        if (ok) shown += 1;
      });
      info.textContent = `${shown} von ${rows.length} Prozessen`;
    };
    levelSel.addEventListener('change', filter);
    search.addEventListener('input', filter);
    w.appendChild(el('div', { class: 'pm-toolbar' }, [el('span', { class: 'pm-toolbar-label', text: 'Zeige:' }), levelSel, search, info]));
    filter();
    w.appendChild(el('div', { class: 'matrix-scroll' }, [table]));
    const unmapped = capabilities.filter((c) => !usage(c.id));
    if (unmapped.length) {
      w.appendChild(el('p', { class: 'hint', text: `Capabilities ohne Prozess: ${unmapped.map((c) => c.name).join(', ')}` }));
    }
    container.appendChild(w);
  };
}
