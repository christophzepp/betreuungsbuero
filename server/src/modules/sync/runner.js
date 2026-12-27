// Gemeinsamer Pull-Sync-Kern fuer Termine + Aufgaben (Nutzerwunsch: automatischer Abgleich im
// Minutentakt). Die Logik lag bisher inline in den POST /sync-Routen von routes/calendar.js und
// routes/todos.js - fuer den serverseitigen Timer (index.js) hierher extrahiert, damit Route und
// Timer denselben, einzigen Codepfad nutzen. userId darf null sein (Timer-Laeufe ohne Sitzung -
// updated_by ist nullable, gleiche Konvention wie beim Nutzer-Loeschen in routes/admin.js).

const crypto = require('crypto');
const db = require('../../database/index');
const sync = require('../calendar/sync');
const statusSync = require('../calendar/status-sync');
const contactsSync = require('../contacts/sync');
const journal = require('./journal');
const { beforeImport } = require('./microsoft-import');
const applicationWriteBarrier = require('../../middleware/application-write-barrier');

// Netzfehler von fetch (undici) melden sich nur als "fetch failed" - die eigentliche Ursache
// (DNS, Timeout, Verbindungsabbruch, Proxy) steckt in error.cause und ging bisher im Protokoll
// verloren. Fuer die [auto-sync]-Zeilen die Ursache mit anhaengen, damit ein Blick ins Log genuegt.
function fehlerText(error) {
  const msg = String((error && error.message) || error || 'Unbekannter Fehler');
  const cause = error && error.cause;
  if (!cause) return msg;
  const detail = cause.code || cause.message;
  return detail && !msg.includes(detail) ? `${msg} (${detail})` : msg;
}

// ===== Termine =====
const evInsertStmt = db.prepare(`
  INSERT INTO calendar_events (id, title, description, location, online_url, color, start_at, end_at, all_day, recurrence_rule, case_label, source, connection_id, calendar_ref, external_uid, external_href, external_etag, owner_user_id, visibility, updated_by)
  VALUES (@id, @title, @description, @location, @onlineUrl, @color, @startAt, @endAt, @allDay, @recurrenceRule, @caseLabel, @source, @connectionId, @calendarRef, @externalUid, @externalHref, @externalEtag, @ownerUserId, @visibility, @userId)
`);
// ===== Aufgaben =====
const tdInsertStmt = db.prepare(`
  INSERT INTO todos
    (id, title, description, due_at, start_at, done, priority, recurrence_rule, case_label,
     item_type, case_id, source_type, source_id, source_module, source_ref,
     source, connection_id, calendar_ref, external_uid, external_href, external_etag, owner_user_id, visibility, updated_by)
  VALUES
    (@id, @title, @description, @dueAt, @startAt, @done, @priority, @recurrenceRule, @caseLabel,
     @itemType, @caseId, @sourceType, @sourceId, @sourceModule, @sourceRef,
     @source, @connectionId, @calendarRef, @externalUid, @externalHref, @externalEtag, @ownerUserId, @visibility, @userId)
`);

const plan = require('../calendar/plan-links');
const { identity } = require('../calendar/privacy');
const { fallZuordnung } = require('../cases/case-visibility');
const { hash } = require('../calendar/privacy');
const getConn = db.prepare('SELECT * FROM calendar_connections WHERE id=?');
const listRows = Object.fromEntries(['event','task'].map(kind=>[kind,db.prepare(
  'SELECT * FROM '+(kind==='event'?'calendar_events':'todos')+" WHERE connection_id=? AND calendar_ref=? AND external_uid<>''"
)]));
const oldLinks = db.prepare('SELECT * FROM calendar_plan_links WHERE connection_id=? AND calendar_ref=? AND kind=? AND external_uid=?');
const deadlines = db.prepare("SELECT CASE WHEN json_valid(stammdaten_json) THEN json_extract(stammdaten_json,'$.fristen') END AS fristen FROM live_cases WHERE id=? AND archived=0");

function onReview(link,reason,remote) {
  plan.markReview(link,reason,remote,remote?.etag);
}
function deadlineRefs(row,kind) {
  if (!row.case_id) return [];
  const c=deadlines.get(row.case_id);
  if (!c) throw Error('Fall nicht verfügbar.');
  return JSON.parse(c.fristen || '[]').filter(fr=>fr && fr[kind==='event'?'calEventId':'todoId']===row.id);
}
function updateTask(row,remote,actor,conn,link,feed=false) {
  const refs=deadlineRefs(row,'task');
  const reminder = refs.length===1 && refs[0].id===row.source_id && row.source_type==='frist' &&
    row.item_type==='followup' && (feed || conn.visibility==='private' && Number(conn.owner_user_id)===actor) &&
    refs[0].status==='offen' && remote.done && row.due_at && row.due_at.slice(0,10)<refs[0].dueDate;
  if (reminder) {
    // Ein Kontoinhaber und genau eine fällige Vorwarnung sind nachzuweisen.
    const ack=require('../calendar/reminder-service').acknowledge(actor,{caseId:row.case_id,deadlineId:refs[0].id,
      dueDate:refs[0].dueDate,day:row.due_at.slice(0,10)});
    return {done:true,warningConfirmed:true,repeated:ack.repeated};
  } else if (refs.length || !['task','followup'].includes(row.item_type) || link.source_type==='deadline' ||
      ['frist','deadline','retained-deadline'].includes(row.source_type) || row.source_module==='deadlines' ||
      /^frist:/.test(row.source_ref) || row.recurrence_rule) {
    statusSync.fail('Frist, Vorwarnung oder Serie muss im Büro geprüft werden.');
  }
  const done=Number(!!remote.done);
  if (done===row.done) return {done:!!done,warningConfirmed:false,repeated:true};
  const auth=statusSync.writer(actor,row.case_id);
  const ctx={actor,caseId:row.case_id,entries:[]};
  const overview=require('../calendar/overview-status');
  overview.updateDocument(ctx,auth,row,{...row,done});
  db.prepare("UPDATE todos SET done=?,updated_at=datetime('now'),updated_by=? WHERE id=?").run(done,actor,row.id);
  if (done) overview.documentAction(ctx,row,'task',row.id,'completed');
  return {done:!!done,warningConfirmed:false,repeated:false};
}
function validEvent(data) {
  const valid = value => /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value) &&
    Number.isFinite(Date.parse(value+'Z')) && new Date(value+'Z').toISOString().slice(0,19)===value;
  return valid(data.startAt) && valid(data.endAt) && data.endAt>=data.startAt;
}
function updateEvent(row,value,actor,link) {
  if (link.source_type!=='event' || link.block_type || deadlineRefs(row,'event').length ||
      row.recurrence_rule || value.recurrenceRule || !validEvent(value) || require('../calendar/series').has(row.id)) {
    throw Error('Verknüpfte oder wiederkehrende Termine im Büro prüfen.');
  }
  const old=JSON.parse(link.confirmed_json);
  // Ein unterdrückter privater Ort bleibt erhalten, wenn der Fremdkalender
  // nur eine neue Uhrzeit meldet und wie zuvor gar keinen Ort enthält.
  const location=old.location===value.location ? row.location : value.location;
  db.prepare("UPDATE calendar_events SET start_at=?,end_at=?,all_day=?,location=?,updated_at=datetime('now'),updated_by=? WHERE id=?")
    .run(value.startAt,value.endAt,Number(value.allDay),location,actor,row.id);
}
function actorId(conn,row,userId) {
  return (conn.visibility==='private' ? conn.owner_user_id : row?.updated_by || conn.owner_user_id || userId) || null;
}
function remember(kind,row,conn,userId) {
  let link=plan.get(kind,row.id);
  if (link) return link;
  // Ein Altbestand enthält nur die lokale Fassung. Ohne bestätigte externe
  // Fassung ist nur ein exakt unveränderter erster Abruf als Vergleich geeignet.
  return plan.create(kind,row,actorId(conn,row,userId),{},{legacy:true});
}
function accept(kind,row,conn,userId,remote,reason) {
  const existing=plan.get(kind,row.id);
  if (!existing && !reason && !remote.cancelled && !remote.hasExceptions && !remote.hasGuests &&
      row.source===conn.provider && row.visibility===conn.visibility && row.external_href===(remote.href || '') &&
      (row.external_etag || '')===(remote.etag || '')) {
    const same=JSON.stringify(plan.snapshot(kind,remote))===JSON.stringify(plan.snapshot(kind,{title:row.title,
      description:row.description,startAt:row.start_at,endAt:row.end_at,dueAt:row.due_at,location:row.location,
      done:row.done,allDay:row.all_day,recurrenceRule:row.recurrence_rule}));
    // Unveränderte historische Fristkopien erst nach Rücklesen und
    // ausdrücklicher Freigabe über die Bestandsbereinigung übernehmen.
    if (same && (row.item_type==='deadline' || row.source_type==='frist' || deadlineRefs(row,kind).length)) return;
  }
  const link=existing || remember(kind,row,conn,userId);
  if (reason) return onReview(link,reason,remote);
  const actor=link.actor || actorId(conn,row,userId);
  const assignment=fallZuordnung(row.case_id,row.case_label);
  if (!actor || assignment.invalidId || assignment.ambiguous || (assignment.caseLabel && !assignment.caseId) ||
      assignment.caseId!==(row.case_id||'') || link.case_id!==assignment.caseId || !plan.local(kind,row.id) ||
      conn.provider!==row.source || identity(conn)!==link.identity || link.connection_id!==conn.id ||
      row.visibility!==conn.visibility || link.calendar_ref!==row.calendar_ref || link.external_uid!==remote.uid ||
      (row.external_href && remote.href!==row.external_href) || (link.external_href && link.external_href!==remote.href) ||
      (conn.visibility==='private' && (conn.owner_user_id!==actor || row.owner_user_id!==actor))) {
    return onReview(link,'Zuordnung des Eintrags oder Freigabe prüfen.');
  }
  try { plan.member(actor,row.case_id); }
  catch (_) { return onReview(link,'Aktuelle Berechtigung prüfen.'); }
  const value=plan.snapshot(kind,remote);
  if (remote.hasExceptions || remote.cancelled) return onReview(link,'Serienausnahmen oder Absage prüfen.');
  const fresh=JSON.stringify(value);
  if (link.status==='held' && link.remote_json===fresh && (!remote.etag || remote.etag===link.external_etag)) return;
  if (value.hasGuests || link.has_guests ||
      ['review','held','uncertain','pending'].includes(link.status) ||
      (link.local_digest && plan.localDigest(row)!==link.local_digest)) {
    return onReview(link,link.status==='review' ? link.reason : 'Gäste, Ausnahmen oder konkurrierende Änderung prüfen.',remote);
  }
  const old=link.confirmed_json ? JSON.parse(link.confirmed_json) : plan.snapshot(kind,{title:row.title,
    description:row.description,startAt:row.start_at,endAt:row.end_at,dueAt:row.due_at,location:row.location,
    done:row.done,allDay:row.all_day,recurrenceRule:row.recurrence_rule});
  if (hash(value)!==hash(old)) {
    if (!link.confirmed_json || value.title!==old.title || value.description!==old.description ||
        value.recurrenceRule!==old.recurrenceRule || value.free!==old.free || value.dueAt!==old.dueAt) {
      return onReview(link,'Externe Texte, Fälligkeit oder bisher unbestätigten Stand prüfen.',remote);
    }
    try {
      db.transaction(()=>{
        if (kind==='event') updateEvent(row,value,actor,link);
        else updateTask(row,value,actor,conn,link);
      })();
    } catch (_) { return onReview(link,'Frist, Vorwarnung, Serie oder verknüpften Eintrag im Büro prüfen.',remote); }
    journal.write({connectionId:conn.id,localType:kind,localId:row.id,direction:'pull',action:'übernommen',
      detail:kind==='event'?'Zeit oder Ort abgeglichen.':'Aufgabenstatus abgeglichen.'});
  } else if (link.confirmed_json===fresh && link.external_etag===(remote.etag || '') && link.local_digest) return;
  db.prepare('UPDATE '+(kind==='event'?'calendar_events':'todos')+' SET external_etag=? WHERE id=?').run(remote.etag || '',row.id);
  plan.confirm(kind,row.id,remote,value);
}
function insert(kind,conn,ref,remote,userId) {
  if (remote.cancelled || remote.hasExceptions) return;
  const actor=actorId(conn,null,userId);
  const value=plan.snapshot(kind,remote);
  const data={id:crypto.randomUUID(),title:value.title,description:value.description,source:conn.provider,
    connectionId:conn.id,calendarRef:ref,externalUid:remote.uid,externalHref:remote.href || '',externalEtag:remote.etag || '',
    visibility:conn.visibility,ownerUserId:conn.owner_user_id ?? null,userId:actor};
  if (kind==='event') {
    if (!validEvent(value)) throw Error('Zeitformat unklar.');
    evInsertStmt.run({...data,location:value.location,startAt:value.startAt,endAt:value.endAt,
      allDay:Number(value.allDay),recurrenceRule:value.recurrenceRule,caseLabel:'',onlineUrl:'',color:''});
  } else {
    const hint=sync.caseForProjectRef(conn,ref);
    if (hint?.caseId) plan.member(actor,hint.caseId);
    tdInsertStmt.run({...data,dueAt:remote.dueAt || '',done:Number(value.done),priority:remote.priority || 'normal',
      caseLabel:hint?.caseLabel || '',caseId:hint?.caseId || '',startAt:'',recurrenceRule:'',itemType:'task',
      sourceType:'',sourceId:'',sourceModule:'',sourceRef:''});
  }
  const row=plan.local(kind,data.id);
  const link=plan.create(kind,row,actor,{hasGuests:value.hasGuests},{legacy:true,confirmed:value});
  if (value.hasGuests) onReview(link,'Termin oder Aufgabe mit Gästen. Freigabe prüfen.',remote);
}

// UID immer im Kontext von Verbindung UND Liste lesen. Die Anbieter liefern
// Zeitfenster oder paginierte Bestände. Fehlen ist kein Löschbeleg.
function reconcile(kind,conn,ref,items,userId,errors,guard) {
  if (!Array.isArray(items)) throw Error('Kein lesbarer Bestand.');
  const ms=conn.provider==='microsoft', requests=new Set();
  let missing=0, deferred=0;
  const known=new Map(), incoming=new Map(), duplicate=new Set();
  for (const row of listRows[kind].all(conn.id,ref)) {
    if (!known.has(row.external_uid)) known.set(row.external_uid,[]);
    known.get(row.external_uid).push(row);
  }
  for (const raw of items) {
    if (ms && (!raw?.uid || incoming.has(raw.uid) || (kind==='event' &&
        (raw.transactionId && requests.has(raw.transactionId) || !raw.cancelled && !raw.hasExceptions && !validEvent(plan.snapshot(kind,raw)))))) {
      throw Error('Microsoft-Bestand nicht eindeutig oder unvollständig.');
    }
    if (ms && raw.transactionId) requests.add(raw.transactionId);
    if (!raw?.uid) continue;
    const uid=String(raw.uid);
    if (incoming.has(uid)) duplicate.add(uid);
    incoming.set(uid,{...raw,uid});
  }
  const allowNew=ms ? beforeImport(db,conn,kind,ref,items) : null;
  function isolated(action) {
    try { db.transaction(action).immediate(); }
    catch (_) { errors.push('Ein Eintrag blieb wegen unklarer Daten unverändert. Quelle prüfen.'); }
  }
  for (const [uid,rows] of known) {
    const remote=incoming.get(uid);
    incoming.delete(uid);
    if (!remote && ms) missing+=rows.length;
    if (remote && guard(remote)) continue;
    const reason=rows.length!==1 || duplicate.has(uid) ? 'Mehrdeutige externe Kennung oder Serienausnahme.' :
      !remote ? 'Nicht im Zielbestand gefunden. Löschung oder Abrufbereich prüfen.' : '';
    for (const row of rows) {
      if (!statusSync.available(kind,row.id)) continue;
      isolated(()=>accept(kind,row,conn,userId,reason ? null : remote,reason));
    }
  }
  const reservations=db.prepare("SELECT local_id,request_hash FROM calendar_plan_links WHERE kind=? AND connection_id=? AND calendar_ref=? AND source_type='reservation'").all(kind,conn.id,ref);
  for (const [uid,raw] of incoming) {
    if (reservations.some(r=>uid===r.local_id || uid===r.local_id.replace(/-/g,'') ||
        ms && kind==='event' && raw.transactionId===r.local_id || r.request_hash===hash(plan.snapshot(kind,raw)))) continue;
    if (duplicate.has(uid) || guard(raw)) continue;
    // Auch nach einer bestätigten Löschung keine alte Kopie aus einem
    // verspäteten oder zwischengespeicherten Abruf erneut anlegen.
    if (oldLinks.all(conn.id,ref,kind,uid).length) continue;
    if (allowNew && !allowNew(raw)) { deferred++; continue; }
    isolated(()=>insert(kind,conn,ref,raw,userId));
  }
  const service=kind==='event'?'Outlook':'Microsoft To Do';
  if (missing) errors.push(`${service} · ${missing} lokale Einträge im Ziel nicht gefunden. Zuordnungen prüfen. Es wurde nichts gelöscht.`);
  if (deferred) errors.push(`${service} · ${deferred} neue Einträge wegen möglicher Fristkopien, Absagen oder Serien zurückgestellt. Originale bei Microsoft prüfen.`);
}
function missingTargets(kind,conn,refs,userId) {
  const orphaned=db.prepare('SELECT * FROM '+(kind==='event'?'calendar_events':'todos')+" WHERE connection_id=? AND external_uid<>''").all(conn.id);
  for (const row of orphaned) {
    if (!refs.has(row.calendar_ref) && statusSync.available(kind,row.id)) {
      onReview(remember(kind,row,conn,userId),'Ursprüngliches Ziel nicht mehr aktiv.');
    }
  }
}
const pulling=new Set();
async function pull(kind,userId) {
  if (kind==='event') require('../calendar/overview-status').resumeDeadlines(userId);
  await statusSync.drain();
  const connections=sync.listEnabledConnections().filter(c=>!userId || c.visibility!=='private' || c.owner_user_id===userId), errors=[];
  for (const disabled of db.prepare("SELECT * FROM calendar_connections WHERE enabled=0").all()) {
    if (userId && disabled.visibility==='private' && disabled.owner_user_id!==userId) continue;
    try { missingTargets(kind,disabled,new Set(),userId); } catch (_) { errors.push('Inaktive Zielzuordnung prüfen.'); }
  }
  for (const conn of connections) {
    let sources;
    try { sources=sync.listSelectedCalendars(conn.id,kind); }
    catch (_) { errors.push('Kalender- oder Listenauswahl nicht verfügbar. Verbindung prüfen.'); continue; }
    if (kind==='event' && conn.provider==='openproject' && String(conn.ical_url || '').trim()) {
      sources.push({remote_id:'ical',name:'iCal-Abo',ical:true});
    }
    const refs=new Set(sources.map(t=>t.remote_id));
    try { missingTargets(kind,conn,refs,userId); } catch (_) { errors.push('Zielzuordnung prüfen.'); }
    for (const source of sources) {
      const ref=source.remote_id;
      const key=JSON.stringify([kind,conn.id,ref]);
      if (!ref) { errors.push('Leeres Kalender- oder Aufgabenziel. Auswahl prüfen.'); continue; }
      if (pulling.has(key)) {
        if (userId) errors.push('Ein Abgleich für dieses Ziel läuft bereits. Bitte später aktualisieren.');
        continue;
      }
      pulling.add(key);
      try {
        const before=statusSync.epoch(conn.id), guard=statusSync.pullGuard(conn.id,kind,ref);
        const data=source.ical
          ? await require('../../integrations/tasks/openproject').fetchIcalEvents(conn,require('../../integrations/calendar/caldav'))
          : await (kind==='event'?sync.fetchEvents(conn,ref):sync.fetchTodos(conn,ref));
        const current=getConn.get(conn.id);
        if (before!==statusSync.epoch(conn.id) || !current?.enabled || identity(current)!==identity(conn) ||
            (source.ical ? current.ical_url!==conn.ical_url : !sync.listSelectedCalendars(conn.id,kind).some(c=>c.remote_id===ref))) {
          errors.push('Ziel oder Daten während des Abrufs geändert. Bitte erneut abgleichen.');
          continue;
        }
        reconcile(kind,conn,ref,data,userId,errors,guard);
        if (statusSync.hasJobs(conn.id,kind,ref)) errors.push('Einzelne Statusänderungen noch nicht abgeglichen. Bitte Sync-Journal und Zielbestand prüfen.');
      } catch (e) {
        errors.push(e.code==='CALENDAR_UNAUTHORIZED' || e.status===401 ? 'Berechtigung fehlt oder ist abgelaufen. Konto prüfen und erneut verbinden.' :
          e.code==='CALENDAR_INVALID_TARGET' ? 'Kalender oder Liste nicht mehr verfügbar. Auswahl prüfen.' :
          conn.provider==='microsoft' ? 'Microsoft-Abruf unvollständig. Bitte Berechtigung und Verbindung prüfen und erneut abgleichen.' :
          'Abruf fehlgeschlagen. Berechtigung und Verbindung prüfen.');
      }
      finally { pulling.delete(key); }
    }
  }
  return {ran:connections.length>0,errors};
}
function syncEvents(userId) { return pull('event',userId); }
function syncTodos(userId) { return pull('task',userId); }

// Automatischer periodischer Abgleich (Nutzerwunsch: "alle Minute"). Ueberlappungsschutz: laeuft
// ein Durchgang noch (langsamer Anbieter), wird der naechste Tick uebersprungen statt zu stapeln.
// Ohne aktive Verbindungen ist ein Tick ein billiger No-Op (eine DB-Abfrage).
let autoSyncBusy = false;
let autoSyncLetzteStoerung = '';
let autoSyncStoerungsTicks = 0;
function startAutoSync() {
  const seconds = process.env.CALENDAR_SYNC_INTERVAL_SECONDS != null
    ? Number(process.env.CALENDAR_SYNC_INTERVAL_SECONDS)
    : 60;
  if (!Number.isFinite(seconds) || seconds <= 0) {
    console.log('[auto-sync] deaktiviert (CALENDAR_SYNC_INTERVAL_SECONDS=0).');
    return null;
  }
  const intervalMs = Math.max(15, seconds) * 1000;
  const timer = setInterval(async () => {
    if (autoSyncBusy) return;
    autoSyncBusy = true;
    try {
      const guarded = await applicationWriteBarrier.withWrite(
        'Automatischer Kalender-, Aufgaben- und Kontaktabgleich',
        async () => {
          const a = await syncEvents(null);
          const b = await syncTodos(null);
          // Kontakte nur für Verbindungen mit contacts_sync_mode='auto' (Nutzerwunsch: Intervall vs. manuell).
          let c = { errors: [] };
          try { c = await contactsSync.syncContacts(null, true); } catch (e) { c = { errors: [`Kontakte: ${e.message}`] }; }
          const contacts = await require('../contacts/addressbook-sync').runAll();
          return [...a.errors, ...b.errors, ...c.errors, ...contacts.errors];
        }
      );
      // Während der kurzen lokalen Snapshotphase wird der Takt bewusst ausgelassen.
      // Der nächste Minutentakt holt ihn nach; ein bereits gestarteter Lauf wird
      // dagegen von begin() vollständig abgewartet.
      if (guarded.skipped) return;
      // Wiederholte identische Fehler (z. B. minutenlanger DNS-/Netzausfall) nicht jede Minute
      // erneut ausschreiben: erste Meldung sofort, danach nur jede 15. mit Zaehler - und die
      // ERHOLUNG ausdruecklich melden, damit im Log sichtbar ist, wann der Abgleich wieder lief.
      const signatur = guarded.value.join(' | ');
      if (signatur) {
        if (signatur === autoSyncLetzteStoerung) {
          autoSyncStoerungsTicks += 1;
          if (autoSyncStoerungsTicks % 15 === 0) {
            console.warn(`[auto-sync] weiterhin gestört (${autoSyncStoerungsTicks}. Durchgang):`, signatur);
          }
        } else {
          autoSyncLetzteStoerung = signatur;
          autoSyncStoerungsTicks = 1;
          console.warn('[auto-sync]', signatur);
        }
      } else if (autoSyncLetzteStoerung) {
        console.log(`[auto-sync] Verbindung wiederhergestellt (nach ${autoSyncStoerungsTicks} gestörten Durchgängen).`);
        autoSyncLetzteStoerung = '';
        autoSyncStoerungsTicks = 0;
      }
    } catch (error) {
      console.warn('[auto-sync] fehlgeschlagen:', error.message);
    } finally {
      autoSyncBusy = false;
    }
  }, intervalMs);
  timer.unref?.(); // haelt den Prozess beim Herunterfahren nicht offen
  console.log(`[auto-sync] Kalender/Aufgaben-Abgleich aktiv (alle ${Math.max(15, seconds)}s).`);
  return timer;
}

// Der authentifizierte DAV-Nutzer ist für diesen Rückweg selbst die Person.
// Einen gemeinsamen Kalender-Token verwenden wir nie als Warnquittung.
function setFeedStatus(userId,id,done,version) {
  const overview=require('../calendar/overview-status');
  const result=db.transaction(()=>{
    const row=plan.local('task',id);
    statusSync.visible(row,userId);
    if (typeof done!=='boolean') statusSync.fail('Zielstatus fehlt.',400);
    const assignment=fallZuordnung(row.case_id,row.case_label);
    if (assignment.ambiguous || assignment.invalidId || assignment.caseId!==(row.case_id||'') ||
        !assignment.caseId && assignment.caseLabel) statusSync.fail('Fallzuordnung nicht eindeutig.');
    plan.member(userId,assignment.caseId);
    if (!version || overview.version(row,assignment.caseId)!==version) statusSync.fail('Aufgabe wurde geändert.',412);
    const link=plan.get('task',id);
    if (link && ['review','uncertain'].includes(link.status)) statusSync.fail('Abweichung im Abgleich prüfen.');
    statusSync.check('task',id);
    const change=updateTask(row,{done},userId,null,link || {},true);
    if (!change.repeated && !change.warningConfirmed && row.connection_id && link?.status!=='held') {
      statusSync.enqueue('task','update',plan.local('task',id),row.case_id,userId);
    }
    return change;
  }).immediate();
  if (!result.repeated) {
    if (!result.warningConfirmed && plan.local('task',id)?.connection_id) statusSync.schedule();
    const office=require('../office/events');
    office.emit('todos',{method:'PATCH'});
    office.emit('documents',{method:'PATCH'});
  }
  return result;
}
module.exports = { setFeedStatus, syncEvents, syncTodos, startAutoSync };
