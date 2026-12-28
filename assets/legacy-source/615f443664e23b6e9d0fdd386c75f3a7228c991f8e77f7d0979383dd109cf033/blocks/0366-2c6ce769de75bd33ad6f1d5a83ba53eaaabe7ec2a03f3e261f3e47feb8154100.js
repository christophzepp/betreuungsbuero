
(function(){
'use strict';
/* Block 1 (Nutzerwunsch): büroweites Adressbuch. Aggregiert die Kontakte ALLER geladenen Fälle
   (online: window.__onlineCaseCache, lokal: window.caseRegistry, plus aktiver Fall) + eigene
   Büro-Kontakte. Jeder Eintrag hat einen stabilen Schlüssel + caseRefs (welche Fälle). Kontakte
   lassen sich zusammenführen (manuell ausgewählt oder per „Doppelte finden"). Fall-Filter, Suche,
   Serienbrief. Backup als Blatt „Büro-Adressbuch" in der Büroorganisations-Excel. Bewusst KEIN
   Pseudo-Fall (verschmutzt Fallliste/Datenadministration nicht) – reine Aggregationssicht. */
function esc(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function baNorm(s){return String(s==null?'':s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function baName(c){return [c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c.role||'Unbenannter Kontakt'}
function baAddr(c){const st=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim()||(c.postbox?('Postfach '+c.postbox):'');return [st,[c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
function baKey(c){return [c.status,c.role,c.institution,c.title,c.firstName,c.lastName,c.street,c.house,c.postal,c.city,c.email,c.fax,c.fileNumber].map(v=>String(v||'').trim().toLowerCase()).join('|')}
const FIELDS=['role','salutation','title','firstName','lastName','institution','street','house','houseLetter','postal','city','postbox','phone','mobile','email','fax','status'];
const FIELD_LABELS={role:'Rolle',salutation:'Anrede',title:'Titel',firstName:'Vorname',lastName:'Nachname',institution:'Institution',street:'Straße',house:'Hausnr.',houseLetter:'Hausb.',postal:'PLZ',city:'Ort',postbox:'Postfach',phone:'Telefon',mobile:'Mobil',email:'E-Mail',fax:'Fax',status:'Status'};

// ---- Büro-Speicher (eigene Kontakte + Zusammenführungen) ----
const BA_KEY='betreuungsbuero.bueroAdress.v1';
function baStore(){try{const raw=localStorage.getItem(BA_KEY);const v=raw?JSON.parse(raw):null;
  /* Aussendienst-Hinweg (bueroLesen) bettet den Schluessel als FLACHES Array ein - ohne diese
     Toleranz war das Adressbuch unterwegs LEER, und die erste Speicherung ueberschrieb die
     mitgereisten Kontakte (Kontakt-Rueckweg 30.08.2026). */
  if(Array.isArray(v))return {contacts:v,merges:[]};
  if(v&&typeof v==='object')return {contacts:Array.isArray(v.contacts)?v.contacts:[],merges:Array.isArray(v.merges)?v.merges:[]};}catch(_e){}return {contacts:[],merges:[]};}
function baSave(s){try{localStorage.setItem(BA_KEY,JSON.stringify(s));}catch(_e){}}
function newId(){return 'ba'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
// Büroweite (büro-eigene) Kontakte werden im ONLINE-Modus serverseitig geteilt (Tabelle office_contacts,
// Route /api/office-contacts) statt nur lokal (localStorage) - damit sie geräte-/nutzerübergreifend
// sichtbar sind. Lokal bleibt localStorage. baBueroSource() liefert je Modus die richtige Quelle,
// baLoadServerBuero() füllt den Online-Cache; __unsaved markiert noch nicht gespeicherte Neuanlagen.
let baServerBuero=null; // null = im Online-Modus noch nicht geladen
function baOnline(){return window.__appMode==='online';}
function baBueroSource(){return baOnline()?(Array.isArray(baServerBuero)?baServerBuero:[]):baStore().contacts;}
async function baLoadServerBuero(){
  if(!baOnline()){baServerBuero=null;return;}
  try{const r=await fetch('/api/office-contacts',{credentials:'same-origin'});if(r&&r.ok){const d=await r.json();baServerBuero=(Array.isArray(d.contacts)?d.contacts:[]).map(x=>Object.assign({},x.data,{id:x.id}));}else if(!Array.isArray(baServerBuero))baServerBuero=[];}catch(_e){if(!Array.isArray(baServerBuero))baServerBuero=[];}
}
window.__baLoadServerBuero=baLoadServerBuero;
window.__baModernContacts=()=>baBueroSource().map(c=>({...c,__buero:true}));
window.__baModernApply=function(c){baServerBuero=baServerBuero||[];const i=baServerBuero.findIndex(x=>x.id===c.id);if(i>=0)baServerBuero[i]={...c};else baServerBuero.push({...c});};
window.__baModernSaveLocal=async function(c){const s=baStore(),i=s.contacts.findIndex(x=>x.id===c.id);if(i>=0)s.contacts[i]={...c};else s.contacts.push({...c});localStorage.setItem(BA_KEY,JSON.stringify(s));};
window.__baModernDelete=async function(id){if(baOnline())baServerBuero=(baServerBuero||[]).filter(c=>c.id!==id);else{const s=baStore();s.contacts=s.contacts.filter(c=>c.id!==id);baSave(s);}};

// ---- Aggregation aller Fall-Kontakte ----
function pushCaseContacts(out,caseId,label,archived,contacts){
  if(!Array.isArray(contacts))return;
  contacts.forEach(c=>{if(c&&(c.role||c.institution||c.lastName||c.firstName))out.push({c,caseId:caseId||label||'',caseLabel:label||'',archived:!!archived});});
}
function collectRaw(){
  const out=[];const seenCases=new Set();
  try{
    if(window.__onlineCaseCache&&window.__onlineCaseCache.size){
      window.__onlineCaseCache.forEach((entry,id)=>{seenCases.add(id);const data=entry&&entry.data;pushCaseContacts(out,id,entry&&entry.label,false,data&&data.contacts);});
    }
  }catch(_e){}
  try{
    (window.caseRegistry||[]).forEach(e=>{if(seenCases.has(e.id))return;seenCases.add(e.id);const cd=e.state&&e.state.caseData;pushCaseContacts(out,e.id,e.label,e.archived,cd&&cd.contacts);});
  }catch(_e){}
  // aktiver Fall (falls nicht bereits erfasst)
  try{
    const active=window.__activeServerCaseId||'';
    if(typeof state!=='undefined'&&state&&state.caseData&&Array.isArray(state.caseData.contacts)){
      const lbl=(window.caseLabelOf?window.caseLabelOf(state):(typeof fullName==='function'?fullName():''))||'Aktueller Fall';
      if(!active||!seenCases.has(active))pushCaseContacts(out,active||lbl,lbl,false,state.caseData.contacts);
    }
  }catch(_e){}
  return out;
}
// Aggregierte, zusammengeführte Einträge: [{key, contact, caseRefs:[{caseId,caseLabel,archived}], merged, mergeId, buero}]
function baCollect(){
  const raw=collectRaw();
  const store=baStore();
  // key -> mergeId map
  const keyToMerge={};
  store.merges.forEach(m=>{(m.keys||[]).forEach(k=>{keyToMerge[k]=m.id;});});
  const mergeById={};store.merges.forEach(m=>mergeById[m.id]=m);
  const map=new Map();
  raw.forEach(({c,caseId,caseLabel,archived})=>{
    const k=baKey(c);
    const mid=keyToMerge[k];
    const id=mid?('merge:'+mid):('k:'+k);
    if(!map.has(id)){
      const base=mid?(mergeById[mid].canonical||c):c;
      map.set(id,{key:id,contact:Object.assign({},base),caseRefs:[],merged:!!mid,mergeId:mid||'',buero:false,_seen:new Set()});
    }
    const e=map.get(id);
    const refKey=caseId+'|'+caseLabel;
    if(caseLabel&&!e._seen.has(refKey)){e._seen.add(refKey);e.caseRefs.push({caseId,caseLabel,archived});}
  });
  // Büro-eigene Kontakte (online aus dem geteilten Server-Speicher, lokal aus localStorage)
  baBueroSource().forEach(c=>{const id='buero:'+(c.id||baKey(c));map.set(id,{key:id,contact:Object.assign({},c),caseRefs:(c.caseRefs||[]).map(l=>({caseId:'',caseLabel:l,archived:false})),merged:false,mergeId:'',buero:true,_seen:new Set()});});
  const arr=[...map.values()];
  arr.forEach(e=>{delete e._seen;});
  arr.sort((a,b)=>baName(a.contact).localeCompare(baName(b.contact),'de'));
  return arr;
}
// Für den Excel-Export: flache Zeilen
window.__baCollectRows=function(){
  try{return baCollect().map(e=>Object.assign({},e.contact,{__cases:e.caseRefs.map(r=>r.caseLabel).filter(Boolean).join('; '),__mergeId:e.mergeId||''}));}catch(_e){return [];}
};
// Für die büroweite Ansicht IM HAUPT-ADRESSBUCH (Nutzerwunsch: über die Fall-Dropdown erreichbar,
// „Büroweit" als erster Eintrag – kein separater Button). Flache Zeilen inkl. Herkunftsfall/-label.
window.__baWideRows=function(){
  // __caseId bestimmt beim „Bearbeiten" aus der büroweiten Ansicht das SCHREIBZIEL. Ist derselbe Kontakt
  // in mehreren Fällen (baCollect fasst identische zusammen), bevorzuge den GEÖFFNETEN Fall, falls er
  // dazugehört – sonst landete die Änderung in der Kopie des zufällig zuerst eingesammelten Falls, statt
  // über den vollen Fall-Editor des aktiven Falls zu laufen (Nutzer bearbeitet ja meist „seinen" Fall).
  const active=String(window.__activeServerCaseId||'');
  try{return baCollect().map(e=>{
    const refs=(e.caseRefs||[]);
    const chosen=(active&&refs.some(r=>String(r.caseId||'')===active))?active:((refs[0]&&refs[0].caseId)||'');
    const source=!e.buero&&chosen?collectRaw().find(r=>String(r.caseId)===String(chosen)&&baKey(r.c)===baKey(e.contact)):null;
    return Object.assign({},source?.c||e.contact,{__cases:refs.map(r=>r.caseLabel).filter(Boolean).join('; '),__caseId:e.buero?'':chosen,__buero:!!e.buero,__wideKey:e.key,__viewMergeId:e.mergeId||''});
  });}catch(_e){return [];}
};

// ---- Zustand des Menüs ----
let baEntries=[], baSel=new Set(), baFilterCase='__all', baFilterStatus='all', baQuery='';
function caseOptions(){
  const s=new Set();baEntries.forEach(e=>e.caseRefs.forEach(r=>{if(r.caseLabel)s.add(r.caseLabel);}));
  return [...s].sort((a,b)=>a.localeCompare(b,'de'));
}
function visible(){
  const q=baNorm(baQuery);
  return baEntries.filter(e=>{
    if(baFilterCase==='__buero'){if(!e.buero)return false;}
    else if(baFilterCase!=='__all'){if(!e.caseRefs.some(r=>r.caseLabel===baFilterCase))return false;}
    if(baFilterStatus!=='all'){const st=String(e.contact.status||'').toLowerCase();const active=st==='aktiv'||st==='';if(baFilterStatus==='active'&&!active)return false;if(baFilterStatus==='ended'&&active)return false;}
    if(q){const hay=baNorm([baName(e.contact),e.contact.role,baAddr(e.contact),e.contact.email,e.contact.phone,e.caseRefs.map(r=>r.caseLabel).join(' ')].join(' '));if(!hay.includes(q))return false;}
    return true;
  });
}
function cardHTML(e){
  const st=String(e.contact.status||'').toLowerCase();const active=st==='aktiv'||st==='';
  const refs=e.caseRefs.map(r=>`<span class="ba-caseref ${r.archived?'ba-ended':''}">${esc(r.caseLabel)}</span>`).join('');
  const sub=[e.contact.role,baAddr(e.contact),e.contact.email,e.contact.phone].filter(Boolean).join(' · ');
  return `<div class="ba-card ${e.buero?'ba-buero':''} ${e.merged?'ba-merged':''}">
    <input type="checkbox" ${baSel.has(e.key)?'checked':''} onchange="window.__baToggle('${att(e.key)}',this.checked)">
    <div class="ba-main"><span class="ba-name">${esc(baName(e.contact))}${active?'':' <span style="font-weight:500;color:#8a6a5c;font-size:11px">(beendet)</span>'}${e.merged?' <span style="color:#6a3fa0;font-size:11px">· zusammengeführt</span>':''}${e.buero?' <span style="color:#1f7a72;font-size:11px">· Büro-Kontakt</span>':''}</span>
    <span class="ba-sub">${esc(sub)}</span>${refs?`<div class="ba-cases">${refs}</div>`:''}</div>
    <div class="ba-cardact">${e.buero?`<button class="ba-mini" onclick="window.__baEditBuero('${att(e.contact.id||'')}')">Bearbeiten</button><button class="ba-mini" onclick="window.__baDelBuero('${att(e.contact.id||'')}')">Löschen</button>`:''}${e.merged?`<button class="ba-mini" title="Zusammenführung aufheben" onclick="window.__baUnmerge('${att(e.mergeId)}')">Trennen</button>`:''}</div>
  </div>`;
}
// Büro-eigene Kontakte bearbeiten – seit 2026-07-17 über den EINHEITLICHEN Editor (__baUniEditorOpen,
// s. u.), dieselbe Maske wie der Fall-Editor „Kontakt bearbeiten". Die frühere schmale Feldliste
// (BA_EDIT_FIELDS) ist damit entfallen; der Feldsatz steht in BA_UNI_FIELDS.
/* Rücksprung des Büro-Kontakt-Editors je nach EINSTIEGSORT: origin 'ab' = Haupt-Adressbuch
   (büroweite Ansicht bleibt über window.__abBueroWide erhalten), sonst das Büro-Menü
   („Duplikate & Kontakte zusammenführen"). Vorher landete man aus dem Adressbuch kommend
   immer im Büro-Menü. __baBack wird hier mitgelöscht: beim Speichern-Pfad läuft der
   Rücksprung NICHT über den closeModal-Wrapper, der sonst leergeräumt hätte – ein stehen
   gebliebener __baBack würde das nächste „Schließen" des Ziels erneut umleiten statt schließen. */
let baEditOrigin='';
function baEditReturn(){
  const ziel=baEditOrigin;baEditOrigin='';window.__baBack=null;
  if(ziel==='ab'&&typeof window.showImportedAddressbook==='function'){window.showImportedAddressbook();return;}
  openBueroAddressModal();
}
/* Vorschlagslisten wie im Fall-Kontakt-Editor (fincombo: data-combo-Attribut + __finComboData-Schlüssel,
   der globale focusin-Listener übernimmt den Rest). Büro-Kontakte haben KEINE Excel-Kategorie, daher
   Vereinigung über alle Kategorien der Referenzlisten (global-lexikalische consts aus dem Block
   „addressbook-editor-reference-data"); PLZ/Ort aus den Stammdaten-Wertelisten; Institution/Rolle
   zusätzlich aus den bereits vorhandenen Kontakten büroweit. Freitext bleibt überall möglich. */
const BA_COMBO={salutation:'ba_salutation',title:'ba_title',role:'ba_role',house:'sd_hausnummer',postal:'ba_postal',city:'ba_city',institution:'ba_institution',houseLetter:'ba_houseLetter',phoneArea:'ba_phoneArea',mobileArea:'ba_mobileArea',faxArea:'ba_faxArea',status:'ba_status'};
function baComboReg(){
  try{
    if(!window.__finComboData)return;
    const uniq=a=>[...new Set((a||[]).filter(v=>v!=null&&String(v).trim()!=='').map(String))];
    const sortDe=a=>a.slice().sort((x,y)=>x.localeCompare(y,'de',{sensitivity:'base'}));
    // v162 Vorrangregel (wie stammdatenSyncFinCombo): büroweit gepflegte Listen nicht überschreiben.
    const R162=window.__suggestionRegistry;
    const darf162=k=>!(R162&&typeof R162.mayOverwrite==='function')||R162.mayOverwrite(k);
    const reg=(k,vals)=>{if(!darf162('ba_'+k))return;window.__finComboData['ba_'+k]=vals.length?[['',vals]]:[];};
    const cats=(typeof ADDRESSBOOK_CATEGORIES!=='undefined')?ADDRESSBOOK_CATEGORIES:[];
    // Anrede/Titel in kuratierter Reihenfolge (wie die Excel-Dropdowns), Rest alphabetisch.
    reg('salutation',uniq(cats.flatMap(c=>c.anrede||[]).concat((typeof ADDRESSBOOK_ANREDE_DEFAULT!=='undefined')?ADDRESSBOOK_ANREDE_DEFAULT:[])));
    reg('title',uniq((typeof ADDRESSBOOK_TITEL!=='undefined')?ADDRESSBOOK_TITEL:[]));
    let rows=[];try{rows=(typeof window.__baWideRows==='function')?window.__baWideRows():[];}catch(_e){}
    reg('role',sortDe(uniq(cats.flatMap(c=>c.rolle||[]).concat(rows.map(r=>r.role)))));
    reg('institution',sortDe(uniq(rows.map(r=>r.institution))));
    const sug=window.__stammdatenSuggestions||{};
    /* v166: Quelle ist die unveraenderliche Momentaufnahme der Softwarevorgabe, die
       suggestion-registry-v1 unter window.__stammdatenSuggestSoftware ablegt. Aus
       window.__stammdatenSuggestions zu lesen war eine Rueckkopplung: dort steht, was apply() aus
       dem BUEROSTAND von sd_plz/sd_ort veroeffentlicht hat - ba_postal/ba_city schrumpften dadurch
       still mit, obwohl sie nie angefasst wurden. Faellt die Momentaufnahme aus (Baustein nicht
       geladen), gilt der bisherige Weg. */
    const soft166=window.__stammdatenSuggestSoftware||{};
    reg('postal',uniq((Array.isArray(soft166.plz)&&soft166.plz.length)?soft166.plz:sug.plz));
    reg('city',uniq((Array.isArray(soft166.ort)&&soft166.ort.length)?soft166.ort:sug.ort));
    // Gleiche Referenzlisten wie im Fall-Editor: Hausbuchstabe, Orts-/Mobilvorwahlen, Statuswerte.
    reg('houseLetter',uniq((typeof ADDRESSBOOK_HAUSBUCHSTABE!=='undefined')?ADDRESSBOOK_HAUSBUCHSTABE:[]));
    reg('phoneArea',uniq((typeof ADDRESSBOOK_FESTNETZVORWAHL!=='undefined')?ADDRESSBOOK_FESTNETZVORWAHL:[]));
    reg('faxArea',uniq((typeof ADDRESSBOOK_FESTNETZVORWAHL!=='undefined')?ADDRESSBOOK_FESTNETZVORWAHL:[]));
    reg('mobileArea',uniq((typeof ADDRESSBOOK_MOBILVORWAHL!=='undefined')?ADDRESSBOOK_MOBILVORWAHL:[]));
    reg('status',uniq(cats.flatMap(c=>c.status||[]).concat((typeof ADDRESSBOOK_STATUS_DEFAULT!=='undefined')?ADDRESSBOOK_STATUS_DEFAULT:[])));
  }catch(_e){}
}
/* v163: nach window exportieren. Bis hierher war baComboReg nur innerhalb dieser IIFE sichtbar;
   die Vorschlags-Registry prüft per typeof im EIGENEN Scope und bekam undefined - die 11 ba_*-
   Schlüssel entstanden daher nur, wenn ein Nutzer vorher das Büro-Adressbuch geöffnet hatte. */
window.baComboReg=baComboReg;
/* v163: Feldtabelle bei der Selbstprüfung anmelden. Sie prüft damit unabhängig davon, ob dieses
   Modul gerade geöffnet ist - genau das war die Lücke, durch die 11 Schlüssel unbemerkt fehlten. */
try{(window.__comboKeyDemand=window.__comboKeyDemand||{})['Büro-Adressbuch']=Object.keys(BA_COMBO).map(k=>BA_COMBO[k]);}catch(_e){}
/* ===== Einheitlicher Kontakt-Editor (Nutzerwunsch 2026-07-17): Büro-Kontakte und – fallübergreifend –
   Fall-Kontakte nutzen DIESELBE Maske wie der Fall-Editor „Kontakt bearbeiten" (Abschnitte Grunddaten/
   Anschrift/Kontakt/Referenzen, getrennte Hausnummer-/Vorwahl-Felder, gleiche CSS-Klassen
   addressbook-editor-*; die Regel #modal:has(.addressbook-editor-grid) blendet die globale Fußzeile
   aus wie dort). Der Editor des OFFENEN Falls bleibt unangetastet (Excel-Kategorie/-Zeile).
   Alle Feld-IDs heißen baE_<feld>; wer speichert, entscheidet der onSave-Callback des Aufrufers. */
const BA_UNI_FIELDS=['status','role','salutation','title','firstName','lastName','institution','street','house','houseLetter','postal','city','postbox','phoneArea','phoneNumber','mobileArea','mobileNumber','email','faxArea','faxNumber','fileNumber','processNumber','iban','bic','bankName'];
// Client-Spiegel der Server-Zerlegung (contacts-sync.splitContactFields): NUR zur Vorbefüllung des
// Editors bei Altbestand ("Musterstraße 12" / volle Rufnummer in EINEM Feld). Gespeichert wird erst
// beim Klick auf Speichern – bis dahin bleibt der Datensatz unangetastet.
function baSplitStreetC(raw){const s=String(raw||'').trim();if(!s)return null;const m=s.match(/^(.+?)[,\s]+(\d+(?:\s*[-/]\s*\d+)*)\s*([A-Za-z]?)$/);if(!m||!m[1])return null;return {street:m[1].replace(/,+$/,'').trim(),house:m[2].replace(/\s+/g,''),houseLetter:m[3]||''};}
function baSplitTelC(raw){
  let s=String(raw||'').trim();if(!s)return null;
  s=s.replace(/^(\+49|0049)[\s\-/]*/,'0');
  s=s.replace(/^0?\((0?[\d\s]+)\)[\s\-/]*/,(_m,g)=>((g.trim().startsWith('0')?g:'0'+g).replace(/\s+/g,''))+' ');
  let m=s.match(/^(0\d{1,5})[\s\-/]+([\d\s\-/]+)$/);
  if(m)return {area:m[1],number:m[2].replace(/[^\d]/g,'')};
  m=s.match(/^(015\d{2})(\d{4,})$/)||s.match(/^(01[67]\d)(\d{4,})$/);
  if(m)return {area:m[1],number:m[2]};
  return null;
}
function baUniPrefill(rec){
  const f={...(rec||{})};
  if(!String(f.house||'').trim()){const st=baSplitStreetC(f.street);if(st){f.street=st.street;f.house=st.house;if(!f.houseLetter)f.houseLetter=st.houseLetter;}}
  const tel=(fullKey,areaKey,numKey)=>{
    if(String(f[areaKey]||'').trim()||String(f[numKey]||'').trim())return;
    const full=String(f[fullKey]||'').trim();if(!full)return;
    const p=baSplitTelC(full);
    if(p){f[areaKey]=p.area;f[numKey]=p.number;}else{f[numKey]=full;} // unzerlegbar -> ganz ins Nummernfeld
  };
  tel('phone','phoneArea','phoneNumber');tel('mobile','mobileArea','mobileNumber');tel('fax','faxArea','faxNumber');
  return f;
}
let baUniCtx=null;
window.__baUniEditorOpen=function(rec,opts){
  opts=opts||{};baUniCtx={onSave:opts.onSave};
  baEditOrigin=opts.origin||'';
  window.__baBack=function(){baEditReturn();};
  baComboReg();
  const f=baUniPrefill(rec);
  const g=(k)=>att(f[k]==null?'':f[k]);
  // data-combo nur bei tatsächlich gefüllter Liste anhängen: fincombo zeigt sonst bei jedem Fokus ein
  // leeres „Kein Treffer"-Kästchen (z. B. PLZ/Ort im Lokal-Modus ohne geladene Stammdaten-Mappe).
  /* v162: das Attribut wird jetzt IMMER gesetzt. Die alte Unterdrückung war eine Notlösung gegen das
     leere „Kein Treffer"-Kästchen - darüber entscheidet seit v162 fincombo selbst (open() öffnet ohne
     Liste gar nicht erst). Vorteil: füllt das Büro die Liste später im Admin-Panel, wirkt sie sofort,
     ohne dass die Maske neu gebaut werden muss. */
  const combo=(k)=>{const key=BA_COMBO[k];return key?` data-combo="${key}" autocomplete="off"`:'';};
  // Status: Büro-Kontakte führen 'aktiv'/'beendet' (kleingeschrieben, fester Wertebereich -> Select),
  // Fall-Kontakte die Excel-Werte 'Aktiv'/'Beendet'/'Beabsichtigt' (Combobox wie im Fall-Editor).
  const statusHTML=opts.statusMode==='case'
    ?`<div><label>Status</label><input id="baE_status"${combo('status')} value="${g('status')}"></div>`
    :(()=>{const st=String(f.status||'aktiv').trim().toLowerCase();/* case-insensitiv: ein importiertes 'Beendet' (Groß) darf NICHT still als 'Aktiv' vorbelegt und beim Speichern reaktiviert werden */
      return `<div><label>Status</label><select id="baE_status"><option value="aktiv" ${st!=='beendet'?'selected':''}>Aktiv</option><option value="beendet" ${st==='beendet'?'selected':''}>Beendet</option></select></div>`;})();
  document.getElementById('modalTitle').textContent=opts.title||'Kontakt bearbeiten';
  document.getElementById('modalBody').innerHTML=`
    ${opts.note?`<div class="addressbook-editor-note${opts.mobileHideNote?' mobile-office-contact-note-v174':''}" style="margin:0 0 10px">${opts.note}</div>`:''}
    <div class="addressbook-editor-grid">
      <div class="addressbook-editor-section">Grunddaten</div>
      ${statusHTML}
      <div><label>Rolle</label><input id="baE_role"${combo('role')} value="${g('role')}"></div>
      <div><label>Anrede</label><input id="baE_salutation"${combo('salutation')} value="${g('salutation')}"></div>
      <div><label>Titel</label><input id="baE_title"${combo('title')} value="${g('title')}"></div>
      <div><label>Vorname</label><input id="baE_firstName" value="${g('firstName')}"></div>
      <div><label>Nachname</label><input id="baE_lastName" value="${g('lastName')}"></div>
      <div class="wide"><label>Institution</label><input id="baE_institution"${combo('institution')} value="${g('institution')}"></div>
      <div class="addressbook-editor-section">Anschrift</div>
      <div><label>Straße</label><input id="baE_street" value="${g('street')}"></div>
      <div style="display:grid;grid-template-columns:1fr 90px;gap:8px"><div><label>Hausnummer</label><input id="baE_house"${combo('house')} value="${g('house')}"></div><div><label>Zusatz</label><input id="baE_houseLetter"${combo('houseLetter')} value="${g('houseLetter')}"></div></div>
      <div><label>PLZ</label><input id="baE_postal"${combo('postal')} value="${g('postal')}"></div>
      <div><label>Ort</label><input id="baE_city"${combo('city')} value="${g('city')}"></div>
      <div><label>Postfach</label><input id="baE_postbox" value="${g('postbox')}"></div>
      <div class="addressbook-editor-section">Kontakt</div>
      <div style="display:grid;grid-template-columns:110px 1fr;gap:8px"><div><label>Vorwahl</label><input id="baE_phoneArea"${combo('phoneArea')} value="${g('phoneArea')}"></div><div><label>Telefon</label><input id="baE_phoneNumber" value="${g('phoneNumber')}"></div></div>
      <div style="display:grid;grid-template-columns:110px 1fr;gap:8px"><div><label>Vorwahl Mobil</label><input id="baE_mobileArea"${combo('mobileArea')} value="${g('mobileArea')}"></div><div><label>Mobil</label><input id="baE_mobileNumber" value="${g('mobileNumber')}"></div></div>
      <div><label>E-Mail</label><input id="baE_email" type="email" value="${g('email')}"></div>
      <div style="display:grid;grid-template-columns:110px 1fr;gap:8px"><div><label>Vorwahl Fax</label><input id="baE_faxArea"${combo('faxArea')} value="${g('faxArea')}"></div><div><label>Fax</label><input id="baE_faxNumber" value="${g('faxNumber')}"></div></div>
      <div class="addressbook-editor-section">Referenzen</div>
      <div><label>Aktenzeichen</label><input id="baE_fileNumber" value="${g('fileNumber')}"></div>
      <div><label>Vorgangsnummer</label><input id="baE_processNumber" value="${g('processNumber')}"></div>
      <div><label>Bankverbindung (IBAN)</label><input id="baE_iban" value="${g('iban')}"></div>
      <div><label>Bankverbindung (BIC)</label><input id="baE_bic" value="${g('bic')}"></div>
      <div class="wide"><label>Bankname</label><input id="baE_bankName" value="${g('bankName')}"></div>
    </div>
    <div class="button-row doc-info-actions"><button class="btn secondary" onclick="closeModal()">Abbrechen</button><button class="btn" onclick="window.__baUniSubmit()">Speichern</button></div>`;
  document.getElementById('modal').classList.remove('hidden');
  window.__mobileUI?.adoptContactForm();
};
// Formular auslesen + zusammengesetzte Rufnummern im Fall-Format ("Vorwahl/Nummer") neu aufbauen –
// exakt die Konvention von saveAddressbookContact (rec.phone=[area,number].join('/')).
function baUniRead(){
  const vals={};
  BA_UNI_FIELDS.forEach(k=>{const el=document.getElementById('baE_'+k);vals[k]=el?el.value.trim():'';});
  vals.phone=[vals.phoneArea,vals.phoneNumber].filter(Boolean).join('/');
  vals.mobile=[vals.mobileArea,vals.mobileNumber].filter(Boolean).join('/');
  vals.fax=[vals.faxArea,vals.faxNumber].filter(Boolean).join('/');
  return vals;
}
window.__baUniSubmit=async function(){
  if(document.querySelector('.mobile-contact-form')&&baUniCtx){
    const ctx=baUniCtx;if(ctx.busy)return;ctx.busy=true;
    try{await ctx.onSave(baUniRead());if(baUniCtx===ctx)baUniCtx=null;window.__mobileUI?.acceptContactForm()}
    catch(error){toast(error.message||'Speichern fehlgeschlagen.')}
    finally{ctx.busy=false}
    return;
  }
  if(!baUniCtx||typeof baUniCtx.onSave!=='function')return;
  const vals=baUniRead();const cb=baUniCtx.onSave;baUniCtx=null;
  try{const r=cb(vals);if(r&&typeof r.catch==='function')r.catch(e=>toast((e&&e.message)||'Speichern fehlgeschlagen.'));}
  catch(e){toast((e&&e.message)||'Speichern fehlgeschlagen.');}
};
window.__baEditBuero=function(id,origin){
  const c=baBueroSource().find(x=>x.id===id)||{id,status:'aktiv'};
  window.__baUniEditorOpen(c,{
    title:'Büro-Kontakt bearbeiten',
    note:'Büro-eigener Kontakt (keinem Fall zugeordnet). Wird im Büro-Adressbuch geführt und in der Büroorganisations-Excel gesichert.',
    mobileHideNote:true,
    statusMode:'buero',origin,
    onSave:function(vals){return window.__baSaveBuero(id,vals);}
  });
};
window.__baSaveBuero=async function(id,vals){
  vals=vals||baUniRead();
  if(baOnline()&&document.querySelector('.mobile-contact-form')){
    const current=(baServerBuero||[]).find(c=>c.id===id),isNew=!current||current.__unsaved;
    const next={...current};BA_UNI_FIELDS.concat(['phone','mobile','fax']).forEach(k=>next[k]=vals[k]||'');next.status=next.status||'aktiv';
    const {id:omitId,__unsaved:omitUnsaved,...data}=next;
    const response=await fetch(isNew?'/api/office-contacts':`/api/office-contacts/${encodeURIComponent(id)}`,{method:isNew?'POST':'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});
    if(!response.ok)throw new Error('Büro-Kontakt konnte nicht gespeichert werden. Bitte erneut versuchen.');
    const result=await response.json().catch(()=>({}));next.id=result.id||id;delete next.__unsaved;
    const index=(baServerBuero||[]).findIndex(c=>c.id===id);if(index>=0)baServerBuero[index]=next;else(baServerBuero||=[]).push(next);
    window.__mobileUI?.acceptContactForm();reloadAndRender();baEditReturn();toast('Büro-Kontakt gespeichert.');return;
  }
  const felder=BA_UNI_FIELDS.concat(['phone','mobile','fax']);
  if(baOnline()){
    baServerBuero=Array.isArray(baServerBuero)?baServerBuero:[];
    let c=baServerBuero.find(x=>x.id===id);
    const isNew=!c||c.__unsaved;
    if(!c){c={id:id||newId(),caseRefs:[]};baServerBuero.push(c);}
    felder.forEach(k=>{c[k]=vals[k]||'';});
    if(!c.status)c.status='aktiv';
    delete c.__unsaved;
    const {id:_omit,__unsaved:_o2,...data}=c;
    if(isNew){
      fetch('/api/office-contacts',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})}).then(r=>r.ok?r.json():null).then(d=>{if(d&&d.id)c.id=d.id;}).catch(()=>{});
    }else{
      fetch(`/api/office-contacts/${encodeURIComponent(c.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})}).catch(()=>{});
    }
    reloadAndRender();baEditReturn();toast('Büro-Kontakt gespeichert.');
    return;
  }
  const store=baStore();let c=store.contacts.find(x=>x.id===id);
  if(!c){c={id:id||newId(),caseRefs:[]};store.contacts.push(c);}
  felder.forEach(k=>{c[k]=vals[k]||'';});
  if(!c.status)c.status='aktiv';
  baSave(store);reloadAndRender();baEditReturn();toast('Büro-Kontakt gespeichert.');
};
window.__baDelBuero=function(id){
  if(!confirm('Diesen Büro-Kontakt löschen?'))return;
  if(baOnline()){
    baServerBuero=Array.isArray(baServerBuero)?baServerBuero:[];
    const c=baServerBuero.find(x=>x.id===id);
    baServerBuero=baServerBuero.filter(x=>x.id!==id);
    if(c&&!c.__unsaved)fetch(`/api/office-contacts/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'}).catch(()=>{});
    reloadAndRender();toast('Büro-Kontakt gelöscht.');
    return;
  }
  const store=baStore();store.contacts=store.contacts.filter(x=>x.id!==id);baSave(store);reloadAndRender();toast('Büro-Kontakt gelöscht.');
};
// Kanonische Felder eines büroeigenen (fall-unabhängigen) Kontakts – für Export/Import in der
// Datenadministration (Büro-Adressbuch als eigene Excel/JSON-Karte). Die alten Spalten bleiben in
// ihrer Reihenfolge (bestehende Sicherungen), die mit dem einheitlichen Editor (2026-07-17)
// hinzugekommenen getrennten/neuen Felder werden HINTEN angehängt (Import mappt über Kopfzeilen/Keys).
const BA_EXPORT_FIELDS=['salutation','title','firstName','lastName','institution','role','street','house','postal','city','phone','mobile','email','fax','status','houseLetter','postbox','phoneArea','phoneNumber','mobileArea','mobileNumber','faxArea','faxNumber','fileNumber','processNumber','iban','bic','bankName'];
window.__baBueroFields=function(){return BA_EXPORT_FIELDS.slice();};
// Büroeigene Kontakte als flache Objekte (Online: geteilter Server-Speicher, Lokal: Browser).
window.__baBueroContacts=async function(){
  try{if(baOnline()&&typeof baLoadServerBuero==='function')await baLoadServerBuero();}catch(_e){}
  return baBueroSource().map(c=>{const o={};BA_EXPORT_FIELDS.forEach(k=>o[k]=String(c[k]==null?'':c[k]));o.id=c.id||'';return o;});
};
/* Headless-Ändern/-Löschen büroeigener Kontakte – für den Posteingang. Gegenstück zu __baDelBuero
   (~47017), das für die Adressbuch-ANSICHT gebaut ist: eigenes confirm() + reloadAndRender() + toast.
   Beides passt im Posteingang nicht (dort prüft der Nutzer über Häkchen/Übernehmen, und ein Re-Render
   der Adressbuch-Ansicht wäre falsch). Der Server kann beides längst: PUT/DELETE /api/office-contacts/:id
   (routes/office-contacts.js) – hier fehlte nur die Verdrahtung. Rückgabe true = geschrieben. */
window.__baDeleteBueroContact=async function(id){
  id=String(id||'').trim(); if(!id)return false;
  if(baOnline()){
    try{if(typeof baLoadServerBuero==='function')await baLoadServerBuero();}catch(_e){}
    baServerBuero=Array.isArray(baServerBuero)?baServerBuero:[];
    const c=baServerBuero.find(x=>String(x.id)===id);
    if(!c)return false;
    if(!c.__unsaved){
      try{const r=await fetch(`/api/office-contacts/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});if(!r.ok)return false;}catch(_e){return false}
    }
    baServerBuero=baServerBuero.filter(x=>String(x.id)!==id);
    return true;
  }
  const store=baStore();const before=(store.contacts||[]).length;
  store.contacts=(store.contacts||[]).filter(x=>String(x.id)!==id);
  if(store.contacts.length===before)return false;
  baSave(store);return true;
};
window.__baUpdateBueroContact=async function(id,rec){
  id=String(id||'').trim(); if(!id||!rec)return false;
  // Nur die kanonischen Felder und nur NICHT-leere Werte übernehmen (ein Vorschlag füllt selten alles –
  // vorhandene Angaben dürfen dadurch nicht gelöscht werden).
  const patch={};BA_EXPORT_FIELDS.forEach(k=>{const v=String(rec[k]==null?'':rec[k]).trim();if(v)patch[k]=v;});
  if(baOnline()){
    try{if(typeof baLoadServerBuero==='function')await baLoadServerBuero();}catch(_e){}
    baServerBuero=Array.isArray(baServerBuero)?baServerBuero:[];
    const c=baServerBuero.find(x=>String(x.id)===id);
    if(!c)return false;
    Object.assign(c,patch);
    if(!c.__unsaved){
      const data={};BA_EXPORT_FIELDS.forEach(k=>data[k]=String(c[k]==null?'':c[k]));
      try{const r=await fetch(`/api/office-contacts/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});if(!r.ok)return false;}catch(_e){return false}
    }
    return true;
  }
  const store=baStore();const c=(store.contacts||[]).find(x=>String(x.id)===id);
  if(!c)return false;
  Object.assign(c,patch);baSave(store);return true;
};
// Büroeigene Kontakte importieren (additiv, Duplikate nach Name+Institution+E-Mail übersprungen).
window.__baImportBueroContacts=async function(list){
  list=Array.isArray(list)?list:[];
  const clean=list.map(c=>{const o=window.__abVcardCodec.clean(c||{});window.__abValidateImport?.(o);if(!o.status)o.status='aktiv';return o;}).filter(o=>o.institution||o.lastName||o.firstName||o.email);
  const keyOf=c=>baNorm([c.firstName,c.lastName,c.institution,c.email].join('|'));
  let added=0,skipped=0;
  if(baOnline()){
    if(typeof baLoadServerBuero==='function')await baLoadServerBuero();
    const existing=new Set((Array.isArray(baServerBuero)?baServerBuero:[]).map(keyOf));
    for(const c of clean){
      if(existing.has(keyOf(c))){skipped++;continue;}
      try{const r=await fetch('/api/office-contacts',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:c})});if(r.ok){added++;existing.add(keyOf(c));}else skipped++;}catch(_e){skipped++;}
    }
    try{await baLoadServerBuero();}catch(_e){}
  }else{
    const store=baStore(),existing=new Map(store.contacts.map(c=>[keyOf(c),c.id])),sourceIds=new Map(),pending=[];
    for(const c of clean){
      const duplicate=existing.get(keyOf(c)),id=duplicate||newId(),source=list.find(r=>keyOf(r)===keyOf(c))?._vcardSourceId;
      if(source)sourceIds.set(source,id);
      if(duplicate){skipped++;continue;}
      const next={id,caseRefs:[],...c};pending.push(next);existing.set(keyOf(c),id);added++;
    }
    for(const c of pending){if(c.substituteContactId&&sourceIds.has(c.substituteContactId))c.substituteContactId=sourceIds.get(c.substituteContactId);store.contacts.push(c)}
    baSave(store);
  }
  try{if(typeof baEntries!=='undefined'&&document.getElementById('baList'))reloadAndRender();}catch(_e){}
  return {added,skipped,total:clean.length};
};
function render(){
  const listEl=document.getElementById('baList');if(!listEl)return;
  const vis=visible();
  document.getElementById('baCount').textContent=`${vis.length} von ${baEntries.length} Kontakten · ${baSel.size} ausgewählt`;
  listEl.innerHTML=vis.length?vis.map(cardHTML).join(''):'<div class="ba-empty">Keine Kontakte für die aktuelle Auswahl. Kontakte stammen aus allen geladenen Fällen – bitte ggf. Fälle laden oder den Filter zurücksetzen.</div>';
  const cs=document.getElementById('baCaseSel');
  if(cs&&cs.dataset.built!=='1'){cs.innerHTML='<option value="__all">Alle Fälle</option><option value="__buero">Nur Büro-Kontakte</option>'+caseOptions().map(l=>`<option value="${att(l)}">${esc(l)}</option>`).join('');cs.value=baFilterCase;cs.dataset.built='1';}
}
window.__baToggle=function(key,on){if(on)baSel.add(key);else baSel.delete(key);const c=document.getElementById('baCount');if(c)c.textContent=`${visible().length} von ${baEntries.length} Kontakten · ${baSel.size} ausgewählt`;};
window.__baSelectAll=function(on){const vis=visible();if(on)vis.forEach(e=>baSel.add(e.key));else vis.forEach(e=>baSel.delete(e.key));render();};
window.__baSearch=function(v){baQuery=v;render();};
window.__baScope=function(v){baFilterCase=v;render();};
window.__baStatus=function(v){baFilterStatus=v;render();};

// ---- Zusammenführen ----
function entryByKey(k){return baEntries.find(e=>e.key===k);}
function sourceKeysOf(entry){
  // die realen Kontakt-Schlüssel, die zu diesem Eintrag gehören (für die Merge-Zuordnung)
  if(entry.mergeId){const m=baStore().merges.find(x=>x.id===entry.mergeId);return m?(m.keys||[]).slice():[];}
  if(entry.buero)return [];
  const kk=entry.key.startsWith('k:')?entry.key.slice(2):baKey(entry.contact);
  return [kk];
}
window.__baMergeSelected=function(){
  const chosen=[...baSel].map(entryByKey).filter(Boolean);
  if(chosen.length<2){toast('Bitte mindestens zwei Kontakte auswählen, um sie zusammenzuführen.');return;}
  openMergeDialog(chosen,'list');
};
function openMergeDialog(entries,origin){
  // Kandidatenwerte je Feld
  const cont=entries.map(e=>e.contact);
  function optsFor(f){const vals=[...new Set(cont.map(c=>String(c[f]==null?'':c[f]).trim()).filter(Boolean))];return vals;}
  const rows=FIELDS.map(f=>{const vals=optsFor(f);const sel=vals[0]||'';
    return `<div class="lbl">${esc(FIELD_LABELS[f])}</div><div>${vals.length>1?`<select data-mf="${f}">${vals.map(v=>`<option value="${att(v)}">${esc(v)}</option>`).join('')}<option value="__custom">– eigener Wert –</option></select>`:`<input data-mf="${f}" value="${att(sel)}">`}</div>`;
  }).join('');
  const caseRefs=[...new Set(entries.flatMap(e=>e.caseRefs.map(r=>r.caseLabel)).filter(Boolean))];
  document.getElementById('modalTitle').textContent='Kontakte zusammenführen';
  document.getElementById('modalBody').innerHTML=`<div class="ba-view ba-merge"><p style="font-size:12.5px;color:var(--muted);margin:0 0 8px">${entries.length} Kontakte werden zu EINEM zusammengeführt. Wählen Sie je Feld den zu übernehmenden Wert. Fälle: ${esc(caseRefs.join(', ')||'—')}.</p>
    <div class="ba-merge-grid">${rows}</div>
    <div class="button-row" style="margin-top:12px"><button class="btn" onclick="window.__baDoMerge()">Zusammenführen</button></div></div>`;
  document.getElementById('modal').classList.remove('hidden');
  // Rücksprungziel je nach Herkunft: aus dem Duplikate-Analysten zurück in den Analysten, sonst ins Adressbuch.
  window.__baBack=(origin==='dedup')?function(){window.__baFindDuplicates();}:function(){openBueroAddressModal();};
  window.__baPendingMerge={entries,caseRefs,origin:origin||'list'};
}
window.__baDoMerge=function(){
  const pm=window.__baPendingMerge;if(!pm)return;
  const canonical={};
  document.querySelectorAll('.ba-merge-grid [data-mf]').forEach(el=>{const f=el.getAttribute('data-mf');let v=el.value;if(v==='__custom')v=prompt('Wert für '+FIELD_LABELS[f]+':','')||'';canonical[f]=v;});
  // alle Quell-Schlüssel sammeln
  const keys=[...new Set(pm.entries.flatMap(sourceKeysOf))].filter(Boolean);
  const store=baStore();
  // vorhandene Merges, die Überschneidung haben, entfernen (werden vereinigt)
  const overlap=store.merges.filter(m=>(m.keys||[]).some(k=>keys.includes(k)));
  overlap.forEach(m=>{(m.keys||[]).forEach(k=>{if(!keys.includes(k))keys.push(k);});});
  store.merges=store.merges.filter(m=>!overlap.includes(m));
  store.merges.push({id:newId(),keys,canonical,caseRefs:pm.caseRefs});
  baSave(store);
  const origin=(pm&&pm.origin)||'list';
  window.__baPendingMerge=null;baSel.clear();
  // Rücksprung: aus dem Duplikate-Analysten zurück in den Analysten (mit aktualisierten Gruppen),
  // bei manueller Zusammenführung zurück ins Büro-Adressbuch. (reloadAndRender allein schlägt fehl,
  // da das Merge-Formular #baList ersetzt hat.)
  if(origin==='dedup'){baEntries=baCollect();window.__baFindDuplicates();}
  else openBueroAddressModal();
  toast('Kontakte zusammengeführt.');
};
window.__baUnmerge=function(mergeId){const store=baStore();store.merges=store.merges.filter(m=>m.id!==mergeId);baSave(store);baSel.clear();reloadAndRender();toast('Zusammenführung aufgehoben.');};
window.__baReopen=function(){openBueroAddressModal();};

// ---- Doppelte finden ----
function dupSignature(c){
  const inst=baNorm(c.institution||(c.lastName+' '+c.firstName));
  const plz=String(c.postal||'').replace(/\D/g,'').slice(0,5);
  return inst+'|'+plz;
}
window.__baFindDuplicates=function(){
  const groups={};
  baEntries.forEach(e=>{const sig=dupSignature(e.contact);if(!sig.replace('|',''))return;(groups[sig]=groups[sig]||[]).push(e);});
  const dupGroups=Object.values(groups).filter(g=>g.length>1);
  document.getElementById('modalTitle').textContent='Doppelte Kontakte';
  window.__baBack=function(){openBueroAddressModal();};
  if(!dupGroups.length){document.getElementById('modalBody').innerHTML='<div class="ba-view"><div class="ba-hint">Es wurden keine wahrscheinlichen Doppelten gefunden (Vergleich über Institution/Name + PLZ). Identische Kontakte aus mehreren Fällen sind bereits automatisch zusammengefasst.</div><div class="button-row"><button class="btn secondary" onclick="window.__baReopen()">Zurück</button></div></div>';document.getElementById('modal').classList.remove('hidden');return;}
  const html=dupGroups.map((g,gi)=>{
    const items=g.map(e=>`<label style="display:flex;align-items:center;gap:8px;padding:3px 0;font-size:12.5px"><input type="checkbox" class="ba-dupchk" data-g="${gi}" data-key="${att(e.key)}" checked><span><strong>${esc(baName(e.contact))}</strong> – ${esc(baAddr(e.contact))} <span style="color:#8794a1">(${esc(e.caseRefs.map(r=>r.caseLabel).join(', ')||'—')})</span></span></label>`).join('');
    return `<div class="ba-dup-group"><h5>Gruppe ${gi+1} (${g.length})</h5>${items}<div style="margin-top:5px"><button class="ba-btn primary" onclick="window.__baMergeGroup(${gi})">Diese Gruppe zusammenführen</button></div></div>`;
  }).join('');
  document.getElementById('modalBody').innerHTML=`<div class="ba-view"><div class="ba-hint">${dupGroups.length} mögliche Doppel-Gruppe(n) gefunden. Häkchen entfernen, um einzelne Kontakte auszunehmen, dann „zusammenführen".</div>${html}<div class="button-row" style="margin-top:10px"><button class="btn secondary" onclick="window.__baReopen()">Zurück zum Adressbuch</button></div></div>`;
  document.getElementById('modal').classList.remove('hidden');
};
window.__baMergeGroup=function(gi){
  const keys=[...document.querySelectorAll('.ba-dupchk[data-g="'+gi+'"]')].filter(c=>c.checked).map(c=>c.getAttribute('data-key'));
  const entries=keys.map(entryByKey).filter(Boolean);
  if(entries.length<2){toast('Bitte mindestens zwei Kontakte in der Gruppe belassen.');return;}
  openMergeDialog(entries,'dedup');
};

// ---- Büro-Kontakt hinzufügen ----
window.__baAddBuero=function(origin){
  /* KEIN Vorab-Rohling mehr im Store: der Editor rendert über seinen {id,status:'aktiv'}-Rückfall,
     und __baSaveBuero legt beim Speichern selbst an (online: isNew→POST, lokal: push). Vorher blieb
     bei „Abbrechen"/„Schließen" ein leerer Kontakt zurück (lokal sogar dauerhaft gespeichert). */
  window.__baEditBuero(newId(),origin);
};

// ---- Serienbrief ----
// Vorlagen für typische bürobezogene Dokumente (Serienbriefe). Recherche BtOG 2023 / Praxis:
// - Übersendung der Betreuungsliste/-übersicht (regelmäßige Meldung ans Betreuungsgericht/-behörde)
// - Änderungsanzeige an die Stammbehörde (§ 25 BtOG: Anschrift, Erreichbarkeit, Büro-/Personalstruktur)
// - allgemeiner Bürobrief (frei). Registrierung/Sachkunde/Haftpflicht sind Nachweise gegenüber der
//   Stammbehörde und werden hier als Anschreiben-Vorlage angeboten.
const BA_TEMPLATES=[
  {name:'– frei –',subject:'',body:'Sehr geehrte Damen und Herren,\n\n'},
  {name:'Übersendung der Betreuungsübersicht/Betreuungsliste',subject:'Übersendung der Betreuungsübersicht zum {Datum}',body:'Sehr geehrte Damen und Herren,\n\nanliegend übersende ich die aktuelle Übersicht der von mir geführten Betreuungen mit Stand {Datum}.\n\nFür Rückfragen stehe ich gerne zur Verfügung.\n\nMit freundlichen Grüßen'},
  {name:'Änderungsanzeige an die Stammbehörde (§ 25 BtOG)',subject:'Änderungsanzeige nach § 25 BtOG',body:'Sehr geehrte Damen und Herren,\n\nhiermit zeige ich gemäß § 25 BtOG folgende Änderung(en) meiner registrierungsrelevanten Angaben an:\n\n- [Anschrift / Erreichbarkeit / Büro- bzw. Personalstruktur / Sonstiges]:\n\nUm Aktualisierung im Betreuerregister wird gebeten.\n\nMit freundlichen Grüßen'},
  {name:'Allgemeiner Bürobrief',subject:'',body:'Sehr geehrte Damen und Herren,\n\n'}
];
window.__baSerienbrief=function(){
  const chosen=[...baSel].map(entryByKey).filter(Boolean);
  const targets=chosen.length?chosen:visible();
  if(!targets.length){toast('Keine Empfänger ausgewählt.');return;}
  const office=(function(){try{return (window.__officeProfileCache&&window.__officeProfileCache.profile)||{};}catch(_e){return {};}})();
  document.getElementById('modalTitle').textContent='Serienbrief / Bürobrief';
  window.__baBack=function(){openBueroAddressModal();};
  document.getElementById('modalBody').innerHTML=`<div class="ba-view ba-serien"><p style="font-size:12.5px;color:var(--muted);margin:0 0 6px">${targets.length} Empfänger${chosen.length?' (ausgewählt)':' (aktuelle Ansicht)'}. Vorlage wählen oder frei verfassen. Platzhalter werden je Empfänger ersetzt.</p>
    <label style="font-size:12px;font-weight:600;color:#43617a">Vorlage (bürobezogene Dokumente)</label>
    <select id="baSerTpl" onchange="window.__baApplyTemplate(this.value)" style="width:100%;border:1px solid #c9d3dc;border-radius:7px;padding:7px 9px;font-size:13px;box-sizing:border-box;margin:2px 0 10px">${BA_TEMPLATES.map((t,i)=>`<option value="${i}">${esc(t.name)}</option>`).join('')}</select>
    <label style="font-size:12px;font-weight:600;color:#43617a">Betreff</label>
    <input id="baSerBetreff" style="width:100%;border:1px solid #c9d3dc;border-radius:7px;padding:7px 9px;font-size:13px;box-sizing:border-box;margin:2px 0 10px" placeholder="Betreff des Bürobriefs">
    <label style="font-size:12px;font-weight:600;color:#43617a">Brieftext</label>
    <div class="ba-ph">Platzhalter: {Anrede} {Name} {Institution} {Anschrift} {Datum}</div>
    <textarea id="baSerText" placeholder="Sehr geehrte Damen und Herren,&#10;&#10;…">Sehr geehrte Damen und Herren,\n\n</textarea>
    <div class="button-row" style="margin-top:10px"><button class="btn" onclick="window.__baSerienPrint()">Serienbrief erstellen (Druckansicht)</button><button class="btn secondary" onclick="window.__baReopen()">Zurück</button></div></div>`;
  document.getElementById('modal').classList.remove('hidden');
  window.__baSerienTargets=targets;window.__baOffice=office;
};
window.__baApplyTemplate=function(i){const t=BA_TEMPLATES[+i]||BA_TEMPLATES[0];const bt=document.getElementById('baSerBetreff'),tx=document.getElementById('baSerText');if(bt)bt.value=t.subject;if(tx)tx.value=t.body;};
window.__baSerienPrint=function(){
  const targets=window.__baSerienTargets||[];const office=window.__baOffice||{};
  const betreff=(document.getElementById('baSerBetreff')||{}).value||'';
  const body=(document.getElementById('baSerText')||{}).value||'';
  const today=new Date().toLocaleDateString('de-DE');
  const senderLines=[[office.companyName].filter(Boolean).join(' '),[office.street,office.houseNumber].filter(Boolean).join(' '),[office.postalCode,office.city].filter(Boolean).join(' ')].filter(Boolean);
  const pages=targets.map(e=>{
    const c=e.contact;
    const anrede=c.salutation||(c.lastName?('Sehr geehrte/r '+[c.title,c.lastName].filter(Boolean).join(' ')):'Sehr geehrte Damen und Herren');
    const nm=baName(c);const anschrift=[nm, [c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '), [c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean).join('<br>');
    let text=esc(body).replace(/\{Anrede\}/g,esc(anrede)).replace(/\{Name\}/g,esc(nm)).replace(/\{Institution\}/g,esc(c.institution||'')).replace(/\{Anschrift\}/g,esc(baAddr(c))).replace(/\{Datum\}/g,esc(today)).replace(/\n/g,'<br>');
    return `<div style="page-break-after:always;padding:24mm 22mm;font-family:Georgia,serif;font-size:11pt;line-height:1.5;color:#111">
      <div style="font-size:8pt;color:#555;border-bottom:1px solid #999;padding-bottom:2mm;margin-bottom:14mm">${esc(senderLines.join(' · '))}</div>
      <div style="margin-bottom:14mm">${anschrift}</div>
      <div style="text-align:right;margin-bottom:8mm">${esc((office.city||'')+ (office.city?', ':'')+today)}</div>
      ${betreff?`<div style="font-weight:bold;margin-bottom:6mm">${esc(betreff)}</div>`:''}
      <div>${text}</div>
    </div>`;
  }).join('');
  const w=window.open('','_blank');
  if(!w){toast('Bitte Pop-ups erlauben, um die Druckansicht zu öffnen.');return;}
  w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Serienbrief</title></head><body>'+pages+'<scr'+'ipt>window.onload=function(){setTimeout(function(){window.print();},300);};</scr'+'ipt></body></html>');
  w.document.close();
  toast(targets.length+' Brief(e) in der Druckansicht erstellt.');
};

// ---- Excel-Export (eigenständig) ----
window.__baExcel=function(){
  try{
    const rows=window.__baCollectRows();
    if(typeof window.__baBuildStandaloneXlsx==='function'){window.__baBuildStandaloneXlsx(rows);return;}
    toast('Der Excel-Export ist im Büroorganisations-Modul enthalten (Blatt „Büro-Adressbuch").');
  }catch(e){console.error(e);toast('Excel-Export fehlgeschlagen.');}
};

function reloadAndRender(){baEntries=baCollect();render();}
// „Zurück"-Handler für Büro-Unterdialoge: ist window.__baBack gesetzt, führt der globale
// „Schließen"-Button NICHT das ganze Adressbuch zu, sondern zurück zur vorherigen (Büro-)Ansicht.
(function(){if(window.__baCloseWrapped)return;window.__baCloseWrapped=true;const orig=window.closeModal;window.closeModal=function(){if(typeof window.__baBack==='function'){const f=window.__baBack;window.__baBack=null;try{f();return;}catch(_e){}}return orig?orig.apply(this,arguments):undefined;};try{closeModal=window.closeModal;}catch(_e){}})();
window.openBueroAddressModal=function(){
  window.__baBack=null; // Büro-Hauptansicht: „Schließen" schließt normal
  if(baOnline())baLoadServerBuero().then(()=>{try{reloadAndRender()}catch(_e){}}); // geteilte Büro-Kontakte laden
  baSel=new Set();baFilterCase='__all';baFilterStatus='all';baQuery='';
  baEntries=baCollect();
  document.getElementById('modalTitle').textContent='Duplikate & Kontakte zusammenführen';
  document.getElementById('modalBody').innerHTML=`<div class="ba-view">
    <div class="ab-scope-row"><span class="ab-scope-lbl">Ansicht:</span><button type="button" class="ab-scope-btn" onclick="window.openContactMergeCase?window.openContactMergeCase():(window.showImportedAddressbook&&window.showImportedAddressbook())">Aktueller Fall</button><button type="button" class="ab-scope-btn active">Alle Kontakte / büroweit</button></div>
    <div class="ba-hint">Büroweite Ansicht des Adressbuchs: aggregiert die Kontakte aller geladenen Fälle (jeder Kontakt zeigt, zu welchen Fällen er gehört). Identische Kontakte aus mehreren Fällen sind zusammengefasst; ähnliche lassen sich über „Doppelte finden" oder „Ausgewählte zusammenführen" vereinen. Büro-eigene Kontakte (ohne Fall) sind hier bearbeitbar. Backup als Blatt „Büro-Adressbuch" in der Büroorganisations-Excel.</div>
    <div class="ba-toolbar">
      <input id="baSearch" type="search" placeholder="Suche: Name, Institution, Ort, Rolle …" oninput="window.__baSearch(this.value)" style="flex:1;min-width:200px">
      <label>Fall <select id="baCaseSel" onchange="window.__baScope(this.value)"></select></label>
      <label>Status <select id="baStatusSel" onchange="window.__baStatus(this.value)"><option value="all">alle</option><option value="active">nur aktive</option><option value="ended">nur beendete</option></select></label>
    </div>
    <div class="ba-actions">
      <button class="ba-btn" onclick="window.__baSelectAll(true)">Alle auswählen</button>
      <button class="ba-btn" onclick="window.__baSelectAll(false)">Keine</button>
      <button class="ba-btn primary" onclick="window.__baMergeSelected()">Ausgewählte zusammenführen</button>
      <button class="ba-btn" onclick="window.__baFindDuplicates()">Doppelte finden</button>
      <span class="ba-count" id="baCount"></span>
    </div>
    <div id="baList" class="ba-list"></div>
  </div>`;
  document.getElementById('modal').classList.remove('hidden');
  render();
};

function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-bueroaddress-menu onclick="window.openBueroAddressModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></span><span>Büro-Adressbuch</span></span></button>`}
// Nutzerwunsch: KEIN eigener Menüpunkt mehr – die büroweite Ansicht ist in das bestehende Adressbuch
// integriert (Umschalter „Aktueller Fall ↔ Alle Kontakte / büroweit"). triggerHTML bleibt ungenutzt.
function install(){document.querySelectorAll('.sidebar-bottom [data-bueroaddress-menu]').forEach(b=>b.remove());}
void triggerHTML;
window.addEventListener('appLoginReady',install);
setTimeout(install,780);
})();
