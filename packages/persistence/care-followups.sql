-- Narrow case-bound AP17 owner store used by AP15 planning callers. Never duplicate it in case JSON.
CREATE TABLE public.poc_care_followups(case_id uuid NOT NULL REFERENCES public.poc_cases(id),section text NOT NULL REFERENCES public.poc_care_fields(section),id uuid NOT NULL,data jsonb NOT NULL,PRIMARY KEY(case_id,section,id));
REVOKE ALL ON public.poc_care_followups FROM PUBLIC;
CREATE FUNCTION public.poc_apply_care_followup(who text,cid uuid,expected integer,sid text,target text,action text,changes jsonb,mutation uuid,identity uuid,source text)
RETURNS TABLE(revision integer,entry text,record jsonb) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE spec public.poc_care_fields%ROWTYPE; previous jsonb; next_value jsonb; current_revision integer; rid uuid; f record; definition jsonb; origins jsonb;
BEGIN
 PERFORM public.poc_care_snapshot(who,cid);SELECT c.revision INTO current_revision FROM public.poc_cases c WHERE c.id=cid;
 IF expected IS NULL THEN RAISE EXCEPTION 'Revision required' USING ERRCODE='P0428'; END IF;
 IF expected<>current_revision THEN RETURN; END IF;
 IF expected=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 SELECT * INTO spec FROM public.poc_care_fields WHERE section=sid AND path[1]='followUps';
 IF NOT FOUND OR mutation IS NULL OR identity IS NULL OR action IS NULL OR action NOT IN ('add','change','remove') OR jsonb_typeof(changes) IS DISTINCT FROM 'object' OR source IS NULL THEN RAISE EXCEPTION 'Invalid follow-up' USING ERRCODE='P0422'; END IF;
 IF action='add' THEN
  IF target<>'new' THEN RAISE EXCEPTION 'Invalid new entry' USING ERRCODE='P0422'; END IF;rid=identity;
 ELSE
  IF target !~ '^ref:[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'Stable target required' USING ERRCODE='P0422'; END IF;rid=substring(target,5)::uuid;
  SELECT data INTO previous FROM public.poc_care_followups WHERE case_id=cid AND section=sid AND id=rid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing follow-up' USING ERRCODE='P0404'; END IF;
  IF previous ? '__sfFinanceSource' THEN RAISE EXCEPTION 'Finance owns follow-up' USING ERRCODE='P0422'; END IF;
 END IF;
 next_value=coalesce(previous,jsonb_build_object('id',rid,'__sfCareIdentity',rid,'createdAt',clock_timestamp(),'__sfCareSource',source));origins=coalesce(next_value->'__sfCareOrigins','{}');
 FOR f IN SELECT key,value FROM jsonb_each(changes) LOOP
  definition=spec.fields->f.key;
  IF definition IS NULL THEN RAISE EXCEPTION 'Unknown field' USING ERRCODE='P0422'; END IF;
  IF definition->>'kind'='flag' THEN
   IF jsonb_typeof(f.value)<>'boolean' THEN RAISE EXCEPTION 'Invalid flag' USING ERRCODE='P0422'; END IF;
  ELSIF definition->>'kind'='integer' THEN
   IF jsonb_typeof(f.value)<>'number' OR f.value::text !~ '^(0|[1-9][0-9]{0,5})$' OR (f.value::text)::integer>100000 THEN RAISE EXCEPTION 'Invalid integer' USING ERRCODE='P0422'; END IF;
  ELSE
   IF jsonb_typeof(f.value)<>'string' OR public.poc_utf16_length(f.value#>>'{}')>(definition->>'max')::integer THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='P0422'; END IF;
   IF definition->>'kind'='date' AND f.value#>>'{}'<>'' AND (f.value#>>'{}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR public.poc_care_day(f.value#>>'{}') IS NULL) THEN RAISE EXCEPTION 'Invalid day' USING ERRCODE='P0422'; END IF;
   IF definition ? 'choices' AND f.value#>>'{}'<>'' AND NOT (definition->'choices' ? (f.value#>>'{}')) THEN RAISE EXCEPTION 'Invalid choice' USING ERRCODE='P0422'; END IF;
  END IF;
  next_value=jsonb_set(next_value,ARRAY[f.key],f.value,true);origins=jsonb_set(origins,ARRAY[f.key],jsonb_build_object('source',source,'value',f.value,'revision',expected+1),true);
 END LOOP;
 IF action='remove' THEN
  IF changes<>'{}' THEN RAISE EXCEPTION 'Invalid removal' USING ERRCODE='P0422'; END IF;
  DELETE FROM public.poc_care_followups WHERE case_id=cid AND section=sid AND id=rid;next_value=NULL;
 ELSE
  IF coalesce(btrim(next_value->>'title'),'')='' THEN RAISE EXCEPTION 'Title required' USING ERRCODE='P0422'; END IF;
  IF sid='linked-tasks' AND public.poc_care_day(next_value->>'startDate')>public.poc_care_day(next_value->>'dueDate') OR sid='linked-deadlines' AND public.poc_care_day(next_value->>'baseDate')>public.poc_care_day(next_value->>'dueDate') THEN RAISE EXCEPTION 'Invalid interval' USING ERRCODE='P0422'; END IF;
  IF sid='linked-calendar' THEN
   IF coalesce(next_value->>'startTime','')<>'' AND next_value->>'startTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR coalesce(next_value->>'endTime','')<>'' AND next_value->>'endTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Invalid time' USING ERRCODE='P0422'; END IF;
   IF next_value->>'status' IN ('open','done') THEN RAISE EXCEPTION 'Calendar publication requires AP17 zone/disambiguation contract' USING ERRCODE='P0422'; END IF;
  END IF;
  next_value=next_value||jsonb_build_object('__sfCareOrigins',origins,'updatedAt',clock_timestamp());
  INSERT INTO public.poc_care_followups VALUES(cid,sid,rid,next_value) ON CONFLICT(case_id,section,id) DO UPDATE SET data=excluded.data;
 END IF;
 UPDATE public.poc_cases SET revision=expected+1 WHERE id=cid;
 INSERT INTO public.poc_care_history(case_id,revision,section,entry,actor,mutation_id,action,source,before_value,after_value) VALUES(cid,expected+1,sid,'ref:'||rid::text,who,mutation,action,source,previous,next_value);
 RETURN QUERY SELECT expected+1,'ref:'||rid::text,next_value;
END $$;
REVOKE ALL ON FUNCTION public.poc_apply_care_followup(text,uuid,integer,text,text,text,jsonb,uuid,uuid,text) FROM PUBLIC;
