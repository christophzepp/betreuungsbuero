import { expect, type Page } from '@playwright/test';
export const passphrase = 'Künstliche Offlinepassphrase 2026!';
export const caseId = '11111111-1111-4111-8111-111111111111';
export async function login(page: Page, actor = 'editor') {
  await page.goto('/'); await page.getByLabel('Testrolle').selectOption(actor);
  await page.getByRole('button', { name: 'Versuch öffnen' }).click(); await page.waitForURL(/gesundheit/);
}
export async function prepare(page: Page) {
  await login(page); await page.goto('/aussendienst/');
  await page.getByLabel('Offline-Passphrase').fill(passphrase);
  await page.getByRole('button', { name: 'Für Offlinearbeit vorbereiten' }).click();
  await expect(page.getByRole('status')).toContainText('bereit für Offlinearbeit');
}
export async function unlock(page: Page) {
  await page.getByLabel('Offline-Passphrase').fill(passphrase);
  await page.getByRole('button', { name: 'Arbeitskopie entsperren' }).click();
  await expect(page.getByLabel('Offline-Notiz', { exact: true })).toBeVisible();
}
export async function save(page: Page, note: string) {
  await page.getByLabel('Offline-Notiz', { exact: true }).fill(note);
  await page.getByRole('button', { name: 'Verschlüsselt auf diesem Gerät speichern', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('noch nicht auf dem Server');
}
export async function envelope(page: Page) {
  return page.evaluate(() => new Promise<any>((resolve, reject) => {
    const request = indexedDB.open('server-first-poc-offline-v1', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('vaults', 'readonly'), get = tx.objectStore('vaults').get('active');
      tx.oncomplete = () => { db.close(); resolve(get.result); }; tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}
export async function serverNote(page: Page) { return (await page.request.get(`/api/v2/cases/${caseId}/health/note`)).json(); }
export async function changeServer(page: Page, note: string) {
  const current = await serverNote(page), session = await (await page.request.get('/api/v2/offline-session')).json();
  const response = await page.request.patch(`/api/v2/cases/${caseId}/health/note`, {
    headers: { origin: new URL(page.url()).origin, 'if-match': `"${current.revision}"`, 'idempotency-key': crypto.randomUUID(), 'x-csrf-token': session.csrf },
    data: { schemaVersion: 1, changes: { note } },
  });
  expect(response.status()).toBe(200); return response.json();
}
export async function quotaFailure(page: Page, onWrite = 1) {
  await page.evaluate(limit => {
    const original = IDBObjectStore.prototype.put;
    let count = 0;
    IDBObjectStore.prototype.put = function(...args: Parameters<IDBObjectStore['put']>) {
      if (this.name === 'vaults' && ++count === limit) throw new DOMException('Injected quota failure', 'QuotaExceededError');
      return original.apply(this, args);
    };
  }, onWrite);
}
