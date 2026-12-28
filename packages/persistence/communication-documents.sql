CREATE TABLE public.poc_comm_document_sources(version_id uuid PRIMARY KEY REFERENCES public.poc_document_versions(id),source_id uuid NOT NULL REFERENCES public.poc_comm_items(id),attachment_id uuid NOT NULL REFERENCES public.poc_comm_attachments(id),actor text NOT NULL);
REVOKE ALL ON public.poc_comm_document_sources FROM PUBLIC;
CREATE FUNCTION public.poc_comm_copy_document(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;source public.poc_comm_items%ROWTYPE;a public.poc_comm_attachments%ROWTYPE;v public.poc_document_versions%ROWTYPE;p public.poc_comm_receipts%ROWTYPE;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');receipt jsonb;
BEGIN
 PERFORM 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Communication denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO source FROM public.poc_comm_items WHERE id=rid FOR SHARE;
 IF source.id IS NULL OR source.deleted OR NOT public.poc_comm_allowed(who,rid,true) OR (source.value->>'caseId'<>'' AND source.value->>'caseId'<>c->>'caseId') THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='P0404';END IF;
 IF NOT (SELECT can_write FROM public.poc_lock_grant(who,(c->>'caseId')::uuid)) THEN RAISE EXCEPTION 'Target case denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO p FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF fp<>p.fingerprint THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN p.receipt;END IF;
 IF (c->>'expectedRevision')::integer NOT BETWEEN 1 AND rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412';END IF;
 SELECT * INTO a FROM public.poc_comm_attachments WHERE id=(c->>'attachmentId')::uuid AND parent_id=rid;SELECT * INTO v FROM public.poc_document_versions WHERE id=(c->>'versionId')::uuid FOR SHARE;
 IF a.id IS NULL OR v.id IS NULL OR v.case_id::text<>c->>'caseId' OR v.document_id::text<>c->>'documentId' OR v.state<>'available' OR v.spec->>'sha256'<>a.sha256 OR (v.spec->>'bytes')::bigint<>a.bytes THEN RAISE EXCEPTION 'Verified target version required' USING ERRCODE='P0480';END IF;
 INSERT INTO public.poc_comm_document_sources VALUES(v.id,rid,a.id,who);UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;receipt=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 INSERT INTO public.poc_comm_receipts VALUES(who,mid,fp,receipt);INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,after_value) VALUES(rev+1,who,mid,'copy-document',rid,c);INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);RETURN receipt;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_copy_document(text,jsonb) FROM PUBLIC;
