import {PDFDocument,PDFFont,PDFPage,rgb} from 'pdf-lib';
import type {PdfSection,PdfSignature} from '@betreuungsbuero/contracts/pdf-export';
const characterSets=new WeakMap<PDFFont,Set<number>>();
export function pdfText(font:PDFFont,value:unknown){const text=String(value??'').replace(/\r\n?/g,'\n').replace(/\t/g,'    '),chars=characterSets.get(font)??new Set(font.getCharacterSet());characterSets.set(font,chars);if(/[\u0000-\u0008\u000b-\u001f\u007f\u0590-\u08ff\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(text)||[...text].some(c=>c!=='\n'&&!chars.has(c.codePointAt(0)!)))throw new Error('PDF_UNSUPPORTED_TEXT');return text;}
export function wrap(text:string,font:PDFFont,size:number,width:number){
 if(width<10)throw new Error('PDF_LAYOUT_WIDTH');const lines:string[]=[];
 for(const paragraph of pdfText(font,text).split('\n')){let line='';for(const word of paragraph.split(/ +/).filter(Boolean)){if(font.widthOfTextAtSize(line?line+' '+word:word,size)<=width){line=line?line+' '+word:word;continue;}if(line){lines.push(line);line='';}for(const ch of word){if(line&&font.widthOfTextAtSize(line+ch,size)>width){lines.push(line);line='';}if(font.widthOfTextAtSize(ch,size)>width)throw new Error('PDF_LAYOUT_WIDTH');line+=ch;}}lines.push(line);}return lines;
}
export function fit(text:string,font:PDFFont,width:number,height:number){for(let size=9;size>=7;size-=.25){const lines=wrap(text,font,size,width-4),ascent=font.heightAtSize(size,{descender:false}),full=font.heightAtSize(size),lineHeight=size*1.18;if(full+(lines.length-1)*lineHeight<=height-4)return {size,lines,ascent,lineHeight};}return null;}
export function newPage(pdf:PDFDocument){if(pdf.getPageCount()>=200)throw new Error('PDF_PAGE_LIMIT');return pdf.addPage([595.28,841.89]);}
export async function drawSignature(pdf:PDFDocument,page:PDFPage,font:PDFFont,signature:PdfSignature,rect:{x:number;y:number;width:number;height:number;nameLayout?:'inline'}){
 if(signature.mode==='blank')return;
 if(signature.mode==='name'&&rect.nameLayout==='inline'){const layout=fit(pdfText(font,signature.value+' (Namenswiedergabe)'),font,rect.width,rect.height);if(!layout)throw new Error('PDF_SIGNATURE_TOO_LARGE');layout.lines.forEach((line,i)=>page.drawText(line,{x:rect.x+2,y:rect.y+rect.height-layout.ascent-2-i*layout.lineHeight,size:layout.size,font}));return;}
 if(signature.mode==='name'){const layout=fit(pdfText(font,signature.value),font,rect.width,rect.height-12);if(!layout)throw new Error('PDF_SIGNATURE_TOO_LARGE');layout.lines.forEach((line,i)=>page.drawText(line,{x:rect.x+2,y:rect.y+rect.height-layout.ascent-2-i*layout.lineHeight,size:layout.size,font}));page.drawText('Namenswiedergabe',{x:rect.x+2,y:rect.y+1,size:7,font});return;}
 const raw=signature.value.split(',')[1],bytes=Buffer.from(raw,'base64');if(bytes.length>262144||!bytes.length)throw new Error('PDF_SIGNATURE_INVALID');if(signature.value.startsWith('data:image/png')){if(bytes.length<24||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw new Error('PDF_SIGNATURE_INVALID');const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);if(!width||!height||width>4096||height>4096||width*height>4000000)throw new Error('PDF_SIGNATURE_TOO_LARGE');}const image=signature.value.startsWith('data:image/png')?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);if(image.width>4096||image.height>4096||image.width*image.height>16000000)throw new Error('PDF_SIGNATURE_TOO_LARGE');const scale=Math.min((rect.width-4)/image.width,(rect.height-4)/image.height);page.drawImage(image,{x:rect.x+2,y:rect.y+2,width:image.width*scale,height:image.height*scale});
}
export async function appendSections(pdf:PDFDocument,font:PDFFont,title:string,sections:PdfSection[],signature?:PdfSignature){
 const pages:PDFPage[]=[];let page!:PDFPage,y=0;const top=757,bottom=64,lineHeight=13;
 const next=()=>{page=newPage(pdf);pages.push(page);y=top;page.drawText('Formularanlage / Dokument',{x:40,y:795,size:13,font});page.drawLine({start:{x:40,y:779},end:{x:555,y:779},color:rgb(.5,.5,.5),thickness:.5});};
 const need=(height:number)=>{if(!page||y-height<bottom)next();};
 const paragraph=(text:string,amount?:string,size=9)=>{
  const reserve=amount?Math.max(115,font.widthOfTextAtSize(pdfText(font,amount),size)+16):0;if(reserve>230)throw new Error('PDF_AMOUNT_TOO_WIDE');
  const lines=wrap(text,font,size,515-reserve);need(Math.min(lines.length*lineHeight+8,top-bottom));let first=true;
  for(const line of lines){need(lineHeight);page.drawText(line,{x:40,y,size,font});if(first&&amount){page.drawText(amount,{x:555-font.widthOfTextAtSize(amount,size),y,size,font});}first=false;y-=lineHeight;}y-=8;
 };
 paragraph(title,undefined,12);
 for(const section of sections){need(52);paragraph(section.title,undefined,11);for(const row of section.rows)paragraph(row.text,row.amount);}
 if(signature){need(100);page.drawLine({start:{x:40,y:y-60},end:{x:355,y:y-60},thickness:.5});page.drawText('Unterschrift',{x:40,y:y-73,font,size:8});await drawSignature(pdf,page,font,signature,{x:40,y:y-58,width:315,height:50});}
 for(let i=0;i<pages.length;i++)pages[i].drawText(`Anlage ${i+1} von ${pages.length}`,{x:40,y:28,font,size:8});
}
