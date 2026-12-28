CREATE TABLE public.poc_comm_schedule(id uuid PRIMARY KEY REFERENCES public.poc_comm_items(id),actor text NOT NULL,due_at timestamptz NOT NULL,status text NOT NULL CHECK(status IN ('armed','cancelled','claimed')),confirmed_warnings jsonb NOT NULL DEFAULT '[]');
REVOKE ALL ON public.poc_comm_schedule FROM PUBLIC;
CREATE FUNCTION public.poc_comm_organizer(v jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE d jsonb=v->'data';k text;expected text[];
BEGIN
 IF v->>'caseId'<>'' THEN RAISE EXCEPTION 'Office setting cannot belong to case' USING ERRCODE='P0422';END IF;
 expected=CASE v->>'kind' WHEN 'assistant' THEN ARRAY['connector','enabled'] WHEN 'addressbook' THEN ARRAY['connector','enabled'] WHEN 'rule' THEN ARRAY['accountId','enabled','matchField','matchOp','matchValue','ruleAction','actionTarget','priority'] WHEN 'template' THEN ARRAY['subject','text','html'] WHEN 'profile' THEN ARRAY['accountId','signature','replyTo','defaultBcc','sendDelay','quoteStyle','signaturePosition','attachmentWarning','externalWarning'] WHEN 'view' THEN ARRAY['query','group','tag','caseId','includeDeleted','status','city','role','institution','contactKind','missingEmail','favoritesOnly','sortBy','direction','nameOrder'] END;
 IF expected IS NULL OR NOT d ?& expected OR (SELECT count(*) FROM jsonb_object_keys(d))<>cardinality(expected) THEN RAISE EXCEPTION 'Invalid organizer fields' USING ERRCODE='P0422';END IF;
 PERFORM public.poc_comm_bounded(d);
 FOREACH k IN ARRAY expected LOOP
  IF k IN ('missingEmail','favoritesOnly','enabled','attachmentWarning','externalWarning','includeDeleted') THEN IF jsonb_typeof(d->k)<>'boolean' THEN RAISE EXCEPTION 'Invalid switch' USING ERRCODE='P0422';END IF;
  ELSIF k IN ('sendDelay','priority') THEN IF jsonb_typeof(d->k)<>'number' OR d->>k!~'^[0-9]+$' OR (d->>k)::integer NOT BETWEEN 0 AND 3600 THEN RAISE EXCEPTION 'Invalid delay' USING ERRCODE='P0422';END IF;
  ELSIF k='defaultBcc' THEN IF jsonb_typeof(d->k)<>'array' OR EXISTS(SELECT 1 FROM jsonb_array_elements(d->k) x WHERE jsonb_typeof(x)<>'string') THEN RAISE EXCEPTION 'Invalid BCC' USING ERRCODE='P0422';END IF;
  ELSIF jsonb_typeof(d->k)<>'string' THEN RAISE EXCEPTION 'Invalid organizer text' USING ERRCODE='P0422';END IF;
 END LOOP;
 IF v->>'kind'='rule' AND (d->>'matchField' NOT IN ('from','to','subject') OR d->>'matchOp' NOT IN ('contains','equals','domain') OR d->>'ruleAction' NOT IN ('move','markRead','flag') OR btrim(d->>'matchValue')='' OR d->>'ruleAction'='move' AND btrim(d->>'actionTarget')='') THEN RAISE EXCEPTION 'Invalid mailbox rule' USING ERRCODE='P0422';END IF;
 IF v->>'kind'='profile' AND (v->>'visibility'<>'private' OR d->>'quoteStyle' NOT IN ('top','bottom') OR d->>'signaturePosition' NOT IN ('above','below')) THEN RAISE EXCEPTION 'Invalid personal profile' USING ERRCODE='P0422';END IF;
END $$;
REVOKE ALL ON FUNCTION public.poc_comm_organizer(jsonb) FROM PUBLIC;
