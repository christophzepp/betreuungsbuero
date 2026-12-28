import type {LoaderFunctionArgs,ActionFunctionArgs} from 'react-router';
import {appContext,casesContext,publicFailure,readBody,verifyWrite} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {invalid} from '@betreuungsbuero/contracts/cases';
import {caseListHtml} from '../case-list-html.ts';
import {esc,hidden} from '../finance-html.ts';
import {openCases,changeOpenCases,openCasesCookie} from '../open-cases.ts';
export async function loader({request,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 if(!ctx.actor)throw new Fault(401,'AUTH_REQUIRED','Bitte anmelden.');if(!ctx.installationId)throw invalid();const query=new URL(request.url).searchParams;if([...query.keys()].some(k=>k!=='fall'||query.getAll(k).length!==1))throw invalid();
 const selected=query.get('fall'),s=casesContext(ctx),ids=openCases(request,ctx.actor,ctx.installationId),results=await Promise.allSettled(ids.map(id=>s.read(ctx.actor,id)));
 const records=results.flatMap(r=>{if(r.status==='fulfilled')return [r.value];if(r.reason instanceof Fault&&[403,404].includes(r.reason.status))return [];throw r.reason;});
 const pending=selected?await s.read(ctx.actor,selected):null,form=(action:string,id:string,label:string)=>`<form method="post">${hidden('csrf',ctx.csrf)}${hidden('action',action)}${hidden('id',id)}<button>${esc(label)}</button></form>`;
 return caseListHtml('Geöffnete Arbeitsfälle',`<p>Bis zu zwölf Arbeitsfälle für diese Browsersitzung merken. Beim Öffnen werden Stand und Berechtigungen neu geprüft. Diese Liste speichert keine Fallinhalte.</p>${pending?`<h2>${esc(pending.title)}</h2>${form('open',pending.caseId,'Als Arbeitsfall merken und öffnen')}`:''}<nav aria-label="Arbeitsfälle"><ul>${records.map(r=>`<li><a href="/faelle/${r.caseId}/uebersicht">${esc(r.title)}</a><p>${esc(r.fileNumber||'Ohne Aktenzeichen')}</p>${form('close',r.caseId,'Aus Arbeitsfällen entfernen: '+r.title)}</li>`).join('')}</ul></nav>${records.length?'':'<p>Keine freigegebenen Arbeitsfälle gemerkt.</p>'}${ids.length?form('clear','','Arbeitsfallliste leeren'):''}<p><a href="/start">Alle freigegebenen Fälle</a></p>`,200,ctx.shell,!selected?'/arbeitsfaelle':undefined,ctx.origin);
 }catch(e){const f=publicFailure(e,ctx);return caseListHtml('Arbeitsfälle prüfen',`<p role="alert">${esc(f.body.message)}</p>`,f.status);}}
export async function action({request,context}:ActionFunctionArgs){const ctx=appContext(context);try{
 if(!ctx.actor)throw new Fault(401,'AUTH_REQUIRED','Bitte anmelden.');if(!ctx.installationId)throw invalid();if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw invalid();
 const p=new URLSearchParams(await readBody(request,4096));if([...p.keys()].sort().join(',')!=='action,csrf,id')throw invalid();verifyWrite(request,ctx,p.get('csrf'));const action=p.get('action')!,id=p.get('id')!,current=openCases(request,ctx.actor,ctx.installationId),next=changeOpenCases(current,action,id);
 if(action==='open')await casesContext(ctx).read(ctx.actor,id);
 return new Response(null,{status:303,headers:{location:action==='open'?'/faelle/'+id+'/uebersicht':'/arbeitsfaelle','set-cookie':openCasesCookie(request,ctx.actor,ctx.installationId,next),'cache-control':'private, no-store'}});
 }catch(e){const f=publicFailure(e,ctx);return caseListHtml('Arbeitsfälle prüfen',`<p role="alert">${esc(f.body.message)}</p><p>Höchstens zwölf Fälle können gemerkt werden. <a href="/arbeitsfaelle">Arbeitsfälle öffnen</a></p>`,f.status);}}
