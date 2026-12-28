CREATE FUNCTION public.poc_comm_account_preferences(p jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT p ?& ARRAY['color','signature','signatureSource','replyTo','folderSort','folderOrder','maintenanceEnabled','trashRetentionDays','junkRetentionDays','syncWindowDays','cacheRetentionDays','trashFolder','junkFolder'] OR (SELECT count(*) FROM jsonb_object_keys(p))<>13 THEN RAISE EXCEPTION 'Invalid account preferences' USING ERRCODE='P0422';END IF;
 FOREACH k IN ARRAY ARRAY['color','signature','signatureSource','replyTo','folderSort'] LOOP IF jsonb_typeof(p->k)<>'string' OR public.poc_utf16_length(p->>k)>20000 THEN RAISE EXCEPTION 'Invalid preference text' USING ERRCODE='P0422';END IF;END LOOP;
 IF p->>'signatureSource' NOT IN ('office','personal') OR p->>'folderSort' NOT IN ('alpha','manual') OR (p->>'color'<>'' AND p->>'color'!~'^#[a-fA-F0-9]{6}$') OR length(p->>'replyTo')>254 OR jsonb_typeof(p->'folderOrder')<>'array' OR jsonb_array_length(p->'folderOrder')>500 THEN RAISE EXCEPTION 'Invalid account preferences' USING ERRCODE='P0422';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'folderOrder') x WHERE jsonb_typeof(x)<>'string' OR length(x#>>'{}') NOT BETWEEN 1 AND 1000 OR x#>>'{}' ~ E'[\r\n]') OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(p->'folderOrder') x)<>jsonb_array_length(p->'folderOrder') THEN RAISE EXCEPTION 'Invalid folder order' USING ERRCODE='P0422';END IF;
 FOREACH k IN ARRAY ARRAY['trashRetentionDays','junkRetentionDays','syncWindowDays','cacheRetentionDays'] LOOP IF jsonb_typeof(p->k)<>'number' OR p->>k!~'^[0-9]+$' OR (p->>k)::integer NOT BETWEEN 0 AND (CASE WHEN k IN ('trashRetentionDays','junkRetentionDays') THEN 365 ELSE 3650 END) THEN RAISE EXCEPTION 'Invalid retention days' USING ERRCODE='P0422';END IF;END LOOP;
 IF jsonb_typeof(p->'maintenanceEnabled')<>'boolean' THEN RAISE EXCEPTION 'Invalid retention switch' USING ERRCODE='P0422';END IF;
 FOREACH k IN ARRAY ARRAY['trashFolder','junkFolder'] LOOP IF jsonb_typeof(p->k)<>'string' OR length(p->>k)>1000 OR p->>k ~ E'[\r\n]' THEN RAISE EXCEPTION 'Invalid retention folder' USING ERRCODE='P0422';END IF;END LOOP;
 IF p->>'maintenanceEnabled'='true' AND ((p->>'trashRetentionDays')::integer>0 AND p->>'trashFolder'='' OR (p->>'junkRetentionDays')::integer>0 AND p->>'junkFolder'='') THEN RAISE EXCEPTION 'Retention folder required' USING ERRCODE='P0422';END IF;
END $$;
CREATE TABLE public.poc_comm_mail_returns(id uuid PRIMARY KEY,account_id uuid NOT NULL REFERENCES public.poc_comm_items(id),actor text NOT NULL,folder text NOT NULL,target_folder text NOT NULL,message_id text NOT NULL,due_at timestamptz NOT NULL,status text NOT NULL CHECK(status IN ('paused','armed','unknown','confirmed','cancelled')),token uuid);
CREATE UNIQUE INDEX poc_comm_mail_returns_active ON public.poc_comm_mail_returns(account_id,folder,message_id) WHERE status IN ('paused','armed','unknown');
REVOKE ALL ON public.poc_comm_mail_returns FROM PUBLIC;
CREATE FUNCTION public.poc_comm_mail_return_change(who text,c jsonb,claim uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rid uuid=(c->>'id')::uuid;jid uuid=(c->>'jobId')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';rev integer;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');prior public.poc_comm_receipts%ROWTYPE;acc public.poc_comm_items%ROWTYPE;old public.poc_comm_mail_returns%ROWTYPE;r jsonb;
BEGIN
 PERFORM 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO acc FROM public.poc_comm_items WHERE id=rid FOR SHARE;
 IF acc.id IS NULL OR acc.deleted OR acc.value->>'kind'<>'account' OR acc.value->'data'->>'channel'<>'email' OR NOT public.poc_comm_allowed(who,rid,true) THEN RAISE EXCEPTION 'Account unavailable' USING ERRCODE='P0404';END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF (c->>'expectedRevision')::integer IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 OR mid IS NULL OR jid IS NULL THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422';END IF;
 SELECT * INTO old FROM public.poc_comm_mail_returns WHERE id=jid FOR UPDATE;
 IF old.id IS NOT NULL AND (old.account_id<>rid OR old.actor<>who) THEN RAISE EXCEPTION 'Return unavailable' USING ERRCODE='P0404';END IF;
 IF act='mailReturnSave' THEN
  IF old.id IS NOT NULL AND old.status NOT IN ('armed','paused') THEN RAISE EXCEPTION 'Return already claimed' USING ERRCODE='P0480';END IF;
  IF length(c->>'folder') NOT BETWEEN 1 AND 1000 OR length(c->>'targetFolder') NOT BETWEEN 1 AND 1000 OR c->>'folder'=c->>'targetFolder' OR length(c->>'messageId') NOT BETWEEN 1 AND 1000 OR jsonb_typeof(c->'enabled') IS DISTINCT FROM 'boolean' OR NOT isfinite((c->>'dueAt')::timestamptz) THEN RAISE EXCEPTION 'Invalid return' USING ERRCODE='P0422';END IF;
  INSERT INTO public.poc_comm_mail_returns VALUES(jid,rid,who,c->>'folder',c->>'targetFolder',c->>'messageId',(c->>'dueAt')::timestamptz,CASE WHEN c->>'enabled'='true' THEN 'armed' ELSE 'paused' END,NULL) ON CONFLICT(id) DO UPDATE SET folder=excluded.folder,target_folder=excluded.target_folder,message_id=excluded.message_id,due_at=excluded.due_at,status=excluded.status;
 ELSE
  IF old.id IS NULL THEN RAISE EXCEPTION 'Return unavailable' USING ERRCODE='P0404';END IF;
  IF act='mailReturnCancel' THEN IF old.status NOT IN ('armed','paused') THEN RAISE EXCEPTION 'Return already claimed' USING ERRCODE='P0480';END IF;UPDATE public.poc_comm_mail_returns SET status='cancelled' WHERE id=jid;
  ELSIF act='mailReturnWake' THEN
   IF old.status<>'armed' OR acc.value->'data'->>'enabled'<>'true' OR claim IS NULL THEN RAISE EXCEPTION 'Return not armed' USING ERRCODE='P0480';END IF;
   UPDATE public.poc_comm_mail_returns SET status='unknown',token=claim WHERE id=jid;
  ELSIF act<>'mailReturnCheck' THEN RAISE EXCEPTION 'Unknown return command' USING ERRCODE='P0422';END IF;
 END IF;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 r=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 IF act='mailReturnWake' THEN r=r||jsonb_build_object('claimToken',claim);END IF;
 INSERT INTO public.poc_comm_receipts VALUES(who,mid,fp,r);
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) SELECT rev+1,who,mid,act,rid,to_jsonb(old),to_jsonb(j) FROM public.poc_comm_mail_returns j WHERE j.id=jid;INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);RETURN r;
END $$;
CREATE FUNCTION public.poc_comm_mail_return_finish(who text,rid uuid,jid uuid,claim uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;old public.poc_comm_mail_returns%ROWTYPE;
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO old FROM public.poc_comm_mail_returns WHERE id=jid AND account_id=rid AND actor=who AND token=claim AND status='unknown' FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
 UPDATE public.poc_comm_mail_returns SET status='confirmed' WHERE id=jid;UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,who,claim,'mailReturnConfirmed',rid,to_jsonb(old),jsonb_set(to_jsonb(old),'{status}','"confirmed"'));INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_account_preferences(jsonb),public.poc_comm_mail_return_change(text,jsonb,uuid),public.poc_comm_mail_return_finish(text,uuid,uuid,uuid) FROM PUBLIC;
