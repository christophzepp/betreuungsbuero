import { test, expect, type Page } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { login, caseId, passphrase, changeServer, serverNote } from './helpers/offline-browser.ts';
const health = `/faelle/${caseId}/gesundheit`, api = `/api/v2/cases/${caseId}/health/note`;
const documentation = `/faelle/${caseId}/dokumentation/33333333-3333-4333-8333-333333333333`;
const status = (page: Page) => page.getByRole('status', { name: 'Entwurfsstatus', exact: true });
async function start(page: Page) { await page.getByRole('button', { name: 'Entwurfsmodus starten', exact: true }).click(); await expect(status(page)).toBeVisible(); }
async function recovery(page: Page) {
  await page.getByText('Verschlüsselte Entwurfssicherung und Rettung', { exact: true }).click();
  await page.getByLabel('Entwurfs-Passphrase (mindestens 12 Zeichen)', { exact: true }).fill(passphrase);
  await page.getByLabel('Dieses Gerät ist für meine vertraulichen Entwürfe freigegeben.', { exact: true }).check();
}
async function protect(page: Page) { await recovery(page); await page.getByRole('button', { name: 'Lokale Sicherung aktivieren', exact: true }).click(); await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt'); }
async function unlock(page: Page) { await start(page); await recovery(page); await page.getByRole('button', { name: 'Lokalen Entwurf entsperren', exact: true }).click(); await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt'); }
async function stored(page: Page) { return page.evaluate(() => new Promise<any[]>((resolve, reject) => {
  const request = indexedDB.open('server-first-form-drafts-v1'); request.onerror = () => reject(request.error);
  request.onsuccess = () => { const db = request.result, tx = db.transaction('drafts', 'readonly'), get = tx.objectStore('drafts').getAll(); tx.oncomplete = () => { db.close(); resolve(get.result); }; };
})); }
function gate() { let release!: () => void; const promise = new Promise<void>(r => { release = r; }); return { promise, release }; }
test('AP13 F01/F07: save and close waits for the correct generation, late acknowledgement keeps typing', async ({ page }) => {
  await login(page); await start(page); await page.getByLabel('Notiz', { exact: true }).fill('AP13 sent snapshot');
  const held = gate(), arrived = gate();
  await page.route(`**${api}`, async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const response = await route.fetch(); arrived.release(); await held.promise; await route.fulfill({ response });
  });
  try {
    await page.getByRole('button', { name: 'Speichern und zur Fallübersicht', exact: true }).click(); await arrived.promise;
    await page.getByLabel('Notiz', { exact: true }).fill('AP13 newer typing'); held.release();
    await expect(status(page)).toContainText('Auf dem Server bestätigt'); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 newer typing');
    await expect(page.getByRole('alert')).toContainText('Formular bleibt geöffnet'); expect((await serverNote(page)).note).toBe('AP13 sent snapshot');
    await page.unroute(`**${api}`); await page.getByRole('button', { name: 'Speichern und zur Fallübersicht', exact: true }).click();
    await expect(page).toHaveURL(/uebersicht$/); await page.goto(health); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 newer typing');
  } finally { held.release(); }
});
test('AP13 F01: reload restores encrypted later typing and resolves an uncertain committed command exactly once', async ({ page }) => {
  await login(page); await start(page); await protect(page); const before = await serverNote(page);
  await page.getByLabel('Notiz', { exact: true }).fill('AP13 uncertain committed');
  let id = '';
  await page.route(`**${api}`, async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    id = route.request().headers()['idempotency-key']; await route.fetch(); await route.abort();
  });
  await page.getByRole('button', { name: 'Auf dem Server speichern', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('Kein bestätigter Abschluss');
  await page.getByLabel('Notiz', { exact: true }).fill('AP13 later local generation'); await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
  const encrypted = JSON.stringify(await stored(page)); expect(encrypted).not.toContain('AP13 later'); expect(encrypted).not.toContain(passphrase);
  page.once('dialog', d => d.accept()); await page.reload(); await page.unroute(`**${api}`); await unlock(page);
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 later local generation'); await expect(page.getByText(`Offener Vorgang: ${id}.`, { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Speichern / offenen Auftrag prüfen', exact: true }).click(); await expect(status(page)).toContainText('Auf dem Server bestätigt');
  expect((await serverNote(page)).revision).toBe(before.revision + 1); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 later local generation');
  await page.getByRole('button', { name: 'Auf dem Server speichern', exact: true }).click(); await expect(status(page)).toContainText('Der sichtbare Entwurf entspricht');
  expect((await serverNote(page)).revision).toBe(before.revision + 2);
});
test('AP13 F15: denied retention and quota never claim safety; encrypted rescue imports in a fresh browser context', async ({ page, browser }) => {
  await login(page); await page.evaluate(() => { Object.defineProperty(navigator.storage, 'persist', { value: async () => false }); });
  await start(page); await protect(page); await expect(status(page)).toContainText('Aufbewahrung nicht zugesichert');
  await page.evaluate(() => { const original = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function(...args) { if (this.name === 'drafts') throw new DOMException('AP13 quota', 'QuotaExceededError'); return original.apply(this, args as Parameters<IDBObjectStore['put']>); }; });
  await page.getByLabel('Notiz', { exact: true }).fill('AP13 rescue after quota'); await expect(page.getByRole('alert')).toContainText('AP13 quota');
  await expect(status(page)).toContainText('nicht lokal gesichert');
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Rettungsdatei herunterladen', exact: true }).click(); const file = (await download), path = (await file.path())!;
  const contents = await readFile(path, 'utf8'); expect(contents).not.toContain('AP13 rescue'); expect(contents).not.toContain(passphrase);
  const other = await browser.newContext({ storageState: await page.context().storageState() });
  try {
    const tab = await other.newPage(); await tab.goto(page.url()); await start(tab); await recovery(tab);
    await tab.getByLabel('Verschlüsselte Rettungsdatei', { exact: true }).setInputFiles(path);
    await tab.getByRole('button', { name: 'Rettungsdatei importieren', exact: true }).click();
    await expect(tab.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 rescue after quota'); await expect(status(tab)).toContainText('Aktueller Entwurf verschlüsselt');
  } finally { await other.close(); }
});
test('AP13 F08: reauthentication refreshes CSRF and never sends as another account', async ({ page, context }) => {
  await login(page); await start(page); await protect(page); await page.getByLabel('Notiz', { exact: true }).fill('AP13 expired session draft'); await context.clearCookies();
  await page.getByRole('button', { name: 'Auf dem Server speichern', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('erneut anmelden');
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 expired session draft');
  const other = await context.newPage(); await login(other, 'reader');
  await page.getByRole('button', { name: 'Speichern / offenen Auftrag prüfen', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('Zugang');
  expect((await serverNote(page)).note).not.toBe('AP13 expired session draft');
  await login(other); await page.getByRole('button', { name: 'Speichern / offenen Auftrag prüfen', exact: true }).click();
  await expect(status(page)).toContainText('Auf dem Server bestätigt'); expect((await serverNote(page)).note).toBe('AP13 expired session draft');
});
test('AP13: explicit conflict comparison retains the rejected command and applies current input only after a second save', async ({ page }) => {
  await login(page); await start(page); await page.getByLabel('Notiz', { exact: true }).fill('AP13 losing draft'); await changeServer(page, 'AP13 winning server');
  await page.getByRole('button', { name: 'Auf dem Server speichern', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Konflikt'); await expect(page.getByRole('heading', { name: 'Eigener Entwurf', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('pre').filter({ hasText: 'AP13 winning server' })).toBeVisible();
  await page.getByRole('button', { name: 'Eigenen Entwurf auf diesen Serverstand aufsetzen', exact: true }).click();
  expect((await serverNote(page)).note).toBe('AP13 winning server'); await page.getByRole('button', { name: 'Auf dem Server speichern', exact: true }).click();
  await expect(status(page)).toContainText('Auf dem Server bestätigt'); expect((await serverNote(page)).note).toBe('AP13 losing draft');
});
test('AP13: documentation text, approval and historical choices survive local restoration and use the same write service', async ({ page }, info) => {
  await login(page); await page.goto(documentation); await start(page); await protect(page);
  await page.getByLabel('Vorgangstext', { exact: true }).fill(''); await page.getByLabel('In Berichten verwenden', { exact: true }).check();
  await page.getByLabel('Interne Notiz', { exact: true }).fill('AP13 internal doc draft'); await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
  await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('Berichtsfreigabe benötigt');
  page.once('dialog', d => d.accept()); await page.reload(); await unlock(page);
  await expect(page.getByLabel('Interne Notiz', { exact: true })).toHaveValue('AP13 internal doc draft'); await expect(page.getByLabel('In Berichten verwenden', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Bisherige Zuordnung: legacy.topic', { exact: true })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/ap13-${info.project.name}-recovery.png`, fullPage: true, caret: 'initial' });
  await page.getByLabel('Vorgangstext', { exact: true }).fill(`AP13 reportable text ${info.project.name}`); await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern', exact: true }).click();
  await expect(status(page)).toContainText('Auf dem Server bestätigt'); await expect(status(page)).toContainText('Der sichtbare Entwurf entspricht');
});
test('AP13: concurrent tabs cannot overwrite an encrypted draft; the losing tab retains a rescueable form', async ({ page, context }) => {
  await login(page); await start(page); await protect(page);
  const other = await context.newPage(); await other.goto(page.url()); await unlock(other);
  await other.getByLabel('Notiz', { exact: true }).fill('AP13 second tab local'); await expect(status(other)).toContainText('Aktueller Entwurf verschlüsselt');
  await page.getByLabel('Notiz', { exact: true }).fill('AP13 first tab retained'); await expect(page.getByRole('alert')).toContainText('anderer Tab');
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 first tab retained'); await expect(status(page)).toContainText('nicht lokal gesichert');
});
test('AP13 F02: ending the browser process and reopening its profile preserves the confirmed local generation', async ({ browserName }, info) => {
  const { chromium, webkit } = await import('@playwright/test'); const browserType = browserName === 'webkit' ? webkit : chromium;
  const profile = info.outputPath('ap13-profile'); await mkdir(profile, { recursive: true });
  let browser = await browserType.launchPersistentContext(profile, { headless: true, baseURL: 'http://127.0.0.1:4188' });
  try {
    const page = await browser.newPage(); await login(page); await start(page); await protect(page);
    await page.getByLabel('Notiz', { exact: true }).fill('AP13 survives browser process'); await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
    const cookies = await browser.cookies(); await browser.close();
    browser = await browserType.launchPersistentContext(profile, { headless: true, baseURL: 'http://127.0.0.1:4188' }); await browser.addCookies(cookies);
    const reopened = await browser.newPage(); await reopened.goto(health); await unlock(reopened);
    await expect(reopened.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 survives browser process'); await expect(status(reopened)).not.toContainText('Auf dem Server bestätigt');
  } finally { await browser.close(); }
});
test('AP13 F07: changing cases during a delayed write never replaces the second case and the first remains recoverable', async ({ page }) => {
  await login(page); await start(page); await protect(page); await page.getByLabel('Notiz', { exact: true }).fill('AP13 first case delayed');
  const held = gate(), arrived = gate();
  await page.route(`**${api}`, async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const response = await route.fetch(); arrived.release(); await held.promise; await route.fulfill({ response }).catch(() => {});
  });
  try {
    await page.getByRole('button', { name: 'Auf dem Server speichern', exact: true }).click(); await arrived.promise;
    const beta = '/faelle/22222222-2222-4222-8222-222222222222/gesundheit'; page.once('dialog', d => d.accept()); await page.goto(beta);
    const original = await page.getByLabel('Notiz', { exact: true }).inputValue(); held.release(); await start(page);
    await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue(original); await expect(status(page)).not.toContainText('Auf dem Server bestätigt');
    await page.unroute(`**${api}`); await page.goto(health); await unlock(page);
    await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 first case delayed');
    await page.getByRole('button', { name: 'Speichern / offenen Auftrag prüfen', exact: true }).click(); await expect(status(page)).toContainText('Auf dem Server bestätigt');
  } finally { held.release(); }
});
test('AP13 F08/F15: forbidden writes and unavailable storage keep the form and permit encrypted export', async ({ page }) => {
  await login(page); await start(page); await page.getByLabel('Notiz', { exact: true }).fill('AP13 denied but retained');
  await page.route(`**${api}`, route => route.request().method() === 'PATCH' ? route.fulfill({ status: 403, json: { code: 'FORBIDDEN' } }) : route.continue());
  await page.getByRole('button', { name: 'Auf dem Server speichern', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('nicht freigegeben');
  await recovery(page); await page.evaluate(() => { IDBFactory.prototype.open = () => { throw new DOMException('AP13 storage denied', 'SecurityError'); }; });
  await page.getByRole('button', { name: 'Lokale Sicherung aktivieren', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('storage denied');
  await expect(status(page)).toContainText('nicht lokal gesichert'); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 denied but retained');
  await page.getByLabel('Entwurfs-Passphrase (mindestens 12 Zeichen)', { exact: true }).fill(passphrase);
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Rettungsdatei herunterladen', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('verschluesselter-formularentwurf.json');
});
test('AP13: account changes before activating the draft service cannot rebind the already displayed form', async ({ page, context }) => {
  await login(page); await page.getByLabel('Notiz', { exact: true }).fill('AP13 belongs to original editor');
  const other = await context.newPage(); await login(other, 'reader');
  await page.getByRole('button', { name: 'Entwurfsmodus starten', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('seit dem Laden gewechselt'); await expect(status(page)).toHaveCount(0);
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 belongs to original editor');
  await login(other); await start(page); await expect(status(page)).toContainText('nicht bestätigt');
});
test('AP13 F08: live access revocation preserves an open draft instead of redirecting it away', async ({ page }) => {
  await login(page); const held = gate();
  await page.route('**/events', async route => {
    if (!route.request().headers().accept?.includes('text/event-stream')) return route.continue();
    await held.promise; await route.fulfill({ contentType: 'text/event-stream', body: 'event: access-revoked\ndata: {}\n\n' });
  });
  try {
    await page.goto(health); await start(page); await protect(page); await page.getByLabel('Notiz', { exact: true }).fill('AP13 own draft at revocation');
    await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt'); held.release();
    await expect(page.getByLabel('Zugriffshinweis', { exact: true })).toContainText('Fallzugriff wurde entzogen');
    await expect(page).toHaveURL(new RegExp('/gesundheit$')); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP13 own draft at revocation');
  } finally { held.release(); }
});
