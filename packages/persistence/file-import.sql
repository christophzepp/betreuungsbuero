CREATE TABLE public.poc_file_imports(identity text PRIMARY KEY,source_identity text NOT NULL,care_identity text NOT NULL REFERENCES public.poc_care_imports(identity),plan jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON public.poc_file_imports FROM PUBLIC;
