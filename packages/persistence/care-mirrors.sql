BEGIN;
CREATE TABLE public.poc_care_mirrors(case_id uuid NOT NULL,source text NOT NULL,entry_id uuid NOT NULL,PRIMARY KEY(case_id,source),UNIQUE(case_id,entry_id),
 FOREIGN KEY(case_id,entry_id) REFERENCES public.poc_documentation(case_id,id));
REVOKE ALL ON public.poc_care_mirrors FROM PUBLIC;
CREATE FUNCTION public.poc_care_mirror(who text,cid uuid,source_key text,legacy_key text,new_id uuid,fields jsonb,mutation uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; eid uuid; previous jsonb; next_value jsonb; prior_generated jsonb; f record; matches integer; doc_revision integer;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF source_key IS NULL OR source_key !~ '^care:[a-z-]+(:[0-9a-f-]{36})?(:part:[1-9][0-9]?)?$' OR new_id IS NULL OR mutation IS NULL OR fields IS NULL OR jsonb_typeof(fields)<>'object'
 OR ARRAY(SELECT jsonb_object_keys(fields) ORDER BY 1)<>ARRAY['actor','contactType','date','detail','freeDetail','occurredAt','source','type','year']
 THEN RAISE EXCEPTION 'Invalid mirror' USING ERRCODE='P0422'; END IF;
 FOR f IN SELECT key,value FROM jsonb_each(fields) LOOP
  IF jsonb_typeof(f.value)<>'string' OR public.poc_utf16_length(f.value#>>'{}')>8000 THEN RAISE EXCEPTION 'Invalid mirror text' USING ERRCODE='P0422'; END IF;
 END LOOP;
 SELECT entry_id INTO eid FROM public.poc_care_mirrors WHERE case_id=cid AND source=source_key;
 IF eid IS NULL AND legacy_key IS NOT NULL THEN
  SELECT count(*) INTO matches FROM public.poc_documentation WHERE case_id=cid AND (data->>'__hiKey'=legacy_key OR data->>'__gdpKey'=legacy_key);
  IF matches>1 THEN RAISE EXCEPTION 'Ambiguous mirror' USING ERRCODE='P0422'; END IF;
  SELECT id INTO eid FROM public.poc_documentation WHERE case_id=cid AND (data->>'__hiKey'=legacy_key OR data->>'__gdpKey'=legacy_key);
 END IF;
 IF eid IS NULL THEN
  eid=new_id;next_value=fields||jsonb_build_object('note','','reportRelevant',false,'reportSummary','','topicCodes','[]'::jsonb,'reportTargets','[]'::jsonb,'__sfCareGenerated',fields);
  IF source_key LIKE 'care:contacts:%' THEN next_value=next_value||jsonb_build_object('eventKind','contact','participants',jsonb_build_array('cared_person'),'countsAsPersonalContact',true); END IF;
  INSERT INTO public.poc_documentation(case_id,id,data) VALUES(cid,eid,next_value);
 ELSE
  SELECT data INTO previous FROM public.poc_documentation WHERE case_id=cid AND id=eid FOR UPDATE;
  next_value=previous;prior_generated=coalesce(previous->'__sfCareGenerated','{}');
  FOR f IN SELECT key,value FROM jsonb_each(fields) LOOP
   -- Report-approved text and independent edits are immutable to automatic prefill.
   IF coalesce(previous->'reportRelevant','false')='false'::jsonb AND (previous->f.key IS NULL OR previous->f.key=prior_generated->f.key)
   THEN next_value=jsonb_set(next_value,ARRAY[f.key],f.value,true); END IF;
  END LOOP;
  next_value=jsonb_set(next_value-'__sfCareSourceRemoved'-'__sfCareAutomaticallyRetired','{__sfCareGenerated}',fields,true);
  UPDATE public.poc_documentation SET data=next_value,revision=revision+1,care_removed_at=CASE WHEN previous->'__sfCareAutomaticallyRetired'='true'::jsonb THEN NULL ELSE care_removed_at END WHERE case_id=cid AND id=eid AND revision<2147483647;
  IF NOT FOUND THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 END IF;
 SELECT revision INTO doc_revision FROM public.poc_documentation WHERE case_id=cid AND id=eid;
 INSERT INTO public.poc_care_documentation_history(case_id,entry_id,revision,actor,mutation_id,action,source,before_value,after_value)
 VALUES(cid,eid,doc_revision,who,mutation,'derived',source_key,previous,next_value);
 INSERT INTO public.poc_care_mirrors VALUES(cid,source_key,eid) ON CONFLICT(case_id,source) DO NOTHING;
 RETURN eid;
END $$;
REVOKE ALL ON FUNCTION public.poc_care_mirror(text,uuid,text,text,uuid,jsonb,uuid) FROM PUBLIC;
COMMIT;
