import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';
import { PDFDocument } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { verifyResources } from '../tools/resources/verify.ts';
import { hash } from '../tools/build/files.ts';
import { resources, resourceStore, ResourceUnavailable } from '@betreuungsbuero/resources/server';
import { resourceRoutes } from '../apps/server/resources.ts';
const index = JSON.parse(readFileSync('assets/resources/index.json', 'utf8'));
test('mechanical extraction reconstructs every original byte and keeps two originally empty templates explicit', () => {
  const proof = verifyResources(resolve('.'));
  assert.equal(proof.summary.scripts, 319); assert.equal(proof.summary.styles, 184);
  assert.equal(proof.summary.resources, 295);
  assert.deepEqual(proof.summary.emptyResources, ['tpl_wba', 'tpl_v159_child_benefit_diversion']);
  assert.equal(hash(proof.reconstructed), index.sourceSnapshot);
  assert.equal(index.resources.filter((r:any)=>r.kind==='ocr'&&r.license.status==='upstream-bytes-verified').length,10);
});
test('every extracted PDF retains readable pages and fields; all four original fonts embed successfully', { timeout: 60000 }, async () => {
  const results = [];
  for (const item of index.resources.filter((r: any) => r.mime === 'application/pdf' || r.kind === 'font')) {
    const { bytes } = await resources.read(item.url);
    if (item.kind === 'font') {
      const document = await PDFDocument.create(); document.registerFontkit(fontkit);
      const font = await document.embedFont(bytes, { subset: true });
      document.addPage().drawText('Ärztliche Auskünfte · € · Ω', { font });
      assert.ok((await document.save()).length > 500);
      results.push({ id: item.id, sha256: item.sha256, embedded: true });
    } else {
      const document = await PDFDocument.load(bytes, { ignoreEncryption: true });
      assert.ok(document.getPageCount() > 0);
      results.push({ id: item.id, sha256: item.sha256, pages: document.getPageCount(), fields: document.getForm().getFields().map(field => field.getName()) });
    }
  }
  assert.equal(results.filter(r => r.embedded).length, 4);
  await mkdir('test-results', { recursive: true }); await writeFile('test-results/resource-document-proof.json', JSON.stringify(results, null, 2) + '\n');
});
test('hash delivery denies anonymous access and visibly rejects missing, corrupt and escaped resources', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'ap05-resources-'));
  const source = index.resources.find((r: any) => r.kind === 'template');
  const root = join(temporary, 'resources'), target = join(root, source.file);
  await mkdir(dirname(target), { recursive: true });
  const bytes = await readFile(resolve('assets/resources', source.file)); await writeFile(target, bytes);
  const content = { resources: [source] };
  await writeFile(join(root, 'index.json'), JSON.stringify({ schemaVersion: 1, version: hash(JSON.stringify(content)), ...content }));
  const store = resourceStore(root), app = express();
  app.use((req, res, next) => { res.locals.poc = { actor: req.headers.authorization === 'fixture' ? 'synthetic' : null }; next(); });
  resourceRoutes(app, store);
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); assert.ok(address && typeof address === 'object');
  t.after(async () => { await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); await rm(temporary, { force: true, recursive: true }); });
  const get = (url = source.url, authorized = true) => fetch(`http://127.0.0.1:${address.port}${url}`, { headers: authorized ? { authorization: 'fixture' } : {} });
  assert.equal((await get(source.url, false)).status, 401);
  const good = await get(); assert.equal(good.status, 200); assert.equal(hash(Buffer.from(await good.arrayBuffer())), source.sha256);
  assert.match(good.headers.get('cache-control')!, /immutable/);
  assert.equal((await get('/resources/not-in-catalog')).status, 404);
  await writeFile(target, Buffer.from('damaged'));
  const bad = await get(); assert.equal(bad.status, 503); assert.equal(bad.headers.get('cache-control'), 'no-store'); assert.match(await bad.text(), /role="alert"/);
  await rm(target); assert.equal((await get()).status, 503);
  const outside = join(temporary, 'outside.pdf'); await writeFile(outside, bytes); await symlink(outside, target);
  await assert.rejects(store.read(source.url), (error: unknown) => error instanceof ResourceUnavailable && error.status === 503);
  await assert.rejects(store.read('/resources/../../index.json'), (error: unknown) => error instanceof ResourceUnavailable && error.status === 404);
});

import { fixture, caseId } from '../tools/test-lab/fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { startServer } from './harness/server.ts';
test('template SSR checks the current case permission before exposing its selector', async t => {
  const db = await fixture(), app = await startServer(healthNotes(postgresNotes(db.writerPool)));
  t.after(async () => { await app.close(); await db.close(); });
  const path = `/faelle/${caseId}/vordrucke`;
  assert.equal((await fetch(app.origin + path)).status, 401);
  for (const [actor, expected] of [['outsider', 404], ['reader', 200]] as const) {
    const login = await fetch(app.origin + '/_demo/session', { method: 'POST', redirect: 'manual', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: `actor=${actor}` });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const response = await fetch(app.origin + path, { headers: { cookie } });
    assert.equal(response.status, expected); const html = await response.text();
    if (expected === 200) { assert.match(html, /Hauptantrag Bürgergeld/); assert.doesNotMatch(html, /JVBERi0|application\/pdf-base64|data-server-template/); }
    else assert.doesNotMatch(html, /<option/);
  }
});
