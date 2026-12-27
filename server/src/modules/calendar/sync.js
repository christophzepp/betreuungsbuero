// Gemeinsame Dispatch-Schicht fuer mehrere gleichzeitig aktive Kalenderverbindungen (Plan Abschnitt
// AE) - wird sowohl von routes/calendar.js als auch routes/todos.js genutzt, damit die Provider-
// Verzweigung (CalDAV vs. OAuth) nicht doppelt gepflegt werden muss. CalDAV-Anbieter (nextcloud/
// icloud) identifizieren entfernte Objekte ueber eine volle URL (external_href), OAuth-Anbieter
// (google/microsoft) ueber eine reine ID (external_uid, kein href-Konzept) - diese Asymmetrie wird
// hier einmal zentral versteckt.

const db = require('../../database/index');
const cryptoHelper = require('../../security/crypto');
const caldav = require('../../integrations/calendar/caldav');
const googleCal = require('../../integrations/calendar/google-calendar');
const microsoftCal = require('../../integrations/calendar/microsoft-calendar');
const openproject = require('../../integrations/tasks/openproject');
const vikunjaApi = require('../../integrations/tasks/vikunja');

const oauthAdapters = { google: googleCal, microsoft: microsoftCal };
// Reine Aufgaben-Anbieter (PLAN-AUFGABEN-SYNC, Etappen 2/3): kennen keine Termine und keine
// hrefs, adressieren ausschliesslich ueber IDs. Referenz einer "Aufgabenliste" = Projekt-ID.
const taskApiAdapters = { openproject, 'vikunja-api': vikunjaApi };
// 'vikunja' (Etappe 1) ist absichtlich ein CalDAV-Provider: Vikunja spricht Standard-CalDAV mit
// VTODO, der vorhandene Client passt unveraendert. 'vikunja-api' ist der reichere REST-Weg.
function isCaldavProvider(p) { return ['nextcloud','icloud','vikunja','opentodo','caldav'].includes(p); }
function isOauthProvider(p) { return p === 'google' || p === 'microsoft'; }
function isTaskApiProvider(p) { return Object.prototype.hasOwnProperty.call(taskApiAdapters, p); }
function taskApiAdapter(p) { return taskApiAdapters[p] || null; }

function listEnabledConnections() {
  return db.prepare('SELECT * FROM calendar_connections WHERE enabled = 1').all();
}

// Aktivierte (angehakte) Kalender/Aufgabenlisten einer Verbindung. kind: 'event' | 'task'.
// Fallback (leere Tabelle / Alt-Datenbestand): die bisherige Einzel-URL/-ID der Verbindung als
// eine synthetische Auswahlzeile, damit der Sync auch ohne Discovery weiterlaeuft.
function listSelectedCalendars(connectionId, kind) {
  // Lokale Auswahl, auch für pausierte Verbindungen. Keine Aussage über
  // die Erreichbarkeit oder einen leeren Bestand beim Anbieter.
  if (!['event','task'].includes(kind) || typeof connectionId!=='string' || !connectionId.trim()) {
    throw availabilityError('Ungültige Kalenderverbindung oder Eintragsart.', 'CALENDAR_INVALID_TARGET');
  }
  const conn = db.prepare('SELECT * FROM calendar_connections WHERE id = ?').get(connectionId);
  if (!conn) throw availabilityError('Kalenderverbindung nicht gefunden.', 'CALENDAR_INVALID_TARGET');
  const rows = db.prepare(
    'SELECT * FROM connection_calendars WHERE connection_id = ? AND kind = ? AND selected = 1 ORDER BY position, name'
  ).all(connectionId, kind);
  if (rows.length || db.prepare('SELECT 1 FROM connection_calendars WHERE connection_id=? AND kind=?').get(connectionId,kind)) return rows;
  const ref = kind === 'task'
    ? (isCaldavProvider(conn.provider) ? conn.todo_url : conn.task_list_id)
    : (isCaldavProvider(conn.provider) ? conn.calendar_url : conn.calendar_id);
  return ref ? [{ id: '', connection_id: connectionId, kind, remote_id: ref, name: '', color: '', selected: 1 }] : [];
}

// ===== Projekt je Fall (PLAN-AUFGABEN-SYNC, Nutzerentscheidung 02.08.2026) =====
// Aufgaben eines Falls laufen in das zugeordnete Projekt der Verbindung; beim Spiegeln in die
// Gegenrichtung bekommt eine Aufgabe aus einem zugeordneten Projekt den Fall angeheftet.
const caseProjectStmt = db.prepare('SELECT remote_project_id FROM connection_case_projects WHERE connection_id = ? AND case_id = ?');
const projectCaseStmt = db.prepare('SELECT case_id FROM connection_case_projects WHERE connection_id = ? AND remote_project_id = ?');
const caseLabelStmt = db.prepare('SELECT label FROM cases WHERE id = ?');

function caseProjectRef(conn, caseId) {
  if (!conn || !caseId || !isTaskApiProvider(conn.provider)) return '';
  const row = caseProjectStmt.get(conn.id, String(caseId));
  return row ? String(row.remote_project_id) : '';
}

function caseForProjectRef(conn, remoteProjectId) {
  if (!conn || !remoteProjectId || !isTaskApiProvider(conn.provider)) return null;
  const row = projectCaseStmt.get(conn.id, String(remoteProjectId));
  if (!row) return null;
  const label = caseLabelStmt.get(row.case_id);
  return { caseId: String(row.case_id), caseLabel: String(label?.label || '') };
}

// Ziel-Kalender fuer NEU lokal angelegte Termine/Aufgaben einer Verbindung = erste aktivierte Liste
// (Fallback: bisheriges Einzelfeld). Legacy-tauglich, bricht bestehendes Push-Verhalten nicht.
function primaryRef(conn, kind) {
  const sel = listSelectedCalendars(conn.id, kind)[0];
  if (sel) return sel.remote_id;
  return kind === 'task'
    ? (isCaldavProvider(conn.provider) ? conn.todo_url : conn.task_list_id)
    : (isCaldavProvider(conn.provider) ? conn.calendar_url : conn.calendar_id);
}


const availabilityError = (reason, code='CALENDAR_UNAVAILABLE') =>
  Object.assign(new Error(reason), { code });
function assertCredential(value) {
  try {
    if (cryptoHelper.decryptStrict(value).trim()) return;
  } catch (_) { /* Keine internen Entschlüsselungsfehler an die Oberfläche geben. */ }
  throw availabilityError('Kalenderverbindung nicht autorisiert. Bitte erneut verbinden.', 'CALENDAR_UNAUTHORIZED');
}

// Die für den Abruf verwendete Verbindungskopie ist zugleich die Quelle
// für alle Folgeseiten. Auch ein rotierter Refresh-Token muss dort ankommen.
// Bei paralleler Neuanmeldung nie deren Token mit einer alten Antwort ersetzen.
function tokenRefreshPersister(connectionId, conn=db.prepare('SELECT * FROM calendar_connections WHERE id=?').get(connectionId), request=conn) {
  if (!conn || conn.id!==connectionId) throw availabilityError('Kalenderverbindung wurde geändert.');
  let access=conn.access_token_encrypted;
  let refresh=conn.refresh_token_encrypted;
  return async refreshed => {
    if (typeof refreshed?.access_token!=='string' || !refreshed.access_token.trim() ||
        refreshed.refresh_token!=null && (typeof refreshed.refresh_token!=='string' || !refreshed.refresh_token.trim())) {
      throw availabilityError('Erneuerung der Kalenderberechtigung nicht bestätigt.', 'CALENDAR_UNAUTHORIZED');
    }
    const seconds=Number(refreshed.expires_in ?? 3600);
    const expires=new Date(Date.now()+seconds*1000);
    if (!Number.isFinite(expires.getTime()) || seconds<=0) throw availabilityError('Ungültige Gültigkeitsdauer der Kalenderberechtigung.');
    const next={
      access_token_encrypted:cryptoHelper.encrypt(refreshed.access_token),
      refresh_token_encrypted:refreshed.refresh_token ? cryptoHelper.encrypt(refreshed.refresh_token) : refresh,
      token_expires_at:expires.toISOString()
    };
    const saved=db.prepare("UPDATE calendar_connections SET access_token_encrypted=?,refresh_token_encrypted=?,token_expires_at=?,updated_at=datetime('now') "+
      "WHERE id=? AND provider=? AND enabled=1 AND client_id=? AND access_token_encrypted=? AND refresh_token_encrypted=? "+
      "AND owner_user_id IS ? AND visibility=? AND username=? AND account_label=? AND client_secret_encrypted=?")
      .run(next.access_token_encrypted,next.refresh_token_encrypted,next.token_expires_at,conn.id,conn.provider,conn.client_id || '',access,refresh,
        conn.owner_user_id,conn.visibility,conn.username,conn.account_label,conn.client_secret_encrypted);
    if (saved.changes!==1) throw availabilityError('Kalenderberechtigung wurde zwischenzeitlich geändert. Bitte erneut abrufen.');
    Object.assign(request,next);
    if (request!==conn) Object.assign(conn,next);
    access=next.access_token_encrypted;
    refresh=next.refresh_token_encrypted;
  };
}

function readRef(conn,kind,provided) {
  const dav=isCaldavProvider(conn?.provider);
  const supported = isOauthProvider(conn?.provider) || dav && (kind==='task' || !['vikunja','opentodo'].includes(conn.provider)) ||
    kind==='task' && isTaskApiProvider(conn?.provider);
  if (!supported || conn.enabled===0 || conn.enabled===false) {
    throw availabilityError('Verbindung unterstützt den Abruf nicht oder ist deaktiviert.');
  }
  // Ein explizit leeres Ziel darf nicht auf den bisherigen Standard umlenken.
  const ref = provided===undefined ? (kind==='event' ? (dav?conn.calendar_url:conn.calendar_id) :
    (dav?conn.todo_url:conn.task_list_id)) : provided;
  if (typeof ref!=='string' || !ref.trim() || ref.trim()!==ref || /[\u0000-\u001f\u007f]/.test(ref) || ref==='.' || ref==='..') {
    throw availabilityError('Ungültiges Kalender- oder Aufgabenziel.', 'CALENDAR_INVALID_TARGET');
  }
  if (isOauthProvider(conn.provider)) {
    assertCredential(conn.refresh_token_encrypted);
    assertCredential(conn.access_token_encrypted);
    const current=conn.id && db.prepare('SELECT * FROM calendar_connections WHERE id=?').get(conn.id);
    if (!current?.enabled || ['provider','access_token_encrypted','refresh_token_encrypted','client_secret_encrypted',
        'client_id','username','account_label','visibility','owner_user_id'].some(k=>current[k]!==conn[k])) {
      throw availabilityError('Kalenderverbindung nicht mehr aktiv oder geändert.', 'CALENDAR_UNAUTHORIZED');
    }
    if (!listSelectedCalendars(conn.id,kind).some(x=>x.remote_id===ref)) {
      throw availabilityError('Kalender- oder Aufgabenziel nicht mehr ausgewählt.', 'CALENDAR_INVALID_TARGET');
    }
  }
  return ref;
}

// Derselbe Auftrag behält seine ursprünglich ausgewählte Liste. Auch bei
// einem 401 nur dann erneut senden, wenn Zuordnung und Berechtigung noch gelten.
async function microsoftRequest(conn,kind,ref,send) {
  readRef(conn,kind,ref);
  const request={...conn,[kind==='event'?'calendar_id':'task_list_id']:ref};
  const persist=tokenRefreshPersister(conn.id,conn,request);
  const result=await send(request,async refreshed=>{
    await persist(refreshed);
    readRef(conn,kind,ref);
  });
  readRef(conn,kind,ref);
  return result;
}

// Nur ein vollständig gelesener Bestand darf eine leere Liste ergeben.
// Ziel- und Autorisierungsfehler müssen bis zum einzelnen Abruf im Runner
// durchgereicht werden. Andere Verbindungen laufen dort unabhängig weiter.
async function fetchEvents(conn, calendarRef) {
  const ref=readRef(conn,'event',calendarRef);
  if (isCaldavProvider(conn.provider)) return caldav.fetchEvents({ ...conn,calendar_url:ref },{});
  if (conn.provider==='microsoft') return microsoftRequest(conn,'event',ref,microsoftCal.fetchEvents);
  const request={...conn,calendar_id:ref};
  const entries=await oauthAdapters[conn.provider].fetchEvents(request,tokenRefreshPersister(conn.id,conn,request),{});
  // Die Kontofreigabe kann sich auch während eines mehrseitigen Abrufs
  // geändert haben. Dessen Ergebnis dann vor dem Spiegelabgleich verwerfen.
  readRef(conn,'event',ref);
  return entries;
}
async function fetchTodos(conn, todoRef) {
  const ref=readRef(conn,'task',todoRef);
  if (isCaldavProvider(conn.provider)) return caldav.fetchTodos({ ...conn,todo_url:ref });
  if (conn.provider==='microsoft') return microsoftRequest(conn,'task',ref,microsoftCal.fetchTodos);
  const request={...conn,task_list_id:ref};
  if (isTaskApiProvider(conn.provider)) return taskApiAdapter(conn.provider).fetchTodos(request);
  const entries=await oauthAdapters[conn.provider].fetchTodos(request,tokenRefreshPersister(conn.id,conn,request));
  readRef(conn,'task',ref);
  return entries;
}

// Externe Erinnerung (Nutzerwunsch): App-reminderAt (absoluter Zeitpunkt) -> "Minuten vor Start"
// fuer Graph/Google/CalDAV. startAt und reminderAt sind beide naive-lokale ISO-Strings, daher ist
// die Differenz zeitzonensicher. null = keine Erinnerung (schaltet die Erinnerung extern AUS).
function reminderMinutesBefore(startAt, reminderAt) {
  if (!reminderAt || !startAt) return null;
  const s = Date.parse(startAt), r = Date.parse(reminderAt);
  if (isNaN(s) || isNaN(r)) return null;
  const mins = Math.round((s - r) / 60000);
  return mins >= 0 ? mins : 0; // Erinnerung zur/nach Startzeit -> 0 Min vorher
}

// event: {uid?,href?,title,description,location,startAt,endAt,allDay,reminderAt} - gibt {uid,href}
// zurueck (href bleibt bei OAuth-Anbietern leer, da dort keine URL-Adressierung existiert).
async function pushEvent(conn, event) {
  const ref = event.calendarRef || primaryRef(conn, 'event');
  const ev = { ...event, reminderMinutes: reminderMinutesBefore(event.startAt, event.reminderAt) };
  if (['opentodo','vikunja'].includes(conn.provider)) throw availabilityError('Diese Verbindung unterstützt nur Aufgaben.');
  if (isCaldavProvider(conn.provider)) {
    const result = await caldav.pushEvent({ ...conn, calendar_url: ref || conn.calendar_url }, ev);
    return { uid: result.uid, etag: result.etag || '', href: result.href, calendarRef: ref || '' };
  }
  if (isOauthProvider(conn.provider)) {
    if (conn.provider==='microsoft') {
      const result=await microsoftRequest(conn,'event',ref,(request,persist)=>microsoftCal.pushEvent(request,ev,persist));
      return {uid:result.uid,etag:result.etag || '',href:'',calendarRef:ref};
    }
    const result = await oauthAdapters[conn.provider].pushEvent({ ...conn, calendar_id: ref || conn.calendar_id }, ev, tokenRefreshPersister(conn.id,conn));
    return { uid: result.uid, etag: result.etag || '', href: '', calendarRef: ref || '' };
  }
  throw new Error('Unbekannter Kalenderanbieter.');
}
async function pushTodo(conn, todo) {
  // Gewählte Liste und gespeicherter Ursprung haben Vorrang. Ein später
  // geändertes Fallprojekt benennt keine vorhandene Aufgabe um.
  const ref = todo.calendarRef || (!todo.uid && caseProjectRef(conn, todo.caseId)) || primaryRef(conn, 'task');
  if (isCaldavProvider(conn.provider)) {
    const result = await caldav.pushTodo({ ...conn, todo_url: ref || conn.todo_url }, todo);
    return { uid: result.uid, etag: result.etag || '', href: result.href, calendarRef: ref || '' };
  }
  if (isTaskApiProvider(conn.provider)) {
    const result = await taskApiAdapter(conn.provider).pushTodo({ ...conn }, { ...todo, calendarRef: ref });
    return { uid: result.uid, etag: result.etag || '', href: '', calendarRef: ref || '' };
  }
  if (isOauthProvider(conn.provider)) {
    if (conn.provider==='microsoft') {
      const result=await microsoftRequest(conn,'task',ref,(request,persist)=>microsoftCal.pushTodo(request,todo,persist));
      return {uid:result.uid,etag:result.etag || '',href:'',calendarRef:ref};
    }
    const result = await oauthAdapters[conn.provider].pushTodo({ ...conn, task_list_id: ref || conn.task_list_id }, todo, tokenRefreshPersister(conn.id,conn));
    return { uid: result.uid, etag: result.etag || '', href: '', calendarRef: ref || '' };
  }
  throw new Error('Unbekannter Kalenderanbieter.');
}

async function deleteRemoteEvent(conn, row) {
  if (conn.provider==='microsoft') {
    if (!row.external_uid) return;
    return microsoftRequest(conn,'event',row.calendar_ref || conn.calendar_id,
      (request,persist)=>microsoftCal.deleteRemoteEvent(request,row.external_uid,persist,row.external_etag));
  }
  if (isCaldavProvider(conn.provider)) return caldav.deleteRemote(conn, row.external_href, row.external_etag, row.calendar_ref || conn.calendar_url);
  if (isOauthProvider(conn.provider)) return oauthAdapters[conn.provider].deleteRemoteEvent(conn, row.external_uid, tokenRefreshPersister(conn.id,conn), row.external_etag);
}
async function deleteRemoteTodo(conn, row) {
  if (conn.provider==='microsoft') {
    if (!row.external_uid) return;
    return microsoftRequest(conn,'task',row.calendar_ref || conn.task_list_id,
      (request,persist)=>microsoftCal.deleteRemoteTodo(request,row.external_uid,persist,row.external_etag));
  }
  if (isCaldavProvider(conn.provider)) return caldav.deleteRemote(conn, row.external_href, row.external_etag, row.calendar_ref || conn.todo_url);
  if (isTaskApiProvider(conn.provider)) return taskApiAdapter(conn.provider).deleteRemoteTodo(conn, row.external_uid);
  if (isOauthProvider(conn.provider)) return oauthAdapters[conn.provider].deleteRemoteTodo(conn, row.external_uid, tokenRefreshPersister(conn.id,conn), row.external_etag);
}

module.exports = {
  isCaldavProvider, isOauthProvider, isTaskApiProvider, taskApiAdapter,
  listEnabledConnections, reminderMinutesBefore, microsoftRefresh:tokenRefreshPersister,
  listSelectedCalendars, primaryRef, caseProjectRef, caseForProjectRef,
  fetchEvents, fetchTodos, pushEvent, pushTodo, deleteRemoteEvent, deleteRemoteTodo
};
