import {randomUUID} from 'node:crypto';
import type {ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,verifyWrite,readBody,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {formRevision,uuidPattern} from '@betreuungsbuero/contracts/values';
import {esc,hidden,financeHtml} from '../finance-html.ts';

export async function action({request,params,context}:ActionFunctionArgs){
 const ctx=appContext(context),caseId=params.caseId!;
 try{
  if(request.method!=='POST'||!uuidPattern.test(caseId)||new URL(request.url).search||
    request.headers.get('content-type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')throw financeInvalid();
  const form=new URLSearchParams(await readBody(request,16000)),field=(k:string)=>form.get(k)??'';
  verifyWrite(request,ctx,field('csrf'));
  const api=financeContext(ctx),action=field('action'),account=field('entry'),sourceId=field('sourceId'),expectedRevision=formRevision(field('revision'));
  const fields=['csrf','action','entry','sourceId','revision',...(action==='preview'?[]:['debt','reason','mutationId','confirm',action==='assign'?'amount':'paymentId'])];
  if(!expectedRevision||[...form.keys()].some(k=>!fields.includes(k)||form.getAll(k).length!==1))throw financeInvalid();
  const back=`<a href="/faelle/${caseId}/finanzen/bank?entry=${encodeURIComponent(account)}">Kontobuchungen</a>`;
  if(action==='preview'){
   const v=await api.bookingAllocation(ctx.actor,caseId,account,sourceId),b=v.booking;
   if(v.revision!==expectedRevision)throw financeInvalid('Bitte die Buchung neu öffnen.');
   const begin=(act:string)=>`<form method="post">${hidden('csrf',ctx.csrf)}${hidden('entry',account)}${hidden('sourceId',sourceId)}${hidden('revision',v.revision)}${hidden('mutationId',randomUUID())}${hidden('action',act)}`;
   const end=(verb:string)=>`<label>Begründung<input required name="reason" maxlength="2000"></label>
    <label class="check"><input type="checkbox" required value="yes" name="confirm"> Betrag und Forderung geprüft</label><button>${verb}</button></form>`;
   return financeHtml(ctx,'Bankumsatz zuordnen',`<div class="fints"><p>${esc(b.bookingDate)} · ${esc(b.counterparty)} · ${esc(b.amount)} EUR</p>
   <p>${esc(b.purpose)}</p><p>Verfügbarer Betrag für die Zuordnung · ${esc(v.available)} EUR</p>
   <p>Nur tatsächlich gebuchte Zahlungen zuordnen. Vergleichen Sie die Belastung mit vorhandenen Schuldenzahlungen. Eine Zuordnung löst keine weitere Überweisung aus.</p>
   ${v.links.map(l=>`<article><h2>${esc(l.label)} · ${esc(l.amount)} EUR</h2><details><summary>Zuordnung aufheben</summary>
   ${begin('reverse')}${hidden('debt',l.debt)}${hidden('paymentId',l.paymentId)}<p>Die Restschuld wird neu berechnet. Die Bankbuchung bleibt erhalten.</p>${end('Zuordnung aufheben')}</details></article>`).join('')}
   ${v.available!=='0.00'&&v.debts.length?`${begin('assign')}<label>Offene Forderung<select required name="debt"><option value="">Bitte auswählen</option>
   ${v.debts.map(d=>`<option value="${esc(d.entry)}">${esc(d.label)} · offen ${esc(d.rest)} EUR</option>`).join('')}</select></label>
   <label>Betrag oder Teilbetrag in EUR<input name="amount" inputmode="decimal" value="${esc(v.available)}" required></label>
   ${end('Schuldenzahlung zuordnen')}`:'<p>Keine weitere Zuordnung möglich.</p>'}${back}</div>`);
  }
  if(!['assign','reverse'].includes(action)||field('confirm')!=='yes')throw financeInvalid('Bitte die Zuordnung prüfen und bestätigen.');
  const amount=field('amount').trim().replace(',','.').replace(/^(\d+)$/,'$1.00').replace(/\.(\d)$/,'.$10');
  const result=await api.assignBooking(ctx.actor,{caseId,expectedRevision,action:action==='assign'?'assign':'reverse',sourceId,account,amount,
   mutationId:field('mutationId'),debt:field('debt'),reason:field('reason'),paymentId:field('paymentId')});
  return financeHtml(ctx,'Schuldenzahlung',`<p role="status">Zuordnung ${action==='assign'?'gespeichert':'aufgehoben'}. Restschuld ${esc(result.remaining)} EUR.</p>
   ${result.warning?'<p role="alert">Restschuld beglichen. Bitte den Dauerauftrag bei der Bank prüfen und nötigenfalls beenden.</p>':''}
   <p>${back} · <a href="/faelle/${caseId}/finanzen/debts?entry=${encodeURIComponent(field('debt'))}">Forderung öffnen</a> · <a href="/faelle/${caseId}/finanzen/accounts">Bankkonten</a></p>`);
 }catch(error){
  const f=publicFailure(error,ctx);
  return financeHtml(ctx,'Bankumsatz prüfen',`<p role="alert">${esc(f.body.message)}</p><a href="/faelle/${esc(caseId)}/finanzen/accounts">Bankkonten</a>`,f.status);
 }
}
