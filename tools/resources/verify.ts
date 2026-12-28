import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseExpression } from '@babel/parser';
import { gunzipSync } from 'node:zlib';
import { hash } from '../build/files.ts';
export function verifyResources(root: string) {
  const json = (file: string) => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
  const inventory = json('assets/resources/inventory.json') as { files: { path: string; sha256: string; bytes: number }[] };
  const generated = new Map<string, string>();
  const read = (file: string) => {
    if (!/^(assets\/legacy-source|assets\/resources)\/[a-zA-Z0-9_./-]+$/.test(file) || file.split('/').includes('..')) throw new Error('Unsafe extraction path');
    return readFileSync(resolve(root, file));
  };
  for (const file of inventory.files) {
    const bytes = read(file.path);
    if (generated.has(file.path) || bytes.length !== file.bytes || hash(bytes) !== file.sha256) throw new Error(`Resource inventory mismatch: ${file.path}`);
    generated.set(file.path, file.sha256);
  }
  const index = json('assets/resources/index.json');
  const { schemaVersion, version, ...content } = index;
  if (schemaVersion !== 1 || hash(JSON.stringify(content)) !== version) throw new Error('Resource version mismatch');
  const directory = `assets/legacy-source/${index.sourceSnapshot}`, manifest = json(`${directory}/manifest.json`);
  if (manifest.source.sha256 !== index.sourceSnapshot) throw new Error('Source snapshot identity mismatch');
  const shell = read(`${directory}/document.shell.html`), parts: Buffer[] = []; let offset = 0;
  if (hash(shell) !== manifest.shellSha256) throw new Error('Shell changed');
  for (const [order, block] of manifest.blocks.entries()) {
    const position = shell.indexOf(block.marker, offset), bytes = read(`${directory}/${block.file}`);
    if (block.order !== order || position < offset || bytes.length !== block.bytes || hash(bytes) !== block.sha256) throw new Error('Extraction order or bytes changed');
    parts.push(shell.subarray(offset, position), bytes); offset = position + Buffer.byteLength(block.marker);
  }
  parts.push(shell.subarray(offset)); const reconstructed = Buffer.concat(parts);
  if (hash(reconstructed) !== manifest.source.sha256 || reconstructed.length !== manifest.source.bytes) throw new Error('Original HTML reconstruction differs');
  for (const resource of index.resources) {
    const bytes = read(`assets/resources/${resource.file}`), source = resource.source;
    if (bytes.length !== resource.bytes || hash(bytes) !== resource.sha256) throw new Error(`Resource changed: ${resource.id}`);
    if (!index.licenses.some((license: any) => license.file === resource.license.evidence)) throw new Error(`Missing provenance notice: ${resource.id}`);
    if (!source.path.startsWith('assets/legacy-source/')) continue; // Copied OCR files have their original source hash and upstream inventory.
    const original = read(source.path);
    if (hash(original) !== source.sha256) throw new Error('Resource source changed');
    let extracted: Buffer;
    if (source.encoding === 'javascript-literal-base64') {
      const node: any = parseExpression(original.toString('utf8').slice(source.start, source.end));
      const value = node.type === 'StringLiteral' ? node.value : node.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : null;
      if (typeof value !== 'string') throw new Error('Nonliteral resource');
      extracted = Buffer.from(value.slice(source.valueOffset, source.valueOffset + source.valueLength), 'base64');
    } else extracted = source.encoding === 'base64' ? Buffer.from(original.toString(), 'base64') : original.subarray(source.offset, source.offset + source.length);
    if (!bytes.equals(extracted)) throw new Error(`Extracted bytes differ: ${resource.id}`);
  }
  const provenance=json('assets/resources/licenses/upstream-2026-10-09.json'),proven=new Set<string>();
  for(const proof of provenance.resources){
    const resource=index.resources.find((r:any)=>r.id===proof.resourceId);
    if(proven.has(proof.resourceId)||!resource||resource.sha256!==proof.sha256||resource.bytes!==proof.bytes||resource.license.status!=='upstream-bytes-verified'||resource.license.spdx!==proof.license.spdx||proof.license.notices.some((p:string)=>!index.licenses.some((l:any)=>l.file===p)))throw Error('UPSTREAM_PROVENANCE_MISMATCH');
    proven.add(proof.resourceId);
    if(proof.originalModel){const model=gunzipSync(read(`assets/resources/${resource.file}`));if(hash(model)!==proof.originalModel.sha256||model.length!==proof.originalModel.bytes)throw Error('UPSTREAM_MODEL_MISMATCH');}
  }
  return { generated, reconstructed, summary: { originalSha256: manifest.source.sha256, originalBytes: reconstructed.length, scripts: manifest.blocks.filter((b: any) => b.tag === 'script').length, styles: manifest.blocks.filter((b: any) => b.tag === 'style').length, resources: index.resources.length, emptyResources: index.emptyResources.map((r: any) => r.id), inventoryFiles: inventory.files.length, byteIdentical: true, version } };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) console.log(JSON.stringify(verifyResources(resolve('.')).summary, null, 2));
