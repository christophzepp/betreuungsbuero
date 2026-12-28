import {randomUUID} from 'node:crypto';
import type {BankAssignment} from '@betreuungsbuero/contracts/finance-bank';
import {esc,hidden} from './finance-html.ts';
export function assignmentForm(caseId:string,revision:number,csrf:string,items?:BankAssignment[]){
 const fields=(mutation:string)=>hidden('csrf',csrf)+hidden('revision',revision)+hidden('mutationId',mutation);
 const labels={matched:'Eindeutiger IBAN-Treffer',missing:'Kein passendes Anbieterkonto',ambiguous:'Mehrdeutige oder bereits anderweitige Zuordnung',bound:'Bereits zugeordnet',invalid:'IBAN unvollständig oder ungültig'};
 return `<p>Konten werden anhand der IBAN verglichen. Prüfen und bestätigen Sie jeden eindeutigen Treffer. Mehrdeutige Treffer werden nicht automatisch verbunden.</p><form method="post">${fields(randomUUID())}<button name="action" value="preview">Anbieterkonten vergleichen</button></form>${items?`<ul>${items.map(i=>`<li><strong>${esc(i.label)}</strong> · ${esc(i.iban)}<p>${labels[i.status]}</p>${i.balance!==null?`<p>Anbietersaldo: ${esc(i.balance)} EUR · ${esc(i.balanceDay??'Stichtag unbekannt')}</p>`:''}${i.status==='matched'?`<form method="post">${fields(randomUUID())}${hidden('entry',i.entry)}${hidden('providerAccountKey',i.providerAccountKey)}<label>Begründung<input aria-label="Begründung der Zuordnung" name="reason" value="Kontozuordnung anhand der IBAN geprüft" required></label><button name="action" value="confirm">${esc(i.label)} verbinden</button></form>`:''}</li>`).join('')}</ul>`:''}<p><a href="/faelle/${caseId}/finanzen/accounts">Zurück zu den Bankkonten</a></p>`;
}
