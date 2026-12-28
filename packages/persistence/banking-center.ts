import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {bankWindow,validIban} from '@betreuungsbuero/contracts/finance-bank';
import {services} from '@betreuungsbuero/contracts/banking-center';
import {center} from '@betreuungsbuero/application/banking-center';
import type {BankObservation,FintsTransport} from '@betreuungsbuero/application/fints-ports';
import {databaseFault} from './occ.ts';

const record='SELECT public.poc_banking_record($1,$2,$3,$4,$5,$6)';
export function bankObserver(pool:Pool,desk:boolean){
 return async (actor:string,id:string,entry:string,result:BankObservation)=>{
   // Project an explicit allowlist. Never serialize the transport object or the credentials.
   const {iban,retentionDays,capabilities}=result;
   const range=result.from?bankWindow({from:result.from,through:result.through}):undefined;
   const gaps=range?(result.gaps??[]).map(g=>{
     const span=bankWindow({from:g.from,through:g.through});
     if(span.from<range.from||span.through>range.through||!['retention','incomplete','balance'].includes(g.reason))throw financeInvalid();
     return {...span,reason:g.reason};
   }):undefined;
   if(!validIban(iban)||capabilities?.some(c=>!Object.hasOwn(services,c))||retentionDays!==undefined&&
     (!Number.isSafeInteger(retentionDays)||retentionDays<0||retentionDays>999999))throw financeInvalid();
   const availableIbans=result.availableIbans?.filter(v=>/^DE\d{20}$/.test(v)&&validIban(v));
   try{
    await pool.query(record,[actor,desk,id,entry,range?'sync':'connect',{iban,capabilities,retentionDays,...range,gaps,availableIbans}]);
   }catch(e){throw databaseFault(e);}
 };
}
export function bankingCenter(pool:Pool,transport:FintsTransport|undefined,office:boolean){
 return center({
  office,direct:!!transport,directory:()=>transport?.directory?.()??[],
  async group(actor,keys,alias){
   const db=await pool.connect();
   try{
    await db.query('BEGIN');
    for(const k of [...keys].sort((a,b)=>(a.cid+a.entry).localeCompare(b.cid+b.entry))){
     await db.query(record,[actor,k.office,k.cid,k.entry,'alias',{alias,seq:k.seq,revision:k.revision,iban:k.iban}]);
    }
    await db.query('COMMIT');
   }catch(error){
    await db.query('ROLLBACK');
    if(['P0403','P0412'].includes((error as {code?:string}).code??''))throw new Fault(409,'FINANCE_CONFLICT','Konten oder Rechte geändert. Bitte Auswahl neu prüfen.');
    throw databaseFault(error);
   }finally{db.release();}
  },
  async list(actor,w,today){
    const res=await pool.query('SELECT public.poc_banking_overview($1,$2,$3,$4,$5) item',[actor,office,w.from,w.through,today]);
    return res.rows.map(r=>r.item);
  },
  async record(actor,k,item){
    try{
     const {op,...fields}=item;
     await pool.query(record,[actor,k.office,k.cid,k.entry,op,{...fields,seq:k.seq,revision:k.revision,iban:k.iban}]);
    }catch(error){
     const code=(error as {code?:string}).code;
     if(code==='P0412')throw new Fault(412,'REVISION_CONFLICT','Kontostand oder Prüfung hat sich geändert. Bitte neu laden.');
     if(code==='P0403')throw new Fault(403,'WRITE_FORBIDDEN','Für dieses Konto fehlt die Berechtigung.');
     throw databaseFault(error);
    }
  },
  async rows(actor,k,w){
    const list=await pool.query(
      'WITH acc AS (SELECT * FROM public.poc_banking_inventory($1,$2) WHERE office=$3 AND cid=$4 AND entry=$5)'+
      ' SELECT a.revision,a.title,a.iban,t.data FROM acc a LEFT JOIN public.poc_banking_rows($1,$2,$3,$4,$5,$6,$7) t ON true'+
      " ORDER BY t.data->>'bookingDate',t.data->>'id' LIMIT 50001",[actor,office,k.office,k.cid,k.entry,w.from,w.through]);
    const a=list.rows[0];
    if(!a)throw new Fault(404,'NOT_FOUND','Konto nicht freigegeben.');
    if(list.rows.length>50000)throw new Fault(422,'REPORT_LIMIT','Mehr als 50.000 Buchungen. Bitte den Zeitraum aufteilen.');
    return {title:a.title+' · '+a.iban,revision:a.revision,rows:a.data?list.rows.map(r=>r.data):[]};
  }
 });
}
