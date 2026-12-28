ALTER TABLE public.poc_comm_carddav ADD COLUMN auto_sync boolean NOT NULL DEFAULT false,ADD COLUMN next_at timestamptz NOT NULL DEFAULT clock_timestamp(),ADD COLUMN conflict_fields jsonb NOT NULL DEFAULT '[]';
CREATE FUNCTION public.poc_comm_card_due(lim integer) RETURNS TABLE(id uuid,source_id uuid,actor text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF lim NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid limit';END IF;
 RETURN QUERY WITH due AS(SELECT b.id,b.source_id FROM public.poc_comm_carddav b JOIN public.poc_comm_items s ON s.id=b.source_id WHERE b.auto_sync AND b.status='confirmed' AND b.next_at<=clock_timestamp() AND NOT s.deleted AND s.value->'data'->>'enabled'='true' AND public.poc_comm_allowed(b.actor,b.id,true) AND public.poc_comm_allowed(b.actor,b.source_id,true) ORDER BY b.next_at,b.id,b.source_id FOR UPDATE OF b SKIP LOCKED LIMIT lim)
 UPDATE public.poc_comm_carddav b SET next_at=clock_timestamp()+interval '60 seconds' FROM due d WHERE b.id=d.id AND b.source_id=d.source_id RETURNING b.id,b.source_id,b.actor;
END $$;
CREATE FUNCTION public.poc_comm_card_sync(who text,c jsonb,remote jsonb,token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;sid uuid=(c->>'sourceId')::uuid;rev integer;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');b public.poc_comm_carddav%ROWTYPE;old public.poc_comm_items%ROWTYPE;prior public.poc_comm_receipts%ROWTYPE;r jsonb;
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;
 IF NOT public.poc_comm_allowed(who,rid,true) OR NOT public.poc_comm_allowed(who,sid,true) THEN RAISE EXCEPTION 'Export denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 SELECT * INTO b FROM public.poc_comm_carddav WHERE id=rid AND source_id=sid FOR UPDATE;SELECT * INTO old FROM public.poc_comm_items WHERE id=rid;
 IF c->>'action'<>'cardSync' OR b.id IS NULL OR b.status<>'confirmed' OR b.href<>remote->>'href' OR old.deleted OR old.value->>'kind'<>'contact' OR remote->'value'->>'caseId'<>old.value->>'caseId' OR remote->'value'->>'visibility'<>old.value->>'visibility' OR token IS NULL OR length(remote->>'vcard')>1000000 OR length(remote->>'writeVcard')>1000000 OR remote->>'etag'!~'^"[^"\r\n]+"$' THEN RAISE EXCEPTION 'Sync scope changed' USING ERRCODE='P0480';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.poc_comm_items WHERE id=sid AND NOT deleted AND value->'data'->>'enabled'='true') OR EXISTS(SELECT 1 FROM public.poc_comm_contact_links l WHERE l.central_id=rid AND NOT public.poc_comm_allowed(who,l.id,true)) THEN RAISE EXCEPTION 'Linked export denied' USING ERRCODE='P0403';END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 IF jsonb_array_length(remote->'conflicts')=0 THEN
  r=public.poc_comm_change(who,jsonb_build_object('id',rid,'mutationId',mid,'expectedRevision',rev,'action','save','value',remote->'value'));
  UPDATE public.poc_comm_receipts SET fingerprint=fp WHERE actor=who AND mutation_id=mid;UPDATE public.poc_comm_history SET action='cardSync' WHERE revision=rev+1;
  UPDATE public.poc_comm_carddav SET etag=remote->>'etag',vcard=remote->>'vcard',pending=remote->>'writeVcard',claim_token=CASE WHEN remote->>'writeVcard'<>'' THEN token ELSE NULL END,status=CASE WHEN remote->>'writeVcard'<>'' THEN 'unknown' ELSE 'confirmed' END,conflict_fields='[]',actor=who WHERE id=rid AND source_id=sid;
  IF remote->>'writeVcard'<>'' THEN r=r||jsonb_build_object('claimToken',token);UPDATE public.poc_comm_receipts SET receipt=r WHERE actor=who AND mutation_id=mid;END IF;
 ELSE
  UPDATE public.poc_comm_carddav SET status='conflict',conflict_fields=remote->'conflicts' WHERE id=rid AND source_id=sid;
  UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;r=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  INSERT INTO public.poc_comm_receipts VALUES(who,mid,fp,r);INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,who,mid,'cardSync',rid,to_jsonb(b),jsonb_build_object('conflicts',remote->'conflicts'));INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);
 END IF;RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_card_due(integer),public.poc_comm_card_sync(text,jsonb,jsonb,uuid) FROM PUBLIC;
