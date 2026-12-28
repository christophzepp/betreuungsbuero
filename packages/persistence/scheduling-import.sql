CREATE TABLE public.poc_schedule_imports(identity text PRIMARY KEY,source_identity text NOT NULL,care_identity text NOT NULL,original jsonb NOT NULL,imported_at timestamptz NOT NULL);
REVOKE ALL ON public.poc_schedule_imports FROM PUBLIC;
