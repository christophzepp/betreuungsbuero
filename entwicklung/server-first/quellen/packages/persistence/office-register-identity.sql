CREATE OR REPLACE FUNCTION public.poc_office_register_scope(who text,k text,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT k NOT IN('inbox','document-archive','document-send','receipt','budget','transaction') OR NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=who) OR
 (public.poc_identity_can(who,'login') AND public.poc_identity_can(who,'menuOfficeOrganization') AND (k<>'inbox' OR public.poc_identity_can(who,'menuOfficeInbox')) AND (k NOT IN('receipt','budget','transaction') OR public.poc_identity_can(who,'menuOfficeFinance')));
$$;
CREATE OR REPLACE FUNCTION public.poc_office_register_case(who text,v jsonb,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT v->>'kind' NOT IN('inbox','document-archive','document-send') OR coalesce(v->>'caseId','')='' OR NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=who) OR (public.poc_identity_can(who,'viewCases') AND (NOT w OR public.poc_identity_can(who,'editCases')));
$$;
CREATE OR REPLACE FUNCTION public.poc_office_register_lock(who text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM public.poc_identity_users WHERE id=who FOR SHARE;
 IF FOUND AND NOT public.poc_identity_can(who,'login') THEN RAISE EXCEPTION 'Office login revoked' USING ERRCODE='P0403';END IF;
END $$;
REVOKE ALL ON FUNCTION public.poc_office_register_scope(text,text,boolean),public.poc_office_register_case(text,jsonb,boolean),public.poc_office_register_lock(text) FROM PUBLIC;
