CREATE TABLE public.poc_comm_contact_preferences(actor text NOT NULL,id uuid NOT NULL REFERENCES public.poc_comm_items(id),favorite boolean NOT NULL DEFAULT false,last_used_at timestamptz,PRIMARY KEY(actor,id));
REVOKE ALL ON public.poc_comm_contact_preferences FROM PUBLIC;
CREATE FUNCTION public.poc_comm_contact_preference(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rev integer;rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');prior public.poc_comm_receipts%ROWTYPE;before_value jsonb;r jsonb;
BEGIN
 SELECT revision INTO rev FROM public.poc_comm_state WHERE id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.poc_comm_items WHERE id=rid AND NOT deleted AND value->>'kind'='contact' AND public.poc_comm_allowed(who,rid,false)) THEN RAISE EXCEPTION 'Contact unavailable' USING ERRCODE='P0404'; END IF;
 SELECT * INTO prior FROM public.poc_comm_receipts WHERE actor=who AND mutation_id=mid;
 IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480'; END IF;RETURN prior.receipt; END IF;
 IF (c->>'expectedRevision')::integer IS DISTINCT FROM rev THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='P0412'; END IF;
 IF rev>=2147483647 OR mid IS NULL OR c->>'action' IS DISTINCT FROM 'contactPreference' OR jsonb_typeof(c->'favorite') IS DISTINCT FROM 'boolean' OR jsonb_typeof(c->'used') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid preference' USING ERRCODE='P0422'; END IF;
 SELECT to_jsonb(p) INTO before_value FROM public.poc_comm_contact_preferences p WHERE actor=who AND id=rid;
 INSERT INTO public.poc_comm_contact_preferences(actor,id,favorite,last_used_at) VALUES(who,rid,(c->>'favorite')::boolean,CASE WHEN (c->>'used')::boolean THEN clock_timestamp() ELSE NULL END) ON CONFLICT(actor,id) DO UPDATE SET favorite=excluded.favorite,last_used_at=coalesce(excluded.last_used_at,poc_comm_contact_preferences.last_used_at);
 UPDATE public.poc_comm_state SET revision=rev+1 WHERE id;r=jsonb_build_object('id',rid,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 INSERT INTO public.poc_comm_receipts VALUES(who,mid,fp,r);
 INSERT INTO public.poc_comm_history(revision,actor,mutation_id,action,id,before_value,after_value) SELECT rev+1,who,mid,'contactPreference',rid,before_value,to_jsonb(p) FROM public.poc_comm_contact_preferences p WHERE actor=who AND id=rid;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_contact_preference(text,jsonb) FROM PUBLIC;
