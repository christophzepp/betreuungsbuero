import {Fault} from '@betreuungsbuero/contracts';
import type {FileEntry} from '@betreuungsbuero/contracts/files';
import {escapeIntegration as esc} from './integration-transport.ts';

type Property={name:string;space:string};
export type Selection='allprop'|'propname'|Property[];
const invalid=()=>new Fault(422,'INVALID_INPUT','Die angeforderten WebDAV-Eigenschaften prüfen.');
// Only the empty DAV property elements used for discovery. No DTD, entities, PI or external XML.
export function requestedProperties(bytes:Buffer):Selection{
 let xml:string;
 try{xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim();}catch{throw invalid();}
 if(!xml)return 'allprop';
 // JAXB clients (e.g. Sardine) declare standalone. Keep the XML 1.0 grammar
 // ordered and bounded to UTF-8. DTDs, entities and other PIs remain forbidden.
 xml=xml.replace(/^<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(["'])1\.0\1(?:[ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(["'])[Uu][Tt][Ff]-8\2)?(?:[ \t\r\n]+standalone[ \t\r\n]*=[ \t\r\n]*(["'])(?:yes|no)\3)?[ \t\r\n]*\?>/,'').trim();
 if(/<!|<\?|&|[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(xml))throw invalid();
 const stack:{tag:string;namespaces:Map<string,string>}[]=[];
 let root=false,selection:Selection|undefined;
 const tags=/<(\/?)([a-zA-Z_][\w.-]*:)?([a-zA-Z_][\w.-]*)([^<>]*?)\s*(\/?)>\s*/gy;
 while(tags.lastIndex<xml.length){
  const token=tags.exec(xml);
  if(!token)throw invalid();
  const [,closing,prefix='',name,raw,empty]=token,tag=prefix+name;
  if(closing){
   if(empty||raw.trim()||stack.pop()?.tag!==tag)throw invalid();
   continue;
  }
  const namespaces=new Map(stack.at(-1)?.namespaces),local=new Set<string>();
  const attributes=/\s+xmlns(?::([a-zA-Z_][\w.-]*))?\s*=\s*(["'])([^"'<>\s]+)\2/gy;
  while(attributes.lastIndex<raw.trimEnd().length){
   const attribute=attributes.exec(raw);
   if(!attribute)throw invalid();
   const key=attribute[1]??'';
   if(local.has(key)||/^xml/i.test(key))throw invalid();
   local.add(key);
   namespaces.set(key,attribute[3]);
  }
  const space=namespaces.get(prefix.slice(0,-1));
  if(!space||!stack.length&&(root||name!=='propfind'||space!=='DAV:'))throw invalid();
  if(!stack.length)root=true;
  else if(stack.length===1){
   if(selection||space!=='DAV:')throw invalid();
   if(name==='allprop'||name==='propname')selection=name;
   else if(name==='prop')selection=[];
   else throw invalid();
  }else if(stack.length===2&&Array.isArray(selection)&&selection.length<48){
   if(!selection.some(p=>p.name===name&&p.space===space))selection.push({name,space});
  }else throw invalid();
  if(!empty)stack.push({tag,namespaces});
 }
 if(stack.length||!selection||!selection.length)throw invalid();
 return selection;
}

export function properties(selection:Selection,href:string,entry?:FileEntry){
 const folder=!entry||entry.value.kind==='folder';
 const values=new Map<string,string>([
  ['displayname',esc((entry?.value.name??'Dokumente').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\uFFFE\uFFFF]/g,'�'))],
  ['resourcetype',folder?'<d:collection/>':'']
 ]);
 if(!folder&&entry){
  values.set('getetag',esc('"'+(entry.head||'empty')+'"'));
  if(entry.head){
   values.set('getcontenttype','application/octet-stream');
   if(entry.bytes&&/^\d+$/.test(entry.bytes))values.set('getcontentlength',entry.bytes);
   if(entry.versionDate){
    const time=new Date(entry.versionDate.replace(' ','T')+'Z');
    if(Number.isFinite(time.getTime()))values.set('getlastmodified',time.toUTCString());
   }
  }
 }
 const found:string[]=[],missing:string[]=[];
 const wanted=Array.isArray(selection)?selection:[...values.keys()].map(name=>({name,space:'DAV:'}));
 for(const {space,name} of wanted){
  if(space!=='DAV:'||!values.has(name))missing.push('<p:'+name+' xmlns:p="'+esc(space)+'"/>');
  else found.push(selection==='propname'?'<d:'+name+'/>':'<d:'+name+'>'+values.get(name)+'</d:'+name+'>');
 }
 const group=(list:string[],status:string)=>list.length?'<d:propstat><d:prop>'+list.join('')+
  '</d:prop><d:status>HTTP/1.1 '+status+'</d:status></d:propstat>':'';
 return '<d:response><d:href>'+esc(href)+'</d:href>'+group(found,'200 OK')+group(missing,'404 Not Found')+'</d:response>';
}
