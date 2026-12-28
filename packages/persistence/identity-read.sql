CREATE FUNCTION public.poc_identity_self(who text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NOT public.poc_identity_can(who,'login') THEN RAISE EXCEPTION 'Login required' USING ERRCODE='P0403';END IF;RETURN public.poc_identity_user(who);END $$;
CREATE FUNCTION public.poc_identity_admin(who text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT public.poc_identity_can(who,'administrator') THEN RAISE EXCEPTION 'Administration denied' USING ERRCODE='P0403';END IF;
 IF (SELECT count(*) FROM public.poc_identity_users)>1000 OR (SELECT count(*) FROM public.poc_access)>100000 THEN RAISE EXCEPTION 'Administrative export limit' USING ERRCODE='P0422';END IF;
 RETURN jsonb_build_object('revision',(SELECT revision FROM public.poc_identity_state),'users',coalesce((SELECT jsonb_agg(public.poc_identity_user(id) ORDER BY username) FROM public.poc_identity_users),'[]'),'roles',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY name) FROM public.poc_identity_roles r),'[]'),'devices',coalesce((SELECT jsonb_agg(to_jsonb(d)-'token_hash' ORDER BY registered_at) FROM public.poc_identity_devices d),'[]'),'cases',coalesce((SELECT jsonb_agg(jsonb_build_object('actor',actor,'caseId',case_id,'canWrite',can_write) ORDER BY actor,case_id) FROM public.poc_access),'[]'),'history',coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY revision DESC) FROM (SELECT * FROM public.poc_identity_history ORDER BY revision DESC LIMIT 500) h),'[]'));
END $$;
CREATE FUNCTION public.poc_identity_receipt(who text,mid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NOT public.poc_identity_can(who,'login') THEN RAISE EXCEPTION 'Login required' USING ERRCODE='P0403';END IF;RETURN (SELECT receipt FROM public.poc_identity_receipts WHERE actor=who AND mutation_id=mid);END $$;
CREATE FUNCTION public.poc_identity_device_register(who text,rid uuid,label text,kind text,token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;item jsonb;
BEGIN
 SELECT revision+1 INTO rev FROM public.poc_identity_state WHERE id FOR UPDATE;
 IF NOT public.poc_identity_can(who,'login') OR length(label) NOT BETWEEN 1 AND 200 OR kind NOT IN('office','private') OR token !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Device invalid' USING ERRCODE='P0403';END IF;
 SELECT to_jsonb(d)-'token_hash' INTO item FROM public.poc_identity_devices d WHERE id=rid AND owner=who AND token_hash=token;IF FOUND THEN RETURN item;END IF;
 IF (SELECT count(*) FROM public.poc_identity_devices WHERE owner=who)>=20 THEN RAISE EXCEPTION 'Device limit' USING ERRCODE='P0422';END IF;
 INSERT INTO public.poc_identity_devices(id,owner,name,type,reason,token_hash,revision) VALUES(rid,who,label,kind,'Freigabe ausstehend',token,rev) RETURNING to_jsonb(poc_identity_devices)-'token_hash' INTO item;
 INSERT INTO public.poc_identity_history VALUES(rev,who,'device-register',rid::text,jsonb_build_object('name',label,'type',kind),clock_timestamp());UPDATE public.poc_identity_state SET revision=rev WHERE id;RETURN item;
END $$;
CREATE FUNCTION public.poc_identity_device(who text,token text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT to_jsonb(d)-'token_hash' FROM public.poc_identity_devices d WHERE owner=who AND token_hash=token AND public.poc_identity_can(who,'login');
$$;
REVOKE EXECUTE ON FUNCTION public.poc_identity_self(text),public.poc_identity_admin(text),public.poc_identity_receipt(text,uuid),public.poc_identity_device_register(text,uuid,text,text,text),public.poc_identity_device(text,text) FROM PUBLIC;
