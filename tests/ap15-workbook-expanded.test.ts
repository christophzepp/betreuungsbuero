import {careWorkbookSections} from '@betreuungsbuero/contracts/care-legacy-export';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {legacyCareExport} from '@betreuungsbuero/pdf/legacy-care-export';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {tableEntries} from '@betreuungsbuero/pdf/text-table';
import {careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {legacyCareSections,legacyCareChanges,type LegacyWorkbook} from '@betreuungsbuero/contracts/care-legacy-table';
import {careWorkbookProofChanges} from '@betreuungsbuero/contracts/care-workbook-proof';
import type {LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {careRuntime} from '../ops/care-runtime.ts';
const page=(section:string,values:Record<string,unknown>={},entry=''):CarePage=>({caseId,title:'Synthetisch',revision:1,canWrite:true,section,items:[],total:0,next:null,record:{entry,legacyId:null,values,origins:{},extraFields:0}});
const model=():LegacyCareExport=>({caseId,title:'Synthetisch',revision:1,sections:careWorkbookSections.map(id=>({id,pages:careSection(id).list?[]:[page(id)]}))});
const set=(m:LegacyCareExport,id:string,values:Record<string,unknown>[])=>{m.sections.find(s=>s.id===id)!.pages=values.map((v,i)=>page(id,v,careSection(id).list?String(i):''));};
const rows=(book:LegacyWorkbook,name:string)=>book.sheets.find(s=>s.name===name)!.rows;
const importSection=(book:LegacyWorkbook,section:string)=>legacyCareChanges(book,page(section),randomUUID()).records;

test('AP15 original workbook carries all task areas and marks beyond historical column limits, preserving neighboring values and styles',async()=>{
 const m=model(),tasks=Array.from({length:100},(_,i)=>({name:'Aufgabe '+i,consentReservation:i%2===0})),marks=Array.from({length:100},(_,i)=>'M'+i);
 set(m,'task-areas',tasks);set(m,'health-master',[{careLevel:'3',disabilityDegree:'80',marks,copaymentExemptionYear:'2027',valueStamp:'Ja'}]);
 set(m,'person',[{firstName:'Änne',postalCode:'00123'}]);set(m,'benefits',Array.from({length:30},(_,i)=>({category:'Leistung '+i,benefitName:'Test'})));
 const bytes=await legacyCareExport(m),b=readLegacyWorkbook(bytes),r=rows(b,'01 - Stammdaten');
 assert.equal(r[21][100].text,'Aufgabenkreis 100');assert.equal(r[22][100].text,'Aufgabe 99');assert.equal(r[23][100].text,'Nein');
 assert.equal(r[26][101].text,'Merkzeichen 100');assert.equal(r[26][102].text,'Zuzahlungsbefreiung');assert.equal(r[27][102].text,'2027');assert.equal(r[27][103].text,'Ja');assert.equal(r[13][3].text,'00123');
 assert.deepEqual(importSection(b,'task-areas'),tasks);assert.deepEqual(importSection(b,'health-master'),m.sections.find(s=>s.id==='health-master')!.pages.map(p=>p.record!.values));
 const xml=tableEntries(bytes).get('xl/worksheets/sheet1.xml')!.toString(),style=(ref:string)=>new RegExp('<c r="'+ref+'"[^>]*s="(\\d+)"').exec(xml)?.[1];
 assert.ok(style('B22'));assert.equal(style('B22'),style('CW22'));assert.equal(style('C27'),style('CX27'));
 assert.deepEqual(tableEntries(bytes).get('xl/styles.xml'),tableEntries(readFileSync('assets/resources/objects/cc0483a2b395f318db34b48ff3be00b3fa5a6a3d76e6aee055fefa6db2ddf5ed/Stammdaten_blank.xlsx')).get('xl/styles.xml'));
 const duplicate=structuredClone(b);rows(duplicate,'01 - Stammdaten')[21][2]={kind:'text',text:'Aufgabenkreis 1'};assert.throws(()=>importSection(duplicate,'task-areas'),/mehrdeutig/);
 const smaller=model();set(smaller,'health-master',[{marks:['G'],valueStamp:'Nein'}]);const small=readLegacyWorkbook(await legacyCareExport(smaller));assert.equal(rows(small,'01 - Stammdaten')[26][9].text,'Zuzahlungsbefreiung');assert.deepEqual(importSection(small,'health-master'),[{marks:['G'],valueStamp:'Nein'}]);
});

test('AP15 expanded planning, abilities, daily life and housing sheets preserve lists, exact fields and section positions after growth',async()=>{
 const m=model();const planning={type:'decision',title:'Entscheidung =1+2',area:'Wohnen',description:'Zeile 1\nZeile 2',progress:0,favorite:false,targetDate:'2027-03-01',links:['doku','deadline'],'smart.formulation':'SMART','decision.will':'Geäußerter Wille','decision.decisionDate':'2026-10-09'};
 set(m,'planning',[planning]);m.sections.find(s=>s.id==='planning')!.pages[0].record!.legacyId='000017';
 set(m,'abilities',Array.from({length:30},(_,i)=>({domain:'communication',resources:'Ressource '+i,impairments:'Hinweis',assessedAt:'2026-10-09',active:i%2===0,includeInReports:false,linkedNeedIds:['0001','0002']})));
 set(m,'daily-life',[{summary:'Nach 30 Einschätzungen',routine:'Morgens\nabends',assessedAt:'2026-10-09',includeInReports:false}]);
 set(m,'wish-expression',[{status:'Möglich',reason:'Mit Unterstützung',communicationMethods:['Schrift','Gebärden'],assessedAt:'2026-10-08',includeInReports:true}]);
 for(const id of ['housing-security','accessibility','housing-problems','housing-support'])set(m,id,Array.from({length:30},(_,i)=>({entryDate:'2026-10-09',endDate:'2027-01-01',status:id+' '+i,details:'Wert '+i,...(id==='housing-support'?{forms:['001','Beratung']}: {})})));
 const b=readLegacyWorkbook(await legacyCareExport(m));assert.equal(rows(b,'10 - Bedarfe & Wille')[4][0].text,'000017');assert.equal(rows(b,'10 - Bedarfe & Wille')[4][1].text,'Entscheidung');assert.equal(rows(b,'10 - Bedarfe & Wille')[4][30].text,'["doku","deadline"]');
 for(const id of ['planning','abilities','daily-life','wish-expression','housing-security','accessibility','housing-problems','housing-support'])assert.deepEqual(importSection(b,id),m.sections.find(s=>s.id===id)!.pages.map(p=>p.record!.values),id);
 const d=rows(b,'11 - Fähigkeiten & Alltag');assert.equal(d.find(r=>r?.[0]?.text==='Zusammenfassung des aktuellen Alltags')?.[1].text,'Nach 30 Einschätzungen');
 const bad=structuredClone(b);rows(bad,'10 - Bedarfe & Wille')[4][30]={kind:'text',text:'["run-arbitrary-code"]'};assert.throws(()=>importSection(bad,'planning'),/Ungültige Liste/);
 const formula=structuredClone(bad);rows(formula,'10 - Bedarfe & Wille')[4][30]={kind:'formula',text:'[]'};assert.throws(()=>importSection(formula,'planning'),/Formel/);
 const hostile=structuredClone(b);rows(hostile,'01 - Stammdaten')[22][1]={kind:'formula',text:''};assert.throws(()=>importSection(hostile,'task-areas'),/Formel/);
});

test('AP15 expanded workbook reads committed planning, preserves identity and extra history on proof import, and checks section access',async t=>{
 const db=await fixture();t.after(()=>db.close());let s=careRuntime(db.writerPool);
 const original=await s.read('editor',caseId,'planning');const receipt=await s.change('editor',{caseId,section:'planning',entry:'new',action:'add',expectedRevision:original.revision,mutationId:randomUUID(),changes:{type:'goal',title:'Vorher',description:'Beschreibung',favorite:false}});
 const p=await s.read('editor',caseId,'planning',receipt.entry),b=readLegacyWorkbook(await s.originalWorkbook('editor',caseId));
 const r=rows(b,'Exportnachweis').find(r=>r[0]?.text==='planning'&&r[2]?.text==='title')!;r[4]={kind:'text',text:'"Nachher"'};
 const c=careWorkbookProofChanges(b,[p],randomUUID()),confirmed=await s.importTable('editor',c);await db.restart();s=careRuntime(db.writerPool);assert.deepEqual(await s.importTable('editor',c),confirmed);
 const after=await s.read('editor',caseId,'planning',receipt.entry);assert.equal(after.record!.identity,p.record!.identity);assert.equal(after.record!.values.title,'Nachher');
 const stored=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;assert.deepEqual(stored.unknownLegacyField,{value:'unverändert'});
 await db.pool.query("DELETE FROM poc_access WHERE case_id=$1 AND actor='editor'",[caseId]);await assert.rejects(s.originalWorkbook('editor',caseId));
});

test('AP15 additional court and remuneration fields are visible, source labels round trip and new date cells retain native date formats',async()=>{
 const m=model(),values={authorityName:'Behörde A',authorityCity:'Bonn',authorityFileNumber:'001',courtName:'Gericht B',courtCity:'Köln',courtStreet:'Testweg 1',courtPostal:'00123',courtPostbox:'009',remStage:'2',assetStatus:'NM',housingCategory:'A',reviewDate:'2028-01-01',takeoverDate:'2026-10-09',homePlacement:'Heim',preliminaryOrderDate:'2026-09-01',nextAccountingDue:'2027-01-31'};
 set(m,'care',[values]);set(m,'planning',[{type:'goal',title:'Ziel',targetDate:'2027-03-01'}]);
 const bytes=await legacyCareExport(m),b=readLegacyWorkbook(bytes),r=rows(b,'01 - Stammdaten'),get=(label:string)=>r[18][r[16].findIndex(c=>c?.text===label)]?.text;
 assert.equal(get('Vermögensstatus'),'nicht mittellos');assert.equal(get('Wohnform (Vergütung)'),'andere Wohnform');assert.equal(get('Gericht: PLZ'),'00123');assert.deepEqual(importSection(b,'care'),[values]);
 const entries=tableEntries(bytes),xml=entries.get('xl/worksheets/sheet10.xml')!.toString(),styleId=Number(/<c r="I5"[^>]*s="(\d+)"/.exec(xml)?.[1]);
 assert.ok(Number.isInteger(styleId));const formats=[.../<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(entries.get('xl/styles.xml')!.toString())![1].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)];assert.match(formats[styleId][0],/numFmtId="164"/);assert.match(xml,/<c r="I5"[^>]*><v>\d+<\/v><\/c>/);
});
