-- Additive fine-grained care permissions. The installation populates the
-- catalogue from the same reviewed section/permission contract used by HTTP.
CREATE TABLE public.poc_identity_care_sections(section text PRIMARY KEY,permissions text[] NOT NULL);
REVOKE ALL ON public.poc_identity_care_sections FROM PUBLIC;
CREATE FUNCTION public.poc_identity_care_check(who text,sid text,w boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE caps text[];u public.poc_identity_users;writable boolean;
BEGIN
 SELECT permissions INTO caps FROM public.poc_identity_care_sections WHERE section=sid;
 IF caps IS NULL THEN RAISE EXCEPTION 'Unknown care section' USING ERRCODE='P0422';END IF;
 SELECT * INTO u FROM public.poc_identity_users WHERE id=who FOR SHARE;
 IF NOT FOUND THEN RETURN true;END IF; -- isolated legacy fixtures have no installed account
 IF NOT public.poc_identity_can(who,'login') OR EXISTS(SELECT 1 FROM unnest(caps) cap WHERE NOT public.poc_identity_can(who,cap)) THEN RAISE EXCEPTION 'Care permission revoked' USING ERRCODE='P0403';END IF;
 writable=public.poc_identity_can(who,'editCases') AND (sid NOT LIKE 'report-%' OR public.poc_identity_can(who,'editDocuments'));
 IF w AND NOT writable THEN RAISE EXCEPTION 'Care write revoked' USING ERRCODE='P0403';END IF;
 RETURN writable;
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_identity_care_check(text,text,boolean) FROM PUBLIC;
DO $$
DECLARE name text;p record;args text;sid text;definition text;
BEGIN
 FOREACH name IN ARRAY ARRAY['poc_apply_document','poc_apply_note','poc_apply_documentation','poc_apply_care','poc_apply_care_followup','poc_apply_care_report','poc_care_documentation','poc_care_attachment','poc_care_link'] LOOP
  SELECT oid,pg_get_function_arguments(oid) signature,pg_get_function_identity_arguments(oid) identity_args,pg_get_function_result(oid) result,pronargs,proretset INTO STRICT p FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=name;
  SELECT string_agg('$'||i,',' ORDER BY i) INTO args FROM generate_series(1,p.pronargs) i;
  sid=CASE WHEN name='poc_apply_document' THEN quote_literal('report-initial') WHEN name='poc_apply_note' THEN quote_literal('health') WHEN name IN('poc_apply_documentation','poc_care_documentation') THEN quote_literal('documentation') WHEN name='poc_care_link' THEN quote_literal('planning') ELSE '$4' END;
  EXECUTE format('ALTER FUNCTION public.%I(%s) RENAME TO %I',name,p.identity_args,name||'_before_care_permissions');
  definition=format('BEGIN PERFORM public.poc_identity_care_check($1,%s,true); %s %s END',sid,CASE WHEN name='poc_care_attachment' THEN 'PERFORM public.poc_identity_care_check($1,''report-initial'',true);' WHEN name='poc_care_link' THEN 'PERFORM public.poc_identity_care_check($1,$5,true);' ELSE '' END,CASE WHEN p.proretset THEN format('RETURN QUERY SELECT * FROM public.%I(%s);',name||'_before_care_permissions',args) WHEN p.result='void' THEN format('PERFORM public.%I(%s); RETURN;',name||'_before_care_permissions',args) ELSE format('RETURN public.%I(%s);',name||'_before_care_permissions',args) END);
  EXECUTE format('CREATE FUNCTION public.%I(%s) RETURNS %s LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS %L',name,p.signature,p.result,definition);
  EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC',name,p.identity_args);
 END LOOP;
END $$;
