import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {parseStatement} from '@betreuungsbuero/domain/finance-statement';
const iban='DE89370400440532013000';
const ntry=(ref:string,amount='0.10')=>`<Ntry><AcctSvcrRef>${ref}</AcctSvcrRef><Amt Ccy="EUR">${amount}</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-10-02</Dt></BookgDt><ValDt><Dt>2026-10-01</Dt></ValDt><NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Test &amp; Co</Nm></Cdtr></RltdPties><RmtInf><Ustrd>Beleg ${ref}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;
const camt=(entries:string)=>`<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Id>stmt-1</Id><Acct><Id><IBAN>${iban}</IBAN></Id><Ccy>EUR</Ccy></Acct>${entries}</Stmt></BkToCstmrStmt></Document>`;
const mt=`:20:Statement-1\n:25:${iban}\n:28C:1/1\n:60F:C261231EUR100,00\n:61:2701011231D0,01NTRFNONREF//BANKREF\n:86:105?20Test?32Müller\n:62F:C270101EUR99,99\n-}`;
test('AP16 statement parsing keeps exact cents, year rollover, all statement blocks and bank reference identity',()=>{
 const parsed=parseStatement(camt(ntry('bank1')+ntry('bank2','999999999999999.99')));assert.equal(parsed.iban,iban);assert.equal(parsed.transactions.length,2);assert.equal(parsed.transactions[1].amount,'-999999999999999.99');assert.equal(parsed.transactions[0].counterparty,'Test & Co');
 const p=parseStatement(mt);assert.equal(p.transactions.length,1);assert.equal(p.transactions[0].bookingDate,'2026-12-31');assert.equal(p.transactions[0].amount,'-0.01');assert.equal(p.transactions[0].id,'mt940:ref:BANKREF');
 for(const text of [camt(ntry('a')).replace('Ccy="EUR"','Ccy="CHF"'),camt(ntry('a')).replace('<Cd>BOOK</Cd>','<Cd>PDNG</Cd>'),camt(ntry('a')).replace('2026-10-02','2026-02-30'),camt(ntry('a','1.001')),camt(ntry('a')+ntry('a')),camt(ntry('a')).replace('Test &amp; Co','<!ENTITY x SYSTEM "file:///tmp/no">'),mt.replace('D0,01','Dunclear'),mt+'\n'+mt.replace(iban,'DE12500105170648489890')])assert.throws(()=>parseStatement(text));
});
test('AP16 file statements retain originals, deduplicate replay and reject changed bank identities atomically',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false)");const s=finance(postgresFinance(db.writerPool));
 const a=await s.change('editor',{caseId,mutationId:randomUUID(),expectedRevision:1,section:'accounts',parent:'',entry:'new',action:'add',changes:{institution:'Dateikonto',iban},reason:''});
 const c={caseId,mutationId:randomUUID(),expectedRevision:a.revision,entry:a.entry,text:camt(ntry('one')+ntry('two'))};
 const receipt=await s.importStatement('editor',c);assert.deepEqual(await s.importStatement('editor',c),receipt);assert.equal((await s.transactions('reader',caseId,a.entry)).length,2);
 const again=await s.importStatement('editor',{...c,mutationId:randomUUID(),expectedRevision:receipt.revision});assert.equal((await s.transactions('editor',caseId,a.entry)).length,2);assert.equal((await db.pool.query('SELECT original FROM poc_bank_statement_files')).rows[0].original,c.text);
 await assert.rejects(s.importStatement('editor',{...c,text:camt(ntry('three'))}),(e:unknown)=>(e as {status:number}).status===409);
 await assert.rejects(s.importStatement('editor',{...c,mutationId:randomUUID(),expectedRevision:again.revision,text:camt(ntry('three')+ntry('one','0.20'))}),(e:unknown)=>(e as {status:number}).status===409);assert.equal((await s.transactions('editor',caseId,a.entry)).length,2);
 await assert.rejects(s.importStatement('reader',{...c,mutationId:randomUUID(),expectedRevision:again.revision}),(e:unknown)=>(e as {status:number}).status===403);
});
