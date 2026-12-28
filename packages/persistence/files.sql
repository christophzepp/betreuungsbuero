CREATE TABLE public.poc_file_state(id boolean PRIMARY KEY DEFAULT true CHECK(id),revision integer NOT NULL DEFAULT 1);
INSERT INTO public.poc_file_state DEFAULT VALUES;
CREATE TABLE public.poc_file_grants(actor text PRIMARY KEY,can_view boolean NOT NULL,can_write boolean NOT NULL);
CREATE TABLE public.poc_file_items(scope text NOT NULL,id uuid NOT NULL,owner text NOT NULL,value jsonb NOT NULL,deleted boolean NOT NULL DEFAULT false,revision integer NOT NULL,trash_revision integer,PRIMARY KEY(scope,id));
CREATE TABLE public.poc_file_receipts(actor text NOT NULL,mutation_id uuid NOT NULL,fingerprint text NOT NULL,receipt jsonb NOT NULL,PRIMARY KEY(actor,mutation_id));
CREATE TABLE public.poc_file_history(revision integer PRIMARY KEY,scope text NOT NULL,id uuid NOT NULL,actor text NOT NULL,action text NOT NULL,before_value jsonb,after_value jsonb,at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_file_outbox(revision integer PRIMARY KEY REFERENCES public.poc_file_history(revision),scope text NOT NULL,id uuid NOT NULL);
CREATE TABLE public.poc_file_uploads(scope text NOT NULL,id uuid NOT NULL,version_id uuid PRIMARY KEY,actor text NOT NULL,spec jsonb NOT NULL,state text NOT NULL DEFAULT 'staged',manifest jsonb,receipt jsonb,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),FOREIGN KEY(scope,id) REFERENCES public.poc_file_items(scope,id));
CREATE TABLE public.poc_file_office_heads(id uuid PRIMARY KEY,version_id uuid NOT NULL REFERENCES public.poc_file_uploads(version_id));
CREATE TABLE public.poc_file_proposals(id uuid PRIMARY KEY,scope text NOT NULL,file_id uuid NOT NULL,version_id uuid NOT NULL,sha256 text NOT NULL,origin text NOT NULL,body text NOT NULL,actor text NOT NULL,adoption jsonb,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_file_annotations(id uuid PRIMARY KEY,scope text NOT NULL,file_id uuid NOT NULL,version_id uuid NOT NULL,page integer NOT NULL,body text NOT NULL,geometry jsonb NOT NULL,actor text NOT NULL,deleted boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE public.poc_file_preferences(actor text NOT NULL,scope text NOT NULL,id uuid NOT NULL,favorite boolean NOT NULL,PRIMARY KEY(actor,scope,id),FOREIGN KEY(scope,id) REFERENCES public.poc_file_items(scope,id));
CREATE FUNCTION public.poc_file_scope(who text,s text,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.poc_file_grants WHERE actor=who AND can_view AND (NOT w OR can_write)) AND (s='office' OR EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id::text=s AND (NOT w OR can_write)));
$$;
CREATE FUNCTION public.poc_file_allowed(who text,s text,rid uuid,w boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.poc_file_scope(who,s,w) AND NOT EXISTS(SELECT 1 FROM public.poc_file_items i WHERE i.scope=s AND i.id=rid AND i.value->>'visibility'='private' AND i.owner<>who);
$$;
-- BEGIN file-chat-source-v1
CREATE OR REPLACE FUNCTION public.poc_file_change(who text,c jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s text=c->>'scope';rid uuid=(c->>'id')::uuid;mid uuid=(c->>'mutationId')::uuid;act text=c->>'action';v jsonb=c->'value';rev integer;prior public.poc_file_receipts%ROWTYPE;old public.poc_file_items%ROWTYPE;fp text=encode(sha256(convert_to(c::text,'UTF8')),'hex');r jsonb;source_hash text;p public.poc_file_proposals%ROWTYPE;result jsonb;
BEGIN
 PERFORM public.poc_file_validate(c);
 SELECT revision INTO rev FROM public.poc_file_state WHERE id FOR UPDATE;
 IF NOT public.poc_file_allowed(who,s,rid,true) THEN RAISE EXCEPTION 'File denied' USING ERRCODE='P0403';END IF;
 PERFORM 1 FROM public.poc_file_grants WHERE actor=who AND can_view AND can_write FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Grant changed' USING ERRCODE='P0403';END IF;
 IF act='chatLink' AND NOT public.poc_comm_allowed(who,(c->>'threadId')::uuid,true) THEN RAISE EXCEPTION 'Chat unavailable' USING ERRCODE='P0403';END IF;
 IF act IN('adopt','reportTemplate') THEN PERFORM public.poc_lock_grant(who,(c->>'targetCaseId')::uuid);IF NOT EXISTS(SELECT 1 FROM public.poc_access WHERE actor=who AND case_id=(c->>'targetCaseId')::uuid AND can_write) THEN RAISE EXCEPTION 'Target denied' USING ERRCODE='P0403';END IF;END IF;
 IF s<>'office' THEN PERFORM public.poc_lock_grant(who,s::uuid);END IF;
 IF act='folders' THEN RETURN public.poc_file_folders(who,c);END IF;
 SELECT * INTO prior FROM public.poc_file_receipts WHERE actor=who AND mutation_id=mid;IF FOUND THEN IF prior.fingerprint<>fp THEN RAISE EXCEPTION 'Key reused' USING ERRCODE='P0480';END IF;RETURN prior.receipt;END IF;
 IF rev IS DISTINCT FROM (c->>'expectedRevision')::integer THEN RAISE EXCEPTION 'Revision changed' USING ERRCODE='P0412';END IF;
 IF rev>=2147483647 OR rid IS NULL OR mid IS NULL THEN RAISE EXCEPTION 'Invalid identity' USING ERRCODE='P0422';END IF;
 SELECT * INTO old FROM public.poc_file_items WHERE scope=s AND id=rid FOR UPDATE;
 IF act='clone' THEN
  IF NOT public.poc_file_allowed(who,c->>'sourceScope',(c->>'sourceId')::uuid,false) OR NOT EXISTS(SELECT 1 FROM public.poc_file_items f WHERE f.scope=c->>'sourceScope' AND f.id=(c->>'sourceId')::uuid AND NOT f.deleted AND f.revision=(c->>'sourceRevision')::integer AND f.value->'archive'=v->'archive' AND f.value->'html'=v->'html') OR old.id IS NOT NULL THEN RAISE EXCEPTION 'Source changed' USING ERRCODE='P0412';END IF;
 END IF;
 IF act IN('save','clone') THEN
  IF jsonb_typeof(v)<>'object' OR NOT v ?& ARRAY['kind','name','parentId','description','tags','html','archive','visibility'] OR (SELECT count(*) FROM jsonb_object_keys(v))<>8 OR v->>'kind' NOT IN('folder','file','editor','archive') OR length(btrim(v->>'name')) NOT BETWEEN 1 AND 240 OR v->>'name' ~ '[/\\\x00-\x1f]' OR length(v->>'html')>524288 OR length((v->'archive')::text)>1000000 OR v->>'visibility' NOT IN('office','private') OR s<>'office' AND v->>'visibility'<>'office' THEN RAISE EXCEPTION 'Invalid file value' USING ERRCODE='P0422';END IF;
  IF old.id IS NOT NULL AND (old.deleted OR old.value->>'kind'<>v->>'kind' OR old.value->>'visibility'<>v->>'visibility') THEN RAISE EXCEPTION 'Scope immutable' USING ERRCODE='P0480';END IF;
  IF v->>'parentId'<>'' AND NOT EXISTS(SELECT 1 FROM public.poc_file_items f WHERE f.scope=s AND f.id::text=v->>'parentId' AND f.value->>'kind'='folder' AND NOT f.deleted AND public.poc_file_allowed(who,s,f.id,true) AND f.value->>'visibility'=v->>'visibility' AND (v->>'visibility'<>'private' OR f.owner=who)) THEN RAISE EXCEPTION 'Folder unavailable' USING ERRCODE='P0422';END IF;
  IF EXISTS(WITH RECURSIVE parents(id,parent) AS(SELECT f.id,f.value->>'parentId' FROM public.poc_file_items f WHERE f.scope=s AND f.id::text=v->>'parentId' UNION SELECT f.id,f.value->>'parentId' FROM parents ancestor JOIN public.poc_file_items f ON f.scope=s AND f.id::text=ancestor.parent) SELECT 1 FROM parents WHERE id=rid) THEN RAISE EXCEPTION 'Folder cycle' USING ERRCODE='P0422';END IF;
  IF EXISTS(SELECT 1 FROM public.poc_file_items f WHERE f.scope=s AND f.id<>rid AND NOT f.deleted AND f.value->>'parentId'=v->>'parentId' AND lower(f.value->>'name')=lower(v->>'name') AND f.value->>'visibility'=v->>'visibility' AND (v->>'visibility'<>'private' OR f.owner=who)) THEN RAISE EXCEPTION 'Name already used' USING ERRCODE='P0480';END IF;
  INSERT INTO public.poc_file_items(scope,id,owner,value,deleted,revision) VALUES(s,rid,who,v,false,rev+1) ON CONFLICT(scope,id) DO UPDATE SET value=excluded.value,revision=excluded.revision;
 ELSIF act='annotationRemove' THEN
  SELECT to_jsonb(a) INTO result FROM public.poc_file_annotations a WHERE a.scope=s AND a.file_id=rid AND a.id=(c->>'annotationId')::uuid AND NOT a.deleted FOR UPDATE;IF result IS NULL OR old.deleted THEN RAISE EXCEPTION 'Annotation missing' USING ERRCODE='P0404';END IF;UPDATE public.poc_file_annotations SET deleted=true WHERE id=(c->>'annotationId')::uuid;
 ELSIF act='favorite' THEN
  IF old.id IS NULL OR old.deleted THEN RAISE EXCEPTION 'File missing' USING ERRCODE='P0404';END IF;
  INSERT INTO public.poc_file_preferences VALUES(who,s,rid,(c->>'favorite')::boolean) ON CONFLICT(actor,scope,id) DO UPDATE SET favorite=excluded.favorite;
 ELSIF act IN('remove','restore') THEN
  IF old.id IS NULL THEN RAISE EXCEPTION 'File missing' USING ERRCODE='P0404';END IF;
  IF act='restore' AND old.value->>'parentId'<>'' AND NOT EXISTS(SELECT 1 FROM public.poc_file_items f WHERE f.scope=s AND f.id::text=old.value->>'parentId' AND NOT f.deleted) THEN RAISE EXCEPTION 'Restore parent first' USING ERRCODE='P0480';END IF;
  IF act='restore' AND EXISTS(SELECT 1 FROM public.poc_file_items f WHERE f.scope=s AND f.id<>rid AND NOT f.deleted AND f.value->>'parentId'=old.value->>'parentId' AND lower(f.value->>'name')=lower(old.value->>'name') AND f.value->>'visibility'=old.value->>'visibility' AND (old.value->>'visibility'<>'private' OR f.owner=old.owner)) THEN RAISE EXCEPTION 'Restore name conflict' USING ERRCODE='P0480';END IF;
  result=public.poc_file_trash(who,s,rid,act,rev+1);
 ELSIF act IN('proposal','annotation') THEN
  IF old.id IS NULL OR old.deleted OR old.value->>'kind'='folder' THEN RAISE EXCEPTION 'File missing' USING ERRCODE='P0404';END IF;
  IF s='office' THEN SELECT spec->>'sha256' INTO source_hash FROM public.poc_file_uploads WHERE scope=s AND id=rid AND version_id=(c->>'versionId')::uuid AND state='available';ELSE SELECT spec->>'sha256' INTO source_hash FROM public.poc_document_versions WHERE case_id::text=s AND document_id=rid AND id=(c->>'versionId')::uuid AND state='available';END IF;
  IF source_hash IS NULL THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='P0404';END IF;
  IF act='proposal' THEN INSERT INTO public.poc_file_proposals(id,scope,file_id,version_id,sha256,origin,body,actor) VALUES((c->>'proposalId')::uuid,s,rid,(c->>'versionId')::uuid,source_hash,c->>'origin',c->>'text',who);
  ELSE SELECT to_jsonb(a) INTO result FROM public.poc_file_annotations a WHERE a.id=(c->>'annotationId')::uuid;IF result IS NOT NULL AND (result->>'scope'<>s OR result->>'file_id'<>rid::text OR result->>'version_id'<>c->>'versionId') THEN RAISE EXCEPTION 'Annotation scope immutable' USING ERRCODE='P0480';END IF;INSERT INTO public.poc_file_annotations(id,scope,file_id,version_id,page,body,geometry,actor) VALUES((c->>'annotationId')::uuid,s,rid,(c->>'versionId')::uuid,(c->>'page')::integer,c->>'text',c->'geometry',who) ON CONFLICT(id) DO UPDATE SET page=excluded.page,body=excluded.body,geometry=excluded.geometry,actor=excluded.actor,deleted=false;END IF;
 ELSIF act='chatLink' THEN
  -- The AP09 catalogue projection may have no AP19 item or upload. Bind to the
  -- selected immutable version, including older versions, never just the head.
  IF s='office' THEN
   SELECT u.spec->>'sha256' INTO source_hash FROM public.poc_file_uploads u
    WHERE u.scope=s AND u.id=rid AND u.version_id=(c->>'versionId')::uuid AND u.state='available' FOR SHARE;
  ELSE
   PERFORM public.poc_identity_care_check(who,'report-initial',false);
   SELECT d.spec->>'sha256' INTO source_hash FROM public.poc_document_versions d
    WHERE d.case_id=s::uuid AND d.document_id=rid AND d.id=(c->>'versionId')::uuid AND d.state='available' FOR SHARE;
  END IF;
  IF source_hash IS NULL OR old.deleted OR old.value->>'kind'='folder' OR NOT EXISTS(
   SELECT 1 FROM public.poc_comm_attachments a
    JOIN public.poc_comm_receipts r ON r.actor=who AND r.mutation_id=(c->>'communicationMutationId')::uuid AND r.receipt->>'id'=a.parent_id::text
    JOIN public.poc_comm_items i ON i.id=a.parent_id
    WHERE a.id=(c->>'attachmentId')::uuid AND a.parent_id=(c->>'threadId')::uuid AND NOT i.deleted AND i.value->>'kind'='thread'
     AND (s='office' OR i.value->>'caseId'=s) AND a.sha256=source_hash
  ) THEN RAISE EXCEPTION 'Chat source mismatch' USING ERRCODE='P0422';END IF;
  result=jsonb_build_object('threadId',c->>'threadId','attachmentId',c->>'attachmentId','versionId',c->>'versionId');
 ELSIF act='reportTemplate' THEN
  IF old.id IS NULL OR old.deleted OR s<>'office' AND s<>c->>'targetCaseId' THEN RAISE EXCEPTION 'Archive unavailable' USING ERRCODE='P0403';END IF;
  result=public.poc_file_report(who,c,old.value->'archive');
 ELSIF act='adopt' THEN
  SELECT * INTO p FROM public.poc_file_proposals WHERE id=(c->>'proposalId')::uuid AND scope=s AND file_id=rid FOR UPDATE;
  IF p.id IS NULL OR p.adoption IS NOT NULL OR old.deleted THEN RAISE EXCEPTION 'Proposal already applied or missing' USING ERRCODE='P0480';END IF;
  IF s<>'office' AND s<>c->>'targetCaseId' THEN RAISE EXCEPTION 'Wrong target case' USING ERRCODE='P0403';END IF;
  IF NOT EXISTS(SELECT 1 FROM public.poc_access a WHERE a.actor=who AND a.case_id=(c->>'targetCaseId')::uuid AND a.can_write) THEN RAISE EXCEPTION 'Target denied' USING ERRCODE='P0403';END IF;
  result=to_jsonb(public.poc_care_documentation(who,(c->>'targetCaseId')::uuid,(c->>'entryId')::uuid,(c->>'expectedCaseRevision')::integer,'add',jsonb_build_object('date',c->>'date','freeDetail',c->>'approvedText','reportRelevant',false),mid));
  IF result IS NULL THEN RAISE EXCEPTION 'Case revision changed' USING ERRCODE='P0412';END IF;
  UPDATE public.poc_file_proposals SET adoption=jsonb_build_object('caseId',c->>'targetCaseId','entryId',c->>'entryId','actor',who,'mutationId',mid,'approvedText',c->>'approvedText','result',result) WHERE id=p.id;
 ELSE RAISE EXCEPTION 'Action invalid' USING ERRCODE='P0422';END IF;
 UPDATE public.poc_file_state SET revision=rev+1 WHERE id;
 r=jsonb_build_object('id',rid,'scope',s,'mutationId',mid,'revision',rev+1,'status','committed','committedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'result',result);
 IF act IN('adopt','reportTemplate') THEN
  INSERT INTO public.poc_receipts(actor,mutation_id,case_id,fingerprint,receipt,operation) VALUES(who,mid,(c->>'targetCaseId')::uuid,fp,r||jsonb_build_object('caseId',c->>'targetCaseId','revision',(SELECT revision FROM public.poc_cases WHERE id=(c->>'targetCaseId')::uuid)),'file.adopt.v1');
  INSERT INTO public.poc_audit VALUES(who,mid,(c->>'targetCaseId')::uuid,(SELECT revision FROM public.poc_cases WHERE id=(c->>'targetCaseId')::uuid));
  INSERT INTO public.poc_outbox(actor,mutation_id,event_type,payload) VALUES(who,mid,'care.changed',jsonb_build_object('caseId',c->>'targetCaseId','revision',(SELECT revision FROM public.poc_cases WHERE id=(c->>'targetCaseId')::uuid)));
 END IF;
 INSERT INTO public.poc_file_receipts VALUES(who,mid,fp,r);INSERT INTO public.poc_file_history VALUES(rev+1,s,rid,who,act,to_jsonb(old)||CASE WHEN act IN('annotation','annotationRemove') THEN jsonb_build_object('annotation',result) ELSE '{}'::jsonb END,c,clock_timestamp());INSERT INTO public.poc_file_outbox VALUES(rev+1,s,rid);RETURN r;
END $$;
COMMENT ON FUNCTION public.poc_file_change(text,jsonb) IS 'file-chat-source-v1';
-- END file-chat-source-v1
REVOKE ALL ON public.poc_file_preferences FROM PUBLIC;
REVOKE ALL ON public.poc_file_state,public.poc_file_grants,public.poc_file_items,public.poc_file_receipts,public.poc_file_history,public.poc_file_outbox,public.poc_file_uploads,public.poc_file_office_heads,public.poc_file_proposals,public.poc_file_annotations FROM PUBLIC;
REVOKE ALL ON FUNCTION public.poc_file_scope(text,text,boolean),public.poc_file_allowed(text,text,uuid,boolean),public.poc_file_change(text,jsonb) FROM PUBLIC;
