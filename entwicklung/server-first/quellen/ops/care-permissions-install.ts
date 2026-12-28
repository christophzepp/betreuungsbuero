import {identityHistoryInstall} from './identity-history-install.ts';
import {officeRegisterInstall} from './office-register-install.ts';
import {filePageCountInstall} from './file-page-count-install.ts';
import {schedulingReviewInstall} from './scheduling-review-install.ts';
import {fileExplorerInstall} from './file-explorer-install.ts';
import {fileAccessInstall} from './file-access-install.ts';
import {fileExportInstall} from './file-export-install.ts';
import {bankHistoryInstall} from './bank-history-install.ts';
import {caseAssignmentsInstall} from './case-assignments-install.ts';
import {readFile} from 'node:fs/promises';
import type {Pool,PoolClient} from 'pg';
import {careSections} from '@betreuungsbuero/contracts/care';
import {carePermissions} from '@betreuungsbuero/contracts/care-permissions';
const guarded=['poc_apply_document','poc_apply_note','poc_apply_documentation','poc_apply_care','poc_apply_care_followup','poc_apply_care_report','poc_care_documentation','poc_care_attachment','poc_care_link'];
export async function carePermissionGrants(db:PoolClient,role:string){
 if(!/^[a-z_][a-z0-9_]{0,62}$/.test(role))throw Error('IDENTITY_ROLE_INVALID');
 for(const s of careSections)await db.query('INSERT INTO poc_identity_care_sections VALUES($1,$2) ON CONFLICT(section) DO UPDATE SET permissions=excluded.permissions',[s.id,carePermissions(s.id)]);
 const wrapped=await db.query("SELECT p.proname,pg_get_function_identity_arguments(p.oid) args FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE '%_before_care_permissions'");
 if(wrapped.rows.length!==guarded.length||guarded.some(name=>!wrapped.rows.some(p=>p.proname===name+'_before_care_permissions')))throw Error('IDENTITY_CARE_UPGRADE_INCOMPLETE');
 for(const p of wrapped.rows){if(!/^[a-z_]+$/.test(p.proname))throw Error('IDENTITY_FUNCTION_INVALID');const name=p.proname.replace(/_before_care_permissions$/,'');await db.query(`REVOKE EXECUTE ON FUNCTION public.${p.proname}(${p.args}) FROM "${role}"`);await db.query(`GRANT EXECUTE ON FUNCTION public.${name}(${p.args}) TO "${role}"`);}
 await db.query(`GRANT SELECT ON public.poc_office_person_history TO "${role}"`);
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_identity_care_check(text,text,boolean) TO "${role}"`);
 await db.query(`REVOKE EXECUTE ON FUNCTION public.poc_schedule_change_before_organization(text,jsonb,uuid),public.poc_schedule_allowed_before_organization(text,jsonb,text,boolean) FROM "${role}"`);
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_schedule_change(text,jsonb,uuid),public.poc_schedule_allowed(text,jsonb,text,boolean),public.poc_identity_schedule_can(text,text,boolean),public.poc_identity_care_allowed(text,text,boolean) TO "${role}"`);
}
export async function installCarePermissions(owner:Pool,role:string){const db=await owner.connect();try{await db.query('BEGIN');await db.query("SELECT pg_advisory_xact_lock(hashtextextended('care-permissions-v1',0))");const exists=(await db.query("SELECT to_regclass('public.poc_identity_care_sections') IS NOT NULL present")).rows[0].present;
 if(!exists)await db.query(await readFile(new URL('../packages/persistence/identity-care-guards.sql',import.meta.url),'utf8'));
 const organization=(await db.query("SELECT to_regprocedure('public.poc_identity_schedule_can(text,text,boolean)') IS NOT NULL present")).rows[0].present;
 if(!organization)await db.query(await readFile(new URL('../packages/persistence/identity-organization-guards.sql',import.meta.url),'utf8'));
 const annotationUpgrade=(await db.query("SELECT obj_description(to_regprocedure('public.poc_file_validate(jsonb)'),'pg_proc') IS DISTINCT FROM 'file-geometry-v3' needed")).rows[0].needed;
 if(annotationUpgrade)await db.query(await readFile(new URL('../packages/persistence/file-validate.sql',import.meta.url),'utf8'));
 const identityHistory=await identityHistoryInstall(db,role),officeRegisters=await officeRegisterInstall(db);await carePermissionGrants(db,role);const explorer=await fileExplorerInstall(db,role),pageCounts=await filePageCountInstall(db,role),scheduleReview=await schedulingReviewInstall(db,role),fileAccess=await fileAccessInstall(db),assignments=await caseAssignmentsInstall(db,role),bank=await bankHistoryInstall(db,role),fileExports=await fileExportInstall(db,role);await db.query('COMMIT');return {installed:!exists||!organization||assignments||bank||annotationUpgrade||fileExports||fileAccess||explorer||scheduleReview||pageCounts||officeRegisters||identityHistory};
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
