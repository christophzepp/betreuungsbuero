'use strict';

const {createHash} = require('node:crypto');
const db = require('../../database');
const plan = require('../../modules/calendar/plan-links');
const overview = require('../../modules/calendar/overview-status');
const outbox = require('../../modules/calendar/status-sync');
const {fallZuordnung, darfZuordnungBearbeiten} = require('../../modules/cases/case-visibility');
const preferences = require('../../modules/calendar/source-preferences').create(db);
const {emit} = require('../../modules/office/events');
const account = db.prepare("SELECT created_at,username FROM live_users WHERE id=? AND active=1 AND allow_online=1");
const visibleConnection = db.prepare("SELECT 1 FROM calendar_connections WHERE enabled=1 AND visibility='public' AND id=?");
const readTask = db.prepare("SELECT * FROM live_todos WHERE id=? AND visibility='public'");
const updateTask = db.prepare(`UPDATE todos SET title=@title, description=@description,
  due_at=@dueAt, done=@done, priority=@priority, updated_at=datetime('now'), updated_by=@userId WHERE id=@id`);

// Nur Linkkennungen zwischen Pluginläufen speichern. Ein anderer Zugang
// desselben Geräts darf nicht die Zuordnungen eines fremden Büros fortsetzen.
function subject(user) {
  const row = account.get(user.id);
  if (!row) return null;
  return createHash('sha256').update(JSON.stringify([user.id, row.created_at, row.username])).digest('hex');
}

function projection(row, user, localTasks, rights = new Map()) {
  if (!row || row.visibility !== 'public' || !row.connection_id && !localTasks ||
      row.connection_id && !visibleConnection.get(row.connection_id)) return null;
  const assignment = fallZuordnung(row.case_id, row.case_label);
  if (assignment.ambiguous || assignment.invalidId || !assignment.caseId && assignment.caseLabel) return null;
  // Das Verzeichnis lebt nur für einen synchronen Abruf. Danach werden
  // Änderungen an Leserecht, Fallzuständigkeit und Freigabe neu ausgewertet.
  if (!rights.has(assignment.caseId)) {
    try {
      const actor = plan.member(user.id, assignment.caseId, false);
      rights.set(assignment.caseId,{write:(user.isAdmin || user.perms.editCases) && darfZuordnungBearbeiten(actor, assignment)});
    } catch (error) {
      if (![403,409].includes(error.status)) throw error;
      rights.set(assignment.caseId,null);
    }
  }
  const permission = rights.get(assignment.caseId);
  if (!permission) return null;
  const link = plan.get('task', row.id);
  const isDeadline = row.item_type === 'deadline' || row.source_type === 'frist' || link?.source_type === 'deadline';
  const followup = row.item_type === 'followup' || row.source_type === 'document';
  const writable = !isDeadline && !followup && !row.recurrence_rule && !['review','held','uncertain'].includes(link?.status)
    && permission.write;
  // Ein Aufgaben-Token ist keine Namensfreigabe. Fallbezogene Freitexte,
  // private Notizen und Dokumentdaten verlassen die Anwendung nicht.
  const neutral = user.scope === 'tasks' && !!(assignment.caseId || isDeadline || followup);
  const title = followup ? 'Wiedervorlage' : isDeadline ? 'Frist' : 'Aufgabe';
  const data = {
    id: row.id, title: neutral ? title : row.title,
    description: user.scope === 'tasks' ? '' : row.description,
    dueAt: row.due_at, done: !!row.done, priority: row.priority, itemType: row.item_type || 'task',
    caseLabel: user.scope === 'tasks' ? '' : row.case_label || '',
    readOnly: !writable, statusOnly: neutral || !!row.connection_id, updatedAt: row.updated_at,
    statusVersion: overview.version(row, assignment.caseId)
  };
  return data;
}

function allowedLocal(user) {
  return user.scope !== 'tasks' || preferences.get(user.id).localTasks;
}

function list(rows, user) {
  const allowLocal = allowedLocal(user), rights = new Map();
  return {todos: rows.map(row => projection(row, user, allowLocal, rights)).filter(Boolean),
    scope: user.scope, subject: subject(user), serverTime: new Date().toISOString()};
}

function update(req, res) {
  const user = req.extUser, body = req.body || {};
  const row = readTask.get(req.params.id), current = projection(row, user, allowedLocal(user));
  if (!current) return res.status(404).json({error:'Aufgabe nicht gefunden.'});
  if (current.readOnly) return res.status(403).json({error:'Diese Aufgabe ist schreibgeschützt.'});
  const restricted = user.scope === 'tasks';
  if ((restricted || body.statusVersion != null) && body.statusVersion !== current.statusVersion) {
    return res.status(409).json({error:'Die Aufgabe hat sich geändert. Bitte neu abgleichen.'});
  }
  if (restricted && (Object.keys(body).some(k => !['statusVersion','done','dueAt','title'].includes(k))
      || body.done != null && body.done !== true
      || current.statusOnly && (body.title != null || body.dueAt != null))) {
    return res.status(403).json({error:'Diese Änderung ist für den Aufgabenabgleich nicht freigegeben.'});
  }
  if (body.done != null && typeof body.done !== 'boolean' ||
      body.title != null && (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 500) ||
      body.dueAt != null && body.dueAt !== '' && (typeof body.dueAt !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(body.dueAt)
        || !Number.isFinite(Date.parse(body.dueAt)) || new Date(body.dueAt).toISOString().slice(0,10) !== body.dueAt)) {
    return res.status(400).json({error:'Ungültiger Titel, Status oder Termin.'});
  }
  if (body.done != null && !!row.done !== body.done) {
    if (['title','dueAt','priority','description'].some(k => body[k] != null)) {
      return res.status(400).json({error:'Den Status bitte einzeln ändern.'});
    }
    // Gleiche Prüfung, Falldokumentation und zuverlässige Warteschlange wie
    // „Alle Fälle“. An den eingeschränkten Client geht nur der Aufgabenstand.
    const action = {params:{id:row.id}, body:{done:body.done,statusVersion:current.statusVersion},
      method:'PATCH', session:{userId:user.id,displayName:user.displayName,mode:'online'}, get:()=>undefined};
    const reply = {status(code){res.status(code); return this;}, json(result) {
      return res.json(result.error ? {error:'Statusänderung nicht bestätigt. Bitte im Büro prüfen.'}
        : {todo:result.todo, syncPending:result.syncPending});
    }};
    return overview.handler(saved => projection(saved, user, true))(action,reply);
  }
  const next = {
    id:row.id, caseId:row.case_id || '', recurrenceRule:row.recurrence_rule || '',
    title:body.title ?? row.title, description:body.description != null ? String(body.description).slice(0,4000) : row.description,
    dueAt:body.dueAt ?? row.due_at, done:row.done,
    priority:['low','normal','high'].includes(body.priority) ? body.priority : row.priority, userId:user.id
  };
  if (next.title === row.title && next.description === row.description && next.dueAt === row.due_at && next.priority === row.priority) {
    return res.json({todo:current});
  }
  let release;
  try {
    release = outbox.lock('task', row.id);
    plan.saveUpdate('task',{statusVersion:current.statusVersion},row,next,updateTask);
    emit('todos',{method:'PUT'});
    res.json({todo:projection(readTask.get(row.id),user,true)});
  } catch (error) {
    res.status(error.status || 500).json({error:'Aktualisierung nicht bestätigt. Bitte den Abgleich prüfen.'});
  } finally { release?.(); }
}
module.exports = {list, update, projection};
