BEGIN;
CREATE TABLE IF NOT EXISTS poc_documents (
  case_id uuid NOT NULL REFERENCES poc_cases(id), id uuid NOT NULL,
  head uuid, revision integer NOT NULL DEFAULT 0 CHECK(revision>=0), PRIMARY KEY(case_id,id)
);
CREATE TABLE IF NOT EXISTS poc_document_versions (
  id uuid PRIMARY KEY, case_id uuid NOT NULL, document_id uuid NOT NULL,
  actor text NOT NULL, spec jsonb NOT NULL, fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
  state text NOT NULL DEFAULT 'staged' CHECK(state IN ('staged','available','blocked')),
  manifest jsonb, error_code text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(case_id,document_id) REFERENCES poc_documents(case_id,id),
  CHECK(state<>'available' OR manifest IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS poc_document_alerts (
  version_id uuid PRIMARY KEY REFERENCES poc_document_versions(id), code text NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE OR REPLACE FUNCTION poc_lock_document(v_id uuid) RETURNS SETOF poc_document_versions
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT * FROM public.poc_document_versions WHERE id=v_id FOR UPDATE;
$$;
CREATE OR REPLACE FUNCTION poc_stage_document(v_id uuid, m jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v public.poc_document_versions;
BEGIN
  SELECT * INTO v FROM public.poc_document_versions WHERE id=v_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'missing' USING ERRCODE='P0404'; END IF;
  IF (m->>'schemaVersion'='1' AND m->>'sha256'=v.spec->>'sha256'
    AND (m->>'bytes')::bigint=(v.spec->>'bytes')::bigint
    AND m->>'storageKey'='objects/'||v_id::text||'.blob'
    AND m->>'mediaType' IN ('application/pdf','image/png','image/jpeg','image/gif','text/plain','application/octet-stream')) IS NOT TRUE
    THEN RAISE EXCEPTION 'invalid manifest' USING ERRCODE='P0422'; END IF;
  IF v.state='blocked' THEN RAISE EXCEPTION 'blocked' USING ERRCODE='P0490'; END IF;
  IF v.manifest IS NOT NULL AND v.manifest<>m THEN RAISE EXCEPTION 'immutable manifest' USING ERRCODE='P0490'; END IF;
  IF v.state='staged' THEN UPDATE public.poc_document_versions SET manifest=m WHERE id=v_id; END IF;
END $$;
CREATE OR REPLACE FUNCTION poc_block_document(v_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  UPDATE public.poc_document_versions SET state='blocked',error_code='DOCUMENT_INTEGRITY' WHERE id=v_id AND state IN ('available','blocked');
  IF FOUND THEN INSERT INTO public.poc_document_alerts(version_id,code) VALUES(v_id,'DOCUMENT_INTEGRITY') ON CONFLICT DO NOTHING; END IF;
END $$;
CREATE OR REPLACE FUNCTION poc_apply_document(a text,c uuid,d uuid,v_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v public.poc_document_versions; doc public.poc_documents; permitted boolean;
BEGIN
  SELECT can_write INTO permitted FROM public.poc_lock_grant(a,c);
  IF permitted IS DISTINCT FROM true THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='P0403'; END IF;
  SELECT * INTO v FROM public.poc_document_versions WHERE id=v_id AND case_id=c AND document_id=d AND actor=a FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'missing' USING ERRCODE='P0404'; END IF;
  IF v.state<>'staged' OR v.manifest IS NULL THEN RAISE EXCEPTION 'not ready' USING ERRCODE='P0490'; END IF;
  SELECT * INTO doc FROM public.poc_documents WHERE case_id=c AND id=d FOR UPDATE;
  IF doc.head IS DISTINCT FROM (v.spec->>'baseVersionId')::uuid THEN RAISE EXCEPTION 'conflict' USING ERRCODE='P0412'; END IF;
  IF doc.revision=2147483647 THEN RAISE EXCEPTION 'revision exhausted' USING ERRCODE='P0409'; END IF;
  UPDATE public.poc_documents SET head=v_id,revision=revision+1 WHERE case_id=c AND id=d;
  UPDATE public.poc_document_versions SET state='available' WHERE id=v_id;
  RETURN doc.revision+1;
END $$;
REVOKE ALL ON FUNCTION poc_lock_document(uuid),poc_stage_document(uuid,jsonb),poc_block_document(uuid),poc_apply_document(text,uuid,uuid,uuid) FROM PUBLIC;
COMMIT;
