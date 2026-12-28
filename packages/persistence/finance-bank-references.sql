-- Keep bank-supplied debit references separate from the immutable ledger.
CREATE TABLE IF NOT EXISTS public.poc_bank_debit_references(
 provider_key text NOT NULL, source_id text NOT NULL, end_to_end text NOT NULL CHECK(length(end_to_end)<=35),
 recipient text NOT NULL CHECK(recipient ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
 PRIMARY KEY(provider_key,source_id),
 FOREIGN KEY(provider_key,source_id) REFERENCES public.poc_bank_transactions(provider_key,source_id)
);
CREATE INDEX IF NOT EXISTS poc_bank_recipient ON public.poc_bank_debit_references(provider_key,recipient,end_to_end);
REVOKE ALL ON public.poc_bank_debit_references FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.poc_bank_references_save(who text,cid uuid,target text,expected integer,refs jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s record; provider text; written integer;
BEGIN
 SELECT * INTO s FROM public.poc_fints_scope(who,cid,target,true);
 SELECT provider_key INTO provider FROM public.poc_bank_bindings
 WHERE case_id=cid AND account_id::text=s.account->>'__sfCareIdentity' AND provider_key=s.account->>'providerKey' FOR SHARE;
 IF NOT FOUND OR coalesce(s.account->>'fintsIban','')='' OR jsonb_array_length(refs) NOT BETWEEN 1 AND 10000
    OR NOT EXISTS(SELECT 1 FROM public.poc_cases WHERE id=cid AND revision=expected) THEN
    RAISE EXCEPTION 'Stale reference' USING ERRCODE='P0460';
 END IF;
 INSERT INTO public.poc_bank_debit_references(provider_key,source_id,end_to_end,recipient)
 SELECT provider,t.source_id,r->>'endToEndId',r->>'iban'
 FROM jsonb_array_elements(refs) r
 LEFT JOIN public.poc_fints_booking_links l ON l.provider_key=provider AND l.bank_id=r->>'id'
 JOIN public.poc_bank_transactions t ON t.provider_key=provider AND t.source_id=coalesce(l.source_id,r->>'id')
 WHERE r->>'id' LIKE 'ft:%' AND t.data->>'amount' LIKE '-%' AND t.data->>'currency'='EUR';
 GET DIAGNOSTICS written = ROW_COUNT;
 IF written<>jsonb_array_length(refs) THEN RAISE EXCEPTION 'Unrelated debit' USING ERRCODE='P0460'; END IF;
END $$;

-- A hint is never a payment, settlement or debt allocation. Ambiguous pairs
-- disappear, including when an overlapping period provides another candidate.
CREATE OR REPLACE FUNCTION public.poc_bank_order_matches(who text,cid uuid)
RETURNS TABLE(order_id uuid,booking jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH matches AS (
  SELECT o.id,t.source_id,t.data->>'bookingDate' AS day,r.end_to_end<>'' AS exact,
   count(*) OVER(PARTITION BY o.id) AS per_order,
   count(*) OVER(PARTITION BY t.provider_key,t.source_id) AS per_debit
  FROM public.poc_bank_orders o JOIN public.poc_bank_bindings b USING(case_id,account_id,provider_key)
  JOIN public.poc_access a ON a.case_id=o.case_id AND a.actor=who
  JOIN public.poc_bank_grants g ON g.actor=who AND g.can_view
  JOIN public.poc_bank_debit_references r ON r.provider_key=o.provider_key AND r.recipient=o.payments->0->>'iban'
  JOIN public.poc_bank_transactions t ON t.provider_key=r.provider_key AND t.source_id=r.source_id
  WHERE o.case_id=cid AND public.poc_catalog_case(cid) AND public.poc_case_capability(who,'viewCases')
   AND public.poc_case_capability(who,'viewFinance') AND public.poc_case_capability(who,'viewBankData')
   AND o.state IN ('unknown','submitted','settled') AND jsonb_array_length(o.payments)=1
   AND t.data->>'amount'='-'||(o.payments->0->>'amount')
   AND (lower(r.end_to_end)='sf'||replace(lower(o.payments->0->>'id'),'-','')
     OR (r.end_to_end='' AND (t.data->>'bookingDate')::date-(o.payments->0->>'date')::date BETWEEN 0 AND 14))
 )
 SELECT id,jsonb_build_object('id',source_id,'date',day,'exact',exact)
 FROM matches WHERE per_order=1 AND per_debit=1
$$;
REVOKE ALL ON FUNCTION public.poc_bank_references_save(text,uuid,text,integer,jsonb),public.poc_bank_order_matches(text,uuid) FROM PUBLIC;
