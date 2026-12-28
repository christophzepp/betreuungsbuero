-- AP15 additive field-scoped writer. The catalogue is installed by the schema owner.
BEGIN;
CREATE TABLE public.poc_care_fields(section text PRIMARY KEY,path text[] NOT NULL,is_list boolean NOT NULL,fields jsonb NOT NULL);
CREATE TABLE public.poc_care_history(case_id uuid NOT NULL REFERENCES public.poc_cases(id),revision integer NOT NULL,section text NOT NULL,entry text NOT NULL,
 actor text NOT NULL,mutation_id uuid NOT NULL,action text NOT NULL,source text NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),before_value jsonb,after_value jsonb,
 PRIMARY KEY(case_id,revision));
REVOKE ALL ON public.poc_care_fields,public.poc_care_history FROM PUBLIC;
CREATE FUNCTION public.poc_care_set(doc jsonb,path text[],value jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE parent text[]; i integer;
BEGIN
 IF jsonb_typeof(doc)<>'object' THEN RAISE EXCEPTION 'Unsupported stored object' USING ERRCODE='P0422'; END IF;
 FOR i IN 1..cardinality(path)-1 LOOP
  parent=path[1:i];
  IF doc#>parent IS NULL THEN doc=jsonb_set(doc,parent,'{}',true);
  ELSIF jsonb_typeof(doc#>parent)<>'object' THEN RAISE EXCEPTION 'Unsupported stored parent' USING ERRCODE='P0422'; END IF;
 END LOOP;
 RETURN jsonb_set(doc,path,value,true);
END $$;
CREATE FUNCTION public.poc_care_snapshot(who text,cid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; doc jsonb;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 SELECT data INTO doc FROM public.poc_cases WHERE id=cid FOR UPDATE;
 RETURN doc;
END $$;
CREATE FUNCTION public.poc_apply_care(who text,cid uuid,expected integer,sid text,target text,action text,changes jsonb,mutation uuid,identity uuid,source text)
RETURNS TABLE(revision integer,entry text,record jsonb) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; spec public.poc_care_fields%ROWTYPE; doc jsonb; previous jsonb; next_value jsonb; collection jsonb;
 f record; definition jsonb; origin jsonb; idx integer; current_revision integer; actual_entry text; map_key text; links jsonb; module text;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF expected IS NULL THEN RAISE EXCEPTION 'Revision missing' USING ERRCODE='P0428'; END IF;
 IF expected=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 SELECT * INTO spec FROM public.poc_care_fields WHERE section=sid;
 IF NOT FOUND OR sid='documentation' OR spec.path[1] IN ('reports','followUps') OR expected<1 OR mutation IS NULL OR identity IS NULL OR source IS NULL OR length(source)>150 OR source='' OR action NOT IN ('add','change','remove','copy') OR action IS NULL
 OR target IS NULL OR changes IS NULL OR jsonb_typeof(changes)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(changes))>100
 THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422'; END IF;
 IF action='copy' AND (sid<>'planning' OR changes<>'{}') THEN RAISE EXCEPTION 'Invalid copy' USING ERRCODE='P0422'; END IF;
 SELECT c.data,c.revision INTO doc,current_revision FROM public.poc_cases c WHERE c.id=cid FOR UPDATE;
 IF current_revision<>expected THEN RETURN; END IF;
 actual_entry=target;
 IF spec.is_list THEN
  collection=public.poc_care_collection(doc,sid);
  IF jsonb_typeof(collection)<>'array' THEN RAISE EXCEPTION 'Unsupported stored list' USING ERRCODE='P0422'; END IF;
  IF action='add' THEN
   IF target<>'new' THEN RAISE EXCEPTION 'Invalid new target' USING ERRCODE='P0422'; END IF;
   idx=jsonb_array_length(collection);actual_entry=idx::text;previous=NULL;
  ELSE
   idx=public.poc_care_index(collection,target);previous=collection->idx;
   IF previous IS NULL THEN RAISE EXCEPTION 'Entry unavailable' USING ERRCODE='P0404'; END IF;
  END IF;
 ELSE
  IF target<>'' OR action<>'change' THEN RAISE EXCEPTION 'Invalid object action' USING ERRCODE='P0422'; END IF;
  previous=doc#>spec.path;
 END IF;
 IF sid='expenses' AND previous->>'source'='schuldenregulierung' THEN RAISE EXCEPTION 'Debt source is authoritative' USING ERRCODE='P0422'; END IF;
 IF previous IS NOT NULL AND jsonb_typeof(previous)<>'object' THEN RAISE EXCEPTION 'Unsupported stored entry' USING ERRCODE='P0422'; END IF;
 next_value=coalesce(previous,'{}');
 IF action='copy' THEN
  idx=jsonb_array_length(collection);actual_entry='ref:'||identity::text;
  next_value=(next_value-'id'-'history'-'linkedEntries'-'__sfCareIdentity'-'__sfCareOrigins'-'__sfCareSource'-'createdAt'-'updatedAt')||jsonb_build_object('__sfCareCopiedFrom',coalesce(previous->>'__sfCareIdentity',target));
 END IF;
 origin=coalesce(next_value->'__sfCareOrigins','{}');
 IF jsonb_typeof(origin)<>'object' THEN RAISE EXCEPTION 'Unsupported stored origin' USING ERRCODE='P0422'; END IF;
 FOR f IN SELECT key,value FROM jsonb_each(changes) LOOP
  definition=spec.fields->f.key;
  IF definition IS NULL THEN RAISE EXCEPTION 'Unknown field' USING ERRCODE='P0422'; END IF;
  IF definition->>'kind'='flag' THEN
   IF jsonb_typeof(f.value)<>'boolean' THEN RAISE EXCEPTION 'Invalid flag' USING ERRCODE='P0422'; END IF;
  ELSIF definition->>'kind'='integer' THEN
   IF jsonb_typeof(f.value)<>'number' OR f.value::text !~ '^(0|[1-9][0-9]{0,5})$' OR (f.value::text)::integer>100000 THEN RAISE EXCEPTION 'Invalid integer' USING ERRCODE='P0422'; END IF;
  ELSIF definition->>'kind' IN ('list','modules') THEN
   IF jsonb_typeof(f.value)<>'array' THEN RAISE EXCEPTION 'Invalid list' USING ERRCODE='P0422'; END IF;
   IF jsonb_array_length(f.value)>100 OR EXISTS(SELECT 1 FROM jsonb_array_elements(f.value) v WHERE jsonb_typeof(v)<>'string' OR public.poc_utf16_length(v#>>'{}')>500 OR v#>>'{}' !~ '\S')
    OR (SELECT count(DISTINCT v) FROM jsonb_array_elements(f.value) v)<>jsonb_array_length(f.value) THEN RAISE EXCEPTION 'Invalid list items' USING ERRCODE='P0422'; END IF;
  ELSE
   IF jsonb_typeof(f.value)<>'string' OR public.poc_utf16_length(f.value#>>'{}')>(definition->>'max')::integer THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='P0422'; END IF;
   IF definition->>'kind'='money' AND f.value#>>'{}'<>'' AND f.value#>>'{}' !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid decimal' USING ERRCODE='P0422'; END IF;
   IF definition->>'kind'='date' AND f.value#>>'{}'<>'' THEN
    IF f.value#>>'{}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid date' USING ERRCODE='P0422'; END IF;
    BEGIN IF to_char((f.value#>>'{}')::date,'YYYY-MM-DD')<>f.value#>>'{}' THEN RAISE EXCEPTION 'Invalid date'; END IF;
    EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Invalid date' USING ERRCODE='P0422'; END;
   END IF;
  END IF;
  IF definition->>'kind'='modules' THEN
   IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(f.value) v WHERE NOT (definition->'choices' ? v)) THEN RAISE EXCEPTION 'Invalid module' USING ERRCODE='P0422'; END IF;
   links=coalesce(next_value#>string_to_array(f.key,'.'),'[]');
   IF jsonb_typeof(links)<>'array' THEN RAISE EXCEPTION 'Unsupported stored links' USING ERRCODE='P0422'; END IF;
   -- Only reviewed module shortcuts are changed. Unknown links and metadata stay byte-equivalent JSON values.
   SELECT coalesce(jsonb_agg(v ORDER BY n),'[]') INTO links FROM jsonb_array_elements(links) WITH ORDINALITY a(v,n)
    WHERE NOT coalesce(definition->'choices' ? (v->>'module'),false) OR f.value ? (v->>'module');
   FOR module IN SELECT jsonb_array_elements_text(f.value) LOOP
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(links) v WHERE v->>'module'=module) THEN
     links=links||jsonb_build_array(jsonb_build_object('module',module,'label',definition->'labels'->>module));
    END IF;
   END LOOP;
   f.value=links;
  ELSIF definition ? 'choices' AND f.value#>>'{}'<>'' AND NOT (definition->'choices' ? (f.value#>>'{}')) THEN RAISE EXCEPTION 'Invalid choice' USING ERRCODE='P0422'; END IF;
  next_value=public.poc_care_set(next_value,string_to_array(f.key,'.'),f.value);
  origin=jsonb_set(origin,ARRAY[f.key],jsonb_build_object('source',source,'value',f.value,'revision',expected+1),true);
 END LOOP;
 IF sid='custom-provisions' AND action<>'remove' AND (action='add' OR changes ? 'label') AND coalesce(trim(next_value->>'label'),'')='' THEN RAISE EXCEPTION 'Provision label required' USING ERRCODE='P0422'; END IF;
 IF action='remove' THEN
  IF changes<>'{}' THEN RAISE EXCEPTION 'Invalid removal' USING ERRCODE='P0422'; END IF;
  next_value=NULL;collection=collection-idx;
 ELSE
  next_value=jsonb_set(next_value,'{__sfCareOrigins}',origin,true);
  IF sid='benefits' AND source ~ '^income:[0-9a-f-]{36}$' THEN next_value=jsonb_set(next_value,'{__sfCareIncome}',to_jsonb(substring(source FROM 8)),true); END IF;
  IF sid='income' AND source ~ '^benefit:[0-9a-f-]{36}$' THEN next_value=jsonb_set(next_value,'{__sfCareBenefit}',to_jsonb(substring(source FROM 9)),true); END IF;
  IF spec.is_list THEN
   IF NOT next_value ? '__sfCareIdentity' THEN next_value=jsonb_set(next_value,'{__sfCareIdentity}',to_jsonb(identity::text),true); END IF;
   IF action IN ('add','copy') THEN next_value=next_value||jsonb_build_object('id',identity,'createdAt',clock_timestamp(),'__sfCareSource',source); END IF;
   next_value=next_value||jsonb_build_object('updatedAt',clock_timestamp());
   collection=jsonb_set(collection,ARRAY[idx::text],next_value,true);
  END IF;
 END IF;
 IF sid='custom-provisions' THEN
  IF action='add' THEN actual_entry='ref:'||identity::text; END IF;
  map_key=CASE WHEN action='add' THEN 'custom_'||identity::text ELSE public.poc_care_map_key(doc,idx) END;
  IF map_key IS NULL OR action='add' AND (doc->'provisions') ? map_key THEN RAISE EXCEPTION 'Provision key conflict' USING ERRCODE='P0409'; END IF;
  IF action='remove' THEN doc=public.poc_care_set(doc,ARRAY['provisions'],(doc->'provisions')-map_key);
  ELSE doc=public.poc_care_set(doc,ARRAY['provisions',map_key],next_value); END IF;
 ELSE doc=public.poc_care_set(doc,spec.path,CASE WHEN spec.is_list THEN collection ELSE next_value END); END IF;
 UPDATE public.poc_cases SET data=doc,revision=expected+1 WHERE id=cid;
 INSERT INTO public.poc_care_history(case_id,revision,section,entry,actor,mutation_id,action,source,before_value,after_value)
 VALUES(cid,expected+1,sid,actual_entry,who,mutation,action,source,previous,next_value);
 RETURN QUERY SELECT expected+1,actual_entry,next_value;
END $$;
REVOKE ALL ON FUNCTION public.poc_care_snapshot(text,uuid),public.poc_care_set(jsonb,text[],jsonb),public.poc_apply_care(text,uuid,integer,text,text,text,jsonb,uuid,uuid,text) FROM PUBLIC;
COMMIT;
