import { test, expect } from '@playwright/test';
const caseId = '11111111-1111-4111-8111-111111111111', entryId = '33333333-3333-4333-8333-333333333333';
test('native report selection exports only saved text and keeps earlier artifacts downloadable', async ({ page }, info) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click();
  await page.goto(`/faelle/${caseId}/dokumentation/${entryId}`);
  const saved = `Bestätigter PDF-Text ${info.project.name}`;
  await page.getByLabel('Vorgangstext', { exact: true }).fill(saved);
  await page.getByLabel('In Berichten verwenden', { exact: true }).check();
  await page.getByLabel('Anfangsbericht: Kontaktbemerkungen', { exact: true }).check();
  await page.getByRole('button', { name: 'Dokumentation auf dem Server speichern' }).click(); await expect(page.getByRole('status')).toBeVisible();
  await page.goto(`/faelle/${caseId}/auszuege`);
  await page.getByLabel('Von', { exact: true }).fill('2026-09-01'); await page.getByLabel('Bis', { exact: true }).fill('2026-09-30');
  await page.getByRole('button', { name: 'PDF aus Serverstand erstellen' }).click();
  await expect.poll(async () => { await page.reload(); return page.getByRole('status').textContent(); }).toContain('PDF auf dem Server bestätigt');
  const url = await page.getByRole('link', { name: 'PDF herunterladen', exact: true }).getAttribute('href');
  const response = await page.request.get(url!.replace('/pdf', '/manifest')); const record = await response.json();
  expect(record.snapshot.entries[0].text).toBe(saved);
  const downloadEvent = page.waitForEvent('download'); await page.getByRole('link', { name: 'PDF herunterladen', exact: true }).click();
  const download = await downloadEvent; expect(await download.failure()).toBeNull();
  await download.saveAs(`test-results/${info.project.name}-report.pdf`);
  const layout = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth,
    outside: [...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth).map(e => ({ tag: e.tagName, width: e.getBoundingClientRect().width })) }));
  expect(layout.document, JSON.stringify(layout)).toBeLessThanOrEqual(layout.width);
  await page.screenshot({ path: `test-results/${info.project.name}-report.png`, fullPage: true });
  await page.reload(); await expect(page.getByRole('status')).toContainText('PDF auf dem Server bestätigt');
});
