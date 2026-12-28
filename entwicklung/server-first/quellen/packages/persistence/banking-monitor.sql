-- One statement snapshot. Scopes are reconstructed from grants on every call.
CREATE OR REPLACE FUNCTION public.poc_banking_rows(who text,include_office boolean,desk boolean,subject uuid,
 target text,first_day text,last_day text)
RETURNS TABLE(data jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH visible AS (
  SELECT x.* FROM public.poc_banking_inventory(who,include_office) x
  WHERE x.office=desk AND x.cid=subject AND x.entry=target
 )
 SELECT t.data FROM visible x JOIN public.poc_bank_bindings b ON NOT desk
  AND b.case_id=subject AND 'ref:'||b.account_id=target AND b.provider_key=x.provider
  JOIN public.poc_bank_transactions t ON t.provider_key=b.provider_key
 WHERE t.data->>'bookingDate' BETWEEN first_day AND last_day
 UNION ALL
 SELECT r.data FROM visible x JOIN public.poc_office_bank_rows r ON desk AND r.account_id=subject
 WHERE r.data->>'bookingDate' BETWEEN first_day AND last_day
$$;

CREATE OR REPLACE FUNCTION public.poc_banking_overview(who text,include_office boolean,first_day text,last_day text,today date)
RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT to_jsonb(x)||jsonb_build_object(
   'canPay', x.manager AND public.poc_case_capability(who,'initiatePayments') AND EXISTS(
     SELECT 1 FROM public.poc_bank_payment_grants WHERE actor=who AND can_pay),
   'events',coalesce((
      SELECT jsonb_agg(jsonb_build_object('kind',l.kind,'seq',l.seq::text,'at',l.recorded_at,'item',l.item)
        ORDER BY l.seq DESC)
      FROM public.poc_banking_log l WHERE l.owner_id=x.cid AND l.office=x.office
        AND l.account=x.entry AND l.iban=x.iban AND (l.kind NOT IN ('alias','suggest') OR l.actor=who)
   ),'[]'),
   'periodCount',ledger.n,'movement',ledger.movement::text,'recent',coalesce(ledger.recent,'[]'),
   'report',NOT x.office AND EXISTS(
     SELECT 1 FROM public.poc_finance_snapshots s WHERE s.case_id=x.cid
       AND s.data#>>'{bankPeriod,from}'<=first_day AND s.data#>>'{bankPeriod,through}'>=last_day
       AND EXISTS(SELECT 1 FROM jsonb_array_elements(s.data#>'{bankPeriod,accounts}') a WHERE 'ref:'||(a->>'id')=x.entry)
   ),
   'debts',coalesce((SELECT c.data->'schuldenregulierung' FROM public.poc_cases c
     WHERE NOT x.office AND c.id=x.cid AND jsonb_typeof(c.data->'schuldenregulierung')='array'),'[]'),
   'orders',coalesce((
     SELECT jsonb_agg(jsonb_build_object('id',p.id,'payments',p.list,'state',p.state,'booking',p.booking) ORDER BY p.id)
     FROM (
       SELECT o.id,o.payments AS list,o.state,m.booking FROM public.poc_bank_orders o
         LEFT JOIN public.poc_bank_order_matches(who,x.cid) m ON m.order_id=o.id
         WHERE NOT x.office AND o.case_id=x.cid AND 'ref:'||o.account_id=x.entry AND o.provider_key=x.provider
       UNION ALL
       SELECT o.id,CASE WHEN jsonb_typeof(o.payment)='array' THEN o.payment ELSE jsonb_build_array(o.payment) END,o.state,
         (SELECT CASE WHEN count(*)=1 THEN jsonb_build_object('id',min(r.id::text),'exact',true,'date',min(r.data->>'bookingDate')) END
           FROM public.poc_office_bank_rows r WHERE r.account_id=o.account_id AND r.recipient_iban=o.payment->>'iban'
           AND r.data->>'amount'='-'||(o.payment->>'amount') AND r.end_to_end='SF'||replace(o.payment->>'id','-','')
           AND o.state IN ('submitted','unknown','settled'))
       FROM public.poc_office_bank_orders o WHERE x.office AND o.account_id=x.cid AND o.kind='transfer'
     ) p
   ),'[]'),
   'pending',CASE WHEN x.office THEN (SELECT count(*) FROM public.poc_office_bank_orders o
       WHERE o.account_id=x.cid AND o.kind<>'transfer' AND o.state='unknown')
     ELSE (SELECT count(*) FROM public.poc_fints_journal j WHERE j.case_id=x.cid AND 'ref:'||j.account_id=x.entry AND j.state='unknown') END
 )
 FROM public.poc_banking_inventory(who,include_office) x
 CROSS JOIN LATERAL (
   SELECT count(*) FILTER(WHERE dt BETWEEN first_day AND last_day) n,
    coalesce(sum((data->>'amount')::numeric) FILTER(WHERE dt BETWEEN first_day AND last_day),0) movement,
    jsonb_agg(jsonb_build_object('id',data->>'id','counterparty',left(data->>'counterparty',200),
      'purpose',left(data->>'purpose',320),'amount',data->>'amount','bookingDate',dt)
      ORDER BY dt DESC) FILTER(WHERE dt BETWEEN to_char(today-interval '4 months','YYYY-MM-DD') AND to_char(today,'YYYY-MM-DD')) recent
    FROM (SELECT data,data->>'bookingDate' dt FROM public.poc_banking_rows(who,include_office,x.office,x.cid,x.entry,
      least(first_day,to_char(today-interval '4 months','YYYY-MM-DD')),greatest(last_day,to_char(today,'YYYY-MM-DD')))) t
 ) ledger
 ORDER BY x.office,x.title,x.cid,x.entry
$$;
REVOKE ALL ON FUNCTION public.poc_banking_rows(text,boolean,boolean,uuid,text,text,text),
  public.poc_banking_overview(text,boolean,text,text,date) FROM PUBLIC;
