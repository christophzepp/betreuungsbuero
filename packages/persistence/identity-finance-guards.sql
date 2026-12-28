-- Existing domain functions retain their exact argument/default and return
-- contracts. Wrappers hold the identity row through the domain transaction.
DO $$
DECLARE name text;p record;args text;cap text;definition text;
BEGIN
 FOREACH name IN ARRAY ARRAY['poc_finance_apply','poc_finance_freeze','poc_finance_series_post','poc_finance_statement','poc_finance_import_debt','poc_finance_bank_sync','poc_finance_followups_apply','poc_finance_documentation','poc_finance_snapshot'] LOOP
  SELECT oid,pg_get_function_arguments(oid) signature,pg_get_function_identity_arguments(oid) identity_args,pg_get_function_result(oid) result,pronargs,proretset INTO STRICT p FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=name;
  SELECT string_agg('$'||i,',' ORDER BY i) INTO args FROM generate_series(1,p.pronargs) i;
  cap=CASE WHEN name='poc_finance_snapshot' THEN 'viewFinance' ELSE 'editFinance' END;
  EXECUTE format('ALTER FUNCTION public.%I(%s) RENAME TO %I',name,p.identity_args,name||'_before_identity');
  definition=format('BEGIN PERFORM 1 FROM public.poc_identity_users WHERE id=$1 FOR SHARE; IF FOUND AND NOT public.poc_identity_can($1,%L) THEN RAISE EXCEPTION ''Finance permission revoked'' USING ERRCODE=''P0403''; END IF; %s END',cap,CASE WHEN p.proretset THEN format('RETURN QUERY SELECT * FROM public.%I(%s);',name||'_before_identity',args) WHEN p.result='void' THEN format('PERFORM public.%I(%s); RETURN;',name||'_before_identity',args) ELSE format('RETURN public.%I(%s);',name||'_before_identity',args) END);
  EXECUTE format('CREATE FUNCTION public.%I(%s) RETURNS %s LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS %L',name,p.signature,p.result,definition);
  EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC',name,p.identity_args);
 END LOOP;
END $$;
