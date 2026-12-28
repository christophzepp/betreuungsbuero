CREATE TABLE IF NOT EXISTS public.poc_file_tree_expanded(actor text NOT NULL,scope text NOT NULL,id uuid NOT NULL,PRIMARY KEY(actor,scope,id));
CREATE TABLE IF NOT EXISTS public.poc_file_tree_defaults(actor text NOT NULL,scope text NOT NULL,PRIMARY KEY(actor,scope));
CREATE TABLE IF NOT EXISTS public.poc_file_tree_collapsed(actor text NOT NULL,scope text NOT NULL,id uuid NOT NULL,PRIMARY KEY(actor,scope,id));
CREATE OR REPLACE FUNCTION public.poc_file_tree_read(who text,s text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE state jsonb;opened jsonb;closed jsonb;all_open boolean;
BEGIN
 state=public.poc_file_explorer_read(who,s);
 SELECT coalesce(jsonb_agg(t.id ORDER BY t.id),'[]') INTO opened FROM public.poc_file_tree_expanded t JOIN public.poc_file_items f ON f.scope=t.scope AND f.id=t.id WHERE t.actor=who AND t.scope=s AND NOT f.deleted AND f.value->>'kind'='folder' AND public.poc_file_allowed(who,s,f.id,false);
 SELECT EXISTS(SELECT 1 FROM public.poc_file_tree_defaults WHERE actor=who AND scope=s) INTO all_open;
 IF all_open THEN
 SELECT coalesce(jsonb_agg(t.id ORDER BY t.id),'[]') INTO closed FROM public.poc_file_tree_collapsed t JOIN public.poc_file_items f ON f.scope=t.scope AND f.id=t.id WHERE t.actor=who AND t.scope=s AND NOT f.deleted AND f.value->>'kind'='folder' AND public.poc_file_allowed(who,s,f.id,false);
 RETURN jsonb_build_object('revision',state->'revision','expanded','[]'::jsonb,'allExpanded',true,'collapsed',closed);END IF;
 RETURN jsonb_build_object('revision',state->'revision','expanded',opened);
END $$;
CREATE OR REPLACE FUNCTION public.poc_file_tree_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s text=c->>'scope';act text=c->>'action';rid uuid;mid uuid;expected bigint;fp text;prior public.poc_file_explorer_receipts%ROWTYPE;rev integer;r jsonb;allowed_keys text[];all_open boolean;
BEGIN
 IF jsonb_typeof(c) IS DISTINCT FROM 'object' OR who IS NULL OR s IS NULL OR (s<>'office' AND s!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$') OR act IS NULL OR act NOT IN('expand','collapseAll','expandAll') THEN RAISE EXCEPTION 'Invalid tree preference' USING ERRCODE='P0422';END IF;
 allowed_keys=ARRAY['scope','mutationId','expectedRevision','action']||CASE act WHEN 'expand' THEN ARRAY['id','expanded'] ELSE ARRAY[]::text[] END;
 IF NOT c ?& allowed_keys OR (SELECT count(*) FROM jsonb_object_keys(c))<>cardinality(allowed_keys) OR jsonb_typeof(c->'expectedRevision') IS DISTINCT FROM 'number' OR (c->>'expectedRevision')!~'^[1-9][0-9]{0,9}$' OR (c->>'expectedRevision')::bigint>=2147483647 OR coalesce(c->>'mutationId','')!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN RAISE EXCEPTION 'Invalid tree fields' USING ERRCODE='P0422';END IF;
 expected=(c->>'expectedRevision')::bigint;mid=(c->>'mutationId')::uuid;fp=encode(sha256(convert_to(c::text,'UTF8')),'hex');
 IF act='expand' THEN IF coalesce(c->>'id','')!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' OR jsonb_typeof(c->'expanded') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid folder preference' USING ERRCODE='P0422';END IF;rid=(c->>'id')::uuid;END IF;
 -- Serialize with shared file changes, grant revocation and other personal settings.
 PERFORM 1 FROM public.poc_file_state WHERE id FOR SHARE;
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who AND can_view FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'File grant denied' USING ERRCODE='P0403';END IF;
 IF s<>'office' THEN PERFORM 1 FROM public.poc_access WHERE actor=who AND case_id=s::uuid FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Case grant denied' USING ERRCODE='P0403';END IF;END IF;
 IF NOT public.poc_file_scope(who,s,false) THEN RAISE EXCEPTION 'File scope denied' USING ERRCODE='P0403';END IF;
 IF rid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.poc_file_items WHERE scope=s AND id=rid AND value->>'kind'='folder' AND NOT deleted AND public.poc_file_allowed(who,s,rid,false)) THEN RAISE EXCEPTION 'Folder unavailable' USING ERRCODE='P0404';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('file-explorer:'||who,0));
 SELECT * INTO prior FROM public.poc_file_explorer_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Preference key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 SELECT revision INTO rev FROM public.poc_file_explorer_state WHERE actor=who AND scope=s;rev=coalesce(rev,1);IF rev<>expected THEN RAISE EXCEPTION 'Tree preference changed' USING ERRCODE='P0412';END IF;
 SELECT EXISTS(SELECT 1 FROM public.poc_file_tree_defaults WHERE actor=who AND scope=s) INTO all_open;
 IF act='expand' AND all_open AND NOT (c->>'expanded')::boolean AND NOT EXISTS(SELECT 1 FROM public.poc_file_tree_collapsed WHERE actor=who AND scope=s AND id=rid) AND (SELECT count(*) FROM public.poc_file_tree_collapsed WHERE actor=who AND scope=s)>=100 THEN RAISE EXCEPTION 'At most 100 collapsed exceptions; reset tree first' USING ERRCODE='P0422';END IF;
 IF act='expand' AND NOT all_open AND (c->>'expanded')::boolean AND NOT EXISTS(SELECT 1 FROM public.poc_file_tree_expanded WHERE actor=who AND scope=s AND id=rid) AND (SELECT count(*) FROM public.poc_file_tree_expanded WHERE actor=who AND scope=s)>=100 THEN RAISE EXCEPTION 'At most 100 expanded folders; collapse first' USING ERRCODE='P0422';END IF;
 INSERT INTO public.poc_file_explorer_state VALUES(who,s,rev+1,jsonb_build_object('layout','list','sort','id','direction','asc')) ON CONFLICT(actor,scope) DO UPDATE SET revision=excluded.revision;
 IF act IN('collapseAll','expandAll') THEN DELETE FROM public.poc_file_tree_expanded WHERE actor=who AND scope=s;DELETE FROM public.poc_file_tree_collapsed WHERE actor=who AND scope=s;DELETE FROM public.poc_file_tree_defaults WHERE actor=who AND scope=s;IF act='expandAll' THEN INSERT INTO public.poc_file_tree_defaults VALUES(who,s);END IF;
 ELSIF all_open THEN IF (c->>'expanded')::boolean THEN DELETE FROM public.poc_file_tree_collapsed WHERE actor=who AND scope=s AND id=rid;ELSE INSERT INTO public.poc_file_tree_collapsed VALUES(who,s,rid) ON CONFLICT DO NOTHING;END IF;
 ELSIF (c->>'expanded')::boolean THEN INSERT INTO public.poc_file_tree_expanded VALUES(who,s,rid) ON CONFLICT DO NOTHING;
 ELSE DELETE FROM public.poc_file_tree_expanded WHERE actor=who AND scope=s AND id=rid;END IF;
 r=jsonb_build_object('scope',s,'mutationId',mid,'revision',rev+1,'committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 INSERT INTO public.poc_file_explorer_receipts VALUES(who,mid,s,fp,r);RETURN r;
END $$;
REVOKE ALL ON public.poc_file_tree_expanded,public.poc_file_tree_defaults,public.poc_file_tree_collapsed FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_file_tree_read(text,text),public.poc_file_tree_change(text,jsonb) FROM PUBLIC;
