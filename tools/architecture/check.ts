import { parse } from '@babel/parser';
import { readFileSync, existsSync, readdirSync, lstatSync } from 'node:fs';
import { resolve, relative, dirname, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
export type Policy = { layers: Record<string, string[]>; browserOnly: string[]; dynamicImportExpressions: Record<string, string[]> };
type Manifest = { name: string; private: boolean; exports?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
export function walk(dir: string): string[] {
  return readdirSync(dir).sort().flatMap(name => {
    if (['node_modules', 'dist', 'build', '.react-router'].includes(name)) return [];
    const path = resolve(dir, name), stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw new Error(`Source symlink refused: ${path}`);
    return stat.isDirectory() ? walk(path) : [path];
  });
}
export function cycles(graph: Map<string, Set<string>>) {
  const done = new Set<string>(), active = new Set<string>(), path: string[] = [];
  function visit(node: string) {
    if (active.has(node)) throw new Error(`Import cycle: ${[...path, node].join(' -> ')}`);
    if (done.has(node)) return;
    active.add(node); path.push(node);
    for (const dep of graph.get(node) ?? []) visit(dep);
    path.pop(); active.delete(node); done.add(node);
  }
  for (const node of graph.keys()) visit(node);
}
export function check(root: string, policy: Policy) {
  const errors: string[] = [], graph = new Map<string, Set<string>>(), filesGraph = new Map<string, Set<string>>();
  const units = ['apps', 'packages'].flatMap(top => readdirSync(resolve(root, top)).sort().map(name => {
    const folder = `${top}/${name}`, manifest = JSON.parse(readFileSync(resolve(root, folder, 'package.json'), 'utf8')) as Manifest;
    return { folder, manifest, layer: manifest.name.replace('@betreuungsbuero/', '') };
  }));
  const byName = new Map(units.map(unit => [unit.manifest.name, unit]));
  const owner = (file: string) => units.find(unit => file.startsWith(unit.folder + '/'));
  const json = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as Manifest;
  for (const unit of [{ folder: '.', manifest: json, layer: 'root' }, ...units]) {
    if (!unit.manifest.private) errors.push(`Workspace must be private: ${unit.folder}`);
    for (const [name, version] of Object.entries({ ...unit.manifest.dependencies, ...unit.manifest.devDependencies })) {
      if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) errors.push(`Dependency must be exact: ${unit.folder} ${name}@${version}`);
    }
  }
  for (const unit of units) {
    const { folder, manifest, layer } = unit;
    if (!(layer in policy.layers)) errors.push(`Unclassified layer: ${folder}`);
    graph.set(manifest.name, new Set());
    for (const [key, target] of Object.entries(manifest.exports ?? {})) {
      if (key.includes('*') || typeof target !== 'string' || !target.startsWith('./') || target.includes('..') || !existsSync(resolve(root, folder, target))) errors.push(`Invalid public export: ${folder} ${key}`);
    }
    const dependency = (name: string, file: string) => {
      if (name === manifest.name) return;
      if (!manifest.dependencies?.[name]) errors.push(`Undeclared dependency: ${file} -> ${name}`);
      const target = byName.get(name);
      if (target) {
        graph.get(manifest.name)!.add(name);
        if (!policy.layers[layer]?.includes(target.layer)) errors.push(`Forbidden layer: ${file} -> ${target.layer}`);
      }
    };
    for (const name of Object.keys(manifest.dependencies ?? {})) if (byName.has(name)) dependency(name, folder + '/package.json');
    for (const absolute of walk(resolve(root, folder)).filter(p => /\.(?:[cm]?js|tsx?)$/.test(p))) {
      const file = relative(root, absolute).replaceAll('\\', '/'), text = readFileSync(absolute, 'utf8');
      filesGraph.set(file, new Set());
      const source = parse(text, { sourceType: 'unambiguous', plugins: ['typescript', 'jsx'] });
      const inspect = (specifier: string) => {
        if (specifier.startsWith('node:')) {
          if (policy.browserOnly.includes(layer)) errors.push(`Node API in portable layer: ${file} -> ${specifier}`);
          return;
        }
        if (specifier.startsWith('.')) {
          // Vite's explicit worker URL transform still traverses the actual source dependency.
          if(layer==='web'&&specifier.endsWith('?worker&url'))specifier=specifier.slice(0,-11);
          let target = relative(root, resolve(dirname(absolute), specifier)).replaceAll('\\', '/');
          if (!existsSync(resolve(root, target))) {
            const found = ['.ts', '.tsx', '.js', '.mjs'].map(e => target + e).find(p => existsSync(resolve(root, p)));
            if (!found) { errors.push(`Missing relative import: ${file} -> ${specifier}`); return; }
            target = found;
          }
          if (owner(target) !== unit) errors.push(`Private cross-package import: ${file} -> ${specifier}`);
          filesGraph.get(file)!.add(target); return;
        }
        const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];
        if (/^(https?:|data:|\/)/.test(specifier)) { errors.push(`Nonlocal import: ${file}`); return; }
        // React Router's route declarations are a build-only adapter.
        if (name === '@react-router/dev' && layer === 'web' && json.devDependencies?.[name]) return;
        dependency(name, file);
        const target = byName.get(name);
        if (target) {
          const key = specifier === name ? '.' : '.' + specifier.slice(name.length);
          const entry = target.manifest.exports?.[key];
          if (!entry) errors.push(`Unexported package path: ${file} -> ${specifier}`);
          else filesGraph.get(file)!.add(`${target.folder}/${entry.slice(2)}`);
        }
      };
      const visit = (value: unknown): void => {
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) { value.forEach(visit); return; }
        const node = value as { type?: string; source?: unknown; callee?: { type?: string; name?: string }; arguments?: unknown[]; value?: string; name?: string; start?: number; end?: number };
        const literal = (item: unknown) => (item as { type?: string; value?: string } | null)?.type === 'StringLiteral' ? (item as { value: string }).value : null;
        if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type ?? '')) {
          const spec = literal(node.source); if (spec !== null) inspect(spec);
        }
        if (node.type === 'ImportExpression' || node.type === 'CallExpression' && (node.callee?.type === 'Import' || node.callee?.name === 'require')) {
          const arg = node.type === 'ImportExpression' ? node.source : node.arguments?.[0], spec = literal(arg);
          const range = arg as { start?: number; end?: number } | undefined;
          if (spec !== null) inspect(spec);
          else if (!range || !policy.dynamicImportExpressions[file]?.includes(text.slice(range.start, range.end))) errors.push(`Unreviewed dynamic import: ${file}`);
        }
        Object.values(value).forEach(visit);
      };
      visit(source);
    }
  }
  for (const value of [graph, filesGraph]) { try { cycles(value); } catch (error) { errors.push((error as Error).message); } }
  if (errors.length) throw new Error([...new Set(errors)].join('\n'));
  return { packages: units.length, sourceModules: filesGraph.size, edges: Object.fromEntries([...graph].map(([k, v]) => [k, [...v].sort()])) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(process.argv[2] ?? '.');
  console.log(JSON.stringify(check(root, JSON.parse(readFileSync(resolve(root, 'tools/architecture/policy.json'), 'utf8'))), null, 2));
}
