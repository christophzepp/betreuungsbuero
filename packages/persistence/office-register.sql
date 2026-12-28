-- The isolated module fixtures have no identity store. Installation replaces these hooks.
CREATE OR REPLACE FUNCTION public.poc_office_register_scope(who text,k text,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT true $$;
CREATE OR REPLACE FUNCTION public.poc_office_register_case(who text,v jsonb,w boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT true $$;
CREATE OR REPLACE FUNCTION public.poc_office_register_lock(who text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN RETURN;END $$;
REVOKE ALL ON FUNCTION public.poc_office_register_scope(text,text,boolean),public.poc_office_register_case(text,jsonb,boolean),public.poc_office_register_lock(text) FROM PUBLIC;
-- Four typed office registers. Documents require current file rights, receipts finance rights.
ALTER TABLE public.poc_office_items DROP CONSTRAINT poc_office_items_kind_check;
ALTER TABLE public.poc_office_items ADD CONSTRAINT poc_office_items_kind_check CHECK(kind IN('budget','transaction','invoice','vehicle','rate','trip','qualification','inbox','document-archive','document-send','receipt'));
CREATE OR REPLACE FUNCTION public.poc_office_allowed(who text,k text,own text,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.poc_office_register_scope(who,k,w) AND coalesce((SELECT enabled AND CASE WHEN k IN('budget','transaction','receipt') THEN finance_view AND (NOT w OR finance_write) WHEN k IN('inbox','document-archive','document-send') THEN EXISTS(SELECT 1 FROM public.poc_file_grants WHERE actor=who AND can_view AND (NOT w OR can_write)) WHEN k='invoice' THEN invoice_view AND (NOT w OR invoice_write) WHEN k='vehicle' THEN own=who OR manage WHEN k='rate' THEN NOT w OR manage WHEN k='trip' THEN own=who OR mileage_approve OR manage WHEN k='qualification' THEN own=who OR qualification_all END FROM public.poc_office_grants WHERE actor=who),false);
$$;
CREATE OR REPLACE FUNCTION public.poc_office_register_validate(v jsonb) RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE k text=v->>'kind';required text[];key text;
BEGIN
 required=CASE k
 WHEN 'inbox' THEN ARRAY['kind','title','caseId','caseLabel','day','sender','filename','status','summary','retentionPaper','retentionDigital','retentionReason','aiNotes']
 WHEN 'document-archive' THEN ARRAY['kind','title','caseId','caseLabel','label','at','subject','recipient','body']
 WHEN 'document-send' THEN ARRAY['kind','title','caseId','caseLabel','at','method','recipient','subject']
 WHEN 'receipt' THEN ARRAY['kind','title','day','invoiceNumber','issuer','amount','filename','transactionId','budgetId','status','note'] END;
 IF required IS NULL OR jsonb_typeof(v)<>'object' OR NOT v ?& required OR (SELECT count(*) FROM jsonb_object_keys(v))<>cardinality(required) OR length(btrim(v->>'title')) NOT BETWEEN 1 AND 1000 OR octet_length(v::text)>500000 THEN RAISE EXCEPTION 'Invalid office register fields' USING ERRCODE='P0422';END IF;
 FOREACH key IN ARRAY required LOOP
  IF jsonb_typeof(v->key)<>'string' OR length(v->>key)>(CASE WHEN key IN('summary','retentionReason','aiNotes','body','note') THEN 10000 ELSE 1000 END) THEN RAISE EXCEPTION 'Invalid register text' USING ERRCODE='P0422';END IF;
 END LOOP;
 IF v ? 'day' AND v->>'day'<>'' AND (v->>'day' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (v->>'day')::date::text<>v->>'day') THEN RAISE EXCEPTION 'Invalid register date' USING ERRCODE='P0422';END IF;
 IF k='receipt' AND v->>'amount'<>'' AND (v->>'amount' !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$' OR v->>'amount'='-0.00') THEN RAISE EXCEPTION 'Invalid receipt amount' USING ERRCODE='P0422';END IF;
 IF k='inbox' AND (v->>'retentionPaper' NOT IN('','erforderlich','nicht_erforderlich') OR v->>'retentionDigital' NOT IN('','aufbewahren','nicht_noetig')) THEN RAISE EXCEPTION 'Invalid retention choice' USING ERRCODE='P0422';END IF;
 FOREACH key IN ARRAY ARRAY['caseId','transactionId','budgetId'] LOOP
  IF coalesce(v->>key,'')<>'' THEN PERFORM (v->>key)::uuid;END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.poc_office_register_validate(jsonb) FROM PUBLIC;
COMMENT ON FUNCTION public.poc_office_register_validate(jsonb) IS 'office-register-v1';

CREATE OR REPLACE FUNCTION public.poc_office_check(who text,i public.poc_office_items,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT i.id IS NOT NULL AND public.poc_office_register_case(who,i.value,w) AND public.poc_office_allowed(who,i.kind,i.owner,w) AND (coalesce(i.value->>'caseId','')='' OR EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id::text=i.value->>'caseId' AND (NOT w OR can_write)));
$$;
