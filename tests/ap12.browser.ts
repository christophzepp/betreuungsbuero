import { test, expect } from '@playwright/test';
import { login, caseId, changeServer } from './helpers/offline-browser.ts';
const base = `/faelle/${caseId}`, health = `${base}/gesundheit`;
test('AP12: deep links, reload, back, route isolation and keyboard/mobile shell', async ({ page, javaScriptEnabled }, info) => {
  await login(page);
  const paths: string[] = [], violations: string[] = [];
  page.on('request', r => paths.push(r.url()));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.warn('CSP-FAIL:' + JSON.stringify({directive:e.violatedDirective,source:e.sourceFile,line:e.lineNumber,sample:e.sample,blocked:e.blockedURI}))));
  page.on('console', m => { if (m.text().startsWith('CSP-FAIL:')) violations.push(m.text()); });
  await page.goto(`${base}/uebersicht`); await expect(page.getByRole('heading', { name: 'Referenzfall Alpha' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Fallnavigation' }).getByRole('link', { name: 'Gesundheitsnotiz', exact: true }).click();
  await expect(page.getByLabel('Notiz', { exact: true })).toBeVisible(); await page.reload(); await page.goBack();
  await expect(page.getByRole('heading', { name: 'Referenzfall Alpha' })).toBeVisible();
  expect(paths.some(p => /Betreuungsbuero_Dokumentenassistent|\/editor-probe\/|\/assets\/(reports|editor-probe)-/.test(p))).toBe(false);
  if (javaScriptEnabled !== false) await expect(page.locator('html')).toHaveAttribute('data-shell-load', 'ready');
  await page.getByRole('link', { name: 'Zum Inhalt', exact: true }).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#inhalt')).toBeFocused();
  await page.getByText('Menü', { exact: true }).click(); await expect(page.getByRole('navigation', { name: 'Allgemeine Navigation' })).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim())).toBe('#102122');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.emulateMedia({ colorScheme: 'light' }); await page.goto(`${base}/nicht-vorhanden`);
  await expect(page.getByRole('heading', { name: 'Seite nicht verfügbar' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Fallnavigation' })).toBeVisible();
  expect(violations).toEqual([]);
  // WebKit screenshots inject a temporary style for animation synchronization; CSP correctly rejects it.
  await page.screenshot({ path: `test-results/ap12-${info.project.name}-error.png`, fullPage: true, caret: 'initial' });
  await page.goto(`${base}/uebersicht`); await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByText('Menü', { exact: true }).click();
  await page.screenshot({ path: `test-results/ap12-${info.project.name}-dark.png`, fullPage: true, caret: 'initial' });
});
test('AP12: missing route chunk shows retry and leaves a real native form usable', async ({ page, javaScriptEnabled }) => {
  let rejected = 0;
  await page.route('**/assets/health-*.js', route => { rejected++; return route.fulfill({ status: 404, contentType: 'text/javascript', body: '' }); });
  await login(page);
  await page.getByLabel('Notiz', { exact: true }).fill('AP12 native despite missing chunk');
  if (javaScriptEnabled !== false) { await expect(page.getByLabel('Ladefehler', { exact: true })).toBeVisible({ timeout: 12000 }); expect(rejected).toBeGreaterThan(0); }
  await page.getByRole('button', { name: 'Auf dem Server speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP12 native despite missing chunk');
});
test('AP12: expired session preserves the submitted health draft and identity', async ({ page, context }) => {
  await login(page); const id = await page.locator('input[name="mutationId"]').inputValue();
  await page.getByLabel('Notiz', { exact: true }).fill('AP12 eigener Entwurf bei Sitzungsablauf'); await context.clearCookies();
  await page.getByRole('button', { name: 'Auf dem Server speichern' }).click();
  await expect(page.getByRole('alert')).toContainText('erneut anmelden');
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP12 eigener Entwurf bei Sitzungsablauf');
  await expect(page.locator('input[name="mutationId"]')).toHaveValue(id);
  await expect(page.getByRole('button', { name: 'Auf dem Server speichern' })).toBeDisabled();
  const other = await context.newPage(); await other.goto(health); await expect(other.getByRole('heading', { name: 'Sitzung abgelaufen' })).toBeVisible();
});
test('AP12: presentation/version change and failed version lookup never replace an open draft', async ({ page, javaScriptEnabled }) => {
  await login(page); await page.getByLabel('Notiz', { exact: true }).fill('AP12 pending across release');
  const id = await page.locator('input[name="mutationId"]').inputValue();
  if (javaScriptEnabled !== false) {
    await page.route('**/ui-version', r => r.fulfill({ json: { release: 'different-release', mode: 'basic', legacyEditor: false, writeContract: 1 } }));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByLabel('Versionshinweis', { exact: true })).toBeVisible();
    await page.unroute('**/ui-version'); await page.route('**/ui-version', r => r.fulfill({ status: 503, body: 'unavailable' }));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByLabel('Versionsprüfung', { exact: true })).toBeVisible();
  } else expect(await page.locator('noscript').evaluate(e => e.textContent)).toContain('JavaScript ist ausgeschaltet');
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP12 pending across release');
  await expect(page.locator('input[name="mutationId"]')).toHaveValue(id);
  await page.getByRole('button', { name: 'Auf dem Server speichern' }).click(); await expect(page.getByRole('status')).toBeVisible();
});
test('AP12: pending native input can cancel navigation before hydration completes', async ({ page, javaScriptEnabled }) => {
  await login(page); let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  if (javaScriptEnabled !== false) await page.route('**/assets/*.js', async r => { await gate; await r.continue(); });
  try {
    await page.goto(health, { waitUntil: 'commit' }); await page.getByLabel('Notiz', { exact: true }).fill('AP12 before hydration');
    if (javaScriptEnabled !== false) {
      page.once('dialog', async dialog => { expect(dialog.type()).toBe('confirm'); await dialog.dismiss(); });
      await page.getByRole('navigation', { name: 'Fallnavigation' }).getByRole('link', { name: 'Fallübersicht' }).click({ noWaitAfter: true });
      await expect(page).toHaveURL(new RegExp('/gesundheit$')); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP12 before hydration');
    }
    release();
    await page.getByRole('button', { name: 'Auf dem Server speichern' }).click(); await expect(page.getByRole('status')).toBeVisible();
    await page.getByRole('navigation', { name: 'Fallnavigation' }).getByRole('link', { name: 'Fallübersicht' }).click();
    await expect(page.getByRole('heading', { name: 'Referenzfall Alpha' })).toBeVisible();
  } finally { release(); }
});
test('AP12: slow native save announces loading without emptying the form', async ({ page, javaScriptEnabled }) => {
  await login(page); let release!: () => void, arrived!: () => void;
  const gate = new Promise<void>(r => { release = r; }), ready = new Promise<void>(r => { arrived = r; });
  let capture!: (value: { display: string; value: string }) => void;
  const snapshot = new Promise<{ display: string; value: string }>(resolve => { capture = resolve; });
  if (javaScriptEnabled !== false) {
    await page.exposeFunction('ap12SubmitSnapshot', capture);
    await page.evaluate(() => window.addEventListener('submit', () => {
      void (window as unknown as { ap12SubmitSnapshot(v: unknown): Promise<void> }).ap12SubmitSnapshot({
        display: getComputedStyle(document.querySelector('.shell-pending')!).display,
        value: (document.querySelector('#note') as HTMLTextAreaElement).value,
      });
    }));
  }
  await page.route(`**${health}`, async route => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    arrived(); await gate; await route.continue();
  });
  try {
    await page.getByLabel('Notiz', { exact: true }).fill('AP12 slow response');
    await page.getByRole('button', { name: 'Auf dem Server speichern' }).click({ noWaitAfter: true }); await ready;
    if (javaScriptEnabled !== false) expect(await snapshot).toEqual({ display: 'block', value: 'AP12 slow response' });
    release(); await expect(page.getByRole('status')).toBeVisible();
  } finally { release(); await page.unrouteAll({ behavior: 'wait' }); }
});

test('AP12: denied direct case URL remains an error and starts no case event connection', async ({ page }) => {
  await login(page, 'reader'); const paths: string[] = []; page.on('request', r => paths.push(r.url()));
  const denied = '/faelle/22222222-2222-4222-8222-222222222222/uebersicht';
  await page.goto(denied); await expect(page.getByRole('heading', { name: 'Seite nicht verfügbar' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(denied + '$'));
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveCount(0);
  // Login may still finish opening the permitted previous case while navigation starts.
  // Only a connection to the denied case would violate this access boundary.
  expect(paths.some(url => new URL(url).pathname === '/api/v2/cases/22222222-2222-4222-8222-222222222222/events')).toBe(false);
});

test('AP12: failed event transport can announce authorized replay without replacing input', async ({ page, javaScriptEnabled }) => {
  await login(page); await changeServer(page, 'AP12 event before transport interruption');
  await page.route('**/events', r => r.request().headers().accept?.includes('text/event-stream') ? r.abort() : r.continue());
  await page.goto(health); await page.getByLabel('Notiz', { exact: true }).fill('AP12 open draft during replay');
  if (javaScriptEnabled !== false) {
    await expect(page.getByLabel('Verbindungsstatus', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Änderungshinweise', { exact: true })).toBeVisible();
  }
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('AP12 open draft during replay');
});
