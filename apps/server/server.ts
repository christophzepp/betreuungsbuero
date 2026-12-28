import type {Identity} from '@betreuungsbuero/application/identity';
import type {Settings} from '@betreuungsbuero/application/settings';
import type {Secrets} from '@betreuungsbuero/application/secrets';
import {Fault} from '@betreuungsbuero/contracts';
import type {Office} from '@betreuungsbuero/application/office';
import type {PdfExports} from '@betreuungsbuero/application/pdf-exports';
import type {Files} from '@betreuungsbuero/application/files';
import type {Communication} from '@betreuungsbuero/application/communication';
import type {Scheduling} from '@betreuungsbuero/application/scheduling';
import type {Finance} from '@betreuungsbuero/application/finance';
import {careBasicAreas} from '@betreuungsbuero/http-context/care-presentation';
import type {Care} from '@betreuungsbuero/application/care';
import type { Cases } from '@betreuungsbuero/application/cases';
import { shellManifest, presentationRoutes, shellPolicy } from './presentation.ts';
import { uuidPattern } from '@betreuungsbuero/contracts';
import type { Presentation } from '@betreuungsbuero/contracts/presentation';
import type {Events} from '@betreuungsbuero/application/events';
import type { Documents } from '@betreuungsbuero/application/documents';
import { legacyWriteBarrier } from './legacy-write-barrier.ts';
import { resourceRoutes } from './resources.ts';
import express, { type Request, type Express } from 'express';
import { randomUUID } from 'node:crypto';
import { createRequestHandler } from '@react-router/express';
import { fileURLToPath } from 'node:url';
import type { ServerBuild } from 'react-router';
import type { HealthNotes } from '@betreuungsbuero/application/health-note';
import type { Documentation } from '@betreuungsbuero/application/documentation';
import { createAppContext, type AppContext } from '@betreuungsbuero/http-context';
import type { Reports } from '@betreuungsbuero/application/reports';
export type ServerAdapter = {
  identity?:Identity;settings?:Settings;secrets?:Secrets;
  offlinePolicy?:(request:Request,actor:string)=>Promise<Awaited<ReturnType<Settings['offline']>>>;
  careBasicAreas?:()=>string[];
  authenticate(request: Request): { actor: string; csrf: string } | undefined | Promise<{ actor: string; csrf: string } | undefined>;
  configure?: (app: Express, origin: () => string) => void;
  enableProbe?: boolean;
  installationId?: string;
  draftRecoveryAllowed?: boolean;
  presentation?: () => Presentation;
};
// Authentication is injected. Without an adapter every request remains anonymous.
export async function startServer(notes: HealthNotes, port = 0, documentation?: Documentation, reports?: Reports, publicOrigin?: string, adapter: ServerAdapter = { authenticate: () => undefined }, documents?: Documents, events?:Events, cases?: Cases, care?:Care, finance?:Finance, scheduling?:Scheduling, communication?:Communication, files?:Files, pdf?:PdfExports, office?:Office) {
  const manifest = await shellManifest();
  const installationId = adapter.installationId ?? randomUUID();
  if (!uuidPattern.test(installationId)) throw new Error('Invalid installation identity');
  const app = express();
  app.disable('x-powered-by');
  if (publicOrigin && (new URL(publicOrigin).protocol !== 'https:' || new URL(publicOrigin).origin !== publicOrigin)) throw new Error('Public test origin must be an exact HTTPS origin');
  let origin = publicOrigin || '';
  app.use((req, res, next) => {
    if (req.headers.host !== (origin ? new URL(origin).host : null)) { res.status(400).send('Ungültiger Host.'); return; }
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
    void (async()=>{const session = await adapter.authenticate(req);
    res.locals.poc = { devicePolicy:session&&adapter.offlinePolicy?()=>adapter.offlinePolicy!(req,session.actor):undefined,identity:adapter.identity,settings:adapter.settings,secrets:adapter.secrets,careBasicAreas:careBasicAreas(adapter.careBasicAreas?.()),installationId, shell: { ...manifest, ...(adapter.presentation?.() ?? { mode: 'standard', legacyEditor: true }), nonce: randomUUID() }, office,pdf,files,communication,scheduling,finance,care,cases,events,currentActor:async()=>(await adapter.authenticate(req))?.actor??null,notes, documentation, reports, documents, actor: session?.actor ?? null, csrf: session?.csrf ?? '', traceId: randomUUID(), origin,
      closeUnreadBody() {
        // A rejected, backpressured request must not leave a reusable keep-alive connection.
        if (!['GET', 'HEAD'].includes(req.method) && !req.readableEnded) res.setHeader('Connection', 'close');
      },
    } satisfies AppContext;
    next();})().catch(e=>res.status(e instanceof Fault?e.status:503).json({code:e instanceof Fault?e.code:'RESULT_UNCONFIRMED',message:e instanceof Fault?e.message:'Sitzung nicht bestätigt.'}));
  });
  legacyWriteBarrier(app);
  adapter.configure?.(app, () => origin);
  resourceRoutes(app);
  presentationRoutes(app);
  app.get('/api/v2/offline-session', (req, res) => {
    const ctx = res.locals.poc as AppContext;
    if (!ctx.actor) { res.status(401).json({ code: 'AUTH_REQUIRED' }); return; }
    void (async()=>{const policy=adapter.offlinePolicy?await adapter.offlinePolicy(req,ctx.actor!):undefined;res.json({ actor: ctx.actor, installationId, csrf: ctx.csrf, draftRecoveryAllowed: policy?policy.allowed:adapter.draftRecoveryAllowed === true,...(policy?{offlinePolicy:policy}:{}) });})().catch(()=>res.status(503).json({code:'RESULT_UNCONFIRMED'}));
  });
  app.get('/aussendienst/pdf-erweiterung.bbpdf', (_req,res)=>{res.set({'Cache-Control':'private, no-store','Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="pdf-erweiterung.bbpdf"'});res.sendFile(fileURLToPath(new URL('../../build/portable-pdf/pdf-erweiterung.bbpdf',import.meta.url)));});
  app.get('/aussendienst/pdf-manifest.json', (_req,res)=>{res.set('Cache-Control','private, no-store');res.sendFile(fileURLToPath(new URL('../../build/portable-pdf/manifest.json',import.meta.url)));});
  app.get('/aussendienst/app.html', (_req,res) => { res.set({'Cache-Control':'private, no-store','Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="app.html"'});res.sendFile(fileURLToPath(new URL('../../build/portable/app.html',import.meta.url))); });
  app.get('/aussendienst/portable-manifest.json', (_req,res) => {res.set('Cache-Control','private, no-store');res.sendFile(fileURLToPath(new URL('../../build/portable/manifest.json',import.meta.url)));});
  app.use('/aussendienst', express.static(fileURLToPath(new URL('../../build/offline', import.meta.url)), { etag: false, setHeaders: res => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; worker-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  } }));
  if (adapter.enableProbe) app.get('/geraeteprobe', (_req, res) => res.sendFile(fileURLToPath(new URL('../probe/index.html', import.meta.url))));
  app.use('/editor-probe', (_req, res, next) => {
    if (!(res.locals.poc as AppContext).shell!.legacyEditor) { res.status(503).send('Der Alt-Editor ist abgeschaltet.'); return; } next();
  }, express.static(fileURLToPath(new URL('../../build/editor', import.meta.url)), { etag: false, setHeaders: res => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Access-Control-Allow-Origin', '*'); // Public empty editor assets; required by the opaque sandbox origin.
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'");
  } }));
  app.use('/datei-leser',express.static(fileURLToPath(new URL('../../build/file-reader',import.meta.url)),{etag:false}));
  app.use('/datei-werkzeuge',express.static(fileURLToPath(new URL('../../build/file-tools',import.meta.url)),{etag:false}));
  app.use('/assets', express.static(fileURLToPath(new URL('../../build/client/assets', import.meta.url)), { immutable: true, maxAge: '1y', setHeaders: res => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable') }));
  app.use((req, res, next) => { res.setHeader('Content-Security-Policy', shellPolicy((res.locals.poc as AppContext).shell!.nonce, /^\/dateien\/?$/.test(req.path))); next(); });
  const buildPath = new URL('../../build/server/index.js', import.meta.url).href;
  app.use(createRequestHandler({ build: await import(buildPath) as ServerBuild, mode: 'production', getLoadContext: (_req, res) => createAppContext(res.locals.poc as AppContext) }));
  let server = app.listen(port, '127.0.0.1');
  await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing loopback listener');
  origin = publicOrigin || `http://127.0.0.1:${address.port}`;
  const pause = () => new Promise<void>((resolve, reject) => {
    if (!server.listening) { resolve(); return; }
    server.close(error => error ? reject(error) : resolve()); server.closeAllConnections();
  });
  return { origin, listenOrigin: `http://127.0.0.1:${address.port}`, close: pause, pause, async resume() {
    if (server.listening) return;
    server = app.listen(address.port, '127.0.0.1');
    await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  } };

}
