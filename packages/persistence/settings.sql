CREATE FUNCTION public.poc_settings_read(who text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT public.poc_identity_can(who,'login') THEN RAISE EXCEPTION 'Login required' USING ERRCODE='P0403';END IF;
 RETURN jsonb_build_object('canOffline',public.poc_identity_can(who,'useFieldService'),'revision',(SELECT revision FROM public.poc_identity_state),'installation',(SELECT to_jsonb(i) FROM public.poc_installation i),'values',coalesce((SELECT jsonb_object_agg(kind,value) FROM public.poc_settings WHERE scope='office'),'{}'),'personalTheme',(SELECT value FROM public.poc_settings WHERE scope=who AND kind='theme'),'logo',(SELECT jsonb_build_object('mime',mime,'sha256',sha256,'bytes',octet_length(bytes)) FROM public.poc_settings_assets WHERE id='logo'));
END $$;
CREATE FUNCTION public.poc_settings_logo(who text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('mime',mime,'sha256',sha256,'data',encode(bytes,'base64')) FROM public.poc_settings_assets WHERE id='logo' AND public.poc_identity_can(who,'login');
$$;
CREATE FUNCTION public.poc_settings_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;k text=c->>'kind';s text=c->>'scope';v jsonb=c->'value';mid uuid=(c->>'mutationId')::uuid;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');prior public.poc_identity_receipts;r jsonb;b bytea;
BEGIN
 SELECT revision INTO rev FROM public.poc_identity_state WHERE id FOR UPDATE;
 PERFORM 1 FROM public.poc_identity_users WHERE id=who AND active AND online_allowed FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Login required' USING ERRCODE='P0403';END IF;
 IF NOT ((s=who AND k='theme') OR (s='office' AND public.poc_identity_can(who,CASE WHEN k IN('profile','letterhead','logo') THEN 'manageOfficeProfile' ELSE 'administrator' END))) THEN RAISE EXCEPTION 'Settings denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO prior FROM public.poc_identity_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF fp<>prior.fingerprint THEN RAISE EXCEPTION 'Mutation changed' USING ERRCODE='P0490';END IF;RETURN prior.receipt;END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;rev=rev+1;
 IF k='policy' THEN
  IF (v->>'offlineHours')::integer>(SELECT technical_offline_hours FROM public.poc_installation) OR ((v->>'offlineHours')::integer>0 AND btrim(v->>'offlineEvidence')='') THEN RAISE EXCEPTION 'Offline proof missing' USING ERRCODE='P0422';END IF;
  IF v->>'operatingProfile'='enhanced' AND btrim(v->>'operatingEvidence')='' THEN RAISE EXCEPTION 'Operating proof missing' USING ERRCODE='P0422';END IF;
 END IF;
 IF k='logo' THEN
  IF v='null'::jsonb THEN DELETE FROM public.poc_settings_assets WHERE id='logo';ELSE
   b=decode(v->>'data','base64');IF octet_length(b)>1048576 OR octet_length(b)<20 OR v->>'mime' NOT IN('image/png','image/jpeg') OR encode(sha256(b),'hex')<>v->>'sha256' THEN RAISE EXCEPTION 'Logo invalid' USING ERRCODE='P0422';END IF;
   INSERT INTO public.poc_settings_assets VALUES('logo',v->>'mime',b,v->>'sha256',rev) ON CONFLICT(id) DO UPDATE SET mime=excluded.mime,bytes=excluded.bytes,sha256=excluded.sha256,revision=excluded.revision;
  END IF;
 ELSIF k IN('profile','letterhead','theme','timeZone','policy') THEN INSERT INTO public.poc_settings VALUES(s,k,v,rev) ON CONFLICT(scope,kind) DO UPDATE SET value=excluded.value,revision=excluded.revision;
 ELSE RAISE EXCEPTION 'Settings kind invalid' USING ERRCODE='P0422';END IF;
 r=jsonb_build_object('mutationId',mid,'id',k,'revision',rev,'status','committed');INSERT INTO public.poc_identity_receipts VALUES(who,mid,fp,r);
 INSERT INTO public.poc_identity_history VALUES(rev,who,'settings',s||':'||k,jsonb_build_object('mutationId',mid,'value',CASE WHEN k='logo' AND v<>'null'::jsonb THEN v-'data' ELSE v END),clock_timestamp());UPDATE public.poc_identity_state SET revision=rev WHERE id;RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_settings_read(text),public.poc_settings_logo(text),public.poc_settings_change(text,jsonb) FROM PUBLIC;
