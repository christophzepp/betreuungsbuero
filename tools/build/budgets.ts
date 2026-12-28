import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { artifacts } from './files.ts';
export function verifyAssets(root: string, budgets: Record<string, number>) {
  const totals: Record<string, number> = {};
  for (const part of Object.keys(budgets)) {
    const files = artifacts(resolve(root, 'build', part)).map(file => ({ ...file, location: resolve(root, 'build', part, file.path) }));
    if (part === 'client') files.push(...artifacts(resolve(root, 'build/shell')).map(file => ({ ...file, location: resolve(root, 'build/shell', file.path) }))); 
    totals[part] = files.reduce((n, file) => n + file.bytes, 0);
    if (totals[part] > budgets[part]) throw new Error(`Asset budget exceeded: ${part} ${totals[part]}/${budgets[part]}`);
    for (const file of files) {
      if (!/\.(?:html|js|css)$/.test(file.path)) continue;
      const text = readFileSync(file.location, 'utf8');
      if (/poc_cases|poc_documentation|poc_report_exports|PDFDocument|DejaVuSans|pg_advisory_xact_lock|Künstliche Ausgangsnotiz|Künstlicher Gesprächsverlauf|Betreuungsbuero_Dokumentenassistent_v0_7/.test(text)) throw new Error(`Server or fixture content in browser: ${part}/${file.path}`);
      if (/<(?:script|link)\b[^>]*(?:src|href)=["'](?:https?:)?\/\//i.test(text)
        || /(?:import|export)\s*(?:[^;]*?from\s*)?["']https?:\/\//.test(text)
        || /(?:@import\s*|url\(\s*)["']?(?:https?:)?\/\//.test(text)) throw new Error(`Runtime CDN reference: ${part}/${file.path}`);
    }
  }
  return totals;
}
