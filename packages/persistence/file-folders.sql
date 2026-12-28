CREATE FUNCTION public.poc_file_folders(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s text=c->>'scope';fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');mid uuid=(c->>'mutationId')::uuid;prior public.poc_file_receipts%ROWTYPE;rev integer;path text;part text;parent text;rid uuid;first_id uuid;made jsonb='[]';child jsonb;r jsonb;
BEGIN
 SELECT revision INTO rev FROM public.poc_file_state WHERE id FOR UPDATE;
 SELECT * INTO prior FROM public.poc_file_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF rev<>(c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 IF jsonb_typeof(c->'paths') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'paths') NOT BETWEEN 1 AND 100 OR EXISTS(SELECT 1 FROM jsonb_array_elements(c->'paths') p WHERE jsonb_typeof(p)<>'string') THEN RAISE EXCEPTION 'Folder limit' USING ERRCODE='P0422';END IF;
 FOR path IN SELECT jsonb_array_elements_text(c->'paths') LOOP
  IF path IS NULL OR cardinality(string_to_array(path,'/'))>10 OR length(path)>2400 THEN RAISE EXCEPTION 'Folder path invalid' USING ERRCODE='P0422';END IF;parent='';
  FOREACH part IN ARRAY string_to_array(path,'/') LOOP
   IF btrim(part)='' OR part IN('.','..') THEN RAISE EXCEPTION 'Folder name invalid' USING ERRCODE='P0422';END IF;
   SELECT id INTO rid FROM public.poc_file_items WHERE scope=s AND NOT deleted AND value->>'parentId'=parent AND lower(value->>'name')=lower(part) AND value->>'kind'='folder' AND value->>'visibility'='office';
   IF rid IS NULL THEN rid=gen_random_uuid();child=public.poc_file_change(who,jsonb_build_object('scope',s,'id',rid,'action','save','expectedRevision',(SELECT revision FROM public.poc_file_state),'mutationId',gen_random_uuid(),'value',jsonb_build_object('kind','folder','name',part,'parentId',parent,'description','','tags','[]'::jsonb,'html','','archive','{}'::jsonb,'visibility','office')));made=made||jsonb_build_array(child);END IF;first_id=coalesce(first_id,rid);parent=rid::text;
  END LOOP;
 END LOOP;
 r=jsonb_build_object('scope',s,'id',first_id,'mutationId',mid,'revision',(SELECT revision FROM public.poc_file_state),'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'result',made);INSERT INTO public.poc_file_receipts VALUES(who,mid,fp,r);RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.poc_file_folders(text,jsonb) FROM PUBLIC;
CREATE FUNCTION public.poc_file_trash(who text,s text,rid uuid,act text,rev integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ids uuid[];batch integer;r jsonb;
BEGIN
 IF act='remove' THEN
  WITH RECURSIVE tree AS(SELECT id FROM public.poc_file_items WHERE scope=s AND id=rid UNION SELECT f.id FROM public.poc_file_items f JOIN tree t ON f.value->>'parentId'=t.id::text WHERE f.scope=s) SELECT array_agg(f.id) INTO ids FROM public.poc_file_items f JOIN tree t ON t.id=f.id WHERE f.scope=s AND NOT f.deleted;
 ELSE
  SELECT trash_revision INTO batch FROM public.poc_file_items WHERE scope=s AND id=rid;SELECT array_agg(id) INTO ids FROM public.poc_file_items WHERE scope=s AND (id=rid OR trash_revision=batch) AND deleted;
 END IF;
 IF cardinality(ids)>1000 OR EXISTS(SELECT 1 FROM unnest(ids) i WHERE NOT public.poc_file_allowed(who,s,i,true)) THEN RAISE EXCEPTION 'Folder batch denied or too large' USING ERRCODE='P0422';END IF;
 IF act='restore' AND EXISTS(SELECT 1 FROM public.poc_file_items f JOIN public.poc_file_items a ON a.scope=f.scope AND a.id<>f.id AND NOT a.deleted AND a.value->>'parentId'=f.value->>'parentId' AND lower(a.value->>'name')=lower(f.value->>'name') AND a.value->>'visibility'=f.value->>'visibility' AND (f.value->>'visibility'<>'private' OR a.owner=f.owner) WHERE f.scope=s AND f.id=ANY(ids)) THEN RAISE EXCEPTION 'Restore collision' USING ERRCODE='P0480';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'deleted',deleted,'trashRevision',trash_revision)),'[]') INTO r FROM public.poc_file_items WHERE scope=s AND id=ANY(ids);
 UPDATE public.poc_file_items SET deleted=(act='remove'),trash_revision=CASE WHEN act='remove' THEN rev ELSE NULL END,revision=rev WHERE scope=s AND id=ANY(ids);RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.poc_file_trash(text,text,uuid,text,integer) FROM PUBLIC;
