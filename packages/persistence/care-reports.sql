-- Separate normalized report state. Never store a second report copy in the case JSON.
BEGIN;
CREATE TABLE public.poc_care_reports(case_id uuid NOT NULL REFERENCES public.poc_cases(id),section text NOT NULL REFERENCES public.poc_care_fields(section),data jsonb NOT NULL DEFAULT '{}',PRIMARY KEY(case_id,section));
REVOKE ALL ON public.poc_care_reports FROM PUBLIC;
-- Lock order matches case writers and care mirrors: grant, case, documentation.
CREATE FUNCTION public.poc_lock_care_report_source(who text,cid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 PERFORM 1 FROM public.poc_cases WHERE id=cid FOR UPDATE;
 PERFORM 1 FROM public.poc_documentation WHERE case_id=cid ORDER BY id LIMIT 1001 FOR SHARE;
END $$;
REVOKE ALL ON FUNCTION public.poc_lock_care_report_source(text,uuid) FROM PUBLIC;
CREATE FUNCTION public.poc_apply_care_report(who text,cid uuid,expected integer,sid text,changes jsonb,source text,mutation uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; current_revision integer; spec public.poc_care_fields%ROWTYPE; previous jsonb; doc jsonb; origins jsonb; cell jsonb; origin jsonb; value jsonb; path text[]; f record; definition jsonb;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF expected IS NULL THEN RAISE EXCEPTION 'Revision missing' USING ERRCODE='P0428'; END IF;
 IF expected=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 SELECT * INTO spec FROM public.poc_care_fields cat WHERE cat.section=sid AND cat.path[1]='reports';
 IF NOT FOUND OR expected<1 OR source IS NULL OR source NOT IN ('manual','care-report') OR mutation IS NULL OR changes IS NULL OR jsonb_typeof(changes)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(changes))>100 THEN RAISE EXCEPTION 'Invalid report command' USING ERRCODE='P0422'; END IF;
 SELECT revision INTO current_revision FROM public.poc_cases WHERE id=cid FOR UPDATE;
 IF current_revision<>expected THEN RETURN NULL; END IF;
 SELECT data INTO previous FROM public.poc_care_reports WHERE case_id=cid AND section=sid;
 doc=coalesce(previous,'{}');origins=coalesce(doc->'__sfCareOrigins','{}');
 IF jsonb_typeof(doc)<>'object' OR jsonb_typeof(coalesce(doc->'fields','{}'))<>'object' OR jsonb_typeof(coalesce(doc->'meta','{}'))<>'object' OR jsonb_typeof(origins)<>'object' THEN RAISE EXCEPTION 'Unsupported report' USING ERRCODE='P0422'; END IF;
 FOR f IN SELECT item.key,item.value FROM jsonb_each(changes) item LOOP
  definition=spec.fields->f.key;
  IF definition IS NULL OR jsonb_typeof(f.value)<>'string' OR public.poc_utf16_length(f.value#>>'{}')>(definition->>'max')::integer THEN RAISE EXCEPTION 'Invalid report field' USING ERRCODE='P0422'; END IF;
  IF definition->>'kind'='date' AND f.value#>>'{}'<>'' AND (f.value#>>'{}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR public.poc_care_day(f.value#>>'{}') IS NULL) THEN RAISE EXCEPTION 'Invalid report date' USING ERRCODE='P0422'; END IF;
  path=CASE WHEN starts_with(f.key,'meta.') THEN ARRAY['meta',substring(f.key FROM 6)] ELSE ARRAY['fields',split_part(f.key,'.',1),CASE WHEN f.key LIKE '%.promptNotes' THEN 'promptNotes' ELSE 'value' END] END;
  cell=coalesce(doc#>path[1:2],'{}');value=doc#>path;origin=coalesce(origins->f.key,'{}');
  IF source='care-report' AND (path[1]='meta' OR origin->>'source'='manual' OR cell->>'source'='manual' OR cell->'cleared'='true' OR cell->'reviewed'='true' OR
    coalesce(value#>>'{}','')<>'' AND NOT coalesce(origin->>'source'='care-report' AND origin->'value'=value,false) OR jsonb_typeof(value) NOT IN ('string','number','null')) THEN RAISE EXCEPTION 'Protected report field' USING ERRCODE='P0422'; END IF;
  doc=public.poc_care_set(doc,path,f.value);
  IF path[1]='fields' AND path[3]='value' THEN doc=public.poc_care_set(doc,path[1:2],(doc#>path[1:2])||jsonb_build_object('source',source,'reviewed',false,'cleared',source='manual' AND f.value='""')); END IF;
  origins=jsonb_set(origins,ARRAY[f.key],jsonb_build_object('source',source,'value',f.value,'revision',expected+1),true);
 END LOOP;
 IF public.poc_care_day(doc#>>'{meta,periodFrom}')>public.poc_care_day(doc#>>'{meta,periodTo}') THEN RAISE EXCEPTION 'Invalid interval' USING ERRCODE='P0422'; END IF;
 doc=doc||jsonb_build_object('__sfCareOrigins',origins);
 INSERT INTO public.poc_care_reports(case_id,section,data) VALUES(cid,sid,doc) ON CONFLICT(case_id,section) DO UPDATE SET data=excluded.data;
 UPDATE public.poc_cases SET revision=expected+1 WHERE id=cid;
 INSERT INTO public.poc_care_history(case_id,revision,section,entry,actor,mutation_id,action,source,before_value,after_value) VALUES(cid,expected+1,sid,'',who,mutation,CASE WHEN source='manual' THEN 'change' ELSE 'prefill' END,source,previous,doc);
 RETURN expected+1;
END $$;
REVOKE ALL ON FUNCTION public.poc_apply_care_report(text,uuid,integer,text,jsonb,text,uuid) FROM PUBLIC;
COMMIT;
