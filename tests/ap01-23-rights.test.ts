import {test} from 'node:test';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {postgresDocuments} from '@betreuungsbuero/persistence/postgres-documents';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {identityFixture} from './helpers/identity-fixture.ts';
import {caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {careSections} from '@betreuungsbuero/contracts/care';
import {carePermissions} from '@betreuungsbuero/contracts/care-permissions';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity';
import {identityAuthorize} from '../apps/server/identity-policy.ts';
import {installCarePermissions} from '../ops/care-permissions-install.ts';
const denied=(e:unknown)=>(e as {status:number}).status===403;
test('AP01–23 rest audit: care area permissions govern native/API reads, histories, writes and cached receipts',async t=>{
 const f=await identityFixture(t),service=care(postgresCare(f.db.writerPool)),permissions={...emptyPermissions(),viewCases:true,editCases:true,menuCaseFile:true,menuCaseFileHealth:true};
 await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)',['7',caseId]);
 assert.equal((await service.read('7',caseId,'health')).canWrite,true);
 await assert.rejects(service.read('7',caseId,'person'),denied);await assert.rejects(service.history('7',caseId,'person'),denied);
 const initial=(await service.read('7',caseId,'health')).revision,c={caseId,section:'health',entry:'',action:'change',changes:{notes:'Reviewed synthetic health'},mutationId:randomUUID(),expectedRevision:initial};
 const r=await service.change('7',c);assert.equal((await service.read('7',caseId,'health')).record?.values.notes,'Reviewed synthetic health');assert.deepEqual(await service.change('7',c),r);
 await f.user('7',{onlineAllowed:true,permissions:{...permissions,menuCaseFileHealth:false}});
 const user=await f.services.identity.user('7');assert.throws(()=>identityAuthorize(user,`/faelle/${caseId}/betreuungsstand`,'GET'),denied);for(const method of ['GET','POST'])for(const path of [`/faelle/${caseId}/betreuung/health`,`/api/v2/cases/${caseId}/care/health`])assert.throws(()=>identityAuthorize(user,path,method),denied);
 await assert.rejects(service.read('7',caseId,'health'),denied);await assert.rejects(service.receipt('7',caseId,c.mutationId),denied);await assert.rejects(service.change('7',c),denied);await assert.rejects(service.history('7',caseId,'health'),denied);
 assert.equal((await f.db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[caseId])).rows[0].revision,r.revision);
});

test('AP01–23 rest audit: finance receipts and cached changes recheck both current finance permissions',async t=>{
 const f=await identityFixture(t),s=finance(postgresFinance(f.db.writerPool)),permissions={...emptyPermissions(),viewCases:true,editCases:true,viewFinance:true,editFinance:true};await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query("INSERT INTO poc_access VALUES('7',$1,true)",[caseId]);
 const c={caseId,section:'cash',entry:'new',parent:'',reason:'',action:'add',changes:{date:'2026-10-04',type:'einnahme',amount:'1.00',purpose:'Synthetisch'},expectedRevision:1,mutationId:randomUUID()},receipt=await s.change('7',c);assert.deepEqual(await s.change('7',c),receipt);
 await f.user('7',{onlineAllowed:true,permissions:{...permissions,editFinance:false}});await assert.rejects(s.change('7',c),denied);assert.deepEqual(await s.receipt('7',caseId,c.mutationId),receipt);assert.equal((await s.read('7',caseId,'cash','',receipt.entry)).canWrite,false);
 await f.user('7',{onlineAllowed:true,permissions:{...permissions,viewFinance:false}});await assert.rejects(s.change('7',c),denied);await assert.rejects(s.receipt('7',caseId,c.mutationId),denied);
});
test('AP01–23 rest audit: direct document routes and attachment lists enforce document permission before any bytes or metadata',async t=>{
 const f=await identityFixture(t),documents=postgresDocuments(f.db.writerPool),c=care(postgresCare(f.db.writerPool)),permissions={...emptyPermissions(),viewCases:true,editCases:true,menuCaseFile:true,menuCaseFileHealth:true};await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query("INSERT INTO poc_access VALUES('7',$1,true)",[caseId]);
 const key={caseId,documentId:randomUUID(),versionId:randomUUID()};await assert.rejects(documents.reserve('7',key,{schemaVersion:1,filename:'test.txt',bytes:1,sha256:'0'.repeat(64),baseVersionId:null}),denied);await assert.rejects(documents.read('7',key),denied);await assert.rejects(c.attachments('7',caseId,'health',''),denied);
 await assert.rejects(f.db.writerPool.query('SELECT poc_apply_document_before_care_permissions($1,$2,$3,$4)',['7',caseId,key.documentId,key.versionId]),(e:any)=>e.code==='42501');assert.equal((await f.db.pool.query('SELECT count(*) FROM poc_document_versions')).rows[0].count,'0');
});
test('AP01–23 rest audit: finance selectors and document proposals cannot bypass revoked document rights',async t=>{
 const f=await identityFixture(t),s=finance(postgresFinance(f.db.writerPool)),permissions={...emptyPermissions(),viewCases:true,editCases:true,viewFinance:true,editFinance:true};await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query("INSERT INTO poc_access VALUES('7',$1,true)",[caseId]);
 const document=randomUUID(),version=randomUUID();await f.db.pool.query('INSERT INTO poc_documents(case_id,id) VALUES($1,$2)',[caseId,document]);await f.db.pool.query("INSERT INTO poc_document_versions(id,case_id,document_id,actor,spec,fingerprint,state,manifest) VALUES($1,$2,$3,'7',$4,repeat('a',64),'available','{}')",[version,caseId,document,{filename:'PRIVATE-DOCUMENT-NAME.txt'}]);await f.db.pool.query('UPDATE poc_documents SET head=$1 WHERE id=$2',[version,document]);
 const read=()=>s.read('7',caseId,'cash','','new');assert.equal((await read()).canWrite,true);assert.deepEqual((await read()).receiptChoices,[]);await assert.rejects(s.proposeDebt('7',caseId,version,'Gläubiger: Synthetisch'),denied);
 await f.user('7',{onlineAllowed:true,permissions:{...permissions,viewDocuments:true}});assert.equal((await read()).receiptChoices?.[0]?.filename,'PRIVATE-DOCUMENT-NAME.txt');const receipt=await s.change('7',{caseId,section:'cash',entry:'new',parent:'',reason:'',action:'add',changes:{date:'2026-10-04',type:'einnahme',amount:'1.00',purpose:'Synthetisch',receiptVersion:version},expectedRevision:1,mutationId:randomUUID()});assert.equal((await s.read('7',caseId,'cash','',receipt.entry)).record?.receiptDocumentId,document);
 await f.user('7',{onlineAllowed:true,permissions});const hidden=await s.read('7',caseId,'cash','',receipt.entry);assert.deepEqual(hidden.receiptChoices,[]);assert.equal(hidden.receiptNext,null);assert.equal(hidden.record?.receiptDocumentId,undefined);assert.doesNotMatch(JSON.stringify(hidden),/PRIVATE-DOCUMENT-NAME/);
 await f.user('7',{onlineAllowed:true,permissions:{...permissions,viewCases:false}});await assert.rejects(read(),(e:any)=>e.status===404);
});
test('AP01–23 rest audit: section permissions are installed exactly and read-only identity cannot offer write controls',async t=>{
 const f=await identityFixture(t),permissions={...emptyPermissions(),viewCases:true,menuStammdaten:true};await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)',['7',caseId]);
 const service=care(postgresCare(f.db.writerPool));assert.equal((await service.read('7',caseId,'person')).canWrite,false);
 await assert.rejects(service.change('7',{caseId,section:'person',entry:'',action:'change',changes:{firstName:'No'},mutationId:randomUUID(),expectedRevision:1}),denied);
 const rows=(await f.db.pool.query('SELECT * FROM poc_identity_care_sections ORDER BY section')).rows;assert.deepEqual(rows,careSections.map(s=>({section:s.id,permissions:carePermissions(s.id)})).sort((a,b)=>a.section.localeCompare(b.section,'en')));
 const role=(await f.db.writerPool.query('SELECT current_user AS name')).rows[0].name;assert.deepEqual(await installCarePermissions(f.db.pool,role),{installed:false});assert.deepEqual((await f.db.pool.query('SELECT * FROM poc_identity_care_sections ORDER BY section')).rows,rows);
});
test('AP01–23 rest audit: pending permission revocation wins at SQL commit boundary; old care functions are inaccessible',async t=>{
 const f=await identityFixture(t),permissions={...emptyPermissions(),viewCases:true,editCases:true,menuCaseFile:true,menuCaseFileHealth:true};await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)',['7',caseId]);
 const service=healthNotes(postgresNotes(f.db.writerPool));assert.equal((await service.read('7',caseId)).canWrite,true);
 await assert.rejects(f.db.writerPool.query('SELECT poc_apply_note_before_care_permissions($1,$2,1,$3)',['7',caseId,'bypass']),(e:any)=>e.code==='42501');
 const lock=await f.db.pool.connect();try{await lock.query('BEGIN');await lock.query("UPDATE poc_identity_users SET permissions=jsonb_set(permissions,'{menuCaseFileHealth}','false') WHERE id='7'");const rejected=assert.rejects(service.change('7',{schemaVersion:1,caseId,mutationId:randomUUID(),expectedRevision:1,note:'Must not commit'}),denied);await new Promise(r=>setTimeout(r,80));await lock.query('COMMIT');await rejected;}finally{await lock.query('ROLLBACK');lock.release();}
 assert.equal((await f.db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[caseId])).rows[0].revision,1);
});

test('AP01–23 rest audit: report proposals cannot expose revoked source areas',async t=>{
 const f=await identityFixture(t),service=care(postgresCare(f.db.writerPool)),permissions={...emptyPermissions(),viewCases:true,editCases:true,viewDocuments:true,editDocuments:true};
 await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)',['7',caseId]);
 const page=await service.read('7',caseId,'report-initial');assert.deepEqual(page.proposals,[]);assert.ok(page.proposalError);assert.equal(page.proposalToken,undefined);
 await assert.rejects(service.change('7',{caseId,section:'report-initial',entry:'',action:'prefill',changes:{previewHash:'0'.repeat(64)},mutationId:randomUUID(),expectedRevision:page.revision}),denied);
 assert.equal((await f.db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[caseId])).rows[0].revision,page.revision);
});

test('AP01–23 rest audit: additive upgrade from AP23 preserves users, grants, data and receipts',async t=>{
 const f=await identityFixture(t),db=f.db.pool,role=(await f.db.writerPool.query('SELECT current_user name')).rows[0].name;
 await db.query('INSERT INTO poc_access VALUES($1,$2,true)',['100',caseId]);
 const service=healthNotes(postgresNotes(f.db.writerPool));const c={schemaVersion:1 as const,caseId,mutationId:randomUUID(),expectedRevision:1,note:'Already confirmed before upgrade'};
 const receipt=await service.change('100',c);
 const before=await Promise.all(['poc_identity_users','poc_access','poc_cases','poc_receipts'].map(async table=>JSON.stringify((await db.query('SELECT * FROM '+table+' ORDER BY 1')).rows)));
 const wrapped=(await db.query("SELECT proname,pg_get_function_identity_arguments(oid) args FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE '%_before_care_permissions'")).rows;
 for(const p of wrapped){const original=p.proname.replace(/_before_care_permissions$/,'');await db.query(`DROP FUNCTION public.${original}(${p.args})`);await db.query(`ALTER FUNCTION public.${p.proname}(${p.args}) RENAME TO ${original}`);await db.query(`GRANT EXECUTE ON FUNCTION public.${original}(${p.args}) TO "${role}"`);}
 await db.query('DROP FUNCTION poc_identity_care_check(text,text,boolean)');await db.query('DROP TABLE poc_identity_care_sections');
 assert.deepEqual(await installCarePermissions(db,role),{installed:true});
 const after=await Promise.all(['poc_identity_users','poc_access','poc_cases','poc_receipts'].map(async table=>JSON.stringify((await db.query('SELECT * FROM '+table+' ORDER BY 1')).rows)));
 assert.deepEqual(after,before);assert.deepEqual(await service.change('100',c),receipt);
 await assert.rejects(installCarePermissions(db,'bad"role'),/ROLE_INVALID/);
});

test('AP01–23 rest audit: contact and overview exports never disclose the hidden sibling area',async t=>{
 const f=await identityFixture(t),service=care(postgresCare(f.db.writerPool)),permissions={...emptyPermissions(),viewCases:true,menuCaseOrganization:true,menuCaseOrgContactMonitor:true};
 await f.user('7',{onlineAllowed:true,permissions});await f.db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)',['7',caseId]);
 await f.db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{careOverviewEntries}','[{\"aenderungsart\":\"HIDDEN OVERVIEW\"}]') WHERE id=$1",[caseId]);
 const q={kind:'contacts' as const,q:'',state:'all' as const,from:'',to:'',asOf:'2026-10-04',due:'all' as const,cursor:''};
 const contacts=await service.dashboard('7',q);assert.doesNotMatch(JSON.stringify(contacts),/HIDDEN OVERVIEW/);assert.equal(contacts.items[0].canWrite,false);
 await assert.rejects(service.dashboard('7',{...q,kind:'overview'}),denied);
 await f.user('7',{onlineAllowed:true,permissions:{...permissions,menuCaseOrgContactMonitor:false,menuCaseOrgOverview:true}});
 const overview=await service.dashboard('7',{...q,kind:'overview'});assert.equal(overview.items[0].lastContact,null);assert.equal(overview.items[0].turnusDays,null);
 await assert.rejects(service.dashboard('7',{...q,kind:'overview',due:'overdue'}),denied);
});
