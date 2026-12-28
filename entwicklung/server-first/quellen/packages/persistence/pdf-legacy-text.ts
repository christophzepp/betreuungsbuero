import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import {pdfInvalid} from '@betreuungsbuero/contracts/pdf-export';
import {letterheadFields,settingsValue,type Letterhead} from '@betreuungsbuero/contracts/settings';

export function capturedLetterhead(value:unknown){
 if(!value)throw pdfInvalid('Bitte zuerst einen Briefkopf in den Büroeinstellungen hinterlegen.');
 settingsValue('letterhead',value);
 const saved=value as Letterhead;
 if(!letterheadFields.some(k=>saved[k].trim()))throw pdfInvalid('Der gespeicherte Briefkopf ist leer.');
 return saved;
}

// Only the historical free_text field contains editor HTML. Body, subject and
// manually entered values are plain text. Never resolve images or execute links.
type Node=DefaultTreeAdapterMap['childNode'];
export function archivedParagraphs(raw:string){
 const invalid=()=>pdfInvalid('Dieses Freidokument enthält nicht unterstützte Inhalte. Bitte vor der Ausgabe im Original prüfen.');
 if(raw.length>100000)throw invalid();
 if(!/<[a-z!/?]/i.test(raw))return raw;
 const fragment=parseFragment(raw,{onParseError(){throw invalid();}});
 const lines:string[]=[];
 let text='',nodes=0;
 const flush=(force=false)=>{if(text||force)lines.push(text);text='';};
 const block=new Set(['p','div','li','blockquote','h1','h2','h3','h4','h5','h6','ol','ul','pre']);
 const inline=new Set(['span','b','strong','u','i','em','sup','sub','del','s','font','code','small','mark','strike']);
 function visit(node:Node,depth:number,marker=''){
  if(++nodes>10000||depth>32)throw invalid();
  if(node.nodeName==='#text'&&'value' in node){
   if(!text&&/^\s+$/.test(node.value)&&/[\r\n]/.test(node.value))return;
   text+=node.value;return;
  }
  if(!('tagName' in node)||node.namespaceURI!=='http://www.w3.org/1999/xhtml')throw invalid();
  const tag=node.tagName;
  if(node.attrs.some(a=>a.name==='hidden'||a.name==='aria-hidden'&&a.value==='true'||a.name==='style'&&/(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(a.value)))throw invalid();
  if(tag==='br'){flush(true);return;}
  if(!block.has(tag)&&!inline.has(tag))throw invalid();
  if(block.has(tag))flush();
  const start=lines.length;
  if(tag==='li')text+=marker;
  let index=0;
  if(tag==='ol'&&node.attrs.some(a=>['start','reversed','type'].includes(a.name)))throw invalid();
  for(const child of node.childNodes){
   const prefix='tagName' in child&&child.tagName==='li'?(tag==='ol'?String(++index)+'. ':'• '):'';
   visit(child,depth+1,prefix);
  }
  if(block.has(tag))flush(lines.length===start);
 }
 for(const node of fragment.childNodes)visit(node,0);
 flush();
 return lines.join('\n');
}
export function legacyLetter(source:Record<string,unknown>){
 if(source.reportId!=='free_document')return source;
 const data=source.data as Record<string,unknown>|undefined;
 const fields=data?.fields as Record<string,unknown>|undefined;
 if(!fields||typeof fields!=='object'||Array.isArray(fields))return source;
 const get=(v:unknown)=>typeof v==='object'&&v!==null&&Object.hasOwn(v,'value')?Reflect.get(v,'value'):v;
 const body=get(fields.free_text),reference=get(fields.free_reference);
 const legacyBody=Object.hasOwn(fields,'free_text');
 if(legacyBody&&typeof body!=='string'||reference!=null&&typeof reference!=='string')throw pdfInvalid('Das ältere Freidokument ist nicht eindeutig.');
 const projected=legacyBody?archivedParagraphs(body as string):undefined;
 if(legacyBody&&Object.hasOwn(fields,'body')&&get(fields.body)!==projected)
  throw pdfInvalid('Zwei unterschiedliche Textfelder im Freidokument. Bitte den gewünschten Stand auswählen.');
 if(Object.hasOwn(fields,'free_reference')&&Object.hasOwn(fields,'reference')&&get(fields.reference)!==reference)
  throw pdfInvalid('Zwei unterschiedliche Betreffzeilen im Freidokument. Bitte den gewünschten Stand auswählen.');
 // The shipping subject is not the letter's reference. Prompt notes, stored
 // signature IDs and other internal metadata are never projected.
 const copy={...fields};
 for(const k of ['free_subject','free_reference','free_text','signature','signatureId','signature_id','promptNotes'])delete copy[k];
 if(reference)copy.reference={value:reference};
 if(legacyBody)copy.body={value:projected};
 return {...source,data:{...data,fields:copy}};
}
