
(function(){
'use strict';
/* Modul 11 (Nutzerwunsch): Gesundheits-/Medikamentenübersicht pro Fall + druckbares Notfall-
   Infoblatt. Daten unter state.caseData.healthInfo (Objekt) -> automatischer Online-Sync über den
   Stammdaten-Blob, lokale Persistenz via saveState(). Bezieht sich auf den GEÖFFNETEN Fall. */
function esc2(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function hiData(){const cd=state.caseData||(state.caseData={});if(!cd.healthInfo||typeof cd.healthInfo!=='object')cd.healthInfo={};const h=cd.healthInfo;['diagnoses','medications','doctors','emergency','appointments','hospital','procedures'].forEach(k=>{if(!Array.isArray(h[k]))h[k]=[]});return h}
/* Behandlungsverlauf → Falldokumentation spiegeln (Nutzerwunsch): jeder Arzttermin/Krankenhaus-
   aufenthalt/Eingriff wird als Dokumentationseintrag (source:'healthinfo', stabiler __hiKey je
   Gesundheits-Eintrag) upgesertet. Online zusätzlich über /doku-entries persistiert (documentationEntries
   ist bewusst aus dem Stammdaten-Sync ausgeschlossen und hat eine eigene zeilenweise Synchronisation). */
function hiDE(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?(m[3]+'.'+m[2]+'.'+m[1]):String(iso||'');}
/* Zusammengesetzter Anzeigetitel je Behandlungs-Sektion aus den getrennten Feldern
   (Arzt–Anlass / Klinik–Grund / Eingriff–Arzt); Fallback auf altes subject-Feld. */
function hiEventTitle(key,e){e=e||{};const j=(a,b)=>[String(a==null?'':a).trim(),String(b==null?'':b).trim()].filter(Boolean).join(' – ');
  if(key==='appointments')return j(e.doctor,e.reason)||String(e.subject||'').trim();
  if(key==='hospital')return j(e.clinic,e.reason)||String(e.subject||'').trim();
  if(key==='procedures')return j(e.procedure,e.doctor)||String(e.subject||'').trim();
  return String(e.subject||'').trim();}
function hiEntryHasContent(e){return !!(e&&['subject','doctor','reason','clinic','procedure','note','recommendation','from'].some(k=>String(e[k]||'').trim()));}
function hiDocPayload(key,e){
  const label={appointments:'Arzttermin',hospital:'Krankenhausaufenthalt / Pflegeleistung',procedures:'Operation / Eingriff / Behandlung'}[key]||'Gesundheit';
  const from=String(e.from||'').trim(),to=String(e.to||'').trim();
  const zeitraum=from?((to&&to!==from)?(hiDE(from)+'–'+hiDE(to)):hiDE(from)):'';
  const year=(String(from).match(/^(\d{4})/)||[])[1]||String(new Date().getFullYear());
  const freeDetail=[zeitraum?('Zeitraum: '+zeitraum):'',String(e.note||'').trim()].filter(Boolean).join(' · ');
  const actor=(key==='appointments'?e.doctor:(key==='hospital'?e.clinic:(e.doctor||e.procedure)))||label;
  const note=String(e.recommendation||'').trim();
  return {year:year,date:(function(_x){var _m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(_x||''));return _m?_m[3]+'.'+_m[2]+'.'+_m[1]:'';})(from),actorGroup:'Gesundheit',actor:String(actor||'').trim(),type:label,detail:hiEventTitle(key,e)||label,freeDetail:[freeDetail||label,note].filter(Boolean).join('\n'),contactType:'Persönlich',note:'',source:'healthinfo'};
}
function hiSummaryPayload(h){
  const today=(window.__dokuApplyDate?window.__dokuApplyDate({},new Date().toISOString().slice(0,10)):{year:String(new Date().getFullYear())});
  const lines=[];
  [['Pflegegrad',h.careLevel],['Krankenkasse',h.insurance],['Versichertennummer',h.insuranceNumber],['Blutgruppe',h.bloodType],['Allergien/Unverträglichkeiten',h.allergies],['Hinweise',h.notes]].forEach(([l,v])=>{if(String(v||'').trim())lines.push(l+': '+String(v).trim());});
  if((h.diagnoses||[]).length)lines.push('Diagnosen: '+h.diagnoses.map(d=>[d.icd,d.text,d.since?('seit '+hiDE(d.since)):''].filter(Boolean).join(' ')).filter(Boolean).join('; '));
  if((h.medications||[]).length)lines.push('Medikation: '+h.medications.map(m=>[m.name,m.dose,m.schedule].filter(Boolean).join(' ')).filter(Boolean).join('; '));
  if((h.doctors||[]).length)lines.push('Ärzte/Behandler: '+h.doctors.map(d=>[d.name,d.field,d.phone,d.email].filter(Boolean).join(' · ')).filter(Boolean).join('; '));
  if((h.emergency||[]).length)lines.push('Notfallkontakte: '+h.emergency.map(e=>[e.name,e.relation,e.phone,e.email].filter(Boolean).join(' · ')).filter(Boolean).join('; '));
  if(!lines.length)return null;
  return {year:today.year,date:today.date,actorGroup:'Gesundheit',actor:'Gesundheitsübersicht',type:'Gesundheit, Pflege & Rehabilitation',detail:'Gesundheitsübersicht aktualisiert',freeDetail:lines.join('\n'),contactType:'Schriftlich (Brief, Fax)',note:'',source:'healthinfo',__hiKey:'hi_summary'};
}
function hiDocServer(method,payload){
  try{
    if(window.__appMode!=='online')return;
    const cid=window.__activeServerCaseId;if(!cid)return;
    if(method==='DELETE'){if(!payload.id)return;fetch('/api/cases/'+encodeURIComponent(cid)+'/doku-entries/'+encodeURIComponent(payload.id),{method:'DELETE',credentials:'same-origin'}).catch(()=>{});return;}
    const url='/api/cases/'+encodeURIComponent(cid)+'/doku-entries'+((method==='PUT'&&payload.id)?('/'+encodeURIComponent(payload.id)):'');
    const body=JSON.stringify({data:(({id,__pendingEcho,...rest})=>rest)(payload)});
    fetch(url,{method:method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body})
      .then(r=>(r&&r.ok)?r.json().catch(()=>({})):({})).then(d=>{if(method==='POST'&&d&&d.id)payload.id=d.id;}).catch(()=>{});
  }catch(_e){}
}
function hiSyncDocs(){
  try{
    const cd=state.caseData;if(!cd)return;
    if(!Array.isArray(cd.documentationEntries))cd.documentationEntries=[];
    const h=hiData();
    const live=new Set();
    ['appointments','hospital','procedures'].forEach(key=>{
      (h[key]||[]).forEach(e=>{
        if(!e)return;if(!e.id)e.id=nid();
        const docKey='hi_'+key+'_'+e.id;
        const idx=cd.documentationEntries.findIndex(x=>x&&x.__hiKey===docKey);
        if(!hiEntryHasContent(e)){if(idx>=0){if(cd.documentationEntries[idx].id)hiDocServer('DELETE',cd.documentationEntries[idx]);cd.documentationEntries.splice(idx,1);}return;}
        live.add(docKey);
        const payload=Object.assign({__hiKey:docKey},hiDocPayload(key,e));
        if(idx>=0){payload.id=cd.documentationEntries[idx].id;cd.documentationEntries[idx]=payload;if(payload.id)hiDocServer('PUT',payload);}
        else{payload.id=nid();payload.__pendingEcho=true;cd.documentationEntries.push(payload);hiDocServer('POST',payload);}
      });
    });
    const summary=hiSummaryPayload(h),summaryIdx=cd.documentationEntries.findIndex(x=>x&&x.__hiKey==='hi_summary');
    if(summary){live.add('hi_summary');if(summaryIdx>=0){summary.id=cd.documentationEntries[summaryIdx].id;cd.documentationEntries[summaryIdx]=summary;if(summary.id)hiDocServer('PUT',summary);}else{summary.id=nid();summary.__pendingEcho=true;cd.documentationEntries.push(summary);hiDocServer('POST',summary);}}
    else if(summaryIdx>=0){const old=cd.documentationEntries[summaryIdx];if(old.id)hiDocServer('DELETE',old);cd.documentationEntries.splice(summaryIdx,1);}
    /* Gesundheits-Eintrag gelöscht → seinen verwaisten Spiegel entfernen (lokal + best-effort Server-DELETE). */
    for(let i=cd.documentationEntries.length-1;i>=0;i--){
      const x=cd.documentationEntries[i];
      if(x&&x.source==='healthinfo'&&x.__hiKey&&!live.has(x.__hiKey)){
        if(x.id)hiDocServer('DELETE',x);
        cd.documentationEntries.splice(i,1);
      }
    }
  }catch(_e){}
}
try{window.__hiSyncDocs=hiSyncDocs;}catch(_e){}
function caseOpen(){const cd=state.caseData||{},p=cd.person||{},c=cd.care||{};return !!(p.firstName||p.lastName||c.fileNumber)}
function personName(){try{const n=typeof fullName==='function'?fullName():'';return n||''}catch(_e){return ''}}
function nid(){return 'hi'+Math.random().toString(36).slice(2,9)}
const ARR={
  // Diagnosen: ICD/DSM-Codierung, Erkrankung (Freitext), seit (Datum) – Nutzerwunsch
  diagnoses:{cols:[['icd','ICD/DSM-Code','z. B. F32.1'],['text','Erkrankung',''],['since','seit','',{type:'date'}]],tpl:{icd:'',text:'',since:''}},
  medications:{cols:[['name','Medikament',''],['dose','Dosis / Stärke',''],['schedule','Einnahme (z. B. 1-0-1)','']],tpl:{name:'',dose:'',schedule:''}},
  // Ärzte + Notfallkontakte: zusätzlich E-Mail; Fachrichtung mit Datalist aus den Adressbuch-Rollen;
  // beide mit „Aus Adressbuch übernehmen".
  doctors:{cols:[['name','Name',''],['field','Fachrichtung','',{combo:'hiFach'}],['phone','Telefon',''],['email','E-Mail','',{type:'email'}]],tpl:{name:'',field:'',phone:'',email:''},fromAddressbook:'health'},
  emergency:{cols:[['name','Name',''],['relation','Beziehung',''],['phone','Telefon',''],['email','E-Mail','',{type:'email'}]],tpl:{name:'',relation:'',phone:'',email:''},fromAddressbook:'all'},
  // Behandlungsverlauf (Nutzerwunsch): Arzttermine / Krankenhausaufenthalte / Operationen-Eingriffe-
  // Behandlungen, jeweils Betreff + Datum/Zeitraum + Notiz + ärztliche Empfehlung; id für die Falldoku-Spiegelung.
  appointments:{cols:[['doctor','Arzt',''],['reason','Anlass',''],['from','Datum','',{type:'date'}],['to','bis (optional)','',{type:'date'}],['note','Notiz',''],['recommendation','Ärztliche Empfehlung','']],tpl:{id:'',doctor:'',reason:'',from:'',to:'',note:'',recommendation:''}},
  hospital:{cols:[['clinic','Klinik','',{combo:'sd_institution'}],['reason','Grund',''],['from','Aufnahme','',{type:'date'}],['to','Entlassung','',{type:'date'}],['note','Notiz',''],['recommendation','Ärztliche Empfehlung','']],tpl:{id:'',clinic:'',reason:'',from:'',to:'',note:'',recommendation:''}},
  procedures:{cols:[['procedure','Eingriff',''],['doctor','Arzt',''],['from','Datum','',{type:'date'}],['to','bis (optional)','',{type:'date'}],['note','Notiz',''],['recommendation','Ärztliche Empfehlung','']],tpl:{id:'',procedure:'',doctor:'',from:'',to:'',note:'',recommendation:''}}
};
const DIR_OPTS=['unbekannt','vorhanden','nicht vorhanden','in Vorbereitung'];
// Vollmachten & Verfügungen – alle Dokumente aus dem Stammdatenblatt (Abschnitt 12). Das 4. Feld ist
// der provisions-Schlüssel für die Vorbefüllung aus den Stammdaten.
// Reihenfolge/Umfang identisch zum Vorsorge-Katalog (PROVISION_TYPES_V156). Die ersten sechs behalten
// ihre bisherigen Kurz-Schlüssel (Bestandsdaten bleiben erhalten); neue Arten nutzen abgeleitete
// Schlüssel (<provKey>_st/_loc). Nutzerwunsch: hier ALLE fehlenden Vorsorge-/Sterbe-Dokumente ergänzen.
const DIRECTIVES=[
  ['Vorsorgevollmacht','vvStatus','vvLoc','vorsorgevollmacht'],
  ['Patientenverfügung','pvStatus','pvLoc','patientenverfuegung'],
  ['Betreuungsverfügung','bvStatus','bvLoc','betreuungsverfuegung'],
  ['Testament','testStatus','testLoc','testament'],
  ['Zentrales Vorsorgeregister','vrStatus','vrLoc','vorsorgeregister'],
  ['Bestattungsinstitut','biStatus','biLoc','bestattungsinstitut'],
  ['Organspende','organspende_st','organspende_loc','organspende'],
  ['Totenfürsorge','totenfuersorge_st','totenfuersorge_loc','totenfuersorge'],
  ['Sorgerechtsverfügung','sorgerechtsverfuegung_st','sorgerechtsverfuegung_loc','sorgerechtsverfuegung'],
  ['Kontovollmacht (Bank)','kontovollmacht_st','kontovollmacht_loc','kontovollmacht'],
  ['Generalvollmacht','generalvollmacht_st','generalvollmacht_loc','generalvollmacht'],
  ['Bestattungsvorsorgevertrag','bestattungsvorsorge_st','bestattungsvorsorge_loc','bestattungsvorsorge'],
  ['Sterbegeldversicherung','sterbegeldversicherung_st','sterbegeldversicherung_loc','sterbegeldversicherung'],
  ['Erbvertrag','erbvertrag_st','erbvertrag_loc','erbvertrag'],
  ['Digitaler Nachlass','digitaler_nachlass_st','digitaler_nachlass_loc','digitaler_nachlass'],
  ['Sonstiges Vorsorgedokument','sonstiges_vorsorge_st','sonstiges_vorsorge_loc','sonstiges_vorsorge']
];
/* Export für den Posteingang: dieselben Vorsorge-Fakten stehen an ZWEI Stellen – hier im
   Stammdatenblatt (healthInfo.<statusKey>) und im Vorsorge-Modul (provisions.<provKey>). Gemessen am
   echten Bestand sind sie NICHT deckungsgleich: in 3 von 4 befüllten Fällen ist provisions leer,
   obwohl das Blatt „Vorsorgevollmacht: vorhanden" führt. Die KI-Vergleichsbasis las bisher nur
   provisions und war damit für 18 echte Angaben blind (→ hätte „neu anlegen" vorgeschlagen, obwohl
   hinterlegt). Deshalb wird die Zuordnung hier exportiert, statt sie im Posteingang abzuschreiben –
   eine zweite Liste liefe beim nächsten neuen Vorsorge-Typ auseinander. */
window.__provisionSheetMap=function(){return DIRECTIVES.map(([label,statusKey,locKey,provKey])=>({label,statusKey,locKey,provKey}))};
// Firmenname aus den Bürostammdaten (für das Notfall-Infoblatt statt „rechtliche Betreuung").
function officeCompany(){
  try{const op=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile);const n=op&&(op.companyName||op.company||op.name);if(n)return String(n).trim();}catch(_e){}
  try{if(typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)return String(OFFICE.name);}catch(_e){}
  return '';
}
// --- Fall-Umschalter (lädt den Fall zum Bearbeiten, stellt den Ursprungsfall beim Schließen wieder her) ---
let hiReturnCaseId=null,hiSwitching=false;
function hiSwitcherHTML(){
  if(!window.__wieOnline())return ''; /* Demo: Cache+open() aus der RAM-Registry (s. demoBoot) */
  const cache=window.__onlineCaseCache;if(!cache||cache.size<2)return '';
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  const items=[...cache.entries()].map(([id,e])=>({id,label:(e&&e.label)||'(ohne Bezeichnung)'})).sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
  const opts=items.map(it=>`<option value="${att(it.id)}" ${it.id===activeId?'selected':''}>${esc2(it.label)}</option>`).join('');
  const note=hiReturnCaseId?' <span class="ab-return-note">– beim Schließen zurück zum Ursprungsfall</span>':'';
  return `<div class="review-field ab-case-switcher hi-switcher"><label>Fall wechseln (lädt die Gesundheitsdaten zum Bearbeiten)${note}</label><select id="hiCaseSwitcherSel" onchange="window.__hiSwitchCase(this.value)">${opts}</select></div>`;
}
window.__hiSwitchCase=async function(id){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');if(!id||id===activeId)return;
  const selEl=document.getElementById('hiCaseSwitcherSel');if(selEl)selEl.disabled=true;
  hiSwitching=true;
  try{
    if(hiReturnCaseId===null)hiReturnCaseId=activeId;
    if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){await window.__onlineCaseSync.open(id);await new Promise(r=>setTimeout(r,140));}
    window.openHealthModal();
  }catch(_e){if(selEl)selEl.disabled=false;if(window.toast)toast('Der Fall konnte nicht geladen werden.');}
  finally{hiSwitching=false;}
};
window.__hiRestoreOriginCase=function(){
  if(hiSwitching)return;const back=hiReturnCaseId;hiReturnCaseId=null;
  if(back&&back!==(window.__activeServerCaseId||'')&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){window.__onlineCaseSync.open(back).catch(()=>{});}
};
(function(){const orig=window.closeModal;window.closeModal=function(){const r=orig?orig.apply(this,arguments):undefined;try{window.__hiRestoreOriginCase&&window.__hiRestoreOriginCase()}catch(_e){}try{window.__moduleCaseSwitchRestore&&window.__moduleCaseSwitchRestore()}catch(_e){}return r;};})();
function hiFachOptions(){try{const cat=(typeof ADDRESSBOOK_CATEGORIES!=='undefined'?ADDRESSBOOK_CATEGORIES:[]).find(c=>c.id==='gesundheit');return cat?cat.rolle:[];}catch(_e){return [];}}
/* v163: nach window exportieren - siehe baComboReg. */
window.hiFachOptions=hiFachOptions;
try{(window.__comboKeyDemand=window.__comboKeyDemand||{}).Gesundheit=['hiFach'];}catch(_e){}
/* v163: der befüllende Zweig hing an einem „else" und lief damit NUR, wenn die Vorschlags-Registry
   nicht existiert. Sie existiert aber immer - hiFach blieb dauerhaft leer, das Feld „Fachrichtung"
   bot nie etwas an. (Altfehler: steht im Sicherungsstand vor v162 wortgleich so.) Jetzt läuft der
   befüllende Zweig unabhängig; die Vorrangregel mayOverwrite verhindert, dass er einen büroweit
   gepflegten Stand zurückstempelt. */
function hiEnsureCombos(){
  try{
    const R=window.__suggestionRegistry,D=window.__finComboData;
    const darf=k=>!(R&&typeof R.mayOverwrite==='function')||R.mayOverwrite(k);
    const hat=D&&Array.isArray(D.hiFach)&&D.hiFach.some(g=>g&&Array.isArray(g[1])&&g[1].length);
    if(D&&!hat&&darf('hiFach')){const o=hiFachOptions()||[];if(o.length)D.hiFach=[['',o]];}
    if(R&&typeof R.apply==='function')R.apply();
  }catch(_e){}
}
function hiContacts(){const cd=state.caseData||{};return (cd.contacts||[]).filter(c=>!c.status||String(c.status).toLowerCase()==='aktiv');}
function hiCName(c){return [c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim()||c.institution||'(ohne Namen)';}
function hiCPhone(c){return c.phone||c.mobile||'';}
function hiAutoGrow(el){if(!el)return;el.style.height='auto';el.style.height=Math.min(el.scrollHeight+2,420)+'px';}
window.__hiGrow=function(el){hiAutoGrow(el);};
function growAll(){document.querySelectorAll('.hi-view textarea').forEach(hiAutoGrow);}
// Vorbefüllung aus den Stammdaten (Nutzerwunsch): Pflegegrad, Krankenkasse+Versichertennummer,
// Vollmachten/Verfügungen – nur leere Felder, ohne Nutzereingaben zu überschreiben.
function hiPrefillFromStammdaten(){
  const h=hiData(),cd=state.caseData||{},health=cd.health||{},prov=cd.provisions||{};let changed=false;
  const empty=k=>!String(h[k]==null?'':h[k]).trim();
  // Platzhalter-/Fehlwert-Marker („--", „—", „-") NICHT übernehmen.
  const realv=v=>{const s=String(v==null?'':v).trim();return (s&&!/^(-{1,2}|—|–)$/.test(s))?s:'';};
  const setIf=(k,v)=>{const rv=realv(v);if(rv&&empty(k)){h[k]=rv;changed=true;}};
  setIf('careLevel',health.careLevel);
  setIf('insurance',health.insurer);
  setIf('insuranceNumber',health.insuranceNumber);
  if(empty('insurance')){const ins=(cd.insurances||[]).find(x=>/kranken|gesundheit/.test(String(x.type||'').toLowerCase()));if(ins&&realv(ins.institution)){h.insurance=realv(ins.institution);changed=true;if(empty('insuranceNumber')&&realv(ins.number)){h.insuranceNumber=realv(ins.number);}}}
  // Ein reines Platzhalter-Aktenzeichen im Stammdatenblatt ("--", "Az. --", "—" …) bedeutet „kein
  // Aktenzeichen vorhanden" → rechtes Feld leer lassen (nur grauer Platzhaltertext). Erkennt auch
  // früher fälschlich vorbefüllte Werte und räumt sie auf (Nutzerwunsch). Echte Inhalte bleiben.
  const isPlaceholderAz=s=>{const t=String(s==null?'':s).trim();return t===''||/^(az\.?\s*)?([-—–]{1,2}|\.)?$/i.test(t);};
  DIRECTIVES.forEach(d=>{const p=prov[d[3]];if(!p)return;const st=realv(p.status);
    if(st&&(empty(d[1])||h[d[1]]==='unbekannt')){h[d[1]]=/nicht|kein|ohne/i.test(st)?'nicht vorhanden':(/vorbereit|geplant|beantragt/i.test(st)?'in Vorbereitung':'vorhanden');changed=true;}
    const fn=realv(p.fileNumber);
    if(fn){ // echtes Aktenzeichen: nur in leere ODER als Platzhalter vorbefüllte Felder übernehmen
      if(empty(d[2])||isPlaceholderAz(h[d[2]])){h[d[2]]='Az. '+fn;changed=true;}
    }else if(h[d[2]]&&isPlaceholderAz(h[d[2]])){ // Platzhalter „Az. --" o. Ä. entfernen
      h[d[2]]='';changed=true;
    }
  });
  if(changed){try{saveState()}catch(_e){}}
}
function arrTable(key){
  const h=hiData(),def=ARR[key],rows=h[key];
  const head=def.cols.map(c=>`<th>${esc2(c[1])}</th>`).join('')+'<th></th>';
  const cell=(c,i,r)=>{const o=c[3]||{};const type=o.type?` type="${o.type}"`:'';const combo=o.combo?` data-combo="${att(o.combo)}" autocomplete="off"`:'';return `<td><input${type}${combo} value="${att(r[c[0]]||'')}" placeholder="${att(c[2]||'')}" oninput="window.__hiArr('${key}',${i},'${c[0]}',this.value,false)" onchange="window.__hiArr('${key}',${i},'${c[0]}',this.value)"></td>`;};
  const body=rows.map((r,i)=>`<tr>${def.cols.map(c=>cell(c,i,r)).join('')}<td>${key==='diagnoses'?`<button type="button" class="hi-del hi-icd" style="width:auto;padding:0 8px;margin-right:5px" title="ICD-Code und exakte Bezeichnung recherchieren" onclick="window.__hiIcd(${i})">ICD ⌕</button>`:''}<button class="hi-del" title="Zeile löschen" onclick="window.__hiDel('${key}',${i})">×</button></td></tr>`).join('')
    ||`<tr><td colspan="${def.cols.length+1}" style="color:var(--muted);padding:6px">Keine Einträge.</td></tr>`;
  const tools=`<div class="hi-arr-tools"><button type="button" class="btn light" style="padding:4px 10px;font-size:12px" onclick="window.__hiAdd('${key}')">+ Eintrag hinzufügen</button>${def.fromAddressbook?`<button type="button" class="btn light" style="padding:4px 10px;font-size:12px" onclick="window.__hiPickContacts('${key}')">Aus Adressbuch übernehmen</button>`:''}</div>`;
  return `<table class="hi-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${tools}`;
}
function dirRow(label,skey,lkey){
  const h=hiData();
  return `<div class="hi-dir-row"><span class="lbl">${esc2(label)}</span><select oninput="window.__hiSet('${skey}',this.value,false)" onchange="window.__hiSet('${skey}',this.value)">${DIR_OPTS.map(o=>`<option value="${o}" ${(h[skey]||'unbekannt')===o?'selected':''}>${esc2(o)}</option>`).join('')}</select><input value="${att(h[lkey]||'')}" placeholder="Aktenzeichen / Aufbewahrungsort / Anmerkung" oninput="window.__hiSet('${lkey}',this.value,false)" onchange="window.__hiSet('${lkey}',this.value)"></div>`;
}
/* Echtzeit-Kollaboration: Patches anderer Fenster/Nutzer zeichnen dieses Modul neu, wenn es
   gerade offen ist (Marker verhindert das Kapern fremder Modale). Tipp-Schutz: während in einem
   Feld des Modals getippt wird, wird NICHT neu gezeichnet (sonst ginge die Eingabe verloren). */
document.addEventListener('betreuung:remote-change',function(ev){
  try{
    var ps=(ev&&ev.detail&&ev.detail.paths)||[];
    if(ps.length&&!ps.some(function(p){return /^(healthInfo|health)/.test(String(p))}))return;
    var b=document.getElementById('modalBody');
    if(!b||!b.querySelector(' .hi-view,.hi-mobile'))return;
    /* Fokus-Schutz (Nutzerfund 2026-07-19): tippt der Nutzer gerade im Modal, wird das
       Neuzeichnen aufgeschoben und beim Verlassen des Feldes nachgeholt statt verworfen. */
    var doRender=function(){var b2=document.getElementById('modalBody');if(b2&&b2.querySelector(' .hi-view,.hi-mobile'))render()};
    if(typeof window.__uiSyncWhenIdle==='function'){window.__uiSyncWhenIdle('remoteModal:hi',function(){return document.getElementById('modalBody')},doRender);return;}
    var ae=document.activeElement;
    if(ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
    render();
  }catch(_e){}
});
function bodyHTML(){
  hiEnsureCombos();
  const h=hiData();
  const sc=(k,ph,combo)=>`<input${combo?` data-combo="${att(combo)}" autocomplete="off"`:''} value="${att(h[k]||'')}" placeholder="${att(ph||'')}" oninput="window.__hiSet('${k}',this.value,false)" onchange="window.__hiSet('${k}',this.value)">`;
  const ta=(k,ph)=>`<textarea oninput="window.__hiGrow(this);window.__hiSet('${k}',this.value,false)" onchange="window.__hiSet('${k}',this.value)" placeholder="${att(ph||'')}">${esc2(h[k]||'')}</textarea>`;
  return `<div class="hi-view">
    ${hiSwitcherHTML()}
    ${caseOpen()?'':'<div style="background:#fff8e1;border:1px solid #e8d18a;border-radius:8px;padding:8px 10px;margin-bottom:10px;font-size:12.5px">Es ist aktuell kein Fall geöffnet. Öffnen Sie einen Fall, um dessen Gesundheitsdaten zu pflegen.</div>'}
    <p class="mobile-desktop-context-note-v173" style="font-size:12.5px;color:var(--muted);margin:0 0 8px">Gesundheits- und Medikamentenübersicht${personName()?` von <strong>${esc2(personName())}</strong>`:''}. Grundlage für die Gesundheitssorge und das druckbare Notfall-Infoblatt.</p>
    <div class="hi-ai-upload">
      <button type="button" class="btn light" id="hiDocBtn" onclick="document.getElementById('hiDocFile').click()">Dokument mit KI auswerten</button>
      <input type="file" id="hiDocFile" accept=".pdf,image/*" style="display:none" onchange="window.__hiUploadDoc(this)">
      <span class="hi-ai-hint" id="hiDocHint">z. B. Diagnoseblatt, Arztbrief, Medikamentenplan – die erkannten Angaben werden automatisch in die Felder ergänzt (vorhandene Einträge bleiben erhalten).</span>
    </div>
    <div class="modal-scroll">
    <h4>Allgemein</h4>
    <div class="hi-grid">
      <div class="hi-fld"><label>Krankenkasse</label>${sc('insurance','z. B. AOK Rheinland')}</div>
      <div class="hi-fld"><label>Versichertennummer</label>${sc('insuranceNumber','')}</div>
      <div class="hi-fld"><label>Pflegegrad</label><select oninput="window.__hiSet('careLevel',this.value,false)" onchange="window.__hiSet('careLevel',this.value)">${['','0','1','2','3','4','5'].map(o=>`<option value="${o}" ${(h.careLevel||'')===o?'selected':''}>${o===''?'–':o}</option>`).join('')}</select></div>
      <div class="hi-fld"><label>Blutgruppe</label>${sc('bloodType','z. B. A Rh+','sd_blutgruppe')}</div>
      <div class="hi-fld full"><label>Allergien / Unverträglichkeiten</label>${ta('allergies','z. B. Penicillin, Nussallergie …')}</div>
    </div>
    <h4>Diagnosen</h4>${arrTable('diagnoses')}
    <div class="hi-fld full" style="margin-top:6px"><label>Anmerkungen zu den Diagnosen</label>${ta('diagnosesNotes','z. B. Verlauf, Besonderheiten …')}</div>
    <h4>Medikation</h4>${arrTable('medications')}
    <h4>Arzttermine</h4>${arrTable('appointments')}
    <h4>Krankenhausaufenthalte / Pflegeleistungen</h4>${arrTable('hospital')}
    <h4>Operationen / Eingriffe / Behandlungen</h4>${arrTable('procedures')}
    <h4>Ärzte / Behandler</h4>${arrTable('doctors')}
    <h4>Notfallkontakte</h4>${arrTable('emergency')}
    <h4>Vollmachten & Verfügungen</h4>
    ${DIRECTIVES.map(d=>dirRow(d[0],d[1],d[2])).join('')}
    <h4>Sonstige Hinweise</h4>
    ${ta('notes','z. B. besondere Bedürfnisse, Kommunikation, Mobilität')}
    </div>
    <div class="hi-foot">
      <button type="button" class="btn" onclick="window.__hiPdf()">Notfall-Infoblatt (PDF)</button>
      <button type="button" class="btn" onclick="window.__hiBehandlungsverlaufPdf()">Behandlungsverlauf (PDF)</button>
      <button type="button" class="btn" onclick="window.__hiGesundheitsunterlagenPdf()">Gesundheitsunterlagen (PDF)</button>
      <button type="button" class="btn secondary" style="margin-left:auto" onclick="closeModal()">Schließen</button>
    </div>
  </div>`;
}
function render(){if(hiMobileRender())return;const b=document.getElementById('modalBody');if(b){const sc=b.querySelector('.modal-scroll')||b;const top=sc.scrollTop;b.innerHTML=bodyHTML();growAll();const s2=b.querySelector('.modal-scroll')||b;s2.scrollTop=top;}}
window.openHealthModal=function(){hiPrefillFromStammdaten();if(hiMobileRender())return;hiPrefillFromStammdaten();try{hiSyncDocs();saveState();}catch(_e){}document.getElementById('modalTitle').textContent='Gesundheitsübersicht';document.getElementById('modalBody').innerHTML=bodyHTML();growAll();document.getElementById('modal').classList.remove('hidden');};
window.__hiSet=function(key,val,mirror=true){hiData()[key]=val;if(mirror)hiSyncDocs();saveState();};
window.__hiArr=function(key,idx,prop,val,mirror=true){const a=hiData()[key];if(a&&a[idx]){a[idx][prop]=val;if(mirror)hiSyncDocs();saveState();}};
/* Kopflos: Eintrag + Falldoku-Spiegelung (hiSyncDocs), aber ohne render(). */
window.__hiQuickCreate=function(key,initial){
  if(!ARR[key])return null;
  const e=Object.assign({},ARR[key].tpl,initial&&typeof initial==='object'?initial:{});
  if(('id' in e)&&!e.id)e.id=nid();
  hiData()[key].push(e);
  hiSyncDocs();
  saveState();
  const b=document.getElementById('modalBody');
  if(b&&b.querySelector(' .hi-view,.hi-mobile'))render();
  return e;
};
window.__hiAdd=function(key,initial){const e=Object.assign({},ARR[key].tpl,initial&&typeof initial==='object'?initial:{});if(('id' in e)&&!e.id)e.id=nid();hiData()[key].push(e);hiSyncDocs();saveState();render();return e;};
window.__hiDel=function(key,idx){const a=hiData()[key];if(a&&idx>=0&&idx<a.length){a.splice(idx,1);hiSyncDocs();saveState();render();}};
window.__hiIcd=async function(idx){const a=hiData().diagnoses;const d=a&&a[idx];if(!d)return;const t=String(d.text||'').trim();if(!t){toast('Bitte zuerst die Erkrankung eingeben.');return;}if(typeof window.__icdLookup!=='function'){toast('ICD-Recherche nicht verfügbar.');return;}toast('ICD-Code wird recherchiert …');const res=await window.__icdLookup([t]);if(!res){try{window.open('https://www.google.com/search?q='+encodeURIComponent(t+' ICD-10-GM Code'),'_blank','noopener');}catch(_e){}return;}if(res[0]){if(res[0].icd)d.icd=res[0].icd;if(res[0].text)d.text=res[0].text;hiSyncDocs();saveState();render();toast('ICD-Code ergänzt.');}else toast('Kein Code gefunden.');};
// Kontakte aus dem Adressverzeichnis übernehmen (Ärzte / Notfallkontakte). Bei Ärzten werden
// Gesundheits-Kontakte (passende Rolle) nach oben sortiert.
let hiPickTarget=null;
window.__hiPickContacts=function(key){
  const list=hiContacts();
  if(!list.length){toast('Keine aktiven Kontakte im Adressbuch.');return}
  hiPickTarget=key;
  const health=(key==='doctors');
  const roleSet=new Set((hiFachOptions()||[]).map(r=>String(r).toLowerCase()));
  const scored=list.map((c,i)=>({c,i,med:health&&roleSet.has(String(c.role||'').toLowerCase())}));
  scored.sort((a,b)=>(b.med?1:0)-(a.med?1:0));
  const rows=scored.map(({c,i})=>`<label class="hi-pick-item"><input type="checkbox" value="${i}"><span><strong>${esc2(hiCName(c))}</strong><small>${esc2([c.role,c.institution,hiCPhone(c),c.email,c.city].filter(Boolean).join(' · '))}</small></span></label>`).join('');
  const ov=document.createElement('div');ov.className='hi-pick-ov';ov.id='hiPickOv';
  ov.innerHTML=`<div class="hi-pick-box"><h3>${health?'Ärzte/Behandler':'Kontakte'} aus dem Adressbuch übernehmen</h3><div class="hi-pick-hint">Kontakt(e) auswählen und übernehmen.${health?' Gesundheits-Kontakte stehen oben.':''}</div><div class="hi-pick-list">${rows}</div><div class="hi-pick-foot"><button type="button" class="btn light" onclick="window.__hiPickClose()">Abbrechen</button><button type="button" class="btn" onclick="window.__hiPickApply()">Übernehmen</button></div></div>`;
  ov.addEventListener('click',e=>{if(e.target===ov)window.__hiPickClose();});
  document.body.appendChild(ov);
};
window.__hiPickClose=function(){const ov=document.getElementById('hiPickOv');if(ov)ov.remove();hiPickTarget=null;};
window.__hiPickApply=function(){
  const ov=document.getElementById('hiPickOv');if(!ov||!hiPickTarget)return;
  const idxs=[...ov.querySelectorAll('input[type=checkbox]:checked')].map(x=>Number(x.value));
  const list=hiContacts(),h=hiData(),key=hiPickTarget;let added=0;
  idxs.forEach(i=>{const c=list[i];if(!c)return;
    if(key==='doctors')h.doctors.push({name:hiCName(c),field:c.role||'',phone:hiCPhone(c),email:c.email||''});
    else h.emergency.push({name:hiCName(c),relation:c.role||'',phone:hiCPhone(c),email:c.email||''});
    added++;
  });
  window.__hiPickClose();
  if(added){hiSyncDocs();saveState();render();toast(`${added} Kontakt(e) aus dem Adressbuch übernommen.`);}else toast('Keine Kontakte ausgewählt.');
};
// --- KI-Dokumentenanalyse (Nutzerwunsch): Diagnoseblatt/Arztbrief/Medikamentenplan hochladen ->
// OCR + KI extrahieren die Gesundheitsangaben und ergänzen automatisch die Felder (ohne bestehende
// Einträge zu überschreiben; Diagnosen/Medikamente werden dedupliziert angehängt). ---
function hiSchema(){
  const S=t=>({type:t});
  return {type:'object',additionalProperties:false,
    required:['bloodType','careLevel','insurance','insuranceNumber','allergies','notes','diagnoses','medications','appointments','hospital','procedures'],
    properties:{
      bloodType:S('string'),careLevel:S('string'),insurance:S('string'),insuranceNumber:S('string'),allergies:S('string'),notes:S('string'),
      diagnoses:{type:'array',items:{type:'object',additionalProperties:false,required:['icd','text','since'],properties:{icd:S('string'),text:S('string'),since:S('string')}}},
      medications:{type:'array',items:{type:'object',additionalProperties:false,required:['name','dose','schedule'],properties:{name:S('string'),dose:S('string'),schedule:S('string')}}},
      appointments:{type:'array',items:{type:'object',additionalProperties:false,required:['doctor','reason','from','to','note','recommendation'],properties:{doctor:S('string'),reason:S('string'),from:S('string'),to:S('string'),note:S('string'),recommendation:S('string')}}},
      hospital:{type:'array',items:{type:'object',additionalProperties:false,required:['clinic','reason','from','to','note','recommendation'],properties:{clinic:S('string'),reason:S('string'),from:S('string'),to:S('string'),note:S('string'),recommendation:S('string')}}},
      procedures:{type:'array',items:{type:'object',additionalProperties:false,required:['procedure','doctor','from','to','note','recommendation'],properties:{procedure:S('string'),doctor:S('string'),from:S('string'),to:S('string'),note:S('string'),recommendation:S('string')}}}
    }};
}
function hiPrompt(text){
  return window.__aiTpl('hi.system') + `${String(text||'').slice(0,8000)}`;
}
function hiRealv(v){const s=String(v==null?'':v).trim();return (s&&!/^(-{1,2}|—|–|k\.?a\.?|n\/a)$/i.test(s))?s:'';}
function hiNorm(s){try{return typeof norm==='function'?norm(s):String(s||'').toLowerCase().trim();}catch(_e){return String(s||'').toLowerCase().trim();}}
function applyHiExtract(out){
  const h=hiData();let filled=0,added=0;
  const setEmpty=(k,v)=>{const rv=hiRealv(v);if(rv&&!String(h[k]||'').trim()){h[k]=rv;filled++;}};
  setEmpty('bloodType',out.bloodType);
  if(hiRealv(out.careLevel)&&/^[0-5]$/.test(hiRealv(out.careLevel))&&!String(h.careLevel||'').trim()){h.careLevel=hiRealv(out.careLevel);filled++;}
  setEmpty('insurance',out.insurance);setEmpty('insuranceNumber',out.insuranceNumber);
  const appendText=(k,v)=>{const rv=hiRealv(v);if(rv&&!String(h[k]||'').includes(rv)){h[k]=[String(h[k]||'').trim(),rv].filter(Boolean).join(k==='notes'?'\n':'; ');filled++;}};
  appendText('allergies',out.allergies);appendText('notes',out.notes);
  (Array.isArray(out.diagnoses)?out.diagnoses:[]).forEach(d=>{const t=hiRealv(d.text),ic=hiRealv(d.icd);if(!t&&!ic)return;
    if(h.diagnoses.some(x=>(t&&hiNorm(x.text)===hiNorm(t))||(ic&&hiNorm(x.icd)===hiNorm(ic)&&ic)))return;
    h.diagnoses.push({icd:ic,text:t,since:/^\d{4}-\d{2}-\d{2}$/.test(hiRealv(d.since))?hiRealv(d.since):''});added++;});
  (Array.isArray(out.medications)?out.medications:[]).forEach(m=>{const nm=hiRealv(m.name);if(!nm)return;
    if(h.medications.some(x=>hiNorm(x.name)===hiNorm(nm)))return;
    h.medications.push({name:nm,dose:hiRealv(m.dose),schedule:hiRealv(m.schedule)});added++;});
  const hiEvKeys={appointments:['doctor','reason','from','to','note','recommendation'],hospital:['clinic','reason','from','to','note','recommendation'],procedures:['procedure','doctor','from','to','note','recommendation']};
  const hiMergeEv=(key)=>{const ks=hiEvKeys[key]||[];(Array.isArray(out[key])?out[key]:[]).forEach(ev=>{const title=hiEventTitle(key,ev),frm=hiRealv(ev.from);if(!title&&!frm)return;if(!Array.isArray(h[key]))h[key]=[];if(h[key].some(x=>hiNorm(hiEventTitle(key,x))===hiNorm(title)&&String(x.from||'')===String(frm)))return;const rec={id:nid()};ks.forEach(k=>{rec[k]=hiRealv(ev[k]);});h[key].push(rec);added++;});};
  hiMergeEv('appointments');hiMergeEv('hospital');hiMergeEv('procedures');
  hiSyncDocs();
  saveState();render();
  try{window.__syncInitialHealthFieldsV254?.({render:true})}catch(_e){}
  toast(filled||added?`KI-Analyse übernommen: ${filled} Feld(er) ergänzt, ${added} Diagnose(n)/Medikament(e) hinzugefügt.`:'Die KI konnte im Dokument keine neuen Gesundheitsangaben erkennen.');
}
// Fortschrittsanzeige im Upload-Bereich (Nutzerwunsch): OCR in %, KI-Status, Fehlermeldung.
function hiDocStatus(msg,kind){
  const h=document.getElementById('hiDocHint');if(!h)return;
  if(!hiDocStatus._orig)hiDocStatus._orig=h.textContent;
  if(msg==null){h.textContent=hiDocStatus._orig;h.style.color='';h.style.fontWeight='';}
  else{h.textContent=msg;h.style.color=kind==='err'?'#b3261e':(kind==='ok'?'#1f7a4d':'#2a6bb0');h.style.fontWeight='600';}
}
async function hiAnalyzeFile(file){
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)){hiDocStatus('Bitte zuerst die KI-Direktverbindung einrichten (Einstellungen → KI-Direktverbindung).','err');toast('Bitte zuerst die KI-Direktverbindung einrichten (Einstellungen → KI-Direktverbindung).');return;}
  const btn=document.getElementById('hiDocBtn');if(btn)btn.disabled=true;
  const toastId='health-doc-analysis';
  try{window.__workToast&&window.__workToast.start(toastId,{title:'Gesundheit: Dokumentanalyse',message:'Texterkennung wird vorbereitet …',progress:.05});}catch(_e){}
  // Fortschrittsobjekt: der OCR-Helfer setzt ocrProgress/ocrStatus; die Setter aktualisieren die Anzeige.
  const prog={_p:0,_s:''};
  Object.defineProperty(prog,'__ocrToastId',{value:toastId,configurable:true});
  Object.defineProperty(prog,'__ocrToastTitle',{value:'Gesundheit: Dokumentanalyse',configurable:true});
  Object.defineProperty(prog,'ocrProgress',{get(){return this._p},set(v){this._p=v;try{window.__workToast&&window.__workToast.update(toastId,{title:'Gesundheit: Dokumentanalyse',message:`Texterkennung … ${Math.max(0,Math.min(100,Math.round(v)))} %`,current:Math.max(0,Math.min(100,Math.round(v))),total:100});}catch(_e){}}});
  Object.defineProperty(prog,'ocrStatus',{get(){return this._s},set(v){this._s=v;if(v)try{window.__workToast&&window.__workToast.update(toastId,{title:'Gesundheit: Dokumentanalyse',message:`${v}${Number.isFinite(this._p)?` … ${Math.round(this._p)} %`:''}`,current:Number.isFinite(this._p)?this._p:20,total:100});}catch(_e){}}});
  try{
    hiDocStatus('Texterkennung wird vorbereitet …');
    let text='';
    try{if(typeof accEnsureLocalOcrV1575==='function')await accEnsureLocalOcrV1575();const r=await window.accLocalOcrTextV1575(file,prog);text=String((r&&r.text)||'');}catch(e){console.error(e);}
    if(!text.trim()){hiDocStatus('Aus diesem Dokument konnte kein Text erkannt werden.','err');try{window.__workToast&&window.__workToast.error(toastId,'Aus diesem Dokument konnte kein Text erkannt werden.',{title:'Gesundheit: Dokumentanalyse'});}catch(_e){}toast('Aus diesem Dokument konnte kein Text erkannt werden.',{type:'error'});return;}
    hiDocStatus('KI wertet das Dokument aus …');
    try{window.__workToast&&window.__workToast.update(toastId,{title:'Gesundheit: Dokumentanalyse',message:'KI wertet das Dokument aus …',progress:.72});}catch(_e){}
    window.__aiModuleKey='health';const hiSupp=await aiModuleOriginalsV45('health',file);let out=await providerCall(hiPrompt(text),hiSchema(),c,[],'extract',hiSupp);
    if(typeof out==='string'){try{out=JSON.parse(out)}catch(_e){out=null}}
    if(!out||typeof out!=='object'){hiDocStatus('Die KI-Antwort konnte nicht gelesen werden.','err');try{window.__workToast&&window.__workToast.error(toastId,'Die KI-Antwort konnte nicht gelesen werden.',{title:'Gesundheit: Dokumentanalyse'});}catch(_e){}toast('Die KI-Antwort konnte nicht gelesen werden.',{type:'error'});return;}
    applyHiExtract(out);
    hiDocStatus('Fertig – erkannte Angaben wurden übernommen.','ok');
    try{window.__workToast&&window.__workToast.success(toastId,'Erkannte Angaben wurden übernommen.',{title:'Gesundheit: Dokumentanalyse'});}catch(_e){}
    setTimeout(()=>{if((document.getElementById('hiDocHint')||{}).textContent==='Fertig – erkannte Angaben wurden übernommen.')hiDocStatus(null);},4000);
  }catch(e){console.error(e);hiDocStatus('KI-Analyse fehlgeschlagen: '+(e&&e.message||e),'err');try{window.__workToast&&window.__workToast.error(toastId,'KI-Analyse fehlgeschlagen: '+(e&&e.message||e),{title:'Gesundheit: Dokumentanalyse'});}catch(_e){}toast('KI-Analyse fehlgeschlagen: '+(e&&e.message||e),{type:'error'});}
  finally{const b=document.getElementById('hiDocBtn');if(b)b.disabled=false;}
}
window.__hiUploadDoc=function(inp){const f=inp&&inp.files&&inp.files[0];if(inp)inp.value='';if(f)hiAnalyzeFile(f);};
function safe(t){return (typeof pdfSafeText==='function')?pdfSafeText(String(t==null?'':t)):String(t==null?'':t)}
function personMeta(){const p=(state.caseData&&state.caseData.person)||{};const dob=p.birthDate?(typeof fmtDEDate==='function'?fmtDEDate(p.birthDate):p.birthDate):'';const addr=[[p.street,[p.house||p.houseNumber,p.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),[p.postal||p.postalCode,p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');return {dob,addr}}
function hiFmtDate(v){if(!v)return '';try{if(typeof fmtDEDate==='function')return fmtDEDate(v);}catch(_e){}const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));return m?`${m[3]}.${m[2]}.${m[1]}`:String(v);}
async function buildPdf(){
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const W=841.89,H=595.28,mx=46,maxW=W-2*mx; // A4 QUER (Nutzerwunsch)
  let page=pdf.addPage([W,H]),y=H-44;const blue=PDFLib.rgb(0.12,0.31,0.47),ink=PDFLib.rgb(0.12,0.16,0.2);let __photoBot=-1;const __PHW=86;function underPhoto(yy){return __photoBot>=0&&yy>__photoBot+2;}function availW(yy){return underPhoto(yy)?Math.max(120,maxW-__PHW-16):maxW;}
  const h=hiData(),meta=personMeta();
  function ensure(sp){if(y<sp+34){page=pdf.addPage([W,H]);y=H-44;}}
  function line(t,f,s,col){const words=safe(t).split(/\s+/);let cur='';const out=[];words.forEach(w=>{const test=cur?cur+' '+w:w;if(f.widthOfTextAtSize(test,s)>availW(y)&&cur){out.push(cur);cur=w;}else cur=test;});if(cur)out.push(cur);out.forEach(ln=>{ensure(s+3);page.drawText(ln,{x:mx,y,size:s,font:f,color:col||ink});y-=s+3;});}
  function gap(n){y-=(n||6)}
  function section(t){gap(6);ensure(20);page.drawText(safe(t),{x:mx,y,size:11.5,font:bold,color:blue});y-=4;page.drawLine({start:{x:mx,y},end:{x:(underPhoto(y)?W-mx-__PHW-16:W-mx),y},thickness:0.6,color:blue});y-=12;}
  page.drawText(safe('Notfall-Infoblatt'),{x:mx,y,size:18,font:bold,color:blue});y-=22;
  try{const _ph=(typeof window.__caseFotoBytes==='function')?window.__caseFotoBytes():null;if(_ph){const _img=await pdf.embedJpg(_ph);const _iw=86,_ih=Math.round(_iw*(_img.height/_img.width));page.drawImage(_img,{x:W-mx-_iw,y:H-40-_ih,width:_iw,height:_ih});__photoBot=H-40-_ih;}}catch(_e){}
  page.drawText(safe(personName()||'—'),{x:mx,y,size:13,font:bold,color:ink});y-=16;
  if(meta.dob){page.drawText(safe('geb. '+meta.dob),{x:mx,y,size:10,font:reg,color:PDFLib.rgb(0.3,0.36,0.44)});y-=13;}
  if(meta.addr){line(meta.addr,reg,10);}
  section('Gesundheit');
  const kv=(k,v)=>{if(v)line(k+': '+v,reg,10.5);};
  kv('Krankenkasse',h.insurance);kv('Versichertennummer',h.insuranceNumber);kv('Pflegegrad',h.careLevel);kv('Blutgruppe',h.bloodType);
  if(h.allergies){gap(3);page.drawText(safe('Allergien / Unverträglichkeiten:'),{x:mx,y,size:10.5,font:bold,color:PDFLib.rgb(0.6,0.16,0.13)});y-=13;line(h.allergies,reg,10.5,PDFLib.rgb(0.6,0.16,0.13));}
  if(h.diagnoses.length){section('Diagnosen');h.diagnoses.forEach(d=>{if(d.text||d.icd)line('• '+(d.icd?d.icd+' – ':'')+(d.text||'')+(d.since?' (seit '+hiFmtDate(d.since)+')':''),reg,10.5);});if(h.diagnosesNotes)line(h.diagnosesNotes,reg,10);}
  if(h.medications.length){section('Medikation');h.medications.forEach(m=>{if(m.name)line('• '+m.name+(m.dose?', '+m.dose:'')+(m.schedule?'  ['+m.schedule+']':''),reg,10.5);});}
  if(h.doctors.length){section('Ärzte / Behandler');h.doctors.forEach(d=>{if(d.name)line('• '+d.name+(d.field?' – '+d.field:'')+(d.phone?', Tel. '+d.phone:'')+(d.email?', '+d.email:''),reg,10.5);});}
  if(h.emergency.length){section('Notfallkontakte');h.emergency.forEach(c=>{if(c.name)line('• '+c.name+(c.relation?' ('+c.relation+')':'')+(c.phone?', Tel. '+c.phone:'')+(c.email?', '+c.email:''),reg,10.5);});}
  section('Vollmachten & Verfügungen');
  DIRECTIVES.forEach(d=>{const st=h[d[1]]||'unbekannt';line('• '+d[0]+': '+st+(h[d[2]]?' – '+h[d[2]]:''),reg,10.5);});
  if(h.notes){section('Sonstige Hinweise');line(h.notes,reg,10.5);}
  gap(10);ensure(16);const foot='Stand: '+new Date().toLocaleDateString('de-DE')+(officeCompany()?' · '+officeCompany():'');page.drawText(safe(foot),{x:mx,y,size:8.5,font:reg,color:PDFLib.rgb(0.5,0.55,0.6)});
  return await pdf.save();
}
function download(bytes,name){try{const blob=new Blob([bytes],{type:'application/pdf'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},120);}catch(_e){toast('Download fehlgeschlagen.')}}
window.__hiPdf=async function(){
  try{const bytes=await buildPdf();const n=(personName()||'').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g,'').trim();download(bytes,`${fileTimestamp()}${n?' '+n:''} Notfall Infoblatt.pdf`);}catch(e){console.error(e);toast('PDF konnte nicht erzeugt werden.')}
};
/* Behandlungsverlauf-PDF (Nutzerwunsch): Arzttermine, Krankenhausaufenthalte und Operationen/Eingriffe/
   Behandlungen – gleicher Kopf (Titel/Person/Foto) und Fuß (Stand · Büro) wie das Notfall-Infoblatt. */
async function buildBehandlungsverlaufPdf(){
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const W=841.89,H=595.28,mx=46,maxW=W-2*mx; // A4 QUER (wie Notfall-Infoblatt)
  let page=pdf.addPage([W,H]),y=H-44;const blue=PDFLib.rgb(0.12,0.31,0.47),ink=PDFLib.rgb(0.12,0.16,0.2);let __photoBot=-1;const __PHW=86;function underPhoto(yy){return __photoBot>=0&&yy>__photoBot+2;}function availW(yy){return underPhoto(yy)?Math.max(120,maxW-__PHW-16):maxW;}
  const h=hiData(),meta=personMeta();
  function ensure(sp){if(y<sp+34){page=pdf.addPage([W,H]);y=H-44;}}
  function line(t,f,s,col){const words=safe(t).split(/\s+/);let cur='';const out=[];words.forEach(w=>{const test=cur?cur+' '+w:w;if(f.widthOfTextAtSize(test,s)>availW(y)&&cur){out.push(cur);cur=w;}else cur=test;});if(cur)out.push(cur);out.forEach(ln=>{ensure(s+3);page.drawText(ln,{x:mx,y,size:s,font:f,color:col||ink});y-=s+3;});}
  function gap(n){y-=(n||6)}
  function section(t){gap(6);ensure(20);page.drawText(safe(t),{x:mx,y,size:11.5,font:bold,color:blue});y-=4;page.drawLine({start:{x:mx,y},end:{x:(underPhoto(y)?W-mx-__PHW-16:W-mx),y},thickness:0.6,color:blue});y-=12;}
  page.drawText(safe('Behandlungsverlauf'),{x:mx,y,size:18,font:bold,color:blue});y-=22;
  try{const _ph=(typeof window.__caseFotoBytes==='function')?window.__caseFotoBytes():null;if(_ph){const _img=await pdf.embedJpg(_ph);const _iw=86,_ih=Math.round(_iw*(_img.height/_img.width));page.drawImage(_img,{x:W-mx-_iw,y:H-40-_ih,width:_iw,height:_ih});__photoBot=H-40-_ih;}}catch(_e){}
  page.drawText(safe(personName()||'—'),{x:mx,y,size:13,font:bold,color:ink});y-=16;
  if(meta.dob){page.drawText(safe('geb. '+meta.dob),{x:mx,y,size:10,font:reg,color:PDFLib.rgb(0.3,0.36,0.44)});y-=13;}
  if(meta.addr){line(meta.addr,reg,10);}
  const period=(e)=>{const f=hiFmtDate(e.from),t=hiFmtDate(e.to);return f?((t&&t!==f)?(f+'–'+t):f):(t||'');};
  const grey=PDFLib.rgb(0.32,0.38,0.46),green=PDFLib.rgb(0.16,0.42,0.26);
  const sec=(key,label)=>{const arr=(h[key]||[]).filter(e=>e&&hiEntryHasContent(e));if(!arr.length)return 0;section(label);arr.forEach(e=>{const per=period(e);line('• '+(hiEventTitle(key,e)||'(ohne Angabe)')+(per?'  ['+per+']':''),bold,10.5);if(e.note)line('    '+e.note,reg,9.5,grey);if(e.recommendation)line('    Ärztliche Empfehlung: '+e.recommendation,reg,9.5,green);});return arr.length;};
  let total=0;
  total+=sec('appointments','Arzttermine');
  total+=sec('hospital','Krankenhausaufenthalte / Pflegeleistungen');
  total+=sec('procedures','Operationen / Eingriffe / Behandlungen');
  if(!total){section('Behandlungsverlauf');line('Für diesen Fall sind noch keine Arzttermine, Krankenhausaufenthalte oder Behandlungen erfasst.',reg,10.5);}
  gap(10);ensure(16);const foot='Stand: '+new Date().toLocaleDateString('de-DE')+(officeCompany()?' · '+officeCompany():'');page.drawText(safe(foot),{x:mx,y,size:8.5,font:reg,color:PDFLib.rgb(0.5,0.55,0.6)});
  return await pdf.save();
}
window.__hiBehandlungsverlaufPdf=async function(){
  try{const bytes=await buildBehandlungsverlaufPdf();const n=(personName()||'').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g,'').trim();download(bytes,`${fileTimestamp()}${n?' '+n:''} Behandlungsverlauf.pdf`);}catch(e){console.error(e);toast('PDF konnte nicht erzeugt werden.')}
};
/* Gesundheitsunterlagen (PDF) – alles in EINER Datei: Notfall-Infoblatt + Behandlungsverlauf
   zusammengeführt (Nutzerwunsch). Reuse der beiden bestehenden Builder, danach Seiten mergen. */
async function buildGesundheitsunterlagenPdf(){
  const parts=await Promise.all([buildPdf(),buildBehandlungsverlaufPdf()]);
  const out=await PDFLib.PDFDocument.create();
  for(const bytes of parts){
    if(!bytes)continue;
    const src=await PDFLib.PDFDocument.load(bytes);
    const pages=await out.copyPages(src, src.getPageIndices());
    pages.forEach(p=>out.addPage(p));
  }
  return await out.save();
}
window.__hiGesundheitsunterlagenPdf=async function(){
  try{const bytes=await buildGesundheitsunterlagenPdf();const n=(personName()||'').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g,'').trim();download(bytes,`${fileTimestamp()}${n?' '+n:''} Gesundheitsunterlagen.pdf`);}catch(e){console.error(e);toast('PDF konnte nicht erzeugt werden.')}
};
// ===== Dediziertes „Gesundheit"-Arbeitsblatt in der Stammdaten-Excel (Nutzerwunsch) =====
// Sichert die NEUEN Gesundheitsinformationen: Blutgruppe, Allergien, Diagnosen (ICD/DSM,
// Erkrankung, seit, Anmerkungen), Medikation (Medikament, Dosis/Stärke, Einnahme), Sonstige
// Hinweise. Ärzte/Notfallkontakte (Adressverzeichnis) und Vollmachten/Verfügungen (Stammdaten-
// Abschnitt 12) sind bewusst NICHT hier. Wird beim Stammdaten-Export append-only injiziert
// (bestehende Blätter bleiben unberührt) und beim Import zurückgelesen.
function hiHealthData(){return (state.caseData&&state.caseData.healthInfo)||{};}
window.__hiHasHealthData=function(){
  try{const h=hiHealthData();
    if(String(h.bloodType||'').trim()||String(h.allergies||'').trim()||String(h.notes||'').trim()||String(h.diagnosesNotes||'').trim())return true;
    if(Array.isArray(h.diagnoses)&&h.diagnoses.some(d=>d&&(d.icd||d.text||d.since)))return true;
    if(Array.isArray(h.medications)&&h.medications.some(m=>m&&(m.name||m.dose||m.schedule)))return true;
    return false;
  }catch(_e){return false;}
};
function hiXesc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function hiColL(i){let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;}
function hiHealthSheetXml(){
  const h=hiHealthData();
  const rows=[];
  rows.push(['Gesundheitsübersicht']);
  rows.push([]);
  rows.push(['Blutgruppe',h.bloodType||'']);
  rows.push(['Allergien / Unverträglichkeiten',h.allergies||'']);
  rows.push([]);
  rows.push(['Diagnosen']);
  rows.push(['ICD/DSM-Code','Erkrankung','seit']);
  (h.diagnoses||[]).filter(d=>d&&(d.icd||d.text||d.since)).forEach(d=>rows.push([d.icd||'',d.text||'',hiFmtDate(d.since)]));
  rows.push(['Anmerkungen zu den Diagnosen',h.diagnosesNotes||'']);
  rows.push([]);
  rows.push(['Medikation']);
  rows.push(['Medikament','Dosis / Stärke','Einnahme']);
  (h.medications||[]).filter(m=>m&&(m.name||m.dose||m.schedule)).forEach(m=>rows.push([m.name||'',m.dose||'',m.schedule||'']));
  rows.push([]);
  rows.push(['Sonstige Hinweise',h.notes||'']);
  let maxCol=1;
  const body=rows.map((cells,ri)=>{
    const rn=ri+1;
    if(!cells.length)return `<row r="${rn}"/>`;
    maxCol=Math.max(maxCol,cells.length);
    const cs=cells.map((v,ci)=>{const val=String(v==null?'':v);if(val==='')return '';return `<c r="${hiColL(ci)}${rn}" t="inlineStr"><is><t xml:space="preserve">${hiXesc(val)}</t></is></c>`;}).join('');
    return `<row r="${rn}">${cs}</row>`;
  }).join('');
  const dim=`A1:${hiColL(maxCol-1)}${rows.length}`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    `<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews>`+
    '<sheetFormatPr defaultRowHeight="15"/>'+
    '<cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="3" width="26" customWidth="1"/></cols>'+
    `<sheetData>${body}</sheetData></worksheet>`;
}
// entries = [{name,data:Uint8Array}]; modifiziert workbook.xml/rels/[Content_Types].xml + hängt das
// Blatt-Part an (bzw. überschreibt ein bereits vorhandenes „Gesundheit"). Gibt true bei Erfolg.
// Gesundheit (#29 Ansatz B): in die kuratierte „08 - Gesundheit"-Festformular-Struktur füllen. Das Blatt hat
// KEINE Dropdowns/mergeCells/Formeln, aber feste Abschnitte (Blutgruppe/Allergien/Pflegegrad, Gesundheitskasse,
// Diagnosen, Anmerkungen, Medikation, Ärzte, Notfallkontakte, Vollmachten m. 16 Dok-Typen, Sonstige Hinweise)
// mit je nur EINER Datenzeile für Diagnosen/Medikation. Daher: sämtliche Labels/Stile der kuratierten Vorlage
// verbatim übernehmen, nur die Diagnosen-/Medikations-Abschnitte auf die tatsächliche Anzahl aufweiten (die
// nachfolgenden Abschnitte rutschen nach unten) und die Einzelwerte (B2/B4/B5/B16/B49) einsetzen. Leerzeilen
// (Abstände) bleiben erhalten. Rückgabe false, wenn das kuratierte Blatt fehlt (Lokal-Import) -> Alt-Verhalten.
function hiFillCuratedSheet(entries){
  const dec=new TextDecoder(),enc=new TextEncoder();
  const findE=n=>entries.find(x=>x.name===n);
  const wbE=findE('xl/workbook.xml'),relE=findE('xl/_rels/workbook.xml.rels');
  if(!wbE||!relE)return false;
  const wb=dec.decode(wbE.data),rel=dec.decode(relE.data);
  let partPath='';
  for(const m of wb.matchAll(/<sheet\b[^>]*\/>/g)){const nm=(m[0].match(/name="([^"]*)"/)||[])[1]||'';if(norm(nm).includes('gesundheit')){const rid=m[0].match(/r:id="([^"]+)"/);if(rid){const rm=rel.match(new RegExp('Id="'+rid[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*Target="([^"]+)"'));if(rm)partPath='xl/'+rm[1].replace(/^\//,'').replace(/^xl\//,'');}break;}}
  if(!partPath)return false;
  const partE=findE(partPath);if(!partE)return false;
  let xml=dec.decode(partE.data);
  const h=hiHealthData();
  const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const sdM=xml.match(/<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/);if(!sdM)return false;
  const rowCells={};
  for(const rm of sdM[1].matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)){
    const rn=+rm[1];const cells=[];
    for(const cm of rm[2].matchAll(/<c r="([A-Z]+)\d+"((?:(?!\/>|>)[\s\S])*)(?:\/>|>([\s\S]*?)<\/c>)/g))cells.push({col:cm[1],attrs:cm[2],inner:cm[3]});
    rowCells[rn]=cells;
  }
  const styleOf=(rn,col)=>{const cs=(rowCells[rn]||[]).find(c=>c.col===col);if(!cs)return null;const mm=cs.attrs.match(/\bs="(\d+)"/);return mm?mm[1]:null;};
  const diagS={A:styleOf(14,'A'),B:styleOf(14,'B'),C:styleOf(14,'C')};
  const medS={A:styleOf(20,'A'),B:styleOf(20,'B'),C:styleOf(20,'C')};
  const txt=(col,rn,v,s)=>{const sA=(s!=null&&s!=='')?` s="${s}"`:'';if(v==null||v==='')return `<c r="${col}${rn}"${sA}/>`;return `<c r="${col}${rn}"${sA} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;};
  const emitOrig=(orig,newrn,ov)=>{ov=ov||{};const cells=rowCells[orig]||[];let out='';const seen=new Set();
    for(const c of cells){seen.add(c.col);
      if(Object.prototype.hasOwnProperty.call(ov,c.col)){const s=(c.attrs.match(/\bs="(\d+)"/)||[])[1];out+=txt(c.col,newrn,ov[c.col],s);}
      else out+=(c.inner!=null?`<c r="${c.col}${newrn}"${c.attrs}>${c.inner}</c>`:`<c r="${c.col}${newrn}"${c.attrs}/>`);
    }
    for(const col of Object.keys(ov))if(!seen.has(col))out+=txt(col,newrn,ov[col],null);
    return `<row r="${newrn}">${out}</row>`;
  };
  const diags=(h.diagnoses||[]).filter(d=>d&&(d.icd||d.text||d.since));
  const meds=(h.medications||[]).filter(m=>m&&(m.name||m.dose||m.schedule));
  const stand='Stand: '+new Date().toLocaleDateString('de-DE');
  let out=1,body='';
  for(let orig=1;orig<=49;orig++){
    if(orig===14){const list=diags.length?diags:[{}];for(const d of list){body+=`<row r="${out}">`+txt('A',out,d.icd,diagS.A)+txt('B',out,d.text,diagS.B)+txt('C',out,hiFmtDate(d.since),diagS.C)+`</row>`;out++;}continue;}
    if(orig===20){const list=meds.length?meds:[{}];for(const m of list){body+=`<row r="${out}">`+txt('A',out,m.name,medS.A)+txt('B',out,m.dose,medS.B)+txt('C',out,m.schedule,medS.C)+`</row>`;out++;}continue;}
    let ov=null;
    if(orig===2)ov={B:stand};else if(orig===4)ov={B:h.bloodType};else if(orig===5)ov={B:h.allergies};
    else if(orig===6)ov={B:h.pflegegrad};else if(orig===16)ov={B:h.diagnosesNotes};else if(orig===49)ov={B:h.notes};
    if(rowCells[orig]){body+=emitOrig(orig,out,ov);out++;}
    else{body+=`<row r="${out}"/>`;out++;}
  }
  const lastRow=out-1;
  xml=xml.replace(/<sheetData\b[^>]*>[\s\S]*?<\/sheetData>/,`<sheetData>${body}</sheetData>`);
  xml=xml.replace(/<dimension ref="[^"]*"\/>/,`<dimension ref="A1:D${lastRow}"/>`);
  partE.data=enc.encode(xml);
  return true;
}
window.__hiInjectHealthSheet=function(entries){
  try{ if(hiFillCuratedSheet(entries))return true; }catch(e){try{console.error('Gesundheit-Fill fehlgeschlagen',e)}catch(_e){}}
  return window.__hiInjectHealthSheetLegacy(entries);
};
window.__hiInjectHealthSheetLegacy=function(entries){
  try{
    const dec=new TextDecoder(),enc=new TextEncoder();
    const find=name=>entries.find(e=>e.name===name);
    const wbE=find('xl/workbook.xml'),relE=find('xl/_rels/workbook.xml.rels'),ctE=find('[Content_Types].xml');
    if(!wbE||!relE||!ctE)return false;
    let wb=dec.decode(wbE.data),rel=dec.decode(relE.data),ct=dec.decode(ctE.data);
    const sheetXml=hiHealthSheetXml();
    let partPath='';
    const existing=wb.match(/<sheet\b[^>]*\bname="[^"]*[Gg]esundheit[^"]*"[^>]*\/>/);
    if(existing){
      const ridM=existing[0].match(/r:id="([^"]+)"/);
      if(ridM){const relM=rel.match(new RegExp('<Relationship\\b[^>]*\\bId="'+ridM[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*/>'));
        if(relM){const tM=relM[0].match(/Target="([^"]+)"/);if(tM)partPath='xl/'+tM[1].replace(/^\//,'').replace(/^xl\//,'');}}
    }
    if(!partPath){
      if(!/<\/sheets>/.test(wb)||!/<\/Relationships>/.test(rel)||!/<\/Types>/.test(ct))return false;
      let maxRid=0;for(const m of rel.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+m[1]);
      let maxSid=0;for(const m of wb.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+m[1]);
      const rid='rId'+(maxRid+1);
      let n=0;do{n++;partPath='xl/worksheets/sheetGesundheit'+n+'.xml';}while(entries.some(e=>e.name===partPath));
      wb=wb.replace('</sheets>',`<sheet name="08 - Gesundheit" sheetId="${maxSid+1}" r:id="${rid}"/></sheets>`);
      rel=rel.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${partPath.split('/').pop()}"/></Relationships>`);
      ct=ct.replace('</Types>',`<Override PartName="/${partPath}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
      wbE.data=enc.encode(wb);relE.data=enc.encode(rel);ctE.data=enc.encode(ct);
    }
    const partE=find(partPath);
    if(partE)partE.data=enc.encode(sheetXml);
    else entries.push({name:partPath,data:enc.encode(sheetXml)});
    return true;
  }catch(e){try{console.error('Gesundheit-Blatt-Injektion fehlgeschlagen',e)}catch(_e){}return false;}
};
// Import-Rücklesung: füllt leere Gesundheitsfelder aus einem „Gesundheit"-Blatt der Stammdaten-Excel
// (nicht-destruktiv – vorhandene Werte bleiben, Diagnosen/Medikamente werden dedupliziert angehängt).
function hiIsoFromCell(v){v=String(v==null?'':v).trim();const de=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);if(de)return `${de[3]}-${de[2].padStart(2,'0')}-${de[1].padStart(2,'0')}`;const iso=/^(\d{4})-(\d{2})-(\d{2})/.exec(v);return iso?iso[0]:v;}
async function hiReadHealthSheet(book){
  try{
    if(!book||!Array.isArray(book.sheets))return;
    const sh=book.sheets.find(s=>norm(s.name).includes('gesundheit'));
    if(!sh)return;
    let rows;try{rows=await XLSX.sheet(book,sh);}catch(_e){return;}
    if(!rows||!rows.length)return;
    const h=hiData();
    const cell=(r,c)=>String((rows[r]&&rows[r][c])!=null?rows[r][c]:'').trim();
    const findRow=label=>{const ln=norm(label);for(let r=0;r<rows.length;r++){if(norm(cell(r,0))===ln)return r;}return -1;};
    const fillEmpty=(k,v)=>{if(v&&!String(h[k]||'').trim())h[k]=v;};
    let ri=findRow('Blutgruppe');if(ri>=0)fillEmpty('bloodType',cell(ri,1));
    ri=findRow('Allergien / Unverträglichkeiten');if(ri>=0)fillEmpty('allergies',cell(ri,1));
    ri=findRow('Anmerkungen zu den Diagnosen');if(ri>=0)fillEmpty('diagnosesNotes',cell(ri,1));
    ri=findRow('Sonstige Hinweise');if(ri>=0)fillEmpty('notes',cell(ri,1));
    const dh=findRow('ICD/DSM-Code');
    if(dh>=0){for(let r=dh+1;r<rows.length;r++){const a=cell(r,0),b=cell(r,1),c=cell(r,2);
      if(!a&&!b&&!c)break;if(norm(a)===norm('Anmerkungen zu den Diagnosen')||norm(a)===norm('Medikation'))break;
      const key=(a+'|'+b).toLowerCase();
      if(!h.diagnoses.some(d=>((d.icd||'')+'|'+(d.text||'')).toLowerCase()===key))h.diagnoses.push({icd:a,text:b,since:hiIsoFromCell(c)});
    }}
    const mh=findRow('Medikament');
    if(mh>=0){for(let r=mh+1;r<rows.length;r++){const a=cell(r,0),b=cell(r,1),c=cell(r,2);
      if(!a&&!b&&!c)break;if(norm(a)===norm('Sonstige Hinweise'))break;
      const key=a.toLowerCase();
      if(a&&!h.medications.some(m=>(m.name||'').toLowerCase()===key))h.medications.push({name:a,dose:b,schedule:c});
    }}
    try{saveState();}catch(_e){}
  }catch(_e){}
}
(function(){try{
  const base=window.importMaster;
  if(typeof base==='function'){
    window.importMaster=async function(){const r=await base.apply(this,arguments);try{await hiReadHealthSheet(parsedMasterArchive);}catch(_e){}return r;};
    try{importMaster=window.importMaster;}catch(_e){}
  }
}catch(_e){}})();
function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-health-menu onclick="window.openHealthModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 6.6a5 5 0 0 0-8.8-1.9A5 5 0 0 0 3.2 6.6c-1 3 1.4 6 8.8 11 7.4-5 9.8-8 8.8-11Z"/><path d="M8 12h2.5l1-2 1.5 3 1-1H16"/></svg></span><span>Gesundheit</span></span><span class="ai-status-indicator" data-health-count title="Behandlungs-Einträge im laufenden Jahr" style="margin-left:auto">•</span></button>`}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-health-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())})}
/* Indikator (Nutzerwunsch): Behandlungs-Einträge (Arzttermine + Krankenhaus + OP) mit Datum im
   laufenden Jahr; 0 = neutral. */
function refreshHiIndicator(){
  let n=0;try{const y=String(new Date().getFullYear());const h=(state.caseData&&state.caseData.healthInfo)||{};['appointments','hospital','procedures'].forEach(k=>{(Array.isArray(h[k])?h[k]:[]).forEach(e=>{if(e&&String(e.from||'').slice(0,4)===y)n++;});});}catch(_e){n=0;}
  document.querySelectorAll('[data-health-count]').forEach(el=>{el.className='ai-status-indicator';el.textContent=n?String(n):'•';el.title=n?(n+(n===1?' Behandlungs-Eintrag':' Behandlungs-Einträge')+' im laufenden Jahr'):'Keine Behandlungs-Einträge im laufenden Jahr';});
}
window.__refreshHiIndicator=refreshHiIndicator;
window.addEventListener('appLoginReady',install);
window.addEventListener('appLoginReady',()=>setTimeout(refreshHiIndicator,900));
setTimeout(install,700);
setTimeout(refreshHiIndicator,1200);
setInterval(refreshHiIndicator,1500);

/* Die mobilen Masken bearbeiten dieselben Gesundheitsdaten in einem geschützten Entwurf. */
let hiMobile=null;
function hiMobileRender(){
 const C=window.__mobileCompletion;if(!C?.active())return false;
 if(!hiMobile){const titles={general:'Allgemein',diagnoses:'Diagnosen',medications:'Medikation',appointments:'Arzttermine',hospital:'Krankenhaus / Pflege',procedures:'Eingriffe / Behandlungen',doctors:'Ärzte / Behandler',emergency:'Notfallkontakte',directives:'Vollmachten & Verfügungen',notes:'Sonstige Hinweise'};
 const generals=[{key:'insurance',label:'Krankenkasse'},{key:'insuranceNumber',label:'Versichertennummer'},{key:'careLevel',label:'Pflegegrad',options:['','0','1','2','3','4','5']},{key:'bloodType',label:'Blutgruppe',combo:'sd_blutgruppe'},{key:'allergies',label:'Allergien / Unverträglichkeiten',type:'textarea'}];
 const fields=k=>k==='general'?generals:k==='notes'?[{key:'notes',label:'Sonstige Hinweise',type:'textarea'}]:k==='directives'?DIRECTIVES.flatMap(d=>[{section:d[0],key:d[1],label:'Status: '+d[0],options:DIR_OPTS},{key:d[2],label:'Aufbewahrung: '+d[0]}]):ARR[k].cols.map(c=>({key:c[0],label:c[1],type:c[3]?.type||(['note','recommendation'].includes(c[0])?'textarea':'text'),combo:c[3]?.combo,placeholder:c[2]}));
 const record=(k,r,i)=>({id:k+':'+i,kind:k,index:i,raw:r,title:ARR[k]?r.name||r.text||hiEventTitle(k,r)||titles[k]:titles[k],meta:titles[k]+(r.from?' · '+hiDE(r.from):''),preview:ARR[k]?r.note||r.schedule||r.field||'':k==='general'?[r.insurance,r.careLevel?'Pflegegrad '+r.careLevel:''].filter(Boolean).join(' · '):'',entries:fields(k).map(f=>[f.label,r[f.key]||'']),search:titles[k]+' '+JSON.stringify(r)});
 hiMobile=C.collection({id:'health',title:'Gesundheit',marker:'hi-mobile',tabs:[{label:'Übersicht',key:'kind',value:''},{label:'Medikation',key:'kind',value:'medications'},{label:'Termine',key:'kind',value:'appointments'},{label:'Notfall',key:'kind',value:'emergency'}],subtitle:personName,records:()=>{const h=hiData();return [...['general','directives','notes'].map(k=>record(k,Object.fromEntries(fields(k).map(f=>[f.key,h[f.key]||(k==='directives'&&f.options?'unbekannt':'')])),0)),...Object.keys(ARR).flatMap(k=>h[k].map((r,i)=>record(k,r,i)))]},filters:[{key:'kind',label:'Bereich',options:Object.entries(titles),match:(r,v)=>r.kind===v}],
 createLabel:'Gesundheitsangabe erfassen',create:api=>C.tools('Gesundheitsangabe erfassen',Object.keys(ARR).map(k=>({label:titles[k],onClick:()=>api.edit(null,{title:titles[k]+' erfassen',fields:fields(k),values:ARR[k].tpl,commit:v=>{const r={...ARR[k].tpl,...v};if('id'in r)r.id=nid();hiData()[k].push(r);hiSyncDocs();saveState()}})}))),
 edit:r=>({title:titles[r.kind]+' bearbeiten',fields:fields(r.kind),values:r.raw,commit:v=>{if(ARR[r.kind])Object.assign(hiData()[r.kind][r.index],v);else Object.assign(hiData(),v);hiSyncDocs();saveState()}}),
 actions:(r,api)=>{const a=[];if(r.kind==='diagnoses')a.push({label:'ICD recherchieren',icon:'search',onClick:()=>window.__hiIcd(r.index)});if(ARR[r.kind])a.push({label:'Löschen',onClick:()=>{if(confirm('Diese Gesundheitsangabe löschen?')){window.__hiDel(r.kind,r.index);api.list()}}});a.push({label:'Notfall-Infoblatt (PDF)',icon:'file',onClick:()=>window.__hiPdf()});return a},
 tools:()=>{const src=document.createElement('div');src.innerHTML=bodyHTML();return [src.querySelector('.hi-switcher'),src.querySelector('.hi-ai-upload'),{label:'Ärzte aus Adressbuch',onClick:()=>window.__hiPickContacts('doctors')},{label:'Notfallkontakte aus Adressbuch',onClick:()=>window.__hiPickContacts('emergency')},{label:'Anmerkungen zu Diagnosen',onClick:()=>hiMobile.edit(null,{title:'Anmerkungen zu Diagnosen',fields:[{key:'diagnosesNotes',label:'Anmerkungen',type:'textarea'}],values:hiData(),commit:v=>{Object.assign(hiData(),v);hiSyncDocs();saveState()}})},{label:'Notfall-Infoblatt (PDF)',onClick:()=>window.__hiPdf()},{label:'Behandlungsverlauf (PDF)',onClick:()=>window.__hiBehandlungsverlaufPdf()},{label:'Gesundheitsunterlagen (PDF)',onClick:()=>window.__hiGesundheitsunterlagenPdf()}]}
 });}
 return hiMobile.render();
}
})();
