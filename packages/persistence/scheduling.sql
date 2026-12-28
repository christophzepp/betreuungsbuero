CREATE TABLE public.poc_schedule_state(id boolean PRIMARY KEY DEFAULT true CHECK(id),revision integer NOT NULL DEFAULT 1);
INSERT INTO public.poc_schedule_state DEFAULT VALUES;
CREATE TABLE public.poc_schedule_grants(actor text PRIMARY KEY,can_view boolean NOT NULL,can_write boolean NOT NULL,can_manage boolean NOT NULL DEFAULT false);
CREATE TABLE public.poc_schedule_sources(id uuid PRIMARY KEY,provider text NOT NULL,account text NOT NULL,remote text NOT NULL,kind text NOT NULL CHECK(kind IN ('event','task')),name text NOT NULL,enabled boolean NOT NULL,writable boolean NOT NULL,owner text NOT NULL,visibility text NOT NULL CHECK(visibility IN ('public','private')),UNIQUE(provider,account,remote,kind));
INSERT INTO public.poc_schedule_sources VALUES('17171717-0000-4000-8000-000000000001','local','office','event','event','Lokaler Kalender',true,true,'','public'),('17171717-0000-4000-8000-000000000002','local','office','task','task','Lokale Aufgaben',true,true,'','public');
CREATE TABLE public.poc_schedule_preferences(actor text NOT NULL,source_id uuid NOT NULL REFERENCES public.poc_schedule_sources(id),enabled boolean NOT NULL,PRIMARY KEY(actor,source_id));
CREATE TABLE public.poc_schedule_defaults(actor text NOT NULL,kind text NOT NULL,source_id uuid NOT NULL REFERENCES public.poc_schedule_sources(id),PRIMARY KEY(actor,kind));
CREATE TABLE public.poc_schedule_items(id uuid PRIMARY KEY,source_id uuid NOT NULL REFERENCES public.poc_schedule_sources(id),owner text NOT NULL,value jsonb NOT NULL,exceptions jsonb NOT NULL DEFAULT '{}',deleted boolean NOT NULL DEFAULT false,sync_state text NOT NULL DEFAULT 'local' CHECK(sync_state IN ('local','pending','unknown','synced','conflict')),remote_id text NOT NULL DEFAULT '',external_uid text NOT NULL DEFAULT '',etag text NOT NULL DEFAULT '',claim_token uuid,claim_actor text);
CREATE UNIQUE INDEX poc_schedule_remote_identity ON public.poc_schedule_items(source_id,remote_id) WHERE remote_id<>'';
CREATE TABLE public.poc_schedule_links(case_id uuid NOT NULL REFERENCES public.poc_cases(id),section text NOT NULL,source_id uuid NOT NULL,item_id uuid NOT NULL UNIQUE REFERENCES public.poc_schedule_items(id),source_hash text NOT NULL,PRIMARY KEY(case_id,section,source_id));
CREATE TABLE public.poc_schedule_reminders(actor text NOT NULL,item_id uuid NOT NULL REFERENCES public.poc_schedule_items(id),day date NOT NULL,PRIMARY KEY(actor,item_id,day));
CREATE TABLE public.poc_schedule_receipts(actor text NOT NULL,mutation_id uuid NOT NULL,fingerprint text NOT NULL,receipt jsonb NOT NULL,PRIMARY KEY(actor,mutation_id));
CREATE TABLE public.poc_schedule_history(revision integer PRIMARY KEY,actor text NOT NULL,mutation_id uuid NOT NULL,action text NOT NULL,id uuid NOT NULL,before_value jsonb,after_value jsonb,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_schedule_outbox(revision integer PRIMARY KEY REFERENCES public.poc_schedule_history(revision),id uuid NOT NULL,kind text NOT NULL DEFAULT 'scheduling.changed',created_at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON public.poc_schedule_state,public.poc_schedule_grants,public.poc_schedule_sources,public.poc_schedule_preferences,public.poc_schedule_defaults,public.poc_schedule_items,public.poc_schedule_links,public.poc_schedule_reminders,public.poc_schedule_receipts,public.poc_schedule_history,public.poc_schedule_outbox FROM PUBLIC;
CREATE FUNCTION public.poc_schedule_allowed(who text,v jsonb,owner text,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT (v->>'visibility'='public' OR owner=who) AND (coalesce(v->>'caseId','')='' OR EXISTS(SELECT 1 FROM public.poc_access a WHERE a.actor=who AND a.case_id::text=v->>'caseId' AND (NOT write_access OR a.can_write)));
$$;
-- Defense in depth for the restricted database writer; HTTP also validates civil times.
CREATE FUNCTION public.poc_schedule_validate(v jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text;r jsonb;d text;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(v-'contactId'))<>21 OR NOT v ?& ARRAY['kind','title','description','location','url','color','caseId','visibility','status','priority','startDate','endDate','startTime','endTime','timeZone','disambiguation','allDay','recurrence','reminderMinutes','reminderTime','attachments'] THEN RAISE EXCEPTION 'Invalid schedule shape' USING ERRCODE='P0422';END IF;
 FOR k IN SELECT jsonb_object_keys(v) LOOP
  IF k NOT IN ('allDay','recurrence','reminderMinutes','attachments') AND (jsonb_typeof(v->k)<>'string' OR length(v->>k)>CASE WHEN k='description' THEN 20000 ELSE 2000 END) THEN RAISE EXCEPTION 'Invalid schedule text' USING ERRCODE='P0422';END IF;
 END LOOP;
 IF v ? 'contactId' AND (jsonb_typeof(v->'contactId')<>'string' OR v->>'contactId'!~'^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') THEN RAISE EXCEPTION 'Invalid contact link' USING ERRCODE='P0422';END IF;
 IF v->>'kind' NOT IN ('event','task','deadline','followup') OR length(btrim(v->>'title'))=0 OR length(v->>'title')>240 OR v->>'visibility' NOT IN ('public','private') OR v->>'status' NOT IN ('open','done','cancelled') OR v->>'priority' NOT IN ('normal','high') OR v->>'disambiguation' NOT IN ('reject','earlier','later') OR jsonb_typeof(v->'allDay')<>'boolean' OR jsonb_typeof(v->'attachments')<>'array' OR jsonb_array_length(v->'attachments')>20 THEN RAISE EXCEPTION 'Invalid schedule value' USING ERRCODE='P0422';END IF;
 FOREACH k IN ARRAY ARRAY['startDate','endDate'] LOOP d=v->>k;IF d<>'' AND (d!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR to_char(d::date,'YYYY-MM-DD')<>d) THEN RAISE EXCEPTION 'Invalid schedule date' USING ERRCODE='P0422';END IF;END LOOP;
 IF v->>'endDate'<>'' AND v->>'startDate'>v->>'endDate' OR v->>'kind'='event' AND (v->>'startDate'='' OR v->>'endDate'='') OR v->>'kind'<>'event' AND NOT (v->>'allDay')::boolean THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='P0422';END IF;
 r=v->'recurrence';IF r<>'null'::jsonb AND (jsonb_typeof(r)<>'object' OR NOT r ?& ARRAY['freq','interval','count','until'] OR (SELECT count(*) FROM jsonb_object_keys(r))<>4 OR r->>'freq' NOT IN ('daily','weekly','monthly','yearly') OR (r->>'interval')::integer NOT BETWEEN 1 AND 366 OR (r->>'count')::integer NOT BETWEEN 0 AND 10000 OR v->>'startDate'='') THEN RAISE EXCEPTION 'Invalid recurrence' USING ERRCODE='P0422';END IF;
END $$;
CREATE FUNCTION public.poc_schedule_change(who text,c jsonb,token uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g public.poc_schedule_grants%ROWTYPE;rev integer;rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';fingerprint text=encode(sha256(convert_to(c::text,'UTF8')),'hex');old public.poc_schedule_items%ROWTYPE;s public.poc_schedule_sources%ROWTYPE;value jsonb=c->'value';before_value jsonb;after_value jsonb;receipt jsonb;prior public.poc_schedule_receipts%ROWTYPE;sid uuid;link jsonb=c->'link';linked jsonb;case_rev integer;cid uuid;case_write boolean;
BEGIN
 SELECT * INTO g FROM public.poc_schedule_grants WHERE actor=who FOR SHARE;
 IF NOT FOUND OR NOT g.can_view THEN RAISE EXCEPTION 'Scheduling denied' USING ERRCODE='P0403'; END IF;
 IF NOT g.can_write THEN RAISE EXCEPTION 'Scheduling write denied' USING ERRCODE='P0403'; END IF;
 SELECT revision INTO rev FROM public.poc_schedule_state WHERE id FOR UPDATE;
 SELECT * INTO prior FROM public.poc_schedule_receipts WHERE actor=who AND mutation_id=mid;
 -- Recheck present source/case rights even before returning a previous receipt.
 SELECT * INTO old FROM public.poc_schedule_items WHERE id=rid FOR UPDATE;
 IF old.id IS NOT NULL AND NOT public.poc_schedule_allowed(who,old.value,old.owner,true) THEN RAISE EXCEPTION 'Entry denied' USING ERRCODE='P0404'; END IF;
 IF old.id IS NOT NULL AND coalesce(old.value->>'caseId','')<>'' THEN SELECT can_write INTO case_write FROM public.poc_lock_grant(who,(old.value->>'caseId')::uuid);IF case_write IS DISTINCT FROM true THEN RAISE EXCEPTION 'Case write denied' USING ERRCODE='P0403';END IF;END IF;
 sid=coalesce((c->>'sourceId')::uuid,old.source_id,CASE WHEN act IN ('source','preference','default') THEN rid END);
 SELECT * INTO s FROM public.poc_schedule_sources WHERE id=sid FOR SHARE;
 IF s.id IS NOT NULL AND s.visibility='private' AND s.owner<>who THEN RAISE EXCEPTION 'Source denied' USING ERRCODE='P0404'; END IF;
 IF prior.mutation_id IS NOT NULL THEN
  IF prior.fingerprint<>fingerprint THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0470'; END IF;RETURN prior.receipt;
 END IF;
 IF (c->>'expectedRevision')::integer<>rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412'; END IF;
 IF (c->>'expectedRevision') IS NULL OR (c->>'expectedRevision')::integer<1 OR rid IS NULL OR mid IS NULL THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422'; END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 before_value=CASE WHEN old.id IS NOT NULL THEN to_jsonb(old)-'claim_token' ELSE NULL END;
 IF act='source' THEN
  IF NOT g.can_manage THEN RAISE EXCEPTION 'Manage sources denied' USING ERRCODE='P0403'; END IF;
  value=c->'source';IF value->>'id'<>rid::text OR coalesce(btrim(value->>'name'),'')='' THEN RAISE EXCEPTION 'Invalid source' USING ERRCODE='P0422'; END IF;
  IF s.id IS NOT NULL AND (s.provider<>value->>'provider' OR s.account<>value->>'account' OR s.remote<>value->>'remote' OR s.kind<>value->>'kind' OR s.visibility<>value->>'visibility') THEN RAISE EXCEPTION 'Source identity immutable' USING ERRCODE='P0470'; END IF;
  before_value=to_jsonb(s);
  INSERT INTO public.poc_schedule_sources VALUES(rid,value->>'provider',value->>'account',value->>'remote',value->>'kind',value->>'name',(value->>'enabled')::boolean,(value->>'writable')::boolean,coalesce(s.owner,who),value->>'visibility') ON CONFLICT(id) DO UPDATE SET name=excluded.name,enabled=excluded.enabled,writable=excluded.writable;
  after_value=value;
 ELSIF act='default' THEN
  IF s.id IS NULL OR NOT s.enabled OR NOT s.writable OR EXISTS(SELECT 1 FROM public.poc_schedule_preferences WHERE actor=who AND source_id=rid AND NOT enabled) THEN RAISE EXCEPTION 'Unavailable default source' USING ERRCODE='P0470';END IF;
  SELECT to_jsonb(d) INTO before_value FROM public.poc_schedule_defaults d WHERE actor=who AND kind=s.kind;
  INSERT INTO public.poc_schedule_defaults VALUES(who,s.kind,rid) ON CONFLICT(actor,kind) DO UPDATE SET source_id=excluded.source_id;after_value=to_jsonb(s);
 ELSIF act='preference' THEN
  IF s.id IS NULL OR jsonb_typeof(c->'enabled')<>'boolean' THEN RAISE EXCEPTION 'Source missing' USING ERRCODE='P0422'; END IF;
  SELECT to_jsonb(p) INTO before_value FROM public.poc_schedule_preferences p WHERE actor=who AND source_id=rid;
  INSERT INTO public.poc_schedule_preferences VALUES(who,rid,(c->>'enabled')::boolean) ON CONFLICT(actor,source_id) DO UPDATE SET enabled=excluded.enabled;after_value=c->'enabled';
 ELSE
  IF s.id IS NULL THEN RAISE EXCEPTION 'Source missing' USING ERRCODE='P0404'; END IF;
  IF act NOT IN ('ack','resolve') AND NOT s.writable THEN RAISE EXCEPTION 'Source read only' USING ERRCODE='P0403'; END IF;
  IF old.sync_state='unknown' AND act NOT IN ('resolve','ack','reconcile') THEN RAISE EXCEPTION 'Uncertain provider effect' USING ERRCODE='P0470'; END IF;
  IF act IN ('save','publish') THEN
   PERFORM public.poc_schedule_validate(value);
  IF value ? 'contactId' AND NOT EXISTS(SELECT 1 FROM (SELECT ci.id,ci.deleted,ci.value AS contact_value FROM public.poc_comm_items ci) contact WHERE contact.id::text=value->>'contactId' AND NOT contact.deleted AND contact.contact_value->>'kind'='contact' AND public.poc_comm_allowed(who,contact.id,false) AND (contact.contact_value->>'caseId'='' OR contact.contact_value->>'caseId'=value->>'caseId') AND (contact.contact_value->>'visibility'<>'private' OR value->>'visibility'='private')) THEN RAISE EXCEPTION 'Contact scope denied' USING ERRCODE='P0403';END IF;
   IF old.deleted OR old.id IS NOT NULL AND old.source_id<>sid THEN RAISE EXCEPTION 'Source immutable' USING ERRCODE='P0470'; END IF;
   IF NOT s.enabled AND (old.id IS NULL OR s.provider<>'local') OR old.id IS NULL AND EXISTS(SELECT 1 FROM public.poc_schedule_preferences WHERE actor=who AND source_id=sid AND NOT enabled) THEN RAISE EXCEPTION 'Source disabled' USING ERRCODE='P0470'; END IF;
   IF jsonb_typeof(value)<>'object' OR coalesce(btrim(value->>'title'),'')='' OR s.kind<>(CASE WHEN value->>'kind'='event' THEN 'event' ELSE 'task' END) OR NOT public.poc_schedule_allowed(who,value,coalesce(old.owner,who),true) THEN RAISE EXCEPTION 'Invalid entry or case' USING ERRCODE='P0403'; END IF;
   cid=nullif(value->>'caseId','')::uuid;
   IF EXISTS(SELECT 1 FROM public.poc_schedule_links l WHERE l.item_id=rid AND (l.case_id IS DISTINCT FROM cid OR old.value->>'kind' IS DISTINCT FROM value->>'kind')) THEN RAISE EXCEPTION 'Linked scope immutable' USING ERRCODE='P0470';END IF;
   IF cid IS NOT NULL THEN SELECT can_write INTO case_write FROM public.poc_lock_grant(who,cid);IF case_write IS DISTINCT FROM true THEN RAISE EXCEPTION 'Case write denied' USING ERRCODE='P0403';END IF;END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(value->'attachments') a WHERE NOT EXISTS(SELECT 1 FROM public.poc_document_versions d WHERE d.id::text=a AND d.case_id=cid AND d.state='available')) THEN RAISE EXCEPTION 'Unavailable attachment' USING ERRCODE='P0422'; END IF;
   IF old.id IS NOT NULL AND old.exceptions<>'{}' AND (old.value->'recurrence' IS DISTINCT FROM value->'recurrence' OR old.value->>'startDate' IS DISTINCT FROM value->>'startDate' OR old.value->>'contactId' IS DISTINCT FROM value->>'contactId' OR old.value->>'caseId' IS DISTINCT FROM value->>'caseId' OR old.value->>'visibility' IS DISTINCT FROM value->>'visibility') THEN RAISE EXCEPTION 'Existing exceptions require review' USING ERRCODE='P0470'; END IF;
   INSERT INTO public.poc_schedule_items(id,source_id,owner,value,sync_state) VALUES(rid,sid,who,value,CASE WHEN s.provider='local' THEN 'local' ELSE 'pending' END) ON CONFLICT(id) DO UPDATE SET value=excluded.value,sync_state=excluded.sync_state;
   DELETE FROM public.poc_schedule_reminders WHERE item_id=rid;
   IF act='publish' THEN
    SELECT f.data,k.revision INTO linked,case_rev FROM public.poc_care_followups f JOIN public.poc_cases k ON k.id=f.case_id WHERE f.case_id=(link->>'caseId')::uuid AND f.section=link->>'section' AND f.id=(link->>'id')::uuid FOR SHARE OF k;
    IF linked IS NULL THEN RAISE EXCEPTION 'Source followup unavailable' USING ERRCODE='P0404'; END IF;
    IF case_rev<>(link->>'expectedCaseRevision')::integer THEN RAISE EXCEPTION 'Source case changed' USING ERRCODE='P0412'; END IF;
    IF EXISTS(SELECT 1 FROM public.poc_schedule_links l WHERE l.case_id=cid AND l.section=link->>'section' AND l.source_id=(link->>'id')::uuid AND l.item_id<>rid) THEN RAISE EXCEPTION 'Already published' USING ERRCODE='P0470'; END IF;
    IF value->>'caseId' IS DISTINCT FROM link->>'caseId' THEN RAISE EXCEPTION 'Linked case mismatch' USING ERRCODE='P0422';END IF;
    IF value->>'kind'<>(CASE link->>'section' WHEN 'linked-calendar' THEN 'event' WHEN 'linked-deadlines' THEN 'deadline' ELSE coalesce(nullif(linked->>'itemType',''),'task') END) THEN RAISE EXCEPTION 'Followup kind mismatch' USING ERRCODE='P0422'; END IF;
    INSERT INTO public.poc_schedule_links VALUES(cid,link->>'section',(link->>'id')::uuid,rid,encode(sha256(convert_to(linked::text,'UTF8')),'hex')) ON CONFLICT(case_id,section,source_id) DO UPDATE SET source_hash=excluded.source_hash;
   END IF;
  ELSE
   IF old.id IS NULL THEN RAISE EXCEPTION 'Entry missing' USING ERRCODE='P0404'; END IF;
   IF act='remove' THEN UPDATE public.poc_schedule_items SET deleted=true,sync_state=CASE WHEN s.provider='local' THEN 'local' ELSE 'pending' END WHERE id=rid;
   ELSIF act IN ('exception','restore') THEN
    IF old.value->'recurrence'='null'::jsonb OR old.deleted THEN RAISE EXCEPTION 'No active series' USING ERRCODE='P0422';END IF;
    IF act='exception' AND c->'exception'<>'null'::jsonb THEN
     value=c->'exception';PERFORM public.poc_schedule_validate(value);
  IF value ? 'contactId' AND NOT EXISTS(SELECT 1 FROM (SELECT ci.id,ci.deleted,ci.value AS contact_value FROM public.poc_comm_items ci) contact WHERE contact.id::text=value->>'contactId' AND NOT contact.deleted AND contact.contact_value->>'kind'='contact' AND public.poc_comm_allowed(who,contact.id,false) AND (contact.contact_value->>'caseId'='' OR contact.contact_value->>'caseId'=value->>'caseId') AND (contact.contact_value->>'visibility'<>'private' OR value->>'visibility'='private')) THEN RAISE EXCEPTION 'Contact scope denied' USING ERRCODE='P0403';END IF;
     IF value->'recurrence'<>'null'::jsonb OR value->>'contactId' IS DISTINCT FROM old.value->>'contactId' OR value->>'kind' IS DISTINCT FROM old.value->>'kind' OR value->>'caseId' IS DISTINCT FROM old.value->>'caseId' OR value->>'visibility' IS DISTINCT FROM old.value->>'visibility' THEN RAISE EXCEPTION 'Exception scope mismatch' USING ERRCODE='P0422';END IF;
     IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(value->'attachments') a WHERE NOT EXISTS(SELECT 1 FROM public.poc_document_versions d WHERE d.id::text=a AND d.case_id::text=c->'exception'->>'caseId' AND d.state='available')) THEN RAISE EXCEPTION 'Exception attachment unavailable' USING ERRCODE='P0422';END IF;
    END IF;
    DELETE FROM public.poc_schedule_reminders WHERE item_id=rid AND day=(c->>'day')::date;
    UPDATE public.poc_schedule_items SET exceptions=CASE WHEN act='restore' THEN exceptions-(c->>'day') ELSE jsonb_set(exceptions,ARRAY[c->>'day'],c->'exception',true) END,sync_state=CASE WHEN s.provider='local' THEN 'local' ELSE 'pending' END WHERE id=rid;
   ELSIF act IN ('dispatch','reconcile') THEN
    IF s.provider='local' OR NOT s.enabled OR (act='dispatch' AND old.sync_state NOT IN ('pending','conflict') OR act='reconcile' AND old.sync_state NOT IN ('unknown','conflict')) OR token IS NULL THEN RAISE EXCEPTION 'Invalid provider transition' USING ERRCODE='P0470'; END IF;
    UPDATE public.poc_schedule_items SET sync_state='unknown',claim_token=token,claim_actor=who WHERE id=rid;
   ELSIF act='resolve' THEN
    IF old.sync_state<>'unknown' OR coalesce(btrim(c->>'note'),'')='' THEN RAISE EXCEPTION 'Uncertain effect needs evidence' USING ERRCODE='P0470'; END IF;
    -- Evidence is recorded; uncertainty is deliberately not unlocked by a text note.
   ELSIF act='ack' THEN INSERT INTO public.poc_schedule_reminders VALUES(who,rid,(c->>'day')::date) ON CONFLICT DO NOTHING;
   ELSE RAISE EXCEPTION 'Unknown command' USING ERRCODE='P0422'; END IF;
  END IF;
  SELECT to_jsonb(i)-'claim_token' INTO after_value FROM public.poc_schedule_items i WHERE id=rid;
 END IF;
 UPDATE public.poc_schedule_state SET revision=rev+1 WHERE id;
 receipt=jsonb_build_object('mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'id',rid);
 IF act IN ('dispatch','reconcile') THEN receipt=receipt||jsonb_build_object('claimToken',token); END IF;
 INSERT INTO public.poc_schedule_receipts VALUES(who,mid,fingerprint,receipt);
 INSERT INTO public.poc_schedule_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,who,mid,act,rid,before_value,after_value||CASE WHEN act='ack' THEN jsonb_build_object('reminderDay',c->>'day') ELSE '{}' END||CASE WHEN act='resolve' THEN jsonb_build_object('resolutionNote',c->>'note') ELSE '{}' END);
 INSERT INTO public.poc_schedule_outbox(revision,id) VALUES(rev+1,rid);
 RETURN receipt;
END $$;
CREATE FUNCTION public.poc_schedule_finish(rid uuid,token uuid,remote text,tag text,conflict boolean DEFAULT false,retry boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;old public.poc_schedule_items%ROWTYPE;after_value jsonb;
BEGIN
 SELECT revision INTO rev FROM public.poc_schedule_state WHERE id FOR UPDATE;
 SELECT * INTO old FROM public.poc_schedule_items WHERE id=rid AND claim_token=token FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing claim' USING ERRCODE='P0470'; END IF;
 IF old.sync_state='synced' AND old.remote_id=remote AND old.etag=tag THEN RETURN; END IF;
 IF old.sync_state<>'unknown' OR (NOT conflict AND NOT retry AND (coalesce(remote,'')='' OR coalesce(tag,'')='')) OR length(remote)>2000 OR length(tag)>2000 THEN RAISE EXCEPTION 'Unconfirmed provider result' USING ERRCODE='P0470'; END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 UPDATE public.poc_schedule_items SET sync_state=CASE WHEN retry THEN 'pending' WHEN conflict THEN 'conflict' ELSE 'synced' END,remote_id=CASE WHEN conflict OR retry THEN remote_id ELSE remote END,etag=CASE WHEN conflict OR retry THEN etag ELSE tag END WHERE id=rid RETURNING to_jsonb(poc_schedule_items)-'claim_token' INTO after_value;
 UPDATE public.poc_schedule_state SET revision=rev+1 WHERE id;
 INSERT INTO public.poc_schedule_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,old.claim_actor,token,'provider-result',rid,to_jsonb(old)-'claim_token',after_value);
 INSERT INTO public.poc_schedule_outbox(revision,id) VALUES(rev+1,rid);
END $$;
REVOKE ALL ON FUNCTION public.poc_schedule_validate(jsonb),public.poc_schedule_change(text,jsonb,uuid),public.poc_schedule_finish(uuid,uuid,text,text,boolean,boolean),public.poc_schedule_allowed(text,jsonb,text,boolean) FROM PUBLIC;
