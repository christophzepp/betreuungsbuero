import {readFile} from 'node:fs/promises';
import type {PoolClient} from 'pg';

export async function fileAccessInstall(db:PoolClient){
 const {rows:[state]}=await db.query(`SELECT
  obj_description(to_regprocedure('public.poc_file_scope(text,text,boolean)'),'pg_proc') IS DISTINCT FROM 'file-scope-uuid-v1' AS scope_needed,
  obj_description('public.poc_file_change(text,jsonb)'::regprocedure,'pg_proc') AS chat_version`);
 if(state.scope_needed)await db.query(await readFile(new URL('../packages/persistence/file-access-index.sql',import.meta.url),'utf8'));
 if(state.chat_version==='file-chat-source-v1')return state.scope_needed as boolean;
 if(state.chat_version!==null)throw Error('FILE_CHANGE_UPGRADE_UNKNOWN_VERSION');
 // Reuse the fresh-install definition only. CREATE OR REPLACE keeps the
 // function identity, ownership and ACL. Never replay table or grant setup.
 const sql=await readFile(new URL('../packages/persistence/files.sql',import.meta.url),'utf8');
 const start='-- BEGIN file-chat-source-v1',end='-- END file-chat-source-v1';
 const split=sql.split(start);
 if(split.length!==2||split[1].split(end).length!==2)throw Error('FILE_CHANGE_UPGRADE_MISSING');
 const definition=split[1].split(end)[0].trim();
 if(!definition.startsWith('CREATE OR REPLACE FUNCTION public.poc_file_change(')||
    !definition.endsWith("COMMENT ON FUNCTION public.poc_file_change(text,jsonb) IS 'file-chat-source-v1';"))
  throw Error('FILE_CHANGE_UPGRADE_INVALID');
 await db.query(definition);
 return true;
}
