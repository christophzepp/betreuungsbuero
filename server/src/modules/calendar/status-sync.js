'use strict';

// Die Bestätigung im Büro darf weder am Antworttempo des Anbieters hängen
// noch vom bereits laufenden Rückabgleich zurückgedreht werden.
const crypto = require('node:crypto');
const db = require('../../database/index');
const barrier = require('../../middleware/application-write-barrier');
const { hasPermission } = require('../../middleware/authorization');
const { darfBearbeiten } = require('../cases/case-visibility');
const journal = require('../sync/journal');
const sync = require('./sync');
const plan = require('./plan-links');
const privacy = require('./privacy');
const targetFor = db.prepare('SELECT * FROM calendar_connections WHERE id=?');
const pending = db.prepare('SELECT * FROM calendar_status_sync WHERE kind=? AND local_id=?');
const queued = db.prepare('SELECT * FROM calendar_status_sync WHERE connection_id=? AND kind=? AND calendar_ref=?');
const queue = db.prepare(`INSERT INTO calendar_status_sync
  (kind,operation,local_id,actor,case_id,connection_id,calendar_ref,external_uid,external_href,binding)
  VALUES (?,?,?,?,?,?,?,?,?,?)`);
const running = new Set();
const sending = new Set();
const epochs = new Map();

function fail(message, status = 409) { throw Object.assign(new Error(message), { status }); }
function writer(userId, caseId) {
  const user = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1').get(userId);
  const auth = { userId, isAdmin: !!user?.is_admin, canDocsAllCases: hasPermission(user, 'online', 'docsAllCases') };
  if (!hasPermission(user, 'online', 'viewCases') || !hasPermission(user, 'online', 'editCases') ||
      !darfBearbeiten(auth, caseId)) fail('Bearbeitungsrecht fehlt.', 403);
  if (caseId && !db.prepare('SELECT id FROM live_cases WHERE id=? AND archived=0').get(caseId)) {
    fail('Fall nicht verfügbar oder archiviert.');
  }
  return { ...auth, documents: hasPermission(user, 'online', 'viewDocuments') && hasPermission(user, 'online', 'editDocuments') };
}
function visible(row, userId) {
  if (!row || (row.visibility === 'private' && Number(row.owner_user_id) !== Number(userId))) fail('Eintrag nicht verfügbar.', 403);
}
function available(kind, id) { return !running.has(kind + ':' + id) && !pending.get(kind, id); }
function check(kind, id) {
  const job = pending.get(kind, id);
  if (job?.state === 'uncertain' && !sending.has(job.seq)) {
    throw Object.assign(new Error('Die externe Anlage ist unbestätigt. Bitte den Zielbestand vor einem erneuten Versuch prüfen.'), { status: 409, job });
  }
  if (job || running.has(kind + ':' + id)) fail('Andere Änderung oder Kalenderabgleich noch offen. Bitte später aktualisieren.');
}
// Nur innerhalb derselben fachlichen Schreibtransaktion. Eine nachweislich
// ungesendete Anlage oder noch wartende Aktualisierung kann durch den neueren
// Stand ersetzt werden. Laufende und unbestätigte Sendungen bleiben gesperrt.
function supersede(kind,row,actor) {
  if (!db.inTransaction) fail('Änderung muss in der Fachtransaktion erfolgen.');
  const job=pending.get(kind,row.id);
  if (!job) return false;
  const link=plan.get(kind,row.id);
  if (!link?.managed || link.status!=='pending' || job.operation==='delete' || job.state!=='pending' ||
      sending.has(job.seq) || running.has(kind+':'+row.id)) check(kind,row.id);
  const c=connection(row,actor);
  if (link.identity!==privacy.identity(c) || binding(c,row,kind,job.case_id,job.operation)!==job.binding) fail('Abweichender Bestand. Bitte prüfen.');
  db.prepare('DELETE FROM calendar_status_sync WHERE seq=?').run(job.seq);
  bumpEpoch(c.id);
  return job.operation==='create';
}
function lock(kind, id) {
  check(kind, id);
  const key = kind + ':' + id;
  running.add(key);
  return () => running.delete(key);
}
function exclusive(kind) {
  return handler => async (req, res, next) => {
    let release;
    try {
      release = lock(kind, req.params.id);
      await handler(req, res, next);
    } catch (e) { if (!release && e.status) res.status(e.status).json({ error: e.message }); else next(e); }
    finally { release?.(); }
  };
}
function connection(row, actor) {
  const conn = targetFor.get(row.connection_id);
  if (!conn) fail('Kalenderverbindung nicht aktiv.');
  visible(conn, actor);
  if (row.visibility !== conn.visibility || conn.provider !== row.source) fail('Kalenderzuordnung wurde geändert.');
  return conn;
}
function binding(conn, row, kind, caseId, operation) {
  const signature = [conn.provider, conn.username, conn.account_label, conn.client_id, conn.owner_user_id,
    conn.visibility, conn.calendar_url, conn.todo_url, operation === 'delete' ? null : row];
  return crypto.createHash('sha256').update(JSON.stringify(signature)).digest('hex');
}
function enqueue(kind, operation, row, caseId, actor, locked = false) {
  if (!locked) check(kind, row.id);
  if (!row.connection_id) return;
  const conn = connection(row, actor);
  const link = plan.get(kind,row.id);
  if (link && (link.identity !== privacy.identity(conn) || link.connection_id !== conn.id || link.calendar_ref !== row.calendar_ref)) fail('Ursprüngliches Ziel weicht ab. Bitte prüfen.');
  if (link && ['review','held','uncertain'].includes(link.status)) fail('Bitte zunächst die Abweichung im Abgleich prüfen.');
  if (operation !== 'create' && (!row.external_uid || (sync.isCaldavProvider(conn.provider) && !row.external_href))) {
    fail('Externe Verknüpfung ist unvollständig. Bitte erst abgleichen.');
  }
  const ref = row.calendar_ref;
  if (!ref) fail('Externe Liste ist nicht verfügbar.');
  if (sync.isCaldavProvider(conn.provider) && row.external_href) {
    let url, base;
    try { url = new URL(row.external_href); base = new URL(ref); } catch (_) { fail('Kalenderpfad ist ungültig.'); }
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname.replace(/\/?$/, '/'))) fail('Abweichender Kalenderpfad.');
  }
  queue.run(kind, operation, row.id, actor, caseId, conn.id, ref, row.external_uid, row.external_href,
    binding(conn, row, kind, caseId, operation));
  plan.markPending(kind,row.id);
  epochs.set(conn.id, epoch(conn.id) + 1);
}
function bumpEpoch(connId) { epochs.set(connId, epoch(connId) + 1); }
function epoch(connId) { return epochs.get(connId) || 0; }
function hasJobs(connId,kind,ref) { return !!queued.get(connId,kind,ref); }
function pullGuard(connId, kind, ref) {
  const jobs = queued.all(connId, kind, ref);
  if (!jobs.length) return () => false;
  const uids = new Set(jobs.map(x => x.external_uid).filter(Boolean));
  const table = kind === 'event' ? 'calendar_events' : 'todos';
  const find = db.prepare('SELECT * FROM ' + table + ' WHERE id=?');
  const unconfirmed = jobs.filter(j => j.operation === 'create').map(j => {
    const row = find.get(j.local_id);
    if (!row) return null;
    try { return {row,job:j,want:plan.external(kind,row,j.actor)}; } catch (_) { return {row,job:j}; }
  }).filter(Boolean);
  // Bei einer Anlage mit fehlender Bestätigung genau die möglichen Dubletten
  // auslassen. Andere Termine und Aufgaben derselben Liste bleiben sichtbar.
  return remote => {
    if (uids.has(remote.uid)) return true;
    const c=targetFor.get(connId);
    for (const {row,job,want} of unconfirmed) {
      const expected=sync.isCaldavProvider(c.provider) ? row.id :
        kind==='event' && c.provider==='google' ? row.id.replace(/-/g,'') : '';
      const request=kind==='event' && c.provider==='microsoft' && remote.transactionId;
      const sameId=!!expected && remote.uid===expected || !!request && request===row.id;
      const actual=plan.snapshot(kind,remote);
      const comparable=want && plan.snapshot(kind,want);
      // Ein gleicher Titel oder Zeitpunkt belegt keine Identität. Nur eine
      // selbst vergebene Kennung und die vollständig erwartete Darstellung
      // dürfen eine abgebrochene Anlage ohne weitere Sendung bestätigen.
      if (sameId && want && job.state==='uncertain' && !sending.has(job.seq) &&
          !remote.hasExceptions && !remote.cancelled && !remote.hasGuests &&
          JSON.stringify(actual)===JSON.stringify(comparable)) {
        try {
          writer(job.actor,job.case_id);
          const link=plan.get(kind,row.id);
          const fresh=find.get(row.id);
          if (!fresh || link?.status!=='uncertain' || link.identity!==privacy.identity(c) ||
              binding(c,fresh,kind,job.case_id,'create')!==job.binding ||
              !privacy.create(db).target(job.actor,kind,c.id,ref)) return true;
          if (sync.isCaldavProvider(c.provider) && remote.href!==ref.replace(/\/?$/,'/')+row.id+'.ics') return true;
          db.transaction(()=>{
            // Weder eine andere lokale Zuordnung noch einen Löschvermerk
            // durch eine verspätete Bestätigung überschreiben.
            if (db.prepare('SELECT 1 FROM '+table+' WHERE connection_id=? AND calendar_ref=? AND external_uid=? AND id<>?')
                .get(connId,ref,remote.uid,row.id) ||
                db.prepare('SELECT 1 FROM calendar_plan_links WHERE connection_id=? AND calendar_ref=? AND external_uid=? AND kind=? AND local_id<>?')
                  .get(connId,ref,remote.uid,kind,row.id)) return;
            if (!db.prepare("DELETE FROM calendar_status_sync WHERE seq=? AND state='uncertain'").run(job.seq).changes) return;
            db.prepare('UPDATE '+table+' SET external_uid=?,external_href=?,external_etag=? WHERE id=?')
              .run(remote.uid,remote.href || '',remote.etag || '',row.id);
            plan.confirm(kind,row.id,remote,want);
            bumpEpoch(c.id);
          }).immediate();
        } catch (_) { /* Ohne aktuellen Nachweis bleibt die Zuordnung offen. */ }
      }
      if (sameId || !expected && !request && comparable && comparable.title===actual.title &&
          (kind==='event'?comparable.startAt===actual.startAt:comparable.dueAt===actual.dueAt)) return true;
    }
    return false;
  };
}
async function send(job) {
  const { kind, operation, local_id: id, case_id: caseId, actor, calendar_ref: calendarRef } = job;
  const table = kind === 'event' ? 'calendar_events' : 'todos';
  const read = db.prepare('SELECT * FROM live_' + table + ' WHERE id=?');
  const validate = () => {
    writer(actor, caseId);
    const row = read.get(id), conn = targetFor.get(job.connection_id);
    visible(conn, actor);
    const link = plan.get(kind,id);
    if (!conn.enabled || !privacy.create(db).target(actor,kind,conn.id,calendarRef)) fail('Ursprüngliches Ziel nicht verfügbar.',503);
    if (link && (link.identity !== privacy.identity(conn) || ['review','held'].includes(link.status))) fail('Änderung zunächst prüfen.',412);
    if (operation === 'delete' ? !!row : !row || row.connection_id !== conn.id) fail('Abweichender Bestand.');
    if (row) visible(row, actor);
    if (binding(conn, row, kind, caseId, operation) !== job.binding) fail('Andere Verbindung oder geänderter Eintrag.');
    return { row, conn,link };
  };
  const { row, conn,link } = validate();
  let pushed, data;
  let etag=link?.external_etag || row?.external_etag || '';
  if (link && operation!=='create') {
    // Fremde Kopien, zu denen kein unveränderter Stand belegt ist, sowie
    // Anbieter ohne Versionsschutz nicht blind überschreiben.
    const unsupported=conn.provider==='vikunja-api' || operation==='delete' && conn.provider==='openproject';
    if (unsupported || link.has_guests || !link.confirmed_json || !link.managed && kind==='event') fail('Externen Stand manuell prüfen.',412);
    if (!etag) {
      // Ein 404 beim Lesen der Liste ist keine Bestätigung einer Löschung.
      let list;
      try { list=kind==='event'?await sync.fetchEvents(conn,calendarRef):await sync.fetchTodos(conn,calendarRef); }
      catch (_) { fail('Externer Versionsstand konnte nicht gelesen werden.',503); }
      validate();
      const matches=list.filter(e=>e.uid===job.external_uid);
      const item=matches[0];
      if (matches.length!==1 || !item.etag || item.hasExceptions || item.hasGuests || item.cancelled ||
          job.external_href && item.href!==job.external_href || JSON.stringify(plan.snapshot(kind,item))!==link.confirmed_json) {
        fail('Externen Stand manuell prüfen.',412);
      }
      etag=item.etag;
    }
  }
  if (operation === 'delete') {
    if (link?.has_guests || conn.provider==='openproject') fail('Löschung beim Anbieter muss geprüft werden.');
    job.external_etag=etag;
    if (kind === 'task') await sync.deleteRemoteTodo({ ...conn, task_list_id: calendarRef }, job);
    else await sync.deleteRemoteEvent({ ...conn, calendar_id: calendarRef }, job);
  } else {
    // Nach Abbruch ist eine Neuanlage unter Umständen schon extern vorhanden.
    // Ohne Anbieterbestätigung darf sie nicht blind ein zweites Mal erfolgen.
    data = plan.external(kind,row,actor,link);
    data.etag=etag;
    if (kind==='task' && operation==='update' && !link?.managed) {
      // Bei einem übernommenen Fremdeintrag ausschließlich den Status
      // senden. Ein gesamtes VTODO ohne Kenntnis der Nebenfelder zu
      // ersetzen würde etwa Erinnerungen, Teilnehmer und Anhänge verlieren.
      if (sync.isCaldavProvider(conn.provider)) fail('Ursprüngliches VTODO bitte prüfen.',412);
      data.statusOnly=true;
    }
    if (operation === 'create') db.transaction(()=>{
      if (!db.prepare("UPDATE calendar_status_sync SET state='uncertain' WHERE seq=? AND state='pending'").run(job.seq).changes) {
        fail('Anlage wird bereits geprüft.');
      }
      markUncertain.run(job.kind,id);
    }).immediate();
    pushed = kind === 'task' ? await sync.pushTodo(conn,data) : await sync.pushEvent(conn,data);
    if (!pushed?.uid) fail('Zielkennung fehlt.');
  }
  db.transaction(() => {
    validate();
    if (pushed) {
      if (pushed.calendarRef && pushed.calendarRef!==calendarRef || job.external_uid && job.external_uid!==pushed.uid) fail('Zielkennung abweichend.');
      db.prepare('UPDATE ' + table + ' SET external_uid=?,external_href=?,external_etag=?,calendar_ref=? WHERE id=?')
        .run(pushed.uid, pushed.href || '', pushed.etag || '', calendarRef, id);
      const confirmed=data.statusOnly && link?.confirmed_json ? {...JSON.parse(link.confirmed_json),done:data.done} : data;
      plan.confirm(kind,id,pushed,confirmed);
    } else db.prepare("UPDATE calendar_plan_links SET status='removed',revision=revision+1 WHERE kind=? AND local_id=?").run(kind,id);
    db.prepare('DELETE FROM calendar_status_sync WHERE seq=?').run(job.seq);
  }).immediate();
  epochs.set(conn.id, epoch(conn.id) + 1);
}
let current;
const markUncertain=db.prepare("UPDATE calendar_plan_links SET status='uncertain',reason='Unbestätigte Anlage. Zuerst Zielbestand prüfen.',revision=revision+1 WHERE kind=? AND local_id=? AND status='pending'");
const nextPending = db.prepare("SELECT * FROM calendar_status_sync WHERE state='pending' AND seq>? ORDER BY seq LIMIT 1");
async function drain() {
  if (current) return current;
  current = barrier.withWrite('calendar-status', async () => {
    // Frühere Versionen konnten nach dem Senden und vor dem Speichern
    // der Antwort abbrechen. Auch solche Aufträge nur zurücklesen.
    for (const job of db.prepare("SELECT kind,local_id FROM calendar_status_sync WHERE state='uncertain' AND operation='create'").all()) {
      markUncertain.run(job.kind,job.local_id);
    }
    // Nach jedem await neu lesen. So werden während des Netzaufrufs bestätigte
    // Aufträge noch im selben Lauf verarbeitet und Fehler nicht endlos wiederholt.
    let cursor = 0, job;
    while ((job = nextPending.get(cursor))) {
      cursor = job.seq;
      sending.add(job.seq);
      try { await send(job); }
      catch (error) {
        if (job.operation === 'delete' && [404, 410].includes(error.status) && targetFor.get(job.connection_id)?.provider!=='microsoft') {
          db.prepare("UPDATE calendar_plan_links SET status='removed',revision=revision+1 WHERE kind=? AND local_id=?").run(job.kind,job.local_id);
          db.prepare('DELETE FROM calendar_status_sync WHERE seq=?').run(job.seq);
          epochs.set(job.connection_id, epoch(job.connection_id) + 1);
          continue;
        }
        if (job.operation === 'create' && [400,401,403,404,405,413,415,422,429].includes(error.status)) {
          db.transaction(()=>{
            if (db.prepare("UPDATE calendar_status_sync SET state='pending' WHERE seq=? AND state='uncertain'").run(job.seq).changes) {
              plan.markPending(job.kind,job.local_id);
            }
          }).immediate();
        }
        if (error.status===412 || error.status===409 && job.operation==='update' ||
            job.operation==='delete' && [404,410].includes(error.status) ||
            job.operation==='update' && [404,410].includes(error.status)) {
          const link=plan.get(job.kind,job.local_id);
          if (link) {
            plan.markReview(link,'Abgleich prüfen. Neuere Version, fehlende Freigabe oder fehlender Versionsschutz beim Anbieter.');
            db.prepare('DELETE FROM calendar_status_sync WHERE seq=?').run(job.seq);
          }
        }
        journal.write({ connectionId: job.connection_id, localType: job.kind, localId: job.local_id,
          direction: 'push', action: 'fehler', detail: job.operation === 'create'
            ? 'Anlage nicht bestätigt. Zielbestand vor Wiederholung manuell abgleichen.'
            : 'Statusabgleich offen. Verbindung und Rechte prüfen.' });
      } finally { sending.delete(job.seq); }
    }
  }).finally(() => { current = null; });
  return current;
}
function retryMissing(kind,id,actor) {
  const job=pending.get(kind,id);
  if (!job || job.actor!==actor || sending.has(job.seq) || job.operation!=='create' || job.state!=='uncertain') fail('Auftrag nicht zur Wiederholung verfügbar.');
  db.transaction(()=>{
    if (!db.prepare("UPDATE calendar_status_sync SET state='pending' WHERE seq=? AND state='uncertain'").run(job.seq).changes) fail('Auftrag nicht mehr verfügbar.');
    plan.markPending(kind,id);
  }).immediate();
  schedule();
}
function schedule() {
  barrier.runDetached(() => setImmediate(() => drain().catch(() => console.warn('[Status] Abgleich bleibt offen.'))));
}

module.exports = { supersede,retryMissing,available, lock, exclusive, check, enqueue, epoch, bumpEpoch, hasJobs, pullGuard, drain, schedule, fail, writer, visible };
