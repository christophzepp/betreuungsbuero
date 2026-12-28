-- AP-07, isolated modular database only. Owner installs; runtime gets EXECUTE, never table DML.
CREATE FUNCTION public.poc_lock_grant(p_actor text, p_case uuid)
RETURNS TABLE(can_write boolean) LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT a.can_write FROM public.poc_access a WHERE a.actor=p_actor AND a.case_id=p_case FOR SHARE
$$;
CREATE FUNCTION public.poc_utf16_length(value text) RETURNS integer
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT length(value) + count(*)::integer FROM regexp_split_to_table(value, '') c WHERE ascii(c)>65535
$$;
CREATE FUNCTION public.poc_apply_note(p_actor text, p_case uuid, p_revision integer, p_note text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE writable boolean; next_revision integer;
BEGIN
  SELECT can_write INTO writable FROM public.poc_lock_grant(p_actor, p_case);
  IF writable IS NULL THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE='P0404'; END IF;
  IF NOT writable THEN RAISE EXCEPTION 'Write denied' USING ERRCODE='P0403'; END IF;
  IF p_revision IS NULL THEN RAISE EXCEPTION 'Revision required' USING ERRCODE='P0428'; END IF;
  IF p_revision<1 OR p_note IS NULL OR public.poc_utf16_length(p_note)>8000 THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422'; END IF;
  UPDATE public.poc_cases SET data=jsonb_set(data, '{healthInfo,notes}', to_jsonb(p_note), true), revision=revision+1
    WHERE id=p_case AND revision=p_revision AND revision<2147483647 RETURNING revision INTO next_revision;
  IF next_revision IS NULL AND p_revision=2147483647 AND EXISTS(SELECT 1 FROM public.poc_cases WHERE id=p_case AND revision=p_revision)
    THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
  RETURN next_revision;
END $$;
CREATE FUNCTION public.poc_apply_documentation(p_actor text, p_case uuid, p_entry uuid, p_revision integer, p_patch jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE writable boolean; next_revision integer; field text; items jsonb;
BEGIN
  SELECT can_write INTO writable FROM public.poc_lock_grant(p_actor, p_case);
  IF writable IS NULL THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE='P0404'; END IF;
  IF NOT writable THEN RAISE EXCEPTION 'Write denied' USING ERRCODE='P0403'; END IF;
  IF p_revision IS NULL THEN RAISE EXCEPTION 'Revision required' USING ERRCODE='P0428'; END IF;
  IF p_revision<1 OR p_entry IS NULL OR p_patch IS NULL OR jsonb_typeof(p_patch)<>'object' THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422'; END IF;
  IF ARRAY(SELECT jsonb_object_keys(p_patch) ORDER BY 1) <> ARRAY['freeDetail','note','reportRelevant','reportSummary','reportTargets','topicCodes']
    THEN RAISE EXCEPTION 'Unknown fields' USING ERRCODE='P0422'; END IF;
  FOREACH field IN ARRAY ARRAY['freeDetail','note','reportSummary'] LOOP
    IF jsonb_typeof(p_patch->field)<>'string' OR public.poc_utf16_length(p_patch->>field)>8000 THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='P0422'; END IF;
  END LOOP;
  IF jsonb_typeof(p_patch->'reportRelevant')<>'boolean' THEN RAISE EXCEPTION 'Invalid flag' USING ERRCODE='P0422'; END IF;
  IF (p_patch->>'reportRelevant')::boolean AND p_patch->>'freeDetail' !~ '\S' THEN RAISE EXCEPTION 'Missing approved text' USING ERRCODE='P0422'; END IF;
  IF p_patch->>'reportSummary' <> (CASE WHEN (p_patch->>'reportRelevant')::boolean THEN p_patch->>'freeDetail' ELSE '' END)
    THEN RAISE EXCEPTION 'Conflicting summary' USING ERRCODE='P0422'; END IF;
  FOREACH field IN ARRAY ARRAY['topicCodes','reportTargets'] LOOP
    items=p_patch->field;
    IF jsonb_typeof(items)<>'array' THEN RAISE EXCEPTION 'Invalid list' USING ERRCODE='P0422'; END IF;
    IF jsonb_array_length(items)>32 OR EXISTS(SELECT 1 FROM jsonb_array_elements(items) item WHERE jsonb_typeof(item)<>'string' OR item#>>'{}' !~ '\S' OR public.poc_utf16_length(item#>>'{}')>120)
      OR (SELECT count(DISTINCT item) FROM jsonb_array_elements(items) item) <> jsonb_array_length(items)
      THEN RAISE EXCEPTION 'Invalid list entries' USING ERRCODE='P0422'; END IF;
  END LOOP;
  UPDATE public.poc_documentation SET data=data || p_patch, revision=revision+1
    WHERE case_id=p_case AND id=p_entry AND revision=p_revision AND revision<2147483647 RETURNING revision INTO next_revision;
  IF next_revision IS NULL AND p_revision=2147483647 AND EXISTS(SELECT 1 FROM public.poc_documentation WHERE case_id=p_case AND id=p_entry AND revision=p_revision)
    THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
  RETURN next_revision;
END $$;
REVOKE ALL ON FUNCTION public.poc_lock_grant(text,uuid), public.poc_utf16_length(text),
  public.poc_apply_note(text,uuid,integer,text), public.poc_apply_documentation(text,uuid,uuid,integer,jsonb) FROM PUBLIC;
