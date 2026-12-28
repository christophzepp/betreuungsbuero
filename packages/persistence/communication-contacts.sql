CREATE TABLE public.poc_comm_contact_links(id uuid PRIMARY KEY REFERENCES public.poc_comm_items(id),central_id uuid NOT NULL REFERENCES public.poc_comm_items(id),CHECK(id<>central_id));
CREATE TABLE public.poc_comm_contact_updates(revision integer NOT NULL,id uuid NOT NULL,before_value jsonb NOT NULL,after_value jsonb NOT NULL,PRIMARY KEY(revision,id));
REVOKE ALL ON public.poc_comm_contact_links,public.poc_comm_contact_updates FROM PUBLIC;
CREATE FUNCTION public.poc_comm_shared(v jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$SELECT (v->'data')-ARRAY['role','status','fileNumber','processNumber','customerNumber','note','_category']$$;
CREATE FUNCTION public.poc_comm_contact_change(who text,rid uuid,act text,v jsonb,source uuid,rev integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old public.poc_comm_items%ROWTYPE;central public.poc_comm_items%ROWTYPE;linked public.poc_comm_items%ROWTYPE;next_value jsonb;allowed boolean;
BEGIN
 SELECT * INTO old FROM public.poc_comm_items WHERE id=rid;
 IF act IN ('link','unlink') THEN
  IF old.id IS NULL OR old.deleted OR old.value->>'kind'<>'contact' OR old.value->>'caseId'='' OR NOT public.poc_comm_allowed(who,rid,true) THEN RAISE EXCEPTION 'Case contact required' USING ERRCODE='P0404';END IF;
  IF act='unlink' THEN DELETE FROM public.poc_comm_contact_links WHERE id=rid;RETURN;END IF;
  SELECT * INTO central FROM public.poc_comm_items WHERE id=source FOR SHARE;
  IF central.id IS NULL OR central.deleted OR central.value->>'kind'<>'contact' OR central.value->>'caseId'<>'' OR central.value->>'visibility'<>'office' OR old.value->>'visibility'<>'office' OR NOT public.poc_comm_allowed(who,source,false) OR public.poc_comm_shared(old.value)<>public.poc_comm_shared(central.value) THEN RAISE EXCEPTION 'Exact office source required for link' USING ERRCODE='P0480';END IF;
  INSERT INTO public.poc_comm_contact_links VALUES(rid,source);RETURN;
 END IF;
 IF act IN ('save','adopt') AND v->>'kind'='contact' THEN
 IF v->'data'->>'substituteContactId'=rid::text THEN RAISE EXCEPTION 'Self substitution denied' USING ERRCODE='P0422';END IF;
 IF coalesce(v->'data'->>'substituteContactId','')<>'' AND NOT EXISTS(SELECT 1 FROM public.poc_comm_items i WHERE i.id::text=v->'data'->>'substituteContactId' AND i.value->>'kind'='contact' AND NOT i.deleted AND public.poc_comm_allowed(who,i.id,false)) THEN RAISE EXCEPTION 'Substitute contact unavailable' USING ERRCODE='P0404';END IF;
 END IF;
 IF old.id IS NULL OR old.value->>'kind'<>'contact' THEN RETURN;END IF;
 IF act='remove' AND EXISTS(SELECT 1 FROM public.poc_comm_contact_links WHERE id IN (rid,source) OR central_id IN (rid,source)) THEN RAISE EXCEPTION 'Unlink contacts explicitly before archiving or merging' USING ERRCODE='P0480';END IF;
 IF act<>'save' THEN RETURN;END IF;
 IF EXISTS(SELECT 1 FROM public.poc_comm_contact_links WHERE id=rid) AND public.poc_comm_shared(old.value)<>public.poc_comm_shared(v) THEN RAISE EXCEPTION 'Edit shared fields on central contact' USING ERRCODE='P0480';END IF;
 IF public.poc_comm_shared(old.value)=public.poc_comm_shared(v) THEN RETURN;END IF;
 FOR linked IN SELECT i.* FROM public.poc_comm_items i JOIN public.poc_comm_contact_links l ON l.id=i.id WHERE l.central_id=rid ORDER BY i.id FOR UPDATE OF i LOOP
  IF linked.deleted OR NOT public.poc_comm_allowed(who,linked.id,true) THEN RAISE EXCEPTION 'Write access to every linked case required' USING ERRCODE='P0403';END IF;
  SELECT can_write INTO allowed FROM public.poc_lock_grant(who,(linked.value->>'caseId')::uuid);IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Linked case denied' USING ERRCODE='P0403';END IF;
  next_value=jsonb_set(linked.value,'{data}',((linked.value->'data')-ARRAY(SELECT jsonb_object_keys(public.poc_comm_shared(linked.value))))||public.poc_comm_shared(v));
  INSERT INTO public.poc_comm_contact_updates VALUES(rev,linked.id,linked.value,next_value);
  UPDATE public.poc_comm_items SET value=next_value,updated_at=clock_timestamp() WHERE id=linked.id;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_shared(jsonb),public.poc_comm_contact_change(text,uuid,text,jsonb,uuid,integer) FROM PUBLIC;
