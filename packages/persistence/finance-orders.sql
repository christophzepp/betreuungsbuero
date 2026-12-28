CREATE TABLE public.poc_bank_payment_grants(actor text PRIMARY KEY,can_pay boolean NOT NULL DEFAULT false);
CREATE TABLE public.poc_bank_orders(case_id uuid NOT NULL REFERENCES public.poc_cases(id),id uuid NOT NULL,account_id uuid NOT NULL,provider_key text NOT NULL REFERENCES public.poc_bank_bindings(provider_key),state text NOT NULL CHECK(state IN ('draft','approved','unknown','submitted','cancelled','settled')),payments jsonb NOT NULL,provider_id text NOT NULL DEFAULT '',note text NOT NULL DEFAULT '',claim_token uuid,submitted_by text,created_by text NOT NULL,PRIMARY KEY(case_id,id));
CREATE TABLE public.poc_bank_payment_identities(provider_key text NOT NULL,payment_id uuid NOT NULL,order_id uuid NOT NULL,PRIMARY KEY(provider_key,payment_id));
REVOKE ALL ON public.poc_bank_payment_identities FROM PUBLIC;
CREATE TABLE public.poc_bank_order_history(case_id uuid NOT NULL,order_id uuid NOT NULL,revision integer NOT NULL,actor text NOT NULL,action text NOT NULL,details jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(case_id,revision));
REVOKE ALL ON public.poc_bank_orders,public.poc_bank_order_history,public.poc_bank_payment_grants FROM PUBLIC;
CREATE FUNCTION public.poc_bank_order_change(who text,cid uuid,expected integer,oid uuid,action text,account text,payments jsonb,note text,token uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
CREATE FUNCTION public.poc_bank_order_finish(cid uuid,oid uuid,token uuid,provider text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o public.poc_bank_orders%ROWTYPE; rev integer; job uuid=gen_random_uuid();
BEGIN
 SELECT revision INTO rev FROM public.poc_cases WHERE id=cid FOR UPDATE;
 SELECT * INTO o FROM public.poc_bank_orders WHERE case_id=cid AND id=oid AND claim_token=token FOR UPDATE;
 IF FOUND AND o.state='submitted' AND o.provider_id=provider THEN RETURN; END IF;
 IF NOT FOUND OR o.state<>'unknown' OR coalesce(provider,'')='' OR length(provider)>200 THEN RAISE EXCEPTION 'Invalid provider confirmation' USING ERRCODE='P0460'; END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 UPDATE public.poc_bank_orders SET state='submitted',provider_id=provider WHERE case_id=cid AND id=oid;
 UPDATE public.poc_cases SET revision=rev+1 WHERE id=cid;
 INSERT INTO public.poc_bank_order_history(case_id,order_id,revision,actor,action,details) VALUES(cid,oid,rev+1,o.submitted_by,'provider-confirmed',jsonb_build_object('providerId',provider));
 INSERT INTO public.poc_receipts(actor,mutation_id,case_id,fingerprint,receipt,operation) VALUES(o.submitted_by,token,cid,encode(sha256(convert_to(jsonb_build_array('finance.order-result.v1',cid,oid,provider)::text,'UTF8')),'hex'),jsonb_build_object('caseId',cid,'mutationId',token,'revision',rev+1,'status','committed','operation','finance.order-result.v1','section','orders','entry',oid,'committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'followUp',jsonb_build_object('jobId',job,'status','pending')),'finance.order-result.v1');
 INSERT INTO public.poc_audit VALUES(o.submitted_by,token,cid,rev+1);
 INSERT INTO public.poc_outbox(actor,mutation_id,event_type,payload,job_id) VALUES(o.submitted_by,token,'case.finance.changed',jsonb_build_object('caseId',cid,'revision',rev+1,'section','orders'),job);
END $$;
REVOKE ALL ON FUNCTION public.poc_bank_order_change(text,uuid,integer,uuid,text,text,jsonb,text,uuid),public.poc_bank_order_finish(uuid,uuid,uuid,text) FROM PUBLIC;
