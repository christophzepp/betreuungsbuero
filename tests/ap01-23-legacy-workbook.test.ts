import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {tableEntries,textTable} from '@betreuungsbuero/pdf/text-table';
import {tableZip} from '../packages/pdf/table-zip.ts';
import {legacyCareChanges,legacyCareSections,type LegacyCell,type LegacyWorkbook} from '@betreuungsbuero/contracts/care-legacy-table';
import type {CarePage} from '@betreuungsbuero/contracts/care';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {careRuntime} from '../ops/care-runtime.ts';
const original=()=>new Uint8Array(readFileSync('assets/resources/objects/cc0483a2b395f318db34b48ff3be00b3fa5a6a3d76e6aee055fefa6db2ddf5ed/Stammdaten_blank.xlsx'));
const text=(text:string):LegacyCell=>({kind:'text',text});
const page=(section:string):CarePage=>({caseId,title:'Synthetisch',revision:1,canWrite:true,section,items:[],total:0,next:null,record:null});
function set(book:LegacyWorkbook,sheet:number,row:number,col:number,value:LegacyCell){book.sheets[sheet].rows[row-1]??=[];book.sheets[sheet].rows[row-1][col-1]=value;}
test('AP01–23 original twelve-sheet workbook and data sheet are parsed; empty master values never delete data',()=>{
 const book=readLegacyWorkbook(original());assert.equal(book.sheets.length,13);assert.equal(book.sheets[11].name,'12 - Wohnen');assert.equal(book.sheets[0].rows[4][0].text,'Vorname');
 for(const section of legacyCareSections)assert.throws(()=>legacyCareChanges(book,page(section),randomUUID()),/Keine geänderten oder befüllten/);
 set(book,0,6,1,text('Änne'));set(book,0,6,2,text('Beispiel'));set(book,0,14,4,text('01234'));set(book,0,10,1,{kind:'number',text:'36526'});
 const c=legacyCareChanges(book,page('person'),randomUUID());assert.deepEqual(c.records,[{firstName:'Änne',lastName:'Beispiel',birthDate:'2000-01-01',postalCode:'01234'}]);assert.ok(!('email' in c.records[0]));
 set(book,0,10,1,{kind:'number',text:'60'});assert.throws(()=>legacyCareChanges(book,page('person'),randomUUID()),/Excel-Datum/);
 set(book,0,10,1,{kind:'number',text:'0'});book.date1904=true;assert.equal(legacyCareChanges(book,page('person'),randomUUID()).records[0].birthDate,'1904-01-01');
 set(book,0,14,4,{kind:'number',text:'1234'});assert.throws(()=>legacyCareChanges(book,page('person'),randomUUID()),/führende Nullen/);
});
test('AP01–23 original section mapping preserves string identifiers, skips hint rows and parses exact decimal money',()=>{
 const book=readLegacyWorkbook(original());set(book,0,43,2,text('000123'));set(book,0,43,3,text('31.12.2030'));
 assert.deepEqual(legacyCareChanges(book,page('identifiers'),randomUUID()).records,[{type:'Bundespersonalausweis',number:'000123',validUntil:'2030-12-31'}]);
 set(book,0,64,2,text('123.456.789.012.345,67'));set(book,0,64,3,{kind:'number',text:'-0.50'});assert.deepEqual(legacyCareChanges(book,page('housing'),randomUUID()).records,[{monthlyCost:'123456789012345.67',serviceCosts:'-0.50'}]);
 set(book,7,14,1,text('Z00'));set(book,7,14,2,text('Synthetisch'));set(book,7,14,3,text('2026-10-04'));assert.deepEqual(legacyCareChanges(book,page('diagnoses'),randomUUID()).records,[{icd:'Z00',text:'Synthetisch',since:'2026-10-04'}]);
 set(book,7,32,2,text('Vorhanden'));set(book,7,32,3,text('Schrank'));assert.deepEqual(legacyCareChanges(book,page('directives'),randomUUID()).records,[{vvStatus:'Vorhanden',vvLoc:'Schrank'}]);
 set(book,0,19,3,text('0123 XVII 45'));assert.equal(legacyCareChanges(book,page('care'),randomUUID()).records[0].fileNumber,'0123 XVII 45');
});
test('AP01–23 formula cells, ambiguous headers, external relationships and DTD are never interpreted as values',async()=>{
 const book=readLegacyWorkbook(original());set(book,0,6,1,{kind:'formula',text:''});assert.throws(()=>legacyCareChanges(book,page('person'),randomUUID()),/Formel/);
 set(book,0,6,1,text('Test'));book.sheets[0].rows.push(book.sheets[0].rows[4]);assert.throws(()=>legacyCareChanges(book,page('person'),randomUUID()),/mehrdeutig/);
 const entries=tableEntries(await textTable([['Test','42']],'xlsx'));const rewrite=(name:string,fn:(s:string)=>string)=>tableZip([...entries].map(([n,b])=>({name:n,data:n===name?fn(b.toString()):b.toString()})));
 assert.throws(()=>readLegacyWorkbook(rewrite('xl/_rels/workbook.xml.rels',s=>s.replace('Target="','TargetMode="External" Target="'))));
 assert.throws(()=>readLegacyWorkbook(rewrite('xl/workbook.xml',s=>'<!DOCTYPE x [<!ENTITY y SYSTEM "file:///x">]>'+s)));
 const formula=readLegacyWorkbook(rewrite('xl/worksheets/sheet1.xml',s=>s.replace('<is>','<f>1+2</f><is>')));assert.equal(formula.sheets[0].rows[0][0].kind,'formula');
});
test('AP01–23 legacy import is explicitly scoped, transactional, revision guarded and repeatable after restart',async t=>{
 const db=await fixture();t.after(()=>db.close());let s=careRuntime(db.writerPool);
 const c={caseId,section:'doctors',mutationId:randomUUID(),expectedRevision:1,records:[{name:'Ärztin A',phone:'00123'},{name:'Arzt B'}]};
 const r=await s.importLegacyTable('editor',c);assert.equal((await s.read('editor',caseId,'doctors')).total,2);await db.restart();s=careRuntime(db.writerPool);assert.deepEqual(await s.importLegacyTable('editor',c),r);assert.equal((await s.read('editor',caseId,'doctors')).total,2);
 await assert.rejects(s.importLegacyTable('reader',{...c,mutationId:randomUUID()}),(e:any)=>e.status===403);
 await assert.rejects(s.importLegacyTable('editor',{...c,mutationId:randomUUID()}),(e:any)=>e.status===412);
 await assert.rejects(async()=>s.importLegacyTable('editor',{...c,expectedRevision:r.revision,mutationId:randomUUID(),records:[{name:'Should not appear'},{name:'Bad',unknownField:'Rejected'}]}));
 assert.equal((await s.read('editor',caseId,'doctors')).total,2);assert.equal((await s.read('editor',caseId,'health')).record!.values.notes,'Künstliche Ausgangsnotiz');
 const stored=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;assert.deepEqual(stored.unknownLegacyField,{value:'unverändert'});
});
