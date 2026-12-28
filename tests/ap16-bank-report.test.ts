import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {postgresPdfExports} from '@betreuungsbuero/persistence/pdf-exports';
import {pdfCatalog} from '@betreuungsbuero/pdf/catalog';
import {pdfRequestFixture} from './helpers/pdf-fixture.ts';
import {financePdf} from '@betreuungsbuero/pdf/finance';
import {financeTemplateData} from '@betreuungsbuero/domain/finance-template';
import {pdfPayload} from '@betreuungsbuero/domain/pdf-payload';
import {financeTable} from '@betreuungsbuero/pdf/finance-table';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {loader,action} from '../apps/web/routes/finance-bank-report.ts';

const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP16 period statements use booked bank rows, historic cash carryover and checked same-case receipts, with revocable access',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresFinance(db.writerPool),s=finance(repo,undefined,financePdf,financeTable);
 const iban='DE12500105170648489890',providerAccountKey='fints:'+iban,version=randomUUID(),document=randomUUID();
 const window={from:'2001-02-01',through:'2001-02-28'};
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false)");
 await db.pool.query('INSERT INTO poc_documents(case_id,id) VALUES($1,$2)',[caseId,document]);
 await db.pool.query("INSERT INTO poc_document_versions(id,case_id,document_id,actor,spec,fingerprint,state,manifest) VALUES($1,$2,$3,'editor',$4,repeat('a',64),'available','{}')",[version,caseId,document,{filename:'Beleg <1>'}]);
 await db.pool.query('UPDATE poc_documents SET head=$1 WHERE id=$2',[version,document]);
 await db.pool.query("UPDATE poc_cases SET data=data||$2::jsonb WHERE id=$1",[caseId,{assets:{begin:[{category:'Girokonto',details:iban,amount:'1.00'}]}}]);
 const row={caseId,entry:'new',action:'add' as const,parent:'',reason:''};
 const account=await repo.change('editor',{...row,mutationId:randomUUID(),section:'accounts',expectedRevision:1,
  changes:{institution:'Bank <1>',iban,providerKey:providerAccountKey,fintsIban:iban,balance:'999.99',balanceDate:'2026-03-01'}});
 const id=account.entry.slice(4);
 await s.change('editor',{...row,mutationId:randomUUID(),section:'cash',expectedRevision:2,changes:{type:'einnahme',date:'2001-01-31',amount:'7.25',purpose:'Vortrag'}});
 await s.change('editor',{...row,mutationId:randomUUID(),section:'cash',expectedRevision:3,changes:{type:'ausgabe',date:'2001-02-10',amount:'0.25',purpose:'Bar'}});
 const tx={counterparty:'Bankkunde',purpose:'Test',currency:'EUR' as const,valueDate:'2001-03-01'};
 const sync=await repo.bankSync('editor',{caseId,entry:account.entry,mutationId:randomUUID(),expectedRevision:4},{providerAccountKey,transactions:[
  {...tx,id:'ft:2',amount:'-2.10',bookingDate:window.through},
  {...tx,id:'ft:1',amount:'10.00',bookingDate:window.from},
  {...tx,id:'ft:3',amount:'104.15',bookingDate:'2001-03-01'}]});
 const snapshot=await s.bankReportPreview('editor',caseId,window,[id]);
 assert.equal(snapshot.accounts[0].difference,'7.90');assert.equal(snapshot.accounts[0].transactions.length,2);
 assert.equal(snapshot.documents[0].version,version);
 const selected={id,openingBalance:'10,45',closingBalance:'18.35',checked:true,receipts:['',version],inventory:{category:'Girokonto',begin:'begin:0',end:'new'}};
 const c={caseId,label:'Testbericht',accounts:[selected],mutationId:randomUUID(),expectedRevision:sync.revision,...window};
 await assert.rejects(s.bankReportFreeze('reader',c),status(403));
 await assert.rejects(s.bankReportFreeze('editor',{...c,accounts:[{...selected,receipts:['',randomUUID()]}]}),status(422));
 await assert.rejects(s.bankReportFreeze('editor',{...c,accounts:[{...selected,closingBalance:'999.99'}]}),status(422));
 await assert.rejects(s.bankReportFreeze('editor',{...c,accounts:[{...selected,receipts:['']}]}),status(422));
 await assert.rejects(s.bankReportFreeze('editor',{...c,accounts:[{...selected,inventory:{...selected.inventory,begin:'new'}}]}),status(422));
 assert.deepEqual(await s.snapshots('editor',caseId),[]);
 const csrf='fixture-session',origin='https://office.invalid',path=origin+'/faelle/'+caseId+'/rechnungslegung';
 const context=createAppContext({actor:'editor',csrf,origin,finance:s,closeUnreadBody(){}} as AppContext);
 const args={context,params:{caseId},pattern:'/faelle/:caseId/rechnungslegung'};
 const read=async(suffix:string)=>{
  const url=new URL(path+suffix);return loader({...args,url,request:new Request(url)});
 };
 const form=await(await read('?'+new URLSearchParams({...window,account:id,preview:'1'}))).text();
 assert.match(form,/Bank &lt;1&gt;/);assert.match(form,/Beleg &lt;1&gt;/);assert.match(form,/7,90 EUR/);
 const post=async(token:string)=>{
  const body=new URLSearchParams({csrf:token,...window,revision:String(c.expectedRevision),mutationId:c.mutationId,label:c.label,count:'1',
    'category.0':'Girokonto','begin.0':'begin:0','end.0':'new','id.0':id,'rows.0':'2','opening.0':'10,45','closing.0':'18.35','checked.0':'yes','receipt.0.0':'','receipt.0.1':version});
  return action({...args,url:new URL(path),request:new Request(path,{method:'POST',headers:{origin},body})});
 };
 assert.equal((await post('incorrect')).status,403);
 const result=await post(csrf);assert.equal(result.status,303,await result.clone().text());
 const saved=await s.bankReportFreeze('editor',c);
 assert.ok(result.headers.get('location')!.endsWith(saved.entry));
 assert.match(await(await read('?snapshot='+saved.entry)).text(),new RegExp(document+'/versions/'+version+'/content'));
 const template=await s.template('reader',caseId,saved.entry);
 assert.equal(template.assets.begin.length,1);assert.equal(template.totals.netBegin,'10.45');assert.equal(template.totals.netEnd,'18.35');
 assert.equal((await s.read('editor',caseId,'assets-begin')).totals.total,'1.00');
 assert.equal((await s.snapshots('reader',caseId))[0].totals['assets-begin'],'10.45');
 assert.match(Buffer.from(await s.table('reader',caseId,saved.entry,'assets','csv')).toString(),/18\.35/);
 const [bank,cash]=template.accounting.accounts;
 assert.equal(bank.openingBalance,'10.45');assert.equal(bank.closingBalance,'18.35');
 assert.deepEqual(bank.transactions.map(r=>[r.originalId,r.balance,r.receiptVersion]),[['ft:1','20.45',''],['ft:2','18.35',version]]);
 assert.equal(cash.openingBalance,'7.25');assert.equal(cash.closingBalance,'7.00');assert.equal(cash.transactions.length,1);
 assert.equal((await s.bankReportPreview('editor',caseId,window,[id])).accounts[0].transactions[1].suggestedReceipt,version);
 assert.match(Buffer.from(await s.table('reader',caseId,saved.entry,'accounting','csv')).toString(),/18\.35/);
 assert.equal((await s.snapshots('reader',caseId))[0].bankFrom,window.from);
 assert.equal(Buffer.from(await s.pdf('reader',caseId,saved.entry,'accounting')).toString('ascii',0,4),'%PDF');
 for(const format of ['xlsx','ods'] as const)assert.equal(Buffer.from(await s.table('reader',caseId,saved.entry,'accounting',format)).toString('ascii',0,2),'PK');
 await assert.rejects(s.template('editor',otherCaseId,saved.entry));
 const pdf=postgresPdfExports(db.writerPool);
 const templateId='tpl_v159_accounting',tpl=(await pdfCatalog()).find(t=>t.id===templateId)!;
 const request={...pdfRequestFixture(templateId),values:{},caseRevision:saved.revision,source:{kind:'finance' as const,id:saved.entry,side:'end' as const}};
 const recipe={schemaVersion:1 as const,renderer:'r',mapping:'m',font:'f',template:null,lock:'l',node:'n',layout:'pdf-layout.v1' as const};
 const record=await pdf.reserve('editor',request,tpl,recipe);
 assert.match(JSON.stringify(record.snapshot.payload),/18,35/);
 await pdf.read('reader',caseId,request.exportId);
 await repo.bankSync('editor',{caseId,entry:account.entry,mutationId:randomUUID(),expectedRevision:saved.revision},{providerAccountKey,transactions:[
   {...tx,id:'ft:4',amount:'5.00',bookingDate:'2001-02-15'}]});
 assert.deepEqual(await s.template('editor',caseId,saved.entry),template);
 await db.pool.query("UPDATE poc_bank_grants SET can_view=false,can_manage=false WHERE actor='reader'");
 await assert.rejects(s.template('reader',caseId,saved.entry),status(404));
 await assert.rejects(s.report('reader',caseId,saved.entry,'assets'),status(404));
 await assert.rejects(pdf.read('reader',caseId,request.exportId),status(404));
 assert.deepEqual(await s.snapshots('reader',caseId),[]);
});

test('AP16 inventory at both dates projects a negative balance as a debt, without changing the source',async()=>{
 const period={from:'2025-01-01',through:'2025-01-31',accounts:[{
  id:'a',iban:'DE12500105170648489890',name:'Test',institution:'Test',holder:'Test',type:'Girokonto',openingBalance:'12.00',closingBalance:'-3.00',
  inventory:{category:'Girokonto',begin:'new',end:'new'},transactions:[{id:'ft:a',amount:'-15.00',currency:'EUR',bookingDate:'2025-01-15',valueDate:'2025-01-15',counterparty:'Test',purpose:'Test',receiptVersion:'',documentId:''}]}]};
 const data={holder:'Test',bankPeriod:period},copy=structuredClone(data);
 const meta={snapshotId:randomUUID(),caseId,sourceRevision:1,day:period.through,title:'Test'};
 const s=financeTemplateData(meta,data);
 assert.equal(s.totals.netBegin,'12.00');assert.equal(s.totals.netEnd,'-3.00');
 assert.equal(s.assets.debtsEnd[0].amount,'3.00');assert.equal(s.assets.end.length,0);
 const tpl=(await pdfCatalog()).find(t=>t.reportId==='asset_inventory')!;
 for(const side of ['begin','end'] as const){
  const request={...pdfRequestFixture(tpl.id),source:{kind:'finance' as const,id:meta.snapshotId,side},values:{}};
  const p=pdfPayload(tpl,request,s);
  assert.equal(p.values.date,side==='begin'?period.from:period.through);
  assert.throws(()=>pdfPayload(tpl,{...request,values:{avi_date:'2026-01-01'}},s),/Stichtag/);
 }
 assert.deepEqual(data,copy);
});
