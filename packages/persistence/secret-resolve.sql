CREATE FUNCTION public.poc_secret_resolve(who text,rid text,a text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE row public.poc_secret_values;
BEGIN
 IF NOT public.poc_secret_use(who,a) THEN RAISE EXCEPTION 'Provider denied' USING ERRCODE='P0403';END IF;
 SELECT * INTO row FROM public.poc_secret_values WHERE id=rid AND area=a AND ((scope='user' AND owner=who) OR (scope='office' AND owner='office')) ORDER BY CASE WHEN scope='user' THEN 0 ELSE 1 END LIMIT 1;IF NOT FOUND THEN RETURN NULL;END IF;RETURN to_jsonb(row);
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_secret_resolve(text,text,text) FROM PUBLIC;
