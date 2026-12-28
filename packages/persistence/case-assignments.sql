-- Responsibilities are descriptive assignments. They never grant case access.
CREATE TABLE public.poc_case_assignments(case_id uuid PRIMARY KEY REFERENCES public.poc_cases(id),owner_id text REFERENCES public.poc_identity_users(id),carer_id text REFERENCES public.poc_identity_users(id),substitute_id text REFERENCES public.poc_identity_users(id));
CREATE TABLE public.poc_case_assignment_history(case_id uuid NOT NULL REFERENCES public.poc_cases(id),revision integer NOT NULL,actor text NOT NULL,value jsonb NOT NULL,PRIMARY KEY(case_id,revision));
REVOKE ALL ON public.poc_case_assignments,public.poc_case_assignment_history FROM PUBLIC;
CREATE FUNCTION public.poc_case_assignment_read(who text,cid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public.poc_case_assignments;allowed boolean;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0404';END IF;
 SELECT * INTO a FROM public.poc_case_assignments WHERE case_id=cid;
 RETURN jsonb_build_object('owner',coalesce(a.owner_id,''),'carer',coalesce(a.carer_id,''),'substitute',coalesce(a.substitute_id,''));
END $$;
CREATE FUNCTION public.poc_case_assignment_people(who text,cid uuid,q text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM public.poc_case_assignment_read(who,cid);PERFORM public.poc_lock_case_manager(who);
 IF q IS NULL OR public.poc_utf16_length(q)>200 THEN RAISE EXCEPTION 'Invalid query' USING ERRCODE='P0422';END IF;
 RETURN coalesce((SELECT jsonb_agg(p ORDER BY p.name COLLATE "C",p.id) FROM (SELECT u.id,u.display_name AS name,u.active FROM public.poc_identity_users u WHERE u.id<>'office' AND (u.active AND (q='' OR strpos(lower(u.display_name),lower(q))>0 OR u.id=q) OR EXISTS(SELECT 1 FROM public.poc_case_assignments a WHERE a.case_id=cid AND u.id IN(a.owner_id,a.carer_id,a.substitute_id))) ORDER BY EXISTS(SELECT 1 FROM public.poc_case_assignments a WHERE a.case_id=cid AND u.id IN(a.owner_id,a.carer_id,a.substitute_id)) DESC,u.display_name COLLATE "C",u.id LIMIT 100) p),'[]');
END $$;
CREATE FUNCTION public.poc_case_assignment_change(who text,cid uuid,expected integer,v jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old jsonb;uid text;key text;result integer;
BEGIN
 old:=public.poc_case_assignment_read(who,cid);PERFORM public.poc_lock_case_manager(who);
 IF NOT EXISTS(SELECT 1 FROM public.poc_lock_grant(who,cid) WHERE can_write) THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403';END IF;
 IF expected IS NULL THEN RAISE EXCEPTION 'Revision missing' USING ERRCODE='P0428';END IF;
 IF expected<1 OR expected>=2147483647 OR jsonb_typeof(v)<>'object' OR v IS NULL OR NOT v ?& ARRAY['owner','carer','substitute'] OR (SELECT count(*) FROM jsonb_object_keys(v))<>3 THEN RAISE EXCEPTION 'Invalid assignment' USING ERRCODE='P0422';END IF;
 FOR key,uid IN SELECT * FROM jsonb_each_text(v) LOOP
  IF jsonb_typeof(v->key)<>'string' OR uid IS NULL OR public.poc_utf16_length(uid)>200 THEN RAISE EXCEPTION 'Invalid person' USING ERRCODE='P0422';END IF;
  IF uid<>'' THEN
   PERFORM 1 FROM public.poc_identity_users WHERE id=uid AND id<>'office' AND (active OR old->>key=uid) FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Unknown or inactive person' USING ERRCODE='P0422';END IF;
  END IF;
 END LOOP;
 UPDATE public.poc_cases SET revision=revision+1 WHERE id=cid AND revision=expected RETURNING revision INTO result;
 IF result IS NULL THEN RETURN NULL;END IF;
 INSERT INTO public.poc_case_assignment_history VALUES(cid,result,who,old);
 INSERT INTO public.poc_case_assignments VALUES(cid,nullif(v->>'owner',''),nullif(v->>'carer',''),nullif(v->>'substitute','')) ON CONFLICT(case_id) DO UPDATE SET owner_id=excluded.owner_id,carer_id=excluded.carer_id,substitute_id=excluded.substitute_id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.poc_case_assignment_read(text,uuid),public.poc_case_assignment_people(text,uuid,text),public.poc_case_assignment_change(text,uuid,integer,jsonb) FROM PUBLIC;

CREATE FUNCTION public.poc_case_assignment_matches(who text,cid uuid,q text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id=cid) AND EXISTS(SELECT 1 FROM public.poc_case_assignments a JOIN public.poc_identity_users u ON u.id IN(a.owner_id,a.carer_id,a.substitute_id) WHERE a.case_id=cid AND (u.display_name ILIKE q OR u.id ILIKE q))
$$;
REVOKE ALL ON FUNCTION public.poc_case_assignment_matches(text,uuid,text) FROM PUBLIC;

CREATE FUNCTION public.poc_case_capability(who text,cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=who) OR public.poc_identity_can(who,cap)
$$;
REVOKE ALL ON FUNCTION public.poc_case_capability(text,text) FROM PUBLIC;
