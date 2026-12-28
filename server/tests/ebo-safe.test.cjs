'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { InputError } = require('../src/modules/ebo/exchange');
const { registration, status, preflight, assertSingleRecipient, CONSENT_VERSION } = require('../src/modules/ebo/safe');
const { pollDue, createTestDirectory, search, checkHandover } = require('../src/modules/ebo/safe-directory');

const owner = {name:'Beispielbüro',street:'Musterweg',houseNumber:'14 a',postalCode:'01234',city:'Testort'};
const draft = registration(null,{action:'save',...owner});
const accept = {action:'consent',version:CONSENT_VERSION,confirm:true};
const prepared = registration(draft,accept);
const packet = {from:owner.name,fromSafeId:'DE.Test.Sender',to:'Amtsgericht Testort',
  toSafeId:'DE.Test.Gericht',toCourtCode:'T0001'};
const intermediary = 'https://oscy.test.invalid/inbox';
const cert = () => ({trusted:true,revoked:false,validFrom:Date.now()-10000,validUntil:Date.now()+60000,
  fingerprint:'a'.repeat(64)});
function record(safeId,role,name) {
  return {safeId,roles:[role],registered:true,active:true,identified:true,revoked:false,
    card:{...owner,name},certificate:cert(),intermediary:{url:intermediary,certificate:cert()}};
}

function setup() {
  const sender = record(packet.fromSafeId,'egvp_ebo',owner.name);
  const target = {...record(packet.toSafeId,'egvp_justiz',packet.to),courtCode:packet.toCourtCode};
  const rows = [sender,target];
  const calls = [];
  const provider = createTestDirectory({senderId:sender.safeId,intermediaries:[intermediary],read(request) {
    calls.push(request);
    const records = request.kind === 'lookup' ? rows.filter(r=>r.safeId === request.safeId) : rows;
    return {request,complete:true,records};
  }});
  return {provider,sender,target,rows,calls,
    run:(changes={})=>checkHandover(prepared,{...packet,...changes},provider),
    find:query=>search(prepared,query,provider)};
}

test('A1/A2 · keine Standardverbindung, 15 Minuten zwischen automatischen Versuchen',()=>{
  assert.equal(pollDue(null,0),true);
  assert.equal(pollDue(100,900099),false);
  assert.equal(pollDue(100,900100),true);
  for(const time of [-1,undefined,NaN,'0',Infinity,900101]) assert.equal(pollDue(time,900100),false);
  for(const provider of [undefined,null,{}, {mode:'test'}, JSON.parse(JSON.stringify(setup().provider))]) {
    assert.throws(()=>checkHandover(prepared,packet,provider),InputError);
    assert.throws(()=>search(prepared,{name:'Test'},provider),InputError);
  }
  assert.throws(()=>createTestDirectory({senderId:packet.fromSafeId,
    intermediaries:['https://example.org/'],read(){}}),InputError);
});

test('A6 · lokale Zustimmung und Änderungen, keine selbst erteilten Rechte',()=>{
  assert.equal(status().state,'empty');
  assert.equal(status(draft).state,'draft');
  assert.equal(status(prepared).state,'ready');
  assert.equal(status(prepared).registered,false);
  assert.equal(status(prepared).canSend,false);
  assert.equal(status(prepared).consented,true);
  assert.deepEqual(registration(prepared,{action:'save',...owner}),prepared);
  assert.equal(status(registration(prepared,{action:'save',...owner,city:'Berlin'})).state,'draft');
  for(const bad of [{action:'save',...owner,registered:true},{...accept,role:'egvp_ebo'},
    {...accept,confirm:'true'},{...accept,version:'alt'},{action:'optOut'},{action:'revoke'},null]) {
    assert.throws(()=>registration(draft,bad),InputError);
  }
  assert.throws(()=>registration(null,accept),InputError);
  assert.throws(()=>registration(prepared,accept),InputError);
  const stale = {...prepared,consent:{...prepared.consent,version:'alt'}};
  assert.equal(status(stale).state,'renew');
  assert.equal(status(registration(stale,accept)).consented,true);
  const revoked = registration(prepared,{action:'revoke',confirm:true});
  assert.deepEqual(Object.keys(revoked),['revokedAt']);
  assert.equal(status(revoked).state,'revoked');
  assert.equal(status(registration(revoked,{action:'save',...owner})).state,'draft');
  assert.throws(()=>registration(revoked,accept),InputError);
  for(const value of [draft,stale,revoked,{...prepared,registered:true},{...prepared,card:{}},
    {...prepared,card:{...owner,city:'Berlin'}},
    {...prepared,consent:{version:CONSENT_VERSION,at:'morgen'}}]) {
    assert.equal(status(value).consented,false);
    const {provider,calls} = setup();
    assert.throws(()=>checkHandover(value,packet,provider),InputError);
    assert.throws(()=>search(value,{city:'Berlin'},provider),InputError);
    assert.equal(calls.length,0);
  }
});

test('A7 · Pflichtfelder, Längengrenzen, NFC, Postleitzahl als Text, keine Steuerzeichen',()=>{
  assert.deepEqual(registration(null,{action:'save',...owner,name:' Beispielbu\u0308ro  '}).card,owner);
  for(const key of Object.keys(owner)) {
    const limit = {houseNumber:10,postalCode:20}[key] ?? 255;
    for(const bad of [false,null,{},1,['A'],'  ','\nA','A\u202eB','a'.repeat(limit+1)]) {
      assert.throws(()=>registration(null,{action:'save',...owner,[key]:bad}),InputError);
    }
    const incomplete = {...owner};
    delete incomplete[key];
    assert.throws(()=>registration(null,{action:'save',...incomplete}),InputError);
  }
});

test('A13 · Einzelziel, Name und SAFE-ID werden getrennt geprüft',()=>{
  assert.equal(preflight(prepared,packet).senderMatches,true);
  assert.equal(preflight(prepared,packet).directoryChecked,false);
  assert.equal(preflight(prepared,{...packet,from:'anderer Name'}).senderMatches,false);
  const {run,calls} = setup();
  for(const toSafeId of [undefined,'',[],[packet.toSafeId],{id:packet.toSafeId},'T0001',
    'DE.Test.ABC, DE.Test.DEF','DE.Test.ABC\nDE.Test.DEF','DE.Test.ABC ']) {
    assert.equal(preflight(prepared,{...packet,toSafeId}).singleRecipient,false);
    assert.throws(()=>assertSingleRecipient(toSafeId),InputError);
    assert.throws(()=>run({toSafeId}),InputError);
  }
  for(const changes of [{recipients:[]},{toSafeIds:[packet.toSafeId]},{cc:packet.fromSafeId},{bcc:''},
    {to:['Gericht']},{toSafeId:packet.fromSafeId.toLowerCase()},{fromSafeId:packet.toSafeId}]) {
    assert.throws(()=>run(changes),InputError);
  }
  assert.equal(calls.length,0);
  assert.throws(()=>run({toCourtCode:'T0002'}),InputError);
  assert.throws(()=>run({to:'Amtsgericht Beispielort'}),InputError);
});

test('A14 · beide Postfächer vor jeder Prüfung neu, keine Übernahme aus der Suche',()=>{
  const {provider,run,calls,target} = setup();
  assert.deepEqual(run(),{mode:'test',matched:true,registered:false,canSend:false});
  assert.equal(calls.length,2);
  target.revoked = true;
  assert.throws(()=>run(),InputError);
  assert.deepEqual(calls.map(c=>c.safeId),[packet.fromSafeId,packet.toSafeId,packet.fromSafeId,packet.toSafeId]);
  assert.throws(()=>checkHandover(prepared,packet,{...provider}),InputError);
});

test('A6/A14 · Testeintrag erst nach Identifizierung verwendbar, nach Sperre keine Fremdabfrage',()=>{
  const {run,sender,calls,find} = setup();
  sender.identified=false;
  assert.throws(()=>run(),InputError);
  assert.throws(()=>find({city:'Test'}),InputError);
  assert.equal(calls.every(request=>request.safeId===sender.safeId),true);
  sender.identified=true;
  assert.equal(run().matched,true);
  calls.length=0;
  sender.active=false;
  assert.throws(()=>run(),InputError);
  assert.equal(calls.length,1);
});

test('A14 · gesperrte Identitäten, ungültige Leser-, Postfach- und Intermediärzertifikate',()=>{
  for (const side of ['sender','target']) {
    for(const alter of [
      r=>r.registered=false,r=>r.identified=false,r=>r.revoked=true,r=>r.active=false,
      r=>delete r.revoked,r=>delete r.card.city,r=>r.roles=[],r=>r.roles=['egvp_slave'],
      r=>r.intermediary.url='https://other.invalid/',r=>r.certificate.validUntil=Date.now(),
      r=>r.certificate.trusted=false,r=>r.certificate.revoked=true,r=>r.certificate.fingerprint='',
      r=>r.certificate.validFrom=Date.now()+5000,r=>r.intermediary.certificate.revoked=true,
      r=>r.readerCertificate={...cert(),trusted:false},r=>delete r.intermediary.certificate
    ]) {
      const fixture=setup();
      alter(fixture[side]);
      assert.throws(()=>fixture.run(),InputError);
    }
  }
  const fixture=setup();
  fixture.sender.card.city='Anderswo';
  assert.throws(()=>fixture.run(),InputError);
});

test('A14 · fehlender, unvollständiger, mehrdeutiger oder wiederverwendeter Lookup sperrt',()=>{
  for(const index of [0,1]) {
    const fixture=setup();
    fixture.rows.push(fixture.rows[index]);
    assert.throws(()=>fixture.run(),InputError);
    fixture.rows.splice(index,1);
    fixture.rows.pop();
    assert.throws(()=>fixture.run(),InputError);
  }
  const {rows}=setup();
  for(const read of [()=>{throw new Error('VERTRAULICH');},request=>({request,complete:false,records:rows}),
    ()=>({request:{},complete:true,records:[rows[0]]}), request=>({request,complete:true,records:[rows[1]]})]) {
    const adapter=createTestDirectory({senderId:packet.fromSafeId,intermediaries:[intermediary],read});
    assert.throws(()=>checkHandover(prepared,packet,adapter),e=>e instanceof InputError && !e.message.includes('VERTRAULICH'));
  }
});

test('SAFE · normales eBO kann nur freigeschaltete besondere Postfächer adressieren',()=>{
  const {target,run,find}=setup();
  delete target.courtCode;
  for(const role of ['egvp_beA','egvp_beN','egvp_beSt','egvp_bebpo','egvp_justiz']) {
    target.roles=[role];
    assert.equal(run({toCourtCode:''}).matched,true);
    assert.equal(find({safeId:target.safeId}).length,1);
  }
  for(const role of ['egvp_ebo','ozg_postfach','egvp_buerger','egvp_slave','unbekannt','constructor']) {
    target.roles=[role];
    assert.throws(()=>run({toCourtCode:''}),InputError);
    assert.deepEqual(find({safeId:target.safeId}),[]);
    target.roles.push('egvp_justiz');
    assert.throws(()=>run({toCourtCode:''}),InputError);
    assert.deepEqual(find({safeId:target.safeId}),[]);
  }
});

test('SAFE · erlaubte Suchattribute, exakte Kurzsuche, UND der Wörter, ODER der Filter, keine Geheimnisse',()=>{
  const {find,rows,target}=setup();
  rows.push(record('DE.Test.Behoerde','egvp_bebpo','Büro Havel'));
  rows.push(record('DE.Test.Li','egvp_beN','Li'));
  rows.push(record('DE.Test.L','egvp_beN','L'));
  rows.push(record('DE.Test.Intern','egvp_ebo','Privat'));
  const all=find({filters:['Justiz','Behörden']});
  assert.equal(all.length,2);
  assert.deepEqual(Object.keys(all[0]).sort(),['card','courtCode','filters','safeId']);
  assert.deepEqual(all[0].filters,['Justiz']);
  assert.deepEqual(find({name:'l'}).map(it=>it.card.name),['L']);
  assert.equal(find({name:'test GeriCHT',postalCode:'01',city:'TO',courtCode:'t0001'}).length,1);
  assert.equal(find({name:'test GeriCHT',postalCode:'12'}).length,0);
  assert.equal(find({safeId:'DE.Test.Ger'}).length,0);
  for(const q of [{},{foo:'abc'},{street:'ab'},{city:'t'},{postalCode:''},{name:'*'},
    {filters:[]},{filters:['egvp_justiz']},{name:['a']},JSON.parse('{"__proto__":"xx"}')]) {
    assert.throws(()=>find(q),InputError);
  }
  target.certificate.validUntil=Date.now();
  assert.deepEqual(find({filters:['Justiz']}),[]);
});

test('SAFE · bei mehr als 100 Treffern keine Teilliste ausgeben',()=>{
  const {find,rows}=setup();
  for(let i=0;i<100;i++) rows.push(record('DE.Test.Gericht.'+i,'egvp_justiz','Gericht'));
  assert.throws(()=>find({name:'Gericht'}),/100/);
  rows.pop();
  assert.equal(find({name:'Gericht'}).length,100);
});
