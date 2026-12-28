CREATE FUNCTION public.poc_identity_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;act text=c->>'action';rid text=c->>'id';v jsonb=c->'value';mid uuid=(c->>'mutationId')::uuid;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');prior public.poc_identity_receipts;r jsonb;u public.poc_identity_users;
BEGIN
 SELECT revision INTO rev FROM public.poc_identity_state WHERE id FOR UPDATE;
 PERFORM 1 FROM public.poc_identity_users WHERE id=who AND active AND online_allowed AND (administrator OR (act='selfProfile' AND rid=who)) FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Administration denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO prior FROM public.poc_identity_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF fp<>prior.fingerprint THEN RAISE EXCEPTION 'Mutation changed' USING ERRCODE='P0490';END IF;RETURN prior.receipt;END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409';END IF;rev=rev+1;
 IF act='selfProfile' THEN UPDATE public.poc_identity_users SET profile=v,revision=rev WHERE id=who;
 ELSIF act='user' THEN
  IF rid='office' THEN RAISE EXCEPTION 'Reserved identity' USING ERRCODE='P0422';END IF;
  PERFORM public.poc_identity_permission_check(v->'permissions');
  IF jsonb_typeof(v->'active')<>'boolean' OR jsonb_typeof(v->'onlineAllowed')<>'boolean' OR jsonb_typeof(v->'administrator')<>'boolean' OR length(v->>'username') NOT BETWEEN 1 AND 100 OR v->>'username'~'\s' OR length(btrim(v->>'displayName')) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'User invalid' USING ERRCODE='P0422';END IF;
  SELECT * INTO u FROM public.poc_identity_users WHERE id=rid;
  IF u.administrator AND u.active AND u.online_allowed AND NOT ((v->>'administrator')::boolean AND (v->>'active')::boolean AND (v->>'onlineAllowed')::boolean) AND NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id<>rid AND active AND online_allowed AND administrator AND password_hash<>'') THEN RAISE EXCEPTION 'Last administrator protected' USING ERRCODE='P0490';END IF;
  INSERT INTO public.poc_identity_users(id,username,display_name,active,online_allowed,administrator,permissions,profile,revision) VALUES(rid,v->>'username',v->>'displayName',(v->>'active')::boolean,(v->>'onlineAllowed')::boolean,(v->>'administrator')::boolean,v->'permissions',v->'profile',rev)
  ON CONFLICT(id) DO UPDATE SET username=excluded.username,display_name=excluded.display_name,active=excluded.active,online_allowed=excluded.online_allowed,administrator=excluded.administrator,permissions=excluded.permissions,profile=excluded.profile,revision=excluded.revision;
  PERFORM public.poc_identity_project(rid);
  -- Revocation ends sessions but keeps all case assignments and unconfirmed browser work.
  IF NOT (v->>'active')::boolean OR NOT (v->>'onlineAllowed')::boolean THEN DELETE FROM public.poc_identity_sessions WHERE actor=rid;END IF;
 ELSIF act='caseGrant' THEN
  IF NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=rid) OR v->>'access' NOT IN('none','read','write') THEN RAISE EXCEPTION 'Case assignment invalid' USING ERRCODE='P0422';END IF;
  PERFORM public.poc_lock_grant(rid,(v->>'caseId')::uuid);
  DELETE FROM public.poc_access WHERE actor=rid AND case_id=(v->>'caseId')::uuid;
  IF v->>'access'<>'none' THEN INSERT INTO public.poc_access VALUES(rid,(v->>'caseId')::uuid,v->>'access'='write');END IF;
 ELSIF act='role' THEN
  PERFORM public.poc_identity_permission_check(v->'permissions');
  INSERT INTO public.poc_identity_roles VALUES(rid,v->>'name',v->'permissions',rev) ON CONFLICT(id) DO UPDATE SET name=excluded.name,permissions=excluded.permissions,revision=excluded.revision;
 ELSIF act='device' THEN
  UPDATE public.poc_identity_devices SET name=v->>'name',type=v->>'type',approved=(v->>'approved')::boolean,reason=v->>'reason',revision=rev WHERE id=rid::uuid AND owner=v->>'owner';IF NOT FOUND THEN RAISE EXCEPTION 'Device unavailable' USING ERRCODE='P0404';END IF;
 ELSIF act='revokeSessions' THEN DELETE FROM public.poc_identity_sessions WHERE actor=rid;
 ELSE RAISE EXCEPTION 'Unknown identity action' USING ERRCODE='P0422';END IF;
 r=jsonb_build_object('mutationId',mid,'id',rid,'revision',rev,'status','committed');INSERT INTO public.poc_identity_receipts VALUES(who,mid,fp,r);
 INSERT INTO public.poc_identity_history VALUES(rev,who,act,rid,jsonb_build_object('mutationId',mid,'value',v),clock_timestamp());UPDATE public.poc_identity_state SET revision=rev WHERE id;RETURN r;
END $$;
CREATE FUNCTION public.poc_identity_password(who text,target text,old_hash text,new_hash text,mid uuid,expected integer,fp text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;prior public.poc_identity_receipts;r jsonb;u public.poc_identity_users;
BEGIN
 SELECT revision INTO rev FROM public.poc_identity_state WHERE id FOR UPDATE;
 IF NOT public.poc_identity_can(who,'login') OR who<>target AND NOT public.poc_identity_can(who,'administrator') THEN RAISE EXCEPTION 'Password denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO prior FROM public.poc_identity_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF fp<>prior.fingerprint THEN RAISE EXCEPTION 'Mutation changed' USING ERRCODE='P0490';END IF;RETURN prior.receipt;END IF;
 SELECT * INTO u FROM public.poc_identity_users WHERE id=target FOR UPDATE;
 IF new_hash='' THEN RAISE EXCEPTION 'Password check required' USING ERRCODE='P0418';END IF;
 IF NOT FOUND OR (who=target AND u.password_hash<>old_hash) THEN RAISE EXCEPTION 'Password changed' USING ERRCODE='P0490';END IF;
 IF rev<>expected THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 IF new_hash !~ '^scrypt\$131072\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$' THEN RAISE EXCEPTION 'Hash invalid' USING ERRCODE='P0422';END IF;
 rev=rev+1;UPDATE public.poc_identity_users SET password_hash=new_hash,credential_revision=credential_revision+1,revision=rev WHERE id=target;DELETE FROM public.poc_identity_sessions WHERE actor=target;
 r=jsonb_build_object('mutationId',mid,'id',target,'revision',rev,'status','committed');INSERT INTO public.poc_identity_receipts VALUES(who,mid,fp,r);INSERT INTO public.poc_identity_history VALUES(rev,who,'password',target,jsonb_build_object('mutationId',mid),clock_timestamp());UPDATE public.poc_identity_state SET revision=rev WHERE id;RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_identity_change(text,jsonb),public.poc_identity_password(text,text,text,text,uuid,integer,text) FROM PUBLIC;
