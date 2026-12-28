-- A return to a previously used Hibiscus account changes only the active
-- transport. The original binding, source IDs, audit and orders stay intact.
CREATE TABLE IF NOT EXISTS public.poc_hibiscus_returns(
 case_id uuid NOT NULL REFERENCES public.poc_cases, account_id uuid NOT NULL, provider_key text NOT NULL,
 iban text NOT NULL, actor text NOT NULL, revision integer NOT NULL, mutation_id uuid NOT NULL,
 at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(case_id,revision)
);
CREATE TABLE IF NOT EXISTS public.poc_hibiscus_links(
 provider_key text NOT NULL, source_id text NOT NULL, incoming jsonb NOT NULL,
 incoming_id text GENERATED ALWAYS AS (incoming->>'id') STORED NOT NULL,
 PRIMARY KEY(provider_key,source_id), UNIQUE(provider_key,incoming_id),
 FOREIGN KEY(provider_key,source_id) REFERENCES public.poc_bank_transactions
);
REVOKE ALL ON public.poc_hibiscus_returns,public.poc_hibiscus_links FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.poc_hibiscus_return(who text,cid uuid,target text,expected integer,
 mutation uuid DEFAULT NULL,verified_key text DEFAULT NULL,verified_iban text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a jsonb; aid uuid; provider text; number_iban text; rev integer;
BEGIN
 SELECT account INTO a FROM public.poc_fints_scope(who,cid,target,mutation IS NOT NULL);
 IF NOT public.poc_case_capability(who,'viewCases') OR NOT public.poc_case_capability(who,'editCases')
 THEN RAISE EXCEPTION 'Missing access' USING ERRCODE='P0403'; END IF;
 SELECT revision INTO rev FROM public.poc_cases WHERE id=cid;
 IF rev IS DISTINCT FROM expected THEN RETURN NULL; END IF;
 provider=a->>'providerKey'; aid=(a->>'__sfCareIdentity')::uuid; number_iban=upper(regexp_replace(a->>'iban','\s','','g'));
 IF aid IS NULL OR target IS DISTINCT FROM 'ref:'||aid::text OR coalesce(provider,'') !~ '^hibiscus:[1-9][0-9]*$'
    OR coalesce(number_iban,'') !~ '^DE[0-9]{20}$' OR a->>'fintsIban' IS DISTINCT FROM number_iban
    OR NOT EXISTS(SELECT 1 FROM public.poc_bank_bindings WHERE case_id=cid AND account_id=aid AND provider_key=provider FOR SHARE)
    OR NOT (EXISTS(SELECT 1 FROM public.poc_finance_history h WHERE h.case_id=cid AND h.section='accounts'
       AND h.before_record->>'__sfCareIdentity'=aid::text AND h.before_record->>'providerKey'=provider
       AND upper(regexp_replace(h.before_record->>'iban','\s','','g'))=number_iban
       AND coalesce(h.before_record->>'fintsIban','')='' AND h.after_record->>'fintsIban'=number_iban)
      OR EXISTS(SELECT 1 FROM public.poc_bank_import_accounts WHERE case_id=cid AND account_id=aid AND provider_key=provider
       AND upper(regexp_replace(original->>'iban','\s','','g'))=number_iban))
 THEN RAISE EXCEPTION 'No earlier binding' USING ERRCODE='P0460'; END IF;
 IF EXISTS(SELECT 1 FROM public.poc_bank_orders WHERE case_id=cid AND account_id=aid AND state NOT IN ('settled','cancelled'))
 OR EXISTS(SELECT 1 FROM public.poc_fints_journal WHERE (case_id=cid AND account_id=aid OR iban=number_iban) AND state='unknown')
 THEN RAISE EXCEPTION 'Open orders' USING ERRCODE='P0461'; END IF;
 IF mutation IS NULL THEN RETURN jsonb_build_object('providerAccountKey',provider,'iban',number_iban); END IF;
 IF provider IS DISTINCT FROM verified_key OR number_iban IS DISTINCT FROM verified_iban
 THEN RAISE EXCEPTION 'Provider changed' USING ERRCODE='P0460'; END IF;
 INSERT INTO public.poc_hibiscus_returns(case_id,account_id,provider_key,iban,actor,revision,mutation_id)
 VALUES(cid,aid,provider,number_iban,who,rev+1,mutation);
 SELECT revision INTO rev FROM public.poc_finance_apply(who,cid,expected,'accounts','',target,'change',
  '{"fintsIban":""}',aid,mutation,'FinTS deaktiviert. Bisherige Hibiscus-Verbindung und IBAN geprüft.','{}');
 IF rev IS NULL THEN RAISE EXCEPTION 'Missing confirmation' USING ERRCODE='P0460'; END IF;
 RETURN to_jsonb(rev);
END $$;

-- Guard against clearing or replacing the confirmation by the generic account editor.
CREATE OR REPLACE FUNCTION public.poc_hibiscus_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; replacement jsonb;
BEGIN
 IF NEW.data->'banks' IS NOT DISTINCT FROM OLD.data->'banks' OR jsonb_typeof(OLD.data->'banks') IS DISTINCT FROM 'array'
 THEN RETURN NEW; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(OLD.data->'banks') WHERE coalesce(value->>'fintsIban','')<>''
 LOOP
  SELECT value INTO replacement FROM jsonb_array_elements(NEW.data->'banks') WHERE value->>'__sfCareIdentity'=item->>'__sfCareIdentity';
  IF replacement IS NULL OR replacement->>'providerKey' IS DISTINCT FROM item->>'providerKey'
    OR upper(regexp_replace(replacement->>'iban','\s','','g')) IS DISTINCT FROM item->>'fintsIban'
    OR (replacement->>'fintsIban' IS DISTINCT FROM item->>'fintsIban' AND
      NOT EXISTS(SELECT 1 FROM public.poc_hibiscus_returns r WHERE r.case_id=OLD.id AND r.revision=NEW.revision
       AND r.account_id::text=item->>'__sfCareIdentity' AND r.iban=item->>'fintsIban' AND r.provider_key=item->>'providerKey'
       AND NEW.revision=OLD.revision+1 AND replacement->>'fintsIban'=''))
  THEN RAISE EXCEPTION 'Protected binding' USING ERRCODE='P0460'; END IF;
 END LOOP;
 -- Restoring Hibiscus leaves a historically linked account. Reconnecting
 -- FinTS for that same IBAN remains possible, repurposing the account does not.
 IF EXISTS(SELECT 1 FROM public.poc_hibiscus_returns r WHERE r.case_id=OLD.id
    AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.data->'banks') n WHERE
      n->>'__sfCareIdentity'=r.account_id::text AND n->>'providerKey'=r.provider_key
      AND upper(regexp_replace(n->>'iban','\s','','g'))=r.iban AND coalesce(n->>'fintsIban','') IN ('',r.iban)))
 THEN RAISE EXCEPTION 'Protected historical binding' USING ERRCODE='P0460'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER poc_hibiscus_guard BEFORE UPDATE OF data ON public.poc_cases
 FOR EACH ROW EXECUTE FUNCTION public.poc_hibiscus_guard();

CREATE OR REPLACE FUNCTION public.poc_hibiscus_link(who text,cid uuid,target text,expected integer,pairs jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a jsonb; provider text; pair jsonb; t jsonb;
BEGIN
 SELECT account INTO a FROM public.poc_fints_scope(who,cid,target,true);
 provider=a->>'providerKey';
 IF coalesce(provider,'') !~ '^hibiscus:[1-9][0-9]*$' OR coalesce(a->>'fintsIban','')<>''
  OR NOT EXISTS(SELECT 1 FROM public.poc_cases WHERE id=cid AND revision=expected)
  OR NOT EXISTS(SELECT 1 FROM public.poc_bank_bindings WHERE case_id=cid AND account_id::text=a->>'__sfCareIdentity' AND provider_key=provider)
  OR jsonb_array_length(pairs) NOT BETWEEN 1 AND 5000
 THEN RAISE EXCEPTION 'Invalid account' USING ERRCODE='P0460'; END IF;
 FOR pair IN SELECT value FROM jsonb_array_elements(pairs) LOOP
  t=pair->'incoming';
  IF coalesce(t->>'id','') NOT LIKE 'hx:_%' OR t->>'currency' IS DISTINCT FROM 'EUR'
   OR EXISTS(SELECT 1 FROM public.poc_bank_transactions WHERE provider_key=provider AND source_id=t->>'id')
   OR NOT EXISTS(SELECT 1 FROM public.poc_bank_transactions WHERE provider_key=provider AND source_id=pair->>'sourceId'
      AND source_id NOT LIKE 'hx:%' AND data->>'amount'=t->>'amount' AND data->>'bookingDate'=t->>'bookingDate')
  THEN RAISE EXCEPTION 'Invalid booking' USING ERRCODE='P0460'; END IF;
  INSERT INTO public.poc_hibiscus_links(provider_key,source_id,incoming) VALUES(provider,pair->>'sourceId',t);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.poc_hibiscus_return(text,uuid,text,integer,uuid,text,text),public.poc_hibiscus_guard(),
 public.poc_hibiscus_link(text,uuid,text,integer,jsonb) FROM PUBLIC;

-- Legacy SQLite text is stored in the signed-off import plan as exact UTF-8 bytes.
-- Do not expose the plans or raw bank responses to the runtime role.
CREATE OR REPLACE FUNCTION public.poc_hibiscus_cell(cell jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE cell->>'type' WHEN 'integer' THEN cell->>'value'
  WHEN 'text' THEN convert_from(decode(cell->>'value','hex'),'UTF8') END
$$;
CREATE OR REPLACE FUNCTION public.poc_hibiscus_office_history(who text,start_at integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM public.poc_office_register_lock(who);
 IF public.poc_office_allowed(who,'transaction',who,false) IS NOT TRUE
   OR NOT public.poc_case_capability(who,'viewFinance') OR NOT public.poc_case_capability(who,'viewBankData')
   OR NOT EXISTS(SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view FOR SHARE)
 THEN RAISE EXCEPTION 'Office archive denied' USING ERRCODE='P0403'; END IF;
 IF start_at IS NULL OR start_at<0 OR start_at>100000000 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='P0422'; END IF;
 -- Both first imports and signed-off supplements keep the source. Never turn
 -- an absent case reference alone into permission to see a bank instruction.
 WITH imported AS (
  SELECT i.at,i.identity,r->>'table' AS source,r->'values' AS v
  FROM public.poc_bank_imports i CROSS JOIN LATERAL
   jsonb_array_elements(coalesce(i.plan->'sourceRows',i.plan#>'{source,plan,sourceRows}','[]')) r
 ), identified AS (
  SELECT *,upper(regexp_replace(public.poc_hibiscus_cell(v->(CASE source WHEN 'bank_accounts_discovered' THEN 'iban'
    WHEN 'bank_transactions' THEN 'account_iban' ELSE 'konto_iban' END)),'\s','','g')) AS iban,
    public.poc_hibiscus_cell(v->'id') AS source_id,public.poc_hibiscus_cell(v->'hibiscus_id') AS hx FROM imported
 ), accounts AS (
  SELECT i.* FROM identified i WHERE i.source='bank_accounts_discovered'
   AND i.iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' AND i.hx ~ '^[1-9][0-9]*$'
   AND public.poc_hibiscus_cell(i.v->'enabled')='1' AND public.poc_hibiscus_cell(i.v->'connection_id')='hibiscus-gateway'
   AND public.poc_hibiscus_cell(i.v->'case_assignment_mode')='manual'
   AND (i.v->'manual_case_id'->>'type'='null' OR public.poc_hibiscus_cell(i.v->'manual_case_id')='')
   AND NOT EXISTS(SELECT 1 FROM identified e WHERE e.source='bank_accounts_discovered' AND (e.iban=i.iban OR e.hx=i.hx)
    AND (e.hx IS DISTINCT FROM i.hx OR e.iban IS DISTINCT FROM i.iban OR e.source_id IS DISTINCT FROM i.source_id
     OR public.poc_hibiscus_cell(e.v->'case_assignment_mode') IS DISTINCT FROM 'manual'
     OR coalesce(public.poc_hibiscus_cell(e.v->'manual_case_id'),'')<>''))
   AND NOT EXISTS(SELECT 1 FROM public.poc_bank_bindings b WHERE b.provider_key='hibiscus:'||i.hx)
   AND NOT EXISTS(SELECT 1 FROM public.poc_cases c CROSS JOIN LATERAL jsonb_array_elements(
     CASE WHEN jsonb_typeof(c.data->'banks')='array' THEN c.data->'banks' ELSE '[]' END) b
     WHERE upper(regexp_replace(b->>'iban','\s','','g'))=i.iban)
 ), eligible AS (
  SELECT DISTINCT ON (i.iban,i.source,i.source_id) i.*
  FROM identified i JOIN accounts a USING(identity,iban)
  WHERE coalesce(i.source_id,'')<>'' AND
   (i.source='bank_accounts_discovered' OR i.source='bank_transactions' AND public.poc_hibiscus_cell(i.v->'connection_id')='hibiscus-gateway'
    OR i.source IN ('bank_payment_orders','bank_recurring_payments')
     AND (i.v->'case_id'->>'type'='null' OR public.poc_hibiscus_cell(i.v->'case_id')=''))
  ORDER BY i.iban,i.source,i.source_id,i.at DESC,i.identity DESC
 ), page AS (
  SELECT * FROM eligible ORDER BY iban,source,source_id LIMIT 51 OFFSET start_at
 )
 SELECT jsonb_agg(jsonb_build_object('iban',iban,'source',source,'id',source_id,
   'day',public.poc_hibiscus_cell(coalesce(v->'booking_date',v->'termin',v->'start_date')),
   'name',public.poc_hibiscus_cell(coalesce(v->'counterparty',v->'empfaenger_name',v->'bezeichnung')),
   'purpose',public.poc_hibiscus_cell(coalesce(v->'purpose',v->'zweck')),
   'amount',v->'amount','cents',public.poc_hibiscus_cell(v->'betrag_cents'),
   'counting',public.poc_hibiscus_cell(coalesce(v->'status',v->'intervall')),
   'reference',public.poc_hibiscus_cell(coalesce(v->'hibiscus_auftrag_id',v->'hibiscus_id')),
   'match',public.poc_hibiscus_cell(v->'matched_tx_id'),'currency',public.poc_hibiscus_cell(v->'currency'))
   ORDER BY iban,source,source_id) INTO result FROM page;
 RETURN coalesce(result,'[]');
END $$;
REVOKE ALL ON FUNCTION public.poc_hibiscus_cell(jsonb),public.poc_hibiscus_office_history(text,integer) FROM PUBLIC;
