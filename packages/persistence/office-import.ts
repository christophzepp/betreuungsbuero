import {officeRegisterSourceKinds,verifyOfficeRegisterProjection} from './office-register-import.ts';
import {DatabaseSync} from 'node:sqlite';
import {readFile,lstat,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import type {Pool} from 'pg';
import {createHash} from 'node:crypto';
import {officeValue,officeKind,officeMoney,type OfficeValue} from '@betreuungsbuero/contracts/office';
import {scheduleId,keys} from '@betreuungsbuero/contracts/scheduling';
import {invoiceTotal} from '@betreuungsbuero/domain/office';
import type {OfficeLine} from '@betreuungsbuero/contracts/office';
import {cents,decimal} from '@betreuungsbuero/domain/finance-money';
import {canonical} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
export const officeSourceTables=['finance_entries','finance_transactions','finance_statements','finance_receipts','outgoing_invoices','private_vehicles','mileage_rates','mileage_trips','office_json'] as const;
export type OfficeRaw={key:string;table:string;data:Record<string,unknown>};
export type OfficeSource={databaseSha256:string;rows:OfficeRaw[];identity:string};
export type OfficeImportItem={sourceKey:string;id:string;owner:string;value:OfficeValue;state:string;number:string;total:string;snapshot:Record<string,unknown>|null;deleted:boolean;reason:string};
export type OfficeImportAsset={sourceKey:string;id:string;itemId:string;path:string;sha256:string;bytes:number;filename:string;mime:string;publication:boolean};
export type OfficeImportPlan={id:string;sourceIdentity:string;items:OfficeImportItem[];assets:OfficeImportAsset[];payments:{id:string;invoiceId:string;day:string;amount:string}[]};
const hash=(v:Uint8Array|string)=>createHash('sha256').update(v).digest('hex');
const fail=(m:string)=>new Error('OFFICE_IMPORT_'+m);
export async function officeSource(filename:string):Promise<OfficeSource>{
 const info=await lstat(filename);if(!info.isFile()||info.isSymbolicLink())throw fail('SOURCE_NOT_REGULAR');
 for(const suffix of ['-wal','-journal'])try{if((await lstat(filename+suffix)).size)throw fail('CONSISTENT_SQLITE_COPY_REQUIRED');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const before=hash(await readFile(filename)),db=new DatabaseSync(filename,{readOnly:true}),rows:OfficeRaw[]=[];
 try{db.exec('BEGIN');for(const table of officeSourceTables){if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))continue;const stmt=db.prepare(`SELECT * FROM "${table}"`);stmt.setReadBigInts(true);for(const row of stmt.all()){if(table==='office_json'&&row.key!=='qualifikationen')continue;
  const data=Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='bigint'?{$integer:v.toString()}:v instanceof Uint8Array?{$bytes:Buffer.from(v).toString('base64')}:v]));const id=String(row.id??row.key??'');if(!id)throw fail('SOURCE_KEY_REQUIRED');rows.push({key:table+':'+id,table,data});if(table==='office_json'){const value=JSON.parse(String(row.data_json));if(!value.entries||typeof value.entries!=='object'||Array.isArray(value.entries))throw fail('QUALIFICATIONS_SHAPE');for(const [person,entry] of Object.entries(value.entries)){if(!entry||typeof entry!=='object'||Array.isArray(entry))throw fail('QUALIFICATION_SHAPE');rows.push({key:'office_qualifications:'+person,table:'office_qualifications',data:entry as Record<string,unknown>});}}}
 }db.exec('COMMIT');}finally{db.close();}
 if(hash(await readFile(filename))!==before)throw fail('SOURCE_CHANGED');rows.sort((a,b)=>a.key.localeCompare(b.key,'en'));return {databaseSha256:before,rows,identity:hash(canonical({databaseSha256:before,rows}))};
}
function scalar(v:unknown){return v&&typeof v==='object'&&'$integer' in v?String((v as {$integer:string}).$integer):v;}
function amount(v:unknown){const n=cents(scalar(v));if(n===null)throw fail('AMBIGUOUS_AMOUNT');return decimal(n);}
function legacyDay(v:unknown){const s=String(v??'');if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);if(m)return m[3]+'-'+m[2]+'-'+m[1];throw fail('AMBIGUOUS_PAYMENT_DAY');}
function historicalPaid(v:Record<string,unknown>){const received=v.eingangsbetrag===null||v.eingangsbetrag===undefined?'0.00':amount(v.eingangsbetrag);return v.eingang_datum&&received==='0.00'?amount(v.summe):received;}
export function validateOfficeImport(source:OfficeSource,plan:OfficeImportPlan){
 keys(plan,['id','sourceIdentity','items','assets','payments']);scheduleId(plan.id);if(plan.sourceIdentity!==source.identity||source.identity!==hash(canonical({databaseSha256:source.databaseSha256,rows:source.rows}))||!Array.isArray(plan.items)||!Array.isArray(plan.assets)||!Array.isArray(plan.payments)||plan.items.length>100000||plan.assets.length>100000)throw fail('SOURCE_MISMATCH');
 const raw=new Map(source.rows.map(r=>[r.key,r])),ids=new Set<string>(),mapped=new Set<string>();
 const kinds:Record<string,string>={...officeRegisterSourceKinds,finance_entries:'budget',finance_transactions:'transaction',outgoing_invoices:'invoice',private_vehicles:'vehicle',mileage_rates:'rate',mileage_trips:'trip',office_qualifications:'qualification'};
 for(const i of plan.items){keys(i,['sourceKey','id','owner','value','state','number','total','snapshot','deleted','reason']);scheduleId(i.id);if(ids.has(i.id)||mapped.has(i.sourceKey)||typeof i.owner!=='string'||!i.owner||typeof i.reason!=='string'||!i.reason.trim()||typeof i.deleted!=='boolean')throw fail('MAPPING_REQUIRED');ids.add(i.id);mapped.add(i.sourceKey);officeKind(i.value.kind);
  const row=raw.get(i.sourceKey);if(!row)throw fail('MAPPING_SOURCE_MISSING');if(kinds[row.table]!==i.value.kind)throw fail('WRONG_MODULE');
  // Historical fields remain in raw archive. Only explicitly reviewed, valid projections enter active modules.
  officeValue(i.value);officeMoney(i.total);const v=row.data;verifyOfficeRegisterProjection(row.table,v,i.value);if(Object.hasOwn(officeRegisterSourceKinds,row.table)&&(i.state!=='draft'||i.total!=='0.00'||i.snapshot!==null||i.deleted))throw fail('REGISTER_STATE_CHANGED');
  if(i.value.kind==='invoice'){if(invoiceTotal(i.value.lines as OfficeLine[])!==i.total||v.re_datum&&legacyDay(v.re_datum)!==i.value.day||v.empfaenger!==undefined&&String(v.empfaenger)!==i.value.recipient||v.verwendungszweck!==undefined&&String(v.verwendungszweck)!==i.value.title)throw fail('HISTORICAL_INVOICE_PROJECTION_CHANGED');if(i.number!==String(v.re_nummer??'')||i.total!==amount(v.summe)||i.state!==(v.status==='storniert'?'cancelled':'issued')||!i.snapshot||canonical(i.snapshot)!==canonical({legacyRow:v,sourceIdentity:source.identity,sourceKey:i.sourceKey}))throw fail('HISTORICAL_INVOICE_CHANGED');}
  else if(i.number!=='')throw fail('UNEXPECTED_NUMBER');
  if(i.value.kind==='qualification'&&(i.value.title!==String(v.qualification??'')||i.value.stage!==String(v.einstufung??'')))throw fail('QUALIFICATION_CHANGED');
  if(i.value.kind==='budget'&&i.value.monthly!==(v.summe_monatlich===null||v.summe_monatlich===undefined?'':amount(v.summe_monatlich)))throw fail('HISTORICAL_MONTHLY_CHANGED');
  if(i.value.kind==='trip'&&(i.total!==amount(v.erstattungsbetrag_snapshot)||i.state!==String(v.status??'entwurf')||canonical(i.snapshot)!==canonical({legacyRow:v,sourceIdentity:source.identity,sourceKey:i.sourceKey})))throw fail('HISTORICAL_TRIP_CHANGED');
  if(i.value.kind==='transaction'&&v.currency&&v.currency!=='EUR')throw fail('UNSUPPORTED_CURRENCY');
  if(i.value.kind==='trip'&&v.kilometer!==undefined&&i.value.kilometers!==amount(v.kilometer))throw fail('HISTORICAL_DISTANCE_CHANGED');
  if(i.value.kind==='budget'&&i.value.amount!==amount(v.summe_gesamt)||i.value.kind==='transaction'&&i.value.amount!==amount(v.amount)||i.value.kind==='rate'&&i.value.amount!==amount(v.betrag_pro_km))throw fail('HISTORICAL_AMOUNT_CHANGED');
 }
 for(const row of source.rows){if(kinds[row.table]&&!mapped.has(row.key))throw fail('UNMAPPED_ROW');if(['finance_statements','finance_receipts'].includes(row.table)&&!plan.assets.some(a=>a.sourceKey===row.key))throw fail('MISSING_ORIGINAL_FILE');}
 const assets=new Set<string>();for(const a of plan.assets){keys(a,['sourceKey','id','itemId','path','sha256','bytes','filename','mime','publication']);scheduleId(a.id);scheduleId(a.itemId);if(assets.has(a.id)||!ids.has(a.itemId)||!raw.has(a.sourceKey)||!/^([a-f0-9]{64})$/.test(a.sha256)||!Number.isSafeInteger(a.bytes)||a.bytes<1||a.bytes>(a.publication?25000000:10485760)||typeof a.path!=='string'||!a.filename||a.filename.length>200||/[\\/\x00-\x1f]/.test(a.filename)||!['application/pdf','image/png','image/jpeg'].includes(a.mime)||typeof a.publication!=='boolean')throw fail('ASSET_MAPPING');assets.add(a.id);if(a.publication&&(a.mime!=='application/pdf'||plan.items.find(i=>i.id===a.itemId)?.value.kind!=='invoice'))throw fail('PUBLICATION_MAPPING');}
 const paid=new Set<string>();for(const payment of plan.payments){keys(payment,['id','invoiceId','day','amount']);scheduleId(payment.id);if(paid.has(payment.invoiceId))throw fail('PAYMENT_DUPLICATE');paid.add(payment.invoiceId);const i=plan.items.find(i=>i.id===payment.invoiceId&&i.value.kind==='invoice');if(!i)throw fail('PAYMENT_INVOICE');const row=raw.get(i.sourceKey)!.data;if(payment.amount!==historicalPaid(row)||payment.amount==='0.00'||legacyDay(row.eingang_datum)!==payment.day)throw fail('HISTORICAL_PAYMENT_CHANGED');}
 for(const i of plan.items.filter(i=>i.value.kind==='invoice'))if(historicalPaid(raw.get(i.sourceKey)!.data)!=='0.00'&&!paid.has(i.id))throw fail('MISSING_HISTORICAL_PAYMENT');
 return {identity:hash(canonical({sourceIdentity:source.identity,plan})),items:plan.items.length,assets:plan.assets.length,rawRows:source.rows.length};
}
export async function applyOfficeImport(pool:Pool,source:OfficeSource,plan:OfficeImportPlan,expected:string,root:string,dryRun=false){
 const summary=validateOfficeImport(source,plan);if(summary.identity!==expected)throw fail('PREVIEW_CHANGED');const base=await realpath(root),files=new Map<string,Buffer>();
 for(const a of plan.assets){const file=resolve(base,a.path);if(!file.startsWith(base+sep)||await realpath(file)!==file||(await lstat(file)).isSymbolicLink())throw fail('FILE_OUTSIDE_ROOT');const b=await readFile(file);if(b.length!==a.bytes||hash(b)!==a.sha256)throw fail('ORIGINAL_FILE_CHANGED');files.set(a.id,b);}
 const db=await pool.connect();try{await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await assertDurability(db);const owner=await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid IN('public.poc_office_items'::regclass,'public.poc_office_imports'::regclass) AND r.rolname=current_user");if(owner.rows[0].n!==2)throw fail('OWNER_REQUIRED');await db.query('LOCK TABLE poc_office_state,poc_office_items,poc_office_imports,poc_office_numbers IN EXCLUSIVE MODE');
 const prior=(await db.query('SELECT plan_hash FROM poc_office_imports WHERE id=$1',[plan.id])).rows[0];if(prior){if(prior.plan_hash!==expected)throw fail('IMPORT_ID_REUSED');await db.query('ROLLBACK');return {...summary,status:'already-imported'};}
 const rev=(await db.query('SELECT revision FROM poc_office_state')).rows[0].revision+1;if(rev>=2147483647)throw fail('REVISION_EXHAUSTED');
 for(const i of plan.items){if(!(await db.query('SELECT 1 FROM poc_office_grants WHERE actor=$1 AND enabled',[i.owner])).rowCount)throw fail('OWNER_MAPPING_MISSING');if(i.value.caseId&&!(await db.query('SELECT 1 FROM poc_cases WHERE id=$1',[i.value.caseId])).rowCount)throw fail('CASE_MAPPING_MISSING');
  await db.query('SELECT poc_office_validate($1)',[i.value]);if(Object.hasOwn(officeRegisterSourceKinds,rawRowTable(source,i.sourceKey))){for(const [key,kind]of [['budgetId','budget'],['transactionId','transaction']] as const)if(i.value[key]&&!(await db.query("SELECT 1 FROM poc_office_items WHERE id=$1 AND kind=$2 AND NOT deleted",[i.value[key],kind])).rowCount)throw fail('REGISTER_REFERENCE_MISSING');}await db.query('INSERT INTO poc_office_items(id,owner,kind,value,state,revision,number,total,snapshot,deleted,legacy) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)',[i.id,i.owner,i.value.kind,i.value,i.state,rev,i.number,i.total,i.snapshot,i.deleted]);await db.query("INSERT INTO poc_office_history SELECT id,$2,'migration','import',to_jsonb(i),clock_timestamp() FROM poc_office_items i WHERE id=$1",[i.id,rev]);
 }
 for(const payment of plan.payments)await db.query("INSERT INTO poc_office_payments(id,invoice_id,day,amount,actor,revision) VALUES($1,$2,$3,$4,'migration',$5)",[payment.id,payment.invoiceId,payment.day,payment.amount,rev]);
 for(const a of plan.assets){const b=files.get(a.id)!;if(a.publication)await db.query("INSERT INTO poc_office_outputs(item_id,snapshot_hash,bytes,sha256,renderer) SELECT id,encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'),$2,$3,'legacy-original' FROM poc_office_items WHERE id=$1",[a.itemId,b,a.sha256]);else await db.query("INSERT INTO poc_office_evidence(id,item_id,filename,mime,bytes,sha256,actor,revision) VALUES($1,$2,$3,$4,$5,$6,'migration',$7)",[a.id,a.itemId,a.filename,a.mime,b,a.sha256,rev]);}
 await db.query("INSERT INTO poc_office_numbers(year,last_value,style) SELECT y,max(n),CASE WHEN bool_or(re_style) THEN 'RE' ELSE 'short' END FROM (SELECT CASE WHEN number LIKE 'RE-%' THEN split_part(number,'-',2)::integer ELSE split_part(number,'-',2)::integer END y,CASE WHEN number LIKE 'RE-%' THEN split_part(number,'-',3)::integer ELSE split_part(number,'-',1)::integer END n,number LIKE 'RE-%' re_style FROM poc_office_items WHERE number ~ '^RE-[0-9]{4}-[0-9]{1,8}$' OR number ~ '^[0-9]{1,8}-[0-9]{4}$') s GROUP BY y ON CONFLICT(year) DO UPDATE SET last_value=greatest(poc_office_numbers.last_value,excluded.last_value),style=CASE WHEN poc_office_numbers.style='RE' OR excluded.style='RE' THEN 'RE' ELSE 'short' END");
 // Reject conflicting validity windows instead of inventing an ordering between historical records.
 if((await db.query("SELECT 1 FROM poc_office_items a JOIN poc_office_items b ON a.id<b.id AND a.kind=b.kind AND (a.kind='rate' OR a.owner=b.owner) WHERE a.kind IN('rate','qualification') AND NOT a.deleted AND NOT b.deleted AND a.value->>'from'<=coalesce(nullif(b.value->>'through',''),'9999-12-31') AND b.value->>'from'<=coalesce(nullif(a.value->>'through',''),'9999-12-31') LIMIT 1")).rowCount)throw fail('VALIDITY_CONFLICT');
 await db.query('INSERT INTO poc_office_imports(id,source_hash,plan_hash,raw,report) VALUES($1,$2,$3,$4,$5)',[plan.id,source.identity,expected,JSON.stringify(source.rows),summary]);await db.query('INSERT INTO poc_office_outbox(revision,kind,item_id) SELECT $1,kind,id FROM poc_office_items WHERE revision=$1',[rev]);await db.query('UPDATE poc_office_state SET revision=$1',[rev]);await db.query(dryRun?'ROLLBACK':'COMMIT');return {...summary,status:dryRun?'validated-rolled-back':'imported'};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}

function rawRowTable(source:OfficeSource,key:string){return source.rows.find(r=>r.key===key)?.table??'';}
