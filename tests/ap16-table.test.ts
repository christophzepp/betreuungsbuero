import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
import {financeTable} from '@betreuungsbuero/pdf/finance-table';
const report:FinanceReport={id:'33333333-3333-4333-8333-333333333333',caseId:'11111111-1111-4111-8111-111111111111',title:'Künstlicher Tabellenvergleich',revision:42,day:'2026-10-01',capturedAt:'2026-10-01T10:00:00.000Z',sections:[],tables:[{title:'Exakte Referenzen',columns:['Kennung','Betrag','Text'],rows:[['000123','90071992547409.91','Äöü < & >\nZweite Zeile  mit Abstand'],['000124','-0.10','=SUM(A1:A2)'],['000125','0.20',' +HYPERLINK("invalid")']],total:'Summe: 90071992547410.01 EUR'}]};
function entries(bytes:Uint8Array){const data=Buffer.from(bytes),result:Record<string,string>={};let offset=0;while(data.readUInt32LE(offset)===0x04034b50){assert.equal(data.readUInt16LE(offset+8),0);const size=data.readUInt32LE(offset+18),length=data.readUInt16LE(offset+26),extra=data.readUInt16LE(offset+28);const name=data.subarray(offset+30,offset+30+length).toString();offset+=30+length+extra;result[name]=data.subarray(offset,offset+size).toString();offset+=size;}assert.equal(data.readUInt32LE(offset),0x02014b50);return result;}
test('AP16 spreadsheet exports retain exact large decimals, fixed identities and text without executable formulas',async()=>{
 await mkdir('test-results/ap16',{recursive:true});
 for(const format of ['xlsx','ods','csv'] as const){const bytes=await financeTable(report,format);assert.deepEqual(bytes,await financeTable(report,format));await writeFile(`test-results/ap16/finanzstand-referenz.${format}`,bytes);}
 const csv=Buffer.from(await financeTable(report,'csv')).toString();assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/"90071992547409.91"/);assert.match(csv,/"'=SUM\(A1:A2\)"/);assert.match(csv,/"' \+HYPERLINK/);
 const xlsx=entries(await financeTable(report,'xlsx'));assert.match(xlsx['xl/worksheets/sheet1.xml'],/t="inlineStr"/);assert.doesNotMatch(xlsx['xl/worksheets/sheet1.xml'],/<f[ >]/);assert.match(xlsx['xl/worksheets/sheet1.xml'],/90071992547409.91/);
 const ods=entries(await financeTable(report,'ods'));assert.equal(Object.keys(ods)[0],'mimetype');assert.equal(ods.mimetype,'application/vnd.oasis.opendocument.spreadsheet');assert.doesNotMatch(ods['content.xml'],/table:formula=/);assert.match(ods['content.xml'],/<text:s text:c="2"\/>/);
 for(const format of ['xlsx','ods'] as const)await assert.rejects(financeTable({...report,tables:[{...report.tables![0],rows:[['bad\u0000']]}]},format),(e:any)=>e.status===422);
});
