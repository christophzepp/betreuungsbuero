import {DOMParser, DOMSerializer} from 'prosemirror-model';
import {MarkdownParser, MarkdownSerializer, schema, defaultMarkdownParser, defaultMarkdownSerializer} from 'prosemirror-markdown';
import {parser} from '../../src/modules/notes/markdown.js';

// Die nativen Editoren behalten ihre HTML-Speicherwege. Ein Wechsel erhält nur
// Text und ausgewählte, passive DOM-Elemente. Kein HTML-String wird ausgeführt.
const fromDOM = DOMParser.fromSchema(schema);
const fromMarkdown = new MarkdownParser(schema, parser, {
  ...defaultMarkdownParser.tokens, softbreak:{node:'hard_break'}
});
const toMarkdown = new MarkdownSerializer(defaultMarkdownSerializer.nodes, defaultMarkdownSerializer.marks,
  {escapeExtraCharacters:/[<&]/g});
const toDOM = new DOMSerializer({
  ...DOMSerializer.nodesFromSchema(schema),
  image:unsupported, horizontal_rule:()=>['hr']
}, {
  ...DOMSerializer.marksFromSchema(schema),
  link:mark=>['a',{href:safeLink(mark.attrs.href), title:mark.attrs.title},0]
});

function unsupported() {
  throw new Error('Dieser Inhalt kann nicht sicher in Markdown umgewandelt werden. Bitte im Rich-Text-Editor bearbeiten.');
}
function invalidMarker() {
  throw new Error('Eine geschützte Marke fehlt oder wurde verändert. Bitte jede Marke einmal unverändert übernehmen und Blockelemente in einem eigenen Absatz belassen.');
}
function safeLink(value) {
  if (typeof value !== 'string' || !/^(?:https?:\/\/|mailto:)/i.test(value) || /[\x00-\x1f\x7f]|%0[ad]/i.test(value)) {
    throw new Error('Für Verweise bitte eine vollständige Webadresse oder mailto: verwenden.');
  }
  let link;
  try { link = new URL(value); } catch { unsupported(); }
  if (link.username || link.password) unsupported();
  return link.href;
}
const allowed = new Set(('P DIV BR HR B STRONG I EM U INS MARK S STRIKE DEL SUB SUP SMALL H1 H2 H3 H4 H5 H6 UL OL LI '+
  'TABLE THEAD TBODY TFOOT CAPTION COLGROUP COL TR TH TD A BLOCKQUOTE SPAN FONT IMG PRE CODE').split(' '));
const block = /^(?:P|DIV|HR|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE)$/;
const styleKeys = /^(?:(?:background-)?color|font-(?:size|weight|style|family)|text-(?:align|decoration(?:-line)?|indent)|line-height|vertical-align|white-space|width|height|max-width|border-collapse|(?:padding|margin|border)(?:-(?:top|right|bottom|left))?(?:-color|-width|-style)?)$/;
const simple = /^(?:P|DIV|BR|HR|B|STRONG|I|EM|H[1-6]|UL|OL|LI|A|BLOCKQUOTE|SPAN|PRE|CODE)$/;

// Nie fremde Knoten klonen. Insbesondere keine Ereignisattribute, Klassen,
// Seiten-IDs, externe Bildquellen, SVGs oder CSS mit externen Ressourcen.
function safeCopy(node,doc,depth=0) {
  if (node.nodeType===3) return doc.createTextNode(node.data);
  if (node.nodeType===8) return doc.createDocumentFragment();
  if (depth>100 || !allowed.has(node.tagName) || node.namespaceURI!=='http://www.w3.org/1999/xhtml') unsupported();
  const el=doc.createElement(node.localName);
  for (const attr of node.attributes) {
    const {name,value}=attr;
    if (name==='href' && node.tagName==='A') el.href=safeLink(value);
    else if (['alt','title'].includes(name)) el.setAttribute(name,value);
    else if (/^(?:rowspan|colspan|cellspacing|cellpadding|border|size|width|height|data-indent)$/.test(name) && /^\d{1,5}%?$/.test(value)) el.setAttribute(name,value);
    else if (/^(?:start|value)$/.test(name) && /^-?\d{1,9}$/.test(value)) el.setAttribute(name,value);
    else if (/^(?:align|data-align)$/.test(name) && /^(?:left|right|center|justify)$/i.test(value)) el.setAttribute(name,value);
    else if (name==='data-page-break' && value==='true') el.setAttribute(name,value);
    else if (name==='face' && /^[\w\s,'"-]{1,160}$/.test(value)) el.setAttribute(name,value);
    else if (/^(?:color|bgcolor)$/.test(name) && /^[a-z0-9#]+$/i.test(value)) el.setAttribute(name,value);
  }
  if (node.tagName==='IMG') {
    const src=node.getAttribute('src');
    if (!/^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/]+=*$/i.test(src)) {
      throw new Error('Fremde Bildquellen werden nicht geladen. Bitte das Bild zuerst im Rich-Text-Editor einbetten.');
    }
    el.src=src;
  }
  const css=node.style;
  for (const name of css) {
    if (!styleKeys.test(name)) continue;
    const value=css.getPropertyValue(name);
    if (/^[\w\s.,#%'"-]+$/.test(value) || /^rgba?\([\d.,%\s]+\)$/.test(value)) el.style.setProperty(name,value);
  }
  for (const child of node.childNodes) el.append(safeCopy(child,doc,depth+1));
  // Browser erzeugen nach „Fett“ und „Kursiv“ häufig SPANs mit einzelnen
  // CSS-Eigenschaften statt B und I. Diese bleiben als Markdown bearbeitbar.
  if (el.tagName==='SPAN' && el.attributes.length===1 && el.hasAttribute('style') &&
      [...el.style].every(name=>name==='font-weight' && /^(bold|[6-9]00)$/.test(el.style.fontWeight) ||
        name==='font-style' && el.style.fontStyle==='italic')) {
    const result=doc.createElement(el.style.fontWeight?'strong':'em');
    const inner=el.style.fontWeight && el.style.fontStyle ? result.appendChild(doc.createElement('em')) : result;
    while (el.firstChild) inner.append(el.firstChild);
    return result;
  }
  return el;
}

function signatureStart(node) {
  const marker=node.nextSibling?.nextSibling;
  return node.nodeName==='BR' && node.nextSibling?.nodeName==='BR' &&
    marker?.nodeName==='SPAN' && marker.textContent==='--\u00a0' && marker.nextSibling?.nodeName==='BR';
}
function protect(el) {
  if (!simple.test(el.tagName) || el.hasAttribute('style') ||
      [...el.attributes].some(a=>!['href','title','start'].includes(a.name))) return true;
  if (el.matches('p,div') && !el.textContent.trim() && !el.querySelector('img,table,hr')) return true;
  // Ein Format in einem Link muss mit dem ursprünglichen Ziel verbunden bleiben.
  if (el.matches('a,code,pre') && el.querySelector('img,table,[style],u,s,del,mark,sub,sup,font')) return true;
  if (el.matches('ul,ol') && el.querySelector('li[style],li[value],li[data-align],li[data-indent]')) return true;
  if (el.matches('ol') && (el.start<1 || el.start>99999999)) return true;
  if (el.matches('h1,h2,h3,h4,h5,h6') && el.querySelector('br')) return true;
  return el.tagName==='BR' && (!el.nextSibling || block.test(el.nextSibling.nodeName));
}

// Platzhalter sind pro Wechsel gebunden. Nur Kopien der oben geprüften Elemente
// können zurückkehren. Die Markdown-Eingabe liefert niemals Knoten oder Attribute.
export function newRichSource(node) {
  const doc=node.ownerDocument, saved=new Map();
  const key=Array.from(crypto.getRandomValues(new Uint32Array(2)),n=>n.toString(36)).join('');
  function placeholder(part, isBlock, label) {
    const marker='⟦BB:'+label+':'+key+':'+(saved.size+1)+'⟧';
    saved.set(marker,{part,isBlock});
    const result=doc.createElement(isBlock?'p':'span');
    result.textContent=marker;
    return result;
  }
  const root=doc.createElement('div');
  for (const child of node.childNodes) root.append(safeCopy(child,doc));
  // Nach „Alles löschen“ lassen die Browser oft ein einziges BR zurück.
  if (root.childNodes.length===1 && root.firstChild.nodeName==='BR') root.replaceChildren();
  function mask(parent) {
    for (const child of [...parent.childNodes]) {
      if (child.nodeType===3 && /[\r\n]/.test(child.data) &&
          !parent.matches('pre,code') && (child.data.trim() || !(block.test(child.previousSibling?.nodeName) || block.test(child.nextSibling?.nodeName)))) {
        const lines=child.data.split(/\r\n?|\n/), fragment=doc.createDocumentFragment();
        lines.forEach((line,i)=>{
          if (i) {
            const br=doc.createElement('br');
            fragment.append(!line && i===lines.length-1 ? placeholder(br,false,'Umbruch') : br);
          }
          fragment.append(line);
        });
        child.replaceWith(fragment);
        continue;
      }
      if (child.nodeType!==1) continue;
      if (signatureStart(child)) {
        const sig=doc.createDocumentFragment();
        while (child.nextSibling) sig.append(child.nextSibling);
        const replacement=placeholder(sig,true,'Signatur');
        child.replaceWith(replacement);
        sig.prepend(child);
        break;
      }
      if (protect(child)) {
        const label=child.tagName==='TABLE'?'Tabelle':child.tagName==='IMG'?'Bild':
          child.dataset.pageBreak?'Seitenumbruch':child.tagName==='BR'?'Umbruch':'Format';
        child.replaceWith(placeholder(child,block.test(child.tagName),label));
      } else {
        if (child.tagName==='OL' || child.tagName==='UL') child.setAttribute('data-tight','true');
        mask(child);
      }
    }
  }
  mask(root);
  let markdown=toMarkdown.serialize(fromDOM.parse(root,{preserveWhitespace:true}));
  if (markdown.startsWith('⟦BB:Signatur:')) markdown='\n\n'+markdown;

  function render(text) {
    if (typeof text!=='string') unsupported();
    if (!text.trim() && !saved.size) return doc.createDocumentFragment();
    const rawMarkers=text.match(/⟦BB:[^⟦⟧]*⟧/g)||[];
    if (rawMarkers.length!==saved.size || rawMarkers.some(m=>!saved.has(m))) invalidMarker();
    const result=toDOM.serializeFragment(fromMarkdown.parse(text).content,{document:doc});
    const pending=new Map(saved);
    const walker=doc.createTreeWalker(result,4);
    const matches=[];
    while (walker.nextNode()) {
      if (walker.currentNode.data.includes('⟦BB:')) matches.push(walker.currentNode);
    }
    for (const item of matches) {
      if (item.parentElement.closest('code,pre,a')) invalidMarker();
      const parts=item.data.split(/(⟦BB:[^⟦⟧]*⟧)/g);
      const replacement=doc.createDocumentFragment();
      let target=item;
      for (const part of parts) {
        if (!part.startsWith('⟦BB:')) { replacement.append(part); continue; }
        const stored=pending.get(part);
        if (!stored) invalidMarker();
        pending.delete(part);
        if (stored.isBlock) {
          const p=item.parentElement;
          if (p.tagName!=='P' || p.childNodes.length!==1 || item.data!==part) invalidMarker();
          target=p;
        }
        replacement.append(stored.part.cloneNode(true));
      }
      target.replaceWith(replacement);
    }
    if (pending.size) invalidMarker();
    return result;
  }
  return {markdown,render,protectedCount:saved.size};
}
