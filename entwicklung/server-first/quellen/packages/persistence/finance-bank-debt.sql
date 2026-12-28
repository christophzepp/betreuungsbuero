-- An order only reserves a draft. Receipts for booked payments have a
-- different identity, so approval, submission and even a bank acknowledgment
-- cannot reduce a debt. All state changes share the case row lock.
CREATE TABLE IF NOT EXISTS public.poc_bank_debt_orders (
 case_id uuid NOT NULL, order_id uuid NOT NULL, debt_id text NOT NULL,
 PRIMARY KEY(case_id,order_id),
 FOREIGN KEY(case_id,order_id) REFERENCES public.poc_bank_orders(case_id,id)
);
CREATE INDEX IF NOT EXISTS poc_bank_debt_orders_debt ON public.poc_bank_debt_orders(case_id,debt_id);
CREATE TABLE IF NOT EXISTS public.poc_bank_debt_allocations (
 case_id uuid NOT NULL REFERENCES public.poc_cases(id), account_id uuid NOT NULL,
 provider_key text NOT NULL, source_id text NOT NULL, debt_id text NOT NULL,
 payment_id uuid PRIMARY KEY, amount numeric(17,2) NOT NULL CHECK(amount>0),
 actor text NOT NULL, mutation_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 archived_at timestamptz, archived_by text, archive_mutation uuid,
 FOREIGN KEY(provider_key,source_id) REFERENCES public.poc_bank_transactions(provider_key,source_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS poc_bank_debt_unique ON public.poc_bank_debt_allocations(provider_key,source_id,debt_id)
 WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS poc_bank_debt_case ON public.poc_bank_debt_allocations(case_id,debt_id) WHERE archived_at IS NULL;
REVOKE ALL ON public.poc_bank_debt_orders,public.poc_bank_debt_allocations FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.poc_bank_debt_rest(d jsonb) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE rest numeric=0; k text; v text; p jsonb;
BEGIN
 IF d IS NULL OR coalesce(d->>'currency','') NOT IN ('','EUR') OR coalesce(d->>'waehrung','') NOT IN ('','EUR') THEN RETURN NULL; END IF;
 FOREACH k IN ARRAY ARRAY['hauptforderung','mahnkosten','bearbeitungskosten','prozesskosten','basisGezahlt'] LOOP
  v=nullif(d->>k,'');
  IF v IS NULL AND k<>'hauptforderung' THEN CONTINUE; END IF;
  IF v IS NULL OR v !~ '^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$' THEN RETURN NULL; END IF;
  rest=rest+CASE WHEN k='basisGezahlt' THEN -v::numeric ELSE v::numeric END;
 END LOOP;
 FOR p IN SELECT value FROM jsonb_array_elements(d->'payments') LOOP
  v=p->>'betrag';
  IF v IS NULL OR v !~ '^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$' OR coalesce(p->>'currency','') NOT IN ('','EUR')
     OR coalesce(p->>'waehrung','') NOT IN ('','EUR') THEN RETURN NULL; END IF;
  rest=rest-v::numeric;
 END LOOP;
 RETURN greatest(rest,0);
END $$;

CREATE OR REPLACE FUNCTION public.poc_bank_debt_view(who text,cid uuid,entry text,source text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a jsonb; booking jsonb; links jsonb;
BEGIN
 SELECT account INTO a FROM public.poc_fints_scope(who,cid,entry);
 SELECT t.data INTO booking FROM public.poc_bank_transactions t JOIN public.poc_bank_bindings b USING(provider_key)
 WHERE b.case_id=cid AND b.account_id::text=a->>'__sfCareIdentity' AND b.provider_key=a->>'providerKey' AND t.source_id=source;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing booking' USING ERRCODE='P0404'; END IF;
 SELECT jsonb_agg(jsonb_build_object('paymentId',payment_id,'amount',amount::text,'debtId',debt_id) ORDER BY created_at)
 INTO links FROM public.poc_bank_debt_allocations
 WHERE case_id=cid AND provider_key=a->>'providerKey' AND source_id=source AND archived_at IS NULL;
 RETURN jsonb_build_object('booking',booking,'links',coalesce(links,'[]'::jsonb));
END $$;

-- Removing a debt or manually editing an allocated amount would orphan the
-- transaction. Only the explicit reversal below can retire a link.
CREATE OR REPLACE FUNCTION public.poc_bank_debt_integrity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.poc_bank_debt_allocations l JOIN public.poc_bank_transactions t USING(provider_key,source_id)
  WHERE l.case_id=NEW.id AND l.archived_at IS NULL AND NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(NEW.data->'schuldenregulierung') d CROSS JOIN LATERAL jsonb_array_elements(d->'payments') p
   WHERE coalesce(d->>'id',d->>'__sfCareIdentity')=l.debt_id AND p->>'__sfCareIdentity'=l.payment_id::text
    AND p->>'betrag'=l.amount::text AND p->>'datum'=t.data->>'bookingDate' AND p->'ausHandkasse'='false'::jsonb)) THEN
  RAISE EXCEPTION 'Reverse allocation before editing' USING ERRCODE='P0460';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER poc_bank_debt_integrity BEFORE UPDATE OF data ON public.poc_cases
 FOR EACH ROW WHEN ((OLD.data->'schuldenregulierung') IS DISTINCT FROM (NEW.data->'schuldenregulierung'))
 EXECUTE FUNCTION public.poc_bank_debt_integrity();

CREATE OR REPLACE FUNCTION public.poc_bank_debt_order_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE debt_key text; debt jsonb; iban text;
BEGIN
 SELECT debt_id INTO debt_key FROM public.poc_bank_debt_orders WHERE case_id=NEW.case_id AND order_id=NEW.id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT d.value INTO debt FROM public.poc_cases c CROSS JOIN LATERAL jsonb_array_elements(c.data->'schuldenregulierung') d
 WHERE c.id=NEW.case_id AND coalesce(d.value->>'id',d.value->>'__sfCareIdentity')=debt_key;
 iban=upper(regexp_replace(coalesce(debt#>>'{bankverbindung,iban}',''),'\s','','g'));
 IF coalesce(debt->>'status','') NOT IN ('offen','ratenzahlung') OR coalesce(public.poc_bank_debt_rest(debt),0)<(NEW.payments#>>'{0,amount}')::numeric
    OR (iban<>'' AND iban IS DISTINCT FROM NEW.payments#>>'{0,iban}') THEN
   RAISE EXCEPTION 'Debt changed' USING ERRCODE='P0460';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER poc_bank_debt_order_guard BEFORE UPDATE OF state ON public.poc_bank_orders
 FOR EACH ROW WHEN (NEW.state IN ('approved','unknown')) EXECUTE FUNCTION public.poc_bank_debt_order_guard();

CREATE OR REPLACE FUNCTION public.poc_bank_debt_change(who text,cid uuid,c jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a record; rev integer; doc jsonb; debt jsonb; debt_key text; provider text; account_key uuid;
 act text=c->>'action'; entry text=c->>'account'; parent text=c->>'debt'; mid uuid=(c->>'mutationId')::uuid;
 item jsonb; available numeric; rest numeric; current_payment uuid; src text=c->>'sourceId'; booking jsonb; fields jsonb; target text;
BEGIN
 SELECT * INTO a FROM public.poc_fints_scope(who,cid,entry,true);
 SELECT data,revision INTO doc,rev FROM public.poc_cases WHERE id=cid;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::int THEN RETURN NULL; END IF;
 SELECT b.provider_key,b.account_id INTO provider,account_key FROM public.poc_bank_bindings b
 WHERE b.provider_key=a.account->>'providerKey' AND b.case_id=cid AND b.account_id::text=a.account->>'__sfCareIdentity' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing account' USING ERRCODE='P0404'; END IF;
 IF parent<>'' THEN
  debt=doc->'schuldenregulierung'->public.poc_care_index(doc->'schuldenregulierung',parent);
  debt_key=coalesce(debt->>'id',debt->>'__sfCareIdentity');
  IF coalesce(debt_key,'')='' OR (SELECT count(*) FROM jsonb_array_elements(doc->'schuldenregulierung') t
     WHERE coalesce(t->>'id',t->>'__sfCareIdentity')=debt_key)<>1 THEN RAISE EXCEPTION 'Ambiguous debt' USING ERRCODE='P0460'; END IF;
  rest=public.poc_bank_debt_rest(debt);
 END IF;
 IF act='draft' THEN
  IF NOT a.can_pay THEN RAISE EXCEPTION 'Payment denied' USING ERRCODE='P0403'; END IF;
  IF jsonb_typeof(c->'plan') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'plan') NOT BETWEEN 1 AND 100
   OR parent IS NULL OR mid IS NULL OR (parent<>'' AND (coalesce(debt->>'status','') NOT IN ('offen','ratenzahlung') OR rest IS NULL)) THEN
   RAISE EXCEPTION 'Invalid plan' USING ERRCODE='P0422'; END IF;
  IF debt_key IS NOT NULL THEN
   SELECT rest-coalesce(sum((o.payments#>>'{0,amount}')::numeric),0) INTO rest
    FROM public.poc_bank_debt_orders l JOIN public.poc_bank_orders o ON o.case_id=l.case_id AND o.id=l.order_id
    WHERE l.case_id=cid AND l.debt_id=debt_key AND o.state IN ('draft','approved','unknown','submitted');
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(c->'plan') LOOP
   current_payment=(item->>'id')::uuid;
   IF debt_key IS NOT NULL THEN
    rest=rest-(item->>'amount')::numeric;
    IF rest<0 OR (coalesce(debt#>>'{bankverbindung,iban}','')<>'' AND
      upper(regexp_replace(debt#>>'{bankverbindung,iban}','\s','','g')) IS DISTINCT FROM item->>'iban') THEN
      RAISE EXCEPTION 'Check existing orders and remaining debt' USING ERRCODE='P0460';
    END IF;
   END IF;
   rev=public.poc_bank_order_change(who,cid,rev,current_payment,'create',entry,jsonb_build_array(item),
    CASE WHEN debt IS NULL THEN '' ELSE 'Schuldenregulierung · '||left(debt->>'glaeubiger',150) END,NULL);
   IF rev IS NULL THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0460'; END IF;
   IF debt_key IS NOT NULL THEN INSERT INTO public.poc_bank_debt_orders VALUES(cid,current_payment,debt_key); END IF;
  END LOOP;
  RETURN rev;
 END IF;
 IF act IS NULL OR act NOT IN ('assign','reverse') OR debt_key IS NULL OR coalesce(c->>'reason','') !~ '\S' OR mid IS NULL THEN
  RAISE EXCEPTION 'Invalid allocation' USING ERRCODE='P0422';
 END IF;
 booking=public.poc_bank_debt_view(who,cid,entry,src)->'booking';
 current_payment=(c->>'paymentId')::uuid;
 IF act='assign' THEN
  SELECT -(booking->>'amount')::numeric-coalesce(sum(amount),0) INTO available FROM public.poc_bank_debt_allocations
   WHERE provider_key=provider AND source_id=src AND archived_at IS NULL;
  IF booking->>'currency' IS DISTINCT FROM 'EUR' OR coalesce(c->>'amount','') !~ '^(0|[1-9][0-9]{0,14})\.[0-9]{2}$'
    OR (c->>'amount')::numeric NOT BETWEEN 0.01 AND least(coalesce(rest,0),coalesce(available,0))
    OR debt->>'status'='erledigt' THEN RAISE EXCEPTION 'Check amount' USING ERRCODE='P0422'; END IF;
  target='new';
  fields=jsonb_build_object('betrag',c->>'amount','datum',booking->>'bookingDate','hinweis','Zugeordneter Bankumsatz','ausHandkasse',false);
 ELSE
  UPDATE public.poc_bank_debt_allocations SET archived_at=clock_timestamp(),archived_by=who,archive_mutation=mid
   WHERE payment_id=current_payment AND case_id=cid AND provider_key=provider AND source_id=src AND debt_id=debt_key AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active allocation' USING ERRCODE='P0460'; END IF;
  target='ref:'||current_payment::text;fields='{}'::jsonb;
 END IF;
 SELECT p.revision INTO rev FROM public.poc_finance_apply(who,cid,rev,'payments',parent,target,
    CASE WHEN act='assign' THEN 'add' ELSE 'remove' END,fields,current_payment,mid,c->>'reason',c->'mirrors') p;
 IF rev IS NULL THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0460'; END IF;
 IF act='assign' THEN
  INSERT INTO public.poc_bank_debt_allocations(case_id,account_id,provider_key,source_id,debt_id,payment_id,amount,actor,mutation_id)
   VALUES(cid,account_key,provider,src,debt_key,current_payment,(c->>'amount')::numeric,who,mid) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'Duplicate allocation' USING ERRCODE='P0460'; END IF;
 END IF;
 PERFORM public.poc_finance_followups_apply(who,cid,mid,debt_key,c->'followups');
 RETURN rev;
END $$;

REVOKE ALL ON FUNCTION public.poc_bank_debt_rest(jsonb),public.poc_bank_debt_integrity(),public.poc_bank_debt_order_guard(),
 public.poc_bank_debt_view(text,uuid,text,text),public.poc_bank_debt_change(text,uuid,jsonb) FROM PUBLIC;
