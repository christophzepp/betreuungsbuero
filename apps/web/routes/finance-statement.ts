import {StatementReview} from '@betreuungsbuero/contracts/finance-statement';
import {compareStatement,statementForm,statementInput} from '../finance-upload.ts';
import {randomUUID} from 'node:crypto';
import {redirect,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {esc,hidden,financeHtml} from '../finance-html.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>k!=='entry'||q.getAll(k).length!==1))throw financeInvalid();
 const page=await financeContext(ctx).read(ctx.actor,params.caseId!,'accounts','',q.get('entry')??'');if(!page.record||page.record.entry==='new'||!page.canWrite)throw financeInvalid('Ein vorhandenes Konto mit Schreibrecht auswählen.');
 return financeHtml(ctx,'Kontoauszug importieren',`<p>${esc(page.record.values.institution)} · ${esc(page.record.values.iban)}</p><p>CAMT.052/053 oder MT940 mit genau dieser IBAN, EUR und abgeschlossenen Buchungen. Originaldatei und Buchungskennungen bleiben erhalten. Eine wiederholte Datei erzeugt keine weiteren Buchungen.</p><form method="post" enctype="multipart/form-data">${hidden('csrf',ctx.csrf)}${hidden('mutationId',randomUUID())}${hidden('revision',page.revision)}${hidden('entry',page.record.entry)}<label>Auszugsdatei (UTF-8)<input name="file" type="file" accept=".xml,.sta,.txt"></label><label>Alternativ: Auszugstext<textarea name="text"></textarea></label><button>Auszug prüfen und importieren</button></form>`);
 }catch(error){const f=publicFailure(error,ctx);return financeHtml(ctx,'Kontoauszug',`<p role="alert">${esc(f.body.message)}</p>`,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);let form:URLSearchParams|undefined;let decisions:string[]=[];try{
 if(request.method!=='POST')throw financeInvalid();
 form=await statementForm(request);
 const input=statementInput(ctx,request,form);decisions=input.decisions??[];
 const r=await financeContext(ctx).importStatement(ctx.actor,{caseId:params.caseId!,...input});
 return redirect(`/faelle/${params.caseId}/finanzen/bank?entry=${encodeURIComponent(r.entry)}`);
 }catch(error){
  if(form&&error instanceof StatementReview)return financeHtml(ctx,'Umsätze vergleichen',compareStatement(form,error,decisions));
  const f=publicFailure(error,ctx);return financeHtml(ctx,'Kontoauszug prüfen',`<p role="alert">${esc(f.body.message)}</p><details><summary>Ihre eingereichten Angaben</summary><pre>${esc(form?.get('text'))}</pre></details><p>Der ursprüngliche Auszug bleibt unverändert. Bei einem unbekannten Speicherergebnis vor erneutem Import die Kontobuchungen prüfen.</p>`,f.status);}}
