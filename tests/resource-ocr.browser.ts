import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const entries = JSON.parse(readFileSync('assets/resources/index.json', 'utf8')).resources;
const url = (id: string) => entries.find((item: any) => item.id === id).url as string;
test('extracted OCR worker, WASM core and language data recognize a synthetic image using only local hash URLs', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/'); await page.getByRole('button', { name: 'Versuch öffnen' }).click();
  const requests: string[] = []; page.on('request', request => requests.push(request.url()));
  const text = await page.evaluate(async paths => {
    await new Promise<void>((resolve, reject) => { const script = document.createElement('script'); script.src = paths.library; script.onload = () => resolve(); script.onerror = () => reject(new Error('OCR library unavailable')); document.head.append(script); });
    const worker = await (window as any).Tesseract.createWorker('eng', 1, { workerPath: location.origin + paths.worker, corePath: location.origin + paths.core, langPath: location.origin + paths.lang, workerBlobURL: false, cacheMethod: 'none' });
    try {
      const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 160;
      const context = canvas.getContext('2d')!; context.fillStyle = 'white'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = 'black'; context.font = '60px Arial'; context.fillText('TEST ABC 123', 35, 105);
      return (await worker.recognize(canvas.toDataURL('image/png'))).data.text as string;
    } finally { await worker.terminate(); }
  }, { library: url('ocr:tesseract.min.js'), worker: url('ocr:worker.min.js'), core: url('ocr:core/tesseract-core.wasm.js').replace(/\/[^/]+$/, ''), lang: url('ocr:lang/eng.traineddata.gz').replace(/\/[^/]+$/, '') });
  expect(text).toMatch(/TEST\s+ABC\s+123/);
  expect(requests.every(value => new URL(value).origin === new URL(page.url()).origin)).toBe(true);
  expect(requests.some(value => /\/core\/.+\.wasm.js/.test(value))).toBe(true);
  expect(requests.some(value => /\/lang\/eng.traineddata.gz/.test(value))).toBe(true);
});
