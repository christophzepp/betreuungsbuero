import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, appendFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { sources } from '../../tools/build/files.ts';
import { review } from '../../tools/architecture/review.ts';
test('review gate rejects oversize changes, unassigned files and new JavaScript application sources', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'ap04-review-test-'));
  try {
    for (const file of sources(resolve('.'))) {
      const target = join(temporary, file.path); mkdirSync(dirname(target), { recursive: true }); cpSync(file.path, target);
    }
    assert.ok(review(temporary).units.every(unit=>unit.changedLines<=500));
    const file = join(temporary, 'apps/server/main.ts'), original = readFileSync(file, 'utf8');
    appendFileSync(file, '\n' + '// oversized review change\n'.repeat(501));
    assert.throws(() => review(temporary), /limit 500 exceeded/); writeFileSync(file, original);
    const newFile = join(temporary, 'apps/server/unassigned.ts'); writeFileSync(newFile, 'export const missing = true;');
    assert.throws(() => review(temporary), /missing review unit/); rmSync(newFile);
    const javascript = join(temporary, 'apps/server/new.js'); writeFileSync(javascript, 'export const bypass = true;');
    assert.throws(() => review(temporary), /must be TypeScript/); rmSync(javascript);
    const resourceIndex = JSON.parse(readFileSync(join(temporary, 'assets/resources/index.json'), 'utf8'));
    const resource = join(temporary, 'assets/resources', resourceIndex.resources.find((item: { kind: string }) => item.kind === 'stylesheet').file);
    const resourceBytes = readFileSync(resource); appendFileSync(resource, '\n/* changed extraction */');
    assert.throws(() => review(temporary), /Resource inventory mismatch/); writeFileSync(resource, resourceBytes);
    const baseline = join(temporary, 'tools/architecture/extraction-baseline.json'), content = JSON.parse(readFileSync(baseline, 'utf8'));
    content['packages/contracts/health-note.ts'] += '\n'; writeFileSync(baseline, JSON.stringify(content));
    assert.throws(() => review(temporary), /baseline hash mismatch/);
  } finally { rmSync(temporary, { recursive: true, force: true }); }
});
