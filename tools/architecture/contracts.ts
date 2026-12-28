import {integrationHttpRoutes} from '../../packages/contracts/integration-api.ts';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { walk } from './check.ts';
import { checkDictionary, fields } from '../../packages/contracts/dictionary.ts';
import { openapi, apiRoutes } from '../../packages/contracts/openapi.ts';
export function checkContracts(root: string) {
  const dictionary = checkDictionary();
  const ids = new Set<string>();
  for (const item of Object.values(openapi.paths) as Record<string, { operationId?: string }>[]) for (const op of Object.values(item)) {
    if (!op.operationId) continue;
    if (ids.has(op.operationId)) throw new Error('Duplicate API operation'); ids.add(op.operationId);
  }
  function references(value: unknown) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && (typeof child !== 'string' || !child.startsWith('#/components/schemas/') || !Object.hasOwn(openapi.components.schemas, child.split('/').at(-1)!))) throw new Error('Unresolved contract reference');
      references(child);
    }
  }
  references(openapi);
  for (const route of apiRoutes) if (!existsSync(resolve(root, 'apps/web', route.file))) throw new Error(`Missing HTTP adapter: ${route.file}`);
  for(const route of integrationHttpRoutes)if(!existsSync(resolve(root,route.file))||!readFileSync(resolve(root,route.file),'utf8').includes("'"+route.path+"'"))throw new Error('Missing integration HTTP adapter: '+route.path);
  const routes = readFileSync(resolve(root, 'apps/web/routes.ts'), 'utf8');
  if (!routes.includes('apiRoutes.map') || /route\(['"]api\/v2/.test(routes)) throw new Error('API routes must come from the contract registry');
  for (const area of ['apps', 'packages/application', 'packages/domain', 'packages/http-context', 'packages/contracts']) for (const file of walk(resolve(root, area)).filter(f => /\.tsx?$/.test(f))) {
    if (/(?:from\s*|import\s*\(|require\s*\()\s*['"](?:pg|better-sqlite3|sqlite3)(?:['"/])/.test(readFileSync(file, 'utf8'))) throw new Error(`Storage driver outside repository: ${file}`);
  }
  return { ...dictionary, operations: ids.size, writeFields: fields.filter(f => f.write === 'command').length, contractVersion: openapi.info.version };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) console.log(JSON.stringify(checkContracts(resolve('.')), null, 2));
