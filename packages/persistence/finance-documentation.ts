import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {validDay} from '@betreuungsbuero/contracts/values';
import {cents,decimal} from '@betreuungsbuero/domain/finance-money';
export async function cashDocumentation(db:PoolClient,actor:string,id:string,mutation:string,row:Record<string,unknown>,retire=false){
 const amount=cents(row.amount);if(!retire&&(amount===null||amount<=0n||!validDay(row.date)))return;
 const identity=String(row.__sfCareIdentity??randomUUID()),kind=row.type==='einnahme'?'Bareinzahlung':'Barauszahlung';
 const fields=retire?{}:{type:'Finanzen, Vermögen & Schulden',date:String(row.date),occurredAt:String(row.date),year:String(row.date).slice(0,4),actor:String(row.recipient||'Betreute Person'),detail:kind+' gebucht',freeDetail:[kind,decimal(amount!)+' EUR',row.purpose,row.category].filter(Boolean).join(' – '),contactType:'',source:'care'};
 await db.query('SELECT public.poc_finance_documentation($1,$2,$3,$4,$5,$6,$7)',[actor,id,identity,typeof row.id==='string'?row.id:null,fields,mutation,retire]);
}
