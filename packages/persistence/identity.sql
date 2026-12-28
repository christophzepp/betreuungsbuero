-- AP22: installed state is created at installation, never in the build artifact.
CREATE TABLE public.poc_installation(id boolean PRIMARY KEY DEFAULT true CHECK(id),installation_id uuid NOT NULL DEFAULT gen_random_uuid(),environment text NOT NULL DEFAULT 'production' CHECK(environment IN('production','demo')),technical_offline_hours integer NOT NULL DEFAULT 0 CHECK(technical_offline_hours BETWEEN 0 AND 2160),technical_offline_evidence text NOT NULL DEFAULT '');
INSERT INTO public.poc_installation DEFAULT VALUES;
CREATE TABLE public.poc_identity_state(id boolean PRIMARY KEY DEFAULT true CHECK(id),revision integer NOT NULL DEFAULT 1 CHECK(revision>0));
INSERT INTO public.poc_identity_state DEFAULT VALUES;
CREATE TABLE public.poc_identity_permissions(key text PRIMARY KEY,legacy_column text,legacy_default boolean NOT NULL);
CREATE TABLE public.poc_identity_users(id text PRIMARY KEY,username text NOT NULL,display_name text NOT NULL,active boolean NOT NULL DEFAULT true,online_allowed boolean NOT NULL DEFAULT false,administrator boolean NOT NULL DEFAULT false,permissions jsonb NOT NULL DEFAULT '{}',profile jsonb NOT NULL DEFAULT '{}',password_hash text NOT NULL DEFAULT '',credential_revision integer NOT NULL DEFAULT 1,revision integer NOT NULL,legacy boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE UNIQUE INDEX poc_identity_username ON public.poc_identity_users(lower(username));
CREATE TABLE public.poc_identity_roles(id text PRIMARY KEY,name text NOT NULL,permissions jsonb NOT NULL,revision integer NOT NULL);
CREATE TABLE public.poc_identity_devices(id uuid PRIMARY KEY,owner text NOT NULL REFERENCES public.poc_identity_users(id),name text NOT NULL,type text NOT NULL CHECK(type IN('office','private')),approved boolean NOT NULL DEFAULT false,reason text NOT NULL,token_hash text UNIQUE NOT NULL,revision integer NOT NULL,registered_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_identity_sessions(id uuid PRIMARY KEY,token_hash text UNIQUE NOT NULL,actor text NOT NULL REFERENCES public.poc_identity_users(id),csrf text NOT NULL,credential_revision integer NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),last_used timestamptz NOT NULL DEFAULT clock_timestamp(),expires_at timestamptz NOT NULL);
CREATE TABLE public.poc_identity_attempts(key text PRIMARY KEY,started_at timestamptz NOT NULL DEFAULT clock_timestamp(),attempts integer NOT NULL DEFAULT 1);
CREATE TABLE public.poc_identity_receipts(actor text NOT NULL,mutation_id uuid NOT NULL,fingerprint text NOT NULL,receipt jsonb NOT NULL,PRIMARY KEY(actor,mutation_id));
CREATE TABLE public.poc_identity_history(revision integer PRIMARY KEY,actor text NOT NULL,action text NOT NULL,target text NOT NULL,summary jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_identity_imports(id uuid PRIMARY KEY,source_hash text NOT NULL,plan_hash text NOT NULL,archive jsonb NOT NULL,report jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_settings(scope text NOT NULL,kind text NOT NULL,value jsonb NOT NULL,revision integer NOT NULL,PRIMARY KEY(scope,kind));
CREATE TABLE public.poc_settings_assets(id text PRIMARY KEY,mime text NOT NULL,bytes bytea NOT NULL,sha256 text NOT NULL,revision integer NOT NULL);
CREATE TABLE public.poc_secret_values(id text NOT NULL,scope text NOT NULL CHECK(scope IN('office','user')),owner text NOT NULL,area text NOT NULL,label text NOT NULL,envelope jsonb NOT NULL,fingerprint text NOT NULL,revision integer NOT NULL,tested_at timestamptz,test_state text NOT NULL DEFAULT 'untested',PRIMARY KEY(scope,owner,id));
REVOKE ALL ON public.poc_installation,public.poc_identity_state,public.poc_identity_permissions,public.poc_identity_users,public.poc_identity_roles,public.poc_identity_devices,public.poc_identity_sessions,public.poc_identity_attempts,public.poc_identity_receipts,public.poc_identity_history,public.poc_identity_imports,public.poc_settings,public.poc_settings_assets,public.poc_secret_values FROM PUBLIC;
CREATE FUNCTION public.poc_identity_can(who text,cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT active AND online_allowed AND (administrator OR cap='login' OR coalesce((permissions->>cap)::boolean,false)) FROM public.poc_identity_users WHERE id=who),false);
$$;
CREATE FUNCTION public.poc_identity_user(who text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT (to_jsonb(u)-'password_hash'-'credential_revision')||jsonb_build_object('password_configured',u.password_hash<>'') FROM public.poc_identity_users u WHERE id=who;
$$;
CREATE FUNCTION public.poc_identity_permission_check(v jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF jsonb_typeof(v)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(v))<>(SELECT count(*) FROM public.poc_identity_permissions) OR EXISTS(SELECT 1 FROM public.poc_identity_permissions p WHERE NOT v ? p.key OR jsonb_typeof(v->p.key)<>'boolean') THEN RAISE EXCEPTION 'Permission matrix invalid' USING ERRCODE='P0422';END IF;
END $$;
CREATE FUNCTION public.poc_identity_attempt(k text,lim integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 IF k !~ '^[a-f0-9]{64}$' OR lim NOT IN(10,100) THEN RETURN false;END IF;
 DELETE FROM public.poc_identity_attempts WHERE started_at<clock_timestamp()-interval '1 day';
 IF NOT EXISTS(SELECT 1 FROM public.poc_identity_attempts WHERE key=k) AND (SELECT count(*) FROM public.poc_identity_attempts)>50000 THEN RETURN false;END IF;
 INSERT INTO public.poc_identity_attempts(key) VALUES(k) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN poc_identity_attempts.started_at<clock_timestamp()-interval '15 minutes' THEN 1 ELSE poc_identity_attempts.attempts+1 END,started_at=CASE WHEN poc_identity_attempts.started_at<clock_timestamp()-interval '15 minutes' THEN clock_timestamp() ELSE poc_identity_attempts.started_at END RETURNING attempts INTO n;
 RETURN n<=lim;
END $$;
CREATE FUNCTION public.poc_identity_credentials(name text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',id,'hash',password_hash,'credentialRevision',credential_revision) FROM public.poc_identity_users WHERE lower(username)=lower(name) AND active AND online_allowed;
$$;
CREATE FUNCTION public.poc_identity_session_create(who text,ver integer,sid uuid,token text,csrf_value text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM public.poc_identity_users WHERE id=who AND active AND online_allowed AND credential_revision=ver AND password_hash<>'' FOR SHARE;IF NOT FOUND THEN RETURN false;END IF;
 IF token !~ '^[a-f0-9]{64}$' OR csrf_value !~ '^[A-Za-z0-9_-]{43}$' THEN RETURN false;END IF;
 DELETE FROM public.poc_identity_sessions WHERE expires_at<=clock_timestamp() OR last_used<clock_timestamp()-interval '30 minutes';
 DELETE FROM public.poc_identity_sessions WHERE id IN(SELECT id FROM public.poc_identity_sessions WHERE actor=who ORDER BY created_at DESC OFFSET 19);
 INSERT INTO public.poc_identity_sessions(id,token_hash,actor,csrf,credential_revision,expires_at) VALUES(sid,token,who,csrf_value,ver,clock_timestamp()+interval '8 hours');RETURN true;
END $$;
CREATE FUNCTION public.poc_identity_session(token text,touch boolean DEFAULT true) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s public.poc_identity_sessions;u public.poc_identity_users;
BEGIN
 SELECT * INTO s FROM public.poc_identity_sessions WHERE token_hash=token AND expires_at>clock_timestamp() AND last_used>clock_timestamp()-interval '30 minutes';IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO u FROM public.poc_identity_users WHERE id=s.actor AND active AND online_allowed AND credential_revision=s.credential_revision;IF NOT FOUND THEN RETURN NULL;END IF;
 IF touch THEN UPDATE public.poc_identity_sessions SET last_used=clock_timestamp() WHERE id=s.id;END IF;
 RETURN jsonb_build_object('id',s.id,'actor',s.actor,'csrf',s.csrf,'expiresAt',s.expires_at,'user',public.poc_identity_user(s.actor));
END $$;
CREATE FUNCTION public.poc_identity_logout(token text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ DELETE FROM public.poc_identity_sessions WHERE token_hash=token; $$;
REVOKE EXECUTE ON FUNCTION public.poc_identity_can(text,text),public.poc_identity_user(text),public.poc_identity_permission_check(jsonb),public.poc_identity_attempt(text,integer),public.poc_identity_credentials(text),public.poc_identity_session_create(text,integer,uuid,text,text),public.poc_identity_session(text,boolean),public.poc_identity_logout(text) FROM PUBLIC;

CREATE FUNCTION public.poc_installation_info() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT to_jsonb(i) FROM public.poc_installation i; $$;
REVOKE EXECUTE ON FUNCTION public.poc_installation_info() FROM PUBLIC;
