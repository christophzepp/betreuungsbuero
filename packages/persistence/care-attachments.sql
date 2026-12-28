CREATE TABLE public.poc_care_attachments(case_id uuid NOT NULL REFERENCES public.poc_cases(id),section text NOT NULL REFERENCES public.poc_care_fields(section),entry text NOT NULL,version_id uuid NOT NULL REFERENCES public.poc_document_versions(id),mutation_id uuid NOT NULL,PRIMARY KEY(case_id,section,entry,version_id));
CREATE TABLE public.poc_care_attachment_history(case_id uuid NOT NULL,section text NOT NULL,entry text NOT NULL,version_id uuid NOT NULL,mutation_id uuid NOT NULL,actor text NOT NULL,action text NOT NULL,revision integer NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(actor,mutation_id));
REVOKE ALL ON public.poc_care_attachments,public.poc_care_attachment_history FROM PUBLIC;
CREATE FUNCTION public.poc_care_attachment(who text,cid uuid,expected integer,sid text,target text,action text,version uuid,mutation uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE spec public.poc_care_fields%ROWTYPE; file public.poc_document_versions%ROWTYPE; result integer; ignored record;
BEGIN
 IF action NOT IN ('attach','detach') OR action IS NULL OR mutation IS NULL OR expected IS NULL THEN RAISE EXCEPTION 'Invalid attachment' USING ERRCODE='P0422'; END IF;
 PERFORM public.poc_care_snapshot(who,cid);
 SELECT * INTO spec FROM public.poc_care_fields WHERE section=sid;
 IF NOT FOUND OR target IS NULL OR (spec.is_list AND (target='' OR target='new')) OR (NOT spec.is_list AND target<>'') THEN RAISE EXCEPTION 'Invalid target' USING ERRCODE='P0422'; END IF;
 SELECT * INTO file FROM public.poc_document_versions WHERE id=version AND case_id=cid FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing file' USING ERRCODE='P0404'; END IF;
 IF action='attach' AND file.state<>'available' THEN RAISE EXCEPTION 'File unavailable' USING ERRCODE='P0422'; END IF;
 IF action='detach' AND NOT EXISTS(SELECT 1 FROM public.poc_care_attachments a WHERE a.case_id=cid AND a.section=sid AND a.entry=target AND a.version_id=version) THEN RAISE EXCEPTION 'Missing relation' USING ERRCODE='P0404'; END IF;
 IF sid='documentation' THEN result=public.poc_care_documentation(who,cid,target::uuid,expected,'change','{}',mutation);
 ELSIF spec.path[1]='followUps' THEN SELECT * INTO ignored FROM public.poc_apply_care_followup(who,cid,expected,sid,target,'change','{}',mutation,mutation,'manual');result=ignored.revision;
 ELSIF spec.path[1]='reports' THEN result=public.poc_apply_care_report(who,cid,expected,sid,'{}','manual',mutation);
 ELSE
  IF spec.is_list AND target !~ '^ref:[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'Stable reference required' USING ERRCODE='P0422'; END IF;
  SELECT * INTO ignored FROM public.poc_apply_care(who,cid,expected,sid,target,'change','{}',mutation,mutation,'manual');result=ignored.revision;
 END IF;
 IF result IS NULL THEN RETURN NULL; END IF;
 IF action='attach' THEN INSERT INTO public.poc_care_attachments VALUES(cid,sid,target,version,mutation) ON CONFLICT DO NOTHING;
 ELSE DELETE FROM public.poc_care_attachments a WHERE a.case_id=cid AND a.section=sid AND a.entry=target AND a.version_id=version; END IF;
 INSERT INTO public.poc_care_attachment_history VALUES(cid,sid,target,version,mutation,who,action,result,clock_timestamp());
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.poc_care_attachment(text,uuid,integer,text,text,text,uuid,uuid) FROM PUBLIC;
