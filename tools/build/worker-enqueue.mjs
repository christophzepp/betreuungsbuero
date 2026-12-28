// Acceptance-only producer, injected into a disposable compiled runtime.
import {Pool} from 'pg';
import {randomUUID} from 'node:crypto';
import {reports} from '@betreuungsbuero/application/reports';
import {postgresReports} from '@betreuungsbuero/persistence/postgres-report';
import {reportArtifacts} from '@betreuungsbuero/pdf/artifacts';
const pool=new Pool(JSON.parse(process.env.AP11_TEST_DATABASE));
try{const report=await reports(postgresReports(pool),reportArtifacts(process.env.AP11_TEST_ARTIFACTS)).enqueue('editor',{exportId:randomUUID(),caseId:'11111111-1111-4111-8111-111111111111',target:'initial.contact_notes',from:'2026-01-01',to:'2026-12-31'});console.log(JSON.stringify({id:report.snapshot.exportId}));}finally{await pool.end();}
