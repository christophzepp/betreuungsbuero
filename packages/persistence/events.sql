-- Counter row serializes event creation until commit; sequence allocation alone could skip late commits.
BEGIN;
CREATE TABLE poc_event_clock(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),cursor bigint NOT NULL DEFAULT 0 CHECK(cursor>=0),floor bigint NOT NULL DEFAULT 0 CHECK(floor>=0 AND floor<=cursor));
INSERT INTO poc_event_clock DEFAULT VALUES;
CREATE TABLE poc_events(cursor bigint PRIMARY KEY,case_id uuid NOT NULL REFERENCES poc_cases(id),event_type text NOT NULL,revision integer NOT NULL);
CREATE INDEX poc_events_case ON poc_events(case_id,cursor);
CREATE FUNCTION public.poc_publish_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c bigint;
BEGIN
 UPDATE public.poc_event_clock SET cursor=cursor+1 RETURNING cursor INTO c;
 INSERT INTO public.poc_events VALUES(c,(NEW.payload->>'caseId')::uuid,NEW.event_type,(NEW.payload->>'revision')::integer);
 RETURN NEW;
END $$;
CREATE TRIGGER publish_event AFTER INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION public.poc_publish_event();
CREATE FUNCTION public.poc_read_events(a text,c uuid,after_cursor bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE top bigint; low bigint; items jsonb; next_cursor bigint;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.poc_access WHERE actor=a AND case_id=c FOR SHARE) THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE='P0404';END IF;
 SELECT cursor,floor INTO top,low FROM public.poc_event_clock;
 IF after_cursor<low OR after_cursor>top THEN RETURN jsonb_build_object('schemaVersion',1,'cursor',top::text,'reset',true,'events','[]'::jsonb);END IF;
 SELECT jsonb_agg(jsonb_build_object('cursor',e.cursor::text,'type',e.event_type,'revision',e.revision) ORDER BY e.cursor),max(e.cursor) INTO items,next_cursor
 FROM (SELECT * FROM public.poc_events WHERE case_id=c AND cursor>after_cursor AND cursor<=top ORDER BY cursor LIMIT 100) e;
 RETURN jsonb_build_object('schemaVersion',1,'cursor',coalesce(next_cursor,top)::text,'reset',false,'events',coalesce(items,'[]'::jsonb));
END $$;
REVOKE ALL ON poc_event_clock,poc_events FROM PUBLIC;
REVOKE ALL ON FUNCTION poc_publish_event(),poc_read_events(text,uuid,bigint) FROM PUBLIC;
INSERT INTO poc_events(cursor,case_id,event_type,revision)
 SELECT row_number() OVER(ORDER BY r.created_at,o.actor,o.mutation_id),(o.payload->>'caseId')::uuid,o.event_type,(o.payload->>'revision')::integer
 FROM poc_outbox o JOIN poc_receipts r USING(actor,mutation_id);
UPDATE poc_event_clock SET cursor=coalesce((SELECT max(cursor) FROM poc_events),0);
COMMIT;
