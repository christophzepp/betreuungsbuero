BEGIN;
CREATE TABLE public.poc_finance_fields(section text PRIMARY KEY,path text[] NOT NULL,fields jsonb NOT NULL);
CREATE TABLE public.poc_bank_grants(actor text PRIMARY KEY,can_view boolean NOT NULL DEFAULT false,can_manage boolean NOT NULL DEFAULT false);
CREATE TABLE public.poc_finance_history(case_id uuid NOT NULL REFERENCES public.poc_cases(id),revision integer NOT NULL,actor text NOT NULL,mutation_id uuid NOT NULL,section text NOT NULL,entry text NOT NULL,reason text NOT NULL,before_value jsonb NOT NULL,after_value jsonb NOT NULL,before_record jsonb,after_record jsonb,at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(case_id,revision));
CREATE TABLE public.poc_finance_snapshots(id uuid PRIMARY KEY,case_id uuid NOT NULL REFERENCES public.poc_cases(id),revision integer NOT NULL,day date NOT NULL,label text NOT NULL,data jsonb NOT NULL,actor text NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE FUNCTION public.poc_finance_state(doc jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_object_agg(key,value),'{}') FROM jsonb_each(doc) WHERE key IN ('banks','handkasse','assets','schuldenregulierung','livelihood')
$$;
CREATE FUNCTION public.poc_finance_snapshot(who text,cid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE value jsonb;
BEGIN
 SELECT public.poc_finance_state(c.data) INTO value FROM public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=who WHERE c.id=cid AND public.poc_catalog_case(cid);
 IF value IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view) THEN value=value-'banks'; END IF;
 RETURN value;
END $$;
CREATE FUNCTION public.poc_finance_apply(who text,cid uuid,expected integer,sid text,parent text,target text,action text,changes jsonb,identity uuid,mutation uuid,reason text,mirrors jsonb)
RETURNS TABLE(revision integer,entry text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; doc jsonb; before_doc jsonb; current_revision integer; spec public.poc_finance_fields%ROWTYPE; path text[]; list jsonb; previous jsonb; next_value jsonb; idx integer; pidx integer; source_id text; f record; definition jsonb; actual text; debt jsonb; mirror_path text[]; prior_mirrors jsonb; result jsonb;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF sid='accounts' AND NOT EXISTS(SELECT 1 FROM public.poc_bank_grants WHERE actor=who AND can_view AND can_manage FOR SHARE) THEN RAISE EXCEPTION 'Bank denied' USING ERRCODE='P0403'; END IF;
 SELECT * INTO spec FROM public.poc_finance_fields WHERE section=sid;
 IF spec.section IS NULL OR expected IS NULL OR expected<1 OR expected>=2147483647 OR identity IS NULL OR mutation IS NULL OR action IS NULL OR action NOT IN ('add','change','remove') OR changes IS NULL OR jsonb_typeof(changes)<>'object' OR reason IS NULL OR length(reason)>2000 OR action<>'add' AND reason !~ '\S' THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422'; END IF;
 SELECT c.data,c.revision INTO doc,current_revision FROM public.poc_cases c WHERE c.id=cid FOR UPDATE;
 IF current_revision<>expected THEN RETURN; END IF;
 before_doc=public.poc_finance_state(doc);path=spec.path;
 IF sid='payments' THEN
  pidx=public.poc_care_index(coalesce(doc->'schuldenregulierung','[]'),parent);
  debt=doc->'schuldenregulierung'->pidx;
  IF debt IS NULL THEN RAISE EXCEPTION 'Missing debt' USING ERRCODE='P0404'; END IF;
  path=ARRAY['schuldenregulierung',pidx::text,'payments'];
 ELSIF parent<>'' OR parent IS NULL THEN RAISE EXCEPTION 'Invalid parent' USING ERRCODE='P0422'; END IF;
 list=coalesce(doc#>path,'[]');IF jsonb_typeof(list)<>'array' THEN RAISE EXCEPTION 'Unsupported list' USING ERRCODE='P0422'; END IF;
 IF action='add' THEN
  IF target<>'new' OR target IS NULL THEN RAISE EXCEPTION 'Invalid target' USING ERRCODE='P0422'; END IF;
  idx=jsonb_array_length(list);previous=NULL;
 ELSE idx=public.poc_care_index(list,target);previous=list->idx;
  IF previous IS NULL OR jsonb_typeof(previous)<>'object' THEN RAISE EXCEPTION 'Missing entry' USING ERRCODE='P0404'; END IF;
 END IF;
 IF sid<>'debts' AND previous->>'source'='schuldenregulierung' THEN RAISE EXCEPTION 'Debt owns mirror' USING ERRCODE='P0422'; END IF;
 IF previous->>'source'='bank-provider' THEN RAISE EXCEPTION 'Bank source is immutable' USING ERRCODE='P0422'; END IF;
 next_value=coalesce(previous,'{}');
 FOR f IN SELECT key,value FROM jsonb_each(changes) LOOP
  IF f.key='receiptVersion' AND f.value#>>'{}'<>'' THEN
   IF f.value#>>'{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR NOT EXISTS(SELECT 1 FROM public.poc_document_versions d WHERE d.id=(f.value#>>'{}')::uuid AND d.case_id=cid AND d.state='available' FOR SHARE) THEN RAISE EXCEPTION 'Receipt version unavailable' USING ERRCODE='P0422'; END IF;
  END IF;
  definition=spec.fields->f.key;IF definition IS NULL THEN RAISE EXCEPTION 'Unknown field' USING ERRCODE='P0422'; END IF;
  IF definition->>'kind'='flag' THEN
   IF jsonb_typeof(f.value)<>'boolean' THEN RAISE EXCEPTION 'Invalid flag' USING ERRCODE='P0422'; END IF;
  ELSE
   IF jsonb_typeof(f.value)<>'string' OR public.poc_utf16_length(f.value#>>'{}')>(definition->>'max')::integer THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='P0422'; END IF;
   IF definition->>'required'='true' AND f.value#>>'{}' !~ '\S' THEN RAISE EXCEPTION 'Required value' USING ERRCODE='P0422'; END IF;
   IF f.value#>>'{}'<>'' THEN
    IF definition->>'kind'='money' AND (f.value#>>'{}' !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$' OR f.value#>>'{}'='-0.00' OR sid IN ('cash','payments','debts') AND (f.value#>>'{}')::numeric<0) THEN RAISE EXCEPTION 'Invalid money' USING ERRCODE='P0422'; END IF;
    IF definition->>'kind'='date' AND (f.value#>>'{}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR public.poc_care_day(f.value#>>'{}') IS NULL) THEN RAISE EXCEPTION 'Invalid date' USING ERRCODE='P0422'; END IF;
    IF definition ? 'choices' AND NOT (definition->'choices' ? (f.value#>>'{}')) THEN RAISE EXCEPTION 'Invalid choice' USING ERRCODE='P0422'; END IF;
   END IF;
  END IF;
  next_value=public.poc_care_set(next_value,string_to_array(f.key,'.'),f.value);
 END LOOP;
 IF action='add' AND EXISTS(SELECT 1 FROM jsonb_each(spec.fields) required_field WHERE required_field.value->>'required'='true' AND NOT changes ? required_field.key) THEN RAISE EXCEPTION 'Missing field' USING ERRCODE='P0422'; END IF;
 IF action='remove' THEN
  IF changes<>'{}' THEN RAISE EXCEPTION 'Invalid removal' USING ERRCODE='P0422'; END IF;
  list=list-idx;actual=target;
 ELSE
  IF NOT next_value ? '__sfCareIdentity' THEN next_value=next_value||jsonb_build_object('__sfCareIdentity',identity); END IF;
  IF action='add' THEN next_value=next_value||jsonb_build_object('id',identity); END IF;
  actual='ref:'||(next_value->>'__sfCareIdentity');list=jsonb_set(list,ARRAY[idx::text],next_value,true);
 END IF;
 IF sid='accounts' THEN PERFORM public.poc_finance_bind(cid,previous,CASE WHEN action='remove' THEN NULL ELSE next_value END); END IF;
 IF sid='payments' THEN doc=jsonb_set(doc,path,list,true); ELSE doc=public.poc_care_set(doc,path,list); END IF;
 IF sid IN ('debts','payments') THEN
  debt=CASE WHEN sid='debts' THEN CASE WHEN action='remove' THEN previous ELSE next_value END ELSE doc->'schuldenregulierung'->pidx END;
  source_id=coalesce(debt->>'id',debt->>'__sfCareIdentity');
  IF mirrors IS NULL OR jsonb_typeof(mirrors)<>'object' OR ARRAY(SELECT jsonb_object_keys(mirrors) ORDER BY 1)<>ARRAY['cash','debtsBegin','debtsEnd','expenses'] THEN RAISE EXCEPTION 'Missing mirrors' USING ERRCODE='P0422'; END IF;
  FOR f IN SELECT key,value FROM jsonb_each(mirrors) LOOP
   mirror_path=CASE f.key WHEN 'cash' THEN ARRAY['handkasse'] WHEN 'expenses' THEN ARRAY['livelihood','expenses'] ELSE ARRAY['assets',f.key] END;
   IF jsonb_typeof(f.value)<>'array' OR EXISTS(SELECT 1 FROM jsonb_array_elements(f.value) v WHERE v->>'source' IS DISTINCT FROM 'schuldenregulierung' OR v->>'sourceId' IS DISTINCT FROM source_id) THEN RAISE EXCEPTION 'Invalid mirror scope' USING ERRCODE='P0422'; END IF;
   prior_mirrors=coalesce(doc#>mirror_path,'[]');IF jsonb_typeof(prior_mirrors)<>'array' THEN RAISE EXCEPTION 'Invalid mirror collection' USING ERRCODE='P0422'; END IF;
   SELECT coalesce(jsonb_agg(v ORDER BY n),'[]') INTO result FROM jsonb_array_elements(prior_mirrors) WITH ORDINALITY x(v,n) WHERE NOT coalesce(v->>'source'='schuldenregulierung' AND v->>'sourceId'=source_id,false);
   doc=public.poc_care_set(doc,mirror_path,result||f.value);
  END LOOP;
 ELSIF mirrors<>'{}' OR mirrors IS NULL THEN RAISE EXCEPTION 'Invalid mirrors' USING ERRCODE='P0422'; END IF;
 UPDATE public.poc_cases SET data=doc,revision=expected+1 WHERE id=cid;
 INSERT INTO public.poc_finance_history(case_id,revision,actor,mutation_id,section,entry,reason,before_value,after_value,before_record,after_record) VALUES(cid,expected+1,who,mutation,sid,actual,reason,before_doc,public.poc_finance_state(doc),previous,CASE WHEN action='remove' THEN NULL ELSE next_value END);
 RETURN QUERY SELECT expected+1,actual;
END $$;
REVOKE ALL ON public.poc_finance_fields,public.poc_bank_grants,public.poc_finance_history,public.poc_finance_snapshots FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_finance_state(jsonb),public.poc_finance_snapshot(text,uuid),public.poc_finance_apply(text,uuid,integer,text,text,text,text,jsonb,uuid,uuid,text,jsonb) FROM PUBLIC;
COMMIT;
