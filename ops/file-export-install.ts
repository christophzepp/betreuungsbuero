import {readFile} from 'node:fs/promises';import type {PoolClient} from 'pg';
export async function fileExportInstall(db:PoolClient,writer:string,worker?:string){
 for(const role of [writer,...(worker?[worker]:[])])if(!/^[a-z_][a-z0-9_]{0,62}$/.test(role))throw Error('IDENTITY_ROLE_INVALID');
 const exists=(await db.query("SELECT to_regclass('public.poc_file_exports') IS NOT NULL present")).rows[0].present;if(!exists)await db.query(await readFile(new URL('../packages/persistence/file-exports.sql',import.meta.url),'utf8'));
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_file_export_reserve(text,jsonb,jsonb),public.poc_file_export_read(text,text,uuid,uuid),public.poc_file_export_list(text,text,uuid,text),public.poc_file_export_quarantine(text,text,uuid,uuid) TO "${writer}"`);
 if(worker)await db.query(`GRANT SELECT ON public.poc_file_exports TO "${worker}"; GRANT EXECUTE ON FUNCTION public.poc_file_export_finish(uuid,uuid,uuid,jsonb) TO "${worker}"`);return !exists;
}
