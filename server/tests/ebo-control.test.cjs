'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes,X509Certificate}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ebo-control-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.sqlite3'),DATA_DIR:root,
  DOCUMENTS_DATA_ROOT:root,RUNTIME_SECRETS_DIR:root,ENCRYPTION_KEY:randomBytes(32).toString('hex')});
const db=require('../src/database');
const control=require('../src/modules/ebo/control');
const {sample}=require('../../integrations/ebo-lab/sample.cjs');
const {cert}=sample();
const x=new X509Certificate(Buffer.from(cert,'base64'));
db.exec("INSERT INTO users(id,username,password_hash) VALUES(1,'only1','x'),(2,'only2','x')");
after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});

test('Zertifikat akzeptiert exakt eine öffentliche PEM- oder DER-Datei',()=>{
  const der=x.raw.toString('base64');
  assert.equal(control.parsePublic(cert),der);
  assert.equal(control.parsePublic(der),der);
  for (const raw of [Buffer.concat([x.raw,Buffer.alloc(1)]),Buffer.concat([x.raw,x.raw]),
    Buffer.from('-----BEGIN PRIVATE KEY-----'),Buffer.concat([Buffer.from(cert,'base64'),Buffer.from(cert,'base64')])])
    assert.throws(()=>control.parsePublic(raw.toString('base64')),{status:400});
  assert.throws(()=>control.parsePublic('AA!='),{status:400});
});

test('Laufzeitwarner unterscheidet 30 Tage, 7 Tage, abgelaufen und noch nicht gültig',()=>{
  const der=control.parsePublic(cert);
  const c=control.certificate(der);
  assert.equal(control.certificate(der,c.notBefore-1).state,'future');
  assert.equal(control.certificate(der,c.notBefore).state,'urgent');
  assert.equal(control.certificate(der,c.notAfter-1).state,'urgent');
  assert.equal(control.certificate(der,c.notAfter).state,'expired');
  // Langlebiges öffentliches Stammzertifikat aus dem Node-Testprozess, keine Netzwerkverbindung.
  const pem=require('node:tls').rootCertificates.find(p=>{
    const v=new X509Certificate(p);
    return Date.parse(v.validTo)-Date.parse(v.validFrom)>60*86400000;
  });
  const testDer=control.parsePublic(Buffer.from(pem).toString('base64'));
  const {notAfter}=control.certificate(testDer);
  for(const [days,state] of [[31,'current'],[30,'warning'],[8,'warning'],[7,'urgent']])
    assert.equal(control.certificate(testDer,notAfter-days*86400000).state,state);
});

test('Überwachung und Zeitplan sind privat, revisionsgeschützt und erteilen keine Sendefreigabe',()=>{
  const watch={action:'watch',purpose:'Signatur',data:cert,label:'Alarmtest',revision:''};
  const added=control.edit(1,watch,false);
  assert.equal(added.warnings,1);
  assert.equal(added.certs[0].data,undefined);
  assert.equal(added.certs[0].fingerprint,x.fingerprint256);
  assert.ok(!db.prepare('SELECT payload FROM ebo_control').get().payload.includes('Alarmtest'));
  assert.deepEqual(control.get(2).certs,[]);
  assert.throws(()=>control.edit(1,watch,false),{status:409});
  assert.throws(()=>control.edit(1,{...watch,revision:added.revision},false),{status:409});
  const schedule={action:'schedule',minutes:15,auto:true,revision:added.revision};
  assert.throws(()=>control.edit(1,schedule,false),{status:409});
  for (const minutes of [0,14,15.2,1441,'15'])
    assert.throws(()=>control.edit(1,{...schedule,minutes},true),{status:400});
  const active=control.edit(1,schedule,true);
  const remove={action:'remove',id:added.certs[0].id,revision:active.revision};
  assert.throws(()=>control.edit(1,remove,true),{status:400});
  assert.equal(control.edit(1,{...remove,confirm:true},false).certs.length,0);
  assert.ok(control.get(1).auto);
});
