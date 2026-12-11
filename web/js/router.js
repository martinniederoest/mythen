const routes = {};
const sectionOrder = [];

function register(path, renderFn, label, section = 'Kern', { prefix = false, hidden = false } = {}) {
  routes[path] = { renderFn, label, section, prefix, hidden };
  if (!sectionOrder.includes(section)) sectionOrder.push(section);
}

// Exact routes, plus prefix routes for pages with parameters: #/item/<typ>/<id>, #/inventory?q=...
function currentPath() {
  const hash = window.location.hash.slice(1).split('?')[0];
  if (hash && routes[hash]) return hash;
  const prefix = '/' + hash.split('/')[1];
  return routes[prefix] && routes[prefix].prefix ? prefix : '/';
}

function renderNav(navContainer) {
  navContainer.innerHTML = '';
  const active = currentPath();
  sectionOrder.forEach((section) => {
    const entries = Object.entries(routes).filter(([, r]) => r.section === section && !r.hidden);
    if (!entries.length) return;
    const group = document.createElement('div');
    group.className = 'nav-section';
    const heading = document.createElement('h3');
    heading.textContent = section;
    group.appendChild(heading);
    entries.forEach(([path, { label }]) => {
      const a = document.createElement('a');
      a.href = `#${path}`;
      a.textContent = label;
      a.className = 'nav-link' + (path === active ? ' active' : '');
      group.appendChild(a);
    });
    navContainer.appendChild(group);
  });
}

let header = null; // optionaler Kopf über jeder Seite (z. B. Hinweis «Szenario»)

function setHeader(fn) {
  header = fn;
}

function renderView(appContainer) {
  const path = currentPath();
  appContainer.innerHTML = '';
  window.scrollTo(0, 0);
  const head = header ? header() : null;
  if (!head) {
    routes[path].renderFn(appContainer);
    return;
  }
  const inner = document.createElement('div');
  appContainer.append(head, inner);
  routes[path].renderFn(inner);
}

function start(appContainer, navContainer) {
  const handle = () => {
    renderNav(navContainer);
    renderView(appContainer);
  };
  window.addEventListener('hashchange', handle);
  handle();
}

export const router = { register, start, setHeader };
