import { parseEnvelope } from './crypto.ts';
import { OfflineError } from './model.ts';
import type { Envelope } from './model.ts';
export const databaseName = 'server-first-poc-offline-v1';
const slot = 'active';
async function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('vaults');
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new OfflineError('STORAGE_BLOCKED', 'Ein anderer Tab blockiert den lokalen Speicher.')); };
    request.onsuccess = () => {
      if (blocked) { request.result.close(); return; }
      request.result.onversionchange = () => request.result.close(); resolve(request.result);
    };
  });
}
export async function readVault(): Promise<Envelope | null> {
  const db = await connect();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('vaults', 'readonly'), request = tx.objectStore('vaults').get(slot);
      tx.onabort = () => reject(tx.error); tx.onerror = () => reject(tx.error);
      tx.oncomplete = () => { try { resolve(request.result ? parseEnvelope(request.result) : null); } catch (error) { reject(error); } };
    });
  } finally { db.close(); }
}
export async function commitVault(next: Envelope, expected: Envelope | null, archivePrevious = false): Promise<void> {
  parseEnvelope(next);
  const db = await connect();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('vaults', 'readwrite', { durability: 'strict' }), store = tx.objectStore('vaults');
      let conflict = false;
      let failure: unknown;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(conflict ? new OfflineError('LOCAL_CONFLICT', 'Die lokale Kopie wurde in einem anderen Tab geändert. Ihr ungesicherter Text bleibt erhalten; bitte die Kopie neu öffnen oder einen Rettungsexport erstellen.') : failure ?? tx.error ?? new Error('Lokale Transaktion abgebrochen.'));
      const request = store.get(slot);
      request.onsuccess = () => {
        try {
          const current = request.result as Envelope | undefined;
          const matches = expected ? JSON.stringify(current) === JSON.stringify(expected) : current === undefined;
          if (!matches) { conflict = true; tx.abort(); return; }
          if (archivePrevious) {
            if (!current) throw new Error('Keine Ausgangskopie zum Bewahren.');
            const count = store.count();
            count.onsuccess = () => {
              try {
                if (count.result >= 21) throw new OfflineError('ARCHIVE_FULL', '20 Ausgangskopien sind aufbewahrt. Es wird nichts gelöscht oder ersetzt; bitte einen gesonderten Prüfimport verwenden.');
                store.add(current, `return:${current.vaultId}:${current.generation}:${current.iv}`);
                store.put(next, slot);
              } catch (error) { failure = error; tx.abort(); }
            };
          } else store.put(next, slot);
        } catch (error) { failure = error; tx.abort(); }
      };
    });
  } finally { db.close(); }
}
