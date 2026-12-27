'use strict';

// Echte Express-Router/SQLite, nur temporäre Dateien und lokaler Loopback.
// Alle Anbieter-Funktionen werden im Test ersetzt.
const { test, after, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-status-test-'));
process.env.DB_PATH = path.join(root, 'test.sqlite3');
process.env.DOCUMENTS_DATA_ROOT = path.join(root, 'data');
process.env.ENCRYPTION_KEY = '44'.repeat(32);
const db = require('../src/database/index');
const sync = require('../src/modules/calendar/sync');
const queue = require('../src/modules/calendar/status-sync');
const runner = require('../src/modules/sync/runner');
const app = express(), cases = require('../src/modules/cases/routes');
const messages = [];
cases.setRealtime({ broadcastToCase: (caseId, message) => messages.push({ caseId, message }) });
app.use(express.json(), (req, res, next) => {
  req.session = { userId: Number(req.get('Actor') || 1), mode: 'online', canEditCases: true, canViewCases: true,
    canViewAllCases: true, canViewDocuments: true, canEditDocuments: true, displayName: 'Prüfung' };
  next();
});
app.use('/api/cases', cases);
app.use('/api/todos', require('../src/modules/calendar/todo-routes'));
app.use('/api/calendar', require('../src/modules/calendar/routes'));
app.use('/api/documents', require('../src/modules/documents/routes'));
let server, origin;
before(async () => {
  db.exec("INSERT INTO users (id,username,password_hash,allow_online) VALUES (1,'a','x',1),(2,'b','x',1)");
  db.exec("INSERT INTO cases (id,label,owner_user_id) VALUES ('a','Gleicher Name',1),('b','Gleicher Name',2),('c','Aktiv',1)");
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve);
    server.on('error', reject);
  });
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await queue.drain();
  if (server) await new Promise(done => server.close(done));
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
});
async function call(url, body, actor = 1, method = body ? 'PATCH' : 'GET') {
  const res = await fetch(origin + '/api/' + url, { method, headers: { 'Content-Type': 'application/json', Actor: String(actor) }, body: JSON.stringify(body) });
  const result = await res.json();
  return { ...result, status: res.status };
}
async function todo(id) { return (await call('todos')).todos.find(t => t.id === id); }
function writeTask(item, done = true, actor = 1) { return call('todos/' + item.id + '/status', { statusVersion: item.statusVersion, done }, actor); }
function writeDeadline(expected, done = true, extra = {}) {
  return call('cases/a/stammdaten/fristen/' + expected.id + '/status', { done, expected, ...extra });
}
function noteCount() { return db.prepare('SELECT count(*) n FROM case_doku_entries').get().n; }
function seed(list) {
  db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='a'").run(JSON.stringify({ person: { name: 'Nicht mitsenden' }, other: 'x'.repeat(120000), fristen: list }));
}
function stored() { return JSON.parse(db.prepare("SELECT stammdaten_json FROM cases WHERE id='a'").get().stammdaten_json); }
function ok(data) { assert.equal(data.status, 200, data.error); }
test('Zwei parallele Klicks schließen eine Serienaufgabe genau einmal ab. Notizen und Anlagen bleiben erhalten.', async () => {
  const rule = JSON.stringify({ freq: 'weekly', interval: 2, count: 2, until: '2028-03-14' });
  db.prepare("INSERT INTO todos(id,title,case_id,due_at,recurrence_rule) VALUES ('ser','Serie','a','2028-02-29T11:15',?)").run(rule);
  db.exec("INSERT INTO todo_attachments(id,todo_id,filename) VALUES ('att','ser','Text')");
  const note = JSON.stringify({ freeDetail: 'Manuell geändert', _autoDoku: { key: 'task:ser:created', sourceModule: 'task', sourceId: 'ser', action: 'created' } });
  db.prepare("INSERT INTO case_doku_entries(id,case_id,data_json) VALUES ('notiz','a',?)").run(note);
  const old = await todo('ser'), answers = await Promise.all([writeTask(old), writeTask(old)]);
  assert.deepEqual(answers.map(x => x.status).sort(), [200, 409]);
  const saved = answers.find(x => x.status === 200);
  assert.equal(saved.todo.dueAt, '2028-03-14T11:15:00');
  assert.equal(saved.todo.done, false);
  assert.equal(JSON.parse(saved.todo.recurrenceRule).count, 1);
  assert.equal(saved.entries.length, 1);
  assert.equal(saved.entries[0].data._autoDoku.sourceId, 'ser:2028-02-29');
  assert.equal(db.prepare("SELECT data_json FROM case_doku_entries WHERE id='notiz'").get().data_json, note);
  assert.equal(db.prepare("SELECT todo_id FROM todo_attachments WHERE id='att'").get().todo_id, 'ser');
  const end = await writeTask(saved.todo);
  ok(end); assert.equal(end.todo.done, true);
  ok(await writeTask(end.todo, false));
  assert.equal(noteCount(), 3);
  assert.ok(messages.some(x => x.caseId === 'a' && x.message.type === 'doku-entry'));
});
test('Aktuelle Rechte, private und archivierte Einträge, doppelte Bezeichnungen und veraltete Versionen', async () => {
  db.exec("INSERT INTO todos(id,title,case_id) VALUES ('guard','Aufgabe','a')");
  const old = await todo('guard'), n = noteCount();
  assert.equal((await writeTask(old, true, 2)).status, 403);
  db.exec("UPDATE users SET permissions_json='{\"online\":{\"editCases\":false}}' WHERE id=1");
  assert.equal((await writeTask(old)).status, 403);
  db.exec("UPDATE users SET permissions_json='{}' WHERE id=1;UPDATE cases SET archived=1 WHERE id='a'");
  assert.equal((await writeTask(old)).status, 409);
  db.exec("UPDATE cases SET archived=0 WHERE id='a';UPDATE todos SET title='Zwischenstand' WHERE id='guard'");
  assert.equal((await writeTask(old)).status, 409);
  db.exec("UPDATE todos SET visibility='private',owner_user_id=2 WHERE id='guard'");
  assert.equal((await writeTask(old)).status, 403);
  db.exec("UPDATE todos SET visibility='public',case_id='',case_label='Gleicher Name' WHERE id='guard'");
  assert.equal((await writeTask(old)).status, 409);
  assert.equal(noteCount(), n);
  assert.equal(db.prepare("SELECT done FROM todos WHERE id='guard'").get().done, 0);
});
test('Wiedervorlage prüft den Dokumentzustand und das Dokumentrecht und öffnet die korrekte Datei wieder', async () => {
  db.exec("INSERT INTO doc_files(id,area,case_id,name,resubmit_at,resubmit_note) VALUES ('f','case','a','Dokument','2026-10-10','Notiz')");
  db.exec("INSERT INTO todos(id,title,description,case_id,item_type,source_type,source_id,due_at) VALUES ('wv','Wiedervorlage','Notiz','a','followup','document','f','2026-10-10')");
  const original = await todo('wv');
  db.exec("UPDATE users SET permissions_json='{\"online\":{\"editDocuments\":false}}' WHERE id=1");
  assert.equal((await writeTask(original)).status, 403);
  db.exec("UPDATE users SET permissions_json='{}' WHERE id=1;UPDATE doc_files SET resubmit_at='2026-11-01' WHERE id='f'");
  assert.equal((await writeTask(original)).status, 409);
  db.exec("UPDATE doc_files SET resubmit_at='2026-10-10' WHERE id='f'");
  const closed = await writeTask(original);
  ok(closed);
  const file = db.prepare("SELECT resubmit_at,resubmit_note FROM doc_files WHERE id='f'");
  assert.deepEqual(file.get(), { resubmit_at: '', resubmit_note: '' });
  ok(await writeTask(closed.todo, false));
  assert.deepEqual(file.get(), { resubmit_at: '2026-10-10', resubmit_note: 'Notiz' });
});
test('Frist ohne Fallabruf, Jahresanker am Schalttag, Folgeerinnerung, Wiederöffnung und Konflikt einer alten Gesamtspeicherung', async () => {
  const fr = { id: 'fr', title: 'Jahresbericht', status: 'offen', interval: 'yearly', dueDate: '2027-02-28',
    derivedKey: 'jahresbericht:2024-02-29', derivedDueDate: '2027-02-28', routing: 'both', remindDays: 3 };
  const sibling = { id: 'andere', note: 'Unverändert' };
  seed([fr, sibling]);
  const closed = await writeDeadline(fr);
  ok(closed);
  assert.ok(JSON.stringify(closed).length < 5000 && !JSON.stringify(closed).includes('Nicht mitsenden'));
  assert.equal(closed.fristen[2].dueDate, '2028-02-29');
  assert.equal(closed.entries.length, 2);
  assert.deepEqual(stored().fristen[1], sibling);
  assert.equal(stored().other.length, 120000);
  assert.equal((await todo(closed.fristen[2].todoId)).dueAt, '2028-02-26');
  const event = db.prepare('SELECT * FROM calendar_events WHERE id=?').get(closed.fristen[2].calEventId);
  assert.equal(event.start_at, '2028-02-29T09:00');
  assert.equal(event.case_id, 'a');
  assert.equal((await writeDeadline(fr)).status, 409);
  assert.equal((await call('cases/a/stammdaten', { patches: [{ path: 'fristen', value: [] }], baseFristen: [fr, sibling] })).status, 409);
  const reopened = await writeDeadline(closed.fristen[0], false);
  ok(reopened);
  const again = await writeDeadline(reopened.fristen[0]);
  ok(again);
  assert.equal(again.fristen.length, 3);
  assert.equal(again.entries.length, 0);
  assert.equal(await todo(reopened.fristen[0].todoId), undefined);
  assert.ok(messages.some(x => x.caseId === 'a' && x.message.patches?.[0]?.path === 'fristen'));
});
test('Widersprüchliche Verknüpfungen, Schuldenregulierung und Anlagen verhindern auch Teiländerungen', async () => {
  const fr = { id: 'bad', status: 'erledigt', title: 'Vorgang', dueDate: '2028-01-31', routing: 'both' };
  seed([fr]);
  const opened = await writeDeadline(fr, false);
  ok(opened);
  const item = opened.fristen[0];
  db.prepare("INSERT INTO todo_attachments(id,todo_id,filename) VALUES ('link',?,'Text')").run(item.todoId);
  assert.equal((await writeDeadline(item)).status, 409);
  assert.ok(db.prepare('SELECT * FROM calendar_events WHERE id=?').get(item.calEventId));
  assert.equal(stored().fristen[0].status, 'offen');
  for (const extra of [{ source: 'schuldenregulierung' }, { todoId: 'ser' }, { calEventId: 'fehlend' }]) {
    const bad = { ...item, ...extra };
    seed([bad]);
    assert.equal((await writeDeadline(bad)).status, 409);
  }
  assert.equal((await todo('ser')).done, false);
});

function hold() {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  return { wait, release };
}
function jobs() { return db.prepare('SELECT * FROM calendar_status_sync ORDER BY seq').all(); }
test('Abgleich blockiert weder die Bestätigung noch andere Aufgaben. Ein bereits laufender Pull darf den Status nicht zurücksetzen.', { timeout: 5000 }, async t => {
  db.exec("INSERT INTO calendar_connections(id,provider,display_name,task_list_id) VALUES ('remote','google','Test','liste')");
  db.exec("INSERT INTO todos(id,title,source,connection_id,calendar_ref,external_uid,case_id) VALUES ('aus','Extern','google','remote','liste','uid','a')");
  const fetchStart = hold(), fetchEnd = hold(), pushStart = hold(), pushEnd = hold();
  const remote = { title: 'Extern', uid: 'uid', done: false, dueAt: '', description: '', priority: 'normal' };
  const old = await todo('aus');
  t.mock.method(sync, 'fetchTodos', async () => { fetchStart.release(); await fetchEnd.wait; return [remote]; });
  t.mock.method(sync, 'pushTodo', async (_conn, data) => {
    pushStart.release();
    await pushEnd.wait;
    assert.equal(data.uid, 'uid'); assert.equal(data.done, true); assert.equal(data.caseId, '');
    return { uid: data.uid, calendarRef: 'liste' };
  });
  const pull = runner.syncTodos(1);
  await fetchStart.wait;
  const result = await writeTask(old);
  ok(result); assert.equal(result.syncPending, true);
  await pushStart.wait;
  assert.equal((await call('todos/aus', { title: 'Überholt' }, 1, 'PUT')).status, 409);
  assert.equal(jobs().length, 1);
  pushEnd.release(); await queue.drain();
  assert.equal(jobs().length, 0);
  fetchEnd.release(); await pull;
  assert.equal((await todo('aus')).done, true);
});
test('Fehler eines Anbieters bleibt sichtbar. Ein anderer Eintrag derselben Liste wird trotzdem importiert.', async t => {
  t.mock.method(sync, 'pushTodo', async () => { throw new Error('Ziel nicht erreichbar'); });
  t.mock.method(sync, 'fetchTodos', async () => [
    { uid: 'uid', title: 'Extern', done: true, priority: 'normal', description: '' },
    { uid: 'uid2', title: 'Zweite', done: false, priority: 'normal', description: '' }
  ]);
  const result = await writeTask(await todo('aus'), false);
  ok(result); await queue.drain();
  assert.equal(jobs().length, 1);
  const pulled = await runner.syncTodos(1);
  assert.ok(pulled.errors.some(e => e.includes('Sync-Journal')));
  assert.equal((await todo('aus')).done, false);
  assert.ok((await call('todos')).todos.some(x => x.title === 'Zweite'));
  sync.pushTodo.mock.mockImplementation(async () => ({ uid: 'uid', calendarRef: 'liste' }));
  await queue.drain();
  assert.equal(jobs().length, 0);
});
test('Bei ausstehendem Abgleich können Dokumentroute und generische Speicherungen den Status nicht überschreiben.', async t => {
  db.exec("UPDATE todos SET connection_id='remote',source='google',external_uid='doc-uid',calendar_ref='liste' WHERE id='wv'");
  const push = hold();
  t.mock.method(sync, 'pushTodo', async () => { await push.wait; return { uid: 'doc-uid', calendarRef: 'liste' }; });
  ok(await writeTask(await todo('wv')));
  try {
    assert.equal((await call('documents/files/f/wiedervorlage', { datum: '2027-01-02' })).status, 409);
    assert.equal((await call('documents/files/f', { name: 'anderer Name' })).status, 409);
    assert.equal((await call('documents/files/f', {}, 1, 'DELETE')).status, 409);
  } finally { push.release(); await queue.drain(); }
  assert.equal(jobs().length, 0);
});
test('Unklare Neuanlage wird nie blind wiederholt. Freigabe erst nach ausdrücklicher Prüfung, kein versehentlicher Abschluss.', async t => {
  const item = { id: 'external', status: 'erledigt', title: 'Offen', dueDate: '2027-11-02', routing: 'todo' };
  seed([item]);
  t.mock.method(sync, 'pushTodo', async () => { throw new Error('Antwort ausgeblieben'); });
  const result = await writeDeadline(item, false, { task: { connectionId: 'remote', calendarRef: 'liste' } });
  ok(result);
  await queue.drain(); await queue.drain();
  assert.equal(sync.pushTodo.mock.callCount(), 1);
  assert.equal(jobs()[0].state, 'uncertain');
  const current = result.fristen[0], blocked = await writeDeadline(current);
  assert.equal(blocked.status, 409); assert.ok(blocked.retryMissing);
  sync.pushTodo.mock.mockImplementation(async () => ({ uid: 'nachweis', calendarRef: 'liste' }));
  const again = await writeDeadline(current, true, { retryMissing: blocked.retryMissing });
  assert.equal(again.status, 409);
  await queue.drain();
  assert.equal(jobs().length, 0);
  assert.equal(stored().fristen[0].status, 'offen');
  assert.equal(db.prepare('SELECT external_uid FROM todos WHERE id=?').get(current.todoId).external_uid, 'nachweis');
  t.mock.method(sync, 'deleteRemoteTodo', async () => { throw Object.assign(new Error('Abgelehnt'), { status: 403 }); });
  ok(await writeDeadline(current));
  await queue.drain();
  assert.equal(jobs()[0].operation, 'delete');
  sync.deleteRemoteTodo.mock.mockImplementation(async () => { throw Object.assign(new Error('Fehlt'), { status: 404 }); });
  await queue.drain();
  assert.equal(jobs().length, 0);
});
test('HTTP-403 und 500 der Kalenderanbieter sind keine Löschbestätigung', async t => {
  const secret = require('../src/security/crypto').encrypt('test');
  const conn = { password_encrypted: secret, access_token_encrypted: secret, username: 'test', task_list_id: 'liste', calendar_id: 'kalender' };
  const caldav = require('../src/integrations/calendar/caldav');
  let code = 403;
  t.mock.method(global, 'fetch', async () => new Response('', { status: code }));
  const providers = [require('../src/integrations/calendar/google-calendar'), require('../src/integrations/calendar/microsoft-calendar')];
  for (code of [403, 500]) {
    await assert.rejects(caldav.deleteRemote(conn, 'https://example.invalid/test'), { status: code });
    for (const provider of providers) {
      await assert.rejects(provider.deleteRemoteTodo(conn, 'test'), { status: code });
      await assert.rejects(provider.deleteRemoteEvent(conn, 'test'), { status: code });
    }
  }
});
test('Ein Browserklick benutzt nur den schmalen Statusweg und hält den Vordergrundfall unverändert', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'), 'utf8');
  function slice(from, to) {
    const start = html.indexOf(from), end = html.indexOf(to, start);
    assert.ok(start > 0 && end > start);
    return html.slice(start, end);
  }
  const task = await todo('ser');
  const item = { id: 'ohne', status: 'offen', title: 'Antrag', dueDate: '2028-03-04', routing: 'none' };
  seed([item]);
  const fg = { fristen: [{ id: 'vorn' }], documentationEntries: [] };
  const cache = { data: { stammdaten: { fristen: [item] }, documentationEntries: [] } };
  const calls = [];
  const mini=[], capture = async data => { mini.push(data); };
  const ctx = { window: { __appMode: 'online', __activeServerCaseId: 'c', __onlineCaseCache: new Map([['a', cache]]) },
    promptEventsCache: [], caseRefRecords: () => [], expandCalendarEvents: x => x, renderTodoMini: capture,
    renderCalendarMini: capture, refreshCalendarTodoIndicators: capture,
    state: { caseData: fg }, promptTodosCache: [task], frTarget: () => null, frMobileCaseId: () => 'c', refreshInd() {},
    isOnline: () => true, planRecordMode() {}, normalizeTodoRecord: x => x, encodeURIComponent,
    fetch: async (url, opts) => { calls.push([url, opts.method]); return fetch(origin + url, opts); } };
  vm.createContext(ctx);
  vm.runInContext(slice('const overviewStatusWrites=', 'function recurrencePickerHTML(') +
    slice('async function frStatusOnline(', 'window.__frToggleDoneAny='), ctx);
  await ctx.todoSetDone(task.id, true, task);
  await ctx.frStatusOnline('a', item);
  assert.deepEqual(calls, [['/api/todos/ser/status', 'PATCH'], ['/api/cases/a/stammdaten/fristen/ohne/status', 'PATCH']]);
  assert.equal(ctx.window.__activeServerCaseId, 'c');
  assert.equal(mini.length, 6);
  assert.ok(mini.every(m => m.cached && m.active.caseId === 'c' && m.todos.find(t=>t.id==='ser').done));
  assert.equal(cache.data.stammdaten.fristen[0].status, 'erledigt');
  assert.equal(fg.fristen[0].id, 'vorn');
  assert.equal(fg.documentationEntries.length, 0);
});


test('Eine gehaltene Bearbeitungssperre schützt die Fallfristen auch bei rechtmäßigem Fallzugriff', async () => {
  const item = { id: 'sperre', title: 'Normale Frist', status: 'offen', routing: 'none' };
  seed([item]);
  cases.setRealtime({ canEditOverviewDeadline: () => false });
  try {
    assert.equal((await writeDeadline(item)).status, 409);
    assert.deepEqual(stored().fristen, [item]);
  } finally { cases.setRealtime(null); }
});
test('Die Sperre für den alten Schreibweg endet erst nach dem tatsächlichen Provideraufruf', async () => {
  const holdWrite = hold();
  const task = queue.exclusive('task')(async () => { await holdWrite.wait; });
  const result = task({ params: { id: 'probe' } }, {}, e => { throw e; });
  try { assert.equal(queue.available('task','probe'), false); }
  finally { holdWrite.release(); await result; }
  assert.equal(queue.available('task','probe'), true);
});


test('Ein späterer Auftrag wird noch im laufenden Abgleich gesendet, auch bei deaktiviertem Timer', { timeout: 5000 }, async t => {
  db.exec("INSERT INTO todos(id,title,source,connection_id,calendar_ref,external_uid,case_id) VALUES ('erst','Erste','google','remote','liste','erste','a'),('zweit','Zweite','google','remote','liste','zweite','a')");
  const began = hold(), allow = hold(), sent = [];
  t.mock.method(sync, 'pushTodo', async (_conn, data) => {
    sent.push(data.uid);
    if (data.uid === 'erste') { began.release(); await allow.wait; }
    return { uid: data.uid, calendarRef: 'liste' };
  });
  ok(await writeTask(await todo('erst')));
  await began.wait;
  const firstDrain = queue.drain();
  try {
    ok(await writeTask(await todo('zweit')));
    assert.equal(jobs().length, 2);
    assert.deepEqual(sent, ['erste']);
  } finally { allow.release(); await firstDrain; }
  assert.deepEqual(sent, ['erste', 'zweite']);
  assert.equal(jobs().length, 0);
});
