import {randomUUID} from 'node:crypto';
import type {LoaderFunctionArgs,ActionFunctionArgs} from 'react-router';
import {appContext,casesContext,publicFailure,readBody,verifyWrite,type AppContext} from '@betreuungsbuero/http-context';
import {invalid,type CaseAssignments} from '@betreuungsbuero/contracts/cases';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {caseListHtml} from '../case-list-html.ts';
import {esc,hidden} from '../finance-html.ts';
import {field,choice} from '../scheduling-html.ts';
type Submitted={value:CaseAssignments;revision:string;mutationId:string};
const fields=[['owner','Eigentümer'],['carer','Betreuer'],['substitute','Vertretung']] as const;
async function render(ctx:AppContext,id:string,q:string,draft?:Submitted,message='',status=200){
 const s=casesContext(ctx),record=await s.read(ctx.actor,id),page=await s.assignments(ctx.actor,id,q),current=draft??{value:page.value,revision:String(page.revision),mutationId:randomUUID()},url=`/faelle/${id}/zustaendigkeit`;
 const options:[string,string][]=[['','Nicht zugeordnet'],...page.people.map(p=>[p.id,p.name+(p.active?'':' (inaktiv)')] as [string,string])];
 for(const v of Object.values(current.value))if(!options.some(o=>o[0]===v))options.push([v,v+' (eingereichte Kennung)']);
 return caseListHtml('Zuständigkeiten · '+record.title,`<p>Zuständigkeiten erzeugen keine Fallfreigabe. Zugriffsrechte werden in der Benutzerverwaltung vergeben.</p>${message?'<p role="status">'+esc(message)+'</p>':''}<form method="get" action="${url}">${field('q','Person suchen',q)}<button>Personen suchen</button></form><p>Bis zu 100 passende Personen und bestehende Zuordnungen. Bei vielen Treffern bitte genauer suchen.</p><form method="post">${hidden('csrf',ctx.csrf)}${hidden('mutationId',current.mutationId)}${hidden('revision',current.revision)}${fields.map(([key,label])=>choice(key,label,current.value[key],options)).join('')}<button ${record.canWrite&&record.canManage&&status===200?'':'disabled'}>Zuständigkeiten speichern</button></form>${draft&&status!==200?`<p>Ihre Auswahl bleibt erhalten. Vorgang: ${esc(draft.mutationId)}. <a href="${url}" target="_blank" rel="noreferrer">Aktuelle Zuordnung vergleichen</a> · <a href="/api/v2/cases/${id}/receipts/${esc(draft.mutationId)}" target="_blank" rel="noreferrer">Quittung prüfen</a></p>`:''}<p><a href="/faelle/${id}/uebersicht">Zur Fallübersicht</a></p>`,status);
}
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>k!=='q'||q.getAll(k).length!==1))throw invalid();return await render(ctx,params.caseId!,q.get('q')??'');}catch(e){const f=publicFailure(e,ctx);return caseListHtml('Zuständigkeiten prüfen','<p role="alert">'+esc(f.body.message)+'</p>',f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);let draft:Submitted|undefined;try{
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw invalid();const form=new URLSearchParams(await readBody(request,8192));
 if([...form.keys()].sort().join(',')!=='carer,csrf,mutationId,owner,revision,substitute')throw invalid();draft={value:{owner:form.get('owner')!,carer:form.get('carer')!,substitute:form.get('substitute')!},revision:form.get('revision')!,mutationId:form.get('mutationId')!};
 verifyWrite(request,ctx,form.get('csrf'));const receipt=await casesContext(ctx).assign(ctx.actor,{caseId:params.caseId,mutationId:draft.mutationId,expectedRevision:formRevision(draft.revision),value:draft.value});
 return await render(ctx,params.caseId!,'',undefined,`Auf dem Server bestätigt · Revision ${receipt.revision} · Vorgang ${receipt.mutationId}`);
 }catch(e){const f=publicFailure(e,ctx);try{return await render(ctx,params.caseId!,'',draft,f.body.message,f.status);}catch{return caseListHtml('Zuständigkeiten prüfen','<p role="alert">'+esc(f.body.message)+'</p>'+(draft?'<p>Ihre eingereichten Werte:</p><pre>'+esc(JSON.stringify(draft,null,2))+'</pre>':''),f.status);}}
}
