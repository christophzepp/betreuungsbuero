'use strict';
// Vollständig isolierte 0.7-Testinstallation, ausschließlich synthetische Inhalte.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-cleanup-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'case.sqlite'),DOCUMENTS_DATA_ROOT:path.join(root,'data'),
  ENCRYPTION_KEY:randomBytes(32).toString('hex'),PUBLIC_BASE_URL:'https://synthetic.invalid'});
const db=require('../src/database/index');
const {encrypt,decryptStrict}=require('../src/security/crypto');
const {hash,create}=require('../src/modules/calendar/privacy');
const plan=require('../src/modules/calendar/cleanup-plan');
const privacy=create(db);
const links=require('../src/modules/calendar/plan-links');
const provider=require('../src/modules/calendar/cleanup-provider');
const service=require('../src/modules/calendar/cleanup-service');
const files=require('../src/modules/calendar/cleanup-backup');
const Database=require('better-sqlite3');
const oldFetch=global.fetch;
const base='https://calendar.invalid/';
const urls={event:base+'events/',task:base+'tasks/'};
const remote=new Map(), writes=[], reads=[];
let version=0, hook=null;
function store(url,raw) {
  const etag='"v'+(++version)+'"';
  remote.set(url,{raw,etag});
  return etag;
}
global.fetch=async (url,opts)=>{
  assert.ok(url.startsWith(base));
  assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.Authorization,'Basic '+Buffer.from('test:secret').toString('base64'));
  const entry=remote.get(url),method=opts.method;
  if (method==='GET') {
    reads.push(url);
    return entry?new Response(entry.raw,{headers:{ETag:entry.etag}}):new Response(null,{status:404});
  }
  writes.push({url,method,headers:opts.headers});
  if (hook) await hook(url,opts);
  if (entry ? opts.headers['If-Match']!==remote.get(url)?.etag : opts.headers['If-None-Match']!=='*'||remote.has(url)) {
    return new Response(null,{status:412});
  }
  if (method==='DELETE') remote.delete(url);
  else {assert.equal(method,'PUT');store(url,opts.body);}
  return new Response(null,{status:204});
};
const label='Fall Testfall',caseId='case-1',conn='conn-1';
const admin=1;
db.exec("INSERT INTO users (id,username,password_hash,display_name,allow_online,is_admin) VALUES (1,'a','x','A',1,1),(2,'b','x','B',1,1),(3,'c','x','C',1,0)");
db.prepare('INSERT INTO cases (id,label,owner_user_id) VALUES (?,?,?)').run(caseId,label,admin);
db.prepare("INSERT INTO calendar_connections (id,provider,display_name,username,password_encrypted,calendar_url,todo_url) VALUES (?,'nextcloud','Büro','test',?,?,?)")
  .run(conn,encrypt('secret'),urls.event,urls.task);
for(const [kind,ref] of Object.entries(urls)){
  db.prepare('INSERT INTO connection_calendars (id,connection_id,kind,remote_id,name,selected) VALUES (?,?,?,?,?,1)').run(kind,conn,kind,ref,'Testziel');
  privacy.save(admin,{kind,calendarRef:ref,connectionId:conn,audience:'trusted',display:'code'});
}
const fr={id:'fr1',title:'Synthetische Frist',calEventId:'remain',todoId:'remove',dueDate:'2040-03-04',status:'offen'};
db.prepare('UPDATE cases SET stammdaten_json=? WHERE id=?').run(JSON.stringify({fristen:[fr]}),caseId);
db.exec("INSERT INTO calendar_reminder_ack VALUES ('A',1,'case-1','fr1','2040-03-04','2040-03-03','09:00','2039-10-10')");
const key=(id,kind='event')=>hash([kind,id]);
const link=(id,kind='event')=>urls[kind]+id+'.ics';
const alarm=['BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT15M','DESCRIPTION:Alarm unverändert','END:VALARM'];
function insert(id,opts={}) {
  const {kind='event',deadline=false,date=fr.dueDate,managed=true,correct=false,extra=[],rule='',done=false}=opts;
  const event=kind==='event',ref=urls[kind],url=link(id,kind),component=event?'VEVENT':'VTODO';
  const compact=date.replaceAll('-','');
  const end=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
  const title=deadline?'Frist: '+fr.title:'Interner Text '+id, description=deadline?'Kategorie: Sonstige Frist':'Intern';
  const old=correct?privacy.preview({kind,connectionId:conn,calendarRef:ref,caseId,title,description,isFrist:deadline,dueDate:date},admin):
    managed?{title:'Neutral',description:'Originaltext'}:{title,description};
  const raw=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Betreuungsbuero-Dokumentenassistent//DE','BEGIN:'+component,
    'UID:'+id,'SUMMARY:'+old.title,'DESCRIPTION:'+old.description,
    ...(event?['DTSTART;VALUE=DATE:'+compact,'DTEND;VALUE=DATE:'+end.replaceAll('-',''),'TRANSP:TRANSPARENT']:
      ['DUE;VALUE=DATE:'+compact,'STATUS:'+(done?'COMPLETED':'NEEDS-ACTION')]),...extra,'END:'+component,'END:VCALENDAR',''].join('\r\n');
  const etag=store(url,raw);
  const params=[id,title,description,caseId,conn,ref,id,url,etag,rule];
  if(event) db.prepare("INSERT INTO calendar_events(id,title,description,case_id,connection_id,calendar_ref,external_uid,external_href,external_etag,recurrence_rule,start_at,end_at,all_day,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,'nextcloud')")
    .run(...params,date+'T00:00:00',end+'T00:00:00');
  else db.prepare("INSERT INTO todos(id,title,description,case_id,connection_id,calendar_ref,external_uid,external_href,external_etag,recurrence_rule,due_at,done,item_type,source_type,source_id,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'nextcloud')")
    .run(...params,date,Number(done),deadline?'deadline':'task',deadline?'frist':'',deadline?fr.id:'');
  if (managed) links.create(kind,links.local(kind,id),admin,{}, {sourceType:deadline?'deadline':kind,sourceId:deadline?fr.id:id,
    status:'synced',occurrence:date,confirmed:provider.davState(kind,raw).data});
  return raw;
}
const original=insert('change',{extra:alarm});
insert('remain',{deadline:true,correct:true});
const removed=insert('remove',{kind:'task',deadline:true,managed:false});
insert('guest',{extra:['ATTENDEE:mailto:fake@guest.invalid']});
insert('foreign',{managed:false});
insert('past',{date:'2001-01-02'});
insert('closed',{kind:'task',date:'2001-01-02',done:true});
insert('overdue',{kind:'task',date:'2001-01-02'});
insert('series',{date:'2001-01-02',rule:'{"freq":"weekly"}',extra:['RRULE:FREQ=WEEKLY','EXDATE;VALUE=DATE:20400301']});
db.exec("INSERT INTO calendar_occurrences(event_id,original_day,state,start_at,end_at,revision,updated_by) VALUES ('series','2040-03-01','moved','2040-03-02T09:00','2040-03-02T11:00',1,1)");
insert('private');
db.exec("UPDATE calendar_events SET visibility='private',owner_user_id=2 WHERE id='private'");
insert('edited');
store(link('edited'),remote.get(link('edited')).raw.replace('Neutral','Von Hand'));
insert('localEdit');
db.exec("UPDATE calendar_events SET title='Lokale Handänderung' WHERE id='localEdit'");
const getPlan=async ()=>(await plan.inspect(admin)).plan;
const command=(run,confirm='apply')=>({id:run.id,version:run.version,backup:run.backup,selected:run.selected,confirm});
const select=(preview,...selected)=>({selected,version:preview.version});
const row=(p,id,kind='event')=>p.rows.find(r=>r.key===key(id,kind));
test.after(()=>{global.fetch=oldFetch;db.close();fs.rmSync(root,{recursive:true,force:true});});
test('24/25 – nur offene und künftige Kopien, Serie samt Ausnahme, Fremdänderung und Gäste getrennt',async()=>{
  const changes=()=>db.prepare('SELECT total_changes() n').get().n;
  const count=changes(), p=await getPlan();
  assert.equal(changes(),count);
  assert.equal(writes.length,0);
  assert.equal(p.version,(await getPlan()).version);
  for(const [id,kind] of [['past'],['closed','task'],['private']]) assert.equal(row(p,id,kind),undefined);
  assert.equal(row(p,'series').series.exceptions[0].state,'moved');
  assert.equal(row(p,'series').series.remoteExceptions,1);
  for(const id of ['series','guest','foreign','edited','localEdit']) assert.equal(row(p,id).action,'review',id);
  assert.equal(row(p,'overdue','task').action,'rename');
  assert.equal(row(p,'change').action,'rename');
  assert.equal(row(p,'change').before.description,'Originaltext');
  assert.equal(row(p,'remain').action,'keep',row(p,'remain').reason);
  assert.equal(row(p,'remove','task').action,'remove',row(p,'remove','task').reason);
  assert.equal(p.targets.reduce((n,t)=>n+t.total,0),p.rows.length);
  assert.doesNotMatch(JSON.stringify(p),/calendar\.invalid|secret|VALARM|fake@|case-1|conn-1/);
  assert.ok(!reads.includes(link('foreign')) && !reads.includes(link('private')));
  await assert.rejects(plan.inspect(3),{code:403});
  for(const body of [select(p,key('guest')),select(p,key('series')),select(p,key('change'),key('change')),{version:'x',selected:[key('change')]}]) {
    await assert.rejects(service.prepare(admin,body),{cleanup:true});
  }
  assert.equal(service.runs(admin).length,0);
});

test('24 – verschlüsselte Sicherung, gesonderte Auswahl, Wiederholung, Kopie und Rücknahme',async()=>{
  const p=await getPlan(), choice=select(p,key('change'),key('remove','task'));
  const r=await service.prepare(admin,choice);
  assert.equal((await service.prepare(admin,choice)).id,r.id);
  assert.equal(r.phase,'prepared');
  assert.equal(writes.length,0);
  assert.deepEqual(service.runs(2),[]);
  assert.throws(()=>service.open(2,r.id),{code:404});
  const run=service.open(admin,r.id), folder=path.join(root,'calendar-cleanup',r.id);
  const manifest=path.join(folder,'manifest.json'), text=fs.readFileSync(manifest,'utf8');
  assert.deepEqual(fs.readdirSync(folder).sort(),['database.gcm','manifest.json']);
  assert.doesNotMatch(text,/VALARM|case-1|Originaltext/);
  const evidence=JSON.parse(decryptStrict(JSON.parse(text).originals));
  assert.ok(evidence.originals.some(e=>e.original.raw===original));
  assert.ok(evidence.originals.some(e=>e.original.raw===removed));
  assert.ok(evidence.originals.some(e=>e.original.series && e.original.exceptions===1));
  assert.deepEqual(evidence.plan,p);
  const copyFile=path.join(root,'copy.sqlite');
  await files.restoreCopy(run,copyFile);
  await assert.rejects(files.restoreCopy(run,copyFile),{code:'EEXIST'});
  const copy=new Database(copyFile,{readonly:true,fileMustExist:true});
  assert.equal(copy.pragma('integrity_check',{simple:true}),'ok');
  assert.equal(copy.prepare('SELECT external_uid FROM todos WHERE id=?').get('remove').external_uid,'remove');
  assert.equal(copy.prepare('SELECT count(*) n FROM calendar_reminder_ack').get().n,1);
  copy.close();
  fs.appendFileSync(manifest,' ');
  await assert.rejects(service.execute(admin,command(r)),{code:409});
  fs.writeFileSync(manifest,text);
  for (const change of [{confirm:''},{selected:[key('change')]},{version:'other'},{backup:'other'}]) {
    await assert.rejects(service.execute(admin,{...command(r),...change}),{cleanup:true});
  }
  db.exec('UPDATE users SET is_admin=0 WHERE id=1');
  await assert.rejects(service.execute(admin,command(r)),{code:403});
  db.exec('UPDATE users SET is_admin=1 WHERE id=1');
  assert.equal(writes.length,0);
  const applied=await service.execute(admin,command(r));
  assert.equal(applied.phase,'complete',JSON.stringify(applied.items));
  assert.deepEqual(writes.map(x=>x.method),['PUT','DELETE']);
  assert.ok(writes.every(x=>x.headers['If-Match']));
  assert.ok(remote.get(link('change')).raw.includes(alarm.join('\r\n')));
  assert.equal(remote.has(link('remove','task')),false);
  assert.equal(links.local('task','remove').connection_id,null);
  assert.equal(links.local('task','remove').due_at,fr.dueDate);
  assert.equal(links.local('task','remove').done,0);
  assert.equal(links.local('event','change').title,'Interner Text change');
  assert.equal(row(await getPlan(),'change').action,'keep');
  assert.deepEqual(await service.execute(admin,command(r)),applied);
  assert.equal(writes.length,2);
  const undone=await service.execute(admin,command(r,'rollback'),true);
  assert.equal(undone.phase,'restored',JSON.stringify(undone.items));
  assert.equal(remote.get(link('change')).raw,original);
  assert.equal(remote.get(link('remove','task')).raw,removed);
  assert.equal(writes[2].headers['If-None-Match'],'*');
  assert.equal(links.local('task','remove').external_uid,'remove');
  assert.equal(links.get('task','remove'),undefined);
  assert.equal(db.prepare('SELECT count(*) n FROM calendar_reminder_ack').get().n,1);
  assert.deepEqual(await service.execute(admin,command(r,'rollback'),true),undone);
  assert.equal(writes.length,4);
  await assert.rejects(service.execute(admin,command(r)),{code:409});
});
test('25 – Konflikt des verbleibenden Termins blockiert ausschließlich das Entfernen, spätere Handänderung bleibt',async()=>{
  const old=remote.get(link('remain'));
  const choice=select(await getPlan(),key('change'),key('remove','task'));
  const r=await service.prepare(admin,choice), before=writes.length;
  store(link('remain'),old.raw);
  const applied=await service.execute(admin,command(r));
  assert.equal(applied.phase,'partial');
  assert.deepEqual(applied.items.map(i=>i.status),['applied','conflict']);
  assert.equal(writes.length,before+1);
  assert.equal(remote.get(link('remove','task')).raw,removed);
  remote.set(link('remain'),old);
  const manual=remote.get(link('change')).raw.replace('Bürotermin','Externe Handänderung');
  store(link('change'),manual);
  const reversed=await service.execute(admin,command(r,'rollback'),true);
  assert.equal(reversed.phase,'partial');
  assert.equal(reversed.items[0].status,'restoreConflict');
  assert.equal(remote.get(link('change')).raw,manual);
  assert.equal(writes.length,before+1);
});
test('25 – gewechseltes Ziel, entzogene Fallrechte und überholte Version bleiben gesperrt',async()=>{
  insert('changeA');
  insert('changeB');
  const before=writes.length, p=await getPlan();
  const r=await service.prepare(admin,select(p,key('changeA')));
  db.exec("UPDATE connection_calendars SET selected=0 WHERE id='event'");
  assert.equal((await service.execute(admin,command(r))).items[0].status,'conflict');
  db.exec("UPDATE connection_calendars SET selected=1 WHERE id='event'");
  db.prepare('UPDATE users SET permissions_json=? WHERE id=3').run(JSON.stringify({online:{manageCalendarConnections:true,viewCases:true,editCases:true}}));
  assert.equal((await plan.inspect(3)).plan.rows.length,0);
  db.exec('UPDATE cases SET owner_user_id=3');
  const own=await service.prepare(3,select((await plan.inspect(3)).plan,key('changeB')));
  db.exec('UPDATE cases SET owner_user_id=1');
  assert.equal((await service.execute(3,command(own))).items[0].status,'conflict');
  const r2=await service.prepare(admin,select(await getPlan(),key('changeB')));
  store(link('changeB'),remote.get(link('changeB')).raw);
  assert.equal((await service.execute(admin,command(r2))).items[0].status,'conflict');
  assert.equal(writes.length,before);
});
test('24/25 – unklare Übertragung stoppt Lauf und Wiederholung ohne zweiten Schreibversuch',async()=>{
  insert('stopA');
  insert('stopB');
  const r=await service.prepare(admin,select(await getPlan(),key('stopA'),key('stopB'))),before=writes.length;
  hook=()=>{throw new Error('Zustellung unklar');};
  const applied=await service.execute(admin,command(r));
  hook=null;
  assert.equal(applied.phase,'stopped');
  assert.deepEqual(applied.items.map(i=>i.status),['uncertain','ready']);
  assert.deepEqual(await service.execute(admin,command(r)),applied);
  assert.equal(writes.length,before+1);
});
test('CLI – Altbestand per Standardeingabe und Datei nur lesend, ohne Namen, Kennungen oder Klartext',()=>{
  const file=path.join(root,'alt.sqlite');
  const old=new Database(file);
  old.exec("CREATE TABLE todos (id TEXT,title TEXT,due_at TEXT,done INTEGER); INSERT INTO todos VALUES ('private-id','Vertraulich','1999-01-03',0),('x','y','2020-01-15',1)");
  old.close();
  const before=fs.readFileSync(file),script=path.resolve(__dirname,'../scripts/calendar-cleanup-audit.cjs');
  for(const entry of [script,'-']){
    const child=spawnSync(process.execPath,[entry,file],{cwd:path.resolve(__dirname,'..'),input:fs.readFileSync(script),encoding:'utf8'});
    assert.equal(child.status,0,child.stderr);
    assert.doesNotMatch(child.stdout,/private-id|Vertraulich|alt\.sqlite|1999|2020/);
    const report=JSON.parse(child.stdout);
    assert.equal(report.mode,'read-only');
    assert.equal(report.targets[0].openOrFuture,1);
    assert.equal(report.targets[0].past,1);
    assert.deepEqual(fs.readFileSync(file),before);
  }
});

test('API – Sitzungsrechte, Exportbindung, Cache-Schutz und Freigabe über originale Express-Routen',async()=>{
  const router=require('../src/modules/calendar/cleanup-routes');
  const session={userId:1,isAdmin:true,mode:'online'};
  function api(path,body,auth=session,query={}) {
    return new Promise((resolve,reject)=>{
      const req={session:auth,method:body?'POST':'GET',url:path,path,body,query,is:t=>t==='application/json'};
      const reply={status:200,headers:{}};
      const response={
        status(code){reply.status=code;return this;},
        set(k,v){reply.headers[k]=v;return this;},
        attachment(name){reply.name=name;return this;},
        json(result){resolve({...reply,result});}
      };
      router.handle(req,response,error=>reject(error||Error('Route fehlt')));
    });
  }
  assert.equal((await api('/preview',null,{})).status,401);
  assert.equal((await api('/preview',null,{...session,mode:'local'})).status,403);
  assert.equal((await api('/preview',null,{...session,isAdmin:false})).status,403);
  assert.equal((await api('/preview',null,{...session,userId:2.5})).status,403);
  insert('viaRoute');
  const {result:p,status,headers}=await api('/preview');
  assert.equal(status,200);
  assert.match(headers['Cache-Control'],/no-store/);
  const output=await api('/export',null,session,{version:p.version});
  assert.equal(output.status,200);
  assert.match(output.name,/Kalenderpruefung-.*\.json/);
  assert.deepEqual(output.result,p);
  assert.doesNotMatch(JSON.stringify(output.result),/calendar\.invalid|secret|VALARM|fake@|case-1|conn-1/);
  assert.equal((await api('/export',null,session,{version:'andere'})).status,409);
  const {result:run}=await api('/backup',select(p,key('viaRoute')));
  assert.equal(run.phase,'prepared');
  assert.equal((await api('/apply',run)).status,400);
  assert.equal((await api('/apply',command(run))).result.phase,'complete');
  assert.equal((await api('/rollback',command(run,'rollback'))).result.phase,'restored');
  assert.equal((await api('/runs')).result.runs.find(r=>r.id===run.id).phase,'restored');
});


if (process.env.QA_CALENDAR_CLEANUP_BROWSER==='1') test('Dialog mit synthetischen Zielen – Desktop und Mobilbrowser, Export, Freigabe und Rücknahme',async()=>{
  const playwright=require('playwright');
  const router=require('../src/modules/calendar/cleanup-routes');
  insert('browser');
  db.prepare('UPDATE calendar_events SET title=? WHERE id=?').run('<img src=x onerror=alert(1)>','foreign');
  for(const [engine,width,height] of [['chromium',1250,890],['webkit',390,844]]){
    const browser=await playwright[engine].launch({headless:true});
    try{
      const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600});
      page.setDefaultTimeout(7500);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',async r=>{
        const url=new URL(r.request().url()), prefix='/api/calendar/cleanup';
        if(url.origin!=='https://test.invalid')return r.abort();
        if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><html lang="de"><body></body></html>'});
        if(!url.pathname.startsWith(prefix))return r.abort();
        const apiPath=url.pathname.slice(prefix.length),method=r.request().method();
        const req={session:{userId:1,isAdmin:true,mode:'online'},method,url:apiPath,path:apiPath,query:Object.fromEntries(url.searchParams),is:()=>true,
          body:method==='POST'?r.request().postDataJSON():null};
        const {code,result}=await new Promise((resolve,reject)=>{
          let code=200;
          router.handle(req,{status(v){code=v;return this;},set(){},attachment(){},json(result){resolve({code,result});}},reject);
        });
        await r.fulfill({status:code,json:result});
      });
      await page.goto('https://test.invalid/');
      await page.addScriptTag({path:path.resolve(__dirname,'../frontend/calendar-cleanup.js')});
      await page.evaluate(()=>{window.__appMode='online';window.__calendarCleanup.open();});
      const button=name=>page.getByRole('button',{name,exact:true});
      const save=button('Auswahl sichern');
      await save.waitFor();
      assert.equal(await save.isDisabled(),true);
      assert.equal(await page.locator('.kc-dialog img').count(),0);
      assert.equal(await page.locator('.kc-body').evaluate(b=>b.scrollWidth<=b.clientWidth+1),true);
      if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'cleanup-'+engine+'.png')});
      const [download]=await Promise.all([page.waitForEvent('download'),button('Plan exportieren').click()]);
      const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
      assert.equal(exported.version,(await getPlan()).version);
      const article=page.locator('.kc-row').filter({hasText:key('browser').slice(0,8)});
      await article.getByRole('checkbox').check();
      const before=writes.length;
      await save.click();
      const apply=button('Jetzt ausführen');
      await apply.waitFor();
      assert.ok(await apply.isDisabled());
      assert.equal(writes.length,before);
      await page.getByRole('checkbox',{name:/Ich gebe die Ausführung/}).check();
      await apply.click();
      await button('Rücknahme prüfen').first().waitFor();
      assert.equal(writes.length,before+1);
      await button('Rücknahme prüfen').first().click();
      assert.equal(await button('Jetzt zurücknehmen').isDisabled(),true);
      await page.getByRole('checkbox',{name:/Ich gebe die Rücknahme/}).check();
      await button('Jetzt zurücknehmen').click();
      await page.locator('.kc-foot').filter({hasText:'Zurückgenommen'}).waitFor();
      assert.equal(writes.length,before+2);
      await button('Schließen').click();
      await page.locator('.kc-dialog').waitFor({state:'detached'});
      assert.deepEqual(errors,[]);
    } finally {await browser.close();}
  }
});

test('24 – alte Frist 09:00 bis 09:30 mit eindeutiger App-Herkunft ganztägig frei, Rücknahme exakt',async()=>{
  const readFr=()=>JSON.parse(db.prepare('SELECT stammdaten_json FROM cases WHERE id=?').get(caseId).stammdaten_json).fristen;
  const legacy=[
    {id:'old',calEventId:'nine',todoId:'nineTask',title:fr.title,dueDate:fr.dueDate,status:'offen',routing:'both'},
    {id:'oldAlarm',calEventId:'alarm',title:fr.title,dueDate:fr.dueDate,status:'offen'},
    {id:'oldWrong',calEventId:'wrong',title:fr.title,dueDate:fr.dueDate,status:'offen'},
    {id:'oldTime',calEventId:'time',title:fr.title,dueDate:fr.dueDate,dueTime:'09:00',status:'offen'},
    {id:'oldEdited',calEventId:'changed',title:fr.title,dueDate:fr.dueDate,status:'offen'},
    {id:'oldOrigin',calEventId:'unknown',title:fr.title,dueDate:fr.dueDate,status:'offen'}
  ];
  db.prepare('UPDATE cases SET stammdaten_json=? WHERE id=?').run(JSON.stringify({fristen:[fr,...legacy]}),caseId);
  insert('nineTask',{kind:'task',deadline:true,managed:false});
  db.exec("UPDATE todos SET source_id='old' WHERE id='nineTask'");
  for (const {calEventId:id} of legacy) {
    let raw=insert(id,{managed:false,deadline:true,extra:id==='alarm'?alarm:[]})
      .replace('DTSTART;VALUE=DATE:20400304','DTSTART:20400304T090000')
      .replace('DTEND;VALUE=DATE:20400305','DTEND:20400304T093000')
      .replace('TRANSP:TRANSPARENT\r\n','');
    if(id==='wrong')raw=raw.replace('T093000','T094500');
    if(id==='unknown')raw=raw.replace('Betreuungsbuero-Dokumentenassistent','Other');
    if(id==='changed'){
      raw=raw.replace('Sonstige Frist','Von Hand');
      db.exec("UPDATE calendar_events SET description='Kategorie: Von Hand' WHERE id='changed'");
    }
    const etag=store(link(id),raw);
    db.prepare("UPDATE calendar_events SET start_at='2040-03-04T09:00',end_at='2040-03-04T09:30',all_day=0,external_etag=? WHERE id=?").run(etag,id);
  }
  const old=remote.get(link('nine')).raw,oldFr=readFr();
  const prior=await getPlan(),nine=row(prior,'nine');
  assert.equal(nine.action,'convert',nine.reason);
  assert.equal(nine.before.startAt,'2040-03-04T09:00:00');
  assert.equal(nine.after.allDay,true);
  assert.equal(nine.after.free,true);
  assert.equal(nine.after.endAt,'2040-03-05T00:00:00');
  assert.equal(row(prior,'nineTask','task').action,'review');
  for(const id of ['time','alarm','wrong','changed','unknown'])assert.equal(row(prior,id).action,'review',id);
  const r=await service.prepare(admin,select(prior,key('nine'))), before=writes.length;
  assert.equal(links.local('event','nine').all_day,0);
  assert.equal(remote.get(link('nine')).raw,old);
  const done=await service.execute(admin,command(r));
  assert.equal(done.phase,'complete',JSON.stringify(done));
  assert.equal(writes.length,before+1);
  assert.equal(links.local('event','nine').all_day,1);
  assert.equal(links.get('event','nine').managed,1);
  assert.equal(readFr()[1].calendarPlan,1);
  assert.equal(readFr()[1].todoId,'nineTask');
  assert.equal(readFr()[1].dueDate,fr.dueDate);
  assert.deepEqual(done.verification.applied,done.verification.before);
  const raw=remote.get(link('nine')).raw;
  assert.match(raw,/TRANSP:TRANSPARENT/);
  assert.match(raw,/DTSTART;VALUE=DATE:20400304/);
  assert.match(raw,/DTEND;VALUE=DATE:20400305/);
  assert.doesNotMatch(raw,/T09[03]000/);
  const compared=await getPlan();
  assert.equal(row(compared,'nine').action,'keep',row(compared,'nine').reason);
  assert.equal(row(compared,'nineTask','task').action,'remove');
  assert.equal((await service.execute(admin,command(r,'rollback'),true)).phase,'restored');
  assert.equal(remote.get(link('nine')).raw,old);
  assert.equal(links.local('event','nine').start_at,'2040-03-04T09:00');
  assert.equal(links.local('event','nine').all_day,0);
  assert.equal(links.get('event','nine'),undefined);
  assert.deepEqual(readFr(),oldFr);
});

test('CLI – nummerierte Nutzersichten beachten private Einträge und Fallfreigaben',()=>{
  const {audit}=require('../scripts/calendar-cleanup-audit.cjs');
  const p=audit(db,'2040-03-04');
  const e=p.targets.find(t=>t.kind==='event' && t.provider==='nextcloud');
  assert.ok(e.window.oldNine>=1);
  const a=p.views.find(v=>v.target===e.target && v.user===1), b=p.views.find(v=>v.target===e.target && v.user===2);
  assert.equal(a.remote+1,b.remote);
  assert.ok(!p.views.some(v=>v.user===3));
  assert.doesNotMatch(JSON.stringify(p),/case-1|Fall Testfall|conn-1|calendar\.invalid|secret|Originaltext/);
});
test('25 – interne Speicherung ausgeschaltet, Warnung verändert und verlorener Alarm stoppen Eingriffe',async()=>{
  const preferences=require('../src/modules/calendar/source-preferences').create(db);
  const source=preferences.get(admin);
  const p=await getPlan(),r=await service.prepare(admin,select(p,key('remove','task'))),n=writes.length;
  preferences.save(admin,{...source,localTasks:false,defaultTasks:{connectionId:conn,calendarRef:urls.task}});
  assert.equal(row(await getPlan(),'remove','task').action,'review');
  assert.equal((await service.execute(admin,command(r))).items[0].status,'conflict');
  preferences.save(admin,source);
  insert('warnings');
  const warn=await service.prepare(admin,select(await getPlan(),key('warnings')));
  db.exec("INSERT INTO calendar_reminder_settings VALUES (1,'{}',1,1,'2039-10-10')");
  assert.equal((await service.execute(admin,command(warn))).items[0].status,'conflict');
  db.exec("DELETE FROM calendar_reminder_settings");
  assert.equal(writes.length,n);
  insert('alarmLoss',{extra:alarm});
  const capture=await service.prepare(admin,select(await getPlan(),key('alarmLoss')));
  hook=(_url,opts)=>{opts.body=opts.body.replace(alarm.join('\r\n'),'');};
  const halted=await service.execute(admin,command(capture));
  hook=null;
  assert.equal(halted.phase,'stopped');
  assert.equal(halted.items[0].status,'uncertain');
  assert.equal(writes.length,n+1);
});
test('Anbieter – Textkorrektur nur mit Versionsschutz, niemals Kalenderwechsel oder Entfernen über JSON-APIs',async()=>{
  const mock=global.fetch;
  try {
    for(const name of ['google','microsoft']) {
      const ms=name==='microsoft';
      const calls=[],ent=ms?{id:'ext',subject:'Alt',body:{content:'Alt',contentType:'text'},isOrganizer:true,showAs:'busy',
        start:{dateTime:'2040-01-03T10:00:00',timeZone:'UTC'},end:{dateTime:'2040-01-03T11:00:00',timeZone:'UTC'}}:
        {id:'ext',summary:'Alt',description:'Alt',start:{dateTime:'2040-01-03T10:00:00Z'},end:{dateTime:'2040-01-03T11:00:00Z'}};
      const item={kind:'event',conn:{provider:name,access_token_encrypted:encrypt('fake')},row:{external_uid:'ext',calendar_ref:'selected'}};
      const v='"v1"';
      global.fetch=async (url,opts)=>{
        calls.push(opts);
        assert.match(url,/\/calendars\/selected\/events\/ext$/);
        assert.equal(opts.headers.Authorization,'Bearer fake');
        if(opts.method==='PATCH') {
          assert.equal(opts.headers['If-Match'],v);
          Object.assign(ent,JSON.parse(opts.body));
        } else assert.equal(opts.method,'GET');
        return new Response(JSON.stringify(ent),{headers:{etag:v}});
      };
      const first=await provider.read(item);
      assert.equal(first.restorable,false);
      await assert.rejects(provider.write(item,first,null));
      await provider.write(item,first,{title:'Neu',description:'Neu'});
      assert.equal((await provider.read(item)).value.title,'Neu');
      ent.attendees=[{}];
      assert.equal((await provider.read(item)).writable,false);
      assert.equal(calls.filter(c=>c.method==='PATCH').length,1);
    }
    await assert.rejects(provider.read({kind:'event',conn:{provider:'nextcloud'},row:{external_uid:'abc',calendar_ref:urls.event,external_href:'https://else.invalid/abc.ics'}}));
  } finally {global.fetch=mock;}
});
