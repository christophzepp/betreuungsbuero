import {randomUUID} from 'node:crypto';
import type {LoaderFunctionArgs,ActionFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure,verifyWrite,readBody} from '@betreuungsbuero/http-context';
import {legacyCareSections,parseLegacyCareCommand,type LegacyCareCommand} from '@betreuungsbuero/contracts/care-legacy-table';
import {careInvalid,careSection} from '@betreuungsbuero/contracts/care';
import {tableCell} from '@betreuungsbuero/contracts/care-table';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {caseListHtml} from '../case-list-html.ts';
import {esc,hidden} from '../finance-html.ts';
import {tableUpload} from '../table-upload.ts';
const back=(id:string,s:string)=>`<p><a href="/faelle/${esc(id)}/betreuung/${esc(s)}">Zum Fachformular</a></p>`;
function preview(c:LegacyCareCommand,csrf:string){const spec=careSection(c.section);return `<p>${spec.list?`${c.records.length===1?'Ein neuer Eintrag wird':c.records.length+' neue Einträge werden'} angelegt. Bereits vorhandene Listeneinträge bleiben bestehen. Prüfen Sie insbesondere, ob diese Einträge schon vorhanden sind.`:'Die folgenden befüllten Angaben ersetzen die jeweiligen Werte im Fachformular. Leere Vorlagenfelder ändern nichts.'} Übernommen werden ausschließlich die unten aufgeführten Felder. Zusätzliche Spalten und andere Fachbereiche der Arbeitsmappe bleiben unberührt.</p><ol>${c.records.map(r=>'<li><dl>'+Object.entries(r).map(([key,value])=>`<dt>${esc(spec.fields.find(f=>f.key===key)!.label)}</dt><dd><pre>${esc(tableCell(value))}</pre></dd>`).join('')+'</dl></li>').join('')}</ol><form method="post">${hidden('csrf',csrf)}${hidden('command',JSON.stringify(c))}<button>Geprüfte Angaben übernehmen</button></form>`;}
function section(id:string){if(!legacyCareSections.includes(id))throw careInvalid('Für diesen Fachbereich ist kein ursprüngliches Importformat zugeordnet.');return careSection(id);}
export async function loader({params,context}:LoaderFunctionArgs){const ctx=appContext(context),id=params.caseId!,sid=params.section!;try{const spec=section(sid),page=await careContext(ctx).read(ctx.actor,id,sid);
 return caseListHtml('Ursprüngliche Excel-Datei · '+spec.label,`<p>${esc(page.title)} · Revision ${page.revision}</p><p>Wählen Sie die ursprüngliche Stammdaten-Arbeitsmappe. Es werden ausschließlich befüllte Angaben für „${esc(spec.label)}“ zur Prüfung angeboten. Die übrigen Blätter bleiben unberührt. Formeln in Importfeldern werden abgewiesen. Bei Listen werden neue Einträge angelegt; vorhandene Einträge werden nicht anhand ihrer Zeilennummer überschrieben.</p>${page.canWrite?`<form method="post" enctype="multipart/form-data">${hidden('csrf',ctx.csrf)}<label>Ursprüngliche Excel-Arbeitsmappe <input type="file" name="workbook" accept=".xlsx" required></label><button>Angaben prüfen</button></form>`:''}`+back(id,sid));
 }catch(e){const f=publicFailure(e,ctx);return caseListHtml('Arbeitsmappe prüfen',`<p role="alert">${esc(f.body.message)}</p>`+back(id,sid),f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context),id=params.caseId!,sid=params.section!;let command:LegacyCareCommand|undefined;try{
 if(request.method!=='POST')throw careInvalid();section(sid);const s=careContext(ctx),type=request.headers.get('content-type')?.split(';')[0];
 if(type==='multipart/form-data'){
  verifyWrite(request,ctx,ctx.csrf);const form=await tableUpload(request);if([...form.keys()].sort().join(',')!=='csrf,workbook')throw careInvalid();verifyWrite(request,ctx,String(form.get('csrf')));const file=form.get('workbook');if(!file||typeof file==='string'||file.size>8*1024*1024)throw careInvalid();
  command=await s.legacyTablePreview(ctx.actor,id,sid,new Uint8Array(await file.arrayBuffer()),randomUUID());return caseListHtml('Ursprüngliche Angaben prüfen',preview(command,ctx.csrf)+back(id,sid));
 }
 if(type!=='application/x-www-form-urlencoded')throw careInvalid();const form=new URLSearchParams(await readBody(request,4*1024*1024));if([...form.keys()].sort().join(',')!=='command,csrf')throw careInvalid();verifyWrite(request,ctx,form.get('csrf'));command=parseLegacyCareCommand(parseJson(form.get('command')??''));if(command.caseId!==id||command.section!==sid)throw careInvalid();const receipt=await s.importLegacyTable(ctx.actor,command);
 return caseListHtml('Angaben übernommen',`<p role="status">Auf dem Server bestätigt · Revision ${receipt.revision} · Vorgang ${receipt.mutationId}</p><form method="post">${hidden('csrf',ctx.csrf)}${hidden('command',JSON.stringify(command))}<button>Denselben Vorgang erneut prüfen</button></form>`+back(id,sid));
 }catch(e){const f=publicFailure(e,ctx);return caseListHtml('Angaben erhalten',`<p role="alert">${esc(f.body.message)}</p>`+(command?`<p>Unbestätigter Vorgang ${esc(command.mutationId)}. Die geprüften Angaben bleiben hier erhalten.</p>`+preview(command,ctx.csrf):'<p>Es wurde nichts übernommen. Ihre ursprüngliche Datei bleibt unverändert.</p>')+back(id,sid),f.status);}
}
