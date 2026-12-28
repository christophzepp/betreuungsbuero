-- AP-11 additive isolated-schema upgrade. All effects and history are retained.
BEGIN;
CREATE TABLE poc_job_control(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),paused boolean NOT NULL DEFAULT false,
 max_running integer NOT NULL DEFAULT 2 CHECK(max_running BETWEEN 1 AND 16),max_heavy integer NOT NULL DEFAULT 1 CHECK(max_heavy BETWEEN 1 AND 8),max_queued integer NOT NULL DEFAULT 100 CHECK(max_queued BETWEEN 1 AND 10000));
INSERT INTO poc_job_control DEFAULT VALUES;
CREATE TABLE poc_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text NOT NULL CHECK(kind IN ('pdf','ocr','import','folder','provider')),
 service text NOT NULL CHECK(service ~ '^[a-z][a-z0-9_-]{0,63}$'),effect_key text NOT NULL UNIQUE CHECK(length(effect_key) BETWEEN 1 AND 160),payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=65536),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','succeeded','failed','unknown')),attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 available_at timestamptz NOT NULL DEFAULT clock_timestamp(),lease_token uuid,lease_until timestamptz,dispatched boolean NOT NULL DEFAULT false,result text,failure text,
 CHECK((state='running')=(lease_token IS NOT NULL AND lease_until IS NOT NULL)));
CREATE INDEX poc_jobs_ready ON poc_jobs(available_at,id) WHERE state IN ('pending','running');
CREATE TABLE poc_schedules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text NOT NULL,service text NOT NULL,payload jsonb NOT NULL,interval_seconds integer NOT NULL CHECK(interval_seconds BETWEEN 1 AND 31536000),next_at timestamptz NOT NULL,sequence bigint NOT NULL DEFAULT 0,enabled boolean NOT NULL DEFAULT true);
CREATE FUNCTION public.poc_enqueue_job(k text,s text,e text,p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE existing public.poc_jobs; new_id uuid; cap integer;
BEGIN
 SELECT max_queued INTO cap FROM public.poc_job_control FOR UPDATE;
 SELECT * INTO existing FROM public.poc_jobs WHERE effect_key=e;
 IF FOUND THEN IF existing.kind<>k OR existing.service<>s OR existing.payload<>p THEN RAISE EXCEPTION 'Job identity conflict' USING ERRCODE='P0409'; END IF;RETURN existing.id;END IF;
 IF (SELECT count(*) FROM public.poc_jobs WHERE kind=k AND service=s AND state IN ('pending','running','unknown'))>=cap THEN RAISE EXCEPTION 'Queue full' USING ERRCODE='P0429';END IF;
 INSERT INTO public.poc_jobs(kind,service,effect_key,payload) VALUES(k,s,e,p) RETURNING id INTO new_id;RETURN new_id;
END $$;
CREATE FUNCTION public.poc_claim_job(ms integer) RETURNS SETOF public.poc_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ctl public.poc_job_control; chosen uuid;
BEGIN
 IF ms<300 OR ms>300000 THEN RAISE EXCEPTION 'Invalid lease';END IF;
 SELECT * INTO ctl FROM public.poc_job_control FOR UPDATE;
 UPDATE public.poc_jobs SET state=CASE WHEN dispatched THEN 'unknown' WHEN attempts>=5 THEN 'failed' ELSE 'pending' END,
 failure=CASE WHEN dispatched THEN 'PROVIDER_RESULT_UNKNOWN' ELSE 'LEASE_EXPIRED' END,lease_token=NULL,lease_until=NULL
 WHERE state='running' AND lease_until<=clock_timestamp();
 IF ctl.paused OR (SELECT count(*) FROM public.poc_jobs WHERE state='running')>=ctl.max_running THEN RETURN;END IF;
 SELECT j.id INTO chosen FROM public.poc_jobs j WHERE state='pending' AND available_at<=clock_timestamp() AND attempts<5
 AND (kind NOT IN ('pdf','ocr','import') OR (SELECT count(*) FROM public.poc_jobs WHERE state='running' AND kind IN ('pdf','ocr','import'))<ctl.max_heavy)
 AND (kind<>'provider' OR ((SELECT count(*) FROM public.poc_jobs WHERE kind='provider' AND state='running')<greatest(1,ctl.max_running-ctl.max_heavy)
  AND NOT EXISTS(SELECT 1 FROM public.poc_jobs r WHERE r.state IN ('running','unknown') AND r.kind='provider' AND r.service=j.service)))
 ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1;
 RETURN QUERY UPDATE public.poc_jobs SET state='running',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+ms*interval '1 millisecond'
 WHERE id=chosen RETURNING *;
END $$;
CREATE FUNCTION public.poc_job_step(i uuid,t uuid,step text,value text,ms integer DEFAULT 30000) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j public.poc_jobs;
BEGIN
 SELECT * INTO j FROM public.poc_jobs WHERE id=i AND lease_token=t AND state='running' AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 IF step='heartbeat' AND ms BETWEEN 300 AND 300000 THEN UPDATE public.poc_jobs SET lease_until=clock_timestamp()+ms*interval '1 millisecond' WHERE id=i;
 ELSIF step='dispatch' AND j.kind='provider' AND NOT j.dispatched THEN UPDATE public.poc_jobs SET dispatched=true WHERE id=i;
 ELSIF step='finish' AND value IS NOT NULL AND length(value) BETWEEN 1 AND 512 THEN UPDATE public.poc_jobs SET state='succeeded',result=value,failure=NULL,lease_token=NULL,lease_until=NULL WHERE id=i;
 ELSIF step IN ('fail','permanent') THEN UPDATE public.poc_jobs SET state=CASE WHEN dispatched THEN 'unknown' WHEN step='permanent' OR attempts>=5 THEN 'failed' ELSE 'pending' END,
 failure=CASE WHEN dispatched THEN 'PROVIDER_RESULT_UNKNOWN' ELSE 'JOB_FAILED' END,available_at=clock_timestamp()+power(2,attempts-1)*interval '1 second',lease_token=NULL,lease_until=NULL WHERE id=i;
 ELSE RETURN false;END IF;RETURN true;
END $$;
CREATE FUNCTION public.poc_schedule_tick() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s public.poc_schedules; n integer:=0; stopped boolean;
BEGIN
 SELECT paused INTO stopped FROM public.poc_job_control FOR UPDATE;IF stopped THEN RETURN 0;END IF;
 FOR s IN SELECT * FROM public.poc_schedules WHERE enabled AND next_at<=clock_timestamp() ORDER BY next_at,id FOR UPDATE SKIP LOCKED LIMIT 20 LOOP
  BEGIN
   PERFORM public.poc_enqueue_job(s.kind,s.service,'schedule:'||s.id::text||':'||s.sequence::text,s.payload);
   UPDATE public.poc_schedules SET sequence=sequence+1,next_at=clock_timestamp()+interval_seconds*interval '1 second' WHERE id=s.id;n:=n+1;
  EXCEPTION WHEN SQLSTATE 'P0429' THEN RETURN n;END;
 END LOOP;RETURN n;
END $$;
CREATE FUNCTION public.poc_queue_report() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN PERFORM public.poc_enqueue_job('pdf','local','report:'||NEW.id::text,jsonb_build_object('exportId',NEW.id));RETURN NEW;END $$;
CREATE TRIGGER queue_report AFTER INSERT ON poc_report_exports FOR EACH ROW EXECUTE FUNCTION poc_queue_report();
CREATE FUNCTION public.poc_queue_folder() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN PERFORM public.poc_enqueue_job('folder','local','folder:'||NEW.job_id::text,jsonb_build_object('jobId',NEW.job_id));RETURN NEW;END $$;
CREATE TRIGGER queue_folder AFTER INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION poc_queue_folder();
CREATE FUNCTION public.poc_finish_report_job(j uuid,t uuid,r uuid,rt uuid,m jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM public.poc_jobs WHERE id=j AND lease_token=t AND state='running' AND kind='pdf' AND payload->>'exportId'=r::text AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 UPDATE public.poc_report_exports SET status='ready',manifest=m,lease_until=NULL,lease_token=NULL,failure=NULL
 WHERE id=r AND lease_token=rt AND status='pending' AND lease_until>clock_timestamp();RETURN FOUND;
END $$;
CREATE FUNCTION public.poc_control_jobs(p boolean,r integer,h integer,q integer) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE public.poc_job_control SET paused=p,max_running=coalesce(r,max_running),max_heavy=coalesce(h,max_heavy),max_queued=coalesce(q,max_queued)
$$;
CREATE FUNCTION public.poc_reconcile_job(i uuid,v text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF v IS NULL OR length(v) NOT BETWEEN 1 AND 512 THEN RETURN false;END IF;
 UPDATE public.poc_jobs SET state='succeeded',result=v,failure=NULL WHERE id=i AND state='unknown';RETURN FOUND;
END $$;
REVOKE ALL ON poc_jobs,poc_job_control,poc_schedules FROM PUBLIC;
REVOKE ALL ON FUNCTION poc_enqueue_job(text,text,text,jsonb),poc_claim_job(integer),poc_job_step(uuid,uuid,text,text,integer),poc_schedule_tick(),poc_queue_report(),poc_queue_folder() FROM PUBLIC;
REVOKE ALL ON FUNCTION poc_control_jobs(boolean,integer,integer,integer),poc_reconcile_job(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION poc_finish_report_job(uuid,uuid,uuid,uuid,jsonb) FROM PUBLIC;
-- Existing queues remain intact; the admission limit applies only to new work.
INSERT INTO poc_jobs(kind,service,effect_key,payload)
 SELECT 'pdf','local','report:'||id::text,jsonb_build_object('exportId',id) FROM poc_report_exports WHERE status='pending';
INSERT INTO poc_jobs(kind,service,effect_key,payload)
 SELECT 'folder','local','folder:'||job_id::text,jsonb_build_object('jobId',job_id) FROM poc_outbox WHERE state IN ('pending','running');
COMMIT;
