-- AP21: office data has its own revision, capabilities and immutable publications.
CREATE TABLE public.poc_office_state(id boolean PRIMARY KEY DEFAULT true CHECK(id),revision integer NOT NULL DEFAULT 1 CHECK(revision>0));
INSERT INTO public.poc_office_state DEFAULT VALUES;
CREATE TABLE public.poc_office_grants(actor text PRIMARY KEY,display_name text NOT NULL,enabled boolean NOT NULL DEFAULT true,finance_view boolean NOT NULL DEFAULT false,finance_write boolean NOT NULL DEFAULT false,invoice_view boolean NOT NULL DEFAULT false,invoice_write boolean NOT NULL DEFAULT false,mileage_approve boolean NOT NULL DEFAULT false,qualification_all boolean NOT NULL DEFAULT false,manage boolean NOT NULL DEFAULT false,person_names boolean NOT NULL DEFAULT false);
CREATE TABLE public.poc_office_people(code text PRIMARY KEY,actor text UNIQUE REFERENCES public.poc_office_grants(actor),name text NOT NULL);
CREATE TABLE public.poc_office_items(id uuid PRIMARY KEY,owner text NOT NULL REFERENCES public.poc_office_grants(actor),kind text NOT NULL CHECK(kind IN('budget','transaction','invoice','vehicle','rate','trip','qualification')),value jsonb NOT NULL,state text NOT NULL DEFAULT 'draft',revision integer NOT NULL,number text NOT NULL DEFAULT '',total numeric(19,2) NOT NULL DEFAULT 0,snapshot jsonb,deleted boolean NOT NULL DEFAULT false,legacy boolean NOT NULL DEFAULT false);
CREATE UNIQUE INDEX poc_office_invoice_number ON public.poc_office_items(number) WHERE number<>'';
CREATE UNIQUE INDEX poc_office_bank_key ON public.poc_office_items((value->>'account'),(value->>'source'),(value->>'externalId')) WHERE kind='transaction' AND value->>'externalId'<>'';
CREATE TABLE public.poc_office_numbers(year integer PRIMARY KEY CHECK(year BETWEEN 1 AND 9999),last_value integer NOT NULL CHECK(last_value>0),style text NOT NULL CHECK(style IN('short','RE')));
CREATE TABLE public.poc_office_receipts(actor text NOT NULL,mutation_id uuid NOT NULL,fingerprint text NOT NULL,id uuid NOT NULL,receipt jsonb NOT NULL,PRIMARY KEY(actor,mutation_id));
CREATE TABLE public.poc_office_history(id uuid NOT NULL,revision integer NOT NULL,actor text NOT NULL,action text NOT NULL,item jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(id,revision));
CREATE TABLE public.poc_office_outbox(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,revision integer NOT NULL,kind text NOT NULL,item_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_office_payments(id uuid PRIMARY KEY,invoice_id uuid NOT NULL REFERENCES public.poc_office_items(id),day date NOT NULL,amount numeric(19,2) NOT NULL CHECK(amount<>0),transaction_id uuid UNIQUE REFERENCES public.poc_office_items(id),actor text NOT NULL,revision integer NOT NULL);
CREATE TABLE public.poc_office_evidence(id uuid PRIMARY KEY,item_id uuid NOT NULL REFERENCES public.poc_office_items(id),filename text NOT NULL,mime text NOT NULL,bytes bytea NOT NULL CHECK(octet_length(bytes) BETWEEN 1 AND 10485760),sha256 text NOT NULL,actor text NOT NULL,revision integer NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_office_outputs(item_id uuid PRIMARY KEY REFERENCES public.poc_office_items(id),snapshot_hash text NOT NULL,mime text NOT NULL DEFAULT 'application/pdf',bytes bytea NOT NULL,sha256 text NOT NULL,renderer text NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_office_imports(id uuid PRIMARY KEY,source_hash text NOT NULL,plan_hash text NOT NULL,raw jsonb NOT NULL,report jsonb NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE FUNCTION public.poc_office_allowed(who text,k text,own text,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT enabled AND CASE WHEN k IN('budget','transaction') THEN finance_view AND (NOT w OR finance_write) WHEN k='invoice' THEN invoice_view AND (NOT w OR invoice_write) WHEN k='vehicle' THEN own=who OR manage WHEN k='rate' THEN NOT w OR manage WHEN k='trip' THEN own=who OR mileage_approve OR manage WHEN k='qualification' THEN own=who OR qualification_all END FROM public.poc_office_grants WHERE actor=who),false);
$$;
CREATE FUNCTION public.poc_office_check(who text,i public.poc_office_items,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT i.id IS NOT NULL AND public.poc_office_allowed(who,i.kind,i.owner,w) AND (coalesce(i.value->>'caseId','')='' OR EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id::text=i.value->>'caseId' AND (NOT w OR can_write)));
$$;
CREATE FUNCTION public.poc_office_number(day text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE y integer=extract(year FROM day::date);n integer;style text;
BEGIN
 SELECT last_value+1,s.style INTO n,style FROM public.poc_office_numbers s WHERE year=y FOR UPDATE;
 IF n IS NULL THEN SELECT coalesce(max(CASE WHEN number ~ ('^RE-'||lpad(y::text,4,'0')||'-[0-9]+$') THEN split_part(number,'-',3)::integer WHEN number ~ ('^[0-9]+-'||lpad(y::text,4,'0')||'$') THEN split_part(number,'-',1)::integer ELSE 0 END),0)+1 INTO n FROM public.poc_office_items WHERE kind='invoice';style=CASE WHEN EXISTS(SELECT 1 FROM public.poc_office_items WHERE kind='invoice' AND number ~ '^RE-[0-9]{4}-[0-9]+$') THEN 'RE' ELSE 'short' END;END IF;
 -- Imported historical numbers are reservations too, including cancelled records.
 LOOP
  EXIT WHEN NOT EXISTS(SELECT 1 FROM public.poc_office_items WHERE number IN('RE-'||lpad(y::text,4,'0')||'-'||lpad(n::text,greatest(4,length(n::text)),'0'),lpad(n::text,greatest(3,length(n::text)),'0')||'-'||lpad(y::text,4,'0')));
  n=n+1;
 END LOOP;
 INSERT INTO public.poc_office_numbers VALUES(y,n,style) ON CONFLICT(year) DO UPDATE SET last_value=excluded.last_value;
 RETURN CASE WHEN style='RE' THEN 'RE-'||lpad(y::text,4,'0')||'-'||lpad(n::text,greatest(4,length(n::text)),'0') ELSE lpad(n::text,greatest(3,length(n::text)),'0')||'-'||lpad(y::text,4,'0') END;
END $$;
CREATE FUNCTION public.poc_office_stage(v jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE level text=CASE v->>'stage' WHEN 'A' THEN '1' WHEN 'B' THEN '1' WHEN 'C' THEN '2' ELSE v->>'stage' END;q text=lower(v->>'title');
BEGIN
 IF level IN('1','2') THEN RETURN jsonb_build_object('value',level,'kind','source');END IF;
 IF q ~ '(laufend|studierend|student|abgebrochen|ohne abschluss|nicht abgeschlossen|in ausbildung)' THEN RETURN jsonb_build_object('value','','kind','unresolved');END IF;
 IF q ~ '(bachelor|master|diplom|dipl\.|staatsexamen|volljurist|[mb]\.\s*(a|sc|eng)\.|abgeschlossen.*hochschulstudium)' THEN RETURN jsonb_build_object('value','2','kind','proposal');END IF;
 IF q ~ '(abgeschlossene.*ausbildung|ohne.*ausbildung|rechtsanwaltsfachangestellt|verwaltungsfachangestellt|pflegefach(kraft|mann|frau))' THEN RETURN jsonb_build_object('value','1','kind','proposal');END IF;
 RETURN jsonb_build_object('value','','kind','unresolved');
END $$;
