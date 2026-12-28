CREATE TABLE IF NOT EXISTS public.poc_file_annotation_imports(
 identity text PRIMARY KEY,source_import text NOT NULL REFERENCES public.poc_file_imports(identity),plan jsonb NOT NULL,result jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON public.poc_file_annotation_imports FROM PUBLIC;
