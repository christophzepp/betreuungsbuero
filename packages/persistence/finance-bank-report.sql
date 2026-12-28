-- Case accounting never reads the office ledger. Recheck bank rights on every
-- projection, including previously generated, queued or archived PDF outputs.
CREATE OR REPLACE FUNCTION public.poc_bank_report_visible(who text,cid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.poc_case_capability(who,'viewCases')
    AND public.poc_case_capability(who,'viewFinance')
    AND public.poc_case_capability(who,'viewBankData')
    AND public.poc_catalog_case(cid)
    AND EXISTS(SELECT 1 FROM public.poc_access a JOIN public.poc_bank_grants g ON g.actor=a.actor AND g.can_view
      WHERE a.actor=who AND a.case_id=cid)
$$;

CREATE OR REPLACE FUNCTION public.poc_pdf_visible(who text,c uuid,i uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_pdf_exports e JOIN public.poc_access a ON a.case_id=e.case_id AND a.actor=who
   WHERE e.id=i AND e.case_id=c
   AND (e.snapshot#>>'{source,kind}'<>'archive' OR public.poc_file_allowed(who,c::text,(e.snapshot#>>'{source,id}')::uuid,false))
   AND (e.snapshot#>>'{source,kind}'<>'finance' OR EXISTS(
     SELECT 1 FROM public.poc_finance_snapshots s WHERE s.case_id=c AND s.id::text=e.snapshot#>>'{source,id}'
      AND (NOT s.data ? 'bankPeriod' OR public.poc_bank_report_visible(who,c)))))
$$;

CREATE OR REPLACE FUNCTION public.poc_bank_report_freeze(who text,cid uuid,expected integer,sid uuid,
 last_day text,caption text,selection jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE first_day text=selection->>'from'; picked jsonb; account jsonb; entries jsonb; seen text[]='{}';
 items jsonb='[]'; iban text; balances numeric; rev integer; n integer=0;
BEGIN
 IF NOT public.poc_bank_report_visible(who,cid) OR NOT public.poc_case_capability(who,'editFinance')
   OR NOT public.poc_case_capability(who,'editCases')
   OR NOT EXISTS(SELECT 1 FROM public.poc_bank_grants g WHERE g.actor=who AND g.can_view FOR SHARE) THEN
   RAISE EXCEPTION 'Missing rights' USING ERRCODE='P0403';
 END IF;
 IF public.poc_care_day(first_day) IS NULL OR first_day>last_day OR selection->>'through' IS DISTINCT FROM last_day
  OR jsonb_typeof(selection->'accounts') IS DISTINCT FROM 'array'
  OR jsonb_array_length(selection->'accounts') NOT BETWEEN 1 AND 99 THEN
   RAISE EXCEPTION 'Invalid reporting period' USING ERRCODE='P0422';
 END IF;
 -- Reuse the normal case lock, revision check, original handcash and asset
 -- snapshot. Any failure below rolls back the complete statement.
 rev=public.poc_finance_freeze(who,cid,expected,sid,last_day,caption);
 IF rev IS NULL THEN RETURN NULL; END IF;
 FOR picked IN SELECT value FROM jsonb_array_elements(selection->'accounts') LOOP
   SELECT b INTO account FROM public.poc_cases c CROSS JOIN LATERAL jsonb_array_elements(c.data->'banks') b
      JOIN public.poc_bank_bindings binding ON binding.account_id::text=b->>'__sfCareIdentity'
        AND binding.provider_key=b->>'providerKey' AND binding.case_id=cid
     WHERE c.id=cid AND b->>'__sfCareIdentity'=picked->>'id';
   iban=upper(regexp_replace(account->>'iban','\s','','g'));
   IF account IS NULL OR coalesce(iban,'')='' OR iban=ANY(seen) OR picked->'checked' IS DISTINCT FROM 'true'::jsonb
       OR coalesce(picked->>'openingBalance','') !~ '^-?(0|[1-9][0-9]{0,14})[.][0-9]{2}$'
       OR coalesce(picked->>'closingBalance','') !~ '^-?(0|[1-9][0-9]{0,14})[.][0-9]{2}$'
       OR jsonb_typeof(picked->'receipts') IS DISTINCT FROM 'array' THEN
     RAISE EXCEPTION 'Invalid account' USING ERRCODE='P0422';
   END IF;
   seen=array_append(seen,iban);
   -- The client supplies balances and receipt references only. Reconstruct
   -- every transaction from the locked case in the same order as the preview.
   WITH ordered AS (
     SELECT t.data, row_number() OVER(ORDER BY t.data->>'bookingDate',t.source_id COLLATE "C")::int-1 AS i
       FROM public.poc_bank_transactions t WHERE t.provider_key=account->>'providerKey'
        AND t.data->>'bookingDate' BETWEEN first_day AND last_day
       ORDER BY t.data->>'bookingDate',t.source_id COLLATE "C" LIMIT 5001
   )
   SELECT coalesce(jsonb_agg(o.data||jsonb_build_object('receiptVersion',coalesce(v.id::text,''),'documentId',coalesce(v.document_id::text,'')) ORDER BY o.i),'[]'::jsonb),
     coalesce(sum((o.data->>'amount')::numeric),0)
     INTO entries,balances FROM ordered o
     LEFT JOIN public.poc_document_versions v ON v.case_id=cid AND v.state='available'
        AND v.id::text=(picked->'receipts'->>o.i) AND public.poc_case_capability(who,'viewDocuments');
   n=n+jsonb_array_length(entries);
   IF n>5000 OR picked->'receipts' IS DISTINCT FROM coalesce((SELECT jsonb_agg(e.value->'receiptVersion' ORDER BY e.ord)
      FROM jsonb_array_elements(entries) WITH ORDINALITY AS e(value,ord)),'[]'::jsonb)
       OR (picked->>'openingBalance')::numeric+balances<>(picked->>'closingBalance')::numeric THEN
     RAISE EXCEPTION 'Inconsistent statement' USING ERRCODE='P0422';
   END IF;
   items=items||jsonb_build_array(jsonb_build_object('id',picked->>'id','iban',iban,'holder',coalesce(account->>'accountHolder',''),
    'name',concat_ws(' · ',account->>'institution',iban),'institution',account->>'institution',
    'type',coalesce(account->>'type',''),'transactions',entries,'inventory',picked->'inventory',
    'openingBalance',picked->>'openingBalance','closingBalance',picked->>'closingBalance'));
 END LOOP;
 UPDATE public.poc_finance_snapshots SET data=data||jsonb_build_object('bankPeriod',
   jsonb_build_object('from',first_day,'through',last_day,'accounts',items))
   WHERE case_id=cid AND id=sid;
 RETURN rev;
END $$;
REVOKE ALL ON FUNCTION public.poc_bank_report_visible(text,uuid),public.poc_bank_report_freeze(text,uuid,integer,uuid,text,text,jsonb) FROM PUBLIC;
