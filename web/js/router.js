const routes = {};
const sectionOrder = [];

function register(path, renderFn, label, section = 'Kern') {
  routes[path] = { renderFn, label, section };
  if (!sectionOrder.includes(section)) sectionOrder.push(section);
}

function currentPath() {
  const hash = window.location.hash.slice(1);
  return hash && routes[hash] ? hash : '/';
}

function renderNav(navContainer) {
  navContainer.innerHTML = '';
  const active = currentPath();
  sectionOrder.forEach((section) => {
    const entries = Object.entries(routes).filter(([, r]) => r.section === section);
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

function renderView(appContainer) {
  const path = currentPath();
  appContainer.innerHTML = '';
  routes[path].renderFn(appContainer);
}

function start(appContainer, navContainer) {
  const handle = () => {
    renderNav(navContainer);
    renderView(appContainer);
  };
  window.addEventListener('hashchange', handle);
  handle();
}

export const router = { register, start };
