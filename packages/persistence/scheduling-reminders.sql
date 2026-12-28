CREATE TABLE public.poc_schedule_deliveries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor text NOT NULL,route text NOT NULL CHECK(route~'^[a-f0-9]{64}$'),item_id uuid NOT NULL REFERENCES public.poc_schedule_items(id),day date NOT NULL,remind_at timestamptz NOT NULL,
 fingerprint text NOT NULL CHECK(fingerprint~'^[a-f0-9]{64}$'),state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','accepted','cancelled')),token uuid,lease_until timestamptz,attempts integer NOT NULL DEFAULT 0,next_attempt timestamptz NOT NULL DEFAULT clock_timestamp(),accepted_at timestamptz,
 UNIQUE(actor,route,item_id,day,remind_at)
);
CREATE TABLE public.poc_schedule_delivery_scans(actor text NOT NULL,route text NOT NULL,at timestamptz NOT NULL,PRIMARY KEY(actor,route));
REVOKE ALL ON public.poc_schedule_deliveries,public.poc_schedule_delivery_scans FROM PUBLIC;
CREATE FUNCTION public.poc_schedule_delivery_visible(who text,item uuid,occurrence_day date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_schedule_items i JOIN public.poc_schedule_sources s ON s.id=i.source_id JOIN public.poc_schedule_grants g ON g.actor=who AND g.can_view
 WHERE i.id=item AND NOT i.deleted AND s.enabled AND (s.visibility='public' OR s.owner=who) AND public.poc_identity_schedule_can(who,'source-'||s.kind,false) AND public.poc_schedule_allowed(who,i.value,i.owner,false)
 AND NOT EXISTS(SELECT 1 FROM public.poc_schedule_preferences p WHERE p.actor=who AND p.source_id=s.id AND NOT p.enabled)
 AND NOT EXISTS(SELECT 1 FROM public.poc_schedule_reminders a WHERE a.actor=who AND a.item_id=i.id AND a.day=occurrence_day));
$$;
-- begin warning delivery upgrade
CREATE OR REPLACE FUNCTION public.poc_schedule_warning_recipient(who text,item uuid,occurrence_day date,due_at timestamptz)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r text;v jsonb;w jsonb;
BEGIN
 SELECT coalesce(exceptions->occurrence_day::text,value) INTO v FROM public.poc_schedule_items WHERE id=item;
 w=v->'warnings';
 IF w->>'recipients' IS DISTINCT FROM 'assigned' THEN RETURN true;END IF;
 r=public.poc_schedule_warning_role(who,item);
 IF r='responsible' THEN RETURN true;END IF;
 IF r IS DISTINCT FROM 'deputy' THEN RETURN false;END IF;
 IF NOT w ? 'substituteFrom' THEN RETURN true;END IF;
 RETURN (due_at AT TIME ZONE (v->>'timeZone'))::date BETWEEN (w->>'substituteFrom')::date AND (w->>'substituteThrough')::date
    AND (statement_timestamp() AT TIME ZONE (v->>'timeZone'))::date BETWEEN (w->>'substituteFrom')::date AND (w->>'substituteThrough')::date;
END $$;
REVOKE ALL ON FUNCTION public.poc_schedule_warning_recipient(text,uuid,date,timestamptz) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.poc_schedule_delivery_stage(who text,delivery_route text,item uuid,occurrence_day date,due_at timestamptz,expected jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actual jsonb;
BEGIN
 IF who IS NULL OR delivery_route!~'^[a-f0-9]{64}$' OR item IS NULL OR occurrence_day IS NULL OR due_at IS NULL OR due_at>clock_timestamp()+interval '5 seconds' THEN RAISE EXCEPTION 'Invalid reminder' USING ERRCODE='P0422';END IF;
 IF NOT public.poc_schedule_delivery_visible(who,item,occurrence_day)
 OR public.poc_schedule_warning_recipient(who,item,occurrence_day,due_at) IS NOT TRUE OR EXISTS(
  SELECT FROM public.poc_schedule_warning_acks a WHERE a.actor=who AND a.item_id=item AND a.day=occurrence_day AND a.remind_at=due_at
 ) THEN RETURN;END IF;
 SELECT jsonb_build_object('value',value,'exceptions',exceptions) INTO actual FROM public.poc_schedule_items WHERE id=item FOR SHARE;
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Reminder changed' USING ERRCODE='P0412';END IF;
 INSERT INTO public.poc_schedule_deliveries(actor,route,item_id,day,remind_at,fingerprint) VALUES(who,delivery_route,item,occurrence_day,due_at,encode(sha256(convert_to(actual::text,'UTF8')),'hex'))
 ON CONFLICT(actor,route,item_id,day,remind_at) DO UPDATE SET fingerprint=excluded.fingerprint,state='pending'
 WHERE poc_schedule_deliveries.state IN ('pending','cancelled');
END $$;
CREATE OR REPLACE FUNCTION public.poc_schedule_delivery_pending(who text,delivery_route text) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT id FROM public.poc_schedule_deliveries WHERE actor=who AND route=delivery_route AND next_attempt<=clock_timestamp() AND (state='pending' OR state='sending' AND lease_until<clock_timestamp()) ORDER BY remind_at,id LIMIT 100;
$$;
CREATE OR REPLACE FUNCTION public.poc_schedule_delivery_backlog(who text,delivery_route text) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT count(*)::integer FROM public.poc_schedule_deliveries WHERE actor=who AND route=delivery_route AND state IN ('pending','sending');
$$;
CREATE OR REPLACE FUNCTION public.poc_schedule_delivery_claim(delivery uuid,claim uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d public.poc_schedule_deliveries%ROWTYPE;actual jsonb;
BEGIN
 IF claim IS NULL THEN RAISE EXCEPTION 'Invalid reminder claim' USING ERRCODE='P0422';END IF;
 SELECT * INTO d FROM public.poc_schedule_deliveries WHERE id=delivery AND next_attempt<=clock_timestamp() AND (state='pending' OR state='sending' AND lease_until<clock_timestamp()) FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT jsonb_build_object('value',value,'exceptions',exceptions) INTO actual FROM public.poc_schedule_items WHERE id=d.item_id;
 IF NOT public.poc_schedule_delivery_visible(d.actor,d.item_id,d.day)
 OR public.poc_schedule_warning_recipient(d.actor,d.item_id,d.day,d.remind_at) IS NOT TRUE OR EXISTS(
  SELECT FROM public.poc_schedule_warning_acks a WHERE a.actor=d.actor AND a.item_id=d.item_id AND a.day=d.day AND a.remind_at=d.remind_at
 ) OR encode(sha256(convert_to(actual::text,'UTF8')),'hex') IS DISTINCT FROM d.fingerprint THEN UPDATE public.poc_schedule_deliveries SET state='cancelled',token=NULL,lease_until=NULL WHERE id=delivery;RETURN NULL;END IF;
 UPDATE public.poc_schedule_deliveries SET state='sending',token=claim,lease_until=clock_timestamp()+interval '2 minutes',attempts=least(attempts+1,1000000) WHERE id=delivery;
 RETURN jsonb_build_object('id',d.id,'actor',d.actor,'route',d.route,'itemId',d.item_id,'day',d.day::text,'remindAt',to_char(d.remind_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  || CASE WHEN coalesce(actual->'exceptions'->(d.day::text),actual->'value')->'warnings'->'critical'='true'::jsonb
    THEN '{"critical":true}'::jsonb ELSE '{}'::jsonb END;
END $$;
COMMENT ON FUNCTION public.poc_schedule_delivery_claim(uuid,uuid) IS 'deadline-warning-recipient-v2';
-- end warning delivery upgrade
CREATE FUNCTION public.poc_schedule_delivery_finish(delivery uuid,claim uuid,accepted boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF accepted IS NULL THEN RAISE EXCEPTION 'Invalid reminder receipt' USING ERRCODE='P0422';END IF;
 UPDATE public.poc_schedule_deliveries SET state=CASE WHEN accepted THEN 'accepted' ELSE 'pending' END,accepted_at=CASE WHEN accepted THEN clock_timestamp() END,token=NULL,lease_until=NULL,next_attempt=clock_timestamp()+make_interval(secs=>least(3600,30*power(2,least(attempts,7)))::integer)
 WHERE id=delivery AND token=claim AND state='sending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Reminder lease lost' USING ERRCODE='P0470';END IF;
END $$;
CREATE FUNCTION public.poc_schedule_delivery_checkpoint(who text,delivery_route text,checked_at timestamptz) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE previous timestamptz;
BEGIN
 IF delivery_route!~'^[a-f0-9]{64}$' OR checked_at IS NULL OR checked_at>clock_timestamp()+interval '5 seconds' OR NOT EXISTS(SELECT 1 FROM public.poc_schedule_grants WHERE actor=who AND can_view) THEN RAISE EXCEPTION 'Reminder scan denied' USING ERRCODE='P0403';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('schedule-reminders:'||who||':'||delivery_route,0));
 SELECT at INTO previous FROM public.poc_schedule_delivery_scans WHERE actor=who AND route=delivery_route;
 IF checked_at<previous THEN RAISE EXCEPTION 'Reminder clock moved backwards' USING ERRCODE='P0412';END IF;
 INSERT INTO public.poc_schedule_delivery_scans VALUES(who,delivery_route,checked_at) ON CONFLICT(actor,route) DO UPDATE SET at=excluded.at;RETURN previous;
END $$;
REVOKE ALL ON FUNCTION public.poc_schedule_delivery_backlog(text,text),public.poc_schedule_delivery_visible(text,uuid,date),public.poc_schedule_delivery_stage(text,text,uuid,date,timestamptz,jsonb),public.poc_schedule_delivery_pending(text,text),public.poc_schedule_delivery_claim(uuid,uuid),public.poc_schedule_delivery_finish(uuid,uuid,boolean),public.poc_schedule_delivery_checkpoint(text,text,timestamptz) FROM PUBLIC;
