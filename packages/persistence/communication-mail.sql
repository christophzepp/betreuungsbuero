CREATE TABLE public.poc_comm_mail_cursors(account_id uuid NOT NULL REFERENCES public.poc_comm_items(id),folder text NOT NULL,cursor text NOT NULL,more boolean NOT NULL,purpose text NOT NULL DEFAULT 'regular' CHECK(purpose IN ('regular','retention')),PRIMARY KEY(account_id,folder,purpose));
CREATE TABLE public.poc_comm_mail_bindings(id uuid PRIMARY KEY REFERENCES public.poc_comm_items(id),account_id uuid NOT NULL REFERENCES public.poc_comm_items(id),folder text NOT NULL,epoch text NOT NULL,remote_id text NOT NULL,UNIQUE(account_id,folder,epoch,remote_id));
CREATE TABLE public.poc_comm_mail_operations(token uuid PRIMARY KEY,id uuid NOT NULL REFERENCES public.poc_comm_items(id),actor text NOT NULL,command jsonb NOT NULL,status text NOT NULL CHECK(status IN ('unknown','confirmed')));
REVOKE ALL ON public.poc_comm_mail_cursors,public.poc_comm_mail_bindings,public.poc_comm_mail_operations FROM PUBLIC;
CREATE FUNCTION public.poc_comm_mail_change(who text,c jsonb,batch jsonb,attachment jsonb,token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');old public.poc_comm_items%ROWTYPE;acc public.poc_comm_items%ROWTYPE;target public.poc_comm_items%ROWTYPE;rule public.poc_comm_items%ROWTYPE;initialized boolean;prior public.poc_comm_receipts%ROWTYPE;r jsonb;m jsonb;item uuid;v jsonb;
BEGIN
 PERFORM 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Communication denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO old FROM public.poc_comm_items WHERE id=rid FOR UPDATE;
 IF old.id IS NULL OR old.deleted OR NOT public.poc_comm_allowed(who,rid,true) THEN RAISE EXCEPTION 'Entry unavailable' USING ERRCODE='P0404';END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF (c->>'expectedRevision')::integer IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 OR mid IS NULL THEN RAISE EXCEPTION 'Invalid revision' USING ERRCODE='P0422';END IF;
 SELECT * INTO acc FROM public.poc_comm_items WHERE id=CASE WHEN act IN ('mailSync','mailWatch') THEN rid ELSE (old.value->'data'->>'accountId')::uuid END FOR SHARE;
 IF acc.value->>'kind' IS DISTINCT FROM 'account' OR acc.deleted OR acc.value->'data'->>'enabled' IS DISTINCT FROM 'true' OR NOT public.poc_comm_allowed(who,acc.id,false) THEN RAISE EXCEPTION 'Account unavailable' USING ERRCODE='P0404';END IF;
 IF act='mailWatch' THEN
  IF old.owner<>who AND NOT EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_manage) THEN RAISE EXCEPTION 'Watch owner required' USING ERRCODE='P0403';END IF;
  INSERT INTO public.poc_comm_mail_watches(account_id,actor,folder,enabled) VALUES(rid,who,c->>'folder',(c->>'enabled')::boolean) ON CONFLICT(account_id) DO UPDATE SET actor=who,folder=excluded.folder,enabled=excluded.enabled;
 ELSIF act='mailSync' THEN
  IF c->>'retention'='true' AND (acc.value->'data'->'preferences'->>'maintenanceEnabled' IS DISTINCT FROM 'true' OR NOT (c->>'folder'=acc.value->'data'->'preferences'->>'trashFolder' AND (acc.value->'data'->'preferences'->>'trashRetentionDays')::integer>0 OR c->>'folder'=acc.value->'data'->'preferences'->>'junkFolder' AND (acc.value->'data'->'preferences'->>'junkRetentionDays')::integer>0)) THEN RAISE EXCEPTION 'Retention folder not authorized' USING ERRCODE='P0480';END IF;
  SELECT coalesce(x.initialized,false) INTO initialized FROM public.poc_comm_mail_cursors x WHERE account_id=acc.id AND folder=c->>'folder' AND purpose=CASE WHEN c->>'retention'='true' THEN 'retention' ELSE 'regular' END;
  IF old.value->>'kind'<>'account' OR jsonb_typeof(batch->'messages') IS DISTINCT FROM 'array' OR jsonb_array_length(batch->'messages')>100 OR length(batch->>'cursor')>12000 THEN RAISE EXCEPTION 'Invalid mailbox batch' USING ERRCODE='P0422';END IF;
  FOR m IN SELECT * FROM jsonb_array_elements(batch->'messages') LOOP
   IF m->>'folder' IS DISTINCT FROM c->>'folder' OR coalesce(m->>'remoteId','')='' OR coalesce(m->>'epoch','')='' OR length(m::text)>250000 THEN RAISE EXCEPTION 'Invalid message identity' USING ERRCODE='P0422';END IF;
   SELECT id INTO item FROM public.poc_comm_mail_bindings WHERE account_id=acc.id AND folder=m->>'folder' AND epoch=m->>'epoch' AND remote_id=m->>'remoteId';
   v=jsonb_build_object('kind','mail','caseId','','visibility',acc.value->>'visibility','title',left(coalesce(nullif(m->>'subject',''),'(Ohne Betreff)'),240),'data',jsonb_build_object('accountId',acc.id,'cachedAt',clock_timestamp(),'message',m,'snoozedUntil','','newIncoming',coalesce(initialized,false) AND c->>'restart'='false' AND c->>'retention' IS DISTINCT FROM 'true'));
   IF item IS NULL THEN item=gen_random_uuid();INSERT INTO public.poc_comm_items(id,owner,value) VALUES(item,acc.owner,v);INSERT INTO public.poc_comm_mail_bindings VALUES(item,acc.id,m->>'folder',m->>'epoch',m->>'remoteId');
   ELSE UPDATE public.poc_comm_items SET value=jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(value #- '{data,cacheExpired}','{data,cachedAt}',to_jsonb(clock_timestamp())),'{data,message}',m),'{title}',v->'title'),'{data,remoteRemoved}','false'),'{data,movedTo}','""'),updated_at=clock_timestamp() WHERE id=item;END IF;
  END LOOP;
  UPDATE public.poc_comm_items SET value=jsonb_set(value,'{data,remoteRemoved}','true'),updated_at=clock_timestamp() WHERE id IN (SELECT id FROM public.poc_comm_mail_bindings WHERE account_id=acc.id AND folder=c->>'folder' AND epoch='graph-immutable-v1' AND remote_id IN (SELECT jsonb_array_elements_text(coalesce(batch->'removed','[]'::jsonb))));
  INSERT INTO public.poc_comm_mail_cursors(account_id,folder,cursor,more,initialized,purpose) VALUES(acc.id,c->>'folder',batch->>'cursor',(batch->>'more')::boolean,coalesce(initialized,false) OR NOT (batch->>'more')::boolean,CASE WHEN c->>'retention'='true' THEN 'retention' ELSE 'regular' END) ON CONFLICT(account_id,folder,purpose) DO UPDATE SET cursor=excluded.cursor,more=excluded.more,initialized=excluded.initialized;
 ELSE
  IF old.value->>'kind'<>'mail' THEN RAISE EXCEPTION 'Mail required' USING ERRCODE='P0422';END IF;
  IF act='mailCheck' THEN NULL;
  ELSIF act='mailSnooze' THEN
   IF c->>'until'<>'' AND (c->>'until')::timestamptz<=clock_timestamp() THEN RAISE EXCEPTION 'Future snooze required' USING ERRCODE='P0422';END IF;
   UPDATE public.poc_comm_items SET value=jsonb_set(value,'{data,snoozedUntil}',c->'until'),updated_at=clock_timestamp() WHERE id=rid;
  ELSIF act='mailAttach' THEN
   SELECT * INTO target FROM public.poc_comm_items WHERE id=(c->>'targetId')::uuid FOR SHARE;
   IF target.id IS NULL OR target.deleted OR target.state<>'draft' OR target.value->>'kind' NOT IN ('draft','thread') OR NOT public.poc_comm_allowed(who,target.id,true) OR (old.value->>'caseId'<>'' AND old.value->>'caseId'<>target.value->>'caseId') OR attachment->>'parentId'<>target.id::text OR attachment->>'id'<>c->>'attachmentId' OR (SELECT count(*) FROM public.poc_comm_attachments WHERE parent_id=target.id)>=20 THEN RAISE EXCEPTION 'Attachment target unavailable' USING ERRCODE='P0404';END IF;
   IF target.value->>'caseId'<>'' AND NOT (SELECT can_write FROM public.poc_lock_grant(who,(target.value->>'caseId')::uuid)) THEN RAISE EXCEPTION 'Case denied' USING ERRCODE='P0403';END IF;
   INSERT INTO public.poc_comm_attachments VALUES((attachment->>'id')::uuid,target.id,attachment->>'name',(attachment->>'bytes')::bigint,attachment->>'sha256');
  ELSIF act IN ('mailSeen','mailFlag','mailMove','mailPurge') THEN
   IF act='mailPurge' AND NOT public.poc_comm_mail_expired(acc.value->'data'->'preferences',old.value->'data'->'message') THEN RAISE EXCEPTION 'Retention not applicable' USING ERRCODE='P0480';END IF;
   IF token IS NULL OR EXISTS(SELECT 1 FROM public.poc_comm_mail_operations WHERE id=rid AND status='unknown') THEN RAISE EXCEPTION 'Resolve previous unknown mailbox operation first' USING ERRCODE='P0480';END IF;
   IF c ? 'ruleId' THEN
    SELECT * INTO rule FROM public.poc_comm_items WHERE id=(c->>'ruleId')::uuid FOR SHARE;
    IF rule.id IS NULL OR rule.owner<>who OR rule.deleted OR rule.value->>'kind'<>'rule' OR rule.value->'data'->>'enabled'<>'true' OR (rule.value->'data'->>'accountId'<>'' AND rule.value->'data'->>'accountId'<>acc.id::text) OR NOT public.poc_comm_mail_rule_matches(rule.value->'data',old.value->'data'->'message') OR act<>(CASE rule.value->'data'->>'ruleAction' WHEN 'move' THEN 'mailMove' WHEN 'flag' THEN 'mailFlag' ELSE 'mailSeen' END) OR (act='mailMove' AND c->>'folder'<>rule.value->'data'->>'actionTarget') OR (act<>'mailMove' AND c->>'enabled'<>'true') THEN RAISE EXCEPTION 'Rule changed' USING ERRCODE='P0480';END IF;
    INSERT INTO public.poc_comm_mail_rule_hits VALUES(rid,rule.id,mid);
   END IF;
   INSERT INTO public.poc_comm_mail_operations VALUES(token,rid,who,c,'unknown');
   UPDATE public.poc_comm_items SET value=jsonb_set(value,'{data,operationStatus}','"unknown"'),updated_at=clock_timestamp() WHERE id=rid;
  ELSE RAISE EXCEPTION 'Unknown mailbox action' USING ERRCODE='P0422';END IF;
 END IF;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 r=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 IF act IN ('mailSeen','mailFlag','mailMove','mailPurge') THEN r=r||jsonb_build_object('claimToken',token);END IF;
 INSERT INTO public.poc_comm_receipts VALUES(who,mid,fp,r);
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) SELECT rev+1,who,mid,act,rid,old.value,value FROM public.poc_comm_items WHERE id=rid;
 INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);RETURN r;
END $$;
CREATE FUNCTION public.poc_comm_mail_finish(who text,rid uuid,claim uuid,result text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE op public.poc_comm_mail_operations%ROWTYPE;rev integer;before_value jsonb;v jsonb;
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO op FROM public.poc_comm_mail_operations WHERE token=claim AND id=rid AND actor=who FOR UPDATE;
 IF NOT FOUND OR result NOT IN ('unknown','confirmed') OR op.status<>'unknown' THEN RETURN;END IF;
 IF result='unknown' THEN RETURN;END IF;
 SELECT value INTO before_value FROM public.poc_comm_items WHERE id=rid FOR UPDATE;v=jsonb_set(before_value,'{data,operationStatus}','"confirmed"');
 IF op.command->>'action' IN ('mailSeen','mailFlag') THEN v=jsonb_set(v,ARRAY['data','message',CASE WHEN op.command->>'action'='mailSeen' THEN 'seen' ELSE 'flagged' END],op.command->'enabled');END IF;
 IF op.command->>'action'='mailPurge' THEN v=jsonb_set(jsonb_set(v,'{data,remoteRemoved}','true'),'{data,providerRemoved}','true');END IF;
 IF op.command->>'action'='mailMove' THEN v=jsonb_set(v,'{data,movedTo}',op.command->'folder');END IF;
 UPDATE public.poc_comm_items SET value=v,updated_at=clock_timestamp() WHERE id=rid;UPDATE public.poc_comm_mail_operations SET status=result WHERE token=claim;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,who,claim,'mail-provider-result',rid,before_value,v);INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_mail_change(text,jsonb,jsonb,jsonb,uuid),public.poc_comm_mail_finish(text,uuid,uuid,text) FROM PUBLIC;
