import type { PoolClient } from 'pg';

// The original version remains authoritative after a new upload or a move to trash.
// Check historical references against that version, never against today's head.
export async function verifyDocumentLinks(db: PoolClient) {
  const optional = async (name: string) => (await db.query('SELECT to_regclass($1) IS NOT NULL present', ['public.'+name])).rows[0].present;
  const versionLinks = [
    `SELECT case_id::text scope, id file, head version, NULL::text hash FROM public.poc_documents WHERE head IS NOT NULL`,
    `SELECT 'office', id, version_id, NULL FROM public.poc_file_office_heads`,
    `SELECT scope, file_id, version_id, sha256 FROM public.poc_file_proposals`,
    `SELECT scope, file_id, version_id, NULL FROM public.poc_file_annotations`,
    `SELECT scope, file, (spec->>'baseVersionId')::uuid, NULL FROM versions WHERE spec->>'baseVersionId' IS NOT NULL`
  ];
  if (await optional('poc_file_page_counts')) versionLinks.push(
    'SELECT scope, id, version_id, sha256 FROM public.poc_file_page_counts');
  if (await optional('poc_file_exports')) versionLinks.push(
    `SELECT scope, file_id, version_id, CASE
       WHEN snapshot->>'scope'=scope AND snapshot->>'fileId'=file_id::text AND snapshot->>'versionId'=version_id::text
         AND recipe->>'template'=snapshot->>'sourceHash' THEN snapshot->>'sourceHash' ELSE 'invalid' END
     FROM public.poc_file_exports`);
  if (await optional('poc_file_annotation_imports')) versionLinks.push(
    `SELECT e->>'scope', (e->>'fileId')::uuid, (e->>'versionId')::uuid, e->>'sha256'
     FROM public.poc_file_annotation_imports i CROSS JOIN LATERAL jsonb_array_elements(i.plan->'entries') e`);
  const broken = await db.query(`
    WITH versions AS (
      SELECT case_id::text scope, document_id file, id version, spec
        FROM public.poc_document_versions WHERE state='available'
      UNION ALL SELECT 'office', id, version_id, spec FROM public.poc_file_uploads
        WHERE scope='office' AND state='available'
    ), links AS (${versionLinks.join(' UNION ALL ')}),
    history AS (
      SELECT scope,id,actor,revision,after_value c FROM public.poc_file_history WHERE action='chatLink'
    )
    SELECT 1 FROM links l LEFT JOIN versions v USING (scope,file,version)
     WHERE v.version IS NULL OR (l.hash IS NOT NULL AND l.hash IS DISTINCT FROM v.spec->>'sha256')
    UNION ALL SELECT 1 FROM public.poc_file_uploads f LEFT JOIN public.poc_document_versions v ON v.id=f.version_id
     WHERE f.scope<>'office' AND (
       (v.id IS NULL AND (f.state='available' OR f.manifest IS NOT NULL))
       OR (v.id IS NOT NULL AND (v.case_id::text<>f.scope OR v.document_id<>f.id OR v.spec<>f.spec
          OR (f.state='available' AND v.state<>'available') OR (f.manifest IS NOT NULL AND f.manifest IS DISTINCT FROM v.manifest))))
    UNION ALL SELECT 1 FROM history h
      LEFT JOIN versions v ON v.scope=h.scope AND v.file=h.id AND v.version=(h.c->>'versionId')::uuid
      LEFT JOIN public.poc_comm_attachments a ON a.id=(h.c->>'attachmentId')::uuid
      LEFT JOIN public.poc_file_receipts r ON r.actor=h.actor AND r.mutation_id=(h.c->>'mutationId')::uuid
      LEFT JOIN public.poc_comm_receipts u ON u.actor=h.actor AND u.mutation_id=(h.c->>'communicationMutationId')::uuid
     WHERE v.version IS NULL OR a.id IS NULL OR a.parent_id::text IS DISTINCT FROM h.c->>'threadId'
       OR a.sha256 IS DISTINCT FROM v.spec->>'sha256' OR a.bytes::text IS DISTINCT FROM v.spec->>'bytes'
       OR u.receipt->>'id' IS DISTINCT FROM a.parent_id::text
       OR r.receipt->>'revision' IS DISTINCT FROM h.revision::text
       OR r.receipt->>'scope' IS DISTINCT FROM h.scope OR r.receipt->>'id' IS DISTINCT FROM h.id::text
       OR r.receipt#>>'{result,attachmentId}' IS DISTINCT FROM a.id::text
       OR r.receipt#>>'{result,versionId}' IS DISTINCT FROM v.version::text
       OR r.receipt#>>'{result,threadId}' IS DISTINCT FROM a.parent_id::text
    UNION ALL SELECT 1 FROM public.poc_comm_document_sources s
      LEFT JOIN public.poc_document_versions v ON v.id=s.version_id
      LEFT JOIN public.poc_comm_attachments a ON a.id=s.attachment_id
     WHERE v.state IS DISTINCT FROM 'available' OR a.parent_id IS DISTINCT FROM s.source_id
       OR a.sha256 IS DISTINCT FROM v.spec->>'sha256' OR a.bytes::text IS DISTINCT FROM v.spec->>'bytes'
    UNION ALL SELECT 1 FROM public.poc_comm_history h
      LEFT JOIN public.poc_comm_document_sources s ON s.version_id=(h.after_value->>'versionId')::uuid
      LEFT JOIN public.poc_document_versions v ON v.id=s.version_id
     WHERE h.action='copy-document' AND (s.source_id IS DISTINCT FROM h.id
       OR s.attachment_id::text IS DISTINCT FROM h.after_value->>'attachmentId'
       OR v.case_id::text IS DISTINCT FROM h.after_value->>'caseId'
       OR v.document_id::text IS DISTINCT FROM h.after_value->>'documentId')
    UNION ALL SELECT 1 FROM public.poc_comm_items m
      CROSS JOIN LATERAL jsonb_array_elements(m.value#>'{data,aiAttachments}') link
      LEFT JOIN public.poc_comm_attachments a ON a.id=(link->>'id')::uuid
     WHERE a.id IS NULL OR a.parent_id::text IS DISTINCT FROM m.value#>>'{data,threadId}'
       OR a.sha256 IS DISTINCT FROM link->>'sha256'
    UNION ALL SELECT 1 FROM public.poc_file_imports i CROSS JOIN LATERAL jsonb_array_elements(i.plan->'versions') link
      LEFT JOIN public.poc_file_uploads u ON u.version_id=(link->>'id')::uuid
     WHERE u.state IS DISTINCT FROM 'available' OR u.scope IS DISTINCT FROM link->>'scope'
       OR u.id::text IS DISTINCT FROM link->>'fileId' OR u.spec IS DISTINCT FROM link->'spec'
    UNION ALL SELECT 1 FROM public.poc_comm_imports i CROSS JOIN LATERAL jsonb_array_elements(i.plan->'attachments') link
      LEFT JOIN public.poc_comm_attachments a ON a.id=(link->>'id')::uuid
     WHERE a.id IS NULL OR a.parent_id::text IS DISTINCT FROM link->>'parentId'
       OR a.sha256 IS DISTINCT FROM link->>'sha256' OR a.bytes::text IS DISTINCT FROM link->>'bytes'
    LIMIT 1`);
  if (broken.rowCount) throw Error('BACKUP_DOCUMENT_LINK_INVALID');
  await verifyCaseLinks(db);
}

async function verifyCaseLinks(db: PoolClient) {
  const broken = await db.query(`
    WITH schedule AS (
      SELECT value, exceptions FROM public.poc_schedule_items
      UNION ALL SELECT doc->'value', doc->'exceptions' FROM public.poc_schedule_history
        CROSS JOIN LATERAL (VALUES (before_value),(after_value)) h(doc) WHERE doc ? 'value'
    ), events AS (
      SELECT value FROM schedule
      UNION ALL SELECT e.value FROM schedule s CROSS JOIN LATERAL jsonb_each(s.exceptions) e
    ), finance AS (
      SELECT id case_id, data FROM public.poc_cases
      UNION ALL SELECT case_id, data FROM public.poc_finance_snapshots
    ), receipts AS (
      SELECT case_id, item FROM finance CROSS JOIN LATERAL (
        VALUES ('$.handkasse[*]'), ('$.bankPeriod.accounts[*].transactions[*]'), ('$.assets.begin[*]'), ('$.assets.end[*]'), ('$.assets.debtsBegin[*]'),
               ('$.assets.debtsEnd[*]'), ('$.schuldenregulierung[*]'), ('$.schuldenregulierung[*].payments[*]')
      ) paths(path) CROSS JOIN LATERAL jsonb_path_query(data, path::jsonpath) item
      UNION ALL SELECT case_id, item FROM public.poc_finance_history
        CROSS JOIN LATERAL (VALUES (before_record),(after_record)) h(item)
    ), links AS (
      SELECT case_id::text scope, version_id::text version FROM public.poc_care_attachments
      UNION ALL SELECT case_id::text, version_id::text FROM public.poc_care_attachment_history
      UNION ALL SELECT e.value->>'caseId', v.id FROM events e CROSS JOIN LATERAL jsonb_array_elements_text(e.value->'attachments') v(id)
      UNION ALL SELECT case_id::text, lower(item->>'receiptVersion') FROM receipts WHERE item->>'receiptVersion' <> ''
    )
    SELECT 1 FROM links l LEFT JOIN public.poc_document_versions d ON d.id=l.version::uuid
      WHERE d.state IS DISTINCT FROM 'available' OR d.case_id::text IS DISTINCT FROM l.scope LIMIT 1`);
  if (broken.rowCount) throw Error('BACKUP_CASE_DOCUMENT_LINK_INVALID');
}
