import {redirect,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,publicFailure,verifyWrite,readBody,type AppContext} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {formRevision,uuidPattern} from '@betreuungsbuero/contracts/values';
import {paymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {esc} from '../finance-html.ts';
import {multiplePayments,multipleReview} from '../finance-orders-batch.ts';
import {bankingUrl,challenge,completed,draftReview,overview,requestedWindow,seriesReview} from '../finance-fints-html.ts';
import {accountList,bankNav,bankPage,history,orders,type OfficeScope} from '../office-bank-html.ts';
import {bankExport} from '../bank-export.ts';
import {StatementReview} from '@betreuungsbuero/contracts/finance-statement';
import {compareStatement,statementForm,statementInput} from '../finance-upload.ts';
import {invoiceDraft} from '../bank-invoice.ts';

const invoice='/buero-bank?invoice=1';
function service(ctx:AppContext){
 if(!ctx.actor||!ctx.csrf)throw new Fault(401,'AUTH_REQUIRED','Bitte erneut anmelden.');
 if(!ctx.officeBank)throw new Fault(403,'WRITE_FORBIDDEN','Zugriff auf Bürobanking ist nicht freigegeben.');
 return ctx.officeBank;
}
function direct(ctx:AppContext){
 const live=service(ctx).direct;
 if(!live)throw new Fault(503,'FINANCE_UNAVAILABLE','Die Administration muss FinTS für diese Installation einrichten.');
 return live;
}
function scope(ctx:AppContext,entry:string):OfficeScope{
 const id=entry.slice(4);
 if(!entry.startsWith('ref:')||!uuidPattern.test(id))throw financeInvalid('Bitte ein Bürokonto auswählen.');
 return {actor:ctx.actor,session:ctx.csrf,entry,caseId:id,office:true};
}
function failure(ctx:AppContext,error:unknown,s?:OfficeScope){
 const f=publicFailure(error,ctx),message=f.body.code==='RESULT_UNCONFIRMED'?
  'Der Vorgang ist nicht bestätigt. Bitte prüfen Sie den Auftragsstand bei der Bank. Nicht erneut übermitteln.':f.body.message;
 return bankPage(`<p role="alert">${esc(message)}</p>${s?`<p><a href="${bankingUrl(s)}">Zum Bürokonto</a> · <a href="${bankingUrl(s)}&amp;tab=orders">Zahlungsaufträge prüfen</a></p>`:''}`,f.status);
}
export async function loader({request,context}:LoaderFunctionArgs){
 const ctx=appContext(context);
 let s:OfficeScope|undefined;
 try{
  const api=service(ctx),q=new URL(request.url).searchParams;
  if(!q.size)return bankPage(accountList(await api.accounts(ctx.actor),ctx.csrf,!!api.direct));
  const tab=q.get('tab')??'sync',order=q.get('order')??undefined,after=q.get('after')??'',format=q.get('export');
  const keys=['entry','tab',...(tab==='sync'?['from','through']:[]),...(!q.has('tab')?['order']:[]),...(['history','orders'].includes(tab)?['after','export']:[]),...(tab==='history'?['from','through','booking']:[])];
  if([...q.keys()].some(k=>!keys.includes(k)||q.getAll(k).length!==1)||!['sync','history','orders','draft','standing'].includes(tab)
    ||order!==undefined&&!uuidPattern.test(order)||format!==null&&format!=='pdf'&&format!=='csv')throw financeInvalid();
  s=scope(ctx,q.get('entry')??'');
  if(['history','orders'].includes(tab)){
   const page=await api.accounts(ctx.actor,s.caseId),a=page.accounts[0];
   const header=bankNav(s,a,page.canManage&&!!api.direct);
   if(tab==='orders'){
    const rows=await api.orders(ctx.actor,s.caseId,after);
    if(format)return await bankExport(ctx,format,'Büroaufträge · '+a.iban,{orders:rows},'office',a.revision);
    return bankPage(header+orders(s,a,page.canPay,!!api.direct,after,rows));
   }
   const window=q.has('from')||q.has('through')?{from:q.get('from')??'',through:q.get('through')??''}:undefined;
   const booking=q.get('booking')??undefined;
   const rows=await api.history(ctx.actor,s.caseId,window??{from:'0001-01-01',through:'9999-12-31'},after,booking);
   if(format)return await bankExport(ctx,format,'Büroumsätze · '+a.iban,{transactions:rows.items.map(r=>r.data)},'office',a.revision);
   return bankPage(header+history(s,a,page.canManage,window,after,rows,booking));
  }
  const view=await direct(ctx).view(s,order);
  return bankPage(overview(s,view,tab,order,{action:invoice},requestedWindow(q)));
 }catch(error){return failure(ctx,error,s);}
}

const local:Record<string,string[]>={
 discard:['revision'],add:['id','iban','holder','institution','category'],
 draft:['revision','mutationId','id','date','interval','through','reviewed','name','iban','bic','amount','purpose','debtorName'],
 multiple:['revision','mutationId','id','date','reviewed','lines','mode','debtorName'],
 approve:['revision','mutationId','id'],withdraw:['revision','mutationId','id','note'],record:['revision','mutationId','id','note'],
 publish:['revision','row']
};
export async function action({request,context}:ActionFunctionArgs){
 const ctx=appContext(context);
 let s:OfficeScope|undefined;
 try{
  const api=service(ctx),q=new URL(request.url).search;
  if(request.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','POST erforderlich.');
  if(q==='?statement=1'){
   const form=await statementForm(request),input=statementInput(ctx,request,form);
   s=scope(ctx,input.entry);
   try{await api.importStatement(ctx.actor,{...input,caseId:s.caseId});}
   catch(e){
    if(e instanceof StatementReview)return bankPage(compareStatement(form,e,input.decisions??[]));
    throw e;
   }
   return redirect(bankingUrl(s)+'&tab=history',303);
  }
  if(q==='?invoice=1'){
   const source=await invoiceDraft(ctx,request);
   s=scope(ctx,source.entry);
   const v=await direct(ctx).view(s);
   if(!v.canPay||!v.bound||v.revision!==source.revision)throw financeInvalid('Bürokonto und Zahlungsrecht erneut prüfen.');
   return bankPage(overview(s,v,'draft',undefined,{action:invoice,values:source.values}));
  }
  if(q||request.headers.get('content-type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')throw financeInvalid();
  const raw=await readBody(request,100000),form=new URLSearchParams(raw);
  verifyWrite(request,ctx,form.get('csrf'));
  const action=form.get('action')??'';
  if(action!=='multiple'&&Buffer.byteLength(raw)>24000)throw new Fault(413,'BODY_TOO_LARGE','Die Eingabe ist zu groß.');
  if([...form.keys()].some(k=>!(action==='publish'&&k==='row')&&form.getAll(k).length!==1))throw financeInvalid();
  if(Object.hasOwn(local,action)&&[...form.keys()].some(k=>!['csrf','action','entry',...local[action]].includes(k)&&
    !(action==='publish'&&k.startsWith('match.')&&uuidPattern.test(k.slice(6)))))throw financeInvalid();
  const entry=form.get('entry')??'';
  form.delete('entry');form.delete('csrf');
  const fields=Object.fromEntries(form);
  if(action==='add'){
   direct(ctx);const id=await api.add(ctx.actor,fields);
   return redirect(bankingUrl(scope(ctx,'ref:'+id)),303);
  }
  s=scope(ctx,entry);
  if(Object.hasOwn(local,action)){
   const expectedRevision=formRevision(fields.revision);
   if(!expectedRevision)throw financeInvalid();
   if(action==='discard'){
    await api.discard(ctx.actor,s.caseId,expectedRevision);return redirect('/buero-bank',303);
   }
   if(action==='publish'){
    const ids=await api.publish(ctx.actor,s.caseId,expectedRevision,form.getAll('row').map(id=>({id,choice:form.get('match.'+id)??''})));
    return bankPage(`<p role="status">${ids.length} Umsätze sind mit den Bürofinanzen verknüpft.</p>
     <p><a href="/buero/invoice?proposals=1">Zahlungszuordnungen zu Rechnungen prüfen</a> · <a href="/buero/transaction">Buchungen öffnen</a></p>
     <p><a href="${bankingUrl(s)}&amp;tab=history">Zurück zu den Büroumsätzen</a></p>`);
   }
   const cmd={caseId:s.caseId,id:fields.id,mutationId:fields.mutationId,expectedRevision,note:fields.note??''};
   if(action==='multiple'){
    const v=await direct(ctx).view(s);
    if(!v.canPay||!v.bound||v.revision!==expectedRevision)throw financeInvalid('Bürokonto und Zahlungsrecht erneut prüfen.');
    const {payments,batch}=multiplePayments(form,v.iban);
    if(payments.length<2)throw financeInvalid('Für mehrere Empfänger bitte mindestens zwei Zahlungen erfassen.');
    if(fields.reviewed!=='yes')return bankPage(multipleReview(form,payments,batch,s.session,entry));
    await api.order(ctx.actor,{...cmd,action:'create',account:entry,payments,...(batch?{batch:true}:{})});
    return redirect(bankingUrl(s)+'&tab=orders',303);
   }
   if(action==='draft'){
    const v=await direct(ctx).view(s);
    if(!v.canPay||!v.bound||v.revision!==expectedRevision)throw financeInvalid('Bürokonto und Zahlungsrecht erneut prüfen.');
    const draft=paymentDraft({id:fields.id,date:fields.date,name:fields.name?.trim(),iban:fields.iban,bic:fields.bic?.trim(),
     amount:fields.amount?.trim().replace(',','.').replace(/^(\d+)$/,'$1.00').replace(/\.(\d)$/,'.$10'),purpose:fields.purpose,
     debtorName:fields.debtorName?.trim(),debtorIban:v.iban,debtorBic:''},true);
    const recurrence=fields.interval||fields.through?{interval:fields.interval,through:fields.through}:undefined;
    if(recurrence&&fields.reviewed!=='yes')return bankPage(seriesReview(s,draft,recurrence,fields));
    const saved=await api.order(ctx.actor,{...cmd,action:'create',account:entry,payments:[draft],...(recurrence?{recurrence}:{})});
    return bankPage(draftReview(s,draft,saved.orderId,saved.revision,recurrence));
   }
   if(action==='approve')direct(ctx);
   const saved=await api.order(ctx.actor,{...cmd,action:action==='approve'?'approve':action==='withdraw'?'cancel':'resolve',account:'',payments:[]});
   return redirect(bankingUrl(s)+(action==='approve'?'&order='+saved.orderId:'&tab=orders'),303);
  }
  const live=direct(ctx),outcome=await live.perform(s,fields);
  if(outcome.type==='challenge')return bankPage(challenge(s,outcome),200,!!outcome.prompt.image);
  return bankPage(completed(s,outcome,outcome.orders?await live.view(s):undefined));
 }catch(error){return failure(ctx,error,s);}
}
