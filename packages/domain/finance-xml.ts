import {financeInvalid} from '@betreuungsbuero/contracts/finance';
export type BankXml={name:string;attributes:Record<string,string>;text:string;children:BankXml[]};
const fail=()=>financeInvalid('Die XML-Auszugstruktur ist ungültig oder nicht unterstützt.');
function decode(s:string){
 if(s.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g,'').includes('&'))throw fail();
 return s.replace(/&([^;]+);/g,(_,k:string)=>{if(!k.startsWith('#'))return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"} as Record<string,string>)[k];const n=k.startsWith('#x')?parseInt(k.slice(2),16):Number(k.slice(1));if(!(n===9||n===10||n===13||n>=32&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff))throw fail();return String.fromCodePoint(n);});
}
export function bankXml(input:string):BankXml{
 if(input.length>4*1024*1024||/<!|[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\uD800-\uDFFF]/u.test(input))throw fail();
 const source=input.replace(/^\uFEFF?\s*<\?xml\s+[^?]*\?>/,'').trim();if(source.includes('<?'))throw fail();
 const tokens=source.match(/<[^>]*>|[^<]+/g)??[];if(tokens.join('')!==source||tokens.length>250000)throw fail();
 const stack:{tag:string;node:BankXml}[]=[];let root:BankXml|undefined;
 for(const token of tokens){
  if(!token.startsWith('<')){if(!stack.length){if(token.trim())throw fail();}else stack.at(-1)!.node.text+=decode(token);continue;}
  if(token.startsWith('</')){if(token!==`</${stack.pop()?.tag}>`)throw fail();continue;}
  const m=/^<([A-Za-z_][\w:.-]*)([\s\S]*?)(\/?)>$/.exec(token);if(!m||stack.length>32)throw fail();
  const attributes:Record<string,string>=Object.create(null),raw=m[2];let consumed=0;
  for(const a of raw.matchAll(/\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/g)){if(a.index!==consumed||Object.hasOwn(attributes,a[1]))throw fail();attributes[a[1]]=decode(a[2]??a[3]);consumed=a.index!+a[0].length;}
  if(raw.slice(consumed).trim())throw fail();const node:BankXml={name:m[1].split(':').at(-1)!,attributes,text:'',children:[]};
  if(stack.length)stack.at(-1)!.node.children.push(node);else if(root)throw fail();else root=node;
  if(!m[3])stack.push({tag:m[1],node});
 }
 if(stack.length||!root)throw fail();return root;
}
export const children=(n:BankXml,name:string)=>n.children.filter(c=>c.name===name);
export function child(n:BankXml,name:string){const found=children(n,name);if(found.length>1)throw fail();return found[0];}
export function xmlAt(n:BankXml|undefined,...path:string[]):BankXml|undefined{for(const name of path)n=n?child(n,name):undefined;return n;}
export const xmlValue=(n:BankXml|undefined,...path:string[])=>xmlAt(n,...path)?.text.trim()??'';
