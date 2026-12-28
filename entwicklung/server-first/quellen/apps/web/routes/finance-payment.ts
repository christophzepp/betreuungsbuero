import {randomUUID} from 'node:crypto';
import type {LoaderFunctionArgs,ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,verifyWrite,readBody,publicFailure} from '@betreuungsbuero/http-context';
import {paymentFields,type PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {debtIntervals} from '@betreuungsbuero/contracts/finance-fields';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {Fault} from '@betreuungsbuero/contracts';
import type {DebtDraft,DebtOptions} from '@betreuungsbuero/application/finance';
import {esc,hidden,financeHtml} from '../finance-html.ts';
const labels={date:'Ausführungsdatum',name:'Empfängername',iban:'Empfänger-IBAN',bic:'Empfänger-BIC',amount:'Betrag in EUR',purpose:'Verwendungszweck',debtorName:'Auftraggebername',debtorIban:'Auftraggeber-IBAN',debtorBic:'Auftraggeber-BIC'};
function form(csrf:string,draft:Partial<PaymentDraft>,entry:string,options?:DebtOptions,interval=''){
 const inputs=Object.entries(labels).map(([k,label])=>`<label>${label}<input name="${k}" value="${esc(draft[k as keyof PaymentDraft])}"${k==='date'?' type="date"':''}></label>`);
 const debt=options?.debt;
 const banking=options?.accounts.length?`<fieldset><legend>Im Banking vorbereiten</legend>${hidden('revision',options.revision)}
 <label>Auftraggeberkonto<select name="account"><option value="">Bitte ein Fallkonto auswählen</option>${options.accounts.map(a=>`<option value="${esc(a.entry)}">${esc(a.label)} · ${esc(a.iban)} · ${a.direct?'FinTS':'Hibiscus'}</option>`).join('')}</select></label>
 <div class="parts"><label>Wiederholung<select name="interval"><option value="">Einmalige Zahlung</option>${debtIntervals.map(v=>`<option${interval===v?' selected':''}>${esc(v)}</option>`).join('')}</select></label>
 <label>Ende der Serie${debt?' (optional)':''}<input name="through" type="date"></label></div>
 <p>${debt?'Die Serie endet spätestens mit der Restschuld. Die letzte Rate wird bei Bedarf gekürzt. ':''}Jeder Termin erfordert eine eigene Freigabe. Höchstens 100 Entwürfe pro Serie.</p>
 <button name="format" value="preview">Bankentwurf prüfen</button></fieldset>`:'';
 return `<div class="fints">${debt?`<p>${esc(debt.creditor)} · Restschuld ${debt.rest===null?'ungeklärt':esc(debt.rest)+' EUR'}</p>
 ${debt.standing?'<p role="alert">Ein Dauerauftrag ist vermerkt. Prüfen Sie vor einer weiteren Zahlung den Bankbestand.</p>':''}`:''}
 <form method="post">${hidden('csrf',csrf)}${hidden('entry',entry)}${hidden('id',draft.id??randomUUID())}
 ${inputs.slice(0,7).join('')}${banking}
 <fieldset><legend>GiroCode und SEPA-Datei</legend><p>Für den XML-Export die Auftraggeberdaten ergänzen. Das Bankprogramm muss pain.001.001.03 unterstützen. Der Export enthält nur die einzelne Zahlung und verändert keine Restschuld.</p>
 ${inputs.slice(7).join('')}<button name="format" value="qr">GiroCode anzeigen</button> <button name="format" value="xml">SEPA-Datei herunterladen</button></fieldset></form></div>`;
}
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>k!=='entry'||q.getAll(k).length!==1))throw financeInvalid();
 const api=financeContext(ctx),page=await api.read(ctx.actor,params.caseId!,'debts','',q.get('entry')??''),v=page.record?.values??{},entry=page.record?.entry??'';
 let options:DebtOptions|undefined;
 if(page.canWrite)try{
  options=await api.paymentOptions(ctx.actor,page.caseId,entry);
  if(options.revision!==page.revision)throw financeInvalid('Bitte den aktuellen Stand erneut öffnen.');
  options.accounts=options.accounts.filter(a=>!a.direct||ctx.fints);
 }catch(e){if(!(e instanceof Fault&&e.status===403))throw e;}
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
 const date=typeof v.ratenbeginn==='string'&&v.ratenbeginn>today?v.ratenbeginn:today;
 const purpose=[v.verwendungszweck,v.aktenzeichen?'Az. '+v.aktenzeichen:''].filter(Boolean).join(' · ');
 return financeHtml(ctx,'Überweisung vorbereiten',form(ctx.csrf,{name:String(v['bankverbindung.kontoinhaber']||v.glaeubiger||''),
  iban:String(v['bankverbindung.iban']||''),bic:String(v['bankverbindung.bic']||''),amount:String(v.ratenhoehe||options?.debt?.rest||''),date,
  purpose:purpose||(v.glaeubiger?'Rate '+v.glaeubiger:'')},entry,options,v.status==='ratenzahlung'?String(v.ratenintervall||''):''));
 }catch(error){const f=publicFailure(error,ctx);return financeHtml(ctx,'Überweisung vorbereiten',`<p role="alert">${esc(f.body.message)}</p>`,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);let draft:Partial<PaymentDraft>={},entry='';try{
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw new Fault(415,'CONTENT_TYPE','Formular erforderlich.');
 const f=new URLSearchParams(await readBody(request,16000));
 if([...f.keys()].some(k=>!['csrf','entry','format','account','revision','interval','through','confirm',...paymentFields].includes(k)||f.getAll(k).length!==1))throw financeInvalid();
 verifyWrite(request,ctx,f.get('csrf'));
 const field=(k:string)=>f.get(k)??'',api=financeContext(ctx),caseId=params.caseId!,format=field('format');
 draft=Object.fromEntries(paymentFields.map(k=>[k,field(k)]));entry=field('entry');
 if(['preview','stage'].includes(format)){
  const c:DebtDraft={caseId,mutationId:field('id'),expectedRevision:formRevision(field('revision'))??0,debt:entry,account:field('account'),
   date:field('date'),interval:field('interval'),through:field('through'),name:field('name'),iban:field('iban'),bic:field('bic'),
   amount:field('amount').trim().replace(',','.').replace(/^(\d+)$/,'$1.00').replace(/\.(\d)$/,'.$10'),purpose:field('purpose'),debtorName:field('debtorName')};
  if(format==='stage'){
   if(field('confirm')!=='yes')throw financeInvalid('Bitte die Zahlungstermine prüfen.');
   const saved=await api.stageDebtDraft(ctx.actor,c);
   return financeHtml(ctx,'Zahlungsaufträge',`<p role="status">${saved.count} Entwurf/Entwürfe gespeichert. Bisher wurde keine Zahlung ausgelöst. Die Restschuld bleibt unverändert.</p>
    <a href="/faelle/${caseId}/zahlungsauftraege">Einzelne Zahlungsaufträge prüfen und freigeben</a>`);
  }
  const {plan,options}=await api.previewDebtDraft(ctx.actor,c),p=plan[0];
  return financeHtml(ctx,'Bankentwurf prüfen',`<div class="fints"><p>Von ${esc(p.debtorName)} · ${esc(p.debtorIban)}</p><p>An ${esc(p.name)} · ${esc(p.iban)} ${esc(p.bic)}</p>
   <p>${esc(p.purpose)}</p>${options.debt?`<p>Forderung von ${esc(options.debt.creditor)} · Restschuld ${esc(options.debt.rest)} EUR</p>`:''}
   ${options.debt?.standing?'<p role="alert">Bestehenden Dauerauftrag prüfen, um Doppelzahlungen zu vermeiden.</p>':''}
   <ol>${plan.map(i=>`<li>${esc(i.date)} · ${esc(i.amount)} EUR</li>`).join('')}</ol>
   <form method="post">${[...f].filter(([k])=>!['format','confirm'].includes(k)).map(([k,v])=>hidden(k,v)).join('')}
   <label><input type="checkbox" required name="confirm" value="yes"> Konten, Beträge und Termine geprüft</label>
   <button name="format" value="stage">Als Entwurf speichern</button></form>
   <p>Die Bank erhält erst nach der gesonderten Freigabe und dem Versand einen Auftrag.</p></div>`);
 }
 const result=await api.paymentFile(ctx.actor,caseId,draft,format);
 if(format==='xml')return new Response(result,{headers:{'Content-Type':'application/xml; charset=utf-8','Content-Disposition':'attachment; filename="ueberweisung.xml"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 return financeHtml(ctx,'GiroCode prüfen',`<p>${esc(draft.name)} · ${esc(draft.iban)} · ${esc(draft.bic)} · ${esc(draft.amount)} EUR</p><p>${esc(draft.purpose)}</p>${result}${form(ctx.csrf,draft,entry)}
 ${entry?`<p><a href="/faelle/${caseId}/finanzen/payments?parent=${encodeURIComponent(entry)}">Bereits ausgeführte Zahlung gesondert erfassen</a></p>`:''}`);
 }catch(error){const f=publicFailure(error,ctx);return financeHtml(ctx,'Überweisung prüfen',`<p role="alert">${esc(f.body.message)}</p>
 <a href="/faelle/${esc(params.caseId)}/ueberweisung?entry=${encodeURIComponent(entry)}">Überweisung erneut vorbereiten</a>${form(ctx.csrf,draft,entry)}`,f.status);}}
