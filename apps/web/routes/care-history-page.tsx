import {basicCare} from '@betreuungsbuero/http-context/care-presentation';
import {data,useLoaderData,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {careSection,careDisplay,careOriginLabel,careInvalid} from '@betreuungsbuero/contracts/care';
export async function loader({request,context,params}:LoaderFunctionArgs){const ctx=appContext(context);try{
  const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>!['before','view'].includes(k)||q.getAll(k).length!==1))throw careInvalid();
  if(q.has('view')&&q.get('view')!=='basic')throw careInvalid();
  return {basic:basicCare(request,ctx.careBasicAreas),caseAccess:true,caseId:params.caseId!,section:params.section!,items:await careContext(ctx).history(ctx.actor,params.caseId!,params.section!,q.get('before')??'0')};
}catch(error){const f=publicFailure(error,ctx);throw data(f.body,f.status);}}
export default function CareHistory(){const page=useLoaderData<typeof loader>(),spec=careSection(page.section);return <section className="case-page"><h1>Änderungsverlauf · {spec.label}</h1>
  {page.items.map(item=><article key={`${item.revision}:${item.entry}`}><h2>{item.action==='remove'?'Entfernt':item.action==='add'?'Angelegt':'Geändert'} · {new Date(item.at).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})}</h2><p>Revision {item.revision} · {item.actor} · {careOriginLabel(item.source)}</p>
    <dl>{Object.entries(item.changes).map(([key,change])=><div key={key}><dt>{spec.fields.find(f=>f.key===key)?.label??key}</dt><dd><p>Vorher: {careDisplay(change.before)||'Leer'}</p><p>Nachher: {careDisplay(change.after)||'Leer'}</p></dd></div>)}</dl></article>)}
  {!page.items.length&&<p>Keine weiteren Änderungen vorhanden.</p>}{page.items.length===10&&<p><a href={`?before=${page.items.at(-1)!.revision}${page.basic?'&view=basic':''}`}>Ältere Änderungen</a></p>}
  <p><a href={`/faelle/${page.caseId}/betreuung/${page.section}${page.basic?'?view=basic':''}`} >Zurück zum Bereich</a></p></section>;}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
