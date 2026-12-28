'use strict';
const {createHash, randomUUID} = require('node:crypto');
const {XMLParser, XMLValidator} = require('fast-xml-parser');
const {parseXJustiz,buildXJustiz,validPriority,validDocumentClass,normalizeExtras,numberAttachments,versionsAt} = require('./xjustiz');
const {unpack} = require('./bundle');
const codes = require('./courts.json');
const {MAX_BYTES:limit,MAX_FILES,budget,wrapper} = require('./limits');
const {tiff}=require('./formats');
const hash = data => createHash('sha256').update(data).digest('hex');
class InputError extends Error {
  constructor(message,status=400) { super(message); this.status=status; }
}
function check(condition,message,status) {
  if (!condition) throw new InputError(message,status);
}
function field(value,max=255) {
  if (value==null) return '';
  check(typeof value==='string' && value.length<=max && !/[\u0000-\u001f\u007f]/u.test(value),
    'Eine Eingabe ist ungültig oder zu lang.');
  return value.trim();
}
function safeId(value) {
  const id=field(value);
  check(!id || /^(?:DE\.|govello-|safe-)[A-Za-z0-9._-]{5,}$/i.test(id),
    'Bitte eine einzelne SAFE-ID angeben. E-Mail-Adressen sind hier nicht möglich.');
  return id;
}
function courts(date=new Date()) {
  const version=versionsAt(date).courtVersion;
  const values={...codes['3.7'],...(version==='3.8'?codes['3.8-delta']:{})};
  return {version,items:Object.fromEntries(Object.entries(values).filter(([,name])=>name))};
}
function bytes(file,max) {
  if(Buffer.isBuffer(file?.bytes)){
    check(file.bytes.length && file.bytes.length<=max,'Datei fehlt oder ist zu groß.',413);
    return file.bytes;
  }
  const encoded=file?.base64;
  check(typeof encoded==='string' && encoded.length>0 && encoded.length<=4*Math.ceil(max/3),
    'Datei fehlt oder überschreitet das Größenlimit.',413);
  const buffer=Buffer.from(encoded,'base64');
  check(buffer.length && buffer.toString('base64')===encoded,'Ungültige Dateidaten.');
  return buffer;
}
function uploads(list,allowOriginal=false) {
  check(Array.isArray(list) && list.length<=MAX_FILES,'Bitte höchstens 1.000 Dateien wählen.');
  const max=allowOriginal && list.length===1 && wrapper(list[0]?.name)?budget.maxOriginalBytes:limit;
  let sum=0;
  return list.map(f=>{
    const data=bytes(f,max-sum);
    check((sum+=data.length)<=max,'Die Dateien sind zusammen zu groß.',413);
    const name=field(f.name);
    check(name && !/[\\/:<>"|?*\u202a-\u202e\u2066-\u2069]/u.test(name) && !name.endsWith('.'),
      'Bitte einen gültigen Dateinamen wählen.');
    return {name,bytes:data};
  });
}
function documentName(name) {
  const suffix=/\.(p7s|pkcs7)$/i.exec(name);
  if(suffix)return documentName(name.slice(0,-suffix[0].length))+suffix[0].toLowerCase();
  const ext=name.slice(name.lastIndexOf('.')).toLowerCase();
  const stem=name.normalize('NFC').slice(0,-ext.length).replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g,'_');
  return (stem.slice(0,90-ext.length)||'Dokument')+ext;
}
function pdf(file) {
  return /\.pdf$/i.test(file.name) && file.bytes.subarray(0,5).toString()==='%PDF-' &&
    file.bytes.subarray(-2048).includes('%%EOF');
}
function detached(file){
  // Plausibilität des CMS-SignedData-Formats, keine Signaturprüfung.
  return /\.(pdf|tiff?)\.(pkcs7|p7s)$/i.test(file.name) && file.bytes[0]===0x30 &&
    file.bytes.subarray(0,24).includes(Buffer.from('06092a864886f70d010702','hex'));
}
function draft(body,previous,keep) {
  check(!['toSafeIds','recipients','cc','bcc'].some(k=>Object.hasOwn(body,k)),
    'Pro Nachricht ist genau ein Empfänger zulässig.');
  const selected=body.keep||[];
  check(Array.isArray(selected) && selected.length<MAX_FILES && new Set(selected).size===selected.length,
    'Bitte die Anlagen erneut auswählen.');
  const files=selected.map(id=>{
    const known=previous?.files.find(file=>file.id===id);
    check(known,'Die gewählte Anlage gehört nicht zu diesem Entwurf.');
    return keep(known);
  });
  for (const file of uploads(body.files||[])) {
    check(pdf(file)||tiff(file)||detached(file),'Bitte PDF, ergänzendes TIFF oder eine zugehörige Signaturdatei auswählen.');
    files.push({...file,name:documentName(file.name)});
  }
  check(files.length<MAX_FILES && files.reduce((n,f)=>n+f.bytes.length,0)<=limit,
    'Höchstens 1.000 Dateien und 200 MB einschließlich XJustiz.',413);
  const sources=files.map(f=>f.sourceName||f.name);
  check(new Set(sources.map(name=>name.toLowerCase())).size===files.length,
    'Gleiche Dateinamen nach der XJustiz-Anpassung. Bitte die Anlagen umbenennen.');
  let extras;
  try {
    extras=normalizeExtras(body);
    const names=files.length?numberAttachments(sources):[];
    files.forEach((f,i)=>{f.sourceName=sources[i];f.name=names[i];});
  } catch(e) {
    if(e.code==='EBO_XJUSTIZ_INVALID')throw new InputError(e.message,422);
    throw e;
  }
  const to=field(body.to), toCourtCode=field(body.toCourtCode,12);
  if (toCourtCode) check(Object.hasOwn(courts().items,toCourtCode) && courts().items[toCourtCode]===to,
    'Die Gerichtskennziffer passt nicht zum Namen. Bitte das Amtsgericht erneut auswählen.');
  const subjectArea=field(body.subjectArea,3)||'004';
  check(['004','058','034','039'].includes(subjectArea),'Bitte das Sachgebiet prüfen.');
  const priority=field(body.priority,3);
  check(validPriority(priority),'Bitte die Sendungspriorität prüfen.');
  const documentClasses=body.documentClasses??files.map(()=> '001');
  check(Array.isArray(documentClasses) && documentClasses.length===files.length &&
    documentClasses.every(validDocumentClass),'Bitte für jede PDF eine gültige Dokumentklasse auswählen.');
  // XJustiz gruppiert abgesetzte Signaturen direkt bei der Inhaltsdatei.
  const ordered=[],categories=[],signatures=files.filter(detached);
  files.forEach((f,i)=>{
    if(detached(f))return;
    ordered.push(f);categories.push(documentClasses[i]);
    for(const sig of signatures)if(sig.name.slice(0,sig.name.lastIndexOf('.'))===f.name){
      ordered.push(sig);categories.push(documentClasses[i]);
    }
  });
  check(ordered.length===files.length,'Signaturdatei ohne zugehöriges Dokument.');
  const messageType=body.messageType??'0005005';
  check(['0005005','0005006'].includes(messageType) && (messageType!=='0005006'||!files.length),
    'Bitte Basisnachrichten ohne Anlagen erstellen.');
  return {fields:{...extras,messageType,subject:field(body.subject,200),to, toCourtCode, toSafeId:safeId(body.toSafeId),
    priority,confidentialReason:field(body.confidentialReason,200),documentClasses:categories,
    ownRef:field(body.ownRef,100),otherRef:field(body.otherRef,100),subjectArea},files:ordered};
}
function prepare(entry,profile) {
  check(profile.from,'Bitte zuerst den Namen des Absenders im Postfachprofil speichern.');
  check(entry.to && entry.subject && entry.otherRef,'Empfänger, Betreff und Empfängeraktenzeichen fehlen noch teilweise.');
  const basis=entry.messageType==='0005006';
  check(basis?!entry.files.length:entry.files.some(f=>/\.pdf$/i.test(f.name)),
    'Schriftgut benötigt eine PDF. Die Basisnachricht ist nur ohne Anlagen möglich.');
  check(!entry.toSafeId || entry.toSafeId!==profile.fromSafeId,'Bitte die Empfängeradresse prüfen.');
  const messageId=randomUUID(),createdAt=new Date().toISOString();
  const fields={messageId,createdAt,from:profile.from,fromSafeId:profile.fromSafeId};
  let xml;
  try {
    xml=buildXJustiz({...entry,...fields,files:entry.files.map(f=>f.name)});
  } catch (e) {
    if(e.code==='EBO_XJUSTIZ_INVALID') throw new InputError(e.message,422);
    throw new InputError('XJustiz konnte nicht erstellt werden. Bitte Namen, Aktenzeichen und Anlagen prüfen.',422);
  }
  const bytes=Buffer.from(xml,'utf8');
  check(entry.files.length+1<=MAX_FILES && entry.files.reduce((n,f)=>n+(f.size??f.bytes?.length),bytes.length)<=limit,
    'Das Paket überschreitet mit XJustiz 1.000 Dateien oder 200 MB.',413);
  const parsed=parseXJustiz(bytes);
  check(parsed.messageId===messageId && parsed.files.length===entry.files.length &&
    entry.files.every(f=>parsed.files.includes(f.name)),'Die XJustiz-Prüfung ist fehlgeschlagen.',422);
  return {fields:{...fields,version:parsed.version},file:{name:'xjustiz_nachricht.xml',bytes}};
}

// Nur Lesehilfe. Ohne den signierten OSCI-Kontext sind selbst passende
// Hashwerte weder ein Herkunfts- noch ein Zustellnachweis.
function vhnInfo(file,documents) {
  if (!file) return null;
  try {
    if (file.bytes.length>512*1024) throw Error();
    const xml=new TextDecoder('utf-8',{fatal:true}).decode(file.bytes);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml)!==true) throw Error();
    const opts={parseTagValue:false,ignoreAttributes:false,processEntities:false,maxNestedTags:40};
    const data=new XMLParser(opts).parse(xml).VHN.Fachlich;
    const rows=[data.Dokument].flat();
    if (rows.length>MAX_FILES) throw Error();
    const alg=rows[0]['@_Algorithm'];
    if(!['SHA256','SHA384','SHA512'].includes(alg) ||
       rows.some(row=>row['@_Algorithm']!==alg || typeof row.Hashwert!=='string')) throw Error();
    const list=documents.map(d=>createHash(alg).update(d.bytes).digest('base64'));
    const matches=rows.filter(row=>{
      const index=list.indexOf(row.Hashwert.replace(/\s+/g,''));
      if(index<0) return false;
      list.splice(index,1);
      return true;
    }).length;
    return {claimedSender:safeId(data.Absender.Nutzer_ID),matches,total:rows.length};
  } catch {return {unreadable:true};}
}
async function incoming(body) {
  const files=await unpack(uploads(body.files,true));
  const xml=files.find(f=>f.name.toLowerCase()==='xjustiz_nachricht.xml');
  check(xml,'Der Export muss xjustiz_nachricht.xml enthalten. Bitte alle zugehörigen Anlagen mit auswählen.');
  let meta;
  try {meta=parseXJustiz(xml.bytes);}
  catch {throw new InputError('Die XJustiz-Datei konnte nicht sicher gelesen werden. Bitte den Export prüfen.',422);}
  const vhn=files.find(f=>f.name.toLowerCase()==='vhn.xml');
  const documents=files.filter(f=>!f.original && f!==vhn && !/^vhn\.xml\.(p7s|pkcs7)$/i.test(f.name));
  check(meta.messageType!=='0005006'||documents.length===1,'Eine Basisnachricht darf keine weiteren Anlagen enthalten.',422);
  const missing=meta.files.filter(name=>!documents.some(d=>d.name===name));
  // Ein unvollständiges hinlaufendes eEB kann selbst Anlass für eine
  // Störungsmeldung sein. Ein vollständiger Nachimport muss möglich bleiben.
  const partialEeb=!!missing.length && meta.eebRequested && meta.messageType==='0005005';
  check(!missing.length||partialEeb,'Mindestens eine in XJustiz aufgeführte Anlage fehlt. Bitte den vollständigen Export auswählen.',422);
  if(meta.messageType==='2200007') {
    check(documents.every(f=>f===xml||/^xjustiz_nachricht\.xml\.(pkcs7|p7s)$/i.test(f.name)),
      'Ein rücklaufendes eEB darf keine zusätzlichen Dokumente enthalten.',422);
  }
  const fingerprint=hash(JSON.stringify(files.map(f=>[f.original?'original':f.name,hash(f.bytes)]).sort()));
  const dedup=hash(meta.messageId?(partialEeb?'partial-eeb:':'id:')+meta.messageId:'xml:'+hash(xml.bytes));
  const fields={...meta,orderedNames:meta.files,subject:meta.subject||meta.files[0]||'XJustiz-Nachricht',
    documentClasses:files.map(f=>meta.documentClasses[meta.files.indexOf(f.name)]||''),
    missing, vhn:vhnInfo(vhn,documents),fingerprint,unread:true,importedAt:new Date().toISOString()};
  delete fields.files;
  return {fields,dedup,files};
}
module.exports={hash,InputError,check,field,safeId,courts,uploads,pdf,detached,draft,prepare,incoming};
