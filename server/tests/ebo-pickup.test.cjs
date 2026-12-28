'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {createPickup} = require('../src/modules/ebo/pickup');
const sha = bytes=>createHash('sha256').update(bytes).digest('hex');
const wait = 15*60*1000;
const mailbox = 'DE.Test.Postfach';
const inbox = mailbox.toLowerCase();
const request = {mailbox,actor:21};
const copy = r=>({...r,original:Buffer.from(r.original),payload:Buffer.from(r.payload),evidence:Buffer.from(r.evidence)});

function fixture() {
  const events=[];
  const leases=new Map();
  const records=new Map();
  const acknowledgements=new Set();
  const bytes=Buffer.from([1,0,254,0,255,124]);
  const payload=Buffer.from([2,0,0,1,128,255,128]);
  const proof=Buffer.from([0,5,4,0,0,200]);
  const item={id:'urn:test:1',recipientId:mailbox,readerId:'leser',senderId:'absender',
    authorId:'autor',size:bytes.length,sha256:sha(bytes)};
  const key=(box,id)=>JSON.stringify([box,id]);
  const storage={
    readLease:async box=>leases.get(box)??null,
    async compareLease(box,old,next) {
      if((leases.get(box)?.token??null)!==old) return false;
      leases.set(box,{...next});
      return true;
    },
    pending:async box=>Array.from(records.values()).filter(r=>r.mailbox===box&&!r.acknowledged)
      .map(({id,digest})=>({id,digest})),
    async get(box,id) {
      events.push('lesen');
      const row=records.get(key(box,id));
      return row?copy(row):null;
    },
    async save(row,token) {
      events.push('sichern');
      const k=key(row.mailbox,row.id);
      if(records.has(k)||leases.get(row.mailbox)?.token!==token) return false;
      records.set(k,copy(row));
      return true;
    },
    async confirm({mailbox,id,key:digest},token) {
      events.push('merken');
      const row=records.get(key(mailbox,id));
      if(!row||row.digest!==digest||leases.get(mailbox)?.token!==token) return false;
      row.acknowledged=true;
      return true;
    }
  };
  const provider={
    async list(box) {
      events.push('liste');
      return {mailbox:box,complete:true,items:[{...item,recipientId:box}]};
    },
    async download() {events.push('holen');return Buffer.from(bytes);},
    async decrypt(meta,raw) {
      events.push('öffnen');
      assert.deepEqual(raw,bytes);
      raw.fill(0); // Ein Decoder darf seinen eigenen Arbeitsbuffer ändern.
      return {...meta,verified:true,complete:true,payload,payloadHash:sha(payload),
        evidence:proof,evidenceHash:sha(proof)};
    },
    async acknowledge(receipt) {
      events.push('quittieren');
      acknowledgements.add(receipt.key);
      return {...receipt,confirmed:true};
    }
  };
  let clock=100;
  const advance=ms=>clock+=ms;
  const options={storage,provider,now:()=>clock,authorize:async({actor})=>actor===request.actor};
  const poll=(data=request)=>createPickup(options).poll(data);
  return {events,leases,records,acknowledgements,bytes,payload,proof,item,storage,provider,
    advance,options,poll,stored:()=>records.get(key(inbox,item.id))};
}

test('A2 · expliziter Abruf, pro Postfach nur ein Arbeiter, Abstand über Neustarts und Fehler hinweg',async()=>{
  const f=fixture();
  const first=createPickup(f.options);
  assert.deepEqual(f.events,[]);
  const states=await Promise.all([first.poll(request),f.poll({...request,mailbox:inbox})]);
  assert.deepEqual(states.map(r=>r.state).sort(),['complete','waiting']);
  assert.equal(f.events.filter(e=>e==='liste').length,1);
  f.advance(wait-1);
  assert.deepEqual(await f.poll(),{state:'waiting'});
  assert.equal((await f.poll({...request,mailbox:'DE.Test.Weiteres'})).stored,1);
  assert.equal(f.records.size,2);
  assert.equal(f.acknowledgements.size,2);
  f.advance(1);
  f.provider.list=async()=>{throw new Error('VERTRAULICH');};
  await assert.rejects(f.poll(),e=>e.status===503&&!e.message.includes('VERTRAULICH'));
  assert.deepEqual(await f.poll(),{state:'waiting'});
  f.advance(-wait);
  assert.deepEqual(await f.poll(),{state:'waiting'});
});

test('A3/A5/A11 · unveränderte Bytes und getrennte Rollen, vor der Quittung aus dem Speicher zurücklesen',async()=>{
  const f=fixture();
  assert.deepEqual(await f.poll(),{state:'complete',stored:1,duplicates:0,acknowledged:1});
  assert.deepEqual(f.events,['liste','lesen','holen','öffnen','sichern','lesen','quittieren','merken','lesen']);
  const row=f.stored();
  assert.deepEqual(row.original,f.bytes);
  assert.deepEqual(row.payload,f.payload);
  assert.deepEqual(row.evidence,f.proof);
  assert.notEqual(row.recipientId,row.readerId);
  assert.notEqual(row.authorId,row.senderId);
  assert.equal(row.acknowledged,true);
  f.advance(wait);
  assert.deepEqual(await f.poll(),{state:'complete',stored:0,duplicates:1,acknowledged:0});
  assert.equal(f.events.filter(e=>e==='quittieren').length,1);
  assert.equal(f.events.filter(e=>e==='holen').length,1);
  f.item.sha256=sha(Buffer.from('neuer Inhalt'));
  f.advance(wait);
  await assert.rejects(f.poll(),{status:503});
  assert.deepEqual(f.stored(),row);
  assert.equal(f.events.filter(e=>e==='quittieren').length,1);
});

test('Kein Zugriff ohne Berechtigung, erneute Prüfung während der Verarbeitung und vor der Quittung',async()=>{
  const denied=fixture();
  await assert.rejects(denied.poll({...request,actor:22}),{status:403});
  assert.deepEqual(denied.events,[]);
  assert.equal(denied.leases.size,0);
  for(const event of ['holen','öffnen','sichern']) {
    const f=fixture();
    f.options.authorize=async()=>!f.events.includes(event);
    await assert.rejects(f.poll(),{status:403});
    assert.equal(f.events.includes('quittieren'),false);
    assert.equal(f.events.includes('sichern'),event==='sichern');
  }
  const f=fixture();
  f.options.authorize=({permission,meta})=>permission!=='decrypt'||meta.readerId==='anderer';
  await assert.rejects(f.poll(),{status:403});
  assert.equal(f.events.includes('holen'),false);
});

test('Keine Quittung bei unvollständiger Liste, falschen Rollen, defektem Original oder unbestätigter Entschlüsselung',async()=>{
  for(const change of [
    list=>list.complete=false,list=>list.mailbox='anderes',list=>list.items.push(list.items[0]),
    list=>list.items[0].recipientId='DE.Test.Anders',list=>delete list.items[0].readerId,
    list=>list.items[0].size++,list=>list.items[0].sha256='0'.repeat(64)
  ]) {
    const f=fixture();
    const list=f.provider.list;
    f.provider.list=async box=>{const v=await list(box);change(v);return v;};
    await assert.rejects(f.poll(),{status:503});
    assert.equal(f.records.size,0);
    assert.equal(f.acknowledgements.size,0);
  }
  for(const change of [r=>r.verified=false,r=>r.complete=false,r=>r.readerId='anders',
    r=>r.senderId='anders',r=>delete r.evidence,r=>r.payload.fill(0),r=>r.evidenceHash='ungültig']) {
    const f=fixture();
    const decrypt=f.provider.decrypt;
    f.provider.decrypt=async(...args)=>{const v=await decrypt(...args);change(v);return v;};
    await assert.rejects(f.poll(),{status:503});
    assert.equal(f.records.size,0);
    assert.equal(f.acknowledgements.size,0);
  }
});

test('Abgelaufene Sperre oder nicht nachweisbare Speicherung stoppen den Abruf vor der Quittung',async()=>{
  for(const change of [
    f=>f.advance(wait),f=>f.leases.delete(inbox),f=>f.records.clear(),
    f=>f.stored().original.fill(0),f=>f.stored().payload.fill(0),f=>f.stored().evidence.fill(0),
    f=>f.stored().readerId='anders',f=>f.stored().acknowledged=true
  ]) {
    const f=fixture();
    const save=f.storage.save;
    f.storage.save=async(...args)=>{const result=await save(...args);change(f);return result;};
    await assert.rejects(f.poll(),{status:503});
    assert.equal(f.acknowledgements.size,0);
  }
});

test('Wiederanlauf nach verlorener Quittungsantwort oder abgebrochener Speicherung der Quittung',async()=>{
  for(const phase of ['vor','nach','bestätigt','falsche Kennung']) {
    const f=fixture();
    const ack=f.provider.acknowledge;
    const confirm=f.storage.confirm;
    f.provider.acknowledge=async receipt=>{
      if(phase==='vor') throw new Error();
      const response=await ack(receipt);
      if(phase==='nach') throw new Error();
      if(phase==='falsche Kennung') response.id='falsch';
      return response;
    };
    if(phase==='bestätigt') f.storage.confirm=async()=>false;
    await assert.rejects(f.poll(),{status:503});
    assert.equal(f.stored().acknowledged,false);
    f.provider.acknowledge=ack;
    f.storage.confirm=confirm;
    if(phase!=='vor') f.provider.list=async box=>({mailbox:box,complete:true,items:[]});
    f.advance(wait);
    assert.deepEqual(await f.poll(),{state:'complete',stored:0,duplicates:1,acknowledged:1});
    assert.equal(f.stored().acknowledged,true);
    assert.equal(f.acknowledgements.size,1);
    assert.equal(f.events.filter(e=>e==='holen').length,1);
  }
});

test('Teilerfolg bleibt erhalten, Konflikt bei einer offenen Quittung blockiert den Wiederanlauf',async()=>{
  const f=fixture();
  const second={...f.item,id:'urn:test:2'};
  f.provider.list=async box=>({mailbox:box,complete:true,items:[f.item,second]});
  const acknowledge=f.provider.acknowledge;
  f.provider.acknowledge=async receipt=>{
    if(receipt.id===second.id) throw new Error();
    return acknowledge(receipt);
  };
  await assert.rejects(f.poll(),{status:503});
  assert.equal(f.stored().acknowledged,true);
  assert.equal(f.records.size,2);
  assert.equal(f.acknowledgements.size,1);
  f.provider.acknowledge=acknowledge;
  second.sha256='f'.repeat(64);
  f.advance(wait);
  await assert.rejects(f.poll(),{status:503});
  assert.equal(f.acknowledgements.size,1);
  second.sha256=f.item.sha256;
  f.advance(wait);
  assert.deepEqual(await f.poll(),{state:'complete',stored:0,duplicates:2,acknowledged:1});
  assert.equal(f.acknowledgements.size,2);
  assert.equal(f.events.filter(e=>e==='holen').length,2);
});
