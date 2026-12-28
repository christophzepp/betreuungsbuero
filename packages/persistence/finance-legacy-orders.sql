-- Original orders are immutable history, never a source for the payment dispatcher.
CREATE TABLE public.poc_bank_legacy_orders(key text PRIMARY KEY CHECK(key ~ '^[a-f0-9]{64}$'),import_identity text NOT NULL REFERENCES public.poc_bank_imports(identity) DEFERRABLE INITIALLY DEFERRED,kind text NOT NULL CHECK(kind IN('order','recurring')),legacy_id text NOT NULL,case_id uuid NOT NULL REFERENCES public.poc_cases(id),value jsonb NOT NULL CHECK(jsonb_typeof(value)='object'));
CREATE INDEX ON public.poc_bank_legacy_orders(case_id,key);
REVOKE ALL ON public.poc_bank_legacy_orders FROM PUBLIC;
CREATE FUNCTION public.poc_bank_legacy_orders_read(who text,cid uuid,after_key text) RETURNS TABLE(key text,kind text,legacy_id text,case_id uuid,value jsonb) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF after_key IS NULL OR after_key<>'' AND after_key !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='P0422';END IF;
 IF NOT public.poc_catalog_case(cid) OR NOT EXISTS(SELECT 1 FROM public.poc_access a WHERE a.actor=who AND a.case_id=cid) THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0404';END IF;
 IF NOT public.poc_case_capability(who,'viewCases') OR NOT public.poc_case_capability(who,'viewFinance') OR NOT public.poc_case_capability(who,'viewBankData') OR NOT EXISTS(SELECT 1 FROM public.poc_bank_grants g WHERE g.actor=who AND g.can_view) THEN RAISE EXCEPTION 'Bank denied' USING ERRCODE='P0403';END IF;
 RETURN QUERY SELECT h.key,h.kind,h.legacy_id,h.case_id,h.value FROM public.poc_bank_legacy_orders h WHERE h.case_id=cid AND h.key>after_key ORDER BY h.key LIMIT 51;
END $$;
REVOKE ALL ON FUNCTION public.poc_bank_legacy_orders_read(text,uuid,text) FROM PUBLIC;
