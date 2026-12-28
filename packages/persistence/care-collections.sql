BEGIN;
-- A projection never rewrites the source. Legacy values are promoted only by an authorized write.
CREATE FUNCTION public.poc_care_collection(doc jsonb,sid text) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE spec public.poc_care_fields%ROWTYPE; value jsonb; old_key text;
BEGIN
 SELECT * INTO spec FROM public.poc_care_fields WHERE section=sid;
 value=doc#>spec.path;
 IF sid='custom-provisions' THEN
  IF value IS NULL THEN RETURN '[]'; END IF;
  IF jsonb_typeof(value)<>'object' THEN RETURN value; END IF;
  RETURN coalesce((SELECT jsonb_agg(v.value ORDER BY v.key COLLATE "C") FROM jsonb_each(value) v
   WHERE NOT EXISTS(SELECT 1 FROM public.poc_care_fields f WHERE NOT f.is_list AND f.path=ARRAY['provisions',v.key])),'[]');
 END IF;
 IF value IS NOT NULL THEN RETURN value; END IF;
 old_key=CASE sid WHEN 'housing-security' THEN 'housingSecurity' WHEN 'accessibility' THEN 'accessibility' WHEN 'housing-problems' THEN 'currentProblems' END;
 IF old_key IS NOT NULL AND doc#>ARRAY['accommodation',old_key] IS NOT NULL THEN
  value=doc#>ARRAY['accommodation',old_key];
  IF jsonb_typeof(value)<>'object' THEN RETURN value; END IF;
  IF value<>'{}' THEN RETURN jsonb_build_array(value); END IF;
 END IF;
 IF sid='housing-support' AND (doc#>'{accommodation,supportForms}' IS NOT NULL OR doc#>'{accommodation,supportDetails}' IS NOT NULL) THEN
  RETURN jsonb_build_array(jsonb_build_object('forms',coalesce(doc#>'{accommodation,supportForms}','[]'),'details',coalesce(doc#>'{accommodation,supportDetails}','""')));
 END IF;
 RETURN '[]';
END $$;
CREATE FUNCTION public.poc_care_map_key(doc jsonb,entry_offset integer) RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT v.key FROM jsonb_each(coalesce(doc->'provisions','{}')) v
 WHERE NOT EXISTS(SELECT 1 FROM public.poc_care_fields f WHERE NOT f.is_list AND f.path=ARRAY['provisions',v.key])
 ORDER BY v.key COLLATE "C" OFFSET entry_offset LIMIT 1
$$;
CREATE FUNCTION public.poc_care_index(collection jsonb,target text) RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE found integer; count_found integer;
BEGIN
 IF target ~ '^(0|[1-9][0-9]{0,8})$' THEN RETURN target::integer; END IF;
 IF target !~ '^ref:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'Invalid reference' USING ERRCODE='P0422'; END IF;
 SELECT min(ordinality-1)::integer,count(*) INTO found,count_found FROM jsonb_array_elements(collection) WITH ORDINALITY v
 WHERE value->>'__sfCareIdentity'=substring(target FROM 5);
 IF count_found=0 THEN RAISE EXCEPTION 'Missing reference' USING ERRCODE='P0404'; END IF;
 IF count_found<>1 THEN RAISE EXCEPTION 'Ambiguous reference' USING ERRCODE='P0409'; END IF;
 RETURN found;
END $$;
REVOKE ALL ON FUNCTION public.poc_care_collection(jsonb,text),public.poc_care_map_key(jsonb,integer),public.poc_care_index(jsonb,text) FROM PUBLIC;
COMMIT;
