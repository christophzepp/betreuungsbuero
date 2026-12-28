import {inflateRawSync} from 'node:zlib';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {Fault} from '@betreuungsbuero/contracts';
export {textTable} from './finance-table.ts';
const fail=()=>new Fault(422,'INVALID_INPUT','Die Excel-Datei hat ein unbekanntes, beschädigtes oder zu umfangreiches Format. Formeln sind für die Übernahme nicht erlaubt.');
function crc(data:Uint8Array){let c=0xffffffff;for(const b of data){c^=b;for(let n=0;n<8;n++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;}
export function tableEntries(bytes:Uint8Array){try{
 const b=Buffer.from(bytes);if(b.length>8*1024*1024||b.length<22)throw fail();let end=b.length-22;while(end>=Math.max(0,b.length-65557)&&b.readUInt32LE(end)!==0x06054b50)end--;if(end<0||b.readUInt16LE(end+4)||b.readUInt16LE(end+6)||end+22+b.readUInt16LE(end+20)!==b.length)throw fail();
 const count=b.readUInt16LE(end+10),start=b.readUInt32LE(end+16);if(!count||count>250||b.readUInt16LE(end+8)!==count||start+b.readUInt32LE(end+12)!==end)throw fail();
 const entries=new Map<string,Buffer>();let at=start,total=0;const ranges:[number,number][]=[];
 for(let i=0;i<count;i++){
  if(b.readUInt32LE(at)!==0x02014b50||b.readUInt16LE(at+8)&1||![0,8].includes(b.readUInt16LE(at+10))||b.readUInt16LE(at+34))throw fail();
  const method=b.readUInt16LE(at+10),packed=b.readUInt32LE(at+20),size=b.readUInt32LE(at+24),n=b.readUInt16LE(at+28),extra=b.readUInt16LE(at+30),comment=b.readUInt16LE(at+32),offset=b.readUInt32LE(at+42),name=b.subarray(at+46,at+46+n).toString('utf8');
  total+=size;if(total>20*1024*1024||!name||name.includes('..')||/[\\\u0000-\u001f]/.test(name)||name.startsWith('/')||entries.has(name)||offset>=start||b.readUInt32LE(offset)!==0x04034b50||b.readUInt16LE(offset+6)!==b.readUInt16LE(at+8)||b.readUInt16LE(offset+8)!==method)throw fail();
  const localName=b.readUInt16LE(offset+26),localExtra=b.readUInt16LE(offset+28),dataStart=offset+30+localName+localExtra;
  if(b.subarray(offset+30,offset+30+localName).toString('utf8')!==name||dataStart+packed>start||ranges.some(([a,z])=>offset<z&&dataStart+packed>a))throw fail();ranges.push([offset,dataStart+packed]);
  const data=method===0?b.subarray(dataStart,dataStart+packed):inflateRawSync(b.subarray(dataStart,dataStart+packed),{maxOutputLength:Math.min(20*1024*1024,size+1)});
  if(data.length!==size||crc(data)!==b.readUInt32LE(at+16))throw fail();entries.set(name,data);at+=46+n+extra+comment;
 }
 if(at!==end)throw fail();return entries;
 }catch{throw fail();}}
export function readTextTable(bytes:Uint8Array):string[][]{
 const entries=tableEntries(bytes),parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:false,processEntities:true,htmlEntities:true,alwaysCreateTextNode:true,isArray:name=>['row','c','si','r','sheet','Relationship'].includes(name)});
 const xml=(name:string)=>{const b=entries.get(name);if(!b)throw fail();const text=new TextDecoder('utf-8',{fatal:true}).decode(b);if(/<!DOCTYPE|<!ENTITY/i.test(text)||XMLValidator.validate(text)!==true)throw fail();return parser.parse(text);};
 try{
  if([...entries.keys()].some(k=>/vbaProject|externalLinks|embeddings|activeX/i.test(k)))throw fail();
  const wb=xml('xl/workbook.xml'),sheets=wb.workbook?.sheets?.sheet;if(!Array.isArray(sheets)||sheets.length!==1)throw fail();
  const rels=xml('xl/_rels/workbook.xml.rels').Relationships?.Relationship,r=rels?.find((r:any)=>r['@_Id']===sheets[0]['@_r:id']);if(!r||r['@_TargetMode']||r['@_Target']!=='worksheets/sheet1.xml')throw fail();
  const unescape=(s:string)=>s.replace(/_x([0-9a-f]{4})_/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
  const rich=(v:any):string=>unescape(typeof v?.t?.['#text']==='string'?v.t['#text']:Array.isArray(v?.r)?v.r.map((r:any)=>r.t?.['#text']??'').join(''):'');
  const shared=entries.has('xl/sharedStrings.xml')?(xml('xl/sharedStrings.xml').sst?.si??[]).map(rich):[];
  const doc=xml('xl/worksheets/sheet1.xml'),source=doc.worksheet?.sheetData?.row??[],rows:string[][]=[];let cells=0;
  if(!Array.isArray(source)||source.length>25000)throw fail();
  for(const row of source){const number=Number(row['@_r']);if(!Number.isInteger(number)||number<1||number>25000||rows[number-1])throw fail();const values:string[]=[];
   for(const c of row.c??[]){if(++cells>100000||c.f!==undefined)throw fail();const m=/^([A-Z]{1,2})([1-9][0-9]*)$/.exec(c['@_r']??'');if(!m||Number(m[2])!==number)throw fail();let col=0;for(const ch of m[1])col=col*26+ch.charCodeAt(0)-64;if(col>50||values[col-1]!==undefined)throw fail();
    const t=c['@_t'],v=c.v?.['#text'];let value=t==='inlineStr'?rich(c.is):t==='s'&&typeof v==='string'&&/^(0|[1-9][0-9]*)$/.test(v)?shared[Number(v)]:undefined;
    if(value===undefined){if(c.v===undefined&&!t)value='';else throw fail();}if(value.length>32767)throw fail();values[col-1]=value;
   }rows[number-1]=Array.from({length:values.length},(_,i)=>values[i]??'');
  }return Array.from({length:rows.length},(_,i)=>rows[i]??[]);
 }catch{throw fail();}
}
