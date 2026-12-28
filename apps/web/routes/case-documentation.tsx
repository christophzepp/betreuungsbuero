import {data,useLoaderData,type LoaderFunctionArgs} from 'react-router';
import {appContext,casesContext,publicFailure} from '@betreuungsbuero/http-context';
import {invalid} from '@betreuungsbuero/contracts/cases';
export async function loader({request,params,context}:LoaderFunctionArgs){
  const ctx=appContext(context);
  try{const query=new URL(request.url).searchParams;
    if([...query.keys()].some(k=>k!=='cursor')||query.getAll('cursor').length>1)throw invalid();
    const service=casesContext(ctx),caseId=params.caseId!,record=await service.read(ctx.actor,caseId);
    return {caseAccess:true,record,page:await service.documentation(ctx.actor,caseId,query.get('cursor')??'')};
  }catch(error){const f=publicFailure(error,ctx);throw data(f.body,f.status);}
}
export default function CaseDocumentation(){
  const {record,page}=useLoaderData<typeof loader>();
  return <section><h1>Dokumentation · {record.title}</h1><p>Bis zu 25 Einträge je Ausschnitt. Den vollständigen Eintrag öffnen Sie einzeln.</p>
    <p><a href={`/faelle/${record.caseId}/betreuung/documentation`}>Dokumentation verwalten und neue Einträge anlegen</a></p><ul className="area-links">{page.items.map(item=><li key={item.entryId}><a href={`/faelle/${record.caseId}/dokumentation/${item.entryId}`}>{item.date||'Eintrag'} · {item.actor||'Dokumentation'}</a><p>{item.summary}</p></li>)}</ul>
    {!page.items.length&&<p>Keine weiteren Einträge vorhanden.</p>}
    {page.next&&<a href={`/faelle/${record.caseId}/dokumentation?cursor=${page.next}`}>Nächster Ausschnitt</a>}
  </section>;
}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
