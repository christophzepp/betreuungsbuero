import {button, busy, element, field, request, services, status} from './connections.js';
import {literal, plain} from '../../src/modules/notes/markdown.js';

// Die Formularinstanz ist die Grenze für Importe. Ein anderer Eintrag darf weder
// seine Daten noch seine Herkunft aus einem früheren Dialog erben.
const drafts=new WeakMap();
const changed='Fall oder Konto geändert. Bitte die Notiz im gewünschten Fall erneut öffnen.';
const duplicate='Diese Fassung ist in der Falldokumentation bereits vorhanden.';
const entries=ctx=>ctx.caseData.documentationEntries||[];
const writable=()=>!window.__adSnapshotId && !window.__demoModus && (window.__appMode!=='online' ||
  window.__currentUser?.isAdmin || (window.__currentUser?.id!=null &&
    window.__currentUser.canEditCases!==false && window.__currentUser.canViewCases!==false));
function sameAccount(ctx){
  return writable() && window.__currentUser?.id===ctx.userId && window.__appMode===ctx.mode &&
    window.__activeServerCaseId===ctx.active;
}
function existing(items,meta){
  return items.filter(e=>e.noteImport?.sourceKey && e.noteImport.sourceKey===meta.sourceKey);
}
function repeated(items,meta,text){
  return items.some(e=>e.noteImport?.sourceRevision && e.noteImport.sourceRevision===meta.sourceRevision ||
    e.freeDetail?.trim?.()===text);
}
export function applyImport(record,form,caseId,caseData,items){
  const imported=drafts.get(form);
  if(!imported)return;
  const {ctx,meta}=imported;
  if (!sameAccount(ctx) || caseData!==ctx.caseData || String(caseId||'')!==ctx.formCaseId ||
      (meta.sourceKey&&!window.__caseNotes.allowed())) throw Error(changed);
  const others=items.filter(e=>e!==form.writeContext.entry&&(!record.id||record.id!==e.id));
  if (repeated(others,meta,record.freeDetail)) throw Error(duplicate);
  if(record.freeDetail)record.noteImport=meta;
}

function createDraft(ctx,current,note,meta){
  const before=current();
  if (before.form || document.getElementById('dokuFreeDetail')) throw Error('Bitte den offenen Eintrag zuerst speichern oder verwerfen.');
  window.openDokuEntryForm(ctx.caseId,-1);
  const next=current(),form=next.form;
  const picker=document.getElementById('dokuFormCaseSelect');
  const input=document.getElementById('dokuFreeDetail');
  if (!input||!picker||form?.mode!=='neu'||form.dirty||form.writeContext?.caseData!==ctx.caseData||
      (ctx.mode==='online'&&form.writeContext.serverCaseId!==ctx.serverCaseId)) throw Error(changed);
  // Bei aktiven Online-Fällen kann die lokale Auswahlkennung von der Server-ID abweichen.
  if(picker.value!==ctx.caseId && !(ctx.caseId===''||ctx.caseId===ctx.active)) throw Error(changed);
  ctx.formCaseId=picker.value;
  picker.disabled=true;
  drafts.set(form,{ctx,meta});
  const set=(el,value)=>{
    el.value=value;
    el.dispatchEvent(new Event('input',{bubbles:true}));
  };
  set(document.getElementById('dokuContactType'),'Aktenvermerk / intern');
  set(document.getElementById('dokuDetail'),note.title||'Aktennotiz');
  set(input,note.markdown);
  picker.after(element('small','bn-import-hint','Import aus '+(services[meta.provider]||'Datei')+' · Bitte Inhalt und Datum prüfen. Erst „Speichern“ legt die Notiz in diesem Fall an.'));
}

function dateLabel(date){
  if (!date||!Number.isFinite(Date.parse(date)))return '';
  return window.__formatOfficeTime?.(date)||new Date(date).toLocaleString('de-DE');
}
function prepare(note){
  if(typeof note?.markdown!=='string')throw Error('Kein lesbarer Notiztext vorhanden.');
  const markdown=note.markdown.replace(/\r\n?/g,'\n');
  if (new TextEncoder().encode(markdown).length>1048576)throw Error('Die Notiz darf höchstens 1 MiB groß sein.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(markdown))throw Error('Diese Datei enthält nicht lesbare Zeichen.');
  const text=plain(markdown);
  if(!text)throw Error('Die Notiz enthält keinen sichtbaren Text.');
  return {...note,title:String(note.title||'').replace(/[\r\n]+/g,' ').trim(),markdown,text};
}
function preview(host,ctx,current,close,note,provider,verify){
  const value=prepare(note);
  const meta={provider};
  if(provider!=='file'){
    if(![value.sourceKey,value.sourceRevision].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)))throw Error('Unvollständige Vorschau. Bitte erneut laden.');
    Object.assign(meta,{sourceKey:value.sourceKey,sourceRevision:value.sourceRevision});
  }
  const msg=status();
  const part=element('section','bn-card bn-import-preview');
  part.tabIndex=-1;
  const focusPreview=()=>{
    part.focus({preventScroll:true});
    part.scrollIntoView({block:'nearest'});
  };
  part.append(element('h4','',value.title||'Aktennotiz'),element('pre','bn-preview',value.markdown));
  host.replaceChildren(part);
  if(repeated(entries(ctx),meta,value.text)){
    msg.textContent=duplicate;
    part.append(msg);
    focusPreview();
    return;
  }
  const earlier=existing(entries(ctx),meta);
  const description=earlier.length?
    'Diese Quelle wurde bereits importiert. Die geänderte Fassung wird als weiterer Eintrag angelegt.':
    'Als Entwurf für '+ctx.label+' öffnen. Der Text ist anschließend bearbeitbar. Anhänge werden nicht übernommen.';
  part.append(element('p','',description));
  const accept=button('Als neuen Eintrag übernehmen',()=>busy(host.closest('.bn-panel'),msg,async()=>{
    current();
    if(verify)await verify();
    if(!host.isConnected || !part.isConnected)return;
    current();
    if(repeated(entries(ctx),meta,value.text))throw Error(duplicate);
    if(existing(entries(ctx),meta).length && !confirm('Diese Quelle wurde bereits importiert. Geänderte Fassung als zusätzlichen Eintrag übernehmen?')) {
      msg.textContent='';
      return;
    }
    createDraft(ctx,current,value,meta);
    close();
  },'Zuordnung wird geprüft …'),true);
  part.append(accept,msg);
  focusPreview();
}
function filePanel(panel,ctx,current,close){
  panel.append(element('p','','Eine einzelne Markdown- oder Textdatei (UTF-8, max. 1 MiB) aus einer anderen App auswählen. Die Vorschau entsteht auf diesem Gerät.'));
  const file=field(panel,'Datei für die Vorschau','','file');
  file.accept='.md,.markdown,.txt';
  const msg=status(),host=element('div');
  panel.append(msg,host);
  file.onchange=()=>{
    host.replaceChildren();
    const item=file.files?.[0];
    if(!item)return;
    busy(panel,msg,async()=>{
      if(!/\.(md|markdown|txt)$/i.test(item.name)||item.size>1048576)throw Error('Bitte eine Datei mit der Endung .md, .markdown oder .txt bis 1 MiB wählen.');
      let text;
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(await item.arrayBuffer())}
      catch{throw Error('Datei konnte nicht als UTF-8-Text gelesen werden.')}
      if(!panel.isConnected)return;
      current();
      const markdown=/\.txt$/i.test(item.name)?literal(text):text;
      preview(host,ctx,current,close,{title:item.name.replace(/\.[^.]*$/,''),markdown},'file');
      msg.textContent='';
    },'Datei wird gelesen …');
  };
}

function providerPanel(panel,ctx,current,close,name){
  const path='cases/'+encodeURIComponent(ctx.serverCaseId)+'/'+name;
  const cloud=name==='nextcloud';
  const kind=cloud?'Kategorie':'Notizbuch';
  const title=services[name];
  async function send(suffix='',method='GET',body){
    current();
    const data=await request(path+suffix,method,body);
    current();
    if(!panel.isConnected)throw Error(changed);
    return data;
  }
  function show(data,feedback=''){
    const msg=status();
    msg.textContent=feedback;
    if(!data.configured){
      panel.replaceChildren(element('p','','Bitte zuerst unter Einstellungen → Notizsicherung den persönlichen Zugang für '+title+' verbinden.'));
      return;
    }
    const {revision,mapped,folderTitle}=data;
    const target=element('section','bn-target');
    target.append(element('p','bn-hint',mapped?'Mit diesem Fall verbunden':'Kontostandard für Sicherungen'),
      element('strong','',folderTitle||'Kein Ziel'));
    const actions=element('div','bn-row');
    const choices=element('div');
    const helper=element('p','bn-hint',data.blocked?'Der Kontostandard ist einem anderen Fall vorbehalten. Für Sicherungen und Importe ein eigenes Ziel wählen.':
      mapped?'Nur Sie sehen diese Zuordnung. Externe Änderungen werden nie automatisch übernommen.':
      'Für einen Import zuerst '+(cloud?'eine private Kategorie':'ein privates Notizbuch')+' mit diesem Fall verbinden.');
    panel.replaceChildren(target,helper,actions,msg,choices);
    async function change(folderId,label){
      const warning=data.linkCount?' Ihre bisherigen Sicherungsverknüpfungen für diesen Fall bei '+title+' werden gelöst und deren Automatik endet.':'';
      const action=folderId?'„'+label+'“ mit „'+ctx.label+'“ verbinden und als Sicherungsziel verwenden?':
        'Zuordnung für „'+ctx.label+'“ lösen und für neue Sicherungen den Kontostandard verwenden?';
      if(!confirm(action+warning+' Externe Notizen bleiben erhalten.'))return;
      await busy(panel,msg,async()=>{
        const saved=await send('','PUT',{revision,folderId,confirm:true});
        ctx.shell.querySelectorAll('.bn-backup[open]').forEach(x=>x.open=false);
        show(saved,folderId?'Zuordnung gespeichert.':'Zuordnung gelöst.');
      },'Zuordnung wird gespeichert …');
    }
    if(mapped)actions.append(button('Notizen laden',()=>busy(panel,msg,async()=>{
      choices.replaceChildren();
      const {notes}=await send('/notes','POST',{revision});
      msg.textContent=notes.length?'':'Hier sind keine lesbaren Notizen vorhanden.';
      if(!notes.length)return;
      const list=field(choices,'Notiz auswählen','','select');
      for(const row of notes)list.add(new Option([row.title||'Ohne Titel',dateLabel(row.modified)].filter(Boolean).join(' · '),row.id));
      const host=element('div'),buttons=element('div','bn-row');
      list.onchange=()=>host.replaceChildren();
      buttons.append(button('Vorschau',()=>busy(panel,msg,async()=>{
        host.replaceChildren();
        const id=list.value;
        const note=await send('/preview','POST',{revision,id});
        if(note.id!==id||id!==list.value)throw Error('Bitte die Notiz erneut auswählen.');
        preview(host,ctx,current,close,note,name,async()=>{
          if((await send()).revision!==revision||list.value!==id)throw Error('Die Zuordnung hat sich geändert. Bitte neu öffnen.');
        });
        msg.textContent='';
      },'Vorschau wird geladen …')));
      choices.append(buttons,host);
    },'Notizen werden geladen …'),true));
    actions.append(button(mapped?'Ordner wechseln':'Ordner laden',()=>busy(panel,msg,async()=>{
      choices.replaceChildren();
      const {folders}=await send('/folders','POST',{revision});
      msg.textContent=folders.length?'':cloud?'Noch keine Kategorie vorhanden.':'Kein privates Notizbuch verfügbar.';
      if(!folders.length&&!cloud)return;
      const list=field(choices,kind+' auswählen','','select');
      list.add(new Option('Bitte auswählen',''));
      for(const folder of folders)list.add(new Option(folder.title,folder.id));
      if(mapped)list.value=data.folderId;
      const custom=cloud?field(choices,'Oder neue private Kategorie') : null;
      if(custom){
        custom.maxLength=512;
        custom.placeholder='z. B. Büro/Fall 017';
        custom.oninput=()=>{list.value=''};
        list.onchange=()=>{custom.value=''};
        choices.append(element('p','bn-hint','Eine neue Kategorie entsteht mit der ersten Sicherung. Unterordner mit / trennen.'));
      }
      const buttons=element('div','bn-row');
      buttons.append(button('Mit Fall verbinden',()=>{
        const id=custom?.value.trim()||list.value;
        if(!id){msg.textContent='Bitte zuerst ein Ziel auswählen.';return}
        if(mapped&&id===data.folderId){msg.textContent='Dieses Ziel ist bereits verbunden.';return}
        change(id,custom?.value.trim()||list.selectedOptions[0].textContent);
      },true));
      choices.append(buttons);
    },'Ordner werden geladen …'),!mapped));
    if(mapped)actions.append(button('Zuordnung lösen',()=>change('')));
  }
  const msg=status();
  panel.append(msg);
  busy(panel,msg,async()=>show(await send()),'Zuordnung wird geladen …');
}

function open(shell,resolve){
  const target=resolve();
  if (!target||target.form||!writable())return;
  const ctx={...target,shell,userId:window.__currentUser?.id,mode:window.__appMode,active:window.__activeServerCaseId};
  const dialog=element('dialog','bn-settings bn-notebooks');
  dialog.setAttribute('aria-label','Notizbücher und Import');
  // Nach Ersetzen eines fokussierten Knopfes gehen Tastendrücke teils ans Dokument.
  // Escape darf auch dann nur diesen Dialog schließen.
  function escape(ev){
    if(ev.key!=='Escape')return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    close();
  }
  const close=()=>{
    window.removeEventListener('keydown',escape,true);
    observer.disconnect();
    dialog.close();
    dialog.remove();
  };
  const current=()=>{
    const now=resolve();
    if (!dialog.isConnected || !dialog.open || !shell.isConnected || !sameAccount(ctx) ||
        !now || now.caseId!==ctx.caseId || now.caseData!==ctx.caseData || now.serverCaseId!==ctx.serverCaseId ||
        document.getElementById('modal')?.classList.contains('hidden')) {
      close();
      throw Error(changed);
    }
    return now;
  };
  const observer=new MutationObserver(()=>{try{current()}catch{close()}});
  const head=element('div','bn-head');
  head.append(element('h3','','Notizbücher und Import'),button('Schließen',close));
  const tabs=element('div','bn-sources'),body=element('section');
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','Quelle');
  dialog.append(head,element('strong','bn-case',ctx.label),tabs,body);
  function choose(name){
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.provider===name));
    const panel=element('div','bn-panel');
    body.replaceChildren(panel);
    if(name==='file')filePanel(panel,ctx,current,close);
    else providerPanel(panel,ctx,current,close,name);
  }
  const names=window.__caseNotes.allowed()&&ctx.serverCaseId?['joplin','nextcloud','file']:['file'];
  for(const name of names){
    const b=button(services[name]||'Datei',()=>choose(name));
    b.dataset.provider=name;
    tabs.append(b);
  }
  dialog.oncancel=ev=>{ev.preventDefault();close()};
  shell.append(dialog);
  dialog.showModal();
  window.addEventListener('keydown',escape,true);
  observer.observe(document.getElementById('modal'),{attributes:true,attributeFilter:['class'],childList:true,subtree:true});
  choose(names[0]);
}

export function notebooks(shell,screen,resolve){
  const bar=screen==='desktop'?shell.querySelector('.fd-head'):screen==='liste'?shell.querySelector('.fd-m-top'):null;
  if(!bar)return;
  let action=bar.querySelector('.bn-open');
  if(!writable()){action?.remove();return}
  if(!action){
    action=button('Notizbücher',()=>open(shell,resolve));
    action.title='Notizbücher verbinden und einzelne Notizen importieren';
    action.className='fd-btn quiet bn-open';
    const before=bar.querySelector(screen==='desktop'?'.menu':'.fd-ib');
    if(before)before.before(action);else bar.append(action);
  }
  const ctx=resolve();
  action.disabled=!ctx||!!ctx.form;
}
