CREATE TABLE public.poc_comm_imports(identity text PRIMARY KEY,source_identity text NOT NULL,care_identity text NOT NULL,plan jsonb NOT NULL,imported_at timestamptz NOT NULL);
REVOKE ALL ON public.poc_comm_imports FROM PUBLIC;
