import { reportJobs } from '@betreuungsbuero/persistence/report-jobs';
import { reportWorker } from '@betreuungsbuero/application/report-worker';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fixture, caseId } from './fixture.ts';
import { entryId, documentationData } from './documentation-fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { documentationEntries } from '@betreuungsbuero/application/documentation';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { reports } from '@betreuungsbuero/application/reports';
import { postgresReports } from '@betreuungsbuero/persistence/postgres-report';
import { reportArtifacts, renderReport, hash } from '@betreuungsbuero/pdf/artifacts';
import { startServer } from '../../tests/harness/server.ts';
const db = await fixture(), entries = documentationEntries(postgresDocumentation(db.writerPool));
const content = [
  'Synthetischer Gesprächsverlauf: Wünsche, nächste Schritte und vereinbarte Rückmeldung wurden gemeinsam besprochen. Ä, Ö, Ü, ä, ö, ü, ß und das Eurozeichen € bleiben lesbar.',
  ...Array.from({ length: 10 }, (_, i) => `Abschnitt ${i + 1}: Dies ist ein künstlicher Verlauf für die Prüfung von Seitenumbrüchen. Alle Angaben dienen ausschließlich dem Architekturversuch. Der gespeicherte Text wird vollständig übernommen, auch wenn sich seine Ausgabe über mehrere Seiten erstreckt.`),
  'Zeichenfolge als Text: <script>kein ausführbares HTML</script> & "wörtliche Angabe".',
  'Langer ungetrennter Prüfwert: ' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(14),
  'ENDE-DES-FREIGEGEBENEN-TEXTES',
].join('\n\n');
const commit = await entries.change('editor', { schemaVersion: 1, caseId, entryId, mutationId: randomUUID(), expectedRevision: 1,
  changes: { freeDetail: content, note: 'INTERNER-TEXT-DARF-NICHT-IM-PDF-STEHEN', reportRelevant: true, topicCodes: documentationData.topicCodes, reportTargets: ['initial.contact_notes'] } });
const app = await startServer(healthNotes(postgresNotes(db.writerPool)), 0, entries, reports(postgresReports(db.writerPool), reportArtifacts(db.artifactDirectory)));
const worker = reportWorker(reportJobs(db.writerPool), reportArtifacts(db.artifactDirectory), renderReport); worker.start();
try {
  const login = await fetch(app.origin + '/_demo/session', { redirect: 'manual', method: 'POST', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'actor=editor' });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const { csrf } = await (await fetch(app.origin + '/api/v2/offline-session', { headers: { cookie } })).json();
  const exportId = randomUUID();
  const response = await fetch(`${app.origin}/faelle/${caseId}/auszuege`, { method: 'POST', redirect: 'manual', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf, exportId, target: 'initial.contact_notes', from: '2026-09-01', to: '2026-09-30' }) });
  if (response.status !== 303) throw new Error(`Export failed: ${response.status}`);
  const base = `${app.origin}/api/v2/cases/${caseId}/exports/${exportId}`;
  for (let i = 0; i < 100; i++) { const state = await (await fetch(base + '/manifest', { headers: { cookie } })).json(); if (state.status !== 'pending') break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const record = await (await fetch(base + '/manifest', { headers: { cookie } })).json();
  const file = await fetch(base + '/pdf', { headers: { cookie } });
  const bytes = Buffer.from(await file.arrayBuffer());
  if (file.status !== 200 || hash(bytes) !== record.manifest.sha256) throw new Error('PDF download mismatch');
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/pdf-example.pdf', bytes);
  await writeFile('test-results/pdf-example.json', JSON.stringify({ commit, record, expectedText: content, httpStatus: file.status, downloadedSha256: hash(bytes) }, null, 2) + '\n');
  console.log(`PDF proof: ${bytes.length} bytes, ${record.snapshot.entries.length} approved source entry.`);
} finally { await app.close(); await worker.stop(); await db.close(); }
