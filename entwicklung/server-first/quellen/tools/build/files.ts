import { createHash } from 'node:crypto';
import { readFileSync, existsSync, readdirSync, lstatSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { walk } from '../architecture/check.ts';
export const roots = ['apps', 'packages', 'assets', 'tests', 'ops', 'tools/build', 'tools/architecture', 'tools/test-lab', 'tools/resources'];
export const configs = ['.github/workflows/server-first-build.yml', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.runtime.json', 'vite.config.ts', 'vite.offline.config.ts', 'react-router.config.ts', 'playwright.config.ts', '.node-version', '.npmrc', '.gitignore'];
export const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
// The clean checkout runs the directory import tests through this standalone CLI.
// Only copy the script. The installation can also hold local catalogs and test data.
const checkoutTools = ['integrations/fints/release/directory.mjs'];
function toolPath(root: string, file: string) {
  const parts = file.split('/');
  let path = root;
  for (const [i, part] of parts.entries()) {
    path = resolve(path, part);
    if (!existsSync(path)) throw new Error(`Missing build input: ${file}`);
    const stat = lstatSync(path);
    if (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) throw new Error(`Invalid build input: ${file}`);
  }
  return path;
}
export function sources(root: string) {
  return [...roots.flatMap(dir => walk(resolve(root, dir))), ...configs.map(file => resolve(root, file)), ...checkoutTools.map(file => toolPath(root, file))].sort().map(file => {
    if (!existsSync(file)) throw new Error(`Missing build input: ${file}`);
    return { path: relative(root, file).replaceAll('\\', '/'), sha256: hash(readFileSync(file)), bytes: readFileSync(file).length };
  }).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function artifacts(root: string) {
  // Built outputs must include build/ and dist/: the source walker deliberately omits them.
  const files = (dir: string): string[] => readdirSync(dir).sort().flatMap(name => {
    const path = resolve(dir, name), stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw new Error(`Artifact symlink refused: ${path}`);
    return stat.isDirectory() ? files(path) : [path];
  });
  return files(root).map(file => ({ path: relative(root, file).replaceAll('\\', '/'), sha256: hash(readFileSync(file)), bytes: readFileSync(file).length }));
}
