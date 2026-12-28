import {pdfInvalid,type PdfPayload,type PdfTemplate} from '@betreuungsbuero/contracts/pdf-export';import {validDay} from '@betreuungsbuero/contracts/values';
export function coordinatePayload(template:PdfTemplate,fields:Record<string,unknown>,signature:PdfPayload['signature']):PdfPayload{
 if(!template.overlay)throw pdfInvalid('Die Originalzuordnung fehlt.');const values:Record<string,string>={};
 for(const [id,raw] of Object.entries(fields)){
  if(raw===undefined||raw===null||raw===''||Array.isArray(raw)&&!raw.length)continue;
  const field=template.fields.find(f=>f.id===id);if(!field)throw pdfInvalid('Für diese gespeicherte Angabe fehlt eine Originalposition: '+id+'. Bitte den Ausgangsstand prüfen.');
  if(field.type==='coordinate-choice'){
   let parsed=raw;if(field.multiple&&typeof raw==='string'&&raw.startsWith('[')){try{parsed=JSON.parse(raw);}catch{throw pdfInvalid('Die Mehrfachauswahl ist ungültig.');}if(!Array.isArray(parsed))throw pdfInvalid();}const list=Array.isArray(parsed)?parsed:[parsed];if(!field.multiple&&list.length>1||list.length>20||new Set(list).size!==list.length||list.some(v=>typeof v!=='string'||!field.options?.includes(v)))throw pdfInvalid('Die Auswahl „'+field.label+'“ lässt sich nicht eindeutig in der Originalvorlage abbilden.');
   values[id]=JSON.stringify(list);
  }else{
   if(typeof raw!=='string'||raw.length>30000)throw pdfInvalid('Die Angabe „'+field.label+'“ muss als Text vorliegen.');
   if(field.type==='date'&&!validDay(raw))throw pdfInvalid('Die Angabe „'+field.label+'“ benötigt ein vollständiges Datum (JJJJ-MM-TT).');values[id]=raw;
  }
 }
 if(template.reportId.startsWith('annual_')&&values.allowance_decision===JSON.stringify(['Verzicht ausdrücklich erklären'])&&values.allowance_treasury)throw pdfInvalid('Verzicht und Antrag auf Auszahlung aus der Staatskasse widersprechen sich. Bitte wählen Sie die beabsichtigte Erklärung.');
 return {values,sections:[],signature};
}
