'use strict';
const {inspectFiles}=require('./formats');
const {InputError}=require('./exchange');
const {formatXJustizSubject,currentProfile}=require('./xjustiz');
const {preflight}=require('./safe');

const signature=/\.(p7s|pkcs7|p7m)$/i;
const auxiliary=/^(?:xjustiz_nachricht\.xml|vhn\.xml(?:\.p7s|\.pkcs7)?)$/i;

// Angaben aus importierten Dateien sind nie Beleg für die Identität des Senders,
// einen Eingangszeitpunkt oder den Status einer qualifizierten Signatur.
async function localReport(entry,profile,read,assertAccess) {
  const files=entry.files.filter(f=>!f.receipt&&!f.original);
  const position=new Map((entry.orderedNames||[]).map((name,i)=>[name,i]));
  const docs=files.filter(f=>!signature.test(f.name)&&!auxiliary.test(f.name))
    .sort((a,b)=>(position.get(a.name)??Infinity)-(position.get(b.name)??Infinity));
  const sigs=files.filter(f=>signature.test(f.name)&&!auxiliary.test(f.name));
  const pairs=new Map();
  for(const s of sigs) {
    const name=s.name.replace(signature,'');
    if(docs.some(d=>d.name===name))pairs.set(name,1+(pairs.get(name)||0));
  }
  const orphaned=sigs.filter(s=>!pairs.has(s.name.replace(signature,''))).map(s=>s.name);
  // Auch XML, VHN und abgesetzte Signaturcontainer auf Lesbarkeit und lokale Integrität prüfen.
  for(const f of files)if(auxiliary.test(f.name)||signature.test(f.name))read(f);
  let formats;
  try {formats=await inspectFiles(docs,f=>{assertAccess();return read(f);});}
  catch(error) {
    if(error instanceof InputError)throw error;
    throw new InputError('Die lokale Dateiprüfung konnte nicht abgeschlossen werden. Bitte erneut versuchen.',503);
  }
  assertAccess();
  const checks=Object.values(entry.signatureChecks||{});
  const documents=docs.map((f,i)=>({
    name:f.name,extension:f.name.includes('.')?f.name.split('.').at(-1):'',
    size:f.size,sha256:f.sha256,referenced:position.has(f.name)||entry.kind==='prepared',
    detached:pairs.get(f.name)||0,...formats[i],
    checks:checks.filter(c=>c.document===f.id&&c.sha256===f.sha256)
      .map(c=>({checkedAt:c.checkedAt,signatures:c.signatures,detached:!!c.signature}))
  }));
  const address=entry.kind==='prepared'?preflight(profile.safe,entry):null;
  return {
    checkedAt:new Date().toISOString(),mode:'offline',transportVerified:false,
    messageId:entry.messageId,version:entry.version,subject:formatXJustizSubject(entry),
    simulation:entry.simulation===true,replyTo:entry.replyTo,eeb:entry.eeb,
    eebRequested:entry.eebRequested,eebFiles:entry.eebFiles,missing:entry.missing||[],
    from:entry.from,fromSafeId:entry.fromSafeId,to:entry.to,toSafeId:entry.toSafeId,
    ownRef:entry.ownRef,otherRef:entry.otherRef,
    transportId:null,creation:null,reception:null,channel:null,qesVerified:false,
    documents,orphaned,vhn:entry.vhn??null,
    signedVhnPresent:files.some(f=>/^vhn\.xml\.(p7s|pkcs7)$/i.test(f.name)),
    count:files.length,bytes:files.reduce((sum,f)=>sum+f.size,0),
    address:address?{state:address.state,singleRecipient:address.singleRecipient,currentProfile:currentProfile(entry),
      senderMatches:address.senderMatches&&!!entry.fromSafeId&&entry.fromSafeId===profile.fromSafeId&&entry.from===profile.from,
      directoryChecked:false}:null
  };
}
module.exports={localReport};
