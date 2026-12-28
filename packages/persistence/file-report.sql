CREATE FUNCTION public.poc_file_report(who text,c jsonb,archive jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE spec public.poc_care_fields%ROWTYPE;changes jsonb='{}';k text;v jsonb;path text[];rev integer;
BEGIN
 SELECT * INTO spec FROM public.poc_care_fields catalog WHERE catalog.section=c->>'reportSection' AND catalog.path[1]='reports';
 IF spec.section IS NULL OR spec.path[2] IS DISTINCT FROM archive->>'reportId' OR jsonb_typeof(archive->'data') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Archive report mismatch' USING ERRCODE='P0422';END IF;
 FOR k IN SELECT jsonb_object_keys(spec.fields) LOOP
  path=CASE WHEN starts_with(k,'meta.') THEN ARRAY['data','meta',substring(k FROM 6)] ELSE ARRAY['data','fields',split_part(k,'.',1),CASE WHEN k LIKE '%.promptNotes' THEN 'promptNotes' ELSE 'value' END] END;v=archive#>path;
  IF v IS NOT NULL THEN IF jsonb_typeof(v)<>'string' THEN RAISE EXCEPTION 'Archive field needs mapping' USING ERRCODE='P0422';END IF;changes=changes||jsonb_build_object(k,v);END IF;
 END LOOP;
 IF changes='{}' THEN RAISE EXCEPTION 'No known report fields' USING ERRCODE='P0422';END IF;
 rev=public.poc_apply_care_report(who,(c->>'targetCaseId')::uuid,(c->>'expectedCaseRevision')::integer,c->>'reportSection',changes,'manual',(c->>'mutationId')::uuid);
 IF rev IS NULL THEN RAISE EXCEPTION 'Case changed' USING ERRCODE='P0412';END IF;
 RETURN jsonb_build_object('revision',rev,'section',c->>'reportSection','archiveSha256',encode(sha256(convert_to(archive::text,'UTF8')),'hex'),'changes',changes);
END $$;
REVOKE ALL ON FUNCTION public.poc_file_report(text,jsonb,jsonb) FROM PUBLIC;
