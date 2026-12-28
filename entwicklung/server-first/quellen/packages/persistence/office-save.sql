CREATE FUNCTION public.poc_office_save(who text,c jsonb,old public.poc_office_items,rev integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v jsonb=c->'value';k text=v->>'kind';own text=c->>'owner';rid uuid=(c->>'id')::uuid;amount numeric(19,2)=0;snap jsonb;q public.poc_office_items;rate public.poc_office_items;stage jsonb;day text;
BEGIN
 PERFORM public.poc_office_validate(v);
 IF NOT public.poc_office_register_case(who,v,true) OR NOT public.poc_office_allowed(who,k,own,true) OR NOT EXISTS(SELECT 1 FROM public.poc_office_grants WHERE actor=own AND enabled) OR old.id IS NULL AND own<>who AND NOT EXISTS(SELECT 1 FROM public.poc_office_grants WHERE actor=who AND (manage OR k='qualification' AND qualification_all)) THEN RAISE EXCEPTION 'Owner unavailable' USING ERRCODE='P0403';END IF;
 IF old.id IS NOT NULL AND (old.owner<>own OR old.kind<>k OR old.deleted OR k='invoice' AND (old.state<>'draft' OR old.legacy) OR k='trip' AND old.state NOT IN('entwurf','draft')) THEN RAISE EXCEPTION 'Historical value immutable' USING ERRCODE='P0490';END IF;
 IF coalesce(v->>'caseId','')<>'' THEN PERFORM public.poc_lock_grant(who,(v->>'caseId')::uuid);IF NOT EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id=(v->>'caseId')::uuid AND can_write) THEN RAISE EXCEPTION 'Case denied' USING ERRCODE='P0403';END IF;END IF;
 IF k='receipt' THEN
  IF v->>'budgetId'<>'' AND NOT EXISTS(SELECT 1 FROM public.poc_office_items i WHERE id=(v->>'budgetId')::uuid AND kind='budget' AND NOT deleted AND public.poc_office_check(who,i,false)) OR v->>'transactionId'<>'' AND NOT EXISTS(SELECT 1 FROM public.poc_office_items i WHERE id=(v->>'transactionId')::uuid AND kind='transaction' AND NOT deleted AND public.poc_office_check(who,i,false)) THEN RAISE EXCEPTION 'Receipt reference unavailable' USING ERRCODE='P0403';END IF;
 END IF;
 IF k='budget' AND v->>'personCode'<>'' AND (old.value->>'personCode') IS DISTINCT FROM (v->>'personCode') AND NOT EXISTS(
  SELECT 1 FROM public.poc_office_people p
  WHERE p.code=v->>'personCode' AND p.active AND (p.actor IS NULL OR EXISTS(
   SELECT 1 FROM public.poc_office_grants a WHERE a.actor=p.actor AND a.enabled FOR SHARE))) THEN RAISE EXCEPTION 'Employee code missing' USING ERRCODE='P0422';END IF;
 IF k='transaction' THEN
  IF old.id IS NOT NULL AND EXISTS(SELECT 1 FROM public.poc_office_payments WHERE transaction_id=rid) THEN RAISE EXCEPTION 'Allocated booking immutable' USING ERRCODE='P0490';END IF;
  IF v->>'budgetId'<>'' AND NOT EXISTS(SELECT 1 FROM public.poc_office_items WHERE id=(v->>'budgetId')::uuid AND kind='budget' AND NOT deleted) THEN RAISE EXCEPTION 'Budget missing' USING ERRCODE='P0422';END IF;
 END IF;
 IF k IN('qualification','rate') AND EXISTS(SELECT 1 FROM public.poc_office_items i WHERE i.id<>rid AND i.kind=k AND NOT i.deleted AND (k='rate' OR i.owner=own) AND i.value->>'from'<=coalesce(nullif(v->>'through',''),'9999-12-31') AND v->>'from'<=coalesce(nullif(i.value->>'through',''),'9999-12-31')) THEN RAISE EXCEPTION 'Validity overlap' USING ERRCODE='P0490';END IF;
 IF k='invoice' THEN
  SELECT sum(round((l->>'quantity')::numeric*(l->>'unitPrice')::numeric,2)) INTO amount FROM jsonb_array_elements(v->'lines') l;
  IF v->'calculation'<>'null'::jsonb THEN
   IF v->>'stage' IS DISTINCT FROM v->'calculation'->>'stage' OR (SELECT min(x->>'from') FROM jsonb_array_elements(v->'calculation'->'rows') x) IS DISTINCT FROM v->>'from' OR (SELECT max(x->>'through') FROM jsonb_array_elements(v->'calculation'->'rows') x) IS DISTINCT FROM v->>'through' THEN RAISE EXCEPTION 'Calculation profile changed' USING ERRCODE='P0422';END IF;
   IF amount<>public.poc_office_remuneration(v->'calculation') AND btrim(v->>'amountReason')='' THEN RAISE EXCEPTION 'Manual amount reason required' USING ERRCODE='P0422';END IF;
  END IF;
  IF amount<=0 THEN RAISE EXCEPTION 'Invoice total must be positive' USING ERRCODE='P0422';END IF;
  IF v->>'due'='' THEN v=jsonb_set(v,'{due}',to_jsonb(((v->>'day')::date+30)::text));END IF;
  IF v->>'qualificationId'<>'' THEN
   SELECT * INTO q FROM public.poc_office_items WHERE id=(v->>'qualificationId')::uuid AND kind='qualification' AND NOT deleted;
   day=coalesce(nullif(v->>'from',''),v->>'day');
   IF q.id IS NULL OR NOT public.poc_office_check(who,q,false) OR q.value->>'from'>day OR q.value->>'through'<>'' AND q.value->>'through'<coalesce(nullif(v->>'through',''),day) THEN RAISE EXCEPTION 'Qualification not valid for period' USING ERRCODE='P0490';END IF;
   stage=public.poc_office_stage(q.value);
   IF (stage->>'value'<>v->>'stage' OR stage->>'kind'<>'source') AND btrim(v->>'overrideReason')='' THEN RAISE EXCEPTION 'Manual qualification confirmation required' USING ERRCODE='P0422';END IF;
   snap=jsonb_build_object('prefill',stage||jsonb_build_object('id',q.id,'revision',q.revision,'owner',q.owner,'from',q.value->>'from','through',q.value->>'through','day',day,'rule','legacy-remuneration-prefill.v1','selected',v->>'stage','manualReason',v->>'overrideReason'));
  ELSE
   IF v->>'stage'<>'' AND btrim(v->>'overrideReason')='' THEN RAISE EXCEPTION 'Manual stage requires reason' USING ERRCODE='P0422';END IF;
   snap=jsonb_build_object('prefill',jsonb_build_object('kind','manual','selected',v->>'stage','manualReason',v->>'overrideReason'));
  END IF;
 END IF;
 IF k='trip' THEN
  IF NOT EXISTS(SELECT 1 FROM public.poc_office_items WHERE id=(v->>'vehicleId')::uuid AND kind='vehicle' AND owner=own AND NOT deleted AND value->>'active'='aktiv') THEN RAISE EXCEPTION 'Vehicle unavailable' USING ERRCODE='P0422';END IF;
  SELECT * INTO rate FROM public.poc_office_items WHERE kind='rate' AND NOT deleted AND value->>'from'<=v->>'day' AND (value->>'through'='' OR value->>'through'>=v->>'day');
  IF rate.id IS NULL AND v->>'overrideAmount'='' THEN RAISE EXCEPTION 'No valid rate; explicit amount and reason required' USING ERRCODE='P0422';END IF;
  amount=coalesce(nullif(v->>'overrideAmount','')::numeric,round((v->>'kilometers')::numeric*(rate.value->>'amount')::numeric,2));
  snap=jsonb_build_object('rateId',rate.id,'rateRevision',rate.revision,'rate',rate.value,'amount',amount::text,'manualReason',v->>'overrideReason');
 END IF;
 INSERT INTO public.poc_office_items(id,owner,kind,value,state,revision,total,snapshot) VALUES(rid,own,k,v,CASE WHEN k='trip' THEN 'entwurf' ELSE 'draft' END,rev,amount,snap)
 ON CONFLICT(id) DO UPDATE SET value=excluded.value,revision=excluded.revision,total=excluded.total,snapshot=excluded.snapshot;
END $$;
