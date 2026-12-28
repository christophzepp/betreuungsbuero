-- Synthetic AP03 fixtures have no identity row. Installed users are checked at
-- the commit boundary as well as at HTTP entry, including queued dispatches.
CREATE OR REPLACE FUNCTION public.poc_lock_grant(p_actor text,p_case uuid) RETURNS TABLE(can_write boolean) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u public.poc_identity_users;
BEGIN
 SELECT * INTO u FROM public.poc_identity_users WHERE id=p_actor FOR SHARE;
 IF FOUND AND NOT public.poc_identity_can(p_actor,'viewCases') THEN RETURN;END IF;
 RETURN QUERY SELECT a.can_write AND (u.id IS NULL OR public.poc_identity_can(p_actor,'editCases')) FROM public.poc_access a WHERE a.actor=p_actor AND a.case_id=p_case FOR SHARE;
END $$;
CREATE FUNCTION public.poc_identity_comm(who text,v jsonb,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=who) OR
 (public.poc_identity_can(who,'login') AND public.poc_identity_can(who,CASE v->>'kind' WHEN 'thread' THEN 'menuAiCase' WHEN 'message' THEN 'menuAiCase' WHEN 'contact' THEN 'menuAddressbook' WHEN 'addressbook' THEN 'menuAddressbook' WHEN 'view' THEN 'menuAddressbook' ELSE 'menuEmail' END)
 AND (v->>'kind' NOT IN('thread','message') OR public.poc_identity_can(who,'useAi'))
 AND (NOT w OR v->>'kind'<>'account' OR public.poc_identity_can(who,'manageMailSettings')));
$$;
CREATE OR REPLACE FUNCTION public.poc_comm_scope(who text,v jsonb,owner text,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.poc_identity_comm(who,v,w) AND EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND (NOT w OR can_write)) AND
 (NOT w OR v->>'kind' NOT IN ('template','view','rule') OR owner=who OR EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_manage)) AND
 (v->>'visibility'='office' OR CASE WHEN v->>'kind'='thread' THEN v->'data'->'participants' ? who ELSE owner=who END) AND
 (coalesce(v->>'caseId','')='' OR EXISTS(SELECT 1 FROM public.poc_access a WHERE a.actor=who AND a.case_id::text=v->>'caseId' AND (NOT w OR a.can_write)));
$$;
ALTER FUNCTION public.poc_comm_change(text,jsonb,uuid) RENAME TO poc_comm_change_before_identity;
CREATE FUNCTION public.poc_comm_change(who text,c jsonb,token uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM public.poc_identity_users WHERE id=who FOR SHARE;
 IF FOUND AND (NOT public.poc_identity_can(who,'login') OR c->>'action' IN('dispatch','schedule','reconcile') AND NOT public.poc_identity_can(who,'sendMail')) THEN RAISE EXCEPTION 'Dispatch denied' USING ERRCODE='P0403';END IF;
 RETURN public.poc_comm_change_before_identity(who,c,token);
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_identity_comm(text,jsonb,boolean),public.poc_comm_change(text,jsonb,uuid) FROM PUBLIC;
