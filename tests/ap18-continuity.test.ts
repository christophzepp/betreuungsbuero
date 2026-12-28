import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,readFile,stat,chmod,rm,link,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {communication} from '@betreuungsbuero/application/communication';
import {communicationRuntime} from '../ops/communication-runtime.ts';
import {communicationMail} from '@betreuungsbuero/application/communication-mail';
import {postgresCommunication} from '@betreuungsbuero/persistence/communication';
import {postgresCommunicationMail} from '@betreuungsbuero/persistence/communication-mail';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {communicationToken} from '../packages/persistence/communication-oauth.ts';
import {organizerDefaults} from '@betreuungsbuero/contracts/communication-organizer';
import {projectCommunicationImport,communicationImportId,type CommunicationImportPolicy} from '@betreuungsbuero/persistence/communication-import';
import {textCell} from '@betreuungsbuero/persistence/migration-values';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
async function setup(t:import('node:test').TestContext){const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_comm_grants VALUES('editor',true,true,true),('reader',true,false,false)");const root=db.artifactDirectory+'/continuous';await mkdir(root,{recursive:true});return {db,store:await documentFiles(root),repo:postgresCommunication(db.writerPool)};}
test('AP18 mailbox rules skip the initial snapshot, act once on new messages, and polling is explicitly enabled',{timeout:90000},async t=>{
 const {db,store,repo}=await setup(t);let incoming='1',changes=0;const mail=communicationMail(repo,postgresCommunicationMail(db.writerPool),{folders:async()=>[{id:'INBOX',name:'INBOX'}],sync:async()=>({cursor:'cursor',more:false,messages:[{remoteId:incoming,epoch:'1',folder:'INBOX',messageId:incoming+'@example.invalid',from:['one@example.invalid'],to:[],cc:[],replyTo:[],subject:'Test',text:'Body',html:'',date:'',seen:false,flagged:false,attachments:[]}]}),change:async()=>{changes++;throw Error('lost response');},attachment:async()=>{throw Error();}}),s=communication(repo,store,undefined,mail),account=randomUUID();const run=async(action:string,id:string,rest={})=>s.change('editor',{action,id,mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision,...rest});await run('save',account,{value:{kind:'account',caseId:'',visibility:'private',title:'Test',data:{address:'office@example.invalid',channel:'email',connector:'test',enabled:true}}});await run('save',randomUUID(),{value:{kind:'rule',caseId:'',visibility:'private',title:'Eingangsregel',data:{...organizerDefaults.rule,enabled:true,accountId:account,matchValue:'example.invalid',matchOp:'domain',ruleAction:'flag'}}});await run('mailSync',account,{folder:'INBOX',restart:false});assert.deepEqual(await s.runMail(),{mailboxes:0,rules:0,blocked:0});assert.equal(changes,0);incoming='2';await run('mailWatch',account,{folder:'INBOX',enabled:true});assert.equal((await s.runMail()).mailboxes,1);assert.equal(changes,1);await s.runMail();assert.equal(changes,1);assert.equal((await db.pool.query('SELECT count(*) n FROM poc_comm_mail_rule_hits')).rows[0].n,'1');
});
test('AP18 dispatch warnings require exact acknowledgement, survive schedules, and failed lookups retain prior acceptance',{timeout:90000},async t=>{
 const {db,store,repo}=await setup(t);let sends=0;const s=communication(repo,store,{prepare(){},send:async()=>{sends++;return {state:'accepted',providerId:'id',evidence:'accepted'};},reconcile:async()=>{throw Error('offline');}}),account=randomUUID(),draft=randomUUID(),profile=randomUUID();const run=async(action:string,id:string,rest={})=>s.change('editor',{action,id,mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision,...rest});await run('save',account,{value:{kind:'account',caseId:'',visibility:'private',title:'Account',data:{address:'one@example.invalid',channel:'email',connector:'test',enabled:true}}});await run('save',profile,{value:{kind:'profile',caseId:'',visibility:'private',title:'Warnungen',data:{...organizerDefaults.profile,accountId:account,externalWarning:true}}});await run('save',draft,{value:{kind:'draft',caseId:'',visibility:'private',title:'Entwurf',data:{accountId:account,to:['one@external.invalid'],cc:[],bcc:[],subject:'Anlage',text:'siehe Anhang',html:'',replyTo:'',scheduledAt:''}}});assert.deepEqual(await s.dispatchWarnings('editor',draft),['attachments','external']);await assert.rejects(run('dispatch',draft),status(422));assert.equal(sends,0);const c={action:'dispatch',id:draft,confirmedWarnings:['attachments','external'],mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision};await s.change('editor',c);await s.change('editor',c);assert.equal(sends,1);await run('reconcile',draft);assert.equal((await s.entry('editor',draft)).state,'accepted');assert.equal((await s.entry('editor',draft)).providerEvidence,'accepted');assert.equal((await db.pool.query('SELECT count(*) n FROM poc_comm_history WHERE action=\'provider-result\'')).rows[0].n,'2');
});
test('AP18 private OAuth state rotates refreshed credentials durably and refuses public-readable state',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ap18-oauth-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'token.json');
 const winAcl=(file:string,broad:boolean)=>execFileSync(join(process.env.SystemRoot!,'System32','WindowsPowerShell','v1.0','powershell.exe'),
  ['-NoProfile','-NonInteractive','-Command',`
   $ErrorActionPreference='Stop'
   $who=[Security.Principal.WindowsIdentity]::GetCurrent().User
   $acl=Get-Acl -LiteralPath $env:BBU_TEST_PATH
   if($env:BBU_TEST_BROAD -eq '1'){
    $rule=[Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow')
   }else{
    $acl.SetAccessRuleProtection($true,$false)
    $rule=[Security.AccessControl.FileSystemAccessRule]::new($who,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
   }
   $acl.AddAccessRule($rule)
   Set-Acl -LiteralPath $env:BBU_TEST_PATH -AclObject $acl`],
  {env:{...process.env,BBU_TEST_PATH:file,BBU_TEST_BROAD:broad?'1':'0'}});
 if(process.platform==='win32')winAcl(directory,false);
 await writeFile(path,JSON.stringify({accessToken:'old',expiresAt:0,refreshToken:'synthetic-refresh',clientId:'synthetic-client',clientSecret:'synthetic-secret',tokenUrl:'https://login.example.invalid/token'}),{mode:0o600});let calls=0;const request:typeof fetch=async(_url,init)=>{calls++;assert.equal(init?.redirect,'manual');assert.equal(new URLSearchParams(String(init?.body)).get('grant_type'),'refresh_token');return Response.json({access_token:'fresh',refresh_token:'rotated',expires_in:3600,token_type:'Bearer'});};assert.equal(await communicationToken(path,request),'fresh');assert.equal(await communicationToken(path,request),'fresh');assert.equal(calls,1);assert.equal(JSON.parse(await readFile(path,'utf8')).refreshToken,'rotated');const alias=join(directory,'alias.json');await link(path,alias);
 await assert.rejects(communicationToken(path,request),/PERMISSIONS/);await unlink(alias);
 if(process.platform==='win32')winAcl(path,true);
 else{assert.equal((await stat(path)).mode&0o077,0);await chmod(path,0o644);}
 await assert.rejects(communicationToken(path,request),/PERMISSIONS/);assert.equal(calls,1);
});
test('AP18 office AI archives require exact content, author, case and chronological projection',()=>{
 const source='b'.repeat(64),key='office_json:ai_chats:legacy',thread=communicationImportId(source,key),care={identity:'a'.repeat(64),plan:{sourceIdentity:source,cases:[{legacyId:'case-1',runtimeId:caseId}]} as any},raw=[{table:'office_json',ordinal:1,values:{key:textCell('ai_chats'),data_json:textCell(JSON.stringify({chats:[{id:'legacy',caseId:'case-1',title:'Altchat',updatedAt:'2026-01-01T10:00:00Z',messages:[{role:'assistant',content:'Original'}]}]}))}}],policy:CommunicationImportPolicy={version:1,actors:{[key]:'editor'},timestamps:{[key+':message:0']:'2026-01-01T09:59:00Z'},attachments:{},values:{[key]:{kind:'thread',caseId,visibility:'private',title:'Altchat',data:{mode:'ai',participants:['editor']}},[key+':message:0']:{kind:'message',caseId,visibility:'private',title:'Historischer KI-Beitrag',data:{threadId:thread,text:'Original',html:'',provenance:{kind:'legacy-ai',legacyKind:'ai',sourceRole:'assistant',requestedBy:'editor'}}}}};assert.equal(projectCommunicationImport(care,raw,policy).items.length,2);const bad=structuredClone(policy);bad.values[key+':message:0'].data.text='Changed';assert.throws(()=>projectCommunicationImport(care,raw,bad),/MESSAGE_PROJECTION/);delete bad.values[key];assert.throws(()=>projectCommunicationImport(care,raw,bad),/THREAD_MAPPING/);
});
test('AP18 communication attachments become immutable AP09 documents with durable source evidence and replay-safe identities',{timeout:90000},async t=>{
 const {db,store}=await setup(t),s=await communicationRuntime(db.writerPool,store),id=randomUUID(),fileId=randomUUID();const run=async(action:string,id:string,rest={})=>s.change('editor',{action,id,mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision,...rest});await run('save',id,{value:{kind:'thread',caseId:'',visibility:'private',title:'Chat',data:{mode:'group',participants:['editor']}}});const bytes=Buffer.from('synthetic document bytes'),attachment={id:fileId,parentId:id,name:'Nachweis.txt',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};await s.upload('editor',{id,action:'attach',attachment,mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision},(async function*(){yield bytes;})());const c={id,action:'copyDocument',caseId,documentId:randomUUID(),versionId:randomUUID(),attachmentId:fileId,mutationId:randomUUID(),expectedRevision:(await s.read('editor')).revision};const receipt=await s.change('editor',c);assert.deepEqual(await s.change('editor',c),receipt);const row=(await db.pool.query('SELECT v.state,v.spec,s.source_id FROM poc_document_versions v JOIN poc_comm_document_sources s ON s.version_id=v.id WHERE v.id=$1',[c.versionId])).rows[0];assert.equal(row.state,'available');assert.equal(row.spec.sha256,attachment.sha256);assert.equal(row.source_id,id);await assert.rejects(s.change('reader',{...c,mutationId:randomUUID()}),status(404));
});
