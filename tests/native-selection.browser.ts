import { test, expect } from '@playwright/test';
test('selecting untouched server text before hydration still replaces exactly that selection', async ({ page, javaScriptEnabled }) => {
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  if (javaScriptEnabled !== false) {
    await page.route('**/assets/*.js', async route => { await gate; await route.continue(); });
    await page.addInitScript(() => { Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', { value: {
      supportsFiber: true, inject: () => 1, onCommitFiberRoot: () => { document.documentElement.dataset.testHydrated = 'yes'; }, onCommitFiberUnmount: () => {},
    } }); });
  }
  try {
    await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click({ noWaitAfter: true });
    const field = page.getByLabel('Notiz', { exact: true }); await expect(field).toBeVisible();
    const initial = await field.inputValue(); expect(initial.length).toBeGreaterThan(0); await field.selectText();
    release(); if (javaScriptEnabled !== false) await expect(page.locator('html')).toHaveAttribute('data-test-hydrated', 'yes');
    expect(await field.evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd])).toEqual([0, initial.length]);
    const replacement = 'Markierten Servertext vollständig ersetzt'; await page.keyboard.insertText(replacement);
    await expect(field).toHaveValue(replacement);
    await page.getByRole('button', { name: 'Auf dem Server speichern' }).click(); await expect(page.getByRole('status')).toBeVisible();
    await page.reload(); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue(replacement);
    const api = '/api/v2/cases/11111111-1111-4111-8111-111111111111/health/note';
    const current = await (await page.request.get(api)).json(), session = await (await page.request.get('/api/v2/offline-session')).json();
    const literal = '\n</textarea>&"\'<script>window.nativeNoteXss=true</script>';
    const saved = await page.request.patch(api, { headers: { origin: new URL(page.url()).origin, 'x-csrf-token': session.csrf,
      'if-match': `"${current.revision}"`, 'idempotency-key': crypto.randomUUID() }, data: { schemaVersion: 1, changes: { note: literal } } });
    expect(saved.status()).toBe(200); await page.reload();
    await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue(literal);
    expect(await page.evaluate(() => 'nativeNoteXss' in window)).toBe(false);
  } finally { release(); }
});
