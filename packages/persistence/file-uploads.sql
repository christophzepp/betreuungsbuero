CREATE FUNCTION public.poc_file_upload(who text,s text,rid uuid,vid uuid,act text,payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE row public.poc_file_uploads%ROWTYPE;head uuid;
BEGIN
 PERFORM 1 FROM public.poc_file_state WHERE id FOR UPDATE;
 IF NOT public.poc_file_allowed(who,s,rid,act<>'read') OR NOT EXISTS(SELECT 1 FROM public.poc_file_items WHERE scope=s AND id=rid AND NOT deleted AND value->>'kind'<>'folder') THEN RAISE EXCEPTION 'File unavailable' USING ERRCODE='P0404';END IF;
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who AND can_view AND (act='read' OR can_write) FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Grant changed' USING ERRCODE='P0403';END IF;
 IF s<>'office' THEN PERFORM public.poc_lock_grant(who,s::uuid);END IF;
 IF act='reserve' THEN
  IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR jsonb_typeof(payload->'bytes') IS DISTINCT FROM 'number' OR jsonb_typeof(payload->'filename') IS DISTINCT FROM 'string' OR jsonb_typeof(payload->'sha256') IS DISTINCT FROM 'string' OR jsonb_typeof(payload->'schemaVersion') IS DISTINCT FROM 'number' OR payload->>'filename' ~ '[\\/[:cntrl:]]' OR payload->>'baseVersionId' IS NOT NULL AND payload->>'baseVersionId'!~'^[a-f0-9-]{36}$' THEN RAISE EXCEPTION 'Invalid upload shape' USING ERRCODE='P0422';END IF;
  IF NOT payload ?& ARRAY['schemaVersion','filename','bytes','sha256','baseVersionId'] OR (SELECT count(*) FROM jsonb_object_keys(payload))<>5 OR payload->>'schemaVersion'<>'1' OR (payload->>'bytes')::bigint NOT BETWEEN 1 AND 1073741824 OR payload->>'sha256'!~'^[a-f0-9]{64}$' OR length(payload->>'filename') NOT BETWEEN 1 AND 240 THEN RAISE EXCEPTION 'Invalid upload' USING ERRCODE='P0422';END IF;
  INSERT INTO public.poc_file_uploads(scope,id,version_id,actor,spec) VALUES(s,rid,vid,who,payload) ON CONFLICT DO NOTHING;
 END IF;
 SELECT * INTO row FROM public.poc_file_uploads WHERE scope=s AND id=rid AND version_id=vid FOR UPDATE;
 IF row.version_id IS NULL OR act<>'read' AND row.actor<>who THEN RAISE EXCEPTION 'Upload unavailable' USING ERRCODE='P0404';END IF;
 IF act='reserve' AND row.spec<>payload THEN RAISE EXCEPTION 'Version key reused' USING ERRCODE='P0480';END IF;
 IF row.state='blocked' AND act NOT IN('read','block') THEN RAISE EXCEPTION 'Upload blocked' USING ERRCODE='P0480';END IF;
 IF act='stage' THEN
  IF payload->>'sha256' IS DISTINCT FROM row.spec->>'sha256' OR payload->>'bytes' IS DISTINCT FROM row.spec->>'bytes' OR payload->>'storageKey' IS DISTINCT FROM 'objects/'||vid::text||'.blob' OR row.manifest IS NOT NULL AND row.manifest<>payload THEN RAISE EXCEPTION 'Manifest mismatch' USING ERRCODE='P0422';END IF;
  UPDATE public.poc_file_uploads SET manifest=payload WHERE version_id=vid;
 ELSIF act='finish' AND row.state<>'available' THEN
  IF row.manifest IS NULL THEN RAISE EXCEPTION 'Bytes not staged' USING ERRCODE='P0480';END IF;
  IF s='office' THEN SELECT version_id INTO head FROM public.poc_file_office_heads WHERE id=rid;
   IF head IS DISTINCT FROM (row.spec->>'baseVersionId')::uuid THEN RAISE EXCEPTION 'Head changed' USING ERRCODE='P0412';END IF;
   INSERT INTO public.poc_file_office_heads VALUES(rid,vid) ON CONFLICT(id) DO UPDATE SET version_id=excluded.version_id;
  ELSE IF NOT EXISTS(SELECT 1 FROM public.poc_document_versions WHERE case_id::text=s AND document_id=rid AND id=vid AND state='available' AND spec=row.spec) THEN RAISE EXCEPTION 'AP09 version missing' USING ERRCODE='P0480';END IF;END IF;
  UPDATE public.poc_file_uploads SET state='available',receipt=jsonb_build_object('scope',s,'id',rid,'versionId',vid,'status','committed','sha256',row.spec->>'sha256','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'documentReceipt',payload) WHERE version_id=vid;
 ELSIF act='block' THEN UPDATE public.poc_file_uploads SET state='blocked' WHERE version_id=vid;
 ELSIF act NOT IN('read','reserve','stage','finish','block') THEN RAISE EXCEPTION 'Action invalid' USING ERRCODE='P0422';END IF;
 SELECT * INTO row FROM public.poc_file_uploads WHERE version_id=vid;
 RETURN jsonb_build_object('scope',s,'id',rid,'versionId',vid,'actor',row.actor,'spec',row.spec,'state',row.state,'manifest',row.manifest,'receipt',row.receipt);
END $$;
REVOKE ALL ON FUNCTION public.poc_file_upload(text,text,uuid,uuid,text,jsonb) FROM PUBLIC;

CREATE FUNCTION public.poc_file_block(s text,rid uuid,vid uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$UPDATE public.poc_file_uploads SET state='blocked' WHERE scope=s AND id=rid AND version_id=vid;$$;
REVOKE ALL ON FUNCTION public.poc_file_block(text,uuid,uuid) FROM PUBLIC;
