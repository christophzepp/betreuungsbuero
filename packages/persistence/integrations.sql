CREATE TABLE public.poc_integration_tokens(id uuid PRIMARY KEY,actor text NOT NULL REFERENCES public.poc_identity_users(id),hash text UNIQUE NOT NULL,credential_revision integer NOT NULL,value jsonb NOT NULL,expires_at timestamptz NOT NULL,revoked boolean NOT NULL DEFAULT false,revision integer NOT NULL);
CREATE TABLE public.poc_integration_proposals(id uuid PRIMARY KEY,token_id uuid NOT NULL REFERENCES public.poc_integration_tokens(id),actor text NOT NULL,command jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '1 hour',receipt jsonb);
REVOKE ALL ON public.poc_integration_tokens,public.poc_integration_proposals FROM PUBLIC;
CREATE FUNCTION public.poc_integration_auth(h text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public.poc_integration_tokens;u public.poc_identity_users;
BEGIN
 SELECT * INTO t FROM public.poc_integration_tokens WHERE hash=h FOR SHARE;
 IF NOT FOUND OR t.revoked OR t.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='P0401';END IF;
 SELECT * INTO u FROM public.poc_identity_users WHERE id=t.actor FOR SHARE;
 IF NOT FOUND OR NOT u.active OR NOT u.online_allowed OR u.credential_revision<>t.credential_revision OR (t.value->>'channel'='mcp' AND NOT public.poc_identity_can(t.actor,'useAi')) THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='P0401';END IF;
 RETURN t.value||jsonb_build_object('expiresAt',t.expires_at,'revoked',t.revoked,'revision',t.revision);
END $$;
CREATE FUNCTION public.poc_integration_list(who text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT public.poc_identity_can(who,'login') THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='P0401';END IF;
 RETURN jsonb_build_object('revision',(SELECT revision FROM public.poc_identity_state),'tokens',coalesce((SELECT jsonb_agg(t.value||jsonb_build_object('expiresAt',t.expires_at,'revoked',t.revoked,'revision',t.revision)) FROM public.poc_integration_tokens t WHERE actor=who),'[]'));
END $$;
CREATE FUNCTION public.poc_integration_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;mid uuid=(c->>'mutationId')::uuid;tid uuid=(c->>'id')::uuid;old public.poc_identity_receipts;r jsonb;v jsonb=c->'value';
BEGIN
 SELECT revision INTO rev FROM public.poc_identity_state FOR UPDATE;
 IF NOT public.poc_identity_can(who,'menuAdminExtensionTokens') THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO old FROM public.poc_identity_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN IF old.fingerprint<>c->>'fingerprint' THEN RAISE EXCEPTION 'Reused' USING ERRCODE='P0409';END IF;RETURN old.receipt;END IF;
 IF rev<>(c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412';END IF;
 IF c->>'action'='issue' THEN
  IF v->>'actor'<>who OR v->>'id'<>tid::text OR c->>'hash' !~ '^[a-f0-9]{64}$' OR (SELECT count(*) FROM public.poc_integration_tokens WHERE actor=who AND NOT revoked AND expires_at>clock_timestamp())>=100 THEN RAISE EXCEPTION 'Invalid token' USING ERRCODE='P0422';END IF;
  INSERT INTO public.poc_integration_tokens SELECT tid,who,c->>'hash',credential_revision,v-'days',clock_timestamp()+make_interval(days=>(v->>'days')::integer),false,rev+1 FROM public.poc_identity_users WHERE id=who;
 ELSIF c->>'action'='revoke' THEN
  UPDATE public.poc_integration_tokens SET revoked=true,revision=rev+1 WHERE id=tid AND actor=who;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing' USING ERRCODE='P0404';END IF;
 ELSE RAISE EXCEPTION 'Invalid' USING ERRCODE='P0422';END IF;
 rev=rev+1;r=jsonb_build_object('mutationId',mid,'id',tid,'revision',rev,'status','committed');INSERT INTO public.poc_identity_receipts VALUES(who,mid,c->>'fingerprint',r);
 INSERT INTO public.poc_identity_history VALUES(rev,who,'integration.'||(c->>'action'),tid::text,jsonb_build_object('mutationId',mid),clock_timestamp());UPDATE public.poc_identity_state SET revision=rev WHERE id;RETURN r;
END $$;
CREATE FUNCTION public.poc_integration_propose(h text,pid uuid,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g jsonb;t public.poc_integration_proposals;
BEGIN
 g=public.poc_integration_auth(h);
 IF g->>'channel'<>'mcp' OR octet_length(c::text)>1000000 THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(g->>'id',23));SELECT * INTO t FROM public.poc_integration_proposals WHERE id=pid;
 IF FOUND THEN IF t.token_id<>(g->>'id')::uuid OR t.command<>c THEN RAISE EXCEPTION 'Reused' USING ERRCODE='P0409';END IF;
 ELSE
  IF (SELECT count(*) FROM public.poc_integration_proposals WHERE token_id=(g->>'id')::uuid AND receipt IS NULL AND expires_at>clock_timestamp())>=100 THEN RAISE EXCEPTION 'Limit' USING ERRCODE='P0422';END IF;
  INSERT INTO public.poc_integration_proposals(id,token_id,actor,command) VALUES(pid,(g->>'id')::uuid,g->>'actor',c) RETURNING * INTO t;
 END IF;
 RETURN to_jsonb(t)-'token_id';
END $$;
CREATE FUNCTION public.poc_integration_proposal(who text,pid uuid,lock_row boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p public.poc_integration_proposals;h text;g jsonb;
BEGIN
 IF lock_row THEN SELECT * INTO p FROM public.poc_integration_proposals WHERE id=pid AND actor=who FOR UPDATE;ELSE SELECT * INTO p FROM public.poc_integration_proposals WHERE id=pid AND actor=who;END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing' USING ERRCODE='P0404';END IF;
 SELECT hash INTO h FROM public.poc_integration_tokens WHERE id=p.token_id;g=public.poc_integration_auth(h);
 IF p.expires_at<=clock_timestamp() AND p.receipt IS NULL THEN RAISE EXCEPTION 'Expired' USING ERRCODE='P0412';END IF;
 RETURN jsonb_build_object('proposal',to_jsonb(p)-'token_id','grant',g);
END $$;
CREATE FUNCTION public.poc_integration_confirm(who text,pid uuid,r jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE public.poc_integration_proposals SET receipt=r WHERE actor=who AND id=pid AND receipt IS NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_integration_auth(text),public.poc_integration_list(text),public.poc_integration_change(text,jsonb),public.poc_integration_propose(text,uuid,jsonb),public.poc_integration_proposal(text,uuid,boolean),public.poc_integration_confirm(text,uuid,jsonb) FROM PUBLIC;
