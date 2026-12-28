import {createHash} from 'node:crypto';
import {parseStatement} from '@betreuungsbuero/domain/finance-statement';
import {compareSources} from './finance-file-match.ts';
import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {bankBatch,normalizedIban,validIban,type BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import type {BankOrder} from '@betreuungsbuero/contracts/finance-orders';
import type {OfficeAccountPage,OfficeBankStore} from '@betreuungsbuero/application/office-bank';
import {orderOccurrences,singleDrafts} from './finance-order-series.ts';
import {assertOccRole,databaseFault} from './occ.ts';
import {bankObserver} from './banking-center.ts';

const conflict=()=>new Fault(409,'FINANCE_CONFLICT','Kontozuordnung, Buchung oder Auftragsstatus prüfen. Eine erneute Übermittlung ist gesperrt.');
function failure(e:unknown){
 const code=(e as {code?:string})?.code;
 if(code==='P0412')return new Fault(412,'REVISION_CONFLICT','Das Bürokonto wurde geändert. Bitte den aktuellen Stand prüfen.');
 if(code==='P0403')return new Fault(403,'WRITE_FORBIDDEN','Für diesen Vorgang im Bürobanking fehlt die Berechtigung.');
 if(['23505','P0490','P0460'].includes(code??''))return conflict();
 return databaseFault(e);
}
function scope(id:string,entry:string){if(entry!=='ref:'+id)throw conflict();}
function receipt(c:{caseId:string;entry:string;mutationId:string},revision:number,operation:FinanceReceipt['operation']):FinanceReceipt{
 return {caseId:c.caseId,entry:c.entry,mutationId:c.mutationId,revision,operation,section:operation==='finance.order.v1'?'orders':'accounts',
  status:'committed',committedAt:new Date().toISOString()};
}

export function postgresOfficeBank(pool:Pool):OfficeBankStore{
 async function atomic<T>(run:(db:PoolClient)=>Promise<T>):Promise<T>{
  const db=await pool.connect();
  try{
   await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await db.query("SET LOCAL lock_timeout='5s'");
   await assertOccRole(db);
   const result=await run(db);await db.query('COMMIT');return result;
  }catch(e){try{await db.query('ROLLBACK');}catch{/* Connection lost. */}throw failure(e);}
  finally{db.release();}
 }
 async function query<T>(db:Pool|PoolClient,actor:string,op:string,id?:string,c:unknown={}):Promise<T>{
  try{return (await db.query('SELECT public.poc_office_bank($1,$2,$3,$4) value',[actor,op,id??null,JSON.stringify(c)])).rows[0].value;}
  catch(e){throw failure(e);}
 }
 function write<T>(actor:string,op:string,id:string,c:unknown){return atomic(db=>query<T>(db,actor,op,id,c));}
 const index=(actor:string,id?:string)=>query<OfficeAccountPage>(pool,actor,'index',id);
 const finish=(id:string,order:string,token:string|null,ref:string)=>atomic(async db=>{
  await db.query('SELECT public.poc_office_bank_finish($1,$2,$3,$4)',[id,order,token,ref]);
 });
 const orders=(actor:string,id:string,filter:{id?:string;after?:string})=>query<BankOrder[]>(pool,actor,'orders',id,filter);
 return {
  index,
  async statement(actor,c){
   const page=await index(actor,c.caseId),a=page.accounts[0];
   if(!page.canManage)throw new Fault(403,'WRITE_FORBIDDEN','Für den Auszugsimport fehlt die Verwaltungsberechtigung.');
   if(!a.bound)throw conflict();
   const s=parseStatement(c.text);
   if(s.iban!==a.iban)throw financeInvalid('Das ausgewählte Bürokonto stimmt nicht mit der IBAN im Auszug überein.');
   const payload={revision:c.expectedRevision,format:s.format,iban:s.iban};
   await atomic(async db=>{
    const candidates=await query<Parameters<typeof compareSources>[2]>(db,actor,'compare',c.caseId,{...payload,
     days:[...new Set(s.transactions.map(r=>r.bookingDate))],ids:s.transactions.map(r=>r.id)});
    const {rows,links}=compareSources(c,s,candidates);
    await query(db,actor,'statement',c.caseId,{...payload,rows,links,references:[],original:c.text,
     digest:createHash('sha256').update(c.text).digest('hex')});
   });
  },
  async discard(actor,id,revision){await write(actor,'discard',id,{revision});},
  async add(actor,input){await write(actor,'add',input.id,input);},
  history:(actor,id,window,offset,booking)=>query(pool,actor,'history',id,{...window,offset,booking}),
  publish:(actor,id,revision,items)=>write(actor,'publish',id,{revision,items}),
  journal:{
   observe:bankObserver(pool,true),
   check(actor,id,entry){scope(id,entry);return query(pool,actor,'check',id);},
   claim(actor,c){
    scope(c.caseId,c.entry);
    return write(actor,'reserve',c.caseId,{revision:c.expectedRevision,id:c.id,kind:c.action,details:c.details,provider:c.providerKey});
   },
   async assertPending(actor,id,order){await query(pool,actor,'assert',id,{id:order});},
   finish:(id,order,ref)=>finish(id,order,null,ref),
   async resolve(actor,id,entry,order,note,revision){scope(id,entry);await write(actor,'settle',id,{revision,id:order,note});}
  },
  repo:{
   async read(actor,id,section,parent,entry){
    if(section!=='accounts'||parent)throw financeInvalid();
    scope(id,entry);
    const {accounts:[a],canManage}=await index(actor,id);
    return {caseId:id,title:'Bürokonto',revision:a.revision,canWrite:canManage,section,parent,fields:[],items:[],next:null,total:1,totals:{},
     record:{entry,legacyId:null,readOnly:!canManage,values:{institution:a.institution,iban:a.iban,bic:a.bic,accountHolder:a.holder,
      balance:a.balance,balanceDate:a.balanceDay,...(a.bound?{providerKey:'fints:'+a.iban,fintsIban:a.iban}:{})}}};
   },
   async bankAccount(actor,id,entry,write){
    scope(id,entry);
    const {accounts:[a],canManage}=await index(actor,id);
    if(!a.bound||write&&!canManage)throw conflict();
    return {providerAccountKey:'fints:'+a.iban,revision:a.revision,direct:true};
   },
   async bankAssignments(actor,id,providers){
    const {accounts:[a],canManage}=await index(actor,id),p=providers?.[0];
    if(!canManage||providers?.length!==1||p?.iban!==a.iban||p.providerAccountKey!=='fints:'+a.iban||p.currency!=='EUR')throw conflict();
    return {revision:a.revision,items:[{entry:'ref:'+id,label:a.institution,iban:a.iban,status:a.bound?'bound':'matched',
     providerAccountKey:p.providerAccountKey,balance:null,balanceDay:null}]};
   },
   async change(actor,c){
    scope(c.caseId,c.entry);
    if(c.action!=='change'||c.section!=='accounts'||c.parent)throw financeInvalid();
    const f=c.changes,revision=c.expectedRevision;
    const updated=await ('fintsIban' in f?write<number>(actor,'bind',c.caseId,{revision,iban:f.fintsIban,provider:f.providerKey,bic:f.bic}):
     write<number>(actor,'balance',c.caseId,{revision,balance:f.balance,day:f.balanceDate}));
    return receipt(c,updated,'finance.change.v1');
   },
   async bankWindow(actor,id,entry,window){
    scope(id,entry);const rows=await query<BankTransaction[]>(pool,actor,'window',id,window);
    if(rows.length>50000)throw new Fault(422,'REPORT_LIMIT','Bitte den Zeitraum für den Buchungsabgleich aufteilen.');
    return rows;
   },
   async bankSync(actor,c,value,links,references=[]){
    scope(c.caseId,c.entry);
    const batch=bankBatch(value),matched=links??[];
    const ids=new Set([...batch.transactions,...matched.map(l=>l.incoming)].filter(t=>t.amount.startsWith('-')).map(t=>t.id));
    const refs=references.map(r=>{
     if(!ids.delete(r.id)||!validIban(r.iban)||typeof r.endToEndId!=='string'||r.endToEndId.length>35)throw financeInvalid();
     return {id:r.id,iban:normalizedIban(r.iban),endToEndId:r.endToEndId};
    });
    const revision=await write<number>(actor,'sync',c.caseId,{revision:c.expectedRevision,provider:batch.providerAccountKey,
     rows:batch.transactions,links:matched,references:refs});
    return receipt(c,revision,'finance.sync.v1');
   },
   orders:{
    list:(actor,id,after)=>orders(actor,id,{after:after||undefined}),
    async get(actor,id,order){
     const [current]=await orders(actor,id,{id:order});
     if(!current)throw new Fault(404,'NOT_FOUND','Büroauftrag nicht gefunden.');
     return current;
    },
    async change(actor,c,token){
     if(c.action==='create')scope(c.caseId,c.account);
     return atomic(async db=>{
      let revision=c.expectedRevision;
      const orders=orderOccurrences(c);
      for(const row of !c.batch&&c.payments.length>1?singleDrafts(orders):orders){
       const payment=row.batch?row.payments:row.payments[0];
       revision=await query<number>(db,actor,row.action,row.caseId,{id:row.id,revision,note:row.note,payment,token});
      }
      return {...receipt({...c,entry:c.id},revision,'finance.order.v1'),orderId:c.id,...(token?{claimToken:token}:{})};
     });
    },
    claimed:(actor,id,order,token)=>query(pool,actor,'claimed',id,{id:order,token}),
    finish
   }
  }
 };
}
