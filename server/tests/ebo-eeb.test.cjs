'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {unzipSync} = require('fflate');
const {XMLParser} = require('fast-xml-parser');
const {buildXJustiz,parseXJustiz} = require('../src/modules/ebo/xjustiz');
const {incoming,hash} = require('../src/modules/ebo/exchange');
const {preparePackage} = require('../src/modules/ebo/vibilia-package');
const {prepareEeb} = require('../src/modules/ebo/eeb');

const profile={from:'Testbüro & Team',fromSafeId:'DE.Test.Empfang'};
const now=new Date('2026-12-29T11:00:00Z');
const next=new Date('2027-04-29T22:00:00Z');
const positive={confirm:true,receivedOn:'2026-12-28'};
const negative={confirm:true,reasonCode:'2',reason:'PDF <A> fehlt & Anlage unklar',representative:true};
const bad={code:'EBO_XJUSTIZ_INVALID'};
const read=xml=>parseXJustiz(Buffer.from(xml));
const flag='<tns:ruecksendungEEB.erforderlich>true</tns:ruecksendungEEB.erforderlich>';

function original() {
  const request = buildXJustiz({
    messageId:randomUUID(), createdAt:'2026-12-27T23:30:00Z', from:'Amtsgericht Bonn',to:profile.from,
    toSafeId:profile.fromSafeId, ownRef:'TEST XVII 4/26', otherRef:'A 007',
    files:['Urkunde.pdf','Anlage.pdf'], documentClasses:['007','001']
  });
  return request.replace('</tns:datei>','</tns:datei>'+flag)
    .replace('<tns:sonstige>Amtsgericht Bonn</tns:sonstige>',
      '<tns:gericht listVersionID="3.7"><code>R3201</code></tns:gericht>')
    .replace('</tns:informationen>',
      '<tns:auswahl_verweisGrunddaten><tns:ref.instanznummer>2</tns:ref.instanznummer></tns:auswahl_verweisGrunddaten></tns:informationen>')
    .replace('</tns:verfahrensdaten>', '<tns:instanzdaten><tns:instanznummer>2</tns:instanznummer>'+
      '<tns:auswahl_instanzbehoerde><tns:gericht listVersionID="3.7"><code>R3201</code></tns:gericht></tns:auswahl_instanzbehoerde>'+
      '<tns:telekommunikation><tns:telekommunikationsart><code>008</code></tns:telekommunikationsart>'+
      '<tns:verbindung>DE.Test.Gericht</tns:verbindung></tns:telekommunikation></tns:instanzdaten></tns:verfahrensdaten>');
}

function stored(file) {
  return {...file,size:file.bytes.length,sha256:hash(file.bytes),id:randomUUID()};
}
async function source(xml=original(), names=['Urkunde.pdf','Anlage.pdf']) {
  const {fields,files} = await incoming({files:[
    {name:'xjustiz_nachricht.xml',bytes:Buffer.from(xml)},
    ...names.map(name=>({name,bytes:Buffer.from('%PDF-1.7\n%%EOF')}))
  ]});
  return {...fields,kind:'inbox',id:randomUUID(),files:files.map(stored)};
}
const create=(entry,options,date=now)=>prepareEeb(entry,profile,options,f=>f,date);

test('Nur markierte Dokumente, neue ID, keine Grunddaten, Anlagen oder SAFE-IDs im eEB',async()=>{
  const entry=await source();
  assert.equal(entry.eebRequested,true);
  assert.deepEqual(entry.eebFiles,['Urkunde.pdf']);
  assert.equal(entry.eebIssuedOn,'2026-12-28');
  const {fields,file}=create(entry,positive);
  assert.equal(fields.from,profile.from);
  assert.equal(fields.to,'Amtsgericht Bonn');
  assert.equal(fields.toCourtCode,'R3201');
  assert.equal(fields.ownRef,entry.otherRef);
  assert.equal(fields.otherRef,entry.ownRef);
  assert.equal(fields.toSafeId,'DE.Test.Gericht');
  assert.equal(fields.replyTo,entry.messageId);
  assert.notEqual(fields.messageId,entry.messageId);
  assert.deepEqual(fields.eeb,{receivedOn:'2026-12-28',representative:false});
  assert.equal(file.name,'xjustiz_nachricht.xml');
  assert.doesNotMatch(file.bytes.toString(),/grunddaten|verweisGrunddaten|schriftgutobjekte|\.pdf|DE\.Test/);
  const item=stored(file);
  const packet={...fields,kind:'prepared',files:[item]};
  const result=preparePackage(packet,()=>item);
  assert.equal(result.toSafeId,fields.toSafeId);
  assert.deepEqual(result.files[0].bytes,file.bytes);
  for(const override of [{replyTo:randomUUID()},{eeb:{...fields.eeb,receivedOn:'2026-12-27'}},
    {messageType:'0005006'},{eebSource:null},{toSafeId:'DE.Test.Andere'},{replyId:null}]) {
    assert.throws(()=>preparePackage({...packet,...override},()=>item),{status:409});
  }
});

test('Keine Bestätigung ohne Anforderung, bei beschädigten Bezügen, falschem Profil oder widersprüchlicher Entscheidung',async()=>{
  const entry=await source();
  const ordinary=await source(original().replace(flag,''));
  assert.throws(()=>create(ordinary,positive),{status:409});
  assert.throws(()=>create({...ordinary,eebRequested:true},positive),{status:422});
  assert.throws(()=>create({...entry,messageId:randomUUID()},positive),{status:422});
  assert.throws(()=>create({...entry,kind:'prepared'},positive),{status:409});
  assert.throws(()=>prepareEeb(entry,{...profile,fromSafeId:'DE.Test.Fremd'},positive,f=>f,now),{status:422});
  assert.throws(()=>prepareEeb(entry,profile,positive,f=>({...f,bytes:Buffer.from('x')}),now),{status:409});
  for(const body of [{},{confirm:false},{...positive,receivedOn:'2026-12-30'},{...positive,receivedOn:'2026-12-27'},
    {...positive,reason:''},{...negative,receivedOn:positive.receivedOn},{...negative,reasonCode:'4'},
    {...negative,reasonCode:1},{...negative,reason:'x'.repeat(501)},{...negative,reason:'A\nB'}]) {
    assert.throws(()=>create(entry,body),err=>[400,422].includes(err.status));
  }
});

test('Unklare zusätzliche Anforderung oder doppelter Kopfbezug sperrt die Entscheidung',async()=>{
  const ambiguous = '<tns:dokument><tns:xjustiz.fachspezifischeDaten>'+flag+
    '</tns:xjustiz.fachspezifischeDaten></tns:dokument>';
  for (const xml of [
    original().replace('</tns:schriftgutobjekte>',ambiguous+'</tns:schriftgutobjekte>'),
    original().replace('</tns:nachrichtenkopf>',
      '<tns:aktenzeichen.empfaenger>Fremd</tns:aktenzeichen.empfaenger></tns:nachrichtenkopf>')
  ]) {
    const entry=await source(xml);
    assert.equal(entry.eebRequested,true);
    assert.throws(()=>create(entry,positive),{status:422});
    assert.throws(()=>create(entry,negative),{status:422});
  }
});

test('Negatives eEB mit Vertretung, allen drei Störungskennungen und optionalem Freitext',async()=>{
  const entry=await source();
  for(const reasonCode of ['1','2','3']){
    const {file}=create(entry,{...negative,reasonCode});
    const xml=file.bytes.toString();
    assert.match(xml,/stoerungsID listVersionID="2.1"/);
    assert.match(xml,/PDF &lt;A&gt; fehlt &amp; Anlage unklar/);
    assert.doesNotMatch(xml,/empfangsbestaetigung/);
    assert.deepEqual(read(xml).eeb,{reasonCode,reason:negative.reason,representative:true});
  }
  assert.doesNotMatch(create(entry,{reasonCode:'3',confirm:true}).file.bytes.toString(),/stoerungsGrund/);
});

test('Rücklauf braucht genau einen fremden Bezug, eindeutige Auswahl und zulässige Daten',async()=>{
  const entry=await source();
  const xml=create(entry,positive).file.bytes.toString();
  const issue=create(entry,negative).file.bytes.toString();
  const ref='<tns:fremdeNachrichtenID>'+entry.messageId+'</tns:fremdeNachrichtenID>';
  for(const badXml of [
    xml.replace(ref,''), xml.replace(ref,ref+ref), xml.replace(ref,ref.replace(entry.messageId,read(xml).messageId)),
    xml.replace('2026-12-28','2026-02-29'),xml.replace('2026-12-28','2026-12-28+14:30'),
    xml.replace('<tns:fachdaten>','<tns:grunddaten/><tns:fachdaten>'),
    xml.replace('<tns:fachdaten>','<tns:fachdaten><tns:stoerungsmeldung/>'),
    issue.replace('<code>2</code>','<code>4</code>'),issue.replace('>true<','>vielleicht<')
  ]) assert.throws(()=>read(badXml),bad);
  assert.equal(read(xml.replace('2026-12-28','2026-12-28+01:00')).eeb.receivedOn,positive.receivedOn);
  await assert.rejects(source(xml,['Fremd.pdf']),{status:422});
});

test('Ignorierte Stylesheet-Anweisung und Zwischenraum vor dem Wurzelelement bleiben folgenlos',()=>{
  const xml=original().replace('?>','?>\r\n<?xml-stylesheet type="text/xsl" href="nicht-laden.xslt"?>\r\n<!-- Test -->\r\n');
  assert.equal(read(xml).eebRequested,true);
  assert.throws(()=>read(xml+original()),bad);
});

// Dieselben Pfade wie in ebo-xjustiz.test.cjs. Die Fachmodul-XSD liegt daneben.
const schemas=[
  ['3.6.2',now,process.env.EBO_XSD_362],
  ['4.0.0',next,process.env.EBO_XSD_400]
];
function validate(xml,base,eeb=true) {
  const xsd=eeb?path.join(path.dirname(base),'xjustiz_2200_eeb_3_1.xsd'):base;
  const result=spawnSync('xmllint',['--nonet','--noout','--schema',xsd,'-'],{input:xml,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
}
for (const [version,date,base] of schemas) {
  if (!base) continue;
  test('Amtliche XSD '+version+' für positive, negative und vertretene eEB-Antworten',async()=>{
    const input=original();
    if(version==='3.6.2') validate(input,base,false);
    const entry=await source(input);
    for(const choice of [positive,{...positive,representative:true},negative,
      {confirm:true,reasonCode:'1'},{confirm:true,reasonCode:'3'}]) {
      const {fields,file}=create(entry,choice,date);
      assert.equal(fields.version,version);
      validate(file.bytes,base);
    }
  });
}

if (process.env.EBO_EEB_FIXTURES) {
  test('Amtliche hinlaufende eEB-Beispiele 3.5.1 und 3.6.2 ohne Dokumentdateien',async()=>{
    const bytes=fs.readFileSync(process.env.EBO_EEB_FIXTURES);
    assert.equal(hash(bytes),'1ea9c807f6ce1fbf6a33d1e8149f926b1bf14872e862cc84eb6ba3f82fb8193f');
    const versions=[];
    for(const [name,xml] of Object.entries(unzipSync(bytes))){
      if(!name.endsWith('/xjustiz_nachricht.xml'))continue;
      const entry=await source(xml,[]);
      versions.push(entry.version);
      assert.equal(entry.missing.length,4);
      assert.deepEqual(entry.missing,entry.eebFiles);
      assert.throws(()=>create(entry,positive),{status:422});
      for (const [version,date,base] of schemas) {
        const {fields,file}=create(entry,negative,date);
        assert.equal(fields.replyTo,entry.messageId);
        assert.equal(fields.version,version);
        if(base)validate(file.bytes,base);
      }
    }
    assert.deepEqual(versions.sort(),['3.5.1','3.6.2']);
  });
}

if (process.env.EBO_EEB_SCH) {
  test('SCH-EEB-0001 aus der amtlichen Regeldatei, mit XSD-gültiger Gegenprobe',async()=>{
    const bytes=fs.readFileSync(process.env.EBO_EEB_SCH);
    assert.equal(hash(bytes),'629c212422e74b4ab90c4c25f6c3a609c80af7f9ee09298900f4fdb405f4bbc1');
    const schema=new XMLParser({ignoreAttributes:false,removeNSPrefix:true}).parse(bytes).schema;
    const rule=schema.pattern.rule;
    assert.equal(rule.assert['@_id'],'SCH-EEB-0001');
    // Diese eine Regel ist ein XPath-1.0-kompatibler count()-Ausdruck.
    // Nur die oben über SHA-256 festgelegte Datei darf Befehle liefern.
    const commands=['setns tns=http://www.xjustiz.de','cd /'+rule['@_context'],
      'xpath '+rule.assert['@_test'],'bye',''].join('\n');
    const folder=fs.mkdtempSync(path.join(os.tmpdir(),'bb-eeb-sch-'));
    const file=path.join(folder,'xjustiz_nachricht.xml');
    try {
      const entry=await source();
      for(const [,date,base] of schemas) {
        const xml=create(entry,negative,date).file.bytes.toString();
        for(const valid of [true,false]) {
          const value=valid?xml:xml.replace(/<tns:fremdeNachrichtenID>.*<\/tns:fremdeNachrichtenID>/,'');
          if(base)validate(value,base);
          fs.writeFileSync(file,value);
          const result=spawnSync('xmllint',['--nonet','--shell',file],{input:commands,encoding:'utf8'});
          assert.equal(result.status,0,result.stderr);
          assert.match(result.stdout,new RegExp('Boolean\\s*:\\s*'+valid+'\\b'));
        }
      }
    } finally { fs.rmSync(folder,{recursive:true,force:true}); }
  });
}
