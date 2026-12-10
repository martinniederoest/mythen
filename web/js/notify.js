// Unobtrusive messages at the bottom of the page (replaces alert()).
let host;

export function notify(text, kind = 'info', { sticky = false, action } = {}) {
  if (!host) {
    host = document.createElement('div');
    host.className = 'toasts';
    document.body.appendChild(host);
  }
  const toast = document.createElement('div');
  toast.className = `toast toast-${kind}`;
  toast.textContent = text;
  if (action) {
    const btn = document.createElement('button');
    btn.className = 'btn small';
    btn.textContent = action.label;
    btn.addEventListener('click', action.onClick);
    toast.appendChild(btn);
  }
  const close = document.createElement('button');
  close.className = 'toast-close';
  close.setAttribute('aria-label', 'Schliessen');
  close.textContent = '×';
  close.addEventListener('click', () => toast.remove());
  toast.appendChild(close);
  host.appendChild(toast);
  if (!sticky) setTimeout(() => toast.remove(), 5000);
  return toast;
}
