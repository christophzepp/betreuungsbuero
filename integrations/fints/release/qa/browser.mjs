import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {fixture,caseId,otherCaseId} from '../../../../tools/test-lab/fixture.ts';
import {startServer} from '@betreuungsbuero/server/server';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {bankingCenter,bankObserver} from '@betreuungsbuero/persistence/banking-center';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {financeRuntime} from '../../../../ops/finance-runtime.ts';

const db=await fixture(),repo=postgresFinance(db.writerPool);
let app;
try{
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true)");
 const actor='editor',csrf='qa-fixture';
 const transport={directory:()=>[{blz:'50010517',name:'Beispielbank',city:'Mainz',host:'bank.invalid'}]};
 const banking=bankingCenter(db.writerPool,transport,false);
 for(const [id,iban,institution,amount] of [[caseId,'DE12500105170648489890','Beispielbank','-53.20'],[otherCaseId,'DE89370400440532013000','Landbank','456.23']]){
  const receipt=await repo.change(actor,{caseId:id,expectedRevision:1,mutationId:randomUUID(),section:'accounts',entry:'new',action:'add',parent:'',reason:'',
     changes:{institution,iban,providerKey:'fints:'+iban,fintsIban:iban,balance:amount,balanceDate:'2026-03-20'}});
  await bankObserver(db.writerPool,false)(actor,id,receipt.entry,{iban,capabilities:['transfer','batch','sync'],retentionDays:180});
 }
 app=await startServer(healthNotes(postgresNotes(db.writerPool)),0,undefined,undefined,undefined,{
  authenticate:()=>({actor,csrf}),configure:express=>{express.use((_req,res,next)=>{res.locals.poc.banking=banking;next();});}
 },undefined,undefined,undefined,undefined,await financeRuntime(db.writerPool));
 await mkdir('test-results/bank',{recursive:true});
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
   const width=engine===chromium?1250:390;
   const page=await browser.newPage({viewport:{width,height:905},javaScriptEnabled:false,locale:'de-DE'});
   page.setDefaultTimeout(7500);
   const get=async(tab)=>{
    const res=await page.goto(app.origin+'/banking?tab='+tab);assert.equal(res.status(),200);
    assert.ok(await page.getByRole('heading',{name:'Banking-Zentrale',exact:true}).isVisible());
    assert.ok(await page.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth));
   };
   await get('overview');
   assert.equal(await page.locator('article').count(),2);
   assert.ok((await page.locator('body').innerText()).includes('DE12 5001 0517 0648 4898 90'));
   await page.screenshot({path:'test-results/bank/'+engine.name()+'.png',fullPage:true});
   const card=page.locator('article').first();
   await card.locator('summary').click();
   await card.getByLabel('Suchtext').fill('Rentenservice');
   await card.getByLabel('Zahlungsart').selectOption('pension');
   await card.getByRole('button',{name:'Erwartung speichern'}).click();
   await page.getByText('Änderung gespeichert.').waitFor();
   await get('connect');
   await page.getByLabel('Zuordnen',{exact:true}).first().check();
   await page.getByLabel('Zugangsname für markierte Konten').first().fill('Bankzugang Nord');
   await page.getByRole('button',{name:'Zuordnung speichern'}).first().click();
   await page.getByText('Änderung gespeichert.').waitFor();
   await get('review');
   await card.getByLabel('Anfangssaldo laut Auszug').fill('0,00');
   await card.getByLabel('Endsaldo laut Auszug').fill('50,00');
   await card.getByRole('button',{name:'Salden abgleichen'}).click();
   await page.getByText(/Soll\/Ist-Vergleich/).first().waitFor();
   await get('directory');await page.getByText('Beispielbank',{exact:true}).waitFor();
   await get('payments');console.log(engine.name(),'Banking center verified without client JavaScript');
  }finally{await browser.close();}
 }
}finally{await app?.close();await db.close();}
