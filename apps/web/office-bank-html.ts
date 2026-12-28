import {periodLinks} from './bank-export.ts';
import {randomUUID} from 'node:crypto';
import type {OfficeAccount,OfficeAccountPage,OfficeEntry} from '@betreuungsbuero/application/office-bank';
import type {FintsScope} from '@betreuungsbuero/application/fints-ports';
import type {BankWindow} from '@betreuungsbuero/contracts/finance-bank';
import type {BankOrder} from '@betreuungsbuero/contracts/finance-orders';
import {bankingUrl} from './finance-fints-html.ts';
import {multipleDetails} from './finance-orders-batch.ts';
import {esc,hidden} from './finance-html.ts';

export type OfficeScope=FintsScope & {office:true};
const category=(a:OfficeAccount)=>a.category==='privat'?'Privat':'Geschäftlich';
const date=(v:string)=>esc(v.split('-').reverse().join('.'));
const amount=(v:string)=>esc(v.replace('.',','))+' EUR';
const href=(id:string)=>'/buero-bank?entry='+encodeURIComponent('ref:'+id);
const post=(s:OfficeScope,revision:number)=>`<form action="/buero-bank" method="post">${hidden('csrf',s.session)}${hidden('entry',s.entry)}${hidden('revision',revision)}`;

export function bankPage(body:string,status=200,image=false){
 const policy="default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"+(image?'; img-src data:':'');
 return new Response(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Bürobanking · Betreuungsbüro</title><link rel="stylesheet" href="/finanz-stil.css"></head><body><main>
 <header><a href="/banking">Banking-Zentrale</a> · <a href="/buero/budget">Bürofinanzen</a> · <a href="/buero/transaction">Buchungen</a> · <a href="/buero-bank">Bürokonten</a> · <a href="/buero/transaction?bankarchiv=1">Hibiscus-Altbestand</a></header>
 <h1>Onlinebanking im Büro</h1><div class="fints">${body}</div></main></body></html>`,{status,headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':policy}});
}

export function accountList(page:OfficeAccountPage,csrf:string,online:boolean){
 return `<p>Hier werden die Konten des Büros verwaltet. Konten betreuter Personen gehören ausschließlich in die jeweilige Fallakte.</p>
 ${online?'':'<p role="status">Für neue Bankdialoge muss die Administration FinTS einrichten. Gespeicherte Daten bleiben verfügbar.</p>'}
 ${page.accounts.length?'':'<p>Es sind noch keine Bürokonten eingerichtet.</p>'}
 ${page.accounts.map(a=>`<article><h2>${esc(a.institution)}</h2><p>${esc(a.holder)} · ${category(a)}</p><p>${esc(a.iban)}</p>
 ${a.balanceDay?`<p>Saldo vom ${date(a.balanceDay)} · <strong>${amount(a.balance)}</strong></p>`:''}
 <nav>${online&&page.canManage?`<a href="${href(a.id)}">${a.bound?'Onlinebanking öffnen':'Konto direkt über FinTS verbinden'}</a>`:''}
 ${a.bound?`<a href="${href(a.id)}&amp;tab=history">Gespeicherte Umsätze</a><a href="${href(a.id)}&amp;tab=orders">Zahlungsaufträge</a>`:'<small>Noch nicht verbunden</small>'}</nav>
 ${!a.bound&&page.canManage?`<details><summary>Einrichtung verwerfen</summary><form method="post" action="/buero-bank">
 ${hidden('csrf',csrf)}${hidden('entry','ref:'+a.id)}${hidden('revision',a.revision)}${hidden('action','discard')}
 <button>Unbestätigtes Bürokonto entfernen</button></form></details>`:''}</article>`).join('')}
 ${online&&page.canManage?`<details${page.accounts.length?'':' open'}><summary>Bürokonto hinzufügen</summary>
 <form action="/buero-bank" method="post">${hidden('csrf',csrf)}${hidden('action','add')}${hidden('id',randomUUID())}
 <label>Institut<input name="institution" maxlength="120" required></label><label>Kontoinhaber<input name="holder" maxlength="120" required></label>
 <label>IBAN des Bürokontos<input name="iban" maxlength="48" required></label>
 <label>Kategorie für die Bürofinanzen<select name="category"><option value="geschaeftlich">Geschäftlich</option><option value="privat">Privat</option></select></label>
 <p>Prüfen Sie die IBAN. Dieses Konto kann anschließend keiner Fallakte zugeordnet werden.</p>
 <button>Bürokonto anlegen und Zugang prüfen</button></form></details>`:''}`;
}

export function bankNav(s:OfficeScope,a:OfficeAccount,online:boolean){
 const path=bankingUrl(s);
 return `<div class="account"><small>${esc(a.institution)} · ${category(a)}</small><p><strong>${esc(a.iban)}</strong></p><small>${esc(a.holder)}</small></div>
 <nav>${online?`<a href="${path}">Onlinebanking öffnen</a>`:''}<a href="${path}&amp;tab=history">Umsätze</a><a href="${path}&amp;tab=orders">Zahlungsaufträge</a></nav>`;
}

function pages(s:OfficeScope,tab:string,after:string,next:string|null,window?:BankWindow,booking?:string){
 const q=new URLSearchParams({entry:s.entry,tab,...window});
 if(booking)q.set('booking',booking);
 const link=(cursor:string)=>{if(cursor)q.set('after',cursor);else q.delete('after');return '/buero-bank?'+esc(q.toString());};
 const current=link(after);
 return `<nav>${after?`<a href="${link('')}">Erste Seite</a>`:''}${next?`<a href="${link(next)}">Weitere Einträge</a>`:''}
 <a href="${current}&amp;export=csv">Seite als CSV</a><a href="${current}&amp;export=pdf">Seite als PDF</a></nav>`;
}

export function history(s:OfficeScope,a:OfficeAccount,canManage:boolean,window:BankWindow|undefined,after:string,
 page:{items:OfficeEntry[];next:string|null},booking?:string){
 const selected=canManage&&page.items.some(item=>!item.published);
 const upload=canManage?`<details><summary>Kontoauszug aus Datei ergänzen</summary>
 <p>CAMT.052/053 oder MT940 für genau dieses Konto. Nur gebuchte Umsätze in EUR, bis 4 MiB. Die Originaldatei bleibt gespeichert.
 Bitte prüfen Sie etwaige Überschneidungen vor der Übernahme in die Bürofinanzen.</p>
 <form method="post" action="/buero-bank?statement=1" enctype="multipart/form-data">
 ${hidden('csrf',s.session)}${hidden('revision',a.revision)}${hidden('entry',s.entry)}${hidden('mutationId',randomUUID())}
 <label>Auszugsdatei (UTF-8)<input name="file" type="file" accept=".xml,.sta,.txt"></label>
 <label>Alternativ Auszugstext einfügen<textarea name="text"></textarea></label>
 <button>Auszug prüfen und importieren</button></form></details>`:'';
 const form=upload+`<form method="get" action="/buero-bank">${hidden('entry',s.entry)}${hidden('tab','history')}<h2>Gespeicherte Büroumsätze</h2>
 <div class="parts"><label>Gebucht von<input type="date" name="from" required value="${esc(window?.from)}"></label>
 <label>Gebucht bis<input type="date" name="through" required value="${esc(window?.through)}"></label></div>
 <button>Zeitraum anzeigen</button> <a href="${bankingUrl(s)}&amp;tab=history">Alle Buchungen</a></form>`+periodLinks(a.id,true,s.entry,window?.from??'',window?.through??'');
 if(!page.items.length)return form+'<p>Keine gespeicherten Umsätze für diese Auswahl.</p>';
 const list=page.items.map(({id,data:t,published,matches})=>`<li><small>${date(t.bookingDate)} · Wertstellung ${date(t.valueDate)}
 · ${t.id.startsWith('ft:')?'FinTS':t.id.startsWith('camt:')?'CAMT':'MT940'}</small>
 <div><strong>${esc(t.counterparty||'Kontobuchung')}</strong><span class="amount">${amount(t.amount)}</span></div><p>${esc(t.purpose)}</p>
 ${published?`<a href="/buero/transaction?entry=${published}">Bürobuchung öffnen</a>${canManage?` · <a href="/buero/receipt?entry=new&amp;transactionId=${published}">Beleg zuordnen</a>`:''}`:
 canManage?`<label class="check"><input type="checkbox" name="row" value="${id}">In die Bürofinanzen übernehmen</label>
 ${matches.length?`<label>Gleicher Betrag am selben Tag<select name="match.${id}"><option value="">Zuordnung prüfen</option>
 ${matches.map(m=>`<option value="${m.id}">Bestehende Buchung behalten · ${esc(m.counterparty)} · ${esc(m.title)} · ${m.id}</option>`).join('')}
 <option value="separate">Eigenen Umsatz zusätzlich buchen</option></select></label>`:''}`:''}</li>`).join('');
 return form+(selected?post(s,a.revision)+hidden('action','publish'):'')+`<ol>${list}</ol>`+
  (selected?`<p>Ausgewählte Umsätze werden in der Kategorie „${category(a)}“ für alle mit Leserechten für Bürofinanzen sichtbar.
  Die Originalbuchungen bleiben erhalten. Es wird keine Zahlung ausgeführt.</p><button>Ausgewählte Umsätze verbindlich übernehmen</button></form>`:'')+
  pages(s,'history',after,page.next,window,booking);
}

const states={draft:'Entwurf',approved:'Freigegeben',unknown:'Bankwirkung ungeklärt – vor weiteren Zahlungen bei der Bank prüfen',
 submitted:'Bankantwort erhalten – Ausführung prüfen',cancelled:'Vor dem Versand storniert',settled:'Bankprüfung dokumentiert'};
export function orders(s:OfficeScope,a:OfficeAccount,canPay:boolean,online:boolean,after:string,rows:BankOrder[]){
 let body='<h2>Zahlungsaufträge des Büros</h2>';
 if(canPay&&online)body+=`<a href="${bankingUrl(s)}&amp;tab=draft">Überweisung, Sammelauftrag oder Serie vorbereiten</a>`;
 if(!rows.length)return body+'<p>Keine Zahlungsaufträge auf dieser Seite.</p>';
 for(const o of rows){
  const [p]=o.payments,check=['unknown','submitted'].includes(o.state);
  body+=`<article><h3>${esc(states[o.state])}</h3>`;
  body+=o.batch?multipleDetails(o.payments,true):`<p>${date(p.date)} · <strong>${amount(p.amount)}</strong></p>
  <p>${esc(p.name)} · ${esc(p.iban)} · ${esc(p.purpose)}</p>`;
  body+=`<p>${esc(o.note)} ${esc(o.providerId)}</p>`;
  if(o.booking)body+=`<p><a href="${bankingUrl(s)}&amp;tab=history&amp;booking=${esc(o.booking.id)}">
   ${o.booking.exact?'Umsatz mit passender Ende-zu-Ende-Referenz':'Prüfvorschlag ohne Ende-zu-Ende-Referenz'} vom ${date(o.booking.date)}</a>
   · Bitte vor Abschluss mit der Bank abgleichen.</p>`;
  if(canPay&&!['cancelled','settled'].includes(o.state)){
   if(o.state==='approved'&&online)body+=`<a href="${bankingUrl(s)}&amp;order=${o.id}">${o.batch?'Sammelauftrag':'Überweisung'} über FinTS prüfen</a>`;
   if(o.state==='draft'&&online)body+=post(s,a.revision)+hidden('mutationId',randomUUID())+hidden('id',o.id)+
    `<button name="action" value="approve">${o.batch?'Alle '+o.payments.length+' Zahlungen gemeinsam freigeben':'Geprüften Auftrag freigeben'}</button></form>`;
   body+=post(s,a.revision)+hidden('mutationId',randomUUID())+hidden('id',o.id)+
    `<label>${check?'Ergebnis der Bankprüfung mit Nachweis':'Stornogrund'}<textarea name="note" required maxlength="2000"></textarea></label>
    <button name="action" value="${check?'record':'withdraw'}">${check?'Bankprüfung dokumentieren':'Vor Versand stornieren'}</button></form>`;
  }
  body+='</article>';
 }
 return body+pages(s,'orders',after,rows.length===25?rows.at(-1)!.id:null);
}

export function officeHistory(page:import('@betreuungsbuero/contracts/finance-legacy-orders').OfficeBankHistory){
 const types={bank_accounts_discovered:'Bürokonto',bank_transactions:'Umsatz',bank_payment_orders:'Zahlungsauftrag',bank_recurring_payments:'Serienplan'};
 return `<p><a href="/buero-bank">Bürokonten öffnen</a></p>
 <p>Hier sehen Sie die überlieferten Daten ausdrücklich als Bürokonten gekennzeichneter Hibiscus-Zugänge.
 Das Archiv ist schreibgeschützt. Frühere Statusangaben geben den damaligen Stand wieder.
 Durch den Import werden keine Zahlungsaufträge erteilt, Serien gestartet oder Buchungen in die Bürofinanzen übernommen.</p>
 ${page.items.length?'':'<p>Keine eindeutig zugeordneten Altbestände auf dieser Seite.</p>'}
 ${page.items.map(r=>`<article><h2>${types[r.source]} · ${esc(r.iban)}</h2>
 <p>${esc(r.day)} ${esc(r.name)} ${r.amount!==null?esc(r.amount.replace('.',','))+' '+esc(r.currency??'EUR'):''}</p>
 <p>${esc(r.purpose)} ${esc(r.counting)}</p><small>Kennung ${esc(r.id)}
 ${r.reference?' · Hibiscus-Kennung '+esc(r.reference):''}${r.match?' · Zugeordneter Umsatz '+esc(r.match):''}</small></article>`).join('')}
 ${page.next?`<a href="?bankarchiv=1&amp;after=${esc(page.next)}">Weitere Archiveinträge</a>`:''}`;
}
