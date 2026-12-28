import type { Express } from 'express';
import { resources, ResourceUnavailable, type resourceStore } from '@betreuungsbuero/resources/server';
export function resourceRoutes(app: Express, store: ReturnType<typeof resourceStore> = resources) {
  app.get('/resources/*', async (req, res) => {
    if (!res.locals.poc?.actor) { res.status(401).type('text').send('Bitte zuerst anmelden.'); return; }
    try {
      const { item, bytes } = await store.read(req.path);
      res.set({ 'Content-Type': item.mime, 'Content-Length': String(bytes.length), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable', ETag: `"${item.sha256}"` });
      if (item.mime === 'application/pdf' || item.kind === 'embedded') res.setHeader('Content-Disposition', `attachment; filename="${item.file.split('/').at(-1)}"`);
      res.send(bytes);
    } catch (error) {
      const failure = error instanceof ResourceUnavailable ? error : new ResourceUnavailable(503);
      res.status(failure.status).set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="de"><meta charset="utf-8"><title>Ressource nicht verfügbar</title><main><h1>Ressource nicht verfügbar</h1><p role="alert">${failure.message}</p><p>Deine gespeicherten Angaben bleiben erhalten.</p></main></html>`);
    }
  });
}
