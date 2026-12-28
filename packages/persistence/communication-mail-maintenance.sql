CREATE FUNCTION public.poc_comm_mail_expired(p jsonb,m jsonb) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(p->>'maintenanceEnabled'='true' AND nullif(m->>'receivedAt','')::timestamptz<clock_timestamp()-make_interval(days=>CASE WHEN m->>'folder'=p->>'trashFolder' AND (p->>'trashRetentionDays')::integer>0 THEN (p->>'trashRetentionDays')::integer WHEN m->>'folder'=p->>'junkFolder' AND (p->>'junkRetentionDays')::integer>0 THEN (p->>'junkRetentionDays')::integer ELSE NULL END),false);
$$;
CREATE FUNCTION public.poc_comm_mail_expire_cache(who text,rid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;p jsonb;n integer;mid uuid=gen_random_uuid();
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;SELECT value->'data'->'preferences' INTO p FROM public.poc_comm_items WHERE id=rid AND NOT deleted AND value->>'kind'='account' AND value->'data'->>'enabled'='true' AND public.poc_comm_allowed(who,id,true) FOR SHARE;
 IF p IS NULL OR p->>'maintenanceEnabled'<>'true' OR coalesce((p->>'cacheRetentionDays')::integer,0)<=0 THEN RETURN;END IF;
 WITH chosen AS(SELECT id FROM public.poc_comm_items WHERE value->>'kind'='mail' AND value->'data'->>'accountId'=rid::text AND NOT deleted AND value->'data'->>'cacheExpired' IS DISTINCT FROM 'true' AND coalesce(nullif(value->'data'->>'cachedAt','')::timestamptz,updated_at)<clock_timestamp()-make_interval(days=>(p->>'cacheRetentionDays')::integer) AND NOT EXISTS(SELECT 1 FROM public.poc_comm_mail_operations op WHERE op.id=poc_comm_items.id AND op.status='unknown') ORDER BY updated_at,id LIMIT 100 FOR UPDATE)
 UPDATE public.poc_comm_items i SET value=jsonb_set(jsonb_set(jsonb_set(i.value,'{data,message,text}','""'),'{data,message,html}','""'),'{data,cacheExpired}','true'),updated_at=clock_timestamp() FROM chosen c WHERE i.id=c.id;
 GET DIAGNOSTICS n=ROW_COUNT;IF n=0 THEN RETURN;END IF;
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) VALUES(rev+1,who,mid,'mailCacheExpired',rid,NULL,jsonb_build_object('previewsExpired',n));INSERT INTO public.poc_comm_outbox(revision,id) VALUES(rev+1,rid);
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_mail_expired(jsonb,jsonb),public.poc_comm_mail_expire_cache(text,uuid) FROM PUBLIC;
CREATE TABLE public.poc_comm_mail_maintenance(account_id uuid PRIMARY KEY REFERENCES public.poc_comm_items(id),next_at timestamptz NOT NULL DEFAULT '-infinity');
REVOKE ALL ON public.poc_comm_mail_maintenance FROM PUBLIC;
CREATE FUNCTION public.poc_comm_mail_maintenance_take(n integer) RETURNS TABLE(id uuid,actor text,p jsonb) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF n NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid maintenance limit';END IF;
 INSERT INTO public.poc_comm_mail_maintenance(account_id) SELECT a.id FROM public.poc_comm_items a WHERE a.value->>'kind'='account' AND NOT a.deleted AND a.value->'data'->>'enabled'='true' AND a.value->'data'->'preferences'->>'maintenanceEnabled'='true' ON CONFLICT DO NOTHING;
 RETURN QUERY WITH picked AS(SELECT w.account_id FROM public.poc_comm_mail_maintenance w JOIN public.poc_comm_items a ON a.id=w.account_id WHERE w.next_at<=clock_timestamp() AND NOT a.deleted AND a.value->'data'->>'enabled'='true' AND a.value->'data'->'preferences'->>'maintenanceEnabled'='true' AND public.poc_comm_allowed(a.owner,a.id,true) ORDER BY w.next_at,w.account_id LIMIT n FOR UPDATE OF w SKIP LOCKED), changed AS(UPDATE public.poc_comm_mail_maintenance w SET next_at=clock_timestamp()+interval '60 seconds' FROM picked x WHERE w.account_id=x.account_id RETURNING w.account_id) SELECT a.id,a.owner,a.value->'data'->'preferences' FROM changed c JOIN public.poc_comm_items a ON a.id=c.account_id;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_mail_maintenance_take(integer) FROM PUBLIC;
