'use strict';

const router=require('express').Router();
const {randomUUID,randomBytes,createHash,createHmac}=require('node:crypto');
const db=require('../../database');
const secrets=require('../../security/crypto');
const {requireAuth,requireOnlineMode}=require('../../middleware/authentication');
const {hasPermission}=require('../../middleware/authorization');
const {logAction}=require('../../middleware/audit');
const barrier=require('../../middleware/application-write-barrier');
const {darfBearbeiten}=require('../cases/case-visibility');
const {baseURL,fail}=require('../../integrations/actual/transport');
const {monthsEnding}=require('../../integrations/actual/summary');
const actual=require('../../integrations/actual');

const errors={
  ACCESS:[403,'Für den Budgetvergleich fehlen Rechte für diesen Fall, Finanzdaten oder persönliche Zugänge.'],
  ADDRESS:[400,'HTTPS-Adresse des Actual-Servers prüfen. Interne Ziele müssen auf dem Büroserver freigegeben sein.'],
  AUTH:[400,'Bitte einen gültigen Actual-API-Schlüssel für genau ein Budget verwenden.'],
  SCOPE:[400,'Der API-Schlüssel muss genau ein aktives Budget freigeben. Bitte den Zugriff in Actual prüfen.'],
  KEY:[400,'Das Verschlüsselungspasswort des Budgets fehlt oder passt nicht.'],
  CHANGED:[409,'Das verknüpfte Budget hat sich geändert. Bitte die Verbindung neu prüfen.'],
  REVIEW:[409,'Bitte Budget und Fall erneut prüfen und die Zuordnung bestätigen.'],
  LINKED:[409,'Dieses Budget ist bereits einer anderen Akte zugeordnet.'],
  DIFFERENT:[409,'Für diesen Fall ist bereits ein anderes Budget hinterlegt. Vor einem Wechsel die bisherigen Verbindungen trennen.'],
  BUSY:[429,'Es laufen bereits Budgetabgleiche. Bitte kurz warten.'],
  MONTH:[400,'Bitte den laufenden oder einen vergangenen Monat wählen.'],
  CURRENCY:[400,'Für den Vergleich wird ein in Euro geführtes Budget benötigt.'],
  AMOUNT:[422,'Betrag oder Aufteilung einer Buchung ist unklar. Bitte die Buchungen in Actual prüfen.'],
  SIZE:[413,'Die Budgetdaten sind für diesen Abruf zu groß.'],
  CONNECTION:[502,'Actual ist nicht erreichbar oder konnte das Budget nicht vollständig laden. Bitte Adresse, Zertifikat, Netzwerkfreigabe und Serverversion prüfen.'],
  STORAGE:[500,'Die persönliche Zuordnung konnte nicht sicher gelesen oder gespeichert werden.']
};
const proofKey=randomBytes(32);
const digest=value=>createHash('sha256').update(value.toLowerCase()).digest('hex');
const find=db.prepare('SELECT * FROM actual_budget_links WHERE user_id=? AND case_id=?');
const conflicting=db.prepare('SELECT 1 FROM actual_budget_links WHERE (budget_key=? OR sync_key=?) AND case_id<>?');
const different=db.prepare('SELECT 1 FROM actual_budget_links WHERE case_id=? AND user_id<>? AND budget_key<>?');
const user=db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND is_demo=0 AND allow_online=1');
const active=db.prepare('SELECT 1 FROM live_cases WHERE id=? AND archived=0');
const required=['viewCases','editCases','viewFinance','viewBankData','manageCredentials','manageBankConnections'];
function checked(uid,id,revision) {
  const actor=user.get(uid);
  if(!actor || process.env.DEMO_PACKAGE_BUILD==='1' || !required.every(p=>hasPermission(actor,'online',p)) ||
      !active.get(id) || !darfBearbeiten({userId:uid,isAdmin:!!actor.is_admin},id)) fail('ACCESS');
  const row=find.get(uid,id);
  if(revision!==undefined && (row?.revision||'')!==revision) fail('REVIEW');
  return row;
}
function decrypt(row) {
  if(!row) fail('REVIEW');
  const data=JSON.parse(secrets.decryptStrict(row.config_encrypted));
  if(data.uid!==row.user_id || data.id!==row.case_id || data.revision!==row.revision ||
      digest(data.fileId)!==row.budget_key || digest(data.groupId)!==row.sync_key) fail('STORAGE');
  return data;
}
function save(uid,id,data) {
  const revision=randomUUID();
  const cipher=secrets.encrypt(JSON.stringify({...data,uid,id,revision}));
  db.prepare(`INSERT INTO actual_budget_links(user_id,case_id,revision,budget_key,sync_key,config_encrypted)
    VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,case_id) DO UPDATE SET revision=excluded.revision,
    config_encrypted=excluded.config_encrypted,budget_key=excluded.budget_key,sync_key=excluded.sync_key`)
    .run(uid,id,revision,digest(data.fileId),digest(data.groupId),cipher);
}
function today() {
  const d=new Date();
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function status(row) {
  const month=today().slice(0,7);
  if(!row) return {connected:false,month,revision:''};
  try {
    const {url,name,mapping}=decrypt(row);
    return {connected:true,revision:row.revision,url,name,mapping,month};
  } catch {return {connected:true,revision:row.revision,unreadable:true,month};}
}
function proposal(body) {
  const url=baseURL(body.url);
  if(typeof body.token!=='string' || !/^actual_[a-zA-Z0-9_-]{43}$/.test(body.token)) fail('AUTH');
  const passphrase=body.passphrase??'';
  if(typeof passphrase!=='string' || passphrase.length>2048) fail('KEY');
  return {url,token:body.token,passphrase};
}
// Bind the preview to the user, case, exact credentials and current link. No
// credentials or draft data are saved until the user positively confirms.
function proof(uid,id,revision,cfg,view) {
  const {name,groupId,fileId,encrypted,expires}=view;
  return createHmac('sha256',proofKey).update(JSON.stringify([uid,id,revision,cfg,name,groupId,fileId,encrypted,expires])).digest('hex');
}
function unique(view,id,uid) {
  if(conflicting.get(digest(view.fileId),digest(view.groupId),id)) fail('LINKED');
  if(different.get(id,uid,digest(view.fileId))) fail('DIFFERENT');
}
function route(run) {
  return async(req,res)=>{
    const uid=Number(req.session.userId),id=req.params.id,body=req.body||{};
    const abort=new AbortController();
    const cancel=()=>abort.abort();
    res.once('close',cancel);
    try {
      if(req.method!=='GET' && (!req.is('application/json') || req.get('Sec-Fetch-Site')==='cross-site')) fail('ACCESS');
      const row=checked(uid,id);
      if(req.method!=='GET' && body.revision!==(row?.revision||'')) fail('REVIEW');
      const data=await run({uid,id,row,body,signal:abort.signal});
      if(abort.signal.aborted) return;
      if(req.method!=='GET') logAction(req,'actual.'+run.name,'case',id,{},{
        caseId:id,kategorie:'Finanzen',zweck:'Budgetvergleich',kanal:'Actual Budget'});
      res.json(data);
    } catch(e) {
      if(abort.signal.aborted) return;
      const code=Object.hasOwn(errors,e.code)?e.code:'STORAGE';
      res.status(errors[code][0]).json({code,error:errors[code][1]});
    } finally {
      res.off('close',cancel);
      // Bei Abbruch gibt es kein res.end(). Erst nach der Bereinigung des
      // Arbeitsverzeichnisses darf die Gesamtsicherung wieder anlaufen.
      if(abort.signal.aborted) barrier.completeRequest(req);
    }
  };
}
router.use(requireAuth,requireOnlineMode,(req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
router.get('/:id',route(({row})=>status(row)));
router.post('/:id/preview',route(async function preview({uid,id,body,signal}) {
  const config=proposal(body);
  const {name,fileId,groupId,encrypted}=await actual.read(config,null,null,signal);
  checked(uid,id,body.revision);
  const view={name,groupId,fileId,encrypted,expires:Date.now()+300000};
  unique(view,id,uid);
  return {...view,proof:proof(uid,id,body.revision,config,view)};
}));
router.put('/:id',route(function connect({uid,id,body}) {
  const config=proposal(body),view=body.preview;
  if(!view||body.confirm!==true||!Number.isSafeInteger(view.expires)||view.expires<Date.now()||
      view.proof!==proof(uid,id,body.revision,config,view)) fail('REVIEW');
  return db.transaction(()=>{
    const row=checked(uid,id,body.revision);
    unique(view,id,uid);
    const mapping=row?.budget_key===digest(view.fileId)&&row.sync_key===digest(view.groupId)&&
      !status(row).unreadable?decrypt(row).mapping:[];
    save(uid,id,{...config,passphrase:view.encrypted?config.passphrase:'',fileId:view.fileId,groupId:view.groupId,name:view.name,mapping});
    return status(find.get(uid,id));
  }).immediate();
}));
router.post('/:id/compare',route(async function compare({uid,id,row,body,signal}){
  const cfg=decrypt(row),day=today();
  monthsEnding(body.month);
  if(body.month>day.slice(0,7)) fail('MONTH');
  // No internal case, person, mapping or plan details are needed in the worker.
  const {url,token,passphrase,groupId,fileId}=cfg;
  const result=await actual.read({url,token,passphrase,groupId,fileId},body.month,day,signal);
  checked(uid,id,body.revision);
  if(result.name!==cfg.name || result.fileId!==fileId || result.groupId!==groupId) fail('CHANGED');
  return {report:result.report};
}));
router.put('/:id/categories',route(function categories({uid,id,row,body}){
  const {mapping}=body;
  const seen=new Set();
  if(!Array.isArray(mapping) || mapping.length>500 || mapping.some(x=>{
    if(!x || typeof x.id!=='string' || !x.id || x.id.length>150 || seen.has(x.id) ||
        typeof x.plan!=='string' || x.plan.length>250 || !['income','expenses'].includes(x.kind)) return true;
    seen.add(x.id);
    return false;
  })) fail('REVIEW');
  save(uid,id,{...decrypt(row),mapping:mapping.map(({id,plan,kind})=>({id,plan,kind}))});
  return status(find.get(uid,id));
}));
router.delete('/:id',route(function disconnect({uid,id,body}) {
  if(body.confirm!==true) fail('REVIEW');
  db.prepare('DELETE FROM actual_budget_links WHERE user_id=? AND case_id=?').run(uid,id);
  return status(null);
}));
module.exports=router;
