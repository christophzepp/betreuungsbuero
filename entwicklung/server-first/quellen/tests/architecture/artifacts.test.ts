import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { artifacts, configs, hash, roots, sources } from '../../tools/build/files.ts';
test('clean checkout binds the standalone directory tool and excludes operator data', () => {
  const root = mkdtempSync(join(tmpdir(), 'ap04-checkout-'));
  try {
    const put = (file: string, data: string) => {
      const path = join(root, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, data);
    };
    for (const dir of roots) mkdirSync(join(root, dir), { recursive: true });
    for (const file of configs) put(file, 'fixture');
    const tool = 'integrations/fints/release/directory.mjs';
    const inputs = () => sources(root).filter(row => row.path.startsWith('integrations/'));
    assert.throws(inputs, /Missing build input: integrations\/fints\/release\/directory.mjs/);
    put(tool, 'first');
    put('integrations/fints/release/blz.properties', 'private');
    put('integrations/fints/.directory-test-example/import.csv', 'temporary');
    assert.deepEqual(inputs(), [{ path: tool, sha256: hash('first'), bytes: 5 }]);
    put(tool, 'second');
    assert.equal(inputs()[0].sha256, hash('second'));
    rmSync(join(root, tool));
    symlinkSync(join(root, 'package.json'), join(root, tool), 'file');
    assert.throws(inputs, /Invalid build input/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
test('runtime reproducibility includes browser and SSR build bytes instead of applying source exclusions', () => {
  const root = mkdtempSync(join(tmpdir(), 'ap07-artifacts-'));
  try {
    const files = ['build/client/assets/app.js', 'build/server/index.js', 'build/offline/sw.js', 'packages/domain/index.js', 'nested/dist/data.json'];
    for (const file of files) { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), 'first'); }
    const before = artifacts(root);
    assert.deepEqual(before.map(file => file.path), files.sort());
    writeFileSync(join(root, files[0]), 'changed');
    assert.notDeepEqual(artifacts(root), before, 'A changed browser bundle must break byte equality');
    symlinkSync(join(root, files[0]), join(root, 'linked.js'));
    assert.throws(() => artifacts(root), /symlink refused/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
