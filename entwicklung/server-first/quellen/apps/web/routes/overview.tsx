import { FollowUpStatus } from '@betreuungsbuero/ui/follow-up';
import {data,useLoaderData,type LoaderFunctionArgs} from 'react-router';
import {appContext,casesContext,publicFailure} from '@betreuungsbuero/http-context';
import {openCases} from '../open-cases.ts';
import {Fault} from '@betreuungsbuero/contracts';
import {caseQuickActions} from '../case-quick-actions.ts';
export function meta(){return [{title:'Fallübersicht · Betreuungsbüro'}];}
export async function loader({context,params,request}:LoaderFunctionArgs){
  const ctx=appContext(context);
  try{const service=casesContext(ctx),record=await service.read(ctx.actor,params.caseId!);
    const mutation=new URL(request.url).searchParams.get('mutation');
    const status=mutation?await service.status(ctx.actor,params.caseId!,mutation):null;
    // Only the immediate neighbour in this session. No titles or other case fields cross over.
    let next='';
    if(!mutation&&ctx.actor&&ctx.installationId){
      const ids=openCases(request,ctx.actor,ctx.installationId),index=ids.indexOf(record.caseId);
      if(index!==-1&&ids.length>1){
        try {
          const candidate=await service.read(ctx.actor,ids[(index+1)%ids.length]);
          if(!candidate.archivedAt)next=candidate.caseId;
        }catch(e){if(!(e instanceof Fault&&[403,404].includes(e.status)))throw e;}
      }
    }
    return {next,caseAccess:true,htmlOverview:true,record,receipt:status?.receipt,followUp:status?.followUp,quickActions:caseQuickActions(record.caseId)};
  }catch(error){const f=publicFailure(error,ctx);throw data(f.body,f.status);}
}
export default function Overview(){
  const {next,record,receipt,followUp,quickActions}=useLoaderData<typeof loader>(),base=`/faelle/${record.caseId}`;
  // Receipts and follow-up status are also static, rendered with the authorized read.
  if(!import.meta.env.SSR)return null;
  return <section className="case-summary">
    {next&&<a href={`/faelle/${next}/uebersicht`}>Nächster Arbeitsfall</a>}<p className="eyebrow">Fallübersicht</p><h1>{record.title}</h1>
    {receipt&&<p role="status">Auf dem Server bestätigt · Revision {receipt.revision}</p>}
    {followUp&&<FollowUpStatus job={followUp}/>}
    <p>{record.fileNumber||'Ohne Aktenzeichen'} · {record.archivedAt?'Archiviert':'Aktiv'} · {record.canWrite?'Lesen und Bearbeiten erlaubt':'Nur Lesen erlaubt'}</p>
    <p><a href={`/dateien?scope=${record.caseId}`}>Falldateien, Editor und Archiv öffnen</a></p><p><a href={`/organisation?caseId=${record.caseId}`}>Kalender, Aufgaben und Fristen öffnen</a></p>
    <p><a href={`/buero/invoice?entry=new&caseId=${record.caseId}`}>Ausgangsrechnung anlegen</a> · <a href={`/buero/trip?entry=new&caseId=${record.caseId}`}>Fahrt erfassen</a></p>
    <p><a href={`${base}/finanzen/cash`}>Fallfinanzen öffnen</a></p>
    <p>Fallkennung: <code>{record.caseId}</code> · Revision {record.revision}</p>
    <details><summary>Schnellaktionen</summary><ul>{quickActions.map(a=><li key={a.label}><a href={a.href}>{a.label}</a></li>)}</ul></details>
    <ul className="area-links"><li><a href={`${base}/betreuung/person`}>Stammdaten und Betreuungsbereiche öffnen</a></li><li><a href={`${base}/gesundheit`}>Gesundheitsnotiz öffnen</a></li><li><a href={`${base}/dokumentation`}>Dokumentation öffnen</a></li>
      <li><a href={`${base}/auszuege`}>Dokumentationsauszug erstellen</a></li><li><a href={`${base}/vordrucke`}>Originalvordrucke öffnen</a></li>
      {record.canManage&&record.canWrite&&<li><a href={`${base}/verwalten`}>Fall verwalten</a></li>}</ul>
  </section>;
}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
