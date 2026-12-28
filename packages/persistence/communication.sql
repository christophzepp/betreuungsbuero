CREATE TABLE public.poc_comm_state(id boolean PRIMARY KEY DEFAULT true CHECK(id),revision integer NOT NULL DEFAULT 1);
INSERT INTO public.poc_comm_state DEFAULT VALUES;
CREATE TABLE public.poc_comm_grants(actor text PRIMARY KEY,can_view boolean NOT NULL,can_write boolean NOT NULL,can_manage boolean NOT NULL DEFAULT false);
CREATE TABLE public.poc_comm_items(id uuid PRIMARY KEY,owner text NOT NULL,value jsonb NOT NULL,deleted boolean NOT NULL DEFAULT false,state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','unknown','accepted','delivered','rejected')),provider_id text NOT NULL DEFAULT '',provider_evidence text NOT NULL DEFAULT '',source_id uuid,claim_token uuid,claim_actor text,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),legacy_raw jsonb NOT NULL DEFAULT '{}');
CREATE INDEX poc_comm_kind ON public.poc_comm_items((value->>'kind'),id);
CREATE TABLE public.poc_comm_attachments(id uuid PRIMARY KEY,parent_id uuid NOT NULL REFERENCES public.poc_comm_items(id),name text NOT NULL,bytes bigint NOT NULL CHECK(bytes BETWEEN 1 AND 26214400),sha256 text NOT NULL CHECK(sha256~'^[a-f0-9]{64}$'));
CREATE TABLE public.poc_comm_receipts(actor text NOT NULL,mutation_id uuid NOT NULL,fingerprint text NOT NULL,receipt jsonb NOT NULL,PRIMARY KEY(actor,mutation_id));
CREATE TABLE public.poc_comm_history(revision integer PRIMARY KEY,actor text NOT NULL,mutation_id uuid NOT NULL,action text NOT NULL,id uuid NOT NULL,before_value jsonb,after_value jsonb,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_comm_outbox(revision integer PRIMARY KEY REFERENCES public.poc_comm_history(revision),id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_comm_adoptions(source_id uuid NOT NULL REFERENCES public.poc_comm_items(id),case_id uuid NOT NULL REFERENCES public.poc_cases(id),entry_id uuid NOT NULL,source_hash text NOT NULL,approved_text text NOT NULL,PRIMARY KEY(source_id,case_id));
CREATE TABLE public.poc_comm_merges(id uuid PRIMARY KEY,source_id uuid NOT NULL,before_target jsonb NOT NULL,before_source jsonb NOT NULL,after_target jsonb NOT NULL,undone boolean NOT NULL DEFAULT false);
REVOKE ALL ON public.poc_comm_state,public.poc_comm_grants,public.poc_comm_items,public.poc_comm_attachments,public.poc_comm_receipts,public.poc_comm_history,public.poc_comm_outbox,public.poc_comm_merges,public.poc_comm_adoptions FROM PUBLIC;
CREATE FUNCTION public.poc_comm_scope(who text,v jsonb,owner text,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND (NOT w OR can_write)) AND
 (NOT w OR v->>'kind' NOT IN ('template','view','rule') OR owner=who OR EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_manage)) AND
 (v->>'visibility'='office' OR CASE WHEN v->>'kind'='thread' THEN v->'data'->'participants' ? who ELSE owner=who END) AND
 (coalesce(v->>'caseId','')='' OR EXISTS(SELECT 1 FROM public.poc_access a WHERE a.actor=who AND a.case_id::text=v->>'caseId' AND (NOT w OR a.can_write)));
$$;
CREATE FUNCTION public.poc_comm_allowed(who text,rid uuid,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT CASE WHEN i.value->>'kind'='message' THEN
 EXISTS(SELECT 1 FROM public.poc_comm_items t WHERE t.id::text=i.value->'data'->>'threadId' AND t.value->>'kind'='thread' AND NOT t.deleted AND public.poc_comm_scope(who,t.value,t.owner,w))
 WHEN i.value->>'kind'='mail' THEN EXISTS(SELECT 1 FROM public.poc_comm_items a WHERE a.id::text=i.value->'data'->>'accountId' AND a.value->>'kind'='account' AND NOT a.deleted AND public.poc_comm_scope(who,a.value,a.owner,w)) ELSE public.poc_comm_scope(who,i.value,i.owner,w) END FROM public.poc_comm_items i WHERE i.id=rid),false);
$$;
CREATE FUNCTION public.poc_comm_bounded(v jsonb,depth integer DEFAULT 0) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text;x jsonb;
BEGIN
 IF depth>6 THEN RAISE EXCEPTION 'Nested communication data too deep' USING ERRCODE='P0422';END IF;
 IF jsonb_typeof(v)='string' AND public.poc_utf16_length(v#>>'{}')>20000 THEN RAISE EXCEPTION 'Communication text too long' USING ERRCODE='P0422';END IF;
 IF jsonb_typeof(v)='array' THEN IF jsonb_array_length(v)>100 THEN RAISE EXCEPTION 'Communication list too long' USING ERRCODE='P0422';END IF;FOR x IN SELECT * FROM jsonb_array_elements(v) LOOP PERFORM public.poc_comm_bounded(x,depth+1);END LOOP;END IF;
 IF jsonb_typeof(v)='object' THEN IF (SELECT count(*) FROM jsonb_object_keys(v))>100 THEN RAISE EXCEPTION 'Too many communication fields' USING ERRCODE='P0422';END IF;FOR k,x IN SELECT * FROM jsonb_each(v) LOOP IF k IN ('__proto__','constructor','prototype') OR length(k)>128 THEN RAISE EXCEPTION 'Invalid communication key' USING ERRCODE='P0422';END IF;PERFORM public.poc_comm_bounded(x,depth+1);END LOOP;END IF;
END $$;
CREATE FUNCTION public.poc_comm_validate(v jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text;d jsonb=v->'data';
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR NOT v ?& ARRAY['kind','caseId','visibility','title','data'] OR (SELECT count(*) FROM jsonb_object_keys(v))<>5 OR v->>'kind' NOT IN ('contact','account','draft','thread','message','template','profile','view','rule','addressbook','assistant') OR v->>'visibility' NOT IN ('office','private') OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR length(d::text)>250000 OR length(btrim(v->>'title')) NOT BETWEEN 1 AND 240 THEN RAISE EXCEPTION 'Invalid communication value' USING ERRCODE='P0422';END IF;
 FOREACH k IN ARRAY ARRAY['kind','caseId','visibility','title'] LOOP IF jsonb_typeof(v->k)<>'string' THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='P0422';END IF;END LOOP;
 IF v->>'caseId'<>'' THEN PERFORM (v->>'caseId')::uuid;END IF;
 IF v->>'kind' IN ('template','profile','view','rule','addressbook','assistant') THEN PERFORM public.poc_comm_organizer(v);END IF;
 IF v->>'kind'='contact' THEN
  PERFORM public.poc_comm_bounded(d-'imageData');
  FOR k IN SELECT jsonb_object_keys(d) LOOP
   IF k NOT IN ('salutation','title','firstName','lastName','institution','street','house','houseLetter','postal','city','country','postbox','phoneArea','phoneNumber','phone','mobileArea','mobileNumber','mobile','faxArea','faxNumber','fax','email','iban','bic','bankName','role','status','fileNumber','processNumber','customerNumber','note','_category','preferredAddressId','preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substituteContactId','tags','groups','people','contactWays','addresses','customFields','imageData','imageKind','_standardRecipients') THEN RAISE EXCEPTION 'Unknown contact field' USING ERRCODE='P0422';END IF;
   IF k='_standardRecipients' THEN IF jsonb_typeof(d->k)<>'object' THEN RAISE EXCEPTION 'Invalid standard recipients' USING ERRCODE='P0422';END IF;
   ELSIF k IN ('tags','groups','people','contactWays','addresses','customFields') THEN IF jsonb_typeof(d->k)<>'array' THEN RAISE EXCEPTION 'Invalid contact list' USING ERRCODE='P0422';END IF;
   ELSIF jsonb_typeof(d->k)<>'string' OR public.poc_utf16_length(d->>k)>(CASE WHEN k='imageData' THEN 28000 WHEN k='note' THEN 20000 ELSE 2000 END) THEN RAISE EXCEPTION 'Invalid contact text' USING ERRCODE='P0422';END IF;
  END LOOP;
 END IF;
 IF v->>'kind'='account' AND (NOT d ?& ARRAY['address','channel','connector','enabled'] OR (d-ARRAY['address','channel','connector','enabled','preferences','faxPortalUrl'])<>'{}'::jsonb OR v->>'caseId'<>'' OR d->>'channel' NOT IN ('email','fax') OR jsonb_typeof(d->'enabled')<>'boolean' OR d->>'connector'!~'^[-a-zA-Z0-9_]{1,100}$') THEN RAISE EXCEPTION 'Invalid account' USING ERRCODE='P0422';END IF;
 IF v->>'kind'='account' AND d ? 'faxPortalUrl' AND (jsonb_typeof(d->'faxPortalUrl')<>'string' OR length(d->>'faxPortalUrl')>2000 OR d->>'faxPortalUrl'<>'' AND (d->>'channel'<>'fax' OR d->>'faxPortalUrl'!~'^https?://[^/@[:space:]?#]+' OR (regexp_match(d->>'faxPortalUrl','^https?://([^/?#]*)'))[1] LIKE '%@%' OR d->>'faxPortalUrl' ~ E'[\\\\[:space:]]')) THEN RAISE EXCEPTION 'Invalid fax portal' USING ERRCODE='P0422';END IF;
 IF v->>'kind'='account' AND d ? 'preferences' THEN PERFORM public.poc_comm_account_preferences(d->'preferences');END IF;
 IF v->>'kind'='draft' THEN
  IF NOT d ?& ARRAY['accountId','to','cc','bcc','subject','text','html','replyTo','scheduledAt'] OR (SELECT count(*) FROM jsonb_object_keys(d))<>9 THEN RAISE EXCEPTION 'Invalid draft' USING ERRCODE='P0422';END IF;
  FOREACH k IN ARRAY ARRAY['to','cc','bcc'] LOOP IF jsonb_typeof(d->k)<>'array' OR jsonb_array_length(d->k)>100 OR EXISTS(SELECT 1 FROM jsonb_array_elements(d->k) e WHERE jsonb_typeof(e)<>'string') THEN RAISE EXCEPTION 'Invalid recipients' USING ERRCODE='P0422';END IF;END LOOP;
  FOREACH k IN ARRAY ARRAY['accountId','subject','text','html','replyTo','scheduledAt'] LOOP IF jsonb_typeof(d->k)<>'string' OR length(d->>k)>60000 THEN RAISE EXCEPTION 'Invalid draft text' USING ERRCODE='P0422';END IF;END LOOP;
 END IF;
 IF v->>'kind'='thread' AND (NOT d ?& ARRAY['participants','mode'] OR (SELECT count(*) FROM jsonb_object_keys(d))<>2 OR jsonb_typeof(d->'participants')<>'array' OR jsonb_array_length(d->'participants')>100 OR d->>'mode' NOT IN ('office','direct','group','case','ai')) THEN RAISE EXCEPTION 'Invalid thread' USING ERRCODE='P0422';END IF;
 IF v->>'kind'='message' AND (NOT d ?& ARRAY['threadId','text','html'] OR EXISTS(SELECT 1 FROM jsonb_object_keys(d) AS fields(key) WHERE fields.key NOT IN ('threadId','text','html','references','provenance')) OR jsonb_typeof(d->'text')<>'string' OR jsonb_typeof(d->'html')<>'string' OR length(d->>'text')>60000 OR length(d->>'html')>60000) THEN RAISE EXCEPTION 'Invalid message' USING ERRCODE='P0422';END IF;
END $$;
CREATE FUNCTION public.poc_comm_change(who text,c jsonb,token uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';v jsonb=c->'value';fingerprint text=encode(sha256(convert_to(c::text,'UTF8')),'hex');old public.poc_comm_items%ROWTYPE;src public.poc_comm_items%ROWTYPE;acc public.poc_comm_items%ROWTYPE;prior public.poc_comm_receipts%ROWTYPE;merged public.poc_comm_merges%ROWTYPE;receipt jsonb;before_value jsonb;after_value jsonb;grant_write boolean;k text;val jsonb;
BEGIN
 PERFORM 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Communication denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;
 SELECT * INTO old FROM public.poc_comm_items WHERE id=rid FOR UPDATE;
 IF old.id IS NOT NULL AND NOT public.poc_comm_allowed(who,rid,true) THEN RAISE EXCEPTION 'Entry unavailable' USING ERRCODE='P0404';END IF;
 IF old.value->>'caseId'<>'' THEN SELECT can_write INTO grant_write FROM public.poc_lock_grant(who,(old.value->>'caseId')::uuid);IF grant_write IS DISTINCT FROM true THEN RAISE EXCEPTION 'Case denied' USING ERRCODE='P0403';END IF;END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;
 IF prior.mutation_id IS NOT NULL THEN IF prior.fingerprint<>fingerprint THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF c->>'expectedRevision' IS NULL OR rid IS NULL OR mid IS NULL OR length(c::text)>300000 THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422';END IF;
 IF (c->>'expectedRevision')::integer<>rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412';END IF;IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409';END IF;
 before_value=CASE WHEN old.id IS NOT NULL THEN (to_jsonb(old)-'claim_token'-'legacy_raw')||jsonb_build_object('contactLink',(SELECT central_id FROM public.poc_comm_contact_links WHERE id=rid),'schedule',(SELECT to_jsonb(s) FROM public.poc_comm_schedule s WHERE id=rid)) END;
 PERFORM public.poc_comm_contact_change(who,rid,act,v,(c->>'sourceId')::uuid,rev+1);
 IF act IN ('save','adopt') THEN
  PERFORM public.poc_comm_validate(v);
  IF old.id IS NOT NULL AND (old.deleted OR old.state<>'draft' OR old.value->>'kind' IN ('message') OR old.value->>'kind' IS DISTINCT FROM v->>'kind' OR old.value->>'caseId' IS DISTINCT FROM v->>'caseId' OR old.value->>'visibility' IS DISTINCT FROM v->>'visibility') THEN RAISE EXCEPTION 'Immutable scope or dispatch' USING ERRCODE='P0480';END IF;
  IF NOT public.poc_comm_scope(who,v,coalesce(old.owner,who),true) THEN RAISE EXCEPTION 'New scope denied' USING ERRCODE='P0403';END IF;
  IF v->>'caseId'<>'' THEN SELECT can_write INTO grant_write FROM public.poc_lock_grant(who,(v->>'caseId')::uuid);IF grant_write IS DISTINCT FROM true THEN RAISE EXCEPTION 'Case denied' USING ERRCODE='P0403';END IF;END IF;
  IF v->>'kind' IN ('template','view','rule') AND old.id IS NOT NULL AND old.owner<>who AND NOT EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_manage) THEN RAISE EXCEPTION 'Organizer owner required' USING ERRCODE='P0403';END IF;
  IF old.id IS NOT NULL AND old.value->>'kind' IN ('account','addressbook','assistant') AND ((old.value->'data')-CASE WHEN v->>'kind'='account' THEN ARRAY['enabled','preferences','faxPortalUrl'] ELSE ARRAY['enabled'] END) IS DISTINCT FROM ((v->'data')-CASE WHEN v->>'kind'='account' THEN ARRAY['enabled','preferences','faxPortalUrl'] ELSE ARRAY['enabled'] END) THEN RAISE EXCEPTION 'Account transport identity immutable' USING ERRCODE='P0480';END IF;
 IF v->>'kind' IN ('account','addressbook','assistant') AND NOT EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_manage) THEN RAISE EXCEPTION 'Manage account denied' USING ERRCODE='P0403';END IF;
  IF old.id IS NOT NULL AND v->>'kind'='thread' AND old.owner<>who THEN RAISE EXCEPTION 'Thread owner required' USING ERRCODE='P0403';END IF;
  IF v->>'kind' IN ('draft','profile','rule') AND coalesce(v->'data'->>'accountId','')<>'' THEN SELECT * INTO acc FROM public.poc_comm_items WHERE id=(v->'data'->>'accountId')::uuid FOR SHARE;IF acc.value->>'kind' IS DISTINCT FROM 'account' OR acc.deleted OR NOT public.poc_comm_allowed(who,acc.id,false) THEN RAISE EXCEPTION 'Account unavailable' USING ERRCODE='P0404';END IF;END IF;
  IF v->>'kind'='thread' THEN
   IF (v->'data'->>'mode' IN ('direct','group','ai') AND v->>'visibility'<>'private') OR (v->>'visibility'='private' AND NOT v->'data'->'participants' ? who) THEN RAISE EXCEPTION 'Private participants required' USING ERRCODE='P0422';END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(v->'data'->'participants') p WHERE NOT EXISTS(SELECT 1 FROM public.poc_comm_grants g WHERE g.actor=p AND g.can_view)) THEN RAISE EXCEPTION 'Unknown participant' USING ERRCODE='P0422';END IF;
  END IF;
  IF v->>'kind'='message' THEN IF v->'data' ? 'provenance' THEN RAISE EXCEPTION 'Imported provenance is immutable' USING ERRCODE='P0422';END IF;SELECT * INTO src FROM public.poc_comm_items WHERE id=(v->'data'->>'threadId')::uuid FOR SHARE;IF src.value->>'kind' IS DISTINCT FROM 'thread' OR src.deleted OR NOT public.poc_comm_allowed(who,src.id,true) OR src.value->>'caseId' IS DISTINCT FROM v->>'caseId' OR src.value->>'visibility' IS DISTINCT FROM v->>'visibility' THEN RAISE EXCEPTION 'Thread unavailable' USING ERRCODE='P0404';END IF;END IF;
  IF act='adopt' THEN
   SELECT * INTO src FROM public.poc_comm_items WHERE id=(c->>'sourceId')::uuid FOR SHARE;
   IF old.id IS NOT NULL OR src.id IS NULL OR src.deleted OR NOT public.poc_comm_allowed(who,src.id,false) OR src.value->>'kind'<>'contact' OR v->>'kind'<>'contact' OR v->>'caseId'='' OR src.value->'data' IS DISTINCT FROM v->'data' OR src.value->>'title' IS DISTINCT FROM v->>'title' THEN RAISE EXCEPTION 'Adoption needs exact authorized source and new case target' USING ERRCODE='P0480';END IF;
   IF EXISTS(SELECT 1 FROM public.poc_comm_items WHERE source_id=src.id AND value->>'caseId'=v->>'caseId' AND NOT deleted) THEN RAISE EXCEPTION 'Already adopted' USING ERRCODE='P0480';END IF;
  END IF;
  UPDATE public.poc_comm_schedule SET status='cancelled' WHERE id=rid AND status='armed';
  INSERT INTO public.poc_comm_items(id,owner,value,source_id) VALUES(rid,who,v,CASE WHEN act='adopt' THEN src.id END) ON CONFLICT(id) DO UPDATE SET value=excluded.value,updated_at=clock_timestamp();
 ELSE
  IF old.id IS NULL THEN RAISE EXCEPTION 'Entry missing' USING ERRCODE='P0404';END IF;
  IF act IN ('link','unlink') THEN NULL;
  ELSIF act IN ('schedule','cancelSchedule') THEN
   IF old.value->>'kind'<>'draft' OR old.deleted OR old.state<>'draft' THEN RAISE EXCEPTION 'Draft unavailable' USING ERRCODE='P0480';END IF;
   IF act='schedule' THEN
    SELECT * INTO acc FROM public.poc_comm_items WHERE id=(old.value->'data'->>'accountId')::uuid FOR SHARE;
    IF acc.value->>'kind' IS DISTINCT FROM 'account' OR acc.deleted OR NOT public.poc_comm_allowed(who,acc.id,false) OR NOT (acc.value->'data'->>'enabled')::boolean OR nullif(old.value->'data'->>'scheduledAt','') IS NULL OR (old.value->'data'->>'scheduledAt')::timestamptz<=clock_timestamp() THEN RAISE EXCEPTION 'Future date and active account required' USING ERRCODE='P0422';END IF;
    INSERT INTO public.poc_comm_schedule VALUES(rid,who,(old.value->'data'->>'scheduledAt')::timestamptz,'armed',coalesce(c->'confirmedWarnings','[]')) ON CONFLICT(id) DO UPDATE SET actor=who,due_at=excluded.due_at,status='armed',confirmed_warnings=excluded.confirmed_warnings;
   ELSE UPDATE public.poc_comm_schedule SET status='cancelled' WHERE id=rid;END IF;
  ELSIF act IN ('dispatch','reconcile') THEN
   SELECT * INTO acc FROM public.poc_comm_items WHERE id=(old.value->'data'->>'accountId')::uuid FOR SHARE;
   IF old.value->>'kind'<>'draft' OR old.deleted OR acc.deleted OR acc.value->>'kind' IS DISTINCT FROM 'account' OR NOT public.poc_comm_allowed(who,acc.id,false) OR NOT (acc.value->'data'->>'enabled')::boolean OR token IS NULL OR act='dispatch' AND old.state<>'draft' OR act='reconcile' AND old.state NOT IN ('unknown','accepted') THEN RAISE EXCEPTION 'Dispatch state conflict' USING ERRCODE='P0480';END IF;
   IF act='dispatch' AND (jsonb_array_length(old.value->'data'->'to')=0 OR btrim(old.value->'data'->>'subject')='' OR nullif(old.value->'data'->>'scheduledAt','')::timestamptz>clock_timestamp()) THEN RAISE EXCEPTION 'Incomplete draft' USING ERRCODE='P0422';END IF;
   UPDATE public.poc_comm_schedule SET status='claimed' WHERE id=rid;
   UPDATE public.poc_comm_items SET state='unknown',claim_token=token,claim_actor=who,updated_at=clock_timestamp() WHERE id=rid;
  ELSIF act IN ('remove','restore') THEN
   IF old.state<>'draft' OR old.value->>'kind'='message' OR old.value->>'kind'='thread' AND old.owner<>who OR old.value->>'kind' IN ('account','addressbook','assistant') AND NOT EXISTS(SELECT 1 FROM public.poc_comm_grants WHERE actor=who AND can_manage) THEN RAISE EXCEPTION 'Immutable entry' USING ERRCODE='P0480';END IF;
   UPDATE public.poc_comm_schedule SET status='cancelled' WHERE id=rid;
   UPDATE public.poc_comm_items SET deleted=act='remove',updated_at=clock_timestamp() WHERE id=rid;
  ELSIF act='document' THEN
   v=c->'document';IF old.deleted OR old.value->>'kind' NOT IN ('message','draft','mail') OR coalesce(btrim(v->>'text'),'')='' THEN RAISE EXCEPTION 'Approved source text required' USING ERRCODE='P0422';END IF;
   IF old.value->>'caseId'<>'' AND old.value->>'caseId'<>v->>'caseId' THEN RAISE EXCEPTION 'Source belongs to another case' USING ERRCODE='P0403';END IF;
   IF public.poc_care_documentation(who,(v->>'caseId')::uuid,(v->>'entryId')::uuid,(v->>'expectedCaseRevision')::integer,'add',jsonb_build_object('freeDetail',v->>'text','date',v->>'date','reportRelevant',false),mid) IS NULL THEN RAISE EXCEPTION 'Target case changed' USING ERRCODE='P0412';END IF;
   INSERT INTO public.poc_comm_adoptions VALUES(rid,(v->>'caseId')::uuid,(v->>'entryId')::uuid,encode(sha256(convert_to(old.value::text,'UTF8')),'hex'),v->>'text');
  ELSIF act='attach' THEN
   v=c->'attachment';IF old.deleted OR old.state<>'draft' OR old.value->>'kind' NOT IN ('draft','thread') OR v->>'parentId'<>rid::text OR length(v->>'name') NOT BETWEEN 1 AND 240 OR (SELECT count(*) FROM public.poc_comm_attachments WHERE parent_id=rid)>=20 THEN RAISE EXCEPTION 'Attachment parent unavailable' USING ERRCODE='P0480';END IF;
   INSERT INTO public.poc_comm_attachments VALUES((v->>'id')::uuid,rid,v->>'name',(v->>'bytes')::bigint,v->>'sha256');
  ELSIF act='merge' THEN
   SELECT * INTO src FROM public.poc_comm_items WHERE id=(c->>'sourceId')::uuid FOR UPDATE;
   IF src.id IS NULL OR src.id=rid OR old.deleted OR src.deleted OR NOT public.poc_comm_allowed(who,src.id,true) OR old.value->>'kind'<>'contact' OR src.value->>'kind'<>'contact' OR old.value->>'caseId'<>src.value->>'caseId' OR old.value->>'visibility'<>src.value->>'visibility' OR old.owner<>src.owner OR EXISTS(SELECT 1 FROM public.poc_comm_merges WHERE id=rid AND NOT undone) THEN RAISE EXCEPTION 'Merge scope conflict' USING ERRCODE='P0480';END IF;
   v=public.poc_comm_merge_value(old.value,src.value);PERFORM public.poc_comm_merge_graph(who,rid,src.id,v,rev+1);
   INSERT INTO public.poc_comm_merges VALUES(rid,src.id,old.value,src.value,v,false) ON CONFLICT(id) DO UPDATE SET source_id=excluded.source_id,before_target=excluded.before_target,before_source=excluded.before_source,after_target=excluded.after_target,undone=false;
   UPDATE public.poc_comm_items SET value=v,updated_at=clock_timestamp() WHERE id=rid;UPDATE public.poc_comm_items SET deleted=true,updated_at=clock_timestamp() WHERE id=src.id;
  ELSIF act='undo' THEN
   SELECT * INTO merged FROM public.poc_comm_merges WHERE id=rid FOR UPDATE;SELECT * INTO src FROM public.poc_comm_items WHERE id=merged.source_id FOR UPDATE;
   IF merged.id IS NULL OR merged.undone OR old.value<>merged.after_target OR old.deleted OR NOT src.deleted OR src.value<>merged.before_source OR NOT public.poc_comm_allowed(who,src.id,true) THEN RAISE EXCEPTION 'Later edits prevent undo' USING ERRCODE='P0480';END IF;
   PERFORM public.poc_comm_merge_graph(who,rid,src.id,merged.before_target,rev+1,true);
   UPDATE public.poc_comm_items SET value=merged.before_target,updated_at=clock_timestamp() WHERE id=rid;UPDATE public.poc_comm_items SET deleted=false,updated_at=clock_timestamp() WHERE id=src.id;UPDATE public.poc_comm_merges SET undone=true WHERE id=rid;
  ELSE RAISE EXCEPTION 'Unknown action' USING ERRCODE='P0422';END IF;
 END IF;
 SELECT (to_jsonb(i)-'claim_token'-'legacy_raw')||jsonb_build_object('contactLink',(SELECT central_id FROM public.poc_comm_contact_links WHERE id=rid),'schedule',(SELECT to_jsonb(s) FROM public.poc_comm_schedule s WHERE id=rid)) INTO after_value FROM public.poc_comm_items i WHERE id=rid;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 receipt=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 IF act IN ('dispatch','reconcile') THEN receipt=receipt||jsonb_build_object('claimToken',token);END IF;
 INSERT INTO public.poc_comm_receipts VALUES(who,mid,fingerprint,receipt);
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,who,mid,act,rid,before_value,after_value);
 INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);RETURN receipt;
END $$;
CREATE FUNCTION public.poc_comm_finish(rid uuid,token uuid,result jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;old public.poc_comm_items%ROWTYPE;after_value jsonb;
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO old FROM public.poc_comm_items WHERE id=rid AND claim_token=token FOR UPDATE;
 IF NOT FOUND OR old.state<>'unknown' OR result->>'state' NOT IN ('accepted','delivered','rejected') OR length(result->>'providerId') NOT BETWEEN 1 AND 2000 OR length(result->>'evidence') NOT BETWEEN 1 AND 4000 OR NOT result ?& ARRAY['state','providerId','evidence'] THEN RAISE EXCEPTION 'Unconfirmed result' USING ERRCODE='P0480';END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409';END IF;
 UPDATE public.poc_comm_items SET state=result->>'state',provider_id=result->>'providerId',provider_evidence=result->>'evidence',updated_at=clock_timestamp() WHERE id=rid RETURNING to_jsonb(poc_comm_items)-'claim_token'-'legacy_raw' INTO after_value;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,old.claim_actor,token,'provider-result',rid,to_jsonb(old)-'claim_token'-'legacy_raw',after_value);INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_scope(text,jsonb,text,boolean),public.poc_comm_allowed(text,uuid,boolean),public.poc_comm_validate(jsonb),public.poc_comm_bounded(jsonb,integer),public.poc_comm_change(text,jsonb,uuid),public.poc_comm_finish(uuid,uuid,jsonb) FROM PUBLIC;
