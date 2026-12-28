import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {caseCopySearchAllowed,createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import type {CenterAccount} from '@betreuungsbuero/contracts/banking-center';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity-permissions';
import {blankFile} from '@betreuungsbuero/contracts/files';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {filesRuntime} from '../ops/files-runtime.ts';
import {loader as bankPage} from '../apps/web/routes/banking.ts';
import {loader as filesPage} from '../apps/web/routes/files.ts';

const actor='editor',origin='https://example.invalid';
const permissions={...emptyPermissions(),viewCases:true,viewDocuments:true,menuFileExplorer:true};
const subject={id:actor,administrator:false,active:true,onlineAllowed:true,permissions};
test('AP16 no case search for incomplete rights or a different actor',()=>{
 assert.ok(caseCopySearchAllowed(actor,subject));
 for(const key of ['viewCases','viewDocuments','menuFileExplorer'])
  assert.equal(caseCopySearchAllowed(actor,{...subject,permissions:{...permissions,[key]:false}}),false);
 for(const key of ['active','onlineAllowed'])
  assert.equal(caseCopySearchAllowed(actor,{...subject,administrator:true,[key]:false}),false);
 assert.equal(caseCopySearchAllowed('reader',subject),false);
 assert.equal(caseCopySearchAllowed(null,subject),false);
});
test('AP16 route searches AP19 across folders in one case only and rechecks access after rendering',async t=>{
 const db=await fixture();t.after(()=>db.close());
 await mkdir(db.artifactDirectory);
 await db.pool.query("INSERT INTO poc_file_grants VALUES('editor',true,true)");
 const files=await filesRuntime(db.writerPool,db.artifactDirectory);
 async function add(scope:string,name:string,parentId='',tagged=false,folder=false){
  const id=randomUUID();
  await files.change(actor,{scope,id,action:'save',expectedRevision:(await files.read(actor,scope)).revision,
   mutationId:randomUUID(),value:{...blankFile(folder?'folder':'file'),name,parentId,tags:tagged?['eBO-Aktenkopie']:[]}});
  return id;
 }
 const parent=await add(caseId,'Eingang','',false,true);
 await add(caseId,'Schreiben-A.pdf',parent,true);
 await add(caseId,'Unmarkiert.pdf',parent);
 await add(otherCaseId,'Schreiben-B.pdf','',true);
 const iban='DE12500105170648489890';
 const account:CenterAccount={cid:caseId,office:false,entry:'ref:'+randomUUID(),title:'Musterfall',revision:1,iban,
  institution:'Test',balance:'90.00',day:'2026-03-20',bound:true,provider:'fints:'+iban,manager:true,
  events:[],periodCount:0,report:false,movement:'0',pending:0,canPay:true,orders:[],recent:[],debts:[]};
 const banking={list:async()=>[account,{...account,title:'Büro',office:true,cid:'office'}],directory:()=>[],direct:false,office:true};
 function args(path:string,allow=true,available=true){
  const url=new URL(path,origin);
  const context=createAppContext({actor,origin,cases:cases(postgresCases(db.writerPool)),csrf:'token',banking,files:available?files:undefined,
   allowCaseCopySearch:allow&&caseCopySearchAllowed(actor,subject),closeUnreadBody(){}} as unknown as AppContext);
  return {context,url,params:{},pattern:url.pathname,request:new Request(url)};
 }
 let href='';
 for(const tab of ['overview','review','connect']){
  const page=await bankPage(args('/banking?tab='+tab));assert.equal(page.status,200);
  const matches=[...(await page.text()).matchAll(/href="([^"]+)">eBO-Aktenkopien im Fall suchen/g)];
  assert.equal(matches.length,1);href=matches[0][1].replaceAll('&amp;','&');
  assert.equal(href,'/dateien?scope='+caseId+'&search=eBO-Aktenkopie');
 }
 for(const input of [args('/banking',false),args('/banking',true,false),args('/banking?area=office')])
  assert.doesNotMatch(await (await bankPage(input)).text(),/eBO-Aktenkopie/);
 const result=await filesPage(args(href));assert.equal(result.status,200);
 const text=await result.text();assert.match(text,/Schreiben-A\.pdf/);assert.doesNotMatch(text,/Schreiben-B|Unmarkiert/);
 await db.pool.query("DELETE FROM poc_file_grants WHERE actor='editor'");
 const revoked=await filesPage(args(href));assert.equal(revoked.status,403);
 assert.doesNotMatch(await revoked.text(),/Schreiben-A|Schreiben-B/);
});
