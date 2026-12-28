import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {startServer} from '@betreuungsbuero/server/server';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {fints} from '@betreuungsbuero/application/fints';
import {fintsJournal} from '@betreuungsbuero/persistence/fints-journal';
import type {BankReply} from '@betreuungsbuero/application/fints-ports';

test('AP16 built FinTS route connects a fresh account and imports historical EUR bookings without exposing login data',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true)");
 const repo=postgresFinance(db.writerPool),s=finance(repo);
 const iban='DE12500105170648489890',user='editor',csrf='fixture-session';
 const actions:string[]=[];
 const direct=fints(repo,fintsJournal(db.writerPool),{
   host:()=> 'bank.invalid',
   async open(request){
     actions.push(request.action);
     const queue:BankReply[]=[{type:'challenge',kind:'push',message:'Bitte Testfreigabe prüfen.'},
      {type:'result',iban,bic:'INGDDEFFXXX',holder:'Musterkonto',currency:'EUR',...(request.action==='sync'?{transactions:[
        {id:'ft:2009-01-03:test',bookingDate:'2009-01-03',valueDate:'2009-01-05',counterparty:'Historische Testbuchung',amount:'23.09',purpose:'<Test>',currency:'EUR' as const}]}:{})}];
     return {close(){},async receive(){return queue.shift()!;}};
   }
 });
 t.after(()=>direct.close());
 const app=await startServer(healthNotes(postgresNotes(db.writerPool)),0,undefined,undefined,undefined,{
   authenticate:()=>({actor:user,csrf}),configure:express=>{express.use((_req,res,next)=>{res.locals.poc.fints=direct;next();});}
 },undefined,undefined,undefined,undefined,s);
 t.after(()=>app.close());
 const base=app.origin+'/faelle/'+caseId+'/',url=base+'onlinebanking',accounts=base+'finanzen/accounts';
 const saveAccount=async(entry:string,revision:number,extra:Record<string,string>={},status=302)=>{
   const response=await fetch(accounts,{method:'POST',redirect:'manual',headers:{origin:app.origin},body:new URLSearchParams({
     csrf,entry,revision:String(revision),mutationId:randomUUID(),parent:'',reason:'Test',action:entry==='new'?'add':'change',
     'field.institution':'Synthetische Bank','field.iban':iban,...extra})});
   assert.equal(response.status,status,(await response.text()).substring(0,600));
 };
 await saveAccount('new',1,{'field.fintsIban':iban},422);
 await saveAccount('new',1);
 const account=await s.read(user,caseId,'accounts');
 const entry=account.items.find(item=>item.label.includes('Synthetische Bank'))!.entry,q='?entry='+encodeURIComponent(entry);
 const read=async(route:string)=>{const response=await fetch(route);assert.equal(response.status,200);return response.text();};
 assert.match(await read(base+'finanzen/accounts'+q),/onlinebanking\?entry=/);
 assert.match(await read(url+q),/Konto verbinden/);
 const login={userId:'synthetic-username',pin:'synthetic-secret'};
 const post=async(fields:Record<string,string>,status=200)=>{
   const response=await fetch(url,{method:'POST',headers:{origin:app.origin},body:new URLSearchParams({csrf,entry,...fields})});
   const html=await response.text();
   assert.equal(response.status,status,html.substring(0,800));
   assert.match(response.headers.get('cache-control')??'',/no-store/);
   assert.doesNotMatch(html,/synthetic-secret|synthetic-username/);
   return html;
 };
 const next=(page:string)=>{const token=page.match(/name="token" value="([^"]+)"/)?.[1];assert.ok(token);return post({action:'answer',token,answer:'yes'});};
 const connect={action:'connect',revision:String(account.revision),...login};
 await post({...connect,csrf:'wrong'},403);assert.equal(actions.length,0);
 const review=await next(await post(connect));assert.match(review,/Musterkonto/);
 assert.match(await next(review),/eingerichtet/);
 const bound=await s.read(user,caseId,'accounts','',entry);
 assert.doesNotMatch(await read(accounts+q),/field\.fintsIban/);
 await saveAccount(entry,bound.revision,{'field.accountHolder':'Testkonto','field.bic':'INGDDEFFXXX','field.providerKey':'fints:'+iban});
 const saved=await s.read(user,caseId,'accounts','',entry);
 assert.equal(saved.record?.values.accountHolder,'Testkonto');
 assert.equal(saved.record?.values.fintsIban,iban);
 assert.equal(saved.record?.values.providerKey,'fints:'+iban);
 const prefilling=await read(url+q+'&from=2008-07-14&through=2010-03-22');
 assert.match(prefilling,/name="from" required value="2008-07-14"/);assert.match(prefilling,/name="through" required value="2010-03-22"/);
 assert.equal((await fetch(url+q+'&from=2010-01-02&through=2010-01-01')).status,422);
 const view=await read(url+q);
 assert.match(view,/name="from"/);assert.match(view,/name="through"/);assert.doesNotMatch(view,/Als Entwurf speichern/);
 const imported=await next(await post({action:'sync',revision:String(saved.revision),...login,from:'2008-07-14',through:'2010-03-22'}));
 assert.match(imported,/from=2008-07-14&amp;through=2010-03-22/);assert.match(imported,/Historische Testbuchung/);assert.match(imported,/&lt;Test&gt;/);
 assert.match(await read(base+'finanzen/bank'+q),/Historische Testbuchung/);
 assert.match(await read(base+'finanzen/bank'+q+'&from=2009-01-03&through=2009-01-03'),/Historische Testbuchung/);
 assert.doesNotMatch(await read(base+'finanzen/bank'+q+'&from=2009-01-04&through=2009-01-04'),/Historische Testbuchung/);
 const more=Array.from({length:100},(_,i)=>({id:'ft:additional:'+i,bookingDate:'2009-01-04',valueDate:'2009-01-05',
  counterparty:'Folgetag',amount:'23.09',purpose:'Test',currency:'EUR' as const}));
 await repo.bankSync(user,{caseId,mutationId:randomUUID(),entry,expectedRevision:(await direct.view({actor:user,caseId,entry,session:csrf})).revision},
  {providerAccountKey:'fints:'+iban,transactions:more});
 const history=base+'finanzen/bank'+q+'&from=2009-01-03&through=2009-01-04';
 const page1=await read(history),page2=await read(history+'&cursor=100');
 assert.match(page1,/cursor=100/);assert.match(page1,/Folgetag/);assert.doesNotMatch(page1,/Historische Testbuchung/);
 assert.match(page2,/Historische Testbuchung/);assert.doesNotMatch(page2,/Folgetag|Weitere Buchungen/);
 assert.deepEqual(actions,['connect','sync']);
});
