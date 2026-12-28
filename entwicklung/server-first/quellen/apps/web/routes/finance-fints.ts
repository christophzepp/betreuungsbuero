import {invoiceDraft} from '../bank-invoice.ts';
const invoice=(id:string)=>'/faelle/'+id+'/onlinebanking?invoice=1';
import {redirect,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure,verifyWrite,readBody,type AppContext} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid,financeTarget} from '@betreuungsbuero/contracts/finance';
import {formRevision,uuidPattern} from '@betreuungsbuero/contracts/values';
import {paymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import type {FintsScope} from '@betreuungsbuero/application/fints-ports';
import {financeHtml,esc} from '../finance-html.ts';
import {bankingUrl,challenge,completed,draftReview,overview,requestedWindow,seriesReview} from '../finance-fints-html.ts';

function service(ctx:AppContext){
 if(!ctx.actor||!ctx.csrf)throw new Fault(401,'AUTH_REQUIRED','Bitte erneut anmelden.');
 if(!ctx.fints)throw new Fault(503,'FINANCE_UNAVAILABLE','Das direkte Onlinebanking ist hier noch nicht eingerichtet.');
 return ctx.fints;
}
function scope(ctx:AppContext,caseId:string,entry:string):FintsScope{
 if(!uuidPattern.test(caseId)||!financeTarget(entry))throw financeInvalid('Bitte ein Bankkonto aus der Fallakte auswählen.');
 return {actor:ctx.actor,session:ctx.csrf,caseId,entry};
}
function html(ctx:AppContext,s:FintsScope,body:string,image=false){
 const response=financeHtml(ctx,'Onlinebanking',`<div class="fints">${body}<p><a href="/faelle/${s.caseId}/finanzen/accounts">Zurück zu den Bankkonten</a></p></div>`);
 // Only a bank-provided TAN image is allowed. No remote URLs or scripts.
 if(image)response.headers.set('Content-Security-Policy',response.headers.get('Content-Security-Policy')+'; img-src data:');
 return response;
}
function failure(ctx:AppContext,error:unknown,s?:FintsScope){
 const f=publicFailure(error,ctx);
 const message=f.body.code==='RESULT_UNCONFIRMED'?'Der Vorgang ist nicht bestätigt. Prüfen Sie vor einem erneuten Versuch den Auftragsstand bei der Bank.':f.body.message;
 // Never echo submitted form values, browser history parameters or adapter errors.
 return financeHtml(ctx,'Onlinebanking',`<p role="alert">${esc(message)}</p>${s?`<p><a href="${bankingUrl(s)}">Zum Onlinebanking</a> · <a href="/faelle/${s.caseId}/zahlungsauftraege">Zahlungsaufträge prüfen</a></p>`:'<a href="/start">Zur Startseite</a>'}`,f.status);
}
export async function loader({request,params,context}:LoaderFunctionArgs){
 const ctx=appContext(context);
 try{
  const q=new URL(request.url).searchParams;
  if([...q.keys()].some(k=>!['entry','order','tab','from','through'].includes(k)||q.getAll(k).length!==1))throw financeInvalid();
  const tab=q.get('tab')??'sync',order=q.get('order')??undefined;
  if(!['sync','draft','standing'].includes(tab)||order!==undefined&&(!uuidPattern.test(order)||q.has('tab')))throw financeInvalid();
  const s=scope(ctx,params.caseId!,q.get('entry')??''),view=await service(ctx).view(s,order);
  if(order&&!view.transfer&&!view.batch)throw financeInvalid('Der Auftrag ist nicht für den Versand freigegeben.');
  return html(ctx,s,overview(s,view,tab,order,{action:invoice(s.caseId)},requestedWindow(q)));
 }catch(e){return failure(ctx,e);}
}

const login=['revision','userId','customerId','pin'];
const payment=['name','iban','bic','amount','purpose','debtorName'];
const standing=[...login,...payment,'unit','interval','day','first','last'];
const allowed:Record<string,string[]>={
 connect:login,sync:[...login,'from','through'],list:login,transfer:[...login,'orderId'],
 create:standing,edit:[...standing,'listToken','originalId'],delete:[...login,'listToken','originalId'],
 draft:['revision','mutationId','id','date','interval','through','reviewed',...payment],approve:['revision','mutationId','id'],
 resolve:['revision','id','note'],answer:['token','answer'],cancel:['token']
};

async function draftOrApprove(ctx:AppContext,s:FintsScope,fields:Record<string,string>){
 const view=await service(ctx).view(s);
 if(!view.bound||!view.canPay)throw new Fault(403,'WRITE_FORBIDDEN','Für dieses Konto ist keine Zahlung erlaubt.');
 const revision=formRevision(fields.revision);
 if(revision!==view.revision)throw new Fault(412,'REVISION_CONFLICT','Die Fallakte wurde geändert. Prüfen Sie die Kontodaten erneut.');
 const cmd={caseId:s.caseId,id:fields.id,mutationId:fields.mutationId,expectedRevision:revision,note:''};
 const finance=financeContext(ctx);
 if(fields.action==='approve'){
  const current=await finance.reviewOrder(ctx.actor,s.caseId,cmd.id);
  if(!current.direct||current.state!=='draft'||current.account!==s.entry||current.revision!==revision||
    current.payments.length!==1||current.payments[0].debtorIban!==view.iban)
   throw new Fault(409,'FINANCE_CONFLICT','Bitte den Entwurf und das ausgewählte Auftraggeberkonto erneut prüfen.');
  const approved=await finance.order(ctx.actor,{...cmd,action:'approve',account:'',payments:[]});
  return redirect(bankingUrl(s)+'&order='+encodeURIComponent(approved.orderId),303);
 }
 const draft=paymentDraft({
  id:fields.id,date:fields.date,name:fields.name?.trim(),iban:fields.iban,bic:fields.bic?.trim(),
  amount:fields.amount?.trim().replace(',','.').replace(/^(\d+)$/,'$1.00').replace(/\.(\d)$/,'.$10'),purpose:fields.purpose,debtorName:fields.debtorName?.trim(),debtorIban:view.iban,debtorBic:''
 },true);
 const recurrence=fields.interval||fields.through?{interval:fields.interval,through:fields.through}:undefined;
 if(recurrence&&fields.reviewed!=='yes')return html(ctx,s,seriesReview(s,draft,recurrence,fields));
 const saved=await finance.order(ctx.actor,{...cmd,action:'create',account:s.entry,payments:[draft],...(recurrence?{recurrence}:{})});
 return html(ctx,s,draftReview(s,draft,saved.orderId,saved.revision,recurrence));
}

export async function action({request,params,context}:ActionFunctionArgs){
 const ctx=appContext(context);
 let s:FintsScope|undefined;
 try{
  if(request.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','POST erforderlich.');
  if(new URL(request.url).search==='?invoice=1'){
   const source=await invoiceDraft(ctx,request,params.caseId);
   s=scope(ctx,params.caseId!,source.entry);
   const v=await service(ctx).view(s);
   if(!v.canPay||!v.bound||v.revision!==source.revision)throw financeInvalid('Auftraggeberkonto und Zahlungsrecht erneut prüfen.');
   return html(ctx,s,overview(s,v,'draft',undefined,{action:invoice(s.caseId),values:source.values}));
  }
  if(new URL(request.url).search||request.headers.get('content-type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')throw financeInvalid();
  const form=new URLSearchParams(await readBody(request,24000));
  verifyWrite(request,ctx,form.get('csrf'));
  const action=form.get('action')??'';
  if(!Object.hasOwn(allowed,action)||[...form.keys()].some(k=>form.getAll(k).length!==1||!['action','csrf','entry',...allowed[action]].includes(k)))throw financeInvalid();
  s=scope(ctx,params.caseId!,form.get('entry')??'');
  form.delete('entry');form.delete('csrf');
  const fields=Object.fromEntries(form);
  if(action==='draft'||action==='approve')return await draftOrApprove(ctx,s,fields);
  const api=service(ctx),outcome=await api.perform(s,fields);
  if(outcome.type==='challenge')return html(ctx,s,challenge(s,outcome),!!outcome.prompt.image);
  return html(ctx,s,completed(s,outcome,outcome.orders?await api.view(s):undefined));
 }catch(e){return failure(ctx,e,s);}
}
