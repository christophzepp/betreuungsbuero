'use strict';
// Optionale Ergänzung zum UI-Test. Nur im temporären Büro mit zwei lokalen Testdiensten.
const assert=require('node:assert/strict');
const fs=require('node:fs');
module.exports=async({page,doc,api,click,action,field,ready,snap,delay})=>{
  assert.equal(process.env.EBO_LAB,'isolated-test');
  for(const key of ['EBO_LAB_HOST','EBO_DSS_HOST'])assert.equal(process.env[key],'127.0.0.1');
  page.setDefaultTimeout(12000);
  const sample=require('../../integrations/ebo-lab/sample.cjs').sample();
  const read=path=>api('ebo/'+path,undefined,'GET');
  const current=await read('');
  const {profile}=await api('ebo/profile',{from:'Laborbüro',fromSafeId:'DE.Test.Buero',revision:current.profile.revision},'PUT');
  const card=JSON.parse(fs.readFileSync(process.env.EBO_LAB_DIRECTORY)).records[0].card;
  const saved=await api('ebo/profile/safe',{revision:profile.revision,action:'save',...card},'PUT');
  const consent=await api('ebo/profile/safe',{revision:saved.profile.revision,action:'consent',version:saved.safeStatus.version,confirm:true},'PUT');
  const {message:draft}=await api('ebo/drafts',{subject:'Testlauf im Browser',to:'Amtsgericht Bonn',toSafeId:'DE.Test.Gericht',toCourtCode:'R3201',
    otherRef:'neu',files:[{name:'Probe.pdf',base64:sample.pdf},{name:'Probe.pdf.p7s',base64:sample.sig}]});
  const path='messages/'+draft.id;
  const {message}=await api('ebo/'+path+'/prepare',{revision:draft.revision,confirm:true,profileRevision:consent.profile.revision});
  const signature=message.files.find(f=>f.name.endsWith('p7s'));
  await action('close').click();
  await doc.waitFor({state:'detached'});
  await page.evaluate(()=>window.openEboMailbox());await ready();
  await doc.locator('[data-do="folder"][data-value="prepared"]').click();await ready();
  await doc.locator('[data-do="select"][data-value="'+message.id+'"]').click();await ready();
  await doc.locator('[data-do="ops-dss"][data-value="'+signature.id+'"]').click();await ready();
  await doc.locator('.eb-verification summary').first().click();
  assert.match(await doc.innerText(),/Qualifikation, Vertrauenskette und Sperrstatus bleiben offen/);
  const result=(await read(path)).message.signatureChecks[signature.id];
  assert.equal(result.qesVerified,false);
  assert.equal(result.signatures[0].integrity,true);
  await snap('labor-dss');
  await click('ops-send');
  for(let n=0;n<40&&!await action('ops-poll').count();n++){
    await delay(750);await click('ops-state');
    assert.doesNotMatch(await doc.innerText(),/Ausgang unklar|Erneuter Versuch geplant|Prüfung erforderlich|Datensatz nicht prüfbar/);
  }
  assert.match(await doc.innerText(),/Testkopie zum Abruf bereit/);
  await snap('labor-osci');await click('ops-poll');
  await click('ops-inbox');
  assert.match(await doc.innerText(),/Testkopie/);
  await click('ops-home');
  await field('minutes').fill('17');await field('auto').check();
  await click('ops-schedule');
  assert.equal(await field('auto').isChecked(),true);
  assert.equal(await field('minutes').inputValue(),'17');
  await click('ops-poll');assert.match(await doc.innerText(),/weniger als 15 Minuten/);
  await snap('labor-abruf');
  const box=await read('');
  assert.equal(box.messages.filter(m=>m.simulation).length,1);
  assert.equal(box.jobs.find(j=>j.id===message.id).state,'collected');
  console.log('PASS Browser mit beiden Java-Diensten, DSS, OSCI, Status, Abruf, Testkopie, Zeitplan und Abrufsperre');
};
