-- Finance owns these mirrors; the scheduling store owns their identities and future publication.
CREATE TABLE public.poc_finance_followups(case_id uuid NOT NULL REFERENCES public.poc_cases(id),source_id text NOT NULL,section text NOT NULL,id uuid NOT NULL,generated jsonb NOT NULL,active boolean NOT NULL,PRIMARY KEY(case_id,source_id,section),UNIQUE(case_id,section,id));
CREATE TABLE public.poc_finance_followup_history(case_id uuid NOT NULL,mutation_id uuid NOT NULL,section text NOT NULL,before_value jsonb,after_value jsonb,PRIMARY KEY(case_id,mutation_id,section));
REVOKE ALL ON public.poc_finance_followups,public.poc_finance_followup_history FROM PUBLIC;
CREATE FUNCTION public.poc_finance_followups_apply(who text,cid uuid,mutation uuid,source text,mirrors jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.poc_finance_history%ROWTYPE; sid text; old public.poc_finance_followups%ROWTYPE; current_value jsonb; fresh jsonb; ident uuid;
BEGIN
 SELECT * INTO h FROM public.poc_finance_history WHERE case_id=cid AND mutation_id=mutation AND actor=who AND section IN ('debts','payments');
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.poc_cases WHERE id=cid AND revision=h.revision FOR UPDATE) THEN RAISE EXCEPTION 'Finance change required' USING ERRCODE='P0460'; END IF;
 IF source IS NULL OR source='' OR jsonb_typeof(mirrors) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(mirrors) k WHERE k NOT IN ('linked-deadlines','linked-tasks','linked-calendar')) THEN RAISE EXCEPTION 'Invalid mirrors' USING ERRCODE='P0422'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(h.after_value->'schuldenregulierung','[]')||coalesce(h.before_value->'schuldenregulierung','[]')) d WHERE coalesce(d->>'id',d->>'__sfCareIdentity')=source) THEN RAISE EXCEPTION 'Missing source' USING ERRCODE='P0422'; END IF;
 FOREACH sid IN ARRAY ARRAY['linked-deadlines','linked-tasks','linked-calendar'] LOOP
  SELECT * INTO old FROM public.poc_finance_followups WHERE case_id=cid AND source_id=source AND section=sid;
  current_value=NULL;
  IF old.id IS NOT NULL THEN
   SELECT data INTO current_value FROM public.poc_care_followups WHERE case_id=cid AND section=sid AND id=old.id FOR UPDATE;
   IF old.active AND (current_value IS NULL OR EXISTS(SELECT 1 FROM jsonb_each(old.generated) f WHERE current_value->f.key IS DISTINCT FROM f.value)) THEN RAISE EXCEPTION 'Follow-up independently modified' USING ERRCODE='P0460'; END IF;
  END IF;
  fresh=mirrors->sid;ident=coalesce(old.id,gen_random_uuid());
  IF fresh IS NOT NULL THEN
   IF jsonb_typeof(fresh)<>'object' OR coalesce(fresh->>'title','')='' OR public.poc_care_day(coalesce(fresh->>'dueDate',fresh->>'date')) IS NULL OR sid='linked-calendar' AND fresh->>'status'<>'draft' THEN RAISE EXCEPTION 'Invalid follow-up' USING ERRCODE='P0422'; END IF;
   fresh=coalesce(current_value,'{}')||fresh||jsonb_build_object('id',ident,'__sfCareIdentity',ident,'__sfFinanceSource',source,'__sfCareSource','finance:debt:'||source);
   INSERT INTO public.poc_care_followups VALUES(cid,sid,ident,fresh) ON CONFLICT(case_id,section,id) DO UPDATE SET data=excluded.data;
   INSERT INTO public.poc_finance_followups VALUES(cid,source,sid,ident,mirrors->sid,true) ON CONFLICT(case_id,source_id,section) DO UPDATE SET generated=excluded.generated,active=true;
  ELSIF old.id IS NOT NULL THEN
   DELETE FROM public.poc_care_followups WHERE case_id=cid AND section=sid AND id=old.id;
   UPDATE public.poc_finance_followups SET active=false WHERE case_id=cid AND source_id=source AND section=sid;
  END IF;
  IF current_value IS DISTINCT FROM fresh THEN INSERT INTO public.poc_finance_followup_history VALUES(cid,mutation,sid,current_value,fresh); END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.poc_finance_followups_apply(text,uuid,uuid,text,jsonb) FROM PUBLIC;
