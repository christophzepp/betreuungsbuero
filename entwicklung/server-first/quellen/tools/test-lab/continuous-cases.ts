import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {blankSchedule} from '../../apps/web/scheduling-html.ts';
import {fixture,originalData} from './fixture.ts';

type Session={actor:string;caseId:string};
export async function continuousCases(db:Awaited<ReturnType<typeof fixture>>,sessions:Session[]){
 const calendar=scheduling(postgresScheduling(db.writerPool)),catalog=cases(postgresCases(db.writerPool));
 const day='2026-10-02';
 const alternates=sessions.map(()=>randomUUID());
 const totals={caseSearches:0,calendarReads:0,caseSwitches:0,deniedReads:0};
 for(const [i,s] of sessions.entries()){
  await db.pool.query('INSERT INTO poc_schedule_grants VALUES($1,true,false,false)',[s.actor]);
  await db.pool.query('INSERT INTO poc_cases(id,title,data) VALUES($1,$2,$3)',[alternates[i],'Dauerlauf Wechsel '+i,originalData]);
  await db.pool.query('INSERT INTO poc_access(actor,case_id,can_write) VALUES($1,$2,false)',[s.actor,alternates[i]]);
  for(const id of [s.caseId,alternates[i]]){
   const event={...blankSchedule(id,day),title:'Prüftermin '+i};
   await db.pool.query("INSERT INTO poc_schedule_items(id,source_id,owner,value) VALUES($1,'17171717-0000-4000-8000-000000000001',$2,$3)",[randomUUID(),s.actor,event]);
  }
 }
 return {
  totals,
  async visit(i:number,round:number){
   const {actor,caseId}=sessions[i],target=round%2?alternates[i]:caseId;
   const page=await catalog.list(actor,{q:'Dauerlauf',state:'active',year:'',cursor:'',limit:50,sort:'name'});
   assert.equal(page.total,2);
   assert.deepEqual(page.items.map(row=>row.caseId).sort(),[caseId,alternates[i]].sort());
   totals.caseSearches++;
   const item=await catalog.read(actor,target);
   assert.equal(item.caseId,target);
   if(round)totals.caseSwitches++;
   const events=await calendar.read(actor,{from:day,through:day,caseId:target,kind:'event',after:''});
   assert.equal(events.entries.length,1);
   assert.equal(events.entries[0].value.caseId,target);
   assert.equal(events.occurrences.length,1);
   totals.calendarReads++;
   if(round%5===0){
    const foreign=sessions[(i+1)%sessions.length].caseId;
    await assert.rejects(catalog.read(actor,foreign),(e:unknown)=>[403,404].includes(Number((e as {status:number}).status)));
    totals.deniedReads++;
   }
  }
 };
}
