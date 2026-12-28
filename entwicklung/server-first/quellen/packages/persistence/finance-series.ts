import {cashDocumentation} from './finance-documentation.ts';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid,type FinanceCommand} from '@betreuungsbuero/contracts/finance';
import {collection,index,cents,object} from '@betreuungsbuero/domain/finance-ledger';
import {nextDay} from '@betreuungsbuero/domain/finance-money';
import {validDay} from '@betreuungsbuero/contracts/values';
export async function financeSeries(db:PoolClient,actor:string,c:FinanceCommand,data:Record<string,unknown>){
 const list=collection(data,'cash'),template=list[index(list,c.entry)],through=String(c.changes.through);
 const amount=cents(template.amount);
 if(typeof template.id!=='string'||!template.id.trim()||list.filter(row=>row.id===template.id).length!==1
  ||Object.hasOwn(template,'seriesId')||Object.hasOwn(template,'source')||!validDay(template.date)
  ||typeof template.interval!=='string'||!['weekly','biweekly','monthly','quarterly','yearly'].includes(template.interval)
  ||!['einnahme','ausgabe'].includes(String(template.type))||amount===null||amount<0n
  ||[template.currency,template.waehrung].some(v=>v!==undefined&&v!==''&&v!=='EUR'))throw financeInvalid('Diese historische Serie muss zuerst geprüft werden.');
 const start=template.seriesLast??template.date;if(!validDay(start)||start<template.date)throw financeInvalid('Serienstand ist ungeklärt.');
 let day=String(start),revision=c.expectedRevision,count=0;
 while(day<through){
  day=nextDay(day,template.interval);
  if(day>through)break;
  if(++count>800)throw financeInvalid('Höchstens 800 Folgebuchungen je Vorgang. Bitte einen kürzeren Zeitraum wählen.');
  const identity=randomUUID();const value=(await db.query('SELECT public.poc_finance_series_post($1,$2,$3,$4,$5,$6,$7,$8) revision',[actor,c.caseId,revision,c.entry,day,identity,c.mutationId,c.reason])).rows[0].revision;
  if(!value)throw new Fault(412,'REVISION_CONFLICT','Die Serie wurde inzwischen geändert.');if(value>revision)await cashDocumentation(db,actor,c.caseId,c.mutationId,{...template,id:identity,__sfCareIdentity:identity,date:day});revision=value;
 }
 return {receipt:{caseId:c.caseId,mutationId:c.mutationId,revision,status:'committed' as const,committedAt:new Date().toISOString(),operation:'finance.change.v1' as const,section:'cash',entry:c.entry},eventType:'case.finance.series',event:{caseId:c.caseId,revision,section:'cash'}};
}
