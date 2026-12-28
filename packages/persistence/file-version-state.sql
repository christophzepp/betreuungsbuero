CREATE TABLE public.poc_file_version_state(scope text PRIMARY KEY,revision bigint NOT NULL CHECK(revision>0));
CREATE FUNCTION public.poc_file_version_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s text;
BEGIN
 IF TG_TABLE_NAME='poc_documents' THEN
  s=CASE WHEN TG_OP='DELETE' THEN OLD.case_id::text ELSE NEW.case_id::text END;
  IF TG_OP='UPDATE' AND NEW.head IS NOT DISTINCT FROM OLD.head THEN RETURN NEW;END IF;
 ELSE
  s='office';IF TG_OP='UPDATE' AND NEW.version_id IS NOT DISTINCT FROM OLD.version_id THEN RETURN NEW;END IF;
 END IF;
 INSERT INTO public.poc_file_version_state(scope,revision) VALUES(s,1) ON CONFLICT(scope) DO UPDATE SET revision=public.poc_file_version_state.revision+1;
 RETURN NULL;
END $$;
CREATE TRIGGER poc_file_document_version AFTER INSERT OR UPDATE OF head OR DELETE ON public.poc_documents FOR EACH ROW EXECUTE FUNCTION public.poc_file_version_changed();
CREATE TRIGGER poc_file_office_version AFTER INSERT OR UPDATE OF version_id OR DELETE ON public.poc_file_office_heads FOR EACH ROW EXECUTE FUNCTION public.poc_file_version_changed();
REVOKE ALL ON public.poc_file_version_state FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_file_version_changed() FROM PUBLIC;
