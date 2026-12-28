import {careInvalid} from '@betreuungsbuero/contracts/care';
import {legacySame,verticalCare,legacyVerticalRows,legacyLabelRow,legacyGridHeader,legacyCareGrids} from '@betreuungsbuero/contracts/care-legacy-map';
import type {LegacyCell} from '@betreuungsbuero/contracts/care-legacy-table';
import type {LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
import {LegacySheetEditor} from './legacy-sheet-editor.ts';
type Sheet=(name:string)=>{rows:LegacyCell[][];writer:LegacySheetEditor};
type Put=(writer:LegacySheetEditor,row:number,col:number,key:string,values:Record<string,unknown>)=>void;
export function writeLegacySpecial(part:LegacyCareExport['sections'][number],sheet:Sheet,put:Put){
 const records=part.pages.map(p=>p.record!.values),scalar=records[0]??{};
 if(verticalCare[part.id]){const layout=verticalCare[part.id],{rows,writer}=sheet(layout.sheet);for(const {key,row} of legacyVerticalRows(rows,layout))put(writer,row+1,2,key,scalar);}
 if(part.id==='task-areas'){
  const {rows,writer}=sheet('01 - Stammdaten'),header=legacyLabelRow(rows,'Umfang der Betreuung')+1;
  for(let i=0;i<Math.max(9,records.length);i++){
   if(i>=9){for(let row=header;row<=header+2;row++)writer.copyStyle(row,2,i+2);writer.set(header,i+2,'Aufgabenkreis '+(i+1));}
   put(writer,header+1,i+2,'name',records[i]??{});put(writer,header+2,i+2,'consentReservation',records[i]??{});
  }
 }
 if(part.id==='health-master'){
  const {rows,writer}=sheet('01 - Stammdaten'),header=legacyGridHeader(rows,legacyCareGrids[part.id][0])+1,marks=scalar.marks??[];
  if(!Array.isArray(marks)||marks.length>100||marks.some(m=>typeof m!=='string'))throw careInvalid('Merkzeichen müssen als Liste vorliegen.');
  if(marks.length>7)for(const row of [header,header+1])writer.moveColumns(row,10,marks.length-7);
  for(let i=0;i<Math.max(7,marks.length);i++){
   if(i>=7){writer.copyStyle(header,3,i+3);writer.copyStyle(header+1,3,i+3);writer.set(header,i+3,'Merkzeichen '+(i+1));}
   writer.set(header+1,i+3,marks[i]??'');
  }
 }
 if(part.id==='planning'){
  const {rows,writer}=sheet('10 - Bedarfe & Wille'),header=legacyGridHeader(rows,legacyCareGrids[part.id][0]);
  part.pages.forEach((p,i)=>writer.set(header+2+i,1,p.record!.legacyId??p.record!.identity??''));
 }
}

export function prepareLegacySpecial(id:string,sheet:Sheet){
 if(id!=='care')return;
 const {rows,writer}=sheet('01 - Stammdaten'),header=legacyGridHeader(rows,legacyCareGrids.care[0]),head=rows[header];
 for(const grid of legacyCareGrids.care)for(const labels of Object.values(grid.fields))if(!head.some(c=>c&&labels.some(label=>legacySame(label,c.text)))){
  const col=head.length+1;writer.copyStyle(header+1,3,col);writer.set(header+1,col,labels[0]);
  for(const label of ['Betreuungsbehörde','Betreuungsgericht'])writer.copyStyle(legacyLabelRow(rows,label)+1,3,col);
  head.push({kind:'text',text:labels[0]});
 }
}
