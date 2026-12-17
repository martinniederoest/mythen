// Small wrapper around the server API. Relative URLs: the app works at / (Mac mini) and at /mythen/ (agadi.ch).
// Anmeldung über Azure Databricks (Entra-SSO): keine eigenen Passwörter, kein Abmelden in der App.
export const session = { sso: false };

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function request(method, path, { json, form } = {}) {
  const headers = { 'X-Mythen': '1' };
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }
  const res = await fetch(`api/${path}`, { method, headers, body, credentials: 'same-origin' });
  let payload = null;
  const type = res.headers.get('content-type') || '';
  if (type.includes('application/json')) payload = await res.json();
  if (!res.ok) {
    let message = `Fehler ${res.status}`;
    if (payload && typeof payload.detail === 'string') message = payload.detail;
    else if (payload && Array.isArray(payload.detail)) message = 'Ungültige Eingabe.';
    throw new ApiError(res.status, message, payload);
  }
  return payload;
}

let tenantId = null;

// Paths below api/t/<mandant>/ for the currently selected tenant.
function t(path) {
  if (tenantId === null) throw new Error('Kein Mandant gewählt.');
  return `t/${tenantId}/${path}`;
}

export const api = {
  session,
  setTenant(id) { tenantId = id; },
  tenant: () => tenantId,
  t,
  get: (path) => request('GET', path),
  post: (path, json) => request('POST', path, { json: json ?? {} }),
  put: (path, json) => request('PUT', path, { json }),
  patch: (path, json) => request('PATCH', path, { json }),
  del: (path) => request('DELETE', path),
  uploadForm: (path, form) => request('POST', path, { form }),
  upload: (path, file) => {
    const form = new FormData();
    form.append('file', file);
    return request('POST', path, { form });
  },
  download(path) {
    const a = document.createElement('a');
    a.href = `api/${path}`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
};
