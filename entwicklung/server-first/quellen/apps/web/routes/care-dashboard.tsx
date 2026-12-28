import {data,useLoaderData,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {careDashboardQuery} from '@betreuungsbuero/contracts/care-dashboard';
export async function loader({request,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
  const params=new URL(request.url).searchParams;
  if(!params.has('asOf'))params.set('asOf',new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
  const query=careDashboardQuery(params);return {htmlOverview:true,query,page:await careContext(ctx).dashboard(ctx.actor,query)};
}catch(error){const f=publicFailure(error,ctx);throw data(f.body,f.status);}}
// All filter controls and links use full document navigation. Keep this overview on the server.
export default function CareDashboard(){
  const data=useLoaderData<typeof loader>();
  if(!import.meta.env.SSR)return null;
  const {query:q,page}=data,contacts=q.kind==='contacts';
  const next=new URLSearchParams(q);if(page.next)next.set('cursor',page.next);
  return <section className="case-page"><h1>{contacts?'Kontaktmonitor':'Betreuungsübersicht'}</h1>
    <form method="get"><label htmlFor="kind">Übersicht</label><select id="kind" name="kind" defaultValue={q.kind}><option value="contacts">Kontaktmonitor</option><option value="overview">Betreuungsübersicht</option></select>
      <label htmlFor="q">Name oder Aktenzeichen</label><input id="q" name="q" defaultValue={q.q}/>
      <label htmlFor="state">Fallbestand</label><select id="state" name="state" defaultValue={q.state}><option value="active">Aktiv</option><option value="archived">Archiviert</option><option value="all">Alle freigegebenen Fälle</option></select>
      <label htmlFor="asOf">Stichtag der Kontaktprüfung</label><input id="asOf" name="asOf" type="date" defaultValue={q.asOf} required/>
      <label htmlFor="due">Kontaktfälligkeit</label><select id="due" name="due" defaultValue={q.due}><option value="all">Alle</option><option value="overdue">Überfällig</option><option value="soon">Heute bis in sieben Tagen</option><option value="unknown">Kein berechenbarer Termin</option></select>
      <label htmlFor="from">Meldezeitraum von</label><input id="from" name="from" type="date" defaultValue={q.from}/><label htmlFor="to">Meldezeitraum bis</label><input id="to" name="to" type="date" defaultValue={q.to}/><button>Übersicht anzeigen</button>
    </form><p role="status">{page.total} freigegebene Treffer · höchstens 25 Fälle pro Seite</p>
    <p>Diesen Ausschnitt herunterladen: {['pdf','xlsx','csv','ods'].map(format=><a key={format} href={`/betreuungsmonitor/export?${new URLSearchParams({...q,format})}`}>{format.toUpperCase()} · </a>)}</p>
    <ul className="area-links">{page.items.map(row=><li key={row.caseId}><h2><a href={`/faelle/${row.caseId}/betreuung/${contacts?'contact-profile':'care-overview'}`}>{row.title}</a></h2>
      <p>{row.fileNumber||'Ohne Aktenzeichen'} · {row.court||'Gericht nicht erfasst'}</p>
      {contacts?<><p>Letzter Kontakt: {row.lastContact??'Nicht belegt'} · Turnus: {row.turnusDays?`${row.turnusDays} Tage`:'Nicht erfasst'}</p><p>{!row.active?'Überwachung ausgeschaltet':row.dueDate?`Nächster Kontakt: ${row.dueDate} · ${row.remainingDays!<0?`${-row.remainingDays!} Tage überfällig`:`in ${row.remainingDays} Tagen`}`:'Kein berechenbarer Kontakttermin'}</p>{row.canWrite&&<a href={`/faelle/${row.caseId}/betreuung/contacts?entry=new`}>Kontakt dokumentieren</a>}</>
      :<><p>{[row.firstName,row.lastName].filter(Boolean).join(' ')}</p><p>Behörde: {row.authority||'Nicht erfasst'} · Beginn: {row.startDate||'Nicht erfasst'} · Übernahme: {row.takeoverDate||'Nicht erfasst'}</p><p>Überprüfung: {row.reviewDate||'Nicht erfasst'} · Rechnungslegung: {row.nextAccountingDue||'Nicht erfasst'}</p><p>Vorläufige Bestellung: {row.preliminaryOrderDate||'Nicht erfasst'} · Heimunterbringung: {row.homePlacement||'Nicht erfasst'}</p>{row.changes.length===25&&<p>Weitere Änderungsmeldungen finden Sie im Fall.</p>}{row.changes.map((v,i)=><p key={i}>{v.type||'Ohne Änderungsart'}{v.handover?` · Übergabe an ${v.handover}`:''}</p>)}</>}
    </li>)}</ul>{page.next&&<p><a href={`?${next}`}>Nächste Fälle</a></p>}<p><a href="/start">Zur Fallliste</a></p>
  </section>;}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
