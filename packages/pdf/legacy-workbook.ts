import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {posix} from 'node:path';
import {Fault} from '@betreuungsbuero/contracts';
import {tableEntries} from './text-table.ts';
import type {LegacyWorkbook,LegacyCell} from '@betreuungsbuero/contracts/care-legacy-table';

const fail=()=>new Fault(422,'INVALID_INPUT','Die ursprüngliche Excel-Arbeitsmappe ist beschädigt, zu umfangreich oder enthält nicht unterstützte Verknüpfungen.');
// Read values only. Formula cells are marked, never evaluated; consumers must reject them.
export function readLegacyWorkbook(bytes:Uint8Array):LegacyWorkbook {
 const entries=tableEntries(bytes),parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:false,alwaysCreateTextNode:true,isArray:n=>['sheet','Relationship','si','r','row','c'].includes(n)});
 const xml=(name:string)=>{const data=entries.get(name);if(!data)throw fail();const text=new TextDecoder('utf-8',{fatal:true}).decode(data);if(/<!DOCTYPE|<!ENTITY/i.test(text)||XMLValidator.validate(text)!==true)throw fail();return parser.parse(text);};
 try{
  if([...entries.keys()].some(k=>/vbaProject|externalLinks|embeddings|activeX/i.test(k)))throw fail();
  for(const name of entries.keys())if(name.endsWith('.rels'))for(const r of xml(name).Relationships?.Relationship??[])if(r['@_TargetMode']==='External')throw fail();
  const book=xml('xl/workbook.xml').workbook,sheets=book?.sheets?.sheet,rels=xml('xl/_rels/workbook.xml.rels').Relationships?.Relationship;
  if(!Array.isArray(sheets)||sheets.length>40||!Array.isArray(rels)||new Set(rels.map((r:any)=>r['@_Id'])).size!==rels.length)throw fail();
  const unescape=(s:string)=>s.replace(/_x([0-9a-f]{4})_/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
  const rich=(v:any):string=>unescape(typeof v?.t?.['#text']==='string'?v.t['#text']:Array.isArray(v?.r)?v.r.map((r:any)=>r.t?.['#text']??'').join(''):'');
  const shared=entries.has('xl/sharedStrings.xml')?(xml('xl/sharedStrings.xml').sst?.si??[]).map(rich):[];
  const result:LegacyWorkbook={date1904:['1','true'].includes(book.workbookPr?.['@_date1904']),sheets:[]},paths=new Set<string>();let cellCount=0;
  for(const sheet of sheets){
   const name=sheet['@_name'],rel=rels.find((r:any)=>r['@_Id']===sheet['@_r:id']);if(typeof name!=='string'||!name||result.sheets.some(s=>s.name===name)||!rel||!rel['@_Type']?.endsWith('/worksheet'))throw fail();
   const target=rel['@_Target'];if(typeof target!=='string'||/[\\?#]/.test(target))throw fail();const path=target.startsWith('/')?target.slice(1):posix.normalize('xl/'+target);
   if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path)||paths.has(path))throw fail();paths.add(path);
   const rows:LegacyCell[][]=[],source=xml(path).worksheet?.sheetData?.row??[];if(!Array.isArray(source)||source.length>50000)throw fail();
   for(const row of source){const n=Number(row['@_r']);if(!Number.isSafeInteger(n)||n<1||n>50000||rows[n-1])throw fail();const values:LegacyCell[]=[];
    for(const cell of row.c??[]){if(++cellCount>300000)throw fail();const m=/^([A-Z]{1,2})([1-9][0-9]*)$/.exec(cell['@_r']??'');if(!m||Number(m[2])!==n)throw fail();let col=0;for(const ch of m[1])col=col*26+ch.charCodeAt(0)-64;if(col>200||values[col-1])throw fail();
     const type=cell['@_t'],v=cell.v?.['#text'];let kind:LegacyCell['kind']='text',text='';
     if(cell.f!==undefined){kind='formula';text='';}
     else if(type==='inlineStr')text=rich(cell.is);
     else if(type==='s'){if(typeof v!=='string'||!/^(0|[1-9][0-9]*)$/.test(v)||shared[Number(v)]===undefined)throw fail();text=shared[Number(v)];}
     else if(type==='str'||type==='d'){text=v??'';kind=type==='d'?'date':'text';}
     else if(type==='b'){if(!['0','1'].includes(v))throw fail();kind='boolean';text=v;}
     else if(!type||type==='n'){if(v!==undefined&&(typeof v!=='string'||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(v)))throw fail();kind=v===undefined?'text':'number';text=v??'';}
     else throw fail();
     if(text.length>32767||text.includes('\0'))throw fail();values[col-1]={kind,text};
    }rows[n-1]=values;
   }result.sheets.push({name,rows});
  }return result;
 }catch{throw fail();}
}
