import { readFile, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
export type Resource = { id: string; kind: string; label: string; mime: string; sha256: string; bytes: number; file: string; url: string };
export class ResourceUnavailable extends Error {
  constructor(readonly status: 404 | 503) { super(status === 404 ? 'Diese Ressource ist nicht vorhanden.' : 'Die Ressource konnte nicht vollständig geladen werden. Bitte erneut versuchen oder die Büroverwaltung informieren.'); }
}
const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
export function resourceStore(directory = fileURLToPath(new URL('../../assets/resources', import.meta.url))) {
  let catalogPromise: Promise<{ version: string; resources: Resource[] }> | undefined;
  async function catalog() {
    return catalogPromise ??= (async () => {
      try {
        const index = JSON.parse(await readFile(resolve(directory, 'index.json'), 'utf8'));
        const { schemaVersion, version, ...content } = index;
        if (schemaVersion !== 1 || !/^[a-f0-9]{64}$/.test(version) || digest(JSON.stringify(content)) !== version || !Array.isArray(content.resources)) throw new Error('Invalid resource index');
        const ids = new Set<string>();
        for (const item of content.resources) {
          if (typeof item.id !== 'string' || ids.has(item.id) || typeof item.label !== 'string' || typeof item.kind !== 'string' || typeof item.mime !== 'string' || /[\r\n]/.test(item.mime) || !/^[a-f0-9]{64}$/.test(item.sha256) || !Number.isSafeInteger(item.bytes) || item.bytes < 1 || item.bytes > 32_000_000 || !/^objects\/[a-f0-9]{64}\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(item.file) || item.file.split('/').some((p: string) => p === '..') || item.url !== '/resources/' + item.file.slice(8)) throw new Error('Invalid resource entry');
          ids.add(item.id);
        }
        return { version, resources: content.resources as Resource[] };
      } catch { catalogPromise = undefined; throw new ResourceUnavailable(503); }
    })();
  }
  return {
    catalog,
    async read(url: string) {
      const item = (await catalog()).resources.find(resource => resource.url === url);
      if (!item) throw new ResourceUnavailable(404);
      try {
        const base = await realpath(directory), file = await realpath(resolve(base, item.file));
        if (!file.startsWith(base + sep)) throw new Error('Resource escaped its directory');
        const bytes = await readFile(file);
        if (bytes.length !== item.bytes || digest(bytes) !== item.sha256) throw new Error('Incomplete resource');
        return { item, bytes };
      } catch { throw new ResourceUnavailable(503); }
    },
  };
}
export const resources = resourceStore();
