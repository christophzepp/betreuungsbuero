import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {paymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {epcPayload,paymentXml,paymentQr} from '@betreuungsbuero/domain/finance-payment';
import {financeQrEncode} from '@betreuungsbuero/domain/finance-qr';
const p={id:'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',date:'2026-10-02',name:'Müller & Söhne',iban:'DE89370400440532013000',bic:'COBADEFFXXX',amount:'0.01',purpose:'Rechnung <1>',debtorName:'Testfall',debtorIban:'DE12500105170648489890',debtorBic:''};
test('AP16 payment exports preserve exact amounts, identifiers and XML characters without silently truncating',()=>{
 const xml=paymentXml(p);assert.match(xml,/<InstdAmt Ccy="EUR">0.01<\/InstdAmt>/);assert.match(xml,/<Nm>Müller &amp; Söhne<\/Nm>/);assert.match(xml,/<Ustrd>Rechnung &lt;1&gt;<\/Ustrd>/);assert.equal(xml,paymentXml(p));
 const epc=epcPayload(p);assert.deepEqual(epc.split('\n'),['BCD','002','1','SCT','COBADEFFXXX','Müller & Söhne',p.iban,'EUR0.01','','','Rechnung <1>']);assert.ok(!epcPayload({...p,purpose:''}).endsWith('\n'));assert.match(paymentQr(p),/<svg/);
 assert.ok(financeQrEncode('x'.repeat(331),{ecc:'M'}).version<=13);
 for(const change of [{amount:'0.00'},{amount:'1000000000.00'},{amount:'0.001'},{iban:'DE00370400440532013000'},{name:'A\nB'},{purpose:'x'.repeat(141)},{date:'2026-02-30'}])assert.throws(()=>paymentDraft({...p,...change}));
 assert.throws(()=>paymentXml({...p,debtorIban:''}));assert.throws(()=>epcPayload({...p,name:'ä'.repeat(70),purpose:'ä'.repeat(140)}),/331 Byte/);
 assert.equal(epcPayload({...p,amount:'999999999.99'}).split('\n')[7],'EUR999999999.99');
 const vectors=[epcPayload(p),epcPayload({...p,amount:'999999999.99',purpose:'Ärztliche Rechnung 2026'}),...Array.from({length:13},(_,i)=>'x'.repeat(20+i*25))];
 mkdirSync('test-results/ap16',{recursive:true});writeFileSync('test-results/ap16/qr-vectors.json',JSON.stringify(vectors.map((payload,i)=>({name:'synthetic-'+i,payload,modules:financeQrEncode(payload,{ecc:'M'}).modules}))));
});
