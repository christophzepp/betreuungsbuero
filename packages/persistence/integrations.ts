import {createHash} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {IntegrationGrant,IntegrationCall} from '@betreuungsbuero/contracts/integrations';
import {assertOccRole} from './occ.ts';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
function failure(e:unknown){const code=(e as {code?:string}).code;const mapped:Record<string,()=>Fault>={P0401:()=>new Fault(401,'AUTH_REQUIRED','Schnittstellenzugang abgelaufen oder widerrufen.'),P0403:()=>new Fault(403,'WRITE_FORBIDDEN','Schnittstellenfreigabe fehlt.'),P0404:()=>new Fault(404,'NOT_FOUND','Vorgang nicht gefunden.'),P0409:()=>new Fault(409,'KEY_REUSED','Vorgangskennung bereits anders verwendet.'),P0412:()=>new Fault(412,'REVISION_CONFLICT','Ausgangsstand oder Vorschlagsfrist ist nicht mehr gültig.'),P0422:()=>new Fault(422,'INVALID_INPUT','Schnittstellenfreigabe prüfen.'),'23505':()=>new Fault(409,'KEY_REUSED','Kennung bereits belegt.')};return mapped[code??'']?.()??e;}
export function postgresIntegrations(pool:Pool){
 async function tx<T>(run:(db:PoolClient)=>Promise<T>):Promise<T>{const db=await pool.connect();try{await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await assertOccRole(db);const r=await run(db);await db.query('COMMIT');return r;}catch(e){await db.query('ROLLBACK');throw failure(e);}finally{db.release();}}
 const val=async(db:PoolClient,sql:string,args:unknown[])=>{const r=await db.query(sql,args);return r.rows[0]?.value;};
 const authenticate=(db:PoolClient,token:string)=>val(db,'SELECT public.poc_integration_auth($1) value',[hash(token)]) as Promise<IntegrationGrant>;
 return {
  list:(actor:string)=>tx(db=>val(db,'SELECT public.poc_integration_list($1) value',[actor])),
  change:(actor:string,c:Record<string,unknown>)=>tx(db=>val(db,'SELECT public.poc_integration_change($1,$2) value',[actor,c])),
  // Authenticate at request entry; never hold a database connection during a streamed transfer.
  withGrant:async<T>(token:string,run:(grant:IntegrationGrant)=>Promise<T>)=>run(await tx(db=>authenticate(db,token))),
  propose:(token:string,id:string,c:IntegrationCall)=>tx(db=>val(db,'SELECT public.poc_integration_propose($1,$2,$3) value',[hash(token),id,c])),
  proposal:(actor:string,id:string)=>tx(db=>val(db,'SELECT public.poc_integration_proposal($1,$2,false) value',[actor,id])),
  approve:async<T>(actor:string,id:string,run:(g:IntegrationGrant,c:IntegrationCall)=>Promise<T>)=>{const {proposal,grant}=await tx(db=>val(db,'SELECT public.poc_integration_proposal($1,$2,false) value',[actor,id]));const result=await run(grant,proposal.command);await tx(db=>db.query('SELECT public.poc_integration_confirm($1,$2,$3)',[actor,id,result]));return result;},
 };
}
