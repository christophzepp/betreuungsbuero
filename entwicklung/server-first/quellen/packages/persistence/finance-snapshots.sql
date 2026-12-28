BEGIN;
CREATE FUNCTION public.poc_finance_freeze(who text,cid uuid,expected integer,snapshot uuid,day_value text,label_value text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; doc jsonb; current_revision integer;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF expected IS NULL OR expected<1 OR expected>=2147483647 OR snapshot IS NULL OR day_value IS NULL OR day_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR public.poc_care_day(day_value) IS NULL OR label_value IS NULL OR label_value !~ '\S' OR length(label_value)>200 THEN RAISE EXCEPTION 'Invalid snapshot' USING ERRCODE='P0422'; END IF;
 SELECT c.data,c.revision INTO doc,current_revision FROM public.poc_cases c WHERE c.id=cid FOR UPDATE;
 IF current_revision<>expected THEN RETURN NULL; END IF;
 INSERT INTO public.poc_finance_snapshots VALUES(snapshot,cid,expected,day_value::date,label_value,jsonb_build_object('holder',btrim(concat_ws(' ',doc#>>'{person,firstName}',doc#>>'{person,lastName}')),'assets',coalesce(doc->'assets','{}'),'handkasse',coalesce(doc->'handkasse','[]'),'title',(SELECT title FROM public.poc_cases WHERE id=cid)),who,clock_timestamp());
 -- Capturing a statement participates in case OCC, but never mutates the original values.
 UPDATE public.poc_cases SET revision=expected+1 WHERE id=cid;
 RETURN expected+1;
END $$;
CREATE TABLE public.poc_finance_series(case_id uuid NOT NULL REFERENCES public.poc_cases(id),source_id text NOT NULL,day date NOT NULL,entry_id uuid NOT NULL,PRIMARY KEY(case_id,source_id,day));
CREATE FUNCTION public.poc_finance_next(day_value date,kind text) RETURNS date LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE kind WHEN 'weekly' THEN day_value+7 WHEN 'biweekly' THEN day_value+14
 ELSE (date_trunc('month',day_value::timestamp)+make_interval(months=>CASE kind WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'yearly' THEN 12 END)+make_interval(days=>extract(day FROM day_value)::integer-1))::date END
$$;
CREATE FUNCTION public.poc_finance_series_post(who text,cid uuid,expected integer,target text,day_value text,new_id uuid,mutation uuid,reason text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; doc jsonb; before_doc jsonb; current_revision integer; source jsonb; source_id text; posted jsonb; expected_day date; iterations integer=0;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF expected IS NULL OR expected<1 OR expected>=2147483647 OR new_id IS NULL OR mutation IS NULL OR reason IS NULL OR reason !~ '\S' OR length(reason)>2000 OR day_value IS NULL OR day_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR public.poc_care_day(day_value) IS NULL THEN RAISE EXCEPTION 'Invalid series' USING ERRCODE='P0422'; END IF;
 SELECT c.data,c.revision INTO doc,current_revision FROM public.poc_cases c WHERE c.id=cid FOR UPDATE;
 IF current_revision<>expected THEN RETURN NULL; END IF;
 source=doc->'handkasse'->public.poc_care_index(doc->'handkasse',target);source_id=source->>'id';
 IF jsonb_typeof(source->'id') IS DISTINCT FROM 'string' OR source_id !~ '\S'
    OR jsonb_typeof(source->'type') IS DISTINCT FROM 'string' OR jsonb_typeof(source->'interval') IS DISTINCT FROM 'string'
    OR coalesce(jsonb_typeof(source->'amount'),'') NOT IN ('string','number')
    OR (source ? 'currency' AND coalesce(source->>'currency','?') NOT IN ('','EUR'))
    OR (source ? 'waehrung' AND coalesce(source->>'waehrung','?') NOT IN ('','EUR'))
    OR public.poc_care_day(source->>'date') IS NULL
    OR public.poc_care_day(source->>'seriesLast')<public.poc_care_day(source->>'date')
    OR source ? 'seriesId' OR source ? 'source' OR (SELECT count(*) FROM jsonb_array_elements(doc->'handkasse') v WHERE v->>'id'=source_id)<>1 OR source->>'interval' NOT IN ('weekly','biweekly','monthly','quarterly','yearly') OR source->>'type' NOT IN ('einnahme','ausgabe') OR source->>'amount' !~ '^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Unsupported series template' USING ERRCODE='P0422'; END IF;
 IF day_value::date<=public.poc_care_day(coalesce(source->>'seriesLast',source->>'date')) THEN RETURN expected; END IF;
 expected_day=public.poc_care_day(coalesce(source->>'seriesLast',source->>'date'));
 IF expected_day IS NULL THEN RAISE EXCEPTION 'Unknown series day' USING ERRCODE='P0422'; END IF;
 WHILE expected_day<day_value::date AND iterations<800 LOOP expected_day=public.poc_finance_next(expected_day,source->>'interval');iterations=iterations+1; END LOOP;
 IF expected_day IS DISTINCT FROM day_value::date THEN RAISE EXCEPTION 'Not a scheduled occurrence' USING ERRCODE='P0422'; END IF;
 IF EXISTS(SELECT 1 FROM public.poc_finance_series s WHERE s.case_id=cid AND s.source_id=source->>'id' AND s.day=day_value::date) OR EXISTS(SELECT 1 FROM jsonb_array_elements(doc->'handkasse') v WHERE v->>'seriesId'=source_id AND v->>'date'=day_value) THEN RETURN expected; END IF;
 before_doc=public.poc_finance_state(doc);
 posted=jsonb_build_object('id',new_id,'__sfCareIdentity',new_id,'date',day_value,'type',source->'type','recipient',coalesce(source->'recipient','""'),'purpose',coalesce(source->'purpose','""'),'category',coalesce(source->'category','""'),'amount',to_char((source->>'amount')::numeric,'FM999999999999999990.00'),'interval','','seriesId',source_id);
 doc=jsonb_set(doc,'{handkasse}',(doc->'handkasse')||jsonb_build_array(posted));
 doc=jsonb_set(doc,ARRAY['handkasse',public.poc_care_index(doc->'handkasse',target)::text,'seriesLast'],to_jsonb(day_value),true);
 INSERT INTO public.poc_finance_series VALUES(cid,source_id,day_value::date,new_id);
 UPDATE public.poc_cases SET data=doc,revision=expected+1 WHERE id=cid;
 INSERT INTO public.poc_finance_history(case_id,revision,actor,mutation_id,section,entry,reason,before_value,after_value) VALUES(cid,expected+1,who,mutation,'cash','ref:'||new_id::text,reason,before_doc,public.poc_finance_state(doc));
 RETURN expected+1;
END $$;
REVOKE ALL ON public.poc_finance_series FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_finance_next(date,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_finance_freeze(text,uuid,integer,uuid,text,text),public.poc_finance_series_post(text,uuid,integer,text,text,uuid,uuid,text) FROM PUBLIC;
COMMIT;
