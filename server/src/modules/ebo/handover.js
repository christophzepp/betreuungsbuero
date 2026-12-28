'use strict';
// Interner Test mit einem in safe-directory.js erzeugten Testverzeichnis.
// Kein HTTP-Endpunkt, keine Netzwerkverbindung und keine Versandberechtigung.
const {check,courts}=require('./exchange');
const {currentProfile}=require('./xjustiz');
const {checkHandover}=require('./safe-directory');
const {preparePackage}=require('./vibilia-package');
const store=require('./store');

function checkTestHandover(req,{id,revision,profileRevision},directory) {
  check(req.session?.mode==='online','Bitte im Online-Modus anmelden.',403);
  return validate(()=>store.actor(req),{id,revision,profileRevision},directory);
}
function validate(authorize,{id,revision,profileRevision},directory) {
  function load() {
    const actor=authorize();
    actor.rights('sendMail');
    const entry=store.get(actor,id,{revision});
    actor.caseCheck(entry.caseId,true);
    const profile=store.profile(actor.uid);
    check(profile.revision===profileRevision && profile.from===entry.from &&
      !!profile.fromSafeId && profile.fromSafeId===entry.fromSafeId,store.changes,409);
    check(entry.kind==='prepared' && currentProfile(entry) &&
      (!entry.toCourtCode||courts().items[entry.toCourtCode]===entry.to),
      'Bitte die Version der Nachricht und die Gerichtsangaben prüfen.',409);
    return {actor,entry,profile};
  }
  const {actor,entry,profile}=load();
  const packet=preparePackage(entry,fid=>store.file(actor,entry,fid),true);
  // Zuerst alle Dateiprüfungen abschließen. Erst unmittelbar vor der simulierten
  // Übergabe beide Identitäten neu abfragen. Keine Daten aus einem früheren Lauf.
  const result=checkHandover(profile.safe,packet,directory);
  check(load().actor.uid===actor.uid,store.changes,409);
  return Object.freeze({...result,sent:false,messageId:packet.messageId});
}

module.exports={checkTestHandover,validate};
