-- Separate scope, store and payment journal. No placeholder case or case grant.
CREATE TABLE IF NOT EXISTS public.poc_office_bank_accounts (
 id uuid PRIMARY KEY, iban text NOT NULL CHECK(iban ~ '^DE[0-9]{20}$'),
 institution text NOT NULL CHECK(length(btrim(institution)) BETWEEN 1 AND 120),
 holder text NOT NULL CHECK(length(btrim(holder)) BETWEEN 1 AND 120),
 category text NOT NULL CHECK(category IN ('geschaeftlich','privat')),
 retired boolean NOT NULL DEFAULT false, bound boolean NOT NULL DEFAULT false, bic text NOT NULL DEFAULT '',
 balance text NOT NULL DEFAULT '', balance_day text NOT NULL DEFAULT '',
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0)
);
CREATE UNIQUE INDEX IF NOT EXISTS poc_office_bank_live ON public.poc_office_bank_accounts(iban) WHERE NOT retired;
CREATE TABLE IF NOT EXISTS public.poc_office_bank_rows (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES public.poc_office_bank_accounts,
 data jsonb NOT NULL, source_id text GENERATED ALWAYS AS (data->>'id') STORED NOT NULL,
 links jsonb NOT NULL DEFAULT '{}',
 recipient_iban text NOT NULL DEFAULT '' CHECK(recipient_iban='' OR recipient_iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
 end_to_end text NOT NULL DEFAULT '' CHECK(length(end_to_end)<=35),
 published uuid UNIQUE REFERENCES public.poc_office_items, UNIQUE(account_id,source_id)
);
-- Each original or matched identifier names exactly one row on that account.
CREATE UNIQUE INDEX IF NOT EXISTS poc_office_bank_direct_id ON public.poc_office_bank_rows
 (account_id,(coalesce(links->'ft'->>'id',CASE WHEN source_id LIKE 'ft:%' THEN source_id END)));
CREATE UNIQUE INDEX IF NOT EXISTS poc_office_bank_camt_id ON public.poc_office_bank_rows
 (account_id,(coalesce(links->'camt'->>'id',CASE WHEN source_id LIKE 'camt:%' THEN source_id END)));
CREATE UNIQUE INDEX IF NOT EXISTS poc_office_bank_mt940_id ON public.poc_office_bank_rows
 (account_id,(coalesce(links->'mt940'->>'id',CASE WHEN source_id LIKE 'mt940:%' THEN source_id END)));
CREATE TABLE IF NOT EXISTS public.poc_office_bank_files (
 account_id uuid NOT NULL REFERENCES public.poc_office_bank_accounts, digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 format text NOT NULL CHECK(format IN ('camt','mt940')), revision integer NOT NULL,
 original text NOT NULL CHECK(octet_length(original) BETWEEN 1 AND 4194304), PRIMARY KEY(account_id,digest)
);
REVOKE ALL ON public.poc_office_bank_files FROM PUBLIC;
CREATE INDEX IF NOT EXISTS poc_office_bank_dates ON public.poc_office_bank_rows(account_id,(data->>'bookingDate') DESC,id);
CREATE INDEX IF NOT EXISTS poc_office_bank_recipient ON public.poc_office_bank_rows(account_id,recipient_iban,(data->>'amount'))
 WHERE recipient_iban<>'';
CREATE TABLE IF NOT EXISTS public.poc_office_bank_orders (
 id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES public.poc_office_bank_accounts,
 kind text NOT NULL CHECK(kind IN ('transfer','create','edit','delete')),
 actor text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp(), token uuid,
 payment jsonb, details text NOT NULL DEFAULT '', note text NOT NULL DEFAULT '', result text NOT NULL DEFAULT '',
 state text NOT NULL CHECK(state IN ('draft','approved','unknown','submitted','settled','cancelled')),
 CHECK((kind='transfer')=(payment IS NOT NULL)), CHECK(kind='transfer' OR state IN ('unknown','submitted','settled'))
);
CREATE UNIQUE INDEX IF NOT EXISTS poc_office_transfer_id ON public.poc_office_bank_orders(account_id,(payment->>'id')) WHERE kind='transfer';
-- A single transfer keeps the original object. An explicitly requested batch
-- stores one immutable array and one state, with a unique ID per instruction.
CREATE TABLE IF NOT EXISTS public.poc_office_bank_payment_ids(
 account_id uuid NOT NULL REFERENCES public.poc_office_bank_accounts,
 payment_id uuid NOT NULL, order_id uuid NOT NULL REFERENCES public.poc_office_bank_orders,
 PRIMARY KEY(account_id,payment_id)
);
REVOKE ALL ON public.poc_office_bank_payment_ids FROM PUBLIC;
INSERT INTO public.poc_office_bank_payment_ids
 SELECT account_id,(payment->>'id')::uuid,id FROM public.poc_office_bank_orders
 WHERE kind='transfer' AND jsonb_typeof(payment)='object' ON CONFLICT DO NOTHING;
CREATE UNIQUE INDEX IF NOT EXISTS poc_office_standing_pending ON public.poc_office_bank_orders(account_id) WHERE kind<>'transfer' AND state='unknown';
CREATE TABLE IF NOT EXISTS public.poc_office_bank_events(
 account_id uuid NOT NULL REFERENCES public.poc_office_bank_accounts, revision integer NOT NULL,
 actor text NOT NULL, action text NOT NULL, object_id uuid, at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(account_id,revision)
);
REVOKE ALL ON public.poc_office_bank_accounts,public.poc_office_bank_rows,public.poc_office_bank_orders,public.poc_office_bank_events FROM PUBLIC;

-- Both directions share a serialization key, including case imports and manual
-- IBAN edits. No information about the other record is disclosed.
CREATE OR REPLACE FUNCTION public.poc_office_bank_separate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v text;
BEGIN
 IF TG_TABLE_NAME='poc_cases' THEN
  IF TG_OP='UPDATE' AND NEW.data->'banks' IS NOT DISTINCT FROM OLD.data->'banks' THEN RETURN NEW; END IF;
  FOR v IN SELECT DISTINCT upper(regexp_replace(b->>'iban','\s','','g')) FROM jsonb_array_elements(
   CASE WHEN jsonb_typeof(NEW.data->'banks')='array' THEN NEW.data->'banks' ELSE '[]' END) b ORDER BY 1 LOOP
    IF coalesce(v,'') !~ '^DE[0-9]{20}$' THEN CONTINUE; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('office-iban:'||v,0));
    IF EXISTS(SELECT 1 FROM public.poc_office_bank_accounts a WHERE a.iban=v AND NOT a.retired)
     THEN RAISE EXCEPTION 'Assignment conflict' USING ERRCODE='P0460'; END IF;
  END LOOP;
 ELSE
  v=NEW.iban;
  PERFORM pg_advisory_xact_lock(hashtextextended('office-iban:'||v,0));
  IF EXISTS(SELECT 1 FROM public.poc_cases c CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(c.data->'banks')='array' THEN c.data->'banks' ELSE '[]' END) b
    WHERE upper(regexp_replace(b->>'iban','\s','','g'))=v)
   THEN RAISE EXCEPTION 'Assignment conflict' USING ERRCODE='P0460'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER poc_office_bank_separate BEFORE INSERT OR UPDATE OF data ON public.poc_cases
 FOR EACH ROW EXECUTE FUNCTION public.poc_office_bank_separate();
CREATE OR REPLACE TRIGGER poc_office_bank_separate BEFORE INSERT OR UPDATE OF iban ON public.poc_office_bank_accounts
 FOR EACH ROW EXECUTE FUNCTION public.poc_office_bank_separate();

-- Preserve a posted booking. Only explicit annotations and budget references
-- may be added after publication.
CREATE OR REPLACE FUNCTION public.poc_office_bank_preserve() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.kind='transaction' AND (OLD.deleted IS DISTINCT FROM NEW.deleted OR
    (OLD.value-'note'-'budgetId') IS DISTINCT FROM (NEW.value-'note'-'budgetId'))
    AND EXISTS(SELECT 1 FROM public.poc_office_bank_rows WHERE published=OLD.id)
 THEN RAISE EXCEPTION 'Posted booking' USING ERRCODE='P0460'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER poc_office_bank_preserve BEFORE UPDATE ON public.poc_office_items
 FOR EACH ROW EXECUTE FUNCTION public.poc_office_bank_preserve();

CREATE OR REPLACE FUNCTION public.poc_office_bank_matches(category text,t jsonb) RETURNS SETOF public.poc_office_items
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT i.* FROM public.poc_office_items i
 WHERE i.kind='transaction' AND NOT i.deleted AND i.value->>'account'=category
  AND i.value->>'day'=t->>'bookingDate' AND i.value->>'amount'=t->>'amount'
  AND NOT EXISTS(SELECT 1 FROM public.poc_office_bank_rows b WHERE b.published=i.id)
$$;

CREATE OR REPLACE FUNCTION public.poc_office_bank(who text,op text,aid uuid,c jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public.poc_office_bank_accounts; o public.poc_office_bank_orders; b public.poc_office_bank_rows;
 can_manage boolean; can_pay boolean; result jsonb; rev integer; oid uuid; fmt text; origin text; t jsonb; v jsonb; published_id uuid;
BEGIN
 IF op='publish' THEN SELECT revision INTO rev FROM public.poc_office_state WHERE id FOR UPDATE; END IF;
 PERFORM public.poc_office_register_lock(who);
 PERFORM 1 FROM public.poc_office_grants WHERE actor=who AND enabled FOR SHARE;
 IF NOT FOUND OR NOT public.poc_office_allowed(who,'transaction',who,false)
  OR NOT public.poc_case_capability(who,'viewFinance') OR NOT public.poc_case_capability(who,'viewBankData')
  OR NOT EXISTS(SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view FOR SHARE)
 THEN RAISE EXCEPTION 'Office bank denied' USING ERRCODE='P0403'; END IF;
 can_manage=public.poc_office_allowed(who,'transaction',who,true) AND public.poc_case_capability(who,'editFinance')
  AND public.poc_case_capability(who,'manageBankConnections') AND EXISTS(SELECT 1 FROM public.poc_bank_grants g WHERE g.actor=who AND g.can_manage);
 can_pay=can_manage AND public.poc_case_capability(who,'initiatePayments') AND
  EXISTS(SELECT 1 FROM public.poc_bank_payment_grants g WHERE g.actor=who AND g.can_pay FOR SHARE);
 IF op='index' THEN
  SELECT jsonb_agg((to_jsonb(x)-'balance_day')||jsonb_build_object('balanceDay',x.balance_day) ORDER BY x.institution,x.id)
   INTO result FROM public.poc_office_bank_accounts x WHERE NOT x.retired AND (aid IS NULL OR x.id=aid);
  IF aid IS NOT NULL AND result IS NULL THEN RAISE EXCEPTION 'Unknown account' USING ERRCODE='P0404'; END IF;
  RETURN jsonb_build_object('canManage',can_manage,'canPay',can_pay,'accounts',coalesce(result,'[]'));
 END IF;
 IF NOT can_manage AND op NOT IN ('history','orders') THEN RAISE EXCEPTION 'Office bank denied' USING ERRCODE='P0403'; END IF;
 IF op='add' THEN
  INSERT INTO public.poc_office_bank_accounts(id,iban,institution,holder,category)
   VALUES(aid,c->>'iban',c->>'institution',c->>'holder',c->>'category');
  INSERT INTO public.poc_office_bank_events VALUES(aid,1,who,op,NULL,clock_timestamp()); RETURN '1';
 END IF;
 SELECT * INTO a FROM public.poc_office_bank_accounts WHERE id=aid AND NOT retired FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown account' USING ERRCODE='P0404'; END IF;
 IF op='check' THEN
  SELECT jsonb_agg(jsonb_build_object('id',id,'at',at,'action',kind,'details',details)) INTO result
   FROM public.poc_office_bank_orders WHERE account_id=aid AND kind<>'transfer' AND state='unknown';
  RETURN jsonb_build_object('canPay',can_pay,'pending',coalesce(result,'[]'));
 END IF;
 IF NOT a.bound AND op NOT IN ('bind','discard') THEN RAISE EXCEPTION 'Unbound account' USING ERRCODE='P0460'; END IF;
 IF op IN ('window','history') THEN
  IF public.poc_care_day(c->>'from') IS NULL OR public.poc_care_day(c->>'through') IS NULL OR c->>'from'>c->>'through'
   THEN RAISE EXCEPTION 'Invalid window' USING ERRCODE='P0422'; END IF;
  SELECT jsonb_agg(CASE WHEN op='window' THEN coalesce(r.links->'ft',r.data) ELSE
   jsonb_build_object('id',r.id,'data',r.data,'published',r.published,'matches',CASE WHEN can_manage AND r.published IS NULL
    THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'title',i.value->>'title','counterparty',i.value->>'counterparty'))
     FROM public.poc_office_bank_matches(a.category,r.data) i WHERE public.poc_office_check(who,i,false)),'[]') ELSE '[]'::jsonb END) END
    ORDER BY r.data->>'bookingDate' DESC,r.id) INTO result
   FROM (SELECT * FROM public.poc_office_bank_rows WHERE account_id=aid AND data->>'bookingDate' BETWEEN c->>'from' AND c->>'through'
    AND (c->>'booking' IS NULL OR id=(c->>'booking')::uuid)
    ORDER BY data->>'bookingDate' DESC,id LIMIT (CASE WHEN op='window' THEN 50001 ELSE 101 END) OFFSET coalesce((c->>'offset')::integer,0)) r;
  RETURN coalesce(result,'[]');
 END IF;
 IF op='orders' THEN
  -- Check uniqueness across the whole account, before paging. A suggestion
  -- without the end-to-end ID must never hide an exact match or change state.
  WITH candidates AS (
   SELECT z.id AS order_key,r.id AS booking_key,r.data->>'bookingDate' AS day,r.end_to_end<>'' AS exact
   FROM public.poc_office_bank_orders z JOIN public.poc_office_bank_rows r
    ON r.account_id=z.account_id AND r.recipient_iban<>'' AND r.recipient_iban=z.payment->>'iban'
     AND r.data->>'amount'='-'||(z.payment->>'amount')
   WHERE z.account_id=aid AND z.kind='transfer' AND z.state IN ('submitted','unknown','settled')
    AND (r.end_to_end='SF'||replace(z.payment->>'id','-','') OR r.end_to_end='' AND
      public.poc_care_day(r.data->>'bookingDate') BETWEEN public.poc_care_day(z.payment->>'date') AND public.poc_care_day(z.payment->>'date')+14)
  ), preferred AS (
   SELECT * FROM candidates k WHERE k.exact OR NOT EXISTS(
    SELECT 1 FROM candidates d WHERE d.order_key=k.order_key AND d.exact)
  ), ranked AS (
   SELECT *,count(*) OVER(PARTITION BY order_key) AS n_orders,count(*) OVER(PARTITION BY booking_key) AS n_bookings FROM preferred
  )
  SELECT jsonb_agg(jsonb_build_object('id',x.id,'state',x.state,'note',x.note,'providerId',x.result,
   'direct',true,'caseId',aid,'account','ref:'||aid,'revision',a.revision)
    ||CASE WHEN jsonb_typeof(x.payment)='array' THEN jsonb_build_object('payments',x.payment,'batch',true)
      ELSE jsonb_build_object('payments',jsonb_build_array(x.payment)) END
    ||CASE WHEN m.booking_key IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('booking',
      jsonb_build_object('id',m.booking_key,'date',m.day,'exact',m.exact)) END ORDER BY x.id) INTO result
   FROM (SELECT * FROM public.poc_office_bank_orders WHERE account_id=aid AND kind='transfer'
    AND (c->>'id' IS NULL OR id=(c->>'id')::uuid) AND (c->>'after' IS NULL OR id>(c->>'after')::uuid) ORDER BY id LIMIT 25) x
   LEFT JOIN ranked m ON m.order_key=x.id AND m.n_orders=1 AND m.n_bookings=1;
  RETURN coalesce(result,'[]');
 END IF;
 IF op IN ('create','approve','cancel','submit','resolve','claimed','reserve','assert','settle') THEN
  IF NOT can_pay THEN RAISE EXCEPTION 'Office payment denied' USING ERRCODE='P0403'; END IF;
  oid=(c->>'id')::uuid;
  SELECT * INTO o FROM public.poc_office_bank_orders WHERE account_id=aid AND id=oid FOR UPDATE;
  IF op IN ('claimed','assert') THEN
   IF o.id IS NULL OR o.actor<>who OR o.state<>'unknown' OR (op='claimed')<>(o.kind='transfer')
      OR op='claimed' AND o.token IS DISTINCT FROM (c->>'token')::uuid
   THEN RAISE EXCEPTION 'Unknown payment' USING ERRCODE='P0460'; END IF;
   RETURN jsonb_build_object('providerAccountKey','fints:'||a.iban)
    ||CASE WHEN jsonb_typeof(o.payment)='array' THEN jsonb_build_object('payments',o.payment,'batch',true)
      ELSE jsonb_build_object('payments',jsonb_build_array(o.payment)) END;
  END IF;
 END IF;
 IF a.revision IS DISTINCT FROM (c->>'revision')::integer THEN RAISE EXCEPTION 'Account changed' USING ERRCODE='P0412'; END IF;
 IF op IN ('compare','statement') THEN
  fmt=c->>'format';
  IF coalesce(fmt,'') NOT IN ('mt940','camt') OR c->>'iban' IS DISTINCT FROM a.iban
   THEN RAISE EXCEPTION 'Invalid statement' USING ERRCODE='P0422'; END IF;
  IF op='compare' THEN
   SELECT jsonb_agg(jsonb_build_object('data',r.data,'incoming',r.links->fmt,'direct',r.links->'ft') ORDER BY r.source_id COLLATE "C")
    INTO result FROM (SELECT * FROM public.poc_office_bank_rows WHERE account_id=aid
     AND (data->>'bookingDate' IN (SELECT jsonb_array_elements_text(c->'days'))
      OR source_id IN (SELECT jsonb_array_elements_text(c->'ids'))
      OR links->fmt->>'id' IN (SELECT jsonb_array_elements_text(c->'ids'))) LIMIT 50001) r;
   RETURN coalesce(result,'[]');
  END IF;
 END IF;
 IF op='discard' AND NOT a.bound THEN
  UPDATE public.poc_office_bank_accounts SET retired=true WHERE id=aid;
 ELSIF op='bind' THEN
  IF a.bound OR c->>'iban' IS DISTINCT FROM a.iban OR c->>'provider' IS DISTINCT FROM 'fints:'||a.iban
   THEN RAISE EXCEPTION 'Wrong binding' USING ERRCODE='P0460'; END IF;
  UPDATE public.poc_office_bank_accounts SET bound=true,bic=coalesce(c->>'bic','') WHERE id=aid;
 ELSIF op='balance' THEN
  IF public.poc_care_day(c->>'day') IS NULL OR c->>'day'<a.balance_day OR c->>'balance' !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$'
   THEN RAISE EXCEPTION 'Invalid balance' USING ERRCODE='P0422'; END IF;
  UPDATE public.poc_office_bank_accounts SET balance=c->>'balance',balance_day=c->>'day' WHERE id=aid;
 ELSIF op IN ('sync','statement') THEN
  IF op='sync' THEN
   fmt='ft';
   IF c->>'provider' IS DISTINCT FROM 'fints:'||a.iban THEN RAISE EXCEPTION 'Invalid batch' USING ERRCODE='P0422'; END IF;
  ELSE
   INSERT INTO public.poc_office_bank_files(account_id,digest,format,revision,original)
    VALUES(aid,c->>'digest',fmt,a.revision+1,c->>'original') ON CONFLICT(account_id,digest) DO NOTHING;
   IF NOT FOUND THEN RETURN to_jsonb(a.revision); END IF;
  END IF;
  IF jsonb_typeof(c->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'rows')>5000
   OR jsonb_typeof(c->'links') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'links')>5000
   OR jsonb_typeof(c->'references') IS DISTINCT FROM 'array'
   OR jsonb_array_length(c->'references')>jsonb_array_length(c->'rows')+jsonb_array_length(c->'links')
    THEN RAISE EXCEPTION 'Invalid references' USING ERRCODE='P0422'; END IF;
  SELECT jsonb_object_agg(d->>'id',d) INTO v FROM jsonb_array_elements(c->'references') d;
  FOR t,origin IN SELECT value,NULL::text FROM jsonb_array_elements(c->'rows')
    UNION ALL SELECT value->'incoming',value->>'sourceId' FROM jsonb_array_elements(c->'links') LOOP
   IF jsonb_typeof(t) IS DISTINCT FROM 'object' OR ARRAY(SELECT jsonb_object_keys(t) ORDER BY 1)
    <>ARRAY['amount','bookingDate','counterparty','currency','id','purpose','valueDate']
    OR EXISTS(SELECT 1 FROM jsonb_each(t) p WHERE jsonb_typeof(p.value)<>'string')
    OR t->>'id' NOT LIKE fmt||':_%' OR length(t->>'id')>200 OR t->>'currency'<>'EUR'
    OR t->>'amount' !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$' OR public.poc_care_day(t->>'bookingDate') IS NULL
    OR public.poc_care_day(t->>'valueDate') IS NULL OR length(t->>'counterparty')>2000 OR length(t->>'purpose')>8000
    THEN RAISE EXCEPTION 'Invalid booking' USING ERRCODE='P0422'; END IF;
   IF origin IS NOT NULL THEN
    UPDATE public.poc_office_bank_rows SET links=links||jsonb_build_object(fmt,t),
     recipient_iban=coalesce(v->(t->>'id')->>'iban',recipient_iban),
     end_to_end=coalesce(v->(t->>'id')->>'endToEndId',end_to_end)
     WHERE account_id=aid AND source_id=origin AND NOT links ? fmt AND source_id NOT LIKE fmt||':%'
      AND data->>'amount'=t->>'amount' AND data->>'bookingDate'=t->>'bookingDate';
    IF NOT FOUND THEN RAISE EXCEPTION 'Match changed' USING ERRCODE='P0460'; END IF;
   ELSE
    INSERT INTO public.poc_office_bank_rows(account_id,data,recipient_iban,end_to_end)
     VALUES(aid,t,coalesce(v->(t->>'id')->>'iban',''),coalesce(v->(t->>'id')->>'endToEndId',''));
   END IF;
  END LOOP;
 ELSIF op='publish' THEN
  IF jsonb_typeof(c->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'items') NOT BETWEEN 1 AND 100
   THEN RAISE EXCEPTION 'Invalid publication' USING ERRCODE='P0422'; END IF;
  result='[]';
  FOR t IN SELECT value FROM jsonb_array_elements(c->'items') LOOP
   SELECT * INTO b FROM public.poc_office_bank_rows WHERE account_id=aid AND id=(t->>'id')::uuid FOR UPDATE;
   IF NOT FOUND OR b.published IS NOT NULL THEN RAISE EXCEPTION 'Already posted' USING ERRCODE='P0460'; END IF;
   IF coalesce(t->>'choice','') IN ('','separate') THEN
    IF coalesce(t->>'choice','')='' AND EXISTS(SELECT 1 FROM public.poc_office_bank_matches(a.category,b.data))
     THEN RAISE EXCEPTION 'Review existing transactions' USING ERRCODE='P0460'; END IF;
    published_id=gen_random_uuid();
    v=jsonb_build_object('kind','transaction','account',a.category,'source',CASE split_part(b.source_id,':',1)
        WHEN 'ft' THEN 'FinTS' WHEN 'camt' THEN 'CAMT' ELSE 'MT940' END,'externalId',b.id,
      'title',left(coalesce(nullif(btrim(b.data->>'purpose'),''),'Kontobuchung'),1000),
      'counterparty',left(b.data->>'counterparty',1000),'day',b.data->>'bookingDate','amount',b.data->>'amount',
      'budgetId','','note',CASE WHEN length(b.data->>'purpose')>1000 THEN b.data->>'purpose' ELSE '' END);
    PERFORM public.poc_office_change(who,jsonb_build_object('id',published_id,'mutationId',gen_random_uuid(),
      'action','save','expectedRevision',rev,'value',v,'owner',who));
    rev=rev+1;
   ELSE
    SELECT i.id INTO published_id FROM public.poc_office_bank_matches(a.category,b.data) i
     WHERE i.id=(t->>'choice')::uuid AND public.poc_office_check(who,i,true);
    IF NOT FOUND THEN RAISE EXCEPTION 'No matching transaction' USING ERRCODE='P0460'; END IF;
   END IF;
   UPDATE public.poc_office_bank_rows SET published=published_id WHERE id=b.id;
   result=result||jsonb_build_array(published_id);
  END LOOP;
 ELSIF op='create' THEN
  t=c->'payment';
  IF o.id IS NOT NULL THEN RAISE EXCEPTION 'Order already exists' USING ERRCODE='P0460'; END IF;
  IF jsonb_typeof(t)='array' THEN
   IF jsonb_array_length(t) NOT BETWEEN 2 AND 50 OR EXISTS(
    SELECT 1 FROM jsonb_array_elements(t) p WHERE (p->>'id')::uuid=oid
     OR p->>'debtorName' IS DISTINCT FROM t->0->>'debtorName'
     OR p->>'debtorBic' IS DISTINCT FROM t->0->>'debtorBic'
     OR public.poc_care_day(p->>'date') IS DISTINCT FROM (clock_timestamp() AT TIME ZONE 'Europe/Berlin')::date)
    THEN RAISE EXCEPTION 'Invalid batch' USING ERRCODE='P0422'; END IF;
  ELSE t=jsonb_build_array(t); END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(t) p
    WHERE p->>'debtorIban' IS DISTINCT FROM a.iban OR coalesce(p->>'amount','') !~ '^(0|[1-9][0-9]{0,8})\.[0-9]{2}$'
    OR (p->>'amount')::numeric<=0 OR public.poc_care_day(p->>'date') IS NULL OR p->>'id' IS NULL)
   THEN RAISE EXCEPTION 'Invalid payment' USING ERRCODE='P0422'; END IF;
  INSERT INTO public.poc_office_bank_orders(id,account_id,actor,kind,payment,state,note)
   VALUES(oid,aid,who,'transfer',c->'payment','draft',coalesce(c->>'note',''));
  INSERT INTO public.poc_office_bank_payment_ids SELECT aid,(p->>'id')::uuid,oid FROM jsonb_array_elements(t) p;
 ELSIF op='reserve' THEN
  IF c->>'kind' NOT IN ('create','edit','delete') OR c->>'provider' IS DISTINCT FROM 'fints:'||a.iban OR
    length(btrim(coalesce(c->>'details',''))) NOT BETWEEN 1 AND 2000
   THEN RAISE EXCEPTION 'Invalid instruction' USING ERRCODE='P0422'; END IF;
  INSERT INTO public.poc_office_bank_orders(id,account_id,actor,kind,details,state)
   VALUES(oid,aid,who,c->>'kind',c->>'details','unknown');
 ELSIF op='approve' AND o.kind='transfer' AND o.state='draft' THEN
  UPDATE public.poc_office_bank_orders SET state='approved' WHERE id=oid;
 ELSIF op='submit' AND o.kind='transfer' AND o.state='approved' AND c->>'token' IS NOT NULL THEN
  UPDATE public.poc_office_bank_orders SET state='unknown',token=(c->>'token')::uuid,actor=who WHERE id=oid;
 ELSIF length(btrim(coalesce(c->>'note',''))) BETWEEN 1 AND 2000 AND
    (op='settle' AND o.kind<>'transfer' AND o.state='unknown'
    OR op='cancel' AND o.kind='transfer' AND o.state IN ('draft','approved')
    OR op='resolve' AND o.kind='transfer' AND o.state IN ('unknown','submitted')) THEN
  UPDATE public.poc_office_bank_orders SET state=CASE WHEN op='cancel' THEN 'cancelled' ELSE 'settled' END,note=c->>'note' WHERE id=oid;
 ELSE RAISE EXCEPTION 'Invalid transition' USING ERRCODE='P0460';
 END IF;
 UPDATE public.poc_office_bank_accounts SET revision=revision+1 WHERE id=aid RETURNING revision INTO rev;
 INSERT INTO public.poc_office_bank_events VALUES(aid,rev,who,op,oid,clock_timestamp());
 IF op='publish' THEN RETURN result; END IF;
 RETURN to_jsonb(rev);
END $$;

-- The bank may reply after the caller lost permission. Recording the receipt
-- cannot trigger a payment. A missing reply leaves the reservation in place.
CREATE OR REPLACE FUNCTION public.poc_office_bank_finish(aid uuid,oid uuid,claim uuid,reference text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o public.poc_office_bank_orders;rev integer;
BEGIN
 PERFORM 1 FROM public.poc_office_bank_accounts WHERE id=aid AND NOT retired FOR UPDATE;
 SELECT * INTO o FROM public.poc_office_bank_orders WHERE id=oid AND account_id=aid FOR UPDATE;
 IF NOT FOUND OR o.token IS DISTINCT FROM claim OR (o.kind='transfer')<>(claim IS NOT NULL)
   OR jsonb_typeof(o.payment)='array' AND reference IS DISTINCT FROM 'SF'||replace(oid::text,'-','')
   OR length(btrim(coalesce(reference,''))) NOT BETWEEN 1 AND 200
  THEN RAISE EXCEPTION 'Missing reservation' USING ERRCODE='P0460'; END IF;
 IF o.state='submitted' AND o.result=reference THEN RETURN; END IF;
 IF o.state<>'unknown' THEN RAISE EXCEPTION 'Already settled' USING ERRCODE='P0460'; END IF;
 UPDATE public.poc_office_bank_orders SET state='submitted',result=reference WHERE id=oid;
 UPDATE public.poc_office_bank_accounts SET revision=revision+1 WHERE id=aid RETURNING revision INTO rev;
 INSERT INTO public.poc_office_bank_events VALUES(aid,rev,o.actor,'confirmed',oid,clock_timestamp());
END $$;
REVOKE ALL ON FUNCTION public.poc_office_bank_separate(),public.poc_office_bank_preserve(),public.poc_office_bank_matches(text,jsonb),
 public.poc_office_bank(text,text,uuid,jsonb),public.poc_office_bank_finish(uuid,uuid,uuid,text) FROM PUBLIC;
