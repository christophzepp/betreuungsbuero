import {careWorkbookSections} from '@betreuungsbuero/contracts/care-legacy-export';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {legacyCareExport} from '@betreuungsbuero/pdf/legacy-care-export';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {tableEntries} from '@betreuungsbuero/pdf/text-table';
import {careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {legacyCareSections,legacyCareChanges} from '@betreuungsbuero/contracts/care-legacy-table';
import type {LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
import {careWorkbookSnapshot,checkCareWorkbook} from '../packages/application/care-workbook.ts';
import {careRuntime} from '../ops/care-runtime.ts';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
const record=(section:string,values:Record<string,unknown>,entry=''):CarePage=>({caseId,title:'Synthetisch',revision:1,canWrite:true,section,items:[],total:0,next:null,record:{entry,legacyId:null,values,origins:{},extraFields:0}});
const model=():LegacyCareExport=>({caseId,title:'Synthetisch',revision:1,sections:careWorkbookSections.map(id=>({id,pages:careSection(id).list?[]:[record(id,{})]}))});
test('AP01–23 original export preserves template styles, long lists, exact values and unassigned visible fields',async()=>{
 const m=model(),set=(id:string,values:Record<string,unknown>[])=>{m.sections.find(s=>s.id===id)!.pages=values.map((v,i)=>record(id,v,careSection(id).list?String(i):''));};
 const longAddress='a'.repeat(29998)+'😀'+'b'.repeat(20000);
 set('person',[{firstName:'Änne $& _x0041_',lastName:'Test',birthDate:'2000-01-01',birthPlace:null,email:null,postalCode:'01234',address:longAddress}]);
 set('benefits',Array.from({length:30},(_,i)=>({category:'Leistung '+i,benefitName:'Test',fileNumber:'00'+i})));
 set('network',Array.from({length:30},(_,i)=>({firstName:'Kontakt '+i,lastName:'Test',phone:'000'+i})));
 set('diagnoses',Array.from({length:20},(_,i)=>({icd:'Z'+i,text:'Diagnose '+i,since:'2026-10-04'})));
 set('housing',[{monthlyCost:'123456789012345.67'}]);set('health',[{notes:'Unverändert nach wachsenden Diagnosen',insurance:'Synthetisch'}]);
 const bytes=await legacyCareExport(m),again=await legacyCareExport(m);assert.deepEqual(bytes,again);const book=readLegacyWorkbook(bytes);assert.equal(book.sheets.length,15);
 for(const section of ['person','benefits','network','diagnoses','housing','health']){
  const expected=m.sections.find(s=>s.id===section)!.pages.map(p=>p.record!.values),actual=legacyCareChanges(book,record(section,{}),randomUUID()).records;
  for(let i=0;i<actual.length;i++)for(const [k,v] of Object.entries(actual[i]))assert.deepEqual(v,expected[i][k],section+'.'+k);assert.equal(actual.length,expected.length);
 }
 const entries=tableEntries(bytes),original=tableEntries(readFileSync('assets/resources/objects/cc0483a2b395f318db34b48ff3be00b3fa5a6a3d76e6aee055fefa6db2ddf5ed/Stammdaten_blank.xlsx'));
 for(const name of ['xl/theme/theme1.xml','xl/worksheets/sheet13.xml','xl/worksheets/sheet5.xml'])assert.deepEqual(entries.get(name),original.get(name));
 const baseStyles=original.get('xl/styles.xml')!.toString(),expandedStyles=entries.get('xl/styles.xml')!.toString();
 const styles=(s:string)=>[.../<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(s)![1].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map(m=>m[0]);
 assert.deepEqual(styles(expandedStyles).slice(0,styles(baseStyles).length),styles(baseStyles));assert.equal(expandedStyles.replace(/<cellXfs[\s\S]*?<\/cellXfs>/,''),baseStyles.replace(/<cellXfs[\s\S]*?<\/cellXfs>/,''));
 assert.ok(!entries.has('xl/calcChain.xml'));assert.ok(!entries.get('xl/_rels/workbook.xml.rels')!.toString().includes('/calcChain'));assert.ok(!entries.get('[Content_Types].xml')!.toString().includes('/calcChain.xml'));
 assert.match(entries.get('docProps/app.xml')!.toString(),/vt:i4>15</);assert.match(entries.get('docProps/app.xml')!.toString(),/size="15"/);assert.ok(!entries.get('xl/workbook.xml')!.toString().includes('/Users/'));assert.ok(!entries.get('docProps/core.xml')!.toString().includes('2026-08-31'));
 const proof=book.sheets.find(s=>s.name==='Exportnachweis')!;assert.equal(JSON.parse(proof.rows.filter(r=>r[0]?.text==='person'&&r[2]?.text==='address').map(r=>r[4].text).join('')),longAddress);
});
test('AP01–23 original export reads committed database fields, rejects unauthorized cases and survives database restart',async t=>{
 const db=await fixture();t.after(()=>db.close());let s=careRuntime(db.writerPool);const before=await s.read('editor',caseId,'health');
 await s.change('editor',{caseId,section:'person',entry:'',action:'change',expectedRevision:before.revision,mutationId:randomUUID(),changes:{firstName:'Export nach Neustart'}});
 const first=await s.originalWorkbook('editor',caseId);await db.restart();s=careRuntime(db.writerPool);assert.deepEqual(await s.originalWorkbook('editor',caseId),first);
 const book=readLegacyWorkbook(first);assert.equal(book.sheets[0].rows[5][0].text,'Export nach Neustart');assert.deepEqual(legacyCareChanges(book,record('person',{}),randomUUID()).records,[{firstName:'Export nach Neustart'}]);await assert.rejects(s.originalWorkbook('outsider',caseId));
});
test('AP01–23 original workbook rejects revisions that change while reading and rights revoked before return',async()=>{
 const read=async(section:string)=>record(section,{});let calls=0;
 await assert.rejects(careWorkbookSnapshot(async section=>{const p=await read(section);p.revision=++calls>2?2:1;return p;},caseId),(e:any)=>e.status===412);
 await assert.rejects(checkCareWorkbook(async section=>{if(section==='health')throw Error('REVOKED');return read(section);},model()),/REVOKED/);
 const m=model();m.sections.find(s=>s.id==='person')!.pages[0].record!.values.firstName='a'.repeat(32768);await assert.rejects(legacyCareExport(m),/32.767 Zeichen/);
});
