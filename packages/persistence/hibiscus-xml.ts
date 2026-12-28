import {Fault} from '@betreuungsbuero/contracts';
const invalid = () => new Fault(502,'BANK_RESPONSE_INVALID','Die Bankanbieterdaten sind unvollständig oder ungültig.');
const xmlCharacter = (n:number) => n===9 || n===10 || n===13 || n>=32&&n<=0xd7ff || n>=0xe000&&n<=0xfffd || n>=0x10000&&n<=0x10ffff;
export class XmlDecimal {constructor(public readonly lexical:string){}}
export function xmlText(value:string) {
  if ([...value].some(c=>!xmlCharacter(c.codePointAt(0)!))) throw invalid();
  return value.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]!));
}
function entities(value:string) {
  if (value.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g,'').includes('&')) throw invalid();
  return value.replace(/&([^;]+);/g,(_,name:string)=>{
    if(name.startsWith('#')){const n=name.startsWith('#x')?parseInt(name.slice(2),16):Number(name.slice(1));if(!xmlCharacter(n))throw invalid();return String.fromCodePoint(n);}
    return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"} as Record<string,string>)[name];
  });
}
export function hibiscusCall(method:'hibiscus.xmlrpc.konto.find'|'hibiscus.xmlrpc.umsatz.list',params:Record<string,string>[]=[]){
  return '<?xml version="1.0" encoding="UTF-8"?><methodCall><methodName>'+method+'</methodName><params>'+params.map(p=>'<param><value><struct>'+Object.entries(p).map(([k,v])=>'<member><name>'+xmlText(k)+'</name><value><string>'+xmlText(v)+'</string></value></member>').join('')+'</struct></value></param>').join('')+'</params></methodCall>';
}
// All numeric lexical values remain strings: converting XML doubles to Number would lose cents.
export function hibiscusResponse(xml:string):unknown {
  if (Buffer.byteLength(xml)>8*1024*1024 || /<!|<\?(?!xml\s)/.test(xml) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/u.test(xml)) throw invalid();
  xml=xml.replace(/^\uFEFF?\s*<\?xml\s+[^?]*\?>/,'').trim();
  const tokens=(xml.match(/<[^>]*>|[^<]+/g)??[]).map(t=>t.startsWith('<')?t.replace(/\s+\/>$/,'/>'):t);if(tokens.length>500000)throw invalid();let at=0;
  const skip=()=>{while(tokens[at]!==undefined&&!tokens[at].trim())at++;};
  const take=(s:string)=>{skip();if(tokens[at++]!==s)throw invalid();};
  const peek=()=>{skip();return tokens[at];};
  function textUntil(close:string){let value='';while(at<tokens.length&&tokens[at]!==close){if(tokens[at].startsWith('<'))throw invalid();value+=tokens[at++];}take(close);return entities(value);}
  function value(depth=0):unknown {
    if(depth>32)throw invalid();take('<value>');let result:unknown;const tag=peek();
    if(tag==='<struct>'||tag==='<struct/>'){const o:Record<string,unknown>=Object.create(null);at++;if(tag==='<struct>'){while(peek()!=='</struct>'){take('<member>');take('<name>');const key=textUntil('</name>');if(!key||Object.hasOwn(o,key)||['__proto__','prototype','constructor'].includes(key))throw invalid();o[key]=value(depth+1);take('</member>');}take('</struct>');}result=o;}
    else if(tag==='<array>'){take('<array>');const list:unknown[]=[];if(peek()==='<data/>')at++;else {take('<data>');while(peek()!=='</data>'){if(list.length>=10001)throw invalid();list.push(value(depth+1));}take('</data>');}take('</array>');result=list;}
    else if(['<nil/>','<ex:nil/>','<string/>'].includes(tag)){at++;result=tag==='<string/>'?'':null;}
    else if(/^<(string|int|i4|i8|double|boolean|dateTime.iso8601)>$/.test(tag??'')){
      at++;const type=tag.slice(1,-1),text=textUntil('</'+type+'>');
      if(['int','i4','i8'].includes(type)&&!/^[-+]?\d+$/.test(text))throw invalid();
      if(type==='double'&&!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(text))throw invalid();
      if(type==='boolean'&&!['0','1'].includes(text))throw invalid();result=type==='boolean'?text==='1':type==='double'?new XmlDecimal(text):text;
    } else {result=textUntil('</value>');return result;}
    take('</value>');return result;
  }
  if(!/^<methodResponse(?:\s+xmlns:ex=["']http:\/\/ws\.apache\.org\/xmlrpc\/namespaces\/extensions["'])?>$/.test(peek()??''))throw invalid();at++;
  if(peek()==='<fault>'){take('<fault>');value();take('</fault>');take('</methodResponse>');if(peek()!==undefined)throw invalid();throw new Fault(502,'BANK_PROVIDER_REJECTED','Der Bankanbieter hat die Anfrage abgelehnt.');}
  take('<params>');take('<param>');const result=value();take('</param>');take('</params>');take('</methodResponse>');if(peek()!==undefined)throw invalid();return result;
}
