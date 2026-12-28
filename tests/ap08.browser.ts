import { test, expect } from '@playwright/test';
test('AP08: confirmed data and the independently completed folder job remain visible after reload', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click();
  await page.getByLabel('Notiz', { exact: true }).fill('AP08 confirmed native form');
  await page.getByRole('button', { name: 'Auf dem Server speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
  await page.getByRole('link', { name: 'Folgeauftrag prüfen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Speicherbestätigung und Folgeauftrag' })).toBeVisible();
  await expect.poll(async () => { await page.reload(); return page.locator('main').textContent(); }).toContain('Ordnernachführung ist abgeschlossen');
  await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
  const id = /vorgaenge\/([^?]+)/.exec(page.url())![1], caseId = '11111111-1111-4111-8111-111111111111';
  const status = await (await page.request.get(`/api/v2/cases/${caseId}/mutations/${id}/status`)).json();
  expect(status.followUp.status).toBe('completed'); expect(status.receipt.followUp.status).toBe('pending');
});
