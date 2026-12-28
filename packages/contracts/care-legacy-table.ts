import {careInvalid,careSection,parseCareCommand,validCareValue,type CareValue,type CareField,type CarePage} from './care.ts';
import {legacyNumberedColumns,legacyCareGrids,verticalCare,legacyGridHeader,legacyVerticalRows,legacyLabelRow} from './care-legacy-map.ts';
import {parseJson} from './json.ts';
import {directives} from './care-master.ts';
import type {LegacyCell,LegacyWorkbook} from './care-legacy-shapes.ts';
export type {LegacyCell,LegacyWorkbook} from './care-legacy-shapes.ts';
export type LegacyCareCommand={caseId:string;section:string;expectedRevision:number;mutationId:string;records:Record<string,CareValue>[]};
export const legacyCareSections=[...Object.keys(legacyCareGrids),...Object.keys(verticalCare),'task-areas','health','directives',...directives.map(d=>'provision-'+d[3])];
const norm=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]/g,'');
const same=(a:string,b:string)=>norm(a)===norm(b);
function convert(cell:LegacyCell,f:CareField,date1904:boolean):CareValue {
 const text=cell.text.trim();if(cell.kind==='formula')throw careInvalid('Formel im Importfeld: '+f.label+'. Bitte den geprüften Wert als Text einsetzen.');
 let value:CareValue=text;
 if(f.kind==='date'){
  if(cell.kind==='number'){
   const n=Number(text);if(!Number.isSafeInteger(n)||n<0||n>2958465||!date1904&&n===60)throw careInvalid('Ungültiges Excel-Datum: '+f.label);
   value=new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:31)+(n-(!date1904&&n>60?1:0))*86400000).toISOString().slice(0,10);
  }else{const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);value=m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:text;}
 }else if(f.kind==='money'){
  const input=cell.kind==='number'?text:text.replace(/\s*€$/,'');const german=/^-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2}$/.test(input);
  const decimal=german?input.replaceAll('.','').replace(',','.'):input;if(!/^-?\d+(?:\.\d{1,2})?$/.test(decimal))throw careInvalid('Betrag bitte als Dezimalbetrag ohne Formel angeben: '+f.label);
  const [whole,fraction='']=decimal.split('.');value=BigInt(whole).toString()+'.'+fraction.padEnd(2,'0');if(whole.startsWith('-')&&BigInt(whole)===0n&&Number(fraction))value='-'+value;
 }else if(f.kind==='flag'){
  if(!['ja','nein','true','false','1','0','x'].includes(text.toLowerCase()))throw careInvalid('Ja oder Nein erforderlich: '+f.label);value=['ja','true','1','x'].includes(text.toLowerCase());
 }else if(f.kind==='integer'){if(!/^\d+$/.test(text))throw careInvalid('Ganze Zahl erforderlich: '+f.label);value=Number(text);}
 else if(f.kind==='list'||f.kind==='modules')value=text.split(/\r?\n/).filter(Boolean);
 else if(cell.kind==='number'&&/postal|number|phone|mobile|fax|iban|bic/i.test(f.key))throw careInvalid('Die Kennung '+f.label+' muss als Text gespeichert sein, damit führende Nullen erhalten bleiben.');
 else if(cell.kind==='number'&&/[eE]/.test(text))throw careInvalid('Exponentialdarstellung bitte als Text prüfen: '+f.label);
 if(!validCareValue(f,value))throw careInvalid('Ungültige Angabe aus der Arbeitsmappe: '+f.label);return value;
}
export function parseLegacyCareCommand(value:unknown):LegacyCareCommand {
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='caseId,expectedRevision,mutationId,records,section')throw careInvalid();const c=value as LegacyCareCommand;
 if(!legacyCareSections.includes(c.section)||!Array.isArray(c.records)||!c.records.length||c.records.length>100||!careSection(c.section).list&&c.records.length!==1)throw careInvalid();
 for(const changes of c.records){if(!changes||!Object.keys(changes).length)throw careInvalid();parseCareCommand(legacyCareItem(c,changes,c.expectedRevision));}return structuredClone(c);
}
export const legacyCareItem=(c:LegacyCareCommand,changes:Record<string,CareValue>,revision:number)=>({caseId:c.caseId,section:c.section,expectedRevision:revision,mutationId:c.mutationId,entry:careSection(c.section).list?'new':'',action:careSection(c.section).list?'add' as const:'change' as const,changes});
export function legacyCareChanges(book:LegacyWorkbook,page:CarePage,mutationId:string):LegacyCareCommand {
 const spec=careSection(page.section);if(!legacyCareSections.includes(spec.id))throw careInvalid('Für diesen Bereich ist kein ursprüngliches Tabellenformat zugeordnet.');
 const records:Record<string,CareValue>[]=[],scalar:Record<string,CareValue>={};
 const put=(record:Record<string,CareValue>,key:string,cell:LegacyCell|undefined)=>{if(!cell||!cell.text.trim()&&cell.kind!=='formula')return;const f=spec.fields.find(f=>f.key===key);if(!f)throw careInvalid();record[key]=convert(cell,f,book.date1904);};
 const sheet=(name:string)=>{const matching=book.sheets.filter(s=>same(s.name,name));if(matching.length!==1)throw careInvalid('Tabellenblatt fehlt oder ist mehrdeutig: '+name);return matching[0].rows;};
 for(const grid of legacyCareGrids[spec.id]??[]){
  const rows=sheet(grid.sheet),start=legacyGridHeader(rows,grid),head=rows[start];
  const columns=Object.entries(grid.fields).map(([key,aliases])=>{const matches=head.flatMap((c,i)=>c&&aliases.some(a=>same(a,c.text))?[i]:[]);if(matches.length>1)throw careInvalid('Doppelte Spalte: '+key);return {key,index:matches[0]??-1};});
  let end=rows.length;if(grid.end){const index=rows.findIndex((r,i)=>i>start&&r?.[0]&&grid.end!.some(label=>norm(r[0].text).includes(norm(label))));if(index<0)throw careInvalid('Abschnittsende fehlt: '+spec.label);end=index;}
  const indexes=grid.rowLabel?rows.flatMap((r,i)=>i>start&&r?.[0]&&same(r[0].text,grid.rowLabel!)?[i]:[]):grid.list?Array.from({length:end-start-1},(_,i)=>start+1+i):[start+1];
  if(grid.rowLabel&&indexes.length!==1)throw careInvalid('Zuordnungszeile fehlt oder ist mehrdeutig: '+grid.rowLabel);
  for(const i of indexes){
   const record:Record<string,CareValue>={};
   for(const {key,index} of columns)if(index>=0){
    let cell=rows[i]?.[index];if(cell?.text.trim()&&cell.kind!=='formula'&&grid.labels?.[key]){const aliases=grid.labels[key],found=Object.entries(aliases).find(([,label])=>same(label,cell!.text));if(found)cell={kind:'text',text:found[0]};}
    if(cell?.text.trim()&&cell.kind!=='formula'&&grid.json?.includes(key)){let value:unknown;try{value=parseJson(cell.text);}catch{throw careInvalid('Ungültige Liste in der ursprünglichen Arbeitsmappe.');}const f=spec.fields.find(f=>f.key===key)!;if(!validCareValue(f,value))throw careInvalid('Ungültige Liste: '+f.label);record[key]=value;}
    else put(record,key,cell);
   }
   if(grid.hintKey&&Object.keys(record).every(k=>k===grid.hintKey))continue;if(Object.keys(record).length){if(grid.list)records.push(record);else Object.assign(scalar,record);}
  }
 }
 if(verticalCare[spec.id]){const layout=verticalCare[spec.id],rows=sheet(layout.sheet);for(const {key,row} of legacyVerticalRows(rows,layout))put(scalar,key,rows[row]?.[1]);}
 if(spec.id==='task-areas'){
  const rows=sheet('01 - Stammdaten'),header=legacyLabelRow(rows,'Umfang der Betreuung');
  for(const col of legacyNumberedColumns(rows[header],'Aufgabenkreis')){
   const name=rows[header+1]?.[col],flag=rows[header+2]?.[col];if(!name?.text.trim()&&!flag?.text.trim()&&name?.kind!=='formula'&&flag?.kind!=='formula')continue;
   const record:Record<string,CareValue>={};put(record,'name',name);if(!record.name)throw careInvalid('Einwilligungsvorbehalt ohne Aufgabenkreis.');put(record,'consentReservation',flag?.text.trim()||flag?.kind==='formula'?flag:{kind:'text',text:'Nein'});records.push(record);
  }
 }
 if(spec.id==='health-master'){
  const rows=sheet('01 - Stammdaten'),header=legacyGridHeader(rows,legacyCareGrids[spec.id][0]),marks: string[]=[];
  for(const col of legacyNumberedColumns(rows[header],'Merkzeichen')){const cell=rows[header+1]?.[col];if(cell?.kind==='formula')throw careInvalid('Formel im Merkzeichen.');if(cell?.text.trim())marks.push(cell.text.trim());}
  if(marks.length)put(scalar,'marks',{kind:'text',text:marks.join('\n')});
 }
 if(spec.id==='health'){
  const rows=sheet('08 - Gesundheit');for(const [key,label] of [['bloodType','Blutgruppe'],['allergies','Allergien / Unverträglichkeiten'],['careLevel','Pflegegrad'],['diagnosesNotes','Anmerkungen zu den Diagnosen'],['notes','Sonstige Hinweise']]){const matches=rows.filter(r=>r?.[0]&&same(r[0].text,label));if(matches.length!==1)throw careInvalid('Gesundheitsfeld fehlt oder ist mehrdeutig: '+label);put(scalar,key,matches[0][1]);}
  const header=rows.findIndex(r=>r?.[0]&&same(r[0].text,'Gesundheitskasse')&&r[1]&&same(r[1].text,'Versichertennummer'));if(header<0)throw careInvalid('Versicherungskopf fehlt.');put(scalar,'insurance',rows[header+1]?.[0]);put(scalar,'insuranceNumber',rows[header+1]?.[1]);
 }
 if(spec.id==='directives'||spec.id.startsWith('provision-')){
  const rows=sheet(spec.id==='directives'?'08 - Gesundheit':'01 - Stammdaten');for(const [label,status,location,key] of directives){if(spec.id!=='directives'&&spec.id!=='provision-'+key)continue;
   const aliases=[label,...(key==='totenfuersorge'?['Totenfürsorgevollmacht']:key==='kontovollmacht'?['Kontovollmacht (Bank)']:[])];const found=rows.filter(r=>r?.[0]&&aliases.some(a=>same(r[0].text,a)));if(found.length!==1)throw careInvalid('Vorsorgezeile fehlt oder ist mehrdeutig: '+label);put(scalar,spec.id==='directives'?status:'status',found[0][1]);put(scalar,spec.id==='directives'?location:'fileNumber',found[0][2]);
  }
 }
 if(!spec.list){for(const [key,v] of Object.entries(scalar))if(JSON.stringify(v)===JSON.stringify(page.record?.values[key]))delete scalar[key];if(Object.keys(scalar).length)records.push(scalar);}
 if(!records.length)throw careInvalid('Keine geänderten oder befüllten Angaben für diesen Abschnitt gefunden. Leere Vorlagenfelder löschen keine vorhandenen Angaben.');
 return parseLegacyCareCommand({caseId:page.caseId,section:spec.id,expectedRevision:page.revision,mutationId,records});
}
