import {newRichSource} from './rich-adapter.js';
import {element,button} from './connections.js';

const controls='.free-rich-toolbar,.ime-toolbar,.mx-comp-tools,.mx-sigbar,.po-tools';
const allowedActions=/^(Datei anhängen|Aus dem Datei-Explorer|Signatur einfügen|Vorlage einfügen)/;
const names={poBody:'Nachricht',mxBody:'Nachricht',imailBody:'Nachricht'};
const hidden='bn-replaced';
export function nativeEditor(node) {
  const doc=node.ownerDocument;
  const bar=node.parentElement.querySelector(controls);
  const title=names[node.id]||(node.matches('.mx-sigedit')?'Signatur':'Dokumenttext');
  const panel=element('div','bn-field bn-native no-print');
  const group=element('div','bn-selector');
  const message=element('div','bn-warning');
  const text=element('textarea','bn-markdown bn-source no-print');
  text.dataset.bnProxy='';
  text.setAttribute('aria-label',title+' (Markdown)');
  text.placeholder=node.dataset.placeholder||node.dataset.ph||title;
  group.setAttribute('role','group');
  group.setAttribute('aria-label','Editor für '+title);
  message.setAttribute('role','status');
  let session,original,accepted,active=false;
  const rich=button('Rich-Text',()=>switchTo(false,true));
  const md=button('Markdown',()=>switchTo(true,true));
  group.append(rich,md);
  panel.append(group,message);
  node.before(panel,text);
  if (node.dataset.richfield) text.classList.add('bn-document');
  function show() {
    text.hidden=!active;
    text.disabled=!!node.inert || node.getAttribute('contenteditable')==='false';
    rich.setAttribute('aria-pressed',String(!active));
    md.setAttribute('aria-pressed',String(active));
    node.classList.toggle(hidden,active);
    if(bar){
      for(const action of bar.children) {
        if(!allowedActions.test(action.title||''))action.classList.toggle('bn-format-hidden',active);
      }
      bar.classList.toggle('bn-format-hidden',active&&!bar.querySelector(':scope > :not(.bn-format-hidden)'));
    }
  }
  function info() {
    message.textContent=active&&session.protectedCount?
      'Marken in ⟦…⟧ erhalten Bilder, Signaturen und besondere Formate. Bitte unverändert lassen. Zum Ändern Rich-Text wählen.':'';
    message.classList.toggle('bn-hint',!!message.textContent);
  }
  function switchTo(markdown,focus=false) {
    active=markdown;
    if(active) {
      try {
        session=newRichSource(node);
        original=node.innerHTML;
        text.value=accepted=session.markdown;
        text.rows=Math.min(24,Math.max(node.dataset.richfield?14:5,text.value.split('\n').length+2));
      } catch(e) {
        active=false;
        message.textContent=e.message;
        show();
        return;
      }
    }
    show();info();
    if(focus)(active?text:node).focus();
  }
  text.addEventListener('input',()=>{
    if(!active)return;
    if(node.innerHTML!==original) {
      switchTo(true);
      message.textContent='Der Inhalt wurde zwischenzeitlich geändert und neu geladen. Bitte Eingabe prüfen.';
      return;
    }
    try {
      const fragment=session.render(text.value);
      node.replaceChildren(fragment);
      original=node.innerHTML;
      accepted=text.value;
      info();
      node.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));
    } catch(e) {
      // Keine unfertigen oder manipulierten Marken als Mail oder Dokument speichern.
      const pos=text.selectionStart;
      text.value=accepted;
      text.setSelectionRange(pos,pos);
      message.classList.remove('bn-hint');
      message.textContent='Änderung zurückgenommen. '+e.message;
    }
  });
  const observer=new MutationObserver(()=>{
    if(active && original!==node.innerHTML)switchTo(true);
    else if(active)text.disabled=!!node.inert||node.getAttribute('contenteditable')==='false';
  });
  observer.observe(node,{attributes:true,attributeFilter:['inert','contenteditable'],childList:true,characterData:true,subtree:true});
  return {
    active:()=>doc.activeElement===text,
    select(mode){if ((mode==='markdown')!==active || !rich.hasAttribute('aria-pressed')) switchTo(mode==='markdown')},
    focus(){(active?text:node).focus()},
    destroy(){observer.disconnect();active=false;show();panel.remove();text.remove()}
  };
}
