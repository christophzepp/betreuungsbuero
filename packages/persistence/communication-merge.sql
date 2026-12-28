CREATE TABLE public.poc_comm_merge_links(id uuid PRIMARY KEY,before_rows jsonb NOT NULL,after_rows jsonb NOT NULL,before_links jsonb NOT NULL,after_links jsonb NOT NULL);
REVOKE ALL ON public.poc_comm_merge_links FROM PUBLIC;
CREATE FUNCTION public.poc_comm_merge_value(target jsonb,source jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text;v jsonb;merged jsonb=target;rows jsonb;item jsonb;present jsonb;
BEGIN
 FOR k,v IN SELECT * FROM jsonb_each(source->'data') LOOP
  present=merged->'data'->k;
  IF present IS NULL OR present IN ('null'::jsonb,'""'::jsonb,'[]'::jsonb,'{}'::jsonb) THEN merged=jsonb_set(merged,ARRAY['data',k],v);CONTINUE;END IF;
  IF v IN ('null'::jsonb,'""'::jsonb,'[]'::jsonb,'{}'::jsonb) OR v=present THEN CONTINUE;END IF;
  IF k IN ('tags','groups') THEN SELECT jsonb_agg(x ORDER BY first) INTO rows FROM (SELECT x,min(n) first FROM jsonb_array_elements(present||v) WITH ORDINALITY q(x,n) GROUP BY x) q;merged=jsonb_set(merged,ARRAY['data',k],rows);
  ELSIF k='note' THEN merged=jsonb_set(merged,ARRAY['data',k],to_jsonb((present#>>'{}')||E'\n\n'||(v#>>'{}')));
  ELSIF k IN ('addresses','people','contactWays','customFields') THEN
   rows=present;FOR item IN SELECT * FROM jsonb_array_elements(v) LOOP
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(rows) r WHERE r->>'id'=item->>'id' AND r<>item) THEN RAISE EXCEPTION 'Nested contact IDs conflict' USING ERRCODE='P0480';END IF;
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(rows) r WHERE r=item) THEN rows=rows||jsonb_build_array(item);END IF;
   END LOOP;merged=jsonb_set(merged,ARRAY['data',k],rows);
  ELSIF k='_standardRecipients' AND NOT EXISTS(SELECT 1 FROM jsonb_each(v) q WHERE present ? q.key AND present->q.key<>q.value) THEN merged=jsonb_set(merged,ARRAY['data',k],present||v);
  ELSE RAISE EXCEPTION 'Conflicting contact fields' USING ERRCODE='P0480';END IF;
 END LOOP;PERFORM public.poc_comm_validate(merged);RETURN merged;
END $$;
CREATE FUNCTION public.poc_comm_merge_graph(who text,rid uuid,source uuid,next_value jsonb,rev integer,undo boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE saved public.poc_comm_merge_links%ROWTYPE;before_rows jsonb;after_rows jsonb;before_links jsonb;after_links jsonb;r public.poc_comm_items%ROWTYPE;row jsonb;updated jsonb;grant_write boolean;
BEGIN
 IF EXISTS(SELECT 1 FROM public.poc_comm_carddav WHERE id IN (rid,source)) THEN RAISE EXCEPTION 'Compare CardDAV bindings before merging synchronized contacts' USING ERRCODE='P0480';END IF;
 IF undo THEN
  SELECT * INTO saved FROM public.poc_comm_merge_links WHERE id=rid FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
  FOR row IN SELECT * FROM jsonb_array_elements(saved.after_rows) LOOP
   SELECT * INTO r FROM public.poc_comm_items WHERE id=(row->>'id')::uuid FOR UPDATE;
   IF r.value<>row->'value' OR r.deleted OR NOT public.poc_comm_allowed(who,r.id,true) THEN RAISE EXCEPTION 'Linked contact changed since merge' USING ERRCODE='P0480';END IF;
   SELECT can_write INTO grant_write FROM public.poc_lock_grant(who,(r.value->>'caseId')::uuid);IF grant_write IS DISTINCT FROM true THEN RAISE EXCEPTION 'Linked case denied' USING ERRCODE='P0403';END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY id),'[]') INTO after_links FROM public.poc_comm_contact_links l WHERE id IN (rid,source) OR central_id IN (rid,source);
  IF after_links<>saved.after_links THEN RAISE EXCEPTION 'Links changed since merge' USING ERRCODE='P0480';END IF;
  FOR row IN SELECT * FROM jsonb_array_elements(saved.before_rows) LOOP
   INSERT INTO public.poc_comm_contact_updates SELECT rev,id,value,row->'value' FROM public.poc_comm_items WHERE id=(row->>'id')::uuid;UPDATE public.poc_comm_items SET value=row->'value',updated_at=clock_timestamp() WHERE id=(row->>'id')::uuid;
  END LOOP;
  DELETE FROM public.poc_comm_contact_links WHERE id IN (rid,source) OR central_id IN (rid,source);INSERT INTO public.poc_comm_contact_links SELECT (x->>'id')::uuid,(x->>'central_id')::uuid FROM jsonb_array_elements(saved.before_links) x;RETURN;
 END IF;
 IF (SELECT count(DISTINCT central_id) FROM public.poc_comm_contact_links WHERE id IN (rid,source))>1 THEN RAISE EXCEPTION 'Different central sources require explicit unlink' USING ERRCODE='P0480';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY id),'[]') INTO before_links FROM public.poc_comm_contact_links l WHERE id IN (rid,source) OR central_id IN (rid,source);
 before_rows='[]';after_rows='[]';
 FOR r IN SELECT i.* FROM public.poc_comm_items i JOIN public.poc_comm_contact_links l ON l.id=i.id WHERE l.central_id IN (rid,source) ORDER BY i.id FOR UPDATE OF i LOOP
  IF r.deleted OR NOT public.poc_comm_allowed(who,r.id,true) THEN RAISE EXCEPTION 'Linked case denied' USING ERRCODE='P0403';END IF;
  SELECT can_write INTO grant_write FROM public.poc_lock_grant(who,(r.value->>'caseId')::uuid);IF grant_write IS DISTINCT FROM true THEN RAISE EXCEPTION 'Linked case denied' USING ERRCODE='P0403';END IF;
  updated=jsonb_set(r.value,'{data}',((r.value->'data')-ARRAY(SELECT jsonb_object_keys(public.poc_comm_shared(r.value))))||public.poc_comm_shared(next_value));
  before_rows=before_rows||jsonb_build_array(jsonb_build_object('id',r.id,'value',r.value));after_rows=after_rows||jsonb_build_array(jsonb_build_object('id',r.id,'value',updated));INSERT INTO public.poc_comm_contact_updates VALUES(rev,r.id,r.value,updated);UPDATE public.poc_comm_items SET value=updated,updated_at=clock_timestamp() WHERE id=r.id;
 END LOOP;
 UPDATE public.poc_comm_contact_links SET central_id=rid WHERE central_id=source;
 INSERT INTO public.poc_comm_contact_links SELECT rid,central_id FROM public.poc_comm_contact_links WHERE id=source ON CONFLICT(id) DO NOTHING;DELETE FROM public.poc_comm_contact_links WHERE id=source;
 SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY id),'[]') INTO after_links FROM public.poc_comm_contact_links l WHERE id IN (rid,source) OR central_id IN (rid,source);
 INSERT INTO public.poc_comm_merge_links VALUES(rid,before_rows,after_rows,before_links,after_links) ON CONFLICT(id) DO UPDATE SET before_rows=excluded.before_rows,after_rows=excluded.after_rows,before_links=excluded.before_links,after_links=excluded.after_links;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_merge_value(jsonb,jsonb),public.poc_comm_merge_graph(text,uuid,uuid,jsonb,integer,boolean) FROM PUBLIC;
