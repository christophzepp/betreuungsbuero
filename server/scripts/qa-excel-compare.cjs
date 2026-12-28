'use strict';
// Two synthetic cases in a disposable SQLite server. No external AI or files.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const crypto = require('node:crypto'), assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { workbook } = require('../src/shared/simple-xlsx');
const engine = require(process.env.PLAYWRIGHT_MODULE || 'playwright')[process.env.QA_BROWSER || 'chromium'];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-excel-compare-'));
const serverRoot = path.resolve(__dirname, '..');
const port = 20000 + Math.floor(Math.random() * 20000);
const url = 'http://127.0.0.1:' + port;
const env = {
  ...process.env, RUNTIME_ROOT: root, DB_PATH: path.join(root, 'database/app.sqlite3'),
  DATA_DIR: path.join(root, 'data'), DOCUMENTS_DATA_ROOT: path.join(root, 'data'),
  RUNTIME_SECRETS_DIR: path.join(root, 'secrets'), DOCUMENT_RECOVERY_KEY_FILE: path.join(root, 'secrets/document-key'),
  TOTAL_BACKUP_DESTINATION: path.join(root, 'backups'), RUNTIME_ARTIFACT_RESTORE_STATE_DIR: path.join(root, 'restore'),
  EXTENSION_ARTIFACTS_DIR: path.join(root, 'extensions'), SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
  ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'), COOKIE_SECURE: '0', PORT: String(port)
};
const credentials = { username: 'qa-admin', password: 'Synthetic-only-Password-2846!', mode: 'online' };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const output = process.env.QA_OUTPUT;
let child, browser, page, logs = '';

async function start() {
  execFileSync(process.execPath, ['tools/admin/create-admin.js', '--username', credentials.username, '--password',
    credentials.password, '--admin', '--online'], { cwd: serverRoot, env, stdio: 'pipe' });
  // The regular server listens on every interface. Keep the synthetic test
  // login reachable from this machine only, even when running outside CI.
  const loopback = `
    const net = require('node:net'), listen = net.Server.prototype.listen;
    net.Server.prototype.listen = function(port, ...rest) {
      if (String(port) === process.env.PORT) rest.unshift('127.0.0.1');
      return listen.call(this, port, ...rest);
    };
    require('./index');
  `;
  child = spawn(process.execPath, ['-e', loopback], { cwd: serverRoot, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', b => logs += b);
  child.stderr.on('data', b => logs += b);
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw Error(logs);
    try { if ((await fetch(url + '/api/setup/state')).ok) return; } catch {}
    await delay(100);
  }
  throw Error('Serverstart fehlgeschlagen: ' + logs);
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGTERM'); });
}
async function screenshot(name) {
  if (!output) return;
  fs.mkdirSync(output, { recursive: true });
  await page.screenshot({ path: path.join(output, 'excel-compare-' + name + '.png'), animations: 'disabled' });
}
async function api(endpoint, data, method = data ? 'POST' : 'GET') {
  const response = await page.request.fetch(url + '/api/' + endpoint, {
    method, data, headers: { Connection: 'close' }, maxRetries: method === 'GET' ? 1 : 0
  });
  assert.ok(response.ok(), endpoint + ' HTTP ' + response.status());
  return response.json();
}
async function prepare(lastName, fileNumber, city) {
  const { case: record } = await api('cases/import-new', {
    label: lastName + ', Eva', fileNumber,
    stammdaten: {
      person: { firstName: 'Eva', lastName, birthDate: '04.03.1980', city, street: 'Blumenstraße' },
      care: { fileNumber, courtCity: city }, internalNote: 'Nur in der Akte ' + lastName
    },
    contacts: [{ role: 'Vermieter', institution: lastName + ' Immobilien' }],
    dokuEntries: [{ date: '12.02.2026', type: 'Telefonat', note: lastName + ' Rückruf', row: 4 }]
  });
  return record.id;
}
const preview = id => api('cases/' + id + '/excel-compare');
const locator = selector => page.locator(selector);
const rows = () => locator('#xcRows tr[data-kind]');
const row = text => rows().filter({ hasText: text });
const box = (text, area = 'Person') => row(text).filter({
  has: locator('td:first-child label small').filter({ hasText: area })
}).locator('input[type="checkbox"]');
const visible = selector => locator(selector).waitFor({ state: 'visible' });
const click = selector => locator(selector).click();

async function workbooks(ids) {
  // Use only export snapshots. This also exercises the actual pair of XLSX
  // writers and input/file path, without mutating the open case under test.
  const files = await page.evaluate(async ids => {
    const sync = window.__onlineCaseSync, books = sync.exportBooks(), result = [];
    async function encode(bytes) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(new Blob([bytes]));
      });
    }
    for (const id of ids) {
      const snapshot = window.__caseExportSnapshot(window.__onlineExportState(await sync.fetchState(id, true)));
      const data = snapshot.caseData;
      Object.assign(data.person, {
        city: 'Leipzig', street: 'Feldweg', birthPlace: 'Halle', email: 'eva@example.invalid'
      });
      data.contacts[0].email = 'vermietung@example.invalid';
      data.contacts.push({ institution: 'Wohnberatung Nord', role: 'Beratungsstelle', email: 'beratung@example.invalid' });
      const { master, address } = await sync.onlineWorkingFiles(snapshot, books);
      result.push([
        { name: data.person.lastName + ' Adressverzeichnis.xlsx', data: await encode(address) },
        { name: data.person.lastName + ' Stammdaten.xlsx', data: await encode(master) }
      ]);
    }
    return result;
  }, ids);
  return files.map(pair => pair.map(f => ({
    name: f.name, buffer: Buffer.from(f.data, 'base64'), mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  })));
}

async function installAIMock() {
  await page.evaluate(() => {
    window.__qaPairs = [];
    window.__qaWaiting = false;
    window.__uchatAiConfig = () => ({ routerMode: 'manual', provider: 'openai', openai: { model: 'synthetic' } });
    window.aiProviderKeyConfigured = p => p === 'openai';
    window.providerCall = async (prompt, schema, cfg, files, phase, attachments) => {
      if (files.length || attachments.length || cfg.sendOriginalExcel || cfg._webSearch) throw Error('Anhang oder Recherche');
      if (!prompt.startsWith(window.__aiTpl('excel.compare'))) throw Error('Prompt der Bibliothek fehlt');
      const pairs = JSON.parse(prompt.split('\n').at(-1));
      window.__qaPairs.push(...pairs);
      if (window.__qaWaiting) await new Promise(resolve => { window.__qaContinue = resolve; });
      return { reviews: pairs.map(p => ({ id: p.id, reason: 'excel_more_complete' })) };
    };
  });
}
async function compare(id, files) {
  await visible('#xcCase:enabled');
  assert.equal(await locator('#xcCase').inputValue(), id);
  await locator('#xcFiles').setInputFiles(files);
  await click('#xcCompare');
  await page.waitForFunction(() => document.querySelector('#xcRows tr[data-kind]') || document.querySelector('#xcError')?.innerText?.trim());
  assert.ok(await rows().count(), await locator('#excelCompare').innerText());
}
async function verifySelection() {
  await click('#xcNext');
  await visible('#xcConfirm');
  assert.ok(!(await locator('#xcConfirm').isChecked()));
  assert.ok(await locator('#xcApply').isDisabled());
  await locator('#xcConfirm').check();
}
async function applyTo(id, status) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === url + '/api/cases/' + id + '/excel-compare' && r.request().method() === 'POST'),
    click('#xcApply')
  ]);
  assert.equal(response.status(), status, (await response.text()).slice(0, 300));
  if (status === 200) {
    await visible('#excelCompare .xc-success');
    assert.equal(await locator('.xc-success .xc-warn').count(), 0);
  }
  else await visible('#xcError');
}
async function close() {
  await click('#xcClose');
  await locator('#excelCompare').waitFor({ state: 'hidden' });
}

async function run() {
  await start();
  browser = await engine.launch({ headless: true });
  const desktop = { width: 1440, height: 1000 };
  const context = await browser.newContext({ viewport: desktop, timezoneId: 'UTC', serviceWorkers: 'block' });
  page = await context.newPage();
  const errors = [], writes = [], ai = [];
  await context.route('**/*', route => {
    const address = new URL(route.request().url());
    if (address.pathname.startsWith('/api/ai-relay') || address.origin !== url) {
      if (route.request().method() === 'POST') ai.push(address.origin);
      return route.abort();
    }
    return route.continue();
  });
  page.on('pageerror', e => errors.push(e.message));
  context.on('request', request => {
    const endpoint = new URL(request.url()).pathname;
    if (endpoint.startsWith('/api/cases') && !['GET', 'HEAD'].includes(request.method())) {
      writes.push({ endpoint, method: request.method(), body: request.postDataJSON() });
    }
  });
  assert.equal((await api('login', credentials)).user.id, 1);
  const a = await prepare('Beispiel', 'AZ-100', 'Jena'), b = await prepare('Muster', 'AZ-200', 'Dresden');
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__currentUser?.id === 1);
  await page.evaluate(() => window.__appVisualReady);
  await click('#modeIntroNext');
  page.setDefaultTimeout(40000);
  await page.waitForFunction(() => window.__activeServerCaseId && window.__onlineCaseCache?.size === 2);
  await page.evaluate(async id => {
    if (window.__activeServerCaseId !== id) await window.__onlineCaseSync.open(id);
    await window.__onlineRealtime.flush();
  }, a);
  await installAIMock();
  const active = () => page.evaluate(() => ({
    id: window.__activeServerCaseId, name: state.caseData.person.lastName, city: state.caseData.person.city,
    loaded: !!(parsedMasterArchive || parsedAddressArchive || state.files?.masterBinary || state.files?.addressBinary)
  }));
  const original = { id: a, name: 'Beispiel', city: 'Jena', loaded: false };
  const a0 = await preview(a), b0 = await preview(b);
  const [filesA, filesB] = await workbooks([a, b]);
  assert.deepEqual(await active(), original);
  const reports = () => Promise.all([a, b].map(id => api('cases/' + id + '/reports')));
  const initialReports = await reports();
  writes.length = 0;

  const group = locator('details[data-group-fallverwaltung]:visible').first();
  if (!(await group.evaluate(el => el.open))) await group.locator('summary').first().click();
  const menu = group.locator('[data-case-compare-menu]');
  await menu.waitFor({ state: 'visible', timeout: 5000 });
  assert.match(await menu.innerText(), /Excel-Abgleich/);
  await menu.click();
  await visible('#xcCase:enabled');
  assert.equal(await locator('#xcCase').inputValue(), a);
  // Single address file. A foreign ID and a differing case reference cannot
  // silently update an existing contact, even when the name matches.
  const many=workbook([{ name:'Adressverzeichnis', rows:[
    ['Status','Rolle','Institution','PLZ','Ort','ID','Notizen','Aktenzeichen Amtsgericht'],
    ['Aktiv','Vermieter','Beispiel Immobilien','','','Andere-ID','Neue Notiz','Fremdes AZ'],
    ...Array.from({length:62},(_,i)=>['Aktiv','Beratung','Stelle '+i,'','Testort'])
  ] }]);
  await compare(a,[{name:'Adressverzeichnis.xlsx',buffer:many,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}]);
  assert.match(await locator('#excelCompare .xc-warn').innerText(),/Aktenzeichen/);
  assert.equal(await locator('#xcRows [data-match]').count(),1);
  assert.equal(await locator('#xcRows input:checked').count(),0);
  await click('#xcSafe');
  assert.match(await locator('#xcChosen').innerText(),/^62 /);
  await click('#xcMore');
  assert.equal(await locator('#xcRows input:checked').count(),13);
  await click('#xcClear');
  await click('#xcPrev');
  await locator('#xcRows [data-match]').selectOption('0');
  await box('Neue Notiz','Adressbuch').check();
  await verifySelection();
  assert.equal(await rows().count(),1);
  assert.match(await rows().innerText(),/Neue Notiz/);
  await close();
  assert.deepEqual(await preview(a),a0);
  assert.deepEqual(writes,[]);
  console.log('PASS Einzelnes Adressverzeichnis, Fallwarnung, zwei Seiten, Sammelauswahl und manuelle Zuordnung ohne Speichern');
  console.log('PASS Excel-Abgleich in der Fallorganisation sichtbar mit geöffnetem Fall als Voreinstellung');

  // Start with the real menu button. Select another case without switching the editor.
  if (!(await group.evaluate(el => el.open))) await group.locator('summary').first().click();
  await group.locator('[data-case-list-menu]').click();
  await locator('[data-excel-compare]:visible').first().click();
  await visible('#xcCase:enabled');
  await click('#xcCase');
  const dropdown=page.locator('#excelCompare .dp-dropdown[open]');
  await dropdown.getByRole('searchbox').fill('Muster');
  await dropdown.locator('.dp-switch-row').filter({hasText:'Muster'}).click();
  await dropdown.waitFor({state:'detached'});
  assert.equal(await locator('#xcCase').inputValue(),b);
  await screenshot('start');
  await compare(b, filesB);
  await screenshot('vorschau');
  await locator('#xcFilter').selectOption('conflict');
  await locator('#xcGroup').selectOption({ label: 'Person' });
  await locator('#xcSearch').fill('Leipzig');
  assert.equal(await rows().count(), 1);
  assert.equal(await row('Leipzig').getAttribute('data-kind'), 'conflict');
  await locator('#xcSearch').fill('');
  assert.equal(await row('Feldweg').count(), 1);
  await box('Leipzig').check();
  assert.equal(await box('Feldweg').isChecked(), false);
  await click('#xcReview');
  await visible('#xcSend');
  assert.deepEqual(await page.evaluate(() => window.__qaPairs), []);
  await locator('#xcPairs label').filter({ hasText: 'Feldweg' }).locator('input').uncheck();
  await screenshot('ki-bestaetigung');
  await click('#xcSend');
  await page.waitForFunction(() => document.querySelector('#xcRows')?.innerText.includes('Excel-Wert wirkt vollständiger'));
  const pairs = await page.evaluate(() => window.__qaPairs);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].before, 'Dresden');
  assert.equal(pairs[0].after, 'Leipzig');
  assert.ok(pairs.every(pair => Object.keys(pair).sort().join() === 'after,before,id,label' && /^p\d+$/.test(pair.id)));
  assert.doesNotMatch(JSON.stringify(pairs), /Beispiel|Nur in der Akte|Rückruf|Halle|Wohnberatung/);
  assert.ok(await box('Leipzig').isChecked());
  assert.ok(!(await box('Feldweg').isChecked()));
  assert.deepEqual(await active(), original);
  await locator('#xcGroup').selectOption({ index: 0 });
  await locator('#xcFilter').selectOption('new');
  await box('Halle').check();
  await box('Wohnberatung Nord', 'Adressbuch').check();
  assert.ok(!(await box('eva@example.invalid').isChecked()));
  await locator('#xcFilter').selectOption('selected');
  assert.equal(await rows().count(), 3);
  await screenshot('auswahl');
  await verifySelection();
  await screenshot('uebernahme');
  assert.deepEqual(await preview(a), a0);
  assert.deepEqual(await preview(b), b0);
  assert.deepEqual(writes, []);
  await applyTo(b, 200);
  assert.equal(writes.length, 1);
  const post = writes[0];
  assert.equal(post.endpoint, '/api/cases/' + b + '/excel-compare');
  assert.equal(post.body.caseId, b);
  assert.equal(post.body.revision, b0.revision);
  assert.deepEqual(post.body.changes.map(c => c.path.join('.')).sort(), [
    'contacts.+', 'stammdaten.person.birthPlace', 'stammdaten.person.city'
  ]);
  const b1 = await preview(b);
  assert.equal(b1.current.stammdaten.person.city, 'Leipzig');
  assert.equal(b1.current.stammdaten.person.street, 'Blumenstraße');
  assert.equal(b1.current.stammdaten.person.birthPlace, 'Halle');
  assert.equal(b1.current.stammdaten.person.email, undefined);
  assert.equal(b1.current.stammdaten.internalNote, b0.current.stammdaten.internalNote);
  assert.equal(b1.current.contacts.length, 2);
  assert.ok(b1.current.contacts.some(c => c.institution === 'Wohnberatung Nord' && c.id));
  assert.deepEqual(b1.current.documentationEntries, b0.current.documentationEntries);
  assert.deepEqual(await preview(a), a0);
  assert.deepEqual(await active(), original);
  await close();
  console.log('PASS Andere Akte, Such- und Gruppenfilter, KI-Bestätigung und nur drei ausgewählte Änderungen');

  // Reopen the same real workbook. Verify that restarting and closing discard
  // the current selection. A parallel write must invalidate a confirmed revision.
  const open = async id => { await page.evaluate(id => { window.__caseExcelCompare.open(id); }, id); await visible('#xcCase'); };
  await open(b);
  await compare(b, filesB);
  await box('Feldweg').check();
  await page.evaluate(() => { window.__qaWaiting = true; });
  await click('#xcReview');
  await click('#xcSend');
  await page.waitForFunction(() => !!window.__qaContinue);
  await click('#xcBack');
  await page.evaluate(() => { window.__qaContinue(); window.__qaWaiting = false; });
  assert.ok(await box('Feldweg').isChecked());
  assert.equal(await locator('#xcRows .xc-ai').count(), 0);
  await click('#xcRestart');
  await visible('#xcBrowse');
  assert.equal(await locator('#xcNames button').count(), 2);
  await locator('#xcNames button').first().click();
  assert.equal(await locator('#xcNames button').count(), 1);
  await close();
  assert.deepEqual(await preview(b), b1);
  assert.equal(writes.length, 1);
  console.log('PASS KI-Abbruch verwirft verspätete Antwort und Schließen verwirft die Auswahl und Arbeitsmappen');
  await open(b);
  await visible('#xcCase:enabled');
  assert.equal(await locator('#xcNames button').count(), 0);
  await compare(b, filesB);
  assert.ok(!(await box('Feldweg').isChecked()));
  await box('Feldweg').check();
  await verifySelection();
  await api('cases/' + b + '/stammdaten', { patches: [{ path: 'person.city', value: 'Weimar' }] }, 'PATCH');
  const newer = await preview(b);
  assert.notEqual(newer.revision, b1.revision);
  await applyTo(b, 409);
  assert.match(await locator('#xcError').innerText(), /geändert|erneut|aktualisier/);
  await screenshot('konflikt');
  await close();
  assert.deepEqual(await preview(b), newer);
  assert.deepEqual(await active(), original);
  console.log('PASS HTTP 409 bei paralleler Änderung, kein Überschreiben des neuen Stands');

  // Keep the same active case open in two live windows to exercise server
  // notifications and detect accidental writebacks from either window.
  const peer = await context.newPage();
  peer.on('pageerror', e => errors.push(e.message));
  await peer.goto(url, { waitUntil: 'domcontentloaded' });
  await peer.waitForFunction(() => window.__currentUser?.id === 1 && window.__activeServerCaseId);
  await peer.evaluate(() => window.__appVisualReady);
  await peer.evaluate(async id => {
    if (window.__activeServerCaseId !== id) await window.__onlineCaseSync.open(id);
    await window.__onlineRealtime.flush();
  }, a);
  const windows = [page, peer];
  const windowIds = await Promise.all(windows.map(async tab => {
    await tab.waitForFunction(id => {
      const ws = window.__onlineRealtime.zustand();
      return ws.verbindung === 'verbunden' && ws.fall === id;
    }, a);
    return tab.evaluate(() => window.__onlineRealtime.zustand().fenster);
  }));
  assert.notEqual(windowIds[0], windowIds[1]);
  await page.bringToFront();
  await open(a);
  await compare(a, filesA);
  await box('Leipzig').check();
  await box('vermietung@example.invalid', 'Adressbuch').check();
  await page.setViewportSize({ width: 390, height: 844 });
  await visible('#xcNext');
  await screenshot('mobil');
  const widths = await locator('.xc-tools :is(input,select,button)').evaluateAll(els => els.map(el => el.clientWidth));
  await verifySelection();
  await applyTo(a, 200);
  await close();
  for (const tab of windows) {
    await tab.waitForFunction(() => state.caseData.person.city === 'Leipzig' &&
      state.caseData.contacts.some(c => c.email === 'vermietung@example.invalid'));
    assert.equal(await tab.evaluate(() => state.caseData.contacts.length), 1);
  }
  // Wait for pending autosaves (600 ms debounce) and verify that the
  // confirmed fields have become the baseline of the existing case.
  await delay(1100);
  await Promise.all(windows.map(tab => tab.evaluate(() => window.__onlineRealtime.flush())));
  assert.deepEqual(await active(), { ...original, city: 'Leipzig' });
  const a1 = await preview(a);
  assert.equal(a1.current.stammdaten.person.city, 'Leipzig');
  assert.equal(a1.current.stammdaten.person.street, 'Blumenstraße');
  assert.deepEqual(a1.current.contacts, [{ ...a0.current.contacts[0], email: 'vermietung@example.invalid' }]);
  assert.deepEqual(a1.current.documentationEntries, a0.current.documentationEntries);
  assert.deepEqual(await preview(b), newer);
  assert.equal((await api('cases')).cases.length, 2);
  if (writes.length !== 3) console.error('Zusätzliche Schreibvorgänge', JSON.stringify(writes.slice(3)).slice(0, 1300));
  assert.ok(widths.length === 4 && widths.every(w => w >= 120), 'Mobile Bedienelemente zu schmal: ' + widths);
  assert.deepEqual(writes.map(r => [r.method, r.endpoint]), [b, b, a].map(id => ['POST', '/api/cases/' + id + '/excel-compare']));
  assert.deepEqual(writes[2].body.changes, [
    { path: ['stammdaten', 'person', 'city'], value: 'Leipzig' },
    { path: ['contacts', 0, 'email'], value: 'vermietung@example.invalid' }
  ]);
  assert.deepEqual(await reports(), initialReports);
  assert.deepEqual(ai, []);
  assert.deepEqual(errors, []);
  console.log('PASS Aktive Akte auf Smartphone-Breite, im zweiten Fenster Adresse und Kontakt synchron, keine Berichtsänderung');
}

run().catch(async error => {
  if (page && !page.isClosed()) {
    await screenshot('fehler').catch(() => {});
    const info = await locator('#excelCompare').allInnerTexts().catch(() => []);
    console.error(info.join(' ').slice(0, 1600));
  }
  console.error(String(error.stack || error).replace(/cookie:.*$/gmi, 'cookie: [entfernt]'));
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  await stop();
  fs.rmSync(root, { recursive: true, force: true });
});
