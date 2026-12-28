import {PDFDocument,rgb,type PDFPage} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {readFile} from 'node:fs/promises';
import {Fault} from '@betreuungsbuero/contracts';
import type {OfficeItem,OfficeLine} from '@betreuungsbuero/contracts/office';
export async function officeInvoicePdf(item:OfficeItem){
 const s=item.snapshot;if(!s||typeof s.issuedAt!=='string'||typeof s.number!=='string')throw new Fault(422,'INVALID_INPUT','Rechnungsschnappschuss fehlt.');const v=s.value as Record<string,unknown>;
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);const font=await pdf.embedFont(await readFile(new URL('../../assets/fonts/DejaVuSans.ttf',import.meta.url)),{subset:true}),supported=new Set(font.getCharacterSet());
 pdf.setTitle((s.originalId?'Storno ':'Rechnung ')+s.number);pdf.setCreator('Betreuungsbüro / office-invoice.v1');pdf.setCreationDate(new Date(s.issuedAt));pdf.setModificationDate(new Date(s.issuedAt));
 let page:PDFPage,y=0;function next(){if(pdf.getPageCount()>=200)throw new Fault(422,'REPORT_LIMIT','Rechnung zu umfangreich.');page=pdf.addPage([595.28,841.89]);y=770;page.drawText('BETREUUNGSBÜRO / '+(s!.originalId?'STORNOBELEG':'RECHNUNG'),{x:45,y:806,size:10,font,color:rgb(.08,.2,.29)});}
 function block(input:unknown,size=10){const text=String(input??'').replace(/\r\n?/g,'\n').replaceAll('\t','    ');for(const c of text)if(c!=='\n'&&(!supported.has(c.codePointAt(0)!)||/[\p{Cc}\p{Cf}\p{Script=Arabic}\p{Script=Hebrew}]/u.test(c)))throw new Fault(422,'PDF_UNSUPPORTED_TEXT','Ein Zeichen kann nicht verlässlich dargestellt werden.');
  for(const p of text.split('\n')){let line='';const lines:string[]=[];for(const t of p.split(/(?<=\s)/u)){if(line&&font.widthOfTextAtSize(line+t,size)>505){lines.push(line);line='';}for(const c of t){if(font.widthOfTextAtSize(line+c,size)>505){lines.push(line);line='';}line+=c;}}lines.push(line);for(const l of lines){if(y<65)next();page.drawText(l,{x:45,y,size,font});y-=size*1.5;}}y-=5;}
 next();block(v.issuer);y-=10;block('An');block(v.recipient);y-=12;block((s.originalId?'Storno ':'Rechnung ')+s.number,18);block('Datum: '+v.day+(!s.originalId&&v.due?' · Fällig: '+v.due:''));if(v.from||v.through)block('Leistungszeitraum: '+(v.from&&v.through?v.from+' bis '+v.through:v.from?'ab '+v.from:'bis '+v.through));if(v.caseLabel)block('Zuordnung: '+v.caseLabel);block(v.title,12);
 if(s.originalId){block('Gegenbeleg zu '+s.originalNumber);block('Grund: '+s.reason);}
 for(const [idx,l] of (v.lines as OfficeLine[]).entries())block(`${idx+1}. ${l.description}\n${l.quantity} × ${s.originalId?'-':''}${l.unitPrice} EUR`);
 block('Gesamtbetrag: '+s.total+' EUR',14);if(v.stage)block('Vergütungsstufe: '+v.stage);if(v.note)block(v.note);block('Belegkennung: '+s.id,8);
 for(const [i,p] of pdf.getPages().entries())p.drawText(`Seite ${i+1} von ${pdf.getPageCount()}`,{x:45,y:32,size:8,font});return pdf.save({useObjectStreams:false});
}
