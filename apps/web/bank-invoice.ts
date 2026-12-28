import {financeContext,verifyWrite,type AppContext} from '@betreuungsbuero/http-context';
import {validIban,normalizedIban} from '@betreuungsbuero/contracts/finance-bank';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {esc,hidden} from './finance-html.ts';
import {statementForm} from './finance-upload.ts';

export function invoiceForm(action:string,csrf:string,entry:string,revision:number){
 return `<details><summary>Überweisung aus einer Rechnung vorbereiten</summary>
 <form method="post" action="${esc(action)}" enctype="multipart/form-data">
 ${hidden('csrf',csrf)}${hidden('entry',entry)}${hidden('revision',revision)}
 <p>Genau eine Quelle wählen. Die Auswertung erfolgt lokal. Eindeutige Angaben werden zur Prüfung in das Formular eingetragen.</p>
 <label>Rechnungstext oder OCR-Ergebnis<textarea name="text" maxlength="100000"></textarea></label>
 <label>Textdatei (UTF-8)<input name="file" type="file" accept=".txt,text/plain"></label>
 ${action.startsWith('/faelle/')?'<label>Versionskennung aus der Fallakte (Text oder gespeichertes OCR-Ergebnis)<input name="version" maxlength="36"></label>':''}
 <button>Angaben übernehmen und prüfen</button></form></details>`;
}

export function invoiceValues(text:string){
 if(!text.trim()||text.includes('\0')||text.length>100000)throw financeInvalid('Bitte einen Rechnungstext mit bis zu 100.000 Zeichen verwenden.');
 const lines=text.split(/[\r\n]+/).map(x=>x.trim());
 function field(pattern:RegExp,convert=(x:string)=>x){
  const values=new Set<string>();
  for(const line of lines){const match=pattern.exec(line);if(match)values.add(convert(match[1]));}
  return values.size===1?[...values][0]:'';
 }
 const iban=field(/^(?:IBAN|Empfänger-IBAN)\s*:?\s*([A-Z]{2}\d{2}[A-Z0-9 ]{11,46})$/i,normalizedIban);
 const amount=field(/^(?:Rechnungsbetrag|Endbetrag|Gesamtbetrag|Zahlbetrag|Zu zahlen|Bruttobetrag)\s*:?\s*(?:(?:EUR|€)\s*)?((?:\d{1,3}(?:\.\d{3}){1,2}|\d{1,9}),\d{2}|\d{1,9}\.\d{2})\s*(?:EUR|€)?$/i,x=>x.includes(',')?x.replaceAll('.','').replace(',','.'):x);
 return {iban:validIban(iban)?iban:'',amount:/^(?:0|[1-9]\d{0,8})\.\d\d$/.test(amount)&&amount!=='0.00'?amount:'',
  bic:field(/^BIC\s*:?\s*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)$/i,x=>x.toUpperCase()),
  name:field(/^(?:Zahlungsempfänger|Kontoinhaber|Empfänger)\s*:\s*(.{1,70})$/i),
  purpose:field(/^(?:Verwendungszweck|Zahlungsreferenz)\s*:\s*(.{1,140})$/i)||
   field(/^Rechnungs(?:nummer|-?nr\.?)\s*:\s*([a-z0-9./_-]{1,60})$/i,x=>'Rechnung '+x)};
}
export async function invoiceDraft(ctx:AppContext,request:Request,caseId?:string){
 const f=await statementForm(request);
 verifyWrite(request,ctx,f.get('csrf'));
 const revision=formRevision(f.get('revision')??''),entry=f.get('entry')??'',version=f.get('version')?.trim();
 if(revision===null||[...f.keys()].some(k=>!['csrf','revision','entry','text',...(caseId?['version']:[])].includes(k)||f.getAll(k).length!==1))throw financeInvalid();
 let text=f.get('text')??'';
 if(caseId&&version){
  if(text.trim())throw financeInvalid('Nur eine Rechnungsquelle auswählen.');
  text=await financeContext(ctx).invoiceText(ctx.actor,caseId,version);
 }
 return {entry,revision,values:invoiceValues(text)};
}
