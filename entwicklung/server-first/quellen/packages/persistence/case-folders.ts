import { mkdir, lstat, open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve } from 'node:path';
import { uuidPattern } from '@betreuungsbuero/contracts';
import type { FollowUpEffects } from '@betreuungsbuero/application/follow-up';
// Idempotent internal effect: stable UUID directories, never case names or caller-supplied paths.
// The configured root must already exist; no old office directory is migrated or renamed here.
export function caseFolders(root: string): FollowUpEffects {
  const configured = resolve(root);
  return { async ensureCaseFolder(caseId) {
    if (!uuidPattern.test(caseId)) throw new Error('Invalid folder identity');
    const canonical = await realpath(configured), path = join(canonical, caseId);
    try { await mkdir(path, { mode: 0o700 }); } catch (error) { if ((error as { code?: string }).code !== 'EEXIST') throw error; }
    const stat = await lstat(path);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Folder target is not a directory');
    // Windows has no POSIX directory fsync. Verify the created name and type
    // above, but do not claim a power-loss guarantee for directory metadata.
    if (process.platform === 'win32') return;
    for (const dir of [path, canonical]) {
      const handle = await open(dir, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      try { await handle.sync(); } finally { await handle.close(); }
    }
  } };
}
