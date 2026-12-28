import type {Shell} from '@betreuungsbuero/contracts/presentation';
import type {CasePage,CaseQuery} from '@betreuungsbuero/contracts/cases';
import {caseBatchItems,type caseBatch} from './case-batch.ts';
import {esc,hidden} from './finance-html.ts';
import {field,choice} from './scheduling-html.ts';
export type Batch=Awaited<ReturnType<typeof caseBatch>>;
export function caseListHtml(title:string,body:string,status=200,shell?:Shell,selector?:'/start'|'/arbeitsfaelle',origin?:string){
 // Only the configured site origin is eligible. Keep the image ban on all other pages.
 const icon=origin&&/^https?:\/\/[a-z0-9.-]+(?::[0-9]+)?$/.test(origin)&&new URL(origin).origin===origin
  ?origin+'/tab-symbol.svg':'';
 const iconLink=icon?'<link rel="icon" type="image/svg+xml" href="/tab-symbol.svg">':'';
 const policy="default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
  +(icon?'; img-src '+icon:'');
 const attrs=shell&&selector?` data-release="${esc(shell.release)}" data-presentation="${esc(shell.mode)}" data-legacy-editor="${shell.legacyEditor}"`:'';
 return new Response(`<!doctype html><html lang="de"${attrs}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Betreuungsbüro</title><link rel="stylesheet" href="/finanz-stil.css">${iconLink}</head><body><main${selector?` data-selector="${selector}"`:''}><header><a href="/start">Betreuungsbüro</a> · Arbeitsplatz</header><h1>${esc(title)}</h1>${body}</main></body></html>`,{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','content-security-policy':policy}});}
export function caseBatchHtml(batch:Batch,csrf:string){return `<section aria-label="Sammelauftrag"><h2>${batch.results.filter(r=>r.ok).length} von ${batch.results.length} Fällen bestätigt</h2><ul>${batch.results.map(r=>'<li>'+esc(r.title)+': '+esc(r.message)+'</li>').join('')}</ul><p>Jeder Fall wird einzeln bestätigt. Konflikte bleiben unverändert; vergleichen Sie diese Fälle vor einer neuen Änderung.</p><form method="post">${hidden('csrf',csrf)}${hidden('archived',batch.archived)}${batch.items.map(item=>hidden('item',item)).join('')}<button>Denselben Sammelauftrag erneut prüfen</button></form></section>`;}
export function caseListBody(page:CasePage,q:CaseQuery,csrf:string,batch:Batch|null,error:string|null,officeBank=false){
 const params=new URLSearchParams({q:q.q,state:q.state,year:q.year,limit:String(q.limit),sort:q.sort??'id',master:q.master??'all',content:q.content??'all',responsible:q.responsible??''}),current=new URLSearchParams(params),next=new URLSearchParams(params),items=caseBatchItems(page);if(q.cursor)current.set('cursor',q.cursor);if(page.next)next.set('cursor',page.next);
 let body='<nav><a href="/arbeitsfaelle">Geöffnete Arbeitsfälle</a><a href="/einstellungen">Einstellungen</a><a href="/konto">Mein Konto</a><a href="/buero/invoice">Bürofinanzen, Rechnungen, Fahrten und Qualifikationen</a>'+(officeBank?'<a href="/buero-bank">Bürokonten und Onlinebanking</a>':'')+'<a href="/dateien">Dateien, Editor und Posteingang</a><a href="/kommunikation">Kontakte und Kommunikation</a><a href="/betreuungsmonitor">Kontaktmonitor und Betreuungsübersicht</a></nav>';
 const expanded=q.responsible||q.year||(q.master??'all')!=='all'||(q.content??'all')!=='all';
 body+=`<form method="get" action="/start" class="case-find">${field('q','Name oder Aktenzeichen',q.q)}${choice('state','Fallbestand',q.state,[['active','Aktive Fälle'],['archived','Archivierte Fälle'],['all','Alle freigegebenen Fälle']])}${choice('sort','Sortierung',q.sort??'id',[['id','Fallkennung'],['name','Name A–Z'],['updated','Zuletzt bearbeitet'],['archived','Zuletzt archiviert']])}${hidden('limit',q.limit)}<button>Suchen</button>
 <details${expanded?' open':''}><summary>Weitere Filter${expanded?' · aktiv':''}</summary><div>${field('responsible','Zuständige Person (optional)',q.responsible??'')}${choice('master','Stammdaten',q.master??'all',[['all','Alle'],['filled','Mit Stammdaten'],['missing','Ohne Stammdaten']])}${choice('content','Dokumentation und Berichte',q.content??'all',[['all','Alle'],['filled','Mit Inhalten'],['empty','Ohne Inhalte'],['unknown','Ungeklärtes Altformat']])}${field('year','Archivjahr (optional)',q.year)}</div></details></form><p role="status">${page.total} freigegebene Treffer · ${page.items.length} in diesem Ausschnitt.</p>`;
 if(error)body+='<p role="alert">'+esc(error)+'</p>';
 if(batch)body+=caseBatchHtml(batch,csrf);
 if(page.canManage)body+='<p><a href="/fall-anlegen">Fall anlegen</a></p>';
 body+=`<form method="post">${hidden('csrf',csrf)}<ul aria-label="Fälle" class="case-results">${page.items.map(i=>`<li>${page.canManage&&i.canWrite?`<label class="batch-check"><input type="checkbox" name="item" aria-label="${esc(i.title)} auswählen" value="${esc(items[i.caseId])}"></label>`:''}<a href="/faelle/${i.caseId}/uebersicht">${esc(i.title)}</a><p>${esc(i.fileNumber||'Ohne Aktenzeichen')} · ${i.archivedAt?'Archiviert':'Aktiv'} · ${i.canWrite?'Bearbeitung erlaubt':'Nur Lesen'}</p></li>`).join('')}</ul>${page.canManage&&page.items.length?'<button name="archived" value="true">Ausgewählte Fälle archivieren</button><button name="archived" value="false">Ausgewählte Fälle wiederherstellen</button>':''}</form>`;
 if(!page.items.length)body+='<p>Keine passenden freigegebenen Fälle gefunden.</p>';
 return body+`<nav aria-label="Listenseiten"><a href="/start?${esc(params)}">Erster Ausschnitt</a>${page.next?`<a href="/start?${esc(next)}">Nächster Ausschnitt</a>`:''}</nav><p><a href="/api/v2/cases/export?${esc(current)}" download>Diesen Ausschnitt exportieren</a></p><p><a href="/aussendienst/">Außendienst öffnen</a></p>`;
}
