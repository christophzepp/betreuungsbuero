'use strict';
const {randomUUID,X509Certificate}=require('node:crypto');
const {sealDocument,openDocument}=require('../../security/crypto');
const {check,field,InputError}=require('./exchange');
const db=require('../../database');
const {changes}=require('./store');
const purposes=['Postfach','Signatur','Intermediär','VHN','Prüfdienst'];
const DAY=86400000;
function certificate(data,now=Date.now()) {
  const x=new X509Certificate(Buffer.from(data,'base64'));
  const notBefore=Date.parse(x.validFrom), notAfter=Date.parse(x.validTo);
  check(Number.isFinite(notBefore)&&Number.isFinite(notAfter),'Ungültige Zertifikatsdaten.');
  const remaining=Math.ceil((notAfter-now)/DAY);
  const state=now<notBefore?'future':now>=notAfter?'expired':remaining<=7?'urgent':remaining<=30?'warning':'current';
  return {subject:x.subject,issuer:x.issuer,serial:x.serialNumber,fingerprint:x.fingerprint256,
    notBefore,notAfter,remaining,state,keyType:x.publicKey.asymmetricKeyType};
}
function parsePublic(raw) {
  try {
    check(typeof raw==='string' && raw.length<=65536,'Ungültiges Zertifikat.');
    const bytes=Buffer.from(raw,'base64');
    check(bytes.length&&bytes.toString('base64')===raw,'Ungültiges Zertifikat.');
    const pem=bytes.toString('ascii').trim();
    const der=/^-----BEGIN CERTIFICATE-----\s+([A-Za-z0-9+/=\r\n]+)\s+-----END CERTIFICATE-----$/.exec(pem);
    const exact=der?Buffer.from(der[1],'base64'):bytes;
    const x=new X509Certificate(exact);
    check(x.raw.equals(exact),'Mehrere Inhalte.');
    return x.raw.toString('base64');
  } catch {
    throw new InputError('Nur ein öffentliches X.509-Zertifikat in DER- oder PEM-Form verwenden. Keine Schlüsseldatei.');
  }
}
function aad(r){return JSON.stringify(['ebo:control',r.user_id,r.revision]);}
function read(row) {
  if(!row)return {auto:false,minutes:15,last:null,certs:[],revision:''};
  const v=JSON.parse(openDocument(row.payload,aad(row)).toString());
  check(typeof v.auto==='boolean'&&Number.isInteger(v.minutes)&&v.minutes>=15&&v.minutes<=1440&&Array.isArray(v.certs),'Postfachkonfiguration ungültig.',409);
  return {...v,revision:row.revision};
}
function get(uid){return read(db.prepare('SELECT * FROM ebo_control WHERE user_id=?').get(uid));}
function save(uid,record) {
  check(get(uid).revision===record.revision,changes,409);
  const row={user_id:uid,revision:randomUUID()};
  const payload=sealDocument(Buffer.from(JSON.stringify({...record,revision:undefined})),aad(row));
  db.prepare(`INSERT INTO ebo_control (user_id,revision,payload) VALUES (@user_id,@revision,@payload)
    ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload`).run({...row,payload});
  return get(uid);
}
function view(row,now=Date.now()) {
  const certs=row.certs.map(({data,...c})=>({...c,...certificate(data,now)}));
  return {...row,certs,warnings:certs.filter(c=>c.state!=='current').length,
    next:row.auto?(row.last==null?now:row.last+row.minutes*60000):null};
}
function edit(uid,body,enabled){
  const row=get(uid);
  check(body.revision===row.revision,changes,409);
  switch(body.action) {
    case 'watch': {
      check(row.certs.length<32,'Höchstens 32 Zertifikate überwachen.');
      const purpose=field(body.purpose,30),label=field(body.label,80);
      check(purposes.includes(purpose)&&label,'Bitte Verwendung und Bezeichnung angeben.');
      const data=parsePublic(body.data);
      check(!row.certs.some(c=>c.data===data&&c.purpose===purpose),'Zertifikat wird bereits überwacht.',409);
      row.certs.push({id:randomUUID(),data,purpose,label,added:Date.now()});break;
    }
    case 'remove': {
      check(body.confirm===true&&row.certs.some(c=>c.id===body.id),'Zertifikat nicht gefunden.');
      row.certs=row.certs.filter(c=>c.id!==body.id);break;
    }
    case 'schedule':
      check(typeof body.auto==='boolean'&&Number.isInteger(body.minutes)&&body.minutes>=15&&body.minutes<=1440,
        'Abrufintervall von 15 bis 1.440 Minuten wählen.');
      check(!body.auto||enabled,'Der Testdienst ist nicht eingerichtet.',409);
      row.auto=body.auto;row.minutes=body.minutes;break;
    default:throw new InputError('Unbekannte Aktion.');
  }
  return view(save(uid,row));
}
module.exports={get,save,read,view,edit,certificate,parsePublic,purposes};
