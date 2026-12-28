import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {fixture} from './fixture.ts';
import {officeRuntime} from '../../ops/office-runtime.ts';
import {officeFixtureValue} from '../../tests/helpers/office-fixture.ts';
import type {OfficeKind} from '@betreuungsbuero/contracts/office';
const root=resolve('test-results/ap21/references');await mkdir(root,{recursive:true});const db=await fixture(),results:Record<string,unknown>[]=[];
try{
 await db.pool.query("INSERT INTO poc_office_grants(actor,display_name,finance_view,finance_write,invoice_view,invoice_write,manage,qualification_all) VALUES('editor','Erika Muster',true,true,true,true,true,true)");const s=officeRuntime(db.writerPool),revision=async()=>(await db.pool.query('SELECT revision FROM poc_office_state')).rows[0].revision;
 const change=async(action:string,id:string,extra:Record<string,unknown>={})=>s.change('editor',{action,id,mutationId:randomUUID(),expectedRevision:await revision(),...extra});
 const save=async(kind:OfficeKind,extra:Record<string,unknown>={})=>{const id=randomUUID();await change('save',id,{owner:'editor',value:officeFixtureValue(kind,extra)});return id;};
 async function record(name:string,id:string,expected:string){const file=await s.pdf('editor',id),detail=await s.detail('editor',id);await writeFile(resolve(root,name+'.pdf'),file.bytes);await writeFile(resolve(root,name+'.snapshot.json'),JSON.stringify(detail.item.snapshot,null,2));results.push({name,bytes:file.bytes.length,sha256:file.sha256,pages:(await PDFDocument.load(file.bytes)).getPageCount(),expected});return file.sha256;}
 const first=await save('invoice',{title:'Synthetische Rechnung – Äöü ß',recipient:'Gericht Beispiel\r\nBeispielweg 7\r\n12345 Teststadt',issuer:'Büro Muster\r\nMusterstraße 3',note:'Hinweis mit Tabulator:\tNachweis bleibt erhalten.'});await change('issue',first);const original=await record('rechnung',first,'Gesamtbetrag: 125.00 EUR');
 const reversal=randomUUID();await change('cancel',first,{reversalId:reversal,day:'2026-10-05',reason:'Synthetische Korrektur zur Abnahme'});await record('storno',reversal,'Gesamtbetrag: -125.00 EUR');if((await s.pdf('editor',first)).sha256!==original)throw Error('OFFICE_PUBLISHED_BYTES_CHANGED');
 const long=await save('invoice',{title:'Lange Rechnung',lines:Array.from({length:40},(_,n)=>({description:`Position ${n+1}: `+('Ausführliche synthetische Leistungsbeschreibung Äöü. ').repeat(8),quantity:'1.00',unitPrice:'0.01'})),note:'Letzte Zeile vollständig erhalten.'});await change('issue',long);await record('rechnung-lang',long,'Gesamtbetrag: 0.40 EUR');
 await save('qualification',{title:'Abgeschlossenes Hochschulstudium',stage:'C',tasks:'Vertretung\nQualitätssicherung',hours:'32.00',trainings:[{title:'Synthetische Fortbildung',day:'2026-05-04',institution:'Testinstitut',hours:'8.00',note:'Mit Nachweis'}]});
 for(const kind of ['qualification','invoice'] as const){const bytes=await s.table('editor',kind,'pdf'),name=kind+'-uebersicht';await writeFile(resolve(root,name+'.pdf'),bytes);results.push({name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),pages:(await PDFDocument.load(bytes)).getPageCount(),expected:'Arbeitsübersicht'});for(const format of ['xlsx','ods'] as const)await writeFile(resolve(root,kind+'.'+format),await s.table('editor',kind,format));}
 await writeFile(resolve(root,'corpus.json'),JSON.stringify({schemaVersion:1,synthetic:true,results},null,2));console.log(JSON.stringify({documents:results.length,pages:results.reduce((n,r)=>n+Number(r.pages),0),directory:root}));
}finally{await db.close();}
