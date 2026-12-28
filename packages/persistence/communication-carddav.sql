CREATE TABLE public.poc_comm_carddav(id uuid NOT NULL REFERENCES public.poc_comm_items(id),source_id uuid NOT NULL REFERENCES public.poc_comm_items(id),href text NOT NULL,etag text NOT NULL,vcard text NOT NULL,pending text NOT NULL DEFAULT '',claim_token uuid,status text NOT NULL DEFAULT 'confirmed',actor text NOT NULL,PRIMARY KEY(id,source_id),UNIQUE(source_id,href));
REVOKE ALL ON public.poc_comm_carddav FROM PUBLIC;
CREATE FUNCTION public.poc_comm_card_change(who text,c jsonb,remote jsonb,token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');old public.poc_comm_items%ROWTYPE;src public.poc_comm_items%ROWTYPE;b public.poc_comm_carddav%ROWTYPE;prior public.poc_comm_receipts%ROWTYPE;r jsonb;
BEGIN
 PERFORM 1 FROM public.poc_comm_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Communication denied' USING ERRCODE='P0403';END IF;
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO old FROM public.poc_comm_items WHERE id=rid FOR UPDATE;
 IF old.id IS NOT NULL AND (old.deleted OR old.value->>'kind'<>'contact' OR NOT public.poc_comm_allowed(who,rid,true)) THEN RAISE EXCEPTION 'Contact unavailable' USING ERRCODE='P0404';END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF c->>'sourceId' IS NULL AND (SELECT count(*) FROM public.poc_comm_carddav WHERE id=rid)>1 THEN RAISE EXCEPTION 'Select addressbook binding' USING ERRCODE='P0480';END IF;
 SELECT * INTO b FROM public.poc_comm_carddav WHERE id=rid AND (c->>'sourceId' IS NULL OR source_id=(c->>'sourceId')::uuid) FOR UPDATE;SELECT * INTO src FROM public.poc_comm_items WHERE id=CASE WHEN act IN ('cardPull','cardCreate') THEN (c->>'sourceId')::uuid ELSE b.source_id END FOR SHARE;
 IF src.id IS NULL OR src.deleted OR src.value->>'kind'<>'addressbook' OR src.value->'data'->>'enabled'<>'true' OR NOT public.poc_comm_allowed(who,src.id,act<>'cardPull') THEN RAISE EXCEPTION 'Addressbook unavailable' USING ERRCODE='P0404';END IF;
 IF (c->>'expectedRevision')::integer IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 OR mid IS NULL THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='P0422';END IF;
 IF act='cardPull' THEN
  IF c->'value'->>'kind'<>'contact' OR (CASE WHEN c->'value'->>'caseId'<>'' THEN src.value->>'visibility'<>'private' ELSE c->'value'->>'visibility'<>src.value->>'visibility' END) OR remote->>'etag'<>c->>'etag' OR length(remote->>'vcard')>1000000 OR b.id IS NOT NULL AND (b.source_id<>src.id OR (b.href<>remote->>'href' AND b.href NOT LIKE 'urn:betreuungsbuero:contact:%') OR b.status='unknown' AND (b.claim_token IS NOT NULL OR b.pending<>'')) THEN RAISE EXCEPTION 'CardDAV scope or version conflict' USING ERRCODE='P0480';END IF;
  r=public.poc_comm_change(who,jsonb_build_object('id',rid,'mutationId',mid,'expectedRevision',rev,'action','save','value',c->'value'));
  INSERT INTO public.poc_comm_carddav(id,source_id,href,etag,vcard,actor) VALUES(rid,src.id,remote->>'href',remote->>'etag',remote->>'vcard',who) ON CONFLICT(id,source_id) DO UPDATE SET href=excluded.href,etag=excluded.etag,vcard=excluded.vcard,pending='',claim_token=NULL,status='confirmed',conflict_fields='[]',actor=who;
  UPDATE public.poc_comm_receipts SET fingerprint=fp WHERE actor=who AND mutation_id=mid;UPDATE public.poc_comm_history SET action=act WHERE revision=rev+1;RETURN r;
 END IF;
 IF act='cardCreate' THEN
  IF old.id IS NULL OR b.id IS NOT NULL OR (CASE WHEN old.value->>'caseId'<>'' THEN src.value->>'visibility'<>'private' ELSE old.value->>'visibility'<>src.value->>'visibility' END) OR remote->>'etag' IS DISTINCT FROM '' OR length(remote->>'vcard')>1000000 OR token IS NULL THEN RAISE EXCEPTION 'New CardDAV binding required' USING ERRCODE='P0480'; END IF;
  INSERT INTO public.poc_comm_carddav(id,source_id,href,etag,vcard,actor) VALUES(rid,src.id,remote->>'href','','',who) RETURNING * INTO b;
 END IF;
 IF b.id IS NULL OR old.id IS NULL THEN RAISE EXCEPTION 'Contact binding unavailable' USING ERRCODE='P0404';END IF;
 IF act IN ('cardPush','cardCreate') THEN
  IF EXISTS(SELECT 1 FROM public.poc_comm_contact_links l WHERE l.central_id=rid AND NOT public.poc_comm_allowed(who,l.id,true)) THEN RAISE EXCEPTION 'Linked case export denied' USING ERRCODE='P0403';END IF;
  IF b.status IN ('unknown','conflict') OR token IS NULL OR b.href<>remote->>'href' OR b.etag<>remote->>'etag' OR length(remote->>'vcard')>1000000 THEN RAISE EXCEPTION 'Conditional CardDAV write required' USING ERRCODE='P0480';END IF;
  UPDATE public.poc_comm_carddav SET pending=remote->>'vcard',claim_token=token,status='unknown',actor=who WHERE id=rid AND source_id=src.id;
 ELSIF act='cardWatch' THEN
  IF jsonb_typeof(c->'enabled')<>'boolean' THEN RAISE EXCEPTION 'Invalid toggle' USING ERRCODE='P0422';END IF;
  UPDATE public.poc_comm_carddav SET auto_sync=(c->>'enabled')::boolean,next_at=clock_timestamp(),actor=who WHERE id=rid AND source_id=src.id;
 ELSIF act='cardUnlink' THEN
  IF b.status='unknown' THEN RAISE EXCEPTION 'Reconcile unknown write first' USING ERRCODE='P0480'; END IF;
  DELETE FROM public.poc_comm_carddav WHERE id=rid AND source_id=src.id;
 ELSIF act<>'cardCheck' THEN RAISE EXCEPTION 'Unknown CardDAV action' USING ERRCODE='P0422';END IF;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;r=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 IF act IN ('cardPush','cardCreate') THEN r=r||jsonb_build_object('claimToken',token);END IF;
 INSERT INTO public.poc_comm_receipts VALUES(who,mid,fp,r);INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,who,mid,act,rid,to_jsonb(b),remote);INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);RETURN r;
END $$;
CREATE FUNCTION public.poc_comm_card_finish(rid uuid,token uuid,next_etag text,outcome text,next_href text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b public.poc_comm_carddav%ROWTYPE;rev integer;
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT * INTO b FROM public.poc_comm_carddav WHERE id=rid AND claim_token=token FOR UPDATE;IF NOT FOUND OR outcome NOT IN ('confirmed','conflict','retry') THEN RETURN;END IF;
 IF outcome='confirmed' AND (next_etag IS NULL OR next_etag!~'^"[^"\r\n]+"$') THEN RAISE EXCEPTION 'Strong ETag required' USING ERRCODE='P0422';END IF;
 IF next_href IS NOT NULL AND (length(next_href) NOT BETWEEN 1 AND 2000 OR next_href ~ E'[\r\n]') THEN RAISE EXCEPTION 'Invalid provider contact identity' USING ERRCODE='P0422';END IF;
 UPDATE public.poc_comm_carddav SET href=CASE WHEN outcome='confirmed' AND next_href IS NOT NULL THEN next_href ELSE href END,etag=CASE WHEN outcome='confirmed' THEN next_etag ELSE etag END,vcard=CASE WHEN outcome='confirmed' THEN pending ELSE vcard END,pending='',claim_token=NULL,status=CASE WHEN outcome='retry' THEN 'confirmed' ELSE outcome END WHERE id=rid AND source_id=b.source_id;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) SELECT rev+1,b.actor,token,'card-provider-result',rid,to_jsonb(b),to_jsonb(x) FROM public.poc_comm_carddav x WHERE id=rid AND source_id=b.source_id;INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_card_change(text,jsonb,jsonb,uuid),public.poc_comm_card_finish(uuid,uuid,text,text,text) FROM PUBLIC;
