import {randomUUID} from 'node:crypto';
import {data,redirect,useLoaderData,useActionData,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {Fault,uuidPattern} from '@betreuungsbuero/contracts';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {appContext,casesContext,publicFailure} from '@betreuungsbuero/http-context';
import {caseForm} from '../case-http.ts';
import {CaseDraftTools} from '../drafts/case-tools.tsx';
export async function loader({params,context,request}:LoaderFunctionArgs){
  const ctx=appContext(context);
  const draftIdentity={actor:ctx.actor,installationId:ctx.installationId??''};
  try{const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>k!=='draft'||q.getAll(k).length!==1)||q.has('draft')&&(!!params.caseId||!uuidPattern.test(q.get('draft')!)))throw new Fault(422,'INVALID_INPUT','Ungültige Entwurfskennung.');
    const service=casesContext(ctx),record=params.caseId?await service.read(ctx.actor,params.caseId):null;
    const canManage=record?record.canManage&&record.canWrite:(await service.list(ctx.actor,{q:'',state:'active',year:'',cursor:'',limit:1})).canManage;
    if(!canManage)throw new Fault(403,'WRITE_FORBIDDEN','Die Fallverwaltung ist für diesen Zugang nicht freigegeben.');
    return {editing:!!params.caseId,record,csrf:ctx.csrf,caseId:params.caseId??q.get('draft')??randomUUID(),mutationId:randomUUID(),failure:null,draftIdentity};
  }catch(error){const f=publicFailure(error,ctx);return data({editing:!!params.caseId,record:null,csrf:ctx.csrf,caseId:params.caseId??'',mutationId:'',failure:f,draftIdentity},f.status);}
}
export async function action({request,params,context}:ActionFunctionArgs){
  const ctx=appContext(context);let draft={title:'',fileNumber:'',caseId:'',mutationId:'',revision:'',archived:'false'};
  try{const input=await caseForm(request,ctx),f=input.form;
    draft={title:f.get('title')??'',fileNumber:f.get('fileNumber')??'',caseId:f.get('caseId')??'',mutationId:f.get('mutationId')??'',revision:f.get('revision')??'',archived:f.get('archived')??''};
    input.verify();const service=casesContext(ctx);
    if(params.caseId&&draft.caseId!==params.caseId||!['true','false'].includes(draft.archived))throw new Fault(422,'INVALID_INPUT','Ungültige Fallangaben.');
    const command={caseId:draft.caseId,mutationId:draft.mutationId,fields:{title:draft.title,fileNumber:draft.fileNumber}};
    const receipt=params.caseId?await service.change(ctx.actor,{...command,expectedRevision:formRevision(draft.revision),archived:draft.archived==='true'}):await service.create(ctx.actor,command);
    return redirect(`/faelle/${receipt.caseId}/uebersicht?mutation=${receipt.mutationId}`,303);
  }catch(error){const f=publicFailure(error,ctx);return data({draft,error:f.body,locked:f.status!==422},f.status);}
}
export default function CaseManage(){
  const loaded=useLoaderData<typeof loader>(),result=useActionData<typeof action>(),record=loaded.record;
  const value=result?.draft??{title:record?.title??'',fileNumber:record?.fileNumber??'',caseId:loaded.caseId,mutationId:loaded.mutationId,revision:String(record?.revision??1),archived:String(!!record?.archivedAt)};
  const editing=loaded.editing;
  return <section className="case-page"><h1>{editing?'Fall verwalten':'Fall anlegen'}</h1>
    {loaded.failure&&!result&&<p role="alert">{loaded.failure.body.message}</p>}
    {result&&<aside role="alert"><p>{result.error.message}</p><p>Ihre Angaben bleiben im Formular erhalten. Vorgang: {value.mutationId}</p>
      <a href={`/api/v2/cases/${value.caseId}/receipts/${value.mutationId}`} target="_blank" rel="noreferrer">Quittung in neuem Tab prüfen</a> · <a href={`/faelle/${value.caseId}/uebersicht`} target="_blank" rel="noreferrer">Aktuellen Stand vergleichen</a></aside>}
    {(!loaded.failure||result)&&<form id="case-form" method="post" data-unsaved={result?'true':undefined}>
      <input type="hidden" name="csrf" value={loaded.csrf}/><input type="hidden" name="caseId" value={value.caseId}/><input type="hidden" name="mutationId" value={value.mutationId}/><input type="hidden" name="revision" value={value.revision}/>
      <label htmlFor="title">Fallname</label><input id="title" name="title" maxLength={200} required defaultValue={value.title}/>
      <label htmlFor="fileNumber">Aktenzeichen</label><input id="fileNumber" name="fileNumber" maxLength={100} defaultValue={value.fileNumber}/>
      {editing?<><label htmlFor="archived">Archivstatus</label><select id="archived" name="archived" defaultValue={value.archived}><option value="false">Aktiv</option><option value="true">Archiviert</option></select><p>Archivieren erhält den Fall und seine Kennung. Freigegebene archivierte Fälle bleiben zugänglich.</p></>:<input type="hidden" name="archived" value={value.archived}/>}
      <button disabled={!!loaded.failure||result?.locked}>Auf dem Server speichern</button></form>}
    {!loaded.failure&&!result&&<CaseDraftTools key={loaded.caseId} target={{kind:'case',caseId:loaded.caseId,create:!editing}} revision={record?.revision??0} base={{title:record?.title??'',fileNumber:record?.fileNumber??'',archived:!!record?.archivedAt}} identity={loaded.draftIdentity}/>}
    {editing&&<p><a href={`/faelle/${loaded.caseId}/zustaendigkeit`}>Zuständigkeiten verwalten</a></p>}
    <p><a href="/start">Zur Fallliste</a></p></section>;
}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
