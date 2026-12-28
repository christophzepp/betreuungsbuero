import {readFile} from 'node:fs/promises';import type {PoolClient} from 'pg';
export async function fileExplorerInstall(db:PoolClient,role:string){
 if(!/^[a-z_][a-z0-9_]{0,62}$/.test(role))throw Error('IDENTITY_ROLE_INVALID');
 if(!(await db.query("SELECT pg_has_role(current_user,relowner,'MEMBER') owner FROM pg_class WHERE oid='public.poc_file_state'::regclass")).rows[0].owner)throw Error('EXPLORER_OWNER_REQUIRED');
 const needed=!(await db.query("SELECT to_regclass('public.poc_file_explorer_state') IS NOT NULL present")).rows[0].present;
 if(needed){await db.query(await readFile(new URL('../packages/persistence/file-explorer.sql',import.meta.url),'utf8'));await db.query(await readFile(new URL('../packages/persistence/file-explorer-change.sql',import.meta.url),'utf8'));}
 const treeNeeded=!(await db.query("SELECT to_regclass('public.poc_file_tree_expanded') IS NOT NULL AND to_regclass('public.poc_file_tree_defaults') IS NOT NULL AND to_regclass('public.poc_file_tree_collapsed') IS NOT NULL present")).rows[0].present;if(treeNeeded)await db.query(await readFile(new URL('../packages/persistence/file-tree.sql',import.meta.url),'utf8'));
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_file_tree_read(text,text),public.poc_file_tree_change(text,jsonb) TO "${role}"`);
 await db.query(`GRANT SELECT ON public.poc_file_explorer_items TO "${role}";GRANT EXECUTE ON FUNCTION public.poc_file_explorer_read(text,text),public.poc_file_explorer_change(text,jsonb),public.poc_file_explorer_receipt(text,text,uuid) TO "${role}"`);return (needed||treeNeeded) as boolean;
}
