import {readFile} from 'node:fs/promises';
import type {PoolClient} from 'pg';

export async function fileAccessInstall(db:PoolClient){
 const {rows:[state]}=await db.query(`SELECT
  to_regclass('public.poc_file_items_parent_page') IS NULL AS page_missing,
  pg_get_indexdef(to_regclass('public.poc_file_items_parent_page')) AS page_definition,
  (SELECT indisvalid AND indisready FROM pg_index
    WHERE indexrelid=to_regclass('public.poc_file_items_parent_page')) AS page_ready,
  obj_description(to_regprocedure('public.poc_file_scope(text,text,boolean)'),'pg_proc') IS DISTINCT FROM 'file-scope-uuid-v1' AS scope_needed,
  obj_description('public.poc_file_change(text,jsonb)'::regprocedure,'pg_proc') AS chat_version`);
 const expected="CREATE INDEX poc_file_items_parent_page ON public.poc_file_items USING btree (scope, ((value ->> 'parentId'::text)), deleted, id)";
 if(!state.page_missing&&(!state.page_ready||state.page_definition!==expected))throw Error('FILE_PARENT_PAGE_INDEX_MISMATCH');
 if(state.scope_needed||state.page_missing){
  await db.query(await readFile(new URL('../packages/persistence/file-access-index.sql',import.meta.url),'utf8'));
  if(state.page_missing)await db.query('ANALYZE public.poc_file_items');
 }
 if(state.chat_version==='file-chat-source-v1')return (state.scope_needed||state.page_missing) as boolean;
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
