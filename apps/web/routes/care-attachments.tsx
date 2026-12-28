import {randomUUID} from 'node:crypto';
import {data,redirect,useLoaderData,useActionData,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure,verifyWrite} from '@betreuungsbuero/http-context';
import {basicCare} from '@betreuungsbuero/http-context/care-presentation';
import {careInvalid,careSection} from '@betreuungsbuero/contracts/care';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {careForm} from '../care-http.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>!['entry','after','mutation','view'].includes(k)||q.getAll(k).length!==1)||q.has('view')&&q.get('view')!=='basic')throw careInvalid();
 const service=careContext(ctx),page=await service.attachments(ctx.actor,params.caseId!,params.section!,q.get('entry')??'',q.get('after')??''),receipt=q.has('mutation')?await service.attachmentReceipt(ctx.actor,params.caseId!,q.get('mutation')!):null;
 if(receipt&&(receipt.section!==params.section||receipt.entry!==page.entry))throw careInvalid();
 return {failure:null,caseAccess:true,page,caseId:params.caseId!,section:params.section!,csrf:ctx.csrf,mutationId:randomUUID(),receipt,basic:basicCare(request,ctx.careBasicAreas)};
}catch(error){const f=publicFailure(error,ctx);return data({failure:f,caseAccess:false,page:null,caseId:params.caseId??'',section:params.section??'',csrf:ctx.csrf,mutationId:'',receipt:null,basic:basicCare(request,ctx.careBasicAreas)},f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);let draft:Record<string,string>={};try{
 const form=await careForm(request);draft=Object.fromEntries(form);if([...form.keys()].some(k=>!['csrf','mutationId','revision','entry','versionId','action'].includes(k)||form.getAll(k).length!==1))throw careInvalid();verifyWrite(request,ctx,form.get('csrf'));
 const receipt=await careContext(ctx).attach(ctx.actor,{caseId:params.caseId,section:params.section,entry:form.get('entry'),mutationId:form.get('mutationId'),expectedRevision:formRevision(form.get('revision')??''),versionId:form.get('versionId'),action:form.get('action')});
 return redirect(`?${new URLSearchParams({entry:receipt.entry,mutation:receipt.mutationId,...(basicCare(request,ctx.careBasicAreas)?{view:'basic'}:{})})}`,303);
}catch(error){const f=publicFailure(error,ctx);return data({draft,error:f.body,locked:f.status!==422},f.status);}}
export default function Attachments(){const loaded=useLoaderData<typeof loader>(),result=useActionData<typeof action>(),p=loaded.page,base=`/faelle/${loaded.caseId}/betreuung/${loaded.section}`,view=loaded.basic?'&view=basic':'';
 if(!p)return <section><h1>Anlagen</h1><p role="alert">{result?.error.message??loaded.failure?.body.message}</p>{result&&<p>Ihre Auswahl: {result.draft.versionId} · Vorgang: {result.draft.mutationId} · Ausgangsrevision: {result.draft.revision} · <a href={`/api/v2/cases/${loaded.caseId}/care-attachment-receipts/${result.draft.mutationId}`}>Quittung prüfen</a></p>}<a href="/start">Zur Fallliste</a></section>;
 const hidden=<><input type="hidden" name="csrf" value={loaded.csrf}/><input type="hidden" name="mutationId" value={result?.draft.mutationId??loaded.mutationId}/><input type="hidden" name="revision" value={result?.draft.revision??p.revision}/><input type="hidden" name="entry" value={p.entry}/></>;
 return <section className="case-page"><h1>Anlagen · {careSection(loaded.section).label}</h1><p>Die Verknüpfung verwendet eine feste Dokumentversion. Das Entfernen der Verknüpfung löscht keine Datei.</p>
  {loaded.receipt&&<p role="status">Auf dem Server bestätigt · Revision {loaded.receipt.revision}</p>}{result&&<p role="alert">{result.error.message} Vorgang: {result.draft.mutationId} · Dokumentversion: {result.draft.versionId} · <a href={`/api/v2/cases/${loaded.caseId}/care-attachment-receipts/${result.draft.mutationId}`}>Quittung prüfen</a></p>}
  <ul>{p.files.map(f=><li key={f.versionId}>{f.available?<a href={`/api/v2/cases/${loaded.caseId}/documents/${f.documentId}/versions/${f.versionId}/content`}>{f.filename}</a>:<span>{f.filename} · Datei gesperrt</span>}{p.canWrite&&<form method="post">{hidden}<input type="hidden" name="versionId" value={f.versionId}/><button name="action" value="detach" disabled={result?.locked}>Verknüpfung entfernen: {f.filename}</button></form>}</li>)}</ul>
  {!p.files.length&&<p>Keine Dokumentversionen verknüpft.</p>}
  {p.canWrite&&p.choices.length>0&&<form method="post">{hidden}<label htmlFor="attachment-version">Vorhandenes Dokument</label><select id="attachment-version" name="versionId" defaultValue={result?.draft.versionId??p.choices[0].versionId}>{result?.draft.versionId&&!p.choices.some(f=>f.versionId===result.draft.versionId)&&<option value={result.draft.versionId}>{result.draft.versionId} · Eingereichte Auswahl</option>}{p.choices.map(f=><option key={f.versionId} value={f.versionId}>{f.filename} · {f.versionId}</option>)}</select><button name="action" value="attach" disabled={result?.locked}>Dokumentversion verknüpfen</button></form>}
  {!p.choices.length&&<p>Keine weiteren freigegebenen Dokumente in diesem Fall vorhanden.</p>}{p.next&&<p><a href={`?entry=${encodeURIComponent(p.entry)}&after=${p.next}${view}`}>Weitere Dokumente auswählen</a></p>}
  <h2>Letzte 25 Anlagenänderungen</h2><ul>{p.history.map((h,i)=><li key={i}>{h.action==='attach'?'Verknüpft':'Verknüpfung entfernt'}: {h.filename} · {h.actor} · {h.at} · Revision {h.revision}</li>)}</ul>
  <p><a href={`${base}?entry=${encodeURIComponent(p.entry)}${view}`}>Zurück zum Facheintrag</a></p>
 </section>;
}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
