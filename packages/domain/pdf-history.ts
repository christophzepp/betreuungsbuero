import {annualHistoryKeys,pdfHistoricalSupplement} from '@betreuungsbuero/contracts/pdf-history';
import {pdfInvalid,type PdfTemplate} from '@betreuungsbuero/contracts/pdf-export';
// Only stored legacy values move to the explicitly selected appendix. New manual
// replacements still pass the ordinary original-position validation afterwards.
export function annualHistoricalFields(template:PdfTemplate,source:Record<string,unknown>){
 if(template.mode!=='coordinate'||!['annual_assets_original_positions','annual_noassets_original_positions'].includes(template.id))throw pdfInvalid('Diese Vorlage unterstützt keine historische Zusatzanlage.');
 const fields={...source},retained:Record<string,unknown>={};
 for(const id of annualHistoryKeys(template.reportId)){
  const raw=source[id];if(raw===undefined||raw===null||raw===''||Array.isArray(raw)&&!raw.length)continue;const field=template.fields.find(f=>f.id===id);
  if(field?.type==='coordinate-choice'){
   let value:unknown=raw;if(field.multiple&&typeof raw==='string'&&raw.startsWith('[')){try{value=JSON.parse(raw);}catch{value=raw;}}
   const choices=Array.isArray(value)?value:[value];if((field.multiple||choices.length<=1)&&choices.length<=20&&new Set(choices).size===choices.length&&choices.every(v=>typeof v==='string'&&field.options?.includes(v)))continue;
  }
  retained[id]=raw;delete fields[id];
 }
 return {fields,...(Object.keys(retained).length?{historicalSupplement:pdfHistoricalSupplement({schemaVersion:1,reportId:template.reportId,fields:retained})}:{})};
}
