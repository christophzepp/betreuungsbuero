CREATE FUNCTION public.poc_comm_import_contacts(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer; original_rev integer; item jsonb; rid uuid=(c->>'id')::uuid; mid uuid=(c->>'mutationId')::uuid; fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex'); prior public.poc_comm_receipts%ROWTYPE; result jsonb; child_mid uuid;
BEGIN
 PERFORM 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND can_write FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Communication denied' USING ERRCODE='P0403'; END IF;
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;original_rev=rev;
 IF c->>'action'<>'importContacts' OR mid IS NULL OR rid IS NULL OR jsonb_typeof(c->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'items') NOT BETWEEN 1 AND 100 OR c->'items'->0->>'id'<>rid::text THEN RAISE EXCEPTION 'Invalid batch' USING ERRCODE='P0422'; END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN
  IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480'; END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(c->'items') LOOP
   IF NOT public.poc_comm_allowed(who,(item->>'id')::uuid,false) THEN RAISE EXCEPTION 'Contact unavailable' USING ERRCODE='P0404'; END IF;
  END LOOP;
  RETURN prior.receipt;
 END IF;
 IF (c->>'expectedRevision')::integer IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(c->'items') LOOP
  IF item->'value'->>'kind' IS DISTINCT FROM 'contact' OR item->'value'->>'caseId' IS DISTINCT FROM '' OR item->'value'->>'visibility' IS DISTINCT FROM 'private' OR EXISTS(SELECT 1 FROM public.poc_comm_items WHERE id=(item->>'id')::uuid) THEN RAISE EXCEPTION 'New personal contacts required' USING ERRCODE='P0480'; END IF;
  child_mid=CASE WHEN rev=original_rev THEN mid ELSE gen_random_uuid() END;
  result=public.poc_comm_change(who,jsonb_build_object('action','save','id',item->>'id','mutationId',child_mid,'expectedRevision',rev,'value',item->'value'));
  rev=rev+1;
 END LOOP;
 result=result||jsonb_build_object('id',rid,'mutationId',mid);
 UPDATE public.poc_comm_receipts SET fingerprint=fp,receipt=result WHERE actor=who AND mutation_id=mid;
 UPDATE public.poc_comm_history SET action='importContacts' WHERE revision>original_rev AND revision<=rev;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_import_contacts(text,jsonb) FROM PUBLIC;
