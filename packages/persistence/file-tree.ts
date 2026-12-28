import type {Pool} from 'pg';import type {FileTreeRepository} from '@betreuungsbuero/contracts/file-tree';import {Fault} from '@betreuungsbuero/contracts';import {assertOccRole,databaseFault} from './occ.ts';
export function postgresFileTree(pool:Pool):FileTreeRepository{
 async function call(fn:string,args:unknown[]){try{return (await pool.query(`SELECT public.${fn}($1,$2) value`,args)).rows[0].value;}catch(e){const code=(e as {code?:string}).code;if(code==='P0412')throw new Fault(412,'DOCUMENT_CONFLICT','Ihre Ordneransicht wurde inzwischen geändert. Gespeicherte Ansicht neu öffnen.');if(code==='P0480'||code==='23505')throw new Fault(409,'KEY_REUSED','Diese Vorgangskennung gehört zu einer anderen persönlichen Einstellung.');throw databaseFault(e);}}
 return {read:(actor,scope)=>call('poc_file_tree_read',[actor,scope]),async change(actor,c){await assertOccRole(pool);return call('poc_file_tree_change',[actor,c]);}};
}
