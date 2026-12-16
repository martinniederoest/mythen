import { api } from '../api.js';
import { el, formatDate } from '../helpers.js';
import { notify } from '../notify.js';
import { showPassword, fmtDateTime, ACTION_LABELS } from './users.js';

const ROLE_LABELS = { admin: 'Admin', editor: 'Bearbeiter', viewer: 'Leser' };

function fmtTs(ts) {
  return ts ? formatDate(new Date(ts * 1000).toISOString()) : '–';
}

// Mandanten verwalten (nur Systemadmins).
export function createTenantsView(onChanged) {
  return function render(container) {
    const wrapper = el('div', { class: 'view' });
    wrapper.appendChild(el('h2', { text: 'Mandanten' }));
    wrapper.appendChild(el('p', { class: 'hint', text: 'Jeder Mandant hat eigene Daten, einen eigenen Verlauf und eigene Benutzer. Systemadmins sehen alle Mandanten.' }));
    const nameInput = el('input', { type: 'text', placeholder: 'Name des Mandanten', required: 'true', minlength: '2' });
    const startSel = el('select', { id: 'tenantStart', 'aria-label': 'Startinhalt' }, [
      el('option', { value: '', text: 'Start: leer' }),
      el('option', { value: 'sample', text: 'Start: Musterdaten' }),
      el('option', { value: 'energie', text: 'Start: Referenzmodell Energie' })
    ]);
    const copySel = el('select', { 'aria-label': 'Zugriffe übernehmen von' }, [el('option', { value: '', text: 'Benutzer: keine übernehmen' })]);
    const form = el('form', { class: 'inline-form' }, [
      nameInput,
      startSel,
      copySel,
      el('button', { type: 'submit', class: 'btn primary', text: '+ Mandant' })
    ]);
    const listHost = el('div');
    wrapper.append(form, listHost);
    container.appendChild(wrapper);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api.post('tenants', { name: nameInput.value.trim(), sample: startSel.value === 'sample',
          template: startSel.value === 'energie' ? 'energie' : null,
          copyAccessFrom: copySel.value ? Number(copySel.value) : null });
        nameInput.value = '';
        startSel.value = '';
        notify(copySel.value ? `Mandant angelegt, ${res.copiedAccess} Zugriffe übernommen.` : 'Mandant angelegt.', 'success');
        onChanged();
        load();
      } catch (err) { notify(err.message, 'error'); }
    });

    async function load() {
      let tenants;
      try { tenants = await api.get('tenants'); } catch (err) { notify(err.message, 'error'); return; }
      copySel.replaceChildren(el('option', { value: '', text: 'Benutzer: keine übernehmen' }),
        ...tenants.map((t) => el('option', { value: String(t.id), text: `Benutzer wie in ${t.name}` })));
      listHost.innerHTML = '';
      listHost.appendChild(el('table', { class: 'data-table' }, [
        el('thead', {}, [el('tr', {}, ['Mandant', 'Benutzer', 'Angelegt', ''].map((h) => el('th', { text: h })))]),
        el('tbody', {}, tenants.map((t) => el('tr', {}, [
          el('td', { text: t.name }),
          el('td', { text: String(t.members) }),
          el('td', { text: fmtTs(t.createdAt) }),
          el('td', {}, [
            el('button', { class: 'btn small', text: 'Umbenennen', onclick: async () => {
              const name = prompt('Neuer Name', t.name);
              if (!name || name.trim() === t.name) return;
              try { await api.patch(`tenants/${t.id}`, { name: name.trim() }); onChanged(); load(); } catch (err) { notify(err.message, 'error'); }
            } }),
            el('button', { class: 'btn small danger', text: 'Löschen', onclick: async () => {
              const typed = prompt(`Mandant "${t.name}" mit allen Daten und Verlauf löschen? Die Benutzerkonten bleiben bestehen (unter Alle Konten).\n\nZur Bestätigung den Namen eingeben:`);
              if (typed === null) return;
              if (typed.trim() !== t.name) { notify('Name stimmt nicht, nichts gelöscht.', 'error'); return; }
              try { await api.del(`tenants/${t.id}`); notify('Mandant gelöscht.', 'success'); onChanged(); load(); } catch (err) { notify(err.message, 'error'); }
            } })
          ])
        ])))
      ]));
    }
    load();
  };
}

// Ähnliche Benutzernamen (Tippfehler wie «Christain» statt «Christian») vor dem Anlegen melden.
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

export function similarNames(name, existing) {
  const n = name.toLowerCase();
  return existing.filter((e) => {
    const x = e.toLowerCase();
    return x !== n && Math.abs(x.length - n.length) <= 2 && editDistance(x, n) <= 2;
  });
}

// Alle Konten und ihr Zugriff je Mandant (nur Systemadmins): Benutzer pro Mandant ein- und ausschliessen.
export function createAccountsView(me) {
  return function render(container) {
    const wrapper = el('div', { class: 'view accounts-view' });
    wrapper.appendChild(el('h2', { text: 'Alle Konten & Zugriff je Mandant' }));
    wrapper.appendChild(el('p', { class: 'hint', text: 'Je Mandant wählst du «kein Zugriff», Leser, Bearbeiter oder Admin. Systemadmins haben immer Zugriff auf alle Mandanten, auch auf neue. Konten werden nie gelöscht, nur gesperrt.' }));
    const notice = el('div');
    const nameInput = el('input', { type: 'text', placeholder: 'Benutzername', required: 'true', pattern: '[A-Za-z0-9._@\\-]+', 'aria-label': 'Benutzername' });
    const roleSel = el('select', { 'aria-label': 'Rolle' }, [
      ...Object.entries(ROLE_LABELS).map(([v, l]) => el('option', { value: v, text: l })),
      el('option', { value: 'system', text: 'Systemadmin (alle Mandanten)' })
    ]);
    roleSel.value = 'viewer';
    const scopeSel = el('select', { 'aria-label': 'Mandanten' }, [el('option', { value: 'all', text: 'in allen Mandanten' })]);
    const form = el('form', { class: 'inline-form' }, [nameInput, roleSel, scopeSel, el('button', { type: 'submit', class: 'btn primary', text: '+ Benutzer' })]);
    roleSel.addEventListener('change', () => { scopeSel.disabled = roleSel.value === 'system'; });
    const listHost = el('div');
    wrapper.append(form, notice, listHost);
    container.appendChild(wrapper);

    let users = [];
    let tenants = [];

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = nameInput.value.trim();
      const similar = similarNames(username, users.map((u) => u.username));
      if (similar.length && !confirm(`Es gibt schon ${similar.join(', ')}. Wirklich ein neues Konto «${username}» anlegen?`)) return;
      const body = { username };
      if (roleSel.value === 'system') body.systemAdmin = true;
      else {
        const ids = scopeSel.value === 'all' ? tenants.map((t) => t.id) : [Number(scopeSel.value)];
        body.tenants = Object.fromEntries(ids.map((id) => [id, roleSel.value]));
      }
      try {
        const created = await api.post('admin/users', body);
        nameInput.value = '';
        if (created.oneTimePassword) showPassword(notice, created.username, created.oneTimePassword);
        load();
      } catch (err) { notify(err.message, 'error'); }
    });

    async function call(fn) {
      try {
        const res = await fn();
        if (res && res.oneTimePassword) showPassword(notice, res.username, res.oneTimePassword);
      } catch (err) { notify(err.message, 'error'); }
      load();
    }

    function accessCell(u, t) {
      const current = u.tenants.find((x) => x.id === t.id);
      const sel = el('select', { 'aria-label': `Zugriff ${u.username} in ${t.name}`, class: 'access-select', 'data-user': u.username, 'data-tenant': t.name }, [
        el('option', { value: '', text: u.isSuperadmin ? '– (Systemadmin)' : '– kein Zugriff' }),
        ...Object.entries(ROLE_LABELS).map(([v, l]) => el('option', { value: v, text: l }))
      ]);
      sel.value = current ? current.role : '';
      sel.addEventListener('change', () => call(() => (sel.value
        ? api.put(`admin/users/${u.id}/tenants/${t.id}`, { role: sel.value })
        : api.del(`admin/users/${u.id}/tenants/${t.id}`))));
      return el('td', { class: current ? 'access-on' : (u.isSuperadmin ? 'access-sys' : 'access-off') }, [sel]);
    }

    function allTenants(u) {
      const sel = el('select', { 'aria-label': `Zugriff ${u.username} in allen Mandanten`, class: 'access-all' }, [
        el('option', { value: '', text: 'Alle Mandanten …' }),
        ...Object.entries(ROLE_LABELS).map(([v, l]) => el('option', { value: v, text: `überall ${l}` })),
        el('option', { value: 'none', text: 'überall kein Zugriff' })
      ]);
      sel.addEventListener('change', () => {
        const role = sel.value;
        if (!role) return;
        if (role === 'none' && !confirm(`${u.username} aus allen Mandanten entfernen? Das Konto bleibt bestehen.`)) { sel.value = ''; return; }
        call(async () => {
          for (const t of tenants) {
            const has = u.tenants.some((x) => x.id === t.id);
            if (role === 'none') { if (has) await api.del(`admin/users/${u.id}/tenants/${t.id}`); } else await api.put(`admin/users/${u.id}/tenants/${t.id}`, { role });
          }
          notify(`Zugriff von ${u.username} angepasst.`, 'success');
        });
      });
      return sel;
    }

    async function load() {
      try { [users, tenants] = await Promise.all([api.get('admin/users'), api.get('tenants')]); } catch (err) { notify(err.message, 'error'); return; }
      scopeSel.replaceChildren(el('option', { value: 'all', text: 'in allen Mandanten' }), ...tenants.map((t) => el('option', { value: String(t.id), text: `nur in ${t.name}` })));
      listHost.innerHTML = '';
      const noAccess = users.filter((u) => !u.isSuperadmin && !u.tenants.length && u.active);
      if (noAccess.length) {
        listHost.appendChild(el('p', { class: 'form-error', text: `Ohne Zugriff auf einen Mandanten: ${noAccess.map((u) => u.username).join(', ')}. Weise einen Mandanten zu oder sperre das Konto.` }));
      }
      const table = el('table', { class: 'data-table access-matrix' }, [
        el('thead', {}, [el('tr', {}, [el('th', { text: 'Benutzer' }), el('th', { text: 'Systemadmin' }),
          ...tenants.map((t) => el('th', { text: t.name })), el('th', { text: 'Status' }), el('th', { text: 'Letzte Anmeldung' }), el('th', { text: '' })])]),
        el('tbody', {}, users.map((u) => {
          const isMe = u.id === me.id;
          const sysBox = el('input', { type: 'checkbox', 'aria-label': `${u.username} ist Systemadmin` });
          sysBox.checked = u.isSuperadmin;
          sysBox.disabled = isMe;
          sysBox.addEventListener('change', () => call(() => api.patch(`admin/users/${u.id}`, { isSuperadmin: sysBox.checked })));
          return el('tr', { class: u.active ? '' : 'inactive', 'data-user': u.username }, [
            el('td', { text: u.username + (isMe ? ' (du)' : '') }),
            el('td', {}, [sysBox]),
            ...tenants.map((t) => accessCell(u, t)),
            el('td', { text: u.active ? (u.mustChangePassword ? 'Einmalpasswort offen' : 'aktiv') : 'gesperrt' }),
            el('td', { text: fmtTs(u.lastLogin) }),
            el('td', { class: 'actions' }, [
              allTenants(u),
              api.session.sso ? null : el('button', { class: 'btn small', text: 'Passwort zurücksetzen', onclick: () => {
                if (confirm(`Neues Einmalpasswort für ${u.username} erzeugen?`)) call(() => api.patch(`admin/users/${u.id}`, { resetPassword: true }).then((r) => ({ ...r, username: u.username })));
              } }),
              isMe ? null : el('button', { class: 'btn small', text: u.active ? 'Sperren' : 'Entsperren', onclick: () => call(() => api.patch(`admin/users/${u.id}`, { active: !u.active })) })
            ])
          ]);
        }))
      ]);
      listHost.appendChild(el('div', { class: 'matrix-scroll' }, [table]));
    }
    load();
  };
}

export function renderSystemAudit(container) {
  const wrapper = el('div', { class: 'view' });
  wrapper.appendChild(el('h2', { text: 'Systemprotokoll' }));
  wrapper.appendChild(el('p', { class: 'hint', text: 'Alle Anmeldungen und Änderungen über alle Mandanten (letzte 500).' }));
  const host = el('div');
  wrapper.appendChild(host);
  container.appendChild(wrapper);
  api.get('admin/audit?limit=500').then((rows) => {
    host.appendChild(el('table', { class: 'data-table' }, [
      el('thead', {}, [el('tr', {}, ['Zeit', 'Mandant', 'Benutzer', 'Aktion', 'Details'].map((h) => el('th', { text: h })))]),
      el('tbody', {}, rows.map((a) => el('tr', {}, [
        el('td', { text: fmtDateTime(a.ts) }),
        el('td', { text: a.tenant || '–' }),
        el('td', { text: a.username || '–' }),
        el('td', { text: ACTION_LABELS[a.action] || a.action }),
        el('td', { text: a.detail || '' })
      ])))
    ]));
  }).catch((err) => notify(err.message, 'error'));
}


// Sicherungen (nur Systemadmins): Liste und «Jetzt sichern». Zurückholen nur auf dem Server per Befehl.
export function renderBackups(container) {
  const w = el('div', { class: 'view' });
  w.appendChild(el('h2', { text: 'Sicherungen' }));
  w.appendChild(el('p', { class: 'hint', text: 'Die App sichert die ganze Datenbank jede Nacht (14 Tage, sonntags zusätzlich 8 Wochen) und vor jedem Update (die letzten 10). Zurückholen auf dem Server mit «python -m app.cli restore <Name>» – der Stand davor wird dabei ebenfalls gesichert.' }));
  const btn = el('button', { class: 'btn primary keep', id: 'backupNow', text: 'Jetzt sichern' });
  const host = el('div');
  w.append(btn, host);
  container.appendChild(w);
  const KIND = { taeglich: 'täglich', woechentlich: 'wöchentlich', 'vor-update': 'vor Update', manuell: 'von Hand', 'vor-wiederherstellung': 'vor Wiederherstellung' };
  async function load() {
    let res;
    try { res = await api.get('admin/backups'); } catch (err) { notify(err.message, 'error'); return; }
    host.innerHTML = '';
    if (res.managed) {
      btn.hidden = true;
      host.appendChild(el('p', { class: 'hint', text: `Hier sichert die Datenbank selbst: ${res.managed}. Zurückholen in Databricks unter Lakebase.` }));
      host.appendChild(importForm());
      return;
    }
    host.appendChild(el('p', { class: 'hint', text: `Ordner auf dem Server: ${res.dir}` }));
    host.appendChild(res.backups.length ? el('table', { class: 'data-table backup-list' }, [
      el('thead', {}, [el('tr', {}, ['Sicherung', 'Art', 'Zeit', 'Grösse'].map((h) => el('th', { text: h })))]),
      el('tbody', {}, res.backups.map((b) => el('tr', {}, [
        el('td', { text: b.name }), el('td', { text: KIND[b.kind] || b.kind }),
        el('td', { text: fmtDateTime(b.createdAt) }), el('td', { text: `${Math.max(1, Math.round(b.size / 1024))} KB` })
      ])))
    ]) : el('p', { class: 'hint', text: 'Noch keine Sicherungen.' }));
  }
  // Umzug (z. B. agadi.ch -> Azure Databricks): SQLite-Sicherung übernehmen, nur in eine unberührte Installation.
  function importForm() {
    const file = el('input', { type: 'file', accept: '.db', id: 'importFile' });
    const mapping = el('textarea', { rows: '5', id: 'importMapping', placeholder: 'martin=martin@firma.ch\nchristian=christian@firma.ch' });
    const go = el('button', { class: 'btn primary keep', id: 'importGo', text: 'Sicherung übernehmen' });
    go.addEventListener('click', async () => {
      if (!file.files.length) { notify('Bitte eine Sicherung (.db) wählen.', 'error'); return; }
      if (!confirm('Alle Daten und Konten hier werden durch die Sicherung ersetzt. Weiter?')) return;
      const form = new FormData();
      form.append('file', file.files[0]);
      form.append('mapping', mapping.value);
      try {
        const r = await api.uploadForm('admin/import-sqlite', form);
        notify(`Übernommen: ${r.tenants} Mandanten, ${r.users} Konten, ${r.dataset_history} Verlaufsstände.`, 'success');
        setTimeout(() => location.reload(), 1500);
      } catch (err) { notify(err.message, 'error'); }
    });
    return el('div', { class: 'entity-form' }, [
      el('h3', { text: 'Daten aus einer Mythen-Sicherung übernehmen' }),
      el('p', { class: 'hint', text: 'Für den Umzug: Sicherung (.db) von agadi.ch, PC oder Mac mini hochladen. Ersetzt alles und geht nur, solange hier noch nichts erfasst wurde. Benutzernamen umbenennen, damit sie zur Anmeldung passen: eine Zeile je Konto, «alt=neu».' }),
      el('div', { class: 'form-row' }, [el('label', { text: 'Sicherung' }), file]),
      el('div', { class: 'form-row' }, [el('label', { text: 'Benutzernamen umbenennen' }), mapping]),
      go
    ]);
  }
  btn.addEventListener('click', async () => {
    try { const r = await api.post('admin/backups'); notify(`Gesichert: ${r.name}`, 'success'); load(); } catch (err) { notify(err.message, 'error'); }
  });
  load();
}
