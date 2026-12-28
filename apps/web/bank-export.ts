import {randomUUID} from 'node:crypto';
import {financeContext,type AppContext} from '@betreuungsbuero/http-context';
import type {BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import type {BankOrder} from '@betreuungsbuero/contracts/finance-orders';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {esc} from './finance-html.ts';

export function exportLinks(query:URLSearchParams){
 const q=new URLSearchParams(query);
 return '<p>Diese Seite speichern · '+['pdf','csv'].map(format=>{
  q.set('export',format);return `<a href="?${esc(q.toString())}">${format.toUpperCase()}</a>`;
 }).join(' · ')+'</p>';
}
export async function bankExport(ctx:AppContext,format:string,title:string,
 data:{transactions:BankTransaction[]}|{orders:BankOrder[]},caseId='office',revision=0,period?:{from:string;through:string}){
 if(format!=='csv'&&format!=='pdf')throw financeInvalid();
 const status={draft:'Entwurf',approved:'Freigegeben',unknown:'Ungeklärt',submitted:'Übermittelt',cancelled:'Storniert',settled:'Prüfung dokumentiert'};
 const columns='transactions'in data?['Buchungstag','Wertstellung','Gegenpartei','Betrag','Währung','Verwendungszweck','Kennung']:
  ['Datum','Auftraggeber-IBAN','Empfänger','Empfänger-IBAN','Betrag','Währung','Verwendungszweck','Status','Auftrag','Bankreferenz'];
 const rows='transactions'in data?data.transactions.map(t=>[t.bookingDate,t.valueDate,t.counterparty,t.amount,t.currency,t.purpose,t.id]):
  data.orders.flatMap(o=>o.payments.map(p=>[p.date,p.debtorIban,p.name,p.iban,p.amount,'EUR',p.purpose,status[o.state],o.id,o.providerId]));
 const now=new Date(),table={title:period?'Gesamter Zeitraum · '+period.from+' bis '+period.through:'Angezeigte Seite',columns,rows,total:rows.length+' Positionen'};
 const service=financeContext(ctx),report={id:randomUUID(),caseId,revision,title,day:now.toISOString().slice(0,10),
  capturedAt:now.toISOString(),tables:[table]};
 const {bytes,archive}=period&&service.bankPeriod?await service.bankPeriod(ctx.actor,{...report,sections:[]},format):
  {archive:false,bytes:await service.bankOutput(ctx.actor,{...report,
   sections:[{...table,rows:rows.map(r=>r.map((v,i)=>columns[i]+': '+v))}]},format)};
 return new Response(new Uint8Array(bytes),{headers:{'Content-Type':archive?'application/zip':format==='pdf'?'application/pdf':'text/csv; charset=utf-8',
  'Content-Disposition':'attachment; filename="banking.'+(archive?format+'.zip':format)+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}

export function periodLinks(cid:string,office:boolean,entry:string,from:string,through:string){
 if(!from||!through)return '<small>Für einen vollständigen Zeitraum beide Datumsgrenzen wählen.</small>';
 const query=new URLSearchParams({cid,office:String(office),entry,from,through});
 return '<p>Gesamter Zeitraum · '+['pdf','csv'].map(format=>{
   query.set('export',format);return `<a href="/banking?${esc(query.toString())}">${format.toUpperCase()}</a>`;
 }).join(' · ')+' · Große Ausgaben erhalten Sie als ZIP mit nummerierten Teilen.</p>';
}

