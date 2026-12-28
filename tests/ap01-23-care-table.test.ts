import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {textTable,readTextTable,tableEntries} from '@betreuungsbuero/pdf/text-table';
import {tableZip} from '../packages/pdf/table-zip.ts';
import {careTableRows,careTableChanges} from '@betreuungsbuero/contracts/care-table';
test('AP01–23 Excel text workbooks round-trip exact values and reject formulas, corrupt archives and external links',async()=>{
 const rows=[['Wert','Änderung'],['=2+3',' 000000000000000000009.01\r\n& < > 😃'],['_x0041_','Ja'],['&#13; &amp; _x000D_','Entitäten bleiben wörtlich'],['','Nein']];
 const bytes=await textTable(rows,'xlsx','Fachangaben');assert.deepEqual(readTextTable(bytes),rows);
 const entries=tableEntries(bytes),change=(name:string,text:string)=>tableZip([...entries].map(([n,b])=>({name:n,data:n===name?text:b.toString('utf8')})));
 const sheet=entries.get('xl/worksheets/sheet1.xml')!.toString('utf8');assert.throws(()=>readTextTable(change('xl/worksheets/sheet1.xml',sheet.replace('<is>','<f>WEBSERVICE("https://invalid.test")</f><is>'))));
 assert.throws(()=>readTextTable(change('xl/workbook.xml','<!DOCTYPE workbook [<!ENTITY x SYSTEM "file:///etc/passwd">]>'+entries.get('xl/workbook.xml')!.toString('utf8'))));
 assert.throws(()=>readTextTable(change('xl/_rels/workbook.xml.rels',entries.get('xl/_rels/workbook.xml.rels')!.toString('utf8').replace('Target="','TargetMode="External" Target="'))));
 const corrupt=Buffer.from(bytes);corrupt[100]^=1;assert.throws(()=>readTextTable(corrupt));assert.throws(()=>readTextTable(bytes.slice(0,-1)));
});
test('AP01–23 reviewed table edits are atomic, preserve unknown fields and replay after lost responses without rewriting',async t=>{
 const db=await fixture();t.after(()=>db.close());const s=care(postgresCare(db.writerPool));
 await db.pool.query("UPDATE poc_cases SET data=data||'{\"healthInfo\":{\"notes\":\"\",\"doctors\":[{\"name\":\"Arzt A\",\"phone\":\"00123\",\"extra\":{\"original\":true}},{\"name\":\"Arzt B\",\"email\":\"b@example.invalid\"}]}}' WHERE id=$1",[caseId]);
 const pages=await s.tablePages('editor',caseId,'doctors'),rows=readTextTable(await textTable(careTableRows(pages),'xlsx'));
 rows.find(r=>r[0]==='0'&&r[1]==='name')![3]='Arzt A geändert';rows.find(r=>r[0]==='1'&&r[1]==='phone')![3]='009988';
 const c=careTableChanges(rows,pages,randomUUID());assert.equal(c.records.length,2);const receipt=await s.importTable('editor',c);assert.deepEqual(await s.importTable('editor',c),receipt);assert.deepEqual(await s.tableReceipt('editor',caseId,c.mutationId),receipt);
 const stored=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;assert.equal(stored.healthInfo.doctors[0].name,'Arzt A geändert');assert.deepEqual(stored.healthInfo.doctors[0].extra,{original:true});assert.equal(stored.healthInfo.doctors[0].phone,'00123');assert.equal(stored.healthInfo.doctors[1].phone,'009988');
 await assert.rejects(s.importTable('reader',{...c,mutationId:randomUUID()}),(e:any)=>e.status===403);
 const revision=(await s.read('editor',caseId,'doctors')).revision;await assert.rejects(s.importTable('editor',{...c,expectedRevision:revision,mutationId:randomUUID(),records:[{entry:'0',changes:{name:'Must roll back'}},{entry:'9999',changes:{name:'Missing'}}]}));assert.equal((await s.read('editor',caseId,'doctors')).revision,revision);assert.equal((await s.read('editor',caseId,'doctors','0')).record!.values.name,'Arzt A geändert');
 await assert.rejects(s.importTable('editor',{...c,mutationId:randomUUID()}),(e:any)=>e.status===412);assert.throws(()=>careTableChanges(rows,awaitPages(),randomUUID()));function awaitPages(){return [{...pages[0],caseId:randomUUID()},pages[1]];}
});
