import { api } from '../api.js';
import { store } from '../store.js';
import { el } from '../helpers.js';
import { notify } from '../notify.js';

const LABELS = {
  capabilities: 'Capabilities', applications: 'Applikationen', projects: 'Projekte', zielbilder: 'Zielbilder',
  components: 'Komponenten', vendors: 'Vendoren', riskFindings: 'Risiken', segments: 'Segmente', epics: 'Epics',
  objectives: 'Strategische Ziele', processes: 'Geschäftsprozesse', organizations: 'Organisationen',
  platforms: 'Plattformen', interfaces: 'Schnittstellen', dataObjects: 'Datenobjekte',
  techCategories: 'Technologie-Kategorien', domains: 'Domains'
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
      wrapper.appendChild(el('h3', { text: 'Excel hochladen' }));
      wrapper.appendChild(importPanel({ path: 'excel/import', applyLabel: 'Übernehmen (ersetzt alle Daten)',
        confirmText: 'Alle Daten der App werden durch den Inhalt der Excel-Datei ersetzt. Der bisherige Stand bleibt im Verlauf. Fortfahren?' }));
    }
    wrapper.appendChild(el('h3', { text: 'Nur Geschäftsprozesse' }));
    wrapper.appendChild(processExcelPanel(role));
    container.appendChild(wrapper);
  };
}


// Eigene Excel-Datei nur für die Geschäftsprozesse (Ebene 1–3 mit Capabilities). Der Import ersetzt nur die Prozesse.
export function processExcelPanel(role) {
  const box = el('div', { class: 'process-excel' });
  box.appendChild(el('p', { class: 'hint', text: 'Prozesse in bis zu 3 Ebenen mit ihren Capabilities in einer eigenen Excel-Datei. Beim Hochladen werden nur die Prozesse ersetzt, alle anderen Daten bleiben.' }));
  box.appendChild(el('div', { class: 'form-actions' }, [
    el('button', { class: 'btn keep', text: 'Prozess-Vorlage herunterladen', onclick: () => api.download(api.t('excel/processes/template')) }),
    el('button', { class: 'btn keep', text: 'Prozesse als Excel', onclick: () => api.download(api.t('excel/processes/export')) })
  ]));
  if (role !== 'viewer') {
    box.appendChild(importPanel({ path: 'excel/processes/import', applyLabel: 'Prozesse übernehmen (ersetzt nur die Prozesse)',
      confirmText: 'Alle Geschäftsprozesse werden durch den Inhalt der Excel-Datei ersetzt. Alle anderen Daten bleiben. Der bisherige Stand bleibt im Verlauf. Fortfahren?' }));
  }
  return box;
}

function importPanel({ path, applyLabel, confirmText }) {
  const box = el('div');
  const fileInput = el('input', { type: 'file', accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const result = el('div', { class: 'import-result' });
  const checkBtn = el('button', { class: 'btn primary', text: 'Prüfen' });
  let checkedFile = null;
  let checkedVersion = null;

  checkBtn.addEventListener('click', async () => {
    const file = fileInput.files[0];
    if (!file) { notify('Bitte zuerst eine Excel-Datei wählen.', 'error'); return; }
    if (store.hasUnsavedChanges()) { notify('Es werden noch Änderungen gespeichert, bitte kurz warten.', 'error'); return; }
    checkBtn.disabled = true;
    result.innerHTML = '';
    try {
      checkedVersion = store.serverVersion();
      const res = await api.upload(api.t(path), file);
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
    result.appendChild(el('table', { class: 'data-table' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: 'Bereich' }), el('th', { text: 'Einträge' })])]),
      el('tbody', {}, Object.entries(res.counts).map(([k, v]) => el('tr', {}, [el('td', { text: LABELS[k] || k }), el('td', { text: String(v) })])))
    ]));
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
    result.appendChild(el('button', { class: 'btn primary', text: applyLabel, onclick: apply }));
  }

  async function apply() {
    if (!checkedFile) return;
    if (!confirm(confirmText)) return;
    try {
      const v = checkedVersion !== null && checkedVersion !== undefined ? `&version=${checkedVersion}` : '';
      const res = await api.upload(api.t(`${path}?apply=true${v}`), checkedFile);
      if (!res.applied) { showResult(res); return; }
      await store.init();
      notify('Excel-Daten übernommen.', 'success');
      result.innerHTML = '';
      fileInput.value = '';
      checkedFile = null;
      window.dispatchEvent(new Event('hashchange'));
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  box.appendChild(el('div', { class: 'form-actions' }, [fileInput, checkBtn]));
  box.appendChild(result);
  return box;
}
