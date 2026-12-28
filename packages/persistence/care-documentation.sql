BEGIN;
ALTER TABLE public.poc_documentation ADD COLUMN care_removed_at timestamptz;
CREATE TABLE public.poc_care_documentation_history(sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,case_id uuid NOT NULL,entry_id uuid NOT NULL,revision integer NOT NULL,
 source text NOT NULL DEFAULT 'manual',actor text NOT NULL,mutation_id uuid NOT NULL,action text NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),before_value jsonb,after_value jsonb,
 UNIQUE(case_id,entry_id,revision));
REVOKE ALL ON public.poc_care_documentation_history FROM PUBLIC;
CREATE FUNCTION public.poc_care_documentation(who text,cid uuid,target uuid,expected integer,action text,changes jsonb,mutation uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; previous jsonb; next_value jsonb; current_revision integer; result integer; f record; definition jsonb; definitions jsonb;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF expected IS NULL THEN RAISE EXCEPTION 'Revision required' USING ERRCODE='P0428'; END IF;
 IF expected=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 IF target IS NULL OR expected<1 OR mutation IS NULL OR action IS NULL OR action NOT IN ('add','change','remove') OR changes IS NULL OR jsonb_typeof(changes)<>'object' THEN RAISE EXCEPTION 'Invalid documentation command' USING ERRCODE='P0422'; END IF;
 SELECT revision INTO current_revision FROM public.poc_cases WHERE id=cid FOR UPDATE;
 IF action='add' THEN
  IF current_revision<>expected THEN RETURN NULL; END IF;
  previous=NULL;result=1;
 ELSE
  SELECT data,revision INTO previous,current_revision FROM public.poc_documentation WHERE case_id=cid AND id=target AND care_removed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entry unavailable' USING ERRCODE='P0404'; END IF;
  IF current_revision<>expected THEN RETURN NULL; END IF;
  result=current_revision+1;
 END IF;
 IF action='remove' AND changes<>'{}' THEN RAISE EXCEPTION 'Invalid removal' USING ERRCODE='P0422'; END IF;
 SELECT fields INTO definitions FROM public.poc_care_fields WHERE section='documentation';
 FOR f IN SELECT key,value FROM jsonb_each(changes) LOOP
  definition=definitions->f.key;
  IF definition IS NULL THEN RAISE EXCEPTION 'Unknown field' USING ERRCODE='P0422'; END IF;
  IF definition->>'kind'='flag' THEN
   IF jsonb_typeof(f.value)<>'boolean' THEN RAISE EXCEPTION 'Invalid flag' USING ERRCODE='P0422'; END IF;
  ELSIF definition->>'kind'='list' THEN
   IF jsonb_typeof(f.value)<>'array' THEN RAISE EXCEPTION 'Invalid list' USING ERRCODE='P0422'; END IF;
   IF jsonb_array_length(f.value)>32 OR EXISTS(SELECT 1 FROM jsonb_array_elements(f.value) v WHERE jsonb_typeof(v)<>'string' OR public.poc_utf16_length(v#>>'{}')>120 OR v#>>'{}' !~ '\S')
    OR (SELECT count(DISTINCT v) FROM jsonb_array_elements(f.value) v)<>jsonb_array_length(f.value) THEN RAISE EXCEPTION 'Invalid list items' USING ERRCODE='P0422'; END IF;
  ELSE
   IF jsonb_typeof(f.value)<>'string' OR public.poc_utf16_length(f.value#>>'{}')>(definition->>'max')::integer THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='P0422'; END IF;
   IF definition->>'kind'='date' AND f.value#>>'{}'<>'' THEN
    IF f.value#>>'{}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid day' USING ERRCODE='P0422'; END IF;
    BEGIN IF to_char((f.value#>>'{}')::date,'YYYY-MM-DD')<>f.value#>>'{}' THEN RAISE EXCEPTION 'Invalid day'; END IF;
    EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Invalid day' USING ERRCODE='P0422'; END;
   END IF;
  END IF;
 END LOOP;
 next_value=coalesce(previous,'{"freeDetail":"","note":"","reportRelevant":false,"reportSummary":"","topicCodes":[],"reportTargets":[]}'::jsonb)||changes;
 IF action<>'remove' THEN
  IF next_value->'reportRelevant'='true'::jsonb AND coalesce(next_value->>'freeDetail','') !~ '\S' THEN RAISE EXCEPTION 'Approved text required' USING ERRCODE='P0422'; END IF;
  IF changes ? 'freeDetail' OR changes ? 'reportRelevant' THEN next_value=jsonb_set(next_value,'{reportSummary}',to_jsonb(CASE WHEN next_value->'reportRelevant'='true'::jsonb THEN next_value->>'freeDetail' ELSE '' END),true); END IF;
  IF action='add' THEN INSERT INTO public.poc_documentation(case_id,id,data) VALUES(cid,target,next_value);
  ELSE UPDATE public.poc_documentation SET data=next_value,revision=result WHERE case_id=cid AND id=target; END IF;
 ELSE
  UPDATE public.poc_documentation SET care_removed_at=clock_timestamp(),revision=result WHERE case_id=cid AND id=target;
 END IF;
 IF action IN ('add','remove') THEN
  UPDATE public.poc_cases SET revision=revision+1 WHERE id=cid AND revision<2147483647;
  IF NOT FOUND THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 END IF;
 INSERT INTO public.poc_care_documentation_history(case_id,entry_id,revision,actor,mutation_id,action,before_value,after_value)
 VALUES(cid,target,result,who,mutation,action,previous,CASE WHEN action='remove' THEN NULL ELSE next_value END);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.poc_care_documentation(text,uuid,uuid,integer,text,jsonb,uuid) FROM PUBLIC;
CREATE FUNCTION public.poc_care_retire_mirror(who text,cid uuid,source_key text,mutation uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; row public.poc_documentation%ROWTYPE; unchanged boolean;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 SELECT d.* INTO row FROM public.poc_documentation d JOIN public.poc_care_mirrors m ON m.case_id=d.case_id AND m.entry_id=d.id
 WHERE m.case_id=cid AND m.source=source_key AND d.care_removed_at IS NULL FOR UPDATE OF d;
 IF NOT FOUND THEN RETURN; END IF;
 IF row.revision=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 unchanged=NOT EXISTS(SELECT 1 FROM public.poc_care_attachments a WHERE a.case_id=cid AND a.section='documentation' AND a.entry=row.id::text)
  AND NOT EXISTS(SELECT 1 FROM jsonb_each(row.data) x WHERE x.key IN ('photos','attachments','contactLink','contactLinks','linkedEntries') AND x.value NOT IN ('null'::jsonb,'[]'::jsonb,'{}'::jsonb,'""'::jsonb))
  AND coalesce(row.data->>'note','')='' AND row.data->'reportRelevant'='false'::jsonb
  AND NOT EXISTS(SELECT 1 FROM jsonb_each(row.data->'__sfCareGenerated') f WHERE row.data->f.key IS DISTINCT FROM f.value);
 UPDATE public.poc_documentation SET data=jsonb_set(jsonb_set(row.data,'{__sfCareSourceRemoved}','true'),'{__sfCareAutomaticallyRetired}',to_jsonb(unchanged)),revision=row.revision+1,
  care_removed_at=CASE WHEN unchanged THEN clock_timestamp() ELSE NULL END WHERE case_id=cid AND id=row.id;
 INSERT INTO public.poc_care_documentation_history(case_id,entry_id,revision,actor,mutation_id,action,before_value,after_value)
 VALUES(cid,row.id,row.revision+1,who,mutation,CASE WHEN unchanged THEN 'remove' ELSE 'source-removed' END,row.data,CASE WHEN unchanged THEN NULL ELSE jsonb_set(jsonb_set(row.data,'{__sfCareSourceRemoved}','true'),'{__sfCareAutomaticallyRetired}',to_jsonb(unchanged)) END);
END $$;
REVOKE ALL ON FUNCTION public.poc_care_retire_mirror(text,uuid,text,uuid) FROM PUBLIC;
COMMIT;
