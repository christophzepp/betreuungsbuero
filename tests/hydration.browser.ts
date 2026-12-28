import { test, expect } from '@playwright/test';
test('typing before delayed JavaScript survives hydration and reaches the server', async ({ page, javaScriptEnabled }) => {
  // Isolate hydration from WebKit's native EventSource teardown errors during navigation.
  // AP11/AP12 separately exercise the real stream, access checks and transport recovery.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'EventSource', { value: class extends EventTarget { close() {} } });
  });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  if (javaScriptEnabled !== false) {
    await page.route('**/assets/*.js', async route => { await gate; await route.continue(); });
    await page.addInitScript(() => {
      const hook = {
        supportsFiber: true, inject: () => 1,
        onCommitFiberRoot: () => { document.documentElement.dataset.testHydrated = 'yes'; },
        onCommitFiberUnmount: () => {},
      };
      Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', { value: hook });
    });
  }
  try {
    await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click({ noWaitAfter: true });
    const note = 'Vor dem JavaScript-Start eingegebener Entwurf';
    await page.getByLabel('Notiz', { exact: true }).fill(note);
    await page.getByLabel('Notiz', { exact: true }).selectText();
    release();
    if (javaScriptEnabled !== false) await expect(page.locator('html')).toHaveAttribute('data-test-hydrated', 'yes');
    await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue(note);
    expect(await page.getByLabel('Notiz', { exact: true }).evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd])).toEqual([0, note.length]);
    await page.getByRole('button', { name: 'Auf dem Server speichern' }).click();
    await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
    await page.reload(); await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue(note);
    expect(errors).toEqual([]);
  } finally { release(); }
});
