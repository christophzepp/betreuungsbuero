'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../frontend/calendar-plan.js'),'utf8');
const day='2026-12-13';
function calendar(storage=new Map()){
  const handlers={},dialog={setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false}};
  const ctx={location:{hash:''},window:{addEventListener(){},__calendarBridge:{reload(){},row:e=>'('+e.id+')'}},
    document:{addEventListener:(k,fn)=>handlers[k]=fn,createElement:()=>dialog,body:{append(){}}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
  vm.runInNewContext(source,ctx);
  const click=dataset=>handlers.click({target:{closest:()=>({dataset})},preventDefault(){},stopPropagation(){}});
  return {plan:ctx.window.__calendarPlan,click,dialog};
}
const row={caseId:'a',caseDisplay:'Mara Beispiel',fr:{id:'d1',title:'Widerspruch',dueDate:day,calEventId:'event',todoId:'task'}};
test('Ein Tag mit nur einer Frist behält Betreff, Fall und Tagesliste in beiden Ansichten',async()=>{
  const storage=new Map(),{plan,click}=calendar(storage);
  const items=plan.merge([{id:'event',caseId:'a'}],[{__todoId:'task',caseId:'a'}],[row,row]);
  assert.equal(items.length,1);
  assert.equal(plan.compact,false);
  assert.equal(plan.count(items).length,1);
  assert.equal(plan.entries(day).length,1);
  assert.equal(plan.subject(items[0]),'Widerspruch');
  assert.match(plan.caption(items[0],''),/Widerspruch.*kp-person.*Mara Beispiel/);
  assert.match(plan.counters(day),/title="1 Frist"/);
  await click({kp:'counts'});
  assert.equal(calendar(storage).plan.compact,true);
  assert.equal(plan.count(items).length,0);
  assert.equal(plan.entries(day).length,1);
  assert.equal(plan.monthCount(day),', 1 Frist');
  assert.match(plan.grouped([], [day],()=>''),/deadline:/);
  await click({kp:'details'});
  assert.equal(calendar(storage).plan.compact,false);
  plan.count([]);
  assert.equal(plan.counters(day),'');
  assert.equal(plan.entries(day).length,0);
});
test('Volle Tagesliste priorisiert kritische Fristen und Termine. Zähler öffnen nur ihre Kategorie',async()=>{
  const {plan,dialog,click}=calendar();
  const deadlines=Array.from({length:14},(_,i)=>({...row,fr:{...row.fr,id:String(i),title:'Nachweis '+i,critical:i===13}}));
  const items=plan.merge([{id:'a',title:'Visite',startAt:day+'T12:30'}],[{id:'b',__pseudoList:'tasks',title:'Post',startAt:day+'T00:00'}],deadlines);
  plan.count(items);
  await click({kp:'day',date:day});
  assert.equal(dialog.innerHTML.match(/class="kp-day-row"/g).length,16);
  assert.match(dialog.innerHTML,/Kritisch.*Nachweis 13.*12:30 Uhr.*Visite.*Nachweis 0/);
  await click({kpDay:day,kind:'fristen'});
  assert.equal(dialog.innerHTML.match(/class="kp-day-row"/g).length,14);
  assert.doesNotMatch(dialog.innerHTML,/Visite|Post/);
  assert.equal(plan.count(items,true).length,16);
  assert.equal(plan.counters(day),'');
});
test('Fallübergreifende Zuordnung trennt identische Kennungen und maskiert Inhalte auch im Tagesdialog',async()=>{
  const {plan,dialog,click}=calendar();
  const items=plan.merge([{id:'event',caseId:'b',caseLabel:'<img>',title:'<script> & Termin',location:'<svg>',startAt:day+'T10:00'}],
    [{id:'todo:task',caseId:'b',__todoId:'task',__pseudoList:'tasks',title:'Aufgabe: Kontakt',startAt:day+'T00:00'}],[row]);
  assert.equal(plan.count(items).length,3);
  assert.equal(plan.subject(items[2]),'Kontakt');
  assert.match(plan.caption(items[1],''),/10:00.*&lt;script&gt; &amp; Termin.*&lt;img&gt;/);
  await click({kp:'day',date:day});
  assert.doesNotMatch(dialog.innerHTML,/<script>|<img>|<svg>/);
  assert.match(dialog.innerHTML,/&lt;svg&gt;/);
});
test('Einträge mit UTC-Zeit verwenden denselben lokalen Tag wie das Kalenderraster',()=>{
  const {plan}=calendar();
  plan.bind({day:()=>day,time:()=>'00:30'});
  const item={startAt:'2026-12-12T23:30:00Z',title:'Übergabe'};
  plan.count([item]);
  assert.equal(plan.entries(day)[0],item);
  assert.match(plan.caption(item,''),/00:30/);
});
