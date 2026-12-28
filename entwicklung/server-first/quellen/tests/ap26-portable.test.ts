import test from 'node:test';
import assert from 'node:assert/strict';
import {createVault,revise} from '@betreuungsbuero/offline/crypto';
import {initialWork,parseWork} from '@betreuungsbuero/offline/model';
import {documentInitial,parseDocumentWork} from '@betreuungsbuero/offline/documentation';
import {openPortable,changePortable,requirePortableReturn,isDocument} from '@betreuungsbuero/offline/portable';
import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const password='Synthetische portable Passphrase!',caseId='11111111-1111-4111-8111-111111111111';
const scope=()=>({origin:'https://office.invalid',installationId:randomUUID(),actor:'editor',deviceId:randomUUID(),mode:'poc' as const,lease:[new Date(Date.now()+86400000).toISOString(),1] as [string,number]});
const note=()=>initialWork({caseId,title:'Nur synthetisch',note:'Ausgangswert',revision:1,canWrite:true});
test('AP26 portable note file retains authenticated identity and exact text; wrong passwords and tampered scopes fail',async()=>{
 const original=await createVault(note(),scope(),password),text=JSON.stringify(original.envelope),opened=await openPortable(text,password),changed=await changePortable(opened,'<script>kein Code</script> & Grüße\nzweite Zeile');
 requirePortableReturn(original,changed);assert.equal(changed.envelope.generation,2);assert.equal(isDocument(changed.work),false);assert.equal(changed.work.phase,'pending');assert.equal(changed.work.command?.mutationId.length,36);assert.deepEqual(changed.envelope.scope,original.envelope.scope);assert.equal(JSON.stringify(changed.envelope).includes('kein Code'),false);assert.deepEqual((await openPortable(JSON.stringify(changed.envelope),password)).work,changed.work);assert.equal(JSON.stringify(original.envelope),text);
 await assert.rejects(openPortable(text,'Vollkommen falsches Passwort!'),/Passphrase falsch/);await assert.rejects(openPortable(JSON.stringify({...original.envelope,scope:{...original.envelope.scope,actor:'other'}}),password),/Passphrase falsch/);
 await assert.rejects(openPortable(JSON.stringify({...original.envelope,scope:{...original.envelope.scope,origin:'http://office.invalid'}}),password),/sichere Büroadresse/);
});
test('AP26 portable documentation preserves report choices and historical fields; expired or unresolved work cannot be edited',async()=>{
 const fields={freeDetail:'Gespräch',note:'Intern',reportRelevant:true,topicCodes:['health','historical-topic'],reportTargets:['annual','historical-target']};
 const work=documentInitial({caseId,entryId:randomUUID(),title:'Vorgang',revision:7,canWrite:true,fields,reportSummary:'Gespräch',date:'2026-10-09',actor:'editor',attachmentCount:0});
 const original=await createVault(work,scope(),password,parseDocumentWork),changed=await changePortable(original,{...fields,freeDetail:'Geänderter Verlauf',reportRelevant:false});requirePortableReturn(original,changed);assert.ok(isDocument(changed.work));assert.deepEqual(changed.work.fields,{...fields,freeDetail:'Geänderter Verlauf',reportRelevant:false});assert.deepEqual(changed.work.baseFields,fields);assert.deepEqual(changed.work.history,[]);
 const sending=await revise(changed,{...changed.work,phase:'sending'},parseDocumentWork);await assert.rejects(changePortable(sending,fields),/Zuerst/);
 const expired=await createVault(note(),{...scope(),lease:['2000-01-01T00:00:00Z',1]},password,parseWork);assert.equal((await openPortable(JSON.stringify(expired.envelope),password)).work.caseId,caseId);await assert.rejects(changePortable(expired,'Später'),/Offlinefrist abgelaufen/);
});
test('AP26 portable return rejects stale, foreign, locally pending and mismatched-base selections',async()=>{
 const original=await createVault(note(),scope(),password),changed=await changePortable(original,'Rückkehr');
 assert.throws(()=>requirePortableReturn(original,original),/passt nicht/);
 assert.throws(()=>requirePortableReturn(changed,changed),/passt nicht/);
 const newer=await changePortable(changed,'Zweite Dateibearbeitung');assert.throws(()=>requirePortableReturn(changed,newer),/offene lokale/);
 assert.throws(()=>requirePortableReturn(original,{...changed,envelope:{...changed.envelope,scope:{...changed.envelope.scope,actor:'other'}}}),/passt nicht/);
 assert.throws(()=>requirePortableReturn(original,{...changed,work:{...changed.work,baseRevision:999}}),/Ausgangsversion/);
 if(!isDocument(changed.work)){const wrongBase={...changed,work:{...changed.work,baseNote:'anderer Text'}};assert.throws(()=>requirePortableReturn(original,wrongBase),/Ausgangsnotiz/);}
});
test('AP26 blank portable artifact pins inline code and style, contains no external imports or embedded working data',async()=>{
 const html=await readFile('build/portable/app.html','utf8'),manifest=JSON.parse(await readFile('build/portable/manifest.json','utf8'));
 assert.deepEqual(manifest.inputFormats.transport,[1,2]);
 assert.equal(manifest.htmlSha256,createHash('sha256').update(html).digest('hex'));assert.equal(manifest.dataIncluded,false);assert.equal(manifest.settingsIncluded,false);assert.equal(manifest.networkAccess,false);
 assert.doesNotMatch(html,/<(?:script|link)\b[^>]*(?:src|href)=|type="module"|__[A-Z]+__|data:application\/pdf|Künstliche Ausgangsnotiz/);
 const script=html.match(/<script>([\s\S]*?)<\/script>/)![1],style=html.match(/<style>([\s\S]*?)<\/style>/)![1];
 for(const text of [script,style])assert.ok(html.includes('sha256-'+createHash('sha256').update(text).digest('base64')));
 assert.ok(html.includes("connect-src 'none'"));assert.doesNotMatch(script,/fetch\(|XMLHttpRequest|indexedDB|localStorage|serviceWorker/);
});
