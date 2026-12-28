import {PDFDocument,rgb,type PDFPage} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {readFile} from 'node:fs/promises';
import {Fault} from '@betreuungsbuero/contracts';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
export async function financePdf(report:FinanceReport,options={heading:'BETREUUNGSBÜRO / FINANZSTAND',creator:'Fallfinanzen 0.8 / finance-statement.v1'}){
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
 const font=await pdf.embedFont(await readFile(new URL('../../assets/fonts/DejaVuSans.ttf',import.meta.url)),{subset:true}),supported=new Set(font.getCharacterSet());
 pdf.setTitle(report.title);pdf.setCreator(options.creator);pdf.setCreationDate(new Date(report.capturedAt));pdf.setModificationDate(new Date(report.capturedAt));
 let page:PDFPage,y=0;
 function newPage(){if(pdf.getPageCount()>=200)throw new Fault(422,'REPORT_LIMIT','Der Finanzbericht ist zu umfangreich.');page=pdf.addPage([595.28,841.89]);y=755;page.drawText(options.heading,{x:45,y:795,size:10,font,color:rgb(.08,.2,.29)});}
 function block(text:string,size=10){
  text=text.replace(/\r\n?/g,'\n').replaceAll('\t','    ');
  for(const c of text)if(c!=='\n'&&(!supported.has(c.codePointAt(0)!)||/[\p{Cc}\p{Cf}\p{Script=Arabic}\p{Script=Hebrew}]/u.test(c)))throw new Fault(422,'PDF_UNSUPPORTED_TEXT','Ein Zeichen kann nicht verlässlich dargestellt werden.');
  for(const paragraph of text.split('\n')){let line='';const lines:string[]=[];for(const token of paragraph.split(/(?<=\s)/u)){if(line&&font.widthOfTextAtSize(line+token,size)>505){lines.push(line);line='';}for(const c of token){if(font.widthOfTextAtSize(line+c,size)>505){lines.push(line);line='';}line+=c;}}lines.push(line);
   if(lines.length*size*1.5<650&&y-lines.length*size*1.5<65)newPage();
   for(const value of lines){if(y<65)newPage();page.drawText(value,{x:45,y,size,font});y-=size*1.5;}}
 }
 newPage();block(report.title,17);block(`Stichtag: ${report.day} · Quellrevision: ${report.revision}`);block(`Schnappschuss: ${report.id}`,8);block(report.caseId==='office'?'Bürobereich':`Fall: ${report.caseId}`,8);y-=12;
 for(const section of report.sections){if(y<140)newPage();block(section.title,13);for(const [i,row] of section.rows.entries()){block(`${i+1}. ${row.join(report.caseId==='office'?'\n':' · ')}`);y-=5;}block(section.total,11);y-=18;}
 block('Datum / Unterschrift: ____________________________________',10);
 for(const [i,p] of pdf.getPages().entries())p.drawText(`Seite ${i+1} von ${pdf.getPageCount()}`,{x:45,y:32,size:8,font});
 return pdf.save({useObjectStreams:false});
}
