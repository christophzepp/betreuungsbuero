import {button,element} from './connections.js';

const valid=mode=>mode==='markdown'||mode==='rich';
const key='betreuungsbuero.text-editor.v1';
let demoMode=null;
function personal() {
  return !window.__demoModus && window.__currentUser?.id!=null;
}
export function preference(){
  if (window.__demoModus) return demoMode;
  if (personal()) {
    const mode=window.__currentUser.textEditorMode;
    return valid(mode)?mode:null;
  }
  try {
    const mode=localStorage.getItem(key);
    return valid(mode)?mode:null;
  } catch {return null}
}
let saving=false;
async function save(mode){
  if (window.__demoModus) demoMode=mode;
  else if (personal()) {
    const user=window.__currentUser;
    const response=await fetch('/api/user-prefs/text-editor',{
      method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({prefs:{version:1,mode}})
    });
    const data=await response.json();
    if (user!==window.__currentUser || !response.ok || !data?.ok || data.prefs?.mode!==mode) throw Error();
    user.textEditorMode=mode;
  } else localStorage.setItem(key,mode);
  window.dispatchEvent(new Event('editorPreferenceChanged'));
}
export function preferencePanel(host){
  const card=element('section','bn-settings bn-choice');
  const group=element('div','bn-selector');
  const heading='Texteditor für alle Module';
  const msg=element('p','bn-message');
  msg.setAttribute('role','status');
  group.setAttribute('role','group');
  group.setAttribute('aria-label',heading);
  function refresh(){
    const mode=preference();
    for (const b of group.children) b.setAttribute('aria-pressed',String(b.dataset.editorMode===mode));
    msg.textContent=mode?(window.__demoModus?'Gilt für diese Demo.':personal()?'Für Ihr Konto auf allen Geräten gespeichert.':'In diesem Browser gespeichert.'):
      'Bis zur ersten Auswahl verwenden die Module ihre bisherigen Editoren.';
  }
  for(const [mode,label] of [['rich','Rich-Text'],['markdown','Markdown']]){
    const b=button(label,async()=>{
      if(saving) return;
      saving=true;
      for(const item of group.children)item.disabled=true;
      msg.textContent='Wird gespeichert …';
      try {
        await save(mode);
        refresh();
      } catch {
        msg.textContent='Die Auswahl konnte nicht gespeichert werden. Bitte erneut versuchen.';
      } finally {
        for(const item of group.children)item.disabled=false;
        saving=false;
      }
    });
    b.dataset.editorMode=mode;
    group.append(b);
  }
  refresh();
  card.append(element('h3','',heading),element('p','','Wählen Sie, wie Sie Freitexte, Dokumente, E-Mails und Notizen bearbeiten. Reine Textfelder übernehmen den lesbaren Text. Die Auswahl ändert keine gespeicherten Inhalte.'),group,msg);
  host.append(card);
}
