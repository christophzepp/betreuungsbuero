import {type PDFDocument,type PDFFont,type PDFPage,rgb} from 'pdf-lib';
import type {PdfPayload} from '@betreuungsbuero/contracts/pdf-export';
import {newPage,wrap,drawSignature} from './layout.ts';

// Text stationery is opt-in. Coordinates and original government forms never
// receive a second layer. The six office fields are already frozen in payload.
export async function renderLetter(pdf:PDFDocument,font:PDFFont,payload:PdfPayload){
 const head=payload.letterhead!;
 const pages:PDFPage[]=[];
 let page!:PDFPage,y=0;
 const width=500,x=48;
 const footer=head.footer?wrap(head.footer,font,8,width):[];
 if(footer.length>5)throw Error('PDF_LETTER_FOOTER_OVERFLOW');
 const bottom=58+footer.length*11;
 function line(text:string,size:number){
  page.drawText(text,{x,y,size,font});
  y-=Math.ceil(size*1.35);
 }
 function next(){
  page=newPage(pdf);
  pages.push(page);y=790;
  const heading=(value:string,size:number)=>{
   if(!value)return;
   for(const s of wrap(value,font,size,width))line(s,size);
   y-=3;
  };
  if(pages.length===1){
   heading(head.heading,15);
   heading(head.band,10);
   heading(head.senderLine,8);
   heading(head.information,9);
  }else heading(head.continuation,10);
  if(y<550)throw Error('PDF_LETTER_HEADER_OVERFLOW');
  page.drawLine({start:{x,y},end:{x:x+width,y},thickness:.5,color:rgb(.35,.46,.54)});
  y-=25;
 }
 next();
 const write=(text:string,size:number)=>{
  for(const s of wrap(text,font,size,width)){
   if(y<bottom+Math.ceil(size*1.35))next();
   line(s,size);
  }
  y-=7;
 };
 for(const section of payload.sections){
  if(section.title!=='Dokumenttext'){
   if(y<bottom+48)next();
   write(section.title,12);
  }
  for(const row of section.rows)write(row.text,11);
 }
 if(y<bottom+76)next();
 await drawSignature(pdf,page,font,payload.signature,{x,y:y-58,width:300,height:50});
 page.drawLine({start:{x,y:y-60},end:{x:x+300,y:y-60},thickness:.5});
 page.drawText('Unterschrift',{x,y:y-71,size:8,font});
 pages.forEach((p,i)=>{
  footer.forEach((s,j)=>p.drawText(s,{x,y:42+11*(footer.length-j),size:8,font}));
  p.drawText('Seite '+(i+1)+' von '+pages.length,{x,y:30,size:8,font});
 });
}
