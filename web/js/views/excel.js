import { api } from '../api.js';
import { store } from '../store.js';
import { el } from '../helpers.js';
import { notify } from '../notify.js';

const LABELS = {
  capabilities: 'Capabilities', applications: 'Applikationen', projects: 'Projekte', zielbilder: 'Zielbilder',
  components: 'Komponenten', vendors: 'Vendoren', riskFindings: 'Risiken', segments: 'Segmente', epics: 'Epics'
};

export function createExcelView(role) {
  const canEdit = role !== 'viewer';
  return function render(container) {
    const wrapper = el('div', { class: 'view' });
    wrapper.appendChild(el('h2', { text: 'Excel' }));
    wrapper.appendChild(el('p', { class: 'hint', text: 'Daten als Excel herunterladen oder eine ausgefüllte Excel-Datei hochladen. Die Vorlage enthält auf dem ersten Blatt eine Anleitung.' }));
    wrapper.appendChild(el('div', { class: 'form-actions' }, [
      el('button', { class: 'btn keep', text: 'Leere Vorlage herunterladen', onclick: () => api.download(api.t('excel/template')) }),
      el('button', { class: 'btn keep', text: 'Aktuelle Daten als Excel', onclick: () => api.download(api.t('excel/export')) })
    ]));

    if (canEdit) {
      const fileInput = el('input', { type: 'file', accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const result = el('div', { class: 'import-result' });
      const checkBtn = el('button', { class: 'btn primary', text: 'Prüfen' });
      let checkedFile = null;

      checkBtn.addEventListener('click', async () => {
        const file = fileInput.files[0];
        if (!file) { notify('Bitte zuerst eine Excel-Datei wählen.', 'error'); return; }
        if (store.hasUnsavedChanges()) { notify('Es werden noch Änderungen gespeichert, bitte kurz warten.', 'error'); return; }
        checkBtn.disabled = true;
        result.innerHTML = '';
        try {
          const res = await api.upload(api.t('excel/import'), file);
          checkedFile = res.ok ? file : null;
          showResult(res);
        } catch (err) {
          notify(err.message, 'error');
        } finally {
          checkBtn.disabled = false;
        }
      });
      fileInput.addEventListener('change', () => { checkedFile = null; result.innerHTML = ''; });

      function showResult(res) {
        result.innerHTML = '';
        const counts = el('table', { class: 'data-table' }, [
          el('thead', {}, [el('tr', {}, [el('th', { text: 'Bereich' }), el('th', { text: 'Einträge' })])]),
          el('tbody', {}, Object.entries(res.counts).map(([k, v]) => el('tr', {}, [el('td', { text: LABELS[k] || k }), el('td', { text: String(v) })])))
        ]);
        result.appendChild(counts);
        if (res.warnings.length) {
          result.appendChild(el('h3', { text: 'Hinweise' }));
          result.appendChild(el('ul', { class: 'warn-list' }, res.warnings.map((w) => el('li', { text: w }))));
        }
        if (res.errors.length) {
          result.appendChild(el('h3', { text: `Fehler (${res.errors.length}${res.errors.length >= 200 ? '+' : ''})` }));
          result.appendChild(el('p', { class: 'hint', text: 'Bitte in der Excel-Datei korrigieren und erneut prüfen. Es wurde nichts übernommen.' }));
          result.appendChild(el('ul', { class: 'error-list' }, res.errors.map((w) => el('li', { text: w }))));
          return;
        }
        result.appendChild(el('p', { class: 'ok', text: 'Die Datei ist fehlerfrei.' }));
        result.appendChild(el('button', {
          class: 'btn primary',
          text: 'Übernehmen (ersetzt alle Daten)',
          onclick: apply
        }));
      }

      async function apply() {
        if (!checkedFile) return;
        if (!confirm('Alle Daten der App werden durch den Inhalt der Excel-Datei ersetzt. Der bisherige Stand bleibt im Verlauf. Fortfahren?')) return;
        try {
          const res = await api.upload(api.t('excel/import?apply=true'), checkedFile);
          if (!res.applied) { showResult(res); return; }
          await store.init();
          notify('Excel-Daten übernommen.', 'success');
          result.innerHTML = '';
          fileInput.value = '';
          checkedFile = null;
        } catch (err) {
          notify(err.message, 'error');
        }
      }

      wrapper.appendChild(el('h3', { text: 'Excel hochladen' }));
      wrapper.appendChild(el('div', { class: 'form-actions' }, [fileInput, checkBtn]));
      wrapper.appendChild(result);
    }
    container.appendChild(wrapper);
  };
}
