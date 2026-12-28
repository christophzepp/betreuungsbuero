import {PDFDocument,PDFFont,PDFName,rgb,drawTextField,TextAlignment} from 'pdf-lib';
import type {PdfTemplate,PdfPayload,PdfSection} from '@betreuungsbuero/contracts/pdf-export';
import {fit,pdfText,drawSignature} from './layout.ts';
export async function assetForm(pdf:PDFDocument,font:PDFFont,template:PdfTemplate,payload:PdfPayload){
 if(pdf.getPageCount()!==6||!template.coordinates)throw new Error('PDF_ASSET_TEMPLATE');const pages=pdf.getPages();
 for(const page of pages){page.node.delete(PDFName.of('Annots'));page.setMediaBox(0,0,595.2756,841.8898);page.setCropBox(0,0,595.2756,841.8898);}
 for(const name of ['AcroForm','OpenAction','AA','Names'])pdf.catalog.delete(PDFName.of(name));const form=pdf.getForm(),overflow:PdfSection={title:'Vollständige Formularangaben bei Platzmangel',rows:[]};
 for(const y of [367,351]){pages[0].drawRectangle({x:95,y,width:389,height:15,color:rgb(1,1,1)});pages[0].drawText('IBAN/Konto:',{x:96,y:y+4,size:8,font});pages[0].drawText('bei',{x:296,y:y+4,size:8,font});}
 pages[1].drawRectangle({x:64,y:699,width:407,height:22,color:rgb(1,1,1)});pages[5].drawRectangle({x:42,y:659,width:512,height:47,color:rgb(1,1,1)});
 pages[5].drawRectangle({x:40,y:205,width:326,height:13,color:rgb(1,1,1)});pages[5].drawLine({start:{x:43,y:177},end:{x:364,y:177},thickness:.5});pages[5].drawText('Unterschrift',{x:43,y:165,size:8,font});
 for(const [name,rect] of Object.entries(template.coordinates)){
  if(name==='signature')continue;const raw=payload.values[name]??'',amount=name.endsWith('_amount')||/^(?:transfer_|carry_|assets_total|debts_total|income_total|expense_total)/.test(name);
  if(name.startsWith('gift_')&&name!=='gift_details'){const field=form.createCheckBox('vvz_'+name);field.addToPage(pages[rect.page],{x:rect.x,y:rect.y,width:rect.width,height:rect.height,borderWidth:.5});if(raw===true)field.check();else field.uncheck();continue;}
  let text=pdfText(font,raw);if(['date','birth','signed_date'].includes(name))text=text.replace(/^(\d{4})-(\d\d)-(\d\d)$/,'$3.$2.$1');let layout=fit(text,font,rect.width,rect.height);
  if(!layout){if(amount)throw new Error('PDF_AMOUNT_TOO_WIDE');overflow.rows.push({text:rect.label+': '+text});text='siehe Anlage';layout=fit(text,font,rect.width,rect.height);if(!layout)throw new Error('PDF_FIELD_TOO_SMALL');}
  const field=form.createTextField('vvz_'+name);field.setText(text);if(layout.lines.length>1)field.enableMultiline();if(amount){field.setAlignment(TextAlignment.Right);field.enableReadOnly();}
  field.addToPage(pages[rect.page],{x:rect.x,y:rect.y,width:rect.width,height:rect.height,font,borderWidth:0,borderColor:undefined,backgroundColor:undefined,textColor:rgb(0,0,0)});field.setFontSize(layout.size);
  const baseline=rect.height>24||layout.lines.length>1?rect.height-2-layout.ascent:(rect.height-layout.ascent)/2;
  field.updateAppearances(font,()=>drawTextField({x:0,y:0,width:rect.width,height:rect.height,borderWidth:0,padding:2,color:undefined,borderColor:undefined,textColor:rgb(0,0,0),font:font.name,fontSize:layout!.size,textLines:layout!.lines.map((line,i)=>({encoded:font.encodeText(line),width:font.widthOfTextAtSize(line,layout!.size),height:layout!.ascent,x:amount?rect.width-2-font.widthOfTextAtSize(line,layout!.size):2,y:baseline-i*layout!.lineHeight}))}));
 }
 const r=template.coordinates.signature;
 if(payload.signature.mode==='blank'){const field=form.createTextField('vvz_signature');field.addToPage(pages[r.page],{...r,font,borderWidth:0,backgroundColor:undefined});field.setFontSize(9);field.setText('');field.updateAppearances(font);}
 else await drawSignature(pdf,pages[r.page],font,payload.signature,r);
 return overflow.rows.length?[overflow]:[];
}
