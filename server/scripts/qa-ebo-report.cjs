'use strict';
// Lokaler Abgleich der beiden synthetischen Testläufe. Das JSON selbst
// ist kein kryptografischer Nachweis und wird nie in die Anwendung importiert.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {incoming,hash}=require('../src/modules/ebo/exchange');
const {localReport}=require('../src/modules/ebo/report');
const {reportHtml}=require('../src/modules/ebo/report-html');

function compare(entry,files,proof) {
  assert.ok(proof?.demo===true && proof.sent===false);
  assert.match(proof.messageId,/^OSCI-DEMO-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
  assert.ok(entry.messageId && proof.xjustizId===entry.messageId);
  for (const key of ['creation','reception']) {
    assert.match(proof[key],/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    assert.equal(new Date(proof[key]).toISOString(),proof[key].replace('Z','.000Z'));
  }
  assert.ok(Date.parse(proof.reception)>=Date.parse(proof.creation));
  const keys=['originator','author','reader','addressee','manager','vhnSigner'];
  for(const key of keys)assert.match(proof.roles[key],/^[0-9a-f]{64}$/);
  assert.equal(new Set(keys.map(key=>proof.roles[key])).size,keys.length);
  const claims=proof.files.map(f=>f.bytes+'/'+f.sha256).sort();
  const actual=files.filter(f=>!f.original).map(f=>f.bytes.length+'/'+hash(f.bytes)).sort();
  assert.deepEqual(actual,claims);
  return {messageId:proof.messageId,creation:proof.creation,reception:proof.reception};
}
async function run(path,json) {
  const {fields,files}=await incoming({files:[{name:'Probe.zip',bytes:fs.readFileSync(path)}]});
  const proof=compare(fields,files,JSON.parse(fs.readFileSync(json,'utf8')));
  const report=await localReport({...fields,kind:'inbox',files:files.map(f=>({...f,size:f.bytes.length,sha256:hash(f.bytes)}))},
    {},file=>file,()=>{});
  return reportHtml(report,proof);
}
module.exports={compare,run};
if(require.main===module)run(...process.argv.slice(2)).then(s=>process.stdout.write(s)).catch(()=>{
  console.error('Testprotokoll oder Paket ungültig. Bitte dasselbe Testpaket und die zugehörige Java-Ausgabe verwenden.');
  process.exitCode=1;
});
