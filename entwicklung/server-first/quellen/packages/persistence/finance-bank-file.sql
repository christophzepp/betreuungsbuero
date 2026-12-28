-- A statement may identify a posting already held under another source id.
-- Keep both original identities, but only one ledger row per matched pair.
CREATE TABLE IF NOT EXISTS public.poc_bank_file_links(
 provider_key text NOT NULL, source_id text NOT NULL, format text NOT NULL CHECK(format IN ('camt','mt940')),
 incoming jsonb NOT NULL, file_id text GENERATED ALWAYS AS (incoming->>'id') STORED NOT NULL,
 actor text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(provider_key,file_id), UNIQUE(provider_key,format,source_id),
 FOREIGN KEY(provider_key,source_id) REFERENCES public.poc_bank_transactions(provider_key,source_id)
);
REVOKE ALL ON public.poc_bank_file_links FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.poc_bank_file_link(who text,cid uuid,target text,expected integer,hash text,links jsonb,entries jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s record; b public.poc_bank_bindings; pair jsonb; original jsonb; row_data jsonb; fmt text;
BEGIN
 SELECT * INTO s FROM public.poc_fints_scope(who,cid,target,true);
 SELECT * INTO b FROM public.poc_bank_bindings WHERE case_id=cid AND account_id::text=s.account->>'__sfCareIdentity'
   AND provider_key=s.account->>'providerKey' FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.poc_cases WHERE id=cid AND revision=expected)
  OR jsonb_array_length(links) NOT BETWEEN 1 AND 5000 OR jsonb_array_length(entries)>5000 THEN
  RAISE EXCEPTION 'Stale statement' USING ERRCODE='P0460';
 END IF;
 SELECT format INTO fmt FROM public.poc_bank_statement_files WHERE case_id=cid AND digest=hash AND entry='ref:'||b.account_id::text FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wrong statement' USING ERRCODE='P0460'; END IF;
 FOR pair IN SELECT value FROM jsonb_array_elements(links) LOOP
  row_data=pair->'incoming';
  SELECT data INTO original FROM public.poc_bank_transactions WHERE provider_key=b.provider_key AND source_id=pair->>'sourceId';
  IF NOT FOUND OR split_part(row_data->>'id',':',1) IS DISTINCT FROM fmt OR original->>'amount' IS DISTINCT FROM row_data->>'amount'
    OR original->>'bookingDate' IS DISTINCT FROM row_data->>'bookingDate' OR original->>'currency' IS DISTINCT FROM row_data->>'currency'
    OR split_part(original->>'id',':',1)=fmt
    OR EXISTS(SELECT 1 FROM public.poc_bank_transactions WHERE provider_key=b.provider_key AND source_id=row_data->>'id') THEN
   RAISE EXCEPTION 'Unrelated booking' USING ERRCODE='P0460';
  END IF;
  INSERT INTO public.poc_bank_file_links(provider_key,source_id,format,incoming,actor)
   VALUES(b.provider_key,pair->>'sourceId',fmt,row_data,who) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'Already linked' USING ERRCODE='P0460'; END IF;
 END LOOP;
 UPDATE public.poc_bank_statement_files SET transactions=entries WHERE case_id=cid AND digest=hash AND actor=who;
END $$;
REVOKE ALL ON FUNCTION public.poc_bank_file_link(text,uuid,text,integer,text,jsonb,jsonb) FROM PUBLIC;

-- Upgrade installations created before verified file accounts could use FinTS.
CREATE OR REPLACE FUNCTION public.poc_bank_order_change(who text,cid uuid,expected integer,oid uuid,action text,account text,payments jsonb,note text,token uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; rev integer; a jsonb; o public.poc_bank_orders%ROWTYPE; next_state text; provider text;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed OR NOT EXISTS(SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view AND can_manage FOR SHARE) OR NOT EXISTS(SELECT 1 FROM public.poc_bank_payment_grants WHERE actor=who AND can_pay FOR SHARE) THEN RAISE EXCEPTION 'Payment denied' USING ERRCODE='P0403'; END IF;
 SELECT revision INTO rev FROM public.poc_cases WHERE id=cid FOR UPDATE;
 IF expected IS NULL OR expected<1 OR expected>=2147483647 OR oid IS NULL OR action IS NULL OR note IS NULL OR length(note)>2000 THEN RAISE EXCEPTION 'Invalid order' USING ERRCODE='P0422'; END IF;
 IF rev<>expected THEN RETURN NULL; END IF;
 SELECT * INTO o FROM public.poc_bank_orders WHERE case_id=cid AND id=oid FOR UPDATE;
 IF action='create' THEN
  IF o.id IS NOT NULL THEN RAISE EXCEPTION 'Order already exists' USING ERRCODE='P0460'; END IF;
  SELECT data->'banks'->public.poc_care_index(data->'banks',account) INTO a FROM public.poc_cases WHERE id=cid;
  SELECT provider_key INTO provider FROM public.poc_bank_bindings WHERE case_id=cid AND account_id=(a->>'__sfCareIdentity')::uuid FOR SHARE;
  IF provider IS NULL OR (provider LIKE 'file:%' AND (coalesce(a->>'fintsIban','')='' OR provider IS DISTINCT FROM 'file:'||(a->>'fintsIban'))) OR jsonb_typeof(payments) IS DISTINCT FROM 'array' OR jsonb_array_length(payments) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Payment account unavailable' USING ERRCODE='P0422'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(payments) p WHERE p->>'debtorIban' IS DISTINCT FROM upper(regexp_replace(a->>'iban','\s','','g')) OR p->>'amount' !~ '^(0|[1-9][0-9]{0,8})\.[0-9]{2}$' OR (p->>'amount')::numeric<=0 OR public.poc_care_day(p->>'date') IS NULL) THEN RAISE EXCEPTION 'Payment account or amount mismatch' USING ERRCODE='P0422'; END IF;
  INSERT INTO public.poc_bank_orders(case_id,id,account_id,provider_key,state,payments,created_by,note) VALUES(cid,oid,(a->>'__sfCareIdentity')::uuid,provider,'draft',payments,who,note);next_state='draft';
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(payments) p JOIN public.poc_bank_payment_identities i ON i.provider_key=provider AND i.payment_id=(p->>'id')::uuid) THEN RAISE EXCEPTION 'Payment identity already assigned' USING ERRCODE='P0460'; END IF;
  INSERT INTO public.poc_bank_payment_identities SELECT provider,(p->>'id')::uuid,oid FROM jsonb_array_elements(payments) p;
 ELSE
  IF o.id IS NULL THEN RAISE EXCEPTION 'Missing order' USING ERRCODE='P0404'; END IF;
  IF action='approve' AND o.state='draft' THEN next_state='approved';
  ELSIF action='cancel' AND o.state IN ('draft','approved') AND note ~ '\S' THEN next_state='cancelled';
  ELSIF action='submit' AND o.state='approved' AND token IS NOT NULL THEN next_state='unknown';
  ELSIF action='resolve' AND o.state IN ('unknown','submitted') AND note ~ '\S' THEN next_state='settled';
  ELSE RAISE EXCEPTION 'Unsafe order transition' USING ERRCODE='P0460'; END IF;
  UPDATE public.poc_bank_orders SET state=next_state,note=poc_bank_order_change.note,claim_token=coalesce(token,claim_token),submitted_by=CASE WHEN action='submit' THEN who ELSE submitted_by END WHERE case_id=cid AND id=oid;
 END IF;
 UPDATE public.poc_cases SET revision=expected+1 WHERE id=cid;
 INSERT INTO public.poc_bank_order_history(case_id,order_id,revision,actor,action,details) VALUES(cid,oid,expected+1,who,action,jsonb_build_object('state',next_state,'note',note));
 RETURN expected+1;
END $$;
