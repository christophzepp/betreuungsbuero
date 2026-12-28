import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, cpSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { checkContracts } from '../../tools/architecture/contracts.ts';
test('AP06: contract gate rejects undocumented API routes and repository bypasses', () => {
  const root = mkdtempSync(join(tmpdir(), 'ap06-boundary-'));
  try {
    for (const folder of ['apps', 'packages']) cpSync(resolve(folder), join(root, folder), { recursive: true });
    assert.equal(checkContracts(root).operations, 96);
    const bypass = join(root, 'apps/web/bypass.ts'); writeFileSync(bypass, "import { Pool } from 'pg';");
    assert.throws(() => checkContracts(root), /Storage driver outside repository/); rmSync(bypass);
    mkdirSync(join(root, 'apps/web'), { recursive: true }); writeFileSync(join(root, 'apps/web/routes.ts'), "route('api/v2/unchecked', 'write.ts'); // apiRoutes.map");
    assert.throws(() => checkContracts(root), /contract registry/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
