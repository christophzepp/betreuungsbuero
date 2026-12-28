import {annualHistoricalFields} from './pdf-history.ts';
import {coordinatePayload} from './pdf-coordinate.ts';
import {pdfInvalid,type PdfTemplate,type PdfExportRequest,type PdfPayload,type PdfSection} from '@betreuungsbuero/contracts/pdf-export';
import type {FinanceTemplateData} from '@betreuungsbuero/contracts/finance-template';
import {assetPayload,pdfRows,pdfMoney} from './pdf-assets.ts';
import {cents} from './finance-money.ts';
import {documentationDay} from './report-day.ts';
import {assetInputFields} from '@betreuungsbuero/contracts/pdf-export';
function object(v:unknown):Record<string,unknown>{return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};}
export function archiveFields(raw:unknown,template:PdfTemplate){
 const a=object(raw);if(a.reportId!==template.reportId)throw pdfInvalid('Der archivierte Formularstand gehört zu einem anderen Vordruck.');
 if(!a.data||typeof a.data!=='object'||Array.isArray(a.data))throw pdfInvalid('Der archivierte Formularstand ist nicht eindeutig.');
 const fields=object(a.data).fields;
 if(fields!==undefined&&(!fields||typeof fields!=='object'||Array.isArray(fields)))throw pdfInvalid('Die archivierten Formularfelder sind nicht eindeutig.');
 return Object.fromEntries(Object.entries(object(fields)).map(([k,v])=>{
  if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'||Array.isArray(v)){
   if(!template.fields.some(f=>f.id===k)&&!Object.hasOwn(assetInputFields,k)&&!['body','notes'].includes(k))
    throw pdfInvalid('Unbekanntes unbeschriftetes Archivfeld. Bitte vor der Ausgabe prüfen.');
   return [k,v];
  }
  if(!Object.hasOwn(object(v),'value')&&Object.keys(object(v)).some(key=>!['source','cleared','reviewed','updatedAt','promptNotes'].includes(key)))
   throw pdfInvalid('Unbekannter Feldaufbau im archivierten Formular. Bitte die Angaben prüfen.');
  return [k,object(v).value];
 }));
}
export function pdfPayload(template:PdfTemplate,request:PdfExportRequest,source:Record<string,unknown>|FinanceTemplateData):PdfPayload{
 let fields:Record<string,unknown>=['archive','report'].includes(request.source.kind)?archiveFields(source,template):{};
 if(request.includeLetterhead&&template.mode!=='text')throw pdfInvalid('Ein Textbriefkopf ist nur bei Briefen und Freidokumenten möglich.');
 // Map civil dates only from stored data. Manually entered dates still require canonical ISO values.
 for(const field of template.fields)if(field.type==='date'&&typeof fields[field.id]==='string'){
  const raw=fields[field.id] as string;
  if(!raw.includes('T'))fields[field.id]=documentationDay(raw)||raw;
 }
 const allowed=new Set(template.mode==='asset'?Object.keys(assetInputFields):[...template.fields.filter(f=>f.type!=='signature').map(f=>f.id),'body','notes']);
 if(Object.keys(request.values).some(k=>!allowed.has(k)))throw pdfInvalid('Ein Eingabefeld gehört nicht zu dieser Vorlage.');
 if(request.additionalSignatures&&Object.keys(request.additionalSignatures).some(k=>!Object.hasOwn(template.overlay?.additionalSignatures??{},k)))throw pdfInvalid('Für diese zusätzliche Unterschrift fehlt ein Feld in der Vorlage.');
 let historicalSupplement:PdfPayload['historicalSupplement'];if(request.historicalSupplement){if(!['archive','report'].includes(request.source.kind))throw pdfInvalid();const projected=annualHistoricalFields(template,fields);fields=projected.fields;historicalSupplement=projected.historicalSupplement;}
 fields={...fields,...request.values};if(template.mode==='coordinate'){if(request.source.kind==='finance')throw pdfInvalid();return {...coordinatePayload(template,fields,request.signature),...(historicalSupplement?{historicalSupplement}:{}),...(request.additionalSignatures?{additionalSignatures:request.additionalSignatures}:{})};}let sections:PdfSection[]=[];
 if(request.source.kind==='finance'){
  const s=source as FinanceTemplateData;
  if(!['asset_inventory','accounting'].includes(template.reportId))throw pdfInvalid('Dieser Vordruck hat keine Finanzzuordnung.');
  if(!s.templates.some(t=>t.id===template.id&&t.sha256===template.resource?.sha256))throw pdfInvalid('Die Finanzübergabe verweist auf eine andere Vorlage.');
  if(template.reportId==='asset_inventory'){
   const side=request.source.side;fields.asset_inventory_items=[...s.assets[side],...s.assets[side==='begin'?'debtsBegin':'debtsEnd'].map(r=>({...r,category:r.category==='Hypothek / Grundschuld'?r.category:'Sonstige Schuld',description:[r.category,r.details].filter(Boolean).join(' · ')}))];const day=side==='begin'&&s.accounting.from?s.accounting.from:s.day;
   if(s.accounting.from&&fields.avi_date&&fields.avi_date!==day)throw pdfInvalid('Der Stichtag muss zur ausgewählten Seite des Finanzstands passen.');
   fields.avi_date=fields.avi_date||day;
  }else {
   sections=accountingSections(s.accounting);
   if(s.accounting.from)sections.unshift({title:'Berichtszeitraum',rows:[{text:s.accounting.from+' bis '+s.accounting.through+' (einschließlich)'}]});
  }
 }
 if(template.mode==='asset'){const result=assetPayload(fields),known=new Set([...Object.keys(assetInputFields),'asset_inventory_items','avi_income','avi_expenses','avi_monthly_expenses','avi_relatives']);const extra=Object.entries(fields).filter(([k,v])=>!known.has(k)&&v!==undefined).map(([k,v])=>({text:k+': '+(typeof v==='string'?v:JSON.stringify(v))}));if(extra.length)result.sections.push({title:'Weitere Angaben aus dem Formularstand',rows:extra});return {...result,signature:request.signature};}
 if(template.reportId==='accounting'&&request.source.kind!=='finance'&&object(object(source).data).accounting!==undefined)sections.push(...accountingSections(object(object(source).data).accounting));
 const values:Record<string,string|boolean>={};
 if(template.mode==='text'&&typeof fields.reference==='string'&&fields.reference){values.reference=fields.reference;sections.push({title:'Betreff',rows:[{text:fields.reference}]});delete fields.reference;}
 for(const [k,v] of Object.entries(fields).sort(([a],[b])=>a<b?-1:a>b?1:0)){
  if(v===undefined)continue;const meta=template.fields.find(f=>f.id===k);if(meta?.type==='signature')continue;const text=typeof v==='string'?v:typeof v==='boolean'?(v?'Ja':'Nein'):JSON.stringify(v);
  if(meta?.type==='checkbox'){const raw=String(v).trim().toLowerCase();if(!['','ja','nein','true','false','1','0','x','on','off'].includes(raw))throw pdfInvalid('Die Auswahl im Feld '+meta.label+' ist nicht eindeutig.');values[k]=['ja','true','1','x','on'].includes(raw);}
  else{if(meta?.type==='select'&&text&&!meta.options?.includes(text))throw pdfInvalid('Die Auswahl im Feld '+meta.label+' ist in diesem Vordruck nicht vorhanden.');values[k]=typeof v==='boolean'?v:text;}
  sections.push({title:meta?.label??(k==='body'?'Dokumenttext':k==='notes'?'Ergänzende Angaben':k),rows:[{text:text||'(keine Angabe)'}]});
 }
 if(!sections.length)sections.push({title:'Angaben',rows:[{text:'Keine ergänzenden Angaben erfasst.'}]});
 return {values,sections,signature:request.signature,...(template.mode==='text'?{textDocument:true as const}:{})};
}
export function accountingSections(value:unknown):PdfSection[]{
 const accounts=pdfRows(object(value).accounts);if(accounts.length>100)throw pdfInvalid('Höchstens 100 Konten pro Rechnungslegung.');let allOpening=0n,allClosing=0n;
 const result=accounts.map((a,i)=>{
  if(a.currency!=='EUR')throw pdfInvalid('Fremdwährungen vor der Rechnungslegung gesondert klären.');const start=cents(a.openingBalance),end=cents(a.closingBalance);if(start===null||end===null)throw pdfInvalid('Kontosalden fehlen.');let balance=start;allOpening+=start;allClosing+=end;
  const rows=pdfRows(a.transactions).map((r,j)=>{const n=cents(r.amount);if(n===null||r.currency!=='EUR')throw pdfInvalid('Buchungsbetrag ist nicht eindeutig.');balance+=n;if(r.balance!==undefined&&cents(r.balance)!==balance)throw pdfInvalid('Kontosaldo und Buchungen stimmen nicht überein.');return {text:`${j+1}. ${r.bookingDate??''} · ${r.counterparty??''}\n${r.purpose??''}\nSaldo: ${pdfMoney(balance)} EUR${r.originalId?' · Original: '+r.originalId:''}${r.receiptVersion?' · Belegversion: '+r.receiptVersion:''}`,amount:pdfMoney(n)+' EUR'};});
  if(balance!==end)throw pdfInvalid('Abschlusssaldo und Buchungen stimmen nicht überein.');
  return {title:`Konto ${i+1}: ${a.name??a.id??''}`,rows:[{text:'Anfangsbestand',amount:pdfMoney(start)+' EUR'},...rows,{text:'Abschlussbestand',amount:pdfMoney(end)+' EUR'}]};
 });
 result.push({title:'Gesamtsummen über alle Konten',rows:[{text:'Anfangsbestand',amount:pdfMoney(allOpening)+' EUR'},{text:'Abschlussbestand',amount:pdfMoney(allClosing)+' EUR'}]});return result;
}
