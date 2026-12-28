import {appendCareHistorySheets} from './care-workbook-history.ts';
import {writeLegacyFinance,appendFinanceSheets} from './legacy-finance-export.ts';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {careInvalid,careSection} from '@betreuungsbuero/contracts/care';
import {legacyCareGrids,legacyGridHeader} from '@betreuungsbuero/contracts/care-legacy-map';
import {legacyCareSections,type LegacyCell} from '@betreuungsbuero/contracts/care-legacy-table';
import {directives} from '@betreuungsbuero/contracts/care-master';
import {careWorkbookSections,type LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
import {appendCareExtraSheet} from './legacy-workbook-extra.ts';
import {careProofEntry} from '@betreuungsbuero/contracts/care-workbook-proof';
import {readLegacyWorkbook} from './legacy-workbook.ts';
import {tableEntries} from './text-table.ts';
import {tableZip} from './table-zip.ts';
import {LegacyDateStyles} from './legacy-date-styles.ts';
import {writeLegacySpecial,prepareLegacySpecial} from './legacy-care-special.ts';
import {LegacySheetEditor,xmlText,column} from './legacy-sheet-editor.ts';
const templateHash='cc0483a2b395f318db34b48ff3be00b3fa5a6a3d76e6aee055fefa6db2ddf5ed';
const normalized=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]/g,'');
const same=(a:string,b:string)=>normalized(a)===normalized(b);
const text=(v:unknown)=>v===undefined||v===null?'':Array.isArray(v)&&v.every(x=>typeof x==='string')?v.join('\n'):typeof v==='boolean'?v?'Ja':'Nein':typeof v==='string'||typeof v==='number'?String(v):JSON.stringify(v);
function parts(value:string){const out:string[]=[];for(let at=0;at<value.length;){let end=Math.min(value.length,at+30000);if(end<value.length&&/[\uD800-\uDBFF]/.test(value[end-1]))end--;out.push(value.slice(at,end));at=end;}return out;}
export async function legacyCareExport(model:LegacyCareExport):Promise<Uint8Array>{
 const original=await readFile(new URL('../../assets/resources/objects/'+templateHash+'/Stammdaten_blank.xlsx',import.meta.url));
 if(createHash('sha256').update(original).digest('hex')!==templateHash)throw Error('WORKBOOK_TEMPLATE_CHANGED');
 const entries=tableEntries(original),dates=new LegacyDateStyles(entries.get('xl/styles.xml')!.toString()),book=readLegacyWorkbook(original),editors=new Map<string,LegacySheetEditor>();
 if(model.sections.length!==careWorkbookSections.length||careWorkbookSections.some(id=>model.sections.filter(s=>s.id===id).length!==1))throw careInvalid('Unvollständiger Arbeitsmappenstand.');
 const sheet=(name:string)=>{const i=book.sheets.findIndex(s=>same(s.name,name));if(i<0)throw Error('WORKBOOK_SHEET');const path=`xl/worksheets/sheet${i+1}.xml`;if(!editors.has(path))editors.set(path,new LegacySheetEditor(entries.get(path)!.toString()));return {rows:book.sheets[i].rows,writer:editors.get(path)!};};
 if(model.finance&&(model.finance.caseId!==model.caseId||model.finance.revision!==model.revision))throw careInvalid('Finanzstand gehört nicht zur Betreuungsmappe.');
 const note:string[][]=[['Betreuungsbüro – Exportnachweis','care-original-workbook.v1'],['Fallkennung',model.caseId],['Revision',String(model.revision)],['Fall',model.title],['Umfang',`${careWorkbookSections.length} Betreuungsabschnitte; weitere Bereiche auf einem Zusatzblatt. ${model.finance?'Finanzangaben einschließlich Historie und lokal vorhandenen Bankbuchungen ergänzt.':'Getrennte AP16-Finanzdaten sind nicht enthalten.'} AP21-Organisationsdaten bleiben außerhalb dieses Exports. Keine Bürosicherung.`],['Angaben','Alle über diesen Export gelesenen Fachfelder stehen unten als JSON, bei langen Werten in fortlaufenden Teilen. Werte ohne Vorlagenspalte bleiben hier lesbar. Dokumentationen haben eigene Revisionen, die im Zusatzblatt stehen.'],['Abschnitt','Eintrag','Feld','Teil','JSON']];
 for(const part of model.sections){
  const spec=careSection(part.id),records=part.pages.map(p=>{if(p.caseId!==model.caseId||(part.id!=='documentation'&&p.revision!==model.revision)||p.section!==part.id||!p.record)throw careInvalid('Arbeitsmappenstand hat sich geändert.');return p.record!.values;});
  if(records.length>100||!spec.list&&records.length!==1)throw careInvalid('Arbeitsmappe ist zu umfangreich.');const scalar=records[0]??{};
  part.pages.forEach(p=>Object.entries(p.record!.values).forEach(([key,value])=>parts(JSON.stringify(value)).forEach((piece,index)=>note.push([part.id,careProofEntry(p),key,String(index+1),piece]))));
  function put(writer:LegacySheetEditor,row:number,col:number,key:string,values:Record<string,unknown>){
   const field=spec.fields.find(f=>f.key===key);if(!field)throw Error('WORKBOOK_FIELD');const value=values[key];
   if(field.kind==='date'&&typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='1900-01-01'){
    const days=(Date.parse(value+'T00:00:00Z')-Date.UTC(1899,11,31))/86400000;writer.set(row,col,String(days+(value>='1900-03-01'?1:0)),true,dates.date(writer.styleAt(row,col)));
   }else{const output=text(value);if(output.length>32767)throw careInvalid('Das Vorlagenfeld „'+field.label+'“ überschreitet die Excel-Grenze von 32.767 Zeichen.');writer.set(row,col,output);}
  }
  prepareLegacySpecial(part.id,sheet);
  for(const grid of legacyCareGrids[part.id]??[]){
   const {rows,writer}=sheet(grid.sheet),start=legacyGridHeader(rows,grid),head=rows[start];
   const columns=Object.entries(grid.fields).flatMap(([key,aliases])=>{const cols=head.flatMap((c,i)=>c&&aliases.some(a=>same(a,c.text))?[i]:[]);if(cols.length>1)throw Error('WORKBOOK_COLUMN: '+key);return cols.length?[{key,col:cols[0]+1}]:[];});
   const projected=(values:Record<string,unknown>)=>Object.fromEntries(Object.entries(values).map(([key,value])=>[key,grid.json?.includes(key)&&value!==null?JSON.stringify(value):grid.labels?.[key]?.[String(value)]??value]));
   if(grid.list){
    let end=rows.length;if(grid.end){end=rows.findIndex((r,i)=>i>start&&r?.[0]&&grid.end!.some(label=>normalized(r[0].text).includes(normalized(label))));if(end<0)throw Error('WORKBOOK_END');}
    const capacity=end-start-1,more=Math.max(0,records.length-capacity);if(more){writer.insert(end+1,more,start+2);rows.splice(end,0,...Array.from({length:more},()=>[] as LegacyCell[]));}
    records.forEach((record,i)=>{for(const {key,col} of columns)put(writer,start+2+i,col,key,projected(record));});
   }else{const found=grid.rowLabel?rows.flatMap((r,i)=>i>start&&r?.[0]&&same(r[0].text,grid.rowLabel!)?[i+1]:[]):[start+2];if(found.length!==1)throw Error('WORKBOOK_ROW_LABEL');for(const {key,col} of columns)put(writer,found[0],col,key,projected(scalar));}
  }
  writeLegacySpecial(part,sheet,put);
  if(part.id==='health'){
   const {rows,writer}=sheet('08 - Gesundheit');for(const [key,label] of [['bloodType','Blutgruppe'],['allergies','Allergien / Unverträglichkeiten'],['careLevel','Pflegegrad'],['diagnosesNotes','Anmerkungen zu den Diagnosen'],['notes','Sonstige Hinweise']]){const matches=rows.flatMap((r,i)=>r?.[0]&&same(r[0].text,label)?[i+1]:[]);if(matches.length!==1)throw Error('WORKBOOK_HEALTH');put(writer,matches[0],2,key,scalar);}
   const row=rows.findIndex(r=>r?.[0]&&same(r[0].text,'Gesundheitskasse')&&r[1]&&same(r[1].text,'Versichertennummer'));if(row<0)throw Error('WORKBOOK_INSURANCE');put(writer,row+2,1,'insurance',scalar);put(writer,row+2,2,'insuranceNumber',scalar);
  }
  if(part.id==='directives'||part.id.startsWith('provision-')){
   const {rows,writer}=sheet(part.id==='directives'?'08 - Gesundheit':'01 - Stammdaten');for(const [label,status,location,key] of directives){if(part.id!=='directives'&&part.id!=='provision-'+key)continue;const aliases=[label,...(key==='totenfuersorge'?['Totenfürsorgevollmacht']:key==='kontovollmacht'?['Kontovollmacht (Bank)']:[])];const matches=rows.flatMap((r,i)=>r?.[0]&&aliases.some(a=>same(r[0].text,a))?[i+1]:[]);if(matches.length!==1)throw Error('WORKBOOK_PROVISION');put(writer,matches[0],2,part.id==='directives'?status:'status',scalar);put(writer,matches[0],3,part.id==='directives'?location:'fileNumber',scalar);}
  }
 }
 if(model.finance)writeLegacyFinance(model.finance,sheet,dates);
 entries.set('xl/styles.xml',Buffer.from(dates.render()));
 for(const [path,writer] of editors)entries.set(path,Buffer.from(writer.render()));
 appendCareExtraSheet(entries,model);
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const sheetXml=`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${main}"><sheetData>${note.map((r,i)=>`<row r="${i+1}">${r.map((v,c)=>`<c r="${column(c+1)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${xmlText(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
 entries.set('xl/worksheets/export-proof.xml',Buffer.from(sheetXml));
 entries.set('xl/workbook.xml',Buffer.from(entries.get('xl/workbook.xml')!.toString().replace(/<mc:AlternateContent\b[^>]*>[\s\S]*?<\/mc:AlternateContent>/,'').replace('</sheets>',`<sheet name="Exportnachweis" sheetId="1000" r:id="careExportProof"/></sheets>`).replace(/<calcPr\b[^>]*\/>/,'<calcPr fullCalcOnLoad="1" forceFullCalc="1"/>')));
 entries.set('xl/_rels/workbook.xml.rels',Buffer.from(entries.get('xl/_rels/workbook.xml.rels')!.toString().replace(/<Relationship\b[^>]*Type="[^"]*\/calcChain"[^>]*\/>/,'').replace('</Relationships>',`<Relationship Id="careExportProof" Type="${rel}/worksheet" Target="worksheets/export-proof.xml"/></Relationships>`)));
 entries.set('[Content_Types].xml',Buffer.from(entries.get('[Content_Types].xml')!.toString().replace(/<Override\b[^>]*PartName="\/xl\/calcChain.xml"[^>]*\/>/,'').replace('</Types>','<Override PartName="/xl/worksheets/export-proof.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')));
 entries.delete('xl/calcChain.xml');
 entries.set('docProps/app.xml',Buffer.from(entries.get('docProps/app.xml')!.toString().replace(/<Application>[^<]*<\/Application>/,'<Application>Betreuungsbüro 0.8</Application>').replace('<vt:i4>13</vt:i4>','<vt:i4>15</vt:i4>').replace('<vt:vector size="13" baseType="lpstr">','<vt:vector size="15" baseType="lpstr">').replace('</vt:vector></TitlesOfParts>','<vt:lpstr>Weitere Betreuungsbereiche</vt:lpstr><vt:lpstr>Exportnachweis</vt:lpstr></vt:vector></TitlesOfParts>').replace(/<AppVersion>[^<]*<\/AppVersion>/,'')));
 entries.set('docProps/core.xml',Buffer.from('<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"><cp:lastModifiedBy>Betreuungsbüro 0.8</cp:lastModifiedBy></cp:coreProperties>'));
 if(model.finance)appendFinanceSheets(entries,model.finance);
 if(model.history)appendCareHistorySheets(entries,model);
 const result=tableZip([...entries].map(([name,data])=>({name,data})));if(result.length>8*1024*1024)throw careInvalid('Die Arbeitsmappe überschreitet die Ausgabegrenze von 8 MiB.');readLegacyWorkbook(result);return result;
}
