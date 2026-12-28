BEGIN;
CREATE FUNCTION public.poc_finance_documentation(who text,cid uuid,identity uuid,legacy_id text,fields jsonb,mutation uuid,retire boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; source_key text; matches integer; existing uuid;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 IF identity IS NULL OR mutation IS NULL OR retire IS NULL THEN RAISE EXCEPTION 'Invalid mirror' USING ERRCODE='P0422'; END IF;
 source_key='care:cash:'||identity::text;
 SELECT entry_id INTO existing FROM public.poc_care_mirrors WHERE case_id=cid AND source=source_key;
 IF existing IS NULL AND legacy_id IS NOT NULL THEN
  SELECT count(*) INTO matches FROM public.poc_documentation WHERE case_id=cid AND data#>>'{_autoDoku,sourceModule}'='cash' AND data#>>'{_autoDoku,sourceId}'=legacy_id AND data#>>'{_autoDoku,action}'='booked';
  IF matches>1 THEN RAISE EXCEPTION 'Ambiguous legacy cash documentation' USING ERRCODE='P0422'; END IF;
  SELECT id INTO existing FROM public.poc_documentation WHERE case_id=cid AND data#>>'{_autoDoku,sourceModule}'='cash' AND data#>>'{_autoDoku,sourceId}'=legacy_id AND data#>>'{_autoDoku,action}'='booked';
  IF existing IS NOT NULL THEN INSERT INTO public.poc_care_mirrors VALUES(cid,source_key,existing); END IF;
 END IF;
 IF retire THEN PERFORM public.poc_care_retire_mirror(who,cid,source_key,mutation);
 ELSE PERFORM public.poc_care_mirror(who,cid,source_key,NULL,identity,fields,mutation); END IF;
END $$;
REVOKE ALL ON FUNCTION public.poc_finance_documentation(text,uuid,uuid,text,jsonb,uuid,boolean) FROM PUBLIC;
COMMIT;
