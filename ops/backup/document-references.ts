import type { PoolClient } from 'pg';
import { uuidPattern } from '@betreuungsbuero/contracts/values';
import { documentLimit } from '@betreuungsbuero/contracts/documents';
import { verifyDocumentLinks } from './document-links.ts';

type Reference = { bytes: number; sha256: string; required: boolean; staged: boolean };
const invalid = () => Error('BACKUP_REFERENCE_INVALID');

// Cases and communication use one physical object namespace. Office versions have
// their own namespace. A projection in the file explorer is not a second copy.
export async function documentReferences(db: PoolClient) {
  const objects = new Map<string, Reference>();
  const predecessors = new Map<string,string|null>();
  const counts = { caseVersions: 0, officeVersions: 0, caseUploads: 0, attachments: 0, staged: 0 };
  const rows = await db.query(`
    SELECT 'case' kind, id, state, spec->'bytes' bytes, spec->>'sha256' sha256, manifest, spec->>'baseVersionId' predecessor
      FROM public.poc_document_versions
    UNION ALL SELECT CASE WHEN scope='office' THEN 'office' ELSE 'projection' END,
      version_id, state, spec->'bytes', spec->>'sha256', manifest, spec->>'baseVersionId' FROM public.poc_file_uploads
    UNION ALL SELECT 'communication', id, 'available', to_jsonb(bytes), sha256, NULL, NULL
      FROM public.poc_comm_attachments`);
  for (const {kind,id,state,bytes,sha256,manifest,predecessor} of rows.rows) {
    if (state === 'blocked') throw Error('BACKUP_BLOCKED_DOCUMENT');
    if (!uuidPattern.test(id) || !['available','staged'].includes(state) ||
        !Number.isSafeInteger(bytes) || bytes < 1 || bytes > documentLimit ||
        typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) throw invalid();
    const key = 'objects/' + id + '.blob';
    if (manifest !== null) {
      if (manifest.schemaVersion !== 1 || manifest.bytes !== bytes || manifest.sha256 !== sha256 ||
          manifest.storageKey !== key) throw invalid();
    } else if (state === 'available' && kind !== 'communication') throw invalid();
    if (kind === 'case') counts.caseVersions++;
    else if (kind === 'office') counts.officeVersions++;
    else if (kind === 'projection') counts.caseUploads++;
    else counts.attachments++;
    if (state==='available' && (kind==='case' || kind==='office')) predecessors.set(kind+id,predecessor);
    const path = kind === 'office' ? 'office/' + key : key;
    const known = objects.get(path);
    if (known && (known.bytes !== bytes || known.sha256 !== sha256)) throw Error('BACKUP_REFERENCE_CONFLICT');
    const staged = state === 'staged' || !!known?.staged;
    if (staged && !known?.staged) counts.staged++;
    objects.set(path, { bytes, sha256, required: manifest !== null || state === 'available' || !!known?.required, staged });
  }
  await verifyDocumentLinks(db);
  // Every committed version must be reachable exactly once. A cycle,
  // disconnected chain or lost head must never appear as an orphan.
  const heads = await db.query(`SELECT 'case' kind, head FROM public.poc_documents WHERE head IS NOT NULL
    UNION ALL SELECT 'office', version_id FROM public.poc_file_office_heads`);
  for (const {kind,head} of heads.rows) {
    let id: string|null = head;
    while (id!==null) {
      const prior = predecessors.get(kind+id);
      if (prior===undefined) throw Error('BACKUP_VERSION_CHAIN_INVALID');
      predecessors.delete(kind+id);
      id=prior;
    }
  }
  if (predecessors.size) throw Error('BACKUP_VERSION_CHAIN_INVALID');
  return {objects, counts};
}
