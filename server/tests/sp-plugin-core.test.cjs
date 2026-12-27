/* Kernlogik des Super-Productivity-Plugins (PLAN-AUFGABEN-SYNC, Etappe 6).
 * sync-core.js ist bewusst SP-frei - hier läuft reconcile() gegen klare Ausgangslagen.
 * Die Leitplanken: das Büro führt; Fristen (readOnly) gehen nie zurück; SP-Neues wandert
 * nur auf Knopfdruck ins Büro.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const core = require(path.join(__dirname, '..', '..', 'Super-Productivity-Plugin', 'sync-core.js'));

const remoteTask = (over) => Object.assign({
  id: 'r1', title: 'Bericht', description: '', dueAt: '2026-08-20',
  done: false, priority: 'high', readOnly: false, updatedAt: '2026-08-01T10:00:00Z'
}, over);
const spTask = (over) => Object.assign({
  id: 's1', title: 'Bericht', notes: '', isDone: false, dueDay: '2026-08-20', updatedAt: 0
}, over);

test('neue Büro-Aufgabe wird in SP angelegt', () => {
  const ops = core.reconcile({ remoteTodos: [remoteTask()], spTasks: [], mapping: {} });
  assert.deepEqual(ops.map((o) => o.type), ['sp-create']);
});

test('bereits erledigte Büro-Aufgabe ohne SP-Seite wird NICHT mehr angelegt', () => {
  const ops = core.reconcile({ remoteTodos: [remoteTask({ done: true })], spTasks: [], mapping: {} });
  assert.equal(ops.length, 0);
});

test('Büro sagt erledigt -> SP hakt ab; SP sagt erledigt -> Rückmeldung ans Büro', () => {
  const opsA = core.reconcile({ remoteTodos: [remoteTask({ done: true })], spTasks: [spTask()], mapping: { r1: 's1' } });
  assert.deepEqual(opsA.map((o) => o.type), ['sp-complete']);
  const opsB = core.reconcile({ remoteTodos: [remoteTask()], spTasks: [spTask({ isDone: true })], mapping: { r1: 's1' } });
  assert.deepEqual(opsB.map((o) => o.type), ['remote-complete']);
});

test('Frist in SP abgehakt: KEINE Rückmeldung, SP-Seite wird zurückgesetzt (Nur-Export)', () => {
  const ops = core.reconcile({
    remoteTodos: [remoteTask({ readOnly: true })],
    spTasks: [spTask({ isDone: true })],
    mapping: { r1: 's1' }
  });
  assert.deepEqual(ops.map((o) => o.type), ['sp-update'], 'Die Frist muss in SP wieder offen erscheinen.');
});

test('Textabweichung: das Büro führt - außer die SP-Seite ist nachweislich neuer', () => {
  const alt = core.reconcile({
    remoteTodos: [remoteTask()],
    spTasks: [spTask({ title: 'Bericht (alt getippt)', updatedAt: Date.parse('2026-08-01T09:00:00Z') })],
    mapping: { r1: 's1' }
  });
  assert.deepEqual(alt.map((o) => o.type), ['sp-update'], 'Ältere SP-Fassung weicht dem Bürostand.');

  const neuer = core.reconcile({
    remoteTodos: [remoteTask()],
    spTasks: [spTask({ title: 'Bericht (frisch getippt)', updatedAt: Date.parse('2026-08-01T11:00:00Z') })],
    mapping: { r1: 's1' }
  });
  assert.deepEqual(neuer.map((o) => o.type), ['remote-update']);
  assert.equal(neuer[0].patch.title, 'Bericht (frisch getippt)');
});

test('Frist mit Textabweichung wird immer auf den Bürostand gestellt', () => {
  const ops = core.reconcile({
    remoteTodos: [remoteTask({ readOnly: true })],
    spTasks: [spTask({ title: 'Umbenannt in SP', updatedAt: Date.now() })],
    mapping: { r1: 's1' }
  });
  assert.deepEqual(ops.map((o) => o.type), ['sp-update']);
});

test('beidseitig verschwundene Aufgabe räumt nur das Mapping, löscht nichts', () => {
  const ops = core.reconcile({ remoteTodos: [], spTasks: [], mapping: { r1: 's1' } });
  assert.deepEqual(ops, [{ type: 'mapping-drop', remoteId: 'r1' }]);
});

test('newSpTasks: nur ungemappte, offene SP-Aufgaben - für den bewussten Übertragen-Knopf', () => {
  const list = core.newSpTasks({
    spTasks: [spTask(), spTask({ id: 's2', title: 'Privat in SP' }), spTask({ id: 's3', isDone: true })],
    mapping: { r1: 's1' }
  });
  assert.deepEqual(list.map((t) => t.id), ['s2']);
});

test('Fallbezug erlaubt nur Status, Fristen bleiben stabil und Büroänderungen haben Vorrang',()=>{
  const plan=(remote,sp)=>core.reconcile({remoteTodos:[remoteTask({statusVersion:'v1',...remote})],
    spTasks:[spTask(sp)],mapping:{r1:'s1'},versions:{r1:'v1'}});
  assert.deepEqual(plan({readOnly:true},{title:'🔒 Bericht'}),[]);
  assert.equal(plan({statusOnly:true},{title:'Neuer Titel'})[0].type,'sp-update');
  assert.equal(plan({statusOnly:true},{isDone:true})[0].type,'remote-complete');
  assert.equal(plan({statusVersion:'v2'},{isDone:true})[0].type,'sp-update');
  assert.deepEqual(plan({},{dueDay:'2026-09-10'})[0].patch,{dueAt:'2026-09-10'});
  assert.deepEqual(plan({},{dueDay:'',dueWithTime:1700000000000}),[]);
});

test('Ausgeblendete Liste, verschobene Aufgabe und unzugeordneter privater Eintrag erzeugen keine Kopien',()=>{
  assert.deepEqual(core.reconcile({remoteTodos:[],spTasks:[spTask()],mapping:{r1:'s1'}}),[]);
  assert.deepEqual(core.reconcile({remoteTodos:[remoteTask()],spTasks:[spTask({id:'s2'})],mapping:{r1:'s1'}}),[]);
});

test('Client begrenzt Zugang, Ziel und Antwortformat. Er gibt keine Anbieterinhalte oder Tokens aus.',async()=>{
  const token='bbtasks_'+'x'.repeat(43), baseUrl='https://buero.invalid/termin/';
  for (const address of ['http://insecure.invalid','https://user:pw@server.invalid','https://a.invalid/?x']) {
    assert.throws(()=>core.createClient({baseUrl:address,token}));
  }
  assert.throws(()=>core.createClient({baseUrl,token:'altes-erweiterungs-token'}));
  const cfg={baseUrl,token,fetchImpl:async(url,options)=>{
    assert.equal(url,'https://buero.invalid/termin/api/ext/todos');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer '+token);
    return Response.json({scope:'tasks',subject:'konto',todos:[]});
  }};
  assert.deepEqual((await core.createClient(cfg).listTodos()).todos,[]);
  const invalid=[Response.json({error:'private-provider-text'},{status:403}),Response.json({todos:[]}),
    Response.json({scope:'tasks',subject:'konto',todos:[{}]}),new Response('unvollständig')];
  for(const response of invalid) {
    await assert.rejects(core.createClient({...cfg,fetchImpl:async()=>response}).listTodos(),
      err=>!err.message.includes('private-provider-text')&&!err.message.includes(token));
  }
});
