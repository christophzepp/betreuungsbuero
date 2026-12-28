CREATE TABLE public.poc_comm_chat_read(thread_id uuid NOT NULL REFERENCES public.poc_comm_items(id),actor text NOT NULL,message_id uuid,read_at timestamptz,present_until timestamptz,PRIMARY KEY(thread_id,actor));
CREATE TABLE public.poc_comm_ai_jobs(token uuid PRIMARY KEY,id uuid UNIQUE NOT NULL,thread_id uuid NOT NULL REFERENCES public.poc_comm_items(id),source_id uuid NOT NULL REFERENCES public.poc_comm_items(id),actor text NOT NULL,prompt text NOT NULL,status text NOT NULL DEFAULT 'unknown',created_at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON public.poc_comm_chat_read,public.poc_comm_ai_jobs FROM PUBLIC;
CREATE FUNCTION public.poc_comm_chat_change(who text,c jsonb,token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');thread public.poc_comm_items%ROWTYPE;message public.poc_comm_items%ROWTYPE;source public.poc_comm_items%ROWTYPE;prior public.poc_comm_receipts%ROWTYPE;r jsonb;previous uuid;question uuid;files jsonb;
BEGIN
 PERFORM 1 FROM public.poc_comm_grants WHERE actor=who AND can_view FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Communication denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO thread FROM public.poc_comm_items WHERE id=rid FOR SHARE;
 IF thread.id IS NULL OR thread.deleted OR thread.value->>'kind'<>'thread' OR NOT public.poc_comm_allowed(who,rid,act='chatAsk') THEN RAISE EXCEPTION 'Thread unavailable' USING ERRCODE='P0404';END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF (c->>'expectedRevision')::integer IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 OR mid IS NULL THEN RAISE EXCEPTION 'Invalid revision' USING ERRCODE='P0422';END IF;
 IF act='chatRead' THEN
  SELECT * INTO message FROM public.poc_comm_items WHERE id=(c->>'messageId')::uuid;IF message.value->>'kind' IS DISTINCT FROM 'message' OR message.value->'data'->>'threadId'<>rid::text THEN RAISE EXCEPTION 'Message scope mismatch' USING ERRCODE='P0404';END IF;
  SELECT message_id INTO previous FROM public.poc_comm_chat_read WHERE thread_id=rid AND actor=who;
  IF previous IS NULL OR (message.updated_at,message.id)>=(SELECT updated_at,id FROM public.poc_comm_items WHERE id=previous) THEN INSERT INTO public.poc_comm_chat_read(thread_id,actor,message_id,read_at) VALUES(rid,who,message.id,clock_timestamp()) ON CONFLICT(thread_id,actor) DO UPDATE SET message_id=excluded.message_id,read_at=excluded.read_at;END IF;
 ELSIF act='chatPresence' THEN
  INSERT INTO public.poc_comm_chat_read(thread_id,actor,present_until) VALUES(rid,who,CASE WHEN (c->>'present')::boolean THEN clock_timestamp()+interval '90 seconds' ELSE clock_timestamp() END) ON CONFLICT(thread_id,actor) DO UPDATE SET present_until=excluded.present_until;
 ELSIF act='chatAsk' THEN
  SELECT * INTO source FROM public.poc_comm_items WHERE id=(c->>'sourceId')::uuid FOR SHARE;
  IF source.id IS NULL OR source.deleted OR source.value->>'kind'<>'assistant' OR source.value->'data'->>'enabled'<>'true' OR NOT public.poc_comm_allowed(who,source.id,false) OR token IS NULL OR coalesce(btrim(c->>'prompt'),'')='' OR length(c->>'prompt')>20000 THEN RAISE EXCEPTION 'AI source unavailable' USING ERRCODE='P0404';END IF;
  IF thread.value->>'caseId'<>'' AND NOT (SELECT can_write FROM public.poc_lock_grant(who,(thread.value->>'caseId')::uuid)) THEN RAISE EXCEPTION 'Case denied' USING ERRCODE='P0403';END IF;
  IF c ? 'attachmentIds' AND (jsonb_typeof(c->'attachmentIds') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'attachmentIds')>5) THEN RAISE EXCEPTION 'Invalid AI attachments' USING ERRCODE='P0422'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'sha256',a.sha256)),'[]') INTO files FROM public.poc_comm_attachments a WHERE a.parent_id=rid AND a.id::text IN (SELECT jsonb_array_elements_text(coalesce(c->'attachmentIds','[]')));
  IF jsonb_array_length(files)<>jsonb_array_length(coalesce(c->'attachmentIds','[]')) THEN RAISE EXCEPTION 'AI attachment scope' USING ERRCODE='P0404'; END IF;
  INSERT INTO public.poc_comm_ai_jobs(token,id,thread_id,source_id,actor,prompt) VALUES(token,mid,rid,source.id,who,c->>'prompt');question=gen_random_uuid();
  INSERT INTO public.poc_comm_items(id,owner,value) VALUES(question,who,jsonb_build_object('kind','message','caseId',thread.value->>'caseId','visibility',thread.value->>'visibility','title','Frage an KI','data',jsonb_build_object('threadId',rid,'text',c->>'prompt','html','','aiAttachments',files)));
 ELSE RAISE EXCEPTION 'Unknown chat action' USING ERRCODE='P0422';END IF;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;r=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));IF act='chatAsk' THEN r=r||jsonb_build_object('claimToken',token);END IF;
 INSERT INTO public.poc_comm_receipts VALUES(who,mid,fp,r);INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,after_value) VALUES(rev+1,who,mid,act,rid,c-'prompt');INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);RETURN r;
END $$;
CREATE FUNCTION public.poc_comm_chat_finish(who text,rid uuid,claim uuid,answer text,provider text,model text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;job public.poc_comm_ai_jobs%ROWTYPE;thread public.poc_comm_items%ROWTYPE;message uuid=gen_random_uuid();v jsonb;
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO job FROM public.poc_comm_ai_jobs WHERE token=claim AND thread_id=rid AND actor=who AND status='unknown' FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
 SELECT * INTO thread FROM public.poc_comm_items WHERE id=rid FOR SHARE;
 IF thread.deleted OR NOT public.poc_comm_allowed(who,rid,true) OR NOT public.poc_comm_allowed(who,job.source_id,false) THEN RAISE EXCEPTION 'Chat revoked' USING ERRCODE='P0403';END IF;
 IF thread.value->>'caseId'<>'' AND NOT (SELECT can_write FROM public.poc_lock_grant(who,(thread.value->>'caseId')::uuid)) THEN RAISE EXCEPTION 'Case denied' USING ERRCODE='P0403';END IF;
 IF length(answer) NOT BETWEEN 1 AND 60000 OR length(provider) NOT BETWEEN 1 AND 100 OR length(model) NOT BETWEEN 1 AND 240 THEN RAISE EXCEPTION 'Invalid AI result' USING ERRCODE='P0422';END IF;
 v=jsonb_build_object('kind','message','caseId',thread.value->>'caseId','visibility',thread.value->>'visibility','title','KI-Vorschlag – fachlich prüfen','data',jsonb_build_object('threadId',rid,'text',answer,'html','','provenance',jsonb_build_object('kind','ai','requestedBy',who,'provider',provider,'model',model,'jobId',job.id)));
 INSERT INTO public.poc_comm_items(id,owner,value) VALUES(message,who,v);UPDATE public.poc_comm_ai_jobs SET status='completed' WHERE token=claim;UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,after_value) VALUES(rev+1,who,claim,'ai-result',message,v);INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,message);
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_chat_change(text,jsonb,uuid),public.poc_comm_chat_finish(text,uuid,uuid,text,text,text) FROM PUBLIC;
