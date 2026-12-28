import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import {esc} from './finance-html.ts';
const allowed=new Set('p div span br hr b strong i em u s del small sub sup blockquote pre code ul ol li dl dt dd table caption thead tbody tfoot tr th td h1 h2 h3 h4 h5 h6 a'.split(' '));
const drop=new Set('script style iframe object embed template noscript svg math form input button textarea select meta link base img audio video source canvas'.split(' '));
// Rebuild a deliberately small HTML vocabulary from an HTML5 parse tree. Never
// serialize source attributes, CSS, URLs or foreign namespaces into the page.
export function communicationContent(html:string,text=''):string{
 if(!html)return `<pre>${esc(text)}</pre>`;
 const tree=parseFragment(html.slice(0,60000));let remaining=12000;
 function visit(node:DefaultTreeAdapterMap['node'],depth:number):string{
  if(--remaining<0||depth>80)return '';
  if(node.nodeName==='#text')return esc((node as DefaultTreeAdapterMap['textNode']).value);
  if(!('tagName' in node))return '';
  if(node.namespaceURI!=='http://www.w3.org/1999/xhtml'||drop.has(node.tagName))return '';
  const body=node.childNodes.map(n=>visit(n,depth+1)).join(''),tag=node.tagName;
  if(!allowed.has(tag))return body;
  let attrs='';
  if(['td','th'].includes(tag))for(const key of ['colspan','rowspan']){const val=node.attrs.find(a=>a.name===key)?.value;if(val&&/^[1-9][0-9]?$/.test(val))attrs+=` ${key}="${val}"`;}
  // Links remain visible as text; navigating to an untrusted remote message URL
  // must never happen as a side effect of rendering the message.
  if(tag==='a'){const href=node.attrs.find(a=>a.name==='href')?.value;return body+(href&&/^https?:\/\/[^\s<>]+$/i.test(href)?` (${esc(href)})`:'');}
  return `<${tag}${attrs}>${body}${['br','hr'].includes(tag)?'':`</${tag}>`}`;
 }
 return `<article aria-label="Bereinigter Nachrichteninhalt">${tree.childNodes.map(n=>visit(n,0)).join('')}</article>`;
}
// The same allowlist supplies readable reply quotations for HTML-only messages.
export function communicationText(html:string){const tree=parseFragment(communicationContent(html));let remaining=12000;
 function visit(node:DefaultTreeAdapterMap['node'],depth=0):string{if(--remaining<0||depth>82)return '';if(node.nodeName==='#text')return (node as DefaultTreeAdapterMap['textNode']).value;if(!('childNodes' in node))return '';const tag='tagName' in node?node.tagName:'';return node.childNodes.map(n=>visit(n,depth+1)).join('')+(/^(p|div|br|hr|li|tr|h[1-6]|blockquote)$/.test(tag)?'\n':tag==='td'||tag==='th'?'\t':'');}
 return tree.childNodes.map(n=>visit(n)).join('').trim();
}
