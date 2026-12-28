import { test, expect } from '@playwright/test';
const alpha = '11111111-1111-4111-8111-111111111111', beta = '22222222-2222-4222-8222-222222222222';
const pagePath = (id: string) => `/faelle/${id}/gesundheit`;
test.beforeEach(async ({ page }) => { await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click(); });
for (const method of ['GET', 'POST']) test(`AP07 F07: a delayed ${method} response cannot replace the next case or its draft`, async ({ page }) => {
  let release!: () => void, arrived!: () => void, complete!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; }), ready = new Promise<void>(resolve => { arrived = resolve; });
  const completed = new Promise<void>(resolve => { complete = resolve; });
  let intercepted = false;
  await page.route(`**${pagePath(alpha)}*`, async route => {
    if (route.request().method() !== method || intercepted) { await route.continue(); return; }
    intercepted = true;
    const response = await route.fetch({ maxRedirects: 0 }); arrived(); await hold;
    await route.fulfill({ response }).catch(() => {}).finally(complete); // The old document may already have been discarded by navigation.
  });
  try {
    if (method === 'POST') {
      await page.getByLabel('Notiz', { exact: true }).fill('Alpha sent before case switch');
      await page.getByRole('button', { name: 'Auf dem Server speichern' }).click({ noWaitAfter: true });
    } else void page.goto(pagePath(alpha) + '?delay=ap07').catch(() => {});
    await ready;
    await page.goto(pagePath(beta)); await page.getByLabel('Notiz', { exact: true }).fill('Beta draft must survive');
    release(); await completed; await expect(page).toHaveURL(new RegExp(beta));
    await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('Beta draft must survive');
    await expect(page.getByText('Fall · Referenzfall Beta')).toBeVisible();
    if (method === 'POST') expect((await (await page.request.get(`/api/v2/cases/${alpha}/health/note`)).json()).note).toBe('Alpha sent before case switch');
    await page.getByRole('button', { name: 'Auf dem Server speichern' }).click();
    await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
    expect((await (await page.request.get(`/api/v2/cases/${beta}/health/note`)).json()).note).toBe('Beta draft must survive');
  } finally { release(); await page.unrouteAll({ behavior: 'wait' }); }
});
