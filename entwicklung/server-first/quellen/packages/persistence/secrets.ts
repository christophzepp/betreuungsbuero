import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {SecretRepository,StoredSecret} from '@betreuungsbuero/application/secrets';
import {identityFault} from './identity.ts';
import {assertOccRole} from './occ.ts';
const meta=(r:any)=>({editable:r.editable??true,id:r.id,scope:r.scope,owner:r.owner,area:r.area,label:r.label,revision:r.revision,configured:true,fingerprint:r.fingerprint,testedAt:r.tested_at,testState:r.test_state,...(r.envelope?{envelope:r.envelope}:{})});
export function postgresSecrets(pool:Pool):SecretRepository{const call=async(name:string,args:unknown[])=>{await assertOccRole(pool);try{return (await pool.query(`SELECT public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) value`,args)).rows[0].value;}catch(e){throw identityFault(e);}};return {
 async list(a){return (await call('poc_secret_list',[a])).map(meta);},
 async resolve(...args){const r=await call('poc_secret_resolve',args);return r?meta(r) as StoredSecret:null;},
 change:(a,c)=>call('poc_secret_change',[a,c]),
 async test(actor,command,probe){
  const db=await pool.connect();
  try {
   // Use one connection and a fresh snapshot after waiting, including across server processes.
   // No account or global revision lock is held during the bounded read-only provider call.
   await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
   await assertOccRole(db);
   const lock=JSON.stringify(['secret-test',actor,command.mutationId.toLowerCase()]);
   await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[lock]);
   const prior=(await db.query('SELECT public.poc_identity_receipt($1,$2) AS receipt',[actor,command.mutationId])).rows[0].receipt;
   let result={};
   if(!prior){
    const m=command.meta;
    const row=(await db.query(`SELECT public.poc_secret_read($1,$2,$3,$4) AS stored,
      public.poc_settings_read($1)->'revision' AS revision`,[actor,m.scope,m.owner,m.id])).rows[0];
    if(!row.stored)throw new Fault(404,'NOT_FOUND','Kein Geheimnis gespeichert.');
    if(row.stored.area!==m.area)throw new Fault(409,'IDENTITY_CONFLICT','Geheimnisbereich wurde geändert.');
    if(row.revision!==command.expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Der Stand wurde geändert. Angaben vor der Prüfung erneut vergleichen.');
    const stored=meta(row.stored) as StoredSecret;
    result={secretRevision:stored.revision,testState:await probe(stored)};
   }
   // Revalidate current permission and fingerprint even on replay after replacement/removal.
   const saved=await db.query('SELECT public.poc_secret_change($1,$2) AS receipt',[actor,{...command,...result}]);
   await db.query('COMMIT');
   return saved.rows[0].receipt;
  } catch(error) {
   await db.query('ROLLBACK').catch(()=>{});
   throw identityFault(error);
  } finally { db.release(); }
 },
};}
