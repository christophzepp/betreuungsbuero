CREATE TABLE public.poc_schedule_reviews(id uuid PRIMARY KEY,actor text NOT NULL,item_id uuid NOT NULL REFERENCES public.poc_schedule_items(id),revision integer NOT NULL,local_value jsonb NOT NULL,remote jsonb NOT NULL,provider text NOT NULL,source_name text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '30 minutes');
REVOKE ALL ON public.poc_schedule_reviews FROM PUBLIC;
-- Same lock order as scheduling changes: identity, grant, global state, then item/source/case.
CREATE FUNCTION public.poc_schedule_review_access(who text,rid uuid) RETURNS public.poc_schedule_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g public.poc_schedule_grants%ROWTYPE;i public.poc_schedule_items%ROWTYPE;s public.poc_schedule_sources%ROWTYPE;allowed boolean;
BEGIN
 PERFORM 1 FROM public.poc_identity_users WHERE id=who FOR SHARE;
 SELECT * INTO g FROM public.poc_schedule_grants WHERE actor=who FOR SHARE;
 IF NOT FOUND OR NOT g.can_view OR NOT g.can_write THEN RAISE EXCEPTION 'Review denied' USING ERRCODE='P0403';END IF;
 PERFORM 1 FROM public.poc_schedule_state WHERE id FOR UPDATE;
 SELECT * INTO i FROM public.poc_schedule_items WHERE id=rid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Review item missing' USING ERRCODE='P0404';END IF;
 SELECT * INTO s FROM public.poc_schedule_sources WHERE id=i.source_id FOR SHARE;
 IF s.provider='local' OR NOT s.enabled OR NOT s.writable OR (s.visibility<>'public' AND s.owner<>who) OR NOT public.poc_identity_schedule_can(who,'source-'||s.kind,false) OR NOT public.poc_schedule_allowed(who,i.value,i.owner,true) THEN RAISE EXCEPTION 'Review source or case denied' USING ERRCODE='P0403';END IF;
 IF coalesce(i.value->>'caseId','')<>'' THEN SELECT can_write INTO allowed FROM public.poc_lock_grant(who,(i.value->>'caseId')::uuid);IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Review case denied' USING ERRCODE='P0403';END IF;END IF;
 RETURN i;
END $$;
CREATE FUNCTION public.poc_schedule_review_read(who text,qid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q public.poc_schedule_reviews%ROWTYPE;i public.poc_schedule_items%ROWTYPE;
BEGIN
 SELECT * INTO q FROM public.poc_schedule_reviews WHERE id=qid AND actor=who;
 IF NOT FOUND THEN RAISE EXCEPTION 'Review missing' USING ERRCODE='P0404';END IF;
 i=public.poc_schedule_review_access(who,q.item_id);
 IF NOT public.poc_schedule_allowed(who,q.local_value,i.owner,true) THEN RAISE EXCEPTION 'Snapshot scope revoked' USING ERRCODE='P0403';END IF;
 RETURN jsonb_build_object('id',q.id,'itemId',q.item_id,'revision',q.revision,'local',q.local_value,'remote',q.remote,'provider',q.provider,'sourceName',q.source_name,'createdAt',q.created_at,'expiresAt',q.expires_at);
END $$;
CREATE FUNCTION public.poc_schedule_review_store(who text,rid uuid,expected integer,qid uuid,remote_value jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i public.poc_schedule_items%ROWTYPE;rev integer;q public.poc_schedule_reviews%ROWTYPE;s public.poc_schedule_sources%ROWTYPE;
BEGIN
 i=public.poc_schedule_review_access(who,rid);SELECT revision INTO rev FROM public.poc_schedule_state WHERE id;
 IF expected IS NULL OR expected<>rev THEN RAISE EXCEPTION 'Review version changed' USING ERRCODE='P0412';END IF;
 IF i.deleted OR i.exceptions<>'{}' OR i.value->'recurrence'<>'null'::jsonb THEN RAISE EXCEPTION 'Review requires active single item' USING ERRCODE='P0470';END IF;
 IF jsonb_typeof(remote_value) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(remote_value))<>3 OR NOT remote_value ?& ARRAY['remoteId','etag','value'] OR jsonb_typeof(remote_value->'remoteId')<>'string' OR jsonb_typeof(remote_value->'etag')<>'string' OR length(remote_value->>'remoteId') NOT BETWEEN 1 AND 2000 OR length(remote_value->>'etag') NOT BETWEEN 1 AND 2000 OR octet_length(remote_value::text)>131072 THEN RAISE EXCEPTION 'Invalid provider snapshot' USING ERRCODE='P0422';END IF;
 PERFORM public.poc_schedule_validate(remote_value->'value');
 IF i.remote_id<>'' AND i.remote_id<>remote_value->>'remoteId' OR ((remote_value->'value')-ARRAY['title','description','location','startDate','endDate','startTime','endTime','allDay','timeZone','disambiguation','status','priority']) IS DISTINCT FROM (i.value-ARRAY['title','description','location','startDate','endDate','startTime','endTime','allDay','timeZone','disambiguation','status','priority']) THEN RAISE EXCEPTION 'Provider snapshot changes protected fields' USING ERRCODE='P0422';END IF;
 SELECT * INTO q FROM public.poc_schedule_reviews WHERE id=qid;
 IF FOUND THEN IF q.actor<>who OR q.item_id<>rid OR q.revision<>expected OR q.remote<>remote_value THEN RAISE EXCEPTION 'Review identity reused' USING ERRCODE='P0470';END IF;RETURN public.poc_schedule_review_read(who,qid);END IF;
 SELECT * INTO s FROM public.poc_schedule_sources WHERE id=i.source_id;
 IF (SELECT count(*) FROM public.poc_schedule_reviews WHERE actor=who AND expires_at>=clock_timestamp())>=100 THEN RAISE EXCEPTION 'Too many open reviews' USING ERRCODE='P0422';END IF;
 INSERT INTO public.poc_schedule_reviews(id,actor,item_id,revision,local_value,remote,provider,source_name) VALUES(qid,who,rid,rev,i.value,remote_value,s.provider,s.name);
 RETURN public.poc_schedule_review_read(who,qid);
END $$;
-- begin protected choices
CREATE OR REPLACE FUNCTION public.poc_schedule_review_choose(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q public.poc_schedule_reviews%ROWTYPE;i public.poc_schedule_items%ROWTYPE;prior public.poc_schedule_receipts%ROWTYPE;mid uuid=(c->>'mutationId')::uuid;fingerprint text=encode(sha256(convert_to(c::text,'UTF8')),'hex');receipt jsonb;command jsonb;chosen jsonb;rev integer;final_value jsonb;
BEGIN
 IF jsonb_typeof(c) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(c))<>4 OR NOT c ?& ARRAY['reviewId','mutationId','expectedRevision','choice'] OR jsonb_typeof(c->'choice')<>'string' OR c->>'choice' NOT IN ('local','remote','remoteTime','remoteLocation','remoteTimeLocation','remoteStatus') OR jsonb_typeof(c->'mutationId')<>'string' OR jsonb_typeof(c->'reviewId')<>'string' OR jsonb_typeof(c->'expectedRevision')<>'number' THEN RAISE EXCEPTION 'Invalid review choice' USING ERRCODE='P0422';END IF;
 SELECT * INTO q FROM public.poc_schedule_reviews WHERE id=(c->>'reviewId')::uuid AND actor=who;
 IF NOT FOUND THEN RAISE EXCEPTION 'Review missing' USING ERRCODE='P0404';END IF;
 i=public.poc_schedule_review_access(who,q.item_id);
 IF NOT public.poc_schedule_allowed(who,q.local_value,i.owner,true) THEN RAISE EXCEPTION 'Snapshot scope revoked' USING ERRCODE='P0403';END IF;
 SELECT * INTO prior FROM public.poc_schedule_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN IF prior.fingerprint<>fingerprint THEN RAISE EXCEPTION 'Review command reused' USING ERRCODE='P0470';END IF;RETURN prior.receipt;END IF;
 SELECT revision INTO rev FROM public.poc_schedule_state WHERE id;
 IF jsonb_typeof(c->'expectedRevision')<>'number' OR (c->>'expectedRevision')::integer<>q.revision OR rev<>q.revision THEN RAISE EXCEPTION 'Review is stale' USING ERRCODE='P0412';END IF;
 IF q.expires_at<clock_timestamp() OR i.deleted OR i.value<>q.local_value THEN RAISE EXCEPTION 'Review expired or changed' USING ERRCODE='P0470';END IF;
 chosen=CASE c->>'choice' WHEN 'remote' THEN q.remote->'value' ELSE q.local_value END;
 IF c->>'choice' IN ('remoteTime','remoteLocation','remoteTimeLocation') THEN
  IF i.value->>'kind'<>'event' OR i.value->>'status'<>'open' OR q.remote->'value'->>'status'<>'open' THEN
   RAISE EXCEPTION 'Time and place require an active event' USING ERRCODE='P0422';END IF;
  IF c->>'choice' IN ('remoteTime','remoteTimeLocation') THEN
   chosen=chosen||(SELECT jsonb_object_agg(key,value) FROM jsonb_each(q.remote->'value')
    WHERE key IN ('startDate','endDate','startTime','endTime','allDay','timeZone','disambiguation'));
  END IF;
  IF c->>'choice' IN ('remoteLocation','remoteTimeLocation') THEN
   chosen=jsonb_set(chosen,'{location}',q.remote->'value'->'location');
  END IF;
 ELSIF c->>'choice'='remoteStatus' THEN
  IF i.value->>'kind' NOT IN ('task','followup') OR i.value->>'status'='cancelled' OR q.remote->'value'->>'status'='cancelled' THEN
   RAISE EXCEPTION 'Completion requires a task' USING ERRCODE='P0422';END IF;
  chosen=jsonb_set(chosen,'{status}',q.remote->'value'->'status');
 END IF;
 IF i.value->>'kind'='followup' AND (i.value->>'endTime'<>'' OR chosen->>'endTime'<>'')
  AND EXISTS(SELECT 1 FROM unnest(ARRAY['startDate','endDate','startTime','endTime','timeZone','disambiguation']) AS f(k)
    WHERE i.value->f.k IS DISTINCT FROM chosen->f.k) THEN
  RAISE EXCEPTION 'Follow-up time requires internal decision' USING ERRCODE='P0470';END IF;
 IF i.value->>'kind'='deadline' AND (i.value->'startDate' IS DISTINCT FROM chosen->'startDate'
  OR i.value->'endDate' IS DISTINCT FROM chosen->'endDate' OR i.value->'status' IS DISTINCT FROM chosen->'status'
  OR i.value->'endTime' IS DISTINCT FROM chosen->'endTime' OR i.value->'timeZone' IS DISTINCT FROM chosen->'timeZone'
  OR i.value->'disambiguation' IS DISTINCT FROM chosen->'disambiguation') THEN
  RAISE EXCEPTION 'Deadline requires internal decision' USING ERRCODE='P0470';END IF;
 -- The decision only changes local state. The next explicit send remains conditional on the reviewed external version.
 UPDATE public.poc_schedule_items SET sync_state='pending',remote_id=q.remote->>'remoteId',etag=q.remote->>'etag',claim_token=NULL,claim_actor=NULL WHERE id=i.id;
 command=jsonb_build_object('action','save','id',i.id,'sourceId',i.source_id,'expectedRevision',rev,'mutationId',mid,'value',chosen);
 receipt=public.poc_schedule_change(who,command);
 UPDATE public.poc_schedule_items SET sync_state=CASE c->>'choice' WHEN 'remote' THEN 'synced' ELSE 'pending' END WHERE id=i.id RETURNING to_jsonb(poc_schedule_items)-'claim_token' INTO final_value;
 UPDATE public.poc_schedule_receipts r SET fingerprint=encode(sha256(convert_to(c::text,'UTF8')),'hex') WHERE r.actor=who AND r.mutation_id=mid;
 UPDATE public.poc_schedule_history SET action='provider-choice',before_value=to_jsonb(i)-'claim_token',after_value=final_value||jsonb_build_object('reviewId',q.id,'choice',c->>'choice','providerObservedAt',q.created_at) WHERE revision=(receipt->>'revision')::integer;
 RETURN receipt;
END $$;
COMMENT ON FUNCTION public.poc_schedule_review_choose(text,jsonb) IS 'AP17 followup-time-v1';
-- end protected choices
REVOKE ALL ON FUNCTION public.poc_schedule_review_access(text,uuid),public.poc_schedule_review_read(text,uuid),public.poc_schedule_review_store(text,uuid,integer,uuid,jsonb),public.poc_schedule_review_choose(text,jsonb) FROM PUBLIC;

-- begin time blocks
ALTER TABLE public.poc_schedule_items ADD COLUMN IF NOT EXISTS time_block_for uuid REFERENCES public.poc_schedule_items(id);
CREATE INDEX IF NOT EXISTS poc_schedule_blocks ON public.poc_schedule_items(time_block_for) WHERE time_block_for IS NOT NULL;
-- Only the restricted block operation may temporarily detach the relation.
-- Regular save/remove, provider choices and publication must not bypass confirmation.
CREATE OR REPLACE FUNCTION public.poc_schedule_guard_block() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF old.time_block_for IS NOT NULL THEN RAISE EXCEPTION 'Confirm block change' USING ERRCODE='P0470'; END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS poc_schedule_guard_block ON public.poc_schedule_items;
CREATE TRIGGER poc_schedule_guard_block BEFORE UPDATE OF value,exceptions,deleted ON public.poc_schedule_items
FOR EACH ROW EXECUTE FUNCTION public.poc_schedule_guard_block();

CREATE OR REPLACE FUNCTION public.poc_schedule_block_change(who text,c jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';
 fingerprint text=encode(sha256(convert_to(c::text,'UTF8')),'hex');
 prior public.poc_schedule_receipts%ROWTYPE; old public.poc_schedule_items%ROWTYPE;
 parent public.poc_schedule_items%ROWTYPE; src public.poc_schedule_sources%ROWTYPE;
 rev int;pid uuid;sid uuid;v jsonb;command jsonb;receipt jsonb;previous jsonb;result jsonb;
BEGIN
 IF c->'confirmed' IS DISTINCT FROM 'true'::jsonb OR rid IS NULL OR mid IS NULL OR act IS NULL
  OR act NOT IN ('reserveTime','moveTime','releaseTime') THEN
  RAISE EXCEPTION 'Confirm time block' USING ERRCODE='P0422';END IF;
 PERFORM 1 FROM public.poc_identity_users WHERE id=who FOR SHARE;
 PERFORM 1 FROM public.poc_schedule_grants WHERE actor=who AND can_view AND can_write FOR SHARE;
 IF NOT FOUND OR NOT public.poc_identity_schedule_can(who,'event',true) THEN
  RAISE EXCEPTION 'Calendar denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_schedule_state WHERE id FOR UPDATE;
 SELECT * INTO old FROM public.poc_schedule_items WHERE id=rid FOR UPDATE;
 IF old.id IS NOT NULL AND NOT public.poc_schedule_allowed(who,old.value,old.owner,true) THEN
  RAISE EXCEPTION 'Block unavailable' USING ERRCODE='P0404';END IF;
 sid=CASE WHEN act='reserveTime' THEN (c->>'sourceId')::uuid ELSE old.source_id END;
 SELECT * INTO src FROM public.poc_schedule_sources WHERE id=sid FOR SHARE;
 IF NOT FOUND OR src.kind<>'event' OR NOT src.writable OR src.visibility='private' AND src.owner<>who THEN
  RAISE EXCEPTION 'Calendar unavailable' USING ERRCODE='P0404';END IF;
 SELECT * INTO prior FROM public.poc_schedule_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN
  IF prior.fingerprint<>fingerprint THEN RAISE EXCEPTION 'Mutation reused' USING ERRCODE='P0470';END IF;
  RETURN prior.receipt;
 END IF;
 IF (c->>'expectedRevision')::int IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Stale block' USING ERRCODE='P0412';END IF;
 IF act='reserveTime' THEN
  IF old.id IS NOT NULL THEN RAISE EXCEPTION 'Existing block' USING ERRCODE='P0470';END IF;
  pid=(c->>'parentId')::uuid;
  SELECT i.* INTO parent FROM public.poc_schedule_items i JOIN public.poc_schedule_sources s ON s.id=i.source_id
   WHERE i.id=pid AND NOT i.deleted AND i.value->>'kind' IN ('task','deadline','followup')
    AND i.value->>'status'='open' AND i.value->'recurrence'='null'::jsonb
    AND (s.visibility='public' OR s.owner=who) AND public.poc_schedule_allowed(who,i.value,i.owner,true)
   FOR SHARE OF i,s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parent unavailable' USING ERRCODE='P0404';END IF;
  v=jsonb_build_object('kind','event','title','Bearbeitungszeit','description','','location','','url','','color','',
    'caseId',parent.value->>'caseId','visibility',CASE WHEN EXISTS(
     SELECT FROM public.poc_schedule_sources WHERE id=parent.source_id AND visibility='private') THEN 'private' ELSE parent.value->>'visibility' END,'status','open','priority','normal',
    'allDay',false,'recurrence',NULL,'reminderMinutes',NULL,'reminderTime','','attachments','[]'::jsonb);
 ELSE
  IF old.time_block_for IS NULL OR old.deleted THEN RAISE EXCEPTION 'No active block' USING ERRCODE='P0470';END IF;
  pid=old.time_block_for;v=old.value;previous=to_jsonb(old)-'claim_token';
  UPDATE public.poc_schedule_items SET time_block_for=NULL WHERE id=rid;
 END IF;
 command=jsonb_build_object('id',rid,'expectedRevision',rev,'mutationId',mid);
 IF act='releaseTime' THEN command=command||jsonb_build_object('action','remove');
 ELSE
  IF jsonb_typeof(c->'slot') IS DISTINCT FROM 'object' OR NOT c->'slot' ?& ARRAY['startDate','startTime','endDate','endTime','timeZone','disambiguation']
    OR (SELECT count(*) FROM jsonb_object_keys(c->'slot'))<>6 THEN RAISE EXCEPTION 'Slot required' USING ERRCODE='P0422';END IF;
  v=v||(c->'slot');
  IF v->>'startTime'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' OR v->>'endTime'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$'
   OR v->>'timeZone'='' OR ((v->>'endDate')::date+(v->>'endTime')::time)-((v->>'startDate')::date+(v->>'startTime')::time)
    NOT BETWEEN interval '1 minute' AND interval '24 hours' THEN RAISE EXCEPTION 'Invalid slot' USING ERRCODE='P0422';END IF;
  command=command||jsonb_build_object('action','save','sourceId',sid,'value',v);
 END IF;
 receipt=public.poc_schedule_change(who,command);
 UPDATE public.poc_schedule_items SET time_block_for=pid WHERE id=rid RETURNING to_jsonb(poc_schedule_items)-'claim_token' INTO result;
 UPDATE public.poc_schedule_receipts r SET fingerprint=encode(sha256(convert_to(c::text,'UTF8')),'hex') WHERE r.actor=who AND r.mutation_id=mid;
 UPDATE public.poc_schedule_history SET action=act,before_value=previous,after_value=result WHERE revision=(receipt->>'revision')::int;
 RETURN receipt;
END $$;
REVOKE ALL ON FUNCTION public.poc_schedule_guard_block(),public.poc_schedule_block_change(text,jsonb) FROM PUBLIC;
-- end time blocks
