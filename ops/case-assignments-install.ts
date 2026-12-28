import {readFile} from 'node:fs/promises';
import type {PoolClient} from 'pg';
export async function caseAssignmentsInstall(db:PoolClient,role:string){
 if(!/^[a-z_][a-z0-9_]{0,62}$/.test(role))throw Error('IDENTITY_ROLE_INVALID');
 const exists=(await db.query("SELECT to_regclass('public.poc_case_assignments') IS NOT NULL present")).rows[0].present;
 if(!exists)await db.query(await readFile(new URL('../packages/persistence/case-assignments.sql',import.meta.url),'utf8'));
 await db.query(`GRANT SELECT ON public.poc_case_assignments TO "${role}";GRANT EXECUTE ON FUNCTION public.poc_case_capability(text,text),public.poc_case_assignment_matches(text,uuid,text),public.poc_case_assignment_read(text,uuid),public.poc_case_assignment_people(text,uuid,text),public.poc_case_assignment_change(text,uuid,integer,jsonb) TO "${role}"`);
 return !exists;
}
