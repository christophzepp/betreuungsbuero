'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {compare,apply,show}=require('../src/shared/excel-compare');
const selected=diff=>diff.items.filter(x=>x.change).map(x=>x.change);
const patch=(path,value)=>({path,value});
const master=stammdaten=>({hasMaster:true,stammdaten});
const book=(...contacts)=>({hasAddress:true,contacts});

test('Aktenzeichen und Personenmerkmale werden mit beiden Dateien und der Fallübersicht abgeglichen',()=>{
  const person={firstName:'María',lastName:'Test',birthDate:'29.02.2000'};
  const current={fileNumber:'A 123',stammdaten:{person}};
  const ref={courtFileNumberRef:'a 123',clientFirstName:'Mari\u0301a',clientLastName:'TEST',clientBirthDate:'2000-02-29'};
  const source={...master({person,care:{fileNumber:'A 123'}}),...book(null,ref)};
  assert.deepEqual(compare(current,source).idWarnings,[]);
  assert.deepEqual(compare(current,book({courtFileNumberRef:'A 123'})).idWarnings,[]);
  assert.deepEqual(compare(current,book({...ref,courtFileNumberRef:'A 124'})).idWarnings,['Adressverzeichnis · Aktenzeichen']);
  assert.deepEqual(compare(current,book({...ref,clientBirthDate:'28.02.2000'})).idWarnings,['Adressverzeichnis · Geburtsdatum']);
  assert.match(compare({stammdaten:{}},book(ref)).idWarnings.join(' '),/keine vergleichbaren/);
  assert.match(compare(current,{...source,...book({lastName:'Andere'})}).idWarnings.join(' '),/Adressverzeichnis.*keine vergleichbaren/);
  assert.match(compare({...current,stammdaten:{person,care:{fileNumber:'A 124'}}},source).idWarnings.join(' '),/Fallübersicht/);
});

test('Ein unbekannter Excel-Schlüssel erfordert bei Namensgleichheit eine ausdrückliche Zuordnung',()=>{
  const contact={firstName:'Mara',lastName:'Test',role:'Besuch'};
  const current={contacts:[{...contact,id:'intern'}]};
  const source=book({...contact,id:'extern',note:'Notiz'});
  const first=compare(current,source);
  assert.deepEqual(selected(first),[]);
  const [match]=first.matches;
  assert.equal(first.items.find(x=>x.kind==='match').match,match);
  assert.equal(match.selected,-1);
  assert.deepEqual(match.options.map(x=>x.index),[0]);
  assert.equal(match.after.id,undefined);
  assert.deepEqual(selected(compare(current,source,{[match.token]:1})),[]);
  const edit=compare(current,source,{[match.token]:0});
  assert.deepEqual(selected(edit),[patch(['contacts',0,'note'],'Notiz')]);
  assert.equal(apply(current,selected(edit)).contacts[0].id,'intern');
  const additional=compare(current,source,{[match.token]:'new'});
  assert.deepEqual(selected(additional),[patch(['contacts','+'],{...contact,note:'Notiz'})]);
  assert.equal(additional.items.find(x=>x.change).advice,'review');
  assert.deepEqual(selected(compare(current,book({...contact,id:'extern'}))),[]);
});

test('Gleiche Namen und bereits belegte Ziele werden nicht anhand der Dateireihenfolge zugeordnet',()=>{
  const contact={firstName:'Mara',lastName:'Test'};
  const current={contacts:[{...contact,id:'A'},{...contact,id:'B'}]};
  const source=book({...contact,note:'Eintrag 1'},{...contact,note:'Eintrag 2'});
  const [a,b]=compare(current,source).matches;
  const result=compare(current,source,{[a.token]:1,[b.token]:1});
  assert.deepEqual(selected(result),[patch(['contacts',1,'note'],'Eintrag 1')]);
  assert.deepEqual(result.matches[1].options.map(x=>x.index),[0]);
  assert.equal(result.matches[1].selected,-1);
  assert.deepEqual(selected(compare(current,book({...contact,id:'B',note:'Eintrag'}))),[patch(['contacts',1,'note'],'Eintrag')]);
});

test('Alte Aufgabenkreise werden nur bei einer Änderung in Detailzeilen überführt',()=>{
  for(const old of [undefined,null,[]]){
    const care={taskAreas:['Finanzen','Wohnung'],taskAreaDetails:old};
    const current={stammdaten:{care}};
    const source=master({care:{taskAreaDetails:[{name:'Finanzen',consentReservation:true},{name:'Gesundheit',consentReservation:false}]}});
    const [match]=compare(current,source).matches;
    const changes=selected(compare(current,source,{[match.token]:0}));
    assert.deepEqual(changes[0],patch(['stammdaten','care','taskAreaDetails',0,'consentReservation'],true));
    const updated=apply(current,changes).stammdaten.care;
    assert.deepEqual(updated.taskAreas,['Finanzen','Wohnung','Gesundheit']);
    assert.deepEqual(updated.taskAreaDetails,[{name:'Finanzen',consentReservation:true},{name:'Wohnung'},{name:'Gesundheit',consentReservation:false}]);
    assert.equal(current.stammdaten.care.taskAreaDetails,old);
    assert.deepEqual(apply(current,[patch(['stammdaten','person','lastName'],'Neu')]).stammdaten.care,care);
    assert.deepEqual(selected(compare({stammdaten:{care:updated}},source)),[]);
  }
});

test('Schlagwörter, Gruppen, Merkzeichen und Optionslisten werden pro Liste genau einmal ergänzt',()=>{
  const current={stammdaten:{health:{marks:['G']}},contacts:[{id:'A',institution:'Test',tags:['Büro']}]};
  const source={...book({id:'A',institution:'Test',tags:[' BU\u0308RO ','Brief',' brief ','','Brief'],groups:[' Arbeit ','Arbeit']},
    {institution:'Neu',tags:['A',' a '],customFields:[{label:'Feld',type:'select',value:'Grün',options:['Grün','Gru\u0308n','Rot']}]}),
    ...master({health:{marks:['g','H',' h ']}})};
  const changes=selected(compare(current,source));
  assert.equal(changes.length,4);
  const updated=apply(current,changes);
  assert.deepEqual(updated.contacts[0].tags,['Büro','Brief']);
  assert.deepEqual(updated.contacts[0].groups,['Arbeit']);
  assert.deepEqual(updated.contacts[1].tags,['A']);
  assert.deepEqual(updated.contacts[1].customFields[0].options,['Grün','Rot']);
  assert.equal(updated.stammdaten.health.marksText,'G, H');
  assert.throws(()=>apply(current,[patch(['contacts',0,'tags','+'],' büro ')]));
  assert.throws(()=>apply(current,[patch(['contacts','+'],{institution:'Test',tags:['A',' a ']})]));
  assert.deepEqual(selected(compare(current,book({id:'A',tags:['a'.repeat(101)]}))),[]);
});

test('Identische Teilzeilen, verschachtelte Felder, Beträge und Datumsformate lösen keine zweite Anlage aus',()=>{
  const current={stammdaten:{assets:{begin:[{category:'Konto',amount:3}]},healthInfo:{medications:[{dose:'10 ml'}]}},
    contacts:[{firstName:'NurVorname',tags:['Rot'],people:[{name:'Test',id:'ab'}]}],
    documentationEntries:[{id:'z',date:'03.03.2020',freeDetail:'Änderung'}]};
  const source={...master({assets:{begin:[{amount:'3,00',category:'Konto'}]},healthInfo:{medications:[{dose:'10 ml'}]}}),
    ...book({firstName:'NurVorname',people:[{name:'Test'}],tags:['rot']}),
    documentationEntries:[{date:'2020-03-03',freeDetail:'Änderung'}]};
  const result=compare(current,source);
  assert.deepEqual(result.matches,[]);
  assert.deepEqual(selected(result),[]);
  assert.ok(result.items.every(x=>x.kind==='same'));
  const dup=compare({stammdaten:{}},master({assets:{begin:[{amount:'3,00',category:'Konto'},{amount:3,category:'Konto'}]}}));
  assert.equal(selected(dup).length,1);
  assert.equal(dup.matches.length,1);
  assert.match(dup.matches[0].reason,/mehrfach/);
});

test('Datumsfelder und Beträge werden in der Vorschau und bei direkter Übernahme geprüft',()=>{
  const current={stammdaten:{person:{birthDate:'29.02.2024'}}};
  for(const value of ['31.02.1999','2024-02-31','29.02.2023','2024-13-01','frei','0000-01-01']){
    const result=compare(current,master({person:{birthDate:value}}));
    assert.equal(result.items[0].kind,'locked');
    assert.throws(()=>apply(current,[patch(['stammdaten','person','birthDate'],value)]));
  }
  assert.equal(compare(current,master({person:{birthDate:'2024-02-29'}})).items[0].kind,'same');
  for(const value of ['1,001','3.142','12a','999999999999999999999',0,-2]){
    const row={amount:value,type:'einnahme',purpose:'Test'};
    assert.deepEqual(selected(compare(current,master({handkasse:[row]}))),[]);
    assert.throws(()=>apply(current,[patch(['stammdaten','handkasse','+'],row)]));
  }
  for(const dueDate of ['30.02.2024','2024-04-31']){
    const row={title:'Frist',dueDate};
    assert.deepEqual(selected(compare(current,master({fristen:[row]}))),[]);
    assert.throws(()=>apply(current,[patch(['stammdaten','fristen','+'],row)]));
  }
});

test('Telefon-Teilfelder und abgeleitete Werte bleiben nach selektiver Übernahme synchron',()=>{
  const current={stammdaten:{person:{landlineArea:'011',landlineNumber:'123',landline:'011 123',phone:'011 123'}},
    contacts:[{id:'A',institution:'Test',phoneArea:'011',phoneNumber:'123',phone:'011/123'}]};
  const source={...master({person:{landlineNumber:'456',phone:'011 456',landline:'011 456',mobileAreaCode:'0178',mobileNumber:'555',faxArea:'02',faxNumber:'7'}}),
    ...book({id:'A',institution:'Test',phoneNumber:'456',phone:'011/456'},{institution:'Neu',mobileArea:'0171',mobileNumber:'777',mobile:'0171/777'})};
  const changes=selected(compare(current,source));
  assert.ok(!changes.some(c=>['phone','landline','mobile','fax'].includes(c.path.at(-1))));
  const updated=apply(current,changes);
  const person=updated.stammdaten.person;
  assert.equal(person.phone,'011 456');
  assert.equal(person.landline,'011 456');
  assert.equal(person.phoneNumber,'456');
  assert.equal(person.mobile,'0178 555');
  assert.equal(person.fax,'02 7');
  assert.equal(updated.contacts[0].phone,'011/456');
  assert.equal(updated.contacts[1].mobile,'0171/777');
  assert.equal(current.contacts[0].phone,'011/123');
  const mobile=apply({stammdaten:{}},[patch(['stammdaten','person','mobileNumber'],'123')]);
  assert.equal(mobile.stammdaten.person.phone,'123');
});

test('Widersprüchliche Aliasfelder und technische Verknüpfungen bleiben gesperrt',()=>{
  const current={stammdaten:{person:{house:'1'},fristen:[{id:'f',title:'Alt',calendarPlan:{}}]},
    contacts:[{id:'A',centralContactId:'B',tags:[]}],documentationEntries:[{id:'n',sourceProfileId:'S',note:'alt'}]};
  const source={...master({person:{house:'3',houseNumber:'2'},fristen:[{id:'f',title:'neu'}]}),
    ...book({id:'A',tags:['Neu']}),documentationEntries:[{id:'n',note:'neu'}]};
  const result=compare(current,source);
  assert.deepEqual(selected(result),[]);
  assert.equal(result.items.filter(x=>x.kind==='locked').length,4);
  assert.throws(()=>apply(current,[patch(['stammdaten','person','house'],'2'),patch(['stammdaten','person','houseNumber'],'3')]));
  assert.equal(show(false),'Nein');
});

test('Das Dokumentationsjahr ist bei vollständigem Datum abgeleitet und keine eigene Änderung',()=>{
  const record={date:'2024-12-31',type:'Vermerk',note:'Test'};
  const current={stammdaten:{},documentationEntries:[{id:'d',...record}]};
  const source={...master({}),documentationEntries:[{...record,date:'31.12.2024',year:'2024'}]};
  const result=compare(current,source);
  assert.deepEqual(result.matches,[]);
  assert.deepEqual(selected(result),[]);
  assert.ok(result.items.every(x=>x.kind==='same'));
  const next=compare(current,{...master({}),documentationEntries:[{...record,id:'d',date:'01.01.2025',year:'2025'}]});
  assert.deepEqual(selected(next),[patch(['documentationEntries',0,'date'],'01.01.2025')]);
  assert.equal(apply(current,selected(next)).documentationEntries[0].year,'2025');
  assert.equal(apply(current,[patch(['documentationEntries','+'],record)]).documentationEntries[1].year,'2024');
  assert.equal(apply(current,[patch(['documentationEntries','+'],{note:'Jahresangabe',year:'2020'})]).documentationEntries[1].year,'2020');
  assert.throws(()=>apply(current,[patch(['documentationEntries',0,'year'],'2026')]));
  assert.throws(()=>apply(current,[patch(['documentationEntries','+'],{year:'2018',...record})]));
});

test('Fristen verwenden die Prioritätswerte des Editors',()=>{
  for(const priority of ['normal','high']){
    const row={title:'Verfahren',dueDate:'2026-02-14',priority};
    const changes=selected(compare({stammdaten:{}},master({fristen:[row]})));
    assert.deepEqual(apply({stammdaten:{}},changes).stammdaten.fristen,[row]);
  }
  assert.throws(()=>apply({stammdaten:{}},[patch(['stammdaten','fristen','+'],{title:'Test',dueDate:'2026-02-14',priority:'hoch'})]));
  assert.throws(()=>apply({stammdaten:{}},[patch(['stammdaten','fristen','+'],{title:'Test'})]));
});

test('Empfehlungen unterscheiden Spracherweiterungen, Widersprüche und geschützte Verknüpfungen',()=>{
  const current={stammdaten:{person:{lastName:'Sommer',birthDate:'01.01.1990',firstName:'Marie',city:'Köln'}}};
  const source=master({person:{lastName:'Sommer',birthDate:'02.01.1990',firstName:'Marie Rose',city:'Berlin',email:'test@example.invalid'},
    fristen:[{title:'Test',dueDate:'2026-01-03',routing:'calendar'}],
    assets:{begin:[{category:'Konto',amount:3}]},goalDecisionPlanning:{functionalProfile:{assessments:[{domain:'test',linkedNeedIds:['x']}]}}});
  const diff=compare(current,source);
  const byKey=k=>diff.items.find(i=>i.change?.path.includes(k));
  assert.equal(byKey('birthDate').advice,'keep');
  assert.equal(byKey('firstName').advice,'take');
  assert.equal(byKey('city').advice,'review');
  assert.equal(byKey('email').kind,'newValue');
  assert.equal(byKey('assets').advice,'review');
  assert.equal(byKey('fristen').change.value.routing,undefined);
  assert.equal(byKey('assessments').change.value.linkedNeedIds,undefined);
  assert.match(diff.warnings.join(' '),/Kalender.*Verknüpfungen/);
});
