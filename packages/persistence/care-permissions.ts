import type {Pool,PoolClient} from 'pg';
import {databaseFault} from './occ.ts';
export async function carePermission(db:Pool|PoolClient,actor:string,section:string,write=false){
 try{const r=(await db.query('SELECT public.poc_identity_care_check($1,$2,$3) AS writable',[actor,section,write])).rows[0];return r.writable===true;}
 catch(e){throw databaseFault(e);}
}
