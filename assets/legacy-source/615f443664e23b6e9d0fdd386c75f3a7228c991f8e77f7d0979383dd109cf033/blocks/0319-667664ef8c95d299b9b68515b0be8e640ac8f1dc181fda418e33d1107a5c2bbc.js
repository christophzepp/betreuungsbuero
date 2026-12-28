
(function(){
'use strict';
/* Datenadministration (Nutzerwunsch): das bisherige Falladministration-Menue ist zu einem
   vollstaendigen Daten-Import/Export-Zentrum ausgebaut. Dieser Block liefert die vom Sidebar-Modal
   (online-case-sync-script-v1, caseAdminModalHTML) UND vom Admin-Panel-Tab (admin-panel-script-v1,
   renderDataAdminTab) GEMEINSAM genutzten Nicht-Fall-Sektionen samt Handlern - insbesondere den
   bisher im Online-Modus fehlenden IMPORT der Betreuungsorganisations-Mappe (die Startseiten-
   Importkarte ist online ausgeblendet, siehe renderServerCasesPanel). Die eigentliche Arbeit
   erledigen die bestehenden, beide Modi bedienenden Funktionen: __bueroorgImportWorkbook/-Ods/
   -CsvFiles + __bueroorgBuildAll/__bueroorgExport (Engine oben), importCredentialsJSON/
   downloadCredentialsJSON (credentials-buero-sync-script-v1) und importCalendarTodoJSON/
   downloadCalendarTodoJSON (calendar-todo-json-sync-script-v1, nur Lokal-Modus). */

const daToast=m=>{try{if(typeof toast==='function'){toast(m);return}}catch(_e){}try{window.toast&&window.toast(m)}catch(_e){}};
function daStamp(){const d=new Date();return `${String(d.getFullYear()).slice(2)}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`}
function daDownload(bytes,filename,mime){
  const url=URL.createObjectURL(new Blob([bytes],{type:mime||'application/octet-stream'}));
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
// Datei-Auswahl ohne statische <input>-Elemente: ein Wegwerf-Input je Aufruf. Das 'cancel'-Event
// (moderne Browser) raeumt beim Abbrechen auf; bleibt es aus, haengt nur ein unsichtbares,
// wirkungsloses Input im DOM - unkritisch.
function daPickFiles(accept,multiple){
  return new Promise(resolve=>{
    const input=document.createElement('input');
    input.type='file';input.accept=accept||'';input.multiple=!!multiple;
    input.style.display='none';document.body.appendChild(input);
    input.addEventListener('change',()=>{const files=[...input.files];input.remove();resolve(files)});
    input.addEventListener('cancel',()=>{input.remove();resolve([])});
    input.click();
  });
}
// Busy-Zustand am ausloesenden Button + zentrales Fehler-Toast; die aufgerufenen Funktionen
// melden Erfolge selbst (eigene Toasts/Import-Reports).
async function daRun(btn,busyLabel,fn){
  const old=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent=busyLabel}
  try{await fn()}
  catch(e){console.error(e);daToast('Aktion fehlgeschlagen: '+(e.message||e))}
  finally{if(btn){btn.disabled=false;btn.textContent=old}}
}

/* Bestands-Indikatoren (Nutzerwunsch): je Sektion ein Chip „✓ vorhanden" / „keine Daten".
   Zugangsdaten + Kalender/Aufgaben sind SYNCHRON pruefbar (Payload-Funktionen), die
   Büroorganisations-Mappe braucht Server-Fetches -> asynchron mit Kurzcache + In-Flight-Dedup
   (der progressive Fall-Nachlader rendert die Sektionen mehrfach; ohne Cache wuerde boCollectData
   jedes Mal erneut ~18 Requests ausloesen). Aktualisierung laeuft ueber ein setTimeout, das
   daSectionsHTML() beim Rendern plant - so muss KEINE der (mehreren) Aufrufstellen etwas tun. */
let daBueroState={ts:0,promise:null,value:null};
function daInvalidateBuero(){daBueroState={ts:0,promise:null,value:null}}
function daBueroPresentFromData(d){
  if(!d)return null;
  const ne=a=>Array.isArray(a)&&a.length>0;
  const p=d.officeProfile||{};
  const profileFilled=!!(p.companyName||p.lastName||p.firstName||p.email||p.street||p.city);
  return profileFilled||ne(d.financeEntries)||ne(d.invoiceEntries)||ne(d.vehicles)||ne(d.trips)
    ||ne(d.inboxDocs)||ne(d.events)||ne(d.todos)||ne(d.buActive)
    ||ne(d.officeBankAccounts)||ne(d.officeEmployees)||ne(d.transactions)||ne(d.receipts);
}
function daBueroPresent(){
  const now=Date.now();
  if(daBueroState.value!==null&&(now-daBueroState.ts)<3000)return Promise.resolve(daBueroState.value);
  if(daBueroState.promise)return daBueroState.promise;
  daBueroState.promise=(async()=>{
    let v=null;
    try{v=daBueroPresentFromData(await window.__bueroorgCollectData())}catch(_e){v=null}
    daBueroState={ts:Date.now(),promise:null,value:v};
    return v;
  })();
  return daBueroState.promise;
}
function daCredPresent(){try{return !!window.__credentialsJsonPayload()}catch(_e){return false}}
// Kalender/Aufgaben-Bestand mode-aware (online serverseitig) - daher asynchron.
async function daCalTodoPresent(){
  try{const p=window.__calendarTodoPayloadAny?await window.__calendarTodoPayloadAny():(window.__calendarTodoJsonPayload&&window.__calendarTodoJsonPayload());
    return !!(p&&((p.events&&p.events.length)||(p.todos&&p.todos.length)))}catch(_e){return false}
}
// Büro-Adressbuch-Bestand (büroeigene Kontakte) - mode-aware (online serverseitig), daher asynchron.
async function daAdrPresent(){try{const c=await window.__baBueroContacts();return Array.isArray(c)&&c.length>0}catch(_e){return false}}
const DA_IND={
  ok:{cls:'ok',txt:'✓ vorhanden',ttl:'Es sind Daten hinterlegt, die exportiert/gesichert werden können.'},
  empty:{cls:'miss',txt:'keine Daten',ttl:'Aktuell sind keine Daten hinterlegt.'},
  unknown:{cls:'unknown',txt:'Prüfe …',ttl:'Bestand wird ermittelt …'}
};
function daIndChipHTML(type){
  let state='unknown';
  if(type==='cred')state=daCredPresent()?'ok':'empty';
  else if(type==='buero'){if(daBueroState.value===true)state='ok';else if(daBueroState.value===false)state='empty';}
  // caltodo: asynchron (mode-aware), bleibt zunaechst 'unknown' - daRefreshIndicators loest auf.
  const m=DA_IND[state];
  return `<span class="da-chip ${m.cls}" data-da-ind="${type}" title="${m.ttl}">${m.txt}</span>`;
}
function daSetInd(el,state){
  if(!el)return;const m=DA_IND[state]||DA_IND.unknown;
  el.className='da-chip '+m.cls;el.textContent=m.txt;el.title=m.ttl;
}
function daRefreshIndicators(){
  document.querySelectorAll('[data-da-ind="cred"]').forEach(el=>daSetInd(el,daCredPresent()?'ok':'empty'));
  if(document.querySelector('[data-da-ind="caltodo"]')){
    daCalTodoPresent().then(present=>{document.querySelectorAll('[data-da-ind="caltodo"]').forEach(el=>daSetInd(el,present?'ok':'empty'))});
  }
  if(document.querySelector('[data-da-ind="buero"]')){
    daBueroPresent().then(v=>{document.querySelectorAll('[data-da-ind="buero"]').forEach(el=>daSetInd(el,v===null?'unknown':(v?'ok':'empty')))});
  }
  if(document.querySelector('[data-da-ind="adr"]')){
    daAdrPresent().then(present=>{document.querySelectorAll('[data-da-ind="adr"]').forEach(el=>daSetInd(el,present?'ok':'empty'))});
  }
}
window.__dataAdminRefreshIndicators=daRefreshIndicators;

// Minimaler „Zeilen → echtes .xlsx"-Schreiber (die App baut Excel sonst nur aus Vorlagen). Alle
// Zellen als inline-Strings (t="inlineStr") – für ein Adressbuch ausreichend; keine SharedStrings.
// Paketiert als STORE-ZIP (phase4ZipStore), das Excel/LibreOffice problemlos öffnen.
function daColRef(c){let s='';c++;while(c>0){const m=(c-1)%26;s=String.fromCharCode(65+m)+s;c=Math.floor((c-1)/26);}return s;}
function daXmlEsc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function daSimpleXlsx(sheetName,rows){
  const enc=new TextEncoder();
  const sheetData=(rows||[]).map((row,ri)=>{
    const cells=(row||[]).map((val,ci)=>`<c r="${daColRef(ci)}${ri+1}" t="inlineStr"><is><t xml:space="preserve">${daXmlEsc(val)}</t></is></c>`).join('');
    return `<row r="${ri+1}">${cells}</row>`;
  }).join('');
  const sheetXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetData}</sheetData></worksheet>`;
  const wbXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${daXmlEsc(String(sheetName||'Tabelle').slice(0,31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
  const rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>';
  return window.phase4ZipStore([
    {name:'[Content_Types].xml',data:enc.encode(ct)},
    {name:'_rels/.rels',data:enc.encode(rels)},
    {name:'xl/workbook.xml',data:enc.encode(wbXml)},
    {name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},
    {name:'xl/worksheets/sheet1.xml',data:enc.encode(sheetXml)}
  ]);
}
// Büro-Adressbuch: kanonische Felder + deutsche Spaltenköpfe für Excel/CSV.
/* Die letzten Spalten (ab Hausbuchstabe) kamen mit dem einheitlichen Büro-Editor (2026-07-17) hinzu –
   sonst verlöre der Excel/CSV-Export/Re-Import dieses Blattes genau diese Felder (Postfach, Aktenzeichen,
   IBAN … stehen zwar in BA_EXPORT_FIELDS, wurden aber im DA-Spaltensatz nie mitgezogen). Kopfzeilen wie
   im Fall-Adressverzeichnis. Die Vorwahl-/Nummer-Splits bleiben BEWUSST draußen: sie sind aus den
   zusammengesetzten Spalten „Telefon/Mobil/Fax" ableitbar und würden sonst denselben Kopf doppelt tragen
   (Import matcht per Kopfzeile → Mehrdeutigkeit). Anhängen statt Einfügen hält bestehende Blätter stabil;
   der Import matcht ohnehin per Kopfzeile, nicht per Position. */
const DA_ADR_COLS=[['salutation','Anrede'],['title','Titel'],['firstName','Vorname'],['lastName','Nachname'],['institution','Institution'],['role','Rolle'],['street','Straße'],['house','Hausnr.'],['postal','PLZ'],['city','Ort'],['phone','Telefon'],['mobile','Mobil'],['email','E-Mail'],['fax','Fax'],['status','Status'],['houseLetter','Hausbuchstabe'],['postbox','Postfach'],['fileNumber','Aktenzeichen'],['processNumber','Vorgangsnummer'],['iban','Bankverbindung (IBAN)'],['bic','Bankverbindung (BIC)'],['bankName','Bankname']];
function daAdrRows(contacts){
  const head=DA_ADR_COLS.map(c=>c[1]);
  const body=(contacts||[]).map(c=>DA_ADR_COLS.map(col=>String(c[col[0]]==null?'':c[col[0]])));
  return [head,...body];
}
// Excel-/ODS-/CSV-Datei mit büroeigenen Kontakten einlesen (Kopfzeile per XLSX.header erkannt).
async function daParseAdrFile(file){
  let rows=[];
  if(/\.csv$/i.test(file.name)){
    const text=await file.text();
    rows=text.split(/\r?\n/).map(line=>line.split(/[;,\t]/).map(s=>s.replace(/^"|"$/g,'').trim()));
  }else{
    const book=await XLSX.workbook(file);
    if(!book.sheets||!book.sheets.length)throw new Error('Keine Tabellenblätter gefunden.');
    rows=await XLSX.sheet(book,book.sheets[0])||[];
  }
  const h=XLSX.header(rows,['Nachname','Institution']);
  if(!h)throw new Error('Adressbuch-Spalten (Nachname/Institution) wurden nicht erkannt.');
  const idx=label=>h.norm.indexOf(norm(label));
  const out=[];
  for(let r=h.r+1;r<rows.length;r++){
    const row=rows[r]||[];const rec={};
    DA_ADR_COLS.forEach(col=>{const i=idx(col[1]);rec[col[0]]=i>=0?String(row[i]==null?'':row[i]).trim():'';});
    if(rec.institution||rec.lastName||rec.firstName||rec.email)out.push(rec);
  }
  return out;
}

function daCanRestoreSecurity(){
  const caps=typeof window.__runtimeCapabilities==='function'
    ?window.__runtimeCapabilities()
    :{canRestoreSecurity:window.__appMode==='online'};
  return !!(caps&&caps.canRestoreSecurity&&window.__currentUser&&window.__currentUser.isAdmin);
}

function daSecretDialog(title,text,label){
  return new Promise(resolve=>{
    const backdrop=document.createElement('div');
    backdrop.className='da-secret-backdrop';
    backdrop.innerHTML='<div class="da-secret-dialog" role="dialog" aria-modal="true">'
      +'<h3 data-da-secret-title></h3><p data-da-secret-text></p>'
      +'<form><label data-da-secret-label></label>'
      +'<input type="password" autocomplete="off" spellcheck="false" aria-label="Wiederherstellungsschlüssel" required>'
      +'<div class="da-secret-actions"><button type="button" class="btn light" data-da-secret-cancel>Abbrechen</button>'
      +'<button type="submit" class="btn">Weiter</button></div></form></div>';
    backdrop.querySelector('[data-da-secret-title]').textContent=title;
    backdrop.querySelector('[data-da-secret-text]').textContent=text;
    backdrop.querySelector('[data-da-secret-label]').textContent=label||'Wiederherstellungsschlüssel';
    const input=backdrop.querySelector('input');
    let done=false;
    const finish=value=>{
      if(done)return;done=true;
      input.value='';
      document.removeEventListener('keydown',onKey);
      backdrop.remove();
      resolve(value);
    };
    const onKey=event=>{if(event.key==='Escape'){event.preventDefault();finish('')}};
    backdrop.querySelector('form').addEventListener('submit',event=>{event.preventDefault();finish(input.value)});
    backdrop.querySelector('[data-da-secret-cancel]').addEventListener('click',()=>finish(''));
    backdrop.addEventListener('click',event=>{if(event.target===backdrop)finish('')});
    document.addEventListener('keydown',onKey);
    document.body.appendChild(backdrop);
    setTimeout(()=>input.focus(),0);
  });
}

function daTokenDispositionDialog(){
  return new Promise(resolve=>{
    const backdrop=document.createElement('div');
    backdrop.className='da-secret-backdrop';
    backdrop.innerHTML='<div class="da-secret-dialog" role="dialog" aria-modal="true" aria-labelledby="da-token-title">'
      +'<h3 id="da-token-title">Tokens aus dem Sicherheitsabbild</h3>'
      +'<p>Bitte ausdrücklich festlegen, wie API-, MCP- und WebDAV-Tokens behandelt werden. Alte Tokens können nach der Wiederherstellung wieder Zugriffe ermöglichen.</p>'
      +'<form>'
      +'<label style="font-weight:500;line-height:1.4;margin:8px 0"><input type="radio" name="da-token-disposition" value="discard" required style="width:auto;margin-right:7px"> Tokens verwerfen (sicherer Standard)</label>'
      +'<label style="font-weight:500;line-height:1.4;margin:8px 0"><input type="radio" name="da-token-disposition" value="restore" required style="width:auto;margin-right:7px"> Tokens bewusst wiederherstellen und reaktivieren</label>'
      +'<div class="da-secret-actions"><button type="button" class="btn light" data-da-token-cancel>Abbrechen</button>'
      +'<button type="submit" class="btn">Auswahl übernehmen</button></div></form></div>';
    let done=false;
    const finish=value=>{
      if(done)return;done=true;
      document.removeEventListener('keydown',onKey);
      backdrop.remove();
      resolve(value);
    };
    const onKey=event=>{if(event.key==='Escape'){event.preventDefault();finish('')}};
    backdrop.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();
      const selected=backdrop.querySelector('input[name="da-token-disposition"]:checked');
      if(selected)finish(selected.value);
    });
    backdrop.querySelector('[data-da-token-cancel]').addEventListener('click',()=>finish(''));
    backdrop.addEventListener('click',event=>{if(event.target===backdrop)finish('')});
    document.addEventListener('keydown',onKey);
    document.body.appendChild(backdrop);
    setTimeout(()=>{
      const first=backdrop.querySelector('input[name="da-token-disposition"]');
      if(first)first.focus();
    },0);
  });
}
let daRecoveryState=null;
function daRecoverySnapshotOk(state){
  const snapshots=state&&state.snapshots||{};
  const values=Object.values(snapshots);
  return values.length===2&&values.every(item=>item&&item.present&&item.matchesActiveKey&&item.verified===true&&item.status==='ok');
}
function daRecoveryReady(state){
  return !!(state&&state.configured&&state.strong===true&&state.requiresRotation!==true&&state.snapshotsVerified===true&&daRecoverySnapshotOk(state)&&!state.error);
}
function daRecoverySourceLabel(source){
  if(source==='admin-panel')return 'im Admin-Panel verwaltet';
  if(source==='environment')return 'aus der Server-Umgebung übernommen';
  return 'nicht eingerichtet';
}
function daRecoveryRender(state){
  daRecoveryState=state||null;
  document.querySelectorAll('[data-da-recovery-status]').forEach(el=>{
    el.textContent='';
    const summary=document.createElement('div');
    if(!state)summary.textContent='Status konnte nicht geladen werden.';
    else if(state.error)summary.textContent='Schlüsselfehler: '+state.error;
    else if(!state.configured)summary.textContent='Noch kein Schlüssel eingerichtet. Automatische Sicherheitsabbilder können noch nicht erzeugt werden.';
    else{
      const changed=state.updatedAt?' · geändert '+new Date(state.updatedAt).toLocaleString('de-DE'):'';
      const key=state.strong===true&&state.requiresRotation!==true
        ?' · Schlüssel-ID '+(state.keyId||'—')
        :' · Legacy-Schlüssel: Rotation erforderlich';
      const snap=daRecoverySnapshotOk(state)
        ?' · beide verschlüsselten Abbilder kryptografisch geprüft'
        :' · mindestens ein Sicherungsabbild ist nicht verwendbar';
      summary.textContent=daRecoverySourceLabel(state.source)+key+changed+snap;
    }
    el.appendChild(summary);
    if(state&&state.configured){
      const snapshots=state.snapshots||{};
      const list=document.createElement('ul');
      list.style.cssText='margin:6px 0 0 18px;padding:0;line-height:1.4';
      [
        ['security-encrypted','Sicherheit.json.enc'],
        ['credentials-encrypted','Zugangsdaten.json.enc']
      ].forEach(spec=>{
        const item=snapshots[spec[0]]||{};
        const row=document.createElement('li');
        if(item.verified===true&&item.status==='ok'){
          row.textContent=spec[1]+': geprüft'
            +(item.schema?' · Schema '+item.schema:'')
            +(item.generationId?' · Generation '+item.generationId:'')
            +(item.sourceRevision?' · Revision '+item.sourceRevision:'');
          row.style.color='#2f7d4a';
        }else{
          const status=item.present===false?'fehlt':(item.status||'nicht verifiziert');
          row.textContent=spec[1]+': '+status+(item.error?' · '+item.error:'');
          row.style.color='#a63a3a';
        }
        list.appendChild(row);
      });
      el.appendChild(list);
    }
  });
  document.querySelectorAll('[data-da-recovery-chip]').forEach(el=>{
    const ok=daRecoveryReady(state);
    const rotation=!!(state&&state.configured&&(state.strong!==true||state.requiresRotation===true));
    el.className='da-chip '+(ok?'ok':'miss');
    el.textContent=state&&state.error?'Fehler':(ok?'✓ einsatzbereit':(rotation?'Rotation erforderlich':(state&&state.configured?'Abbilder prüfen':'nicht eingerichtet')));
  });
}
async function daRecoveryKeyRefresh(){
  if(!daCanRestoreSecurity())return;
  try{
    const response=await fetch('/api/admin/recovery-key/status',{credentials:'same-origin',cache:'no-store'});
    const state=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(state.error||'Status nicht verfügbar.');
    daRecoveryRender(state);
  }catch(error){
    daRecoveryRender({configured:false,error:error.message||String(error)});
  }
}
function daRecoveryFields(btn){
  const root=btn&&btn.closest('[data-da-recovery-panel]');
  return {
    root,
    key:root&&root.querySelector('[data-da-recovery-key]'),
    repeat:root&&root.querySelector('[data-da-recovery-repeat]'),
    password:root&&root.querySelector('[data-da-recovery-admin-password]'),
    acknowledged:root&&root.querySelector('[data-da-recovery-ack]')
  };
}
function daRecoveryClear(fields){
  for(const input of [fields.key,fields.repeat,fields.password])if(input)input.value='';
}
async function daVerifyRecoveryKey(btn){
  const fields=daRecoveryFields(btn);
  let recoveryKey=fields.key&&fields.key.value||'';
  let adminPassword=fields.password&&fields.password.value||'';
  try{
    if(!recoveryKey||!adminPassword)throw new Error('Wiederherstellungsschlüssel und aktuelles Admin-Kennwort eingeben.');
    const response=await fetch('/api/admin/recovery-key/verify',{
      method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({recoveryKey,adminPassword})
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Schlüsselprüfung fehlgeschlagen.');
    daToast(result.matches?'Der externe Schlüssel stimmt mit dem aktiven Schlüssel überein.':'Der eingegebene Schlüssel stimmt NICHT mit dem aktiven Schlüssel überein.');
  }finally{recoveryKey='';adminPassword='';daRecoveryClear(fields)}
}
async function daSaveRecoveryKey(btn,mode){
  const fields=daRecoveryFields(btn);
  let adminPassword=fields.password&&fields.password.value||'';
  const acknowledged=!!(fields.acknowledged&&fields.acknowledged.checked);
  let recoveryKey=fields.key&&fields.key.value||'';
  try{
    if(!adminPassword)throw new Error('Das aktuelle Admin-Kennwort fehlt.');
    if(!acknowledged)throw new Error('Bitte die externe Verwahrung des Schlüssels bestätigen.');
    if(mode==='import'){
      if(recoveryKey.length<24)throw new Error('Der neue Schlüssel muss mindestens 24 Zeichen lang sein.');
      if(recoveryKey!==(fields.repeat&&fields.repeat.value||''))throw new Error('Die beiden Schlüsseleingaben stimmen nicht überein.');
    }
    const action=daRecoveryState&&daRecoveryState.configured?'wechseln':'einrichten';
    if(!confirm('Wiederherstellungsschlüssel '+action+'?\n\nNeue Sicherheitsabbilder werden sofort mit dem neuen Schlüssel erzeugt. Alte externe Sicherungen benötigen weiterhin ihren bisherigen Schlüssel. Der Schlüssel wird weder angezeigt noch in die Gesamtsicherung aufgenommen.'))return;
    const response=await fetch('/api/admin/recovery-key/rotate',{
      method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        mode,
        recoveryKey:mode==='import'?recoveryKey:undefined,
        adminPassword,
        confirm:true,
        externalCopyAcknowledged:true
      })
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Schlüssel konnte nicht gespeichert werden.');
    if(mode==='generate'){
      recoveryKey=String(result.recoveryKey||'');
      if(!recoveryKey)throw new Error('Der Server hat keine einmalige Schlüsselkopie geliefert.');
      const keyId=result.status&&result.status.keyId||'';
      const note='Betreuungsbüro – Wiederherstellungsschlüssel\n\n'
        +'Schlüssel: '+recoveryKey+'\n'
        +'Schlüssel-ID: '+keyId+'\n'
        +'Erzeugt: '+new Date().toLocaleString('de-DE')+'\n\n'
        +'Diese Datei getrennt vom Server und von den Gesamtsicherungen verwahren. '
        +'Ohne diesen Schlüssel können Sicherheit.json.enc und Zugangsdaten.json.enc nach einem Serververlust nicht geöffnet werden.\n';
      daDownload(new TextEncoder().encode(note),daStamp()+' Wiederherstellungsschlüssel.txt','text/plain');
      result.recoveryKey='';
    }
    daToast(result.snapshotsUpdated
      ?'Wiederherstellungsschlüssel gespeichert; beide Sicherheitsabbilder wurden erneuert.'
      :'Schlüssel gespeichert, aber mindestens ein Sicherheitsabbild konnte noch nicht erneuert werden. Status bitte prüfen.');
    await daRecoveryKeyRefresh();
  }finally{
    recoveryKey='';
    adminPassword='';
    daRecoveryClear(fields);
  }
}

function daRestoreSummaryText(result){
  const totals=result&&(result.summary||result.restoreSummary||(result.restoreReport&&result.restoreReport.totals))||{};
  const fallback=result&&result.restored?Object.values(result.restored).reduce((sum,value)=>sum+(Number(value)||0),0):0;
  const expected=Number(totals.expected);
  const restored=Number.isFinite(Number(totals.restored))?Number(totals.restored):fallback;
  const skipped=Number(totals.skipped)||0;
  const rejected=Number(totals.rejected)||0;
  return (Number.isFinite(expected)?(restored+' von '+expected+' erwarteten Datensätzen übernommen'):(restored+' Datensätze übernommen'))
    +(skipped?', '+skipped+' bewusst übersprungen':'')
    +(rejected?', '+rejected+' abgelehnt':'');
}
function daRestoreErrorText(result,fallback){
  const text=result&&result.error||fallback;
  const totals=result&&(result.summary||(result.restoreReport&&result.restoreReport.totals));
  return text+(totals?' ('+daRestoreSummaryText(result)+'; gesamte Transaktion zurückgerollt)':'');
}

async function daRestoreEncrypted(file,expectedSchema){
  if(!daCanRestoreSecurity())throw new Error('Verschlüsselte Sicherheitswiederherstellung ist nur online für Administratoren verfügbar.');
  let envelope=null;try{envelope=JSON.parse(await file.text());}catch(_e){throw new Error('Datei ist kein gültiger verschlüsselter JSON-Umschlag.');}
  if(!envelope||!envelope.schema||!envelope.ciphertext)throw new Error('Verschlüsselter Sicherungsumschlag nicht erkannt.');
  if(expectedSchema&&String(envelope.schema)!==String(expectedSchema)){
    throw new Error('Falsches Sicherungsartefakt: erwartet wird '+expectedSchema+', die Datei enthält '+String(envelope.schema||'kein Schema')+'.');
  }
  let tokenDisposition='';
  if(String(envelope.schema)==='security/3'){
    tokenDisposition=await daTokenDispositionDialog();
    if(!tokenDisposition)throw new Error('Wiederherstellung vor der Token-Auswahl abgebrochen.');
  }
  let recoveryKey=await daSecretDialog(
    'Verschlüsselte Sicherung öffnen',
    'Bitte den extern verwahrten Wiederherstellungsschlüssel eingeben. Er wird nur für diesen Vorgang im Arbeitsspeicher gehalten.',
    'Wiederherstellungsschlüssel'
  );
  if(!recoveryKey)throw new Error('Wiederherstellung abgebrochen.');
  try{
    let r=await fetch('/api/admin/restore-encrypted/preview',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({envelope:envelope,recoveryKey:recoveryKey,tokenDisposition:tokenDisposition||undefined})});
    let preview=await r.json().catch(()=>({}));if(!r.ok)throw new Error(preview.error||'Vorschau fehlgeschlagen.');
    const tables=preview.restoreReport&&preview.restoreReport.tables||{};
    const details=Object.keys(tables).map(k=>{
      const row=tables[k]||{};
      return k+': erwartet '+(Number(row.expected)||0)+', übernehmbar '+(Number(row.wouldRestore)||0)
        +', übersprungen '+(Number(row.skipped)||0)+', abgelehnt '+(Number(row.rejected)||0);
    }).join('\n');
    const legacy=preview.requiresOriginalEncryptionKey
      ?'\n\nACHTUNG: Dieses Altformat enthält intern noch mit dem damaligen ENCRYPTION_KEY geschützte Werte. Auf einem neu aufgesetzten Server können einzelne Zugangsdaten deshalb unbrauchbar bleiben.'
      :'\n\nPortables Sicherungsformat: interne Zugangsdaten werden mit dem Schlüssel des neuen Servers neu verschlüsselt.';
    const tokenText=String(envelope.schema)==='security/3'
      ?'\n\nToken-Entscheidung: '+(tokenDisposition==='restore'
        ?'API-, MCP- und WebDAV-Tokens werden ausdrücklich wiederhergestellt und reaktiviert.'
        :'API-, MCP- und WebDAV-Tokens werden bewusst verworfen.')
      :'';
    if(!confirm('Vorschau der verschlüsselten Wiederherstellung\n\nSchema: '+preview.schema+'\nSchlüssel-ID: '+(envelope.keyId||'Legacy-Format')+'\n\n'+details+legacy+tokenText+'\n\nDiese Datensätze wirklich importieren?'))throw new Error('Wiederherstellung nach der Vorschau abgebrochen.');
    r=await fetch('/api/admin/restore-encrypted',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      envelope:envelope,
      recoveryKey:recoveryKey,
      previewToken:preview.previewToken,
      tokenDisposition:tokenDisposition||undefined,
      confirmTokens:tokenDisposition==='restore',
      confirm:true
    })});
    const result=await r.json().catch(()=>({}));if(!r.ok)throw new Error(daRestoreErrorText(result,'Wiederherstellung fehlgeschlagen.'));
    return result;
  }finally{recoveryKey=''}
}

const dataAdmin = {
  exportBueroXlsx(btn){return daRun(btn,'Erzeuge …',()=>window.__bueroorgExport())},
  exportBueroOds(btn){return daRun(btn,'Erzeuge …',async()=>{
    const {ods,warnings}=await window.__bueroorgBuildAll();
    daDownload(ods,`${daStamp()} Betreuungsorganisation.ods`,'application/vnd.oasis.opendocument.spreadsheet');
    daToast(warnings&&warnings.length?warnings[0]:'Büroorganisation als ODS exportiert.');
  })},
  exportBueroCsv(btn){return daRun(btn,'Erzeuge …',async()=>{
    const {csvs}=await window.__bueroorgBuildAll();
    const enc=new TextEncoder();
    const entries=(csvs||[]).map(c=>({name:`Betreuungsorganisation/${c.name}.csv`,data:enc.encode(c.text)}));
    if(!entries.length)throw new Error('Keine CSV-Blätter erzeugt.');
    daDownload(window.phase4ZipStore(entries),`${daStamp()} Betreuungsorganisation CSV.zip`,'application/zip');
    daToast(`CSV-Satz exportiert (${entries.length} Blätter als ZIP).`);
  })},
  async importBuero(btn){
    const files=await daPickFiles('.xlsx,.xlsm,.ods,.csv',true);
    if(!files.length)return;
    // Gleicher Format-Dispatch wie der Startseiten-Import (bueroFileStart): kompletter CSV-Satz
    // (mehrere Dateien) -> CSV-Import; einzelne .ods -> ODS-Import; sonst Arbeitsmappe pruefen.
    await daRun(btn,'Import läuft …',async()=>{
      const csvs=files.filter(f=>/\.csv$/i.test(f.name));
      if(csvs.length){await window.__bueroorgImportCsvFiles(csvs);return}
      const f=files[0];
      if(/\.ods$/i.test(f.name)){await window.__bueroorgImportOds(new Uint8Array(await f.arrayBuffer()));return}
      const book=await XLSX.workbook(f);
      if(!await window.__classifyBueroverwaltungWorkbook(book)){daToast(`„${f.name}“ wurde nicht als Büroorganisations-Arbeitsmappe erkannt.`);return}
      await window.__importBueroverwaltungWorkbook(f,book);
    });
    daInvalidateBuero();daRefreshIndicators();
  },
  // Büroorganisation als RAW-JSON: der komplette Datensatz, aus dem die Excel/ODS/CSV gebaut werden
  // (Bürostammdaten, Finanzen, Rechnungen, Fahrtenbücher, Kalender, Aufgaben, Posteingang, Betreuungs-
  // übersicht u.a.). Faithful-Backup ohne Tabellen-Rundlauf; funktioniert lokal wie online.
  exportBueroJson(btn){return daRun(btn,'Erzeuge …',async()=>{
    // Sammlung + Anreicherung seit 25.08.2026 faktorisiert (daBueroDatenAngereichert, unten im
    // Block): dieselbe Funktion speist die Gesamtsicherungs-ZIP, damit beide JSONs denselben
    // Umfang tragen und kein Weg still hinter dem anderen zurückbleibt.
    const data=await daBueroDatenAngereichert();
    const payload={type:'bueroorganisation',version:1,exportedAt:new Date().toISOString(),data};
    daDownload(new TextEncoder().encode(JSON.stringify(payload,null,2)),`${daStamp()} Betreuungsorganisation.json`,'application/json');
    daToast('Büroorganisation als JSON exportiert.');
  })},
  // JSON-Import: aus dem gesicherten Datensatz die Arbeitsmappe im Speicher neu bauen und über den
  // BEWÄHRTEN Excel-Importpfad zurückschreiben (lokal + online identisch zum Excel-Import).
  async importBueroJson(btn){
    if(!daCanImportBuero()){daToast('Der Import erfordert die Berechtigung „Fallverwaltung“.');return;}
    const files=await daPickFiles('.json,application/json',false);
    if(!files.length)return;
    await daRun(btn,'Import läuft …',async()=>dataAdmin.importBueroJsonText(await files[0].text()));
    daInvalidateBuero();daRefreshIndicators();
  },
  /* Kern des Buero-JSON-Imports, faktorisiert (Sicherungs-Audit 30.08.2026): der GESAMTIMPORT
     liest damit endlich die Betreuungsorganisation.json seiner eigenen ZIP ein - vorher
     erkannte er nur die Excel-Mappe, und Moduldaten (inkl. Personenregister), officeJson-
     Bestaende und Unterschriften fehlten beim dokumentierten Restore-Gegenstueck. */
  async importBueroJsonText(text){
      let parsed=null;try{parsed=JSON.parse(text);}catch(_e){throw new Error('Datei ist kein gültiges JSON.');}
      const data=(parsed&&parsed.type==='bueroorganisation'&&parsed.data)?parsed.data:parsed;
      if(!data||typeof data!=='object')throw new Error('Kein gültiges Büroorganisations-JSON.');
      if(typeof window.__bueroorgBuildAll!=='function'||typeof window.__bueroorgImportWorkbook!=='function')throw new Error('Import-Funktionen nicht verfügbar.');
      const {xlsx}=await window.__bueroorgBuildAll(data);
      const file=new File([xlsx],'Bueroorganisation.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      await window.__bueroorgImportWorkbook(file);
      /* Patch 0.7.5: Die Tabellenmappe kann das optionale Bild des Büroprofils nicht tragen.
         Im Lokalmodus deshalb zusätzlich das verlustfreie Profil aus der begleitenden JSON
         übernehmen. So kommen bei einer Neuinstallation alle Bürostammdaten und – nur wenn
         tatsächlich gepflegt – das Logo aus der Gesamtsicherung zurück. */
      if(window.__appMode!=='online'&&data.officeProfile&&typeof data.officeProfile==='object'){
        const L=window.bueroLocal=window.bueroLocal||{};
        L.officeProfile={...(L.officeProfile||{}),...data.officeProfile};
        if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
        try{if(window.__officeProfile?.refreshCache)await window.__officeProfile.refreshCache();}catch(_e){}
      }
      // Moduldaten zurueckspielen (2026-07-26). Eigene Serverroute, weil es reine Tabellenbestaende
      // sind - die Excel-Mappe kann sie nicht abbilden. Fehler hier duerfen den uebrigen Import
      // nicht abbrechen, deshalb gekapselt und nur als Hinweis gemeldet.
      if(window.__appMode==='online'&&data.moduleData&&typeof data.moduleData==='object'){
        try{
          const r=await fetch('/api/admin/restore-module-data',{method:'POST',credentials:'same-origin',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify(Object.assign({confirm:true},data.moduleData))});
          if(!r.ok){let m='';try{m=(await r.json()).error||'';}catch(_e){}throw new Error(m||('Status '+r.status));}
          const j=await r.json();
          const n=Object.values(j.restored||{}).reduce((s,v)=>s+(Number(v)||0),0);
          daToast('Moduldaten zurückgespielt: '+n+' Datensätze.');
        }catch(e){daToast('Moduldaten konnten nicht zurückgespielt werden: '+String(e&&e.message||e));}
      }
      // Unterschriften-Bilder wiederherstellen (Nutzerwunsch 2026-07-17): nur online (Server-Ablage),
      // Duplikatschutz über Name+Sichtbarkeit - vorhandene Unterschriften werden nie überschrieben.
      if(window.__appMode==='online'&&Array.isArray(data.signatureImages)&&data.signatureImages.length){
        try{
          const vorhandenResp=await fetch('/api/signatures?all=1',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).catch(()=>null)
            ||await fetch('/api/signatures',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).catch(()=>null);
          const key=s=>String(s.name||'').trim().toLowerCase()+'|'+String(s.visibility||'privat');
          const seen=new Set(((vorhandenResp&&vorhandenResp.signatures)||[]).map(key));
          let neu=0;
          for(const s of data.signatureImages){
            if(!s||!s.dataUrl||!String(s.name||'').trim()||seen.has(key(s)))continue;
            const body={name:s.name,dataUrl:s.dataUrl,visibility:s.visibility||'privat'};
            if(s.ownerUserId!=null)body.ownerUserId=s.ownerUserId; // wirkt nur als Admin (Route ignoriert es sonst)
            const r=await fetch('/api/signatures',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            if(r.ok){neu++;seen.add(key(s));}
          }
          if(neu)daToast(`${neu} Unterschrift(en) aus der Sicherung wiederhergestellt.`);
        }catch(_e){/* Unterschriften sind optional - Kernimport ist durch */}
      }
      // Unterschriften-Bilder LOKAL zurückspielen (Gegenstück zum Lokal-Export der sigImages,
      // Voll-Audit 25.08.2026): der Online-Dedupe-Weg darüber läuft nur mit Serverrouten -
      // lokal ist das Ziel der Signatur-Store im localStorage. Gleicher Duplikatschutz
      // (Name+Sichtbarkeit, normiert), vorhandene Unterschriften werden nie überschrieben.
      if(window.__appMode!=='online'&&Array.isArray(data.signatureImages)&&data.signatureImages.length){
        try{
          const SIG_LS='betreuungsbuero.signatures.v1';
          let vorhanden=[];try{const raw=localStorage.getItem(SIG_LS);const v=raw?JSON.parse(raw):[];vorhanden=Array.isArray(v)?v:[];}catch(_e){}
          // Sichtbarkeit VOR dem Schlüsselbau normieren - sonst träfen 'privat'/undefined aus
          // fremden Sicherungen nie den lokal immer gesetzten Wert 'private' und ein zweiter
          // Import derselben Datei erzeugte Dubletten.
          const sigKey=s=>String(s.name||'').trim().toLowerCase()+'|'+(s.visibility==='public'?'public':'private');
          const seen=new Set(vorhanden.map(sigKey));
          let neu=0;
          for(const s of data.signatureImages){
            if(!s||!s.dataUrl||!String(s.name||'').trim()||seen.has(sigKey(s)))continue;
            vorhanden.push({id:'s'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),name:String(s.name).trim().slice(0,80),dataUrl:s.dataUrl,visibility:s.visibility==='public'?'public':'private',isOwn:true,updatedAt:new Date().toISOString()});
            neu++;seen.add(sigKey(s));
          }
          if(neu){
            try{localStorage.setItem(SIG_LS,JSON.stringify(vorhanden));}catch(_e){}
            // Cache des laufenden Stores nachladen, damit Auswahl-Dropdowns sofort aktuell sind.
            try{if(window.__sigStore&&window.__sigStore.load)await window.__sigStore.load(true);}catch(_e){}
            daToast(`${neu} Unterschrift(en) aus der Sicherung wiederhergestellt.`);
          }
        }catch(_e){/* Unterschriften sind optional - Kernimport ist durch */}
      }
      // Fallunabhängige Büro-Dokumente (localStorage betreuungsbuero.bueroDocs.v1) zurückspielen:
      // aktuelle Stände je Dokument-Kennung, Archivfassungen und Versandhistorie je id - additiv
      // mit Kennungs-Dedupe (Muster der 25.08.-Merges), vorhandene Arbeit gewinnt IMMER. Der
      // Speicher ist in BEIDEN Modi browser-lokal, deshalb läuft der Merge modusunabhängig;
      // st wird mutiert statt ersetzt, damit fremde Felder (z.B. favByDoc) erhalten bleiben.
      if((data.bdocDocs&&typeof data.bdocDocs==='object')||Array.isArray(data.bdocArchives)||Array.isArray(data.bdocSends)){
        try{
          const BD_LS='betreuungsbuero.bueroDocs.v1';
          let st=null;try{st=JSON.parse(localStorage.getItem(BD_LS)||'null');}catch(_e){}
          if(!st||typeof st!=='object')st={};
          st.docs=(st.docs&&typeof st.docs==='object')?st.docs:{};
          st.archives=Array.isArray(st.archives)?st.archives:[];
          st.sends=Array.isArray(st.sends)?st.sends:[];
          let neuB=0;
          if(data.bdocDocs&&typeof data.bdocDocs==='object')
            for(const id of Object.keys(data.bdocDocs))if(!(id in st.docs)){st.docs[id]=data.bdocDocs[id];neuB++;}
          const bdA=new Set(st.archives.map(a=>String(a&&a.id)));
          for(const a of (Array.isArray(data.bdocArchives)?data.bdocArchives:[]))if(a&&a.id&&!bdA.has(String(a.id))){st.archives.push(a);bdA.add(String(a.id));neuB++;}
          const bdS=new Set(st.sends.map(s=>String(s&&s.id)));
          for(const s of (Array.isArray(data.bdocSends)?data.bdocSends:[]))if(s&&s.id&&!bdS.has(String(s.id))){st.sends.push(s);bdS.add(String(s.id));neuB++;}
          if(neuB){try{localStorage.setItem(BD_LS,JSON.stringify(st));}catch(_e){}daToast(`Büro-Dokumente: ${neuB} Datensatz/-sätze aus der Sicherung ergänzt.`);}
        }catch(_e){/* Büro-Dokumente sind optional - Kernimport ist durch */}
      }
      // Betreuungsübersicht-HISTORIE (Lokalmodus): der Excel-Rundlauf des Kernimports schreibt
      // nur den EINEN Meldezeitraum des Blattes - die vollständige Historie kommt aus diesem
      // eigenen Exportfeld. Fachlicher Schlüssel (caseId,periodStart); vorhandene Einträge
      // gewinnen (Muster der 25.08.-Merges). Online führt der Server die Historie selbst.
      if(window.__appMode!=='online'&&Array.isArray(data.buOverviewEntries)&&data.buOverviewEntries.length){
        try{
          const L=window.bueroLocal=window.bueroLocal||{};
          const alt=Array.isArray(L.buOverviewEntries)?L.buOverviewEntries:[];
          const daKeys=new Set(alt.map(o=>String(o&&o.caseId)+'|'+String(o&&o.periodStart)));
          const neuBu=data.buOverviewEntries.filter(o=>o&&!daKeys.has(String(o.caseId)+'|'+String(o.periodStart)));
          if(neuBu.length){
            L.buOverviewEntries=[...alt,...neuBu];
            if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
            daToast(`${neuBu.length} Betreuungsübersicht-Meldung(en) aus der Sicherung ergänzt.`);
          }
        }catch(_e){/* Historie ist optional - Kernimport ist durch */}
      }
      // E-Mail-Vorlagen (büroweit + eigene) aus der Sicherung ergänzen - nur online; Duplikatschutz
      // über Name+Betreff+Sichtbarkeit. Die 22 Standardvorlagen sind fest eingebaut (nicht im Backup).
      if(window.__appMode==='online'&&Array.isArray(data.mailTemplates)&&data.mailTemplates.length){
        try{
          const curT=await fetch('/api/mailbox/templates',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).catch(()=>null);
          const keyT=t=>String(t.name||'').trim().toLowerCase()+'|'+String(t.subject||'').trim().toLowerCase()+'|'+(t.visibility==='public'?'public':'private');
          const seenT=new Set(((curT&&curT.templates)||[]).map(keyT));
          let neuT=0;
          for(const t of data.mailTemplates){
            if(!t||!String(t.name||'').trim()||seenT.has(keyT(t)))continue;
            const r=await fetch('/api/mailbox/templates',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:t.name,subject:t.subject||'',body:t.body||'',visibility:t.visibility==='public'?'public':'private'})});
            if(r.ok){neuT++;seenT.add(keyT(t));}
          }
          if(neuT)daToast(`${neuT} E-Mail-Vorlage(n) aus der Sicherung wiederhergestellt.`);
        }catch(_e){/* Vorlagen sind optional */}
      }
      // Büro-Arbeitsstände (office_json) MERGEND wiederherstellen: vorhandene Einträge behalten,
      // fehlende (per id) aus der Sicherung ergänzen - eine alte Sicherung überschreibt so nie
      // neuere Chats/Läufe. ui_prefs nur setzen, wenn noch leer. Formulare: fehlende anlegen.
      if(data.officeJson&&typeof data.officeJson==='object'){
        const mergeEntries=(alt,neu2)=>{const a=Array.isArray(alt&&alt.entries)?alt.entries:[];const b=Array.isArray(neu2&&neu2.entries)?neu2.entries:[];const ids=new Set(a.map(x=>x&&x.id));return {entries:[...a,...b.filter(x=>x&&!ids.has(x.id))]};};
        if(window.__appMode==='online'){
          for(const k of ['ai_chats','case_intakes','case_outtakes']){
            const sic=data.officeJson[k];if(!sic)continue;
            try{
              const cur=await fetch('/api/office-json/'+k,{credentials:'same-origin'}).then(r=>r.ok?r.json():null);
              const merged=mergeEntries(cur&&cur.data,sic);
              if(merged.entries.length!==((cur&&cur.data&&cur.data.entries)||[]).length)
                await fetch('/api/office-json/'+k,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:merged})});
            }catch(_e){}
          }
          try{
            const sicUi=data.officeJson.ui_prefs;
            if(sicUi&&Object.keys(sicUi).length){
              const cur=await fetch('/api/office-json/ui_prefs',{credentials:'same-origin'}).then(r=>r.ok?r.json():null);
              if(!cur||!cur.data||!Object.keys(cur.data).length)
                await fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:sicUi})}).catch(()=>{});
            }
          }catch(_e){}
          // Einstellungs-Vorgaben + Rollen (27.08.2026): wie ui_prefs NUR setzen, wenn noch
          // leer - handgepflegte Governance-Konfiguration soll dieser Import nie still auf
          // einen alten Stand zurückdrehen. BEWUSSTE ASYMMETRIE: der Admin-Weg über
          // restore-module-data ERSETZT dagegen komplett (wie bei allen office_json-
          // Moduldaten) - das ist die dokumentierte Entscheidung aus dem Review vom 27.08.
          for(const gk of ['einstellungs_vorgaben','rollen']){
            try{
              const sic2=data.officeJson[gk];
              if(!sic2||!Object.keys(sic2).length)continue;
              const cur2=await fetch('/api/office-json/'+gk,{credentials:'same-origin'}).then(r=>r.ok?r.json():null);
              const d2=cur2&&cur2.data;
              const leer2=!d2||!Object.keys(d2).length
                ||(gk==='einstellungs_vorgaben'&&!((d2.vorgaben||[]).length))
                ||(gk==='rollen'&&!((d2.rollen||[]).length)&&!Object.keys(d2.zuweisungen||{}).length);
              if(leer2)await fetch('/api/office-json/'+gk,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:sic2})}).catch(()=>{});
            }catch(_e){}
          }
          /* Briefkopf-Vorgabe (06.09.2026): wie ui_prefs NUR setzen, wenn am Server noch keine
             Karte steht - der Reinladeassistent dreht keine gepflegte Vorgabe zurueck. */
          try{
            const bkSic=data.officeJson.briefkopf;
            if(bkSic&&typeof bkSic==='object'&&bkSic.version){
              const curB=await fetch('/api/office-json/briefkopf',{credentials:'same-origin'}).then(r=>r.ok?r.json():null);
              if(!curB||!curB.data||!curB.data.version){
                await fetch('/api/office-json/briefkopf',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:bkSic})}).catch(()=>{});
                if(typeof window.__briefkopfLaden==='function')window.__briefkopfLaden();
              }
            }
          }catch(_e){}
        }else{
          const L=window.bueroLocal=window.bueroLocal||{};
          L.aiChats=mergeEntries({entries:L.aiChats||[]},data.officeJson.ai_chats).entries;
          const mergedIntakes=mergeEntries({entries:L.caseIntakes||[]},data.officeJson.case_intakes).entries;
          if(window.__ciStoreSave)await window.__ciStoreSave(mergedIntakes);else L.caseIntakes=mergedIntakes;
          L.caseOuttakes=mergeEntries({entries:L.caseOuttakes||[]},data.officeJson.case_outtakes).entries;
          /* Lückenschluss 25.08.2026 (Gegenstück zum erweiterten Lokal-Export): die nur-lokalen
             Bestände zurückspielen. Listen/Maps mergen nach ihrem FACHLICHEN Schlüssel,
             Einzeldatensätze NUR bei Leerstand einsetzen - eine alte Sicherung darf gepflegte
             Arbeit nie überschreiben (dasselbe Prinzip wie der datenschutz-Merge darunter). */
          try{
            const ojx=data.officeJson;
            /* Kontaktmonitor: EIN Eintrag je Fall und die Einträge tragen KEINE id - mergeEntries
               (dedupe über id) würde je Fall Doppel erzeugen. Fachlicher Schlüssel: caseId. */
            const kmSic=(ojx.kontaktmonitor&&Array.isArray(ojx.kontaktmonitor.entries))?ojx.kontaktmonitor.entries:[];
            if(kmSic.length){
              const kmAlt=Array.isArray(L.kontaktmonitor)?L.kontaktmonitor:[];
              const kmDa=new Set(kmAlt.map(e=>String((e&&e.caseId)||'')));
              L.kontaktmonitor=[...kmAlt,...kmSic.filter(e=>e&&!kmDa.has(String(e.caseId||'')))];
            }
            /* Qualifikationen: Map je Personen-Schlüssel - vorhandene Personen behalten,
               fehlende aus der Sicherung ergänzen. */
            const qmSic=(ojx.qualifikationen&&ojx.qualifikationen.entries&&typeof ojx.qualifikationen.entries==='object')?ojx.qualifikationen.entries:null;
            if(qmSic){
              if(!L.qualifikationen||typeof L.qualifikationen!=='object')L.qualifikationen={entries:{}};
              if(!L.qualifikationen.entries||typeof L.qualifikationen.entries!=='object')L.qualifikationen.entries={};
              for(const k of Object.keys(qmSic))if(!(k in L.qualifikationen.entries))L.qualifikationen.entries[k]=qmSic[k];
            }
            /* Vorschlagslisten-Registry: EIN Datensatz, führend ist localStorage
               bb_suggestion_registry_v1 (bueroLocal nur Spiegel). NUR bei Leerstand einsetzen -
               die v163-Lehre aus dem Registry-Block: nie still fremde Pflege überschreiben.
               adopt() übernimmt den Stand sofort in die laufende Sitzung. */
            const srSic=ojx.suggestion_registry;
            if(srSic&&typeof srSic==='object'&&srSic.fields&&Object.keys(srSic.fields).length){
              let srDa=false;
              try{const raw=localStorage.getItem('bb_suggestion_registry_v1');if(raw)srDa=Object.keys((JSON.parse(raw)||{}).fields||{}).length>0;}catch(_e){}
              if(!srDa)srDa=!!(L.suggestionRegistry&&L.suggestionRegistry.fields&&Object.keys(L.suggestionRegistry.fields).length);
              if(!srDa){
                try{localStorage.setItem('bb_suggestion_registry_v1',JSON.stringify(srSic));}catch(_e){}
                L.suggestionRegistry=srSic;
                try{if(window.__suggestionRegistry&&typeof window.__suggestionRegistry.adopt==='function')window.__suggestionRegistry.adopt(srSic);}catch(_e){}
              }
            }
            /* Karten-Einstellungen: EIN Datensatz; „Leerstand“ heißt hier: keine API-Schlüssel
               hinterlegt. Ein Büro mit eingetragenen Schlüsseln behält seine Konfiguration. */
            const msSic=ojx.map_settings;
            if(msSic&&typeof msSic==='object'){
              const msAlt=(L.mapSettings&&typeof L.mapSettings==='object')?L.mapSettings:{};
              if(!String(msAlt.googleMapsApiKey||'')&&!String(msAlt.hereApiKey||''))L.mapSettings={...msAlt,...msSic};
            }
            /* Stammdaten-Vorschläge: je Feld fehlende Listen ergänzen und zusätzlich in den
               Live-Kanal window.__stammdatenSuggestions mergen (vorhandene Sitzungswerte gewinnen),
               damit die Eingabefelder die Sicherung sofort anbieten - Muster des Außendienst-Rückwegs. */
            const stSic=ojx.stammdaten_suggestions;
            if(stSic&&typeof stSic==='object'){
              if(!L.stammdatenSuggestions||typeof L.stammdatenSuggestions!=='object')L.stammdatenSuggestions={};
              for(const k of Object.keys(stSic))if(!(k in L.stammdatenSuggestions))L.stammdatenSuggestions[k]=stSic[k];
              try{window.__stammdatenSuggestions=Object.assign({},stSic,window.__stammdatenSuggestions||{});}catch(_e){}
            }
            /* ui_prefs (persönliche Wahl je Browser, Gegenstück zum ui_prefs-Anbau des Lokal-
               Exports): Vorlagen-/Prompt-Maps je Kennung mergen - vorhandene Einträge gewinnen,
               fehlende kommen aus der Sicherung; downloadTarget ist ein Einzelwert und wird
               NUR bei Leerstand übernommen (dasselbe Prinzip wie die Karten-Einstellungen). */
            const upSic=(ojx.ui_prefs&&typeof ojx.ui_prefs==='object')?ojx.ui_prefs:null;
            if(upSic){
              for(const uk of ['fileNameTemplates','subjectTemplates','aiPromptPresets','aiPromptOverrides']){
                const m=upSic[uk];
                if(!m||typeof m!=='object')continue;
                if(!L[uk]||typeof L[uk]!=='object')L[uk]={};
                for(const id of Object.keys(m))if(!(id in L[uk]))L[uk][id]=m[id];
              }
              if(['ask','downloads','intern'].includes(upSic.downloadTarget)&&!['ask','downloads','intern'].includes(L.downloadTarget))L.downloadTarget=upSic.downloadTarget;
            }
            /* modeIntroSeen: EIN Datensatz (Willkommens-Merker je Nutzer) - NUR bei Leerstand,
               damit ein bewusst zurückgesetzter Stand nie von einer alten Sicherung überschrieben
               wird. Damit stimmt der Whitelist-Kommentar („wandert mit Export/Import mit“). */
            const miSic=ojx.mode_intro_seen;
            if(miSic&&typeof miSic==='object'&&miSic.users&&typeof miSic.users==='object'
               &&Object.keys(miSic.users).length
               &&!(L.modeIntroSeen&&L.modeIntroSeen.users&&Object.keys(L.modeIntroSeen.users).length))
              L.modeIntroSeen=miSic;
          }catch(_e){/* nur-lokale Zusatzbestände sind optional - der Kernimport ist durch */}
          /* Die Datenschutz-Dokumentation ist EIN Datensatz und keine Liste mit Kennungen -
             mergeEntries passt hier nicht, ein Zusammenfuehren waere Raterei. Zurueckgeschrieben
             wird sie deshalb nur, wenn lokal noch gar nichts steht oder nur die unveraenderte
             Programmvorlage (die das blosse Oeffnen des Reiters anlegt). Ein gepflegter Bestand
             wird NIE von einer Sicherung ueberschrieben. */
          const dsSic=data.officeJson.datenschutz;
          if(dsSic&&typeof dsSic==='object'
             &&(!L.datenschutz
                ||(typeof window.__dsIstVorlagenstand==='function'&&window.__dsIstVorlagenstand(L.datenschutz))))
            L.datenschutz=dsSic;
          /* Personenregister-Snapshot (Audit 30.08.2026): lokal ist er reines Reisegepaeck
             ohne eigene Pflege - die Sicherung gewinnt, wenn sie eine Liste traegt. */
          if(Array.isArray(data.persons)&&data.persons.length)L.persons=data.persons;
          /* Briefkopf (06.09.2026): EIN Datensatz - Buero-Vorgabe und persoenliche Abweichung NUR bei
             Leerstand einsetzen; ein gepflegter Kopf wird nie von einer alten Sicherung ueberschrieben. */
          try{
            const bkSic=data.officeJson.briefkopf;
            if(bkSic&&typeof bkSic==='object'&&bkSic.version&&!(L.briefkopf&&L.briefkopf.version))L.briefkopf=bkSic;
            const bkEigenSic=data.officeJson.ui_prefs&&data.officeJson.ui_prefs.briefkopfEigen;
            if(bkEigenSic&&typeof bkEigenSic==='object'&&!L.briefkopfEigen)L.briefkopfEigen=bkEigenSic;
          }catch(_e){}
          try{window.saveBueroLocal()}catch(_e){}
          try{if(typeof window.__briefkopfLaden==='function')window.__briefkopfLaden();}catch(_e){}
        }
      }
      if(window.__appMode==='online'&&Array.isArray(data.siteProfiles)&&data.siteProfiles.length){
        try{
          const cur=await fetch('/api/site-profiles',{credentials:'same-origin'}).then(r=>r.ok?r.json():null);
          const key=p=>String(p.name||'').trim().toLowerCase()+'|'+String(p.urlPattern||(p.mapping&&p.mapping.urlPatterns&&p.mapping.urlPatterns[0])||'');
          const seenP=new Set(((cur&&cur.profiles)||[]).map(key));
          let neuP=0;
          for(const p of data.siteProfiles){
            if(!p||seenP.has(key(p)))continue;
            const r=await fetch('/api/site-profiles',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:p.name,urlPattern:p.urlPattern||(p.mapping&&p.mapping.urlPatterns&&p.mapping.urlPatterns[0])||'',mapping:p.mapping||{}})});
            if(r.ok){neuP++;seenP.add(key(p));}
          }
          if(neuP)daToast(`${neuP} angelernte(s) Formular(e) aus der Sicherung ergänzt.`);
        }catch(_e){/* Formulare sind optional */}
      }
  },
  // ---- Büro-Adressbuch (büroeigene, fall-unabhängige Kontakte) ----
  exportAdrXlsx(btn){return daRun(btn,'Erzeuge …',async()=>{
    const contacts=await window.__baBueroContacts();
    daDownload(daSimpleXlsx('Büro-Adressbuch',daAdrRows(contacts)),`${daStamp()} Büro-Adressbuch.xlsx`,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    daToast(`Büro-Adressbuch als Excel exportiert (${contacts.length} Kontakt(e)).`);
  })},
  exportAdrJson(btn){return daRun(btn,'Erzeuge …',async()=>{
    const contacts=await window.__baBueroContacts();
    const payload={type:'buero-adressbuch',version:1,exportedAt:new Date().toISOString(),contacts};
    daDownload(new TextEncoder().encode(JSON.stringify(payload,null,2)),`${daStamp()} Büro-Adressbuch.json`,'application/json');
    daToast(`Büro-Adressbuch als JSON exportiert (${contacts.length} Kontakt(e)).`);
  })},
  async importAdr(btn){
    const files=await daPickFiles('.json,.xlsx,.xlsm,.ods,.csv,application/json',false);
    if(!files.length)return;
    await daRun(btn,'Import läuft …',async()=>{
      const f=files[0];let list=[];
      if(/\.json$/i.test(f.name)){
        let parsed=null;try{parsed=JSON.parse(await f.text());}catch(_e){throw new Error('Datei ist kein gültiges JSON.');}
        list=Array.isArray(parsed)?parsed:(Array.isArray(parsed&&parsed.contacts)?parsed.contacts:[]);
        if(!list.length)throw new Error('Kein Kontakte-Array im JSON gefunden.');
      }else{
        list=await daParseAdrFile(f);
      }
      const res=await window.__baImportBueroContacts(list);
      daToast(`Büro-Adressbuch importiert: ${res.added} neu${res.skipped?`, ${res.skipped} Duplikat(e) übersprungen`:''}.`);
    });
    daRefreshIndicators();
  },
  exportCredentials(btn){return daRun(btn,'Erzeuge …',()=>window.downloadCredentialsJSON())},
  async importCredentials(btn){
    const encrypted=daCanRestoreSecurity();
    const files=await daPickFiles(encrypted?'.json,.enc,application/json':'.json,application/json',false);
    if(!files.length)return;
    await daRun(btn,'Import läuft …',async()=>{
      if(/\.enc$/i.test(files[0].name)){
        if(!encrypted)throw new Error('Verschlüsselte Server-Sicherungen sind im Lokal- und Außendienstmodus nicht verfügbar.');
        const rd=await daRestoreEncrypted(files[0]);
        const bericht=daRestoreSummaryText(rd);
        daToast('Verschlüsselte Zugangsdaten wiederhergestellt ('+bericht+').');
      }else await window.importCredentialsJSON(files[0]);
    });
    daRefreshIndicators();
  },
  exportCalTodo(btn){return daRun(btn,'Erzeuge …',()=>window.downloadCalendarTodoJSON())},
  async importCalTodo(btn){
    const files=await daPickFiles('.json,application/json',false);
    if(!files.length)return;
    await daRun(btn,'Import läuft …',()=>window.importCalendarTodoJSON(files[0]));
    daRefreshIndicators();
  },
  // Büroweite Sicherheit wird ausschließlich aus dem automatisch gepflegten,
  // portablen Schema-3-Abbild wiederhergestellt. Es gibt keinen unvollständigen
  // Klartext-Fallback und keinen Import des abgeschalteten Legacy-Formats.
  async restoreSecurityFile(file){
    if(!file||!/\.json\.enc$/i.test(String(file.name||''))){
      throw new Error('Bitte die automatisch erzeugte Datei Sicherheit.json.enc verwenden.');
    }
    return daRestoreEncrypted(file,'security/3');
  },
  async importSecurity(btn){
    const files=await daPickFiles('.json.enc,application/json',false);
    if(!files.length)return;
    if(!/\.json\.enc$/i.test(files[0].name)){
      daToast('Bitte die automatisch erzeugte Datei Sicherheit.json.enc auswählen.');
      return;
    }
    await daRun(btn,'Wiederherstellung läuft …',async()=>{
      const rd=await dataAdmin.restoreSecurityFile(files[0]);
      daToast('Verschlüsselte Sicherheitsdaten wiederhergestellt ('+daRestoreSummaryText(rd)+').');
    });
  },
  verifyRecoveryKey(btn){return daRun(btn,'Prüfe …',()=>daVerifyRecoveryKey(btn))},
  importRecoveryKey(btn){return daRun(btn,'Speichere …',()=>daSaveRecoveryKey(btn,'import'))},
  generateRecoveryKey(btn){return daRun(btn,'Erzeuge …',()=>daSaveRecoveryKey(btn,'generate'))},
  refreshRecoveryKey(){return daRecoveryKeyRefresh()}
};
/* Gemeinsame Sammlung + Anreicherung für Büro-JSON-Export UND Gesamtsicherungs-ZIP (25.08.2026).
   WARUM faktorisiert: die Anreicherung (officeJson-Arbeitsstände, angelernte Formulare, Moduldaten)
   saß bisher NUR in exportBueroJson - die Gesamtsicherung legte über das rohe __bueroorgCollectData
   eine ABGESPECKTE JSON ab, obwohl genau diese Datei der verlustfreie Restore-Weg ist. Jetzt
   erzeugen beide Wege denselben Umfang; die ZIP (case-backup-all-v161, läuft nur im Lokalmodus)
   ruft window.__bueroorgCollectDataAngereichert mit Rückfall auf die rohe Sammlung. */
async function daBueroDatenAngereichert(){
  if(window.__demoModus)throw new Error('Demo-Daten werden nicht exportiert.');
  if(typeof window.__bueroorgCollectData!=='function')throw new Error('Büroorganisation-Daten nicht verfügbar.');
  const data=await window.__bueroorgCollectData();
  // Backup-Audit 2026-07-17: Büro-Arbeitsstände (KI-Chat-Verläufe, Fallbeginn/-abschluss-Läufe,
  // Oberflächen-Vorgaben) und die angelernten Online-Formulare gehören mit in die Büro-Sicherung.
  // Online aus office_json/site-profiles; lokal aus bueroLocal (Formulare sind ein Online-Feature).
  try{
    if(window.__appMode==='online'){
      const oj=async k=>{try{const r=await fetch('/api/office-json/'+k,{credentials:'same-origin'});return r.ok?(await r.json()).data:null;}catch(_e){return null;}};
      /* datenschutz seit 25.08.2026 auch ONLINE in der Feldliste: eine nicht-administrative
         Person mit Bürostammdaten-Recht (canManageOfficeProfile) darf die DSGVO-Nachweise
         lesen (LESE_SCHRANKEN der office-json-Route), bekommt aber /api/admin/backup-module-data
         nicht - moduleData bleibt null und ihre Büro-JSON trug die Datenschutz-Dokumentation
         online bisher GAR NICHT. Ohne Leserecht antwortet die Route 403, oj() liefert dann
         still null - der Export bricht nicht ab, das Feld bleibt einfach leer.
         EHRLICHE GRENZE: der Online-IMPORT (importBueroJson) verwertet officeJson.datenschutz
         NICHT - online spielt allein restore-module-data (Admin) die Nachweise zurück. Die
         Datei TRÄGT die Daten aber vollständig: für den Lokal-Import (dort wird der
         Schlüssel gemergt) und als lesbarer Nachweis der Sicherung. */
      /* + einstellungs_vorgaben/rollen (27.08.2026, Review-Befund): dieselbe Lücke wie einst
         bei 'datenschutz' - eine Person mit Bürostammdaten-Recht ohne Admin bekommt
         backup-module-data (403) NICHT, ihre Büro-JSON wäre ohne diese Felder die einzige
         Sicherung ohne die Einstellungs-/Rollen-Konfiguration. */
      data.officeJson={ai_chats:await oj('ai_chats'),case_intakes:await oj('case_intakes?hydrateOcr=1'),case_outtakes:await oj('case_outtakes'),datenschutz:await oj('datenschutz'),ui_prefs:await oj('ui_prefs'),mailx_case_links:await oj('mailx_case_links'),einstellungs_vorgaben:await oj('einstellungs_vorgaben'),rollen:await oj('rollen')};
      /* Sicherungs-Audit 30.08.2026, gleiche Luecke wie einst bei 'datenschutz': Vertretungsplan,
         Qualifikationen und Kontaktmonitor liegen in office_json und fehlten in der Buero-JSON
         eines Nicht-Admins komplett (backup-module-data antwortet ihm 403). NACHTRAEGLICH per
         Object.assign angebaut - datenschutz.test.cjs pinnt das Literal. */
      Object.assign(data.officeJson,{vertretungsplan:await oj('vertretungsplan'),qualifikationen:await oj('qualifikationen'),kontaktmonitor:await oj('kontaktmonitor')});
      /* Briefkopf-Vorgabe (06.09.2026): gleicher Nicht-Admin-Weg wie die Zeile darueber. */
      Object.assign(data.officeJson,{briefkopf:await oj('briefkopf')});
      /* Das PERSONENREGISTER selbst (auch Externe und Deaktivierte - die employees-Sicht traegt
         beide nicht): ohne diese Liste waeren die Personen-IDs in Vertretungsplan und
         Fallfeldern in der Sicherung nicht aufloesbar. Sicht des Exporteurs (Kennungen nur
         mit Klarnamen-Recht/Admin). Wiederherstellung der IDs laeuft ueber die Server-
         Modulsicherung; hier zaehlt die AUFLOESBARKEIT der Sicherung. */
      try{const pr=await fetch('/api/persons',{credentials:'same-origin'});if(pr.ok)data.persons=(await pr.json()).persons||[];}catch(_e){}
      if(data.officeJson.case_intakes&&window.__ciVerifyEntries)await window.__ciVerifyEntries(data.officeJson.case_intakes.entries||[]);
      try{const r=await fetch('/api/site-profiles',{credentials:'same-origin'});if(r.ok)data.siteProfiles=(await r.json()).profiles||[];}catch(_e){}
      // Moduldaten (2026-07-26, Audit-Luecken): office_json VOLLSTAENDIG (nicht nur 5 von 10
      // Schluesseln), Dokumentenspeicher-Metadaten, Editorstaende, Kalenderauswahl, Kontakt-
      // Importablage, Betreuungsuebersicht, Mailentwuerfe/-vorlagen. Datei-Inhalte bewusst NICHT
      // (siehe Serverroute). Nur fuer Admins abrufbar - boFetch liefert sonst null, dann bleibt
      // der Abschnitt einfach weg statt den ganzen Export scheitern zu lassen.
      /* Statt boFetch (schluckt den Status): Der erste echte Online-Export scheiterte hier
         still, und die WAS-FEHLT-Datei RIET die Ursache ("Admin-Recht erforderlich") - obwohl
         die Sitzung nachweislich Admin war. Der Status wandert jetzt mit, damit die ZIP die
         wirkliche Ursache benennt. */
      try{
        const mdAntwort=await fetch('/api/admin/backup-module-data',{credentials:'same-origin'});
        if(mdAntwort.ok){data.moduleData=await mdAntwort.json()}
        else{data.moduleData=null;data.__moduleDatenStatus='HTTP '+mdAntwort.status}
      }catch(mdFehler){data.moduleData=null;data.__moduleDatenStatus='Netzfehler: '+(mdFehler&&mdFehler.message||mdFehler)}
      /* Portables Zusatzabbild des ARBEITSDATENexports: Rollen/Zuständigkeiten, vollständiger
         fachlicher Verarbeitungsverlauf und Dokumentenindex. Bewusst ohne Dokumentbytes,
         Sitzungen, Sync-Journal, Passwort-Hashes, Tokens, Server-Geheimnisse und Recovery-Dateien. */
      try{
        const waAntwort=await fetch('/api/admin/work-export-data',{credentials:'same-origin'});
        if(waAntwort.ok){data.workExport=await waAntwort.json()}
        else{data.workExport=null;data.__workExportStatus='HTTP '+waAntwort.status}
      }catch(waFehler){data.workExport=null;data.__workExportStatus='Netzfehler: '+(waFehler&&waFehler.message||waFehler)}
    }else{
      const L=window.bueroLocal||{};
      const ciEntries=window.__ciHydrateAll?await window.__ciHydrateAll(L.caseIntakes||[]):(L.caseIntakes||[]);
      /* Die Datenschutz-Dokumentation (Verzeichnis, TOM, Auskunftsersuchen, Datenpannen) liegt
         lokal in bueroLocal.datenschutz. Online wandert sie ueber /api/admin/backup-module-data
         mit, das office_json VOLLSTAENDIG dumpt; lokal gibt es keine Serverroute und dieser
         Sammler arbeitet mit einer FESTEN Feldliste - hier fehlte sie deshalb, obwohl
         dsSpeichern die Ablage in bueroLocal genau damit begruendet, dass die Dokumentation
         mit Export/Import und Gesamtsicherung mitwandert. */
      /* Lückenschluss 25.08.2026: Kontaktmonitor (§ 1863-Turnus/-Verlauf), Qualifikations-
         manager, Vorschlagslisten-Registry, Karten-Einstellungen und Stammdaten-Vorschläge
         existieren im Lokalmodus NUR in bueroLocal bzw. localStorage und lagen bisher in
         KEINEM Export - ein Rechnerwechsel verlor sie ersatzlos. Feldnamen wie die
         office_json-Schlüssel online (kontaktmonitor/qualifikationen/suggestion_registry);
         map_settings/stammdaten_suggestions haben online keinen office_json-Schlüssel und
         heißen hier im selben Stil. Neue Felder stehen VOR ui_prefs, weil
         datenschutz.test.cjs den Listenschwanz ab ui_prefs wörtlich pinnt. */
      /* Vorschlagslisten: führend ist der EIGENE localStorage-Schlüssel bb_suggestion_registry_v1
         (bueroLocal.suggestionRegistry ist nur der jüngere Spiegel aus save()) - deshalb zuerst
         dort lesen und nur bei Fehlen auf den Spiegel zurückfallen. */
      const sregLokal=(()=>{try{const raw=localStorage.getItem('bb_suggestion_registry_v1');if(raw)return JSON.parse(raw);}catch(_e){}return (L.suggestionRegistry&&typeof L.suggestionRegistry==='object'&&Object.keys(L.suggestionRegistry.fields||{}).length)?L.suggestionRegistry:null;})();
      /* Stammdaten-Vorschläge: bueroLocal.stammdatenSuggestions befüllt nur der Außendienst-
         Rückweg; im normalen Lokalbetrieb lebt der Bestand im Live-Kanal
         window.__stammdatenSuggestions - denselben Kanal sammelt auch der Außendienst-Export ein. */
      const stammLokal=(L.stammdatenSuggestions&&Object.keys(L.stammdatenSuggestions).length)?L.stammdatenSuggestions:(window.__stammdatenSuggestions?JSON.parse(JSON.stringify(window.__stammdatenSuggestions)):null);
      /* Aussendienst/Lokal (Audit 30.08.2026): das mitgereiste Personenregister gehoert in
         jede lokale Sicherung - ohne es waeren die Personen-IDs der mitgereisten Faelle nach
         einem Geraetewechsel unaufloesbar (Whitelist-Trias: Whitelist + Export + Import-Merge). */
      data.persons=Array.isArray(L.persons)?L.persons:[];
      data.officeJson={ai_chats:{entries:L.aiChats||[]},case_intakes:{entries:ciEntries},case_outtakes:{entries:L.caseOuttakes||[]},kontaktmonitor:{entries:L.kontaktmonitor||[]},qualifikationen:(L.qualifikationen&&typeof L.qualifikationen==='object')?L.qualifikationen:{entries:{}},suggestion_registry:sregLokal,map_settings:L.mapSettings||null,stammdaten_suggestions:stammLokal,mode_intro_seen:(L.modeIntroSeen&&typeof L.modeIntroSeen==='object')?L.modeIntroSeen:null,ui_prefs:{fileNameStyle:L.fileNameStyle||''},datenschutz:L.datenschutz||null};
      /* ui_prefs-ERWEITERUNG (Voll-Audit 25.08.2026 abends, sechste Whitelist-Ausprägung):
         Dateinamen-/Betreff-Vorlagen, Export-Speicherort und die eigenen KI-Prompt-Anpassungen
         wandern als persönliche Oberflächen-Wahl mit. Bewusst NACHTRÄGLICH per Object.assign
         angebaut, weil datenschutz.test.cjs den Listenschwanz ab ui_prefs wörtlich pinnt -
         ein Einfügen IN das Objektliteral würde den Pin brechen. mode_intro_seen steht davor
         als eigener office_json-Schlüssel, weil es kein Oberflächen-, sondern ein Gesehen-
         Merker je Nutzer ist. */
      Object.assign(data.officeJson.ui_prefs,{
        fileNameTemplates:(L.fileNameTemplates&&typeof L.fileNameTemplates==='object')?L.fileNameTemplates:{},
        subjectTemplates:(L.subjectTemplates&&typeof L.subjectTemplates==='object')?L.subjectTemplates:{},
        downloadTarget:(L.downloadTarget==='ask'||L.downloadTarget==='downloads'||L.downloadTarget==='intern')?L.downloadTarget:'',
        aiPromptPresets:(L.aiPromptPresets&&typeof L.aiPromptPresets==='object')?L.aiPromptPresets:{},
        aiPromptOverrides:(L.aiPromptOverrides&&typeof L.aiPromptOverrides==='object')?L.aiPromptOverrides:{}
      });
      /* Briefkopf-Editor (06.09.2026): die Buero-Vorgabe reist als eigener office_json-Schluessel,
         die persoenliche Abweichung ui_prefs-nah mit (Whitelist-Trias: Whitelist + Export + Import). */
      data.officeJson.briefkopf=(L.briefkopf&&typeof L.briefkopf==='object')?L.briefkopf:null;
      data.officeJson.ui_prefs.briefkopfEigen=(L.briefkopfEigen&&typeof L.briefkopfEigen==='object')?L.briefkopfEigen:null;
    }
  }catch(_e){/* Zusatzbereiche sind optional */}
  return window.__boArbeitsdatenOhneDemo?window.__boArbeitsdatenOhneDemo(data):data;
}
window.__bueroorgCollectDataAngereichert=daBueroDatenAngereichert;
window.__dataAdmin=dataAdmin;

const DA_ICONS={
  buero:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>',
  cred:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path></svg>',
  caltodo:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M9 16l2 2 4-4"></path></svg>',
  security:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="M9 12l2 2 4-4"></path></svg>',
  address:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path><circle cx="12" cy="9" r="2"></circle><path d="M9 14c0-1.5 1.3-2.5 3-2.5s3 1 3 2.5"></path></svg>'
};

// Bueroorganisation-Import online nur mit Fallverwaltungs-Berechtigung (gleiche Huerde wie die
// Fall-Importe; die Serverrouten pruefen zusaetzlich je Bereich die Einzelrechte). Lokal frei.
function daCanImportBuero(){
  if(window.__appMode!=='online')return true;
  const u=window.__currentUser||{};
  return !!(u.isAdmin||u.allowCaseManagement);
}

function daSectionsHTML(){
  const online=window.__appMode==='online';
  /* Demo: eigene, ehrliche Sätze. „online" bleibt bewusst __appMode - die Online-Texte
     versprechen geteilten Server-Speicher, und das wäre in der Vorführung falsch. */
  const demo=!!window.__demoModus;
  const canRestoreSecurity=daCanRestoreSecurity();
  const credImportLabel=canRestoreSecurity?'JSON / verschlüsselte .enc auswählen':'JSON-Datei auswählen';
  const bueroImport=daCanImportBuero()
    ?`<button type="button" class="btn" onclick="window.__dataAdmin.importBuero(this)">Datei(en) auswählen (.xlsx / .ods / .csv)</button>
      <button type="button" class="btn" onclick="window.__dataAdmin.importBueroJson(this)">JSON-Datei auswählen</button>
      <span class="da-note-inline">Excel oder ODS einzeln, CSV als kompletter Satz (mehrere Dateien wählbar); JSON = Roh-Datensatz.</span>`
    :`<span class="da-note-inline">Der Import erfordert die Berechtigung „Fallverwaltung“.</span>`;
  const bueroSection=`<div class="da-section">
    <div class="da-head">${DA_ICONS.buero}<div class="da-head-main"><div class="da-title">Büroorganisation (Betreuungsorganisations-Mappe)</div><div class="da-sub">Bürostammdaten, Finanzen, Ausgangsrechnungen, Fahrtenbücher, Kalender, Aufgaben, Posteingang u.&nbsp;a. – Excel als 1:1-Nachbau, ODS mit allen Arbeitsblättern, CSV je Blatt, JSON als vollständiger Roh-Datensatz.</div></div>${daIndChipHTML('buero')}</div>
    <div class="da-karte-zwei">
      <div class="da-row"><span class="da-row-label">Import</span>${bueroImport}</div>
      <div class="da-row"><span class="da-row-label">Export</span>
        <button type="button" class="btn light" onclick="window.__dataAdmin.exportBueroXlsx(this)">Excel (.xlsx)</button>
        <button type="button" class="btn light" onclick="window.__dataAdmin.exportBueroOds(this)">OpenDocument (.ods)</button>
        <button type="button" class="btn light" onclick="window.__dataAdmin.exportBueroCsv(this)">CSV-Satz (ZIP)</button>
        <button type="button" class="btn light" onclick="window.__dataAdmin.exportBueroJson(this)">JSON (.json)</button>
      </div>
    </div>
  </div>`;
  // Büro-Adressbuch (büroeigene, fall-unabhängige Kontakte) – eigene Excel/JSON-Karte. Online liegt
  // der Speicher geteilt auf dem Server (office_contacts), lokal im Browser. Fall-gebundene Kontakte
  // werden mit dem jeweiligen Fall gesichert (nicht hier). Import ist additiv (Duplikate übersprungen).
  const adrSub=online
    ?'Büroeigene, fall-unabhängige Kontakte (geteilter Server-Speicher). Fall-gebundene Kontakte werden mit dem jeweiligen Fall gesichert. Import legt neue Kontakte additiv an.'
    :(demo?'Büroeigene, fall-unabhängige Kontakte des Vorführbüros. Fall-gebundene Kontakte werden mit dem jeweiligen Fall gesichert. Import legt neue Kontakte additiv an – nur für diese Sitzung.'
      :'Büroeigene, fall-unabhängige Kontakte dieses Browsers. Fall-gebundene Kontakte werden mit dem jeweiligen Fall gesichert. Import legt neue Kontakte additiv an.');
  const adrSection=`<div class="da-section">
      <div class="da-head">${DA_ICONS.address}<div class="da-head-main"><div class="da-title">Büro-Adressbuch (büroeigene Kontakte)</div><div class="da-sub">${adrSub}</div></div>${daIndChipHTML('adr')}</div>
      <div class="da-karte-zwei">
        <div class="da-row"><span class="da-row-label">Import</span><button type="button" class="btn" onclick="window.__dataAdmin.importAdr(this)">Datei auswählen (.xlsx / .csv / .json)</button></div>
        <div class="da-row"><span class="da-row-label">Export</span>
          <button type="button" class="btn light" onclick="window.__dataAdmin.exportAdrXlsx(this)">Excel (.xlsx)</button>
          <button type="button" class="btn light" onclick="window.__dataAdmin.exportAdrJson(this)">JSON (.json)</button>
        </div>
      </div>
    </div>`;
  const credHint=online
    ?'Im Online-Modus gelten primär die zentral auf dem Server hinterlegten Zugangsdaten – die JSON-Datei sichert die eigenen, im Browser eingetragenen Werte (KI, Versandkonten, Karten-Schlüssel).'
    :(demo?'Vorführung: Zugangsdaten folgen den eigenen Eingaben in diesem Browser-Tab und werden beim Abmelden verworfen.'
      :'KI-Zugangsdaten, Versandkonten (Fax/eBO) und Karten-Schlüssel dieses Browsers.');
  const credSection=`<div class="da-section">
    <div class="da-head">${DA_ICONS.cred}<div class="da-head-main"><div class="da-title">Zugangsdaten (JSON)</div><div class="da-sub">${credHint}</div></div>${daIndChipHTML('cred')}</div>
    <div class="da-karte-zwei">
      <div class="da-row"><span class="da-row-label">Import</span><button type="button" class="btn" onclick="window.__dataAdmin.importCredentials(this)">${credImportLabel}</button></div>
      <div class="da-row"><span class="da-row-label">Export</span><button type="button" class="btn light" onclick="window.__dataAdmin.exportCredentials(this)">JSON herunterladen</button></div>
    </div>
  </div>`;
  // Kalender & Aufgaben jetzt in BEIDEN Modi mit Export+Import (Nutzerwunsch). Online werden die
  // Daten aus der Server-Datenbank gelesen/geschrieben; ein Import legt Termine/Aufgaben additiv an.
  const calSub=online
    ?'Termine und Aufgaben aus der Server-Datenbank als JSON sichern oder wiederherstellen. Ein Import legt die enthaltenen Einträge zusätzlich an.'
    :(demo?'Termine und Aufgaben dieser Vorführung – Import und Export laufen im Wegwerf-Speicher dieser Sitzung.':'Termine und Aufgaben dieses Browsers (Lokal-Modus).');
  const calSection=`<div class="da-section">
      <div class="da-head">${DA_ICONS.caltodo}<div class="da-head-main"><div class="da-title">Kalender &amp; Aufgaben (JSON)</div><div class="da-sub">${calSub}</div></div>${daIndChipHTML('caltodo')}</div>
      <div class="da-karte-zwei">
        <div class="da-row"><span class="da-row-label">Import</span><button type="button" class="btn" onclick="window.__dataAdmin.importCalTodo(this)">JSON-Datei auswählen</button></div>
        <div class="da-row"><span class="da-row-label">Export</span><button type="button" class="btn light" onclick="window.__dataAdmin.exportCalTodo(this)">JSON herunterladen</button></div>
      </div>
    </div>`;
  // Bestands-Indikatoren nach dem Einfuegen ins DOM aktualisieren (Büroorganisation asynchron);
  // ein einziger geplanter Aufruf deckt ALLE Aufrufstellen (Modal, Admin-Panel, progressiver
  // Nachlader) ab, ohne dass diese etwas tun muessen.
  // Büroweite Sicherheit ist nur online und für Administratoren sichtbar.
  // Das vollständige Abbild wird automatisch im geschützten Verwaltungsordner
  // materialisiert; hier wird ausschließlich die portable .json.enc-Datei importiert.
  const isSecAdmin=canRestoreSecurity;
  const secSection=isSecAdmin?`<div class="da-section">
      <div class="da-head">${DA_ICONS.security}<div class="da-head-main"><div class="da-title">Sicherheit (verschlüsselt)</div><div class="da-sub">Nutzerkonten, Rechte, Tokens und Verbindungen werden automatisch als <strong>Sicherheit.json.enc</strong> im geschützten Verwaltungsordner gepflegt. Nur dieses vollständige portable Schema-3-Abbild kann hier wiederhergestellt werden; einen unvollständigen Klartext-Export gibt es nicht.</div></div><span class="da-chip ok" title="Serverseitige verschlüsselte Sicherheitsdaten">✓ Serverdaten</span></div>
      <div class="da-karte-zwei">
      <div class="da-row"><span class="da-row-label">Restore</span><button type="button" class="btn" onclick="window.__dataAdmin.importSecurity(this)">Sicherheit.json.enc auswählen</button><span class="da-note-inline">Vor dem Import werden Inhalt, Prüfsummen und die Behandlung vorhandener API-, MCP- und WebDAV-Tokens ausdrücklich bestätigt.</span></div>
      <div class="da-recovery-panel" data-da-recovery-panel>
        <div class="da-recovery-head"><strong>Wiederherstellungsschlüssel</strong><span class="da-chip unknown" data-da-recovery-chip>Prüfe …</span></div>
        <div class="da-note-inline" data-da-recovery-status>Status wird geladen …</div>
        <div class="da-recovery-fields">
          <label>Schlüssel / externe Kopie<input type="password" data-da-recovery-key autocomplete="off" spellcheck="false" placeholder="mindestens 24 Zeichen"></label>
          <label>Schlüssel wiederholen<input type="password" data-da-recovery-repeat autocomplete="off" spellcheck="false"></label>
          <label>Aktuelles Admin-Kennwort<input type="password" data-da-recovery-admin-password autocomplete="current-password"></label>
        </div>
        <label class="da-recovery-ack"><input type="checkbox" data-da-recovery-ack> Ich verwahre die Schlüsselkopie getrennt vom Server und von den Gesamtsicherungen. Mir ist bekannt, dass alte Sicherungen ihren bisherigen Schlüssel benötigen.</label>
        <div class="da-row">
          <button type="button" class="btn light" onclick="window.__dataAdmin.verifyRecoveryKey(this)">Externen Schlüssel prüfen</button>
          <button type="button" class="btn light" onclick="window.__dataAdmin.importRecoveryKey(this)">Vorhandenen Schlüssel übernehmen</button>
          <button type="button" class="btn" onclick="window.__dataAdmin.generateRecoveryKey(this)">Zufälligen Schlüssel erzeugen &amp; herunterladen</button>
        </div>
      </div>
      </div>
    </div>`:'';
  setTimeout(daRefreshIndicators,40);
  if(canRestoreSecurity)setTimeout(daRecoveryKeyRefresh,50);
  /* Variante B: kein aeusseres Raster mehr - fuenf gleich gebaute Karten ueber die volle
     Breite untereinander (siehe .da-karte-zwei im Stilblock). */
  return `${bueroSection}${adrSection}${credSection}${calSection}${secSection}`;
}
window.__dataAdminSectionsHTML=daSectionsHTML;
})();
