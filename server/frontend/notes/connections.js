export const services={nextcloud:'Nextcloud Notes',joplin:'Joplin'};
export function element(tag,cls='',text=''){
  const node=document.createElement(tag);
  node.className=cls;
  node.textContent=text;
  return node;
}
export function button(text,run,primary=false){
  const b=element('button','bn-btn'+(primary?' bn-primary':''),text);
  b.type='button';
  b.onclick=run;
  return b;
}
export function status() {
  const result=element('p','bn-message');
  result.setAttribute('role','status');
  return result;
}
export async function request(path,method='GET',body) {
  if (!window.__caseNotes.allowed()) throw new Error('Dafür ist ein Online-Zugang mit Berechtigung erforderlich.');
  const id=window.__currentUser.id;
  const response=await fetch('/api/note-backups/'+path,{
    method,credentials:'same-origin',cache:'no-store',
    ...(body?{body:JSON.stringify(body),headers:{'Content-Type':'application/json'}}:{})
  });
  const result=await response.json().catch(()=>null);
  if (!window.__caseNotes.allowed() || window.__currentUser?.id!==id) throw new Error('Das Konto wurde gewechselt.');
  if (!response.ok || !result) throw new Error(result?.error||'Notizsicherung nicht erreichbar.');
  return result;
}
export async function busy(panel,msg,fn,label='Verbindung wird geprüft …'){
  if (panel.getAttribute('aria-busy')==='true') return;
  const controls=[...panel.querySelectorAll('button,input,select')].filter(x=>!x.disabled);
  panel.setAttribute('aria-busy','true');
  msg.textContent=label;
  controls.forEach(x=>x.disabled=true);
  try { await fn(); }
  catch(e) { msg.textContent=e.message||'Die Notizsicherung ist momentan nicht verfügbar.'; }
  finally {controls.forEach(x=>x.disabled=false);panel.removeAttribute('aria-busy')}
}
export function field(parent,name,value='',type='text'){
  const label=element('label','bn-field-label',name);
  const input=element(type==='select'?'select':'input');
  if (type!=='select') input.type=type;
  input.autocomplete=type==='password'?'new-password':'off';
  input.value=value;
  label.append(input);
  parent.append(label);
  return input;
}
function connection(name,data,card=element('section','bn-card')){
  const j=name==='joplin';
  card.replaceChildren(element('h4','',services[name]),element('p','',j?
    'Der Web Clipper muss vom Büroserver erreichbar sein. Jede Änderung erhält eine eigene Fassung im gewählten privaten Notizbuch.':
    'Die Standardkategorie ist „Betreuungsbuero“. Nur private Kategorien verwenden. Zum Anmelden ein App-Passwort verwenden.'));
  const url=field(card,'Basisadresse',data.url||(j?'http://127.0.0.1:41184':''),'url');
  url.placeholder='https://cloud.example.org';
  const user=j?null:field(card,'Benutzername',data.username);
  const secret=field(card,j?'Web-Clipper-Token':'App-Passwort','','password');
  if (data.configured) secret.placeholder='Gespeichert · leer lassen zum Beibehalten';
  const folder=j?field(card,'Privates Standardnotizbuch','','select'):null;
  if (j) {
    folder.add(new Option(data.folderTitle||'Notizbücher laden und auswählen',data.folderId||''));
    url.addEventListener('input',()=>folder.replaceChildren(new Option('Notizbücher neu laden','')));
  }
  const msg=status();
  msg.textContent=data.configured?'Zugang gespeichert.':'Noch nicht verbunden.';
  const params=()=>({revision:data.revision,url:url.value.trim(),username:user?.value.trim(),secret:secret.value,folderId:folder?.value});
  const actions=element('div','bn-row');
  const path='connections/'+name;
  if (j) actions.append(button('Notizbücher laden',()=>busy(card,msg,async()=>{
    const {folders}=await request(path+'/folders','POST',params());
    const selected=folder.value;
    folder.replaceChildren(new Option('Bitte auswählen',''));
    for (const f of folders) folder.add(new Option(f.title,f.id));
    folder.value=folders.length===1?folders[0].id:folders.some(f=>f.id===selected)?selected:'';
    msg.textContent=folders.length?'Private Notizbücher geladen.':'Kein privates Notizbuch verfügbar.';
  })));
  actions.append(button('Verbindung testen',()=>busy(card,msg,async()=>{
    await request(path+'/test','POST',params());
    msg.textContent='Verbindung erfolgreich. Änderungen erst mit Speichern übernehmen.';
  })),button('Speichern',()=>{
    const payload=params();
    if (data.configured && (data.url!==payload.url || data.username!==payload.username || data.folderId!==payload.folderId)) {
      if (!confirm('Ziel ändern? Alle Ihre Fallzuordnungen und automatischen Sicherungen für diesen Dienst werden aufgehoben. Vorhandene Kopien bleiben beim Anbieter.')) return;
      payload.replace=true;
    }
    busy(card,msg,async()=>{
      const saved=await request(path,'PUT',payload);
      connection(name,saved,card);
    });
  },true));
  if (data.configured) actions.append(button('Trennen',()=>{
    if (!confirm('Zugang, Fallzuordnungen und automatische Sicherungen für diesen Dienst entfernen? Externe Kopien bleiben erhalten.')) return;
    busy(card,msg,async()=>{
      await request(path,'DELETE',{revision:data.revision});
      connection(name,{revision:''},card);
    });
  }));
  card.append(actions,msg);
  return card;
}
export async function settings(host) {
  const box=host.querySelector('.bn-settings');
  if (!box) return;
  const msg=status();
  box.replaceChildren(element('h3','','Notizsicherung'),
    element('p','','In der Falldokumentation unter „Notizbücher“ können Sie jedem Fall ein persönliches Ziel zuordnen und einzelne Notizen importieren. „Notiz sichern“ gibt Inhalte pro Eintrag und Ziel frei.'),msg);
  const grid=element('div','bn-grid');
  await busy(box,msg,async()=>{
    const targets=await request('connections');
    for (const name of Object.keys(services)) grid.append(connection(name,targets[name]));
    msg.remove();
    box.append(grid);
  });
}
export function backup(root,entryId) {
  const location=root.querySelector('.fd-read-body > div');
  if (!location) return;
  const details=element('details','bn-backup');
  const summary=element('summary','','Notiz sichern');
  const panel=element('div','bn-panel');
  const path='entries/'+encodeURIComponent(entryId);
  details.append(summary,panel);
  location.append(details);
  async function load(){
    const msg=status();
    panel.replaceChildren(msg);
    await busy(panel,msg,async()=>{
      const snapshot=await request(path);
      if (!details.isConnected) return;
      const active=Object.entries(services).filter(([id])=>snapshot.destinations[id].configured);
      if (!active.length) {
        msg.textContent='Zuerst unter Einstellungen → Notizsicherung ein persönliches Ziel verbinden.';
        panel.append(button('Notizsicherung einrichten',()=>window.openEinstellungenApp('notizsicherung')));
        return;
      }
      msg.textContent='An den Anbieter gehen nur der folgende Titel und Text. Rohnotiz und Anlagen bleiben intern. Externe Kopien bleiben auch nach dem Löschen erhalten.';
      panel.append(element('strong','',snapshot.title),element('pre','bn-preview',snapshot.markdown));
      for (const [name,label] of active) {
        const d=snapshot.destinations[name], card=element('section','bn-card');
        const destination=[d.username,d.folderTitle||(name==='nextcloud'?'Betreuungsbuero':'')].filter(Boolean).join(' / ');
        if (d.blocked) {
          card.append(element('h4','',label),element('p','bn-message',d.message||'Bitte in „Notizbücher“ ein eigenes Ziel für diesen Fall wählen.'));
          panel.append(card);
          continue;
        }
        card.append(element('h4','',label),element('p','',destination+' · '+d.url));
        const auto=element('label','bn-check');
        const checkbox=element('input');
        checkbox.type='checkbox';
        checkbox.checked=!!d.automatic;
        auto.append(checkbox,' Meine späteren Änderungen automatisch sichern');
        const result=status(),buttons=element('div','bn-row');
        result.textContent=[d.lastOk?'Zuletzt bestätigt am '+(window.__formatOfficeTime?.(d.lastOk)||new Date(d.lastOk).toLocaleString('de-DE'))+'.':'',
          d.queued?'Vorgemerkt.':'',d.message].filter(Boolean).join(' ');
        const data={revision:snapshot.revision,destinationRevision:d.revision};
        buttons.append(button('Jetzt sichern',()=>busy(card,result,async()=>{
          const response=await request(path+'/'+name,'POST',{...data,automatic:checkbox.checked,confirm:true});
          if (!response.ok || !response.lastOk) throw new Error('Sicherung unbestätigt.');
          await load();
        }),true));
        if (d.automatic) buttons.append(button('Automatik beenden',()=>busy(card,result,async()=>{
          await request(path+'/'+name+'/pause','POST',data);
          await load();
        })));
        if (d.linkRevision) buttons.append(button('Zuordnung lösen',()=>{
          if (!confirm('Haben Sie den Stand beim Anbieter geprüft? Die externe Kopie bleibt erhalten. Die Automatik endet. Beim nächsten Sichern entsteht eine neue Kopie.')) return;
          busy(card,result,async()=>{
            await request(path+'/'+name+'/unlink','POST',{...data,linkRevision:d.linkRevision,confirm:true});
            await load();
          });
        }));
        card.append(auto,buttons,result);
        panel.append(card);
      }
    });
  }
  details.ontoggle=()=>{if (details.open) void load()};
}
