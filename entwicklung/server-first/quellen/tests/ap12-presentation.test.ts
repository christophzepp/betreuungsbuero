import { cases } from '@betreuungsbuero/application/cases';
import { postgresCases } from '@betreuungsbuero/persistence/postgres-cases';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { startServer } from '../apps/server/server.ts';
import type { Presentation } from '@betreuungsbuero/contracts/presentation';
const path = `/faelle/${caseId}/gesundheit`;
function fields(html: string) {
  return new URLSearchParams(['csrf', 'revision', 'mutationId'].map(name => {
    const value = new RegExp(`name="${name}" value="([^"]*)"`).exec(html)?.[1]; assert.notEqual(value, undefined); return [name, value!];
  }));
}
test('AP12: SSR is scoped, nonce protected, split into routes and failures retain navigation and trace', async t => {
  const db = await fixture(); t.after(() => db.close());
  const service = healthNotes(postgresNotes(db.writerPool));
  const catalogue = cases(postgresCases(db.writerPool));
  const app = await startServer(service, 0, undefined, undefined, undefined, { authenticate: req => req.headers['x-test-role'] ? { actor: String(req.headers['x-test-role']), csrf: 'synthetic' } : undefined }, undefined, undefined, catalogue); t.after(() => app.close());
  const get = (url: string, actor = 'editor') => fetch(app.origin + url, { headers: { 'x-test-role': actor } });
  const response = await get(path), html = await response.text(), csp = response.headers.get('content-security-policy')!;
  assert.equal(response.status, 200); assert.match(response.headers.get('cache-control')!, /private, no-store/);
  assert.match(csp, /default-src 'none'/); assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  const nonce = /'nonce-([^']+)'/.exec(csp)![1];
  for (const script of html.matchAll(/<script\b([^>]*)>/g)) assert.ok(script[1].includes(`nonce="${nonce}"`));
  const second = await get(path); await second.text(); assert.notEqual(second.headers.get('content-security-policy'), csp);
  assert.match(html, /aria-label="Fallnavigation"/); assert.match(html, /aria-current="page"/); assert.match(html, /Künstliche Ausgangsnotiz/);
  assert.doesNotMatch(html, /Referenzfall Beta|unknownLegacyField|Betreuungsbuero_Dokumentenassistent/);
  assert.match(html, /\/assets\/health-[\w-]+\.js/); assert.doesNotMatch(html, /\/assets\/(?:reports|editor-probe)-[\w-]+\.js/);
  const guard = /src="(\/shell-assets\/[^" ]+)"/.exec(html)![1];
  const asset = await get(guard); assert.equal(asset.status, 200); assert.match(asset.headers.get('cache-control')!, /immutable/); await asset.text();
  assert.equal((await get('/shell-assets/manifest.json')).status, 404);
  // A local tab icon is the only permitted image in the case selectors.
  for(const path of ['/start','/arbeitsfaelle']){
    const list=await get(path);
    assert.equal(list.status,200);
    const policies=list.headers.get('content-security-policy')!.split(/,\s*/);
    assert.equal(policies.length,2);
    assert.match(policies[0],/default-src 'none'; script-src 'self' 'nonce-[a-f0-9-]+'/);
    assert.doesNotMatch(policies[0],/unsafe-inline|unsafe-eval/);
    assert.equal(policies[1],"default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; img-src "+app.origin+'/tab-symbol.svg');
    assert.match(await list.text(), /<link rel="icon" type="image\/svg\+xml" href="\/tab-symbol\.svg">/);
  }
  const icon=await get('/tab-symbol.svg');
  assert.equal(icon.status,200);
  assert.match(icon.headers.get('content-type')!,/^image\/svg\+xml/);
  assert.equal(icon.headers.get('cross-origin-resource-policy'),'same-origin');
  assert.equal(icon.headers.get('x-content-type-options'),'nosniff');
  assert.equal(icon.headers.get('content-security-policy'),"default-src 'none'; sandbox");
  const graphic=await icon.text();
  assert.match(graphic,/^<svg /);
  assert.doesNotMatch(graphic,/href|script|style|onload|Referenzfall|synthetic/i);
  assert.equal(await (await get('/tab-symbol.svg?label=other','')).text(),graphic);
  const readHealth = service.read;
  service.read = async () => { throw new Error('UNRELATED_HEALTH_FAILURE'); };
  const overview = await (await get(`/faelle/${caseId}/uebersicht`)).text();
  assert.match(overview, /Referenzfall Alpha/); assert.doesNotMatch(overview, /Künstliche Ausgangsnotiz|Referenzfall Beta/);
  service.read = readHealth;
  for (const [url, actor, status] of [[path, '', 401], [`/faelle/${otherCaseId}/uebersicht`, 'reader', 404], [`/faelle/${caseId}/nicht-vorhanden`, 'editor', 404]] as const) {
    const denied = await get(url, actor), body = await denied.text(); assert.equal(denied.status, status);
    assert.match(body, /Vorgangskennung: /); assert.match(body, /Fallnavigation/); assert.doesNotMatch(body, /Künstliche Ausgangsnotiz|Referenzfall Beta/);
  }
  catalogue.read = async () => { throw new Error('PRIVATE_STORAGE_FAILURE'); };
  const broken = await get(`/faelle/${caseId}/uebersicht`); assert.equal(broken.status, 503);
  const error = await broken.text(); assert.match(error, /Bereich konnte nicht geladen/); assert.doesNotMatch(error, /PRIVATE_STORAGE_FAILURE/);
});
test('AP12: presentation rollback preserves pending native write contract and isolates disabled legacy route', async t => {
  const db = await fixture(); t.after(() => db.close());
  let presentation: Presentation = { mode: 'standard', legacyEditor: true }, authenticated = true;
  const service = healthNotes(postgresNotes(db.writerPool));
  const app = await startServer(service, 0, undefined, undefined, undefined, { authenticate: () => authenticated ? { actor: 'editor', csrf: 'synthetic' } : undefined, presentation: () => presentation }); t.after(() => app.close());
  const first = await (await fetch(app.origin + path)).text(), form = fields(first);
  presentation = { mode: 'basic', legacyEditor: false };
  const versionResponse = await fetch(app.origin + '/ui-version'), version = await versionResponse.json();
  assert.deepEqual(Object.keys(version).sort(), ['legacyEditor', 'mode', 'release', 'writeContract']); assert.equal(version.mode, 'basic'); assert.equal(version.writeContract, 1);
  assert.match(versionResponse.headers.get('cache-control')!, /no-store/);
  const write = async (body: URLSearchParams) => fetch(app.origin + path, { method: 'POST', redirect: 'manual', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body });
  form.set('note', 'Entwurf vor Darstellungswechsel'); const result = await write(form); assert.equal(result.status, 303);
  const confirmed = await (await fetch(app.origin + result.headers.get('location'))).text(); assert.match(confirmed, /Einfache Darstellung/); assert.match(confirmed, /Entwurf vor Darstellungswechsel/);
  assert.doesNotMatch(confirmed, /href="[^\"]*editorversuch"/);
  assert.equal((await fetch(app.origin + `/faelle/${caseId}/editorversuch`)).status, 503);
  assert.equal((await fetch(app.origin + '/editor-probe/')).status, 503);
  const current = fields(confirmed); current.set('note', 'Eigener Entwurf bei Sitzungsablauf'); authenticated = false;
  const expired = await write(current), body = await expired.text(); assert.equal(expired.status, 401);
  assert.match(body, /Eigener Entwurf bei Sitzungsablauf/); assert.match(body, /<button disabled/); assert.equal(fields(body).get('mutationId'), current.get('mutationId'));
  assert.equal((await service.read('editor', caseId)).note, 'Entwurf vor Darstellungswechsel');
});
