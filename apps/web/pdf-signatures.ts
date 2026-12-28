import {pdfInvalid,pdfSignature,type PdfSignature} from '@betreuungsbuero/contracts/pdf-export';
import {esc,hidden,field,choice} from './file-html.ts';
export function signatureFields(signature:PdfSignature={mode:'blank'},prefix='',label='Unterschrift'){
 return '<fieldset><legend>'+esc(label)+'</legend>'+choice(prefix+'signatureMode',label,signature.mode,[['blank','Unterschriftsfeld leer lassen'],['name','Namenswiedergabe'],['image','Unterschriftsbild einsetzen']])+field(prefix+'signatureName',prefix?label+': Name für die Namenswiedergabe':'Name für die Namenswiedergabe',signature.mode==='name'?signature.value:'')+'<label>'+esc(prefix?label+': Unterschriftsbild (PNG/JPEG, höchstens 256 KB)':'Unterschriftsbild (PNG/JPEG, höchstens 256 KB)')+'<input type="file" name="'+esc(prefix)+'signatureFile" accept="image/png,image/jpeg"></label>'+hidden(prefix+'signatureImage',signature.mode==='image'?signature.value:'')+'</fieldset>';
}
export const extraSignatureKey=(key:string)=>/^s\.[a-z][a-z0-9_]{0,49}\.signature(?:Mode|Name|Image|File)$/.test(key);
export async function signatureInput(form:FormData,prefix=''):Promise<PdfSignature>{
 const str=(name:string)=>{const v=form.get(prefix+name);if(typeof v!=='string')throw pdfInvalid();return v;};let image=str('signatureImage');const upload=form.get(prefix+'signatureFile');if(upload instanceof File&&upload.size){if(upload.size>262144||!['image/png','image/jpeg'].includes(upload.type))throw pdfInvalid('PNG/JPEG bis 256 KB erforderlich.');image='data:'+upload.type+';base64,'+Buffer.from(await upload.arrayBuffer()).toString('base64');}
 const mode=str('signatureMode'),signature=mode==='blank'?{mode}:{mode,value:mode==='name'?str('signatureName'):image};pdfSignature(signature);return signature;
}
