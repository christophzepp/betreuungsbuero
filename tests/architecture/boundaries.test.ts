import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { check, cycles, type Policy } from '../../tools/architecture/check.ts';
import { verifyAssets } from '../../tools/build/budgets.ts';
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'ap04-boundaries-'));
  for (const name of ['apps', 'packages/a', 'packages/b']) mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ private: true }));
  for (const name of ['a', 'b']) {
    writeFileSync(join(root, `packages/${name}/package.json`), JSON.stringify({ name: `@betreuungsbuero/${name}`, private: true, exports: { '.': './index.ts' }, dependencies: { [`@betreuungsbuero/${name === 'a' ? 'b' : 'a'}`]: '0.8.0-dev.1' } }));
    writeFileSync(join(root, `packages/${name}/index.ts`), 'export const value = 1;');
  }
  const policy: Policy = { layers: { a: ['b'], b: ['a'] }, browserOnly: [], dynamicImportExpressions: {} };
  const manifest = JSON.parse(readFileSync(join(root, 'packages/b/package.json'), 'utf8')); delete manifest.dependencies;
  writeFileSync(join(root, 'packages/b/package.json'), JSON.stringify(manifest));
  return { root, policy, close: () => rmSync(root, { recursive: true, force: true }) };
}
test('current module graph passes and exported type imports obey the same boundaries', () => {
  const policy = JSON.parse(readFileSync('tools/architecture/policy.json', 'utf8'));
  assert.equal(check(resolve('.'), policy).packages, 18);
});
test('private relative imports, unexported deep paths and computed imports fail', () => {
  const f = fixture();
  try {
    for (const source of ["import type { T } from '../b/index.ts';", "export * from '@betreuungsbuero/b/private';", 'const name = "x"; import(name);']) {
      writeFileSync(join(f.root, 'packages/a/index.ts'), source);
      assert.throws(() => check(f.root, f.policy), /Private cross-package|Unexported package|dynamic import/);
    }
  } finally { f.close(); }
});
test('forbidden layer, undeclared dependency and nonexact versions fail', () => {
  const f = fixture();
  try {
    f.policy.layers.a = []; assert.throws(() => check(f.root, f.policy), /Forbidden layer/); f.policy.layers.a = ['b'];
    writeFileSync(join(f.root, 'packages/a/index.ts'), "import { x } from 'undeclared';"); assert.throws(() => check(f.root, f.policy), /Undeclared dependency/);
    const p = join(f.root, 'packages/a/package.json'); writeFileSync(p, readFileSync(p, 'utf8').replace('0.8.0-dev.1', '^0.8.0'));
    assert.throws(() => check(f.root, f.policy), /must be exact/);
  } finally { f.close(); }
});
test('cycles include declared and type-only dependencies; Node APIs cannot enter browser modules', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.root, 'packages/b/index.ts'), "import type { T } from '@betreuungsbuero/a';"); assert.throws(() => check(f.root, f.policy), /Import cycle/);
    writeFileSync(join(f.root, 'packages/b/index.ts'), "import { readFile } from 'node:fs';"); f.policy.browserOnly = ['b']; assert.throws(() => check(f.root, f.policy), /Node API/);
    assert.throws(() => cycles(new Map([['a', new Set(['b'])], ['b', new Set(['a'])]])), /Import cycle/);
  } finally { f.close(); }
});
test('bundle guard rejects oversized assets and CDN runtime references', () => {
  const root = mkdtempSync(join(tmpdir(), 'ap04-assets-'));
  try {
    for (const name of ['client', 'offline', 'editor', 'shell', 'file-tools']) mkdirSync(join(root, 'build', name), { recursive: true });
    const file = join(root, 'build/client/index.html'), budgets = { client: 100, offline: 100, editor: 100, 'file-tools': 100 };
    writeFileSync(file, '<script src="https://cdn.example.invalid/app.js"></script>'); assert.throws(() => verifyAssets(root, budgets), /CDN/);
    writeFileSync(file, 'x'.repeat(101)); assert.throws(() => verifyAssets(root, budgets), /budget/);
    writeFileSync(file, '<script src="/assets/local.js"></script>'); assert.equal(verifyAssets(root, budgets).client, 40);
    writeFileSync(join(root, 'build/file-tools/index.js'), 'x'.repeat(101)); assert.throws(() => verifyAssets(root, budgets), /budget exceeded: file-tools/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

import { totals } from '../../tools/build/evidence.ts';
test('acceptance rejects skipped tests and incomplete TAP output', () => {
  const report = '# tests 2\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0';
  assert.equal(totals(report).pass, 2);
  assert.throws(() => totals(report.replace('# skipped 0', '# skipped 1')), /without skips/);
  assert.throws(() => totals(report.replace('# todo 0', '')), /Incomplete/);
});
