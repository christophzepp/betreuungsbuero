import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture } from '../tools/test-lab/fixture.ts';
import { startServer } from './harness/server.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { openVault } from '@betreuungsbuero/offline/crypto';
import { prepare, unlock, save, envelope, login, serverNote, changeServer, quotaFailure, passphrase, caseId } from './helpers/offline-browser.ts';
test('offline reload keeps encrypted data and caches only the empty program', async ({ browser }, info) => {
  const db = await fixture(), server = await startServer(healthNotes(postgresNotes(db.writerPool)));
  const context = await browser.newContext({ baseURL: server.origin, viewport: info.project.use.viewport, isMobile: info.project.use.isMobile });
  try {
    const page = await context.newPage();
    await prepare(page); await server.pause();
    await expect(fetch(server.origin)).rejects.toThrow(); await save(page, 'Vertraulicher synthetischer Offlineentwurf');
    const stored = await envelope(page); expect(JSON.stringify(stored)).not.toContain('Offlineentwurf');
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    const cache = await page.evaluate(async () => {
      const rows: { url: string; text: string }[] = [];
      for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) rows.push({ url: request.url, text: await (await (await caches.open(name)).match(request))!.text() });
      return rows;
    });
    expect(cache.length).toBeGreaterThan(2);
    for (const entry of cache) { expect(new URL(entry.url).pathname).toMatch(/^\/aussendienst\//); expect(entry.text).not.toContain('Vertraulicher synthetischer Offlineentwurf'); expect(entry.text).not.toContain('Künstliche Ausgangsnotiz'); }
    expect((await page.reload())!.fromServiceWorker()).toBe(true);
    await expect(page.getByLabel('Offline-Notiz', { exact: true })).toHaveCount(0);
    await unlock(page); await expect(page.getByLabel('Offline-Notiz', { exact: true })).toHaveValue('Vertraulicher synthetischer Offlineentwurf');
    await server.resume(); await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
    await expect(page.getByRole('status')).toContainText('Quittung lokal gespeichert');
    expect((await serverNote(page)).note).toBe('Vertraulicher synthetischer Offlineentwurf');
  } finally { await context.close(); await server.close(); await db.close(); }
});
test('wrong passphrase changes no stored bytes; local tabs use compare-and-swap', async ({ page, context }) => {
  await prepare(page); const second = await context.newPage(); await second.goto('/aussendienst/');
  const before = await envelope(page);
  await second.getByLabel('Offline-Passphrase').fill('Eine völlig falsche Passphrase!');
  await second.getByRole('button', { name: 'Arbeitskopie entsperren' }).click();
  await expect(second.getByRole('alert')).toContainText('Passphrase falsch'); expect(await envelope(page)).toEqual(before);
  await unlock(second); await save(page, 'Erster lokaler Tab');
  await second.getByLabel('Offline-Notiz', { exact: true }).fill('Zweiter lokaler Entwurf');
  await second.getByRole('button', { name: 'Verschlüsselt auf diesem Gerät speichern', exact: true }).click();
  await expect(second.getByRole('alert')).toContainText('anderen Tab');
  await expect(second.getByLabel('Offline-Notiz', { exact: true })).toHaveValue('Zweiter lokaler Entwurf');
  const current = await openVault(await envelope(page), passphrase, new URL(page.url()).origin);
  expect(current.work.note).toBe('Erster lokaler Tab');
});
test('quota failure preserves unsaved text and offers a decryptable recovery export', async ({ page }) => {
  await prepare(page); const before = await envelope(page); await quotaFailure(page);
  await page.getByLabel('Offline-Notiz', { exact: true }).fill('Rettung nach Speicherfehler');
  await page.getByRole('button', { name: 'Verschlüsselt auf diesem Gerät speichern', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByRole('status')).toContainText('Ungesicherte Eingabe');
  expect(await envelope(page)).toEqual(before);
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Verschlüsselte Rettungsdatei herunterladen' }).click();
  const file = await download, text = await readFile((await file.path())!, 'utf8'); expect(text).not.toContain('Rettung nach Speicherfehler');
  const opened = await openVault(JSON.parse(text), passphrase, new URL(page.url()).origin); expect(opened.work.note).toBe('Rettung nach Speicherfehler');
});
test('lost server response reuses one frozen mutation after reopening', async ({ page }) => {
  await prepare(page); const base = await serverNote(page); await save(page, 'Antwort verloren, Wirkung einmalig');
  const frozen = (await openVault(await envelope(page), passphrase, new URL(page.url()).origin)).work.command!;
  // Deliberately discard the real committed reply at the Fetch boundary. Routing misses SW-owned requests in WebKit.
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      const response = await original(...args);
      if (args[1]?.method === 'PATCH') { await response.arrayBuffer(); throw new TypeError('Injected lost reply'); }
      return response;
    };
  });
  await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
  await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByRole('status')).toContainText('noch zu klären');
  await page.reload(); await unlock(page);
  const restored = (await openVault(await envelope(page), passphrase, new URL(page.url()).origin)).work.command!;
  expect(restored).toEqual(frozen);
  await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
  await expect(page.getByRole('status')).toContainText('Quittung lokal gespeichert');
  const receipt = await (await page.request.get(`/api/v2/cases/${caseId}/mutations/${frozen.mutationId}`)).json();
  expect(receipt.mutationId).toBe(frozen.mutationId); expect((await serverNote(page)).revision).toBe(base.revision + 1);
});
test('local receipt failure retains the outbox until durable acknowledgement succeeds', async ({ page }) => {
  await prepare(page); await save(page, 'Lokale Quittung zunächst verweigert'); const base = await serverNote(page);
  await quotaFailure(page, 2); await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
  await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByRole('status')).toContainText('noch zu klären');
  expect((await serverNote(page)).revision).toBe(base.revision + 1);
  await page.reload(); await unlock(page); await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
  await expect(page.getByRole('status')).toContainText('Quittung lokal gespeichert');
  expect((await serverNote(page)).revision).toBe(base.revision + 1);
});
test('server conflict and changed identity preserve pending work', async ({ page, context }) => {
  await prepare(page); await save(page, 'Konfliktentwurf bleibt erhalten'); await changeServer(page, 'Neuer Serverstand');
  await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
  await expect(page.getByRole('alert')).toContainText('Konflikt'); expect((await serverNote(page)).note).toBe('Neuer Serverstand');
  await expect(page.getByLabel('Offline-Notiz', { exact: true })).toHaveValue('Konfliktentwurf bleibt erhalten');
  const before = await envelope(page), loginTab = await context.newPage(); await login(loginTab, 'reader');
  await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
  await expect(page.getByRole('alert')).toContainText('Nutzer oder Installation'); expect(await envelope(page)).toEqual(before);
});
test('closing the browser process and reopening the profile works offline', async ({ playwright, browserName }, info) => {
  test.setTimeout(60000);
  const browserType = playwright[browserName];
  const db = await fixture(), server = await startServer(healthNotes(postgresNotes(db.writerPool)));
  const profile = await mkdtemp(join(tmpdir(), 'sf-offline-browser-'));
  const options = { headless: true, baseURL: server.origin, viewport: info.project.use.viewport, isMobile: info.project.use.isMobile, userAgent: info.project.use.userAgent };
  let persistent = await browserType.launchPersistentContext(profile, options);
  try {
    const first = await persistent.newPage(); await prepare(first); await save(first, 'Über Browserneustart erhalten');
    await persistent.close(); await server.pause();
    await expect(fetch(server.origin)).rejects.toThrow();
    persistent = await browserType.launchPersistentContext(profile, options);
    const reopened = await persistent.newPage();
    expect((await reopened.goto('/aussendienst/'))!.fromServiceWorker()).toBe(true);
    await expect(reopened.getByLabel('Offline-Notiz', { exact: true })).toHaveCount(0);
    await unlock(reopened); await expect(reopened.getByLabel('Offline-Notiz', { exact: true })).toHaveValue('Über Browserneustart erhalten');
    expect(await reopened.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await reopened.screenshot({ path: `test-results/${info.project.name}-offline-reopened.png`, fullPage: true });
  } finally { await persistent.close(); await server.close(); await db.close(); await rm(profile, { recursive: true, force: true }); }
});
test('corrupt program cache is rejected without deleting the encrypted work', async ({ page }) => {
  await prepare(page); await save(page, 'Arbeitskopie trotz beschädigtem Programm');
  const before = await envelope(page);
  await page.evaluate(async () => {
    const name = (await caches.keys()).find(name => name.startsWith('sf-poc-shell-'))!;
    await (await caches.open(name)).put('/aussendienst/index.html', new Response('Beschädigte Programmdatei'));
  });
  const response = await page.reload(); expect(response!.status()).toBe(503);
  await expect(page.locator('body')).toContainText('Offlineprogramm unvollständig');
  expect(await envelope(page)).toEqual(before);
});
test('an encrypted export restores into an empty profile and never overwrites an existing copy', async ({ page, browser, baseURL }) => {
  await prepare(page); await save(page, 'Aus einer getrennten Datei wieder geöffnet');
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Verschlüsselte Rettungsdatei herunterladen' }).click();
  const file = await download, path = (await file.path())!;
  const target = await browser.newContext({ baseURL });
  try {
    const restored = await target.newPage(); await restored.goto('/aussendienst/');
    await restored.getByLabel('Offline-Passphrase').fill(passphrase);
    await restored.getByLabel('Verschlüsselte Sicherungsdatei öffnen').setInputFiles(path);
    await expect(restored.getByLabel('Offline-Notiz', { exact: true })).toHaveValue('Aus einer getrennten Datei wieder geöffnet');
    await restored.getByRole('button', { name: 'Arbeitskopie sperren' }).click();
    await expect(restored.getByLabel('Verschlüsselte Sicherungsdatei öffnen')).toHaveCount(0);
    await unlock(restored); await expect(restored.getByRole('status')).toContainText('noch nicht auf dem Server');
  } finally { await target.close(); }
});
test('denied persistence remains visible and denied IndexedDB never claims readiness', async ({ page, context }) => {
  await context.addInitScript(() => { Object.defineProperty(navigator.storage, 'persist', { value: async () => false }); });
  await prepare(page); await expect(page.getByText(/Speicherpersistenz:/)).toContainText('nicht zugesagt');
  const blocked = await context.newPage();
  await blocked.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: { open() { throw new DOMException('Denied', 'SecurityError'); } } }); });
  await blocked.goto('/aussendienst/'); await expect(blocked.getByRole('alert')).toContainText('Browserspeicher ist nicht verfügbar');
  await expect(blocked.getByRole('status')).toHaveCount(0);
});
test('AP07: preparing an offline copy rejects a response for another case', async ({ page }) => {
  await login(page); await page.goto('/aussendienst/');
  await page.getByLabel('Offline-Passphrase (mindestens 12 Zeichen)', { exact: true }).fill(passphrase);
  await page.route(`**/api/v2/cases/${caseId}/health/note`, async route => {
    const response = await route.fetch(), view = await response.json();
    await route.fulfill({ json: { ...view, caseId: '22222222-2222-4222-8222-222222222222' } });
  });
  await page.getByRole('button', { name: 'Für Offlinearbeit vorbereiten' }).click();
  await expect(page.getByRole('alert')).toContainText('anderen Fall');
  expect(await envelope(page)).toBeUndefined();
});

test('AP08 F09: HTTP failures and a malformed success preserve one frozen offline command', async ({ page }) => {
  await prepare(page); const base = await serverNote(page); await save(page, `AP08 retained through error classes, base ${base.revision}`);
  const frozen = (await openVault(await envelope(page), passphrase, new URL(page.url()).origin)).work.command!;
  await page.evaluate(() => {
    const state = { original: window.fetch, status: 413, calls: 0 };
    Object.defineProperty(window, 'ap08Transfer', { value: state });
    window.fetch = async (...args) => {
      if (args[1]?.method === 'PATCH') { state.calls++; return new Response('{"status":"committed"}', { status: state.status, headers: { 'Content-Type': 'application/json', 'Retry-After': '1' } }); }
      return state.original.call(window, ...args);
    };
  });
  for (const [index,status] of [413,422,429,500,503,200].entries()) {
    await page.evaluate(status => { (window as unknown as { ap08Transfer: { status: number } }).ap08Transfer.status = status; }, status);
    await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { ap08Transfer: { calls: number } }).ap08Transfer.calls)).toBe(index+1);
    await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByRole('status')).toContainText('noch zu klären');
    const copy = await openVault(await envelope(page),passphrase,new URL(page.url()).origin); expect(copy.work.command).toEqual(frozen); expect(copy.work.receipt).toBeNull();
  }
  expect((await serverNote(page)).revision).toBe(base.revision);
  await page.evaluate(() => { window.fetch = (window as unknown as { ap08Transfer: { original: typeof fetch } }).ap08Transfer.original; });
  await page.getByRole('button', { name: 'Jetzt an den Server übertragen' }).click();
  await expect(page.getByRole('status')).toContainText('Quittung lokal gespeichert');
  expect((await serverNote(page)).revision).toBe(base.revision + 1);
});
