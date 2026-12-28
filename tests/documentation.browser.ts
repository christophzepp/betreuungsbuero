import { test, expect } from '@playwright/test';
const caseId = '11111111-1111-4111-8111-111111111111', entryId = '33333333-3333-4333-8333-333333333333';
const route = `/faelle/${caseId}/dokumentation/${entryId}`, api = `/api/v2/cases/${caseId}/documentation/${entryId}`;
test.beforeEach(async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click(); await page.goto(route);
});
test('documentation edits text and report metadata together, then reloads and returns', async ({ page }, info) => {
  const text = `Dokumentierter Browserablauf ${info.project.name}`;
  await page.getByLabel('Vorgangstext', { exact: true }).fill(text); await page.getByLabel('Interne Notiz', { exact: true }).fill('Vertrauliche synthetische Rohnotiz');
  await page.getByLabel('In Berichten verwenden', { exact: true }).check();
  await page.getByLabel('Familiäre Situation', { exact: true }).check();
  await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Vorgang auf dem Server bestätigt');
  await page.reload(); await expect(page.getByLabel('Vorgangstext', { exact: true })).toHaveValue(text);
  await expect(page.getByLabel('In Berichten verwenden', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Familiäre Situation', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Bisherige Zuordnung: legacy.topic', { exact: true })).toBeChecked();
  const stored = await (await page.request.get(api)).json(); expect(stored.reportSummary).toBe(text); expect(stored.attachmentCount).toBe(1);
  await page.goto('/'); await page.goBack(); await expect(page.getByLabel('Vorgangstext', { exact: true })).toHaveValue(text);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/${info.project.name}-documentation.png`, fullPage: true });
});
test('two tabs retain the losing text, internal note and checkbox selections', async ({ page, context }) => {
  const other = await context.newPage(); await other.goto(route);
  await page.getByLabel('Vorgangstext', { exact: true }).fill('Gewinner im ersten Tab');
  await other.getByLabel('Vorgangstext', { exact: true }).fill('Eigener Konfliktentwurf');
  await other.getByLabel('Interne Notiz', { exact: true }).fill('Eigene interne Notiz');
  await other.getByLabel('In Berichten verwenden', { exact: true }).uncheck();
  await other.getByLabel('Familiäre Situation', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click(); await expect(page.getByRole('status')).toBeVisible();
  await other.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click();
  await expect(other.getByRole('alert')).toContainText('inzwischen geändert');
  await expect(other.getByLabel('Vorgangstext', { exact: true })).toHaveValue('Eigener Konfliktentwurf');
  await expect(other.getByLabel('Interne Notiz', { exact: true })).toHaveValue('Eigene interne Notiz');
  await expect(other.getByLabel('In Berichten verwenden', { exact: true })).not.toBeChecked();
  await expect(other.getByLabel('Familiäre Situation', { exact: true })).not.toBeChecked();
  await expect(other.getByRole('button', { name: 'Dokumentation auf dem Server speichern' })).toBeDisabled();
  expect((await (await page.request.get(api)).json()).fields.freeDetail).toBe('Gewinner im ersten Tab');
});
test('invalid report approval is corrected in place; expired session retains the later draft', async ({ page, context }) => {
  const before = await (await page.request.get(api)).json();
  await page.getByLabel('Vorgangstext', { exact: true }).fill(''); await page.getByLabel('In Berichten verwenden', { exact: true }).check();
  await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click();
  await expect(page.getByRole('alert')).toContainText('Berichtsfreigabe benötigt');
  expect((await (await page.request.get(api)).json()).revision).toBe(before.revision);
  await page.getByLabel('Vorgangstext', { exact: true }).fill('Korrigierter Text');
  await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click(); await expect(page.getByRole('status')).toBeVisible();
  await page.getByLabel('Vorgangstext', { exact: true }).fill('Entwurf nach abgelaufener Sitzung'); await context.clearCookies();
  await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click();
  await expect(page.getByRole('alert')).toContainText('erneut anmelden');
  await expect(page.getByLabel('Vorgangstext', { exact: true })).toHaveValue('Entwurf nach abgelaufener Sitzung');
  await expect(page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' })).toBeDisabled();
});
test('delayed hydration retains both textareas and changed report choices', async ({ page, javaScriptEnabled }) => {
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  if (javaScriptEnabled !== false) {
    await page.route('**/assets/*.js', async request => { await gate; await request.continue(); });
    await page.addInitScript(() => { Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', { value: {
      supportsFiber: true, inject: () => 1, onCommitFiberRoot: () => { document.documentElement.dataset.testHydrated = 'yes'; }, onCommitFiberUnmount: () => {},
    } }); });
  }
  try {
    await page.goto(route, { waitUntil: 'commit' });
    await page.getByLabel('Vorgangstext', { exact: true }).fill('Vor React eingegebener Vorgang');
    await page.getByLabel('Interne Notiz', { exact: true }).fill('Vor React eingegebene interne Notiz');
    await page.getByLabel('In Berichten verwenden', { exact: true }).uncheck();
    await page.getByLabel('Familiäre Situation', { exact: true }).uncheck();
    release(); if (javaScriptEnabled !== false) await expect(page.locator('html')).toHaveAttribute('data-test-hydrated', 'yes');
    await expect(page.getByLabel('Vorgangstext', { exact: true })).toHaveValue('Vor React eingegebener Vorgang');
    await expect(page.getByLabel('Interne Notiz', { exact: true })).toHaveValue('Vor React eingegebene interne Notiz');
    await expect(page.getByLabel('In Berichten verwenden', { exact: true })).not.toBeChecked();
    await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click(); await expect(page.getByRole('status')).toBeVisible();
    const stored = await (await page.request.get(api)).json(); expect(stored.fields.note).toBe('Vor React eingegebene interne Notiz'); expect(stored.reportSummary).toBe('');
  } finally { release(); }
});
