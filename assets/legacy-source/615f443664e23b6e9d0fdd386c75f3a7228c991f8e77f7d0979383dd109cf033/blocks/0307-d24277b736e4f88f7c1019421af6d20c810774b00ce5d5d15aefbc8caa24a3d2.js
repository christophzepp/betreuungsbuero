
(function(){
'use strict';
/* Plan Abschnitt AL, Phase 5: Büroorganisation - Fahrtkostennachweis. Schlankes Ergänzungsmodul für
   private Mitarbeiterfahrzeuge (siehe server/routes/mileage.js/db.js für die ausführliche
   Begründung, warum hier bewusst NICHT das volle GoBD-Fahrtenbuch für Dienstwagen gebaut wurde).
   Sichtbarkeit ist serverseitig zeilenbasiert (eigene Fahrten vs. is_admin) - hier clientseitig nur
   entsprechend dargestellt, keine eigene Rechteprüfung nötig. */

const STATUS_LABELS={entwurf:'Entwurf',eingereicht:'Eingereicht',geprueft:'Geprüft',genehmigt:'Genehmigt',ausgezahlt:'Ausgezahlt',abgelehnt:'Abgelehnt'};
let mileageVehicles=[];
let mileageTrips=[];
let mileageFormOpen=false;
let mileageFormEditId=null;
let mileageFormPrefill=null; // Vorbelegung fuer "Duplizieren" - siehe __mileageDuplicate
let mileageCaseLabels=[];
// Nutzerwunsch (Runde 6): Filtern koennen + Fahrtenbuch pro Auto/User anzeigen - vier unabhaengige
// Filter, angewendet VOR der Jahres-Gruppierung. mileageUsers ist nur fuer Admins befuellt (fuer
// das Fahrer-Filter-Dropdown noetig - normale Nutzer sehen ohnehin nur eigene Fahrten, brauchen
// also keinen Fahrer-Filter).
let mileageFilterVehicle='';
let mileageFilterStatus='';
let mileageFilterCase='';
let mileageFilterFahrer='';
let mileageUsers=[];
// Nutzerwunsch Runde 13: echtes Fahrer-Auswahlfeld im Formular (Dropdown Vor-/Nachname), fuer ALLE
// Nutzer verfuegbar - anders als mileageUsers (nur fuer den admin-only Fahrer-FILTER gedacht, siehe
// oben) wird mileageDrivers aus dem universell erreichbaren /api/mileage/drivers-Endpunkt befuellt
// (online) bzw. aus den lokalen Bueromitarbeitenden abgeleitet (lokal, siehe loadMileageData()).
let mileageDrivers=[];
// Nutzerwunsch Runde 13: Bulk-Auswahl in der Fahrtenliste (Status aendern/Loeschen fuer mehrere
// Fahrten gleichzeitig) - haelt ausgewaehlte Fahrt-IDs ueber Filter-/Jahres-Gruppierung hinweg.
let mileageSelectedTripIds=new Set();
let mileageVehicleEditId=null;
// Haelt die ID der Fahrt, fuer die gerade die Einreichen-Unterschrift-Bestaetigung aufgeklappt ist
// (Nutzerwunsch "Unterschriftenoptionen") - nur eine gleichzeitig, analog zum bestehenden
// mileageFormEditId-Muster.
let mileageSignoffTripId=null;
// Nutzerwunsch Runde 10: im Lokal-Modus gibt es keine admin-pflegbare Kilometersatz-Tabelle
// (mileage_rates, server/routes/mileage.js) - fester Pauschalsatz wie der serverseitige Default,
// siehe Plan Abschnitt AL Phase 5 ("Default-Zeile 0,30 €/km").
const MILEAGE_LOCAL_RATE=0.30;

function fmtEuro3(n){
  const v=Number(n)||0;
  return v.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
}
function mileageOfficeCompanyName(){
  try{
    const op=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile);
    const name=op&&(op.companyName||op.company||op.name);
    if(name)return String(name).trim();
  }catch(_e){}
  return (typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)?String(OFFICE.name).trim():'';
}
function fmtKm(n){
  const v=Number(n)||0;
  return v.toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' km';
}
function tripYear(datum){
  const m=/(\d{4})/.exec(String(datum||''));
  return m?m[1]:'?';
}
// Datum wird als TT.MM.JJJJ gespeichert (__dateFieldValue) - ein direkter localeCompare() auf diesen
// Rohstring sortiert nach TAG zuerst (z.B. "15.01.2026" > "03.02.2026" trotz frueherem Kalenderdatum,
// gefunden beim Verifizieren des Lokal-Modus-Excel-Exports, Runde 10). Umwandlung in JJJJMMTT vor dem
// Vergleich sortiert korrekt chronologisch.
function deDateSortKey(datum){
  const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(datum||''));
  return m?`${m[3]}${m[2].padStart(2,'0')}${m[1].padStart(2,'0')}`:String(datum||'');
}

async function fetchJson(url){
  try{
    const res=await fetch(url,{credentials:'same-origin'});
    if(!res.ok){if(res.status===403)toast('Keine Berechtigung.');return null}
    return await res.json();
  }catch(_e){toast('Server nicht erreichbar.');return null}
}

async function loadMileageData(){
  // Nutzerwunsch Runde 10: Lokal-Modus hat weder eine Server-Fallliste noch einen Nutzerverwaltungs-
  // Endpunkt - window.bueroLocal/window.caseRegistry uebernehmen deren Rolle; das Fahrer-Filter
  // (mileageUsers, ohnehin nur fuer Admins gedacht) bleibt dort leer, da es kein Mehrnutzerkonzept
  // im Lokal-Modus gibt (siehe Recherche vor dieser Aenderung).
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    mileageVehicles=(window.bueroLocal.mileageVehicles||[]).slice();
    mileageTrips=(window.bueroLocal.mileageTrips||[]).slice();
    mileageCaseLabels=(window.caseRegistry||[]).filter(e=>!e.archived).map(e=>e.label).filter(Boolean);
    mileageUsers=[];
    // Nutzerwunsch Runde 13: lokal gibt es keine Nutzerverwaltung - die bereits vorhandenen
    // Bueromitarbeitenden (Buerostammdaten) sind das naheliegende lokale Aequivalent zur
    // serverseitigen /api/mileage/drivers-Liste.
    mileageDrivers=(window.bueroLocal.officeEmployees||[]).map(e=>({id:e.id,name:[e.firstName,e.lastName].filter(Boolean).join(' ')||e.email||'Mitarbeiter'}));
    pruneMileageSelection();
    return;
  }
  const isAdmin=!!window.__currentUser?.isAdmin;
  const [vData,tData,cData,uData,dData]=await Promise.all([
    fetchJson('/api/mileage/vehicles'),
    fetchJson('/api/mileage/trips'),
    fetch('/api/cases',{credentials:'same-origin'}).then(r=>r.ok?r.json():{cases:[]}).catch(()=>({cases:[]})),
    isAdmin?fetch('/api/admin/users',{credentials:'same-origin'}).then(r=>r.ok?r.json():{users:[]}).catch(()=>({users:[]})):Promise.resolve({users:[]}),
    fetchJson('/api/mileage/drivers')
  ]);
  mileageVehicles=vData?vData.vehicles:[];
  mileageTrips=tData?tData.trips:[];
  mileageCaseLabels=(cData.cases||[]).filter(c=>!c.archived).map(c=>c.label).filter(Boolean);
  mileageUsers=uData.users||[];
  mileageDrivers=dData?dData.drivers:[];
  pruneMileageSelection();
}

function pruneMileageSelection(){
  mileageSelectedTripIds=new Set([...mileageSelectedTripIds].filter(id=>mileageTrips.some(t=>t.id===id)));
}

// Einheitliche Fahrer-Beschriftung fuer Liste UND Filter: bevorzugt mileageDrivers (fuer ALLE
// Nutzer verfuegbar - lokal aus bueroLocal.officeEmployees, online aus /api/mileage/drivers),
// Fallback mileageUsers (nur Admins, /api/admin/users) - behebt die bisherige Zwei-Quellen-
// Inkonsistenz zwischen Formular-Dropdown und Admin-Filter.
function mileageDriverLabel(userId){
  if(userId==null||userId==='')return '';
  const d=mileageDrivers.find(x=>String(x.id)===String(userId));
  if(d)return d.name;
  const u=mileageUsers.find(x=>String(x.id)===String(userId));
  return u?u.displayName:`Nutzer #${userId}`;
}

// Filter werden VOR der Jahres-Gruppierung angewendet - deckt sowohl "Fahrtenbuch pro Auto" als
// auch (fuer Admins) "pro Mitarbeiter" ab, ohne eine separate Ansicht bauen zu muessen.
function filteredMileageTrips(){
  return mileageTrips.filter(t=>
    (!mileageFilterVehicle||t.vehicleId===mileageFilterVehicle)&&
    (!mileageFilterStatus||t.status===mileageFilterStatus)&&
    (!mileageFilterCase||t.caseLabel===mileageFilterCase)&&
    (!mileageFilterFahrer||String(t.fahrerUserId)===mileageFilterFahrer)
  );
}

function mileageFilterBarHTML(){
  const isAdmin=!!window.__currentUser?.isAdmin;
  const vehicleOptions=mileageVehicles.map(v=>`<option value="${escAttr(v.id)}" ${mileageFilterVehicle===v.id?'selected':''}>${esc(v.kennzeichen)}</option>`).join('');
  const statusOptions=Object.keys(STATUS_LABELS).map(s=>`<option value="${s}" ${mileageFilterStatus===s?'selected':''}>${STATUS_LABELS[s]}</option>`).join('');
  const caseOptions=mileageCaseLabels.map(l=>`<option value="${escAttr(l)}" ${mileageFilterCase===l?'selected':''}>${esc(l)}</option>`).join('');
  const fahrerIds=[...new Set(mileageTrips.map(t=>t.fahrerUserId))].filter(id=>id!=null&&id!=='');
  const fahrerOptions=fahrerIds.map(id=>`<option value="${id}" ${mileageFilterFahrer===String(id)?'selected':''}>${esc(mileageDriverLabel(id))}</option>`).join('');
  return `<div class="mileage-filters">
    <div class="review-field"><label>Fahrzeug</label><select onchange="window.__mileageFilterChange('vehicle',this.value)"><option value="">Alle Fahrzeuge</option>${vehicleOptions}</select></div>
    ${isAdmin?`<div class="review-field"><label>Fahrer</label><select onchange="window.__mileageFilterChange('fahrer',this.value)"><option value="">Alle Fahrer</option>${fahrerOptions}</select></div>`:''}
    <div class="review-field"><label>Fall</label><select class="mobile-case-picker-v171" onchange="window.__mileageFilterChange('case',this.value)"><option value="">Alle Fälle</option>${caseOptions}</select></div>
    <div class="review-field"><label>Status</label><select onchange="window.__mileageFilterChange('status',this.value)"><option value="">Alle Status</option>${statusOptions}</select></div>
    <button type="button" class="btn light mileage-filter-reset" style="height:32px" onclick="window.__mileageFilterReset()">Filter zurücksetzen</button>
  </div>`;
}

window.__mileageFilterChange=function(field,value){
  if(field==='vehicle')mileageFilterVehicle=value;
  else if(field==='status')mileageFilterStatus=value;
  else if(field==='case')mileageFilterCase=value;
  else if(field==='fahrer')mileageFilterFahrer=value;
  renderMileageModal();
};
window.__mileageFilterReset=function(){
  mileageFilterVehicle='';mileageFilterStatus='';mileageFilterCase='';mileageFilterFahrer='';
  renderMileageModal();
};

window.__mileageAddVehicle=async function(){
  const kennzeichen=document.getElementById('mileageNewVehiclePlate').value.trim();
  const modell=document.getElementById('mileageNewVehicleModel').value.trim();
  const note=(document.getElementById('mileageNewVehicleNote')?.value||'').trim();
  if(!kennzeichen){toast('Kennzeichen erforderlich.');return}
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.mileageVehicles.push({id:window.newBueroLocalId(),kennzeichen,herstellerModell:modell,status:'aktiv',note,ownerUserId:null});
    window.saveBueroLocal();
    toast('Fahrzeug angelegt.');
    await renderMileageModal();
    return;
  }
  try{
    const res=await fetch('/api/mileage/vehicles',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kennzeichen,herstellerModell:modell,note})});
    if(!res.ok){toast('Fahrzeug konnte nicht angelegt werden.');return}
    toast('Fahrzeug angelegt.');
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

function vehicleLabel(id){
  const v=mileageVehicles.find(x=>x.id===id);
  return v?`${v.kennzeichen}${v.herstellerModell?' ('+v.herstellerModell+')':''}`:'(unbekanntes Fahrzeug)';
}

// Saubere, einfarbige Feather-Icons (currentColor) statt der uneinheitlich gerenderten Emoji.
const MICON={
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  calendar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  pin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  // Strecke/Route: Start- und Zielpunkt, verbunden durch eine gepunktete Route (passt zu „Entfernung
  // berechnen" – im Stil der übrigen Feather-Icons, stroke = currentColor).
  route:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><line x1="7.8" y1="16.2" x2="16.2" y2="7.8" stroke-dasharray="2 2.6"/></svg>',
  swap:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 4 7 20"/><polyline points="3 8 7 4 11 8"/><polyline points="17 20 17 4"/><polyline points="13 16 17 20 21 16"/></svg>'
};

function tripFormHTML(){
  // mileageFormPrefill (Nutzerwunsch Runde 11, "Duplizieren+Tauschen"): Vorbelegung fuer eine NEUE
  // Fahrt (mileageFormEditId bleibt null, __mileageSave() legt also eine eigenstaendige Zeile an,
  // statt die Quellfahrt zu ueberschreiben) - dieselbe Feld-Shape wie ein echtes Fahrt-Objekt, daher
  // hier transparent als "t" behandelbar, ganz ohne die Vorlage selbst anzufassen.
  const t=mileageFormEditId?mileageTrips.find(x=>x.id===mileageFormEditId):mileageFormPrefill;
  const addrGroup=(which,value)=>`
        <div class="mileage-addr-group">
          <input id="mileageForm${which==='start'?'Start':'Ziel'}" value="${escAttr(value||'')}">
          <button type="button" class="mileage-iconbtn" title="Büroadresse übernehmen" onclick="window.__mileageUseOfficeAddress('${which}')">${MICON.home}</button>
          <button type="button" class="mileage-iconbtn" title="Adresse vervollständigen" onclick="window.__mileageCompleteAddress('${which}')">${MICON.search}</button>
        </div>`;
  return `<div class="finance-form mileage-form">
    <div class="review-grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="review-field"><label>Fahrzeug</label><select id="mileageFormVehicle">${mileageVehicles.map(v=>`<option value="${escAttr(v.id)}" ${t&&t.vehicleId===v.id?'selected':''}>${esc(v.kennzeichen)}</option>`).join('')}</select></div>
      <div class="review-field"><label>Fahrer</label><select id="mileageFormFahrer"><option value="">— nicht zugeordnet —</option>${mileageDrivers.map(d=>`<option value="${escAttr(d.id)}" ${t&&String(t.fahrerUserId)===String(d.id)?'selected':''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div class="review-field"><label>Datum</label>${window.__dateFieldHTML('mileageFormDatum',t?t.datum:'')}</div>
    </div>
    <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
      <div class="review-field"><label>Fall (optional)</label><select id="mileageFormCaseLabel"><option value="">Kein Fall zugeordnet</option>${mileageCaseLabels.map(l=>`<option value="${escAttr(l)}" ${t&&t.caseLabel===l?'selected':''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="review-field"><label>Fahranlass / Betreuungsangelegenheit</label><input id="mileageFormFahranlass" value="${escAttr(t?t.fahranlass:'')}"></div>
    </div>
    <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
      <div class="review-field"><label>Startadresse</label>${addrGroup('start',t?t.startAdresse:'')}</div>
      <div class="review-field"><label>Zieladresse</label>${addrGroup('ziel',t?t.zielAdresse:'')}</div>
    </div>
    <div class="mileage-tools-row">
      <div class="review-field mileage-km-field"><label>Strecke in Kilometer</label><input type="number" step="0.1" id="mileageFormKm" value="${t?t.kilometer:''}"></div>
      <button type="button" class="btn light mileage-textbtn" title="Entfernung automatisch berechnen" onclick="window.__mileageCalcDistance()">${MICON.route}<span>Entfernung berechnen</span></button>
      <button type="button" class="btn light mileage-textbtn" title="Datum, Anlass, Zieladresse und Fall aus einem Kalendertermin übernehmen" onclick="window.__mileageToggleCalendarPicker()">${MICON.calendar}<span>Fahrt aus Kalender übernehmen</span></button>
      <button type="button" class="btn light mileage-textbtn" title="Startadresse und Zieladresse vertauschen" onclick="window.__mileageSwapStartZiel()">${MICON.swap}<span>Start und Ziel vertauschen</span></button>
    </div>
    <div id="mileageCalPicker" class="mileage-cal-picker" style="display:none;margin-bottom:12px"></div>
    <div class="mileage-form-footer">
      <button type="button" class="btn secondary" onclick="window.__mileageCancelForm()">Abbrechen</button>
      <button type="button" class="btn" onclick="window.__mileageSave()">Speichern</button>
    </div>
  </div>`;
}
// Nutzerwunsch Runde 12: Start/Ziel-Tausch gehoert fest in den Editor (nicht mehr an "Duplizieren"
// gekoppelt) - vertauscht direkt die beiden Eingabefelder, ohne Neu-Rendern noetig.
window.__mileageSwapStartZiel=function(){
  const startInput=document.getElementById('mileageFormStart');
  const zielInput=document.getElementById('mileageFormZiel');
  if(!startInput||!zielInput)return;
  const tmp=startInput.value;
  startInput.value=zielInput.value;
  zielInput.value=tmp;
};

window.__mileageNew=function(){
  if(!mileageVehicles.length){toast('Bitte zuerst ein Fahrzeug anlegen.');return}
  mileageFormEditId=null;mileageFormPrefill=null;mileageFormOpen=true;renderMileageModal();
};
window.__mileageEdit=function(id){mileageFormEditId=id;mileageFormPrefill=null;mileageFormOpen=true;renderMileageModal();};
window.__mileageCancelForm=function(){mileageFormEditId=null;mileageFormPrefill=null;mileageFormOpen=false;renderMileageModal();};
// Nutzerwunsch Runde 12: "Duplizieren" legt jetzt eine reine 1:1-Kopie an (Start/Ziel NICHT mehr
// automatisch vertauscht - das macht seit dieser Runde der eigene "Start und Ziel tauschen"-Button
// direkt im Editor, siehe window.__mileageSwapStartZiel). Alles bleibt vor dem Speichern frei
// nachbearbeitbar, inkl. eines Klicks auf den Tausch-Button falls doch ein Rückweg gemeint war.
window.__mileageDuplicate=function(id){
  const t=mileageTrips.find(x=>x.id===id);
  if(!t)return;
  mileageFormEditId=null;
  mileageFormPrefill={vehicleId:t.vehicleId,fahrerUserId:t.fahrerUserId,datum:t.datum,fahranlass:t.fahranlass,caseLabel:t.caseLabel,startAdresse:t.startAdresse,zielAdresse:t.zielAdresse,kilometer:t.kilometer};
  mileageFormOpen=true;
  renderMileageModal();
};
// Nutzerwunsch Runde 11: "die Stammadresse des Betreuungsbüro leicht als Start- oder Ziel
// festlegen können" - befuellt das jeweilige Feld direkt mit der formatierten Bürostammadresse
// (siehe office-profile-script-v1/refreshOfficeProfileCache, window.officeProfile.formattedAddress).
window.__mileageUseOfficeAddress=function(which){
  const address=window.officeProfile?.formattedAddress;
  if(!address){toast('Keine Bürostammadresse hinterlegt (siehe Einstellungen → Bürostammdaten).');return}
  const input=document.getElementById(which==='start'?'mileageFormStart':'mileageFormZiel');
  if(input)input.value=address;
};

/* Nutzerwunsch: "Fahrt aus Kalender importieren/übernehmen" - ein Kalendertermin liefert Datum,
   Fahranlass (Titel), Zieladresse (Ort) und Fall-Zuordnung. Die Termin-Funktionen des Kalender-
   Moduls (calEventsRaw etc.) sind nicht exportiert - deshalb hier derselbe Zwei-Wege-Lesepfad:
   online /api/calendar/events, lokal der von calendar-todo-script-v1 exponierte localStorage-
   Schluessel (window.CAL_STORAGE_KEY). Bewusst OHNE Serien-Expansion: fuer die Uebernahme reicht
   der Basistermin, eine Serien-Fahrt wird ohnehin je Fahrt einzeln erfasst.
   Wichtig: der Picker fuellt die Formularfelder DIREKT im DOM (kein renderMileageModal()) -
   ein Neu-Rendern wuerde bereits getippte, noch ungespeicherte Feldwerte verwerfen. */
let mileageCalEvents=[];
async function mileageLoadCalendarEvents(){
  let events=[];
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    try{events=JSON.parse(localStorage.getItem(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1')||'[]')||[]}catch(_e){events=[]}
  }else{
    try{
      const res=await fetch('/api/calendar/events',{credentials:'same-origin'});
      if(res.ok)events=(await res.json()).events||[];
    }catch(_e){events=[]}
  }
  // Fenster: 90 Tage zurueck bis 30 Tage voraus (Fahrten werden meist nachtraeglich erfasst),
  // neueste zuerst, Deckel 40 Eintraege - haelt den Picker kompakt.
  const now=Date.now();
  const min=now-90*86400000, max=now+30*86400000;
  return events
    .filter(e=>e&&e.startAt)
    .filter(e=>{const ts=new Date(e.startAt).getTime();return !isNaN(ts)&&ts>=min&&ts<=max})
    .sort((a,b)=>String(b.startAt).localeCompare(String(a.startAt)))
    .slice(0,40);
}
window.__mileageToggleCalendarPicker=async function(){
  const box=document.getElementById('mileageCalPicker');
  if(!box)return;
  if(box.style.display!=='none'){box.style.display='none';return}
  box.style.display='block';
  box.innerHTML='<div style="padding:8px;color:var(--muted);font-size:12px">Lade Termine …</div>';
  mileageCalEvents=await mileageLoadCalendarEvents();
  if(!mileageCalEvents.length){
    box.innerHTML='<div style="padding:8px;color:var(--muted);font-size:12px">Keine Termine im Zeitraum (90 Tage zurück bis 30 Tage voraus) gefunden.</div>';
    return;
  }
  box.innerHTML=mileageCalEvents.map((e,i)=>{
    const d=window.__isoToGermanDate(String(e.startAt).slice(0,10));
    return `<button type="button" class="mileage-cal-entry" onclick="window.__mileageApplyCalendarEvent(${i})">
      <span class="mileage-cal-date">${esc(d)}</span>${esc(e.title||'(ohne Titel)')}${e.location?` <span class="mileage-cal-loc">· ${esc(e.location)}</span>`:''}${e.caseLabel?` <span class="mileage-cal-loc">· ${esc(e.caseLabel)}</span>`:''}
    </button>`;
  }).join('');
};
window.__mileageApplyCalendarEvent=function(i){
  const e=mileageCalEvents[i];
  if(!e)return;
  const set=(id,v)=>{const el=document.getElementById(id);if(el&&v)el.value=v};
  set('mileageFormDatum',String(e.startAt).slice(0,10));
  set('mileageFormFahranlass',e.title||'');
  set('mileageFormZiel',e.location||'');
  const caseSel=document.getElementById('mileageFormCaseLabel');
  if(caseSel&&e.caseLabel&&[...caseSel.options].some(o=>o.value===e.caseLabel))caseSel.value=e.caseLabel;
  const box=document.getElementById('mileageCalPicker');
  if(box)box.style.display='none';
  toast(e.location?'Termin übernommen (Datum, Anlass, Ziel'+(e.caseLabel?', Fall':'')+').':'Termin übernommen (ohne Zieladresse - der Termin hat keinen Ort).');
};

// Nutzerwunsch Runde 11/12: Entfernung zwischen Start-/Zieladresse sowie Adressvervollstaendigung
// automatisch bestimmen, ueber den in den Karten-Einstellungen gewaehlten Anbieter (Google Maps/
// OpenStreetMap/HERE, siehe map-settings-script-v1). Online: IMMER serverseitiger Proxy
// (/api/mileage/distance, /api/map-settings/complete-address) - ein evtl. hinterlegter API-
// Schluessel verlaesst den Server nie (gleiches Geheimhaltungsprinzip wie SMTP/AI-Zugangsdaten),
// UND bei OpenStreetMap/Nominatim ist das serverseitig ohnehin Pflicht (Nominatims Nutzungs-
// bedingungen verlangen einen aussagekraeftigen User-Agent, den ein Browser-fetch nicht setzen
// kann - siehe server/map-providers.js). Lokal: es gibt keinen Server, der einen Schluessel
// verstecken koennte - Google/HERE-Schluessel liegen bewusst lokal im Klartext (window.bueroLocal.
// mapSettings, siehe map-settings-script-v1), OpenStreetMap braucht gar keinen Schluessel und ist
// daher im Lokal-Modus der einzige Anbieter, der wirklich "von selbst" funktioniert. Google laeuft
// lokal ueber die JS-SDK (DistanceMatrixService/Geocoder), NICHT ueber die REST-APIs - letztere
// unterstuetzen aus Sicherheitsgruenden kein CORS fuer Browser-Aufrufe.
function ensureGoogleMapsScriptLoaded(apiKey){
  if(window.google?.maps?.DistanceMatrixService)return Promise.resolve();
  if(window.__googleMapsLoadPromise)return window.__googleMapsLoadPromise;
  window.__googleMapsLoadPromise=new Promise((resolve,reject)=>{
    const s=document.createElement('script');
    s.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geocoding`;
    s.async=true;
    s.onload=()=>resolve();
    s.onerror=()=>reject(new Error('Google Maps JavaScript-SDK konnte nicht geladen werden.'));
    document.head.appendChild(s);
  });
  return window.__googleMapsLoadPromise;
}
// Bei einem ungueltigen API-Schluessel meldet das Google-Maps-JS-SDK den Fehler nur als Konsolen-
// Warnung (InvalidKeyMapError) und ruft den jeweiligen Callback NIE auf - ohne ein Timeout wuerde
// das Promise ewig haengen bleiben und der Nutzer saehe weder Ergebnis noch Fehlermeldung (per
// Test mit einem absichtlich ungueltigen Schluessel bestaetigt).
function withGoogleTimeout(promise){
  const timeout=new Promise((_resolve,reject)=>setTimeout(()=>reject(new Error('Zeitüberschreitung - bitte den hinterlegten Google-Maps-API-Schlüssel prüfen (siehe Einstellungen → Karten-Einstellungen).')),12000));
  return Promise.race([promise,timeout]);
}
async function localGoogleMapsDistance(origin,destination,apiKey){
  await ensureGoogleMapsScriptLoaded(apiKey);
  return withGoogleTimeout(new Promise((resolve,reject)=>{
    const service=new google.maps.DistanceMatrixService();
    service.getDistanceMatrix({origins:[origin],destinations:[destination],travelMode:google.maps.TravelMode.DRIVING,unitSystem:google.maps.UnitSystem.METRIC},(response,status)=>{
      if(status!=='OK'){reject(new Error('Google Maps: '+status));return}
      const element=response.rows?.[0]?.elements?.[0];
      if(!element||element.status!=='OK'){reject(new Error('Route konnte nicht berechnet werden. Bitte Adressen prüfen.'));return}
      resolve(Math.round(element.distance.value/1000*10)/10);
    });
  }));
}
async function localGoogleGeocode(query,apiKey){
  await ensureGoogleMapsScriptLoaded(apiKey);
  return withGoogleTimeout(new Promise((resolve,reject)=>{
    const geocoder=new google.maps.Geocoder();
    geocoder.geocode({address:query},(results,status)=>{
      if(status!=='OK'||!results?.[0]){reject(new Error('Google Maps: '+status));return}
      resolve(results[0].formatted_address);
    });
  }));
}
// OpenStreetMap (Nominatim) direkt aus dem Browser - fuer den Lokal-Modus akzeptabel (interaktive
// Einzelklicks, kein Batch-Betrieb), auch wenn ein Browser-fetch keinen eigenen User-Agent setzen
// kann (im Gegensatz zum serverseitigen Online-Pfad, siehe server/map-providers.js).
async function localOsmGeocode(query){
  const res=await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(query)}`);
  if(!res.ok)throw new Error('OpenStreetMap (Nominatim) nicht erreichbar.');
  const data=await res.json();
  if(!Array.isArray(data)||!data.length)throw new Error('Adresse nicht gefunden.');
  return data[0];
}
async function localOsmDistance(origin,destination){
  const [o,d]=await Promise.all([localOsmGeocode(origin),localOsmGeocode(destination)]);
  const res=await fetch(`https://router.project-osrm.org/route/v1/driving/${o.lon},${o.lat};${d.lon},${d.lat}?overview=false`);
  if(!res.ok)throw new Error('OSRM-Router nicht erreichbar.');
  const data=await res.json();
  if(data.code!=='Ok'||!data.routes?.[0])throw new Error('Route konnte nicht berechnet werden. Bitte Adressen prüfen.');
  return Math.round(data.routes[0].distance/1000*10)/10;
}
async function localHereGeocode(query,apiKey){
  const res=await fetch(`https://geocode.search.hereapi.com/v1/geocode?q=${encodeURIComponent(query)}&apiKey=${encodeURIComponent(apiKey)}`);
  const data=await res.json();
  if(!res.ok)throw new Error(`HERE: ${data.title||data.error_description||res.status}`);
  const item=data.items?.[0];
  if(!item)throw new Error('Adresse nicht gefunden.');
  return {lat:item.position.lat,lng:item.position.lng,label:item.address?.label||query};
}
async function localHereDistance(origin,destination,apiKey){
  const [o,d]=await Promise.all([localHereGeocode(origin,apiKey),localHereGeocode(destination,apiKey)]);
  const res=await fetch(`https://router.hereapi.com/v8/routes?transportMode=car&origin=${o.lat},${o.lng}&destination=${d.lat},${d.lng}&return=summary&apiKey=${encodeURIComponent(apiKey)}`);
  const data=await res.json();
  if(!res.ok)throw new Error(`HERE: ${data.title||data.error_description||res.status}`);
  const summary=data.routes?.[0]?.sections?.[0]?.summary;
  if(!summary)throw new Error('Route konnte nicht berechnet werden. Bitte Adressen prüfen.');
  return Math.round(summary.length/1000*10)/10;
}
async function localMapProviderDistance(origin,destination){
  const settings=window.bueroLocal.mapSettings||{};
  const provider=settings.activeProvider||'osm';
  if(provider==='google'){
    if(!settings.googleMapsApiKey)throw new Error('Kein Google-Maps-API-Schlüssel hinterlegt (siehe Einstellungen → Karten-Einstellungen).');
    return localGoogleMapsDistance(origin,destination,settings.googleMapsApiKey);
  }
  if(provider==='here'){
    if(!settings.hereApiKey)throw new Error('Kein HERE-API-Schlüssel hinterlegt (siehe Einstellungen → Karten-Einstellungen).');
    return localHereDistance(origin,destination,settings.hereApiKey);
  }
  return localOsmDistance(origin,destination);
}
async function localMapProviderCompleteAddress(query){
  const settings=window.bueroLocal.mapSettings||{};
  const provider=settings.activeProvider||'osm';
  if(provider==='google'){
    if(!settings.googleMapsApiKey)throw new Error('Kein Google-Maps-API-Schlüssel hinterlegt (siehe Einstellungen → Karten-Einstellungen).');
    return localGoogleGeocode(query,settings.googleMapsApiKey);
  }
  if(provider==='here'){
    if(!settings.hereApiKey)throw new Error('Kein HERE-API-Schlüssel hinterlegt (siehe Einstellungen → Karten-Einstellungen).');
    return (await localHereGeocode(query,settings.hereApiKey)).label;
  }
  return (await localOsmGeocode(query)).display_name;
}
window.__mileageCalcDistance=async function(){
  const start=document.getElementById('mileageFormStart')?.value.trim();
  const ziel=document.getElementById('mileageFormZiel')?.value.trim();
  if(!start||!ziel){toast('Bitte zuerst Start- und Zieladresse eingeben.');return}
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    try{
      const km=await localMapProviderDistance(start,ziel);
      const input=document.getElementById('mileageFormKm');
      if(input)input.value=km;
      toast(`Entfernung: ${km} km`);
    }catch(e){toast('Entfernungsberechnung fehlgeschlagen: '+(e.message||e));}
    return;
  }
  try{
    const res=await fetch(`/api/mileage/distance?origin=${encodeURIComponent(start)}&destination=${encodeURIComponent(ziel)}`,{credentials:'same-origin'});
    const data=await res.json();
    if(!res.ok){toast(data.error||'Entfernungsberechnung fehlgeschlagen.');return}
    const input=document.getElementById('mileageFormKm');
    if(input)input.value=data.km;
    toast(`Entfernung: ${data.km} km`);
  }catch(_e){toast('Server nicht erreichbar.');}
};
// Wiederverwendbar (Nutzerwunsch: auch im Posteingang-Fahrtkostennachweis): Kilometer aus Start/Ziel
// über den eingestellten Kartenanbieter. Rückgabe = km (Zahl/String) oder wirft mit Meldung.
window.__mileageDistanceKm=async function(start,ziel){
  start=String(start||'').trim();ziel=String(ziel||'').trim();
  if(!start||!ziel)throw new Error('Bitte Start- und Zieladresse angeben.');
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return await localMapProviderDistance(start,ziel);
  const res=await fetch(`/api/mileage/distance?origin=${encodeURIComponent(start)}&destination=${encodeURIComponent(ziel)}`,{credentials:'same-origin'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||'Entfernungsberechnung fehlgeschlagen.');
  return data.km;
};
// Nutzerwunsch Runde 12: Adresse auf Knopfdruck vervollstaendigen (freier/unvollstaendiger Text ->
// beste Treffer-Formatierung des aktiven Kartenanbieters).
window.__mileageCompleteAddress=async function(which){
  const input=document.getElementById(which==='start'?'mileageFormStart':'mileageFormZiel');
  const query=input?.value.trim();
  if(!query){toast('Bitte zuerst eine Adresse eingeben.');return}
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    try{
      const formatted=await localMapProviderCompleteAddress(query);
      if(input)input.value=formatted;
      toast('Adresse vervollständigt.');
    }catch(e){toast('Adresse konnte nicht vervollständigt werden: '+(e.message||e));}
    return;
  }
  try{
    const res=await fetch(`/api/map-settings/complete-address?query=${encodeURIComponent(query)}`,{credentials:'same-origin'});
    const data=await res.json();
    if(!res.ok){toast(data.error||'Adresse konnte nicht vervollständigt werden.');return}
    if(input)input.value=data.formattedAddress;
    toast('Adresse vervollständigt.');
  }catch(_e){toast('Server nicht erreichbar.');}
};

/* Kopflose Fahrt-Anlage fuer den Schnelldialog der Falluebersicht (2026-07-26).
   loadMileageData ist modulintern (IIFE-Scope-Falle), deshalb werden Fahrzeuge und Fahrer hier
   ueber DIESELBEN Quellen geholt wie dort: lokal aus bueroLocal, online aus den Routen. Die Fahrt
   entsteht mit DEMSELBEN Payload wie in __mileageSave - lokal einschliesslich der Felder, die
   sonst der Server setzt (erstattungsbetrag, status, Unterschriftsfelder). */
window.__mileageQuickLists=async function(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const bl=window.bueroLocal||{};
    return {vehicles:(bl.mileageVehicles||[]).slice(),
      drivers:(bl.officeEmployees||[]).map(e=>({id:e.id,name:[e.firstName,e.lastName].filter(Boolean).join(' ')||e.email||'Mitarbeiter'}))};
  }
  const g=async u=>{try{const r=await fetch(u,{credentials:'same-origin'});return r.ok?await r.json():null}catch(_e){return null}};
  const [v,d]=await Promise.all([g('/api/mileage/vehicles'),g('/api/mileage/drivers')]);
  return {vehicles:(v&&v.vehicles)||[],drivers:(d&&d.drivers)||[]};
};
window.__mileageQuickCreate=async function(payload){
  const p=payload||{};
  const body={vehicleId:p.vehicleId,datum:p.datum,fahrerUserId:p.fahrerUserId||null,
    fahranlass:String(p.fahranlass||'').trim(),caseLabel:String(p.caseLabel||''),
    startAdresse:String(p.startAdresse||'').trim(),zielAdresse:String(p.zielAdresse||'').trim(),
    kilometer:p.kilometer};
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const bl=window.bueroLocal||{};
    const list=bl.mileageTrips=bl.mileageTrips||[];
    const km=Number(body.kilometer)||0;
    const rec=Object.assign({id:window.newBueroLocalId()},body,{kilometer:km,
      erstattungsbetrag:Math.round(km*MILEAGE_LOCAL_RATE*100)/100,status:'entwurf',
      fahrerUnterschrift:'',fahrerUnterschriftAm:'',prueferUnterschrift:'',prueferUnterschriftAm:''});
    list.push(rec);window.saveBueroLocal();
    return rec;
  }
  const res=await fetch('/api/mileage/trips',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!res.ok){let m='Fahrt konnte nicht gespeichert werden.';try{m=(await res.json()).error||m}catch(_e){}throw new Error(m)}
  return await res.json();
};
window.__mileageSave=async function(){
  const vehicleId=document.getElementById('mileageFormVehicle').value;
  const datum=window.__dateFieldValue('mileageFormDatum');
  const kilometer=document.getElementById('mileageFormKm').value;
  if(!vehicleId||!datum||!kilometer){toast('Fahrzeug, Datum und Kilometer erforderlich.');return}
  const fahrerUserId=document.getElementById('mileageFormFahrer').value||null;
  const payload={
    vehicleId,datum,fahrerUserId,
    fahranlass:document.getElementById('mileageFormFahranlass').value.trim(),
    caseLabel:document.getElementById('mileageFormCaseLabel').value,
    startAdresse:document.getElementById('mileageFormStart').value.trim(),
    zielAdresse:document.getElementById('mileageFormZiel').value.trim(),
    kilometer
  };
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.mileageTrips;
    const km=Number(payload.kilometer)||0;
    if(mileageFormEditId){
      const idx=list.findIndex(x=>x.id===mileageFormEditId);
      if(idx>=0)list[idx]={...list[idx],...payload,kilometer:km,erstattungsbetrag:Math.round(km*MILEAGE_LOCAL_RATE*100)/100};
    }else{
      list.push({id:window.newBueroLocalId(),...payload,kilometer:km,erstattungsbetrag:Math.round(km*MILEAGE_LOCAL_RATE*100)/100,status:'entwurf',fahrerUnterschrift:'',fahrerUnterschriftAm:'',prueferUnterschrift:'',prueferUnterschriftAm:''});
    }
    window.saveBueroLocal();
    toast('Gespeichert.');
    mileageFormEditId=null;mileageFormPrefill=null;mileageFormOpen=false;
    await renderMileageModal();
    return;
  }
  try{
    const url=mileageFormEditId?`/api/mileage/trips/${encodeURIComponent(mileageFormEditId)}`:'/api/mileage/trips';
    const res=await fetch(url,{method:mileageFormEditId?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Speichern fehlgeschlagen.');return}
    toast('Gespeichert.');
    mileageFormEditId=null;mileageFormPrefill=null;mileageFormOpen=false;
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

window.__mileageDelete=async function(id){
  if(!confirm('Diese Fahrt wirklich löschen?'))return;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.mileageTrips;
    const idx=list.findIndex(x=>x.id===id);
    if(idx>=0)list.splice(idx,1);
    window.saveBueroLocal();
    toast('Gelöscht.');
    await renderMileageModal();
    return;
  }
  try{
    const res=await fetch(`/api/mileage/trips/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
    if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Löschen fehlgeschlagen.');return}
    toast('Gelöscht.');
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

window.__mileageSetStatus=async function(id,status){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const t=window.bueroLocal.mileageTrips.find(x=>x.id===id);
    if(t)t.status=status;
    window.saveBueroLocal();
    toast('Status aktualisiert.');
    await renderMileageModal();
    return;
  }
  try{
    const res=await fetch(`/api/mileage/trips/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});
    if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Status konnte nicht geändert werden.');return}
    toast('Status aktualisiert.');
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

// Unterschriftenoptionen (Nutzerwunsch Runde 6): statt der Fahrt direkt per Klick auf "Einreichen"
// den Status zu wechseln, klappt ein kleiner Bestätigungsbereich auf ("Ich bestätige die Richtigkeit
// dieser Angaben"), in dem der Fahrer seinen Namen eintippt - ohne das keine Statusänderung auf
// "eingereicht" möglich ist (serverseitig erzwungen, siehe routes/mileage.js).
window.__mileageOpenSignoff=function(id){
  mileageSignoffTripId=id;
  renderMileageModal();
};
window.__mileageCancelSignoff=function(){
  mileageSignoffTripId=null;
  renderMileageModal();
};
window.__mileageConfirmSignoff=async function(id){
  const input=document.getElementById('mileageSignoffName');
  const name=input?input.value.trim():'';
  if(!name){toast('Bitte Ihren Namen zur Bestätigung eingeben.');return}
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const t=window.bueroLocal.mileageTrips.find(x=>x.id===id);
    if(t){t.status='eingereicht';t.fahrerUnterschrift=name;t.fahrerUnterschriftAm=todayDE();}
    window.saveBueroLocal();
    toast('Fahrt eingereicht.');
    mileageSignoffTripId=null;
    await renderMileageModal();
    return;
  }
  try{
    const res=await fetch(`/api/mileage/trips/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'eingereicht',fahrerUnterschrift:name})});
    if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Einreichen fehlgeschlagen.');return}
    toast('Fahrt eingereicht.');
    mileageSignoffTripId=null;
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

function mileageSignoffCardHTML(t){
  const suggestedName=window.__currentUser?.displayName||'';
  return `<div class="mileage-signoff-card">
    <p>Ich bestätige die Richtigkeit der Angaben zu dieser Fahrt (${esc(t.datum)}, ${fmtKm(t.kilometer)}).</p>
    <div class="mileage-actions">
      <input type="text" id="mileageSignoffName" placeholder="Vor- und Nachname" value="${escAttr(suggestedName)}" style="height:30px;box-sizing:border-box;padding:0 8px">
      <button type="button" class="btn" onclick="window.__mileageConfirmSignoff('${escAttr(t.id)}')">Jetzt einreichen</button>
      <button type="button" class="btn secondary" onclick="window.__mileageCancelSignoff()">Abbrechen</button>
    </div>
  </div>`;
}

function mileageSignatureCellHTML(t){
  const fahrer=t.fahrerUnterschrift?`<div><strong>${esc(t.fahrerUnterschrift)}</strong> (${esc(t.fahrerUnterschriftAm)})</div>`:'<div class="mileage-sig-missing">Fahrer: —</div>';
  const pruefer=t.prueferUnterschrift?`<div><strong>${esc(t.prueferUnterschrift)}</strong> (${esc(t.prueferUnterschriftAm)})</div>`:'<div class="mileage-sig-missing">Geprüft: —</div>';
  return `<td class="mileage-signature-cell">${fahrer}${pruefer}</td>`;
}

function tripActionsHTML(t){
  const isAdmin=!!window.__currentUser?.isAdmin;
  const editable=isAdmin||t.status==='entwurf'||t.status==='eingereicht';
  let actions=`<div class="mileage-actions mileage-trip-actions"><button type="button" class="btn light" onclick="window.__mileageEdit('${escAttr(t.id)}')" ${editable?'':'disabled'}>Bearbeiten</button><button type="button" class="btn light" onclick="window.__mileageDuplicate('${escAttr(t.id)}')" title="Diese Fahrt als neue Fahrt duplizieren (z.B. als Ausgangspunkt für eine ähnliche Fahrt)">Duplizieren</button><button type="button" class="btn danger" onclick="window.__mileageDelete('${escAttr(t.id)}')" ${editable?'':'disabled'}>Löschen</button>`;
  if(!isAdmin&&t.status==='entwurf'){
    actions+=`<button type="button" class="btn" onclick="window.__mileageOpenSignoff('${escAttr(t.id)}')">Einreichen</button>`;
  }
  if(isAdmin&&t.status!=='ausgezahlt'){
    actions+=`<select onchange="window.__mileageSetStatus('${escAttr(t.id)}',this.value)"><option value="">Status ändern …</option>${Object.keys(STATUS_LABELS).filter(s=>s!==t.status).map(s=>`<option value="${s}">${STATUS_LABELS[s]}</option>`).join('')}</select>`;
  }
  actions+='</div>';
  return actions;
}

function tripRowHTML(t,i){
  const signoffRow=mileageSignoffTripId===t.id?`<tr><td colspan="13" style="border:none;padding:0 5px 8px">${mileageSignoffCardHTML(t)}</td></tr>`:'';
  return `<tr>
    <td><input type="checkbox" onchange="window.__mileageToggleSelect('${escAttr(t.id)}',this.checked)" ${mileageSelectedTripIds.has(t.id)?'checked':''}></td>
    <td>${i+1}</td><td>${esc(t.datum)}</td><td>${esc(vehicleLabel(t.vehicleId))}</td><td>${esc(mileageDriverLabel(t.fahrerUserId))||'<span style="color:var(--muted)">—</span>'}</td><td class="mileage-anlass-cell" data-mileage-empty="${t.fahranlass?'false':'true'}">${esc(t.fahranlass)}</td>
    <td data-mileage-empty="${t.caseLabel?'false':'true'}">${esc(t.caseLabel)}</td>
    <td class="mileage-route-cell" data-mileage-empty="${t.startAdresse||t.zielAdresse?'false':'true'}"><div class="mileage-route-lines"><div><span class="mileage-route-tag">von</span><span>${esc(t.startAdresse)}</span></div><div><span class="mileage-route-tag">nach</span><span>${esc(t.zielAdresse)}</span></div></div></td>
    <td>${fmtKm(t.kilometer)}</td><td>${fmtEuro3(t.erstattungsbetrag)}</td>
    <td><span class="mileage-status-badge mileage-status-${esc(t.status)}">${STATUS_LABELS[t.status]||esc(t.status)}</span></td>
    ${mileageSignatureCellHTML(t)}
    <td>${tripActionsHTML(t)}</td>
  </tr>${signoffRow}`;
}

// Nutzerwunsch Runde 13: Bulk-Auswahl/-Aktionen (Status aendern, Loeschen) fuer mehrere Fahrten
// gleichzeitig - Auswahlzustand lebt in mileageSelectedTripIds, ueberlebt Filteraenderungen (nur
// tatsaechlich geloeschte Fahrten werden per pruneMileageSelection() nach jedem Laden entfernt).
window.__mileageToggleSelect=function(id,checked){
  if(checked)mileageSelectedTripIds.add(id);else mileageSelectedTripIds.delete(id);
  refreshMileageSelectionUI();
};
window.__mileageToggleSelectYear=function(year,checked){
  filteredMileageTrips().filter(t=>tripYear(t.datum)===year).forEach(t=>{
    if(checked)mileageSelectedTripIds.add(t.id);else mileageSelectedTripIds.delete(t.id);
  });
  refreshMileageSelectionUI();
};
window.__mileageSelectAll=function(){
  filteredMileageTrips().forEach(t=>mileageSelectedTripIds.add(t.id));
  refreshMileageSelectionUI();
};
window.__mileageSelectNone=function(){
  mileageSelectedTripIds.clear();
  refreshMileageSelectionUI();
};
window.__mileageBulkDelete=async function(){
  const ids=[...mileageSelectedTripIds];
  if(!ids.length)return;
  if(!confirm(`${ids.length} Fahrt(en) wirklich löschen?`))return;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.mileageTrips=window.bueroLocal.mileageTrips.filter(t=>!ids.includes(t.id));
    window.saveBueroLocal();
    mileageSelectedTripIds.clear();
    toast('Fahrten gelöscht.');
    await renderMileageModal();
    return;
  }
  try{
    await Promise.all(ids.map(id=>fetch(`/api/mileage/trips/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'})));
    mileageSelectedTripIds.clear();
    toast('Fahrten gelöscht.');
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};
window.__mileageBulkStatus=async function(status){
  if(!status)return;
  const ids=[...mileageSelectedTripIds];
  if(!ids.length)return;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    ids.forEach(id=>{const t=window.bueroLocal.mileageTrips.find(x=>x.id===id);if(t)t.status=status});
    window.saveBueroLocal();
    mileageSelectedTripIds.clear();
    toast('Status aktualisiert.');
    await renderMileageModal();
    return;
  }
  try{
    await Promise.all(ids.map(id=>fetch(`/api/mileage/trips/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})})));
    mileageSelectedTripIds.clear();
    toast('Status aktualisiert.');
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

function mileageBulkBarHTML(){
  const n=mileageSelectedTripIds.size;
  return `<div class="mileage-actions mileage-bulk-actions" style="margin-bottom:8px">
    <button type="button" class="btn light" onclick="window.__mileageSelectAll()">Alle auswählen</button>
    <button type="button" class="btn light" onclick="window.__mileageSelectNone()">Auswahl aufheben</button>
    <span style="align-self:center;color:var(--muted)">${n} ausgewählt</span>
    <select onchange="window.__mileageBulkStatus(this.value);this.value=''" ${n?'':'disabled'}><option value="">Status ändern …</option>${Object.keys(STATUS_LABELS).map(s=>`<option value="${s}">${STATUS_LABELS[s]}</option>`).join('')}</select>
    <button type="button" class="btn danger" onclick="window.__mileageBulkDelete()" ${n?'':'disabled'}>Ausgewählte löschen (${n})</button>
  </div>`;
}

/* Ein Haken aendert NUR die Auswahl - das ist kein Grund, die ganze Ansicht neu zu bauen.
   Vorher lief dafuer renderMileageModal(): das setzte "Laedt ...", holte die Fahrten erneut vom
   Server und baute alles neu auf. Sichtbar war das als kurzes Weiss, und die Liste sprang dabei
   an den Anfang zurueck - mitten im Abhaken besonders aergerlich. Die Auswahl lebt ausschliesslich
   im Browser (mileageSelectedTripIds), also wird hier auch nur nachgezogen, was von ihr abhaengt:
   die Sammelleiste, die Jahres-Sammelhaken und die Haken der Zeilen. */
function refreshMileageSelectionUI(){
  const bar=document.querySelector('.mileage-bulk-actions');
  if(bar)bar.outerHTML=mileageBulkBarHTML();
  const view=document.querySelector('.mileage-view');
  if(!view)return;
  const sichtbar=filteredMileageTrips();
  view.querySelectorAll('input[type="checkbox"][onchange*="__mileageToggleSelectYear"]').forEach(box=>{
    const treffer=/__mileageToggleSelectYear\('([^']*)'/.exec(box.getAttribute('onchange')||'');
    if(!treffer)return;
    const jahr=treffer[1];
    const desJahres=sichtbar.filter(t=>String(tripYear(t.datum))===jahr);
    box.checked=desJahres.length>0&&desJahres.every(t=>mileageSelectedTripIds.has(t.id));
  });
  view.querySelectorAll('input[type="checkbox"][onchange*="__mileageToggleSelect("]').forEach(box=>{
    const treffer=/__mileageToggleSelect\('([^']*)'/.exec(box.getAttribute('onchange')||'');
    if(treffer)box.checked=mileageSelectedTripIds.has(treffer[1]);
  });
}

function mileageYearBlocksHTML(){
  const trips=filteredMileageTrips();
  if(!mileageTrips.length)return '<div class="calmini-agenda-empty">Keine Fahrten vorhanden.</div>';
  if(!trips.length)return '<div class="calmini-agenda-empty">Keine Fahrten für die gewählten Filter.</div>';
  const byYear=new Map();
  trips.forEach(t=>{
    const y=tripYear(t.datum);
    if(!byYear.has(y))byYear.set(y,[]);
    byYear.get(y).push(t);
  });
  const years=[...byYear.keys()].sort((a,b)=>b.localeCompare(a));
  return years.map(y=>{
    const yearTrips=byYear.get(y);
    const totalKm=yearTrips.reduce((a,t)=>a+(Number(t.kilometer)||0),0);
    const totalErstattung=yearTrips.reduce((a,t)=>a+(Number(t.erstattungsbetrag)||0),0);
    const byVehicle=new Map();
    yearTrips.forEach(t=>{if(!byVehicle.has(t.vehicleId))byVehicle.set(t.vehicleId,true)});
    const byDriver=new Map();
    yearTrips.forEach(t=>{if(t.fahrerUserId&&!byDriver.has(t.fahrerUserId))byDriver.set(t.fahrerUserId,true)});
    /* Zwei Sammelknoepfe statt einer Knopfreihe (Nutzerwunsch 31.08.2026): Je Fahrzeug gab es
       drei Ausfuhrknoepfe und je Fahrer:in zwei - bei drei Fahrzeugen und zwei Personen also
       dreizehn Stueck nebeneinander, die die Tabelle aus dem Bild schoben. Die Auswahl steckt
       jetzt in zwei Aufklappfeldern; die Ausfuhrwege selbst sind unveraendert. */
    /* Nach Bezeichnung sortiert - die Reihenfolge der Fahrten ist fuer eine Auswahlliste
       keine sinnvolle Ordnung. */
    const nachName=(a,b)=>String(a).localeCompare(String(b),'de',{sensitivity:'base',numeric:true});
    const vehIds=[...byVehicle.keys()].sort((a,b)=>nachName(vehicleLabel(a),vehicleLabel(b)));
    const drvIds=[...byDriver.keys()].sort((a,b)=>nachName(mileageDriverLabel(a)||'',mileageDriverLabel(b)||''));
    const vehZeilen=vehIds.map(vid=>`<div class="mileage-dl-row"><span class="mileage-dl-name" title="${escAttr(vehicleLabel(vid))}">${esc(vehicleLabel(vid))}</span><span class="mileage-dl-formats"><button type="button" class="btn light mileage-export-vehicle" onclick="window.__mileageDlWaehlen(this);window.__mileageExport('${escAttr(vid)}','${escAttr(y)}')">Excel</button><button type="button" class="btn light mileage-export-vehicle" onclick="window.__mileageDlWaehlen(this);window.__mileageExportOds('${escAttr(vid)}','${escAttr(y)}')">ODS</button><button type="button" class="btn light mileage-export-vehicle" onclick="window.__mileageDlWaehlen(this);window.__mileageExportPdf('${escAttr(vid)}','${escAttr(y)}')">PDF</button></span></div>`).join('');
    const drvZeilen=drvIds.map(uid=>`<div class="mileage-dl-row"><span class="mileage-dl-name" title="${escAttr(mileageDriverLabel(uid)||'Fahrer:in')}">${esc(mileageDriverLabel(uid)||'Fahrer:in')}</span><span class="mileage-dl-formats"><button type="button" class="btn light mileage-export-driver" title="Fahrtkostennachweis dieser Person über alle Fahrzeuge im Jahr ${esc(y)}" onclick="window.__mileageDlWaehlen(this);window.__mileageExportDriver('${escAttr(uid)}','${escAttr(y)}')">Excel</button><button type="button" class="btn light mileage-export-driver" title="ODS mit identischer Blatt- und Zellstruktur" onclick="window.__mileageDlWaehlen(this);window.__mileageExportDriverOds('${escAttr(uid)}','${escAttr(y)}')">ODS</button></span></div>`).join('');
    const menue=(art,beschriftung,zeilen,anzahl,leerText)=>{
      const kennung=`mileageDl_${art}_${String(y).replace(/[^0-9A-Za-z]/g,'')}`;
      return `<span class="mileage-dl"><button type="button" class="btn light mileage-dl-trigger" id="${kennung}_btn" aria-haspopup="true" aria-expanded="false" aria-controls="${kennung}" onclick="window.__mileageDlToggle('${kennung}')">${esc(beschriftung)}${anzahl?` (${anzahl})`:''}<span class="mileage-dl-caret" aria-hidden="true">▾</span></button><div class="mileage-dl-panel" id="${kennung}" role="menu" aria-labelledby="${kennung}_btn" hidden>${zeilen||`<div class="mileage-dl-empty">${esc(leerText)}</div>`}</div></span>`;
    };
    const exportButtons=menue('kfz',`Download nach Fahrzeug ${y}`,vehZeilen,vehIds.length,'Keine Fahrzeuge in diesem Jahr.')
      +menue('fahrer',`Download nach Fahrer:in ${y}`,drvZeilen,drvIds.length,'Keine Fahrer:in hinterlegt.');
    const allYearSelected=yearTrips.length>0&&yearTrips.every(t=>mileageSelectedTripIds.has(t.id));
    return `<div class="mileage-year-block">
      <div class="mileage-year-head" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px">
        <h4 style="margin:0">${esc(y)}</h4>
        <div class="mileage-actions mileage-export-actions" style="margin:0">${exportButtons}</div>
      </div>
      <div class="mileage-table-wrap"><table class="mileage-table"><thead><tr>
        <th><input type="checkbox" onchange="window.__mileageToggleSelectYear('${esc(y)}',this.checked)" ${allYearSelected?'checked':''}></th>
        <th>Nr.</th><th>Datum</th><th>Fahrzeug</th><th>Fahrer</th><th>Fahranlass</th><th>Fall</th><th>Strecke</th><th>Km</th><th>Erstattung</th><th>Status</th><th>Unterschrift</th><th></th>
      </tr></thead><tbody>
        ${yearTrips.map((t,i)=>tripRowHTML(t,i)).join('')}
        <tr class="mileage-summary-row"><td class="mileage-summary-title" colspan="8">Gesamt ${esc(y)}</td><td class="mileage-summary-km">${fmtKm(totalKm)}</td><td class="mileage-summary-amount">${fmtEuro3(totalErstattung)}</td><td class="mileage-summary-spacer" colspan="3"></td></tr>
      </tbody></table></div>
    </div>`;
  }).join('');
}

/* Steuerung der beiden Download-Menues. Bewusst global und einmalig verdrahtet: der Modalinhalt
   wird bei jeder Aenderung neu gezeichnet, ein pro Zeichnung gesetzter Lauscher wuerde sich
   vervielfachen. Ein offenes Feld schliesst beim Klick daneben, bei Escape und beim Waehlen. */
window.__mileageDlToggle=function(kennung){
  const feld=document.getElementById(kennung);
  if(!feld)return;
  const offen=!feld.hasAttribute('hidden');
  window.__mileageDlSchliessen();
  if(offen)return;
  feld.removeAttribute('hidden');
  const knopf=document.getElementById(kennung+'_btn');
  if(knopf)knopf.setAttribute('aria-expanded','true');
  /* Ragt das Feld rechts aus dem Fenster, klappt es nach links auf. */
  try{
    const r=feld.getBoundingClientRect();
    if(r.left<8)feld.style.right='auto',feld.style.left='0';
  }catch(_e){}
};
window.__mileageDlSchliessen=function(){
  document.querySelectorAll('.mileage-dl-panel:not([hidden])').forEach(p=>{
    p.setAttribute('hidden','');
    p.style.right='';p.style.left='';
    const k=document.getElementById(p.id+'_btn');
    if(k)k.setAttribute('aria-expanded','false');
  });
};
window.__mileageDlWaehlen=function(){window.__mileageDlSchliessen();};
if(!window.__mileageDlVerdrahtet){
  window.__mileageDlVerdrahtet=true;
  document.addEventListener('click',ev=>{
    if(!document.querySelector('.mileage-dl-panel:not([hidden])'))return;
    if(ev.target&&ev.target.closest&&ev.target.closest('.mileage-dl'))return;
    window.__mileageDlSchliessen();
  },true);
  document.addEventListener('keydown',ev=>{
    if(ev.key!=='Escape')return;
    if(!document.querySelector('.mileage-dl-panel:not([hidden])'))return;
    ev.stopPropagation();   /* sonst schliesst dieselbe Taste gleich das ganze Fenster */
    window.__mileageDlSchliessen();
  },true);
}

window.__mileageVehicleEdit=function(id){
  mileageVehicleEditId=id;
  renderMileageModal();
};
window.__mileageVehicleCancelEdit=function(){
  mileageVehicleEditId=null;
  renderMileageModal();
};
window.__mileageVehicleSave=async function(id){
  const kennzeichen=document.getElementById('mileageVehicleEditPlate').value.trim();
  const modell=document.getElementById('mileageVehicleEditModel').value.trim();
  const status=document.getElementById('mileageVehicleEditStatus').value;
  const note=(document.getElementById('mileageVehicleEditNote')?.value||'').trim();
  if(!kennzeichen){toast('Kennzeichen erforderlich.');return}
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const v=window.bueroLocal.mileageVehicles.find(x=>x.id===id);
    if(v){v.kennzeichen=kennzeichen;v.herstellerModell=modell;v.status=status;v.note=note;}
    window.saveBueroLocal();
    toast('Fahrzeug gespeichert.');
    mileageVehicleEditId=null;
    await renderMileageModal();
    return;
  }
  try{
    const res=await fetch(`/api/mileage/vehicles/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kennzeichen,herstellerModell:modell,status,note})});
    if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Speichern fehlgeschlagen.');return}
    toast('Fahrzeug gespeichert.');
    mileageVehicleEditId=null;
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};
window.__mileageVehicleDelete=async function(id,label){
  if(!confirm(`Fahrzeug „${label}“ und alle zugehörigen Fahrten wirklich löschen?`))return;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.mileageVehicles=window.bueroLocal.mileageVehicles.filter(x=>x.id!==id);
    window.bueroLocal.mileageTrips=window.bueroLocal.mileageTrips.filter(x=>x.vehicleId!==id);
    window.saveBueroLocal();
    toast('Fahrzeug gelöscht.');
    await renderMileageModal();
    return;
  }
  try{
    const res=await fetch(`/api/mileage/vehicles/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
    if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Löschen fehlgeschlagen.');return}
    toast('Fahrzeug gelöscht.');
    await renderMileageModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

function vehicleRowHTML(v){
  if(mileageVehicleEditId===v.id){
    // align-items:flex-end + margin-bottom an den Feld-Innenabstand (.review-field{margin-bottom:7px})
    // angeglichen, damit Speichern/Abbrechen bündig mit den Eingabefeldern abschließen statt mittig
    // gegen die (durch die Labels höhere) Feldergruppe zentriert zu sitzen.
    return `<div class="vehicle-row" style="align-items:flex-end">
      <div class="review-grid" style="grid-template-columns:repeat(4,1fr);flex:1">
        <div class="review-field" style="margin-bottom:0"><label>Kennzeichen</label><input id="mileageVehicleEditPlate" value="${escAttr(v.kennzeichen)}"></div>
        <div class="review-field" style="margin-bottom:0"><label>Modell</label><input id="mileageVehicleEditModel" value="${escAttr(v.herstellerModell)}"></div>
        <div class="review-field" style="margin-bottom:0"><label>Status</label><select id="mileageVehicleEditStatus"><option value="aktiv" ${v.status==='aktiv'?'selected':''}>Aktiv</option><option value="inaktiv" ${v.status==='inaktiv'?'selected':''}>Inaktiv</option></select></div>
        <div class="review-field" style="margin-bottom:0"><label>Anmerkung</label><input id="mileageVehicleEditNote" value="${escAttr(v.note||'')}"></div>
      </div>
      <div class="vehicle-row-actions">
        <button type="button" class="btn" onclick="window.__mileageVehicleSave('${escAttr(v.id)}')">Speichern</button>
        <button type="button" class="btn secondary" onclick="window.__mileageVehicleCancelEdit()">Abbrechen</button>
      </div>
    </div>`;
  }
  return `<div class="vehicle-row">
    <span>${esc(v.kennzeichen)}${v.herstellerModell?' · '+esc(v.herstellerModell):''}${v.note?' · '+esc(v.note):''}${v.status==='inaktiv'?' · <em>inaktiv</em>':''}</span>
    <div class="vehicle-row-actions">
      <button type="button" class="btn light" onclick="window.__mileageVehicleEdit('${escAttr(v.id)}')">Bearbeiten</button>
      <button type="button" class="btn danger" onclick="window.__mileageVehicleDelete('${escAttr(v.id)}','${escAttr(v.kennzeichen)}')">Löschen</button>
    </div>
  </div>`;
}

function vehicleManagementHTML(){
  const own=mileageVehicles.filter(v=>window.__currentUser?.isAdmin||v.ownerUserId===window.__currentUser?.id);
  const list=own.length?own.map(vehicleRowHTML).join(''):'<div class="calmini-agenda-empty">Noch kein eigenes Fahrzeug hinterlegt.</div>';
  return `<details class="finance-form"${window.__mileageVehiclesOpen?' open':''} ontoggle="window.__mileageVehiclesOpen=this.open">
    <summary style="font-weight:600;color:var(--blue);cursor:pointer;margin:0;list-style-position:inside">Meine Fahrzeuge (${own.length})</summary>
    ${list}
    <div class="review-grid" style="grid-template-columns:repeat(4,1fr);margin-top:10px">
      <div class="review-field"><label>Kennzeichen</label><input id="mileageNewVehiclePlate"></div>
      <div class="review-field"><label>Modell (optional)</label><input id="mileageNewVehicleModel"></div>
      <div class="review-field"><label>Anmerkung (optional)</label><input id="mileageNewVehicleNote"></div>
      <div class="review-field" style="align-self:end"><button type="button" class="btn light" onclick="window.__mileageAddVehicle()">Fahrzeug hinzufügen</button></div>
    </div>
  </details>`;
}

async function renderMileageModal(){
  if((mmMobile()&&MM.root)||(MM.form&&mmOwned()))return mmRequestRender();
  const mileageModal=document.getElementById('modal');
  mileageModal.classList.toggle('mileage-mobile-form-open',mileageFormOpen&&document.documentElement.classList.contains('mobile-online-active'));
  document.getElementById('modalTitle').textContent='Fahrtkostennachweis';
  document.getElementById('modalBody').innerHTML='<div class="calmini-agenda-empty">Lädt …</div>';
  await loadMileageData();
  document.getElementById('modalBody').innerHTML=`<div class="mileage-view">
    ${vehicleManagementHTML()}
    <div class="button-row mileage-primary-actions" style="margin-bottom:10px">
      <button type="button" class="btn" onclick="window.__mileageNew()">+ Neue Fahrt</button>
    </div>
    <div id="mileageFormArea">${mileageFormOpen?tripFormHTML():''}</div>
    ${mileageFilterBarHTML()}
    ${mileageBulkBarHTML()}
    <div class="modal-scroll">${mileageYearBlocksHTML()}</div>
  </div>`;
}

window.openMileageModal=function(){
  if(mmMobile())return mmOpen();
  document.getElementById('modal').classList.remove('hidden');
  renderMileageModal();
};

// Export-Strategie identisch zu window.__buExport/__financeExport/__invoiceExport: leere Vorlage
// laden, nur Datenzellen befuellen, Summen-/Erstattungsformeln (Zeile 68) nie anfassen. Ein Export
// ist immer je Fahrzeug UND Jahr (Plan-Vorgabe "je Fahrzeug/Jahr"), da das Template ein einzelnes
// Jahresblockschema ist (siehe server/templates/Fahrtkostennachweis_blank.xlsx-Erzeugungsskript).
// ==== Fahrtkostennachweis-Export auf kuratiertem "Fahrtenbuch Fahrer:in"-Design ====
// Die Server-Vorlage Fahrtkostennachweis_blank.xlsx wurde auf das kuratierte Design umgestellt
// (Titel, Meta Fahrer:in/Kennzeichen/Jahr, 10-Spalten-Kopf, Datenzeile ab Zeile 7, darunter
// Gesamtfahrstrecke-Summe + Unterschrift + Erstattungssatz-Hinweis). Der Export baut die <sheetData>
// komplett neu auf: er fügt so viele Datenzeilen ein, wie Fahrten vorliegen (Zeilen-Einfügen), und
// schiebt Summen-/Unterschriftsblock entsprechend nach unten. Feste Stil-Indizes (s=…) stammen aus der
// Vorlage (scratchpad/Fahrtkostennachweis_curated_build.xlsx): Titel 1, Meta-Label 2, Meta-Wert 3,
// Kopf 4, Daten A=5 / B–G,J=6 / H(km)=7 / I(€)=8, Fuß 9/10/11/12.
async function mileageBuildCuratedBook(trips,meta){
  const res=await fetch('/api/templates/fahrtkostennachweis',{credentials:'same-origin'});
  if(!res.ok)throw new Error('Leere Vorlage konnte nicht geladen werden.');
  const buf=await res.arrayBuffer();
  const file=new File([buf],'Fahrtkostennachweis.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const book=await XLSX.workbook(file);
  const sh=book.sheets[0];
  const source=await book.archive.read(sh.path);
  if(!source)throw new Error('Tabellenblatt konnte nicht gelesen werden.');
  let xml=new TextDecoder().decode(source);
  const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const tC=(ref,s,v)=>`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  const nC=(ref,s,v)=>`<c r="${ref}" s="${s}"><v>${v}</v></c>`;
  const eC=(ref,s)=>`<c r="${ref}" s="${s}"/>`;
  const fC=(ref,s,f)=>`<c r="${ref}" s="${s}"><f>${esc(f)}</f></c>`;
  const mNum=v=>{if(v==null||v==='')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:null;};
  const L=i=>String.fromCharCode(65+i);
  const N=trips.length,dataRows=Math.max(N,1),lastData=6+dataRows;
  const f1=lastData+1,f2=lastData+2,f3=lastData+3;
  const HEAD=['Nr.','Datum','Betreuungsfall','Fahranlass / Betreuungsangelegenheit/en','Fahrer/in','Startadresse','Zieladresse/n','Strecke in Kilometer','Erstattung in €','Status'];
  let rows='';
    rows+=`<row r="1">${tC('A1',1,meta.title||'Fahrtenbuch Fahrer:in')}</row>`;
  rows+=`<row r="2">${tC('A2',2,'Fahrer:in:')}${tC('B2',3,meta.driverName||'')}</row>`;
  rows+=`<row r="3">${tC('A3',2,'Kennzeichen:')}${tC('B3',3,meta.kennzeichen||'')}</row>`;
  rows+=`<row r="4">${tC('A4',2,'Jahr:')}${tC('B4',3,meta.year!=null?String(meta.year):'')}</row>`;
  rows+=`<row r="5"></row>`;
  rows+=`<row r="6" ht="30" customHeight="1">`+HEAD.map((h,i)=>tC(L(i)+'6',4,h)).join('')+`</row>`;
  for(let i=0;i<dataRows;i++){
    const r=7+i,t=trips[i];
    if(t){
      const km=mNum(t.kilometer),er=mNum(t.erstattungsbetrag);
      rows+=`<row r="${r}">`+
        nC('A'+r,5,i+1)+
        tC('B'+r,6,t.datum||'')+
        tC('C'+r,6,t.caseLabel||'')+
        tC('D'+r,6,t.fahranlass||'')+
        tC('E'+r,6,mileageDriverLabel(t.fahrerUserId)||'')+
        tC('F'+r,6,t.startAdresse||'')+
        tC('G'+r,6,t.zielAdresse||'')+
        (km!=null?nC('H'+r,7,km):eC('H'+r,7))+
        (er!=null?nC('I'+r,8,er):eC('I'+r,8))+
        tC('J'+r,6,(typeof STATUS_LABELS!=='undefined'&&STATUS_LABELS[t.status])||t.status||'')+
        `</row>`;
    }else{
      rows+=`<row r="${r}">`+eC('A'+r,5)+eC('B'+r,6)+eC('C'+r,6)+eC('D'+r,6)+eC('E'+r,6)+eC('F'+r,6)+eC('G'+r,6)+eC('H'+r,7)+eC('I'+r,8)+eC('J'+r,6)+`</row>`;
    }
  }
  rows+=`<row r="${f1}">${tC('A'+f1,9,'Gesamtfahrstrecke in Kilometer')}${fC('H'+f1,10,'SUM(H7:H'+lastData+')')}</row>`;
  rows+=`<row r="${f2}" ht="38" customHeight="1">${tC('A'+f2,11,'Ort, Datum, Unterschrift')}</row>`;
  rows+=`<row r="${f3}">${tC('A'+f3,12,'Fahrtkostenerstattung in € (Strecke × Satz, s. Blatt Fahrzeuge)')}</row>`;
  const merges=`<mergeCells count="4"><mergeCell ref="A1:J1"/><mergeCell ref="A${f1}:G${f1}"/><mergeCell ref="A${f2}:G${f2}"/><mergeCell ref="A${f3}:J${f3}"/></mergeCells>`;
  xml=xml.replace(/<dimension[^>]*\/>/,`<dimension ref="A1:J${f3}"/>`);
  xml=xml.replace(/<sheetData\/>|<sheetData>[\s\S]*?<\/sheetData>/,`<sheetData>${rows}</sheetData>`);
  if(/<mergeCells[\s\S]*?<\/mergeCells>/.test(xml))xml=xml.replace(/<mergeCells[\s\S]*?<\/mergeCells>/,merges);
  else xml=xml.replace(/<\/sheetData>/,`</sheetData>${merges}`);
  const enc=new TextEncoder().encode(xml);
  const replacements=new Map([[sh.path,enc]]),entries=[];
  for(const name of Object.keys(book.archive.entries)){const data=replacements.get(name)||await book.archive.read(name);if(data)entries.push({name,data})}
  return phase4ZipStore(entries);
}
function mileageDownload(zip,filename){
  const mime=/\.ods$/i.test(filename)?'application/vnd.oasis.opendocument.spreadsheet':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const url=URL.createObjectURL(new Blob([zip],{type:mime}));
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
async function mileageBuildCuratedOds(trips,meta){
  const xlsx=await mileageBuildCuratedBook(trips,meta);
  const sheets=await workbookBytesToPortableSheets(xlsx,{fileName:'Fahrtkostennachweis.xlsx',excludeSheets:[]});
  // Die Excel-Summenzelle ist eine Formel ohne Cachewert. ODS traegt bewusst den aus denselben
  // Fahrten berechneten sichtbaren Wert, damit beide Dateien nach dem Oeffnen dasselbe anzeigen.
  if(sheets[0]){
    const totalRow=6+Math.max(trips.length,1),rows=sheets[0].rows;
    while(rows.length<=totalRow)rows.push([]);
    while(rows[totalRow].length<=7)rows[totalRow].push('');
    rows[totalRow][7]=Math.round(trips.reduce((sum,t)=>sum+(Number(t.kilometer)||0),0)*100)/100;
  }
  return workbookBytesToOds(xlsx,{fileName:'Fahrtkostennachweis.xlsx',excludeSheets:[],sheetsOverride:sheets});
}
// Bewusst als stabile interne Schnittstelle veroeffentlicht: Export, Sicherung und automatisierte
// Vertragspruefung verwenden damit exakt denselben Generator statt paralleler Sonderwege.
window.__mileageBuildCuratedBook=mileageBuildCuratedBook;
window.__mileageBuildCuratedOds=mileageBuildCuratedOds;
// Export pro Fahrzeug/Jahr (kuratiertes Design). Fahrer:in-Meta = alle Fahrer der Fahrten; je Zeile der
// tatsaechliche Fahrer (Spalte E).
window.__mileageExport=async function(vehicleId,year){
  try{
    const trips=mileageTrips.filter(t=>t.vehicleId===vehicleId&&tripYear(t.datum)===year).sort((a,b)=>deDateSortKey(a.datum).localeCompare(deDateSortKey(b.datum)));
    if(!trips.length){toast('Für dieses Fahrzeug/Jahr sind keine Fahrten erfasst.');return;}
    const vehicle=mileageVehicles.find(v=>v.id===vehicleId);
    const driverNames=[...new Set(trips.map(t=>mileageDriverLabel(t.fahrerUserId)).filter(Boolean))];
    const kennz=vehicle?`${vehicle.kennzeichen}${vehicle.herstellerModell?' ('+vehicle.herstellerModell+')':''}`:'';
    const zip=await mileageBuildCuratedBook(trips,{title:'Fahrtenbuch Auto',driverName:driverNames.join(', '),kennzeichen:kennz,year});
    const filename=`Fahrtkostennachweis_${(vehicle?vehicle.kennzeichen:'Fahrzeug').replace(/[^a-zA-Z0-9-]+/g,'_')}_${year}.xlsx`;
    mileageDownload(zip,filename);
    toast('Fahrtkostennachweis exportiert.');
  }catch(e){console.error(e);toast('Export fehlgeschlagen: '+(e.message||e));}
};
window.__mileageExportOds=async function(vehicleId,year){
  try{
    const trips=mileageTrips.filter(t=>t.vehicleId===vehicleId&&tripYear(t.datum)===year).sort((a,b)=>deDateSortKey(a.datum).localeCompare(deDateSortKey(b.datum)));
    if(!trips.length){toast('Für dieses Fahrzeug/Jahr sind keine Fahrten erfasst.');return;}
    const vehicle=mileageVehicles.find(v=>v.id===vehicleId),driverNames=[...new Set(trips.map(t=>mileageDriverLabel(t.fahrerUserId)).filter(Boolean))];
    const kennz=vehicle?`${vehicle.kennzeichen}${vehicle.herstellerModell?' ('+vehicle.herstellerModell+')':''}`:'';
    const ods=await mileageBuildCuratedOds(trips,{title:'Fahrtenbuch Auto',driverName:driverNames.join(', '),kennzeichen:kennz,year});
    mileageDownload(ods,`Fahrtkostennachweis_${(vehicle?vehicle.kennzeichen:'Fahrzeug').replace(/[^a-zA-Z0-9-]+/g,'_')}_${year}.ods`);
    toast('Fahrtkostennachweis (ODS) exportiert.');
  }catch(e){console.error(e);toast('ODS-Export fehlgeschlagen: '+(e.message||e));}
};
// Export pro Fahrer:in/Jahr (Nutzerwunsch – zusaetzlich zu pro Fahrzeug). Gruppierung nach fahrerUserId
// ueber alle Fahrzeuge; Kennzeichen-Meta listet die genutzten Fahrzeuge.
window.__mileageExportDriver=async function(fahrerUserId,year){
  try{
    const trips=mileageTrips.filter(t=>String(t.fahrerUserId)===String(fahrerUserId)&&tripYear(t.datum)===year).sort((a,b)=>deDateSortKey(a.datum).localeCompare(deDateSortKey(b.datum)));
    if(!trips.length){toast('Für diese/n Fahrer:in sind in dem Jahr keine Fahrten erfasst.');return;}
    const driverName=mileageDriverLabel(fahrerUserId)||'Fahrer:in';
    const kennzList=[...new Set(trips.map(t=>{const v=mileageVehicles.find(x=>x.id===t.vehicleId);return v?v.kennzeichen:'';}).filter(Boolean))];
    const zip=await mileageBuildCuratedBook(trips,{title:'Fahrtenbuch Fahrer:in',driverName,kennzeichen:kennzList.join(', '),year});
    const safe=String(driverName).replace(/[^a-zA-Z0-9-]+/g,'_');
    mileageDownload(zip,`Fahrtkostennachweis_Fahrer_${safe}_${year}.xlsx`);
    toast('Fahrtkostennachweis (pro Fahrer:in) exportiert.');
  }catch(e){console.error(e);toast('Export fehlgeschlagen: '+(e.message||e));}
};
window.__mileageExportDriverOds=async function(fahrerUserId,year){
  try{
    const trips=mileageTrips.filter(t=>String(t.fahrerUserId)===String(fahrerUserId)&&tripYear(t.datum)===year).sort((a,b)=>deDateSortKey(a.datum).localeCompare(deDateSortKey(b.datum)));
    if(!trips.length){toast('Für diese/n Fahrer:in sind in dem Jahr keine Fahrten erfasst.');return;}
    const driverName=mileageDriverLabel(fahrerUserId)||'Fahrer:in';
    const kennzList=[...new Set(trips.map(t=>{const v=mileageVehicles.find(x=>x.id===t.vehicleId);return v?v.kennzeichen:'';}).filter(Boolean))];
    const ods=await mileageBuildCuratedOds(trips,{title:'Fahrtenbuch Fahrer:in',driverName,kennzeichen:kennzList.join(', '),year});
    mileageDownload(ods,`Fahrtkostennachweis_Fahrer_${String(driverName).replace(/[^a-zA-Z0-9-]+/g,'_')}_${year}.ods`);
    toast('Fahrtkostennachweis pro Fahrer:in (ODS) exportiert.');
  }catch(e){console.error(e);toast('ODS-Export fehlgeschlagen: '+(e.message||e));}
};

// Nutzerwunsch: büroweite Fahrtenbuch-Daten (mileageTrips/mileageVehicles) als CSV + ODS für die
// Gesamtsicherung bereitstellen (KEIN Einzeldownload im Modul). Lädt die Daten büroweit über
// loadMileageData() nach und liefert zwei CSVs (Fahrten + Fahrzeuge) sowie eine 2-Blatt-ODS.
window.__mileageBackupFiles=async function(){
  if(window.__demoModus)throw new Error('Demo-Fahrten werden nicht exportiert.');
  try{await loadMileageData();}catch(_e){}
  const rohTrips=(mileageTrips||[]).slice();
  const trips=(window.__boArbeitsdatenOhneDemo?window.__boArbeitsdatenOhneDemo({trips:rohTrips}).trips:rohTrips)
    .sort((a,b)=>deDateSortKey(a.datum).localeCompare(deDateSortKey(b.datum)));
  const vhOf=id=>(mileageVehicles||[]).find(x=>x.id===id)||null;
  const stat=s=>(typeof STATUS_LABELS!=='undefined'&&STATUS_LABELS[s])||s||'';
  const header=['Jahr','Datum','Fahrzeug (Kennzeichen)','Fahrer:in','Betreuungsfall','Fahranlass','Startadresse','Zieladresse','Strecke in Kilometer','Erstattung in €','Status'];
  const rows=[header];
  trips.forEach(t=>{const v=vhOf(t.vehicleId),km=Number(t.kilometer),er=Number(t.erstattungsbetrag);rows.push([tripYear(t.datum)||'',t.datum||'',v?(v.kennzeichen||''):'',mileageDriverLabel(t.fahrerUserId)||'',t.caseLabel||'',t.fahranlass||'',t.startAdresse||'',t.zielAdresse||'',Number.isFinite(km)?km:'',Number.isFinite(er)?er:'',stat(t.status)]);});
  const vRows=[['Kennzeichen','Hersteller / Modell','Status','Notiz']];
  (mileageVehicles||[]).forEach(v=>vRows.push([v.kennzeichen||'',v.herstellerModell||'',v.status||'',v.note||'']));
  const csvCell=s=>{s=String(s==null?'':s);return /[";\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const toCsv=rr=>rr.map(r=>r.map(csvCell).join(';')).join('\r\n');
  const sheets=[{name:'Fahrtenbuch',rows},{name:'Fahrzeuge',rows:vRows}];
  let xlsx=null,ods=null;
  try{
    xlsx=rowsToXlsxMulti(sheets);
    ods=await workbookBytesToOds(xlsx,{fileName:'Fahrtenbuch (alle Fahrten).xlsx',excludeSheets:[]});
  }catch(_e){
    // Rueckfall fuer sehr alte Auslieferungen ohne den gemeinsamen XLSX->ODS-Konverter.
    try{ods=rowsToOdsMulti(sheets)}catch(_e2){}
  }
  return {csv:toCsv(rows),vcsv:toCsv(vRows),xlsx,ods,count:trips.length};
};
// Nutzerwunsch: Fahrtenbuch-Export zusätzlich als PDF (neben Excel). Baut, anders als der
// Excel-Weg (bestehende Vorlage befuellen), ein eigenes PDF komplett neu auf - nutzt dasselbe,
// bereits an vielen Stellen der App bewaehrte pdf-lib-Grundgeruest (PDFDocument.create/addPage/
// drawText/embedFont, siehe z.B. createGenericReportPdf/createLetterheadPdf weiter oben im
// Hauptskript). Querformat (A4 quer, 841.89×595.28pt) statt der sonst ueberall genutzten
// Hochformat-Seite, da die Tabelle mit zehn Spalten in Hochformat nicht lesbar unterzubringen
// waere - hier bewusst eine erste, eigene Layout-Entscheidung fuer diesen Tabellen-Report-Typ.
async function createMileagePdf(vehicle,year,trips){
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.38,.44,.48),ink=PDFLib.rgb(.05,.07,.09),line=PDFLib.rgb(.75,.8,.83),headBg=PDFLib.rgb(.95,.96,.97);
  const pageW=841.89,pageH=595.28,marginX=40,marginBottom=48;
  // Fahrer wird jetzt im Kopf ausgewiesen (Nutzerwunsch-Reihenfolge Titel/Datum/KFZ/Fahrer), daher
  // KEINE eigene Fahrer-Spalte mehr in der Fahrtenliste - der freigewordene Platz geht an Start-/
  // Zieladresse, die vorher stark abgeschnitten waren.
  const driverNames=[...new Set(trips.map(t=>mileageDriverLabel(t.fahrerUserId)).filter(Boolean))];
  const cols=[
    {key:'nr',label:'Nr.',w:22},
    {key:'datum',label:'Datum',w:52},
    {key:'fahranlass',label:'Fahranlass',w:100},
    {key:'fall',label:'Fall',w:80},
    {key:'start',label:'Startadresse',w:130},
    {key:'ziel',label:'Zieladresse',w:130},
    {key:'km',label:'Km',w:42},
    {key:'erstattung',label:'Erstattung',w:56},
    {key:'status',label:'Status',w:56},
    {key:'unterschrift',label:'Unterschrift',w:70}
  ];
  const tableWidth=cols.reduce((a,c)=>a+c.w,0);
  let page,y,firstPage=true;
  function metaLine(label,val){
    page.drawText(pdfSafeText(label),{x:marginX,y,size:8.5,font:bold,color:muted});
    page.drawText(pdfSafeText(val||'—'),{x:marginX+92,y,size:8.5,font:reg,color:ink});
    y-=13;
  }
  function drawTableHeader(){
    page.drawRectangle({x:marginX,y:y-14,width:tableWidth,height:16,color:blue});
    let x=marginX;
    for(const c of cols){page.drawText(c.label,{x:x+3,y:y-10,size:7.5,font:bold,color:PDFLib.rgb(1,1,1)});x+=c.w}
    y-=18;
  }
  function drawFooter(){
    const company=mileageOfficeCompanyName();
    page.drawLine({start:{x:marginX,y:31},end:{x:pageW-marginX,y:31},thickness:.45,color:line});
    if(company)page.drawText(pdfSafeText(company),{x:marginX,y:19,size:7.5,font:reg,color:muted});
  }
  function newPage(){
    page=pdf.addPage([pageW,pageH]);
    drawFooter();
    y=pageH-marginX;
    // Kopf (Nutzerwunsch-Reihenfolge): Titel, Datum, KFZ, Fahrer - dann die Fahrten.
    page.drawText('Fahrtkostennachweis',{x:marginX,y,size:16,font:bold,color:blue});
    y-=22;
    if(firstPage){
      metaLine('Datum:',`${todayDE()} · Jahr ${year}`);
      metaLine('Kennzeichen (KFZ):',vehicle?`${vehicle.kennzeichen}${vehicle.herstellerModell?' ('+vehicle.herstellerModell+')':''}`:'(unbekanntes Fahrzeug)');
      metaLine('Fahrer/in:',driverNames.join(', '));
      y-=4;
      firstPage=false;
    }else{
      page.drawText(pdfSafeText(`${vehicle?vehicle.kennzeichen:''} · Jahr ${year} (Fortsetzung)`),{x:marginX,y,size:9,font:reg,color:muted});
      y-=16;
    }
    drawTableHeader();
  }
  newPage();
  let totalKm=0,totalErstattung=0;
  trips.forEach((t,i)=>{
    if(y<marginBottom+40)newPage();
    const rowValues={
      nr:String(i+1),datum:t.datum,fahranlass:t.fahranlass||'',fall:t.caseLabel||'',
      start:t.startAdresse||'',ziel:t.zielAdresse||'',km:fmtKm(t.kilometer),erstattung:fmtEuro3(t.erstattungsbetrag),
      status:STATUS_LABELS[t.status]||t.status,unterschrift:t.fahrerUnterschrift||'—'
    };
    let x=marginX,maxLines=1;
    const cellLines=cols.map(c=>{
      const lines=pdfWrap(String(rowValues[c.key]),reg,7,c.w-6).slice(0,2);
      maxLines=Math.max(maxLines,lines.length);
      return lines;
    });
    const rowHeight=8+maxLines*8;
    cols.forEach((c,ci)=>{
      cellLines[ci].forEach((l,li)=>page.drawText(pdfSafeText(l),{x:x+3,y:y-9-li*8,size:7,font:reg,color:ink}));
      x+=c.w;
    });
    page.drawLine({start:{x:marginX,y:y-rowHeight+2},end:{x:marginX+tableWidth,y:y-rowHeight+2},thickness:.4,color:line});
    y-=rowHeight;
    totalKm+=Number(t.kilometer)||0;
    totalErstattung+=Number(t.erstattungsbetrag)||0;
  });
  if(y<marginBottom+60)newPage();
  page.drawRectangle({x:marginX,y:y-14,width:tableWidth,height:16,color:headBg});
  page.drawText(pdfSafeText(`Gesamt ${year}`),{x:marginX+3,y:y-10,size:8,font:bold,color:ink});
  // Ohne Fahrer-Spalte sitzen Km/Erstattung jetzt an Index 6/7.
  const kmX=marginX+cols.slice(0,6).reduce((a,c)=>a+c.w,0);
  const erstattungX=marginX+cols.slice(0,7).reduce((a,c)=>a+c.w,0);
  page.drawText(fmtKm(totalKm),{x:kmX+3,y:y-10,size:8,font:bold,color:ink});
  page.drawText(fmtEuro3(totalErstattung),{x:erstattungX+3,y:y-10,size:8,font:bold,color:ink});
  y-=34;
  // Bewusst eine leere Unterschriftszeile (kein eingedrucktes Faksimile) - genau wie im
  // Excel-Vorlagen-Pendant ("Ort, Datum, Unterschrift") fuer eine echte handschriftliche
  // Unterschrift nach dem Ausdrucken gedacht; die digitale Bestätigung (getippter Name + Datum)
  // lebt separat je Fahrt in der "Unterschrift"-Spalte der Tabelle.
  page.drawText('Ort, Datum, Unterschrift Fahrer/in:',{x:marginX,y,size:8,font:reg,color:muted});
  page.drawLine({start:{x:marginX+160,y:y-3},end:{x:marginX+380,y:y-3},thickness:.5,color:muted});
  return new Uint8Array(await pdf.save({useObjectStreams:false}));
}

window.__mileageExportPdf=async function(vehicleId,year){
  try{
    const trips=mileageTrips.filter(t=>t.vehicleId===vehicleId&&tripYear(t.datum)===year).sort((a,b)=>deDateSortKey(a.datum).localeCompare(deDateSortKey(b.datum)));
    const vehicle=mileageVehicles.find(v=>v.id===vehicleId);
    const bytes=await createMileagePdf(vehicle,year,trips);
    const filename=`Fahrtkostennachweis_${(vehicle?vehicle.kennzeichen:'Fahrzeug').replace(/[^a-zA-Z0-9-]+/g,'_')}_${year}.pdf`;
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Fahrtkostennachweis als PDF exportiert.');
  }catch(e){console.error(e);toast('PDF-Export fehlgeschlagen: '+(e.message||e));}
};


/* Smartphone-Fahrtkostennachweis: gemeinsame Hülle, vorhandene Daten und Fachgeneratoren. */
const MM={root:null,tab:'trips',screen:'list',id:null,kind:'trips',query:'',search:false,year:'',month:'',sort:'new',vehicleState:'',limit:60,selection:false,form:null,guard:null,baseline:null,targets:[],busy:false,loading:false,loaded:false,error:'',warning:'',pending:false,seq:0,driversReady:false,casesReady:false,exportYear:'',exportKind:'vehicle',exportId:''};
function mmMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
function mmOwned(){return !!MM.root?.isConnected&&!!MM.root.closest('#modal:not(.hidden)')}
function mmLocal(){return !!window.isBueroLocalMode?.()}
function mmApprover(){return mmLocal()||!!(window.__currentUser?.isAdmin||window.__currentUser?.canApproveMileage)}
function mmReady(){return !window.__mwReadOnly&&MM.loaded&&!MM.loading&&!MM.error}
function mmTripEditable(t){return mmReady()&&!!t&&(mmApprover()||(String(t.fahrerUserId)===String(window.__currentUser?.id)&&['entwurf','eingereicht'].includes(t.status)))}
function mmVehicleEditable(v){return mmReady()&&!!v&&(mmLocal()||window.__currentUser?.isAdmin||String(v.ownerUserId)===String(window.__currentUser?.id))}
function mmDriver(t){return t.fahrerName||mileageDriverLabel(t.fahrerUserId)||'Nicht zugeordnet'}
function mmDateKey(s){const v=String(s||''),de=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);return de?de[3]+'-'+de[2].padStart(2,'0')+'-'+de[1].padStart(2,'0'):/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):''}
function mmDate(s){const d=mmDateKey(s);return d?d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4):s||'—'}
function mmRows(){const q=MM.query.trim().toLocaleLowerCase('de');return mileageTrips.filter(t=>(!mileageFilterVehicle||t.vehicleId===mileageFilterVehicle)&&(!mileageFilterStatus||t.status===mileageFilterStatus)&&(!mileageFilterCase||(mileageFilterCase==='__none__'?!t.caseLabel:t.caseLabel===mileageFilterCase))&&(!mileageFilterFahrer||String(t.fahrerUserId)===mileageFilterFahrer)&&(!MM.year||tripYear(t.datum)===MM.year)&&(!MM.month||mmDateKey(t.datum).slice(5,7)===MM.month)&&(!q||[t.datum,mmDate(t.datum),t.fahranlass,t.caseLabel,t.startAdresse,t.zielAdresse,vehicleLabel(t.vehicleId),mmDriver(t),STATUS_LABELS[t.status]].join(' ').toLocaleLowerCase('de').includes(q))).sort((a,b)=>MM.sort==='old'?mmDateKey(a.datum).localeCompare(mmDateKey(b.datum)):MM.sort==='km'?Number(b.kilometer)-Number(a.kilometer):MM.sort==='amount'?Number(b.erstattungsbetrag)-Number(a.erstattungsbetrag):mmDateKey(b.datum).localeCompare(mmDateKey(a.datum)))}
function mmTotals(rows){return rows.reduce((a,t)=>{a.km+=Number(t.kilometer)||0;a.amount+=Number(t.erstattungsbetrag)||0;a[t.status]=(a[t.status]||0)+1;return a},{km:0,amount:0})}
function mmN(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function mmB(label,onClick,extra={}){const ownIcon=MICON[extra.icon],b=window.__mobileUI.button({label,onClick,...extra,icon:ownIcon?'':extra.icon});if(ownIcon){b.insertAdjacentHTML('afterbegin',ownIcon);b.firstElementChild.setAttribute('aria-hidden','true')}return b}
function mmSection(title,values){return window.__mobileUI.section(title,values)}
function mmMount(opts){const view=window.__mobileUI.mount('mileage',window.__mobileUI.createView(opts),'mileage-view mileage-mobile-view');MM.root=view.root;MM.root.dataset.mileageScreen=MM.screen;document.getElementById('modal').classList.remove('mileage-mobile-form-open');return view}
function mmNotice(body,text,retry){const box=mmN('div','mm-notice',text);box.setAttribute('role','status');if(retry)box.append(mmB('Erneut laden',retry));body.append(box);return box}
function mmError(error){const body=MM.form||MM.root?.querySelector('.mobile-ui-body');if(body){body.querySelector('.mm-error')?.remove();const box=mmNotice(body,error.message||String(error));box.classList.add('mm-error');box.setAttribute('role','alert');body.prepend(box);box.scrollIntoView({block:'nearest'})}toast(error.message||String(error))}
function mmReset(){MM.guard?.release();MM.guard=null;MM.form=null;MM.targets=[];mileageFormOpen=false;mileageFormEditId=null;mileageFormPrefill=null;mileageVehicleEditId=null;mileageSignoffTripId=null}
function mmLeave(){const go=()=>{MM.screen=MM.id?'detail':'list';mmRender();if(MM.pending)mmRefresh()};if(MM.guard)return MM.guard.leave(go);mmReset();go()}
function mmGo(screen,id,kind){if(MM.busy)return;MM.screen=screen;if(id!==undefined)MM.id=id;if(kind)MM.kind=kind;mmRender()}
function mmTabs(body){const nav=mmN('nav','mm-tabs');nav.setAttribute('aria-label','Fahrtkostenbereiche');for(const [id,label] of [['trips','Fahrten'],['proof','Nachweise'],['vehicles','Fahrzeuge']]){const b=mmB(label,()=>{MM.tab=id;MM.selection=false;MM.limit=60;mmGo('list',null)});b.setAttribute('aria-pressed',String(MM.tab===id));nav.append(b)}body.append(nav)}
function mmRender(){if(MM.form)return mmRenderForm();if(!mmMobile())return;if(MM.screen==='detail')return mmDetail();return mmList()}
function mmList(){const body=mmN('div','mm-list'),isTrips=MM.tab==='trips',isVehicles=MM.tab==='vehicles';mmMount({title:'Fahrtkosten',subtitle:'Fahrtenbuch',body,actions:[...(MM.tab==='proof'?[]:[{label:'Fahrtkosten durchsuchen',icon:'search',iconOnly:true,onClick:()=>{MM.search=!MM.search;mmList();MM.root.querySelector('[type=search]')?.focus()}},{label:'Fahrtkosten filtern',icon:'filter',iconOnly:true,onClick:mmFilter}]),{label:'Fahrtkostenaktionen',icon:'more',iconOnly:true,onClick:mmMenu}],footer:MM.tab==='proof'?[]:mmReady()?[{label:isVehicles?'Fahrzeug hinzufügen':'Fahrt hinzufügen',primary:true,icon:'plus',onClick:()=>isVehicles?mmVehicleForm():mmTripForm()}]:[]});
 mmTabs(body);if(MM.error)mmNotice(body,MM.error+(MM.loaded?' Der zuletzt geladene Stand bleibt sichtbar.':''),mmRefresh);if(MM.warning)mmNotice(body,MM.warning,mmRefresh);if(MM.loading)mmNotice(body,'Fahrtkosten werden geladen …');
 if(MM.tab==='proof'){mmProof(body);return}
 const summary=mmN('div','mm-summary'),count=mmN('div','mm-count'),list=mmN('div','mm-rows');
 if(MM.search||MM.query){const wrap=mmN('div','mm-search'),input=mmN('input');input.type='search';input.value=MM.query;input.placeholder=isTrips?'Strecke, Anlass, Fall, Fahrer …':'Kennzeichen, Modell …';input.setAttribute('aria-label','Fahrtkosten durchsuchen');input.oninput=()=>{MM.query=input.value;MM.limit=60;fill()};wrap.append(input,mmB('Suche löschen',()=>{MM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));body.append(wrap)}body.append(summary,count,list);
 function fill(){const q=MM.query.toLocaleLowerCase('de').trim(),rows=isTrips?mmRows():mileageVehicles.filter(v=>(!MM.vehicleState||v.status===MM.vehicleState)&&(!q||[v.kennzeichen,v.herstellerModell,v.note,v.halterName].join(' ').toLocaleLowerCase('de').includes(q))),tot=mmTotals(isTrips?rows:[]);summary.replaceChildren();summary.append(mmN('small','',isTrips?'Gesamtstrecke · Auswahl':'Fahrzeuge · Auswahl'),mmN('strong','',MM.loaded?(isTrips?fmtKm(tot.km):String(rows.length)):'—'),mmN('small','',isTrips?'Erfasste Erstattung · '+fmtEuro3(tot.amount):rows.filter(v=>v.status==='aktiv').length+' aktiv'));count.replaceChildren(mmN('span','',rows.length+' '+(isTrips?(rows.length===1?'Fahrt':'Fahrten'):(rows.length===1?'Fahrzeug':'Fahrzeuge'))+' in Auswahl'));
 if(isTrips&&mmReady()){count.append(mmB(MM.selection?'Auswahl schließen':'Auswählen',()=>{MM.selection=!MM.selection;fill()}));if(MM.selection){const eligible=rows.filter(mmTripEditable),selected=eligible.filter(t=>mileageSelectedTripIds.has(t.id)),controls=mmN('div','mm-selection');controls.append(mmN('span','',selected.length+' aktuelle Treffer ausgewählt'),mmB('Alle bearbeitbaren Treffer auswählen',()=>{eligible.forEach(t=>mileageSelectedTripIds.add(t.id));fill()}),mmB('Alle Treffer abwählen',()=>{rows.forEach(t=>mileageSelectedTripIds.delete(t.id));fill()}),mmB('Status ändern',()=>mmStatusForm(selected),{disabled:!selected.length}),mmB('Auswahl löschen',()=>mmDeleteTrips(selected),{disabled:!selected.length}));count.append(controls)}}
 list.replaceChildren();if(!rows.length&&!MM.loading)list.append(mmN('p','mm-empty','Keine Einträge in dieser Auswahl.'));let lastMonth='';for(const row of rows.slice(0,MM.limit)){if(isTrips){const month=mmDateKey(row.datum).slice(0,7)||'Ohne Datum';if(['new','old'].includes(MM.sort)&&month!==lastMonth){lastMonth=month;list.append(mmN('h3','mm-group',month==='Ohne Datum'?month:new Date(month+'-01T12:00:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'})))}}
 const wrap=mmN('div','mm-row-wrap');if(isTrips&&MM.selection){const box=mmN('input');box.type='checkbox';box.checked=mileageSelectedTripIds.has(row.id);box.disabled=!mmTripEditable(row);box.setAttribute('aria-label',(row.fahranlass||mmDate(row.datum))+' auswählen');box.onchange=()=>{if(box.checked)mileageSelectedTripIds.add(row.id);else mileageSelectedTripIds.delete(row.id);fill()};wrap.append(box)}const b=mmN('button','mm-row');b.type='button';b.dataset.mileageId=row.id;b.onclick=()=>mmGo('detail',row.id,isTrips?'trips':'vehicles');const top=mmN('div','mm-row-top');top.append(mmN('strong','',isTrips?row.fahranlass||'Fahrt':row.kennzeichen),mmN('b','',isTrips?fmtKm(row.kilometer):row.status==='aktiv'?'Aktiv':'Inaktiv'));b.append(top);if(isTrips)b.append(mmN('small','',mmDate(row.datum)+' · '+(STATUS_LABELS[row.status]||row.status)),mmN('p','mm-route',(row.startAdresse||'Start offen')+' → '+(row.zielAdresse||'Ziel offen')),mmN('small','',[row.caseLabel||'Ohne Fall',mmDriver(row),vehicleLabel(row.vehicleId)].join(' · ')),mmN('span','',fmtEuro3(row.erstattungsbetrag)+' Erstattung'));else b.append(mmN('p','',row.herstellerModell||'Modell nicht hinterlegt'),mmN('small','',row.note||'Keine Anmerkung'),mmN('small','',mileageTrips.filter(t=>t.vehicleId===row.id).length+' sichtbare Fahrten'));wrap.append(b);list.append(wrap)}if(rows.length>MM.limit)list.append(mmB('Weitere '+Math.min(60,rows.length-MM.limit)+' anzeigen',()=>{MM.limit+=60;fill()}))}fill();MM.fill=fill}
function mmFilter(){const ui=window.__mobileUI,d={vehicle:mileageFilterVehicle,status:mileageFilterStatus,case:mileageFilterCase,driver:mileageFilterFahrer,year:MM.year,month:MM.month,sort:MM.sort,vehicleState:MM.vehicleState},body=mmN('div');function draw(){body.replaceChildren();const field=(k,label,opts)=>ui.field(body,label,opts,d[k],v=>d[k]=v);if(MM.tab==='vehicles'){field('vehicleState','Fahrzeugstatus',[['','Alle Fahrzeuge'],['aktiv','Aktiv'],['inaktiv','Inaktiv']]);return}field('year','Jahr',[['','Alle Jahre'],...[...new Set(mileageTrips.map(t=>tripYear(t.datum)))].sort().reverse().map(y=>[y,y])]);field('month','Monat',[['','Alle Monate'],...Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Date(2026,i,1).toLocaleDateString('de-DE',{month:'long'})])]);field('vehicle','Fahrzeug',[['','Alle Fahrzeuge'],...[...new Set(mileageTrips.map(t=>t.vehicleId).concat(mileageVehicles.map(v=>v.id)))].map(id=>[id,vehicleLabel(id)])]);field('case','Fall',[['','Alle Fälle'],['__none__','Ohne Fallzuordnung'],...[...new Set(mileageTrips.map(t=>t.caseLabel).concat(mileageCaseLabels).filter(Boolean))].sort().map(c=>[c,c])]);field('status','Status',[['','Alle Status'],...Object.entries(STATUS_LABELS)]);if(mmApprover())field('driver','Fahrer',[['','Alle Fahrer'],...[...new Set(mileageTrips.map(t=>t.fahrerUserId).filter(v=>v!=null&&v!==''))].map(id=>[String(id),mileageDriverLabel(id)])]);field('sort','Sortierung',[['new','Neueste Fahrt zuerst'],['old','Älteste Fahrt zuerst'],['km','Längste Strecke zuerst'],['amount','Höchste Erstattung zuerst']])}draw();ui.openFilter({title:MM.tab==='vehicles'?'Fahrzeuge filtern':'Fahrten filtern',content:body,onReset:()=>{Object.assign(d,{vehicle:'',status:'',case:'',driver:'',year:'',month:'',sort:'new',vehicleState:''});draw()},onApply:()=>{mileageFilterVehicle=d.vehicle;mileageFilterStatus=d.status;mileageFilterCase=d.case;mileageFilterFahrer=d.driver;for(const k of ['year','month','sort','vehicleState'])MM[k]=d[k];MM.limit=60;mmList()}})}
function mmMenu(){window.__mobileUI.openSheet('Fahrtkostenaktionen',body=>{body.classList.add('mobile-module-menu');for(const [label,tab] of [['Fahrten anzeigen','trips'],['Nachweise erstellen','proof'],['Fahrzeuge verwalten','vehicles']])body.append(mmB(label,()=>{window.__mobileUI.closeSheet();MM.tab=tab;mmGo('list',null)}));body.append(mmB('Aktualisieren',()=>{window.__mobileUI.closeSheet();mmRefresh()}))})}
function mmDetail(){const vehicle=MM.kind==='vehicles',e=(vehicle?mileageVehicles:mileageTrips).find(t=>t.id===MM.id);if(!e){MM.screen='list';return mmList()}const body=mmN('div','mm-detail');if(vehicle){body.append(mmSection('Fahrzeug',[['Kennzeichen',e.kennzeichen],['Modell',e.herstellerModell],['Status',e.status==='aktiv'?'Aktiv':'Inaktiv'],['Anmerkung',e.note],['Halter',e.halterName]]),mmB('Fahrten dieses Fahrzeugs',()=>{mileageFilterVehicle=e.id;mileageFilterStatus='';mileageFilterCase='';mileageFilterFahrer='';MM.year='';MM.month='';MM.query='';MM.tab='trips';mmGo('list',null)}))}else{body.append(mmSection('Fahrt',[['Datum',mmDate(e.datum)],['Fahranlass / Betreuungsangelegenheit',e.fahranlass],['Fall',e.caseLabel||'Ohne Fallzuordnung'],['Fahrer',mmDriver(e)],['Fahrzeug',vehicleLabel(e.vehicleId)]]),mmSection('Strecke und Erstattung',[['Startadresse',e.startAdresse],['Zieladresse',e.zielAdresse],['Gesamtstrecke',fmtKm(e.kilometer)],['Gespeicherte Erstattung',fmtEuro3(e.erstattungsbetrag)],['Status',STATUS_LABELS[e.status]||e.status]]),mmSection('Bestätigungen',[['Fahrer',e.fahrerUnterschrift],['Bestätigt am',mmDate(e.fahrerUnterschriftAm)],['Prüfer',e.prueferUnterschrift],['Geprüft am',mmDate(e.prueferUnterschriftAm)],['Zuletzt geändert',e.updatedAt||'—']]))}const editable=vehicle?mmVehicleEditable(e):mmTripEditable(e);mmMount({title:vehicle?'Fahrzeug':'Fahrt',subtitle:vehicle?'Fahrtenbuch':mmDate(e.datum)+' · '+(STATUS_LABELS[e.status]||e.status),kind:'detail',onBack:()=>mmGo('list',null),body,footer:[...(editable?[{label:'Bearbeiten',icon:'edit',onClick:()=>vehicle?mmVehicleForm(e.id):mmTripForm(e.id)}]:[]),{label:vehicle?'Aktionen':'Nachweis',icon:vehicle?'more':'file',onClick:()=>vehicle?mmDetailMenu(e):mmOpenProof(e)},{label:vehicle?'Fahrten':'Aktionen',icon:vehicle?'overview':'more',onClick:()=>vehicle?body.querySelector('button').click():mmDetailMenu(e)}]})}
function mmDetailMenu(e){const vehicle=MM.kind==='vehicles';window.__mobileUI.openSheet(vehicle?'Fahrzeugaktionen':'Fahrtaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,run)=>body.append(mmB(label,()=>{window.__mobileUI.closeSheet();run()}));if(vehicle){if(mmVehicleEditable(e))add('Fahrzeug und zugehörige Fahrten löschen',()=>mmDeleteVehicle(e));return}if(mmReady())add('Duplizieren',()=>mmTripForm(null,e));if(mmTripEditable(e)){add(mmApprover()?'Status ändern':e.status==='entwurf'?'Einreichen':'Status ändern',()=>mmStatusForm([e]));add('Fahrt löschen',()=>mmDeleteTrips([e]))}add('Nachweis erstellen',()=>mmOpenProof(e))})}
function mmOpenProof(t){MM.exportYear=tripYear(t.datum);MM.exportKind='vehicle';MM.exportId=t.vehicleId;MM.tab='proof';mmGo('list',null)}
function mmProof(body){const years=[...new Set(mileageTrips.map(t=>tripYear(t.datum)))].sort().reverse();if(!years.length){body.append(mmN('p','mm-empty','Für einen Nachweis zuerst eine Fahrt erfassen.'));return}if(!years.includes(MM.exportYear))MM.exportYear=years[0];const form=mmN('div','mm-proof'),ui=window.__mobileUI;ui.field(form,'Nachweisjahr',years.map(y=>[y,y]),MM.exportYear,v=>{MM.exportYear=v;MM.exportId='';mmList()});ui.field(form,'Nachweis nach',[['vehicle','Fahrzeug'],['driver','Fahrer']],MM.exportKind,v=>{MM.exportKind=v;MM.exportId='';mmList()});const yearTrips=mileageTrips.filter(t=>tripYear(t.datum)===MM.exportYear),ids=[...new Set(yearTrips.map(t=>MM.exportKind==='vehicle'?t.vehicleId:t.fahrerUserId).filter(x=>x!=null&&x!==''))].map(String),label=id=>MM.exportKind==='vehicle'?vehicleLabel(id):mileageDriverLabel(id);if(!ids.includes(String(MM.exportId)))MM.exportId=ids[0]||'';ui.field(form,MM.exportKind==='vehicle'?'Fahrzeug':'Fahrer',ids.map(id=>[id,label(id)]),MM.exportId,v=>{MM.exportId=v;mmList()});const trips=yearTrips.filter(t=>String(MM.exportKind==='vehicle'?t.vehicleId:t.fahrerUserId)===MM.exportId),tot=mmTotals(trips);form.append(mmSection('Jahresnachweis',[['Jahr',MM.exportYear],['Fahrten',trips.length],['Gesamtstrecke',fmtKm(tot.km)],['Gespeicherte Erstattung',fmtEuro3(tot.amount)],...Object.entries(STATUS_LABELS).map(([s,label])=>[label,tot[s]||0])]),mmN('p','mm-hint','Der Jahresnachweis enthält alle sichtbaren Fahrten dieses Fahrzeugs oder Fahrers im gewählten Jahr. Suche und Filter der Fahrtenliste schränken ihn nicht ein.'));body.append(form);const footer=MM.root.querySelector('.mobile-ui-actions');footer.hidden=false;for(const type of MM.exportKind==='vehicle'?['PDF','Excel','ODS']:['Excel','ODS'])footer.append(mmB(type,()=>mmExport(type),{icon:'file',disabled:!trips.length||MM.loading||!!MM.error}))}
async function mmExport(type){const kind=MM.exportKind,id=MM.exportId,year=MM.exportYear;return mmRun(async()=>{const fn=kind==='driver'?(type==='ODS'?window.__mileageExportDriverOds:window.__mileageExportDriver):(type==='PDF'?window.__mileageExportPdf:type==='ODS'?window.__mileageExportOds:window.__mileageExport);await fn(id,year)},false,false)}
function mmField(form,id,label,value,type='text',options){const wrap=mmN('label','mobile-module-field',label),input=mmN(options?'select':type==='textarea'?'textarea':'input');input.id=id;input.setAttribute('aria-label',label);if(options){options.forEach(([v,t])=>input.add(new Option(t,v)));if(value!=null&&value!==''&&!options.some(([v])=>String(v)===String(value)))input.add(new Option(String(value),String(value)));input.value=value??''}else{if(type==='textarea')input.rows=3;else input.type=type;input.value=value??''}wrap.append(input);form.append(wrap);return input}
function mmBegin(kind,id,screen,adopt){if(!mmReady()||MM.busy)return false;MM.seq++;MM.kind=kind;MM.id=id||null;MM.screen=screen;const e=(kind==='trips'?mileageTrips:mileageVehicles).find(x=>x.id===id);MM.baseline=JSON.stringify(e||null);MM.form=adopt||mmN('div','mm-form');MM.form.classList.add('mm-form');return true}
function mmTripForm(id,duplicate,adopt){const original=mileageTrips.find(t=>t.id===id);if(id&&!mmTripEditable(original)){toast('Diese Fahrt kann nicht bearbeitet werden.');return}if(!id&&!mileageVehicles.some(mmVehicleEditable)){if(!mmReady())return;MM.tab='vehicles';mmGo('list',null);toast('Bitte zuerst ein eigenes Fahrzeug anlegen.');return}if(!mmBegin('trips',id,'tripForm',adopt))return;mileageFormOpen=true;mileageFormEditId=id||null;mileageFormPrefill=duplicate?{...duplicate}:null;
 const box=mmN('div');box.innerHTML=tripFormHTML();const form=adopt||box.firstElementChild;MM.form=form;form.classList.add('mm-form');form.querySelector('.mileage-form-footer')?.remove();form.querySelector('#mileageCalPicker')?.remove();const t=original||duplicate||{};
 for(const [field,value,label] of [['mileageFormVehicle',t.vehicleId,'Bisheriges Fahrzeug'],['mileageFormFahrer',t.fahrerUserId,mmDriver(t)],['mileageFormCaseLabel',t.caseLabel,t.caseLabel]]){const el=form.querySelector('#'+field);if(value!=null&&value!==''&&![...el.options].some(o=>o.value===String(value)))el.add(new Option(label||String(value),String(value)));if(!adopt&&value!=null)el.value=String(value)}
 if(!MM.driversReady)form.querySelector('#mileageFormFahrer').disabled=true;if(!MM.casesReady)form.querySelector('#mileageFormCaseLabel').disabled=true;
 for(const wrap of form.querySelectorAll('.review-field')){const input=wrap.querySelector('input,select,textarea'),label=wrap.querySelector('label');if(input?.id&&label){label.htmlFor=input.id;input.setAttribute('aria-label',label.textContent)}}
 const grids=form.querySelectorAll('.review-grid');grids[0]?.before(mmN('h3','mm-form-title','Fahrzeug, Fahrer und Datum'));grids[1]?.before(mmN('h3','mm-form-title','Anlass und Strecke'));for(const id of ['mileageFormVehicle','mileageFormDatum','mileageFormKm'])form.querySelector('#'+id).required=true;const km=form.querySelector('#mileageFormKm');km.min='0.1';km.inputMode='decimal';
 for(const b of form.querySelectorAll('.mileage-addr-group button')){const group=b.closest('.review-field'),which=group.querySelector('input').id==='mileageFormStart'?'start':'ziel',complete=b.title.includes('vervollständigen');b.removeAttribute('onclick');b.setAttribute('aria-label',(which==='start'?'Startadresse':'Zieladresse')+' · '+b.title);b.onclick=()=>complete?mmAddress(which):window.__mileageUseOfficeAddress(which)}
 const tools=form.querySelector('.mileage-tools-row');for(const b of tools.querySelectorAll('button'))b.remove();tools.append(mmB('Entfernung berechnen',mmDistance,{icon:'route'}),mmB('Fahrt aus Kalender übernehmen',mmCalendar,{icon:'calendar'}),mmB('Start und Ziel vertauschen',()=>window.__mileageSwapStartZiel(),{icon:'swap'}));form.append(mmN('p','mm-hint','Kilometer als gesamte gefahrene Strecke eintragen. Start und Ziel lassen sich für den Rückweg vertauschen. Die Erstattung wird beim Speichern nach dem hinterlegten Satz ermittelt.'));if(original?.erstattungsbetrag!=null)form.append(mmSection('Bisher gespeichert',[['Erstattung',fmtEuro3(original.erstattungsbetrag)]]));
 mmRenderForm();const values=adopt?[...form.querySelectorAll('input,select,textarea')].map(e=>[e,e.value]):[];for(const [e] of values){const base=box.querySelector('#'+e.id);if(base)e.value=base.value}MM.guard=window.__mobileUI.guardForm({root:form,discard:mmReset});for(const [e,v] of values)e.value=v}
function mmVehicleForm(id){const v=mileageVehicles.find(x=>x.id===id);if(id&&!mmVehicleEditable(v))return;if(!mmBegin('vehicles',id,'vehicleForm'))return;mileageVehicleEditId=id||null;mmField(MM.form,'mmPlate','Kennzeichen',v?.kennzeichen||'').required=true;mmField(MM.form,'mmModel','Modell',v?.herstellerModell||'');mmField(MM.form,'mmVehicleStatus','Status',v?.status||'aktiv','select',[['aktiv','Aktiv'],['inaktiv','Inaktiv']]);mmField(MM.form,'mmNote','Anmerkung',v?.note||'','textarea');if(!id)MM.form.querySelector('#mmVehicleStatus').closest('label').remove();mmRenderForm();MM.guard=window.__mobileUI.guardForm({root:MM.form,discard:mmReset})}
function mmStatusForm(trips){if(!trips.length||trips.some(t=>!mmTripEditable(t)))return;if(!mmBegin('trips',trips.length===1?trips[0].id:null,'statusForm'))return;MM.targets=trips.map(t=>({id:t.id,baseline:JSON.stringify(t)}));MM.form.append(mmSection('Ausgewählte Fahrten',[['Fahrten',trips.length],['Strecke',fmtKm(mmTotals(trips).km)]]));mmField(MM.form,'mmStatus','Neuer Status',mmApprover()?'geprueft':'eingereicht','select',Object.entries(STATUS_LABELS).filter(([id])=>mmApprover()||['entwurf','eingereicht'].includes(id)));if(!mmApprover()){const name=mmField(MM.form,'mileageSignoffName','Vor- und Nachname zur Bestätigung',window.__currentUser?.displayName||'');MM.form.append(mmN('p','mm-hint','Mit „Eingereicht“ bestätigen Sie die Richtigkeit der Angaben zu den ausgewählten Fahrten.'));name.autocomplete='name'}else MM.form.append(mmN('p','mm-hint','Der vorhandene Freigabeablauf vermerkt beim Statuswechsel die prüfende Person.'));mmRenderForm();MM.guard=window.__mobileUI.guardForm({root:MM.form,discard:mmReset})}
function mmRenderForm(){mmMount({title:MM.screen==='tripForm'?(MM.id?'Fahrt bearbeiten':mileageFormPrefill?'Fahrt duplizieren':'Neue Fahrt'):MM.screen==='vehicleForm'?(MM.id?'Fahrzeug bearbeiten':'Neues Fahrzeug'):'Status ändern',subtitle:'Fahrtkosten · Noch nicht gespeichert',kind:'form',onBack:mmLeave,body:MM.form,footer:[{label:'Abbrechen',onClick:mmLeave},{label:MM.screen==='statusForm'?'Status speichern':'Speichern',primary:true,icon:'check',onClick:mmSave}]});MM.guard?.activate()}
function mmPayload(){const get=id=>MM.form.querySelector('#'+id)?.value.trim()||'';if(MM.screen==='vehicleForm'){const p={kennzeichen:get('mmPlate'),herstellerModell:get('mmModel'),note:get('mmNote')};if(MM.id)p.status=get('mmVehicleStatus');if(!p.kennzeichen)throw new Error('Kennzeichen erforderlich.');return p}if(MM.screen==='statusForm'){const status=get('mmStatus');if(!mmApprover()&&!['entwurf','eingereicht'].includes(status))throw new Error('Keine Freigabeberechtigung.');const p={status};if(!mmApprover()&&status==='eingereicht'){p.fahrerUnterschrift=get('mileageSignoffName');if(!p.fahrerUnterschrift)throw new Error('Bitte Ihren Namen zur Bestätigung eingeben.')}return p}const p={vehicleId:get('mileageFormVehicle'),datum:window.__dateFieldValue('mileageFormDatum'),fahranlass:get('mileageFormFahranlass'),startAdresse:get('mileageFormStart'),zielAdresse:get('mileageFormZiel'),kilometer:Number(get('mileageFormKm'))};if(MM.casesReady)p.caseLabel=get('mileageFormCaseLabel');if(MM.driversReady)p.fahrerUserId=get('mileageFormFahrer')||null;if(!p.vehicleId||!p.datum||!Number.isFinite(p.kilometer)||p.kilometer<=0)throw new Error('Fahrzeug, Datum und eine positive Kilometerzahl erforderlich.');return p}
async function mmGet(path){const res=await fetch(path,{credentials:'same-origin'});if(!res.ok)throw new Error(res.status===403?'Keine Berechtigung für diesen Abruf.':'Daten konnten nicht geladen werden.');return res.json()}
async function mmRead(){if(mmLocal())return{vehicles:(window.bueroLocal.mileageVehicles||[]).map(v=>({...v})),trips:(window.bueroLocal.mileageTrips||[]).map(t=>({...t})),cases:(window.caseRegistry||[]).filter(c=>!c.archived).map(c=>c.label).filter(Boolean),drivers:(window.bueroLocal.officeEmployees||[]).map(d=>({id:d.id,name:[d.firstName,d.lastName].filter(Boolean).join(' ')||d.email||'Mitarbeiter'})),driversReady:true,casesReady:true,warning:''};const [v,t,c,d]=await Promise.all([mmGet('/api/mileage/vehicles'),mmGet('/api/mileage/trips'),mmGet('/api/cases').catch(()=>null),mmGet('/api/mileage/drivers').catch(()=>null)]);if(!Array.isArray(v.vehicles)||!Array.isArray(t.trips))throw new Error('Fahrten und Fahrzeuge konnten nicht vollständig gelesen werden.');const casesReady=Array.isArray(c?.cases),driversReady=Array.isArray(d?.drivers);return{vehicles:v.vehicles,trips:t.trips,cases:casesReady?c.cases.filter(c=>!c.archived).map(c=>c.label).filter(Boolean):mileageCaseLabels,drivers:driversReady?d.drivers:mileageDrivers,casesReady,driversReady,warning:[!casesReady?'Fallauswahl nicht abrufbar.':'',!driversReady?'Fahrerauswahl nicht abrufbar.':'',!casesReady||!driversReady?'Bestehende Zuordnungen bleiben erhalten.':''].filter(Boolean).join(' ')}}
async function mmRefresh(){if(MM.busy||MM.form){MM.pending=true;return}if(!mmOwned())return;const seq=++MM.seq;MM.loading=true;MM.error='';mmRender();try{const d=await mmRead();if(seq!==MM.seq||!mmOwned()||MM.form)return;mileageVehicles=d.vehicles;mileageTrips=d.trips;mileageCaseLabels=d.cases;mileageDrivers=d.drivers;MM.driversReady=d.driversReady;MM.casesReady=d.casesReady;MM.warning=d.warning;MM.loaded=true;MM.pending=false;pruneMileageSelection()}catch(error){if(seq===MM.seq&&mmOwned())MM.error=error.message}finally{if(seq===MM.seq){MM.loading=false;if(mmOwned()&&!MM.form)mmRender()}}}
function mmRequestRender(){if(MM.form||MM.busy){MM.pending=true;return}if(mmOwned())return mmRefresh()}
function mmOpen(){if(MM.busy)return;if(MM.form&&mmOwned())return mmRenderForm();mmReset();MM.seq++;MM.screen='list';MM.id=null;MM.loaded=false;MM.loading=false;MM.error='';MM.warning='';mileageTrips=[];mileageVehicles=[];mmRender();return mmRefresh()}
async function mmCheck(kind,targets){if(window.__mwReadOnly)throw new Error('Die Ansicht ist schreibgeschützt.');const rows=mmLocal()?(kind==='trips'?window.bueroLocal.mileageTrips:window.bueroLocal.mileageVehicles):(await mmGet('/api/mileage/'+kind))[kind];if(!Array.isArray(rows))throw new Error('Aktueller Datenstand nicht lesbar.');for(const target of targets){const e=rows.find(x=>x.id===target.id);if(!e||JSON.stringify(e)!==target.baseline){MM.pending=true;throw new Error('Ein Datensatz wurde zwischenzeitlich geändert oder gelöscht. Ihre Eingaben bleiben erhalten.')}if(kind==='trips'?!mmTripEditable(e):!mmVehicleEditable(e))throw new Error('Die Bearbeitungsberechtigung hat sich geändert.')}return rows}
async function mmWrite(kind,method,id,payload){if(window.__mwReadOnly)throw new Error('Die Ansicht ist schreibgeschützt.');if(!mmLocal()){const res=await fetch('/api/mileage/'+kind+(id?'/'+encodeURIComponent(id):''),{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})});if(!res.ok){let msg='Änderung konnte nicht gespeichert werden.';try{msg=(await res.json()).error||msg}catch(_){}throw new Error(msg)}let data={};try{data=await res.json()}catch(_){}return kind==='trips'?data.trip:data.vehicle}
 const bl=window.bueroLocal,beforeTrips=(bl.mileageTrips||[]).map(t=>({...t})),beforeVehicles=(bl.mileageVehicles||[]).map(v=>({...v})),list=kind==='trips'?(bl.mileageTrips||=[]):(bl.mileageVehicles||=[]),i=list.findIndex(e=>e.id===id);try{if(method==='DELETE'){if(i>=0)list.splice(i,1);if(kind==='vehicles')bl.mileageTrips=bl.mileageTrips.filter(t=>t.vehicleId!==id);window.saveBueroLocal();return null}const previous=i>=0?list[i]:null,row={...(previous||{id:window.newBueroLocalId()}),...payload};if(kind==='vehicles'){if(!previous)Object.assign(row,{ownerUserId:null,status:'aktiv'})}else{if(!previous)Object.assign(row,{status:'entwurf',fahrerUnterschrift:'',fahrerUnterschriftAm:'',prueferUnterschrift:'',prueferUnterschriftAm:''});if(!previous||(payload.kilometer!=null&&Number(payload.kilometer)!==Number(previous.kilometer))||(payload.datum!=null&&payload.datum!==previous.datum)){row.kilometer=Number(row.kilometer);row.erstattungsbetrag=Math.round(row.kilometer*MILEAGE_LOCAL_RATE*100)/100}if(payload.fahrerUnterschrift){row.fahrerUnterschriftAm=todayDE()}}if(i>=0)list[i]=row;else list.push(row);window.saveBueroLocal();return {...row}}catch(error){bl.mileageTrips=beforeTrips;bl.mileageVehicles=beforeVehicles;throw error}}
function mmCache(kind,method,id,row){if(kind==='trips'){if(method==='DELETE')mileageTrips=mileageTrips.filter(t=>t.id!==id);else if(row?.id){const i=mileageTrips.findIndex(t=>t.id===row.id);if(i>=0)mileageTrips[i]=row;else mileageTrips.push(row)}}else{if(method==='DELETE'){mileageVehicles=mileageVehicles.filter(v=>v.id!==id);mileageTrips=mileageTrips.filter(t=>t.vehicleId!==id)}else if(row?.id){const i=mileageVehicles.findIndex(v=>v.id===row.id);if(i>=0)mileageVehicles[i]=row;else mileageVehicles.push(row)}}}
async function mmRun(run,write=true,reload=true){if(MM.busy||!mmOwned()||(write&&!mmReady()))return;const root=MM.root,guard=MM.guard||window.__mobileUI.guardForm({root}),controls=[...root.querySelectorAll('input,select,textarea,button')].map(e=>[e,e.disabled]);MM.seq++;MM.busy=true;guard.busy=true;root.setAttribute('aria-busy','true');controls.forEach(([e])=>e.disabled=true);let failure=null;try{await run()}catch(error){failure=error;if(MM.form)mmError(error)}finally{MM.busy=false;guard.busy=false;root.removeAttribute('aria-busy');controls.forEach(([e,d])=>e.disabled=d);if(guard!==MM.guard)guard.release()}if(mmOwned()&&!MM.form){if(reload||MM.pending)await mmRefresh();else mmRender();if(failure)mmError(failure)}}
async function mmSave(){if(!MM.form||MM.busy)return;const invalid=[...MM.form.querySelectorAll('input,select,textarea')].find(e=>!e.disabled&&!e.checkValidity());if(invalid){invalid.reportValidity();return}let payload;try{payload=mmPayload()}catch(error){mmError(error);return}const kind=MM.kind,id=MM.id,isStatus=MM.screen==='statusForm';return mmRun(async()=>{if(isStatus){await mmCheck('trips',MM.targets);const failed=[];let done=0;for(const t of MM.targets){try{const row=await mmWrite('trips','PUT',t.id,payload);mmCache('trips','PUT',t.id,row);mileageSelectedTripIds.delete(t.id);done++}catch(error){failed.push({...t,error:error.message})}}if(failed.length){MM.targets=failed;MM.pending=true;throw new Error(done+' Fahrt(en) aktualisiert; '+failed.length+' noch offen. '+failed[0].error)}mmReset();MM.screen=id?'detail':'list';toast('Status gespeichert.');return}if(id)await mmCheck(kind,[{id,baseline:MM.baseline}]);else if(kind==='trips'&&!mileageVehicles.some(v=>v.id===payload.vehicleId&&mmVehicleEditable(v)))throw new Error('Kein Zugriff auf dieses Fahrzeug.');const saved=await mmWrite(kind,id?'PUT':'POST',id,payload);mmCache(kind,id?'PUT':'POST',id,saved);mmReset();MM.id=saved?.id||id||null;MM.screen=MM.id?'detail':'list';toast('Gespeichert.')})}
async function mmDeleteTrips(trips){const targets=trips.map(t=>({id:t.id,baseline:JSON.stringify(t)}));if(!targets.length||trips.some(t=>!mmTripEditable(t)))return;if(!confirm(targets.length===1?'Diese Fahrt wirklich löschen?':targets.length+' ausgewählte Fahrt(en) wirklich löschen?'))return;let error='';await mmRun(async()=>{await mmCheck('trips',targets);let done=0;for(const t of targets){try{await mmWrite('trips','DELETE',t.id);mmCache('trips','DELETE',t.id);mileageSelectedTripIds.delete(t.id);done++}catch(e){error=e.message}}MM.id=null;MM.screen='list';toast(done+' Fahrt(en) gelöscht.');if(error)error=done+' von '+targets.length+' Fahrt(en) gelöscht. '+error});if(error)mmError(new Error(error))}
async function mmDeleteVehicle(v){if(!mmVehicleEditable(v)||!confirm('Fahrzeug „'+v.kennzeichen+'“ und alle zugehörigen Fahrten wirklich löschen?'))return;return mmRun(async()=>{await mmCheck('vehicles',[{id:v.id,baseline:JSON.stringify(v)}]);await mmWrite('vehicles','DELETE',v.id);mmCache('vehicles','DELETE',v.id);MM.tab='vehicles';MM.id=null;MM.screen='list';toast('Fahrzeug und zugehörige Fahrten gelöscht.')})}
async function mmDistance(){const form=MM.form,start=form?.querySelector('#mileageFormStart')?.value.trim(),ziel=form?.querySelector('#mileageFormZiel')?.value.trim(),input=form?.querySelector('#mileageFormKm'),before=input?.value;if(!form||!start||!ziel){toast('Bitte Start- und Zieladresse eingeben.');return}const ticket=MM.routeTicket=(MM.routeTicket||0)+1;try{const km=await window.__mileageDistanceKm(start,ziel);if(MM.form!==form||ticket!==MM.routeTicket||MM.busy)return;if(form.querySelector('#mileageFormStart').value.trim()!==start||form.querySelector('#mileageFormZiel').value.trim()!==ziel||input.value!==before){toast('Die Strecke wurde inzwischen geändert. Bitte erneut berechnen.');return}if(!Number.isFinite(Number(km))||Number(km)<0)throw new Error('Keine gültige Entfernung erhalten.');input.value=km;input.dispatchEvent(new Event('input',{bubbles:true}));toast('Entfernung: '+fmtKm(km))}catch(error){if(MM.form===form)mmError(error)}}
async function mmAddress(which){const form=MM.form,input=form?.querySelector(which==='start'?'#mileageFormStart':'#mileageFormZiel'),query=input?.value.trim();if(!query){toast('Bitte zuerst eine Adresse eingeben.');return}try{const formatted=mmLocal()?await localMapProviderCompleteAddress(query):(await mmGet('/api/map-settings/complete-address?query='+encodeURIComponent(query))).formattedAddress;if(MM.form!==form||MM.busy)return;if(input.value.trim()!==query){toast('Die Adresse wurde inzwischen geändert und bleibt erhalten.');return}if(!formatted)throw new Error('Keine Adresse gefunden.');input.value=formatted;input.dispatchEvent(new Event('input',{bubbles:true}))}catch(error){if(MM.form===form)mmError(error)}}
async function mmCalendar(){const form=MM.form;if(!form)return;window.__mobileUI.openSheet('Fahrt aus Kalender übernehmen',body=>{mmNotice(body,'Termine werden geladen …');(async()=>{try{let events;if(mmLocal())events=JSON.parse(localStorage.getItem(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1')||'[]');else{const d=await mmGet('/api/calendar/events');if(!Array.isArray(d.events))throw new Error('Termine konnten nicht gelesen werden.');events=d.events}if(MM.form!==form||!body.isConnected)return;const now=Date.now(),rows=events.filter(e=>e&&e.startAt&&new Date(e.startAt).getTime()>=now-90*86400000&&new Date(e.startAt).getTime()<=now+30*86400000).sort((a,b)=>String(b.startAt).localeCompare(String(a.startAt)));body.replaceChildren(mmN('p','mm-hint','90 Tage zurück bis 30 Tage voraus. Datum, Anlass, Ziel und vorhandene Fallzuordnung werden ins Formular übernommen.'));const search=mmN('input'),list=mmN('div','mobile-module-menu');search.type='search';search.placeholder='Termine durchsuchen';search.setAttribute('aria-label','Termine durchsuchen');body.append(search,list);function fill(){list.replaceChildren();const q=search.value.toLocaleLowerCase('de'),filtered=rows.filter(e=>[e.title,e.location,e.caseLabel].join(' ').toLocaleLowerCase('de').includes(q));if(!filtered.length)list.append(mmN('p','','Keine passenden Termine.'));for(const e of filtered)list.append(mmB(mmDate(String(e.startAt).slice(0,10))+' · '+(e.title||'Termin')+(e.location?' · '+e.location:''),()=>{if(MM.form!==form||MM.busy)return;const set=(id,value)=>{const input=form.querySelector('#'+id);if(input&&value)input.value=value};set('mileageFormDatum',String(e.startAt).slice(0,10));set('mileageFormFahranlass',e.title);set('mileageFormZiel',e.location);const select=form.querySelector('#mileageFormCaseLabel');if(MM.casesReady&&e.caseLabel){if(![...select.options].some(o=>o.value===e.caseLabel))select.add(new Option(e.caseLabel,e.caseLabel));select.value=e.caseLabel}window.__mobileUI.closeSheet();toast('Termin ins Formular übernommen.')}))}search.oninput=fill;fill()}catch(error){if(body.isConnected){body.replaceChildren();mmNotice(body,error.message,()=>{window.__mobileUI.closeSheet();mmCalendar()})}}})()})}
/* Bestehende öffentliche Öffner bleiben für Kalender, Übersicht und Desktop erhalten. */
for(const [name,adapt] of Object.entries({__mileageNew:()=>mmTripForm(),__mileageEdit:id=>mmTripForm(id),__mileageDuplicate:id=>mmTripForm(null,mileageTrips.find(t=>t.id===id)),__mileageCancelForm:mmLeave,__mileageSave:mmSave,__mileageVehicleEdit:id=>mmVehicleForm(id),__mileageVehicleCancelEdit:mmLeave,__mileageOpenSignoff:id=>mmStatusForm(mileageTrips.filter(t=>t.id===id)),__mileageCancelSignoff:mmLeave})){const original=window[name];window[name]=function(){if(mmMobile()&&mmOwned())return adapt(...arguments);return original.apply(this,arguments)}}
let mmSizeTimer;function mmSize(){if(mmSizeTimer)return;mmSizeTimer=setTimeout(()=>{mmSizeTimer=null;if(mmOwned()){if(!mmMobile()&&!MM.form&&!MM.busy){MM.seq++;MM.root=null;renderMileageModal()}return}const original=document.querySelector('#modal:not(.hidden) #modalBody>.mileage-view:not(.mileage-mobile-view)');if(mmMobile()&&original){MM.root=original;MM.loaded=true;MM.loading=false;MM.error='';MM.driversReady=true;MM.casesReady=true;if(mileageFormOpen)mmTripForm(mileageFormEditId,mileageFormPrefill,original.querySelector('.mileage-form'));else if(mileageVehicleEditId){const id=mileageVehicleEditId,values=['Plate','Model','Status','Note'].map(k=>original.querySelector('#mileageVehicleEdit'+k)?.value);mmVehicleForm(id);['mmPlate','mmModel','mmVehicleStatus','mmNote'].forEach((key,i)=>{if(MM.form?.querySelector('#'+key))MM.form.querySelector('#'+key).value=values[i]||''})}else if(mileageSignoffTripId){const name=original.querySelector('#mileageSignoffName')?.value;mmStatusForm(mileageTrips.filter(t=>t.id===mileageSignoffTripId));if(name!==undefined&&MM.form?.querySelector('#mileageSignoffName'))MM.form.querySelector('#mileageSignoffName').value=name}else{const values=['Plate','Model','Note'].map(k=>original.querySelector('#mileageNewVehicle'+k)?.value||'');if(values.some(Boolean)){mmVehicleForm();['mmPlate','mmModel','mmNote'].forEach((key,i)=>{const el=MM.form?.querySelector('#'+key);if(el)el.value=values[i]})}else{MM.screen='list';mmRender();mmRefresh()}}}},80)}
window.addEventListener('resize',mmSize);new MutationObserver(mmSize).observe(document.documentElement,{attributes:true,attributeFilter:['class']});document.addEventListener('betreuung:office-event',event=>{if(event.detail?.area==='mileage'&&mmOwned())mmRefresh()});window.addEventListener('mobileCaseChatReturned',()=>{MM.guard?.activate();if(MM.pending&&mmOwned()&&!MM.form)mmRefresh()});

function mileageTriggerHTML(){
  return `<button type="button" class="service-accounts-btn no-print" data-mileage-menu onclick="window.openMileageModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14M5 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm14 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 17l1.5-7h11L19 17M6.5 10l2-5h7l2 5"></path></svg></span><span>Fahrtkostennachweis</span></span> <span class="ai-status-indicator" data-mileage-count title="Offene, noch nicht genehmigte Fahrten">•</span></button>`;
}

function installMileageMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-mileage-menu]'))return;
    box.insertAdjacentHTML('beforeend',mileageTriggerHTML());
  });
}

window.addEventListener('appLoginReady',()=>{
  installMileageMenu();
});

})();
