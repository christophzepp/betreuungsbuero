import {readFile} from 'node:fs/promises';
import {setImmediate as yieldLoop} from 'node:timers/promises';
import {PDFDocument,rgb,type PDFFont} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {Fault} from '@betreuungsbuero/contracts';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
import {financeTable} from './finance-table.ts';
import {tableZip} from './table-zip.ts';

type Table=NonNullable<FinanceReport['tables']>[number];
const limit=()=>new Fault(422,'REPORT_LIMIT','Die Gesamtausgabe ist zu umfangreich. Bitte den Zeitraum aufteilen.');
const maxBytes=32*1024*1024,maxParts=16,maxPages=200;
let active=false;

// Each export has one snapshot and one ordered table. Never return the first part on failure.
export async function bankPeriod(report:FinanceReport,format:'csv'|'pdf'){
  if(active)throw new Fault(503,'FINANCE_UNAVAILABLE','Ein Zeitraumexport läuft bereits. Bitte später erneut versuchen.');
  if(report.tables?.length!==1 || report.sections.length || !['csv','pdf'].includes(format))throw limit();
  const table=report.tables[0];
  if(table.rows.length>50000 || !table.columns.length)throw limit();
  active=true;
  try{
    const entries:{name:string;data:Uint8Array}[]=[];
    let remaining=maxBytes-22; // Include ZIP end record and both headers for every entry.
    const add=(data:Uint8Array)=>{
      const name='banking-'+String(entries.length+1).padStart(3,'0')+'.'+format;
      remaining-=data.length+76+2*Buffer.byteLength(name);
      if(entries.length>=maxParts||remaining<0)throw limit();
      entries.push({name,data});
    };
    let bytes=0;
    for(const row of table.rows){
      if(row.length!==table.columns.length)throw limit();
      for(const value of row)bytes+=Buffer.byteLength(value);
      if(bytes>maxBytes)throw limit();
    }
    if(format==='csv')await csvParts(report,table,add);
    else await pdfParts(report,table,add);
    if(entries.length===1)return {archive:false,bytes:entries[0].data};
    return {archive:true,bytes:tableZip(entries)};
  }finally{active=false;}
}

async function csvParts(report:FinanceReport,table:Table,add:(bytes:Uint8Array)=>void){
  // financeTable adds seven metadata lines and four table lines.
  const maxRows=25000-11;
  if(table.rows.length<=maxRows){
    try{add(await financeTable(report,'csv'));return;}
    catch(e){if(!(e instanceof Fault)||e.code!=='REPORT_LIMIT')throw e;}
  }
  // Allow for captions, part number, identifiers and all repeated column headings.
  const maxText=4*1024*1024-1024-report.title.length-table.title.length-table.columns.join('').length;
  const groups:string[][][]=[];
  let count=0;
  for(const row of table.rows){
    const chars=row.reduce((n,value)=>n+value.length,0);
    if(chars>maxText)throw limit();
    if(!groups.length||groups.at(-1)!.length===maxRows||count+chars>maxText){
      if(groups.length>=maxParts)throw limit();
      groups.push([]);count=0;
    }
    groups.at(-1)!.push(row);count+=chars;
  }
  if(!groups.length)throw limit();
  let start=0;
  for(const [index,rows] of groups.entries()){
    const title=table.title+' · Teil '+(index+1)+' von '+groups.length+
      ' · Positionen '+(start+1)+' bis '+(start+rows.length)+' von '+table.rows.length;
    add(await financeTable({...report,tables:[{...table,title,rows,total:rows.length+' Positionen in diesem Teil'}]},'csv'));
    start+=rows.length;
    await yieldLoop();
  }
}

function lineWrapper(font:PDFFont){
  const widths=new Map<string,number>(),supported=new Set(font.getCharacterSet());
  return (value:string,size:number)=>{
    const lines:string[]=[];
    let line='',width=0;
    for(const c of value.replace(/\r\n?/g,'\n').replaceAll('\t','    ')){
      if(c==='\n'){lines.push(line);line='';width=0;continue;}
      let w=widths.get(c);
      if(w===undefined){
        if(!supported.has(c.codePointAt(0)!)||/[\p{Cc}\p{Cf}\p{Script=Arabic}\p{Script=Hebrew}]/u.test(c))
          throw new Fault(422,'PDF_UNSUPPORTED_TEXT','Ein Zeichen ist im PDF nicht darstellbar. Bitte CSV verwenden.');
        w=font.widthOfTextAtSize(c,1);widths.set(c,w);
      }
      if((width+w)*size>497){lines.push(line);line='';width=0;}
      line+=c;width+=w;
    }
    lines.push(line);
    return lines;
  };
}

async function pdfParts(report:FinanceReport,table:Table,add:(bytes:Uint8Array)=>void){
  const bytes=await readFile(new URL('../../assets/fonts/DejaVuSans.ttf',import.meta.url));
  async function create(){
    const pdf=await PDFDocument.create({updateMetadata:false});
    pdf.registerFontkit(fontkit);
    const font=await pdf.embedFont(bytes,{subset:true});
    pdf.setCreator('Betreuungsbüro / Kontoumsätze');
    pdf.setModificationDate(new Date(report.capturedAt));pdf.setCreationDate(new Date(report.capturedAt));
    return {pdf,font};
  }
  const first=await create(),wrap=lineWrapper(first.font);
  const title=wrap(report.title,12);
  const meta=wrap(table.title+' · '+table.total+' · Stand '+report.day+' · Revision '+report.revision,9);
  const account=wrap((report.caseId==='office'?'Bürobereich':'Fall '+report.caseId)+' · Schnappschuss '+report.id,8);
  const top=770-title.length*15-meta.length*12-account.length*11-18;
  const capacity=Math.floor((top-50)/12);
  if(capacity<20)throw limit();

  // Plan the page boundaries once. Start a new file before a booking that
  // would otherwise straddle the two files. No trial rendering or truncated rows.
  const parts:string[][][]=[[[]]],starts=[0];
  let pages=parts[0],page=pages[0];
  for(const [index,row] of table.rows.entries()){
    if(index%128===0)await yieldLoop();
    const lines=wrap((index+1)+'. '+row.map((v,i)=>table.columns[i]+': '+v).join(' · '),9);
    if(lines.length>capacity*maxPages)throw limit();
    const move=page.length>0&&page.length+1+lines.length>capacity;
    if(move&&pages.length+Math.ceil(lines.length/capacity)>maxPages){
      if(parts.length>=maxParts)throw limit();
      page=[];pages=[page];parts.push(pages);starts.push(index);
    }else if(move){page=[];pages.push(page);}
    if(page.length)page.push('');
    for(const line of lines){
      if(page.length===capacity){page=[];pages.push(page);}
      page.push(line);
    }
  }
  for(const [part,pages] of parts.entries()){
    const {pdf,font}=part===0?first:await create();
    const number=parts.length===1?'':' · Teil '+(part+1)+' von '+parts.length;
    const range=table.rows.length?'Positionen '+(starts[part]+1)+' bis '+(starts[part+1]??table.rows.length)+
      ' von '+table.rows.length:'Keine Positionen';
    pdf.setTitle(report.title+number);pdf.setSubject(range+' · '+report.id);
    for(const [index,lines] of pages.entries()){
      if(index%8===0)await yieldLoop();
      const p=pdf.addPage([595.28,841.89]);
      p.drawText('BETREUUNGSBÜRO / KONTOUMSÄTZE'+number,{x:45,y:796,size:10,font,color:rgb(.08,.2,.29)});
      p.drawText(title.join('\n'),{x:45,y:770,size:12,lineHeight:15,font});
      p.drawText(meta.join('\n'),{x:45,y:770-title.length*15,size:9,lineHeight:12,font});
      p.drawText(account.join('\n'),{x:45,y:top+18+account.length*11,size:8,lineHeight:11,font});
      p.drawLine({start:{x:45,y:top+12},end:{x:550,y:top+12},thickness:.5,color:rgb(.65,.7,.75)});
      p.drawText(lines.join('\n'),{x:45,y:top,size:9,lineHeight:12,font});
      p.drawText('Seite '+(index+1)+' von '+pages.length+number+' · '+range,{x:45,y:30,size:8,font});
    }
    add(await pdf.save({useObjectStreams:false}));
  }
}
