import { api } from '../api.js';
import { el, formatDate } from '../helpers.js';
import { notify } from '../notify.js';

const ROLE_LABELS = { admin: 'Admin', editor: 'Bearbeiter', viewer: 'Leser' };
const ROLE_HINT = 'Admin: alles inkl. Benutzerverwaltung · Bearbeiter: Daten ändern und Excel hochladen · Leser: nur ansehen';

function fmtTs(ts) {
  return ts ? formatDate(new Date(ts * 1000).toISOString()) : '–';
}

function showPassword(host, username, password) {
  host.innerHTML = '';
  host.appendChild(el('div', { class: 'one-time-password' }, [
    el('p', {}, [`Einmalpasswort für `, el('strong', { text: username }), ':']),
    el('code', { text: password }),
    el('p', { class: 'hint', text: 'Wird nur jetzt angezeigt. Gib es der Person auf sicherem Weg weiter; sie muss es bei der ersten Anmeldung ändern.' }),
    el('button', { class: 'btn small', text: 'Ausblenden', onclick: () => { host.innerHTML = ''; } })
  ]));
}

export function createUsersView(me) {
  return function render(container) {
    const wrapper = el('div', { class: 'view' });
    wrapper.appendChild(el('h2', { text: 'Benutzer' }));
    wrapper.appendChild(el('p', { class: 'hint', text: ROLE_HINT }));
    const notice = el('div');
    const listHost = el('div');

    const nameInput = el('input', { type: 'text', placeholder: 'Benutzername', required: 'true', pattern: '[A-Za-z0-9._@\\-]+' });
    const roleSelect = el('select', {}, Object.entries(ROLE_LABELS).map(([v, l]) => el('option', { value: v, text: l })));
    roleSelect.value = 'viewer';
    const form = el('form', { class: 'inline-form' }, [nameInput, roleSelect, el('button', { type: 'submit', class: 'btn primary', text: '+ Benutzer' })]);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const created = await api.post('users', { username: nameInput.value.trim(), role: roleSelect.value });
        nameInput.value = '';
        showPassword(notice, created.username, created.oneTimePassword);
        load();
      } catch (err) {
        notify(err.message, 'error');
      }
    });

    wrapper.append(form, notice, listHost);
    container.appendChild(wrapper);

    async function patch(u, body, success) {
      try {
        const res = await api.patch(`users/${u.id}`, body);
        if (res.oneTimePassword) showPassword(notice, u.username, res.oneTimePassword);
        if (success) notify(success, 'success');
        load();
      } catch (err) {
        notify(err.message, 'error');
        load();
      }
    }

    async function load() {
      let users;
      try {
        users = await api.get('users');
      } catch (err) {
        notify(err.message, 'error');
        return;
      }
      listHost.innerHTML = '';
      const rows = users.map((u) => {
        const roleSel = el('select', { 'aria-label': `Rolle von ${u.username}` }, Object.entries(ROLE_LABELS).map(([v, l]) => el('option', { value: v, text: l })));
        roleSel.value = u.role;
        roleSel.addEventListener('change', () => patch(u, { role: roleSel.value }, 'Rolle geändert.'));
        const isMe = u.id === me.id;
        return el('tr', { class: u.active ? '' : 'inactive' }, [
          el('td', { text: u.username + (isMe ? ' (du)' : '') }),
          el('td', {}, [roleSel]),
          el('td', { text: u.active ? (u.mustChangePassword ? 'Einmalpasswort offen' : 'aktiv') : 'gesperrt' }),
          el('td', { text: fmtTs(u.lastLogin) }),
          el('td', {}, [
            el('button', { class: 'btn small', text: 'Passwort zurücksetzen', onclick: () => {
              if (confirm(`Neues Einmalpasswort für ${u.username} erzeugen? Bestehende Anmeldungen werden beendet.`)) patch(u, { resetPassword: true });
            } }),
            isMe ? null : el('button', { class: 'btn small', text: u.active ? 'Sperren' : 'Entsperren', onclick: () => patch(u, { active: !u.active }) }),
            isMe ? null : el('button', { class: 'btn small danger', text: 'Löschen', onclick: async () => {
              if (!confirm(`Benutzer ${u.username} löschen?`)) return;
              try { await api.del(`users/${u.id}`); load(); } catch (err) { notify(err.message, 'error'); }
            } })
          ])
        ]);
      });
      listHost.appendChild(el('table', { class: 'data-table' }, [
        el('thead', {}, [el('tr', {}, ['Benutzer', 'Rolle', 'Status', 'Letzte Anmeldung', ''].map((h) => el('th', { text: h })))]),
        el('tbody', {}, rows)
      ]));
    }

    load();
  };
}

const ACTION_LABELS = {
  data_saved: 'Daten geändert', excel_import: 'Excel-Import', restored: 'Stand wiederhergestellt',
  login: 'Anmeldung', login_failed: 'Fehlgeschlagene Anmeldung', password_changed: 'Passwort geändert',
  password_reset: 'Passwort zurückgesetzt', user_created: 'Benutzer angelegt', user_updated: 'Benutzer geändert',
  user_deleted: 'Benutzer gelöscht'
};

function fmtDateTime(ts) {
  return new Intl.DateTimeFormat('de-CH', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(ts * 1000));
}

export function createHistoryView(store) {
  return function render(container) {
    const wrapper = el('div', { class: 'view' });
    wrapper.appendChild(el('h2', { text: 'Verlauf & Protokoll' }));
    wrapper.appendChild(el('p', { class: 'hint', text: 'Die letzten 50 Datenstände vor jeder Änderung. Ein Stand kann wiederhergestellt werden; der aktuelle Stand landet dabei selbst im Verlauf.' }));
    const historyHost = el('div');
    const auditHost = el('div');
    wrapper.append(historyHost, el('h3', { text: 'Protokoll' }), auditHost);
    container.appendChild(wrapper);

    async function load() {
      try {
        const [history, audit] = await Promise.all([api.get('history'), api.get('audit?limit=200')]);
        historyHost.innerHTML = '';
        historyHost.appendChild(el('table', { class: 'data-table' }, [
          el('thead', {}, [el('tr', {}, ['Ersetzt am', 'Version', 'Stand von', 'Ersetzt durch', 'Anlass', ''].map((h) => el('th', { text: h })))]),
          el('tbody', {}, history.map((h) => el('tr', {}, [
            el('td', { text: fmtDateTime(h.ts) }),
            el('td', { text: String(h.version) }),
            el('td', { text: h.updated_by || '–' }),
            el('td', { text: h.replaced_by || '–' }),
            el('td', { text: ACTION_LABELS[h.action] || h.action }),
            el('td', {}, [el('button', { class: 'btn small', text: 'Wiederherstellen', onclick: async () => {
              if (!confirm(`Stand Version ${h.version} wiederherstellen? Alle Daten werden ersetzt.`)) return;
              try {
                await api.post(`history/${h.id}/restore`);
                await store.init();
                notify('Stand wiederhergestellt.', 'success');
                load();
              } catch (err) { notify(err.message, 'error'); }
            } })])
          ])))
        ]));
        auditHost.innerHTML = '';
        auditHost.appendChild(el('table', { class: 'data-table' }, [
          el('thead', {}, [el('tr', {}, ['Zeit', 'Benutzer', 'Aktion', 'Details'].map((h) => el('th', { text: h })))]),
          el('tbody', {}, audit.map((a) => el('tr', {}, [
            el('td', { text: fmtDateTime(a.ts) }),
            el('td', { text: a.username || '–' }),
            el('td', { text: ACTION_LABELS[a.action] || a.action }),
            el('td', { text: a.detail || '' })
          ])))
        ]));
      } catch (err) {
        notify(err.message, 'error');
      }
    }
    load();
  };
}
