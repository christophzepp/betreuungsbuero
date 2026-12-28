import {legacyCareSections} from '@betreuungsbuero/contracts/care-legacy-table';
import {careShortcuts} from '../care-shortcuts.ts';
import {basicCare} from '@betreuungsbuero/http-context/care-presentation';
import {CareReportPreview} from '../care-report-preview.tsx';
import {CarePlanningLinks} from '../care-links.tsx';
import {careFormValues} from '@betreuungsbuero/contracts/care-form';
import {CareDraftTools} from '../drafts/care-tools.tsx';
import {careDraftValues,type CareTarget} from '@betreuungsbuero/offline/care-draft';
import {uuidPattern} from '@betreuungsbuero/contracts';
import {randomUUID} from 'node:crypto';
import {data,redirect,useLoaderData,useActionData,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {officeToday,appContext,careContext,communicationContext,publicFailure,verifyWrite} from '@betreuungsbuero/http-context';
import {careLinkedSections,careSections,careAreas,careSection,careLink,careReference,careInvalid,type CarePage as CarePageModel} from '@betreuungsbuero/contracts/care';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {careChanges,careForm} from '../care-http.ts';
import {CareFieldInput} from '../care-fields.tsx';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
  const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>!['entry','cursor','mutation','draft','view','type','contact'].includes(k)||q.getAll(k).length!==1))throw careInvalid();
  if(q.has('type')&&(params.section!=='planning'||q.get('entry')!=='new'||!['wish','goal','need','measure','decision','review'].includes(q.get('type')!)))throw careInvalid();
  if(q.has('view')&&q.get('view')!=='basic')throw careInvalid();
  if(q.has('draft')&&(!uuidPattern.test(q.get('draft')!)||q.get('entry')!=='new'))throw careInvalid();
  const service=careContext(ctx);let page;let stale=false;
  try{page=await service.read(ctx.actor,params.caseId!,params.section!,q.get('entry')??'',q.get('cursor')??'0',params.section?.startsWith('report-')?await officeToday(ctx):undefined);}catch(error){
    const status=publicFailure(error,ctx).status;
    if(!(status===412&&q.get('entry')?.includes('@')||status===404&&careReference(q.get('entry')??'')))throw error;
    const list=await service.read(ctx.actor,params.caseId!,params.section!);stale=true;page={...list,record:{entry:q.get('entry')!.split('@')[0],legacyId:null,values:{},origins:{},extraFields:0}};
  }
  const receipt=q.has('mutation')?await service.receipt(ctx.actor,params.caseId!,q.get('mutation')!):null;
  if(q.has('type')&&page.record)page={...page,record:{...page.record,values:{...page.record.values,type:q.get('type')!}}};
  if(q.has('contact')){if(!['doctors','emergency'].includes(params.section!)||q.get('entry')!=='new'||!page.record)throw careInvalid();const contact=await communicationContext(ctx).entry(ctx.actor,q.get('contact')!);if(contact.deleted||contact.value.kind!=='contact'||contact.value.caseId&&contact.value.caseId!==page.caseId)throw careInvalid('Kontakt nicht verfügbar.');const v=contact.value.data;page={...page,record:{...page.record,values:{...page.record.values,name:contact.value.title,phone:v.phone||v.mobile||'',email:v.email||'',[params.section==='doctors'?'field':'relation']:v.role||''}}};}
  if(receipt&&receipt.section!==params.section)throw careInvalid();
  const target:CareTarget={kind:'care',caseId:page.caseId,section:page.section,entryId:q.get('entry')==='new'?`new:${q.get('draft')??randomUUID()}`:stale?q.get('entry')!:careLink(q.get('entry')?.split('@')[0]??'',page.revision,page.section,page.record?.identity)};
  return {shortcuts:[...careShortcuts(page),...(page.canWrite&&legacyCareSections.includes(page.section)?[{label:'Ursprüngliche Excel-Arbeitsmappe übernehmen',href:'/faelle/'+page.caseId+'/betreuung/'+page.section+'/altmappe'}]:[])],copiedContact:q.has('contact'),basic:basicCare(request,ctx.careBasicAreas),caseAccess:true,page,receipt,csrf:ctx.csrf,mutationId:randomUUID(),failure:null,draftIdentity:{actor:ctx.actor,installationId:ctx.installationId??''},target,stale};
}catch(error){const f=publicFailure(error,ctx);return data({shortcuts:[],copiedContact:false,basic:basicCare(request,ctx.careBasicAreas),caseAccess:false,page:null,receipt:null,csrf:ctx.csrf,mutationId:'',failure:f,draftIdentity:{actor:ctx.actor,installationId:ctx.installationId??''},target:null,stale:false},f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);let draft:Record<string,string>={};try{
  const form=await careForm(request);draft={...Object.fromEntries(form),...Object.fromEntries(Object.entries(careFormValues(params.section!,form)).map(([key,value])=>['field.'+key,value]))};verifyWrite(request,ctx,form.get('csrf'));
  const service=careContext(ctx),page=await service.read(ctx.actor,params.caseId!,params.section!,form.get('entry')??'','0',form.has('period')?await officeToday(ctx):undefined);
  const command={caseId:params.caseId!,section:params.section!,entry:form.get('entry')??'',mutationId:form.get('mutationId')??'',expectedRevision:formRevision(form.get('revision')??''),action:form.has('period')?'change':form.get('action'),changes:careChanges(form,page)};
  const receipt=await service.change(ctx.actor,command);
  return redirect(`/faelle/${params.caseId}/betreuung/${params.section}?mutation=${receipt.mutationId}${basicCare(request,ctx.careBasicAreas)?'&view=basic':''}`,303);
}catch(error){const f=publicFailure(error,ctx);return data({draft,section:params.section??'',caseId:params.caseId??'',error:f.body,locked:f.status!==422},f.status);}}
export default function CarePage(){
  const loaded=useLoaderData<typeof loader>(),result=useActionData<typeof action>(),page:CarePageModel|null=loaded.page??(result?{caseId:result.caseId,title:'Ihre ungespeicherten Angaben',section:result.section,revision:Number(result.draft.revision)||1,canWrite:false,items:[],total:0,next:null,record:null}:null);
  if(!page&&!result)return <section><h1>Betreuungsbereich</h1><p role="alert">{loaded.failure?.body.message}</p><a href="/start">Zur Fallliste</a></section>;
  const sid=page?.section??'',spec=sid?careSection(sid):null,base=page?`/faelle/${page.caseId}`:'';
  const draft=result?.draft,entry=draft?.entry??page?.record?.entry??'',mutation=draft?.mutationId??loaded.mutationId;
  const basic=loaded.basic,link=(url:string)=>basic?url+(url.includes('?')?'&':'?')+'view=basic':url;
  return <section className="case-page" data-care-presentation={basic?'basic':'standard'}><p className="eyebrow">{page?.title}</p><h1>{spec?.label??'Betreuungsbereich'}</h1>
    {basic?<p>Einfaches Formular · Speicherung und Historie bleiben unverändert. <a href={`?entry=${encodeURIComponent(entry)}`}>Standardformular öffnen</a></p>:<p><a href={link('?'+new URLSearchParams({entry,view:'basic'}))}>Einfaches Formular öffnen</a></p>}
    {loaded.copiedContact&&<p>Adressbuchkopie prüfen. Erst Speichern legt den Facheintrag an.</p>}
    {loaded.shortcuts.length>0&&<ul>{loaded.shortcuts.map(l=><li key={l.href}><a href={l.href}>{l.label}</a></li>)}</ul>}
    {page?.legacyCaseId&&<p>Ursprüngliche Fallkennung: {page.legacyCaseId}</p>}
    {loaded.stale&&<p role="alert">Die Liste wurde verändert. Stellen Sie Ihren verschlüsselten Entwurf wieder her. Ein alter Listenentwurf kann nach abgewiesenem Speicherversuch und ausdrücklichem Vergleich manuell zugeordnet werden.</p>}
    {loaded.receipt&&<p role="status">Auf dem Server bestätigt · Revision {loaded.receipt.revision}</p>}
    {result&&<aside role="alert"><p>{result.error.message}</p><p>Ihre Eingaben bleiben im Formular erhalten. Vorgang: {mutation}</p><a href={`/api/v2/cases/${page?.caseId}/care-receipts/${mutation}`} target="_blank" rel="noreferrer">Quittung prüfen</a> · <a href={`${base}/betreuung/${sid}?entry=${entry}`} target="_blank" rel="noreferrer">Aktuellen Stand vergleichen</a></aside>}
    {page&&spec&&<>
      {sid==='linked-calendar'&&<p>Termine werden hier als Entwurf gespeichert. Es werden keine Erinnerungen versendet und keine Kalender synchronisiert.</p>}
      {['linked-tasks','linked-deadlines'].includes(sid)&&<p>Dieser Eintrag ist eine Arbeitsliste. Erinnerungen werden hier noch nicht versandt.</p>}
      <p>{page.canWrite?'Bearbeitung erlaubt':'Nur Lesen erlaubt'} · Revision {page.revision}</p>
      {loaded.receipt?.result&&<p><a href={`${base}/betreuung/${loaded.receipt.result.section}?entry=ref:${loaded.receipt.result.identity}`}>Ergebnis der Fachaktion öffnen</a></p>}
      {page.totals&&<dl>{([['income','Einnahmen'],['expenses','Ausgaben'],['available','Verfügbar']] as const).map(([key,label])=><div key={key}><dt>{label} pro Monat</dt><dd>{page.totals![key]===null?'Nicht berechenbar – Bestandsbeträge prüfen':`${page.totals![key]} EUR`}</dd></div>)}</dl>}
      {page.record?.readOnlyReason&&<p role="status">{page.record.readOnlyReason}</p>}
      {loaded.receipt&&!loaded.receipt.result&&spec.list&&loaded.receipt.action!=='remove'&&<p><a href={link(`?entry=${careLink(loaded.receipt.entry,loaded.receipt.revision,sid,loaded.receipt.identity)}`)}>Gespeicherten Eintrag öffnen</a></p>}
      {!page.record&&!result?<><p>{page.total} Einträge</p><ul>{page.items.map(item=><li key={item.entry}><a href={link(`?entry=${item.entry}`)}>{item.label}</a></li>)}</ul>
        {page.next&&<p><a href={link(`?cursor=${page.next}`)}>Weitere Einträge</a></p>}{page.canWrite&&<p><a href={link("?entry=new")}>Eintrag hinzufügen</a></p>}</>
      :<form method="post" id="care-form" data-unsaved={result?'true':undefined}>
        <input type="hidden" name="csrf" value={loaded.csrf}/><input type="hidden" name="mutationId" value={mutation}/><input type="hidden" name="revision" value={draft?.revision??(loaded.stale&&loaded.target?.entryId.includes('@')?loaded.target.entryId.split('@')[1]:page.revision)}/><input type="hidden" name="entry" value={entry}/>
        {page.proposals&&<CareReportPreview key={mutation} page={draft?{...page,record:page.record?{...page.record,values:{...page.record.values,'meta.approvalId':draft['field.meta.approvalId']??page.record.values['meta.approvalId']}}:null}:page} disabled={!!result?.locked||loaded.stale}/>}
        {page.record?.extraFields!==0&&<p>Zusätzliche Bestandsangaben bleiben beim Speichern erhalten.</p>}
        {spec.fields.filter(field=>!page.reportSources||field.key!=='meta.approvalId').map(field=><CareFieldInput key={`${mutation}:${field.key}`} field={field} value={draft?.[`field.${field.key}`]??page.record?.values[field.key]} origin={page.record?.origins[field.key]?.source} disabled={!page.canWrite}/>)}
        {page.canWrite&&<><button name="action" value={entry==='new'?'add':'change'} disabled={result?.locked||loaded.stale}>Auf dem Server speichern</button>
          {entry!=='new'&&['planning','benefits','abilities'].includes(sid)&&<button name="action" value={sid==='planning'?'copy':sid==='benefits'?'import':'need'} disabled={result?.locked||loaded.stale}>{sid==='planning'?'Gespeicherten Eintrag kopieren':sid==='benefits'?'Gespeicherte Leistung in Einnahmen übernehmen':'Verknüpften Bedarf anlegen'}</button>}
          {sid==='planning'&&entry!=='new'&&<fieldset><legend>Eintrag aus der gespeicherten Planung anlegen</legend><label htmlFor="linked-target">Zielbereich</label><select id="linked-target" name="linkedTarget" defaultValue={draft?.linkedTarget??'approvals'}>{Object.entries(careLinkedSections).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button name="action" value="link" disabled={result?.locked||loaded.stale}>Verknüpften Facheintrag anlegen</button></fieldset>}
          {spec.list&&entry!=='new'&&<details><summary>Eintrag entfernen</summary><label><input type="checkbox" name="confirm" value="yes"/> Aus der aktuellen Liste entfernen; Historie erhalten</label><button name="action" value="remove" disabled={result?.locked||loaded.stale}>Entfernen bestätigen</button></details>}</>}
      </form>}
      {!basic&&page.canWrite&&page.record&&!result&&loaded.target&&<CareDraftTools key={`${page.caseId}:${sid}:${loaded.target.entryId}`} target={loaded.target} identity={loaded.draftIdentity} revision={loaded.stale&&loaded.target.entryId.includes('@')?Number(loaded.target.entryId.split('@')[1]):page.revision} base={careDraftValues(page)}/>}
      {page.linkedEntries&&<ul aria-label="Verknüpfte Facheinträge">{page.linkedEntries.map(item=><li key={item.section+item.entry}>{item.available?<a href={`${base}/betreuung/${item.section}?entry=${item.entry}`}>{item.label}</a>:<span>{item.label} · Eintrag nicht mehr verfügbar</span>}</li>)}</ul>}
      {sid==='planning'&&page.record&&!draft&&<CarePlanningLinks caseId={page.caseId} value={page.record.values.links}/>}
      {page.record&&entry!=='new'&&(!spec.list||sid==='documentation'||page.record.identity)&&<p><a href={link(`${base}/betreuung/${sid}/anlagen?entry=${encodeURIComponent(careLink(entry,page.revision,sid,page.record.identity))}`)}>Anlagen verwalten</a></p>}
      {!sid.startsWith('linked-')&&!sid.startsWith('report-')&&sid!=='documentation'&&<p><a href={`${base}/betreuung/${sid}/tabelle`}>Excel-Ausgabe und geprüfte Rückübernahme</a></p>}
      <p><a href={link(`${base}/betreuung/${sid}/verlauf`)}>Änderungshistorie öffnen</a></p>
      <nav aria-label="Betreuungsbereiche">{Object.entries(careAreas).map(([area,label])=><details key={area} open={area===spec.area}><summary>{label}</summary><ul>{careSections.filter(s=>s.area===area).map(s=><li key={s.id}><a href={s.area===spec.area?link(`${base}/betreuung/${s.id}`):`${base}/betreuung/${s.id}`}>{s.label}</a></li>)}</ul></details>)}</nav>
      {['gesundheit','wohnen','faehigkeiten','wuensche'].includes(spec.area)&&<p><a href={`${base}/betreuungsstand?area=${spec.area}`}>Fachübersicht mit Zeitraum öffnen</a></p>}
      <p><a href={`${base}/dokumentation`}>Falldokumentation</a> · <a href={`${base}/uebersicht`}>Fallübersicht</a></p>
    </>}
  </section>;
}
export {RouteError as ErrorBoundary} from '../route-error.tsx';
