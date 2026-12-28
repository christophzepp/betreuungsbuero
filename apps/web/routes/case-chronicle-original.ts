import type {LoaderFunctionArgs} from 'react-router';
import {appContext,casesContext,publicFailure} from '@betreuungsbuero/http-context';
import {caseListHtml} from '../case-list-html.ts';
import {esc} from '../finance-html.ts';
export async function loader({context,params}:LoaderFunctionArgs){const ctx=appContext(context),back=`<p><a href="/faelle/${esc(params.caseId!)}/chronik">Zur Fallchronik</a></p>`;try{
 const r=await casesContext(ctx).chronicleOriginal(ctx.actor,params.caseId!,params.source!,params.entry!,params.revision!);
 return caseListHtml('Ursprünglicher Vorgang',`<p>Überlieferter Stand aus dem Altbestand. Eine dort eingetragene Versandangabe ist keine neue Anbieterbestätigung. Anzeige je Feld auf 20.000 Zeichen begrenzt; der gespeicherte Originalbestand bleibt vollständig erhalten.</p><dl>${Object.entries(r.fields).map(([key,value])=>`<dt>${esc(key)}</dt><dd><pre>${esc(value)}</pre></dd>`).join('')}</dl>${r.additional?`<p>${r.additional} zusätzliche technische Originalfelder sind im Übernahmebestand erhalten.</p>`:''}`+back);
 }catch(e){const f=publicFailure(e,ctx);return caseListHtml('Ursprünglichen Vorgang prüfen',`<p role="alert">${esc(f.body.message)}</p>`+back,f.status);}}
