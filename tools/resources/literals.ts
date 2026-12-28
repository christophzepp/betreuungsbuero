import { parse } from '@babel/parser';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { hash } from '../build/files.ts';
const root = process.cwd(), indexPath = 'assets/resources/extraction.json';
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const archive = JSON.parse(readFileSync(`${index.archive}/manifest.json`, 'utf8'));
const found: unknown[] = [];
for (const block of archive.blocks.filter((b: any) => b.tag === 'script' && !b.attributes.type)) {
  const source = `${index.archive}/${block.file}`, code = readFileSync(source, 'utf8');
  const ast = parse(code, { sourceType: 'unambiguous', allowReturnOutsideFunction: true });
  const pending: any[] = [ast];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) { pending.push(...node); continue; }
    const value = node.type === 'StringLiteral' ? node.value : node.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : null;
    if (typeof value === 'string' && value.length > 100) {
      const matches = [...value.matchAll(/data:([^;,\s]+);base64,([A-Za-z0-9+/=]+)/g)].map(m => ({ encoded: m[2], valueOffset: m.index! + m[0].length - m[2].length }));
      if (/^[A-Za-z0-9+/\s]+=*$/.test(value)) matches.push({ encoded: value, valueOffset: 0 });
      for (const [part, match] of matches.entries()) {
        const encoded = match.encoded.replace(/\s/g, ''), bytes = Buffer.from(encoded, 'base64');
        const format = bytes.subarray(0, 5).toString() === '%PDF-' ? ['pdf', 'application/pdf'] : bytes.subarray(0, 4).equals(Buffer.from([0,1,0,0])) ? ['ttf', 'font/ttf'] : bytes.subarray(0, 4).equals(Buffer.from([137,80,78,71])) ? ['png','image/png'] : bytes[0] === 255 && bytes[1] === 216 ? ['jpg','image/jpeg'] : bytes[0] === 80 && bytes[1] === 75 ? ['zip','application/zip'] : null;
        if (!format) continue;
        if (bytes.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) throw new Error(`Invalid embedded base64: ${source}`);
        const sha256 = hash(bytes), file = `objects/${sha256}/embedded.${format[0]}`;
        mkdirSync(resolve(root, 'assets/resources', `objects/${sha256}`), { recursive: true });
        writeFileSync(resolve(root, 'assets/resources', file), bytes);
        found.push({ id: `literal:${block.order}:${node.start}:${part}`, kind: 'embedded', label: `Eingebettete ${format[0].toUpperCase()}-Ressource`, mime: format[1], sha256, bytes: bytes.length, file, url: '/resources/' + file.slice(8),
          source: { path: source, sha256: block.sha256, encoding: 'javascript-literal-base64', start: node.start, end: node.end, valueOffset: match.valueOffset, valueLength: match.encoded.length },
          license: { status: 'unresolved', evidence: 'licenses/VORDRUCKE.md' } });
      }
    }
    for (const [key, child] of Object.entries(node)) if (!['loc','comments','tokens','extra'].includes(key)) pending.push(child);
  }
}
writeFileSync('assets/resources/literals.json', JSON.stringify(found, null, 2) + '\n');
console.log(`Extracted ${found.length} additional embedded binary literals without executing application code.`);
