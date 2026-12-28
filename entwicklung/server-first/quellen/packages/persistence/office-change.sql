-- Preserve existing employee codes and budgets. The administrative history is never
-- joined to case items or workbooks, even if a caller chooses the same UUID.
ALTER TABLE public.poc_office_people ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.poc_office_people ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX IF NOT EXISTS poc_office_person_id ON public.poc_office_people(id);
CREATE TABLE IF NOT EXISTS public.poc_office_person_history(
 person_id uuid NOT NULL REFERENCES public.poc_office_people(id), revision integer NOT NULL,
 actor text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp(), prior jsonb, current_person jsonb NOT NULL,
 PRIMARY KEY(person_id,revision));
REVOKE ALL ON public.poc_office_person_history FROM PUBLIC;
CREATE FUNCTION public.poc_office_assign_person(who text,c jsonb,rev integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p jsonb=c->'person'; rid uuid=(c->>'id')::uuid; previous public.poc_office_people;
 current_row public.poc_office_people; target public.poc_office_grants; is_active boolean;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT p ?& ARRAY['code','account','active'] OR
    p - ARRAY['code','account','active'] <> '{}'::jsonb OR jsonb_typeof(p->'active')<>'boolean' OR
    jsonb_typeof(p->'account')<>'string' OR jsonb_typeof(p->'code')<>'string' OR
    length(btrim(p->>'account')) NOT BETWEEN 1 AND 200 OR p->>'account' ~ '[[:cntrl:]]' OR
    p->>'code' !~ '^[A-Za-z0-9]([A-Za-z0-9_. -]{0,62}[A-Za-z0-9])?$'
 THEN RAISE EXCEPTION 'Invalid employee assignment' USING ERRCODE='P0422';END IF;
 is_active=(p->>'active')::boolean;
 SELECT * INTO previous FROM public.poc_office_people WHERE id=rid FOR UPDATE;
 IF previous.id IS NOT NULL AND (previous.code<>p->>'code' OR previous.actor IS NOT NULL AND previous.actor<>p->>'account')
    OR EXISTS(SELECT 1 FROM public.poc_office_people WHERE id<>rid AND (lower(code)=lower(p->>'code') OR actor=p->>'account'))
 THEN RAISE EXCEPTION 'Employee assignment conflict' USING ERRCODE='P0491';END IF;
 SELECT * INTO target FROM public.poc_office_grants WHERE actor=p->>'account' FOR SHARE;
 IF NOT FOUND OR is_active AND NOT target.enabled OR NOT is_active AND previous.actor IS DISTINCT FROM target.actor
    OR is_active AND (length(btrim(target.display_name)) NOT BETWEEN 1 AND 200 OR target.display_name ~ '[[:cntrl:]]')
 THEN RAISE EXCEPTION 'Employee unavailable' USING ERRCODE='P0422';END IF;
 -- Deactivation preserves the last released name. Refreshes always take the name from the selected account.
 INSERT INTO public.poc_office_people(id,code,actor,name,active)
 VALUES(rid,p->>'code',target.actor,CASE WHEN is_active THEN target.display_name ELSE previous.name END,is_active)
 ON CONFLICT(id) DO UPDATE SET actor=excluded.actor,name=excluded.name,active=excluded.active RETURNING * INTO current_row;
 INSERT INTO public.poc_office_person_history(person_id,revision,actor,prior,current_person)
 VALUES(rid,rev,who,CASE WHEN previous.id IS NOT NULL THEN to_jsonb(previous) END,to_jsonb(current_row));
 INSERT INTO public.poc_office_outbox(revision,kind,item_id) VALUES(rev,'person',rid);
END $$;
REVOKE ALL ON FUNCTION public.poc_office_assign_person(text,jsonb,integer) FROM PUBLIC;
CREATE FUNCTION public.poc_office_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';rev integer;old public.poc_office_items;g public.poc_office_grants;prior public.poc_office_receipts;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');r jsonb;n text;other uuid;payment numeric(19,2);booking public.poc_office_items;snap jsonb;stamp text=to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');expected text[];
BEGIN
 expected=CASE act WHEN 'assignPerson' THEN ARRAY['person'] WHEN 'save' THEN ARRAY['value','owner'] WHEN 'remove' THEN ARRAY[]::text[] WHEN 'issue' THEN ARRAY[]::text[] WHEN 'cancel' THEN ARRAY['reversalId','reason','day'] WHEN 'payment' THEN ARRAY['paymentId','day','amount','transactionId'] WHEN 'tripStatus' THEN ARRAY['status','signature'] END || ARRAY['mutationId','expectedRevision','id','action'];
 IF expected IS NULL OR NOT c ?& expected OR (SELECT count(*) FROM jsonb_object_keys(c))<>cardinality(expected) OR rid IS NULL OR mid IS NULL THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422';END IF;
 SELECT revision INTO rev FROM public.poc_office_state WHERE id FOR UPDATE;
 PERFORM public.poc_office_register_lock(who);
 SELECT * INTO g FROM public.poc_office_grants WHERE actor=who AND enabled FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Office denied' USING ERRCODE='P0403';END IF;
 -- The same row is locked by identity projection when document rights are revoked.
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who FOR SHARE;
 IF act='assignPerson' THEN
  IF NOT (g.manage AND g.person_names AND public.poc_office_allowed(who,'budget',who,true)) THEN RAISE EXCEPTION 'Assignment denied' USING ERRCODE='P0403';END IF;
 ELSE
 SELECT * INTO old FROM public.poc_office_items WHERE id=rid;
 IF old.id IS NOT NULL AND NOT public.poc_office_check(who,old,true) OR old.id IS NULL AND act<>'save' OR old.id IS NULL AND NOT public.poc_office_allowed(who,c->'value'->>'kind',c->>'owner',true) THEN RAISE EXCEPTION 'Office item denied' USING ERRCODE='P0403';END IF;
 IF coalesce(old.value->>'caseId','')<>'' THEN IF NOT coalesce((SELECT can_write FROM public.poc_lock_grant(who,(old.value->>'caseId')::uuid)),false) THEN RAISE EXCEPTION 'Case grant changed' USING ERRCODE='P0403';END IF;END IF;
 END IF;
 SELECT * INTO prior FROM public.poc_office_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Idempotency key reused' USING ERRCODE='P0490';END IF;RETURN prior.receipt;END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409';END IF;rev=rev+1;
 IF act='assignPerson' THEN PERFORM public.poc_office_assign_person(who,c,rev);
 ELSIF act='save' THEN PERFORM public.poc_office_save(who,c,old,rev);
 ELSIF old.deleted THEN RAISE EXCEPTION 'Item removed' USING ERRCODE='P0404';
 ELSIF act='remove' THEN
  IF old.kind='invoice' AND (old.state<>'draft' OR old.legacy) OR old.kind='trip' AND old.state NOT IN('draft','entwurf') OR old.kind='transaction' AND EXISTS(SELECT 1 FROM public.poc_office_payments WHERE transaction_id=rid) THEN RAISE EXCEPTION 'Published value immutable' USING ERRCODE='P0490';END IF;
  IF old.kind IN('budget','transaction') AND EXISTS(SELECT 1 FROM public.poc_office_items WHERE kind='receipt' AND NOT deleted AND (value->>'budgetId'=rid::text OR value->>'transactionId'=rid::text)) THEN RAISE EXCEPTION 'Receipt reference in use' USING ERRCODE='P0490';END IF;
  UPDATE public.poc_office_items SET deleted=true,revision=rev WHERE id=rid;
 ELSIF act='issue' THEN
  IF old.kind<>'invoice' OR old.state<>'draft' OR old.legacy THEN RAISE EXCEPTION 'Invoice already issued' USING ERRCODE='P0490';END IF;
  n=public.poc_office_number(old.value->>'day');
  snap=jsonb_build_object('schemaVersion',1,'id',rid,'number',n,'value',old.value,'total',old.total::text,'prefill',old.snapshot->'prefill','issuedAt',stamp,'issuerActor',who);
  UPDATE public.poc_office_items SET state='issued',number=n,snapshot=snap,revision=rev WHERE id=rid;
 ELSIF act='cancel' THEN
  IF old.kind<>'invoice' OR old.state<>'issued' OR length(btrim(c->>'reason')) NOT BETWEEN 1 AND 2000 OR (c->>'day')::date::text<>c->>'day' OR c->>'day'<old.value->>'day' THEN RAISE EXCEPTION 'Cancellation unavailable' USING ERRCODE='P0490';END IF;
  other=(c->>'reversalId')::uuid;n=public.poc_office_number(c->>'day');
  snap=jsonb_build_object('schemaVersion',1,'id',other,'number',n,'value',old.value||jsonb_build_object('title','Storno: '||(old.value->>'title'),'day',c->>'day'),'total',(-old.total)::text,'originalId',rid,'originalNumber',old.number,'reason',c->>'reason','issuedAt',stamp,'issuerActor',who);
  INSERT INTO public.poc_office_items(id,owner,kind,value,state,revision,number,total,snapshot) VALUES(other,old.owner,'invoice',snap->'value','credit',rev,n,-old.total,snap);
  UPDATE public.poc_office_items SET state='cancelled',revision=rev WHERE id=rid;
  INSERT INTO public.poc_office_history SELECT id,rev,who,act,to_jsonb(i),clock_timestamp() FROM public.poc_office_items i WHERE id=other;
 ELSIF act='payment' THEN
  IF old.kind<>'invoice' OR old.state NOT IN('issued','cancelled') OR c->>'amount' !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$' OR (c->>'day')::date::text<>c->>'day' THEN RAISE EXCEPTION 'Payment invalid' USING ERRCODE='P0422';END IF;
  payment=(c->>'amount')::numeric;
  IF payment=0 OR old.state='cancelled' AND payment>0 OR payment<0 AND payment+coalesce((SELECT sum(amount) FROM public.poc_office_payments WHERE invoice_id=rid),0)<0 THEN RAISE EXCEPTION 'Refund exceeds receipts' USING ERRCODE='P0490';END IF;
  IF c->>'transactionId'<>'' THEN
   SELECT * INTO booking FROM public.poc_office_items WHERE id=(c->>'transactionId')::uuid AND kind='transaction' AND NOT deleted;
   IF NOT public.poc_office_check(who,booking,false) OR (booking.value->>'amount')::numeric<>payment OR booking.value->>'day'<>c->>'day' THEN RAISE EXCEPTION 'Booking mismatch' USING ERRCODE='P0403';END IF;
  END IF;
  INSERT INTO public.poc_office_payments VALUES((c->>'paymentId')::uuid,rid,(c->>'day')::date,payment,nullif(c->>'transactionId','')::uuid,who,rev);
  UPDATE public.poc_office_items SET revision=rev WHERE id=rid;
 ELSIF act='tripStatus' THEN
  IF old.kind<>'trip' OR old.state IN('ausgezahlt') OR c->>'signature'<>g.display_name THEN RAISE EXCEPTION 'Trip signature invalid' USING ERRCODE='P0422';END IF;
  IF c->>'status' IN('entwurf','eingereicht') THEN
   IF old.owner<>who OR old.state NOT IN('entwurf','eingereicht','abgelehnt') OR c->>'status'='eingereicht' AND old.state<>'entwurf' THEN RAISE EXCEPTION 'Driver transition invalid' USING ERRCODE='P0490';END IF;
  ELSE
   IF NOT (g.mileage_approve OR g.manage) OR old.owner=who AND NOT g.manage OR NOT (old.state='eingereicht' AND c->>'status' IN('geprueft','abgelehnt') OR old.state='geprueft' AND c->>'status' IN('genehmigt','abgelehnt') OR old.state='genehmigt' AND c->>'status'='ausgezahlt') THEN RAISE EXCEPTION 'Approval transition invalid' USING ERRCODE='P0403';END IF;
  END IF;
  UPDATE public.poc_office_items SET state=c->>'status',revision=rev,snapshot=coalesce(snapshot,'{}')||jsonb_build_object(c->>'status',jsonb_build_object('actor',who,'name',g.display_name,'at',stamp)) WHERE id=rid;
 ELSE RAISE EXCEPTION 'Unknown office action' USING ERRCODE='P0422';END IF;
 r=jsonb_build_object('mutationId',mid,'id',rid,'revision',rev,'status','committed','committedAt',stamp);
 IF n IS NOT NULL THEN r=r||jsonb_build_object('number',n);END IF;IF other IS NOT NULL THEN r=r||jsonb_build_object('reversalId',other);END IF;
 IF act='assignPerson' THEN r=r||'{"assignment":true}'::jsonb; END IF;
 INSERT INTO public.poc_office_receipts VALUES(who,mid,fp,rid,r);
 IF act<>'assignPerson' THEN
 INSERT INTO public.poc_office_history SELECT id,rev,who,act,to_jsonb(i),clock_timestamp() FROM public.poc_office_items i WHERE id=rid;
 INSERT INTO public.poc_office_outbox(revision,kind,item_id) SELECT rev,kind,id FROM public.poc_office_items WHERE id=rid;
 END IF;
 UPDATE public.poc_office_state SET revision=rev WHERE id;RETURN r;
END $$;
