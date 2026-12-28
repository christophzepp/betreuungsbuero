import {careWorkbookSections} from '@betreuungsbuero/contracts/care-legacy-export';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {careWorkbookProofChanges,careProofEntry} from '@betreuungsbuero/contracts/care-workbook-proof';
import {careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {legacyCareSections,type LegacyWorkbook,type LegacyCell} from '@betreuungsbuero/contracts/care-legacy-table';
import {legacyCareExport} from '@betreuungsbuero/pdf/legacy-care-export';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {textTable} from '@betreuungsbuero/pdf/text-table';
import {careRuntime} from '../ops/care-runtime.ts';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
const cell=(text:string):LegacyCell=>({kind:'text',text});
const record=(section:string,values:Record<string,unknown>):CarePage=>({caseId,section,title:'Synthetisch',revision:1,canWrite:true,items:[],total:0,next:null,record:{entry:'',values,legacyId:null,origins:{},extraFields:0}});
async function workbook(page:CarePage){return readLegacyWorkbook(await legacyCareExport({caseId,title:page.title,revision:page.revision,sections:careWorkbookSections.map(id=>({id,pages:id===page.section?[page]:careSection(id).list?[]:[record(id,{})]}))}));}
const proof=(book:LegacyWorkbook)=>book.sheets.find(s=>s.name==='Exportnachweis')!.rows;
function edit(book:LegacyWorkbook,section:string,key:string,value:unknown,entry=''){const row=proof(book).find(r=>r[0]?.text===section&&r[1]?.text===entry&&r[2]?.text===key)!;row[4]=cell(JSON.stringify(value));}
const bytes=(book:LegacyWorkbook)=>textTable(proof(book).map(r=>Array.from({length:5},(_,i)=>r[i]?.text??'')),'xlsx','Exportnachweis');

test('AP01–23 proof import preserves split historical values, whitespace, unknown storage and exact JSON types',async()=>{
 const original=record('person',{firstName:'Vorher',address:'a'.repeat(29998)+'😀'+'b'.repeat(20000),lastName:null});
 const book=await workbook(original);edit(book,'person','firstName','  Änne $& _x0041_  ');
 const command=careWorkbookProofChanges(book,[original],randomUUID());assert.deepEqual(command.records,[{entry:'',changes:{firstName:'  Änne $& _x0041_  '}}]);
 // Blank cells omitted by spreadsheet applications carry the same empty identifier.
 for(const row of proof(book).slice(7))if(row[1]?.text==='')delete row[1];assert.deepEqual(careWorkbookProofChanges(book,[original],command.mutationId),command);
 const list=record('doctors',{name:'Vorher',phone:'00123'});list.record!.entry='4';list.record!.identity=randomUUID();const b=await workbook(list);edit(b,'doctors','name','Nachher',careProofEntry(list));
 assert.equal(careWorkbookProofChanges(b,[list],randomUUID()).records[0].entry,'ref:'+list.record!.identity);
});
test('AP01–23 proof import rejects foreign/stale metadata, missing/duplicate chunks, formulas and changed identifiers',async()=>{
 const original=record('person',{firstName:'Vorher',lastName:'Test'}),baseline=await workbook(original);edit(baseline,'person','firstName','Nachher');
 const rejects=(change:(b:LegacyWorkbook)=>void)=>{const b=structuredClone(baseline);change(b);assert.throws(()=>careWorkbookProofChanges(b,[original],randomUUID()),(e:any)=>e.status===422);};
 rejects(b=>proof(b)[1][1]=cell(randomUUID()));rejects(b=>proof(b)[2][1]=cell('2'));
 rejects(b=>proof(b).push(structuredClone(proof(b)[7])));rejects(b=>proof(b)[7][3]=cell('2'));
 rejects(b=>proof(b)[7][4]={kind:'formula',text:'"Nachher"'});rejects(b=>proof(b)[7][1]=cell('9'));
 rejects(b=>proof(b)[7][2]=cell('__proto__'));rejects(b=>proof(b)[7][4]=cell('{"x":1,"x":2}'));
 rejects(b=>proof(b)[7][4]=cell('false'));rejects(b=>proof(b).splice(7,1));rejects(b=>delete proof(b)[7]);
 rejects(b=>b.sheets.push(structuredClone(b.sheets.at(-1)!)));
 const untouched=await workbook(original);assert.throws(()=>careWorkbookProofChanges(untouched,[original],randomUUID()),/keine geänderten/);
});
test('AP01–23 proof import previews without writing, commits atomically, persists and replays after database restart',async t=>{
 const db=await fixture();t.after(()=>db.close());let s=careRuntime(db.writerPool);
 await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{healthInfo,doctors}',$2::jsonb,true) WHERE id=$1",[caseId,JSON.stringify([{name:'Praxis A',phone:'00123',extra:{retained:true}},{name:'Praxis B'}])]);
 const original=await s.originalWorkbook('editor',caseId),book=readLegacyWorkbook(original);edit(book,'doctors','phone','009988','0');edit(book,'doctors','name','Praxis B geändert','1');
 const uploaded=await bytes(book),c=await s.workbookProofPreview('editor',caseId,'doctors',uploaded,randomUUID());assert.equal(c.records.length,2);
 assert.equal((await s.read('editor',caseId,'doctors','0')).record!.values.phone,'00123');
 await assert.rejects(s.workbookProofPreview('reader',caseId,'doctors',uploaded,randomUUID()),(e:any)=>e.status===403);
 await assert.rejects(s.legacyTablePreview('editor',caseId,'doctors',original,randomUUID()),/Exportnachweis prüfen/);
 const receipt=await s.importTable('editor',c);await db.restart();s=careRuntime(db.writerPool);assert.deepEqual(await s.importTable('editor',c),receipt);
 assert.equal((await s.read('editor',caseId,'doctors','0')).record!.values.phone,'009988');assert.equal((await s.read('editor',caseId,'doctors','1')).record!.values.name,'Praxis B geändert');
 const stored=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;assert.deepEqual(stored.healthInfo.doctors[0].extra,{retained:true});assert.deepEqual(stored.unknownLegacyField,{value:'unverändert'});
 await assert.rejects(s.workbookProofPreview('editor',caseId,'doctors',uploaded,randomUUID()),/Revision/);
 await assert.rejects(s.importTable('editor',{...c,expectedRevision:receipt.revision,mutationId:randomUUID(),records:[{entry:'0',changes:{name:'Must roll back'}},{entry:'9999',changes:{name:'Missing'}}]}));
 assert.equal((await s.read('editor',caseId,'doctors','0')).record!.values.name,'Praxis A');
 await db.pool.query("UPDATE poc_access SET can_write=false WHERE case_id=$1 AND actor='editor'",[caseId]);await assert.rejects(s.importTable('editor',c),(e:any)=>e.status===403);
});
