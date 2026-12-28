CREATE TABLE public.poc_bank_statement_files(case_id uuid NOT NULL REFERENCES public.poc_cases(id),digest text NOT NULL,mutation_id uuid NOT NULL,entry text NOT NULL,format text NOT NULL,original text NOT NULL,transactions jsonb NOT NULL,actor text NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(case_id,digest));
REVOKE ALL ON public.poc_bank_statement_files FROM PUBLIC;
CREATE FUNCTION public.poc_finance_statement(who text,cid uuid,expected integer,target text,mutation uuid,digest text,format text,original text,iban text,transactions jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; doc jsonb; account jsonb; provider text; idx integer; current_revision integer;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed OR NOT EXISTS(SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view AND can_manage FOR SHARE) THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 SELECT c.data,c.revision INTO doc,current_revision FROM public.poc_cases c WHERE id=cid FOR UPDATE;
 IF current_revision<>expected THEN RETURN NULL; END IF;
 idx=public.poc_care_index(coalesce(doc->'banks','[]'),target);account=doc->'banks'->idx;
 IF account IS NULL OR upper(regexp_replace(account->>'iban','\s','','g')) IS DISTINCT FROM iban THEN RAISE EXCEPTION 'Account mismatch' USING ERRCODE='P0422'; END IF;
 IF digest !~ '^[0-9a-f]{64}$' OR format NOT IN ('mt940','camt') OR octet_length(original)>4194304 THEN RAISE EXCEPTION 'Invalid statement' USING ERRCODE='P0422'; END IF;
 provider=account->>'providerKey';
 IF coalesce(provider,'')='' THEN
  provider='file:'||iban;account=account||jsonb_build_object('providerKey',provider,'__sfCareIdentity',coalesce(account->>'__sfCareIdentity',gen_random_uuid()::text));
  PERFORM public.poc_finance_bind(cid,doc->'banks'->idx,account);
  UPDATE public.poc_cases SET data=jsonb_set(doc,ARRAY['banks',idx::text],account) WHERE id=cid;
  INSERT INTO public.poc_finance_history(case_id,revision,actor,mutation_id,section,entry,reason,before_value,after_value,before_record,after_record) VALUES(cid,expected+1,who,mutation,'accounts',target,'Kontozuordnung aus geprüftem Dateiauszug',public.poc_finance_state(doc),public.poc_finance_state(jsonb_set(doc,ARRAY['banks',idx::text],account)),doc->'banks'->idx,account);
 END IF;
 -- Parameter position remains valid when installation wraps and renames this function.
 IF EXISTS(SELECT 1 FROM public.poc_bank_statement_files f WHERE f.case_id=cid AND f.digest=$6 AND f.entry<>'ref:'||(account->>'__sfCareIdentity')) THEN RAISE EXCEPTION 'Statement already assigned' USING ERRCODE='P0460'; END IF;
 current_revision=public.poc_finance_bank_sync(who,cid,expected,provider,transactions);
 INSERT INTO public.poc_bank_statement_files(case_id,digest,mutation_id,entry,format,original,transactions,actor) VALUES(cid,digest,mutation,'ref:'||(account->>'__sfCareIdentity'),format,original,transactions,who) ON CONFLICT DO NOTHING;
 RETURN current_revision;
END $$;
REVOKE ALL ON FUNCTION public.poc_finance_statement(text,uuid,integer,text,uuid,text,text,text,text,jsonb) FROM PUBLIC;
