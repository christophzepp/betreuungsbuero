import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const caseId = '11111111-1111-4111-8111-111111111111';
test('migrated entry loads no legacy bundle or template bytes; native selection downloads exactly one hashed PDF', async ({ page }, info) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click();
  const requests: string[] = [], errors: string[] = [], downloads: string[] = [];
  // Native download attributes use the browser download channel, not always page request events.
  page.on('download', download => downloads.push(download.url()));
  page.on('request', request => requests.push(request.url())); page.on('pageerror', error => errors.push(error.message));
  await page.goto(`/faelle/${caseId}/vordrucke`);
  await expect(page.getByRole('heading', { name: 'Originalvordrucke' })).toBeVisible();
  expect(requests.filter(url => /\/resources\/|Betreuungsbuero_Dokumentenassistent|ocr-assets|pdf-vorlagen/.test(url))).toEqual([]);
  await page.getByRole('button', { name: 'Auswählen', exact: true }).click();
  const link = page.getByRole('link', { name: /Vordruck herunterladen:/ });
  await expect(link).toBeVisible(); const url = await link.getAttribute('href');
  expect(requests.filter(url => /\/resources\//.test(url))).toEqual([]);
  expect(url).toMatch(/^\/resources\/[a-f0-9]{64}\/template.pdf$/);
  const event = page.waitForEvent('download'); await link.click(); const download = await event;
  expect(await download.failure()).toBeNull();
  const bytes = await readFile((await download.path())!);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(url!.split('/')[2]);
  expect(downloads).toEqual([new URL(url!, page.url()).href]);
  expect(requests.filter(value => value.includes('/resources/')).length).toBeLessThanOrEqual(1);
  expect(requests.every(value => new URL(value).origin === new URL(page.url()).origin)).toBe(true);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/${info.project.name}-templates.png`, fullPage: true });
});
test('unknown resource produces a visible error instead of the legacy application or an empty successful file', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click();
  const response = await page.goto('/resources/unknown/template.pdf');
  expect(response!.status()).toBe(404); await expect(page.getByRole('alert')).toContainText('nicht vorhanden');
});
