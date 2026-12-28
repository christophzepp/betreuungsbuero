/* Das Postfach verwendet weder Mail-Zugangsdaten noch den lokalen Fallzustand. */
(()=>{
'use strict';
const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
  court:'M3 9h18M2 21h20M4 18h16M6 9v9m6-9v9m6-9v9M2 8l10-6 10 6',
  close:'M6 6l12 12M6 18 18 6',back:'M19 12H5m7-7-7 7 7 7',
  draft:'M14 4l6 6M4 15 16 3l2-1 4 4-1 2L9 20l-7 2z',
  inbox:'M3 13 6 4h12l3 9v7H3zM3 13h5l2 3h4l2-3h5',
  prepared:'M3 11 12 3l9 8v10H3zM3 11l9 6 9-6M3 21l6-6m6 0 6 6',
  add:'M12 5v14M5 12h14',import:'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
  refresh:'M20 6v5h-5M4 18v-5h5M4 9a8 8 0 0 1 16 2M4 13a8 8 0 0 0 16 2',
  document:'M5 2h10l4 4v16H5zM14 2v5h5M8 12h8m-8 4h5',
  profile:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0z',
  reply:'M9 5l-7 7 7 7v-4q8-2 13 5-1-11-13-11z'
};
const icon=name=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const folders={inbox:'Posteingang',draft:'Entwürfe',prepared:'Ausgang'};
const subjectAreas=[['004','Betreuungssachen'],['058','Unterbringungssachen'],['034','Sonstige Sachen'],['039','Unbekannt']];
const priorities=[['','Keine Angabe'],['001','Eilt'],['010','Gerichtlicher Bereitschaftsdienst in Zivilsachen'],
  ['020','Gerichtlicher Bereitschaftsdienst in der freiwilligen Gerichtsbarkeit'],
  ['030','Gerichtlicher Bereitschaftsdienst in öffentlich-rechtlichen Angelegenheiten'],
  ['040','Bereitschaftsdienst in allgemeinen Strafsachen'],['050','Bereitschaftsdienst in Strafsachen von besonderer Bedeutung']];
const classes=[['001','Andere / Sonstige'],['015','Schreiben'],['003','Klage / Antrag'],['013','Gutachten'],
  ['020','Kostendokument'],['017','Bescheid'],['007','Beschluss'],['006','Urteil'],['008','Verfügung'],
  ['009','Vermerk'],['010','Protokoll'],['011','Fehlblatt'],['012','Zustellungsdokument'],['014','Technische Information'],
  ['016','Antrag (Behörde)'],['018','Einspruch / Widerspruch (Behörde)'],['019','Einspruchs- / Widerspruchsbescheid'],['021','Gerichtsbescheid']];
const lookup=(entries,value)=>value && (entries.find(([code])=>code===value)?.[1]||'Code '+value);
const events=[['004','Stellungnahme auf gerichtlichen Hinweis'],['016','Antrag'],['021','Aktenzeichenmitteilung'],
  ['029','Ergänzende Unterlage'],['082','Stellungnahme zum Schriftsatz'],['084','Sachstandsanfrage'],
  ['121','Ergänzende Mitteilung'],['123','Eilantrag'],['215','Rücknahme Antrag/Schreiben']];
const annotations=m=>[['Sachgebiet',lookup(subjectAreas,m.subjectArea)],
  ['Ereignis',m.eventCodes?.map(v=>lookup(events,v)).join(', ')],
  ['Beteiligte',m.participants?.map(p=>p.organization||[p.firstName,p.lastName].filter(Boolean).join(' ')).join(', ')],
  ['Weitere Verfahren',m.relatedCases?.map(c=>(c.authority||c.courtCode)+' · '+c.reference).join(', ')],
  ['Priorität',lookup(priorities,m.priority)],['Vertraulich',m.confidentialReason]];
const safeStates={empty:'Noch keine Visitenkarte',draft:'Bestätigung fehlt',ready:'Lokal bestätigt',renew:'Neu bestätigen',revoked:'Lokal widerrufen'};
const when=s=>new Date(s).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
const size=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const button=(key,label,type='',ic='',value='')=>`<button type="button" class="${type}" data-do="${key}" data-value="${h(value)}">${ic?icon(ic):''}${h(label)}</button>`;
const upload=(key,label,accept='',many=true)=>`<label class="eb-file-btn">${icon(key==='pdf'?'add':'import')}${label}<input type="file" data-upload="${key}" accept="${accept}" ${many?'multiple':''}></label>`;
const input=(title,key,value,max=255,placeholder='')=>`<label>${title}<input autocomplete="off" name="${key}" maxlength="${max}" placeholder="${placeholder}" value="${h(value)}"></label>`;
const opts=(entries,val)=>entries.map(([key,label])=>`<option value="${h(key)}" ${String(key)===val?'selected':''}>${h(label)}</option>`).join('');
const data=entries=>`<dl class="eb-data">${entries.filter(([,v])=>v).map(([label,v])=>`<dt>${h(label)}</dt><dd>${h(v)}</dd>`).join('')}</dl>`;
const asPayload=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve({name:file.name,base64:reader.result.split(',')[1]});
  reader.onerror=()=>reject(Error('Datei ist nicht lesbar.'));
  reader.readAsDataURL(file);
});
const available=()=>window.__appMode==='online' && !window.__demoModus && !window.__adMailDaten;
function transfer(body,files) {
  const header=new TextEncoder().encode(JSON.stringify({...body,files:files.map(f=>({name:f.name,size:f.size}))}));
  const prefix=new Uint8Array(4);new DataView(prefix.buffer).setUint32(0,header.length);
  return new Blob([prefix,header,...files],{type:'application/vnd.betreuungsbuero.ebo'});
}
window.__eboButton=style=>available()?`<button type="button" class="ebo-launch ${style}" onclick="event.stopPropagation();window.openEboInbox()">${icon('court')}eBO-Postfach</button>`:'';

window.openEboMailbox=function(seed=null) {
  if(!available()) {
    if(window.__appMode==='local' && !window.__adMailDaten && typeof getExportGlobal==='function') {
      const url=getExportGlobal()?.eboInboxUrl;
      if(/^https:\/\//i.test(url) && confirm('Das integrierte Postfach benötigt den Online-Modus. Bisheriges eBO-Portal öffnen?')) return window.open(url,'_blank','noopener');
    }
    return window.toast?.('Das eBO-Postfach benötigt die Anmeldung am Büroserver im Online-Modus.');
  }
  if(document.querySelector('dialog.ebo[open]')) return;
  const uid=String(window.__currentUser?.id||'');
  const dialog=document.createElement('dialog');
  dialog.className='ebo';dialog.setAttribute('aria-labelledby','eb-title');
  dialog.innerHTML=`<div class="eb-top">
    <div class="eb-mark">${icon('court')}</div>
    <div class="eb-grow"><h2 id="eb-title">eBO-Postfach</h2><div class="eb-sub">Elektronischer Rechtsverkehr</div></div>
    <span class="eb-chip">Kein Livebetrieb</span>
    <button type="button" class="eb-plain" aria-label="Postfach schließen" data-do="close">${icon('close')}</button>
  </div><div class="eb-note" role="status" hidden></div>
  <div class="eb-layout"><nav aria-label="eBO-Ordner"></nav><div class="eb-area eb-wide"><div class="eb-empty">Postfach wird geladen …</div></div></div>`;
  document.body.append(dialog);
  const el=sel=>dialog.querySelector(sel);
  const nav=el('nav'),area=el('.eb-area'),status=el('.eb-note');
  let box, selectedCase='', cases=[], courtList, folder='inbox', current=null, pending=[],dirty=false,busy=false,query='',onlyCase=false;
  const abort=new AbortController();
  const activeCase=String(window.__activeServerCaseId||'');
  const label=id=>cases.find(c=>c.id===id)?.label || (id?'Zugeordnete Akte':'Ohne Fallbezug');
  function notice(text='',error=false) {
    status.hidden=!text;status.classList.toggle('eb-error',error);
    status.textContent=text;
  }
  function guard() {
    if(!available() || String(window.__currentUser?.id||'')!==uid || !dialog.open) {
      dialog.close();throw Error('Sitzung hat sich geändert.');
    }
  }
  async function request(url,method='GET',body,binary=false) {
    guard();
    const headers={};
    if(url.startsWith('/api/ebo'))headers['X-Ebo-User']=uid;
    const raw=body instanceof Blob;
    if(body)headers['Content-Type']=raw?body.type:'application/json';
    const response=await fetch(url,{method,headers,credentials:'same-origin',cache:'no-store',
      signal:abort.signal,body:raw?body:body?JSON.stringify(body):undefined});
    guard();
    if(method==='GET' && url.startsWith('/api/ebo') && [401,403].includes(response.status)){
      current=box=null;nav.replaceChildren();area.replaceChildren();dirty=false;
    }
    if(response.ok && binary)return response.blob();
    const result=await response.json().catch(()=>null);
    if(!response.ok || !result)throw Error(result?.error||'Das Postfach ist nicht erreichbar. Bitte den Serverstand prüfen.');
    return result;
  }
  const api=(path,...args)=>request('/api/ebo'+path,...args);
  async function perform(task) {
    if(busy)return;
    busy=true;dialog.setAttribute('aria-busy','true');notice();
    const layout=el('.eb-layout');
    layout.inert=true;
    try{await task();}
    catch(error) {
      if(!box)area.innerHTML=`<div class="eb-empty">${button('reload','Erneut versuchen','', 'refresh')}</div>`;
      notice(error.message||'Vorgang fehlgeschlagen.',true);
    }
    finally{layout.inert=false;busy=false;dialog.removeAttribute('aria-busy');}
  }
  function leave() {
    if(dirty && !confirm('Ungespeicherte Eingaben verwerfen?'))return false;
    dirty=false;return true;
  }
  function close() {if(!busy && leave()) dialog.close();}
  function escape(e) {
    if(e.key==='Escape' && dialog.open) {
      e.preventDefault();e.stopImmediatePropagation();close();
    }
  }
  window.addEventListener('keydown',escape,true);
  window.addEventListener('appLoginReady',()=>{
    if(!available() || String(window.__currentUser?.id||'')!==uid)dialog.close();
  },{signal:abort.signal});
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onclose=()=>{
    window.removeEventListener('keydown',escape,true);abort.abort();dialog.remove();
  };
  function renderNav() {
    nav.innerHTML=(box.canPrepare?button('new','Verfassen','eb-main','add'):'')+button('upload','Importieren','','import')
      +button('profile','Profil',folder==='profile'?'':'eb-plain','profile')
      +'<div class="eb-sep"></div>'+Object.entries(folders).map(([k,v])=>{
        const count=box.messages.filter(m=>m.kind===k && (k!=='inbox'||m.unread)).length;
        return `<button type="button" class="eb-fold" aria-current="${folder===k?'page':'false'}" data-do="folder" data-value="${k}">${icon(k)}${v}${count?`<b class="eb-count">${count}</b>`:''}</button>`;
      }).join('')+'<div class="eb-grow"></div>'+button('ops-home','Betrieb'+(box.certificateWarnings?' · '+box.certificateWarnings+' Warnung(en)':''),folder==='ops'?'eb-ops':'eb-plain eb-ops','refresh');
  }
  const caseOptions=selected=>opts([['','Ohne Fallbezug'],...cases.map(c=>[c.id,c.label+(c.fileNumber?' · '+c.fileNumber:'')])],selected);
  function rows() {
    const term=query.trim().toLocaleLowerCase('de');
    const filtered=box.messages.filter(m=>m.kind===folder && (!onlyCase||m.caseId===activeCase) &&
      [m.subject,m.to,m.from,m.ownRef,m.otherRef,label(m.caseId)].join(' ').toLocaleLowerCase('de').includes(term));
    el('.eb-results').innerHTML=filtered.map(m=>{
      const who=(m.kind==='inbox'?m.from:m.to)||'Ohne Adressat';
      return `<button type="button" class="eb-item" data-do="select" data-value="${h(m.id)}" aria-current="${m.id===current?.id}">
        <span class="eb-bar"><strong class="eb-grow">${m.unread?'<i class="eb-dot" title="Ungelesen"></i>':''}${h(who)}</strong>
        <small>${h(when(m.importedAt||m.updated).split(',')[0])}</small></span>
        <span>${h(m.subject||'Ohne Betreff')}</span>
        ${operations.labelFor(m)?`<small class="eb-clip">Test · ${h(operations.labelFor(m))}</small>`:''}
        <small class="eb-clip">${m.priority?'Priorität · ':''}${m.confidential||m.confidentialReason?'Vertraulich · ':''}${m.eebRequested?'eEB · ':''}${h(m.otherRef||m.ownRef||label(m.caseId))}${m.receipts?' · Beleg':''}</small>
      </button>`;
    }).join('')+(!filtered.length?`<div class="eb-empty"><p class="eb-sub">${query||onlyCase?'Keine Treffer.':'Noch keine Nachrichten.'}</p></div>`:'');
  }
  function list(m=null) {
    current=m;pending=[];dirty=false;
    renderNav();
    const empty=!box.messages.some(item=>item.kind===folder);
    area.className='eb-area'+(m?' eb-detail':'')+(empty?' eb-wide':'');
    const explanation=folder==='inbox'?'Übernimm eine XJustiz-Nachricht aus einem vorhandenen Export. Der Abruf im Testbetrieb enthält nur lokale Testkopien.':
      folder==='draft'?'Schreiben und Anlagen kannst du hier vorbereiten und später weiterbearbeiten.':'Hier findest du vorbereitete XJustiz-Pakete und zugehörige Belege. Ein Paket löst keinen Versand aus.';
    area.innerHTML=(empty?'':`<div class="eb-list"><div class="eb-search"><div class="eb-bar"><h2 class="eb-grow">${folders[folder]}</h2>
      <button type="button" class="eb-plain" aria-label="Gespeicherte Nachrichten neu laden" data-do="reload">${icon('refresh')}</button></div>
      <input type="search" aria-label="Im eBO-Ordner suchen" data-search placeholder="Name, Betreff, Aktenzeichen …" value="${h(query)}">
      ${activeCase && cases.some(c=>c.id===activeCase)?`<label><select aria-label="Fallfilter" data-filter>${opts([['all','Alle Fälle'],['case',label(activeCase)]],onlyCase?'case':'all')}</select></label>`:''}
      </div><div class="eb-results"></div></div>`)
      +`<div class="eb-right">${m?detail(m):`<div class="eb-empty">${icon(folder)}
        <h2>${empty?folder==='draft'?'Keine Entwürfe':folders[folder]+' ist leer':'Nachricht auswählen'}</h2><p class="eb-sub">${explanation}</p>
        ${folder==='inbox'?button('upload','Eingang importieren','eb-main','import'):box.canPrepare?button('new','Nachricht verfassen','eb-main','draft'):''}
        ${empty?button('reload','Neu laden','eb-plain','refresh'):''}</div>`}</div>`;
    if(!empty)rows();
  }
  function fileView(f,m,index) {
    const category=lookup(classes,m.documentClasses?.[index]);
    return `<div class="eb-file eb-row">${icon('document')}<div class="eb-grow"><strong>${h(f.name)}</strong>
      <small>${size(f.size)}${category?' · '+h(category):''}${f.receipt?' · Beleg, ungeprüft':f.original?' · Original':''}</small></div>
      ${button('download','Laden','','import',f.id)}
      ${operations.file(m,f)}${m.kind==='inbox' && !m.simulation && box.canFile && m.caseId && /\.pdf$/i.test(f.name)?button('file','Zur Akte','','',f.id):''}</div>`;
  }
  function detail(m) {
    const inbox=m.kind==='inbox',draft=m.kind==='draft';
    const alert=inbox?'Importierte Angaben sind ungeprüft. Der Import bestätigt weder Herkunft noch Eingangszeit.':
      draft?'Entwurf · Änderungen sind bis zur Paketerstellung möglich.':'Vorbereitet · Kein Versand aus der App. Hinzugefügte Belege werden nicht als Zustellbestätigung gewertet.';
    const vhn=m.vhn;
    return `<section class="eb-panel">${button('back',folders[folder],'eb-back','back')}
      <div class="eb-row"><span class="eb-sub eb-grow">${inbox?'Importiert':draft?'Bearbeitet':'Erstellt'} am ${when(m.importedAt||m.createdAt||m.updated)}</span>
      ${inbox?button('unread',m.unread?'Als gelesen markieren':'Als ungelesen markieren','eb-plain'):''}</div>
      <h2 class="eb-title">${h(m.subject||'Ohne Betreff')}</h2>
      <div class="eb-alert">${m.simulation?'Lokale Testkopie der eigenen Nachricht. Kein Eingang bei der Justiz.':alert}
      ${m.missing?.length?'<br><b>Fehlende Dateien</b> · '+h(m.missing.join(', ')):''}</div>
      ${m.simulation?'':eeb('detail',m)}
      ${data([['Absender',m.from||(!inbox&&box.profile.from)],['Empfänger',m.to],['SAFE-ID (Ziel)',m.toSafeId],['Eigenes Zeichen',inbox?m.otherRef:m.ownRef],['Gegenzeichen',inbox?m.ownRef:m.otherRef],['Fallakte',label(m.caseId)],...annotations(m)])}
      ${inbox && !m.simulation && !m.eebReplyId && box.canEditCases && cases.length?`<div class="eb-row"><label class="eb-grow">Fallzuordnung<select name="assign">${caseOptions(m.caseId)}</select></label>${button('assign','Zuordnen')}</div>`:''}
      ${eboCases.detail(m)}
      ${!draft?`<details><summary>Technische Angaben</summary>${data([['XJustiz',m.version],['Nachrichten-ID',m.messageId],['Bezug',m.replyTo],['Absender-ID',m.fromSafeId],['Gericht',m.toCourtCode],['VHN-Angabe',vhn?.claimedSender],['VHN-Prüfsummen',vhn?(vhn.unreadable?'Nicht auswertbar':vhn.matches+' von '+vhn.total+' gefunden · Signatur ungeprüft'):'']])}</details>`:''}
      <div><h3>Dokumente und Nachweise</h3></div>
      <div>${m.files.map((f,i)=>fileView(f,m,i)).join('')||'<p class="eb-sub">Noch keine Dokumente angehängt.</p>'}</div>
      <div class="eb-actions">${inbox?button('report','Prüfbericht','','document'):''}${!box.canPrepare||m.simulation?'':inbox?button('reply','Antwort entwerfen','eb-main','reply'):
        draft?button('edit','Bearbeiten','eb-main','draft')+button('review','Paket vorbereiten')+button('discard','Verwerfen','eb-danger eb-plain'):
        button('preflight','Übergabe prüfen')+button('package','ZIP laden','eb-main','import')+upload('receipt','Beleg hinzufügen','.pdf,.xml,.p7s,.pkcs7',false)}</div>${operations.detail(m)}</section>`;
  }
  function panel(title,body) {
    renderNav();
    area.className='eb-area eb-wide';
    area.innerHTML=`<div class="eb-right"><section class="eb-panel"><h2 class="eb-title">${h(title)}</h2>${body}</section></div>`;
  }
  function profile() {
    folder='profile';current=null;
    panel('Postfachprofil',`<p>Persönliche Absenderangaben für Entwürfe. Hier wird kein Justizpostfach registriert.</p>
      ${input('Name oder Organisation','from',box.profile.from)}
      ${input('Eigene SAFE-ID (optional)','fromSafeId',box.profile.fromSafeId)}
      <div class="eb-alert">Kein Livebetrieb. Die SAFE-ID ist ungeprüft. Das Profil enthält keine Anmeldedaten oder Schlüssel.</div>
      <p class="eb-sub">Die Nachrichten werden für dein Benutzerkonto verschlüsselt auf dem Büroserver gespeichert. Erst die Aktion „Zur Akte“ legt eine PDF für berechtigte Personen in der Fallakte ab.</p>
      <div class="eb-actions">${button('save-profile','Profil speichern','eb-main')}${button('folder','Zum Posteingang','','','inbox')}</div>
      <div class="eb-box"><h3>SAFE-Visitenkarte</h3><span>${h(safeStates[box.safeStatus.state])}</span>
      <div class="eb-row">${button('card','Visitenkarte vorbereiten','','profile')}</div></div>`);
  }
  function showCard(){
    const card=box.profile.safe?.card||{},s=box.safeStatus;
    panel('SAFE-Visitenkarte',`<div class="eb-alert">${h(safeStates[s.state])} · Nur lokal, kein Verzeichnisabgleich</div>
      ${input('Name oder Organisation','name',card.name||box.profile.from)}
      <div class="eb-pair">${input('Straße','street',card.street)}${input('Hausnummer','houseNumber',card.houseNumber,10)}</div>
      <div class="eb-pair">${input('Postleitzahl','postalCode',card.postalCode,20)}${input('Ort','city',card.city)}</div>
      <div class="eb-row">${button('card-save','Visitenkarte speichern','eb-main')}${button('profile','Zurück')}</div>
      <div class="eb-box"><strong>Lokale Vorbereitung</strong><p>${h(s.notice)}</p>
        <small>Hinweis ${h(s.version)}${s.consented?' · Bestätigt am '+when(box.profile.safe.consent.at):''}</small>
        <div class="eb-row">${card.name&&!s.consented?button('card-confirm','Angaben bestätigen'):''}
        ${card.name?button('card-revoke','Widerrufen und entfernen','eb-danger eb-plain'):''}</div></div>`);
  }
  async function changeCard(action){
    if(action==='consent'&&dirty)throw Error('Bitte die geänderten Angaben zuerst speichern.');
    if(action==='revoke'&&!confirm('Visitenkarte und Bestätigung auf diesem Büroserver entfernen? Dein amtliches Postfach bleibt unverändert.'))return;
    const fields=action==='save'?Object.fromEntries(['name','street','houseNumber','postalCode','city'].map(k=>[k,val(k)])):
      action==='consent'?{confirm:true,version:box.safeStatus.version}:{confirm:true};
    const result=await api('/profile/safe','PUT',{revision:box.profile.revision,action,...fields});
    Object.assign(box,result);dirty=false;showCard();notice(safeStates[box.safeStatus.state]+'. Keine Übertragung an die Justiz.');
  }
  function uploadPanel() {
    folder='inbox';current=null;
    panel('Eingang importieren',`<p>Wähle die Datei <strong>xjustiz_nachricht.xml</strong> zusammen mit allen Dokumenten und Nachweisen. Du kannst auch einen einzelnen ZIP-Export oder eine EML-Datei mit den Anlagen verwenden.</p>
      <div class="eb-box">${upload('incoming','Dateien auswählen')}<small>Bis zu 1.000 Dateien und 200 MB ausgepackt. ZIP- oder EML-Original separat bis 300 MB. Keine verschachtelten oder verschlüsselten Archive.</small></div>
      <p class="eb-alert">Der Import ruft keine Nachrichten bei der Justiz ab. Prüfe Fristen, Herkunft und Vollständigkeit weiterhin im angeschlossenen Postfach.</p>
      <div class="eb-actions">${button('back','Zurück','','back')}</div>`);
  }
  const named=k=>el('[name="'+k+'"]');
  const val=k=>named(k)?.value.trim()||'';
  function drawFiles() {
    el('.eb-files').innerHTML=pending.map((f,i)=>`<div class="eb-file eb-row">${icon('document')}<div class="eb-grow"><strong>${h(f.name)}</strong><small>${size(f.size)}</small></div>
      ${/\.(p7s|pkcs7)$/i.test(f.name)?'<small>Signaturdatei · ungeprüft</small>':`<label class="eb-grow">Dokumentklasse<select name="class-${i}" aria-label="Dokumentklasse für ${h(f.name)}">${opts(classes,f.category||'001')}</select></label>`}
      ${button('drop','Entfernen','eb-plain','close',i)}</div>`).join('');
  }
  function add(files) {
    const next=[...pending,...files];
    if(next.length>=box.budget.maxFiles || next.reduce((n,f)=>n+f.size,0)>box.budget.maxBytes)throw Error('Höchstens 1.000 Dateien und 200 MB einschließlich XJustiz.');
    if(files.some(f=>!f.size||!/\.(pdf|tiff?)(\.(pkcs7|p7s))?$/i.test(f.name)))throw Error('Bitte PDF, ergänzende TIFF-Dateien oder zugehörige Signaturdateien auswählen.');
    if(val('messageType')==='0005006')throw Error('Bitte für Anlagen „Schriftgut“ wählen.');
    pending=next;dirty=true;drawFiles();
  }
  async function attachDocument(id,ref) {
    const caseId=val('caseId');
    if(!caseId || !id || !box.canBrowse)throw Error('Bitte die PDF manuell hinzufügen.');
    const {files}=await request('/api/documents/editor-index?caseId='+encodeURIComponent(caseId));
    const file=files.find(f=>f.id===id);
    if(!file || !/\.pdf$/i.test(file.name))throw Error('Die PDF ist in dieser Akte nicht verfügbar.');
    const blob=await request('/api/documents/files/'+encodeURIComponent(id),'GET',null,true);
    if(ref) {
      if(!ref.sha256 || ref.caseId!==caseId || !crypto.subtle)throw Error('Die Ausgabe konnte nicht geprüft werden. Bitte PDF manuell auswählen.');
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
      if(actual!==ref.sha256)throw Error('Die abgelegte PDF hat sich geändert. Bitte die richtige Fassung manuell auswählen.');
    }
    guard();
    if(caseId!==val('caseId'))throw Error('Akte hat sich geändert. Bitte das Dokument erneut auswählen.');
    add([new File([blob],file.name,{type:'application/pdf'})]);
  }
  async function documents() {
    const id=val('caseId');
    const {files}=await request('/api/documents/editor-index?caseId='+encodeURIComponent(id));
    const pdfs=files.filter(f=>/\.pdf$/i.test(f.name));
    el('.eb-docs').innerHTML=pdfs.length?`<div class="eb-row"><label class="eb-grow">PDF in der Akte<select name="document">${opts(pdfs.map(f=>[f.id,[f.pfad,f.name].filter(Boolean).join(' / ')]),'')}</select></label>${button('attach','Übernehmen')}</div>`:'<small>Keine PDF in der Akte verfügbar.</small>';
  }
  function extraRow(kind,value={}) {
    const body=kind==='person'?input('Vorname','firstName',value.firstName)+input('Nachname','lastName',value.lastName):
      kind==='organization'?input('Organisation','organization',value.organization):
      kind==='event'?`<label class="eb-grow">Ereignis<select name="event">${opts(events.some(([k])=>k===value)?events:[['','Auswählen'],...events,...(typeof value==='string'?[[value,'Code '+value]]:[])],value)}</select></label>`:
      (value.courtCode?input('Gerichtscode','courtCode',value.courtCode,12):input('Aktenführende Stelle','authority',value.authority))+
        input('Weiteres Aktenzeichen','reference',value.reference);
    return `<div class="eb-extra eb-row" data-extra="${kind}">${body}${button('drop-extra','Entfernen','eb-plain')}</div>`;
  }
  function extras(m) {
    return `<details><summary>Beteiligte, Verfahren und Ereignisse</summary>
      <p>Übernimm nur Angaben, die für diese Nachricht erforderlich sind. Sie werden in der XML-Datei übermittelt.</p>
      <div class="eb-extra-list">${(m.participants||[]).map(p=>extraRow(p.organization?'organization':'person',p)).join('')}
      ${(m.relatedCases||[]).map(c=>extraRow('case',c)).join('')}${(m.eventCodes||[]).map(c=>extraRow('event',c)).join('')}</div>
      <div class="eb-row">${[['person','Person'],['organization','Organisation'],['case','Verfahren'],['event','Ereignis']].map(([k,label])=>button('extra',label,'','add',k)).join('')}</div></details>`;
  }
  function readExtras() {
    const result={participants:[],relatedCases:[],eventCodes:[]};
    for(const row of area.querySelectorAll('[data-extra]')){
      const fields=Object.fromEntries([...row.querySelectorAll('[name]')].map(e=>[e.name,e.value.trim()]));
      if(row.dataset.extra==='event')result.eventCodes.push(fields.event);
      else if(row.dataset.extra==='case')result.relatedCases.push(fields);
      else result.participants.push(fields);
    }
    return result;
  }
  function compose(m={}) {
    if(m.caseId && !cases.some(c=>c.id===m.caseId))throw Error('Fallliste nicht verfügbar. Bitte zuerst neu laden.');
    selectedCase=m.caseId||'';
    folder='draft';current=m;pending=(m.files||[]).map((f,i)=>({...f,category:m.documentClasses?.[i]}));dirty=!!m.prefill;
    const validCode=courtList.items[m.toCourtCode]===m.to?m.toCourtCode:'';
    const courts=Object.entries(courtList.items).sort((a,b)=>a[1].localeCompare(b[1],'de'));
    panel(m.id?'Entwurf bearbeiten':m.replyId?'Antwort entwerfen':'Neue eBO-Nachricht',`
      <div class="eb-box"><div class="eb-row"><div class="eb-grow"><small>Absender</small><p><strong>${h(box.profile.from||'Noch kein Name im Profil')}</strong></p></div>
        ${box.profile.from?'':button('profile','Profil öffnen','eb-plain','profile')}</div></div>
      <div class="eb-pair"><label>Fallakte<select name="caseId" ${m.replyId?'disabled':''}>${caseOptions(m.caseId)}</select></label>
        <label>Sachgebiet<select name="subjectArea">${opts(subjectAreas,m.subjectArea||'004')}</select></label></div>
      <label>Empfänger · Amtsgericht oder freier Name<input type="text" name="to" maxlength="255" list="eb-courts" autocomplete="off" value="${h(m.to)}" placeholder="Ort, Gerichtsname oder anderer Empfänger">
        <datalist id="eb-courts">${courts.map(([code,name])=>`<option value="${h(name)}">${h(code)}</option>`).join('')}</datalist>
        <small class="eb-code"></small></label>
      <input type="hidden" name="toCourtCode" value="${h(validCode)}">
      ${input('SAFE-ID des Empfängers (optional, ungeprüft)','toSafeId',m.toSafeId)}
      <div class="eb-pair">${input('Eigenes Aktenzeichen','ownRef',m.ownRef,100)}${input('Aktenzeichen des Empfängers','otherRef',m.otherRef,100,'Aktenzeichen, neu oder unbekannt')}</div>
      ${input('Betreff / Verfahrensgegenstand','subject',m.subject,200)}
      ${extras(m)}
      <details ${m.priority||m.confidentialReason?'open':''}><summary>Priorität und Vertraulichkeit</summary>
        <div class="eb-pair"><label>Sendungspriorität<select name="priority">${opts(priorities,m.priority||'')}</select></label>
        ${input('Vertraulich behandeln · Grund oder Adressat','confidentialReason',m.confidentialReason,200,'Optional')}</div>
        <small>Ein ausgefüllter Grund kennzeichnet die Sendung als vertraulich. Die Angaben sind Hinweise für den Empfänger.</small>
      </details>
      <label>Nachrichtentyp<select name="messageType">${opts([['0005005','Schriftgut mit Anlagen'],['0005006','Basisnachricht ohne Anlagen']],m.messageType||'0005005')}</select></label>
      <div class="eb-attachments"><h3>Schreiben und Anlagen</h3><small>PDF, ergänzend TIFF und zugehörige Signaturdateien (.p7s, .pkcs7). Beim Speichern werden die Dateinamen angepasst und nummeriert. Mit XJustiz bis zu 1.000 Dateien und 200 MB.</small>
      <div class="eb-row">${upload('pdf','Dateien hinzufügen','.pdf,.tif,.tiff,.p7s,.pkcs7')}${box.canBrowse?button('documents','Aus Fallakte','','document'):''}</div></div>
      <div class="eb-docs"></div><div class="eb-files"></div>
      <div class="eb-actions">${button('save','Entwurf speichern','eb-main')}${button('cancel','Abbrechen')}</div>`);
    identifyCourt();
    toggleDocs();drawFiles();el('.eb-attachments').hidden=m.messageType==='0005006';

  }
  function identifyCourt() {
    const matches=Object.entries(courtList.items).filter(([,name])=>name===val('to'));
    named('toCourtCode').value=matches.length===1?matches[0][0]:'';
    el('.eb-code').textContent=(val('toCourtCode')?'Kennziffer '+val('toCourtCode')+' · ':'')+'XJustiz-Gerichtsliste '+courtList.version+' · Keine SAFE- oder Zuständigkeitsprüfung';
  }
  function toggleDocs() {
    const b=el('[data-do="documents"]');
    if(b)b.hidden=!val('caseId');
    el('.eb-docs').replaceChildren();
  }
  function review() {
    const m=current;
    panel('XJustiz-Paket prüfen',`<p>Beim Vorbereiten wird diese Fassung festgeschrieben. Ein Versand findet nicht statt.</p>
      ${data([['Absender',box.profile.from||'Fehlt im Profil'],['Empfänger',m.to||'Fehlt'],['Gerichtskennung',m.toCourtCode],['SAFE-ID (Ziel)',m.toSafeId||'Nicht angegeben'],['Fallakte',label(m.caseId)],['Eigenes Zeichen',m.ownRef],['Gegenzeichen',m.otherRef||'Fehlt'],['Betreff',m.subject||'Fehlt'],...annotations(m)])}
      <div class="eb-box"><strong>${m.messageType==='0005006'?'Basisnachricht ohne Anlagen':m.files.length===1?'1 Datei':m.files.length+' Dateien'}</strong>${m.files.map((f,i)=>`<div>${h(f.name)} · ${size(f.size)} · ${h(lookup(classes,m.documentClasses?.[i]||'001'))}</div>`).join('')}</div>
      ${m.files.some(f=>/\.tiff?$/i.test(f.name))?'<label class="eb-check"><input type="checkbox" name="confirmTiff"> Die zusätzliche TIFF-Darstellung lässt sich in PDF nicht verlustfrei wiedergeben.</label>':''}
      <div class="eb-alert">Prüfe Empfänger und Dateien. Das ZIP enthält personenbezogene Daten im Klartext. Es ist kein Zustellnachweis.</div>
      <div class="eb-actions">${box.profile.from?button('prepare','Paket erstellen','eb-main'):button('profile','Profil einrichten','eb-main')}${button('cancel','Zurück')}</div>`);
  }
  function adopt(message) {
    const item={...message,count:message.files.length,receipts:message.files.filter(f=>f.receipt).length};
    box.messages=[item,...box.messages.filter(x=>x.id!==message.id)];
    onlyCase=false;query='';folder=message.kind;list(message);
  }
  async function save() {
    const body=Object.fromEntries(['to','toCourtCode','toSafeId','caseId','subject','subjectArea','ownRef','otherRef','priority','confidentialReason'].map(key=>[key,val(key)]));
    body.documentClasses=pending.map(f=>f.category||'001');
    if(current.replyId)body.replyId=current.replyId;
    body.revision=current.revision;
    body.keep=pending.filter(f=>f.id).map(f=>f.id);
    Object.assign(body,readExtras(),{messageType:val('messageType')});
    const {message}=await api('/drafts'+(current.id?'/'+current.id:''),current.id?'PUT':'POST',transfer(body,pending.filter(f=>!f.id)));
    adopt(message);notice('Entwurf gespeichert. Du kannst ihn bearbeiten oder als XJustiz-Paket vorbereiten.');
  }
  async function importFiles(files) {
    const max=files.length===1&&/\.(zip|eml)$/i.test(files[0].name)?box.budget.maxOriginalBytes:box.budget.maxBytes;
    if(files.length>box.budget.maxFiles || files.reduce((n,f)=>n+f.size,0)>max)throw Error('Bitte höchstens 1.000 Dateien und 200 MB auswählen. Einzelne Archive bis 300 MB.');
    const {message,duplicate}=await api('/import','POST',transfer({},files));
    adopt(message);notice(duplicate?'Dieser Eingang ist bereits vorhanden.':'Als ungeprüften Eingang übernommen.');
  }
  function showReport(r) {
    const result={structure:'Struktur lesbar',active:'Aktive oder eingebettete Inhalte erkannt',
      invalid:'Struktur ungültig oder verschlüsselt',other:'Format nicht geprüft'};
    const issues=r.documents.filter(f=>f.state!=='structure'||!f.referenced).length;
    const type=r.simulation?'Testkopie':r.address?'Ausgang':'Import';
    const unknown='Nicht belegt';
    const rows=[
      ['Prüfzeit',new Date(r.checkedAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})+' (Berlin)'],
      ['Betreff',r.subject],['Dateien',r.count+' · '+size(r.bytes)],['XJustiz',r.version],
      ['XJustiz-ID',r.messageId],['Absender',r.from||unknown],[r.address?'Absender-ID aus Profil':'Absender-ID laut Datei',r.fromSafeId||unknown],
      ['Empfänger',r.to||unknown],[r.address&&r.eeb?'Ziel-ID aus Eingang':'Empfänger-ID',r.toSafeId||unknown],['Zeichen Absender',r.ownRef||'Keine Angabe'],
      ['Zeichen Empfänger',r.otherRef||'Keine Angabe'],
      ['Übermittlungsweg',unknown],['OSCI-ID',unknown],['Eingang / Abholung',unknown],
      ['VHN',r.vhn?(r.vhn.unreadable?'Nicht lesbar':r.vhn.matches+' von '+r.vhn.total+' Prüfsummen zugeordnet · Herkunft ungeprüft'):unknown],
      ['VHN-Signaturdatei',r.signedVhnPresent?'Vorhanden · ungeprüft':'Nicht gefunden'],
      ['Qualifizierte Signatur','Keine bestätigte Qualifikation. Vertrauenskette und Sperrstatus offen.']
    ];
    if(r.eebRequested)rows.push(['eEB angefordert',r.eebFiles?.join(', ')||'Ja']);
    if(r.eeb)rows.push(['Bezug',r.replyTo],['eEB',r.eeb.receivedOn||'Störungsmeldung '+r.eeb.reasonCode],['Erläuterung',r.eeb.reason]);
    if(r.address)rows.push(['Visitenkarte',safeStates[r.address.state]],
      ['XJustiz-Stichtage',r.address.currentProfile?'Versionsstand aktuell':'Version oder Codeliste prüfen'],
      ['Absenderprofil',r.address.senderMatches?'Lokal übereinstimmend':'Zuordnung offen'],
      ['Adressierung',r.address.singleRecipient?'Eine Ziel-ID angegeben':'Keine eindeutige Ziel-ID'],['SAFE-Abgleich','Ausstehend']);
    const alert='Lokale Prüfung ohne Justizverbindung. Angaben aus Dateien sind ungeprüft. Kein Zustell- oder Fristnachweis.';
    panel('Lokaler Prüfbericht · '+type,`<div class="eb-alert">${alert}</div>
      ${r.simulation?'<div class="eb-alert">Testkopie der eigenen Nachricht. Kein Eingang bei der Justiz.</div>':''}
      ${r.missing?.length?`<div class="eb-alert">Unvollständiger Eingang · Fehlende Dateien · ${h(r.missing.join(', '))}</div>`:''}
      ${r.address&&!r.address.currentProfile?'<div class="eb-alert">XJustiz-Version oder Codeliste prüfen. Bitte das Paket vor einer Übergabe neu erstellen. Das gespeicherte Original bleibt erhalten.</div>':''}
      <div class="eb-row">${button('cancel','Zur Nachricht','','back')}${button('report-file','Bericht laden','','import')}
      ${r.address?button('package','ZIP laden','eb-main','import'):''}</div>
      <h3>Dokumente in XJustiz-Reihenfolge</h3>
      ${issues?`<div class="eb-alert">Bitte ${issues} Datei(en) einzeln prüfen.</div>`:''}
      ${r.documents.map((f,i)=>`<div class="eb-box"><strong>${i+1}. ${h(f.name)}</strong>
        <span>${h(f.extension.toUpperCase())} · ${size(f.size)} · ${result[f.state]}${f.pages?' · Seiten '+f.pages:''}</span>
        ${!f.referenced?'<small>Kein Dateiverweis in XJustiz.</small>':''}
        ${f.signature||f.detached?'<small>Signaturhinweis · Keine bestätigte Qualifikation</small>':''}
        ${(f.checks||[]).map(c=>`<details><summary>DSS offline · ${h(when(c.checkedAt))} · ${c.detached?'Abgesetzt':'Eingebettet'}</summary>${operations.checkLabel(c)}</details>`).join('')}
        ${f.signatureRange==='trailing'?'<small>Nach dem letzten angegebenen Signaturbereich folgen weitere Daten. Aktuelle Fassung gesondert prüfen.</small>':''}
        ${f.signatureRange==='invalid'?'<small>Signaturbereich im PDF nicht eindeutig lesbar.</small>':''}
        <small>SHA-256 · ${h(f.sha256)}</small></div>`).join('')||'<p>Keine Dokumentanlagen.</p>'}
      ${r.orphaned.length?`<div class="eb-alert">Signatur ohne Zuordnung · ${h(r.orphaned.join(', '))}</div>`:''}
      <p class="eb-sub">Die Strukturprüfung ersetzt keine Sicht-, Druck- oder Schadsoftwareprüfung. Signaturdateien sind keine eigenständigen Dokumente.</p>
      <h3>Nachricht und Nachweise</h3>${data(rows)}${button('cancel','Zur Nachricht','','back')}`);
  }
  async function download(path,name) {
    const blob=await api(path,'GET',null,true);
    saveBlob(blob,name);
  }
  function saveBlob(blob,name) {
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.download=name;a.href=url;dialog.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function load() {
    const [response,publicList]=await Promise.all([api('/'),api('/courts')]);
    let warning='';
    cases=[];
    if(response.canViewCases) {
      try {
        const data=await request('/api/cases');
        cases=data.cases.filter(c=>!c.archived).map(c=>({...c,id:String(c.id)})).sort((a,b)=>a.label.localeCompare(b.label,'de'));
      } catch {warning='Die Fallliste konnte nicht geladen werden.';}
    }
    guard();box=response;courtList=publicList;query='';onlyCase=false;
    list();notice(warning);
  }
  async function act(key,value) {
    if(['new','profile','upload','folder','reload','cancel'].includes(key) && !leave())return;
    const m=current,path='/messages/'+m?.id;
    if(key.startsWith('eeb-'))return eeb(key,m);
    if(key.startsWith('ebcase-'))return eboCases.act(key,value);
    if(key.startsWith('ops-'))return operations.act(key,value,m);
    switch(key) {
      case 'reload':return load();
      case 'profile':return profile();
      case 'card':if(leave())return showCard();return;
      case 'card-save':return changeCard('save');
      case 'card-confirm':return changeCard('consent');
      case 'card-revoke':return changeCard('revoke');
      case 'save-profile':{
        const r=await api('/profile','PUT',{revision:box.profile.revision,from:val('from'),fromSafeId:val('fromSafeId')});
        Object.assign(box,r);dirty=false;profile();notice('Absenderangaben gespeichert.');break;
      }
      case 'folder':folder=value;query='';onlyCase=false;return list();
      case 'back':return list();
      case 'select':return list((await api('/messages/'+value)).message);
      case 'new':return compose({caseId:cases.some(c=>c.id===activeCase)?activeCase:''});
      case 'edit':return compose(m);
      case 'reply':return compose({replyId:m.id,caseId:m.caseId,subject:('AW '+m.subject).slice(0,200),
        subjectArea:subjectAreas.some(([code])=>code===m.subjectArea)?m.subjectArea:'039',
        to:m.from,toCourtCode:m.fromCourtCode,ownRef:m.otherRef,otherRef:m.ownRef,prefill:true});
      case 'cancel':return list(m?.id?m:null);
      case 'save':return save();
      case 'extra':{
        if(!['person','organization','case','event'].includes(value))return;
        const target=el('.eb-extra-list');target.insertAdjacentHTML('beforeend',extraRow(value));
        target.lastElementChild.querySelector('[name]').focus();dirty=true;return;
      }
      case 'drop':pending.splice(Number(value),1);dirty=true;return drawFiles();
      case 'documents':return documents();
      case 'attach':return attachDocument(val('document'));
      case 'upload':return uploadPanel();
      case 'review':return review();
      case 'prepare':{
        const r=await api(path+'/prepare','POST',{revision:m.revision,profileRevision:box.profile.revision,confirm:true,confirmTiff:!!named('confirmTiff')?.checked});
        adopt(r.message);notice('Paket vorbereitet. Es wurde nichts versendet.');break;
      }
      case 'discard':{
        if(!confirm('Diesen Entwurf mit allen zugehörigen Anlagen verwerfen?'))return;
        await api('/drafts/'+m.id,'DELETE',{revision:m.revision});
        box.messages=box.messages.filter(x=>x.id!==m.id);list();notice('Entwurf verworfen.');break;
      }
      case 'report':
      case 'preflight':{
        const r=await api(path+'/report','POST',{revision:m.revision});
        showReport(r);
        if(key==='report')return;
        const missing=!r.fromSafeId&&!r.toSafeId?'Beide SAFE-IDs fehlen.':
          !r.fromSafeId?'Die eigene SAFE-ID fehlt.':!r.toSafeId?'Die SAFE-ID des Empfängers fehlt.':
          'Beide SAFE-IDs sind eingetragen. Kein Verzeichnisabgleich.';
        const pdfs=r.documents.filter(f=>f.extension.toLowerCase()==='pdf').length;
        notice(`XJustiz ${r.version} und ${pdfs} ${pdfs===1?'PDF':'PDFs'} (${size(r.bytes)}) lokal abgeglichen. ${missing} Kein Versand.`);
        break;
      }
      case 'package':return download(path+'/package','XJustiz-'+m.messageId+'.zip');
      case 'report-file':{
        const blob=await api(path+'/report','POST',{revision:m.revision,download:true},true);
        saveBlob(blob,'eBO-Pruefbericht-'+m.id+'.html');break;
      }
      case 'download':return download(path+'/files/'+value,m.files.find(f=>f.id===value).name);
      case 'assign':
      case 'unread':{
        const patch=key==='assign'?{caseId:val('assign')}:{unread:!m.unread};
        adopt((await api(path,'PATCH',{revision:m.revision,...patch})).message);
        if(key==='assign')notice('Zuordnung gespeichert. Die Anlagen bleiben im persönlichen Postfach.');
        break;
      }
      case 'file':{
        const warning=m.confidentialReason?'Als vertraulich gekennzeichnet. Bitte den berechtigten Personenkreis prüfen. ':'';
        if(!confirm(warning+'PDF für die berechtigten Personen in der Fallakte „'+label(m.caseId)+'“ unter „00 - Eingang / eBO“ ablegen?'))return;
        const r=await api(path+'/files/'+value+'/file','POST',{revision:m.revision,confirm:true});
        notice(r.reused?'Dieses Dokument liegt bereits in der Akte.':'PDF in der Fallakte abgelegt.');break;
      }
    }
  }
  dialog.onclick=e=>{
    const button=e.target.closest('button[data-do]');
    if(!button)return;
    const {do:key,value}=button.dataset;
    if(key==='drop-extra'){button.closest('[data-extra]').remove();dirty=true;return;}
    if(key==='close')return close();
    perform(()=>act(key,value));
  };
  dialog.oninput=e=>{
    const t=e.target;
    if(t.hasAttribute('data-search')){query=t.value;rows();return;}
    if(t.name && !['document','assign'].includes(t.name))dirty=true;
    if(t.name==='to'){identifyCourt();named('toSafeId').value='';}
  };
  dialog.onchange=e=>{
    const t=e.target;
    if(t.name==='messageType'){
      if(pending.length&&t.value==='0005006'){t.value='0005005';notice('Entferne für eine Basisnachricht zuerst alle Anlagen.',true);}
      el('.eb-attachments').hidden=t.value==='0005006';return;
    }
    if(t.name?.startsWith('class-')){pending[Number(t.name.slice(6))].category=t.value;dirty=true;return;}
    if(t.hasAttribute('data-filter')){onlyCase=t.value==='case';rows();return;}
    if(t.name==='caseId') {
      if(pending.length) {
        if(!confirm('Beim Fallwechsel werden die ausgewählten Anlagen aus diesem Entwurf entfernt. Fortfahren?')) {
          t.value=selectedCase;return;
        }
        pending=[];drawFiles();
      }
      selectedCase=t.value;toggleDocs();return;
    }
    if(!t.dataset.upload||!t.files?.length)return;
    const files=[...t.files];t.value='';
    perform(async()=>{
      if(t.dataset.upload==='pdf')return add(files);
      if(t.dataset.upload==='incoming')return importFiles(files);
      if(files[0].size>5*1024*1024)throw Error('Bitte einen Beleg bis 5 MiB auswählen.');
      const {message}=await api('/messages/'+current.id+'/receipts','POST',{revision:current.revision,files:[await asPayload(files[0])]});
      adopt(message);notice('Beleg hinzugefügt. Der Versandstatus bleibt ungeprüft.');
    });
  };
  /* EBO_MODULES */
  dialog.showModal();
  perform(async()=>{
    await load();
    if(seed?.raw) {
      if(typeof seed.raw!=='string' || !/^\/api\/mailbox\/accounts\/[a-zA-Z0-9_-]+\/raw\?folder=[^&]+&uid=[^&]+$/.test(seed.raw))throw Error('Ungültiger Mailverweis.');
      if(!confirm('E-Mail im Original mit allen Anlagen als ungeprüften eBO-Eingang importieren?'))return;
      const blob=await request(seed.raw,'GET',null,true);
      return importFiles([new File([blob],'Nachricht.eml',{type:'message/rfc822'})]);
    }
    if(!seed)return;
    if(!box.canPrepare)throw Error('Für Entwürfe fehlt das Versandrecht.');
    const caseId=seed.office?'':activeCase;
    if(caseId && (!cases.some(c=>c.id===caseId) || String(window.__activeServerCaseId||'')!==caseId))throw Error('Die ursprüngliche Fallakte ist nicht verfügbar.');
    if(seed.exportRef?.caseId && seed.exportRef.caseId!==caseId)throw Error('Die Ausgabe gehört zu einer anderen Akte. Bitte die ursprüngliche Akte öffnen.');
    compose({to:seed.recipient||'',subject:seed.subject||seed.documentTitle||seed.docTitle||'',caseId,prefill:true});
    const ref=seed.exportRef;
    if(ref?.fileId && !seed.exportRefGrund && caseId)await attachDocument(ref.fileId,ref);
    else notice('Bitte das zur Ausgabe gehörende PDF hinzufügen. Es wurde keine Datei automatisch übernommen.');
  });
};
})();
