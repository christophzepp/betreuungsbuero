import type {Pool} from 'pg';
import type {LegacyBankPage} from '@betreuungsbuero/contracts/finance-legacy-orders';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {databaseFault} from './occ.ts';
import {Fault} from '@betreuungsbuero/contracts';
export async function legacyBankOrders(pool:Pool,actor:string,id:string,cursor:string):Promise<LegacyBankPage>{
 let after='';if(cursor)try{const c=JSON.parse(Buffer.from(cursor,'base64url').toString());if(!Array.isArray(c)||c.length!==3||c[0]!==actor||c[1]!==id||typeof c[2]!=='string'||!/^[a-f0-9]{64}$/.test(c[2]))throw financeInvalid();after=c[2];}catch{throw financeInvalid();}
 try{const {rows}=await pool.query('SELECT * FROM public.poc_bank_legacy_orders_read($1,$2,$3)',[actor,id,after]),more=rows.length>50;if(more)rows.pop();return {items:rows.map(r=>({key:r.key,kind:r.kind,legacyId:r.legacy_id,caseId:r.case_id,values:r.value})),next:more?Buffer.from(JSON.stringify([actor,id,rows.at(-1).key])).toString('base64url'):null};}catch(e){if((e as {code?:string}).code==='P0403')throw new Fault(403,'WRITE_FORBIDDEN','Die Berechtigung für Bankdaten fehlt.');throw databaseFault(e);}
}
