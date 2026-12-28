import { test, expect } from '@playwright/test';
const route = '/faelle/11111111-1111-4111-8111-111111111111/gesundheit';
test.beforeEach(async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click();
});
test('save, reload and return work through a native form', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const note = `Browsernachweis ${info.project.name}`;
  await page.getByLabel('Notiz', { exact: true }).fill(note);
  await page.getByRole('button', { name: 'Auf dem Server speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
  await page.reload(); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue(note);
  await page.goto('/'); await page.goBack();
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue(note);
  await page.screenshot({ path: `test-results/${info.project.name}-confirmed.png`, fullPage: true });
  expect(await page.locator('body').evaluate(body => body.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
test('two tabs preserve the losing draft instead of overwriting the winner', async ({ page, context }) => {
  const other = await context.newPage(); await other.goto(route);
  await page.getByLabel('Notiz', { exact: true }).fill('Erster Tab bestätigt');
  await other.getByLabel('Notiz', { exact: true }).fill('Zweiter Tab bleibt Entwurf');
  await page.getByRole('button', { name: 'Auf dem Server speichern' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  await other.getByRole('button', { name: 'Auf dem Server speichern' }).click();
  await expect(other.getByRole('alert')).toContainText('inzwischen geändert');
  await expect(other.getByLabel('Notiz', { exact: true })).toHaveValue('Zweiter Tab bleibt Entwurf');
  await expect(other.getByRole('button', { name: 'Auf dem Server speichern' })).toBeDisabled();
  await page.goto(route); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('Erster Tab bestätigt');
});
