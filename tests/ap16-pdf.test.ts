import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';
import {financePdf} from '@betreuungsbuero/pdf/finance';
import {hibiscusReader} from '@betreuungsbuero/application/hibiscus-reader';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
test('AP16 financial PDF keeps long rows across pages, Unicode, exact totals and stable snapshot metadata',async()=>{
 const report:FinanceReport={id:'33333333-3333-4333-8333-333333333333',caseId:'11111111-1111-4111-8111-111111111111',title:'Vermögensaufstellung – Künstlicher Referenzfall',revision:42,day:'2026-09-30',capturedAt:'2026-10-01T10:00:00.000Z',sections:[{title:'Anfangsvermögen',rows:Array.from({length:80},(_,i)=>[`Position ${i+1}`,`Institut für Prüfung ${i+1}`,'Langer Bezeichner: '+('Äöü ß nachvollziehbare Angaben ').repeat(i===20?35:2),'Wert in EUR: 1234.56']),total:'Summe: 98764.80 EUR'},{title:'Schulden am Abschluss',rows:[['Gläubiger: Prüfperson','Restschuld: 0.10 EUR']],total:'Summe: 0.10 EUR'}]};
 const bytes=await financePdf(report),pdf=await PDFDocument.load(bytes);assert.ok(pdf.getPageCount()>=4);assert.equal(pdf.getCreationDate()?.toISOString(),report.capturedAt);assert.deepEqual(bytes,await financePdf(report));
 await mkdir('test-results/ap16',{recursive:true});await writeFile('test-results/ap16/vermoegen-referenz.pdf',bytes);
 const cash={...report,day:'2026-10-01',title:'Kassenbuch – Künstlicher Referenzfall',sections:[{title:'Handkasse',rows:[['2026-09-29','Einnahme','0.10 EUR','Saldo: 0.10 EUR'],['2026-09-30','Einnahme','0.20 EUR','Saldo: 0.30 EUR'],['2026-10-01','Ausgabe','0.05 EUR','Saldo: 0.25 EUR']],total:'Kassenbestand: 0.25 EUR'}]};
 await writeFile('test-results/ap16/kasse-referenz.pdf',await financePdf(cash));
 await assert.rejects(financePdf({...report,title:'Unsupported \u0000'}),(e:unknown)=>(e as {code:string}).code==='PDF_UNSUPPORTED_TEXT');
});
test('AP16 Hibiscus reader preserves vendor identities and all purpose lines without float conversion',async()=>{
 const row={id:'123',konto_id:'7',betrag:'0.10',datum:'2026-10-01',valuta:'2026-09-30',waehrung:'EUR',empfaenger_name:'Prüfung',zweck:'Zeile 1',zweck2:'Zeile 2',zweck3:['Zeile 3','Zeile 4']};
 const provider=hibiscusReader({async listTransactions(id){assert.equal(id,'7');return [row];}});const result=await provider.readTransactions('hibiscus:7');assert.equal(result.transactions[0].id,'hx:123');assert.equal(result.transactions[0].amount,'0.10');assert.equal(result.transactions[0].purpose,'Zeile 1 Zeile 2 Zeile 3 Zeile 4');
 await assert.rejects(hibiscusReader({async listTransactions(){return [{...row,betrag:0.1}];}}).readTransactions('hibiscus:7'));await assert.rejects(provider.readTransactions('https://example.invalid'));
});
