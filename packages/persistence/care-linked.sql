-- AP15-owned links are additive. Existing unknown legacy relations remain untouched.
CREATE TABLE public.poc_care_links(case_id uuid NOT NULL REFERENCES public.poc_cases(id),source_id uuid NOT NULL,target_section text NOT NULL,target_id uuid NOT NULL,baseline jsonb NOT NULL,mutation_id uuid NOT NULL,PRIMARY KEY(case_id,source_id,target_section,target_id));
REVOKE ALL ON public.poc_care_links FROM PUBLIC;
CREATE FUNCTION public.poc_care_link(who text,cid uuid,expected integer,source_id uuid,target_section text,target_id uuid,mutation uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE doc jsonb; records jsonb; previous jsonb; next_value jsonb; target jsonb; source_index integer; target_index integer; path text[]; current_revision integer; module text;
BEGIN
 doc=public.poc_care_snapshot(who,cid);SELECT revision INTO current_revision FROM public.poc_cases WHERE id=cid;
 IF expected IS NULL OR expected<>current_revision THEN RETURN NULL; END IF;
 IF expected=2147483647 THEN RAISE EXCEPTION 'Revision exhausted' USING ERRCODE='P0409'; END IF;
 IF mutation IS NULL OR target_section NOT IN ('approvals','appointments','diagnoses','medications','doctors','income','expenses','linked-tasks','linked-deadlines','linked-calendar') THEN RAISE EXCEPTION 'Invalid link' USING ERRCODE='P0422'; END IF;
 records=doc#>'{goalDecisionPlanning,records}';source_index=public.poc_care_index(records,'ref:'||source_id::text);previous=records->source_index;
 SELECT f.path INTO path FROM public.poc_care_fields f WHERE f.section=target_section;
 IF path[1]='followUps' THEN SELECT f.data INTO target FROM public.poc_care_followups f WHERE f.case_id=cid AND f.section=target_section AND f.id=target_id;
 ELSE target_index=public.poc_care_index(doc#>path,'ref:'||target_id::text);target=(doc#>path)->target_index; END IF;
 IF previous IS NULL OR target IS NULL OR jsonb_typeof(coalesce(previous->'linkedEntries','[]'))<>'array' THEN RAISE EXCEPTION 'Unresolved relation' USING ERRCODE='P0422'; END IF;
 module=CASE WHEN target_section='linked-tasks' THEN 'task' WHEN target_section='linked-calendar' THEN 'calendar' WHEN target_section='linked-deadlines' THEN 'deadline' WHEN target_section='approvals' THEN 'approval' WHEN target_section IN ('income','expenses') THEN 'subsistence' ELSE 'health' END;
 target=target||jsonb_build_object('sourceModule','goalDecisionPlanning','sourceId',previous->'id','sourceRef','goalDecisionPlanning:'||source_id::text,'sourceType',previous->'type','linkedActionKind',target_section);
 next_value=previous||jsonb_build_object('linkedEntries',coalesce(previous->'linkedEntries','[]')||jsonb_build_array(jsonb_build_object('id',mutation,'targetModule',module,'targetSection',target_section,'targetId',target->'id','targetIdentity',target_id,'title',coalesce(target->>'title',target->>'matter',target->>'reason',target->>'text',target->>'name',target->>'description',''),'sourceRef','goalDecisionPlanning:'||source_id::text,'baseline',target)));
 doc=public.poc_care_set(doc,ARRAY['goalDecisionPlanning','records'],jsonb_set(records,ARRAY[source_index::text],next_value));
 IF path[1]='followUps' THEN UPDATE public.poc_care_followups f SET data=target WHERE f.case_id=cid AND f.section=target_section AND f.id=target_id;
 ELSE doc=public.poc_care_set(doc,path,jsonb_set(doc#>path,ARRAY[target_index::text],target)); END IF;
 INSERT INTO public.poc_care_links VALUES(cid,source_id,target_section,target_id,target,mutation);
 UPDATE public.poc_cases SET data=doc,revision=expected+1 WHERE id=cid;
 INSERT INTO public.poc_care_history(case_id,revision,section,entry,actor,mutation_id,action,source,before_value,after_value) VALUES(cid,expected+1,'planning','ref:'||source_id::text,who,mutation,'link','manual',previous,next_value);
 RETURN expected+1;
END $$;
REVOKE ALL ON FUNCTION public.poc_care_link(text,uuid,integer,uuid,text,uuid,uuid) FROM PUBLIC;
