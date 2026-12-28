import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {debtFollowUps,debtPayoff,debtWarnings} from '@betreuungsbuero/domain/finance-deadlines';
import {debtMirrors,financeTotals} from '@betreuungsbuero/domain/finance-ledger';
import {monthly,nextDay} from '@betreuungsbuero/domain/finance-money';

const loan={id:'d',glaeubiger:'Test',hauptforderung:'0.28',ratenhoehe:'0.01',ratenintervall:'täglich',status:'ratenzahlung',
 fristLinked:true,fristBasis:'2024-10-25',ratenbeginn:'2024-10-26',verwendungszweck:'Miete'};
function mirror(row:Record<string,unknown>,prior=''){
 const data={schuldenregulierung:[row],assets:{debtsBegin:[] as {category:string}[],debtsEnd:[] as {category:string}[]},
  livelihood:{expenses:[{source:'schuldenregulierung',sourceId:'d',id:'sr:d',ratenzahlungBis:prior}]}};
 debtMirrors(data,row);
 const first=structuredClone(data);debtMirrors(data,row);assert.deepEqual(data,first);
 return data;
}
test('AP16 one explicit civil reference for the expense, deadline, task and calendar draft',()=>{
 for(const [row,day] of [
  [loan,'2024-11-22'],
  [{...loan,basisGezahlt:'0.25'},'2024-10-28'],
  [{...loan,hauptforderung:'0.07',ratenhoehe:'0.03',ratenbeginn:undefined},'2024-10-28'],
  [{...loan,fristBasis:'2024-01-31',ratenintervall:'monatlich',basisGezahlt:'0.27'},'2024-02-29']
 ] as const){
  assert.equal(debtPayoff(row),day);
  assert.equal(mirror(row).livelihood.expenses[0].ratenzahlungBis,day);
  for(const action of Object.values(debtFollowUps(row)))assert.equal(action.date??action.dueDate,day);
 }
 assert.equal(mirror({...loan,fristLinked:false,basisGezahlt:'0.27'}).livelihood.expenses[0].ratenzahlungBis,'2024-10-26');
 const undated={...loan,fristLinked:false,ratenbeginn:''};
 assert.equal(mirror(undated,'2024-12-24').livelihood.expenses[0].ratenzahlungBis,'2024-12-24');
 assert.equal(mirror(undated).livelihood.expenses[0].ratenzahlungBis,'');
 assert.match(debtWarnings(undated).join(' '),/Bezugsdatum/);
 assert.throws(()=>debtPayoff({...loan,ratenintervall:''}),/Intervall/i);
 assert.throws(()=>nextDay('2026-03-31','constructor'));
 assert.equal(monthly('0.01','toString'),null);
 assert.equal(monthly('0.06','jährlich'),1n);
 assert.equal(financeTotals({schuldenregulierung:[loan,loan]},'debts').rate,'0.61');
});
test('AP16 asset category is projected once for both snapshots without replacing user input',()=>{
 for(const [verwendungszweck,kategorie,expected] of [
  ['Miete','','Mietschulden'],['Hypothek','','Hypothekendarlehen / Immobilienkredit'],
  ['Nebenkosten','Eigen','Eigen'],['Gaststätte','','Forderung / Verbindlichkeit']]){
  const row={...loan,verwendungszweck,kategorie};
  const {assets}=mirror(row);
  assert.equal(assets.debtsBegin[0].category,expected);assert.equal(assets.debtsEnd[0].category,expected);
  assert.equal(row.kategorie,kategorie);
 }
});
test('AP16 ambiguous cash templates never generate euro entries, including via the PostgreSQL function',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());
 const service=finance(postgresFinance(db.writerPool));
 const template={id:'cash',amount:'1.00',date:'2026-01-01',type:'einnahme',interval:'weekly',purpose:'Test'};
 const command=()=>({caseId,expectedRevision:1,mutationId:randomUUID(),section:'cash',entry:'0',parent:'',action:'series',changes:{through:'2026-01-08'},reason:'Prüfung'});
 for(const patch of [{currency:'USD'},{waehrung:'CHF',currency:'EUR'},{amount:null},{interval:null},{type:null},{seriesLast:'2025-12-25'},{id:''}]){
  await db.pool.query('UPDATE poc_cases SET data=data||$1::jsonb WHERE id=$2',[{handkasse:[{...template,...patch}]},caseId]);
  await assert.rejects(service.change('editor',command()),{status:422});
  await assert.rejects(db.writerPool.query('SELECT public.poc_finance_series_post($1,$2,1,$3,$4,$5,$6,$7)',
   ['editor',caseId,'0','2026-01-08',randomUUID(),randomUUID(),'Test']),{code:'P0422'});
 }
 await db.pool.query('UPDATE poc_cases SET data=data||$1::jsonb WHERE id=$2',[{handkasse:[template]},caseId]);
 await assert.rejects(service.change('reader',{...command(),changes:{through:template.date}}),{status:403});
 assert.equal((await service.read('editor',caseId,'cash')).revision,1);
 await service.change('editor',command());
 assert.equal((await service.read('editor',caseId,'cash')).totals.balance,'2.00');
});
