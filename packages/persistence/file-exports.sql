CREATE TABLE public.poc_file_exports(id uuid PRIMARY KEY,scope text NOT NULL,file_id uuid NOT NULL,version_id uuid NOT NULL,actor text NOT NULL,request jsonb NOT NULL,snapshot jsonb NOT NULL,recipe jsonb NOT NULL,job_id uuid NOT NULL REFERENCES public.poc_jobs(id),status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready','failed')),manifest jsonb,failure text,CHECK(octet_length(snapshot::text)<=2000000),CHECK(status<>'ready' OR manifest IS NOT NULL));
CREATE INDEX poc_file_exports_source ON public.poc_file_exports(scope,file_id,id);
CREATE FUNCTION public.poc_file_export_reserve(who text,r jsonb,p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s text=r->>'scope';i uuid=(r->>'fileId')::uuid;v uuid=(r->>'versionId')::uuid;e uuid=(r->>'exportId')::uuid;rev integer;prior public.poc_file_exports;spec jsonb;marks jsonb;snapshot jsonb;j uuid;k text;mark_count bigint;mark_bytes bigint;
BEGIN
 PERFORM set_config('synchronous_commit','on',true);
 SELECT revision INTO rev FROM public.poc_file_state WHERE id FOR UPDATE;
 IF who IS NULL OR NOT public.poc_file_allowed(who,s,i,true) THEN RAISE EXCEPTION 'Export denied' USING ERRCODE='P0403';END IF;
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Grant changed' USING ERRCODE='P0403';END IF;
 IF s<>'office' THEN PERFORM public.poc_lock_grant(who,s::uuid);END IF;
 SELECT * INTO prior FROM public.poc_file_exports WHERE id=e;
 IF FOUND THEN IF prior.actor IS DISTINCT FROM who OR prior.request IS DISTINCT FROM r THEN RAISE EXCEPTION 'Export key reused' USING ERRCODE='P0480';END IF;RETURN e;END IF;
 IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR NOT r ?& ARRAY['scope','fileId','versionId','exportId','expectedRevision'] OR (SELECT count(*) FROM jsonb_object_keys(r))<>5 OR e IS NULL OR i IS NULL OR v IS NULL THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='P0422';END IF;
 IF jsonb_typeof(r->'expectedRevision') IS DISTINCT FROM 'number' OR r->>'expectedRevision'!~'^[1-9][0-9]{0,9}$' THEN RAISE EXCEPTION 'Invalid revision' USING ERRCODE='P0422';END IF;
 IF rev IS DISTINCT FROM (r->>'expectedRevision')::integer OR EXISTS(SELECT 1 FROM public.poc_file_items WHERE scope=s AND id=i AND deleted) THEN RAISE EXCEPTION 'File changed' USING ERRCODE='P0412';END IF;
 IF s='office' THEN SELECT u.spec INTO spec FROM public.poc_file_uploads u WHERE u.scope=s AND u.id=i AND u.version_id=v AND u.state='available' AND u.manifest->>'mediaType'='application/pdf';
 ELSE SELECT d.spec INTO spec FROM public.poc_document_versions d WHERE d.case_id::text=s AND d.document_id=i AND d.id=v AND d.state='available' AND d.manifest->>'mediaType'='application/pdf';END IF;
 IF spec IS NULL OR (spec->>'bytes')::bigint>25000000 THEN RAISE EXCEPTION 'PDF source unavailable' USING ERRCODE='P0422';END IF;
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT p ?& ARRAY['schemaVersion','renderer','mapping','font','template','lock','node','layout'] OR (SELECT count(*) FROM jsonb_object_keys(p))<>8 OR p->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR p->>'layout' IS DISTINCT FROM 'file-annotations.v1' OR p->>'template' IS DISTINCT FROM spec->>'sha256' OR jsonb_typeof(p->'node') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Invalid recipe' USING ERRCODE='P0422';END IF;
 FOREACH k IN ARRAY ARRAY['renderer','mapping','font','template','lock'] LOOP IF jsonb_typeof(p->k) IS DISTINCT FROM 'string' OR p->>k!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid recipe hash' USING ERRCODE='P0422';END IF;END LOOP;
 SELECT count(*),coalesce(sum(octet_length(a.body)+octet_length(a.geometry::text)+256),0) INTO mark_count,mark_bytes FROM public.poc_file_annotations a WHERE a.scope=s AND a.file_id=i AND a.version_id=v AND NOT a.deleted;
 IF mark_count NOT BETWEEN 1 AND 1000 OR mark_bytes>2000000 THEN RAISE EXCEPTION 'Annotation limit' USING ERRCODE='P0422';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'page',a.page,'body',a.body,'geometry',a.geometry,'actor',a.actor) ORDER BY a.page,a.id),'[]') INTO marks FROM public.poc_file_annotations a WHERE a.scope=s AND a.file_id=i AND a.version_id=v AND NOT a.deleted;
 IF jsonb_array_length(marks) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Annotation limit' USING ERRCODE='P0422';END IF;
 snapshot=jsonb_build_object('schemaVersion',1,'exportId',e,'scope',s,'fileId',i,'versionId',v,'revision',rev,'actor',who,'capturedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'filename',spec->>'filename','sourceHash',spec->>'sha256','annotations',marks);
 IF octet_length(snapshot::text)>2000000 THEN RAISE EXCEPTION 'Annotation size limit' USING ERRCODE='P0422';END IF;
 j=public.poc_enqueue_job('pdf','local','annotations:'||e::text,jsonb_build_object('exportKind','annotations','exportId',e));
 INSERT INTO public.poc_file_exports(id,scope,file_id,version_id,actor,request,snapshot,recipe,job_id) VALUES(e,s,i,v,who,r,snapshot,p,j);RETURN e;
END $$;
CREATE FUNCTION public.poc_file_export_read(who text,s text,f uuid,e uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('snapshot',x.snapshot,'recipe',x.recipe,'manifest',x.manifest,'status',CASE WHEN x.status='pending' AND j.state='failed' THEN 'failed' ELSE x.status END,'failure',CASE WHEN j.state='failed' THEN 'PDF_RENDER_FAILED' ELSE x.failure END,'jobState',j.state) FROM public.poc_file_exports x JOIN public.poc_jobs j ON j.id=x.job_id WHERE x.id=e AND x.scope=s AND x.file_id=f AND public.poc_file_allowed(who,s,f,false)
$$;
CREATE FUNCTION public.poc_file_export_list(who text,s text,f uuid,a text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]') FROM (SELECT x.id,x.version_id,x.snapshot->>'capturedAt' created_at,CASE WHEN x.status='pending' AND j.state='failed' THEN 'failed' ELSE x.status END status FROM public.poc_file_exports x JOIN public.poc_jobs j ON j.id=x.job_id WHERE x.scope=s AND x.file_id=f AND (a='' OR x.id::text>a) AND public.poc_file_allowed(who,s,f,false) ORDER BY x.id LIMIT 101) p
$$;
CREATE FUNCTION public.poc_file_export_finish(j uuid,t uuid,e uuid,m jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k text;
BEGIN
 PERFORM 1 FROM public.poc_jobs WHERE id=j AND lease_token=t AND state='running' AND kind='pdf' AND payload->>'exportKind'='annotations' AND payload->>'exportId'=e::text AND lease_until>clock_timestamp() FOR UPDATE;IF NOT FOUND THEN RETURN false;END IF;
 IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR NOT m ?& ARRAY['schemaVersion','sha256','bytes','pages','snapshotHash','recipeHash','recipe','createdAt'] OR (SELECT count(*) FROM jsonb_object_keys(m))<>8 OR m->'schemaVersion' IS DISTINCT FROM '1'::jsonb THEN RAISE EXCEPTION 'Manifest invalid';END IF;
 FOREACH k IN ARRAY ARRAY['sha256','snapshotHash','recipeHash'] LOOP IF jsonb_typeof(m->k) IS DISTINCT FROM 'string' OR m->>k!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Manifest hash invalid';END IF;END LOOP;
 FOREACH k IN ARRAY ARRAY['bytes','pages'] LOOP IF jsonb_typeof(m->k) IS DISTINCT FROM 'number' OR m->>k!~'^[1-9][0-9]{0,8}$' THEN RAISE EXCEPTION 'Manifest number invalid';END IF;END LOOP;
 IF (m->>'bytes')::integer NOT BETWEEN 1 AND 25000000 OR (m->>'pages')::integer NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Manifest limit';END IF;
 UPDATE public.poc_file_exports SET status='ready',manifest=m,failure=NULL WHERE id=e AND job_id=j AND status='pending' AND recipe=m->'recipe' AND snapshot->>'capturedAt'=m->>'createdAt';RETURN FOUND;
END $$;
CREATE FUNCTION public.poc_file_export_quarantine(who text,s text,f uuid,e uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE public.poc_file_exports SET status='failed',failure='PDF_INTEGRITY' WHERE id=e AND scope=s AND file_id=f AND status='ready' AND public.poc_file_allowed(who,s,f,false)
$$;
REVOKE ALL ON public.poc_file_exports FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_file_export_reserve(text,jsonb,jsonb),public.poc_file_export_read(text,text,uuid,uuid),public.poc_file_export_list(text,text,uuid,text),public.poc_file_export_finish(uuid,uuid,uuid,jsonb),public.poc_file_export_quarantine(text,text,uuid,uuid) FROM PUBLIC;
