import type {LoaderFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {legacyBankLabels} from '@betreuungsbuero/contracts/finance-legacy-orders';
import {esc,financeHtml} from '../finance-html.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>k!=='after'||q.getAll(k).length!==1))throw financeInvalid();const page=await financeContext(ctx).legacyOrders(ctx.actor,params.caseId!,q.get('after')??'');
 const body=`<p>Überlieferte Zahlungsaufträge und Intervallpläne aus dem geprüften Altimport. Alle Angaben zeigen den damaligen Stand. Insbesondere „eingereicht“ und „ausgeführt“ sind keine neue Bankbestätigung. Der Import versendet keine Zahlung und startet keine Serie. Offene Vorgänge vor einer neuen Auftragserteilung anhand der Bankunterlagen abgleichen.</p>${page.items.map(i=>`<article><h2>${i.kind==='order'?'Zahlungsauftrag':'Intervallplan'} ${esc(i.legacyId)}</h2><dl>${Object.entries(i.values).filter(([,v])=>v!==null&&v!=='').map(([k,v])=>`<dt>${esc(legacyBankLabels[k]??k)}</dt><dd><pre>${esc(v)}</pre></dd>`).join('')}</dl></article>`).join('')||'<p>Keine historischen Aufträge in diesem Ausschnitt.</p>'}${page.next?`<a href="?after=${encodeURIComponent(page.next)}">Weitere historische Aufträge</a>`:''}<p><a href="/faelle/${esc(params.caseId)}/zahlungsauftraege">Aktuelle Zahlungsaufträge</a></p>`;
 return financeHtml(ctx,'Historische Zahlungsaufträge',body);
 }catch(e){const f=publicFailure(e,ctx);return financeHtml(ctx,'Historische Zahlungsaufträge',`<p role="alert">${esc(f.body.message)}</p>`,f.status);}}
