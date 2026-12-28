BEGIN;
CREATE TABLE public.poc_bank_bindings(provider_key text PRIMARY KEY,case_id uuid NOT NULL REFERENCES public.poc_cases(id),account_id uuid NOT NULL,UNIQUE(case_id,account_id));
CREATE TABLE public.poc_bank_transactions(provider_key text NOT NULL REFERENCES public.poc_bank_bindings(provider_key),source_id text NOT NULL,data jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(provider_key,source_id));
CREATE FUNCTION public.poc_finance_bind(cid uuid,previous jsonb,next_value jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE old_key text; new_key text; binding public.poc_bank_bindings%ROWTYPE;
BEGIN
 old_key=coalesce(previous->>'providerKey','');new_key=coalesce(next_value->>'providerKey','');
 IF old_key<>new_key AND old_key<>'' THEN
  IF EXISTS(SELECT 1 FROM public.poc_bank_transactions WHERE provider_key=old_key) THEN RAISE EXCEPTION 'Imported transactions retain their assignment' USING ERRCODE='P0460'; END IF;
  DELETE FROM public.poc_bank_bindings WHERE provider_key=old_key AND case_id=cid AND account_id=(previous->>'__sfCareIdentity')::uuid;
 END IF;
 IF new_key='' THEN RETURN; END IF;
 IF length(new_key)>200 OR new_key !~ '\S' THEN RAISE EXCEPTION 'Invalid provider key' USING ERRCODE='P0422'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bank-account:'||new_key,0));
 SELECT * INTO binding FROM public.poc_bank_bindings WHERE provider_key=new_key;
 IF FOUND AND (binding.case_id<>cid OR binding.account_id<>(next_value->>'__sfCareIdentity')::uuid) THEN RAISE EXCEPTION 'Account already assigned' USING ERRCODE='P0460'; END IF;
 INSERT INTO public.poc_bank_bindings VALUES(new_key,cid,(next_value->>'__sfCareIdentity')::uuid) ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION public.poc_finance_bank_sync(who text,cid uuid,expected integer,provider text,transactions jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; current_revision integer; t jsonb; previous jsonb;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed OR NOT EXISTS(SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view AND can_manage FOR SHARE) THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 SELECT c.revision INTO current_revision FROM public.poc_cases c WHERE c.id=cid FOR UPDATE;
 IF expected IS NULL OR expected<1 OR expected>=2147483647 THEN RAISE EXCEPTION 'Invalid revision' USING ERRCODE='P0422'; END IF;
 IF current_revision<>expected THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.poc_bank_bindings WHERE provider_key=provider AND case_id=cid FOR UPDATE) THEN RAISE EXCEPTION 'Missing binding' USING ERRCODE='P0404'; END IF;
 IF jsonb_typeof(transactions)<>'array' OR jsonb_array_length(transactions)>5000 THEN RAISE EXCEPTION 'Invalid batch' USING ERRCODE='P0422'; END IF;
 FOR t IN SELECT value FROM jsonb_array_elements(transactions) LOOP
  IF ARRAY(SELECT jsonb_object_keys(t) ORDER BY 1)<>ARRAY['amount','bookingDate','counterparty','currency','id','purpose','valueDate'] OR EXISTS(SELECT 1 FROM jsonb_each(t) p WHERE jsonb_typeof(p.value)<>'string') OR coalesce(t->>'id','')='' OR length(t->>'id')>200 OR t->>'currency'<>'EUR' OR t->>'amount' !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$' OR t->>'bookingDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR t->>'valueDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR public.poc_care_day(t->>'bookingDate') IS NULL OR public.poc_care_day(t->>'valueDate') IS NULL THEN RAISE EXCEPTION 'Invalid transaction' USING ERRCODE='P0422'; END IF;
  SELECT data INTO previous FROM public.poc_bank_transactions WHERE provider_key=provider AND source_id=t->>'id';
  IF previous IS NOT NULL AND previous<>t THEN RAISE EXCEPTION 'Provider identity has changed content' USING ERRCODE='P0460'; END IF;
  INSERT INTO public.poc_bank_transactions(provider_key,source_id,data) VALUES(provider,t->>'id',t) ON CONFLICT DO NOTHING;
 END LOOP;
 UPDATE public.poc_cases SET revision=expected+1 WHERE id=cid;
 RETURN expected+1;
END $$;
REVOKE ALL ON public.poc_bank_bindings,public.poc_bank_transactions FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_finance_bank_sync(text,uuid,integer,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_finance_bind(uuid,jsonb,jsonb) FROM PUBLIC;
COMMIT;
