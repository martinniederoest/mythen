// Browser-Tests der MythenApp (Playwright). Startet einen eigenen Server mit Wegwerf-Datenbank, legt einen
// Systemadmin an und prüft alle Seiten und die wichtigsten Abläufe. Aufruf:  node e2e/run.mjs
// Umgebung: PYTHON (Standard: python3), PLAYWRIGHT_CHANNEL (z. B. chrome), E2E_PORT (Standard 8650).
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  ({ chromium } = createRequire(process.env.PLAYWRIGHT_FROM || '/opt/node22/lib/node_modules/')('playwright'));
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const python = process.env.PYTHON || 'python3';
const port = process.env.E2E_PORT || '8650';
const base = `http://127.0.0.1:${port}/`;
const dir = mkdtempSync(join(tmpdir(), 'mythen-e2e-'));
const env = { ...process.env, MYTHEN_DB: join(dir, 'e2e.db'), MYTHEN_COOKIE_SECURE: 'false' };

const out = execFileSync(python, ['-m', 'app.cli', 'create-admin', 'martin'], { cwd: root, env }).toString();
const otp = out.split(': ')[1].split(/\s/)[0];
const server = spawn(python, ['-m', 'uvicorn', 'app.main:app', '--port', port], { cwd: root, env, stdio: 'ignore' });

const failures = [];
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (err) { failures.push(`${name}: ${err.message.split('\n')[0]}`); console.log('FAIL', name, '-', process.env.E2E_VERBOSE ? err.message : err.message.split('\n')[0]); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

async function waitForServer() {
  for (let i = 0; i < 50; i += 1) {
    try { if ((await fetch(base + 'healthz')).ok) return; } catch { /* noch nicht da */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server startet nicht');
}

const PAGES = ['/', 'dashboard', 'management-roadmap', 'inventory', 'applications', 'capabilities', 'domains', 'segments',
  'projects', 'epics', 'roadmap', 'capability-roadmap', 'zielbild', 'objectives', 'strategy', 'processes', 'organizations', 'usage-matrix',
  'process-map', 'process-matrix', 'time-matrix', 'criticality', 'redundancy', 'portfolio', 'platforms', 'interfaces', 'interface-map', 'data-objects',
  'obsolescence', 'risks', 'dependencies', 'tech-categories', 'alignment', 'costs', 'vendors', 'excel', 'data-quality',
  'decisions', 'scenarios', 'impact', 'regulatory', 'ai-systems', 'contracts', 'contract-timeline',
  'password', 'users', 'history', 'tenants', 'accounts', 'system-audit', 'backups'];

let browser;
try {
  await waitForServer();
  browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {});
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|Unauthorized|502 \(Bad Gateway\)/.test(m.text())) jsErrors.push(m.text()); });
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  const saved = () => page.waitForSelector('#saveStatus:has-text("Gespeichert")');
  const go = async (path) => { await page.goto(base + '#/' + path.replace(/^\//, '')); await page.waitForTimeout(250); };

  await step('E2E-01 Anmeldung mit Einmalpasswort und Passwortwechsel', async () => {
    await page.goto(base);
    await page.fill('input[autocomplete=username]', 'martin');
    await page.fill('input[autocomplete=current-password]', 'falsch-falsch');
    await page.click('button:has-text("Anmelden")');
    await page.waitForSelector('text=Benutzername oder Passwort falsch');
    await page.fill('input[autocomplete=current-password]', otp);
    await page.click('button:has-text("Anmelden")');
    await page.waitForSelector('text=Neues Passwort festlegen');
    const pw = page.locator('input[type=password]');
    await pw.nth(0).fill(otp); await pw.nth(1).fill('e2e-passwort-123'); await pw.nth(2).fill('e2e-passwort-123');
    await page.click('button:has-text("Speichern")');
    await page.waitForSelector('#nav >> text=Dashboard');
  });

  await step('E2E-02 Alle Seiten laden ohne Fehler', async () => {
    for (const p of PAGES) {
      await go(p);
      const text = await page.locator('#app').innerText();
      expect(text.trim().length > 20, `Seite ${p} ist leer`);
    }
    expect(!jsErrors.length, 'JS-Fehler: ' + jsErrors.join(' | '));
  });

  await step('E2E-03 Dashboard zeigt Kennzahlen und Domains', async () => {
    await go('dashboard');
    const t = await page.locator('#app').innerText();
    for (const w of ['Applikationen im Einsatz', 'Datenqualität', 'nach Domain', 'Handlungsbedarf']) expect(t.includes(w), 'fehlt ' + w);
  });

  await step('E2E-04 Neue Objekte in allen generischen Bereichen anlegen, bearbeiten, löschen', async () => {
    const sheets = [['domains', 'Domain'], ['objectives', 'Strategisches Ziel'], ['processes', 'Prozess / Wertstrom'],
      ['organizations', 'Organisation'], ['platforms', 'Plattform'], ['data-objects', 'Datenobjekt'],
      ['tech-categories', 'Technologie-Kategorie']];
    for (const [route, label] of sheets) {
      await go(route);
      await page.click(`#app button:has-text("+ ${label}")`);
      await page.fill('#f-name', `E2E ${label}`);
      await page.fill('#f-notes', 'Bemerkung aus dem Browser-Test');
      await page.click('#app form button[type=submit]');
      await saved();
      await page.waitForSelector(`#app a.fs-link:has-text("E2E ${label}")`);
      await page.click(`#app tr:has-text("E2E ${label}") button:has-text("Bearbeiten")`);
      await page.fill('#f-name', `E2E ${label} geändert`);
      await page.click('#app form button[type=submit]');
      await saved();
      await page.waitForSelector(`#app a.fs-link:has-text("E2E ${label} geändert")`);
      await page.click(`#app tr:has-text("E2E ${label} geändert") button:has-text("Löschen")`);
      await saved();
      expect(!(await page.locator(`#app a.fs-link:has-text("E2E ${label} geändert")`).count()), `${route}: nicht gelöscht`);
    }
  });

  await step('E2E-05 Schnittstelle braucht beide Applikationen', async () => {
    await go('interfaces');
    await page.click('#app button:has-text("+ Schnittstelle")');
    await page.fill('#f-name', 'E2E Schnittstelle');
    await page.click('#app form button[type=submit]');
    await page.waitForSelector('#app .form-error');
  });

  await step('E2E-06 Steckbrief: Zusatzangaben, Bemerkung und Kommentar', async () => {
    await go('applications');
    await page.click('#app a.fs-link:has-text("GridControl SCADA")');
    await page.waitForSelector('text=Verweise auf dieses Objekt');
    await page.click('#app button:has-text("Zusatzangaben bearbeiten")');
    await page.fill('#f-userCount', '222');
    await page.fill('#f-notes', 'Bemerkung E2E');
    await page.click('#app form button[type=submit]');
    await saved();
    await page.waitForSelector('#app td:has-text("222")');
    await page.fill('#app .comment-form textarea', 'Kommentar E2E');
    await page.click('#app button:has-text("Kommentieren")');
    await saved();
    await page.waitForSelector('text=Kommentar E2E');
    await page.reload();
    await page.waitForSelector('text=Kommentar E2E');
    await page.waitForSelector('text=Bemerkung E2E');
  });

  await step('E2E-07 Inventar: Suche und Filter', async () => {
    await page.goto(base + '#/inventory?q=Oracle');
    await page.waitForTimeout(300);
    const t = await page.locator('#app').innerText();
    expect(t.includes('Oracle Database 12c') && !t.includes('GridControl NextGen'), 'Suche filtert nicht');
  });

  await step('E2E-08 Segment einer Domain zuordnen', async () => {
    await go('segments');
    await page.click('#app button:has-text("+ Segment")');
    await page.fill('#app form input[type=text]', 'E2E Segment');
    await page.selectOption('#app form select', { label: 'IT' });
    await page.click('#app form button[type=submit]');
    await saved();
    const it = await page.locator('#app').innerText();
    expect(/IT\s+Data & Development[^\n]*\n[\s\S]*E2E Segment/.test(it), 'Segment nicht unter IT');
  });

  await step('E2E-09 Portfolio nach Domain färben', async () => {
    await go('portfolio');
    await page.selectOption('#app select >> nth=3', 'domain');
    await page.waitForSelector('#app .stack-legend:has-text("Grid")');
  });

  await step('E2E-10 Excel: Export, Prüfen, Übernehmen', async () => {
    await go('excel');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Aktuelle Daten als Excel')]);
    const file = join(dir, 'export.xlsx');
    await dl.saveAs(file);
    await page.setInputFiles('input[type=file][accept^=".xlsx"]', file);
    await page.click('button:has-text("Prüfen")');
    await page.waitForSelector('text=Die Datei ist fehlerfrei.');
    await page.click('text=Übernehmen (ersetzt alle Daten)');
    await page.waitForSelector('text=Excel-Daten übernommen.');
    await go('applications');
    await page.click('#app a.fs-link:has-text("GridControl SCADA")');
    await page.waitForSelector('text=Kommentar E2E');  // Kommentare bleiben beim Import erhalten
  });

  await step('E2E-11 Verlauf: alter Stand wiederherstellen', async () => {
    await go('history');
    await page.waitForSelector('#app button:has-text("Wiederherstellen")');
    await page.locator('#app button:has-text("Wiederherstellen")').first().click();
    await page.waitForTimeout(800);
    expect(!jsErrors.length, 'JS-Fehler: ' + jsErrors.join(' | '));
  });

  await step('E2E-22 Capability-Roadmap: Systeme mit Lifecycle je Capability, Filter L0–L3 und Teilbaum, Ausbau', async () => {
    await go('capability-roadmap');
    await page.waitForSelector('#app .roadmap .cap-rm-cap');
    expect(await page.locator('#app .cap-rm-system .roadmap-seg').count() > 5, 'keine Lifecycle-Abschnitte');
    const phases = await page.locator('#app .cap-rm-system .roadmap-seg').allInnerTexts();
    expect(phases.includes('Aktiv') && phases.includes('Phase-out'), `Phasen fehlen: ${[...new Set(phases)]}`);
    // Systeme stehen unter ihrer Capability
    const order = await page.locator('#app .roadmap-row').evaluateAll((rows) => rows.map((r) => (r.classList.contains('cap-rm-cap') ? 'C' : r.classList.contains('cap-rm-system') ? 'S' : '')).join(''));
    expect(/CS/.test(order), `keine Systeme unter Capabilities: ${order}`);
    for (const l of [0, 1, 2]) await page.uncheck(`#cap-rm-l${l}`);
    const subs = await page.locator('#app .cap-rm-cap .roadmap-label-sub').allInnerTexts();
    expect(subs.length > 0 && subs.every((t) => t.startsWith('L3')), `Ebenen-Filter L3 falsch: ${subs.join(' | ')}`);
    for (const l of [0, 1, 2]) await page.check(`#cap-rm-l${l}`);
    const all = await page.locator('#app .cap-rm-cap').count();
    const value = await page.locator('#app select[aria-label="Teilbaum wählen"] option:has-text("Netzführung")').getAttribute('value');
    await page.selectOption('#app select[aria-label="Teilbaum wählen"]', value);
    const part = await page.locator('#app .cap-rm-cap').count();
    expect(part > 0 && part < all, `Teilbaum-Filter: ${part} von ${all}`);
    await page.selectOption('#app select[aria-label="Teilbaum wählen"]', '');
    await page.check('#cap-rm-onlyWithSystems');
    expect(await page.locator('#app .cap-rm-cap').count() <= all, 'Filter «nur mit Systemen»');
    await page.uncheck('#cap-rm-onlyWithSystems');
    // Ausbau der Capability im Steckbrief pflegen und einblenden
    await page.click('#app .cap-rm-undated a:text-is("Schaltprogramm erstellen")');
    await page.click('#app button:has-text("Zusatzangaben bearbeiten")');
    await page.fill('#f-plannedStart', '2027-03-01');
    await page.fill('#f-plannedEnd', '2027-09-30');
    await page.selectOption('#f-roadmapStatus', 'In Umsetzung');
    await page.click('#app form button[type=submit]');
    await saved();
    await go('capability-roadmap');
    await page.check('#cap-rm-showBuildout');
    await page.waitForSelector('#app .cap-rm-cap:has(.roadmap-label-main:text-is("Schaltprogramm erstellen")) .roadmap-bar.cap-rm-active');
    await page.uncheck('#cap-rm-showBuildout');
    await page.check('#cap-rm-showProjects');
    expect(await page.locator('#app .cap-rm-project').count() > 0, 'keine Projektzeilen');
    await page.uncheck('#cap-rm-showProjects');
  });

  await step('E2E-16 Prozesslandkarte mit 3 Ebenen und Capabilities', async () => {
    await go('process-map');
    await page.click('#app button:has-text("Alle Ebenen")');
    for (const t of ['Ebene 1', 'Ebene 2', 'Ebene 3', 'Netz sicher betreiben', 'Störung erkennen', 'Zahlung überwachen']) {
      await page.waitForSelector(`#app :text("${t}")`);
    }
    expect(await page.locator('#app .pm-node-l3 .tag').count() > 5, 'keine Capabilities bei Ebene 3');
  });

  await step('E2E-20 Prozesslandkarte je Prozess und je Ebene auf- und zuklappen, suchen', async () => {
    await go('process-map');
    await page.click('#app button:has-text("Nur Ebene 1")');
    expect(!(await page.locator('#app .pm-node-l2').count()), 'Ebene 2 trotz «Nur Ebene 1» sichtbar');
    await page.click('#app .pm-node-l1:has(a:text-is("Netz sicher betreiben")) > .pm-row .pm-toggle');
    await page.waitForSelector('#app .pm-node-l2 :text("Störung")');
    expect(!(await page.locator('#app .pm-node-l3').count()), 'Ebene 3 aufgeklappt, obwohl nur Ebene 1 geöffnet');
    await page.reload();
    await page.waitForSelector('#app .pm-node-l2');  // Zustand bleibt erhalten
    await page.click('#app .pm-node-l1:has(a:text-is("Netz sicher betreiben")) > .pm-row .pm-toggle');
    expect(!(await page.locator('#app .pm-node-l2').count()), 'zuklappen geht nicht');
    await page.click('#app button:has-text("Bis Ebene 2")');
    expect(await page.locator('#app .pm-node-l2').count() > 0 && !(await page.locator('#app .pm-node-l3').count()), '«Bis Ebene 2» falsch');
    await page.fill('#app .pm-search', 'Zahlung überwachen');
    await page.waitForSelector('#app .pm-hit :text("Zahlung überwachen")');
    expect(await page.locator('#app .pm-node-l1').count() === 1, 'Suche zeigt fremde Prozesse');
    await page.fill('#app .pm-search', '');
  });

  await step('E2E-21 Viele Prozesse (10 / 50 / 200): Landkarte und Matrix bleiben schnell', async () => {
    const result = await page.evaluate(async () => {
      const me = await (await fetch('api/me')).json();
      const tid = me.tenants[0].id;
      const cur = await (await fetch(`api/t/${tid}/data`)).json();
      const caps = cur.data.capabilities.map((c) => c.id);
      const procs = cur.data.processes;
      let n = 0;
      for (let a = 1; a <= 10; a += 1) {
        const l1 = { id: `gen-${a}`, name: `Gross ${String(a).padStart(2, '0')}`, type: 'Prozess', capabilityIds: [] };
        procs.push(l1);
        for (let b = 1; b <= 5; b += 1) {
          const l2 = { id: `gen-${a}-${b}`, name: `Gross ${a}.${b}`, type: 'Prozess', parentId: l1.id, capabilityIds: [caps[n++ % caps.length]] };
          procs.push(l2);
          for (let c = 1; c <= 4; c += 1) {
            procs.push({ id: `gen-${a}-${b}-${c}`, name: `Gross ${a}.${b}.${c}`, type: 'Prozess', parentId: l2.id,
              capabilityIds: [caps[n++ % caps.length], caps[n++ % caps.length]] });
          }
        }
      }
      const r = await fetch(`api/t/${tid}/data`, { method: 'PUT', headers: { 'X-Mythen': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: cur.version, data: cur.data }) });
      return r.status;
    });
    expect(result === 200, `Speichern der grossen Prozessliste: ${result}`);
    await page.reload();
    await go('process-map');
    await page.waitForSelector('#app .pm-counts');
    const counts = await page.locator('#app .pm-counts').innerText();
    expect(/Ebene 3: 2\d\d/.test(counts), `Zählung falsch: ${counts}`);
    const t0 = Date.now();
    await page.click('#app button:has-text("Alle Ebenen")');
    await page.waitForSelector('#app .pm-node-l3 :text("Gross 10.5.4")');
    const openMs = Date.now() - t0;
    expect(openMs < 3000, `Aufklappen dauert ${openMs} ms`);
    expect(await page.locator('#app .pm-node').count() >= 260, 'nicht alle Prozesse sichtbar');
    await page.click('#app button:has-text("Nur Ebene 1")');
    expect(await page.locator('#app .pm-node').count() < 30, 'Zuklappen hat nicht gewirkt');
    await page.fill('#app .pm-search', 'Gross 7.3');
    await page.waitForSelector('#app .pm-status:has-text("5 Treffer")');
    await page.fill('#app .pm-search', '');
    await go('process-matrix');
    await page.selectOption('#app .pm-toolbar select', '1');
    const shown = await page.locator('#app .pm-matrix tbody tr:not([hidden])').count();
    expect(shown >= 10 && shown < 20, `Matrix-Filter Ebene 1 zeigt ${shown}`);
    await page.selectOption('#app .pm-toolbar select', '3');
  });

  await step('E2E-17 Capability einem weiteren Prozess zuordnen (Matrix)', async () => {
    await go('process-matrix');
    const box = page.locator('#app tr:has(a:text-is("Partner-Onboarding")) input[type=checkbox]').first();
    const before = await box.isChecked();
    await box.click();
    await saved();
    await page.reload();
    await page.waitForSelector('#app .pm-matrix');
    const after = await page.locator('#app tr:has(a:text-is("Partner-Onboarding")) input[type=checkbox]').first().isChecked();
    expect(after === !before, 'Zuordnung nicht gespeichert');
  });

  await step('E2E-18 Ebene 3 kann keine Kinder haben', async () => {
    await go('processes');
    await page.click('#app button:has-text("+ Prozess / Wertstrom")');
    const options = await page.locator('#f-parentId option').allInnerTexts();
    expect(options.includes('Störung beheben') && !options.includes('Störung erkennen'), 'Ebene-3-Prozess als Eltern wählbar');
    await page.click('#app form button:has-text("Abbrechen")');
  });

  await step('E2E-19 Prozesse separat als Excel exportieren und wieder einlesen', async () => {
    await go('process-map');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#app button:has-text("Prozesse als Excel")')]);
    const file = join(dir, 'prozesse.xlsx');
    await dl.saveAs(file);
    await page.setInputFiles('#app .process-excel input[type=file]', file);
    await page.click('#app .process-excel button:has-text("Prüfen")');
    await page.waitForSelector('#app .process-excel :text("Die Datei ist fehlerfrei.")');
    await page.click('#app button:has-text("Prozesse übernehmen")');
    await page.waitForSelector('text=Excel-Daten übernommen.');
    await page.fill('#app .pm-search', 'Zahlung überwachen');
    await page.waitForSelector('#app .pm-hit :text("Zahlung überwachen")');
  });

  await step('E2E-24 Impact-Analyse: betroffene Systeme, Capabilities ohne Ausweichsystem, Grafik', async () => {
    await go('applications');
    await page.click('#app a.fs-link:has-text("GridControl SCADA")');
    await page.waitForSelector('#app svg.context-diagram');
    expect(await page.locator('#app svg.context-diagram a').count() >= 4, 'Kontextdiagramm leer');
    await page.click('#app a:has-text("Impact-Analyse")');
    await page.waitForSelector('#app .impact-graphic');
    const t = await page.locator('#app').innerText();
    expect(t.includes('DataLake') && t.includes('MaintainIt'), 'Bezüger fehlen');
    expect(t.includes('kein Ausweichsystem') || t.includes('Ausweichsysteme'), 'Capabilities fehlen');
    await page.uncheck('#impactTransitive');
    await page.waitForSelector('#app .impact-col');
  });

  await step('E2E-25 Datenqualität: Bestätigen, Score je Domain und Person, Pflichtfelder je Typ', async () => {
    await go('applications');
    await page.click('#app a.fs-link:has-text("ForecastPro")');
    await page.click('#app button:has-text("Angaben bestätigen")');
    await saved();
    await page.waitForSelector('#app .fresh-ok:has-text("von martin")');
    await go('data-quality');
    await page.waitForSelector('#myOpenItems');
    await page.waitForSelector('#app table.dq-domains td:has-text("Grid")');
    await page.waitForSelector('#app table.dq-people td:has-text("Anna Keller")');
    await page.click('#requiredFields summary');
    await page.selectOption('#reqType', 'aiSystems');
    for (const box of await page.locator('#requiredFields input[type=checkbox]').all()) await box.uncheck();
    await page.check('#requiredFields input[value=name]');
    await page.click('#requiredFields button:has-text("Speichern")');
    await saved();
    await page.waitForSelector('#app table.dq-types tr:has-text("KI-Register") td.small:text-is("Name")');
    await page.reload();
    await page.waitForSelector('#app table.dq-types tr:has-text("KI-Register") td.small:text-is("Name")');
  });

  await step('E2E-26 Architekturentscheid mit fortlaufender Nummer, KI-Register', async () => {
    await go('decisions');
    await page.click('#app button:has-text("+ Architekturentscheid")');
    await page.fill('#f-name', 'E2E Entscheid');
    await page.click('#app form button[type=submit]');
    await saved();
    await page.waitForSelector('#app tr:has-text("E2E Entscheid") .badge:has-text("ADR-7")');
    await go('ai-systems');
    await page.waitForSelector('#app a.fs-link:has-text("Lastprognose-Modell")');
  });

  await step('E2E-27 Verträge & Fristen und Regulatorik Energie', async () => {
    await go('contracts');
    await page.waitForSelector('#contractCalendar .cal-month');
    await page.waitForSelector('#app table.contracts-table td:has-text("GridControl SCADA")');
    await page.waitForSelector('#app table.cap-costs td:has-text("Netzführung")');
    await go('regulatory');
    await page.waitForSelector('#app table.critical-systems td:has-text("GridControl SCADA")');
    await page.waitForSelector('#app table.reg-gaps tr:has-text("GridControl NextGen") td:has-text("Notfall-Kontakt")');
  });

  await step('E2E-35 Verträge & Lifecycle: Zeitachse mit Vertragsende, End of Life und Start Beschaffung', async () => {
    await go('contract-timeline');
    await page.waitForSelector('#contractTimeline .ct-app');
    expect(await page.locator('#contractTimeline .ct-mark.ct-end').count() > 3, 'keine Vertragsende-Marken');
    expect(await page.locator('#contractTimeline .ct-procurement').count() >= 3, 'keine Beschaffungs-Balken');
    await page.waitForSelector('#app table.contract-timeline-table tr:has-text("FinanceSuite") .badge:has-text("nach dem Kündigungstermin")');
    // Start Beschaffung im Steckbrief erfassen
    await page.click('#app table.contract-timeline-table a:text-is("MaintainIt")');
    await page.click('#app button:has-text("Zusatzangaben bearbeiten")');
    await page.fill('#f-procurementStart', '2026-12-01');
    await page.click('#app form button[type=submit]');
    await saved();
    await go('contract-timeline');
    await page.waitForSelector('#app table.contract-timeline-table tr:has-text("MaintainIt") td:has-text("01.12.2026")');
    await page.selectOption('#app select[aria-label="Sortierung"]', 'name');
    expect(!jsErrors.length, 'JS-Fehler: ' + jsErrors.join(' | '));
  });

  await step('E2E-36 Projekte: Konzept-, Beschaffungs- und Realisierungsphase erfassen und darstellen', async () => {
    await go('projects');
    await page.waitForSelector('#projectPhases .phase-realization');
    await page.click('#app tr:has-text("Prognose 2.0") button:has-text("Edit")');
    await page.fill('[data-phase="procurementFrom"]', '2027-03-01');
    await page.fill('[data-phase="procurementTo"]', '2027-01-31');
    await page.click('#app form button[type=submit]');
    await page.waitForSelector('#app .form-error:has-text("Beschaffungsphase")');
    await page.fill('[data-phase="procurementTo"]', '2027-06-30');
    await page.fill('[data-phase="realizationFrom"]', '2027-07-01');
    await page.fill('[data-phase="realizationTo"]', '2027-12-31');
    await page.click('#app form button[type=submit]');
    await saved();
    await page.waitForSelector('#app tr:has-text("Prognose 2.0") .phase-chip.phase-procurement');
    expect(await page.locator('#projectPhases .roadmap-row:has-text("Prognose 2.0") .roadmap-seg').count() === 3, 'Prognose 2.0 hat nicht 3 Phasen');
    await go('roadmap');
    await page.waitForSelector('#app .roadmap .phase-concept');
  });

  await step('E2E-28 Szenario anlegen, bearbeiten, vergleichen, übernehmen', async () => {
    await go('scenarios');
    await page.fill('#scenarioName', 'E2E Szenario');
    await page.click('#app form button[type=submit]');
    await page.waitForSelector('#app .scenario-list td:has-text("E2E Szenario")');
    await page.click('#app .scenario-list tr:has-text("E2E Szenario") button:has-text("Bearbeiten")');
    await page.waitForSelector('#scenarioBanner');
    await go('domains');
    await page.waitForSelector('#scenarioBanner');
    await page.click('#app button:has-text("+ Domain")');
    await page.fill('#f-name', 'E2E Szenario-Domain');
    await page.click('#app form button[type=submit]');
    await saved();
    await page.click('#scenarioBanner button:has-text("Zurück zum Ist")');
    await page.waitForSelector('#app .scenario-mode:has-text("im Ist")');
    expect(!(await page.locator('#scenarioBanner').count()), 'Banner im Ist');
    await go('domains');
    expect(!(await page.locator('#app a.fs-link:has-text("E2E Szenario-Domain")').count()), 'Szenario-Änderung im Ist');
    await go('scenarios');
    await page.click('#app .scenario-list tr:has-text("E2E Szenario") button:has-text("Mit Ist vergleichen")');
    await page.waitForSelector('#scenarioCompare td.added');
    await page.click('#app .scenario-list tr:has-text("E2E Szenario") button:has-text("Übernehmen")');
    await page.waitForSelector('#app .scenario-list tr:has-text("E2E Szenario") td:text-is("übernommen")');
    await go('domains');
    await page.waitForSelector('#app a.fs-link:has-text("E2E Szenario-Domain")');
  });

  await step('E2E-29 ArchiMate-Export und Referenzmodell Energie', async () => {
    await go('excel');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#archimateBtn')]);
    expect(dl.suggestedFilename().endsWith('-archimate.xml'), 'Dateiname');
    await page.click('#addReference');
    await page.waitForSelector('text=Capabilities ergänzt.');
    await go('capabilities');
    await page.waitForSelector('#app :text("Meldewesen Cybervorfälle")');
    await go('tenants');
    await page.fill('#app form input[type=text]', 'E2E Energie');
    await page.selectOption('#tenantStart', 'energie');
    await page.click('#app form button[type=submit]');
    await page.waitForSelector('#app td:has-text("E2E Energie")');
  });

  await step('E2E-30 Zwei Fenster gleichzeitig: Änderungen werden zusammengeführt, fremde Änderungen angezeigt', async () => {
    // beim Neuladen denselben Mandanten behalten (seit E2E-29 gibt es «E2E Energie», alphabetisch zuerst)
    const tid = String(await page.evaluate(() => import('./js/api.js').then((m) => m.api.tenant())));
    await page.evaluate((t) => localStorage.setItem('mythen-tenant', t), tid);
    const other = await ctx.newPage();
    await other.goto(base + '#/domains');
    await other.waitForSelector('#app button:has-text("+ Domain")');
    await go('domains');
    await page.click('#app button:has-text("+ Domain")');
    await page.fill('#f-name', 'Fenster Eins');
    await page.click('#app form button[type=submit]');
    await saved();
    // das zweite Fenster kennt «Fenster Eins» noch nicht und speichert trotzdem
    await other.click('#app button:has-text("+ Domain")');
    await other.fill('#f-name', 'Fenster Zwei');
    await other.click('#app form button[type=submit]');
    await other.waitForSelector('.toast:has-text("Zusammengeführt mit den Änderungen von martin")');
    await other.click('.toast:has-text("Zusammengeführt") button:has-text("Ansicht aktualisieren")');
    await other.waitForSelector('#app a.fs-link:has-text("Fenster Eins")');
    // das erste Fenster holt die fremde Änderung bei der nächsten Abfrage
    await page.evaluate(() => import('./js/store.js').then((m) => m.store.poll()));
    await page.waitForSelector('.toast:has-text("hat Änderungen gespeichert")');
    await page.click('.toast:has-text("hat Änderungen gespeichert") button:has-text("Ansicht aktualisieren")');
    await page.waitForSelector('#app a.fs-link:has-text("Fenster Zwei")');
    await other.close();
  });

  await step('E2E-31 Server kurz weg (Update): Speichern wird wiederholt, nichts geht verloren', async () => {
    let fails = 2;
    await page.route('**/api/t/*/data', (route) => {
      if (route.request().method() === 'PUT' && fails > 0) { fails -= 1; return route.fulfill({ status: 502, body: 'Bad Gateway' }); }
      return route.continue();
    });
    await go('domains');
    await page.click('#app button:has-text("+ Domain")');
    await page.fill('#f-name', 'Während Update');
    await page.click('#app form button[type=submit]');
    await page.waitForSelector('#saveStatus:has-text("speichert gleich erneut")');
    await page.waitForSelector('#saveStatus:has-text("Gespeichert")', { timeout: 20000 });
    await page.unroute('**/api/t/*/data');
    await page.reload();
    await page.waitForSelector('#app a.fs-link:has-text("Während Update")');
  });

  await step('E2E-32 Neue App-Version wird angezeigt; Sicherungen', async () => {
    await page.route('**/api/t/*/data/state', async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      return route.fulfill({ response: res, json: { ...body, build: 'neu123456789' } });
    });
    await page.evaluate(() => import('./js/store.js').then((m) => m.store.poll()));
    await page.waitForSelector('.toast:has-text("neue Version der App")');
    await page.unroute('**/api/t/*/data/state');
    await go('backups');
    await page.click('#backupNow');
    await page.waitForSelector('#app table.backup-list td:has-text("von Hand")');
    await page.waitForSelector('#app table.backup-list td:has-text("vor Update")');
  });

  await step('E2E-33 Testumgebung: roter Balken auf jeder Seite', async () => {
    await page.route('**/healthz', async (route) => {
      const res = await route.fetch();
      return route.fulfill({ response: res, json: { ...(await res.json()), environment: 'TESTUMGEBUNG' } });
    });
    await page.reload();
    await page.waitForSelector('#envBanner:has-text("TESTUMGEBUNG")');
    expect((await page.title()).startsWith('[TESTUMGEBUNG]'), 'Titel ohne Hinweis');
    await page.unroute('**/healthz');
    await page.reload();
    await page.waitForSelector('#nav');
    expect(!(await page.locator('#envBanner').count()), 'Balken im echten System');
  });

  await step('E2E-34 Freigabe-Knopf in der Testumgebung', async () => {
    const sha = 'b'.repeat(40);
    let posted = 0;
    await page.route('**/healthz', async (route) => {
      const res = await route.fetch();
      return route.fulfill({ response: res, json: { ...(await res.json()), environment: 'TESTUMGEBUNG' } });
    });
    await page.route('**/api/admin/release', (route) => {
      if (route.request().method() === 'POST') {
        posted += 1;
        return route.fulfill({ status: 202, json: { started: true, commit: sha, actionsUrl: 'https://github.com/martinniederoest/mythen/actions/workflows/freigabe.yml' } });
      }
      return route.fulfill({ json: { available: true, reason: '', commit: sha, actionsUrl: '' } });
    });
    await page.reload();
    await page.click('#envBanner .release-btn');
    await page.waitForSelector('#envBanner:has-text("Freigabe gestartet")');
    expect(posted === 1, 'Freigabe nicht ausgelöst');
    await page.unroute('**/api/admin/release');
    await page.reload();
    await page.waitForSelector('#envBanner:has-text("Freigabe nicht möglich")');
    expect(!(await page.locator('#envBanner .release-btn').count()), 'Knopf ohne Token');
    await page.unroute('**/healthz');
    await page.reload();
    await page.waitForSelector('#nav');
  });

  let viewerPw;
  await step('E2E-12 Benutzer anlegen (Leser)', async () => {
    await go('users');
    await page.fill('#app input[pattern]', 'leser');
    await page.selectOption('#app form select', 'viewer');
    await page.click('#app form button[type=submit]');
    const pwEl = page.locator('#app .one-time-password code');
    await pwEl.waitFor();
    viewerPw = (await pwEl.innerText()).trim();
    expect(viewerPw.length >= 10, 'kein Einmalpasswort');
    await page.waitForSelector('#app tr.system-admin:has-text("martin")');
  });

  await step('E2E-13 Leser sieht alles, kann nichts ändern', async () => {
    const vctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const v = await vctx.newPage();
    v.on('dialog', (d) => d.accept());
    await v.goto(base);
    await v.fill('input[autocomplete=username]', 'leser');
    await v.fill('input[autocomplete=current-password]', viewerPw);
    await v.click('button:has-text("Anmelden")');
    await v.waitForSelector('text=Neues Passwort festlegen');
    const pw = v.locator('input[type=password]');
    await pw.nth(0).fill(viewerPw); await pw.nth(1).fill('leser-passwort-1'); await pw.nth(2).fill('leser-passwort-1');
    await v.click('button:has-text("Speichern")');
    await v.waitForSelector('#nav >> text=Dashboard');
    expect(await v.evaluate(() => document.body.classList.contains('readonly')), 'readonly fehlt');
    expect(!(await v.locator('#nav >> text=Benutzer').count()), 'Leser sieht Benutzerverwaltung');
    const status = await v.evaluate(async () => {
      const me = await (await fetch('api/me')).json();
      const r = await fetch(`api/t/${me.tenants[0].id}/data`, { method: 'PUT', headers: { 'X-Mythen': '1', 'Content-Type': 'application/json' }, body: '{"version":1,"data":{}}' });
      return r.status;
    });
    expect(status === 403, 'Leser konnte speichern: ' + status);
    await vctx.close();
  });

  await step('E2E-14 Mandant anlegen und wechseln', async () => {
    await go('tenants');
    await page.fill('#app form input[type=text]', 'E2E Mandant');
    await page.click('#app form button[type=submit]');
    await page.waitForSelector('#app td:has-text("E2E Mandant")');
    await page.reload();
    await page.selectOption('#tenantSelect', { label: 'E2E Mandant' });
    await page.waitForSelector('#tenantSelect');
    expect((await page.locator('#tenantSelect option:checked').innerText()) === 'E2E Mandant', 'Wechsel fehlgeschlagen');
  });

  await step('E2E-23 Zugriff je Mandant: Konto für alle Mandanten, Tippfehler-Warnung, ein- und ausschliessen', async () => {
    await go('tenants');
    await page.fill('#app form input[type=text]', 'E2E Kopie');
    await page.selectOption('#app form select[aria-label="Zugriffe übernehmen von"]', { label: 'Benutzer wie in Muster AG' });
    await page.click('#app form button[type=submit]');
    await page.waitForSelector('text=Zugriffe übernommen');
    await go('accounts');
    await page.waitForSelector('#app .access-matrix');
    const tenantCount = await page.locator('#app .access-matrix thead th').count() - 5;
    dialogs.length = 0;
    await page.fill('#app form input[aria-label="Benutzername"]', 'lesre');
    await page.selectOption('#app form select[aria-label="Rolle"]', 'viewer');
    await page.selectOption('#app form select[aria-label="Mandanten"]', 'all');
    await page.click('#app form button[type=submit]');
    await page.locator('#app .one-time-password code').waitFor();
    expect(dialogs.some((m) => m.includes('leser')), `keine Tippfehler-Warnung: ${dialogs.join(' | ')}`);
    const row = () => page.locator('#app .access-matrix tr[data-user="lesre"]');
    await row().waitFor();
    const values = await row().locator('select.access-select').evaluateAll((s) => s.map((x) => x.value));
    expect(values.length === tenantCount && values.every((v) => v === 'viewer'), `nicht in allen Mandanten: ${values}`);
    await row().locator('select.access-select').first().selectOption('');
    await page.waitForFunction(() => document.querySelector('#app tr[data-user="lesre"] select.access-select')?.value === '');
    await row().locator('select.access-all').selectOption('editor');
    await page.waitForSelector('text=Zugriff von lesre angepasst.');
    await page.waitForFunction(() => [...document.querySelectorAll('#app tr[data-user="lesre"] select.access-select')].every((s) => s.value === 'editor'));
    await page.reload();
    await page.waitForSelector('#app tr[data-user="lesre"]');
    const after = await row().locator('select.access-select').evaluateAll((s) => s.map((x) => x.value));
    expect(after.every((v) => v === 'editor'), `nach Neuladen: ${after}`);
  });

  await step('E2E-15 Abmelden', async () => {
    await page.click('#userBox button:has-text("Abmelden")');
    await page.waitForSelector('input[autocomplete=username]');
  });

  if (jsErrors.length) failures.push('JS-Fehler: ' + [...new Set(jsErrors)].join(' | '));
} catch (err) {
  failures.push('Abbruch: ' + err.message);
} finally {
  if (browser) await browser.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failures.length ? `\n${failures.length} Fehler:\n- ${failures.join('\n- ')}` : '\nAlle Browser-Tests bestanden.');
process.exit(failures.length ? 1 : 0);
