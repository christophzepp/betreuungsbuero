import {readFile} from 'node:fs/promises';import type {PoolClient} from 'pg';
export async function officeRegisterInstall(db:PoolClient){
 if(!(await db.query("SELECT pg_has_role(current_user,relowner,'MEMBER') owner FROM pg_class WHERE oid='public.poc_office_items'::regclass")).rows[0].owner)throw Error('OFFICE_REGISTER_OWNER_REQUIRED');
 const needed=(await db.query("SELECT obj_description(to_regprocedure('public.poc_office_register_validate(jsonb)'),'pg_proc') IS DISTINCT FROM 'office-register-v1' needed")).rows[0].needed;
 const assignments=(await db.query("SELECT to_regprocedure('public.poc_office_assign_person(text,jsonb,integer)') IS NULL needed")).rows[0].needed;
 if(needed)await db.query(await readFile(new URL('../packages/persistence/office-register.sql',import.meta.url),'utf8'));
 if(needed||assignments){for(const name of needed?['office-validate.sql','office-save.sql','office-change.sql','office-evidence.sql']:['office-save.sql','office-change.sql'])await db.query((await readFile(new URL('../packages/persistence/'+name,import.meta.url),'utf8')).replaceAll('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));}await db.query(await readFile(new URL('../packages/persistence/office-register-identity.sql',import.meta.url),'utf8'));return (needed||assignments) as boolean;
}
