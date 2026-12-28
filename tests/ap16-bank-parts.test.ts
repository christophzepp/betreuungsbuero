import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Pool} from 'pg';
import {PDFDocument} from 'pdf-lib';
import {financeFromConfig} from '../ops/finance-runtime.ts';
import {bankExport} from '../apps/web/bank-export.ts';
import {tableEntries} from '@betreuungsbuero/pdf/text-table';
import type {BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import type {AppContext} from '@betreuungsbuero/http-context';

const period={from:'2025-01-01',through:'2025-12-31'};
function transaction(i:number,purpose='Büro'):BankTransaction {
  return {id:'row-'+i,bookingDate:period.from,valueDate:period.through,amount:'-0.01',currency:'EUR',
    counterparty:'=TEST()',purpose};
}
async function setup(){
  // The installed composition root only wires the renderer. No database or bank calls.
  const ctx={actor:'editor',finance:await financeFromConfig({} as Pool,undefined)} as AppContext;
  return (format:string,transactions:BankTransaction[],all=true,actor:string|null=ctx.actor)=>
    bankExport({...ctx,actor},format,'Testkonto',{transactions},'office',19,all?period:undefined);
}

test('AP16 full period CSV splits after 25,000 lines including metadata and preserves every ordered ID',async()=>{
  const exportRows=await setup();
  const data=Array.from({length:25000},(_,i)=>transaction(i));
  const single=await exportRows('csv',data.slice(0,24989));
  assert.match(single.headers.get('Content-Type')!,/^text\/csv/);
  assert.equal((await single.text()).trimEnd().split('\r\n').length,25000);
  const result=await exportRows('csv',data);
  assert.equal(result.headers.get('Content-Type'),'application/zip');
  assert.match(result.headers.get('Content-Disposition')!,/banking\.csv\.zip/);
  assert.equal(result.headers.get('Cache-Control'),'private, no-store');
  assert.equal(result.headers.get('X-Content-Type-Options'),'nosniff');
  const parts=tableEntries(new Uint8Array(await result.arrayBuffer()));
  assert.deepEqual([...parts.keys()],['banking-001.csv','banking-002.csv']);
  const ids:string[]=[],snapshots=new Set<string>();
  for(const [index,bytes] of [...parts.values()].entries()){
    const csv=bytes.toString();
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.trimEnd().split('\r\n').length<=25000);
    assert.ok(csv.includes('Teil '+(index+1)+' von 2'));
    assert.ok(csv.includes(period.from+' bis '+period.through));
    assert.match(csv,/"'=TEST\(\)"/);
    snapshots.add(csv.split('\r\n')[1]);
    for(const match of csv.matchAll(/"(row-\d+)"\r\n/g))ids.push(match[1]);
  }
  assert.equal(snapshots.size,1);
  assert.deepEqual(ids,data.map(row=>row.id));
});

test('AP16 PDF period export caps each numbered document at 200 pages with complete part ranges',async()=>{
  const exportRows=await setup();
  const data=Array.from({length:201},(_,i)=>transaction(i,'Anfang'+'\n'.repeat(35)+'Ende'));
  const result=await exportRows('pdf',data);
  assert.equal(result.headers.get('Content-Type'),'application/zip');
  assert.match(result.headers.get('Content-Disposition')!,/banking\.pdf\.zip/);
  const parts=tableEntries(new Uint8Array(await result.arrayBuffer()));
  assert.deepEqual([...parts.keys()],['banking-001.pdf','banking-002.pdf']);
  const ids=new Set<string>();
  for(const [index,bytes] of [...parts.values()].entries()){
    const pdf=await PDFDocument.load(bytes);
    assert.equal(pdf.getPageCount(),index===0?200:1);
    assert.equal(pdf.getTitle(),'Testkonto · Teil '+(index+1)+' von 2');
    const [range,id]=pdf.getSubject()!.split(' · ');
    assert.equal(range,index===0?'Positionen 1 bis 200 von 201':'Positionen 201 bis 201 von 201');
    ids.add(id);
  }
  assert.equal(ids.size,1);
});

test('AP16 period limits reject oversized or concurrent work without a truncated download',async()=>{
  const exportRows=await setup();
  const long=transaction(1,'x'.repeat(8000));
  const limit={status:422,code:'REPORT_LIMIT'};
  await assert.rejects(exportRows('csv',Array(50001).fill(long)),limit);
  await assert.rejects(exportRows('csv',Array(4300).fill(long)),limit);
  await assert.rejects(exportRows('pdf',[transaction(2,'\u0000')]),{code:'PDF_UNSUPPORTED_TEXT'});
  await assert.rejects(exportRows('pdf',[transaction(1)],true,null),{code:'AUTH_REQUIRED'});
  const first=exportRows('pdf',[transaction(1)]);
  await assert.rejects(exportRows('csv',[transaction(2)]),{status:503,code:'FINANCE_UNAVAILABLE'});
  const pdf=await first;
  assert.equal(pdf.headers.get('Content-Type'),'application/pdf');
  assert.equal((await PDFDocument.load(await pdf.arrayBuffer())).getPageCount(),1);
  const short=await exportRows('csv',[transaction(2)],false);
  assert.match(await short.text(),/Angezeigte Seite/);
});

test('AP16 CSV also splits wide records before the character limit without dropping the final item',async()=>{
  const exportRows=await setup();
  const response=await exportRows('csv',Array.from({length:530},(_,i)=>transaction(i,'x'.repeat(8000))));
  const parts=tableEntries(new Uint8Array(await response.arrayBuffer()));
  assert.equal(parts.size,2);
  assert.match(parts.get('banking-002.csv')!.toString(),/"row-529"/);
});
