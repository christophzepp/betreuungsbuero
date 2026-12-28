-- Installed by the database owner. The application role can only use the
-- guarded functions below. An uncertain bank effect has no automatic expiry.
UPDATE public.poc_finance_fields SET fields=fields||
  '{"fintsIban":{"key":"fintsIban","label":"Bestätigte FinTS-IBAN","kind":"text","max":34,"required":false}}'::jsonb
  WHERE section='accounts';

CREATE TABLE IF NOT EXISTS public.poc_fints_journal (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES public.poc_cases(id),
  account_id uuid NOT NULL,
  provider_key text NOT NULL REFERENCES public.poc_bank_bindings(provider_key),
  iban text NOT NULL,
  action text NOT NULL CHECK (action IN ('create','edit','delete')),
  details text NOT NULL CHECK (length(details) BETWEEN 1 AND 2000),
  actor text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  state text NOT NULL DEFAULT 'unknown' CHECK (state IN ('unknown','confirmed','resolved')),
  finished_at timestamptz,
  finished_by text,
  result text,
  CHECK ((state='unknown' AND finished_at IS NULL AND finished_by IS NULL AND result IS NULL)
      OR (state<>'unknown' AND finished_at IS NOT NULL AND finished_by IS NOT NULL AND result IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS poc_fints_active_account ON public.poc_fints_journal(case_id,account_id) WHERE state='unknown';
CREATE UNIQUE INDEX IF NOT EXISTS poc_fints_active_iban ON public.poc_fints_journal(iban) WHERE state='unknown';
REVOKE ALL ON public.poc_fints_journal FROM PUBLIC;

-- A login may discover a new account before binding it. Sending requires
-- the extra payment grant and the exact durable binding, checked below.
CREATE OR REPLACE FUNCTION public.poc_fints_scope(who text,cid uuid,entry text,writing boolean DEFAULT false)
RETURNS TABLE(account jsonb,can_pay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; banks jsonb;
BEGIN
  SELECT g.can_write INTO allowed FROM public.poc_lock_grant(who,cid) g;
  IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN
    RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404';
  END IF;
  IF NOT allowed OR NOT public.poc_case_capability(who,'viewFinance')
      OR NOT public.poc_case_capability(who,'editFinance')
      OR NOT public.poc_case_capability(who,'viewBankData')
      OR NOT public.poc_case_capability(who,'manageBankConnections')
      OR NOT EXISTS (SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view AND can_manage FOR SHARE) THEN
    RAISE EXCEPTION 'Bank denied' USING ERRCODE='P0403';
  END IF;
  can_pay=public.poc_case_capability(who,'initiatePayments')
    AND EXISTS (SELECT 1 FROM public.poc_bank_payment_grants g WHERE g.actor=who AND g.can_pay FOR SHARE);
  IF writing THEN
    SELECT data->'banks' INTO banks FROM public.poc_cases WHERE id=cid FOR UPDATE;
  ELSE
    SELECT data->'banks' INTO banks FROM public.poc_cases WHERE id=cid FOR SHARE;
  END IF;
  IF jsonb_typeof(banks) IS DISTINCT FROM 'array' OR entry IS NULL THEN
    RAISE EXCEPTION 'Missing account' USING ERRCODE='P0404';
  END IF;
  account=banks->public.poc_care_index(banks,entry);
  IF jsonb_typeof(account) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Missing account' USING ERRCODE='P0404';
  END IF;
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION public.poc_fints_check(who text,cid uuid,entry text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE scope record; items jsonb;
BEGIN
  SELECT * INTO scope FROM public.poc_fints_scope(who,cid,entry);
  SELECT jsonb_agg(jsonb_build_object('id',id,'action',action,'details',details,
    'at',to_char(started_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
  INTO items FROM public.poc_fints_journal
  WHERE case_id=cid AND account_id::text=scope.account->>'__sfCareIdentity' AND state='unknown';
  RETURN jsonb_build_object('canPay',scope.can_pay,'pending',coalesce(items,'[]'::jsonb));
END $$;

-- Only the initiator can continue an existing bank dialogue. A revoked
-- grant, edited IBAN, resolved operation or changed binding stops the next leg.
CREATE OR REPLACE FUNCTION public.poc_fints_assert(who text,cid uuid,oid uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE pending public.poc_fints_journal; scope record;
BEGIN
  SELECT * INTO pending FROM public.poc_fints_journal
  WHERE id=oid AND case_id=cid AND actor=who AND state='unknown';
  IF NOT FOUND THEN RAISE EXCEPTION 'No pending operation' USING ERRCODE='P0460'; END IF;
  SELECT * INTO scope FROM public.poc_fints_scope(who,cid,'ref:'||pending.account_id::text);
  IF NOT scope.can_pay THEN RAISE EXCEPTION 'Payment denied' USING ERRCODE='P0403'; END IF;
  IF scope.account->>'providerKey' IS DISTINCT FROM pending.provider_key
      OR upper(regexp_replace(scope.account->>'iban','\s','','g')) IS DISTINCT FROM pending.iban
      OR scope.account->>'fintsIban' IS DISTINCT FROM pending.iban
      OR NOT EXISTS (SELECT 1 FROM public.poc_fints_journal j JOIN public.poc_bank_bindings b
          USING(case_id,account_id,provider_key) WHERE j.id=oid AND j.state='unknown' FOR SHARE) THEN
    RAISE EXCEPTION 'Account or status changed' USING ERRCODE='P0460';
  END IF;
END $$;

-- Every transition advances the case revision and publishes the usual
-- finance invalidation. Receipts and events contain no bank payload.
CREATE OR REPLACE FUNCTION public.poc_fints_record(who text,cid uuid,oid uuid,step text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE mid uuid=gen_random_uuid(); job uuid=gen_random_uuid(); rev integer;
BEGIN
  UPDATE public.poc_cases SET revision=revision+1 WHERE id=cid AND revision<2147483647 RETURNING revision INTO rev;
  IF NOT FOUND THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
  INSERT INTO public.poc_receipts(actor,mutation_id,case_id,fingerprint,receipt,operation)
    VALUES(who,mid,cid,encode(sha256(convert_to(jsonb_build_array('finance.fints.v1',cid,oid,step)::text,'UTF8')),'hex'),
      jsonb_build_object('caseId',cid,'mutationId',mid,'revision',rev,'status','committed',
        'operation','finance.fints.v1','section','orders','entry',oid,'step',step,
        'committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'followUp',jsonb_build_object('jobId',job,'status','pending')),'finance.fints.v1');
  INSERT INTO public.poc_audit(actor,mutation_id,case_id,revision) VALUES(who,mid,cid,rev);
  INSERT INTO public.poc_outbox(actor,mutation_id,event_type,payload,job_id)
    VALUES(who,mid,'case.finance.changed',jsonb_build_object('caseId',cid,'revision',rev,'section','orders'),job);
  RETURN rev;
END $$;

CREATE OR REPLACE FUNCTION public.poc_fints_change(who text,cid uuid,entry text,provider text,expected integer,oid uuid,act text,detail text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE scope record; rev integer; binding public.poc_bank_bindings; source_iban text;
BEGIN
  SELECT * INTO scope FROM public.poc_fints_scope(who,cid,entry,true);
  IF NOT scope.can_pay THEN RAISE EXCEPTION 'Payment denied' USING ERRCODE='P0403'; END IF;
  IF oid IS NULL OR act IS NULL OR act NOT IN ('create','edit','delete','resolve')
      OR detail IS NULL OR detail !~ '\S' OR length(detail)>2000 OR expected IS NULL OR expected<1 THEN
    RAISE EXCEPTION 'Invalid request' USING ERRCODE='P0422';
  END IF;
  SELECT revision INTO rev FROM public.poc_cases WHERE id=cid;
  IF rev IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412'; END IF;
  SELECT * INTO binding FROM public.poc_bank_bindings b WHERE b.case_id=cid
    AND b.account_id::text=scope.account->>'__sfCareIdentity'
    AND b.provider_key=scope.account->>'providerKey' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing binding' USING ERRCODE='P0460'; END IF;
  IF act='resolve' THEN
    UPDATE public.poc_fints_journal SET state='resolved',finished_by=who,finished_at=clock_timestamp(),result=detail
      WHERE id=oid AND case_id=cid AND account_id=binding.account_id AND provider_key=binding.provider_key AND state='unknown';
    IF NOT FOUND THEN RAISE EXCEPTION 'No pending operation' USING ERRCODE='P0460'; END IF;
  ELSE
    source_iban=upper(regexp_replace(scope.account->>'iban','\s','','g'));
    IF provider IS DISTINCT FROM binding.provider_key OR coalesce(source_iban,'') !~ '^DE[0-9]{20}$'
        OR scope.account->>'fintsIban' IS DISTINCT FROM source_iban
        OR NOT (provider='fints:'||source_iban OR provider='file:'||source_iban OR provider ~ '^hibiscus:[1-9][0-9]*$') THEN
      RAISE EXCEPTION 'Account mismatch' USING ERRCODE='P0460';
    END IF;
    INSERT INTO public.poc_fints_journal(id,case_id,account_id,provider_key,iban,action,details,actor)
      VALUES(oid,cid,binding.account_id,binding.provider_key,source_iban,act,detail,who) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reused or pending operation' USING ERRCODE='P0460'; END IF;
  END IF;
  RETURN public.poc_fints_record(who,cid,oid,act);
END $$;

-- A confirmed bank response must remain recordable even if the actor's
-- permissions changed after sending. It cannot initiate a bank action.
CREATE OR REPLACE FUNCTION public.poc_fints_finish(cid uuid,oid uuid,reference text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE pending public.poc_fints_journal;
BEGIN
  IF reference IS NULL OR reference !~ '\S' OR length(reference)>200 THEN
    RAISE EXCEPTION 'Missing confirmation' USING ERRCODE='P0422';
  END IF;
  PERFORM 1 FROM public.poc_cases WHERE id=cid FOR UPDATE;
  SELECT * INTO pending FROM public.poc_fints_journal WHERE case_id=cid AND id=oid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing operation' USING ERRCODE='P0460'; END IF;
  IF pending.state='confirmed' AND pending.result=reference THEN RETURN; END IF;
  IF pending.state<>'unknown' THEN RAISE EXCEPTION 'Status changed' USING ERRCODE='P0460'; END IF;
  UPDATE public.poc_fints_journal SET state='confirmed',finished_by=pending.actor,finished_at=clock_timestamp(),result=reference WHERE id=oid;
  PERFORM public.poc_fints_record(pending.actor,cid,oid,'confirmed');
END $$;

REVOKE ALL ON FUNCTION public.poc_fints_scope(text,uuid,text,boolean),public.poc_fints_record(text,uuid,uuid,text),
  public.poc_fints_check(text,uuid,text),public.poc_fints_assert(text,uuid,uuid),
  public.poc_fints_change(text,uuid,text,text,integer,uuid,text,text),public.poc_fints_finish(uuid,uuid,text) FROM PUBLIC;

-- Preserve the exact comparison input alongside an immutable legacy booking.
CREATE INDEX IF NOT EXISTS poc_bank_booking_dates ON public.poc_bank_transactions
  (provider_key, (data->>'bookingDate') DESC, source_id COLLATE "C");
-- Neither a second FinTS ID for the same booking nor the reverse is allowed.
CREATE TABLE IF NOT EXISTS public.poc_fints_booking_links (
  provider_key text NOT NULL,
  source_id text NOT NULL CHECK (source_id NOT LIKE 'ft:%'),
  incoming jsonb NOT NULL,
  bank_id text GENERATED ALWAYS AS (incoming->>'id') STORED NOT NULL,
  actor text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(provider_key,source_id),
  UNIQUE(provider_key,bank_id),
  FOREIGN KEY(provider_key,source_id) REFERENCES public.poc_bank_transactions(provider_key,source_id)
);
REVOKE ALL ON public.poc_fints_booking_links FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.poc_fints_link(who text,cid uuid,entry text,expected integer,provider text,links jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE scope record; pair jsonb; t jsonb; original jsonb;
BEGIN
  SELECT * INTO scope FROM public.poc_fints_scope(who,cid,entry,true);
  IF NOT EXISTS (SELECT 1 FROM public.poc_cases c JOIN public.poc_bank_bindings b ON b.case_id=c.id
      WHERE c.id=cid AND c.revision=expected AND b.provider_key=provider
        AND b.account_id::text=scope.account->>'__sfCareIdentity')
      OR scope.account->>'providerKey' IS DISTINCT FROM provider
      OR coalesce(scope.account->>'fintsIban','')=''
      OR scope.account->>'fintsIban' IS DISTINCT FROM upper(regexp_replace(scope.account->>'iban','\s','','g')) THEN
    RAISE EXCEPTION 'Missing confirmed account' USING ERRCODE='P0460';
  END IF;
  IF jsonb_typeof(links) IS DISTINCT FROM 'array' OR jsonb_array_length(links) NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'Invalid comparison' USING ERRCODE='P0422';
  END IF;
  FOR pair IN SELECT value FROM jsonb_array_elements(links) LOOP
    t=pair->'incoming';
    IF jsonb_typeof(t) IS DISTINCT FROM 'object'
        OR ARRAY(SELECT jsonb_object_keys(t) ORDER BY 1)<>ARRAY['amount','bookingDate','counterparty','currency','id','purpose','valueDate']
        OR EXISTS(SELECT 1 FROM jsonb_each(t) p WHERE jsonb_typeof(p.value)<>'string')
        OR t->>'id' NOT LIKE 'ft:_%' OR length(t->>'id')>200 OR t->>'currency'<>'EUR'
        OR public.poc_care_day(t->>'valueDate') IS NULL OR length(t->>'counterparty')>2000 OR length(t->>'purpose')>8000 THEN
      RAISE EXCEPTION 'Invalid comparison row' USING ERRCODE='P0422';
    END IF;
    SELECT data INTO original FROM public.poc_bank_transactions
      WHERE provider_key=provider AND source_id=pair->>'sourceId' AND source_id NOT LIKE 'ft:%';
    IF NOT FOUND OR original->>'amount' IS DISTINCT FROM t->>'amount'
        OR original->>'bookingDate' IS DISTINCT FROM t->>'bookingDate'
        OR EXISTS(SELECT 1 FROM public.poc_bank_transactions WHERE provider_key=provider AND source_id=t->>'id') THEN
      RAISE EXCEPTION 'Booking mismatch' USING ERRCODE='P0460';
    END IF;
    INSERT INTO public.poc_fints_booking_links(provider_key,source_id,incoming,actor)
      VALUES(provider,pair->>'sourceId',t,who) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'Booking already linked' USING ERRCODE='P0460'; END IF;
  END LOOP;
END $$;

-- Account writes are serialized on the case row. Also reject an attempt
-- to insert an already linked bank ID outside the original date window.
CREATE OR REPLACE FUNCTION public.poc_fints_prevent_duplicate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.poc_fints_booking_links WHERE provider_key=NEW.provider_key AND bank_id=NEW.source_id) THEN
    RAISE EXCEPTION 'Linked booking' USING ERRCODE='P0460';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER poc_fints_prevent_duplicate BEFORE INSERT ON public.poc_bank_transactions
  FOR EACH ROW WHEN (NEW.source_id LIKE 'ft:%') EXECUTE FUNCTION public.poc_fints_prevent_duplicate();
REVOKE ALL ON FUNCTION public.poc_fints_link(text,uuid,text,integer,text,jsonb),public.poc_fints_prevent_duplicate() FROM PUBLIC;
