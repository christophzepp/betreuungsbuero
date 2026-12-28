import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import express, { type Express } from 'express';
import type { AppContext } from '@betreuungsbuero/http-context';
import type { Shell } from '@betreuungsbuero/contracts/presentation';

export async function shellManifest(): Promise<Pick<Shell, 'release' | 'script' | 'writeContract'>> {
  const manifest = JSON.parse(await readFile(new URL('../../build/shell/manifest.json', import.meta.url), 'utf8'));
  if (!/^[a-f0-9]{24}$/.test(manifest.release) || !/^\/shell-assets\/guard-[\w-]+\.js$/.test(manifest.script) || manifest.writeContract !== 1) throw new Error('Invalid presentation manifest');
  return manifest;
}
export function presentationRoutes(app: Express) {
  // Static, self-contained tab icon. Never reflect query parameters or office data.
  app.get('/tab-symbol.svg', (_req, res) => {
    res.set({ 'Content-Type': 'image/svg+xml', 'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff' });
    res.send('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
      + '<rect width="32" height="32" rx="6" fill="#17625d"/>'
      + '<path fill="#fff" d="M7 7h8l2 3h8v15H7z"/><path fill="#17625d" d="M10 14h12v2H10zm0 5h8v2h-8z"/></svg>');
  });
  app.get('/ui-version', (_req, res) => {
    const { release, mode, legacyEditor, writeContract } = (res.locals.poc as AppContext).shell!;
    res.json({ release, mode, legacyEditor, writeContract });
  });
  app.use('/shell-assets', (req, res, next) => {
    if (!/^\/guard-[\w-]+\.js$/.test(req.path)) { res.sendStatus(404); return; } next();
  }, express.static(fileURLToPath(new URL('../../build/shell', import.meta.url)), { immutable: true, maxAge: '1y', setHeaders: res => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable') }));
}
export function shellPolicy(nonce: string, fileMedia=false) {
  return `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self'; img-src 'self' data: blob:; ${fileMedia?"media-src 'self' blob:; ":''}font-src 'self'; connect-src 'self'; frame-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`;
}
