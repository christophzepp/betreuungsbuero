-- Narrow, account-bound projection. Never persist login IDs, TAN data or bank response bodies.
CREATE TABLE IF NOT EXISTS public.poc_banking_log(
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id uuid NOT NULL, office boolean NOT NULL, account text NOT NULL, iban text NOT NULL,
 actor text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 kind text NOT NULL CHECK(kind IN ('connect','sync','alias','suggest','expect','remove','decision','verify')),
 item jsonb NOT NULL CHECK(jsonb_typeof(item)='object')
);
CREATE INDEX IF NOT EXISTS poc_banking_log_scope ON public.poc_banking_log(owner_id,office,account,iban,kind,seq DESC);
REVOKE ALL ON public.poc_banking_log FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.poc_banking_inventory(who text,include_office boolean)
RETURNS TABLE(cid uuid,office boolean,entry text,title text,revision integer,iban text,institution text,
 balance text,day text,bound boolean,provider text,manager boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT c.id,false,coalesce('ref:'||(b->>'__sfCareIdentity'),(n-1)::text),c.title,c.revision,
  upper(regexp_replace(coalesce(b->>'iban',''),'\s','','g')),coalesce(b->>'institution',''),
  coalesce(b->>'balance',''),coalesce(b->>'balanceDate',''),coalesce(b->>'fintsIban','')<>'',
  coalesce(b->>'providerKey',''),g.can_manage AND a.can_write AND public.poc_case_capability(who,'editFinance')
    AND public.poc_case_capability(who,'editCases') AND public.poc_case_capability(who,'manageBankConnections')
 FROM public.poc_access a JOIN public.poc_cases c ON c.id=a.case_id JOIN public.poc_bank_grants g ON g.actor=a.actor AND g.can_view
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.data->'banks')='array'
    THEN c.data->'banks' ELSE '[]' END) WITH ORDINALITY AS z(b,n)
 WHERE a.actor=who AND public.poc_bank_report_visible(who,c.id) AND c.catalog_archived_at IS NULL
 UNION ALL
 SELECT o.id,true,'ref:'||o.id,'Büro · '||o.holder,o.revision,o.iban,o.institution,
  o.balance,o.balance_day,o.bound,CASE WHEN o.bound THEN 'fints:'||o.iban ELSE '' END,
  g.can_manage AND public.poc_office_allowed(who,'transaction',who,true)
   AND public.poc_case_capability(who,'editFinance') AND public.poc_case_capability(who,'manageBankConnections')
 FROM public.poc_office_bank_accounts o JOIN public.poc_bank_grants g ON g.actor=who AND g.can_view
 WHERE include_office AND NOT o.retired AND EXISTS(SELECT 1 FROM public.poc_office_grants j WHERE j.actor=who AND j.enabled)
 AND public.poc_office_allowed(who,'transaction',who,false) AND public.poc_case_capability(who,'viewFinance')
 AND public.poc_case_capability(who,'viewBankData') AND public.poc_case_capability(who,'menuOfficeFinance')
 AND public.poc_case_capability(who,'menuOfficeOrganization')
$$;
REVOKE ALL ON FUNCTION public.poc_banking_inventory(text,boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.poc_banking_record(who text,desk boolean,subject uuid,target text,op text,details jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a record; other record; payload jsonb; current_seq bigint;
BEGIN
 IF desk THEN
   PERFORM public.poc_office_register_lock(who);
   PERFORM 1 FROM public.poc_office_bank_accounts WHERE id=subject FOR SHARE;
 ELSE
   PERFORM 1 FROM public.poc_access WHERE actor=who AND case_id=subject AND can_write FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'No grant' USING ERRCODE='P0403'; END IF;
   PERFORM 1 FROM public.poc_cases WHERE id=subject FOR SHARE;
 END IF;
 IF op='connect' AND NOT desk AND target ~ '^[0-9]+$' THEN
   SELECT x.entry INTO STRICT target FROM public.poc_banking_inventory(who,false) x
     WHERE x.cid=subject AND x.iban=details->>'iban' AND x.bound;
 END IF;
 SELECT * INTO a FROM public.poc_banking_inventory(who,desk) x
  WHERE x.office=desk AND x.cid=subject AND x.entry=target AND x.manager;
 IF NOT FOUND OR a.iban IS DISTINCT FROM details->>'iban' OR a.iban !~ '^DE[0-9]{20}$' THEN
  RAISE EXCEPTION 'No banking account' USING ERRCODE='P0403';
 END IF;
 IF op IN ('connect','sync') THEN
   IF NOT a.bound THEN RAISE EXCEPTION 'Binding changed' USING ERRCODE='P0412'; END IF;
   payload=details-'availableIbans'-'iban';
   IF op='connect' AND jsonb_typeof(details->'availableIbans')='array' THEN
    -- Do not store the list received from the bank. Retain only the positive
    -- suggestions already visible to the same manager in the same scope.
    FOR other IN SELECT * FROM public.poc_banking_inventory(who,desk) x WHERE x.office=desk
      AND x.manager AND NOT x.bound AND x.iban<>a.iban AND x.iban ~ '^DE[0-9]{20}$'
      AND (details->'availableIbans') ? x.iban LOOP
      INSERT INTO public.poc_banking_log(owner_id,office,account,iban,actor,kind,item)
        VALUES(other.cid,desk,other.entry,other.iban,who,'suggest','{}');
    END LOOP;
   END IF;
 ELSE
   PERFORM pg_advisory_xact_lock(hashtextextended('center:'||subject::text||target,0));
   SELECT coalesce(max(seq),0) INTO current_seq FROM public.poc_banking_log l
     WHERE l.owner_id=subject AND l.office=desk AND l.account=target AND l.iban=a.iban
       AND (l.kind NOT IN ('alias','suggest') OR l.actor=who);
   IF a.revision IS DISTINCT FROM (details->>'revision')::int OR current_seq IS DISTINCT FROM (details->>'seq')::bigint
    THEN RAISE EXCEPTION 'Stale account' USING ERRCODE='P0412'; END IF;
   IF op NOT IN ('alias','expect','remove','decision','verify') THEN RAISE EXCEPTION 'Unsupported' USING ERRCODE='P0422'; END IF;
   IF op='decision' THEN
    IF NOT (public.poc_case_capability(who,'initiatePayments') AND EXISTS(
         SELECT 1 FROM public.poc_bank_payment_grants WHERE actor=who AND can_pay))
       OR NOT EXISTS(
        SELECT 1 FROM public.poc_bank_orders o WHERE NOT desk AND o.case_id=subject AND 'ref:'||o.account_id=target
         AND o.id::text=($6->>'id') AND o.state IN ('submitted','unknown','settled')
        UNION ALL SELECT 1 FROM public.poc_office_bank_orders o WHERE desk AND o.account_id=subject AND o.kind='transfer'
         AND o.id::text=($6->>'id') AND o.state IN ('submitted','unknown','settled')
       ) THEN RAISE EXCEPTION 'Payment denied' USING ERRCODE='P0403'; END IF;
   END IF;
   payload=details-'revision'-'seq'-'iban';
 END IF;
 INSERT INTO public.poc_banking_log(owner_id,office,account,iban,actor,kind,item)
 VALUES(subject,desk,target,a.iban,who,op,payload);
END $$;
REVOKE ALL ON FUNCTION public.poc_banking_record(text,boolean,uuid,text,text,jsonb) FROM PUBLIC;
