import {data,useLoaderData,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {summaryQuery,summaryAreas,summaryLabel} from '@betreuungsbuero/contracts/care-summary';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const value=await careContext(ctx).summary(ctx.actor,params.caseId!,summaryQuery(new URL(request.url).searchParams));return {caseAccess:true,value,failure:null};
}catch(error){const f=publicFailure(error,ctx);return data({caseAccess:false,value:null,failure:f.body},f.status);}}
export default function CareSummaryPage(){const {value,failure}=useLoaderData<typeof loader>();
 return <section className="case-page"><h1>Fachübersicht</h1>{failure?<p role="alert">{failure.message}</p>:value&&<>
  <p>{value.title} · Revision {value.revision}</p><form method="get"><label>Bereich<select name="area" defaultValue={value.query.area}>{summaryAreas.map(a=><option key={a} value={a}>{summaryLabel(a)}</option>)}</select></label><label>Zeitraum von<input type="date" name="from" defaultValue={value.query.from}/></label><label>Zeitraum bis<input type="date" name="to" defaultValue={value.query.to}/></label><button>Übersicht anzeigen</button></form>
  <p>Inaktive oder ausdrücklich von Berichten ausgeschlossene Einträge fehlen hier. Angaben ohne gesicherten Zeitraum bleiben zur Prüfung sichtbar. Diese Ansicht erteilt keine Berichtsfreigabe.</p>
  {value.sections.map(s=><section key={s.id}><h2>{s.label}</h2>{!s.entries.length?<p>Keine Angaben im ausgewählten Zeitraum.</p>:s.entries.map((entry,i)=><article key={i}>{entry.dateUncertain&&<p>Zeitraum prüfen: Datum fehlt oder historisches Format.</p>}<dl>{entry.fields.map(f=><div key={f.label}><dt>{f.label}</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{f.value}</dd></div>)}</dl><p><a href={`/faelle/${value.caseId}/betreuung/${s.id}?entry=${encodeURIComponent(entry.entry)}`}>Angaben öffnen</a></p></article>)}</section>)}
  <p><a href={`/faelle/${value.caseId}/uebersicht`}>Zur Fallübersicht</a></p>
 </>}</section>;
}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
