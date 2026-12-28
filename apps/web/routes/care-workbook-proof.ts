import {randomUUID} from 'node:crypto';
import type {LoaderFunctionArgs,ActionFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure,verifyWrite,readBody} from '@betreuungsbuero/http-context';
import {careWorkbookSections} from '@betreuungsbuero/contracts/care-legacy-export';
import {careTableSection} from '@betreuungsbuero/contracts/care-table';
import {careInvalid,careSection} from '@betreuungsbuero/contracts/care';
import {parseCareTable,tableCell,type CareTableCommand} from '@betreuungsbuero/contracts/care-table';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {caseListHtml} from '../case-list-html.ts';
import {esc,hidden} from '../finance-html.ts';
import {tableUpload} from '../table-upload.ts';
const back=(id:string,s:string)=>`<p><a href="/faelle/${esc(id)}/betreuung/${esc(s)}/tabelle">Zur Tabellenbearbeitung</a></p>`;
function section(id:string){if(!careWorkbookSections.includes(id))throw careInvalid('Für diesen Bereich ist kein Exportnachweis zugeordnet.');return careTableSection(id);}
function preview(c:CareTableCommand,csrf:string){const spec=section(c.section);return `<p>Geändert wird ausschließlich „${esc(spec.label)}“. Die folgenden Änderungen betreffen ${c.records.length} bestehende Einträge. Andere Abschnitte und zusätzliche Bestandsfelder bleiben erhalten. Änderungen in den formatierten Fachblättern werden über diesen Weg nicht übernommen.</p><ul>${c.records.flatMap(r=>Object.entries(r.changes).map(([key,value])=>`<li>${esc(r.entry||'Stammsatz')} · ${esc(spec.fields.find(f=>f.key===key)!.label)}: <pre>${esc(tableCell(value))}</pre></li>`)).join('')}</ul><form method="post">${hidden('csrf',csrf)}${hidden('command',JSON.stringify(c))}<button>Geprüfte Nachweisänderungen speichern</button></form>`;}
export async function loader({params,context}:LoaderFunctionArgs){const ctx=appContext(context),id=params.caseId!,sid=params.section!;try{
 const spec=section(sid),pages=await careContext(ctx).tablePages(ctx.actor,id,sid);
 return caseListHtml('Exportnachweis prüfen · '+spec.label,`<p>${esc(pages[0].title)} · Revision ${pages[0].revision}</p><p>Hier übernehmen Sie Änderungen im Blatt „Exportnachweis“ einer aktuellen Originalvorlagenausgabe, ausschließlich für „${esc(spec.label)}“. Bearbeiten Sie nur die JSON-Werte dieses Abschnitts. Text steht in Anführungszeichen; Listen, Ja/Nein-Werte und Zahlen behalten ihren JSON-Typ. Lange Werte werden nach ihrer Teilnummer zusammengesetzt.</p><p>Fallkennung, Revision, Feldnamen und Eintragskennungen müssen erhalten bleiben. Es werden keine Einträge hinzugefügt oder entfernt. Änderungen in anderen Blättern werden nicht übernommen. Nach jeder Speicherung benötigen Sie für weitere Änderungen einen neuen Export.</p>${pages.every(p=>p.canWrite)?`<form method="post" enctype="multipart/form-data">${hidden('csrf',ctx.csrf)}<label>Arbeitsmappe mit Exportnachweis <input type="file" name="workbook" accept=".xlsx" required></label><button>Nachweisänderungen prüfen</button></form>`:''}`+back(id,sid));
 }catch(e){const f=publicFailure(e,ctx);return caseListHtml('Exportnachweis nicht geprüft',`<p role="alert">${esc(f.body.message)}</p>`+back(id,sid),f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context),id=params.caseId!,sid=params.section!;let command:CareTableCommand|undefined;try{
 if(request.method!=='POST')throw careInvalid();section(sid);const s=careContext(ctx),type=request.headers.get('content-type')?.split(';')[0];
 if(type==='multipart/form-data'){
  verifyWrite(request,ctx,ctx.csrf);const form=await tableUpload(request);if([...form.keys()].sort().join(',')!=='csrf,workbook')throw careInvalid();verifyWrite(request,ctx,String(form.get('csrf')));const file=form.get('workbook');if(!file||typeof file==='string'||file.size>8*1024*1024)throw careInvalid();
  command=await s.workbookProofPreview(ctx.actor,id,sid,new Uint8Array(await file.arrayBuffer()),randomUUID());return caseListHtml('Nachweisänderungen prüfen',preview(command,ctx.csrf)+back(id,sid));
 }
 if(type!=='application/x-www-form-urlencoded')throw careInvalid();const form=new URLSearchParams(await readBody(request,4*1024*1024));if([...form.keys()].sort().join(',')!=='command,csrf')throw careInvalid();verifyWrite(request,ctx,form.get('csrf'));command=parseCareTable(parseJson(form.get('command')??''));if(command.caseId!==id||command.section!==sid)throw careInvalid();const receipt=await s.importTable(ctx.actor,command);
 return caseListHtml('Exportnachweis übernommen',`<p role="status">Auf dem Server bestätigt · Revision ${receipt.revision} · Vorgang ${receipt.mutationId}</p><form method="post">${hidden('csrf',ctx.csrf)}${hidden('command',JSON.stringify(command))}<button>Denselben Vorgang erneut prüfen</button></form>`+back(id,sid));
 }catch(e){const f=publicFailure(e,ctx);return caseListHtml('Nachweisänderungen erhalten',`<p role="alert">${esc(f.body.message)}</p>`+(command?`<p>Unbestätigter Vorgang ${esc(command.mutationId)}. Die geprüften Änderungen bleiben hier erhalten.</p>`+preview(command,ctx.csrf):'<p>Es wurde nichts übernommen. Ihre Datei bleibt unverändert.</p>')+back(id,sid),f.status);}
}
