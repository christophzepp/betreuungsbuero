CREATE OR REPLACE FUNCTION public.poc_file_validate(c jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE extra text[];v jsonb=c->'value';g jsonb=c->'geometry';k text;point jsonb;image bytea;expected text[];
BEGIN
 IF jsonb_typeof(c) IS DISTINCT FROM 'object' OR c->>'scope' IS NULL OR c->>'scope'<>'office' AND c->>'scope'!~'^[a-f0-9-]{36}$' OR jsonb_typeof(c->'expectedRevision') IS DISTINCT FROM 'number' OR c->>'expectedRevision'!~'^[1-9][0-9]{0,9}$' THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422';END IF;
 extra=CASE c->>'action' WHEN 'folders' THEN ARRAY['paths'] WHEN 'chatLink' THEN ARRAY['versionId','threadId','attachmentId','communicationMutationId'] WHEN 'reportTemplate' THEN ARRAY['targetCaseId','expectedCaseRevision','reportSection'] WHEN 'save' THEN ARRAY['value'] WHEN 'clone' THEN ARRAY['sourceScope','sourceId','sourceRevision','value'] WHEN 'favorite' THEN ARRAY['favorite'] WHEN 'remove' THEN ARRAY[]::text[] WHEN 'restore' THEN ARRAY[]::text[] WHEN 'proposal' THEN ARRAY['versionId','proposalId','origin','text'] WHEN 'adopt' THEN ARRAY['proposalId','targetCaseId','expectedCaseRevision','entryId','date','approvedText'] WHEN 'annotationRemove' THEN ARRAY['annotationId'] WHEN 'annotation' THEN ARRAY['versionId','annotationId','page','text','geometry'] END;
 IF extra IS NULL OR NOT c ?& (ARRAY['scope','id','action','expectedRevision','mutationId']||extra) OR (SELECT count(*) FROM jsonb_object_keys(c))<>5+cardinality(extra) THEN RAISE EXCEPTION 'Invalid keys' USING ERRCODE='P0422';END IF;
 FOREACH k IN ARRAY ARRAY['threadId','attachmentId','communicationMutationId','id','mutationId','sourceId','versionId','proposalId','targetCaseId','entryId','annotationId'] LOOP IF c ? k AND (jsonb_typeof(c->k) IS DISTINCT FROM 'string' OR c->>k!~'^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$') THEN RAISE EXCEPTION 'Invalid UUID' USING ERRCODE='P0422';END IF;END LOOP;
 IF c->>'action' IN('save','clone') THEN
  IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR jsonb_typeof(v->'archive') IS DISTINCT FROM 'object' OR jsonb_typeof(v->'tags') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid value' USING ERRCODE='P0422';END IF;
  FOREACH k IN ARRAY ARRAY['kind','name','parentId','description','html','visibility'] LOOP IF jsonb_typeof(v->k) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='P0422';END IF;END LOOP;
  IF length(v->>'description')>20000 OR jsonb_array_length(v->'tags')>100 OR EXISTS(SELECT 1 FROM jsonb_array_elements(v->'tags') t WHERE jsonb_typeof(t)<>'string' OR length(t#>>'{}')>100) OR (SELECT count(DISTINCT t) FROM jsonb_array_elements(v->'tags') t)<>jsonb_array_length(v->'tags') THEN RAISE EXCEPTION 'Invalid tags' USING ERRCODE='P0422';END IF;
 END IF;
 IF c->>'action'='favorite' AND jsonb_typeof(c->'favorite') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid favorite' USING ERRCODE='P0422';END IF;
 IF c->>'action'='proposal' AND (c->>'origin' NOT IN('manual','ocr','ai') OR jsonb_typeof(c->'text') IS DISTINCT FROM 'string' OR length(c->>'text')>200000) THEN RAISE EXCEPTION 'Invalid proposal' USING ERRCODE='P0422';END IF;
 IF c->>'action'='adopt' AND (jsonb_typeof(c->'approvedText') IS DISTINCT FROM 'string' OR length(btrim(c->>'approvedText')) NOT BETWEEN 1 AND 20000 OR c->>'date'!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR to_char((c->>'date')::date,'YYYY-MM-DD')<>c->>'date' OR jsonb_typeof(c->'expectedCaseRevision') IS DISTINCT FROM 'number' OR c->>'expectedCaseRevision'!~'^[1-9][0-9]{0,9}$') THEN RAISE EXCEPTION 'Invalid adoption' USING ERRCODE='P0422';END IF;
 IF c->>'action'='annotation' THEN
  IF jsonb_typeof(c->'page') IS DISTINCT FROM 'number' OR (c->>'page')::numeric NOT BETWEEN 1 AND 100000 OR c->>'page'!~'^[0-9]+$' OR jsonb_typeof(c->'text') IS DISTINCT FROM 'string' OR length(c->>'text')>20000 OR jsonb_typeof(g) IS DISTINCT FROM 'object' OR jsonb_typeof(g->'color') IS DISTINCT FROM 'string' OR g->>'color'!~'^#[a-fA-F0-9]{6}$' THEN RAISE EXCEPTION 'Invalid annotation' USING ERRCODE='P0422';END IF;
  expected=CASE g->>'type' WHEN 'pin' THEN ARRAY['type','x','y','color'] WHEN 'path' THEN ARRAY['type','points','color','dashed'] WHEN 'signature' THEN ARRAY['type','x','y','width','height','color','dataUrl'] ELSE ARRAY['x','y','width','height','color'] END;
  IF NOT g ?& expected OR (SELECT count(*) FROM jsonb_object_keys(g))<>cardinality(expected) THEN RAISE EXCEPTION 'Invalid geometry keys' USING ERRCODE='P0422';END IF;
  IF g->>'type'='path' THEN
   IF jsonb_typeof(g->'dashed') IS DISTINCT FROM 'boolean' OR jsonb_typeof(g->'points') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid path' USING ERRCODE='P0422';END IF;
   IF jsonb_array_length(g->'points') NOT BETWEEN 2 AND 2048 THEN RAISE EXCEPTION 'Invalid path length' USING ERRCODE='P0422';END IF;
   FOR point IN SELECT value FROM jsonb_array_elements(g->'points') LOOP
    IF jsonb_typeof(point) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid point' USING ERRCODE='P0422';END IF;
    IF jsonb_array_length(point)<>2 OR jsonb_typeof(point->0) IS DISTINCT FROM 'number' OR jsonb_typeof(point->1) IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid point coordinates' USING ERRCODE='P0422';END IF;
    IF (point->>0)::numeric NOT BETWEEN 0 AND 100 OR (point->>1)::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Point outside page' USING ERRCODE='P0422';END IF;
   END LOOP;
  ELSE
   FOREACH k IN ARRAY CASE WHEN g->>'type'='pin' THEN ARRAY['x','y'] ELSE ARRAY['x','y','width','height'] END LOOP IF jsonb_typeof(g->k) IS DISTINCT FROM 'number' OR (g->>k)::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Invalid geometry' USING ERRCODE='P0422';END IF;END LOOP;
   IF g->>'type' IS DISTINCT FROM 'pin' AND ((g->>'x')::numeric+(g->>'width')::numeric>100.00001 OR (g->>'y')::numeric+(g->>'height')::numeric>100.00001) THEN RAISE EXCEPTION 'Geometry outside page' USING ERRCODE='P0422';END IF;
  END IF;
  IF g->>'type'='signature' THEN
   IF jsonb_typeof(g->'dataUrl') IS DISTINCT FROM 'string' OR length(g->>'dataUrl')>262166 OR g->>'dataUrl'!~'^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' THEN RAISE EXCEPTION 'Invalid signature' USING ERRCODE='P0422';END IF;
   BEGIN image=decode(substr(g->>'dataUrl',23),'base64');EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Invalid signature encoding' USING ERRCODE='P0422';END;
   IF octet_length(image) NOT BETWEEN 45 AND 196608 OR substring(image FROM 1 FOR 16)<>decode('89504e470d0a1a0a0000000d49484452','hex') THEN RAISE EXCEPTION 'Invalid PNG header' USING ERRCODE='P0422';END IF;
   IF get_byte(image,16)<>0 OR get_byte(image,17)<>0 OR get_byte(image,20)<>0 OR get_byte(image,21)<>0 OR get_byte(image,18)*256+get_byte(image,19) NOT BETWEEN 1 AND 1024 OR get_byte(image,22)*256+get_byte(image,23) NOT BETWEEN 1 AND 1024 THEN RAISE EXCEPTION 'Signature dimensions' USING ERRCODE='P0422';END IF;
  END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.poc_file_validate(jsonb) FROM PUBLIC;

COMMENT ON FUNCTION public.poc_file_validate(jsonb) IS 'file-geometry-v3';
