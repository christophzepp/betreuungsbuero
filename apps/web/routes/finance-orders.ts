import {orderDates} from '@betreuungsbuero/contracts/finance-orders';
import {multipleDetails,multipleFields,multiplePayments} from '../finance-orders-batch.ts';
import {bankExport,exportLinks} from '../bank-export.ts';
import {debtIntervals} from '@betreuungsbuero/contracts/finance-fields';
import {randomUUID} from 'node:crypto';
import {redirect,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,verifyWrite,readBody,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {formRevision} from '@betreuungsbuero/contracts/values';
import type {PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {esc,hidden,financeHtml} from '../finance-html.ts';
const states={draft:'Entwurf',approved:'Freigegeben',unknown:'Bankwirkung ungeklärt – bei der Bank prüfen',submitted:'Beim Anbieter angelegt – Ausführung/TAN bei der Bank prüfen',cancelled:'Vor Versand storniert',settled:'Bankprüfung dokumentiert'};
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const s=financeContext(ctx),q=new URL(request.url).searchParams;if([...q.keys()].some(k=>!['after','accounts','export'].includes(k)||q.getAll(k).length!==1))throw financeInvalid();
 const page=await s.read(ctx.actor,params.caseId!,'accounts','','',q.get('accounts')??'0'),orders=await s.orders(ctx.actor,params.caseId!,q.get('after')??'');
 if(q.has('export'))return await bankExport(ctx,q.get('export')!,'Zahlungsaufträge',{orders},params.caseId!,page.revision);
 const form=(id:string)=>hidden('csrf',ctx.csrf)+hidden('mutationId',randomUUID())+hidden('revision',page.revision)+hidden('id',id);
 let body=`<p>Revision ${page.revision}. Entwurf, Freigabe und Bankversand sind getrennte Schritte. Bei unklarer Bankwirkung bleibt der Auftrag gegen erneuten Versand gesperrt. Für verbundene FinTS-Konten erfolgt die Freigabe mit dem TAN-Verfahren Ihrer Bank. Eine Wiederholung hier erzeugt einzelne Entwürfe. Bank-Daueraufträge verwalten Sie direkt im Onlinebanking des Kontos.</p>`;
 if(page.canWrite)body+=`<details><summary>Einzel- oder Sammelauftrag vorbereiten</summary><form method="post">${form(randomUUID())}${hidden('action','create')}<label>Auftraggeberkonto<select name="account" aria-label="Auftraggeberkonto" required>${page.items.map(a=>`<option value="${esc(a.entry.split('@')[0])}">${esc(a.label)}</option>`).join('')}</select></label>${page.next?`<p><a href="?accounts=${encodeURIComponent(page.next)}">Weitere Konten auswählen</a></p>`:''}<label>Auftraggebername<input name="debtorName" required maxlength="70"></label><label>Ausführungsdatum<input name="date" type="date" required></label><label>Wiederholung<select name="interval" aria-label="Wiederholung"><option value="">Einmalig</option>${debtIntervals.map(v=>`<option>${v}</option>`).join('')}</select></label><label>Serienende (bei Wiederholung)<input name="through" type="date"></label>${multipleFields()}<button>Auftrag als Entwurf speichern</button></form></details>`;
 if(orders.length)body+=exportLinks(q);
 body+=orders.map(o=>`<article><h2>${esc(states[o.state])}</h2>${o.batch?multipleDetails(o.payments,true):`<ul>${o.payments.map(p=>`<li>${esc(p.date)} · ${esc(p.name)} · ${esc(p.iban)} · ${esc(p.amount)} EUR · ${esc(p.purpose)}</li>`).join('')}</ul>`}${o.booking?`<p><strong>${o.booking.exact?'Buchung mit passender Ende-zu-Ende-Referenz':'Möglicher Treffer anhand Betrag, Datum und IBAN'}</strong> · <a href="/faelle/${page.caseId}/finanzen/bank?entry=${encodeURIComponent(o.account)}&amp;from=${o.booking.date}&amp;through=${o.booking.date}">Umsatz vom ${esc(o.booking.date)} prüfen</a> · ${esc(o.booking.id)}</p>`:''}<p>${esc(o.note)} ${o.providerId?'Anbieterbestätigung: '+esc(o.providerId):''}</p>${page.canWrite&&!['cancelled','settled'].includes(o.state)?`<form method="post">${form(o.id)}${o.state==='draft'?`<button name="action" value="approve">${o.batch?'Alle '+o.payments.length+' Zahlungen gemeinsam freigeben':'Geprüften Auftrag freigeben'}</button>`:''}${o.state==='approved'?o.direct?o.payments.length===1||o.batch?`<p><a href="/faelle/${page.caseId}/onlinebanking?entry=${encodeURIComponent(o.account)}&amp;order=${o.id}">${o.batch?'Sammelauftrag':'Überweisung'} über FinTS prüfen</a></p>`:'<p>Für diesen älteren Sammelauftrag fehlt eine FinTS-Freigabe. Bitte prüfen Sie zuerst den Bankstatus und stornieren Sie ihn vor einer Neuerfassung.</p>':'<button name="action" value="submit">Freigegebenen Auftrag an Bankanbieter senden</button>':''}<label>${['unknown','submitted'].includes(o.state)?'Ergebnis der Prüfung bei der Bank (mit Nachweis)':'Stornogrund'}<textarea name="note"></textarea></label><button name="action" value="${['unknown','submitted'].includes(o.state)?'resolve':'cancel'}">${['unknown','submitted'].includes(o.state)?'Bankprüfung dokumentieren':'Vor Versand stornieren'}</button></form>`:''}</article>`).join('');
 if(orders.length===25)body+=`<a href="?after=${orders.at(-1)!.id}">Weitere Aufträge</a>`;
 return financeHtml(ctx,'Zahlungsaufträge',body+`<p><a href="/faelle/${params.caseId}/zahlungsauftraege/altbestand">Historische Zahlungsaufträge</a> · <a href="/faelle/${params.caseId}/finanzen/accounts">Bankkonten</a></p>`);
 }catch(error){const f=publicFailure(error,ctx);return financeHtml(ctx,'Zahlungsaufträge',`<p role="alert">${esc(f.body.message)}</p>`,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);let form:URLSearchParams|undefined;try{
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw financeInvalid();
 form=new URLSearchParams(await readBody(request,100000));if([...form.keys()].some(k=>!['csrf','mutationId','revision','id','action','account','debtorName','date','lines','note','interval','through','reviewed','mode'].includes(k)||form!.getAll(k).length!==1))throw financeInvalid();verifyWrite(request,ctx,form.get('csrf'));
 const s=financeContext(ctx),caseId=params.caseId!,expectedRevision=formRevision(form.get('revision')??''),id=form.get('id')??'',action=form.get('action')??'',account=form.get('account')??'';if(expectedRevision===null)throw financeInvalid();let payments:PaymentDraft[]=[];
 let batch=false;
 if(action!=='create'&&form.has('mode'))throw financeInvalid();
 if(action==='create'){
  const page=await s.read(ctx.actor,caseId,'accounts','',account),v=page.record?.values;
  const parsed=multiplePayments(form,String(v?.iban??''),String(v?.bic??''));
  payments=parsed.payments;
  batch=parsed.batch;
  if(batch&&v?.fintsIban!==payments[0].debtorIban)throw financeInvalid('Bitte zuerst das gewählte Konto mit FinTS verbinden.');
  const interval=form.get('interval')??'',through=form.get('through')??'';
  if((interval||through||payments.length>1)&&form.get('reviewed')!=='yes'){
   const drafts=payments;
   const days=interval||through?orderDates(drafts[0].date,{interval,through}):[drafts[0].date];
   const direct=!!v?.fintsIban||String(v?.providerKey??'').startsWith('fints:');
   if(direct&&days.length*drafts.length>100)throw financeInvalid('Höchstens 100 einzelne Überweisungen pro Vorgang.');
   return financeHtml(ctx,'Zahlungen und Termine prüfen',`${multipleDetails(drafts,batch)}
    <p>Alle aufgeführten Zahlungen werden für jeden dieser Termine vorbereitet.</p>
    <ol>${days.map(day=>`<li>${esc(day.split('-').reverse().join('.'))}</li>`).join('')}</ol>
    <form method="post">${Array.from(form).filter(([k])=>k!=='reviewed').map(([k,v])=>hidden(k,v)).join('')}
    <button name="reviewed" value="yes">${batch?'Einen Sammelentwurf':direct?days.length*drafts.length+' Einzelentwürfe':days.length+' Auftragsentwürfe'} speichern</button>
    </form><p>Jeder Entwurf erfordert eine gesonderte Freigabe.</p>`);
  }
 }
 await s.order(ctx.actor,{caseId,mutationId:form.get('mutationId')??'',expectedRevision,id,action,account,payments,...(batch?{batch:true}:{}),note:form.get('note')??'',...(form.get('interval')||form.get('through')?{recurrence:{interval:form.get('interval')??'',through:form.get('through')??''}}:{})});return redirect(`/faelle/${caseId}/zahlungsauftraege`);
 }catch(error){const f=publicFailure(error,ctx);return financeHtml(ctx,'Zahlungsauftrag prüfen',`<p role="alert">${esc(f.body.message)}</p>${form?`<p>Ihre ungespeicherten Angaben:</p><pre>${esc(form.get('lines')??'')}</pre><p>${esc(form.get('note'))}</p>`:''}`,f.status);}}
