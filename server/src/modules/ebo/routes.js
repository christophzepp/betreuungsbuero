'use strict';
const router = require('express').Router();
const db = require('../../database');
const {requireAuth,requireOnlineMode} = require('../../middleware/authentication');
const {logAction} = require('../../middleware/audit');
const barrier = require('../../middleware/application-write-barrier');
const {createModuleFiles} = require('../documents/module-files');
const moduleFiles = createModuleFiles({db,documents:require('../documents/routes').intern});
const store = require('./store');
const {zipChunks} = require('./bundle');
const {Readable}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const {TYPE,readUpload}=require('./upload');
const {budget}=require('./limits');
const safe=require('./safe');
const {localReport}=require('./report');
const {reportHtml}=require('./report-html');
const {inspectFiles}=require('./formats');
const {preparePackage} = require('./vibilia-package');
const capacity=require('./capacity');
const caseTools=require('./case-tools');
const operations=require('./operations');
const {InputError,check,field,safeId,courts,uploads,pdf,draft,prepare,incoming} = require('./exchange');

router.use(requireAuth,requireOnlineMode,(req,res,next)=>{
  res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
  const upload=req.is(TYPE)&&((req.method==='POST'&&['/drafts','/import'].includes(req.path))||
    (req.method==='PUT'&&/^\/drafts\/[^/]+$/.test(req.path)));
  if(req.get('Sec-Fetch-Site')==='cross-site' || (req.method!=='GET' && !req.is('application/json')&&!upload)) {
    return res.status(403).json({error:'Bitte das Postfach direkt in der Anwendung öffnen.'});
  }
  next();
});
function fileHeaders(res,name) {
  res.set({'Content-Type':'application/octet-stream',
    'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(name),
    'Content-Security-Policy':"sandbox; default-src 'none'"});
}
function fileResponse(res,name,bytes){fileHeaders(res,name);res.end(bytes);}
function route(action,run) {
  return async(req,res)=>{
    let body=req.body||{};
    const releases=[];
    const reserve=n=>releases.push(capacity.acquire(n));
    try {
      const current=()=>store.actor(req);
      let a=current();
      if(req.is(TYPE)){
        if(action==='draft')a.rights('sendMail');
        reserve(Math.max(action==='import'?200_000_000:0,Number(req.get('Content-Length'))));
        body=await readUpload(req,action==='import');
        a=current();
      }else if(action==='import')reserve(200_000_000);
      const {id,fid}=req.params;
      // Recheck identity, case rights and version after any asynchronous import.
      const change=fn=>db.transaction(()=>fn(current())).immediate();
      const result=await run({a,body,req,res,id,fid,change,reserve});
      if(action) {
        const e=result?.message;
        logAction(req,'ebo.'+action,'ebo',id||e?.id||'',{},{
          caseId:e?.caseId||result?.caseId||'',zweck:'betreuungsfuehrung',
          kategorie:action==='discard'?'loeschung':'aenderung',kanal:'ebo'
        });
      }
      if(!res.writableEnded && !res.destroyed) res.json(result);
    } catch(e) {
      if(res.destroyed)return;
      if(res.headersSent){res.destroy();return;}
      if(req.is(TYPE)&&!req.complete)res.set('Connection','close');
      if(e instanceof InputError || ['EBO_BUNDLE_INVALID','EBO_BUNDLE_LIMIT'].includes(e.code)) {
        res.status(e.status).json({error:e.message});
      } else {
        res.status(500).json({error:'Das Postfach konnte nicht sicher gelesen oder gespeichert werden.'});
      }
    } finally {
      const releaseAll=()=>{for(const release of releases)release();};
      if(res.writableFinished||res.destroyed)releaseAll();
      else {res.once('finish',releaseAll);res.once('close',releaseAll);}
      if(res.destroyed && !res.writableEnded) barrier.completeRequest(req);
    }
  };
}
require('./eeb-routes')(router,route);
require('./case-routes')(router,route);
operations.register(router,route,fileHeaders,fileResponse);
router.get('/',route(null,({a})=>({
  ...operations.overview(a),
  profile:store.profile(a.uid),safeStatus:safe.status(store.profile(a.uid).safe),budget,
  messages:store.list(a),canPrepare:a.can('sendMail'),canSend:false,
  canEditCases:a.can('editCases'),canViewCases:a.can('viewCases'),
  canDeadlines:a.can('menuDeadlines')&&a.can('menuCalendar'),canFollowups:a.can('menuTasks'),
  canFile:a.can('viewDocuments') && a.can('editDocuments') && a.can('menuFileExplorer') && a.can('editCases'),
  canBrowse:a.can('viewDocuments') && a.can('menuFileExplorer'),transport:'offline'
})));
router.get('/courts',route(null,()=>courts()));
router.put('/profile',route('profile',({body,change})=>change(a=>{
  const from=field(body.from),fromSafeId=safeId(body.fromSafeId);
  check(from || !fromSafeId,'Bitte einen Absendernamen eingeben.');
  const previous=store.profile(a.uid);
  const record=previous.safe;
  const changed=from!==previous.from||fromSafeId!==previous.fromSafeId;
  const next=changed&&record?.card?{card:record.card,consent:null}:record;
  return {profile:store.setProfile(a.uid,body,{from,fromSafeId,safe:next}),safeStatus:safe.status(next)};
})));
router.put('/profile/safe',route('safe',({body,change})=>change(a=>{
  const {revision,...values}=body;
  const previous=store.profile(a.uid);
  check(revision===previous.revision,store.changes,409);
  const record=safe.registration(previous.safe,values);
  return {profile:store.setProfile(a.uid,body,{from:previous.from,fromSafeId:previous.fromSafeId,safe:record}),
    safeStatus:safe.status(record)};
})));
function edit({id,body,change}) {
  return change(a=>{
    a.rights('sendMail');
    const old=id?store.get(a,id,body):null;
    check(!old || old.kind==='draft','Nur Entwürfe können geändert werden.',409);
    const caseId=a.caseCheck(body.caseId,true);
    if(old?.caseId) {
      a.caseCheck(old.caseId,true);
      check(caseId===old.caseId || !body.keep?.length,'Vor einem Fallwechsel bitte alle bisherigen Anlagen entfernen.',409);
    }
    const {fields,files}=draft(body,old,f=>store.file(a,old,f.id));
    if(body.replyId) {
      const source=store.get(a,field(body.replyId));
      check(source.kind==='inbox' && !source.simulation && source.caseId===caseId,'Antworten sind nur auf Originaleingänge in derselben Akte möglich.',409);
      fields.replyId=source.id;
      if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(source.messageId)) fields.replyTo=source.messageId;
    }
    return {message:store.save(a,old,fields,files,'draft',caseId)};
  });
}
router.post('/drafts',route('draft',edit));
router.put('/drafts/:id',route('draft',edit));
router.delete('/drafts/:id',route('discard',({id,body,change})=>change(a=>{
  a.rights('sendMail');
  const e=store.get(a,id,body);
  a.caseCheck(e.caseId,true);
  store.removeDraft(a,e);
  return {removed:true,caseId:e.caseId};
})));
router.post('/import',route('import',async({req,body,change})=>{
  const {fields,files,dedup}=await incoming(body);
  return change(a=>{
    check(!req.aborted,'Import abgebrochen.');
    const previous=store.existing(a,dedup,fields.fingerprint);
    if(previous) return {message:previous,duplicate:true};
    const {caseId,assignment}=caseTools.matchImport(a,fields);
    return {message:store.save(a,null,{...fields,assignment},files,'inbox',caseId,dedup),duplicate:false};
  });
}));
router.get('/messages/:id',route(null,({a,id})=>({message:store.get(a,id)})));
router.patch('/messages/:id',route('update',({id,body,change})=>change(a=>{
  const e=store.get(a,id,body);
  check(e.kind==='inbox','Nur der Posteingang kann zugeordnet werden.',409);
  const caseId=body.caseId===undefined?e.caseId:a.caseCheck(body.caseId,true);
  if(caseId!==e.caseId) {
    a.caseCheck(e.caseId,true);
    check(!e.eebReplyId&&!e.simulation,'Eine Antwort oder Testkopie bindet diesen Eingang an die Akte.',409);
    caseTools.beforeReassign(a,e);
    check(!db.prepare("SELECT 1 FROM doc_links WHERE module='ebo' AND owner_id=?").get(id),
      'Anlagen wurden bereits in dieser Akte abgelegt. Bitte zuerst die Ablage prüfen.',409);
  }
  const unread=typeof body.unread==='boolean'?body.unread:e.unread;
  return {message:store.save(a,e,{...e,unread,assignment:caseId===e.caseId?e.assignment:null},e.files,e.kind,caseId)};
})));
router.post('/messages/:id/prepare',route('prepare',async({a,id,body,change,req,reserve})=>{
  a.rights('sendMail');
  const e=store.get(a,id,body);
  const profile=store.profile(a.uid);
  a.caseCheck(e.caseId,true);
  check(e.kind==='draft' && body.profileRevision===profile.revision,store.changes,409);
  check(body.confirm===true,'Bitte die Angaben vor der Vorbereitung bestätigen.');
  check(!e.files.some(f=>/\.tiff?$/i.test(f.name))||body.confirmTiff===true,
    'Bitte bestätigen, dass die ergänzende TIFF-Darstellung erforderlich ist.');
  if(e.toCourtCode) check(courts().items[e.toCourtCode]===e.to,'Bitte die Gerichtsangaben aktualisieren.',409);
  const {fields,file}=prepare(e,profile);
  const contents=e.files.filter(f=>!/\.(p7s|pkcs7)$/i.test(f.name));
  reserve(capacity.cost(e));
  let formats;
  try {
    formats=await inspectFiles(contents,f=>{
      check(!req.aborted,'Abgebrochen.',409);
      return store.file(a,e,f.id);
    });
  } catch(error) {
    if(error instanceof InputError)throw error;
    throw new InputError('Dateiprüfung nicht abgeschlossen. Bitte erneut versuchen.',503);
  }
  const problem=formats.findIndex(f=>f.state!=='structure');
  check(problem<0,'Dokument '+(problem+1)+' ist nicht lesbar, verschlüsselt oder enthält aktive bzw. eingebettete Inhalte.',422);
  return change(actor=>{
    actor.rights('sendMail');
    actor.caseCheck(e.caseId,true);
    check(!req.aborted && actor.uid===a.uid && store.profile(a.uid).revision===profile.revision,store.changes,409);
    store.get(actor,id,body);
    for(const f of e.files)store.file(actor,e,f.id);
    return {message:store.save(actor,e,{...e,...fields},[...e.files,file],'prepared',e.caseId)};
  });
}));
router.post('/messages/:id/preflight',route(null,({a,id,body,reserve})=>{
  a.rights('sendMail');
  const e=store.get(a,id,body);
  a.caseCheck(e.caseId,true);
  reserve(capacity.cost(e));
  const packet=preparePackage(e,fid=>store.file(a,e,fid),true);
  // Only a local consistency report. No files, addresses or transport calls.
  return {transport:'offline',version:packet.version,pdfs:packet.files.filter(f=>/\.pdf$/i.test(f.name)).length,
    bytes:packet.files.reduce((sum,file)=>sum+file.size,0),
    hasSenderId:!!packet.fromSafeId,hasRecipientId:!!packet.toSafeId};
}));
router.post('/messages/:id/report',route(null,async({a,id,req,body,res,reserve})=>{
  const e=store.get(a,id,body),profile=store.profile(a.uid);
  check(['inbox','prepared'].includes(e.kind),'Zuerst das Paket vorbereiten.',409);
  function authorize() {
    check(!req.aborted,'Abgebrochen.',409);
    const actor=store.actor(req);
    if(e.kind==='prepared'){
      actor.rights('sendMail');
      check(store.profile(actor.uid).revision===profile.revision,store.changes,409);
    }
    check(actor.uid===a.uid && actor.permitted(e.caseId),'Kein Zugriff auf die Akte.',403);
  }
  authorize();
  reserve(capacity.cost(e));
  if(e.kind==='prepared')preparePackage(e,fid=>store.file(a,e,fid),true);
  const result=await localReport(e,profile,f=>store.file(a,e,f.id),authorize);
  store.get(store.actor(req),id,body);
  if(body.download===true)return fileResponse(res,'eBO-Pruefbericht-'+id+'.html',Buffer.from(reportHtml(result)));
  return result;
}));
router.get('/messages/:id/package',route(null,async({a,id,res,req,reserve})=>{
  a.rights('sendMail');
  const e=store.get(a,id);
  check(e.kind==='prepared','Zuerst ein XJustiz-Paket vorbereiten.',409);
  const files=e.files.filter(f=>!f.receipt);
  reserve(capacity.cost(e));
  fileHeaders(res,'XJustiz-'+e.messageId+'.zip');
  const chunks=zipChunks(files,f=>{
    const actor=store.actor(req);
    actor.rights('sendMail');
    check(actor.uid===a.uid&&actor.permitted(e.caseId),'Kein Zugriff.',403);
    return store.file(actor,e,f.id);
  });
  await pipeline(Readable.from(chunks,{objectMode:false}),res);
}));
router.post('/messages/:id/receipts',route('receipt',({id,body,change})=>change(a=>{
  a.rights('sendMail');
  const e=store.get(a,id,body);
  a.caseCheck(e.caseId,true);
  check(e.kind==='prepared','Bitte zuerst das Paket erstellen.',409);
  const receipts=uploads(body.files);
  check(receipts.length===1 && receipts[0].bytes.length<=5*1024*1024 &&
    (pdf(receipts[0]) || /\.(xml|p7s|pkcs7)$/i.test(receipts[0].name)),
    'Bitte einen Beleg als PDF, XML oder Signaturdatei bis 5 MiB auswählen.');
  check(e.files.filter(f=>f.receipt).length<10,'Höchstens zehn Belege pro Paket.');
  const file=receipts[0];
  check(!e.files.some(f=>f.name.toLowerCase()===file.name.toLowerCase()),'Dieser Dateiname ist bereits vergeben.',409);
  return {message:store.save(a,e,e,[...e.files,{...file,receipt:true}],e.kind,e.caseId)};
})));
router.get('/messages/:id/files/:fid',route(null,({a,id,fid,res,reserve})=>{
  const e=store.get(a,id);
  reserve(e.files.find(f=>f.id===fid)?.size||0);
  const f=store.file(a,e,fid);
  fileResponse(res,f.name,f.bytes);
}));
router.post('/messages/:id/files/:fid/file',route('file',async({a,id,fid,body,req,reserve})=>{
  const e=store.get(a,id,body);
  reserve(e.files.find(f=>f.id===fid)?.size||0);
  const f=store.file(a,e,fid);
  check(body.confirm===true && e.kind==='inbox' && !e.simulation && e.caseId && pdf(f),
    'Bitte einen Eingang einer Akte zuordnen und die PDF-Ablage bestätigen.');
  function checkNow() {
    const current=store.actor(req);
    current.rights('viewDocuments','editDocuments','menuFileExplorer');
    current.caseCheck(e.caseId,true);
    return store.get(current,id,body).caseId===e.caseId;
  }
  checkNow();
  const authorized=moduleFiles.guard(req,'editDocuments',e.caseId,checkNow);
  const previous=moduleFiles.resolve('ebo',id,fid,false,e.caseId);
  if(previous) {
    check(authorized(previous.row),'Kein Zugriff auf die bestehende Ablage.',403);
    check(previous.row.sha256===f.sha256 && (previous.filePath || previous.row.cloud_mount_id),
      'Die bestehende Ablage ist nicht verfügbar oder wurde verändert. Bitte in der Akte prüfen.',409);
    return {caseId:e.caseId,fileId:previous.row.id,reused:true};
  }
  const saved=await moduleFiles.storeAsync({
    module:'ebo',area:'case',folders:['00 - Eingang','eBO'],ownerId:id,slot:fid,caseId:e.caseId,
    filename:f.name,mimeType:'application/pdf',bytes:f.bytes,createdBy:a.uid
  },authorized);
  check(authorized(saved.row),'Die Zuordnung hat sich geändert.',409);
  return {caseId:e.caseId,fileId:saved.id,reused:saved.reused};
}));
module.exports=router;
