import {officeBankRuntime} from './office-runtime.ts';
import {fints} from '@betreuungsbuero/application/fints';
import {fintsJournal} from '@betreuungsbuero/persistence/fints-journal';
import {fintsProcess} from '@betreuungsbuero/persistence/fints-process';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {careRuntime} from './care-runtime.ts';
import {assertRestoreReleased} from './restore/gate.ts';
import {withProviderNetwork} from '@betreuungsbuero/persistence/provider-network';
import {Pool} from 'pg';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {documentationEntries} from '@betreuungsbuero/application/documentation';
import {postgresDocumentation} from '@betreuungsbuero/persistence/postgres-documentation';
import {reports} from '@betreuungsbuero/application/reports';
import {postgresReports} from '@betreuungsbuero/persistence/postgres-report';
import {reportArtifacts} from '@betreuungsbuero/pdf/artifacts';
import {documents} from '@betreuungsbuero/application/documents';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {postgresDocuments} from '@betreuungsbuero/persistence/postgres-documents';
import {events} from '@betreuungsbuero/application/events';
import {eventReader} from '@betreuungsbuero/persistence/events';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {masterKeyFile} from '@betreuungsbuero/persistence/identity-crypto';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {caseCopySearchAllowed,type AppContext} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {startServer} from '../apps/server/server.ts';
import {identityRuntime} from './identity-runtime.ts';
import {privateJson,installedConfig,installedSecretTester,type InstalledConfig} from './identity-config.ts';
import {communicationFromConfig} from './communication-runtime.ts';
import {schedulingFromConfig} from './scheduling-runtime.ts';
import {financeFromConfig} from './finance-runtime.ts';
import {filesRuntime} from './files-runtime.ts';
import {bankingCenter} from '@betreuungsbuero/persistence/banking-center';
import {officeRuntime} from './office-runtime.ts';
import {pdfRuntime} from './pdf-runtime.ts';
export async function startInstalledServer(config:InstalledConfig){const pool=new Pool(config.database);try{const ready=(await pool.query("SELECT obj_description(to_regprocedure('public.poc_office_register_validate(jsonb)'),'pg_proc')='office-register-v1' AND to_regclass('public.poc_file_exports') IS NOT NULL AND to_regprocedure('public.poc_identity_care_check(text,text,boolean)') IS NOT NULL AND to_regprocedure('public.poc_identity_schedule_can(text,text,boolean)') IS NOT NULL AND to_regprocedure('public.poc_case_capability(text,text)') IS NOT NULL AND to_regprocedure('public.poc_bank_legacy_orders_read(text,uuid,text)') IS NOT NULL AND obj_description(to_regprocedure('public.poc_file_validate(jsonb)'),'pg_proc')='file-geometry-v3' AND obj_description(to_regprocedure('public.poc_file_change(text,jsonb)'),'pg_proc')='file-chat-source-v1' AND has_function_privilege(current_user,to_regprocedure('public.poc_bank_legacy_orders_read(text,uuid,text)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_hibiscus_office_history(text,integer)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_banking_overview(text,boolean,text,text,date)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_fints_check(text,uuid,text)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_fints_link(text,uuid,text,integer,text,jsonb)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_bank_file_link(text,uuid,text,integer,text,jsonb,jsonb)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_office_bank(text,text,uuid,jsonb)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_bank_debt_change(text,uuid,jsonb)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_bank_report_visible(text,uuid)'),'EXECUTE') AND has_function_privilege(current_user,to_regprocedure('public.poc_bank_order_matches(text,uuid)'),'EXECUTE') ready")).rows[0].ready;if(!ready)throw Error('SCHEMA_UPGRADE_REQUIRED: run admin:identity upgrade-rights with the database owner and application writer role before starting this version.');await assertRestoreReleased(config.documents,config.artifacts);const master=await masterKeyFile(config.masterKeyFile),runtime=await identityRuntime(pool,master,{id:config.installationId,environment:config.environment},installedSecretTester(config.tests)),store=await documentFiles(config.documents),adapter=runtime.adapter,configure=adapter.configure;
 const transport=config.environment==='production'&&config.fints?await fintsProcess(config.fints):undefined;
 const direct=transport?fints(postgresFinance(pool),fintsJournal(pool),transport):undefined;
 const officeBank=officeBankRuntime(pool,transport);
 adapter.configure=(app,origin)=>{app.use((_req,_res,next)=>withProviderNetwork(config.network??{privateTargets:[]},next));configure?.(app,origin);app.use((req,res,next)=>{const ctx=res.locals.poc as AppContext;if(!ctx.actor){next();return;}void(async()=>{const user=await runtime.identity.user(ctx.actor!),can=(key:'useAi'|'sendMail'|'viewBankData')=>user.administrator||user.permissions[key];
  if(req.path==='/kommunikation'||req.path.startsWith('/api/v2/communication')){const configs:unknown[]=[];for(const ref of config.providers.communication){if(ref.area==='ai'&&!can('useAi')||ref.area==='send'&&!can('sendMail'))continue;const secret=await runtime.secrets.resolve(ctx.actor!,ref.id,ref.area);if(secret){const v=parseJson(secret.value);configs.push(...(Array.isArray(v)?v:[v]));}}ctx.communication=communicationFromConfig(pool,store,configs);}
  if(config.providers.calendar&&(req.path==='/organisation'||req.path==='/organisation/vergleich'||req.path.startsWith('/api/v2/scheduling'))){const secret=await runtime.secrets.resolve(ctx.actor!,config.providers.calendar,'calendar');ctx.scheduling=schedulingFromConfig(pool,secret?parseJson(secret.value):[]);}
  if(can('viewBankData')){
   if(req.path==='/banking')ctx.allowCaseCopySearch=caseCopySearchAllowed(ctx.actor,user);
   if(user.administrator||user.permissions.viewFinance&&user.permissions.menuOfficeOrganization&&user.permissions.menuOfficeFinance)ctx.officeBank=officeBank;
   if(user.administrator||user.permissions.viewFinance)ctx.banking=bankingCenter(pool,transport,!!ctx.officeBank);
   if(direct)ctx.fints=direct;
  }
  if(!/^(?:\/banking)$|onlinebanking|buero-bank|bankzuordnung|rechnungslegung/.test(req.path)&&config.providers.bank&&can('viewBankData')&&/finanz|finance|bank|ueberweisung|zahlungsauftraege|kontoauszug/.test(req.path)){const secret=await runtime.secrets.resolve(ctx.actor!,config.providers.bank,'bank');ctx.finance=await financeFromConfig(pool,secret?parseJson(secret.value):null,config.documents);}
  next();})().catch(e=>res.status(e instanceof Fault?e.status:503).json({code:e instanceof Fault?e.code:'SECRET_UNAVAILABLE',message:'Anbieterzugang derzeit nicht bestätigt.'}));});};
 const server=await startServer(healthNotes(postgresNotes(pool)),config.port,documentationEntries(postgresDocumentation(pool)),reports(postgresReports(pool),reportArtifacts(config.artifacts)),config.origin,adapter,documents(postgresDocuments(pool),store),events(eventReader(pool)),cases(postgresCases(pool)),careRuntime(pool),await financeFromConfig(pool,null,config.documents),schedulingFromConfig(pool,[]),communicationFromConfig(pool,store,[]),await filesRuntime(pool,config.documents,config.artifacts),pdfRuntime(pool,config.artifacts),officeRuntime(pool));return {...server,async close(){direct?.close();officeBank.close();await server.close();await pool.end();}};
 }catch(e){await pool.end();throw e;}}
export async function installedServerFromFile(path:string){return startInstalledServer(installedConfig(await privateJson(path)));}
