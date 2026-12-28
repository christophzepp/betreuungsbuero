'use strict';
// Ohne Argumente nur temporäre Testdaten. Die Kopienprüfung lädt weder App noch Datenbank-Singleton.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomUUID, randomBytes, createHash, X509Certificate} = require('node:crypto');
const {execFileSync, spawnSync} = require('node:child_process');
const Database = require('better-sqlite3');
const {sealDocument, openDocument} = require('../src/security/crypto');
const {hash} = require('../src/modules/ebo/exchange');
const client = require('../src/modules/ebo/lab-client');

function inspect(db) {
  assert.deepEqual(db.pragma('integrity_check'), [{integrity_check:'ok'}]);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'ebo_*' ORDER BY name")
    .pluck().all(), ['ebo_control','ebo_files','ebo_jobs','ebo_messages','ebo_profiles']);
  const digest = createHash('sha256');
  const record = (...values) => digest.update(JSON.stringify(values) + '\n');
  const stats = {profiles:0, controls:0, certificates:0, messages:0, files:0, originals:0, receipts:0,
    signatureChecks:0, jobs:0, proofs:0, testCopies:0, cases:0, documents:0, tasks:0, deadlines:0};
  const users = new Set(db.prepare('SELECT id FROM users').pluck().all());
  const messages = new Map(), cases = new Set(), copies = new Set();
  function decode(row, binding) {
    const bytes = openDocument(row.payload, binding);
    record(binding, hash(row.payload), hash(bytes));
    return JSON.parse(bytes.toString('utf8'));
  }
  for (const r of db.prepare('SELECT * FROM ebo_profiles ORDER BY user_id').iterate()) {
    assert.ok(users.has(r.user_id));
    const profile = decode(r,'ebo:profile:'+r.user_id+':'+r.revision);
    assert.equal(typeof profile.from,'string');
    stats.profiles++;
  }
  for (const r of db.prepare('SELECT * FROM ebo_control ORDER BY user_id').iterate()) {
    const settings = decode(r,JSON.stringify(['ebo:control',r.user_id,r.revision]));
    assert.ok(typeof settings.auto==='boolean' && Number.isInteger(settings.minutes) &&
      settings.minutes>=15 && settings.minutes<=1440 && Array.isArray(settings.certs));
    for (const cert of settings.certs) {
      const der = Buffer.from(cert.data,'base64');
      assert.ok(new X509Certificate(der).raw.equals(der));
      stats.certificates++;
    }
    stats.controls++;
  }
  const file = db.prepare('SELECT payload FROM ebo_files WHERE message_id=? AND id=?');
  for (const r of db.prepare('SELECT * FROM ebo_messages ORDER BY id').iterate()) {
    const message = decode(r,JSON.stringify(['ebo:message',r.user_id,r.id,r.kind,r.case_id,r.revision,r.updated,r.dedup]));
    const descriptors = new Map();
    for (const f of message.files) {
      assert.ok(!descriptors.has(f.id));
      descriptors.set(f.id,f);
      const binding = 'ebo:file:'+r.user_id+':'+r.id+':'+f.id;
      const stored = file.get(r.id,f.id);
      assert.ok(stored);
      const data = openDocument(stored.payload,binding);
      assert.equal(data.length,f.size);
      assert.equal(hash(data),f.sha256);
      record(binding,hash(stored.payload),f.size,f.sha256);
      stats.files++;
      if (f.original) stats.originals++;
      if (f.receipt) stats.receipts++;
    }
    for (const [id, check] of Object.entries(message.signatureChecks || {})) {
      assert.equal(id,check.signature || check.document);
      assert.equal(descriptors.get(check.document).sha256,check.sha256);
      assert.equal(check.signature ? descriptors.get(check.signature).sha256 : '',check.signatureHash);
      assert.ok(typeof check.report==='string' && Array.isArray(check.signatures));
      stats.signatureChecks++;
    }
    if (r.case_id) cases.add(r.case_id);
    messages.set(r.id,{...message,owner:r.user_id,caseId:r.case_id,kind:r.kind,id:r.id,descriptors});
    stats.messages++;
  }
  assert.equal(stats.files,db.prepare('SELECT count(*) FROM ebo_files').pluck().get());
  for (const e of messages.values()) {
    for (const id of [e.replyId,e.eebReplyId,e.labSourceId].filter(Boolean)) {
      assert.equal(messages.get(id)?.owner,e.owner);
    }
    if (e.eebReplyId) assert.equal(messages.get(e.eebReplyId).replyId,e.id);
  }
  for (const r of db.prepare('SELECT * FROM ebo_jobs ORDER BY message_id').iterate()) {
    const job = decode(r,JSON.stringify(['ebo:lab',r.user_id,r.message_id,r.state,r.due,r.revision]));
    const entry = messages.get(r.message_id);
    assert.equal(entry.owner,r.user_id);
    assert.equal(entry.kind,'prepared');
    assert.equal(job.history.at(-1).state,r.state);
    assert.ok(Number.isInteger(job.attempts) && job.attempts>=0);
    if (job.proof) { client.verify(entry,job.proof); stats.proofs++; }
    if (r.state==='ready' || r.state==='collected') assert.ok(job.proof);
    if (r.state==='collected') {
      const copy = messages.get(job.inboxId);
      assert.ok(copy?.simulation && copy.kind==='inbox' && copy.owner===entry.owner &&
        copy.caseId===entry.caseId && copy.labSourceId===entry.id && copy.messageId===entry.messageId);
      const contents = e => e.files.filter(f=>!f.receipt).map(f=>[f.name,f.sha256,f.size]);
      assert.deepEqual(contents(copy),contents(entry));
      copies.add(copy.id);
      stats.testCopies++;
    }
    stats.jobs++;
  }
  for (const e of messages.values()) if(e.simulation || e.labSourceId) assert.ok(copies.has(e.id));
  for (const id of [...cases].sort()) {
    const row = db.prepare('SELECT id,archived,owner_user_id,stammdaten_json FROM cases WHERE id=?').get(id);
    assert.ok(row);
    record('case',row.id,row.archived,row.owner_user_id);
    stats.cases++;
    for (const deadline of JSON.parse(row.stammdaten_json).fristen || []) {
      if (deadline?.sourceModule!=='ebo') continue;
      assert.equal(messages.get(deadline.sourceId)?.caseId,id);
      record('deadline',deadline);
      stats.deadlines++;
    }
  }
  for (const row of db.prepare("SELECT * FROM todos WHERE source_module='ebo' ORDER BY id").iterate()) {
    assert.equal(messages.get(row.source_id)?.caseId,row.case_id);
    record('task',row);
    stats.tasks++;
  }
  for (const row of db.prepare("SELECT l.*,f.area,f.case_id,f.sha256,f.size FROM doc_links l "+
    "LEFT JOIN doc_files f ON f.id=l.file_id WHERE l.module='ebo' ORDER BY owner_id,slot").iterate()) {
    const message = messages.get(row.owner_id);
    const original = message.descriptors.get(row.slot);
    assert.ok(original && row.area==='case' && message.caseId===row.case_id &&
      original.sha256===row.sha256 && original.size===row.size);
    record('link',row);
    stats.documents++;
  }
  return {stats,fingerprint:digest.digest('hex')};
}

function isolated(root) {
  Object.assign(process.env,{
    RUNTIME_ROOT:root, DATA_DIR:path.join(root,'data'), DOCUMENTS_DATA_ROOT:path.join(root,'documents'),
    DB_PATH:path.join(root,'source.sqlite3'), RUNTIME_SECRETS_DIR:path.join(root,'secrets'),
    DOCUMENT_RECOVERY_KEY_FILE:path.join(root,'secrets','recovery'), OUTPUTS_DIR:path.join(root,'outputs'),
    TOTAL_BACKUP_DESTINATION:path.join(root,'backups'), DEMO_PACKAGE_BUILD:'0',
    ENCRYPTION_KEY:randomBytes(32).toString('hex'), SESSION_SECRET:randomBytes(32).toString('hex'),
    EBO_LAB:'isolated-test', EBO_LAB_HOST:'127.0.0.1', EBO_LAB_TOKEN_FILE:path.join(root,'unused'),
    EBO_LAB_DIRECTORY:path.join(root,'unused-directory'), EBO_DSS_TOKEN_FILE:''
  });
}

async function populate(db) {
  const {draft,prepare,incoming} = require('../src/modules/ebo/exchange');
  const {pack} = require('../src/modules/ebo/bundle');
  const store = require('../src/modules/ebo/store');
  const control = require('../src/modules/ebo/control');
  const lab = require('../src/modules/ebo/lab');
  const safe = require('../src/modules/ebo/safe');
  const tools = require('../src/modules/ebo/case-tools');
  const documents = require('../src/modules/documents/routes').intern;
  const moduleFiles = require('../src/modules/documents/module-files').createModuleFiles({db,documents});
  const caseId = randomUUID();
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES "+
    "(1,'testkonto1','x',1,1,1),(2,'testkonto2','x',1,1,1)");
  db.prepare("INSERT INTO cases(id,label,owner_user_id) VALUES(?,'Testakte',1)").run(caseId);
  const a = store.authorizedUser(1);
  const card = safe.registration(null,{action:'save',name:'Testbüro',street:'Testweg',houseNumber:'3',postalCode:'53111',city:'Bonn'});
  const profile = store.setProfile(1,{revision:''},{from:'Testbüro',fromSafeId:'DE.Test.Absender',
    safe:safe.registration(card,{action:'consent',version:safe.CONSENT_VERSION,confirm:true})});
  store.setProfile(2,{revision:''},{from:'Testkonto zwei',fromSafeId:''});
  // Kurzlebige öffentliche Testurkunde. Der zugehörige Schlüssel wird verworfen.
  const cert = execFileSync('openssl',['req','-new','-newkey','rsa:2048','-x509','-days','1','-nodes',
    '-keyout',os.devNull,'-subj','/CN=Recovery-Test','-outform','DER'],{stdio:['ignore','pipe','ignore']});
  const config = control.edit(1,{revision:'',action:'watch',purpose:'Intermediär',label:'LAB-Test',
    data:cert.toString('base64')},true);
  control.edit(1,{revision:config.revision,action:'schedule',minutes:30,auto:true},true);
  const doc = await require('pdf-lib').PDFDocument.create();
  doc.addPage().drawText('Synthetischer Recovery-Test');
  const pdf = Buffer.from(await doc.save());
  const packet = draft({subject:'Testpaket',to:'Testempfang',otherRef:'neu',toSafeId:'DE.Test.Empfaenger',
    files:[{name:'Antrag.pdf',bytes:pdf}]});
  const make = () => {
    const prepared = prepare({...packet.fields,files:packet.files},profile);
    return store.save(a,null,{...packet.fields,...prepared.fields},[...packet.files,prepared.file],
      'prepared',caseId);
  };
  store.save(store.authorizedUser(2),null,packet.fields,packet.files,'draft','');
  let outgoing = make();
  const second = make();
  outgoing = store.save(a,outgoing,outgoing,[...outgoing.files,
    {name:'Beleg.xml',bytes:Buffer.from('<testbeleg/>'),receipt:true}],'prepared',caseId);
  const source = outgoing.files.filter(f=>!f.receipt).map(f=>store.file(a,outgoing,f.id));
  const parsed = await incoming({files:[{name:'Original.zip',bytes:pack(source)}]});
  let inbox = store.save(a,null,parsed.fields,parsed.files,'inbox',caseId,parsed.dedup);
  const f = inbox.files.find(it=>it.name.endsWith('.pdf'));
  const check = {document:f.id,sha256:f.sha256,signature:'',signatureHash:'',signatures:[],
    mode:'offline',qesVerified:false,report:'<synthetischerPruefbericht/>'};
  inbox = store.save(a,inbox,{...inbox,signatureChecks:{[f.id]:check}},inbox.files,'inbox',caseId);
  const filed = moduleFiles.store({module:'ebo',area:'case',folders:['00 - Eingang','eBO'],ownerId:inbox.id,
    slot:f.id,caseId,filename:f.name,mimeType:'application/pdf',bytes:pdf,createdBy:1});
  assert.equal(hash(fs.readFileSync(filed.filePath)),f.sha256);
  for (const kind of ['deadline','followup']) db.transaction(()=>tools.create(a,inbox,{
    kind,caseId,revision:inbox.revision,title:'Test '+kind,dueDate:'2030-07-14',confirm:true
  }))();
  // Synthetische Belegbytes ausschließlich zur Prüfung der Speicherbindung, keine OSCI-Signaturbehauptung.
  const roles = Object.fromEntries(['originator','author','reader','addressee','manager','vhnSigner']
    .map(name=>[name,hash(name==='manager'?cert:name)]));
  const proof = {demo:true,sent:false,xjustizId:outgoing.messageId,messageId:'OSCI-DEMO-'+randomUUID(),
    creation:'2026-01-01T12:00:00Z',reception:'2026-01-01T12:00:01Z',roles,
    files:source.map(f=>({sha256:f.sha256,bytes:f.size})),evidence:{manager:cert.toString('base64'),
      store:Buffer.from('TEST EINGANG '.repeat(12)).toString('base64'),
      pickup:Buffer.from('TEST ABHOLUNG '.repeat(12)).toString('base64')}};
  for(const key of ['store','pickup'])proof.evidence[key+'Sha256']=hash(Buffer.from(proof.evidence[key],'base64'));
  for (const [entry,state] of [[outgoing,'ready'],[second,'retry']]) {
    const due = state==='ready'?0:Date.now()+60000;
    const rev = randomUUID();
    const job = {attempts:1,messageRevision:entry.revision,profileRevision:profile.revision,
      history:[{state,reason:'TEST',at:Date.now()}],...(state==='ready' && {proof})};
    const payload = sealDocument(Buffer.from(JSON.stringify(job)),JSON.stringify(['ebo:lab',1,entry.id,state,due,rev]));
    db.prepare('INSERT INTO ebo_jobs(message_id,user_id,state,due,revision,payload) VALUES(?,1,?,?,?,?)')
      .run(entry.id,state,due,rev,payload);
  }
  assert.deepEqual(lab.poll(1,true),{count:1,errors:0,waiting:false});
  assert.equal(lab.get(1,outgoing.id).state,'collected');
  assert.equal(lab.get(1,second.id).state,'retry');
  assert.throws(()=>store.get(store.authorizedUser(2),inbox.id));
  return {file:moduleFiles.resolve('ebo',inbox.id,f.id,false,caseId).filePath,hash:f.sha256};
}

function readCopy(file) {
  const db = new Database(file,{readonly:true,fileMustExist:true});
  try {
    db.pragma('query_only = ON');
    db.pragma('trusted_schema = OFF');
    return db.transaction(()=>inspect(db))();
  } finally { db.close(); }
}

function verifyCopy(source,root) {
  assert.match(process.env.ENCRYPTION_KEY || '',/^[0-9a-f]{64}$/i);
  assert.ok(path.isAbsolute(source) && fs.lstatSync(source).isFile());
  const {DATABASE_PATH} = require('../src/config/paths');
  // Auf macOS können /var und /private/var dieselbe Datenbank bezeichnen.
  const live=fs.statSync(DATABASE_PATH,{throwIfNoEntry:false});
  const candidate=fs.statSync(source);
  assert.ok(!live||live.dev!==candidate.dev||live.ino!==candidate.ino);
  const detached = () => {
    for (const suffix of ['-wal','-shm','-journal']) assert.ok(!fs.existsSync(source+suffix));
    const stat = fs.lstatSync(source);
    assert.ok(stat.isFile() && stat.nlink===1);
    return [stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs];
  };
  const initial = detached();
  const copy = path.join(root,'inspection-'+randomUUID()+'.sqlite3');
  fs.copyFileSync(source,copy,fs.constants.COPYFILE_EXCL);
  assert.deepEqual(detached(),initial);
  return readCopy(copy);
}

function exerciseCopyCli(snapshot,expected) {
  const before = fs.statSync(snapshot);
  const check = (key,file=snapshot) => spawnSync(process.execPath,[__filename,'--verify-copy',file],
    {encoding:'utf8',env:{...process.env,ENCRYPTION_KEY:key}});
  const result = check(process.env.ENCRYPTION_KEY);
  assert.equal(result.status,0);
  assert.deepEqual(JSON.parse(result.stdout),{ok:true,readOnly:true,...expected.stats});
  assert.equal(check(randomBytes(32).toString('hex')).status,1);
  assert.equal(check(process.env.ENCRYPTION_KEY,process.env.DB_PATH).status,1);
  fs.writeFileSync(snapshot+'-wal','synthetischer Test',{flag:'wx'});
  try { assert.equal(check(process.env.ENCRYPTION_KEY).status,1); }
  finally { fs.unlinkSync(snapshot+'-wal'); }
  const after = fs.statSync(snapshot);
  assert.equal(after.mtimeMs,before.mtimeMs);
  assert.equal(after.size,before.size);
}

// Der separate Abrufspeicher ist kein Teil der Büro-DB. Seine ausstehende Bestätigung
// und Sperrzeit müssen auch dann erhalten bleiben, wenn die Quelle später bestätigt wird.
async function exercisePickup(root) {
  const {openPickupStore} = require('../src/modules/ebo/pickup-store');
  const filename = path.join(root,'pickup.sqlite3');
  const backup = path.join(root,'pickup-copy.sqlite3');
  const restored = path.join(root,'pickup-restored.sqlite3');
  const mailbox = 'de.test.abruf';
  const now = () => 1_000;
  const lease = {token:randomUUID(),at:now()};
  const store = openPickupStore({filename,userId:1,now});
  const records = [];
  try {
    assert.ok(store.compareLease(mailbox,null,lease));
    for (const acknowledged of [false,true]) {
      const original = randomBytes(128), payload = randomBytes(32), evidence = randomBytes(64);
      const meta = {mailbox,id:randomUUID(),recipientId:mailbox,readerId:'Testleser',authorId:'Testautor',
        senderId:'Testsender',size:original.length,sha256:hash(original)};
      const payloadHash = hash(payload), evidenceHash = hash(evidence);
      const digest = hash(JSON.stringify([meta,payloadHash,evidenceHash]));
      const row = {...meta,original,payload,evidence,payloadHash,evidenceHash,digest,acknowledged:false};
      assert.ok(store.save(row,lease.token));
      if (acknowledged) assert.ok(store.confirm({...meta,key:digest},lease.token));
      records.push({...row,acknowledged});
    }
    const source = new Database(filename,{readonly:true,fileMustExist:true});
    try { await source.backup(backup); } finally { source.close(); }
    assert.ok(store.confirm({...records[0],key:records[0].digest},lease.token));
    assert.deepEqual(store.pending(mailbox),[]);
  } finally { store.close(); }
  fs.copyFileSync(backup,restored,fs.constants.COPYFILE_EXCL);
  fs.chmodSync(restored,0o600);
  const recovered = openPickupStore({filename:restored,userId:1,now});
  try {
    assert.deepEqual(recovered.readLease(mailbox),lease);
    for (const record of records) assert.deepEqual(recovered.get(mailbox,record.id),record);
    assert.deepEqual(recovered.pending(mailbox),[{id:records[0].id,digest:records[0].digest}]);
    assert.ok(recovered.confirm({...records[0],key:records[0].digest},lease.token));
    assert.deepEqual(recovered.pending(mailbox),[]);
  } finally { recovered.close(); }
}

async function exercise(root) {
  isolated(root);
  const db = require('../src/database');
  const snapshot = path.join(root,'backup.sqlite3');
  const restored = path.join(root,'restored.sqlite3');
  const attachment = path.join(root,'attachment.bin');
  let expected, external;
  try {
    assert.equal(db.name,process.env.DB_PATH);
    db.pragma('wal_autocheckpoint = 0');
    external = await populate(db);
    expected = inspect(db);
    for (const count of Object.values(expected.stats)) assert.ok(count>0);
    assert.equal(expected.stats.profiles,2);
    assert.equal(expected.stats.jobs,2);
    assert.ok(fs.statSync(db.name+'-wal').size>0);
    await db.backup(snapshot);
    fs.copyFileSync(external.file,attachment,fs.constants.COPYFILE_EXCL);
    // Nachträgliche Änderung der Quelle darf die Sicherung nicht verändern.
    db.prepare('DELETE FROM ebo_profiles WHERE user_id=2').run();
    assert.notEqual(inspect(db).fingerprint,expected.fingerprint);
  } finally { db.close(); }
  assert.deepEqual(verifyCopy(snapshot,root),expected);
  exerciseCopyCli(snapshot,expected);
  const backup = new Database(snapshot,{readonly:true,fileMustExist:true});
  try { await backup.backup(restored); } finally { backup.close(); }
  assert.deepEqual(readCopy(restored),expected);
  const restoredFile = path.join(root,'restored-document.bin');
  fs.copyFileSync(attachment,restoredFile,fs.constants.COPYFILE_EXCL);
  assert.equal(hash(fs.readFileSync(restoredFile)),external.hash);

  const key = process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('hex');
  try { assert.throws(()=>readCopy(restored)); } finally { process.env.ENCRYPTION_KEY = key; }
  const mutations = [
    ...['ebo_profiles','ebo_messages','ebo_files','ebo_control','ebo_jobs']
      .map(table=>'UPDATE '+table+' SET payload=zeroblob(length(payload))'),
    'DELETE FROM ebo_files WHERE rowid=(SELECT min(rowid) FROM ebo_files)',
    'UPDATE ebo_jobs SET due=due+1',
    "UPDATE doc_links SET slot='fehlt' WHERE module='ebo'",
    "UPDATE todos SET done=1-done WHERE source_module='ebo'",
    "UPDATE cases SET stammdaten_json='{}'",
    'DELETE FROM ebo_profiles WHERE user_id=2'
  ];
  const altered = new Database(restored,{fileMustExist:true});
  try {
    for (const sql of mutations) {
      altered.exec('BEGIN');
      try {
        assert.ok(altered.prepare(sql).run().changes>0);
        assert.throws(()=>assert.deepEqual(inspect(altered),expected));
      } finally { altered.exec('ROLLBACK'); }
    }
  } finally { altered.close(); }
  assert.deepEqual(readCopy(restored),expected);
  await exercisePickup(root);
  return {ok:true,synthetic:true,restored:true,negativeChecks:mutations.length+4,pickupDeliveries:2,...expected.stats};
}

async function run() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'qa-ebo-recovery-'));
  try {
    const args = process.argv.slice(2);
    if (!args.length) console.log(JSON.stringify(await exercise(root)));
    else if (args.length===2 && args[0]==='--verify-copy') {
      const result = verifyCopy(args[1],root);
      console.log(JSON.stringify({ok:true,readOnly:true,...result.stats}));
    } else throw new Error('Unbekannter Aufruf.');
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
}

run().catch(error=>{
  console.error('eBO-Wiederherstellungsprüfung fehlgeschlagen.');
  if (process.argv.length===2) console.error(error.stack);
  process.exitCode = 1;
});
