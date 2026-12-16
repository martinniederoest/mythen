import { api } from '../api.js';
import { el, formatDate } from '../helpers.js';
import { notify } from '../notify.js';

const ROLE_LABELS = { admin: 'Admin', editor: 'Bearbeiter', viewer: 'Leser' };
const ROLE_HINT = 'Rollen gelten je Mandant. Admin: alles inkl. Benutzer und Verlauf · Bearbeiter: Daten ändern und Excel hochladen · Leser: nur ansehen';

function fmtTs(ts) {
  return ts ? formatDate(new Date(ts * 1000).toISOString()) : '–';
}

export function showPassword(host, username, password) {
  host.innerHTML = '';
  host.appendChild(el('div', { class: 'one-time-password' }, [
    el('p', {}, [`Einmalpasswort für `, el('strong', { text: username }), ':']),
    el('code', { text: password }),
    el('p', { class: 'hint', text: 'Wird nur jetzt angezeigt. Gib es der Person auf sicherem Weg weiter; sie muss es bei der ersten Anmeldung ändern.' }),
    el('button', { class: 'btn small', text: 'Ausblenden', onclick: () => { host.innerHTML = ''; } })
  ]));
}

export function createUsersView(me, tenantName) {
  return function render(container) {
    const wrapper = el('div', { class: 'view' });
    wrapper.appendChild(el('h2', { text: `Benutzer – ${tenantName}` }));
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
        const created = await api.post(api.t('users'), { username: nameInput.value.trim(), role: roleSelect.value });
        nameInput.value = '';
        if (created.oneTimePassword) showPassword(notice, created.username, created.oneTimePassword);
        else notify(`${created.username} wurde dem Mandanten hinzugefügt.`, 'success');
        load();
      } catch (err) {
        notify(err.message, 'error');
      }
    });

    wrapper.append(form, notice, listHost);
    container.appendChild(wrapper);

    async function patch(u, body, success) {
      try {
        const res = await api.patch(api.t(`users/${u.id}`), body);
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
        users = await api.get(api.t('users'));
      } catch (err) {
        notify(err.message, 'error');
        return;
      }
      listHost.innerHTML = '';
      const rows = users.map((u) => {
        if (u.systemAdminOnly) {
          return el('tr', { class: u.active ? 'system-admin' : 'system-admin inactive' }, [
            el('td', { text: u.username + (u.id === me.id ? ' (du)' : '') }),
            el('td', { text: 'Systemadmin' }),
            el('td', { text: u.active ? 'aktiv' : 'gesperrt' }),
            el('td', { text: '–' }),
            el('td', {}, [el('span', { class: 'hint', text: 'Zugriff auf alle Mandanten, verwaltet unter Alle Konten' })])
          ]);
        }
        const roleSel = el('select', { 'aria-label': `Rolle von ${u.username}` }, Object.entries(ROLE_LABELS).map(([v, l]) => el('option', { value: v, text: l })));
        roleSel.value = u.role;
        roleSel.addEventListener('change', () => patch(u, { role: roleSel.value }, 'Rolle geändert.'));
        const isMe = u.id === me.id;
        roleSel.disabled = isMe;
        return el('tr', { class: u.active ? '' : 'inactive' }, [
          el('td', { text: u.username + (isMe ? ' (du)' : '') }),
          el('td', {}, [roleSel]),
          el('td', { text: u.active ? (u.mustChangePassword ? 'Einmalpasswort offen' : 'aktiv') : 'gesperrt' }),
          el('td', { text: fmtTs(u.lastLogin) }),
          el('td', {}, [
            !u.canManageAccount ? el('span', { class: 'hint', text: 'Konto auch in anderen Mandanten' }) : api.session.sso ? null : el('button', { class: 'btn small', text: 'Passwort zurücksetzen', onclick: () => {
              if (confirm(`Neues Einmalpasswort für ${u.username} erzeugen? Bestehende Anmeldungen werden beendet.`)) patch(u, { resetPassword: true });
            } }),
            isMe || !u.canManageAccount ? null : el('button', { class: 'btn small', text: u.active ? 'Sperren' : 'Entsperren', onclick: () => patch(u, { active: !u.active }) }),
            isMe ? null : el('button', { class: 'btn small danger', text: 'Entfernen', onclick: async () => {
              if (!confirm(`${u.username} aus diesem Mandanten entfernen? Das Konto selbst bleibt bestehen (unter Alle Konten) und kann später wieder zugeordnet werden.`)) return;
              try { await api.del(api.t(`users/${u.id}`)); load(); } catch (err) { notify(err.message, 'error'); }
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

export const ACTION_LABELS = {
  sample_loaded: 'Musterdaten geladen', member_added: 'Zum Mandanten hinzugefügt', user_removed: 'Aus Mandant entfernt',
  tenant_created: 'Mandant angelegt', tenant_renamed: 'Mandant umbenannt', tenant_deleted: 'Mandant gelöscht',
  superadmin_created: 'Systemadmin angelegt', account_updated: 'Konto geändert',
  data_saved: 'Daten geändert', excel_import: 'Excel-Import', restored: 'Stand wiederhergestellt',
  login: 'Anmeldung', login_failed: 'Fehlgeschlagene Anmeldung', password_changed: 'Passwort geändert',
  password_reset: 'Passwort zurückgesetzt', user_created: 'Benutzer angelegt', user_updated: 'Benutzer geändert',
  user_deleted: 'Benutzer gelöscht'
};

export function fmtDateTime(ts) {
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
        const [history, audit] = await Promise.all([api.get(api.t('history')), api.get(api.t('audit?limit=200'))]);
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
                await api.post(api.t(`history/${h.id}/restore`));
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
