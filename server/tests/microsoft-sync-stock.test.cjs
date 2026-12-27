'use strict';

// Gemeinsame Gegenprobe für den Arbeitsstand und den 0.7.12-Zweig.
// SQLite, Abgleich und Adapter laufen unverändert. Nur der HTTP-Transport ist simuliert.
const {test,beforeEach,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes,createHash}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ms-sync-stock-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'pilot.sqlite'),
  DOCUMENTS_DATA_ROOT:path.join(root,'docs'),ENCRYPTION_KEY:randomBytes(32).toString('hex')});
const db=require('../src/database');
const {encrypt}=require('../src/security/crypto');
const runner=require('../src/modules/sync/runner');
const hasPlan=!!db.prepare("SELECT 1 FROM sqlite_master WHERE name='calendar_plan_links'").get();
after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});

db.exec("INSERT INTO users (id,username,password_hash,is_admin,allow_online) VALUES(1,'pilot','x',1,1);"+
  "INSERT INTO cases(id,label,owner_user_id) VALUES('a','Test a',1),('b','Test b',1)");
db.prepare("INSERT INTO calendar_connections (id,provider,calendar_id,task_list_id,client_id,client_secret_encrypted,access_token_encrypted,refresh_token_encrypted,owner_user_id,deadline_export) "+
  "VALUES ('ms','microsoft','work','list','test',?,?,?,1,1)").run(encrypt('secret'),encrypt('access'),encrypt('refresh'));

const day='2028-07-14',start=day+'T00:00:00',end='2028-07-15T00:00:00';
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const titleFor=i=>'Frist: Test '+(i===1?0:i);
const uid=(kind,i)=>'remote-'+kind+'-'+i;
const entry=(kind,id,title)=>kind==='task'
  ? {id,title,status:'notStarted',importance:'normal',dueDateTime:{dateTime:start,timeZone:'UTC'}}
  : {id,subject:title,isAllDay:true,start:{dateTime:start,timeZone:'UTC'},end:{dateTime:end,timeZone:'UTC'}};
const known=(kind,i)=>entry(kind,uid(kind,i),titleFor(i));
const ordinary=(kind,i)=>entry(kind,'new-'+i,'Büroarbeit');
const seed=db.transaction((taskCount,eventCount)=>{
  const task=db.prepare('INSERT INTO todos(id,title,due_at,source,connection_id,calendar_ref,external_uid,case_id,case_label,item_type,source_type,source_id,source_module,source_ref,owner_user_id) '+
    "VALUES(?,?,?,'microsoft','ms','list',?,?,?,'deadline','frist',?,'deadlines',?,1)");
  const event=db.prepare('INSERT INTO calendar_events(id,title,start_at,end_at,all_day,source,connection_id,calendar_ref,external_uid,case_id,case_label,owner_user_id) '+
    "VALUES(?,?,?,?,1,'microsoft','ms','work',?,?,?,1)");
  const lists={a:[],b:[]};
  for(let i=0;i<Math.max(taskCount,eventCount);i++) {
    // Die ersten beiden Fristen heißen gleich und liegen am selben Tag, gehören aber zu verschiedenen Fällen.
    const caseId=i%2?'b':'a',label='Test '+caseId,id='fr-'+i,title=titleFor(i);
    const todoId=i<taskCount?'task-'+i:'',calEventId=i<eventCount?'event-'+i:'';
    if(todoId) task.run(todoId,title,day,uid('task',i),caseId,label,id,'frist:'+id);
    if(calEventId) event.run(calEventId,title,start,end,uid('event',i),caseId,label);
    lists[caseId].push({id,title,dueDate:day,status:'offen',todoId,calEventId});
  }
  for(const [id,fristen] of Object.entries(lists)) {
    db.prepare('UPDATE cases SET stammdaten_json=? WHERE id=?').run(JSON.stringify({fristen,other:'Test'}),id);
  }
});

const paths={task:'/v1.0/me/todo/lists/list/tasks',event:'/v1.0/me/calendars/work/events'};
const tables={task:'todos',event:'calendar_events'};
const count=table=>db.prepare('SELECT count(*) n FROM '+table).get().n;
function state(includePlan=false) {
  const snapshot={};
  for(const table of ['cases','todos','calendar_events',...(includePlan && hasPlan?['calendar_plan_links']:[])]) {
    const rows=db.prepare('SELECT * FROM '+table+' ORDER BY '+(table==='calendar_plan_links'?'kind,local_id':'id')).all();
    snapshot[table]=[rows.length,createHash('sha256').update(JSON.stringify(rows)).digest('hex')];
  }
  return snapshot;
}
let calls,stream;
beforeEach(t=>{
  if(hasPlan) db.exec('DELETE FROM calendar_plan_links');
  db.exec("DELETE FROM calendar_events; DELETE FROM todos; UPDATE cases SET stammdaten_json='{}'");
  calls=[];
  t.mock.method(global,'fetch',async(url,opts={})=>{
    const u=new URL(url),offset=Number(u.searchParams.get('$skiptoken')||0);
    calls.push([opts.method||'GET',u.origin,u.pathname,offset]);
    if((opts.method||'GET')!=='GET'||u.origin!=='https://graph.microsoft.com'||u.pathname!==paths[stream.kind]) {
      return new Response(null,{status:400});
    }
    if(stream.broken && offset===50) return new Response(null,{status:500});
    const rows=stream.rows,body={value:rows.slice(offset,offset+50),'@odata.count':rows.length};
    if(offset+50<rows.length) body['@odata.nextLink']=u.origin+u.pathname+'?$skiptoken='+(offset+50);
    return Response.json(body);
  });
});
async function pull(kind,rows,userId,broken=false) {
  stream={kind,rows,broken};
  const result=await (kind==='task'?runner.syncTodos(userId):runner.syncEvents(userId));
  assert.equal(result.ran,true);
  const pages=broken?2:Math.max(1,Math.ceil(rows.length/50));
  assert.deepEqual(calls.splice(0),range(pages,i=>['GET','https://graph.microsoft.com',paths[kind],50*i]),
    'Nur die erwarteten Abrufe. Keine Rückschreibung, Reparatur oder Löschung.');
  return result.errors.join(' ');
}

test('571 Aufgaben auf 50er-Seiten, 224 von 225 bekannt, 347 Verdachtsfälle. Nur 3 von 227 Terminen vorhanden',async()=>{
  seed(225,227);
  const before=state();
  assert.equal(count('todos'),225);
  assert.equal(count('calendar_events'),227);
  // Sämtliche zusätzlichen IDs stehen vor den bekannten IDs. Nur Titel und Tag gleichen sich.
  const tasks=range(347,i=>entry('task','suspect-'+i,titleFor(i%224)));
  const linked=db.prepare("SELECT 1 FROM todos WHERE title=? AND due_at=? AND source_type='frist' AND case_id<>''");
  for(const copy of tasks) assert.ok(linked.get(copy.title,copy.dueDateTime.dateTime.slice(0,10)));
  tasks.push(...range(224,i=>i===0?{...known('task',i),status:'completed'}:known('task',i)));
  const events=range(3,i=>i===0?{...known('event',i),subject:'Extern geändert'}:known('event',i));
  assert.equal(tasks.length,571);
  for(const actor of [null,1]) {
    const taskNotice=await pull('task',tasks,actor);
    assert.match(taskNotice,/\b347\b/);
    assert.match(taskNotice,/\b1 (fehlende|lokale)\b/);
    assert.deepEqual(state(),before);
    const eventNotice=await pull('event',events,actor);
    assert.match(eventNotice,/\b224\b/);
    assert.deepEqual(state(),before);
  }
});

for(const kind of ['task','event']) {
  const table=tables[kind];
  test(kind+': gleichnamige Fristen zweier Fälle erhalten, mögliche weitere Kopie zurückstellen, normale neue IDs einzeln übernehmen',async()=>{
    seed(2,2);
    const original=state();
    const linked=()=>db.prepare("SELECT * FROM "+table+" WHERE case_id<>'' ORDER BY id").all();
    const before=linked();
    // Eine Kopie entspricht erst der extern umbenannten Fassung einer später gelesenen bekannten ID.
    const rows=[entry(kind,'suspect',titleFor(0)),entry(kind,'suspect-renamed','Extern umbenannt'),
      ordinary(kind,0),entry(kind,uid(kind,0),'Extern umbenannt'),ordinary(kind,1),known(kind,1)];
    let first;
    for(const actor of [null,1]) {
      assert.match(await pull(kind,rows,actor),/\b2 (unbekannte|neue)\b/);
      assert.equal(count(table),4);
      assert.deepEqual(linked(),before);
      const saved=db.prepare('SELECT id,external_uid,case_id FROM '+table+' ORDER BY external_uid').all();
      assert.deepEqual(saved.map(r=>[r.external_uid,r.case_id]),[['new-0',''],['new-1',''],[uid(kind,0),'a'],[uid(kind,1),'b']]);
      assert.deepEqual(state().cases,original.cases);
      if(first) assert.deepEqual(saved,first);
      first=saved;
    }
  });

  test(kind+': Abbruch der Folgeseite verwirft den gesamten Abruf einschließlich Änderungen an Verknüpfungen',async()=>{
    seed(2,2);
    const initial=[known(kind,0),known(kind,1),ordinary(kind,0)];
    assert.equal(await pull(kind,initial,1),'');
    assert.equal(count(table),3);
    if(hasPlan) assert.ok(count('calendar_plan_links')>0);
    const before=state(true);
    const rows=[kind==='task'?{...initial[2],status:'completed'}:{...initial[2],location:{displayName:'Extern'}},
      known(kind,0),...range(55,i=>ordinary(kind,i+1))];
    for(const actor of [null,1]) {
      assert.match(await pull(kind,rows,actor,true),/unvollständig/);
      assert.deepEqual(state(true),before);
    }
  });
}

test('571 gewöhnliche neue Microsoft-Aufgaben werden auf zwölf Seiten exakt einmal eingelesen',async()=>{
  const tasks=range(571,i=>entry('task','genuine-'+i,'Büro '+i));
  let first;
  for(const actor of [null,1]) {
    assert.equal(await pull('task',tasks,actor),'');
    const all=db.prepare('SELECT id,external_uid FROM todos ORDER BY external_uid').all();
    assert.deepEqual(all.map(r=>r.external_uid),tasks.map(r=>r.id).sort());
    if(first) assert.deepEqual(all,first);
    first=all;
  }
});
