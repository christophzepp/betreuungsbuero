import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {remunerationCalculation,remunerationRates} from '@betreuungsbuero/domain/office-remuneration';
import {remunerationRule,type RemunerationInput} from '@betreuungsbuero/contracts/office-remuneration';
import {officeFixture,officeFixtureValue} from './helpers/office-fixture.ts';
const input=(extra:Partial<RemunerationInput>={}):RemunerationInput=>({rule:remunerationRule,confirmedForPeriod:true,stage:'1',careStart:'2025-03-01',rows:[{from:'2026-01-01',through:'2026-04-30',asset:'M',housing:'S',duration:'AUTO'}],...extra});
test('AP21 remuneration keeps all 16 original rates, anniversary splitting and exact rounded partial sums',()=>{
 const r=remunerationCalculation(input());assert.equal(r.total,'612.00');assert.deepEqual(r.parts.map(p=>p.amount),['416.00','196.00']);assert.equal(r.lines.length,2);assert.equal(remunerationCalculation(input({careStart:'2024-02-29',rows:[{from:'2025-02-01',through:'2025-03-31',asset:'NM',housing:'A',duration:'AUTO'}]})).total,'517.00');
 assert.throws(()=>remunerationCalculation({...input(),confirmedForPeriod:false}));assert.throws(()=>remunerationCalculation(input({careStart:''})));assert.throws(()=>remunerationCalculation(input({rows:[...input().rows,...input().rows]})));assert.equal(Object.keys(remunerationRates).length,16);
});
test('AP21 server calculator agrees with the frozen legacy calculator and independent PostgreSQL arithmetic',async t=>{
 const {db,service,save,change}=await officeFixture(t);const original=await readFile('assets/legacy-source/615f443664e23b6e9d0fdd386c75f3a7228c991f8e77f7d0979383dd109cf033/blocks/0068-55028e1a4f8446ddd20bb7e7343fb2e41c3901f3b5b36fe2cfb21a4938735f4d.js','utf8');
 const names=['parseDateDE','daysInMonth','monthBoundary','monthFactor','remDuration','remFmtDEV1592','remCareStartV1592','remRowAmountV1592','remTotalsV1592'];const functions=names.map(name=>{const start=original.indexOf('function '+name+'(');assert.ok(start>=0);const end=original.indexOf('\nfunction ',start+1);return original.slice(start,end<0?undefined:end).split('\n/*')[0];}).join('\n');const context=vm.createContext({state:{caseData:{care:{startDate:'01.03.2025'}}}});vm.runInContext(original.match(/const REM_RATES=\{[^;]+;/)![0]+functions,context);
 const de=(day:string)=>day.slice(8)+'.'+day.slice(5,7)+'.'+day.slice(0,4);let compared=0;
 for(const stage of ['1','2'] as const)for(const asset of ['M','NM'] as const)for(const housing of ['A','S'] as const)for(const [from,through] of [['2026-01-01','2026-04-30'],['2026-01-31','2026-02-28'],['2026-03-01','2026-03-02'],['2026-04-01','2026-06-30']]){const c=input({stage,rows:[{from,through,asset,housing,duration:'AUTO'}]}),r=remunerationCalculation(c);context.args=[{from:de(from),to:de(through),status:asset,housing,duration:'AUTO'}];context.stage=stage;const legacy=vm.runInContext('remTotalsV1592(args,stage)',context);assert.equal(legacy.fehler.length,0);assert.equal(r.total,legacy.total.toFixed(2));const sql=(await db.pool.query('SELECT poc_office_remuneration($1)::text total',[c])).rows[0].total;assert.equal(sql,r.total);compared++;}assert.equal(compared,32);
 const calculation=input(),r=remunerationCalculation(calculation),id=await save('invoice',{calculation,lines:r.lines,from:'2026-01-01',through:'2026-04-30',stage:'1',overrideReason:'Gültigkeit und Stufe manuell geprüft'});await change('issue',id);assert.deepEqual((await service.detail('editor',id)).item.snapshot?.value&&(await service.detail('editor',id)).item.snapshot!.value,officeFixtureValue('invoice',{calculation,lines:r.lines,from:'2026-01-01',through:'2026-04-30',stage:'1',overrideReason:'Gültigkeit und Stufe manuell geprüft',due:'2026-11-02'}));
 await assert.rejects(save('invoice',{calculation,from:'2026-01-01',through:'2026-04-30',stage:'1',overrideReason:'Manuell'}),(e:any)=>e.status===422);
});
