import {careInvalid,careSection} from '@betreuungsbuero/contracts/care';
import {legacyCareSections} from '@betreuungsbuero/contracts/care-legacy-table';
import type {LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
import {careProofEntry} from '@betreuungsbuero/contracts/care-workbook-proof';
import {column,xmlText} from './legacy-sheet-editor.ts';
function chunks(s:string){const result:string[]=[];for(let start=0;start<s.length;){let end=Math.min(start+30000,s.length);if(end<s.length&&/[\uD800-\uDBFF]/.test(s[end-1]))end--;result.push(s.slice(start,end));start=end;}return result.length?result:[''];}
/** A readable companion to the preserved template; edits are accepted only through the checked proof sheet. */
export function appendCareExtraSheet(entries:Map<string,Buffer>,model:LegacyCareExport){
 const rows:string[][]=[['Weitere Betreuungsbereiche'],['Ansicht des eingefrorenen Fallstands. Änderungen ausschließlich über Fachformular oder freigegebene Nachweisprüfung.'],['Fall',model.caseId,'Revision',String(model.revision)],['Bereich','Eintrag','Feld','Typ','Teil','Wert','Eintragsrevision']];
 for(const part of model.sections){if(legacyCareSections.includes(part.id))continue;const spec=careSection(part.id);
  if(!part.pages.length)rows.push([spec.label,'','Keine Einträge','', '', '']);
  for(const page of part.pages){if(!page.record)throw careInvalid('Ein Fachabschnitt enthält keinen gelesenen Eintrag.');const entry=careProofEntry(page);
   for(const [key,value]of Object.entries(page.record.values)){const field=spec.fields.find(f=>f.key===key);if(!field)throw careInvalid('Unbekanntes Ausgabefeld: '+key);const kind=value===null?'null':Array.isArray(value)||typeof value==='object'?'JSON':typeof value,display=value===null?'Nicht belegt':typeof value==='string'?value:JSON.stringify(value);
    chunks(display).forEach((text,index)=>rows.push([spec.label,entry,field.label,kind,String(index+1),text,String(page.revision)]));
   }
  }
 }
 if(rows.length>50000)throw careInvalid('Das zusätzliche Tabellenblatt überschreitet 50.000 Zeilen.');
 const name='Weitere Betreuungsbereiche',path='xl/worksheets/care-extra.xml',id='careExtra',main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const xml=`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="2" width="40" customWidth="1"/><col min="3" max="3" width="34" customWidth="1"/><col min="4" max="5" width="10" customWidth="1"/><col min="6" max="6" width="80" customWidth="1"/></cols><sheetData>${rows.map((r,i)=>`<row r="${i+1}">${r.map((v,c)=>`<c r="${column(c+1)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${xmlText(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData><autoFilter ref="A4:G${Math.max(4,rows.length)}"/></worksheet>`;
 entries.set(path,Buffer.from(xml));entries.set('xl/workbook.xml',Buffer.from(entries.get('xl/workbook.xml')!.toString().replace('</sheets>',`<sheet name="${name}" sheetId="999" r:id="${id}"/></sheets>`)));
 entries.set('xl/_rels/workbook.xml.rels',Buffer.from(entries.get('xl/_rels/workbook.xml.rels')!.toString().replace('</Relationships>',`<Relationship Id="${id}" Type="${rel}/worksheet" Target="worksheets/care-extra.xml"/></Relationships>`)));
 entries.set('[Content_Types].xml',Buffer.from(entries.get('[Content_Types].xml')!.toString().replace('</Types>',`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`)));
}
