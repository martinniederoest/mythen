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
    const sampleBox = el('input', { type: 'checkbox', id: 'withSample' });
    const form = el('form', { class: 'inline-form' }, [
      nameInput,
      el('label', { class: 'checkbox-label', for: 'withSample' }, [sampleBox, ' mit Musterdaten']),
      el('button', { type: 'submit', class: 'btn primary', text: '+ Mandant' })
    ]);
    const listHost = el('div');
    wrapper.append(form, listHost);
    container.appendChild(wrapper);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api.post('tenants', { name: nameInput.value.trim(), sample: sampleBox.checked });
        nameInput.value = '';
        sampleBox.checked = false;
        notify('Mandant angelegt.', 'success');
        onChanged();
        load();
      } catch (err) { notify(err.message, 'error'); }
    });

    async function load() {
      let tenants;
      try { tenants = await api.get('tenants'); } catch (err) { notify(err.message, 'error'); return; }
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
              const typed = prompt(`Mandant "${t.name}" mit allen Daten und Verlauf löschen? Konten, die nur zu diesem Mandanten gehören, werden auch gelöscht.\n\nZur Bestätigung den Namen eingeben:`);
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

// Alle Konten über alle Mandanten (nur Systemadmins).
export function createAccountsView(me) {
  return function render(container) {
    const wrapper = el('div', { class: 'view' });
    wrapper.appendChild(el('h2', { text: 'Alle Konten' }));
    wrapper.appendChild(el('p', { class: 'hint', text: 'Konten mit ihren Mandanten. Benutzer einem Mandanten zuordnen: im Mandanten unter Administration → Benutzer (bestehende Namen kann nur ein Systemadmin hinzufügen). Hier zusätzlich: Systemadmins anlegen.' }));
    const notice = el('div');
    const nameInput = el('input', { type: 'text', placeholder: 'Benutzername', required: 'true', pattern: '[A-Za-z0-9._@\\-]+' });
    const form = el('form', { class: 'inline-form' }, [nameInput, el('button', { type: 'submit', class: 'btn primary', text: '+ Systemadmin' })]);
    const listHost = el('div');
    wrapper.append(form, notice, listHost);
    container.appendChild(wrapper);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const created = await api.post('admin/users', { username: nameInput.value.trim(), role: 'admin' });
        nameInput.value = '';
        showPassword(notice, created.username, created.oneTimePassword);
        load();
      } catch (err) { notify(err.message, 'error'); }
    });

    async function patch(u, body) {
      try {
        const res = await api.patch(`admin/users/${u.id}`, body);
        if (res.oneTimePassword) showPassword(notice, u.username, res.oneTimePassword);
        if (res.deleted) notify(`${u.username} gehörte zu keinem Mandanten mehr und wurde gelöscht.`, 'success');
      } catch (err) { notify(err.message, 'error'); }
      load();
    }

    async function load() {
      let users;
      try { users = await api.get('admin/users'); } catch (err) { notify(err.message, 'error'); return; }
      listHost.innerHTML = '';
      listHost.appendChild(el('table', { class: 'data-table' }, [
        el('thead', {}, [el('tr', {}, ['Benutzer', 'Mandanten', 'Status', 'Letzte Anmeldung', ''].map((h) => el('th', { text: h })))]),
        el('tbody', {}, users.map((u) => {
          const isMe = u.id === me.id;
          const tenants = u.tenants.map((t) => `${t.name} (${ROLE_LABELS[t.role]})`).join(', ');
          return el('tr', { class: u.active ? '' : 'inactive' }, [
            el('td', { text: u.username + (isMe ? ' (du)' : '') }),
            el('td', { text: [u.isSuperadmin ? 'Systemadmin' : '', tenants].filter(Boolean).join(' · ') || '–' }),
            el('td', { text: u.active ? (u.mustChangePassword ? 'Einmalpasswort offen' : 'aktiv') : 'gesperrt' }),
            el('td', { text: fmtTs(u.lastLogin) }),
            el('td', {}, [
              el('button', { class: 'btn small', text: 'Passwort zurücksetzen', onclick: () => {
                if (confirm(`Neues Einmalpasswort für ${u.username} erzeugen?`)) patch(u, { resetPassword: true });
              } }),
              isMe ? null : el('button', { class: 'btn small', text: u.isSuperadmin ? 'Systemadmin entziehen' : 'Zum Systemadmin', onclick: () => patch(u, { isSuperadmin: !u.isSuperadmin }) }),
              isMe ? null : el('button', { class: 'btn small', text: u.active ? 'Sperren' : 'Entsperren', onclick: () => patch(u, { active: !u.active }) }),
              isMe ? null : el('button', { class: 'btn small danger', text: 'Löschen', onclick: async () => {
                if (!confirm(`Konto ${u.username} ganz löschen (alle Mandanten)?`)) return;
                try { await api.del(`admin/users/${u.id}`); load(); } catch (err) { notify(err.message, 'error'); }
              } })
            ])
          ]);
        }))
      ]));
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
