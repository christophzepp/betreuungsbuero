import {restoreForm,readHibiscusReview,reviewHibiscus} from '../finance-bank-restore.ts';
import {HibiscusReview} from '@betreuungsbuero/contracts/finance-statement';
import {bankExport,exportLinks,periodLinks} from '../bank-export.ts';
import {debtImportHtml} from '../finance-debt-import-html.ts';
import {debtOverviewHtml} from '../finance-overview-html.ts';
import {assignmentForm} from '../finance-assignment-html.ts';
import {financeQuery,financeQueryKeys} from '@betreuungsbuero/contracts/finance-query';
import {randomUUID} from 'node:crypto';
import {redirect,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure,verifyWrite,readBody} from '@betreuungsbuero/http-context';
import {financeSection,financeInvalid,type FinancePage} from '@betreuungsbuero/contracts/finance';
import {Fault} from '@betreuungsbuero/contracts';
import {formRevision,uuidPattern} from '@betreuungsbuero/contracts/values';
import {financeBody,financeHtml,esc,display,hidden} from '../finance-html.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const s=financeContext(ctx),q=new URL(request.url).searchParams,id=params.caseId!,section=params.section!;
 if([...q.keys()].some(k=>!['parent','entry','cursor','mutation',...financeQueryKeys,...(section==='bank'?['from','through','export']:[])].includes(k)||q.getAll(k).length!==1))throw financeInvalid();

 if(section==='debt-import')return financeHtml(ctx,'Vermögensschuld übernehmen',debtImportHtml(await s.debtSources(ctx.actor,id),ctx.csrf));
 if(section==='debt-overview'){await s.read(ctx.actor,id,'debts');const query=financeQuery(Object.fromEntries(financeQueryKeys.filter(k=>q.has(k)).map(k=>[k,q.get(k)])));return financeHtml(ctx,'Schuldenübersicht aller zugänglichen Fälle',debtOverviewHtml(await s.overview(ctx.actor,query,q.get('cursor')??''),query));}
 if(section==='assignments'){
  const page=await s.read(ctx.actor,id,'accounts','','',q.get('cursor')??'0');
  const list=ctx.fints?`<h2>Direkt mit FinTS verbinden</h2><p>Wählen Sie ein Fallkonto. Die App prüft die IBAN mit der Bank und zeigt die Zuordnung zur Bestätigung an.</p>
   <ul>${page.items.map(a=>`<li><a href="/faelle/${id}/onlinebanking?entry=${encodeURIComponent(a.entry.split('@')[0])}">${esc(a.label)}</a></li>`).join('')}</ul>
   ${page.next?`<a href="?cursor=${encodeURIComponent(page.next)}">Weitere Konten</a>`:''}
   <p><a href="/faelle/${id}/finanzen/accounts?entry=new">Fallkonto erfassen</a></p>`:'';
  return financeHtml(ctx,'Kontozuordnung',page.canWrite?list+(s.hasAccountProvider?'<h2>Hibiscus</h2>'+assignmentForm(id,page.revision,ctx.csrf):list?'':'<p>Für die Kontozuordnung zuerst eine Bankanbindung einrichten.</p>'):'<p role="alert">Für Kontozuordnungen fehlt die Berechtigung.</p>',page.canWrite?200:403);}
 if(section==='bank'){
  const entry=q.get('entry')??'',page=await s.read(ctx.actor,id,'accounts','',entry);
  const from=q.get('from')??'',through=q.get('through')??'',cursor=q.get('cursor')??'';
  if(q.has('from')!==q.has('through')||q.has('from')&&(!from||!through))throw financeInvalid('Bitte beide Grenzen des Buchungszeitraums eingeben.');
  const {rows,next}=await s.bookingHistory(ctx.actor,id,entry,{from:from||'0001-01-01',through:through||'9999-12-31'},cursor);
  if(q.has('export'))return await bankExport(ctx,q.get('export')!,'Kontoumsätze · '+String(page.record?.values.iban??''),{transactions:rows},id,page.revision);
  const link=new URLSearchParams({entry,...(from?{from,through}:{}),cursor:next??''});
  const direct=!!page.record?.values.fintsIban||String(page.record?.values.providerKey??'').startsWith('fints:');
  const sync=direct?`<p><a href="/faelle/${id}/onlinebanking?entry=${encodeURIComponent(entry)}">Neue Umsätze über FinTS abrufen</a></p>`:
   `<form method="post" action="/faelle/${id}/finanzen/bank">${hidden('csrf',ctx.csrf)}${hidden('mutationId',randomUUID())}${hidden('revision',page.revision)}${hidden('entry',entry)}<label>Buchungen ab (optional)<input type="date" name="from"></label><label>Buchungen bis (optional)<input type="date" name="through"></label><button>Kontobuchungen synchronisieren</button></form>`;
  return financeHtml(ctx,'Kontobuchungen',`<div class="fints"><p>${esc(page.title)} · ${esc(page.record?.values.iban)} · Revision ${page.revision}</p>
   ${page.canWrite?sync:''}${restoreForm(page,entry,ctx.csrf,s.hasAccountProvider)}
   ${entry.startsWith('ref:')?`<p><a href="/faelle/${id}/rechnungslegung?account=${encodeURIComponent(entry.slice(4))}${from?'&amp;from='+esc(from)+'&amp;through='+esc(through):''}">Für die Rechnungslegung auswählen</a></p>`:''}<form method="get">${hidden('entry',entry)}<h2>Gespeicherte Umsätze filtern</h2>
   <div class="parts"><label>Gebucht von<input type="date" required name="from" value="${esc(from)}"></label><label>Gebucht bis<input type="date" required name="through" value="${esc(through)}"></label></div>
   <button>Zeitraum anzeigen</button> <a href="?entry=${encodeURIComponent(entry)}">Alle Buchungen</a></form>
   ${rows.length?exportLinks(q)+periodLinks(id,false,entry,from,through):''}${!rows.length?'<p>Keine gespeicherten Buchungen für diese Auswahl.</p>':''}
   <ol>${rows.map(r=>`<li><div><strong>${esc(r.counterparty||'Buchung')}</strong><span class="amount">${esc(r.amount.replace('.',','))} EUR</span></div>
    ${esc(r.bookingDate.split('-').reverse().join('.'))} · Wertstellung ${esc(r.valueDate.split('-').reverse().join('.'))}<p>${esc(r.purpose)}</p><small>Buchungskennung: ${esc(r.id)}</small>${page.canWrite&&r.amount.startsWith('-')?`<form method="post" action="/faelle/${id}/bankzuordnung">${hidden('csrf',ctx.csrf)}${hidden('entry',entry)}${hidden('sourceId',r.id)}${hidden('revision',page.revision)}${hidden('action','preview')}<button>Schuld zuordnen oder Zuordnung prüfen</button></form>`:''}</li>`).join('')}</ol>
   ${next?`<a href="?${esc(link.toString())}">Weitere Buchungen</a>`:''}<p><a href="/faelle/${id}/finanzen/accounts">Bankkonten</a></p></div>`);
 }
 if(section==='history'){const rows=await s.history(ctx.actor,id,Number(q.get('cursor')??0));return financeHtml(ctx,'Änderungsverlauf',`<ul>${rows.map(r=>`<li>Revision ${r.revision} · ${esc(r.at)} · ${esc(r.actor)} · ${esc(r.section)}<p>${esc(r.reason)}</p><dl>${r.changes.map(c=>`<dt>${esc(c.label)}</dt><dd>${esc(display(c.before))} → ${esc(display(c.after))}</dd>`).join('')}</dl></li>`).join('')}</ul>${rows.length===20?`<a href="?cursor=${rows.at(-1)!.revision}">Ältere Änderungen</a>`:''}<p><a href="/faelle/${id}/finanzen/cash">Fallfinanzen</a></p>`);}
 if(section==='snapshots'){const page=await s.read(ctx.actor,id,'assets-begin'),rows=await s.snapshots(ctx.actor,id,q.get('cursor')??'');return financeHtml(ctx,'Vermögensschnappschüsse',`${page.canWrite?`<form method="post">${hidden('csrf',ctx.csrf)}${hidden('mutationId',randomUUID())}${hidden('revision',page.revision)}<p>Bitte prüfen: Die erfassten Vermögenswerte müssen für den gewählten Stichtag gelten. Das Kassenbuch berücksichtigt Buchungen bis zu diesem Datum.</p><label>Stichtag<input type="date" name="day" required></label><label>Bezeichnung<input name="label" required></label><button>Schnappschuss festschreiben</button></form>`:''}${rows.map(r=>`<article><h2>${esc(r.label)}</h2>${r.bankFrom?`<p><a href="/faelle/${id}/rechnungslegung?snapshot=${r.id}">Rechnungslegung mit Bankkonten ab ${esc(r.bankFrom)} öffnen</a></p>`:''}<p>Stichtag ${esc(r.day)} · Quellrevision ${r.revision}</p><dl>${Object.entries(r.totals).map(([k,v])=>`<dt>${esc(financeSection(k).label)}</dt><dd>${esc(v)} EUR</dd>`).join('')}</dl><a href="/api/v2/cases/${id}/finance-snapshots/${r.id}">Schnappschuss als JSON</a> · <a href="/api/v2/cases/${id}/finance-snapshots/${r.id}?format=template">Finanzdaten für Rechnungslegung und Vermögensverzeichnis</a> · <a href="/api/v2/cases/${id}/finance-snapshots/${r.id}?format=pdf">Vermögensaufstellung als PDF</a> · <a href="/api/v2/cases/${id}/finance-snapshots/${r.id}?format=pdf&kind=cash">Kassenbuch als PDF</a><p><a href="/faelle/${id}/pdf-ausgaben?template=tpl_v159_asset_inventory&source=finance:${r.id}:begin">Vermögensverzeichnis als versionierte PDF-Ausgabe</a> · <a href="/faelle/${id}/pdf-ausgaben?template=tpl_v159_accounting&source=finance:${r.id}:end">${r.bankFrom?'Rechnungslegung mit Bankkonten':'Rechnungslegung der Handkasse'} als versionierte PDF-Ausgabe</a></p><p>${(['assets','cash'] as const).map(kind=>['xlsx','ods','csv'].map(format=>`<a href="/api/v2/cases/${id}/finance-snapshots/${r.id}?format=${format}&kind=${kind}">${kind==='assets'?'Vermögen':'Kassenbuch'} als ${format.toUpperCase()}</a>`).join(' · ')).join('<br>')}</p></article>`).join('')}${rows.length===10?`<a href="?cursor=${rows.at(-1)!.id}">Weitere Schnappschüsse</a>`:''}<p><a href="/faelle/${id}/finanzen/cash">Fallfinanzen</a></p>`);}
 const page=await s.read(ctx.actor,id,section,q.get('parent')??'',q.get('entry')??'',q.get('cursor')??'0',Object.fromEntries(financeQueryKeys.filter(k=>q.has(k)).map(k=>[k,q.get(k)]))),receipt=q.has('mutation')?await s.receipt(ctx.actor,id,q.get('mutation')!):null;
 return financeHtml(ctx,financeSection(section).label,(receipt?'<p role="status">Auf dem Server bestätigt.</p>':'')+financeBody(page,ctx.csrf,randomUUID(),undefined,false,!!ctx.fints));
 }catch(error){const f=publicFailure(error,ctx);return financeHtml(ctx,'Fallfinanzen',`<p role="alert">${esc(f.body.message)}</p>`,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);let draft:Record<string,string>|undefined,page:FinancePage|undefined;try{
 if(request.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','POST erforderlich.');if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')throw new Fault(415,'CONTENT_TYPE','Formular erforderlich.');
 const form=new URLSearchParams(await readBody(request,100000));if([...form.keys()].some(k=>form.getAll(k).length!==1))throw financeInvalid();draft=Object.fromEntries(form);verifyWrite(request,ctx,form.get('csrf'));
 const service=financeContext(ctx),caseId=params.caseId!,section=params.section!,expectedRevision=formRevision(form.get('revision')??''),mutationId=form.get('mutationId')??'';
 if(expectedRevision===null)throw financeInvalid();
 if(section==='debt-import'){if([...form.keys()].some(k=>!['csrf','revision','mutationId','begin','end','creditor','day','reason'].includes(k)))throw financeInvalid();const receipt=await service.importDebt(ctx.actor,{caseId,mutationId,expectedRevision,begin:form.get('begin')??'',end:form.get('end')??'',creditor:form.get('creditor')??'',day:form.get('day')??'',reason:form.get('reason')??''});return redirect(`/faelle/${caseId}/finanzen/debts?mutation=${receipt.mutationId}`);}
 if(section==='assignments'){
  if([...form.keys()].some(k=>!['csrf','revision','mutationId','action','entry','providerAccountKey','reason'].includes(k)))throw financeInvalid();
  if(form.get('action')==='preview'){const result=await service.assignments(ctx.actor,caseId,expectedRevision);return financeHtml(ctx,'Kontozuordnung',assignmentForm(caseId,result.revision,ctx.csrf,result.items));}
  if(form.get('action')!=='confirm')throw financeInvalid();
  const receipt=await service.assign(ctx.actor,{caseId,expectedRevision,mutationId,entry:form.get('entry')??'',providerAccountKey:form.get('providerAccountKey')??'',reason:form.get('reason')??''});
  return redirect(`/faelle/${caseId}/finanzen/accounts?mutation=${receipt.mutationId}`);
 }
 if(section==='bank'){
  const entry=form.get('entry')??'',base=['csrf','revision','mutationId','entry'],command={caseId,expectedRevision,mutationId,entry};
  if(form.get('action')==='restore'){
   if([...form.keys()].some(k=>![...base,'action','confirm'].includes(k))||form.get('confirm')!=='yes')throw financeInvalid('Bitte den Wechsel ausdrücklich bestätigen.');
   const receipt=await service.restoreHibiscus(ctx.actor,command);
   return redirect(`/faelle/${caseId}/finanzen/accounts?mutation=${receipt.mutationId}`,303);
  }
  if([...form.keys()].some(k=>![...base,'from','through','digest','decisions','answer'].includes(k)))throw financeInvalid();
  const review=readHibiscusReview(form);
  try{await service.sync(ctx.actor,{...command,...(form.get('from')||form.get('through')?{window:{from:form.get('from')??'',through:form.get('through')??''}}:{})},review);}
  catch(e){if(e instanceof HibiscusReview)return financeHtml(ctx,'Hibiscus-Umsätze prüfen',reviewHibiscus(form,e,review));throw e;}
  return redirect(`/faelle/${caseId}/finanzen/bank?entry=${encodeURIComponent(entry)}`);
 }
 if(section==='snapshots'){if([...form.keys()].some(k=>!['csrf','revision','mutationId','day','label'].includes(k)))throw financeInvalid();await service.snapshot(ctx.actor,{caseId,expectedRevision,mutationId,day:form.get('day')??'',label:form.get('label')??''});return redirect(`/faelle/${caseId}/finanzen/snapshots`);}
 if(expectedRevision===null)throw financeInvalid();
 const parent=form.get('parent')??'',entry=form.get('entry')??'',spec=financeSection(section);
 if([...form.keys()].some(k=>!['csrf','revision','mutationId','parent','entry','reason','action','confirm','through','receiptPage',...spec.fields.filter(f=>f.key!=='fintsIban').map(f=>'field.'+f.key)].includes(k)))throw financeInvalid();
 page=await service.read(ctx.actor,caseId,section,parent,entry,'0',{receiptAfter:form.get('receiptPage')??''});if(page.revision!==expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Ihre Eingaben bleiben erhalten.');
 if(form.has('receiptPage'))return financeHtml(ctx,'Beleg auswählen','<p role="status">Belegauswahl aktualisiert. Ihre Eingaben sind noch nicht gespeichert.</p>'+financeBody(page,ctx.csrf,mutationId,draft));
 const action=form.get('action'),changes:Record<string,string|boolean>={};
 if(action==='remove'){if(form.get('confirm')!=='yes')throw financeInvalid('Bitte das Entfernen bestätigen.');}
 else if(action==='series')changes.through=form.get('through')??'';
 else for(const f of page.fields){const raw=f.kind==='flag'?form.has('field.'+f.key):form.get('field.'+f.key)??'';if(entry!=='new'&&f.kind==='flag'&&!raw&&display(page.record?.values[f.key])!=='true')continue;if(entry==='new'||display(raw)!==display(page.record?.values[f.key]))changes[f.key]=raw;}
 const receipt=await service.change(ctx.actor,{caseId,expectedRevision,mutationId,section,parent,entry,action,changes,reason:form.get('reason')??''});
 return redirect(`/faelle/${caseId}/finanzen/${section}?parent=${encodeURIComponent(parent)}&mutation=${receipt.mutationId}`);
 }catch(error){const f=publicFailure(error,ctx);let retained='';
  // Echo only the user's submitted fields after authentication/permission failure; never load inaccessible case data.
  if(!page&&draft&&uuidPattern.test(params.caseId??'')){try{const spec=financeSection(params.section!);page={caseId:params.caseId!,title:'Ihre ungespeicherten Eingaben',revision:formRevision(draft.revision)??1,canWrite:false,section:spec.id,parent:draft.parent??'',fields:spec.fields.filter(f=>f.key!=='fintsIban'),items:[],record:{entry:draft.entry??'new',legacyId:null,readOnly:false,values:{}},next:null,total:0,totals:{}};}catch{/* Special forms have no finance section. */}
   if(params.section==='debt-import')retained=`<p>Ihre ungespeicherte Übernahme:</p><dl>${['begin','end','creditor','day'].map(k=>`<dt>${esc(({begin:'Anfangsposition',end:'Abschlussposition',creditor:'Gläubiger',day:'Übernahmedatum'} as Record<string,string>)[k])}</dt><dd>${esc(draft?.[k])}</dd>`).join('')}</dl>`;
   if(params.section==='snapshots')retained=`<p>Ungespeicherter Stichtag: ${esc(draft.day)}</p><p>Ungespeicherte Bezeichnung: ${esc(draft.label)}</p>`;
  }
  if(page)retained=financeBody(page,ctx.csrf,draft?.mutationId??'',draft,[403,409,412,503].includes(f.status));
  if(draft?.reason)retained+=`<p>Ihre Begründung: ${esc(draft.reason)}</p>`;
  if(draft&&uuidPattern.test(params.caseId??'')&&uuidPattern.test(draft.mutationId??''))retained+=`<p><a href="/api/v2/cases/${params.caseId}/finance-receipts/${draft.mutationId}">Speicherquittung prüfen</a></p>`;
  return financeHtml(ctx,'Finanzangaben prüfen',`<p role="alert">${esc(f.body.message)}</p>`+retained,f.status);
 }}
