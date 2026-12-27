'use strict';
// Nur mit der temporären SQLite-Datenbank aus qa-calendar-plan.cjs aufrufen.
const assert=require('node:assert/strict');
module.exports=async function checkDetails(page,db,shot,mobile) {
  const month='2026-12-',day=month+'13',busy=month+'16';
  const deadlines=[['02','Mietvertrag prüfen'],['07','Jahresbericht'],['10','Belege einreichen'],
    ['13','Widerspruch einlegen'],['18','Abrechnung'],['23','Antrag abgeben'],['29','Kontoauszüge']];
  for(let i=1;i<=14;i++)deadlines.push(['16',i===14?'Anhörung bestätigen':'Nachweis '+i]);
  const fristen=deadlines.map(([d,title],i)=>({id:'m'+i,title,dueDate:month+d,status:'offen',routing:'none',
    critical:title==='Anhörung bestätigen',source:'manual',category:'sonstige'}));
  db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='b'").run(JSON.stringify({person:{firstName:'Jonas',lastName:'Muster'},fristen}));
  const visit=db.prepare("INSERT INTO calendar_events(id,title,start_at,end_at,case_id,case_label) VALUES(?,?,?,?,'a','Mara Beispiel')");
  const visits=[['01','09','Hausbesuch'],['03','11','Pflegeberatung'],['08','10','Bankgespräch'],
    ['10','14','Besichtigung'],['14','09','Sprechstunde'],['16','11','Hausbesuch'],['17','15','Telefonat'],
    ['21','10','Fallgespräch'],['22','14','Wohnberatung'],['28','09','Hausbesuch'],['30','11','Telefonat']];
  for(const [d,h,label] of visits)visit.run('v'+d,label,month+d+'T'+h+':00:00',month+d+'T'+h+':45:00');
  const todo=db.prepare("INSERT INTO todos(id,title,due_at,case_id,case_label,item_type) VALUES(?,?,?,'a','Mara Beispiel',?)");
  const todos=[['02','Post prüfen'],['04','Rückfrage','followup'],['09','Belege ordnen'],['11','Rückruf','followup'],
    ['15','Miete prüfen'],['16','Aktennotiz'],['16','Nachfragen','followup'],['21','Posteingang'],['30','Antwort prüfen','followup']];
  for(const [i,[d,label,type]] of todos.entries())todo.run('m'+i,label,month+d,type||'task');
  await page.evaluate(async day=>{await window.openCalendarFullView(day);await window.__calendarSetView('month')},day);
  const selected=page.locator(mobile?'.cal-mobile-event':'#calFullDayList .calagenda-card');
  await selected.first().waitFor();
  assert.equal(await selected.count(),1);
  assert.match(await selected.innerText(),/Widerspruch einlegen/);
  assert.match(await selected.innerText(),/Jonas Muster/);
  assert.equal(await page.getByText('Keine Termine, Aufgaben, Fristen oder Wiedervorlagen an diesem Tag.').count(),0);
  await shot('details');
  if(mobile){
    const tile=d=>page.locator('[data-calendar-day="'+d+'"]');
    assert.match(await tile(day).getAttribute('aria-label'),/1 Eintrag, 1 Frist/);
    await tile(busy).click();
    assert.equal(await selected.count(),17);
    await page.locator('[data-kp=menu]:visible').click();
    await page.locator('[data-kp=toggle]').click();
    await page.waitForFunction(()=>window.__calendarPlan.compact);
    await tile(day).click();
    assert.match(await tile(day).getAttribute('aria-label'),/1 Eintrag, 1 Frist/);
    assert.equal(await selected.count(),1);
  }else{
    const chip=title=>page.locator('.calgrid-chip').filter({hasText:title});
    const number=async()=>parseInt(await page.locator('.cal-status').innerText(),10);
    assert.equal(await number(),deadlines.length+visits.length+todos.length);
    assert.equal(await chip('Widerspruch einlegen').count(),1);
    assert.equal(await chip('Anhörung bestätigen').count(),1);
    assert.equal(await chip('Hausbesuch').count(),3);
    assert.equal(await chip('Hausbesuch').first().locator('.kp-person').innerText(),'Mara Beispiel');
    const more=page.locator('.calgrid-more[data-date="'+busy+'"]');
    assert.match(await more.innerText(),/\+14 weitere/);
    await more.press('Enter');
    const rows=page.locator('.kp-panel .kp-day-row');
    await rows.first().waitFor();
    assert.equal(await rows.count(),17);
    assert.equal(await rows.filter({hasText:'Hausbesuch'}).count(),1);
    await shot('tagesliste');
    await page.locator('.kp-panel [data-kp=close]').click();
    await page.locator('[data-kp=counts]').click();
    await page.locator('[data-kp=counts][aria-pressed=true]').waitFor();
    assert.equal(await chip('Widerspruch einlegen').count(),0);
    assert.equal(await number(),deadlines.length+visits.length+todos.length);
    assert.equal(await selected.count(),1);
    await page.locator('.calgrid-day [data-kp-day="'+busy+'"][data-kind=fristen]').click();
    assert.equal(await rows.count(),14);
    await page.locator('.kp-panel [data-kp=close]').click();
    await page.locator('[data-kp=details]').click();
    await chip('Widerspruch einlegen').waitFor();
    await page.locator('#calFullSearchInput').fill('Widerspruch');
    await page.waitForFunction(()=>document.querySelectorAll('.calgrid-chip').length===1);
    assert.equal(await number(),1);
    assert.equal(await more.count(),0);
    assert.equal(await selected.count(),1);
  }
  assert.deepEqual(await page.evaluate(()=>__qaOpened),[]);
  console.log('Monatsdetails, Tagesliste, Zähler und Fallbezug geprüft',mobile?'mobil':'Desktop');
};
