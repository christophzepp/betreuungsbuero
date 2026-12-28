import express from 'express';
import { randomUUID } from 'node:crypto';
import { startServer as startApplication } from '@betreuungsbuero/server/server';
// This synthetic login is a test fixture; it is never copied to dist/runtime.
export async function startServer(...args: Parameters<typeof startApplication>) {
  const sessions = new Map<string, { actor: string; csrf: string }>();
  args[5] = {
    enableProbe: true,
    draftRecoveryAllowed: true,
    authenticate(request) {
      const key = /(?:^|;\s*)poc_session=([^;]+)/.exec(request.headers.cookie || '')?.[1];
      return key ? sessions.get(key) : undefined;
    },
    configure(app, origin) {
      app.get('/', (_req, res) => res.type('html').send(`<!doctype html><html lang="de"><meta charset="utf-8"><title>Architekturversuch 0.8</title><h1>Technikversuch – ausschließlich künstliche Daten</h1><form method="post" action="/_demo/session"><label>Testrolle <select name="actor"><option value="editor">Bearbeitung</option><option value="reader">Nur Lesen</option><option value="outsider">Ohne Fallzugriff</option></select></label><button>Versuch öffnen</button></form></html>`));
      app.post('/_demo/session', express.urlencoded({ extended: false, limit: '1kb' }), (req, res) => {
        if (req.headers.origin !== origin() || !['editor', 'reader', 'outsider'].includes(req.body.actor)) { res.sendStatus(403); return; }
        const key = randomUUID();
        if (sessions.size >= 100) sessions.delete(sessions.keys().next().value!);
        sessions.set(key, { actor: req.body.actor, csrf: randomUUID() });
        res.cookie('poc_session', key, { httpOnly: true, sameSite: 'strict', secure: origin().startsWith('https:'), path: '/' });
        res.redirect(303, '/faelle/11111111-1111-4111-8111-111111111111/gesundheit');
      });
    },
  };
  return startApplication(...args);
}
