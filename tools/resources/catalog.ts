import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { hash } from '../build/files.ts';
import { walk } from '../architecture/check.ts';
const directory = resolve('assets/resources');
const extraction = JSON.parse(readFileSync(`${directory}/extraction.json`, 'utf8'));
const metadata = JSON.parse(readFileSync('tools/resources/metadata.json', 'utf8'));
const resources = [...extraction.resources, ...JSON.parse(readFileSync(`${directory}/literals.json`, 'utf8'))];
for (const item of resources) if (metadata[item.id]) { item.label = metadata[item.id].label; item.labelProvenance = metadata[item.id].evidence; }
// Later verified provenance supplements the untouched historical extraction and its immutable manifests.
const evidence='licenses/upstream-2026-10-09.json';
for(const proof of JSON.parse(readFileSync(`${directory}/${evidence}`,'utf8')).resources){
 const item=resources.find(r=>r.id===proof.resourceId);
 if(!item||item.sha256!==proof.sha256||item.bytes!==proof.bytes||proof.license.notices.some((p:string)=>!/^licenses\/[\w.-]+$/.test(p)||!existsSync(`${directory}/${p}`)))throw Error('UPSTREAM_PROVENANCE_MISMATCH');
 item.license={status:'upstream-bytes-verified',spdx:proof.license.spdx,evidence,notices:proof.license.notices};
}
const licenses = walk(`${directory}/licenses`).map(file => ({ file: relative(directory, file), sha256: hash(readFileSync(file)), bytes: readFileSync(file).length }));
const content = { sourceSnapshot: extraction.sourceSnapshot, resources, emptyResources: extraction.emptyResources, licenses };
const index = { schemaVersion: 1, version: hash(JSON.stringify(content)), ...content };
const serialized = JSON.stringify(index, null, 2) + '\n';
mkdirSync(`${directory}/manifests`, { recursive: true });
const versioned = `${directory}/manifests/${index.version}.json`;
if (existsSync(versioned) && readFileSync(versioned, 'utf8') !== serialized) throw new Error('Versioned manifest must not be overwritten');
writeFileSync(versioned, serialized);
writeFileSync(`${directory}/index.json`, serialized);
const files = [...walk(resolve('assets/legacy-source')), ...walk(directory)].filter(file => file !== `${directory}/inventory.json`).map(file => ({ path: relative(process.cwd(), file), sha256: hash(readFileSync(file)), bytes: readFileSync(file).length }));
writeFileSync(`${directory}/inventory.json`, JSON.stringify({ schemaVersion: 1, files }, null, 2) + '\n');
console.log(`Catalog ${index.version}: ${resources.length} resources, ${files.length} extracted/evidence files.`);
