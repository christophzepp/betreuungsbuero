-- Additive AP14 schema. The AP03 base and AP10 isolated migration schema stay immutable.
BEGIN;
ALTER TABLE public.poc_cases ADD COLUMN catalog_file_number text NOT NULL DEFAULT '' CHECK(public.poc_utf16_length(catalog_file_number)<=100);
ALTER TABLE public.poc_cases ADD COLUMN catalog_archived_at timestamptz;
CREATE TABLE public.poc_case_managers(actor text PRIMARY KEY);
REVOKE ALL ON public.poc_case_managers FROM PUBLIC;
CREATE INDEX poc_access_actor_case ON public.poc_access(actor,case_id) INCLUDE(can_write);
CREATE INDEX poc_cases_archive_id ON public.poc_cases(catalog_archived_at,id);
CREATE FUNCTION public.poc_catalog_case(id uuid) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT id <> ALL(ARRAY['de300001-0000-4000-8000-000000000001','de300002-0000-4000-8000-000000000002',
 'de300003-0000-4000-8000-000000000003','de300004-0000-4000-8000-000000000004','de300005-0000-4000-8000-000000000005']::uuid[])
$$;
CREATE FUNCTION public.poc_lock_case_manager(who text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM public.poc_case_managers WHERE actor=who FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Case management denied' USING ERRCODE='P0403'; END IF;
END $$;
CREATE FUNCTION public.poc_create_case(who text, cid uuid, title text, file_number text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM public.poc_lock_case_manager(who);
 IF NOT public.poc_catalog_case(cid) OR cid IS NULL OR title IS NULL OR length(btrim(title))=0 OR public.poc_utf16_length(title)>200 OR file_number IS NULL OR public.poc_utf16_length(file_number)>100
 OR title ~ '[[:cntrl:]]' OR file_number ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Invalid case' USING ERRCODE='P0422'; END IF;
 INSERT INTO public.poc_cases(id,title,data,catalog_file_number) VALUES(cid,title,'{"healthInfo":{"notes":""}}'::jsonb,file_number);
 INSERT INTO public.poc_access(actor,case_id,can_write) VALUES(who,cid,true);
END $$;
CREATE FUNCTION public.poc_change_case(who text, cid uuid, expected integer, name text, file_number text, archived boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed boolean; result integer;
BEGIN
 SELECT can_write INTO allowed FROM public.poc_lock_grant(who,cid);
 IF allowed IS NULL OR NOT public.poc_catalog_case(cid) THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0404'; END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Denied' USING ERRCODE='P0403'; END IF;
 PERFORM public.poc_lock_case_manager(who);
 IF expected IS NULL THEN RAISE EXCEPTION 'Revision missing' USING ERRCODE='P0428'; END IF;
 IF expected=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 IF expected<1 OR name IS NULL OR length(btrim(name))=0 OR public.poc_utf16_length(name)>200 OR file_number IS NULL OR public.poc_utf16_length(file_number)>100 OR archived IS NULL
 OR name ~ '[[:cntrl:]]' OR file_number ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Invalid case' USING ERRCODE='P0422'; END IF;
 UPDATE public.poc_cases SET title=name,catalog_file_number=file_number,
 catalog_archived_at=CASE WHEN archived THEN coalesce(catalog_archived_at,clock_timestamp()) ELSE NULL END,revision=revision+1
 WHERE id=cid AND revision=expected RETURNING revision INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.poc_lock_case_manager(text),public.poc_create_case(text,uuid,text,text),public.poc_change_case(text,uuid,integer,text,text,boolean) FROM PUBLIC;
COMMIT;
