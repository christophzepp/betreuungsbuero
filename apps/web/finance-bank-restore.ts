import {randomUUID} from 'node:crypto';
import type {BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import {HibiscusReview,type HibiscusDecisions} from '@betreuungsbuero/contracts/finance-statement';
import {financeInvalid,type FinancePage} from '@betreuungsbuero/contracts/finance';
import {esc,hidden} from './finance-html.ts';

export function restoreForm(page:FinancePage,entry:string,csrf:string,available:boolean){
 const item=page.record?.values;
 if(!page.canWrite||!item?.fintsIban||!/^hibiscus:[1-9]\d*$/.test(String(item.providerKey)))return '';
 return `<section id="hibiscus"><h2>Bisherigen Hibiscus-Zugang wieder verwenden</h2>
 <p>Kontobuchungen und Zuordnungen bleiben erhalten. Offene Überweisungen und ungeklärte Bankaufträge müssen vorher abgeschlossen werden.
 Daueraufträge bei der Bank laufen weiter. Der Wechsel löst keine Zahlung aus.</p>
 ${available?`<form method="post" action="/faelle/${page.caseId}/finanzen/bank">
 ${hidden('csrf',csrf)}${hidden('revision',page.revision)}${hidden('mutationId',randomUUID())}${hidden('entry',entry)}
 ${hidden('action','restore')}<label class="check"><input type="checkbox" name="confirm" required value="yes">
 Ich möchte ${esc(item.iban)} nach Prüfung der bisherigen Hibiscus-Kontokennung wieder über Hibiscus führen und den direkten Zugang für dieses Konto deaktivieren.</label>
 <button>Zuordnung prüfen und auf Hibiscus umstellen</button></form>`:
 '<p>Für den Wechsel muss die Administration den früheren Hibiscus-Zugang einrichten.</p>'}</section>`;
}
export function readHibiscusReview(form:URLSearchParams):HibiscusDecisions|undefined{
 if(!['digest','decisions','answer'].some(k=>form.has(k)))return;
 try{
  const previous=JSON.parse(form.get('decisions')??'');
  if(!Array.isArray(previous)||!form.get('answer'))throw financeInvalid();
  return {digest:form.get('digest')??'',decisions:[...previous,form.get('answer')!]};
 }catch{throw financeInvalid('Bitte den Buchungsabgleich neu beginnen.');}
}
export function reviewHibiscus(form:URLSearchParams,error:HibiscusReview,prior?:HibiscusDecisions){
 const describe=(t:BankTransaction)=>`<p>${esc(t.bookingDate)} · Wertstellung ${esc(t.valueDate)} · ${esc(t.amount.replace('.',','))} EUR<br>
 ${esc(t.counterparty)} · ${esc(t.purpose)}<br><small>${esc(t.id)}</small></p>`;
 return `<p>Am Buchungstag liegt bereits eine gleich hohe Buchung vor. Wählen Sie aus, ob der Hibiscus-Umsatz bereits erfasst ist.</p>
 <h2>Von Hibiscus</h2>${describe(error.incoming)}
 <form method="post">${['csrf','revision','mutationId','entry','from','through'].map(k=>hidden(k,form.get(k)??'')).join('')}
 ${hidden('digest',error.digest)}${hidden('decisions',JSON.stringify(prior?.decisions??[]))}
 <fieldset><legend>Zuordnung prüfen</legend>
 ${error.candidates.map(t=>`<label><input type="radio" name="answer" required value="${esc(t.id)}">Vorhandene Buchung behalten</label>${describe(t)}`).join('')}
 <label><input type="radio" name="answer" required value="new">Separaten Umsatz zusätzlich erfassen</label></fieldset>
 <p>Der Abruf wird erst nach dem letzten Vergleich gespeichert. Bei geänderten Daten beginnt der Abgleich erneut.</p>
 <button>Auswahl übernehmen und weiter prüfen</button></form>`;
}
