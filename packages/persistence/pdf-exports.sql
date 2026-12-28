-- AP20: immutable export snapshots; only fenced workers may confirm their bytes.
BEGIN;
CREATE TABLE poc_pdf_exports(id uuid PRIMARY KEY,case_id uuid NOT NULL REFERENCES poc_cases(id),actor text NOT NULL,
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),snapshot jsonb NOT NULL,recipe jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready','failed')),manifest jsonb,failure text,job_id uuid NOT NULL REFERENCES poc_jobs(id),
 CHECK(octet_length(snapshot::text)<=4000000),CHECK(snapshot->>'exportId'=id::text AND snapshot->>'caseId'=case_id::text),
 CHECK(status<>'ready' OR manifest IS NOT NULL));
CREATE INDEX poc_pdf_case ON poc_pdf_exports(case_id,id);
CREATE FUNCTION public.poc_pdf_visible(who text,c uuid,i uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_pdf_exports e JOIN public.poc_access a ON a.case_id=e.case_id AND a.actor=who WHERE e.id=i AND e.case_id=c
 AND (e.snapshot#>>'{source,kind}'<>'archive' OR public.poc_file_allowed(who,c::text,(e.snapshot#>>'{source,id}')::uuid,false)))
$$;
CREATE FUNCTION public.poc_pdf_reserve(who text,r jsonb,s jsonb,p jsonb,f text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c uuid=(r->>'caseId')::uuid;i uuid=(r->>'exportId')::uuid;rev integer;w boolean;j uuid;
BEGIN
 PERFORM set_config('synchronous_commit','on',true);
 SELECT can_write INTO w FROM public.poc_lock_grant(who,c);IF w IS DISTINCT FROM true THEN RAISE EXCEPTION 'Export denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_cases WHERE id=c FOR SHARE;
 IF rev IS DISTINCT FROM (r->>'caseRevision')::integer THEN RAISE EXCEPTION 'Case changed' USING ERRCODE='P0412';END IF;
 IF s->>'actor' IS DISTINCT FROM who OR s->>'caseId' IS DISTINCT FROM c::text OR s->>'exportId' IS DISTINCT FROM i::text OR s->'source' IS DISTINCT FROM r->'source' OR s->'caseRevision' IS DISTINCT FROM r->'caseRevision' OR s->'templateId' IS DISTINCT FROM r->'templateId' THEN RAISE EXCEPTION 'Snapshot invalid' USING ERRCODE='P0422';END IF;
 IF r#>>'{source,kind}'='archive' THEN
  PERFORM 1 FROM public.poc_file_items WHERE scope=c::text AND id=(r#>>'{source,id}')::uuid AND revision=(r#>>'{source,revision}')::integer AND NOT deleted AND public.poc_file_allowed(who,c::text,id,false) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Archive changed' USING ERRCODE='P0412';END IF;
 ELSIF r#>>'{source,kind}'='finance' THEN
  IF NOT EXISTS(SELECT 1 FROM public.poc_finance_snapshots WHERE id=(r#>>'{source,id}')::uuid AND case_id=c) THEN RAISE EXCEPTION 'Finance source missing' USING ERRCODE='P0404';END IF;
 ELSIF r#>>'{source,kind}' NOT IN ('manual','report') THEN RAISE EXCEPTION 'Source invalid' USING ERRCODE='P0422';END IF;
 j=public.poc_enqueue_job('pdf','local','template:'||i::text,jsonb_build_object('exportId',i,'exportKind','template'));
 INSERT INTO public.poc_pdf_exports(id,case_id,actor,fingerprint,snapshot,recipe,job_id) VALUES(i,c,who,f,s,p,j);
END $$;
CREATE FUNCTION public.poc_pdf_finish(j uuid,t uuid,i uuid,m jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM public.poc_jobs WHERE id=j AND lease_token=t AND state='running' AND kind='pdf' AND payload->>'exportKind'='template' AND payload->>'exportId'=i::text AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 IF m->>'sha256' !~ '^[a-f0-9]{64}$' OR m->>'snapshotHash' !~ '^[a-f0-9]{64}$' OR (m->>'bytes')::integer NOT BETWEEN 1 AND 25000000 OR (m->>'pages')::integer NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Manifest invalid';END IF;
 UPDATE public.poc_pdf_exports SET status='ready',manifest=m,failure=NULL WHERE id=i AND job_id=j AND status='pending' AND recipe=m->'recipe';RETURN FOUND;
END $$;
CREATE FUNCTION public.poc_pdf_quarantine(who text,c uuid,i uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE public.poc_pdf_exports SET status='failed',failure='PDF_INTEGRITY' WHERE id=i AND case_id=c AND public.poc_pdf_visible(who,c,i) AND status='ready'
$$;
REVOKE ALL ON FUNCTION public.poc_pdf_visible(text,uuid,uuid),public.poc_pdf_reserve(text,jsonb,jsonb,jsonb,text),public.poc_pdf_finish(uuid,uuid,uuid,jsonb),public.poc_pdf_quarantine(text,uuid,uuid) FROM PUBLIC;
COMMIT;
