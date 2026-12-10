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
  try { await fn(); console.log('ok  ', name); } catch (err) { failures.push(`${name}: ${err.message.split('\n')[0]}`); console.log('FAIL', name, '-', err.message.split('\n')[0]); }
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
  'projects', 'epics', 'roadmap', 'zielbild', 'objectives', 'strategy', 'processes', 'organizations', 'usage-matrix',
  'process-map', 'process-matrix', 'time-matrix', 'criticality', 'redundancy', 'portfolio', 'platforms', 'interfaces', 'interface-map', 'data-objects',
  'obsolescence', 'risks', 'dependencies', 'tech-categories', 'alignment', 'costs', 'vendors', 'excel', 'data-quality',
  'password', 'users', 'history', 'tenants', 'accounts', 'system-audit'];

let browser;
try {
  await waitForServer();
  browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {});
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|Unauthorized/.test(m.text())) jsErrors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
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

  await step('E2E-16 Prozesslandkarte mit 3 Ebenen und Capabilities', async () => {
    await go('process-map');
    for (const t of ['Ebene 1', 'Ebene 2', 'Ebene 3', 'Netz sicher betreiben', 'Störung erkennen', 'Zahlung überwachen']) {
      await page.waitForSelector(`#app :text("${t}")`);
    }
    expect(await page.locator('#app .pm-l3 .tag').count() > 5, 'keine Capabilities bei Ebene 3');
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
    await page.waitForSelector('#app :text("Zahlung überwachen")');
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
