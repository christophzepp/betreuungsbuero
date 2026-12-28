CREATE TABLE public.poc_file_explorer_state(actor text NOT NULL,scope text NOT NULL,revision integer NOT NULL CHECK(revision>0),settings jsonb NOT NULL,PRIMARY KEY(actor,scope));
CREATE TABLE public.poc_file_explorer_items(actor text NOT NULL,scope text NOT NULL,id uuid NOT NULL,favorite boolean,last_opened timestamptz,PRIMARY KEY(actor,scope,id));
CREATE TABLE public.poc_file_explorer_receipts(actor text NOT NULL,mutation_id uuid NOT NULL,scope text NOT NULL,fingerprint text NOT NULL,receipt jsonb NOT NULL,PRIMARY KEY(actor,mutation_id));
CREATE FUNCTION public.poc_file_explorer_read(who text,s text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.poc_file_scope(who,s,false) THEN RAISE EXCEPTION 'File scope denied' USING ERRCODE='P0403';END IF;
 SELECT jsonb_build_object('revision',revision,'settings',settings) INTO result FROM public.poc_file_explorer_state WHERE actor=who AND scope=s;
 RETURN coalesce(result,jsonb_build_object('revision',1,'settings',jsonb_build_object('layout','list','sort','id','direction','asc')));
END $$;
REVOKE ALL ON public.poc_file_explorer_state,public.poc_file_explorer_items,public.poc_file_explorer_receipts FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_file_explorer_read(text,text) FROM PUBLIC;
CREATE FUNCTION public.poc_file_explorer_receipt(who text,s text,mid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r jsonb;
BEGIN
 PERFORM public.poc_file_explorer_read(who,s);
 SELECT receipt INTO r FROM public.poc_file_explorer_receipts WHERE actor=who AND scope=s AND mutation_id=mid;
 IF r IS NULL THEN RAISE EXCEPTION 'Preference receipt missing' USING ERRCODE='P0404';END IF;RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.poc_file_explorer_receipt(text,text,uuid) FROM PUBLIC;
