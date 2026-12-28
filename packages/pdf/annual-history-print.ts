import {type PDFDocument,type PDFFont,type PDFPage,rgb} from 'pdf-lib';
import {annualHistoryLabels,pdfHistoricalSupplement,type PdfHistoricalSupplement} from '@betreuungsbuero/contracts/pdf-history';
import {pdfText,newPage} from './layout.ts';
// Whitespace is retained while wrapping. The immutable snapshot additionally
// preserves original JSON types, arrays, empty strings and absent fields.
export function annualHistoryPrint(pdf:PDFDocument,font:PDFFont,input:PdfHistoricalSupplement){
 const model=pdfHistoricalSupplement(input),pages:PDFPage[]=[];let page!:PDFPage,y=0;const supported=new Set(font.getCharacterSet());
 function next(){page=newPage(pdf);pages.push(page);y=745;page.drawText('Historische Zusatzangaben zum Jahresbericht',{x:40,y:795,size:12,font});page.drawLine({start:{x:40,y:779},end:{x:555,y:779},color:rgb(.5,.5,.5),thickness:.5});}
 function block(raw:string,size=9){
  // Show control characters as a visible Unicode code point, rather than silently removing them.
  const printable=raw.replace(/[\p{Cc}\p{Cf}\p{Script=Arabic}\p{Script=Hebrew}]/gu,c=>c==='\n'?'\n':'\\u{'+c.codePointAt(0)!.toString(16)+'}');
  for(const c of printable)if(c!=='\n'&&!supported.has(c.codePointAt(0)!))throw Error('PDF_UNSUPPORTED_TEXT');
  for(const paragraph of printable.split('\n')){const lines:string[]=[];let line='',width=0;for(const c of paragraph){const w=font.widthOfTextAtSize(c,size);if(line&&width+w>510){lines.push(line);line='';width=0;}line+=c;width+=w;}lines.push(line);for(const text of lines){if(!page||y<64+size*1.5)next();if(font.widthOfTextAtSize(text,size)>515)throw Error('PDF_LAYOUT_WIDTH');page.drawText(pdfText(font,text),{x:40,y,size,font});y-=size*1.5;}}y-=6;
 }
 const labels:Record<string,string>={amount:'Betrag',category:'Kategorie',details:'Einzelheiten',description:'Beschreibung',institution:'Institut',reference:'Kennung',type:'Art',note:'Notiz'};
 const child=(path:string,label:string)=>path?path+' / '+label:label;
 function value(v:unknown,path:string){if(Array.isArray(v)){if(!v.length){block(child(path,'(leere Liste)'));return;}for(const [i,row]of v.entries())value(row,child(path,'Position '+(i+1)));return;}if(v&&typeof v==='object'){const keys=Object.keys(v).sort();if(!keys.length){block(child(path,'(leere Feldgruppe)'));return;}for(const k of keys)value((v as Record<string,unknown>)[k],child(path,Object.hasOwn(labels,k)?labels[k]:'Originalfeld „'+k+'“'));return;}if(path)block(path,8);block(typeof v==='string'?(v===''?'(leerer Text)':v):v===null?'(kein Wert)':typeof v==='boolean'?(v?'Ja':'Nein'):JSON.stringify(v));}
 block('Ausdrücklich ausgewählte frühere Angaben. Sie sind keine Zuordnung zu den Kästchen oder Betragsfeldern des Originalvordrucks. Es werden keine Summen, Mietanteile, Kostenträger oder Erklärungen daraus abgeleitet.');
 block('Die gespeicherten Eingaben zur Ausgabe erhalten die vollständigen Werte und Datentypen. Diese Anlage gehört gemeinsam mit dem Originalvordruck zur Arbeitskopie.');
 for(const id of Object.keys(model.fields).sort()){if(y<140)next();block(annualHistoryLabels[id as keyof typeof annualHistoryLabels],11);value(model.fields[id],'');}
 for(const [i,p]of pages.entries())p.drawText('Historische Anlage '+(i+1)+' von '+pages.length,{x:40,y:28,size:8,font});
}
