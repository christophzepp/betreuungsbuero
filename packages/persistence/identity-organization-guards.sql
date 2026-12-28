-- Additive AP17/AP22 closure: enforce the kind-specific permissions inside
-- every query and at the serialized write boundary, including receipt replay.
CREATE FUNCTION public.poc_identity_schedule_can(who text,kind text,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=who) OR
 (public.poc_identity_can(who,'login') AND (NOT w OR public.poc_identity_can(who,'editCases')) AND CASE kind
 WHEN 'event' THEN public.poc_identity_can(who,'menuCalendar')
 WHEN 'task' THEN public.poc_identity_can(who,'menuTasks')
 WHEN 'followup' THEN public.poc_identity_can(who,'menuTasks')
 WHEN 'deadline' THEN public.poc_identity_can(who,'menuDeadlines')
 WHEN 'source-task' THEN public.poc_identity_can(who,'menuTasks') OR public.poc_identity_can(who,'menuDeadlines')
 WHEN 'source-event' THEN public.poc_identity_can(who,'menuCalendar') ELSE false END);
$$;
CREATE FUNCTION public.poc_identity_care_allowed(who text,sid text,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_identity_care_sections f WHERE f.section=sid) AND
 (NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=who) OR public.poc_identity_can(who,'login') AND
 NOT EXISTS(SELECT 1 FROM public.poc_identity_care_sections f,unnest(f.permissions) cap WHERE f.section=sid AND NOT public.poc_identity_can(who,cap)) AND
 (NOT w OR public.poc_identity_can(who,'editCases') AND (sid NOT LIKE 'report-%' OR public.poc_identity_can(who,'editDocuments'))));
$$;
ALTER FUNCTION public.poc_schedule_allowed(text,jsonb,text,boolean) RENAME TO poc_schedule_allowed_before_organization;
CREATE FUNCTION public.poc_schedule_allowed(who text,v jsonb,owner text,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.poc_identity_schedule_can(who,v->>'kind',write_access) AND public.poc_schedule_allowed_before_organization(who,v,owner,write_access) AND
 (coalesce(v->>'caseId','')='' OR NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=who) OR public.poc_identity_can(who,'viewCases'));
$$;
ALTER FUNCTION public.poc_schedule_change(text,jsonb,uuid) RENAME TO poc_schedule_change_before_organization;
CREATE FUNCTION public.poc_schedule_change(who text,c jsonb,token uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k text;
BEGIN
 PERFORM 1 FROM public.poc_identity_users WHERE id=who FOR SHARE;
 IF FOUND AND NOT public.poc_identity_can(who,'login') THEN RAISE EXCEPTION 'Organization access revoked' USING ERRCODE='P0403';END IF;
 IF c->>'action' IN('source','default','preference') THEN
  SELECT 'source-'||kind INTO k FROM public.poc_schedule_sources WHERE id=(c->>'id')::uuid;
  IF c->>'action'='source' THEN k='source-'||(c->'source'->>'kind');END IF;
  IF NOT public.poc_identity_schedule_can(who,k,true) THEN RAISE EXCEPTION 'Source permission denied' USING ERRCODE='P0403';END IF;
 END IF;
 IF c->>'action'='publish' THEN PERFORM public.poc_identity_care_check(who,c->'link'->>'section',true);END IF;
 IF c ? 'value' AND NOT public.poc_identity_schedule_can(who,c->'value'->>'kind',true) THEN RAISE EXCEPTION 'Entry kind denied' USING ERRCODE='P0403';END IF;
 RETURN public.poc_schedule_change_before_organization(who,c,token);
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_schedule_change_before_organization(text,jsonb,uuid),public.poc_schedule_allowed_before_organization(text,jsonb,text,boolean),public.poc_schedule_change(text,jsonb,uuid),public.poc_schedule_allowed(text,jsonb,text,boolean),public.poc_identity_schedule_can(text,text,boolean),public.poc_identity_care_allowed(text,text,boolean) FROM PUBLIC;
