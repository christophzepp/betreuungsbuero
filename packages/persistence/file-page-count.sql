CREATE TABLE public.poc_file_page_counts(scope text NOT NULL,id uuid NOT NULL,version_id uuid NOT NULL,sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),pages integer NOT NULL CHECK(pages BETWEEN 1 AND 100000),actor text NOT NULL,checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(scope,id,version_id));
CREATE FUNCTION public.poc_file_page_count(who text,c jsonb,pages_value integer,source_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s text=c->>'scope';rid uuid;mid uuid;vid uuid;rev integer;head uuid;spec jsonb;v jsonb;old_count jsonb;fp text;prior public.poc_file_receipts%ROWTYPE;r jsonb;command jsonb;
BEGIN
 IF jsonb_typeof(c) IS DISTINCT FROM 'object' OR NOT c ?& ARRAY['scope','id','versionId','mutationId','expectedRevision'] OR (SELECT count(*) FROM jsonb_object_keys(c))<>5 OR s IS NULL OR (s<>'office' AND s!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$') OR jsonb_typeof(c->'expectedRevision') IS DISTINCT FROM 'number' OR (c->>'expectedRevision')!~'^[1-9][0-9]{0,9}$' OR (c->>'expectedRevision')::bigint>=2147483647 OR pages_value IS NULL OR pages_value NOT BETWEEN 1 AND 100000 OR source_hash IS NULL OR source_hash!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid page count' USING ERRCODE='P0422';END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['id','versionId','mutationId']) k WHERE coalesce(c->>k,'')!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$') THEN RAISE EXCEPTION 'Invalid count identity' USING ERRCODE='P0422';END IF;
 rid=(c->>'id')::uuid;mid=(c->>'mutationId')::uuid;vid=(c->>'versionId')::uuid;fp=encode(sha256(convert_to(c::text,'UTF8')),'hex');
 SELECT revision INTO rev FROM public.poc_file_state WHERE id FOR UPDATE;
 IF NOT public.poc_file_allowed(who,s,rid,true) THEN RAISE EXCEPTION 'File denied' USING ERRCODE='P0403';END IF;
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Grant changed' USING ERRCODE='P0403';END IF;
 IF s<>'office' THEN PERFORM public.poc_lock_grant(who,s::uuid);END IF;
 SELECT * INTO prior FROM public.poc_file_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Count identity reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'File revision changed' USING ERRCODE='P0412';END IF;
 IF s='office' THEN SELECT h.version_id,u.spec INTO head,spec FROM public.poc_file_office_heads h JOIN public.poc_file_uploads u ON u.version_id=h.version_id AND u.id=h.id AND u.scope='office' AND u.state='available' WHERE h.id=rid;
 ELSE SELECT d.head,u.spec INTO head,spec FROM public.poc_documents d JOIN public.poc_document_versions u ON u.id=d.head AND u.case_id=d.case_id AND u.document_id=d.id AND u.state='available' WHERE d.case_id::text=s AND d.id=rid FOR SHARE OF d;END IF;
 IF head IS NULL OR head<>vid OR spec->>'sha256' IS DISTINCT FROM source_hash THEN RAISE EXCEPTION 'Count version changed' USING ERRCODE='P0412';END IF;
 SELECT value INTO v FROM public.poc_file_items WHERE scope=s AND id=rid AND NOT deleted AND value->>'kind'<>'folder';
 IF v IS NULL THEN IF s='office' OR EXISTS(SELECT 1 FROM public.poc_file_items WHERE scope=s AND id=rid) THEN RAISE EXCEPTION 'File unavailable' USING ERRCODE='P0404';END IF;v=jsonb_build_object('kind','file','name',spec->>'filename','parentId','','description','','tags','[]'::jsonb,'html','','archive','{}'::jsonb,'visibility','office');END IF;
 SELECT to_jsonb(p) INTO old_count FROM public.poc_file_page_counts p WHERE scope=s AND id=rid AND version_id=vid;
 IF old_count IS NOT NULL AND (old_count->>'pages'<>pages_value::text OR old_count->>'sha256'<>source_hash) THEN RAISE EXCEPTION 'Inconsistent immutable page count' USING ERRCODE='P0480';END IF;
 command=jsonb_build_object('scope',s,'id',rid,'mutationId',mid,'expectedRevision',rev,'action','save','value',v);r=public.poc_file_change(who,command);
 INSERT INTO public.poc_file_page_counts(scope,id,version_id,sha256,pages,actor) VALUES(s,rid,vid,source_hash,pages_value,who) ON CONFLICT DO NOTHING;
 r=r||jsonb_build_object('result',jsonb_build_object('versionId',vid,'sha256',source_hash,'pages',pages_value));UPDATE public.poc_file_receipts SET fingerprint=fp,receipt=r WHERE actor=who AND mutation_id=mid;
 UPDATE public.poc_file_history SET action='pageCount',before_value=before_value||jsonb_build_object('pageCount',old_count),after_value=c||jsonb_build_object('result',r->'result') WHERE revision=(r->>'revision')::integer;RETURN r;
END $$;
REVOKE ALL ON public.poc_file_page_counts FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_file_page_count(text,jsonb,integer,text) FROM PUBLIC;
