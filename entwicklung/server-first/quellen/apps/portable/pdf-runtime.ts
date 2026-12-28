import {formPdf} from './form-pdf.ts';
import type {PortableForm} from '@betreuungsbuero/offline/portable';
import {topicOptions,targetOptions} from '@betreuungsbuero/contracts/documentation';
import {PDFDocument,rgb,type PDFFont} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {parsePortableWork,isDocument,type PortableWork} from '@betreuungsbuero/offline/portable';
import {parseScope,type Scope} from '@betreuungsbuero/offline/vault-model';
export type PdfWork={work:PortableWork;scope:Scope;generation:number;sourceSha256:string;capturedAt:string;includeInternal:boolean};
export type PdfSource = PdfWork | Omit<PdfWork,'work'> & {work:PortableForm;selectedFields:string[]};
function text(font:PDFFont,value:string){
 const normalized=value.replace(/\r\n?/g,'\n').replace(/\t/g,'    '),characters=new Set(font.getCharacterSet());
 if(/[\u0000-\u0008\u000b-\u001f\u007f\u0590-\u08ff\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(normalized)||[...normalized].some(c=>c!=='\n'&&!characters.has(c.codePointAt(0)!)))throw Error('Die Schrift unterstützt einzelne Zeichen oder die Schreibrichtung nicht. Es wurde kein unvollständiges PDF angeboten. Die Arbeitsdatei bleibt erhalten.');
 return normalized;
}
function lines(font:PDFFont,value:string,size:number,width:number){
 const result:string[]=[];
 for(const paragraph of text(font,value).split('\n')){let line='';for(const char of paragraph){if(line&&font.widthOfTextAtSize(line+char,size)>width){const split=line.lastIndexOf(' ');if(split>line.length/2){result.push(line.slice(0,split));line=line.slice(split+1);}else{result.push(line);line='';}}line+=char;}result.push(line);}
 return result;
}
function workPdf(input:PdfWork){
 const work=parsePortableWork(input.work);
 const phase={ready:'Unveränderte Ausgangskopie',pending:'Lokal geändert; noch nicht übertragen',sending:'Übertragung unbestätigt',confirmed:'Gespeicherte Serverquittung vorhanden',conflict:'Abweichender Serverstand; Klärung erforderlich'}[work.phase];
 const labels=(codes:string[],options:readonly (readonly [string,string])[])=>codes.map(code=>options.find(([key])=>key===code)?.[1]??'Bisherige Zuordnung: '+code).join('\n')||'Keine Zuordnung';
 const sections:[string,string][]=[];
 if(isDocument(work)){
  sections.push(['Vorgangstext',work.fields.freeDetail],['Berichtsfreigabe',work.fields.reportRelevant?'In der Arbeitskopie zur Berichtsverwendung ausgewählt.':'In der Arbeitskopie nicht zur Berichtsverwendung ausgewählt.'],['Themen',labels(work.fields.topicCodes,topicOptions)],['Berichtszuordnung',labels(work.fields.reportTargets,targetOptions)]);
  if(input.includeInternal)sections.push(['Interne Notiz – ausdrücklich für diese Ausgabe ausgewählt',work.fields.note]);
 }else sections.push(['Gesundheitsnotiz',work.note]);
 return {title:work.title,caseId:work.caseId,baseRevision:work.baseRevision,entry:isDocument(work)?'\nDokumentation: '+work.entryId:'',phase,sections};
}
export async function render(fontBytes:Uint8Array,input:PdfSource){
 const scope=parseScope(input.scope);
 const form='selectedFields' in input;
 if(scope.mode!==(form?'form-draft':'poc'))throw Error('Datei und Formularart passen nicht zusammen.');
 const source=form?formPdf(input.work,input.selectedFields):workPdf(input);
 if(!Number.isSafeInteger(input.generation)||input.generation<1||!/^[a-f0-9]{64}$/.test(input.sourceSha256)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(input.capturedAt)||!Number.isFinite(Date.parse(input.capturedAt))||typeof input.includeInternal!=='boolean'||fontBytes.length>1048576)throw Error('PDF-Ausgangsdaten sind ungültig.');
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);const font=await pdf.embedFont(fontBytes,{subset:true}),stamp=new Date(input.capturedAt);
 pdf.setCreationDate(stamp);pdf.setModificationDate(stamp);pdf.setTitle('Lokale Arbeitskopie: '+text(font,source.title));pdf.setAuthor(text(font,scope.actor));pdf.setCreator('Betreuungsbüro / portable-work.v1');pdf.setProducer('Betreuungsbüro / portable-work.v1');pdf.setKeywords(['Lokale Arbeitskopie','source-sha256:'+input.sourceSha256]);
 const sections:[string,string][]=[['Lokale Arbeitskopie',source.title],['Hinweis','Aus einer verschlüsselten Arbeitsdatei erstellt. Der aktuelle Serverstand wurde nicht geprüft. Diese Ausgabe ersetzt keine Serverübertragung.'],['Zuordnung',`Büroadresse: ${scope.origin}\nNutzer: ${scope.actor}\nFall: ${source.caseId}${source.entry}\nAusgangsversion: ${source.baseRevision}\nDateifassung: ${input.generation}\nGespeicherter Zustand: ${source.phase}\nErstellt: ${input.capturedAt}`]];
 sections.push(...source.sections);
 sections.push(['Quelldatei-Prüfsumme (SHA-256)',input.sourceSha256]);
 // Validate every selected character before laying out any part of the result.
 const blocks=sections.map(([heading,body])=>({heading:lines(font,heading,13,499),body:lines(font,body,10,499)}));
 let page=pdf.addPage([595,842]),y=794;
 const add=(line:string,size:number,advance:number)=>{if(y-advance<55){if(pdf.getPageCount()>=40)throw Error('Das PDF überschreitet 40 Seiten. Die Arbeitsdatei bleibt unverändert.');page=pdf.addPage([595,842]);y=794;}page.drawText(line,{x:48,y,size,font,color:rgb(.08,.15,.14)});y-=advance;};
 for(const block of blocks){if(y<110){if(pdf.getPageCount()>=40)throw Error('Das PDF überschreitet 40 Seiten. Die Arbeitsdatei bleibt unverändert.');page=pdf.addPage([595,842]);y=794;}for(const line of block.heading)add(line,13,19);for(const line of block.body)add(line,10,15);y-=15;}
 for(const [index,p] of pdf.getPages().entries())p.drawText(`Lokale Arbeitskopie · ${index+1} / ${pdf.getPageCount()}`,{x:48,y:28,size:8,font,color:rgb(.3,.3,.3)});
 const bytes=await pdf.save();if(bytes.length>8*1024*1024)throw Error('Das PDF ist zu groß. Die Arbeitsdatei bleibt unverändert.');return bytes;
}
