CREATE FUNCTION public.poc_office_evidence_add(who text,c jsonb,content bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rid uuid=(c->>'id')::uuid;eid uuid=(c->>'evidenceId')::uuid;mid uuid=(c->>'mutationId')::uuid;i public.poc_office_items;rev integer;p public.poc_office_receipts;r jsonb;sha text=encode(sha256(content),'hex');fp text=encode(sha256(convert_to(c::text||sha,'UTF8')),'hex');
BEGIN
 SELECT revision INTO rev FROM public.poc_office_state WHERE id FOR UPDATE;
 PERFORM public.poc_office_register_lock(who);
 SELECT * INTO i FROM public.poc_office_items WHERE id=rid;
 PERFORM 1 FROM public.poc_office_grants WHERE actor=who AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Evidence denied' USING ERRCODE='P0403';END IF;
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who FOR SHARE;
 IF NOT public.poc_office_check(who,i,true) THEN RAISE EXCEPTION 'Evidence denied' USING ERRCODE='P0403';END IF;
 IF coalesce(i.value->>'caseId','')<>'' THEN IF NOT coalesce((SELECT can_write FROM public.poc_lock_grant(who,(i.value->>'caseId')::uuid)),false) THEN RAISE EXCEPTION 'Case grant changed' USING ERRCODE='P0403';END IF;END IF;
 SELECT * INTO p FROM public.poc_office_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF p.fingerprint<>fp THEN RAISE EXCEPTION 'Evidence key reused' USING ERRCODE='P0490';END IF;RETURN p.receipt;END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 IF i.deleted OR i.kind='trip' AND i.state<>'entwurf' OR i.kind='invoice' AND i.state<>'draft' THEN RAISE EXCEPTION 'Evidence snapshot frozen' USING ERRCODE='P0490';END IF;
 IF NOT c ?& ARRAY['id','evidenceId','mutationId','expectedRevision','filename','mime'] OR (SELECT count(*) FROM jsonb_object_keys(c))<>6 OR eid IS NULL OR mid IS NULL OR octet_length(content) NOT BETWEEN 1 AND 10485760 OR length(c->>'filename') NOT BETWEEN 1 AND 200 OR c->>'filename' ~ '[/\\\x00-\x1f]' OR NOT (c->>'mime'='application/pdf' AND substring(content FROM 1 FOR 5)=decode('255044462d','hex') OR c->>'mime'='image/png' AND substring(content FROM 1 FOR 8)=decode('89504e470d0a1a0a','hex') OR c->>'mime'='image/jpeg' AND substring(content FROM 1 FOR 3)=decode('ffd8ff','hex')) THEN RAISE EXCEPTION 'Evidence invalid' USING ERRCODE='P0422';END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409';END IF;rev=rev+1;
 INSERT INTO public.poc_office_evidence(id,item_id,filename,mime,bytes,sha256,actor,revision) VALUES(eid,rid,c->>'filename',c->>'mime',content,sha,who,rev);
 UPDATE public.poc_office_items SET revision=rev WHERE id=rid;
 r=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev,'status','committed','committedAt',clock_timestamp());
 INSERT INTO public.poc_office_receipts VALUES(who,mid,fp,rid,r);
 INSERT INTO public.poc_office_history SELECT id,rev,who,'evidence',to_jsonb(x),clock_timestamp() FROM public.poc_office_items x WHERE id=rid;
 UPDATE public.poc_office_state SET revision=rev WHERE id;
 INSERT INTO public.poc_office_outbox(revision,kind,item_id) VALUES(rev,i.kind,rid);RETURN r;
END $$;
CREATE FUNCTION public.poc_office_output(who text,rid uuid,expected text,content bytea,renderer_name text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i public.poc_office_items;
BEGIN
 SELECT * INTO i FROM public.poc_office_items WHERE id=rid FOR UPDATE;
 PERFORM 1 FROM public.poc_office_grants WHERE actor=who AND enabled FOR SHARE;
 IF NOT FOUND OR NOT public.poc_office_check(who,i,false) THEN RAISE EXCEPTION 'Invoice unavailable' USING ERRCODE='P0403';END IF;
 IF coalesce(i.value->>'caseId','')<>'' THEN PERFORM public.poc_lock_grant(who,(i.value->>'caseId')::uuid);IF NOT EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id=(i.value->>'caseId')::uuid) THEN RAISE EXCEPTION 'Case grant changed' USING ERRCODE='P0403';END IF;END IF;
 IF i.kind<>'invoice' OR i.state='draft' OR i.snapshot IS NULL OR i.legacy OR encode(sha256(convert_to(i.snapshot::text,'UTF8')),'hex')<>expected OR substring(content FROM 1 FOR 5)<>decode('255044462d','hex') OR octet_length(content) NOT BETWEEN 5 AND 25000000 THEN RAISE EXCEPTION 'Invalid immutable output' USING ERRCODE='P0422';END IF;
 INSERT INTO public.poc_office_outputs(item_id,snapshot_hash,bytes,sha256,renderer) VALUES(rid,expected,content,encode(sha256(content),'hex'),renderer_name) ON CONFLICT(item_id) DO NOTHING;
END $$;
REVOKE ALL ON public.poc_office_state,public.poc_office_grants,public.poc_office_people,public.poc_office_items,public.poc_office_numbers,public.poc_office_receipts,public.poc_office_history,public.poc_office_outbox,public.poc_office_payments,public.poc_office_evidence,public.poc_office_outputs,public.poc_office_imports FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_office_allowed(text,text,text,boolean),public.poc_office_check(text,public.poc_office_items,boolean),public.poc_office_number(text),public.poc_office_stage(jsonb),public.poc_office_validate(jsonb),public.poc_office_save(text,jsonb,public.poc_office_items,integer),public.poc_office_change(text,jsonb),public.poc_office_evidence_add(text,jsonb,bytea),public.poc_office_output(text,uuid,text,bytea,text) FROM PUBLIC;
