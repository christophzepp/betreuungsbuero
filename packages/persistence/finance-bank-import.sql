BEGIN;
CREATE TABLE public.poc_bank_imports(identity text PRIMARY KEY CHECK(identity ~ '^[a-f0-9]{64}$'),source_identity text NOT NULL,care_identity text NOT NULL REFERENCES public.poc_care_imports(identity),plan jsonb NOT NULL,at timestamptz NOT NULL);
CREATE TABLE public.poc_bank_import_accounts(import_identity text NOT NULL REFERENCES public.poc_bank_imports(identity) DEFERRABLE INITIALLY DEFERRED,legacy_id text NOT NULL,case_id uuid NOT NULL REFERENCES public.poc_cases(id),account_id uuid NOT NULL,original jsonb NOT NULL,provider_key text NOT NULL REFERENCES public.poc_bank_bindings(provider_key),PRIMARY KEY(import_identity,legacy_id));
REVOKE ALL ON public.poc_bank_imports,public.poc_bank_import_accounts FROM PUBLIC;
COMMIT;
