import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { artifacts } from '../../tools/build/files.ts';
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
