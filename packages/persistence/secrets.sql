CREATE FUNCTION public.poc_secret_allowed(who text,s text,o text,a text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT a IN('ai','send','mail','maps','calendar','bank') AND ((s='office' AND o='office' AND public.poc_identity_can(who,'administrator')) OR (s='user' AND o=who AND public.poc_identity_can(who,CASE a WHEN 'ai' THEN 'manageCredentials' WHEN 'mail' THEN 'manageMailSettings' WHEN 'calendar' THEN 'manageCalendarConnections' WHEN 'maps' THEN 'manageMapSettings' WHEN 'bank' THEN 'manageBankConnections' ELSE 'manageCredentials' END)));
$$;
CREATE FUNCTION public.poc_secret_use(who text,a text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT a IN('ai','send','mail','maps','calendar','bank') AND public.poc_identity_can(who,CASE a WHEN 'ai' THEN 'useAi' WHEN 'mail' THEN 'login' WHEN 'calendar' THEN 'login' WHEN 'maps' THEN 'manageMapSettings' WHEN 'bank' THEN 'viewBankData' WHEN 'send' THEN 'sendMail' ELSE 'administrator' END);
$$;
CREATE FUNCTION public.poc_secret_list(who text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_agg((to_jsonb(s)-'envelope')||jsonb_build_object('editable',public.poc_secret_allowed(who,scope,owner,area)) ORDER BY scope,id),'[]') FROM public.poc_secret_values s WHERE public.poc_secret_allowed(who,scope,owner,area) OR scope='office' AND owner='office' AND public.poc_secret_use(who,area);
$$;
CREATE FUNCTION public.poc_secret_read(who text,s text,o text,rid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE row public.poc_secret_values;
BEGIN
 SELECT * INTO row FROM public.poc_secret_values WHERE scope=s AND owner=o AND id=rid;
 IF NOT FOUND THEN RETURN NULL;END IF;
 IF NOT public.poc_secret_allowed(who,s,o,row.area) THEN RAISE EXCEPTION 'Secret denied' USING ERRCODE='P0403';END IF;RETURN to_jsonb(row);
END $$;
CREATE FUNCTION public.poc_secret_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;mid uuid=(c->>'mutationId')::uuid;m jsonb=c->'meta';v jsonb=c->'envelope';act text=c->>'action';fp text=c->>'fingerprint';prior public.poc_identity_receipts;r jsonb;old public.poc_secret_values;
BEGIN
 SELECT revision INTO rev FROM public.poc_identity_state WHERE id FOR UPDATE;
 PERFORM 1 FROM public.poc_identity_users WHERE id=who AND active AND online_allowed FOR SHARE;
 IF NOT FOUND OR NOT public.poc_secret_allowed(who,m->>'scope',m->>'owner',m->>'area') THEN RAISE EXCEPTION 'Secret denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO prior FROM public.poc_identity_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF fp<>prior.fingerprint THEN RAISE EXCEPTION 'Mutation changed' USING ERRCODE='P0490';END IF;RETURN prior.receipt;END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 SELECT * INTO old FROM public.poc_secret_values WHERE scope=m->>'scope' AND owner=m->>'owner' AND id=m->>'id';
 IF FOUND AND old.area<>m->>'area' THEN RAISE EXCEPTION 'Secret area is immutable' USING ERRCODE='P0490';END IF;
 rev=rev+1;
 IF act='save' THEN
  IF (v->>'version')::integer<>1 OR length(v->>'data')>180000 OR v->>'iv' !~ '^[a-f0-9]{24}$' OR v->>'tag' !~ '^[a-f0-9]{32}$' THEN RAISE EXCEPTION 'Envelope invalid' USING ERRCODE='P0422';END IF;
  INSERT INTO public.poc_secret_values(id,scope,owner,area,label,envelope,fingerprint,revision) VALUES(m->>'id',m->>'scope',m->>'owner',m->>'area',m->>'label',v,c->>'secretFingerprint',rev) ON CONFLICT(scope,owner,id) DO UPDATE SET label=excluded.label,envelope=excluded.envelope,fingerprint=excluded.fingerprint,revision=excluded.revision,tested_at=NULL,test_state='untested';
 ELSIF act='remove' THEN DELETE FROM public.poc_secret_values WHERE scope=m->>'scope' AND owner=m->>'owner' AND id=m->>'id';
 ELSIF act='test' THEN
  IF old.revision IS DISTINCT FROM (c->>'secretRevision')::integer THEN RAISE EXCEPTION 'Secret changed during test' USING ERRCODE='P0412';END IF;
  IF c->>'testState' NOT IN('valid','rejected','unavailable') THEN RAISE EXCEPTION 'Test state invalid' USING ERRCODE='P0422';END IF;
  UPDATE public.poc_secret_values SET tested_at=clock_timestamp(),test_state=c->>'testState',revision=rev WHERE scope=m->>'scope' AND owner=m->>'owner' AND id=m->>'id';
 ELSE RAISE EXCEPTION 'Secret operation invalid' USING ERRCODE='P0422';END IF;
 r=jsonb_build_object('mutationId',mid,'id',m->>'id','revision',rev,'status','committed');INSERT INTO public.poc_identity_receipts VALUES(who,mid,fp,r);
 INSERT INTO public.poc_identity_history VALUES(rev,who,'secret-'||act,(m->>'scope')||':'||(m->>'owner')||':'||(m->>'id'),jsonb_build_object('mutationId',mid,'area',m->>'area','testState',c->>'testState'),clock_timestamp());UPDATE public.poc_identity_state SET revision=rev WHERE id;RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_secret_use(text,text),public.poc_secret_allowed(text,text,text,text),public.poc_secret_list(text),public.poc_secret_read(text,text,text,text),public.poc_secret_change(text,jsonb) FROM PUBLIC;
