import { parseEnvelope } from './vault-crypto.ts';
import { OfflineError, type Envelope } from './vault-model.ts';
export const draftDatabase = 'server-first-form-drafts-v1';
async function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(draftDatabase, 1); let rejected = false;
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onerror = () => reject(request.error);
    request.onblocked = () => { rejected = true; reject(new Error('Entwurfsspeicher ist blockiert.')); };
    request.onsuccess = () => { if (rejected) { request.result.close(); return; } request.result.onversionchange = () => request.result.close(); resolve(request.result); };
  });
}
export async function draftSlot(parts: unknown[]) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)));
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join('');
}
export async function readDraft(slot: string): Promise<Envelope | null> {
  const db = await connect();
  try { return await new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', 'readonly'), get = tx.objectStore('drafts').get(slot);
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => { try { resolve(get.result ? parseEnvelope(get.result) : null); } catch (e) { reject(e); } };
  }); } finally { db.close(); }
}
export async function writeDraft(slot: string, next: Envelope, expected: Envelope | null) {
  parseEnvelope(next); const db = await connect();
  try { await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite', { durability: 'strict' }), store = tx.objectStore('drafts'); let failure: unknown;
    tx.oncomplete = () => resolve(); tx.onabort = () => reject(failure ?? tx.error);
    const get = store.get(slot); get.onsuccess = () => {
      try {
        if (JSON.stringify(get.result ?? null) !== JSON.stringify(expected)) throw new OfflineError('LOCAL_CONFLICT', 'Ein anderer Tab hat die lokale Kopie geändert. Ihr Entwurf bleibt hier; bitte als Rettungsdatei sichern.');
        store.put(next, slot);
      } catch (e) { failure = e; tx.abort(); }
    };
  }); } finally { db.close(); }
}
