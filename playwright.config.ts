import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  outputDir: 'test-results/browser-artifacts', testDir: './tests', testMatch: '**/*.browser.ts', workers: 1, timeout: 30000,
  reporter: [['list'], ['json', { outputFile: 'test-results/browser.json' }]],
  use: { baseURL: 'http://127.0.0.1:4188', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'chromium-no-js', testIgnore: ['**/ap26-portable.browser.ts', '**/ap23-extension.browser.ts', '**/ap19-annotation-recovery.browser.ts', '**/ap14-audio-recovery.browser.ts', '**/ap01-23-case-drafts.browser.ts', '**/offline.browser.ts', '**/documentation-offline.browser.ts', '**/resource-ocr.browser.ts', '**/ap13.browser.ts', '**/ap15-drafts.browser.ts', '**/ap19-analysis.browser.ts'], use: { ...devices['Desktop Chrome'], javaScriptEnabled: false } },
    { name: 'webkit-mobile', testIgnore: ['**/ap23-extension.browser.ts'], use: { ...devices['iPhone 13'] } },
  ],
  webServer: { command: 'node --import tsx tools/test-lab/browser-server.ts', url: 'http://127.0.0.1:4188', env: { POC_PORT: '4188' }, reuseExistingServer: false, timeout: 60000, gracefulShutdown: { signal: 'SIGTERM', timeout: 10000 } },
});
