'use strict';
const {pipeline}=require('node:stream/promises');
const {Readable}=require('node:stream');
const control=require('./control');
const lab=require('./lab');
const client=require('./lab-client');
const signatures=require('./signatures');
const store=require('./store');
const {zipChunks}=require('./bundle');
const {check,hash}=require('./exchange');
const {cost}=require('./capacity');

function overview(a) {
  const settings=control.view(control.get(a.uid));
  return {labEnabled:client.enabled(),dssEnabled:signatures.enabled(),certificateWarnings:settings.warnings,
    jobs:lab.list(a)};
}
// Unveränderte Originale plus eine separate Zuordnungstabelle und technische
// Nachweise. Das technische Backup bleibt für die Rücksicherung maßgeblich.
async function archive({a,id,body,res,req,reserve},fileHeaders){
  const e=store.get(a,id,body);
  check(body.confirm===true&&e.kind!=='draft','Archiv nur für einen bestätigten Nachrichtenstand.',409);
  reserve(Math.max(cost(e),...e.files.map(f=>f.size)));
  const job=lab.get(a.uid,e.labSourceId||e.id);
  if(e.labSourceId)store.get(a,e.labSourceId);
  const items=[];
  const files=e.files.map((f,i)=>{
    const prefix=String(i+1).padStart(4,'0')+'_';
    const name=prefix+(Buffer.byteLength(f.name)<240?f.name:'Original.bin');
    items.push({name,id:f.id});
    return {...f,archiveName:name};
  });
  const evidence=[];
  function append(name,bytes) {
    items.push({name,bytes});evidence.push({name,size:bytes.length,sha256:hash(bytes)});
  }
  if(job?.proof) {
    const {evidence:receipts,...report}=job.proof;
    append('OSCI-Test.json',Buffer.from(JSON.stringify(report,null,2)));
    for(const [key,name] of [['store','Test-Eingang.mime'],['pickup','Test-Abholung.mime'],['manager','Test-Manager.der']])
      append(name,Buffer.from(receipts[key],'base64'));
  }
  for(const [fid,result] of Object.entries(e.signatureChecks||{})) {
    if(result.report)append('DSS-'+fid+'.xml',Buffer.from(result.report));
  }
  const manifest={format:'ebo-archiv-1',exportedAt:new Date().toISOString(),sent:false,
    note:'Lokale Archivkopie. Kein Zustellnachweis.',message:{...e,files},job:lab.summary(job),evidence};
  items.push({name:'Manifest.json',bytes:Buffer.from(JSON.stringify(manifest,null,2))});
  fileHeaders(res,'eBO-Archiv-'+e.id+'.zip');
  const chunks=zipChunks(items,item=>{
    const actor=store.actor(req);
    check(actor.uid===a.uid&&actor.permitted(e.caseId),'Kein Zugriff.',403);
    return {name:item.name,bytes:item.bytes||store.file(actor,e,item.id).bytes};
  },true);
  await pipeline(Readable.from(chunks,{objectMode:false}),res);
}
function register(router,route,fileHeaders,fileResponse){
  router.get('/control',route(null,async({req,a})=>{
    const health=await client.health();
    const actor=store.actor(req);
    check(actor.uid===a.uid,store.changes,409);
    return {...overview(actor),health,control:control.view(control.get(actor.uid)),purposes:control.purposes};
  }));
  router.put('/control',route('control',({body,change})=>change(a=>({
    control:control.edit(a.uid,body,client.enabled())
  }))));
  router.get('/certificates/:fid',route(null,({a,fid,res})=>{
    const c=control.get(a.uid).certs.find(c=>c.id===fid);
    check(c,'Zertifikat nicht gefunden.',404);
    fileResponse(res,'Zertifikat-'+c.id+'.der',Buffer.from(c.data,'base64'));
  }));
  router.post('/messages/:id/lab',route('lab',({body,id,change})=>change(a=>({
    job:lab.queue(a,id,body)
  }))));
  router.delete('/messages/:id/lab',route('labCancel',({body,id,change})=>change(a=>({
    job:lab.cancel(a,id,body)
  }))));
  router.post('/lab/pickup',route('labPickup',({a})=>lab.poll(a.uid,true)));
  router.post('/messages/:id/verify/:fid',route('signatures',signatures.inspectFile));
  router.post('/messages/:id/archive',route('archive',args=>archive(args,fileHeaders)));
}
module.exports={register,overview};
