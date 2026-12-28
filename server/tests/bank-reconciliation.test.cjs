'use strict';
// Separate SQLite fixture with synthetic records only. No account login, submission or live gateway.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {randomBytes} = require('node:crypto');
const {once} = require('node:events');
const root = fs.mkdtempSync(join(tmpdir(), 'bank-review-'));
Object.assign(process.env, {
  DB_PATH: join(root,'source.sqlite'), RUNTIME_ROOT: root, DOCUMENTS_DATA_ROOT: join(root,'docs'),
  OUTPUTS_DIR: join(root,'output'), ENCRYPTION_KEY: randomBytes(32).toString('hex'), DEMO_PACKAGE_BUILD: '0'
});
const db = require('../src/database');
const express = require('express');
const hibiscus = require('../src/integrations/banking/hibiscus');
const {requireOnlineMode} = require('../src/middleware/authentication');
const {DEMO_CASES} = require('../src/modules/demo/data-identities');
const gateway = 'hibiscus-gateway', file = 'datei-import';
let writes = 0;
for (const name of Object.keys(hibiscus)) {
  if (typeof hibiscus[name] === 'function') hibiscus[name] = () => { writes++; throw Error('External call forbidden'); };
}
hibiscus.umsaetze = async () => [];
hibiscus.konten = async () => [];
const bank = require('../src/modules/finance/bank-routes');
const app = express();
let actor, server;
app.use(express.json());
app.use((req,res,next) => { req.session = actor; next(); });
app.use('/bank',requireOnlineMode,bank);
app.use((error,_req,res,next)=>{
  if(error.message==='synthetic failure') return res.status(500).json({error:'rollback'});
  next(error);
});
const full = {userId:91, mode:'online',canEditFinance:true,canViewFinance:true,canManageBankConnections:true,
  canViewCases:true,canEditCases:true,canViewBankData:true};
const makeIban = n => {
  const bban = '00000000' + String(n).padStart(10,'0');
  return 'DE' + String(98n - BigInt(bban+'131400')%97n).padStart(2,'0') + bban;
};
const [first,other,recipient,office] = [1,2,3,4].map(makeIban);
const statement = (iban=first,count=1) => [':20:Probe',':25:'+iban,':28C:1/1',':60F:C261001EUR100,00',
  ...Array(count).fill(':61:2610021002D20,00NTRFNONREF\n:86:Beleg'),':62F:C261002EUR40,00','-}'].join('\n');
const camt = iban => '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><Stmt><Acct><Id><IBAN>'+iban+
  '</IBAN></Id></Acct><Ntry><Amt Ccy="EUR">5.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts>'+
  '<BookgDt><Dt>2026-10-02</Dt></BookgDt><NtryDtls><TxDtls><RmtInf><Ustrd>Test</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry></Stmt></Document>';
const post = async (target,body) => {
  const reply=await fetch('http://127.0.0.1:'+server.address().port+'/bank/'+target,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
    signal:AbortSignal.timeout(4000),redirect:'error'
  });
  return {status:reply.status,body:await reply.json()};
};
const upload = (text=statement(),iban='') => post('import-file',{text,iban});
const nrows = () => db.prepare('SELECT count(*) n FROM bank_transactions').get().n;
const state = () => db.prepare('SELECT id,status,matched_tx_id FROM bank_payment_orders ORDER BY id').all();
const sync = () => bank._test.doSync(14);
const executed = () => state().filter(r=>r.status==='ausgefuehrt').length;
function insert(table,record){
  const keys=Object.keys(record);
  db.prepare('INSERT INTO '+table+' ('+keys.join(',')+') VALUES ('+keys.map(k=>'@'+k).join(',')+')').run(record);
}
function order(id='one',extra={}){
  insert('bank_payment_orders',{id,case_id:'A',konto_iban:first,empfaenger_iban:recipient,empfaenger_name:'Probe',
    betrag_cents:1234,zweck:'Probe',end_to_end_id:id==='one'?'BBTEST01':'BBTEST02',
    hibiscus_auftrag_id:id==='one'?'P1':'P2',status:'eingereicht',submitted_at:'2026-10-01 10:11:12',
    approved_by:91,approved_at:'2026-10-01 09:11:12',...extra});
}
function debit(n=1,extra={}){
  insert('bank_transactions',{id:'t'+n,connection_id:gateway,account_iban:first,booking_date:'2026-10-02',value_date:'2026-10-02',
    counterparty_iban:recipient,purpose:'EREF+BBTEST01',currency:'EUR',amount:-12.34,hibiscus_id:String(n),dedupe_hash:'hx:'+n,...extra});
}
function reset(){
  actor={...full};
  db.exec('DELETE FROM finance_transactions;DELETE FROM finance_statements;DELETE FROM bank_transactions;'+
    'DELETE FROM bank_payment_orders;DELETE FROM bank_accounts_discovered;DELETE FROM case_access;DELETE FROM cases;DELETE FROM users');
  for(const id of [91,92])insert('users',{id,username:'probe'+id,password_hash:'disabled',active:1,allow_online:1,
    permissions_json:JSON.stringify({online:{manageBankConnections:true}})});
  for(const [id,owner_user_id,iban] of [['A',91,first],['B',92,other]])
    insert('cases',{id,owner_user_id,label:'Test '+id,stammdaten_json:JSON.stringify({banks:[{iban}]})});
  insert('bank_accounts_discovered',{id:'acct',connection_id:gateway,iban:first,hibiscus_id:'7'});
}
test.before(async()=>{
  server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
});
test.after(async()=>{
  if(server){server.close();server.closeAllConnections();await once(server,'close');}
  db.close();fs.rmSync(root,{recursive:true,force:true});assert.equal(writes,0);
});
test.beforeEach(reset);
test('Unambiguous gateway reference and exact cents settle once on repeated sync',async()=>{
  order();debit();await sync();
  assert.deepEqual(state(),[{id:'one',status:'ausgefuehrt',matched_tx_id:'t1'}]);
  await sync();assert.equal(executed(),1);
});
test('Three genuine MT940 lines survive, reimport is idempotent and a CAMT file remains usable',async()=>{
  const text=statement(first,3);
  assert.equal((await upload(text)).body.neu,3);
  assert.equal((await upload(text)).body.uebersprungen,3);
  assert.equal((await upload(camt(first))).body.neu,1);assert.equal(nrows(),4);
});
test('One debit is never used by two submitted orders',async()=>{
  order();order('two');debit();await sync();assert.equal(executed(),0);
});
test('Two plausible debits for one order stay unresolved',async()=>{
  order();debit();debit(2);await sync();assert.equal(executed(),0);
});
test('Existing matches remain reserved even if their original order is not open',async()=>{
  order();order('two',{status:'ausgefuehrt',matched_tx_id:'t1'});debit();await sync();assert.equal(executed(),1);
});
test('A credit or wrong amount cannot prove execution via a matching substring',async()=>{
  order();debit(1,{amount:12.34});await sync();assert.equal(executed(),0);
});
test('A transaction on day 15 cannot prove execution',async()=>{
  order();debit(1,{booking_date:'2026-10-16',purpose:''});await sync();assert.equal(executed(),0);
});
test('Wildcard-like references and free JSON strings do not prove execution',async()=>{
  order('one',{end_to_end_id:'BB%T0_'});debit(1,{amount:-5,purpose:'',raw_json:'{"memo":"BBTEST01"}'});
  await sync();assert.equal(executed(),0);
});
test('A file transaction cannot confirm submission to the gateway',async()=>{
  order();debit(1,{connection_id:file,hibiscus_id:''});await sync();assert.equal(executed(),0);
});
test('An online user lacking bank management cannot import a file',async()=>{
  actor.canManageBankConnections=false;
  db.exec("UPDATE users SET permissions_json='{}' WHERE id=91");
  assert.equal((await upload()).status,403);assert.equal(nrows(),0);
});
test('Read-only case access cannot import foreign statements',async()=>{
  actor.userId=92;insert('case_access',{user_id:92,case_id:'A',level:'read'});
  assert.equal((await upload()).status,403);assert.equal(nrows(),0);
});
test('Missing access to the second account aborts a complete multi-account import',async()=>{
  const reply=await upload(statement(first)+'\n'+statement(other));
  assert.equal(reply.status,403);assert.equal(nrows(),0);
});
test('Account supplied by caller cannot override an account declared by the statement',async()=>{
  const reply=await upload(statement(other),first);
  assert.equal(reply.status,400);assert.equal(nrows(),0);
});
test('A normalized gateway response with an exact customer reference settles only the intended order',async()=>{
  order();
  const response=hibiscus._internal.normUmsatz({
    id:17,konto_id:7,datum:'02.10.2026',valuta:'02.10.2026',betrag:'-12,34',empfaenger_konto:recipient,
    empfaenger_name:'Probe',zweck:'Beleg',customer_ref:'BBTEST01'
  });
  const original=hibiscus.umsaetze;
  try {
    hibiscus.umsaetze=async(_config,id)=>{assert.equal(id,'7');return [response];};
    assert.equal((await sync()).neu,1);assert.equal((await sync()).neu,0);
    assert.equal(nrows(),1);assert.equal(executed(),1);
    assert.equal(state()[0].matched_tx_id,db.prepare('SELECT id FROM bank_transactions').get().id);
  } finally { hibiscus.umsaetze=original; }
});
test('Day 14, recurring BR reference and validated fallback hash work without a transaction ID',async()=>{
  order('one',{end_to_end_id:'BRTEST01',termin:'2026-10-15'});
  const hash=bank._test.contentHash({accountIban:first,datum:'2026-10-15',betrag:-12.34,zweck:'Probe',gegenName:''});
  debit(1,{booking_date:'2026-10-15',value_date:'2026-10-15',purpose:'Probe',hibiscus_id:'',dedupe_hash:hash,
    raw_json:JSON.stringify({endToEndId:'BRTEST01',betrag:-12.34,kontoId:'7'})});
  await sync();assert.equal(executed(),1);
});
test('Two independent settlements do not depend on insertion order',async()=>{
  order('two',{betrag_cents:500});order();
  debit();debit(2,{amount:-5,purpose:'BBTEST02'});
  await sync();assert.deepEqual(state().map(r=>r.matched_tx_id),['t1','t2']);
});
test('A rollback of the second status change leaves both orders untouched',async()=>{
  order();order('two',{betrag_cents:500});
  debit();debit(2,{amount:-5,purpose:'BBTEST02'});
  db.exec(`CREATE TEMP TRIGGER fail_second BEFORE UPDATE ON bank_payment_orders
    WHEN EXISTS(SELECT 1 FROM bank_payment_orders WHERE status='ausgefuehrt')
    BEGIN SELECT RAISE(ABORT,'synthetic failure'); END`);
  try { await assert.rejects(sync(),/synthetic failure/);assert.equal(executed(),0); }
  finally { db.exec('DROP TRIGGER fail_second'); }
});
for(const [name,change] of Object.entries({
  missing:{purpose:''},substring:{purpose:'XBBTEST01Y'},lowercase:{purpose:'bbtest01'},
  unstructured:{purpose:'',raw_json:'{"memo":"BBTEST01"}'},invalid:{raw_json:'{'},
  duplicateKey:{raw_json:'{"kundenref":"other","kundenref":"BBTEST01"}'},
  contradictory:{raw_json:'{"kundenref":"BBTEST02"}'},anotherAccount:{raw_json:'{"kontoId":"8"}'},
  staleAmount:{raw_json:'{"betrag":-9}'},conflictingPayee:{raw_json:'{"gegenIban":""}'},
  anotherPurpose:{raw_json:'{"zweck":"other"}'},wrongHash:{dedupe_hash:'hx:99'},
  wrongPayer:{account_iban:other},wrongPayee:{counterparty_iban:other},noPayee:{counterparty_iban:''},
  fractional:{amount:-12.341},foreignCurrency:{currency:'USD'},before:{booking_date:'2026-09-30'},
  after:{booking_date:'2026-10-16'},invalidDate:{booking_date:'2026-09-31'},invalidValueDate:{value_date:'2026-02-29'}
})){
  test('Rejects weak or contradictory debit evidence: '+name,async()=>{
    order();debit(1,change);await sync();assert.equal(executed(),0);
  });
}
for(const [name,change] of Object.entries({
  batch:{hibiscus_auftrag_id:'S:7'},batchDetail:{status_detail:'Teil einer Sammelüberweisung'},
  gatewayError:{status_detail:'Einreichung fehlgeschlagen'},absentProvider:{hibiscus_auftrag_id:''},
  unapproved:{approved_by:null},premature:{approved_at:'2026-10-01 11:00:00'},
  missingSubmission:{submitted_at:null},invalidSubmission:{submitted_at:'2026-09-31 10:11:12'},
  early:{termin:'2026-10-03'},detached:{case_id:'B'},staleLink:{matched_tx_id:'old'}
})){
  test('Rejects invalid submitted order: '+name,async()=>{
    order('one',change);debit();await sync();assert.equal(executed(),0);
  });
}
for(const key of ['end_to_end_id','hibiscus_auftrag_id']){
  test('Duplicate '+key+' prevents silent reuse across different amounts',async()=>{
    order();order('two',{betrag_cents:500,[key]:key==='end_to_end_id'?'BBTEST01':'P1'});
    debit();await sync();assert.equal(executed(),0);
  });
}
test('A duplicate provider transaction identifier across two hashes prevents confirmation',async()=>{
  order();debit();debit(2,{amount:-8,purpose:'Other',hibiscus_id:'1'});
  await sync();assert.equal(executed(),0);
});
test('An imported debit with no payee still competes with an otherwise exact match',async()=>{
  order();debit();debit(2,{connection_id:file,purpose:'',counterparty_iban:'',hibiscus_id:''});
  await sync();assert.equal(executed(),0);
});
test('Different possible payees on an otherwise identical file debit can be distinguished',async()=>{
  order();debit();debit(2,{connection_id:file,purpose:'',counterparty_iban:other,hibiscus_id:''});
  await sync();assert.equal(executed(),1);
});
test('Disabled gateway account does not settle a previously submitted order',async()=>{
  order();debit();db.exec('UPDATE bank_accounts_discovered SET enabled=0');
  await sync();assert.equal(executed(),0);
});
test('A valid case or office upload can fill a single missing IBAN and normalize grouped input',async()=>{
  assert.equal((await upload(statement().replace(':25:'+first,':25:1/1'),first)).body.neu,1);
  const formatted=first.toLowerCase().match(/.{1,4}/g).join(' ');
  assert.equal((await upload(statement(formatted),first)).body.uebersprungen,1);
  assert.equal((await upload(statement(office))).body.neu,1);assert.equal(nrows(),2);
});
test('A formatted MT940 account identifier cannot be replaced with another account',async()=>{
  const formatted=other.toLowerCase().match(/.{1,4}/g).join(' ');
  assert.equal((await upload(statement(formatted),first)).status,400);
  assert.equal((await upload(statement().replace(':25:'+first,':25:'+first+'\n:25:'+other))).status,400);
  assert.equal(nrows(),0);
});
test('A write grant on the second case authorizes both accounts until revoked',async()=>{
  insert('case_access',{user_id:91,case_id:'B',level:'write'});
  const text=statement(first)+'\n'+statement(other);
  assert.equal((await upload(text)).body.neu,2);
  assert.equal((await upload(text)).body.uebersprungen,2);
  db.exec('DELETE FROM case_access');
  const denied=await upload(text);
  assert.equal(denied.status,403);assert.equal(nrows(),2);
  assert.ok(!JSON.stringify(denied.body).includes(other));
});
test('A CAMT file with the same account in two spellings keeps legitimate duplicates',async()=>{
  const second=camt(first.toLowerCase()).match(/<Stmt>.*<\/Stmt>/)[0];
  const text=camt(first).replace('</Document>',second+'</Document>');
  assert.equal((await upload(text)).body.neu,2);
  assert.equal((await upload(text)).body.uebersprungen,2);
});
test('Multi-account CAMT with an unauthorized destination rolls back all accounts',async()=>{
  const second=camt(other).match(/<Stmt>.*<\/Stmt>/)[0];
  const text=camt(first).replace('</Document>',second+'</Document>');
  assert.equal((await upload(text)).status,403);assert.equal(nrows(),0);
});
test('An admin retains import rights on an active foreign case if the user remains an online admin',async()=>{
  db.exec('UPDATE users SET is_admin=1 WHERE id=91');
  actor={userId:91,isAdmin:true,mode:'online'};
  assert.equal((await upload(statement(other))).body.neu,1);
  db.exec('UPDATE users SET is_admin=0 WHERE id=91');
  assert.equal((await upload()).status,403);assert.equal(nrows(),1);
});
test('Global case visibility alone does not grant write access',async()=>{
  actor.canViewAllCases=true;
  assert.equal((await upload(statement(other))).status,403);assert.equal(nrows(),0);
});
test('Stale or malformed database grants cannot be expanded by a cached session',async()=>{
  const write=db.prepare('UPDATE users SET permissions_json=? WHERE id=91');
  for(const key of ['manageBankConnections','viewCases','editCases','viewFinance','editFinance','viewBankData']){
    write.run(JSON.stringify({online:{manageBankConnections:true,[key]:false}}));
    assert.equal((await upload()).status,403,key);
  }
  write.run(JSON.stringify({online:{manageBankConnections:'false'}}));
  assert.equal((await upload()).status,403);assert.equal(nrows(),0);
});
test('No import when the user is inactive, offline, unknown or switched to a local session',async()=>{
  actor.userId=93;
  assert.equal((await upload()).status,403);
  actor.userId=91;actor.mode='local';
  assert.equal((await upload()).status,403);actor.mode='online';
  db.exec('UPDATE users SET active=0 WHERE id=91');
  assert.equal((await upload()).status,403);
  db.exec('UPDATE users SET active=1,allow_online=0 WHERE id=91');
  assert.equal((await upload()).status,403);assert.equal(nrows(),0);
});
test('Manual-only account uses the named active case and its actual write grant',async()=>{
  db.exec("UPDATE cases SET stammdaten_json='{}' WHERE id='A'");
  db.exec("UPDATE bank_accounts_discovered SET case_assignment_mode='manual',manual_case_id='B'");
  assert.equal((await upload()).status,403);
  actor.userId=92;
  assert.equal((await upload()).body.neu,1);assert.equal(nrows(),1);
});
for(const [name,change] of Object.entries({
  archive:()=>db.exec("UPDATE cases SET archived=1 WHERE id='A'"),
  damaged:()=>db.exec("UPDATE cases SET stammdaten_json='{' WHERE id='A'"),
  duplicateCase:()=>db.prepare('UPDATE cases SET stammdaten_json=? WHERE id=?').run(JSON.stringify({banks:[{iban:first}]}),'B'),
  duplicateProvider:()=>insert('bank_accounts_discovered',{id:'acc2',connection_id:gateway,iban:other,hibiscus_id:'7'}),
  duplicateIban:()=>insert('bank_accounts_discovered',{id:'acc2',connection_id:gateway,iban:first,hibiscus_id:'8'}),
  manualConflict:()=>db.exec("UPDATE bank_accounts_discovered SET case_assignment_mode='manual',manual_case_id='B'"),
  officeConflict:()=>db.exec("UPDATE bank_accounts_discovered SET case_assignment_mode='manual',manual_case_id=NULL")
})){
  test('Account mapping prevents imports and settlement: '+name,async()=>{
    order();debit();change();await sync();assert.equal(executed(),0);
    assert.equal((await upload()).status,403);
    assert.equal((await post('import-office',{iban:first})).status,403);assert.equal(nrows(),1);
  });
}
test('An orphaned demo account is never reassigned to the office by default',async()=>{
  insert('cases',{id:DEMO_CASES[0].id,label:'Test',owner_user_id:91,stammdaten_json:JSON.stringify({banks:[{iban:office}]})});
  assert.equal((await upload(statement(office))).status,403);assert.equal(nrows(),0);
});
test('Only office bookings reach office finance, once and with current bank management rights',async()=>{
  assert.equal((await upload(statement(office))).body.neu,1);
  assert.equal((await post('import-office',{iban:first})).status,403);
  assert.equal((await post('import-office',{iban:office})).status,201);
  assert.equal((await post('import-office',{iban:office})).body.dubletten,1);
  db.exec("UPDATE users SET permissions_json='{}' WHERE id=91");
  assert.equal((await post('import-office',{iban:office})).status,403);
  assert.equal(db.prepare('SELECT count(*) n FROM finance_statements').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM finance_transactions').get().n,1);
});
test('A debit with an existing ledger link remains available for review only',async()=>{
  order();debit();insert('finance_transactions',{id:'ledger',bank_tx_hash:'hx:1'});
  await sync();assert.equal(executed(),0);
});
test('Duplicate JSON keys cannot hide an account assignment or a withdrawn grant',async()=>{
  db.prepare("UPDATE users SET permissions_json=? WHERE id=91")
    .run('{"online":{"manageBankConnections":false,"manageBankConnections":true}}');
  assert.equal((await upload()).status,403);reset();
  db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='A'")
    .run('{"banks":[{"iban":"'+other+'","iban":"'+first+'"}]}');
  assert.equal((await upload()).status,403);assert.equal(nrows(),0);
});
test('Two CAMT account identifiers in one block are rejected before any booking',async()=>{
  const text=camt(first).replace('</IBAN>','</IBAN><IBAN>'+other+'</IBAN>');
  assert.equal((await upload(text)).status,400);assert.equal(nrows(),0);
});
test('A failed SQLite insert rolls back every imported line and office statement header',async()=>{
  db.exec(`CREATE TEMP TRIGGER fail_upload BEFORE INSERT ON bank_transactions
    WHEN EXISTS(SELECT 1 FROM bank_transactions) BEGIN SELECT RAISE(ABORT,'synthetic failure'); END`);
  try { assert.equal((await upload(statement(first,3))).status,500);assert.equal(nrows(),0); }
  finally { db.exec('DROP TRIGGER fail_upload'); }
  assert.equal((await upload(statement(office))).body.neu,1);
  db.exec(`CREATE TEMP TRIGGER fail_ledger BEFORE INSERT ON finance_transactions
    BEGIN SELECT RAISE(ABORT,'synthetic failure'); END`);
  try {
    assert.equal((await post('import-office',{iban:office})).status,500);
    assert.equal(db.prepare('SELECT count(*) n FROM finance_statements').get().n,0);
  } finally { db.exec('DROP TRIGGER fail_ledger'); }
});
