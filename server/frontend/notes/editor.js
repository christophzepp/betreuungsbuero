import {schema as common, MarkdownParser, defaultMarkdownParser, defaultMarkdownSerializer} from 'prosemirror-markdown';
import {Schema, DOMSerializer} from 'prosemirror-model';
import {EditorState} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {baseKeymap, toggleMark, setBlockType, chainCommands, lift} from 'prosemirror-commands';
import {history, undo, redo} from 'prosemirror-history';
import {wrapInList, liftListItem, splitListItem, sinkListItem} from 'prosemirror-schema-list';
import {keymap} from 'prosemirror-keymap';
import {plain, parser, literal, validMarkup} from '../../src/modules/notes/markdown.js';
import {settings, backup, button, element} from './connections.js';
import {notebooks, applyImport} from './notebooks.js';
import {preference, preferencePanel} from './preference.js';
import * as modules from './modules.js';

// Ein gemeinsames Textformat. Weder alte Rohtexte noch HTML aus der Zwischenablage
// werden als aktiver Inhalt eingefügt. Auch Links sind nur lesbarer Text.
const schema = new Schema({
  nodes:common.spec.nodes.update('image',{...common.spec.nodes.get('image'),parseDOM:[],toDOM:()=>['span','Bild']}),
  marks:common.spec.marks.update('link',{...common.spec.marks.get('link'),parseDOM:[],
    toDOM:mark=>['span',{title:mark.attrs.href,class:'bn-link'},0]})
});
const md = new MarkdownParser(schema,parser,{...defaultMarkdownParser.tokens,softbreak:{node:'hard_break'}});
const serializer = DOMSerializer.fromSchema(schema);
const n=schema.nodes, m=schema.marks;
const bindings={
  'Mod-b':toggleMark(m.strong),'Mod-i':toggleMark(m.em),'Mod-z':undo,'Mod-y':redo,'Shift-Mod-z':redo,
  'Enter':splitListItem(n.list_item),'Tab':sinkListItem(n.list_item),'Shift-Tab':liftListItem(n.list_item),
  'Shift-Enter':(state,dispatch)=>{dispatch(state.tr.replaceSelectionWith(n.hard_break.create()).scrollIntoView());return true}
};
const listCommand=type=>chainCommands(wrapInList(type),liftListItem(n.list_item),lift);
const commands=[
  ['B','Fett',bindings['Mod-b']],['I','Kursiv',bindings['Mod-i']],
  ['H2','Überschrift',setBlockType(n.heading,{level:2})],['¶','Absatz',setBlockType(n.paragraph)],
  ['• Liste','Aufzählung',listCommand(n.bullet_list)],['1. Liste','Nummerierte Liste',listCommand(n.ordered_list)],
  ['↶','Rückgängig',undo],['↷','Wiederholen',redo]
];
function formatted(target,text) {
  target.replaceChildren(serializer.serializeFragment(md.parse(text).content));
  target.classList.add('bn-content');
}
const editors=new WeakMap();
function attach(id,entry={},field='freeDetail',general=null) {
  const input=general?id:document.getElementById(id);
  if (!input || editors.has(input)) return;
  const old=validMarkup(entry,field);
  const legacy=!general && old==null && !!input.value;
  const original=legacy?input.value:null;
  let mode=legacy?'text':'markdown', view=null, internal=false;
  if (old!=null) input.value=old;
  const title=general?.title||(field==='note'?'Rohnotiz':'Inhalt der Notiz');
  input.setAttribute('aria-label',title);
  const group=element('div','bn-selector');
  group.setAttribute('role','group');
  group.setAttribute('aria-label','Editor für '+title);
  const actions=element('div','bn-tools'), rich=element('div','bn-rich');
  const message=element('div','bn-warning');
  message.setAttribute('role','status');
  const options={};
  if (legacy) options.text=button('Klartext',()=>select('text'));
  options.markdown=button('Markdown',()=>select('markdown'));
  options.rich=button('Rich-Text',()=>select('rich'));
  Object.values(options).forEach(b=>group.append(b));
  for (const [label,name,run] of commands) {
    if(general?.chat && !['B','I','• Liste'].includes(label))continue;
    const b=button(label,()=>{
      if (!view) return;
      run(view.state,view.dispatch,view);
      view.focus();
    });
    b.title=name;
    b.setAttribute('aria-label',name);
    b.onmousedown=e=>e.preventDefault();
    actions.append(b);
  }
  input.before(group,actions);
  input.after(rich,message);
  input.parentElement.classList.add('bn-field');
  function emit(){
    internal=true;
    try { input.dispatchEvent(new Event('input',{bubbles:true})); } finally {internal=false}
  }
  function showEditor() {
    const state=EditorState.create({
      schema,doc:md.parse(input.value),
      plugins:[history(),keymap(bindings),keymap(baseKeymap)]
    });
    if (view) { view.updateState(state); return; }
    view=new EditorView(rich,{
      state,attributes:{'aria-label':title+' (Rich-Text)',role:'textbox','aria-multiline':'true','data-bn-proxy':''},
      handleDOMEvents:{
        paste(v,e){
          e.preventDefault();
          const text=e.clipboardData?.getData('text/plain');
          if (text) v.pasteText(text);
          return true;
        },
        drop(v,e){e.preventDefault();return true}
      },
      dispatchTransaction(tr) {
        const updated=this.state.apply(tr);
        this.updateState(updated);
        if (!tr.docChanged) return;
        input.value=defaultMarkdownSerializer.serialize(updated.doc);
        emit();
      }
    });
    if(general) return;
    const detached=new MutationObserver(()=>{
      if (rich.isConnected) return;
      detached.disconnect();
      view?.destroy();
      view=null;
    });
    detached.observe(document.body,{subtree:true,childList:true});
    view._noteCleanup=()=>detached.disconnect();
  }
  function select(next,first=false) {
    if (next===mode&&!first) return;
    if (next==='text' && !first) {
      if (!window.confirm('Als Klartext weiterarbeiten? Die Formatierung geht dabei verloren.')) return;
      input.value=plain(input.value);
    } else if (mode==='text' && next!=='text') input.value=literal(input.value);
    mode=next;
    const editing=mode==='rich';
    if (editing) showEditor();
    else if (view) { view._noteCleanup?.();view.destroy();view=null; }
    rich.hidden=actions.hidden=!editing;
    input.hidden=editing;
    input.classList.toggle('bn-markdown',mode==='markdown');
    for (const [key,b] of Object.entries(options)) b.setAttribute('aria-pressed',String(mode===key));
    if (!first) {
      if(!general)emit();
      if (editing) view.focus(); else input.focus();
    }
  }
  input.addEventListener('input',()=>{
    if (!internal && view) showEditor();
    message.textContent=input.value.length>1048576?'Für einen formatierten Eintrag ist der Text zu lang. Bitte kürzen.':'';
  });
  const controller={
    select:next=>select(next,true),
    focus:()=>view?view.focus():input.focus(),
    cursor(){
      if(!view)return input.selectionStart;
      const {from}=view.state.selection;
      return defaultMarkdownSerializer.serialize(view.state.doc.cut(0,from)).length;
    },
    replace(value){input.value=value;if(view)showEditor()},
    destroy(){view?._noteCleanup?.();view?.destroy();view=null;editors.delete(input)},
    capture(){
      if(mode==='text'||!input.value.trim())return null;
      if(legacy && input.value===literal(original))return {legacy:true,original};
      return {mode,markdown:input.value};
    }
  };
  editors.set(input,controller);
  select(general?.mode||preference()||(old!=null && entry.noteMarkup[field].mode==='rich'?'rich':mode),true);
  return controller;
}
function get(id) { return editors.get(document.getElementById(id))?.capture()||null; }
function capture(quick=false) {
  const data={};
  for (const [key,id] of (quick?[['freeDetail',quick===true?'covActionNote':quick]]:[['freeDetail','dokuFreeDetail'],['note','dokuNote']])) {
    const value=get(id);
    if (value) data[key]=value;
  }
  return Object.keys(data).length ? data : undefined;
}
function apply(record,marks) {
  delete record.noteMarkup;
  if (!marks) return;
  const saved={};
  for (const [key,value] of Object.entries(marks)) {
    if(!['freeDetail','note'].includes(key))continue;
    if(value.legacy&&typeof value.original==='string'){record[key]=value.original;continue}
    if (value.markdown.length>1048576) throw new Error('Der formatierte Text ist zu lang. Bitte kürzen.');
    record[key]=plain(value.markdown);
    if (!record[key]) throw new Error('Die Notiz enthält keinen sichtbaren Text. Bitte den Markdown-Text prüfen.');
    saved[key]=value;
  }
  if(Object.keys(saved).length)record.noteMarkup=saved;
}
function display(root,entry) {
  if (!entry || !root) return;
  for (const [selector,key] of [['.fd-read-body > div:first-child .fd-text','freeDetail'],['.fd-roh .fd-text','note']]) {
    const node=root.querySelector(selector);
    const text=validMarkup(entry,key);
    if (node && text!=null) {
      const replacement=element('div','bn-read');
      formatted(replacement,text);
      node.replaceWith(replacement);
    }
  }
  if (entry.id && entry.freeDetail?.trim?.() && allowed()) backup(root,entry.id);
}
function allowed(){
  const user=window.__currentUser;
  return window.__appMode==='online' && !window.__demoModus && !!(user?.isAdmin ||
    user?.canManageCredentials && user.canEditCases!==false && user.canViewCases!==false);
}
window.__caseNotes={attach,display,capture,apply,settings,allowed,notebooks,applyImport};
window.__textEditor={preferencePanel,preference,...modules,popout:modules.install(attach)};
window.addEventListener('editorPreferenceChanged',()=>{
  for(const id of ['covActionNote','covq_freeDetail','dokuFreeDetail','dokuNote']){
    editors.get(document.getElementById(id))?.select(preference());
  }
});
