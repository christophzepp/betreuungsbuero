CREATE OR REPLACE FUNCTION public.poc_file_explorer_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s text=c->>'scope';act text=c->>'action';mid uuid;rid uuid;rev integer;v jsonb;fp text;prior public.poc_file_explorer_receipts%ROWTYPE;r jsonb;allowed_keys text[];
BEGIN
 IF jsonb_typeof(c) IS DISTINCT FROM 'object' OR who IS NULL OR s IS NULL OR (s<>'office' AND s!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$') OR act IS NULL OR act NOT IN('settings','favorite','recent','clearRecent') THEN RAISE EXCEPTION 'Invalid preference' USING ERRCODE='P0422';END IF;
 allowed_keys=ARRAY['scope','mutationId','expectedRevision','action']||CASE act WHEN 'settings' THEN ARRAY['settings'] WHEN 'favorite' THEN ARRAY['id','favorite'] WHEN 'recent' THEN ARRAY['id'] ELSE ARRAY[]::text[] END;
 IF NOT c ?& allowed_keys OR (SELECT count(*) FROM jsonb_object_keys(c))<>cardinality(allowed_keys) OR jsonb_typeof(c->'expectedRevision') IS DISTINCT FROM 'number' OR (c->>'expectedRevision')!~'^[1-9][0-9]{0,9}$' OR (c->>'expectedRevision')::bigint>=2147483647 OR coalesce(c->>'mutationId','')!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN RAISE EXCEPTION 'Invalid preference fields' USING ERRCODE='P0422';END IF;
 mid=(c->>'mutationId')::uuid;fp=encode(sha256(convert_to(c::text,'UTF8')),'hex');
 IF act='settings' THEN
  v=c->'settings';IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR NOT v ?& ARRAY['layout','sort','direction'] OR (SELECT count(*) FROM jsonb_object_keys(v))<>3 OR coalesce(v->>'layout','') NOT IN('list','tiles') OR coalesce(v->>'sort','') NOT IN('id','name','date','size','pages') OR coalesce(v->>'direction','') NOT IN('asc','desc') THEN RAISE EXCEPTION 'Invalid settings' USING ERRCODE='P0422';END IF;
 END IF;
 IF act IN('favorite','recent') THEN IF coalesce(c->>'id','')!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' OR act='favorite' AND jsonb_typeof(c->'favorite') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid item preference' USING ERRCODE='P0422';END IF;rid=(c->>'id')::uuid;END IF;
 -- Same order as file changes: shared file state, grant, then case grant. No shared revision changes.
 PERFORM 1 FROM public.poc_file_state WHERE id FOR SHARE;
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who AND can_view FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'File grant denied' USING ERRCODE='P0403';END IF;
 IF s<>'office' THEN PERFORM 1 FROM public.poc_access WHERE actor=who AND case_id=s::uuid FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Case grant denied' USING ERRCODE='P0403';END IF;END IF;
 IF rid IS NOT NULL AND (NOT public.poc_file_allowed(who,s,rid,false) OR NOT EXISTS(SELECT 1 FROM public.poc_file_items WHERE scope=s AND id=rid AND NOT deleted UNION ALL SELECT 1 FROM public.poc_documents WHERE case_id::text=s AND id=rid AND head IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.poc_file_items WHERE scope=s AND id=rid))) THEN RAISE EXCEPTION 'File unavailable' USING ERRCODE='P0404';END IF;
 -- An actor-wide lock also serializes reuse of one mutation ID in different scopes.
 PERFORM pg_advisory_xact_lock(hashtextextended('file-explorer:'||who,0));
 SELECT * INTO prior FROM public.poc_file_explorer_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Preference key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 SELECT revision INTO rev FROM public.poc_file_explorer_state WHERE actor=who AND scope=s;rev=coalesce(rev,1);
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Preference changed' USING ERRCODE='P0412';END IF;
 INSERT INTO public.poc_file_explorer_state VALUES(who,s,rev+1,coalesce(v,jsonb_build_object('layout','list','sort','id','direction','asc'))) ON CONFLICT(actor,scope) DO UPDATE SET revision=excluded.revision,settings=coalesce(v,poc_file_explorer_state.settings);
 IF act='favorite' THEN INSERT INTO public.poc_file_explorer_items VALUES(who,s,rid,(c->>'favorite')::boolean,NULL) ON CONFLICT(actor,scope,id) DO UPDATE SET favorite=excluded.favorite;
 ELSIF act='recent' THEN
  INSERT INTO public.poc_file_explorer_items VALUES(who,s,rid,NULL,clock_timestamp()) ON CONFLICT(actor,scope,id) DO UPDATE SET last_opened=excluded.last_opened;
  UPDATE public.poc_file_explorer_items SET last_opened=NULL WHERE actor=who AND scope=s AND last_opened IS NOT NULL AND id NOT IN(SELECT id FROM public.poc_file_explorer_items WHERE actor=who AND scope=s AND last_opened IS NOT NULL ORDER BY last_opened DESC,id LIMIT 50);
 ELSIF act='clearRecent' THEN UPDATE public.poc_file_explorer_items SET last_opened=NULL WHERE actor=who AND scope=s;
 END IF;
 DELETE FROM public.poc_file_explorer_items WHERE actor=who AND scope=s AND favorite IS NULL AND last_opened IS NULL;
 r=jsonb_build_object('scope',s,'mutationId',mid,'revision',rev+1,'committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 INSERT INTO public.poc_file_explorer_receipts VALUES(who,mid,s,fp,r);RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.poc_file_explorer_change(text,jsonb) FROM PUBLIC;
