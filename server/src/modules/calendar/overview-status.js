'use strict';

// Schreibweg aus „Alle Fälle“. Alle fachlichen Änderungen und ihre Aufträge
// erfolgen ohne await unter derselben SQLite-Schreibsperre.
const { randomUUID, createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const db = require('../../database/index');
const { parseModel } = require('./recurrence');
const { fallZuordnung } = require('../cases/case-visibility');
const preferences = require('./source-preferences').create(db);
const sync = require('./sync');
const plan = require('./plan-links');
const outbox = require('./status-sync');
const { fail, writer, visible } = outbox;
const office = require('../office/events');

const todoById = db.prepare('SELECT * FROM live_todos WHERE id=?');
const eventById = db.prepare('SELECT * FROM live_calendar_events WHERE id=?');
const stale = () => fail('Eintrag wurde zwischenzeitlich geändert. Bitte die Übersicht aktualisieren.');
function version(row, caseId) {
  // Der Pull trägt auch bei unverändertem Inhalt neue Zeitstempel ein.
  const { updated_at, updated_by, external_etag, ...fields } = row;
  return createHash('sha256').update(JSON.stringify([fields, caseId])).digest('hex');
}
function day(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  if (!Number.isFinite(+d) || date(d) !== iso) fail('Ungültiges Fälligkeitsdatum. Bitte zuerst die Serie prüfen.');
  return d;
}
function date(d) { return d.toISOString().slice(0, 10); }
function shift(iso, days) {
  const d = day(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return date(d);
}
function advance(iso, interval, n = 1) {
  if (interval === 'weekly' || interval === 'biweekly') return shift(iso, interval === 'weekly' ? 7 : 14);
  const months = { monthly: 1, quarterly: 3, halfyear: 6, yearly: 12 }[interval];
  if (!Number.isInteger(months)) fail('Unbekannte Fristwiederholung.');
  const d = day(iso), dom = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months * n + 1, 0);
  d.setUTCDate(Math.min(dom, d.getUTCDate()));
  return date(d);
}
function nextDeadline(fr) {
  const m = /^(jahresbericht|rechnungslegung|verguetung):(\d{4}-\d\d-\d\d)$/.exec(fr.derivedKey || '');
  const quarter = m?.[1] === 'verguetung';
  if (!m || fr.dueDate !== fr.derivedDueDate || fr.interval !== (quarter ? 'quarterly' : 'yearly')) {
    return advance(fr.dueDate, fr.interval);
  }
  const a = day(m[2]), d = day(fr.dueDate);
  const diff = (d.getUTCFullYear() - a.getUTCFullYear()) * 12 + d.getUTCMonth() - a.getUTCMonth();
  let n = Math.max(1, Math.floor(diff / (quarter ? 3 : 12)));
  for (let i = 0; i < 3; i++) {
    const next = shift(advance(m[2], fr.interval, n++), quarter ? 1 : 0);
    if (next > fr.dueDate) return next;
  }
  fail('Gesetzliche Fristserie kann nicht fortgesetzt werden.');
}
function nextTask(row) {
  if (!row.recurrence_rule) return null;
  const r = parseModel(row.recurrence_rule);
  if (!r || !Number.isSafeInteger(r.interval) || !Number.isSafeInteger(r.count)) fail('Ungültige Aufgabenserie.');
  if (r.count === 1 || !row.due_at) return null;
  const match = /^(\d{4}-\d\d-\d\d)(?:T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?)?$/.exec(row.due_at);
  if (!match) fail('Abweichendes Datumsformat. Bitte die Aufgabenserie prüfen.');
  // Wie addByFreq im lokalen Modus, einschließlich Monatsüberlauf.
  const d = day(match[1]);
  if (r.freq === 'monthly') d.setUTCMonth(d.getUTCMonth() + r.interval);
  else if (r.freq === 'yearly') d.setUTCFullYear(d.getUTCFullYear() + r.interval);
  else d.setUTCDate(d.getUTCDate() + r.interval * (r.freq === 'weekly' ? 7 : 1));
  if (!Number.isFinite(+d) || d.getUTCFullYear() > 9999) fail('Ungültige Folgefälligkeit.');
  if (r.until && d > day(r.until)) return null;
  return { dueAt: date(d) + 'T' + [match[2] || '00', match[3] || '00', match[4] || '00'].join(':'),
    rule: r.count > 1 ? JSON.stringify({ ...JSON.parse(row.recurrence_rule), count: r.count - 1 }) : row.recurrence_rule };
}

const matchingNotes = db.prepare("SELECT id,data_json FROM live_case_doku_entries WHERE case_id=? AND json_valid(data_json) AND (json_extract(data_json,'$._autoDoku.key')=? OR json_extract(data_json,'$._autoDoku.sourceId')=?)");
function documentAction(ctx, item, sourceModule, sourceId, action) {
  if (!ctx.caseId || item.visibility === 'private') return;
  const task = sourceModule === 'task', planning = action === 'created';
  let detail = task ? (planning ? 'Aufgabe angelegt' : 'Aufgabe erledigt') : 'Frist notiert';
  if (!task && !planning) {
    const text = [item.title, item.formName, item.category, item.note].filter(Boolean).join(' ');
    if (/widerspruch|einspruch|beschwerde/i.test(text)) detail = 'Widerspruch eingelegt';
    else if (/unterlag|nachreich|beleg|nachweis|antrag/i.test(text)) detail = 'Unterlagen eingereicht';
    else if (/bericht|stellungnahme|rechnungslegung|vermögensverzeichnis/i.test(text)) detail = 'Bericht versendet';
    else return;
  }
  const key = [sourceModule, sourceId, action].join(':').toLowerCase();
  const prior = matchingNotes.all(ctx.caseId, key, sourceId).filter(row => {
    const meta = JSON.parse(row.data_json)._autoDoku;
    if (meta.key !== key && !(meta.sourceId === sourceId && meta.sourceModule === sourceModule && meta.action === action)) return false;
    if (!meta.sourceId || !meta.sourceModule || !meta.action || meta.key !== [meta.sourceModule, meta.sourceId, meta.action].join(':').toLowerCase()) {
      fail('Widersprüchliche automatische Dokumentation. Bitte prüfen.');
    }
    return meta.sourceId === sourceId && meta.sourceModule === sourceModule && meta.action === action;
  });
  if (prior.length > 1) fail('Doppelte automatische Dokumentation. Bitte prüfen.');
  // Einen vorhandenen manuellen Nachtrag beim Abhaken nicht ersetzen.
  if (prior.length) return;
  const d = new Date(), now = d.toISOString(), today = d.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
  const title = String(item.title || item.formName || '(ohne Titel)').trim();
  const due = String((task ? item.due_at : item.dueDate) || '').slice(0, 10);
  const data = { actorGroup: 'Büroorganisation / interne Bearbeitung', actor: 'Betreuungsbüro / Sachbearbeitung',
    type: !planning && !task ? 'Anträge, Verfahren & Rechtliches' : 'Büroorganisation / interne Bearbeitung',
    detail, contactType: 'Aktenvermerk / intern', date: today, year: today.slice(-4),
    freeDetail: [(task ? 'Aufgabe: ' : 'Frist: ') + title, due && 'Fällig am ' + due + '.',
      !task && item.institution && 'Gegenüber: ' + item.institution + '.', task ? item.description : item.note].filter(Boolean).join(' – '),
    source: 'auto:' + sourceModule,
    _autoDoku: { key, sourceModule, sourceId, action, isPlanning: planning, createdAt: now, updatedAt: now } };
  if (task && item.source_ref) {
    try { const contact = JSON.parse(item.source_ref)?.contactLink; if (contact) data.contactLink = contact; } catch (_) { /* Kein Kontakt */ }
  }
  const id = randomUUID(), json = JSON.stringify(data);
  db.prepare('INSERT INTO case_doku_entries (id,case_id,data_json,updated_by) VALUES (?,?,?,?)').run(id, ctx.caseId, json, ctx.actor);
  ctx.entries.push({ action: 'create', entry: { id, data } });
}

function updateDocument(ctx, auth, row, saved) {
  if (row.source_type !== 'document') return;
  const file = db.prepare("SELECT id,area,visibility,case_id,resubmit_at,resubmit_note FROM live_doc_files WHERE id=? AND deleted_at=''").get(row.source_id);
  if (!file || !auth.documents || (file.visibility === 'admin' && !auth.isAdmin) ||
      !require('../documents/routes').intern.scopePruefen(auth, file.area, file.case_id).ok ||
      ctx.caseId !== (file.area === 'case' ? file.case_id : '')) fail('Keine Berechtigung für das verknüpfte Dokument.', 403);
  if (row.item_type !== 'followup' || (row.done ? !!file.resubmit_at : (file.resubmit_at !== row.due_at.slice(0, 10) ||
      file.resubmit_note !== row.description.slice(0, 500))) ||
      db.prepare("SELECT 1 FROM live_todos WHERE source_type='document' AND source_id=? AND id<>? AND done=0").get(row.source_id, row.id)) stale();
  db.prepare("UPDATE doc_files SET resubmit_at=?,resubmit_note=?,updated_at=datetime('now') WHERE id=? AND deleted_at=''")
    .run(saved.done ? '' : saved.due_at.slice(0, 10), saved.done ? '' : saved.description.slice(0, 500), row.source_id);
  ctx.document = true;
}
function task(ctx, req, publicTodo) {
  const row = todoById.get(req.params.id);
  if (!row) fail('Aufgabe nicht gefunden.', 404);
  visible(row, ctx.actor);
  const assignment = fallZuordnung(row.case_id, row.case_label);
  if (assignment.ambiguous || assignment.invalidId || (!assignment.caseId && assignment.caseLabel)) fail('Fallzuordnung ist nicht eindeutig.');
  ctx.caseId = assignment.caseId;
  const auth = writer(ctx.actor, ctx.caseId);
  if (req.body.statusVersion !== version(row, ctx.caseId) || !!row.done === req.body.done) stale();
  if (row.connection_id && row.recurrence_rule) fail('Bitte externe Serie zuerst im Kalender abgleichen.');
  const taskLink = plan.get('task',row.id);
  if (taskLink?.source_type==='deadline') fail('Frist in der Fristenverwaltung bearbeiten.');
  const unsent=outbox.supersede('task',row,ctx.actor);
  const original = row.recurrence_rule && taskLink?.occurrence || row.due_at;
  const next = req.body.done && nextTask({...row,due_at:original});
  if (next && taskLink?.occurrence) db.prepare("UPDATE calendar_plan_links SET occurrence='' WHERE kind='task' AND local_id=?").run(row.id);
  db.prepare("UPDATE todos SET due_at=?, done=?, recurrence_rule=?, updated_by=?, updated_at=datetime('now') WHERE id=?")
    .run(next ? next.dueAt : row.due_at, Number(req.body.done && !next), next ? next.rule : row.recurrence_rule, ctx.actor, row.id);
  const saved = todoById.get(row.id);
  if (taskLink?.status!=='held') {
    outbox.enqueue('task',unsent ? 'create' : 'update', saved, ctx.caseId, ctx.actor);
    ctx.pending = !!saved.connection_id;
  }
  updateDocument(ctx, auth, row, saved);
  documentAction(ctx, saved, 'task', row.id, 'created');
  if (req.body.done) documentAction(ctx, row, 'task', next ? row.id + ':' + original.slice(0, 10) : row.id, 'completed');
  return { todo: publicTodo(saved) };
}

const categories = {
  widerspruch: 'Widerspruch / Rechtsmittel', antrag: 'Antrag / Klage', anfangsbericht: 'Anfangs-/Erstbericht',
  vermoegensverzeichnis: 'Vermögensverzeichnis', jahresbericht: 'Jahresbericht', rechnungslegung: 'Rechnungslegung',
  verguetung: 'Vergütung / Abrechnung', ueberpruefung: 'Überprüfung / Verlängerung', genehmigung: 'Betreuungsgerichtliche Genehmigung',
  behoerde: 'Behörde / Sozialleistung', gesundheit: 'Gesundheit / Reha / Pflege', steuer: 'Steuer / Finanzamt',
  wiedervorlage: 'Wiedervorlage / interne Prüfung', sonstige: 'Sonstige Frist'
};
const intervals = { weekly: 'wöchentlich', biweekly: '14-tägig', monthly: 'monatlich', quarterly: 'vierteljährlich', halfyear: 'halbjährlich', yearly: 'jährlich' };
function linkedData(fr, kind) {
  const cat = Object.hasOwn(categories, fr.category) ? categories[fr.category] : fr.category || categories.sonstige;
  const reminder = kind === 'task' && Number(fr.remindDays) > 0;
  if (reminder && !Number.isSafeInteger(Number(fr.remindDays))) fail('Ungültiger Erinnerungsvorlauf.');
  const desc = [fr.formName && 'Formular/Verfahren: ' + fr.formName, fr.institution && 'Institution/Gegenüber: ' + fr.institution,
    'Kategorie: ' + cat, fr.interval && 'Wiederholung: ' + intervals[fr.interval], fr.note];
  if (reminder) desc.push('(Erinnerung vor Fristablauf: ' + fr.remindDays + ' Tage vor dem ' + fr.dueDate.split('-').reverse().join('.') + ')');
  return { title: (reminder ? 'Erinnerung vor Fristablauf: ' : 'Frist: ') + (fr.title || cat),
    description: desc.filter(Boolean).join('\n'), reminder, dueAt: reminder ? shift(fr.dueDate, -Number(fr.remindDays)) : fr.dueDate };
}
function removeLink(ctx, fr, kind, key) {
  const event = kind === 'event', id = fr[key];
  if (!id) return;
  if (ctx.fristen.some(other => other !== fr && other?.[key] === id)) fail('Verknüpfung wird mehrfach verwendet.');
  const row = (event ? eventById : todoById).get(id);
  if (!row) fail('Fristverknüpfung fehlt. Bitte zuerst die Frist prüfen und speichern.');
  visible(row, ctx.actor);
  const expected = linkedData(fr, kind);
  const wrong = event
    ? row.start_at.slice(0, 16) !== fr.dueDate + 'T09:00' || row.end_at.slice(0, 16) !== fr.dueDate + 'T09:30' || row.location || row.online_url || row.all_day || row.reminder_at
    : row.due_at.slice(0, 10) !== expected.dueAt || (expected.reminder ? row.item_type !== 'followup' || row.source_type !== 'frist' || row.source_id !== fr.id
      : row.item_type !== 'deadline' || (row.source_type && (row.source_type !== 'frist' || row.source_id !== fr.id)));
  const attachments = event ? 'calendar_event_attachments WHERE event_id=?' : 'todo_attachments WHERE todo_id=?';
  if (wrong || row.recurrence_rule || row.title !== expected.title || row.description !== expected.description ||
      fallZuordnung(row.case_id, row.case_label).caseId !== ctx.caseId || db.prepare('SELECT 1 FROM ' + attachments).get(id)) {
    fail('Abweichender Termin, abweichende Aufgabe oder vorhandene Anlage. Bitte die Verknüpfung prüfen.');
  }
  outbox.enqueue(kind, 'delete', row, ctx.caseId, ctx.actor);
  ctx.pending ||= !!row.connection_id;
  ctx.targets[kind] = row.connection_id ? { connectionId: row.connection_id, calendarRef: row.calendar_ref } : null;
  db.prepare('DELETE FROM ' + (event ? 'calendar_events' : 'todos') + ' WHERE id=?').run(id);
  ctx.links[kind].removed = id;
  ctx.areas.add(event ? 'calendar' : 'todos');
  fr[key] = '';
}
function makeLink(ctx, fr, kind, key) {
  const event = kind === 'event', item = linkedData(fr, kind);
  const wanted = ctx.targets[kind];
  const target = wanted?.connectionId
    ? preferences.targets(ctx.actor, kind).find(t => t.connectionId === wanted.connectionId && t.calendarRef === wanted.calendarRef)
    : preferences.resolve(ctx.actor, kind).target;
  if (wanted?.connectionId && !target) fail('Ausgewählte Kalenderverbindung ist nicht verfügbar.');
  const conn = target?.connection, id = randomUUID();
  const common = [id, item.title, item.description, ctx.caseId, ctx.label, ctx.actor, conn?.provider || 'local', conn?.id || null,
    conn && !event && sync.caseProjectRef(conn, ctx.caseId) || target?.calendarRef || '', conn?.owner_user_id ?? null, conn?.visibility || 'public'];
  if (event) {
    db.prepare("INSERT INTO calendar_events (id,title,description,case_id,case_label,updated_by,source,connection_id,calendar_ref,owner_user_id,visibility,color,start_at,end_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'red',?,?)")
      .run(...common, fr.dueDate + 'T09:00', fr.dueDate + 'T09:30');
  } else {
    db.prepare("INSERT INTO todos (id,title,description,case_id,case_label,updated_by,source,connection_id,calendar_ref,owner_user_id,visibility,due_at,priority,item_type,source_type,source_id,source_module,source_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(...common, item.dueAt, fr.priority || 'normal', item.reminder ? 'followup' : 'deadline', 'frist', fr.id, 'deadlines', 'frist:' + fr.id);
  }
  const saved = (event ? eventById : todoById).get(id);
  outbox.enqueue(kind, 'create', saved, ctx.caseId, ctx.actor);
  ctx.links[kind].saved = event ? require('./routes').publicEvent(saved) : require('./todo-routes').publicTodo(saved);
  ctx.pending ||= !!conn;
  ctx.areas.add(event ? 'calendar' : 'todos');
  fr[key] = id;
}
function deadline(ctx, req) {
  ctx.caseId = req.params.id;
  writer(ctx.actor, ctx.caseId);
  const row = db.prepare("SELECT label,json_extract(stammdaten_json,'$.fristen') AS items FROM live_cases WHERE id=?").get(ctx.caseId);
  ctx.label = row.label;
  const list = ctx.fristen = JSON.parse(row.items || '[]');
  if (!Array.isArray(list)) fail('Ungültiger Fristenbestand.');
  const matches = list.filter(f => f?.id === req.params.deadlineId);
  if (!matches.length) fail('Frist nicht gefunden.', 404);
  const fr = matches[0], done = req.body.done;
  if (matches.length !== 1 || !isDeepStrictEqual(req.body.expected, fr) || (fr.status === 'erledigt') === done) stale();
  if (fr.calendarPlan===1) return saveDeadline(ctx,{...req,params:{caseId:ctx.caseId,id:fr.id},body:{expected:fr,deadline:{...fr,status:done?'erledigt':'offen'}},method:'PUT',get:req.get.bind(req)});
  if (fr.source === 'schuldenregulierung' || fr.sourceType === 'retained-deadline') fail('Status bitte im Ursprungsmodul ändern.');
  if (fr.pendingCompletion || fr.linkSyncError) fail('Bitte zunächst den ausstehenden Fristabgleich abschließen.');
  if (!['calendar', 'todo', 'both', 'none'].includes(fr.routing || 'both')) fail('Unbekanntes Speicherziel der Frist.');
  if (fr.dueDate) day(fr.dueDate);
  ctx.targets = { task: req.body.task, event: req.body.event };
  ctx.links = { event: {}, task: {} };
  const links = [['event', 'calEventId', 'calendar'], ['task', 'todoId', 'todo']];
  let open;
  if (done) {
    for (const [kind, key] of links) removeLink(ctx, fr, kind, key);
    fr.status = 'erledigt';
    documentAction(ctx, fr, 'deadline', fr.id, 'completed');
    if (fr.interval) {
      const dueDate = nextDeadline(fr), existing = list.filter(f => f?.previousId === fr.id);
      if (existing.length > 1 || (existing.length && existing[0].dueDate !== dueDate)) fail('Abweichende Folgefrist. Bitte die Serie prüfen.');
      if (!existing.length) {
        open = { ...fr, id: randomUUID(), previousId: fr.id, status: 'offen', dueDate,
          derivedDueDate: fr.derivedKey ? dueDate : '', baseDate: fr.baseDate ? advance(fr.baseDate, fr.interval) : '',
          calEventId: '', todoId: '', pendingCompletion: false, linkSyncError: '' };
        list.push(open);
        documentAction(ctx, open, 'deadline', open.id, 'created');
      }
    }
  } else {
    if (fr.calEventId || fr.todoId) fail('Unerwartete Verknüpfung der erledigten Frist.');
    fr.status = 'offen';
    open = fr;
  }
  if (open?.dueDate) {
    for (const [kind, key, route] of links) {
      if ((open.routing || 'both') === 'both' || open.routing === route) makeLink(ctx, open, kind, key);
    }
  }
  db.prepare("UPDATE cases SET stammdaten_json=json_set(stammdaten_json,'$.fristen',json(?)),stammdaten_updated_by=?,stammdaten_updated_at=datetime('now') WHERE id=?")
    .run(JSON.stringify(list), ctx.actor, ctx.caseId);
  return { fristen: list, links: ctx.links };
}

function operation(ctx,req,publicTodo,direct) {
  return publicTodo ? task(ctx, req, publicTodo) : direct ? saveDeadline(ctx,req) : deadline(ctx, req);
}
// Für neue Fristen ohne internen Kalender zunächst dieselben fachlichen
// Prüfungen innerhalb einer vollständig zurückgerollten Transaktion ausführen.
// Über das Netz warten wir ohne offene SQLite-Schreibtransaktion. Nach der
// Antwort werden Rechte, exakter Vergleichsstand und Ziel erneut geprüft.
async function mandatoryEvent(req,ctx,direct) {
  const probe={actor:ctx.actor,entries:[],pending:false,areas:new Set(),probe:true};
  const rollback=new Error('Nur Prüfung');
  try {
    db.transaction(()=>{
      operation(probe,req,null,direct);
      throw rollback;
    }).immediate();
  } catch (error) { if (error!==rollback) throw error; }
  if (!probe.proposed) return;
  const {target,row,fr}=probe.proposed;
  const data=plan.external('event',row,ctx.actor,{source_type:'deadline'});
  ctx.mandatory=await plan.requiredCreate('event',ctx.actor,probe.caseId,target,data,['frist',probe.id,fr.occurrenceDate]);
}
function handler(publicTodo,direct = false) {
  return async (req, res) => {
    if (req.session.mode !== 'online') return res.status(403).json({ error: 'Online-Modus erforderlich.' });
    if (!direct && typeof req.body?.done !== 'boolean') return res.status(400).json({ error: 'Zielstatus fehlt.' });
    const ctx = { actor: req.session.userId, entries: [], pending: false, areas: new Set() };
    let data;
    try {
      if (!publicTodo && req.method!=='DELETE' && (direct || req.body.expected?.calendarPlan===1) && !preferences.get(ctx.actor).localCalendar) {
        ctx.requiresTarget=true;
        await mandatoryEvent(req,ctx,direct);
      }
      data = db.transaction(() => {
        const result=operation(ctx,req,publicTodo,direct);
        if (ctx.mandatory && !ctx.committed) fail('Frist geändert, externe Anlage prüfen.');
        return result;
      }).immediate();
    } catch (e) {
      // Erst nach Rollback der gesamten Statusänderung darf ein einzelner
      // unbestätigter Auftrag ausdrücklich zur Wiederholung freigegeben werden.
      if (e.job && e.job.actor === ctx.actor && e.job.case_id === ctx.caseId) {
        const job = e.job;
        if (req.body.retryMissing === job.binding) {
          outbox.retryMissing(job.kind,job.local_id,ctx.actor);
          return res.status(409).json({ error: 'Abgleich erneut gestartet. Status unverändert. Bitte anschließend aktualisieren.' });
        }
        return res.status(409).json({ error: e.message, retryMissing: job.binding, kind: job.kind });
      }
      return res.status(e.status || 500).json({ error: e.status ? e.message : 'Änderung zurückgenommen. Bitte den Bestand prüfen.' });
    }
    if (ctx.pending) outbox.schedule();
    const exclude = req.get('X-Window-Id') || null;
    if (publicTodo) ctx.areas.add('todos');
    if (ctx.document) office.emit('documents', { method: 'PUT' }, exclude);
    for (const area of ctx.areas) office.emit(area, { method: 'PATCH' }, exclude);
    try {
      const { broadcastCase } = require('../cases/routes');
      const send = msg => broadcastCase(ctx.caseId, { ...msg, updatedBy: req.session.displayName }, req);
      if (ctx.fristen) send({ type: 'patch', scope: 'stammdaten', patches: [{ path: 'fristen', value: ctx.fristen }] });
      for (const note of ctx.entries) send({ type: 'doku-entry', ...note });
      if (direct || publicTodo && ctx.entries.length) require('../documents/materializations').current()?.markCaseDirty(ctx.caseId);
    } catch (_) { /* Die lokale Bestätigung bleibt auch bei getrenntem Fenster gültig. */ }
    res.json({ ...data, caseId: ctx.caseId, entries: ctx.entries.map(e => e.entry), syncPending: ctx.pending });
  };
}
module.exports = { handler, version, readDeadline, documentAction, updateDocument };


function deadlineData(caseId) {
  const row = db.prepare("SELECT label,owner_user_id,json_extract(stammdaten_json,'$.fristen') AS items FROM live_cases WHERE id=? AND archived=0").get(caseId);
  if (!row) fail('Fall nicht verfügbar.',404);
  const list = JSON.parse(row.items || '[]');
  if (!Array.isArray(list)) fail('Fristenbestand unklar.');
  return {...row,list};
}
function readDeadline(caseId,id,actor) {
  plan.member(actor,caseId,false);
  const {list} = deadlineData(caseId);
  const matches = list.filter(f=>f?.id===id);
  if (matches.length!==1) fail('Frist nicht eindeutig verfügbar.',404);
  const deadline = matches[0], row = deadline.calEventId && eventById.get(deadline.calEventId);
  if (row && (row.case_id!==caseId || row.visibility==='private' && Number(row.owner_user_id)!==Number(actor))) fail('Ziel nicht freigegeben.',403);
  return {deadline,connectionId:row?.connection_id || '',calendarRef:row?.calendar_ref || '',syncStatus:plan.get('event',deadline.calEventId || '')?.status || 'local'};
}
function normalizeDeadline(ctx,raw,prior,owner) {
  if (!raw || typeof raw!=='object' || raw.id!==ctx.id ||
      raw.sourceType==='retained-deadline' || !['offen','erledigt'].includes(raw.status || 'offen')) fail('Ungültige Frist.',400);
  const fr = {...prior};
  for (const key of ['title','category','formName','institution','baseDate','dueDate','dueTime','interval','priority','note','source','srcRef',
    'derivedKey','derivedDueDate','sourceModule','sourceId','sourceType','sourceRef','linkedActionKind','followupKind','status']) {
    if (!Object.hasOwn(raw,key)) continue;
    if (typeof raw[key] !== 'string' || raw[key].length>30000) fail('Feld der Frist ungültig.',400);
    fr[key]=raw[key];
  }
  if (!fr.title?.trim() && !fr.formName?.trim() && !fr.category) fail('Fristbezeichnung fehlt.',400);
  if (fr.dueDate) day(fr.dueDate);
  else { fr.dueDate=''; fr.dueTime=''; }
  if (fr.baseDate) day(fr.baseDate);
  if (fr.dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(fr.dueTime)) fail('Ungültige Uhrzeit.',400);
  if (fr.interval && !Object.hasOwn(intervals,fr.interval)) fail('Ungültige Fristserie.',400);
  Object.assign(fr,require('./reminder-model').normalizeFields({...prior,...raw}),{
    id:ctx.id,calendarPlan:1,status:fr.status || 'offen',routing:'calendar',todoId:prior?.todoId || '',calEventId:prior?.calEventId || '',
    pendingCompletion:false,linkSyncError:'',occurrenceDate:prior?.occurrenceDate || fr.dueDate
  });
  if (!owner && !fr.responsibleUserId) fr.responsibleUserId=ctx.actor;
  require('./reminder-service').validateResponsible(fr,ctx.caseId);
  return fr;
}
function existingEvent(ctx,prior) {
  if (!prior?.calEventId) return null;
  const row=eventById.get(prior.calEventId), link=plan.get('event',prior.calEventId);
  if (!row || row.case_id!==ctx.caseId || link?.case_id!==ctx.caseId || link.source_type!=='deadline' ||
      link.source_id!==prior.id || !link.managed || row.recurrence_rule || row.location || row.online_url ||
      db.prepare('SELECT 1 FROM calendar_event_attachments WHERE event_id=?').get(prior.calEventId)) fail('Verknüpfung der Frist bitte prüfen.');
  visible(row,ctx.actor);
  return row;
}
function plannedEvent(ctx,fr,existing,target) {
  const item=linkedData(fr,'event'), allDay=!fr.dueTime;
  const startAt=fr.dueDate+'T'+(fr.dueTime || '00:00')+':00';
  // Ein Zeitpunkt ohne Dauer ist kein reservierter Bearbeitungsblock.
  const endAt=allDay ? shift(fr.dueDate,1)+'T00:00:00' : startAt;
  const c=target?.connection;
  if (c && !require('./privacy').capabilities(c,'event').free) fail('Dieses Ziel kann die Frist nicht als frei darstellen.');
  if (existing && existing.title===item.title && existing.description===item.description &&
      existing.start_at===startAt && existing.end_at===endAt && existing.all_day===Number(allDay) &&
      (existing.connection_id || !c)) return;
  const id=existing?.id || ctx.mandatory?.id || randomUUID();
  if (!existing && (ctx.requiresTarget || ctx.probe) && !c) fail('Kein verfügbares Speicherziel. Entwurf erhalten.');
  if (ctx.mandatory && (!c || existing || ctx.mandatory.identity!==require('./privacy').identity(c) ||
      ctx.mandatory.data.calendarRef!==target.calendarRef)) fail('Ziel geändert, externe Anlage prüfen.');
  if (!existing && !ctx.probe && !ctx.mandatory && ctx.requiresTarget) fail('Erneute Zielprüfung erforderlich.');
  if (existing) outbox.supersede('event',existing,ctx.actor);
  outbox.check('event',id);
  if (existing) {
    db.prepare("UPDATE calendar_events SET title=?,description=?,start_at=?,end_at=?,all_day=?,updated_by=?,updated_at=datetime('now') WHERE id=?")
      .run(item.title,item.description,startAt,endAt,Number(allDay),ctx.actor,id);
    if (!existing.connection_id && c) {
      db.prepare('UPDATE calendar_events SET source=?,connection_id=?,calendar_ref=?,owner_user_id=?,visibility=? WHERE id=?')
        .run(c.provider,c.id,target.calendarRef,c.owner_user_id,c.visibility,id);
      db.prepare("UPDATE calendar_plan_links SET connection_id=?,calendar_ref=?,identity=? WHERE kind='event' AND local_id=?")
        .run(c.id,target.calendarRef,require('./privacy').identity(c),id);
    }
  } else {
    db.prepare("INSERT INTO calendar_events (id,title,description,case_id,case_label,updated_by,source,connection_id,calendar_ref,owner_user_id,visibility,color,start_at,end_at,all_day) VALUES (?,?,?,?,?,?,?,?,?,?,?,'red',?,?,?)")
      .run(id,item.title,item.description,ctx.caseId,ctx.label,ctx.actor,c?.provider || 'local',c?.id || null,target?.calendarRef || '',
        c?.owner_user_id ?? null,c?.visibility || 'public',startAt,endAt,Number(allDay));
  }
  if (ctx.mandatory) {
    const {pushed,data}=ctx.mandatory;
    plan.releaseReservation('event',id);
    const current=plan.external('event',eventById.get(id),ctx.actor,{source_type:'deadline'});
    if (!isDeepStrictEqual(data,current)) fail('Geänderte Freigabe. Externe Anlage prüfen.');
    db.prepare('UPDATE calendar_events SET external_uid=?,external_href=?,external_etag=? WHERE id=?')
      .run(pushed.uid,pushed.href || '',pushed.etag || '',id);
    ctx.committed=true;
  }
  const row=eventById.get(id);
  if (!existing && ctx.probe) ctx.proposed={target,row,fr};
  if (!existing) plan.create('event',row,ctx.actor,{},{
    sourceType:'deadline',sourceId:fr.id,occurrence:fr.occurrenceDate,
    confirmed:ctx.mandatory?.data,status:ctx.localOnly ? 'local' : ctx.mandatory ? 'synced' : c ? 'pending' : 'missing-target',
    reason:c || ctx.localOnly ? '' : 'Intern gespeichert · Arbeitskalender auswählen.'
  });
  if (!ctx.localOnly && !ctx.mandatory && !ctx.probe && plan.get('event',id)?.status!=='held') {
    if (row.connection_id) outbox.enqueue('event',existing?.external_uid?'update':'create',row,ctx.caseId,ctx.actor);
    ctx.pending=true;
  }
  fr.calEventId=id;
  ctx.areas.add('calendar');
  ctx.links.event.saved=require('./routes').publicEvent(row);
}
function removePlannedEvent(ctx,fr,row) {
  if (!row) return;
  const unsent=outbox.supersede('event',row,ctx.actor);
  outbox.check('event',row.id);
  if (row.connection_id && !unsent && plan.get('event',row.id)?.status!=='held') {
    outbox.enqueue('event','delete',row,ctx.caseId,ctx.actor);
    ctx.pending=true;
  } else db.prepare("UPDATE calendar_plan_links SET status='removed' WHERE kind='event' AND local_id=?").run(row.id);
  db.prepare('DELETE FROM calendar_events WHERE id=?').run(row.id);
  fr.calEventId='';
  ctx.areas.add('calendar');
  ctx.links.event.removed=row.id;
}
function selectDeadlineTarget(ctx,prior,existing,body) {
  const previous = prior && db.prepare("SELECT * FROM calendar_plan_links WHERE kind='event' AND case_id=? AND source_type='deadline' AND source_id=? ORDER BY rowid DESC LIMIT 1").get(ctx.caseId,prior.id);
  if (previous?.connection_id) {
    if (body.connectionId && (body.connectionId!==previous.connection_id || body.calendarRef!==previous.calendar_ref)) fail('Bestehendes Ziel darf nicht stillschweigend wechseln.');
    let target = preferences.targets(ctx.actor,'event').find(t=>t.connectionId===previous.connection_id && t.calendarRef===previous.calendar_ref);
    if (!target && previous.connection_id && preferences.get(ctx.actor).localCalendar) {
      const connection=db.prepare("SELECT * FROM calendar_connections WHERE id=? AND enabled=0 AND (visibility<>'private' OR owner_user_id=?)").get(previous.connection_id,ctx.actor);
      if (connection && require('./privacy').identity(connection)===previous.identity &&
          sync.listSelectedCalendars(previous.connection_id,'event').some(r=>r.remote_id===previous.calendar_ref)) {
        target={connection,connectionId:connection.id,calendarRef:previous.calendar_ref};
      }
    }
    if (!target && !existing) fail('Gespeichertes Arbeitsziel nicht verfügbar.');
    return target;
  }
  if (previous && !body.connectionId && previous.status!=='missing-target') return null;
  return preferences.resolve(ctx.actor,'event',body.connectionId,body.calendarRef).target;
}
function saveDeadline(ctx,req) {
  const {caseId,id}=req.params;
  if (!caseId || !id || id.length>160 || !req.body || !Object.hasOwn(req.body,'expected')) fail('Fall, Frist und Vergleichsstand erforderlich.',400);
  writer(ctx.actor,caseId);
  if (require('../cases/routes').canEditDeadline?.(caseId,ctx.actor,req.get('X-Window-Id'))===false) fail('Fall wird bereits bearbeitet.');
  const {list,label,owner_user_id:owner}=deadlineData(caseId);
  Object.assign(ctx,{caseId,id,label,fristen:list,links:{event:{},task:{}}});
  const candidates=list.filter(f=>f?.id===id),prior=candidates[0] || null;
  if (candidates.length>1 || !isDeepStrictEqual(prior,req.body.expected)) stale();
  if (prior && prior.calendarPlan!==1) fail('Bestehende Frist zuerst in der Bestandsprüfung vorlegen.');
  const source=req.method==='DELETE'?prior:req.body.deadline;
  if (prior?.source==='schuldenregulierung' || source?.source==='schuldenregulierung') {
    if (req.body.linked!==true || source?.source!=='schuldenregulierung' || !/^schuld:[\w.:-]{1,160}$/.test(source?.srcRef) ||
        prior && (prior.source!==source.source || prior.srcRef!==source.srcRef) ||
        list.some(f=>f?.id!==id && f?.source===source.source && f.srcRef===source.srcRef)) fail('Frist bitte im Ursprungsmodul bearbeiten.');
  }
  if (prior?.sourceType==='retained-deadline') fail('Frist bitte im Ursprungsmodul bearbeiten.');
  if (prior?.todoId && (req.method==='DELETE' || source?.status && source.status!==prior.status ||
      Object.hasOwn(source || {},'dueDate') && source.dueDate!==prior.dueDate)) {
    const row=todoById.get(prior.todoId), taskLink=plan.get('task',prior.todoId);
    if (!row || row.case_id!==caseId || row.source!=='local' || row.connection_id || row.external_uid || row.external_href ||
        row.recurrence_rule || row.source_type!=='frist' || row.source_id!==prior.id ||
        taskLink?.status!=='local' || !taskLink.managed || taskLink.source_type!=='deadline' ||
        taskLink.case_id!==caseId || taskLink.source_id!==prior.id ||
        list.some(f=>f?.id!==prior.id && f?.todoId===prior.todoId)) fail('Verknüpfte Bestandsaufgabe zuerst prüfen.');
    visible(row,ctx.actor);
    outbox.check('task',row.id);
    // Die explizit abgetrennte Außenkopie bleibt abgetrennt. Interne Anlagen
    // und manuelle Notizen der zugeordneten Altaufgabe überleben den Abschluss.
    const completing=req.method==='DELETE' || (source.status || prior.status)==='erledigt';
    const dueAt=completing ? row.due_at : source.dueDate===''?'':linkedData({...prior,...source},'task').dueAt;
    db.prepare("UPDATE todos SET due_at=?,done=?,updated_by=?,updated_at=datetime('now') WHERE id=?")
      .run(dueAt,Number(completing),ctx.actor,row.id);
    ctx.links.task.saved=require('./todo-routes').publicTodo(todoById.get(row.id));
    ctx.areas.add('todos');
  }
  const current=existingEvent(ctx,prior);
  let fr = null;
  if (req.method==='DELETE') {
    if (!prior) fail('Frist nicht gefunden.',404);
    removePlannedEvent(ctx,prior,current);
    list.splice(list.indexOf(prior),1);
  } else {
    fr=normalizeDeadline(ctx,req.body.deadline,prior,owner);
    if (prior) list[list.indexOf(prior)]=fr; else list.push(fr);
    if (!prior) documentAction(ctx,fr,'deadline',fr.id,'created');
    if (fr.status==='offen') {
      if (fr.dueDate) {
        const target=selectDeadlineTarget(ctx,prior,current,req.body);
        plannedEvent(ctx,fr,current,target);
      } else removePlannedEvent(ctx,fr,current);
    } else if (prior?.status!=='erledigt') {
      const target=fr.interval && fr.dueDate ? selectDeadlineTarget(ctx,prior,current,req.body) : null;
      if (fr.interval && fr.dueDate && current?.connection_id && !target) fail('Ziel der Folgefrist nicht mehr aktiv.');
      removePlannedEvent(ctx,fr,current);
      documentAction(ctx,fr,'deadline',fr.id,'completed');
      if (fr.interval && fr.dueDate) {
        const children=list.filter(f=>f?.previousId===fr.id);
        const dueDate=nextDeadline({...fr,dueDate:fr.occurrenceDate});
        if (children.length>1) fail('Mehrdeutige Folgefrist.');
        if (!children.length) {
          const next={...fr,id:randomUUID(),previousId:fr.id,status:'offen',calEventId:'',todoId:'',dueDate,occurrenceDate:dueDate,
            baseDate:fr.baseDate ? advance(fr.baseDate,fr.interval) : '',derivedDueDate:fr.derivedKey?dueDate:''};
          list.push(next);
          plannedEvent(ctx,next,null,target);
          documentAction(ctx,next,'deadline',next.id,'created');
        }
      }
    }
  }
  db.prepare("UPDATE cases SET stammdaten_json=json_set(stammdaten_json,'$.fristen',json(?)),stammdaten_updated_by=?,stammdaten_updated_at=datetime('now') WHERE id=?")
    .run(JSON.stringify(list),ctx.actor,caseId);
  const link=fr?.calEventId && plan.get('event',fr.calEventId);
  return {deadline:fr,fristen:list,links:ctx.links,syncStatus:link?.status || 'local'};
}

// Der Aufrufer speichert den Bezug zum privaten eBO in derselben Transaktion.
// Keine automatische Weitergabe an ein später gewähltes Standardkonto.
function saveLocalDeadline(actor,caseId,deadline,windowId) {
  if (!db.inTransaction || deadline?.sourceModule!=='ebo' || !deadline.dueDate ||
      deadline.status!=='offen' || deadline.interval) fail('Ungültige lokale Frist.');
  preferences.assertLocalAllowed(actor,'event');
  const ctx={actor,entries:[],pending:false,areas:new Set(),localOnly:true};
  const result=saveDeadline(ctx,{
    params:{caseId,id:deadline.id},body:{deadline,expected:null,connectionId:'local'},
    method:'PUT',get:key=>key==='X-Window-Id' ? windowId : undefined
  });
  if (result.syncStatus!=='local' || !result.deadline.calEventId ||
      eventById.get(result.deadline.calEventId)?.connection_id) fail('Ungültiges Kalenderziel.');
  return {...result,entries:ctx.entries};
}
module.exports.saveLocalDeadline=saveLocalDeadline;

// Nur eine bereits gespeicherte Zuordnung darf nach einer späteren Wahl des
// Arbeitskalenders nachgeliefert werden. Nie Fallbezeichnungen als Schlüssel nutzen.
const pendingTargets=db.prepare("SELECT * FROM calendar_plan_links WHERE kind='event' AND status='missing-target' AND source_type='deadline' AND managed=1 AND connection_id=''");
function resumeDeadlines(userId) {
  let changed=0;
  for (const link of pendingTargets.all()) {
    if (userId && link.actor!==userId) continue;
    try {
      db.transaction(()=>{
        plan.member(link.actor,link.case_id);
        const destination=preferences.resolve(link.actor,'event');
        if (!destination.target || !destination.target.connection.enabled) return;
        const {list,label}=deadlineData(link.case_id);
        const found=list.filter(x=>x?.id===link.source_id);
        const fr=found[0], ctx={caseId:link.case_id,label,actor:link.actor,areas:new Set(),links:{event:{}}};
        if (found.length!==1 || fr.status!=='offen' || fr.calendarPlan!==1 || fr.calEventId!==link.local_id ||
            !fr.dueDate || link.occurrence!==(fr.occurrenceDate || fr.dueDate)) return;
        const row=existingEvent(ctx,fr);
        if (!row || row.connection_id || row.external_uid || row.start_at.slice(0,10)!==fr.dueDate) return;
        plannedEvent(ctx,fr,row,destination.target);
        changed++;
      }).immediate();
    } catch (_) { /* Nicht zuordenbare Einträge bleiben einzeln zur Prüfung stehen. */ }
  }
  if (changed) outbox.schedule();
  return changed;
}
module.exports.resumeDeadlines=resumeDeadlines;
