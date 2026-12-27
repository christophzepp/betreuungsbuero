import {newRichSource} from './rich-adapter.js';
import {nativeEditor} from './native.js';
import {preference} from './preference.js';
import {plain,literal} from '../../src/modules/notes/markdown.js';

// Die Originalfelder bleiben die einzige Quelle für FormData, Fachlogik, Validierung
// und bestehende input/change-Handler. Zusätzliche Bedienelemente stehen im eigenen
// Shadow DOM und können nicht versehentlich als Formularfelder gespeichert werden.
const editors=new Map();
const nativeSelector='.free-rich-content[data-richfield],#imailBody,#mxBody,#poBody,.mx-sigedit';
const selector=nativeSelector+',textarea';
const chatSelector='#aiChatInput,#caseChatInput,#uchatInput,#mxAiInput,#poAiInput,#dokAiInput,[data-rai-input]';
const excluded=[
  '[data-bn-proxy]','[aria-hidden=true]','[data-draft=title]',
  '[name=closed]','[name=opened]','.of-pats','.aipl-ta','.wv-title-input',
  '#promptText','#ciPromptText','#fetPurpose','#qmQual','#amSignatureText',
  '#dokuNote','#dokuFreeDetail','#covActionNote','#covq_freeDetail','#covTranscriptText',
  '[aria-label="Erkannter Visitenkartentext"]','[aria-label^="Auswahlmöglichkeiten"]',
  '[onchange*="accUpdateTransaction"]','[data-table]','[data-editor="off"]'
].join(',');
const pref=()=>preference();
function reportSource(data){
  const value=data?.editorMarkdown;
  return typeof value==='string' && value.length<=1048576 && plain(value)===data.value ? value:null;
}
export function reportHtml(data) {
  const text=reportSource(data);
  if (!text)return null;
  try {
    const node=document.createElement('div');
    node.append(newRichSource(node).render(text));
    return window.sanitizeRichHtml(node.innerHTML)||null;
  } catch {return null}
}
function reportData(field){
  return field.matches('textarea[id^=field_][data-field]') && typeof currentReport!=='undefined' &&
    typeof state!=='undefined' && state.reports?.[currentReport]?.fields?.[field.dataset.field];
}
function label(field) {
  return field.getAttribute('aria-label')||field.labels?.[0]?.firstElementChild?.textContent?.trim()?.slice(0,90)||
    field.labels?.[0]?.firstChild?.textContent?.trim()?.slice(0,90)||
    field.parentElement.querySelector('label,span')?.textContent.trim().slice(0,90)||field.placeholder||'Freitext';
}
function plainEditor(field,attach){
  const doc=field.ownerDocument;
  const descriptor=Object.getOwnPropertyDescriptor(doc.defaultView.HTMLTextAreaElement.prototype,'value');
  const chat=field.matches(chatSelector);
  const host=document.createElement('div');
  host.className='bn-prose no-print';
  if(chat)host.classList.add('bn-chat');
  const shadow=host.attachShadow({mode:'open'});
  const css=document.createElement('style');
  css.textContent=document.getElementById('case-notes-style-v1').textContent;
  const box=document.createElement('div');
  box.className='bn-field';
  const source=document.createElement('textarea');
  source.className='bn-source';
  source.rows=Math.max(field.rows,field.classList.contains('tall')?6:3);
  source.placeholder=field.placeholder;
  source.required=field.required;
  const hint=document.createElement('small');
  hint.className='bn-plain-hint';
  const report=field.matches('textarea[id^=field_][data-field]');
  hint.textContent=report||chat?'':'Speichert als Klartext';
  const status=document.createElement('div');
  status.className='bn-warning';
  status.setAttribute('role','status');
  box.append(source,hint,status);
  shadow.append(css,box);
  field.after(host);
  const hadFocus=doc.activeElement===field;
  field.classList.add('bn-replaced');
  const current=()=>descriptor.get.call(field);
  let raw=current(),dirty=false;
  source.value=reportSource(reportData(field))??literal(raw);
  const editor=attach(source,{},'text',{title:label(field),mode:pref(),plain:!report,chat});
  let accepted=source.value;
  function refresh(){
    raw=current();
    dirty=false;
    accepted=reportSource(reportData(field))??literal(raw);
    editor.replace(accepted);
    status.textContent='';
  }
  // Beispielsweise befüllt die Fallübersicht einen Kalenderdialog nach dessen Aufbau.
  Object.defineProperty(field,'value',{
    configurable:true,get:descriptor.get,
    set(value){descriptor.set.call(this,value);if(raw!==current())refresh()}
  });
  const forward=name=>field.dispatchEvent(new doc.defaultView.Event(name,{bubbles:true}));
  if(chat)shadow.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.shiftKey||e.isComposing||field.disabled)return;
    const key=new doc.defaultView.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
    if(!field.dispatchEvent(key)){e.preventDefault();e.stopPropagation()}
  },true);
  source.addEventListener('input',()=>{
    if (field.disabled||field.readOnly) return;
    const value=plain(source.value);
    if((field.maxLength>=0&&value.length>field.maxLength)||source.value.length>1048576){
      editor.replace(accepted);
      status.textContent=field.maxLength>=0?'Höchstens '+field.maxLength+' Zeichen möglich.':'Die Eingabe ist zu lang.';
      return;
    }
    status.textContent='';
    accepted=source.value;
    descriptor.set.call(field,value);
    raw=current();
    dirty=true;
    forward('input');
  });
  function flush() {
    if(dirty){dirty=false;forward('change')}
    field.dispatchEvent(new Event('blur'));
  }
  host.addEventListener('focusout',event=>{if(!host.contains(event.relatedTarget))flush()});
  host.addEventListener('focusin',()=>field.dispatchEvent(new Event('focus')));
  const focus=()=>editor.focus();
  const invalid=e=>{e.preventDefault();status.textContent=field.validationMessage;focus()};
  field.addEventListener('invalid',invalid);
  field.focus=focus;
  const labels=[...(field.labels||[])];
  const focusLabel=e=>{if(e.target!==host&&!e.target.closest('button,input,select,textarea,a'))focus()};
  labels.forEach(el=>el.addEventListener('click',focusLabel));
  // Auch eine bereits vorhandene Vorschlagsliste darf weiterhin .value vorgeben.
  if(field.dataset.combo){
    host.dataset.combo=field.dataset.combo;
    Object.defineProperty(host,'value',{get:()=>field.value,set:value=>{field.value=value}});
    for (const event of ['input','change'])host.addEventListener(event,e=>{
      if(e.composedPath()[0]===host)forward(event);
    });
  }
  if(hadFocus)focus();
  return {
    inline(){
      if(chat || field.disabled || field.readOnly || field.closest('[data-no-global-ai],.mx-app,.suggestion-editor,.suggestion-list-admin'))return null;
      if(source.hidden){
        const cursor=editor.cursor();
        source.setSelectionRange(cursor,cursor);
      }
      return source;
    },
    active:()=>doc.activeElement===host,
    disabled(value){host.inert=value},
    select:editor.select,focus,
    markdown:()=>source.value,
    refresh,
    destroy(){
      labels.forEach(el=>el.removeEventListener('click',focusLabel));
      field.removeEventListener('invalid',invalid);
      delete field.value;delete field.focus;
      field.classList.remove('bn-replaced');
      editor.destroy();host.remove();
    }
  };
}
export function active(field){return !!editors.get(field)?.active()}
export function inlineTarget(event) {
  if(!event.target?.classList?.contains('bn-prose'))return null;
  return editors.get(event.target.previousElementSibling)?.inline?.();
}
export function markdown(field){return editors.get(field)?.markdown?.()}
export function refresh(field){editors.get(field)?.refresh?.()}
export function focus(field){return editors.get(field)?.focus()}
export function install(attach){
  function mount(node){
    if (!node.isConnected || editors.has(node))return;
    if (node.matches(nativeSelector)) {
      if(!node.isContentEditable)return;
      const handler=nativeEditor(node);
      editors.set(node,handler);
      handler.select(pref()||'rich');
    } else if (node.tagName==='TEXTAREA' && pref() && !node.matches(excluded) && !node.readOnly &&
      !node.disabled && !node.hidden && node.style.visibility!=='hidden' && node.style.display!=='none' &&
      node.parentElement!==document.body && !Object.hasOwn(node,'value')) {
      editors.set(node,plainEditor(node,attach));
    }
  }
  function scan(root) {
    if(root.nodeType!==1||!root.isConnected)return;
    if(root.matches(selector)) mount(root);
    for(const node of root.querySelectorAll(selector))mount(node);
  }
  function prune(){
    for(const [node,handler] of editors) {
      if(!node.isConnected || node.ownerDocument.defaultView?.closed ||
         (node.tagName==='TEXTAREA' && (node.readOnly||node.hidden))) {
        handler.destroy();
        editors.delete(node);
      }
    }
  }
  const observer=new MutationObserver(changes=>{
    let clean=false;
    for(const change of changes) {
      if(change.type==='attributes'){
        if(change.target.tagName==='TEXTAREA'){
          clean=true;mount(change.target);
          editors.get(change.target)?.disabled?.(change.target.disabled);
        }
        continue;
      }
      for(const node of change.addedNodes)scan(node);
      if(change.removedNodes.length)clean=true;
    }
    if(clean)prune();
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','readonly','hidden']});
  function update(){
    prune();
    const mode=pref();
    for(const [node,handler] of editors) {
      if (!mode && node.tagName==='TEXTAREA'){handler.destroy();editors.delete(node)}
      else handler.select(mode||'rich');
    }
    scan(document.body);
  }
  window.addEventListener('appLoginReady',update);
  window.addEventListener('editorPreferenceChanged',update);
  document.addEventListener('reset',e=>queueMicrotask(()=>{
    for(const field of e.target.querySelectorAll('textarea'))refresh(field);
  }));
  scan(document.body);
  const popouts=new WeakSet();
  return node=>{
    const doc=node.ownerDocument;
    if (!doc.getElementById('case-notes-style-v1'))doc.head.append(document.getElementById('case-notes-style-v1').cloneNode(true));
    if(!popouts.has(doc)) {
      popouts.add(doc);
      const changes=new MutationObserver(records=>{
        for(const record of records)for(const item of record.addedNodes)scan(item);
        prune();
      });
      changes.observe(doc.body,{subtree:true,childList:true});
      doc.defaultView.addEventListener('pagehide',()=>{
        changes.disconnect();
        for(const [item,handler] of editors)if(item.ownerDocument===doc){
          handler.destroy();
          editors.delete(item);
        }
      },{once:true});
      scan(doc.body);
    }
    mount(node);
    return editors.get(node);
  };
}
