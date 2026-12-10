import { api } from '../api.js';
import { el } from '../helpers.js';

// Login page, shown instead of the app as long as nobody is logged in.
export function renderLogin(container, onDone) {
  const user = el('input', { type: 'text', autocomplete: 'username', required: 'true', autofocus: 'true' });
  const pass = el('input', { type: 'password', autocomplete: 'current-password', required: 'true' });
  const msg = el('p', { class: 'form-error', role: 'alert' });
  const submit = el('button', { type: 'submit', class: 'btn primary', text: 'Anmelden' });
  const form = el('form', { class: 'entity-form auth-form' }, [
    el('h2', { text: 'MythenApp – Anmelden' }),
    el('div', { class: 'form-row' }, [el('label', { text: 'Benutzername' }), user]),
    el('div', { class: 'form-row' }, [el('label', { text: 'Passwort' }), pass]),
    msg,
    el('div', { class: 'form-actions' }, [submit])
  ]);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    submit.disabled = true;
    try {
      await api.post('login', { username: user.value.trim(), password: pass.value });
      onDone();
    } catch (err) {
      msg.textContent = err.message;
      pass.value = '';
    } finally {
      submit.disabled = false;
    }
  });
  container.appendChild(el('div', { class: 'auth-page' }, [form]));
}

// Change own password; forced after the first login with a one-time password.
export function renderPasswordForm(container, { forced = false, onDone } = {}) {
  const current = el('input', { type: 'password', autocomplete: 'current-password', required: 'true' });
  const next = el('input', { type: 'password', autocomplete: 'new-password', required: 'true', minlength: '10' });
  const repeat = el('input', { type: 'password', autocomplete: 'new-password', required: 'true', minlength: '10' });
  const msg = el('p', { class: 'form-error', role: 'alert' });
  const form = el('form', { class: 'entity-form auth-form' }, [
    el('h2', { text: forced ? 'Neues Passwort festlegen' : 'Passwort ändern' }),
    forced ? el('p', { class: 'hint', text: 'Du hast dich mit einem Einmalpasswort angemeldet. Bitte wähle jetzt ein eigenes (mindestens 10 Zeichen).' }) : null,
    el('div', { class: 'form-row' }, [el('label', { text: forced ? 'Einmalpasswort' : 'Aktuelles Passwort' }), current]),
    el('div', { class: 'form-row' }, [el('label', { text: 'Neues Passwort' }), next]),
    el('div', { class: 'form-row' }, [el('label', { text: 'Neues Passwort wiederholen' }), repeat]),
    msg,
    el('div', { class: 'form-actions' }, [el('button', { type: 'submit', class: 'btn primary keep', text: 'Speichern' })])
  ]);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    if (next.value !== repeat.value) {
      msg.textContent = 'Die beiden neuen Passwörter stimmen nicht überein.';
      return;
    }
    try {
      await api.post('me/password', { current: current.value, new: next.value });
      if (onDone) onDone();
    } catch (err) {
      msg.textContent = err.message;
    }
  });
  container.appendChild(el('div', { class: forced ? 'auth-page' : 'view' }, [form]));
}
