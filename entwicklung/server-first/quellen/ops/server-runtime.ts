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
import type {AppContext} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {startServer} from '../apps/server/server.ts';
import {identityRuntime} from './identity-runtime.ts';
import {privateJson,installedConfig,installedSecretTester,type InstalledConfig} from './identity-config.ts';
import {communicationFromConfig} from './communication-runtime.ts';
import {schedulingFromConfig} from './scheduling-runtime.ts';
import {financeFromConfig} from './finance-runtime.ts';
import {filesRuntime} from './files-runtime.ts';
import {officeRuntime} from './office-runtime.ts';
import {pdfRuntime} from './pdf-runtime.ts';
export async function startInstalledServer(config:InstalledConfig){const pool=new Pool(config.database);try{const ready=(await pool.query("SELECT obj_description(to_regprocedure('public.poc_office_register_validate(jsonb)'),'pg_proc')='office-register-v1' AND to_regclass('public.poc_file_exports') IS NOT NULL AND to_regprocedure('public.poc_identity_care_check(text,text,boolean)') IS NOT NULL AND to_regprocedure('public.poc_identity_schedule_can(text,text,boolean)') IS NOT NULL AND to_regprocedure('public.poc_case_capability(text,text)') IS NOT NULL AND to_regprocedure('public.poc_bank_legacy_orders_read(text,uuid,text)') IS NOT NULL AND obj_description(to_regprocedure('public.poc_file_validate(jsonb)'),'pg_proc')='file-geometry-v3' AND obj_description(to_regprocedure('public.poc_file_change(text,jsonb)'),'pg_proc')='file-chat-source-v1' AND has_function_privilege(current_user,to_regprocedure('public.poc_bank_legacy_orders_read(text,uuid,text)'),'EXECUTE') ready")).rows[0].ready;if(!ready)throw Error('SCHEMA_UPGRADE_REQUIRED: run admin:identity upgrade-rights with the database owner and application writer role before starting this version.');await assertRestoreReleased(config.documents,config.artifacts);const master=await masterKeyFile(config.masterKeyFile),runtime=await identityRuntime(pool,master,{id:config.installationId,environment:config.environment},installedSecretTester(config.tests)),store=await documentFiles(config.documents),adapter=runtime.adapter,configure=adapter.configure;
 adapter.configure=(app,origin)=>{app.use((_req,_res,next)=>withProviderNetwork(config.network??{privateTargets:[]},next));configure?.(app,origin);app.use((req,res,next)=>{const ctx=res.locals.poc as AppContext;if(!ctx.actor){next();return;}void(async()=>{const user=await runtime.identity.user(ctx.actor!),can=(key:'useAi'|'sendMail'|'viewBankData')=>user.administrator||user.permissions[key];
  if(req.path==='/kommunikation'||req.path.startsWith('/api/v2/communication')){const configs:unknown[]=[];for(const ref of config.providers.communication){if(ref.area==='ai'&&!can('useAi')||ref.area==='send'&&!can('sendMail'))continue;const secret=await runtime.secrets.resolve(ctx.actor!,ref.id,ref.area);if(secret){const v=parseJson(secret.value);configs.push(...(Array.isArray(v)?v:[v]));}}ctx.communication=communicationFromConfig(pool,store,configs);}
  if(config.providers.calendar&&(req.path==='/organisation'||req.path==='/organisation/vergleich'||req.path.startsWith('/api/v2/scheduling'))){const secret=await runtime.secrets.resolve(ctx.actor!,config.providers.calendar,'calendar');ctx.scheduling=schedulingFromConfig(pool,secret?parseJson(secret.value):[]);}
  if(config.providers.bank&&can('viewBankData')&&/finanz|finance|bank|ueberweisung|zahlungsauftraege|kontoauszug/.test(req.path)){const secret=await runtime.secrets.resolve(ctx.actor!,config.providers.bank,'bank');ctx.finance=await financeFromConfig(pool,secret?parseJson(secret.value):null,config.documents);}
  next();})().catch(e=>res.status(e instanceof Fault?e.status:503).json({code:e instanceof Fault?e.code:'SECRET_UNAVAILABLE',message:'Anbieterzugang derzeit nicht bestätigt.'}));});};
 const server=await startServer(healthNotes(postgresNotes(pool)),config.port,documentationEntries(postgresDocumentation(pool)),reports(postgresReports(pool),reportArtifacts(config.artifacts)),config.origin,adapter,documents(postgresDocuments(pool),store),events(eventReader(pool)),cases(postgresCases(pool)),careRuntime(pool),await financeFromConfig(pool,null,config.documents),schedulingFromConfig(pool,[]),communicationFromConfig(pool,store,[]),await filesRuntime(pool,config.documents,config.artifacts),pdfRuntime(pool,config.artifacts),officeRuntime(pool));return {...server,async close(){await server.close();await pool.end();}};
 }catch(e){await pool.end();throw e;}}
export async function installedServerFromFile(path:string){return startInstalledServer(installedConfig(await privateJson(path)));}
