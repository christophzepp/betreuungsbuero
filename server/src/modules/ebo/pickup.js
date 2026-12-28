'use strict';

// Interner, ausschließlich explizit gestarteter Abruf. Kein Timer, kein
// Standardprovider, keine Schlüssel und kein Zugriff auf die Anwendungsdatenbank.
const {randomUUID} = require('node:crypto');
const {hash,safeId,InputError} = require('./exchange');
const {pollDue} = require('./safe-directory');

const failure = 'Der Abruf konnte nicht sicher abgeschlossen werden.';
function requireValid(value) {
  if (!value) throw new InputError(failure,409);
}
function opaque(value) {
  requireValid(typeof value === 'string' && value.length && value.length <= 1024 && !/[\p{C}\s]/u.test(value));
  return value;
}
function identity(value) {
  requireValid(typeof value === 'string' && value.length && safeId(value) === value);
  return value.toLowerCase();
}
function fingerprint(value) {
  requireValid(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value));
  return value;
}

// Nur eindeutig gebundene Metadaten übernehmen. Empfänger und Leser wie auch
// Autor und Sender können verschiedene, vom Transport ausgewiesene Rollen sein.
function metadata(entry,mailbox) {
  requireValid(identity(entry.recipientId) === mailbox && Number.isSafeInteger(entry.size) && entry.size > 0);
  return Object.freeze({mailbox,id:opaque(entry.id),recipientId:entry.recipientId,
    readerId:opaque(entry.readerId),authorId:opaque(entry.authorId),senderId:opaque(entry.senderId),
    size:entry.size,sha256:fingerprint(entry.sha256)});
}
function sameMeta(meta,entry) {
  requireValid(Object.keys(meta).every(k=>entry[k] === meta[k]));
}
function verifyBytes(value,sha256) {
  requireValid(Buffer.isBuffer(value) && value.length && hash(value) === fingerprint(sha256));
}
function verifyOriginal(meta,bytes) {
  verifyBytes(bytes,meta.sha256);
  requireValid(bytes.length === meta.size);
}
function digest(meta,row) {
  verifyOriginal(meta,row.original);
  verifyBytes(row.payload,row.payloadHash);
  verifyBytes(row.evidence,row.evidenceHash);
  return hash(JSON.stringify([meta,row.payloadHash,row.evidenceHash]));
}

function verifiedRow(row,mailbox,id,expectedDigest) {
  const meta = metadata(row,mailbox);
  requireValid(row.mailbox === mailbox && row.id === id && typeof row.acknowledged === 'boolean' &&
    digest(meta,row) === row.digest && row.digest === expectedDigest);
  return meta;
}

function createPickup({storage,provider,authorize,now=Date.now}) {
  requireValid(typeof now === 'function' && typeof authorize === 'function' &&
    ['readLease','compareLease','pending','get','save','confirm'].every(k=>typeof storage?.[k] === 'function') &&
    ['list','download','decrypt','acknowledge'].every(k=>typeof provider?.[k] === 'function'));

  async function run({actor,mailbox:requested}) {
    const mailbox = identity(requested);
    requireValid(actor != null);
    async function permit(permission,meta) {
      if (await authorize({actor,mailbox,permission,meta}) !== true) {
        throw new InputError('Keine Berechtigung für diesen Postfachabruf.',403);
      }
    }
    await permit('receive');
    const previous = await storage.readLease(mailbox);
    const at = now();
    requireValid(Number.isSafeInteger(at) && at >= 0);
    if (previous !== null) {
      requireValid(typeof previous?.token === 'string' && previous.token &&
        Number.isSafeInteger(previous.at) && previous.at >= 0);
      if (!pollDue(previous.at,at)) return {state:'waiting'};
    }
    // Atomar im gemeinsamen Speicher, auch bei Neustart oder parallelen
    // Arbeitern. Die reservierte Sperrzeit gilt auch nach Fehlern.
    const token = randomUUID();
    const claimed = await storage.compareLease(mailbox,previous?.token ?? null,Object.freeze({token,at}));
    if (claimed === false) return {state:'waiting'};
    requireValid(claimed === true);
    async function guard(permission,meta) {
      await permit('receive',meta);
      if (permission) await permit(permission,meta);
      const lease = await storage.readLease(mailbox);
      const time = now();
      requireValid(lease?.token === token && lease.at === at && Number.isSafeInteger(time) &&
        time >= at && !pollDue(at,time));
    }

    const result = {state:'complete',stored:0,duplicates:0,acknowledged:0};
    await guard();
    const list = await provider.list(mailbox);
    requireValid(list?.complete === true && list.mailbox === mailbox && Array.isArray(list.items));
    const work = new Map();
    for (const item of list.items) {
      const meta = metadata(item,mailbox);
      requireValid(!work.has(meta.id));
      work.set(meta.id,{meta});
    }
    // Verlorene Bestätigungsantworten sind auch dann auflösbar, wenn die
    // Gegenstelle die Zustellung bereits aus ihrer Liste entfernt hat.
    await guard();
    const pending = await storage.pending(mailbox);
    requireValid(Array.isArray(pending));
    for (const item of pending) {
      const id = opaque(item.id);
      const existing = work.get(id);
      requireValid(!existing?.expected);
      work.set(id,{...existing,expected:fingerprint(item.digest)});
    }

    for (const [id,{meta,expected}] of work) {
      await guard(null,meta);
      let row = await storage.get(mailbox,id);
      let expectedDigest;
      if (row === null) {
        requireValid(meta && !expected);
        await guard('decrypt',meta);
        const raw = await provider.download(meta);
        verifyOriginal(meta,raw);
        const original = Buffer.from(raw);
        await guard('decrypt',meta);
        const opened = await provider.decrypt(meta,Buffer.from(original));
        requireValid(opened?.verified === true && opened.complete === true);
        sameMeta(meta,opened);
        verifyBytes(opened.payload,opened.payloadHash);
        verifyBytes(opened.evidence,opened.evidenceHash);
        const record = {...meta,original,payload:Buffer.from(opened.payload),payloadHash:opened.payloadHash,
          evidence:Buffer.from(opened.evidence),evidenceHash:opened.evidenceHash,acknowledged:false};
        expectedDigest = digest(meta,record);
        record.digest = expectedDigest;
        await guard('decrypt',meta);
        requireValid(await storage.save(record,token) === true);
        result.stored++;
        row = await storage.get(mailbox,id);
        requireValid(row?.acknowledged === false);
      } else {
        requireValid(expected ? row.acknowledged === false : row.acknowledged === true);
        expectedDigest = expected ?? row.digest;
        result.duplicates++;
      }
      const persisted = verifiedRow(row,mailbox,id,expectedDigest);
      if (meta) sameMeta(meta,persisted);
      if (row.acknowledged) continue;
      await guard('acknowledge',persisted);
      const receipt = Object.freeze({mailbox,id,sha256:persisted.sha256,key:expectedDigest});
      const response = await provider.acknowledge(receipt);
      requireValid(response?.confirmed === true);
      sameMeta(receipt,response);
      await guard('acknowledge',persisted);
      requireValid(await storage.confirm(receipt,token) === true);
      const confirmed = await storage.get(mailbox,id);
      verifiedRow(confirmed,mailbox,id,expectedDigest);
      requireValid(confirmed.acknowledged === true);
      result.acknowledged++;
    }
    await guard();
    return result;
  }

  return Object.freeze({async poll(request) {
    try { return await run(request); }
    catch (error) {
      // Keine Daten, fremden Ausnahmen oder Gegenstellenmeldungen weiterreichen.
      if (error instanceof InputError && error.status === 403) {
        throw new InputError('Keine Berechtigung für diesen Postfachabruf.',403);
      }
      throw new InputError(failure,503);
    }
  }});
}

module.exports = {createPickup};
