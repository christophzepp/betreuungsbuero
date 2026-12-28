-- Additive, no rewrite of existing reminders, dates or provider assignments.
ALTER TABLE public.poc_schedule_items ADD COLUMN office_deadline boolean NOT NULL DEFAULT false;
CREATE TABLE public.poc_schedule_warning_acks(
 item_id uuid NOT NULL REFERENCES public.poc_schedule_items(id) ON DELETE CASCADE,
 day date NOT NULL, remind_at timestamptz NOT NULL, actor text NOT NULL,
 PRIMARY KEY(item_id,day,remind_at,actor)
);
REVOKE ALL ON public.poc_schedule_warning_acks FROM PUBLIC;

ALTER FUNCTION public.poc_schedule_validate(jsonb) RENAME TO poc_schedule_validate_before_warnings;
-- begin regional warning upgrade
CREATE OR REPLACE FUNCTION public.poc_schedule_validate(v jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE w jsonb=v->'warnings';wall timestamp;instant timestamptz;zone text=v->>'timeZone';
BEGIN
 PERFORM public.poc_schedule_validate_before_warnings(v-'warnings');
 IF v->>'kind'<>'event' AND (v->>'startTime'<>'' OR v->>'endTime'<>'' AND (
    v->>'kind' NOT IN ('deadline','followup') OR v->>'endDate'='' OR v->>'timeZone'=''
    OR v->>'endTime'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$')) THEN
  RAISE EXCEPTION 'Invalid deadline time' USING ERRCODE='P0422';
 END IF;
 IF v->>'kind'='followup' AND v->>'endTime'<>'' THEN
  IF v->>'disambiguation'<>'reject' OR v->'recurrence'<>'null'::jsonb OR zone!~'^[A-Za-z][A-Za-z0-9_+/-]*$'
     OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=zone) THEN
   RAISE EXCEPTION 'Invalid follow-up zone or recurrence' USING ERRCODE='P0422';END IF;
  wall=(v->>'endDate')::date+(v->>'endTime')::time;
  instant=wall AT TIME ZONE zone;
  -- Round trip and probe neighbouring UTC offsets on both sides of a transition.
  IF instant AT TIME ZONE zone<>wall OR EXISTS(
    SELECT 1 FROM (VALUES (instant-interval '24 hours'),(instant+interval '24 hours')) x(t)
    CROSS JOIN LATERAL (SELECT t+(wall-(t AT TIME ZONE zone)) AS candidate) y
    WHERE candidate<>instant AND candidate AT TIME ZONE zone=wall
  ) THEN RAISE EXCEPTION 'Ambiguous or missing follow-up time' USING ERRCODE='P0422';END IF;
 END IF;
 IF w IS NULL THEN RETURN;END IF;
 IF v->>'kind'<>'deadline' OR v->>'endDate'='' OR v->>'timeZone'='' OR v->'reminderMinutes'<>'null'::jsonb
 OR jsonb_typeof(w)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(w-ARRAY['region','recipients','substituteFrom','substituteThrough']))<>5
 OR w ? 'region' AND coalesce(w->>'region','') NOT IN ('DE','BW','BY','BE','BB','HB','HH','HE','MV','NI','NW','RP','SL','SN','ST','SH','TH')
 OR w ? 'recipients' AND coalesce(w->>'recipients','')<>'assigned'
 OR w ?| ARRAY['substituteFrom','substituteThrough'] AND (
   NOT w ? 'recipients' OR coalesce(w->>'substituteFrom','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   OR coalesce(w->>'substituteThrough','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   OR (w->>'substituteFrom')::date > (w->>'substituteThrough')::date)
 OR NOT w ?& ARRAY['days','time','workingDays','holidays','critical']
 OR jsonb_typeof(w->'critical')<>'boolean' OR jsonb_typeof(w->'time')<>'string' OR w->>'time'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$'
 OR jsonb_typeof(w->'days')<>'array' OR jsonb_array_length(w->'days') NOT BETWEEN 1 AND 12
 OR jsonb_typeof(w->'workingDays')<>'array' OR jsonb_array_length(w->'workingDays') NOT BETWEEN 1 AND 7
 OR jsonb_typeof(w->'holidays')<>'array' OR jsonb_array_length(w->'holidays')>366
 OR EXISTS(SELECT FROM jsonb_array_elements(w->'days') AS d WHERE d::text!~'^[0-9]{1,3}$' OR d::text::integer>365)
 OR EXISTS(SELECT FROM jsonb_array_elements(w->'workingDays') AS d WHERE d::text!~'^[1-7]$')
 OR EXISTS(SELECT FROM jsonb_array_elements_text(w->'holidays') AS d WHERE d IS NULL OR d!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR to_char(d::date,'YYYY-MM-DD')<>d)
 OR EXISTS(SELECT FROM jsonb_array_elements(w->'days') AS d GROUP BY d HAVING count(*)>1)
 OR EXISTS(SELECT FROM jsonb_array_elements(w->'workingDays') AS d GROUP BY d HAVING count(*)>1)
 OR EXISTS(SELECT FROM jsonb_array_elements(w->'holidays') AS d GROUP BY d HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Invalid deadline warnings' USING ERRCODE='P0422';END IF;
END $$;

COMMENT ON FUNCTION public.poc_schedule_validate(jsonb) IS 'AP17 followup-time-v1';

-- Returns only the caller's role. Assignment never grants access and is re-read
-- at claim time. Existing warning plans without a recipient rule keep their scope.
CREATE OR REPLACE FUNCTION public.poc_schedule_warning_role(who text,rid uuid)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i public.poc_schedule_items; responsible text; deputy text; cid uuid;
BEGIN
 SELECT * INTO i FROM public.poc_schedule_items WHERE id=rid AND NOT deleted AND value->>'kind'='deadline';
 IF NOT FOUND OR NOT public.poc_schedule_allowed(who,i.value,i.owner,false)
  OR NOT EXISTS(SELECT FROM public.poc_schedule_grants WHERE actor=who AND can_view)
  OR NOT EXISTS(SELECT FROM public.poc_schedule_sources s WHERE s.id=i.source_id AND s.enabled
    AND (s.visibility='public' OR s.owner=who) AND public.poc_identity_schedule_can(who,'source-task',false)
    AND NOT EXISTS(SELECT FROM public.poc_schedule_preferences p WHERE p.actor=who AND p.source_id=s.id AND NOT p.enabled))
 THEN RETURN NULL;END IF;
 cid=nullif(i.value->>'caseId','')::uuid;
 IF cid IS NOT NULL AND i.value->>'visibility'='public' THEN
  SELECT coalesce(carer_id,owner_id),substitute_id INTO responsible,deputy
  FROM public.poc_case_assignments WHERE case_id=cid;
 END IF;
 IF who=coalesce(responsible,i.owner) THEN RETURN 'responsible';END IF;
 IF who=deputy AND public.poc_identity_can(who,'login') THEN RETURN 'deputy';END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.poc_schedule_warning_role(text,uuid) FROM PUBLIC;
-- end regional warning upgrade

CREATE FUNCTION public.poc_schedule_keep_deadline_scope() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF old.exceptions<>'{}' AND (old.value->>'kind' IS DISTINCT FROM new.value->>'kind'
   OR old.value->>'timeZone' IS DISTINCT FROM new.value->>'timeZone'
   OR old.value->>'allDay' IS DISTINCT FROM new.value->>'allDay'
   OR old.value->>'startTime' IS DISTINCT FROM new.value->>'startTime'
   OR old.value->>'endTime' IS DISTINCT FROM new.value->>'endTime'
   OR old.value->>'endDate' IS DISTINCT FROM new.value->>'endDate') THEN
   RAISE EXCEPTION 'Review existing exceptions' USING ERRCODE='P0470';
 END IF;
 IF new.value->>'kind'<>'deadline' THEN new.office_deadline=false;END IF;
 IF old.value IS DISTINCT FROM new.value OR old.deleted IS DISTINCT FROM new.deleted THEN
   DELETE FROM public.poc_schedule_warning_acks WHERE item_id=new.id;
 ELSIF old.exceptions IS DISTINCT FROM new.exceptions THEN
   DELETE FROM public.poc_schedule_warning_acks WHERE item_id=new.id AND
    old.exceptions->(day::text) IS DISTINCT FROM new.exceptions->(day::text);
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER poc_schedule_deadline_scope BEFORE UPDATE OF value,exceptions,deleted ON public.poc_schedule_items
FOR EACH ROW EXECUTE FUNCTION public.poc_schedule_keep_deadline_scope();

-- Internal flags and individual acknowledgments must never enqueue provider mutations.
CREATE FUNCTION public.poc_schedule_deadline_change(who text,c jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i public.poc_schedule_items%ROWTYPE;src public.poc_schedule_sources%ROWTYPE;
 rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';
 fingerprint text=encode(sha256(convert_to(c::text,'UTF8')),'hex');prior public.poc_schedule_receipts%ROWTYPE;
 rev int;receipt jsonb;previous jsonb;current_state jsonb;allowed boolean;occ text=c->>'day';instant timestamptz;
BEGIN
 PERFORM 1 FROM public.poc_identity_users WHERE id=who FOR SHARE;
 PERFORM 1 FROM public.poc_schedule_grants WHERE actor=who AND can_view AND can_write FOR SHARE;
 IF NOT FOUND OR NOT public.poc_identity_schedule_can(who,'deadline',true) THEN
  RAISE EXCEPTION 'Deadline denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_schedule_state WHERE id FOR UPDATE;
 SELECT * INTO i FROM public.poc_schedule_items WHERE id=rid FOR UPDATE;
 IF NOT FOUND OR i.deleted OR i.value->>'kind'<>'deadline' OR NOT public.poc_schedule_allowed(who,i.value,i.owner,true)
 THEN RAISE EXCEPTION 'Deadline unavailable' USING ERRCODE='P0404';END IF;
 SELECT * INTO src FROM public.poc_schedule_sources WHERE id=i.source_id FOR SHARE;
 IF NOT FOUND OR src.visibility='private' AND src.owner<>who OR NOT public.poc_identity_schedule_can(who,'source-task',false)
 THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='P0404';END IF;
 IF i.value->>'caseId'<>'' THEN
  SELECT can_write INTO allowed FROM public.poc_lock_grant(who,(i.value->>'caseId')::uuid);
  IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Case denied' USING ERRCODE='P0403';END IF;
 END IF;
 SELECT * INTO prior FROM public.poc_schedule_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN
  IF prior.fingerprint<>fingerprint THEN RAISE EXCEPTION 'Mutation reused' USING ERRCODE='P0470';END IF;
  RETURN prior.receipt;
 END IF;
 IF (c->>'expectedRevision')::int IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Stale deadline' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409';END IF;
 previous=to_jsonb(i)-'claim_token';current_state=previous;
 IF act='officeDeadline' AND jsonb_typeof(c->'enabled')='boolean' THEN
  UPDATE public.poc_schedule_items SET office_deadline=(c->>'enabled')::boolean WHERE id=rid
  RETURNING to_jsonb(poc_schedule_items)-'claim_token' INTO current_state;
 ELSIF act='ackWarning' AND occ~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND c->>'at'~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' THEN
  IF NOT coalesce((coalesce(i.exceptions->occ,i.value)) ? 'warnings',false)
   OR coalesce(i.exceptions->occ,i.value)->>'status'<>'open' THEN RAISE EXCEPTION 'Missing warnings' USING ERRCODE='P0422';END IF;
  instant=(c->>'at')::timestamptz;
  INSERT INTO public.poc_schedule_warning_acks VALUES(rid,occ::date,instant,who) ON CONFLICT DO NOTHING;
  current_state=previous||jsonb_build_object('reminderDay',occ,'warningAt',c->>'at');
 ELSE RAISE EXCEPTION 'Invalid deadline operation' USING ERRCODE='P0422';END IF;
 UPDATE public.poc_schedule_state SET revision=rev+1 WHERE id;
 receipt=jsonb_build_object('mutationId',mid,'id',rid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 INSERT INTO public.poc_schedule_receipts VALUES(who,mid,fingerprint,receipt);
 INSERT INTO public.poc_schedule_history(revision,actor,mutation_id,action,id,before_value,after_value)
 VALUES(rev+1,who,mid,act,rid,previous,current_state);
 INSERT INTO public.poc_schedule_outbox(revision,id) VALUES(rev+1,rid);
 RETURN receipt;
END $$;
REVOKE ALL ON FUNCTION public.poc_schedule_validate(jsonb),public.poc_schedule_validate_before_warnings(jsonb),
 public.poc_schedule_keep_deadline_scope(),public.poc_schedule_deadline_change(text,jsonb) FROM PUBLIC;
