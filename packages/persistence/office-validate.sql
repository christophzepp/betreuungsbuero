CREATE FUNCTION public.poc_office_validate(v jsonb) RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE k text=v->>'kind';required text[];key text;x jsonb;
BEGIN
 IF k IN('inbox','document-archive','document-send','receipt') THEN PERFORM public.poc_office_register_validate(v);RETURN;END IF;
 required=CASE k
 WHEN 'budget' THEN ARRAY['kind','title','direction','partner','frequency','amount','monthly','day','account','personCode','note']
 WHEN 'transaction' THEN ARRAY['kind','title','day','amount','counterparty','account','source','externalId','budgetId','note']
 WHEN 'invoice' THEN ARRAY['kind','title','recipient','issuer','day','due','from','through','caseId','caseLabel','reportId','qualificationId','stage','overrideReason','amountReason','note','lines','calculation']
 WHEN 'vehicle' THEN ARRAY['kind','title','model','holder','active','note']
 WHEN 'rate' THEN ARRAY['kind','title','from','through','amount']
 WHEN 'trip' THEN ARRAY['kind','title','day','vehicleId','caseId','caseLabel','start','destination','kilometers','overrideAmount','overrideReason','note']
 WHEN 'qualification' THEN ARRAY['kind','title','from','through','stage','stageNote','hours','tasks','note','trainings'] END;
 IF required IS NULL OR jsonb_typeof(v)<>'object' OR NOT v ?& required OR (SELECT count(*) FROM jsonb_object_keys(v))<>cardinality(required) OR length(btrim(v->>'title')) NOT BETWEEN 1 AND 1000 OR octet_length(v::text)>500000 THEN RAISE EXCEPTION 'Invalid office fields' USING ERRCODE='P0422';END IF;
 FOREACH key IN ARRAY required LOOP
  IF key NOT IN('lines','trainings','calculation') AND (jsonb_typeof(v->key)<>'string' OR length(v->>key)>10000) THEN RAISE EXCEPTION 'Invalid field type' USING ERRCODE='P0422';END IF;
 END LOOP;
 FOREACH key IN ARRAY ARRAY['amount','monthly','kilometers','overrideAmount','hours'] LOOP
  IF v ? key AND v->>key<>'' AND (v->>key !~ '^-?(0|[1-9][0-9]{0,14})\.[0-9]{2}$' OR v->>key='-0.00') THEN RAISE EXCEPTION 'Invalid decimal' USING ERRCODE='P0422';END IF;
 END LOOP;
 FOREACH key IN ARRAY ARRAY['from','through','day','due'] LOOP
  IF v ? key AND v->>key<>'' AND (v->>key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (v->>key)::date::text<>v->>key) THEN RAISE EXCEPTION 'Invalid date' USING ERRCODE='P0422';END IF;
 END LOOP;
 IF v->>'through'<>'' AND v->>'from'>v->>'through' OR v->>'due'<>'' AND v->>'due'<v->>'day' OR k IN('invoice','trip','transaction') AND v->>'day'='' OR k IN('qualification','rate') AND v->>'from'='' THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='P0422';END IF;
 IF k IN('budget','transaction') AND v->>'account' NOT IN('geschaeftlich','privat') OR k='budget' AND (v->>'direction' NOT IN('ausgabe','einnahme') OR v->>'frequency' NOT IN('monatlich','jaehrlich','halbjaehrlich','einmalig') OR v->>'amount'='') OR k IN('budget','rate') AND (v->>'amount'='' OR (v->>'amount')::numeric<0) THEN RAISE EXCEPTION 'Invalid accounting value' USING ERRCODE='P0422';END IF;
 IF k='transaction' AND (v->>'amount'='' OR (v->>'source'='')<>(v->>'externalId'='')) OR k='vehicle' AND v->>'active' NOT IN('aktiv','inaktiv') OR k='qualification' AND v->>'stage' NOT IN('','A','B','C','1','2') THEN RAISE EXCEPTION 'Invalid office choice' USING ERRCODE='P0422';END IF;
 IF k='invoice' THEN
  IF jsonb_typeof(v->'lines')<>'array' OR jsonb_array_length(v->'lines') NOT BETWEEN 1 AND 100 OR btrim(v->>'recipient')='' OR btrim(v->>'issuer')='' OR v->>'stage' NOT IN('','1','2') THEN RAISE EXCEPTION 'Invalid invoice' USING ERRCODE='P0422';END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(v->'lines') LOOP
   IF jsonb_typeof(x)<>'object' OR NOT x ?& ARRAY['description','quantity','unitPrice'] OR (SELECT count(*) FROM jsonb_object_keys(x))<>3 OR jsonb_typeof(x->'description')<>'string' OR length(btrim(x->>'description')) NOT BETWEEN 1 AND 2000 OR jsonb_typeof(x->'quantity')<>'string' OR x->>'quantity' !~ '^[0-9]{1,6}\.[0-9]{2}$' OR (x->>'quantity')::numeric<=0 OR jsonb_typeof(x->'unitPrice')<>'string' OR x->>'unitPrice' !~ '^(0|[1-9][0-9]{0,14})\.[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid invoice line' USING ERRCODE='P0422';END IF;
  END LOOP;
 END IF;
 IF k='trip' AND (v->>'kilometers'='' OR (v->>'kilometers')::numeric<0 OR v->>'overrideAmount'<>'' AND ((v->>'overrideAmount')::numeric<0 OR btrim(v->>'overrideReason')='') OR btrim(v->>'start')='' OR btrim(v->>'destination')='') THEN RAISE EXCEPTION 'Invalid trip' USING ERRCODE='P0422';END IF;
 IF k='qualification' THEN
  IF v->>'hours'<>'' AND (v->>'hours')::numeric<0 THEN RAISE EXCEPTION 'Invalid hours' USING ERRCODE='P0422';END IF;
  IF jsonb_typeof(v->'trainings')<>'array' OR jsonb_array_length(v->'trainings')>100 THEN RAISE EXCEPTION 'Invalid training' USING ERRCODE='P0422';END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(v->'trainings') LOOP
   IF jsonb_typeof(x)<>'object' OR NOT x ?& ARRAY['title','day','institution','hours','note'] OR (SELECT count(*) FROM jsonb_object_keys(x))<>5 OR EXISTS(SELECT 1 FROM jsonb_each(x) WHERE jsonb_typeof(value)<>'string' OR length(value::text)>10002) OR btrim(x->>'title')='' OR x->>'day'<>'' AND (x->>'day')::date::text<>x->>'day' OR x->>'hours'<>'' AND x->>'hours' !~ '^(0|[1-9][0-9]{0,14})\.[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid training fields' USING ERRCODE='P0422';END IF;
  END LOOP;
 END IF;
END $$;
