BEGIN;
CREATE TABLE public.poc_finance_debt_imports(case_id uuid NOT NULL REFERENCES public.poc_cases(id),mutation_id uuid NOT NULL,actor text NOT NULL,debt_id uuid NOT NULL,original_begin jsonb,original_end jsonb,reason text NOT NULL,PRIMARY KEY(case_id,mutation_id));
CREATE FUNCTION public.poc_finance_import_debt(who text,cid uuid,expected integer,begin_target text,end_target text,changes jsonb,identity uuid,mutation uuid,reason text,mirrors jsonb)
RETURNS TABLE(revision integer,entry text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; doc jsonb; original jsonb; start_row jsonb; end_row jsonb; idx integer; current_revision integer; principal numeric; remaining numeric; r record;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 SELECT c.data,c.revision INTO doc,current_revision FROM public.poc_cases c WHERE c.id=cid FOR UPDATE;
 IF expected IS NULL OR expected<1 OR expected>=2147483647 OR begin_target IS NULL OR end_target IS NULL OR begin_target='' AND end_target='' THEN RAISE EXCEPTION 'Invalid import' USING ERRCODE='P0422'; END IF;
 IF expected<>current_revision THEN RETURN; END IF;
 original=doc;
 IF begin_target<>'' THEN idx=public.poc_care_index(doc#>'{assets,debtsBegin}',begin_target);start_row=doc#>ARRAY['assets','debtsBegin',idx::text];doc=jsonb_set(doc,'{assets,debtsBegin}',(doc#>'{assets,debtsBegin}')-idx); END IF;
 IF end_target<>'' THEN idx=public.poc_care_index(doc#>'{assets,debtsEnd}',end_target);end_row=doc#>ARRAY['assets','debtsEnd',idx::text];doc=jsonb_set(doc,'{assets,debtsEnd}',(doc#>'{assets,debtsEnd}')-idx); END IF;
 IF EXISTS(SELECT 1 FROM (VALUES(start_row),(end_row)) x(v) WHERE v IS NOT NULL AND (v ? 'source' OR coalesce(v->>'currency',v->>'waehrung','EUR')<>'EUR' OR v->>'amount' IS NULL OR v->>'amount' !~ '^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$')) THEN RAISE EXCEPTION 'Unclear source debt' USING ERRCODE='P0422'; END IF;
 principal=(coalesce(start_row,end_row)->>'amount')::numeric;remaining=(coalesce(end_row,start_row)->>'amount')::numeric;
 IF remaining>principal OR ARRAY(SELECT jsonb_object_keys(changes) ORDER BY 1)<>ARRAY['basisGezahlt','erfasstAm','glaeubiger','hauptforderung','status'] OR (changes->>'hauptforderung')::numeric<>principal OR (changes->>'basisGezahlt')::numeric<>principal-remaining OR changes->>'status'<>(CASE WHEN remaining=0 THEN 'erledigt' ELSE 'offen' END) THEN RAISE EXCEPTION 'Mismatched import' USING ERRCODE='P0422'; END IF;
 UPDATE public.poc_cases SET data=doc WHERE id=cid;
 SELECT * INTO r FROM public.poc_finance_apply(who,cid,expected,'debts','','new','add',changes,identity,mutation,reason,mirrors);
 IF r.revision IS NULL THEN RAISE EXCEPTION 'Concurrent import' USING ERRCODE='P0412'; END IF;
 UPDATE public.poc_finance_history SET before_value=public.poc_finance_state(original) WHERE case_id=cid AND mutation_id=mutation;
 INSERT INTO public.poc_finance_debt_imports VALUES(cid,mutation,who,identity,start_row,end_row,reason);
 RETURN QUERY SELECT r.revision,r.entry;
END $$;
REVOKE ALL ON public.poc_finance_debt_imports FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_finance_import_debt(text,uuid,integer,text,text,jsonb,uuid,uuid,text,jsonb) FROM PUBLIC;
COMMIT;
