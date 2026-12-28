import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
test('direct HTML file start never claims offline readiness when its module cannot load', async ({ page }) => {
  await page.goto(pathToFileURL(resolve('build/offline/index.html')).href);
  await expect(page.locator('#startup-notice')).toContainText('keine Offlinebereitschaft');
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(await page.evaluate(() => location.protocol)).toBe('file:');
});
test('device probe reports capabilities separately from manual acceptance', async ({ page, javaScriptEnabled }) => {
  await page.goto('/geraeteprobe');
  if (javaScriptEnabled === false) { await expect(page.locator('#result')).toHaveText('Noch nicht geprüft.'); return; }
  await page.getByRole('button', { name: 'Browserfähigkeiten prüfen' }).click();
  await expect(page.locator('#result')).toContainText('"storageRoundtrip": true');
  await expect(page.locator('#result')).toContainText('"manualAcceptance": "not-performed"');
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Denied', 'SecurityError'); } }));
  await page.reload(); await page.getByRole('button', { name: 'Browserfähigkeiten prüfen' }).click();
  await expect(page.locator('#result')).toContainText('SecurityError');
  await expect(page.locator('#result')).toContainText('"storageRoundtrip": false');
  await expect(page.getByRole('button', { name: 'Prüfbericht herunterladen' })).toBeEnabled();
});

test('portable file states its scope and requires encryption support without JavaScript', async ({ page, javaScriptEnabled }) => {
  await page.goto(pathToFileURL(resolve('build/portable/app.html')).href);
  await expect(page.getByRole('heading', {name:'Arbeitsdatei unterwegs bearbeiten'})).toBeVisible();
  if(javaScriptEnabled===false) {await expect(page.locator('#startup-notice')).toContainText('noch nicht gestartet');await expect(page.locator('#working')).toBeHidden();}
  else await expect(page.locator('#startup-notice')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Noch keine Arbeitsdatei geöffnet.');
});
