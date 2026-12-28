-- Same fail-closed scope rule with a native UUID lookup on (actor,case_id).
-- Guard the cast: direct callers historically received false for noncanonical scopes.
CREATE OR REPLACE FUNCTION public.poc_file_scope(who text,s text,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_file_grants WHERE actor=who AND can_view AND (NOT w OR can_write)) AND (s='office' OR EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id=CASE WHEN s ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s::uuid END AND (NOT w OR can_write)));
$$;
COMMENT ON FUNCTION public.poc_file_scope(text,text,boolean) IS 'file-scope-uuid-v1';

-- Avoid rechecking every remaining item for each continuation page. Keep
-- poc_file_allowed and per-file visibility checks in the read query.
CREATE INDEX IF NOT EXISTS poc_file_items_parent_page
  ON public.poc_file_items (scope, (value->>'parentId'), deleted, id);
DO $check$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
   JOIN pg_am am ON am.oid=c.relam
   WHERE i.indexrelid='public.poc_file_items_parent_page'::regclass
   AND i.indrelid='public.poc_file_items'::regclass
   AND am.amname='btree' AND i.indisvalid AND i.indisready AND NOT i.indisunique
   AND i.indpred IS NULL AND i.indnatts=4 AND i.indnkeyatts=4
   AND pg_get_indexdef(i.indexrelid) =
     'CREATE INDEX poc_file_items_parent_page ON public.poc_file_items USING btree (scope, ((value ->> ''parentId''::text)), deleted, id)'
 ) THEN RAISE EXCEPTION 'FILE_PARENT_PAGE_INDEX_MISMATCH'; END IF;
END
$check$;
