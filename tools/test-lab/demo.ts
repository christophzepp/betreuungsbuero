import {schedulingWorkbook} from '@betreuungsbuero/pdf/scheduling-workbook';
import {reviewProvider} from './scheduling-review-provider.ts';
import {careRuntime} from '../../ops/care-runtime.ts';
import {officeRuntime} from '../../ops/office-runtime.ts';
import {pdfRuntime} from '../../ops/pdf-runtime.ts';
import {fileDebtAnalysis} from '@betreuungsbuero/persistence/file-debt-analysis';
import {filesRuntime} from '../../ops/files-runtime.ts';
import {seedCommunicationBrowser,seedContactBindings} from './communication-seed.ts';
import {communicationRuntime} from '../../ops/communication-runtime.ts';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {financeTable} from '@betreuungsbuero/pdf/finance-table';
import {financePdf} from '@betreuungsbuero/pdf/finance';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import { cases } from '@betreuungsbuero/application/cases';
import { postgresCases } from '@betreuungsbuero/persistence/postgres-cases';
import {startTestWorker} from './worker-process.ts';
import {events} from '@betreuungsbuero/application/events';
import {eventReader} from '@betreuungsbuero/persistence/events';
import { documents } from '@betreuungsbuero/application/documents';
import { documentMaintenance } from '@betreuungsbuero/application/document-maintenance';
import { documentFiles } from '@betreuungsbuero/persistence/document-files';
import { postgresDocuments } from '@betreuungsbuero/persistence/postgres-documents';
import { mkdir } from 'node:fs/promises';
import { fixture } from './fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { startServer } from '../../tests/harness/server.ts';
import { documentationEntries } from '@betreuungsbuero/application/documentation';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { reports } from '@betreuungsbuero/application/reports';
import { postgresReports } from '@betreuungsbuero/persistence/postgres-report';
import { reportArtifacts } from '@betreuungsbuero/pdf/artifacts';
const db = await fixture();
const worker=await startTestWorker(db);
const documentRoot=db.artifactDirectory+'-documents'; await mkdir(documentRoot);
await db.pool.query("INSERT INTO poc_file_grants VALUES('editor',true,true),('reader',true,false)");
await db.pool.query("INSERT INTO poc_office_grants(actor,display_name,finance_view,finance_write,invoice_view,invoice_write,mileage_approve,qualification_all,manage,person_names) VALUES('editor','Testperson Editor',true,true,true,true,true,true,true,true),('reader','Testperson Leser',false,false,true,false,false,false,false,false)");
const docStore=await documentFiles(documentRoot),docRepo=postgresDocuments(db.writerPool);
for await (const _result of documentMaintenance(docRepo,docStore).reconcile()) { /* Retained and quarantined by the repository. */ }
// Synthetic browser fixture only; no configured payment transport.
await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true); INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true),('reader',true,false,false)");
await db.pool.query("INSERT INTO poc_comm_grants VALUES('editor',true,true,true),('reader',true,false,false)");
await seedCommunicationBrowser(db.pool);await seedContactBindings(db.pool);
let app: Awaited<ReturnType<typeof startServer>>;
try { app = await startServer(healthNotes(postgresNotes(db.writerPool)), Number(process.env.POC_PORT || 0), documentationEntries(postgresDocumentation(db.writerPool)), reports(postgresReports(db.writerPool), reportArtifacts(db.artifactDirectory)), process.env.POC_PUBLIC_ORIGIN, undefined, documents(docRepo,docStore),events(eventReader(db.writerPool)),cases(postgresCases(db.writerPool)),careRuntime(db.writerPool),finance(postgresFinance(db.writerPool),undefined,financePdf,financeTable,fileDebtAnalysis(db.writerPool,await filesRuntime(db.writerPool,documentRoot,db.artifactDirectory))),scheduling(postgresScheduling(db.writerPool),reviewProvider,schedulingWorkbook),await communicationRuntime(db.writerPool,docStore),await filesRuntime(db.writerPool,documentRoot,db.artifactDirectory),pdfRuntime(db.writerPool,db.artifactDirectory),officeRuntime(db.writerPool)); }
catch (error) { await worker.close(); await db.close(); throw error; }
console.log(`AP-04 Entwicklungsprüfstand: ausschließlich künstliche Daten. ${app.origin}`);
let closing = false;
async function close() { if (closing) return; closing = true; await app.close(); await worker.close(); await db.close(); }
process.once('SIGINT', () => void close());
process.once('SIGTERM', () => void close());

// IPC avoids racing embedded-postgres' process signal hook with pool shutdown.
process.on('message',message=>{if(message&&typeof message==='object'&&'kind' in message&&message.kind==='stop')void close().catch(()=>{console.error('TEST_SERVER_STOP_FAILED');process.exitCode=1;}).finally(()=>process.disconnect?.());});
process.send?.({ready:true});
