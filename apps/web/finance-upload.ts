import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {formRevision} from '@betreuungsbuero/contracts/values';
import type {StatementReview} from '@betreuungsbuero/contracts/finance-statement';
import {esc,hidden} from './finance-html.ts';
import {readBody,verifyWrite,type AppContext} from '@betreuungsbuero/http-context';
export async function statementForm(request:Request){
 const contentType=request.headers.get('content-type')??'';
 if(contentType.split(';')[0]==='application/x-www-form-urlencoded')return new URLSearchParams(await readBody(request,13*1024*1024));
 if(contentType.split(';')[0]!=='multipart/form-data')throw financeInvalid('Formular erforderlich.');
 const maximum=5*1024*1024;if(Number(request.headers.get('content-length'))>maximum)throw new Fault(413,'BODY_TOO_LARGE','Kontoauszug zu groß.');
 const reader=request.body?.getReader();if(!reader)throw financeInvalid();const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maximum){await reader.cancel();throw new Fault(413,'BODY_TOO_LARGE','Kontoauszug zu groß.');}chunks.push(value);}}finally{reader.releaseLock();}
 let form:FormData;try{form=await new Response(Buffer.concat(chunks),{headers:{'Content-Type':contentType}}).formData();}catch{throw financeInvalid();}
 const values=new URLSearchParams();let fileText='';
 for(const [key,value] of form){if(form.getAll(key).length!==1)throw financeInvalid();
  if(key==='file'){if(typeof value==='string')throw financeInvalid();if(value.size){if(value.size>4*1024*1024)throw financeInvalid('Auszug darf höchstens 4 MiB groß sein.');try{fileText=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await value.arrayBuffer());}catch{throw financeInvalid('Bitte den Kontoauszug als UTF-8-Datei exportieren.');}}}
  else{if(typeof value!=='string')throw financeInvalid();values.set(key,value);}
 }
 if(fileText){if(values.get('text')?.trim())throw financeInvalid('Entweder eine Datei auswählen oder Auszugstext einfügen.');values.set('text',fileText);}return values;
}

export function compareStatement(form:URLSearchParams,review:StatementReview,decisions:string[]){
 const describe=(r:StatementReview['incoming'])=>`<strong>${esc(r.counterparty||'Buchung')} · ${esc(r.amount.replace('.',','))} EUR</strong>
  <p>Buchung ${esc(r.bookingDate)} · Wertstellung ${esc(r.valueDate)}</p><p>${esc(r.purpose)}</p><small>${esc(r.id)}</small>`;
 return `<p>Die neue Buchung hat denselben Betrag und Buchungstag wie eine gespeicherte Buchung. Ist es derselbe Umsatz?</p>
  <h2>Im Auszug</h2>${describe(review.incoming)}
  <form method="post">${['csrf','mutationId','revision','entry'].map(k=>hidden(k,form.get(k)!)).join('')}
  ${hidden('original',Buffer.from(form.get('text')!,'utf8').toString('base64url'))}${hidden('decisions',JSON.stringify(decisions))}
  <fieldset><legend>Zuordnung auswählen</legend>
  ${review.candidates.map(item=>`<label><input type="radio" name="answer" required value="${esc(item.id)}">Vorhandene Buchung verwenden</label>${describe(item)}`).join('')}
  <label><input type="radio" name="answer" required value="new">Es ist ein eigener Umsatz. Zusätzlich übernehmen.</label></fieldset>
  <p>Der Auszug wird erst nach dem letzten Vergleich gespeichert.</p><button>Auswahl übernehmen und Import fortsetzen</button></form>`;
}
export function statementInput(ctx:AppContext,request:Request,form:URLSearchParams){
 let decisions:string[]=[];
 if([...form.keys()].some(k=>!['csrf','mutationId','revision','entry','text','original','decisions','answer'].includes(k)||form.getAll(k).length!==1))throw financeInvalid();verifyWrite(request,ctx,form.get('csrf'));
 if(form.has('original')){
  if(form.has('text')||!form.get('answer')||!/^[a-zA-Z0-9_-]+$/.test(form.get('original')!))throw financeInvalid();
  try{
   const before=JSON.parse(form.get('decisions')!);if(!Array.isArray(before))throw financeInvalid();
   decisions=[...before,form.get('answer')!];
   form.set('text',new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.from(form.get('original')!,'base64url')));
  }catch{throw financeInvalid();}
 }else if(form.has('decisions')||form.has('answer'))throw financeInvalid();
 const expectedRevision=formRevision(form.get('revision')??'');if(expectedRevision===null)throw financeInvalid();
 return {mutationId:form.get('mutationId')??'',entry:form.get('entry')??'',expectedRevision,...(decisions.length?{decisions}:{}),text:form.get('text')??''};
}
