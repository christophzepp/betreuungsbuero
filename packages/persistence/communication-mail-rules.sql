CREATE TABLE public.poc_comm_mail_watches(account_id uuid PRIMARY KEY REFERENCES public.poc_comm_items(id),actor text NOT NULL,folder text NOT NULL,enabled boolean NOT NULL,next_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_comm_mail_rule_hits(id uuid PRIMARY KEY REFERENCES public.poc_comm_items(id),rule_id uuid NOT NULL REFERENCES public.poc_comm_items(id),mutation_id uuid NOT NULL);
ALTER TABLE public.poc_comm_mail_cursors ADD COLUMN initialized boolean NOT NULL DEFAULT false;
REVOKE ALL ON public.poc_comm_mail_watches,public.poc_comm_mail_rule_hits FROM PUBLIC;
CREATE FUNCTION public.poc_comm_mail_rule_matches(v jsonb,m jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE v->>'matchOp'
 WHEN 'equals' THEN CASE WHEN v->>'matchField'='subject' THEN lower(btrim(m->>'subject'))=lower(btrim(v->>'matchValue')) ELSE EXISTS(SELECT 1 FROM jsonb_array_elements_text(m->(v->>'matchField')) x WHERE lower(btrim(x))=lower(btrim(v->>'matchValue'))) END
 WHEN 'domain' THEN v->>'matchField'<>'subject' AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(m->(v->>'matchField')) x WHERE lower(split_part(x,'@',2))=lower(ltrim(btrim(v->>'matchValue'),'@')) OR right(lower(split_part(x,'@',2)),length(ltrim(btrim(v->>'matchValue'),'@'))+1)='.'||lower(ltrim(btrim(v->>'matchValue'),'@')))
 ELSE strpos(lower(CASE WHEN v->>'matchField'='subject' THEN m->>'subject' ELSE coalesce((SELECT string_agg(x,' ') FROM jsonb_array_elements_text(m->(v->>'matchField')) x),'') END),lower(btrim(v->>'matchValue')))>0 END;
$$;
CREATE FUNCTION public.poc_comm_mail_watch_take(n integer) RETURNS TABLE(id uuid,actor text,folder text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF n NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid worker limit';END IF;
 RETURN QUERY WITH picked AS(SELECT w.account_id FROM public.poc_comm_mail_watches w JOIN public.poc_comm_items a ON a.id=w.account_id WHERE w.enabled AND w.next_at<=clock_timestamp() AND NOT a.deleted AND a.value->'data'->>'enabled'='true' AND public.poc_comm_allowed(w.actor,a.id,true) ORDER BY w.next_at,w.account_id LIMIT n FOR UPDATE OF w SKIP LOCKED) UPDATE public.poc_comm_mail_watches w SET next_at=clock_timestamp()+interval '60 seconds' FROM picked p WHERE p.account_id=w.account_id RETURNING w.account_id,w.actor,w.folder;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_mail_rule_matches(jsonb,jsonb),public.poc_comm_mail_watch_take(integer) FROM PUBLIC;
