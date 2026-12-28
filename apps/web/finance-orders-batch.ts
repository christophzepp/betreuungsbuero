import {createHash} from 'node:crypto';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {checkBatch,paymentTotal} from '@betreuungsbuero/contracts/finance-orders';
import {paymentDraft,type PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {esc,hidden} from './finance-html.ts';

export function multipleFields(){
 return `<label>Zahlungen<textarea name="lines" aria-label="Zahlungen" rows="5" required placeholder="Empfänger;IBAN;BIC;Betrag;Verwendungszweck"></textarea></label>
 <small>Pro Zeile eine Zahlung. Trennen Sie Empfänger, IBAN, BIC, EUR-Betrag und Verwendungszweck mit Semikolon. Ohne BIC bleiben zwei Semikola nebeneinander.</small>
 <label>Versand über FinTS<select name="mode">
 <option value="single">Einzeln prüfen und freigeben</option>
 <option value="batch">Als einen SEPA-Sammelauftrag freigeben</option>
 </select></label>
 <p>Bis zu 100 Einzelentwürfe oder 2 bis 50 Zahlungen als Sammelauftrag für heute ohne Wiederholung.
 Sammelaufträge setzen die Unterstützung Ihrer Bank voraus. Ein Wechsel zu Einzelaufträgen erfolgt nur durch Sie.</p>`;
}

export function multiplePayments(form:URLSearchParams,iban:string,bic=''){
 const id=form.get('id')??'',date=form.get('date')??'',debtorName=form.get('debtorName')?.trim()??'';
 const lines=(form.get('lines')??'').trim().split(/\r?\n/),mode=form.get('mode')??'single',batch=mode==='batch';
 if(!uuidPattern.test(id)||!['single','batch'].includes(mode)||lines.length>100)throw financeInvalid();
 const payments=lines.map((line,i)=>{
  const columns=line.split(';').map(v=>v.trim());
  if(columns.length!==5)throw financeInvalid('Zeile '+(i+1)+' benötigt fünf Angaben, getrennt durch Semikolon.');
  const [name,recipient,recipientBic,value,purpose]=columns;
  const amount=value.replace(',','.').replace(/^(\d+)$/,'$1.00').replace(/\.(\d)$/,'.$10');
  // Keep the original deterministic line IDs, including on repeated previews.
  const hash=createHash('sha256').update(id+':'+i).digest('hex');
  const pid=hash.slice(0,8)+'-'+hash.slice(8,12)+'-4'+hash.slice(13,16)+'-8'+hash.slice(17,20)+'-'+hash.slice(20,32);
  return paymentDraft({id:pid,date,name,iban:recipient,bic:recipientBic,amount,purpose,debtorName,debtorIban:iban,debtorBic:bic},true);
 });
 if(batch){
  if(form.get('interval')||form.get('through'))throw financeInvalid('Sammelaufträge sind nur ohne Wiederholung möglich.');
  checkBatch(id,payments);
 }
 return {payments,batch};
}

export function multipleDetails(items:PaymentDraft[],batch:boolean){
 const p=items[0];
 return `<p><strong>${batch?'SEPA-Sammelauftrag · ':''}${items.length} Zahlungen · Gesamtbetrag ${paymentTotal(items)}</strong></p>
 <p>Von ${esc(p.debtorName)} · ${esc(p.debtorIban)} · ${esc(p.date.split('-').reverse().join('.'))}</p>
 <ol>${items.map(item=>`<li><strong>${esc(item.name)} · ${esc(item.amount.replace('.',','))} EUR</strong>
 <br>${esc(item.iban)} ${esc(item.bic)} · ${esc(item.purpose||'Ohne Verwendungszweck')}</li>`).join('')}</ol>`;
}

export function multipleReview(form:URLSearchParams,items:PaymentDraft[],batch:boolean,csrf:string,entry:string){
 return `<h2>Zahlungen prüfen</h2>${multipleDetails(items,batch)}
 <form method="post" action="/buero-bank">${hidden('csrf',csrf)}${hidden('entry',entry)}
 ${Array.from(form).filter(([k])=>k!=='reviewed').map(([k,v])=>hidden(k,v)).join('')}
 <button name="reviewed" value="yes">${batch?'Einen Sammelentwurf':items.length+' Einzelentwürfe'} speichern</button></form>
 <p>Freigabe und Versand erfolgen anschließend in den Zahlungsaufträgen.</p>
 <a href="/buero-bank?entry=${encodeURIComponent(entry)}&amp;tab=draft">Abbrechen</a>`;
}
