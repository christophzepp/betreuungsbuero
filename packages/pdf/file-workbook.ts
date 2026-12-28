import {fileInvalid} from '@betreuungsbuero/contracts/files';
import {fileWorkbookCollections,type FileWorkbook} from '@betreuungsbuero/contracts/file-workbook';
import {textTable,tableEntries} from './text-table.ts';
import {tableZip} from './table-zip.ts';
import {workbookTextParts} from './workbook-sheet.ts';
import {readLegacyWorkbook} from './legacy-workbook.ts';
export async function fileWorkbook(model:FileWorkbook):Promise<Uint8Array>{
 const header=[['Dokumentnachweis',model.entry.value.name],['Dateikennung',model.entry.id,'Bereich',model.entry.scope],['Quellstand',String(model.revision),'Papierkorb',model.entry.deleted?'Ja':'Nein']],sheets:{name:string;rows:string[][]}[]=[];
 function fields(name:string,records:{id:string;value:Record<string,unknown>}[]){const rows=[...header,['Eintrag','Feld','Teil','Wert']];for(const r of records)for(const [key,value]of Object.entries(r.value))workbookTextParts(typeof value==='string'?value:JSON.stringify(value)).forEach((part,i)=>rows.push([r.id,key,String(i+1),part]));sheets.push({name,rows});}
 fields('Dateiangaben',[{id:model.entry.id,value:{...model.entry,...model.entry.value}}]);
 const labels={history:'Änderungsverlauf',versions:'Dateiversionen',annotations:'Anmerkungen',proposals:'Vorschläge'};
 for(const kind of fileWorkbookCollections)fields(labels[kind],model.collections[kind].map(r=>({id:String(kind==='history'?r.revision:r.id),value:r})));
 fields('Importquelle',model.source===null?[]:[{id:model.entry.id,value:{source:model.source}}]);
 sheets.push({name:'Gesamtnachweis',rows:[...header,['Datenart','Teil','JSON'],...workbookTextParts(JSON.stringify(model)).map((part,i)=>['file-workbook',String(i+1),part]),['Umfang','Metadaten, archivierte Formulardaten, gespeicherte Entwurfstexte, alle verfügbaren Verlaufseinträge, Versionen, Anmerkungen, Vorschläge und aufbewahrte Importquelle dieser einen Datei.'],['Grenzen','Originaldateibytes und erzeugte PDF-Anmerkungskopien sind nicht enthalten. Keine Importdatei, Gesamtsicherung oder Versandbestätigung. Eingeschränkte Verweise bleiben eingeschränkt.']]});
 const entries=tableEntries(await textTable(sheets[0].rows,'xlsx',sheets[0].name));
 for(let i=1;i<sheets.length;i++){const one=tableEntries(await textTable(sheets[i].rows,'xlsx',sheets[i].name)),id=i+1,path='xl/worksheets/sheet'+id+'.xml';entries.set(path,one.get('xl/worksheets/sheet1.xml')!);
  entries.set('xl/workbook.xml',Buffer.from(entries.get('xl/workbook.xml')!.toString().replace('</sheets>',`<sheet name="${sheets[i].name}" sheetId="${id}" r:id="rId${id}"/></sheets>`)));
  entries.set('xl/_rels/workbook.xml.rels',Buffer.from(entries.get('xl/_rels/workbook.xml.rels')!.toString().replace('</Relationships>',`<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${id}.xml"/></Relationships>`)));
  entries.set('[Content_Types].xml',Buffer.from(entries.get('[Content_Types].xml')!.toString().replace('</Types>',`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`)));
 }
 const result=tableZip([...entries].map(([name,data])=>({name,data})));if(result.length>8*1024*1024)throw fileInvalid('Die Arbeitsmappe überschreitet 8 MiB.');readLegacyWorkbook(result);return result;
}
