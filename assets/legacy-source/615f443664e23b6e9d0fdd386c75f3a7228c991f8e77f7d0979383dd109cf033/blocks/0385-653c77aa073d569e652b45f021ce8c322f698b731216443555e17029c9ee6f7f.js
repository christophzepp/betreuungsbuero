
(function(){
'use strict';
  /* Lokaler Download-Helfer: das gleichnamige triggerDownload liegt in einer ANDEREN Closure
     (Doc-Anhänge-IIFE) und ist hier nicht sichtbar → "Can't find variable: triggerDownload".
     Identisch zum Original (Blob + a[download] + Klick), läuft damit auch über den Dateinamen-Interceptor. */
  function triggerDownload(bytes,name,type='application/octet-stream'){const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);}
/* Kontaktmonitor (§ 1863 BGB): überwacht den gesetzlich gebotenen persönlichen Kontakt je Fall.
   Büroweiter, multifallfähiger Speicher — Online: office_json 'kontaktmonitor' (JSON first), lokal:
   bueroLocal.kontaktmonitor. Jeder erfasste Kontakt wird ZUSÄTZLICH als Dokumentationseintrag in den
   Betreuungsverlauf gespiegelt (→ „02 - Betreuungsverlauf"-Excel), analog zum Gesundheitsmodul
   (hiDocPayload/hiDocServer). Indikator: überfällige Kontakte über ALLE Fälle. */
const DEFAULT_TURNUS=90;
const ARTEN_STD=['Hausbesuch','Persönliches Gespräch','Besuch in der Einrichtung','Telefonischer Kontakt','Angehörigen-/Betreuungsgespräch','Helferkonferenz / Fallbesprechung'];
/* v180: Die Arten kommen aus dem bueroweiten Katalog (Schluessel km_art) - aber als VEREINIGUNG
   mit der eingebauten Liste, nicht als Ersatz. Grund: An dieser Liste haengt kmIsContactDoku(),
   also die Erkennung, welche Dokumentationseintraege als persoenlicher Kontakt nach § 1863 BGB
   zaehlen. Wuerde der Katalog ersetzen, liesse ein Umbenennen im Admin-Panel alle Altbestaende
   mit dem alten Wort aus der Zaehlung fallen - still. So ist Ergaenzen und Umbenennen gefahrlos,
   und neue Katalogeintraege zaehlen trotzdem sofort mit. */
function kmArten(){var a=[];try{var g=(window.__finComboData||{})['km_art'];if(Array.isArray(g))g.forEach(function(x){(x&&x[1]||[]).forEach(function(v){if(v&&a.indexOf(v)<0)a.push(v);});});}catch(_e){}ARTEN_STD.forEach(function(v){if(a.indexOf(v)<0)a.push(v);});return a;}
const TURNI=[[30,'monatlich (30 T.)'],[60,'2-monatlich (60 T.)'],[90,'vierteljährlich (90 T.)'],[120,'4-monatlich (120 T.)'],[180,'halbjährlich (180 T.)'],[365,'jährlich (365 T.)']];

function kmOnline(){return window.__appMode==='online';}
function pad(n){return String(n).padStart(2,'0');}
function today0(){const d=new Date();d.setHours(0,0,0,0);return d;}
function isoOf(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function deOf(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?(m[3]+'.'+m[2]+'.'+m[1]):'';}
function parseIso(v){if(!v)return null;const m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v));return m?new Date(+m[1],+m[2]-1,+m[3]):null;}
function esc2(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s);}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s);}
function toast2(m){try{if(typeof toast==='function')toast(m);}catch(_e){}}

async function kmStoreLoad(fuerSchreiben){
  if(kmOnline()){
    try{
      const r=await fetch('/api/office-json/kontaktmonitor',{credentials:'same-origin'});
      if(!r.ok)throw new Error('HTTP '+r.status);
      const d=await r.json();
      if(!d||!d.data||typeof d.data!=='object'||Array.isArray(d.data)
          ||(d.data.entries!==undefined&&!Array.isArray(d.data.entries)))throw new Error('Ungültige Serverantwort');
      return d.data.entries||[];
    }catch(e){
      const fehler=new Error('Kontaktmonitor konnte nicht geladen werden. '+String(e&&e.message||e));
      if(fuerSchreiben)toast2(fehler.message);
      throw fehler;
    }
  }
  window.bueroLocal=window.bueroLocal||{};
  const list=Array.isArray(window.bueroLocal.kontaktmonitor)?window.bueroLocal.kontaktmonitor:[];
  return fuerSchreiben?JSON.parse(JSON.stringify(list)):list;
}
async function kmStoreSave(list){
  if(kmOnline()){
    try{
      const response=await fetch('/api/office-json/kontaktmonitor',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{entries:list}})});
      if(!response.ok)throw new Error('HTTP '+response.status);
      const result=await response.json();
      if(!result||result.ok!==true)throw new Error('Speicherbestätigung fehlt');
      return;
    }catch(e){
      const fehler=new Error('Kontaktmonitor konnte nicht gespeichert werden. '+String(e&&e.message||e));
      toast2(fehler.message);throw fehler;
    }
  }
  const buero=window.bueroLocal=window.bueroLocal||{};
  const vorhanden=Object.prototype.hasOwnProperty.call(buero,'kontaktmonitor'),vorher=buero.kontaktmonitor;
  try{
    if(typeof window.saveBueroLocal!=='function')throw new Error('Speicherfunktion nicht verfügbar');
    buero.kontaktmonitor=list;window.saveBueroLocal({strict:true});
  }catch(cause){
    if(vorhanden)buero.kontaktmonitor=vorher;else delete buero.kontaktmonitor;
    const fehler=new Error('Kontaktmonitor konnte nicht gespeichert werden. '+String(cause&&cause.message||cause));
    toast2(fehler.message);throw fehler;
  }
}

// Bezugsdatum = letzter Kontakt oder (falls keiner) Aufnahme-Datum; nächste Fälligkeit = + Turnus.
/* Bidirektional (Nutzerwunsch): der Betreuungsverlauf ist die gemeinsame Quelle der einzelnen
   Kontakte. Für den AKTIVEN Fall werden die persönlichen Kontakte aus documentationEntries gelesen
   (auch die dort direkt erfassten), der effektive „letzte Kontakt" ist das jüngste aus Store-Cache
   ODER Doku. Erkennung: source=kontaktmonitor | Typ „Persönlicher Kontakt" | Kontaktart persönlich. */
const PERS_RE=/pers\u00f6nlich|hausbesuch|gespr\u00e4ch|besuch|kontakt/i;
function kmIsContactDoku(e){if(!e)return false;if(e.eventKind==='contact')return true;if(e.source==='kontaktmonitor')return true;if(/Pers\u00f6nlicher Kontakt/i.test(e.type||''))return true;var ct=String(e.contactType||'');if(!ct)return false;if(kmArten().indexOf(ct)>=0)return true;return PERS_RE.test(ct);}   /* v180: Katalog UND eingebaute Liste */
function kmDokuDate(e){
  if(!e)return null;
  var raw=String(e.occurredAt||e.date||'').trim(),m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
  if(m){var di=new Date(+m[1],+m[2]-1,+m[3]);if(di.getFullYear()===+m[1]&&di.getMonth()===+m[2]-1&&di.getDate()===+m[3])return di;}
  m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(raw);
  if(m){var dd=new Date(+m[3],+m[2]-1,+m[1]);if(dd.getFullYear()===+m[3]&&dd.getMonth()===+m[2]-1&&dd.getDate()===+m[1])return dd;}
  if(e.source==='kontaktmonitor'){m=/Datum:\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(e.freeDetail||''));if(m){var dk=new Date(+m[3],+m[2]-1,+m[1]);if(dk.getFullYear()===+m[3]&&dk.getMonth()===+m[2]-1&&dk.getDate()===+m[1])return dk;}}
  return null;
}
function kmActiveDokuContacts(){try{var a=activeCaseId();if(!a)return [];var list=(state.caseData&&state.caseData.documentationEntries)||[];return list.filter(kmIsContactDoku).map(function(e){return {art:e.contactType||e.detail||'Pers\u00f6nlicher Kontakt',note:e.note||e.freeDetail||'',date:kmDokuDate(e)};}).filter(function(x){return x.date;}).sort(function(x,y){return y.date-x.date;});}catch(_e){return [];}}
function kmEffectiveLastIso(e){var storeD=parseIso(e&&e.lastContact);var a=activeCaseId();if(a&&e&&String(e.caseId)===String(a)){var docs=kmActiveDokuContacts();if(docs.length){var d=docs[0].date;if(!storeD||d>storeD)return isoOf(d);}}return (e&&e.lastContact)||'';}
/* aktiven Fall mit Doku-Kontakten automatisch aufnehmen bzw. Cache aktualisieren. */
function kmSyncActiveFromDoku(list){try{var a=activeCaseId();if(!a)return false;var docs=kmActiveDokuContacts();var e=list.find(function(x){return x&&String(x.caseId)===String(a);});var changed=false;if(!e){if(docs.length){list.unshift({caseId:String(a),caseLabel:activeCaseLabel(),turnusDays:DEFAULT_TURNUS,baseline:isoOf(today0()),lastContact:isoOf(docs[0].date),lastArt:docs[0].art,active:true,updatedAt:new Date().toISOString()});changed=true;}return changed;}if(docs.length){var cur=parseIso(e.lastContact);if(!cur||docs[0].date>cur){e.lastContact=isoOf(docs[0].date);e.lastArt=docs[0].art;changed=true;}}return changed;}catch(_e){return false;}}
async function kmEffectiveList(){var list=await kmStoreLoad();try{kmSyncActiveFromDoku(list);}catch(_e){}return list;}
function kmRefIso(e){return kmEffectiveLastIso(e)||(e&&e.baseline)||'';}
function kmNextDue(e){const r=parseIso(kmRefIso(e));if(!r)return null;const d=new Date(r);d.setDate(d.getDate()+(Number(e.turnusDays)||DEFAULT_TURNUS));d.setHours(0,0,0,0);return d;}
function kmStatus(e){const nd=kmNextDue(e);if(!nd)return {k:'unknown',days:null};const diff=Math.round((nd-today0())/86400000);if(diff<0)return {k:'over',days:diff};if(diff<=7)return {k:'soon',days:diff};return {k:'ok',days:diff};}
function kmOverdue(list){return (list||[]).filter(e=>e&&e.active!==false&&kmStatus(e).k==='over');}

function activeCaseId(){try{return window.__activeServerCaseId||(typeof caseIdentityOf==='function'?caseIdentityOf(state):null);}catch(_e){return null;}}
function activeCaseLabel(){try{return (typeof fullName==='function'&&fullName())||'Aktueller Fall';}catch(_e){return 'Aktueller Fall';}}

// ---- Doku-Spiegel in den Betreuungsverlauf (Muster: Gesundheitsmodul) ----
function kmDokuPayload(dateIso,art,note){
  const year=(String(dateIso).match(/^(\d{4})/)||[])[1]||String(new Date().getFullYear());
  return {year:year,date:deOf(dateIso),occurredAt:dateIso,eventKind:'contact',participants:['cared_person'],countsAsPersonalContact:true,actorGroup:'Betreute Person',actor:'',type:'Persönlicher Kontakt (§ 1863 BGB)',detail:art||'Persönlicher Kontakt',freeDetail:['Datum: '+deOf(dateIso),String(note||'').trim()].filter(Boolean).join(' · '),contactType:art||'Persönlicher Kontakt',note:'',source:'kontaktmonitor'};
}
function kmLocalDokuTarget(caseId){
  const id=String(caseId||''),actId=activeCaseId();
  let data,save;
  if(id&&actId&&id===String(actId)){
    data=typeof state!=='undefined'&&state&&state.caseData;
    if(typeof saveState!=='function')throw new Error('Lokale Speicherfunktion ist nicht verfügbar.');
    save=()=>saveState();
  }else{
    const matches=(Array.isArray(window.caseRegistry)?window.caseRegistry:[]).filter(e=>e&&String(e.id)===id);
    if(!id||matches.length!==1)throw new Error('Der lokale Fall ist nicht eindeutig verfügbar. Bitte die Fallauswahl prüfen.');
    data=matches[0].state&&matches[0].state.caseData;
    if(typeof window.saveCaseRegistry!=='function')throw new Error('Lokale Speicherfunktion ist nicht verfügbar.');
    save=()=>window.saveCaseRegistry({strict:true});
  }
  if(!data||typeof data!=='object'||Array.isArray(data)
      ||(data.documentationEntries!==undefined&&!Array.isArray(data.documentationEntries))){
    throw new Error('Der lokale Betreuungsverlauf ist ungültig. Bitte den Bestand prüfen.');
  }
  return {data,save};
}
async function kmMirrorDoku(caseId,payload){
  const online=kmOnline();
  const entry=Object.assign({},payload);
  if(online){
    const response=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:payload})});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const result=await response.json();
    if(!result||typeof result.id!=='string'||!result.id.trim())throw new Error('Speicherbestätigung fehlt');
    entry.id=result.id;
  }else{
    entry.id=(window.crypto&&crypto.randomUUID?crypto.randomUUID():'km'+Date.now().toString(36)+Math.random().toString(36).slice(2,6));
    const target=kmLocalDokuTarget(caseId),data=target.data;
    const vorhanden=Object.prototype.hasOwnProperty.call(data,'documentationEntries'),vorher=data.documentationEntries;
    data.documentationEntries=(vorher||[]).concat(entry);
    try{target.save();}
    catch(error){
      if(vorhanden)data.documentationEntries=vorher;else delete data.documentationEntries;
      throw error;
    }
  }
  // Erst nach der Antwort prüfen: während des Schreibens kann der geöffnete Fall wechseln.
  const actId=activeCaseId();
  const isActive=actId&&String(actId)===String(caseId);
  if(isActive){
    try{
      const list=state.caseData.documentationEntries=state.caseData.documentationEntries||[];
      // Das Serverecho kann vor der HTTP-Antwort eintreffen, auch schon mit neueren Werten.
      if(!list.some(e=>e&&e.id===entry.id)){
        list.push(entry);
        if(typeof saveState==='function')saveState();
      }
    }catch(_e){}
    try{if(typeof window.renderDokuList==='function'&&document.getElementById('dokuListBody')){const sel=document.getElementById('dokuListCaseSelect');window.renderDokuList(sel?sel.value:caseId);}}catch(_e){}
  }
  return true;
}

// Eine Kontakterfassung pro Fenster: alle Fälle schreiben dieselbe Kontaktmonitorliste.
let kmContactSaving=false;
async function kmLogContact(caseId,caseLabel,dateIso,art,note){
  if(kmContactSaving){
    const fehler=new Error('Ein Kontakt wird bereits gespeichert. Bitte warten Sie auf die Rückmeldung.');
    toast2(fehler.message);throw fehler;
  }
  kmContactSaving=true;
  try{
    // Vor dem ersten Schreiben prüfen; unbekannte Fälle dürfen keinen Teilstand erzeugen.
    if(!kmOnline()){
      try{kmLocalDokuTarget(caseId);}catch(error){toast2(error.message);throw error;}
    }
    const list=await kmStoreLoad(true);
    let e=list.find(x=>x&&String(x.caseId)===String(caseId));
    if(!e){e={caseId:String(caseId),caseLabel:caseLabel||'Fall',turnusDays:DEFAULT_TURNUS,baseline:isoOf(today0())};list.unshift(e);}
    e.lastContact=dateIso;e.lastArt=art;if(caseLabel)e.caseLabel=caseLabel;e.active=true;e.updatedAt=new Date().toISOString();
    await kmStoreSave(list);
    try{await kmMirrorDoku(caseId,kmDokuPayload(dateIso,art,note));}
    catch(cause){
      const fehler=new Error('Kontakt im Kontaktmonitor gespeichert; Eintrag im Betreuungsverlauf nicht bestätigt. Bitte den Betreuungsverlauf vor einer erneuten Erfassung prüfen.');
      fehler.cause=cause;toast2(fehler.message);throw fehler;
    }
    kmRefreshIndicator();
    if(document.getElementById('kmBody'))await kmRender();
    toast2('Kontakt vom '+deOf(dateIso)+' erfasst und im Betreuungsverlauf gespeichert.');
  }finally{kmContactSaving=false;}
}

// ---- Sidebar-Indikator: überfällige Kontakte über ALLE Fälle ----
let kmCachedOverdue=null,kmReadFailed=false;
async function kmRefreshIndicator(){
  const els=document.querySelectorAll('[data-kontakt-status]');if(!els.length)return;
  let over=0;
  try{
    if(kmReadFailed)throw new Error('Kontaktstatus unbekannt');
    over=(kmCachedOverdue!=null)?kmCachedOverdue:kmOverdue(await kmEffectiveList()).length;
  }catch(_e){
    els.forEach(function(el){el.className='ai-status-indicator';el.textContent='?';el.title='Kontaktstatus konnte nicht geladen werden.';});
    return;
  }
  els.forEach(function(el){
    if(over){el.className='ai-status-indicator error';el.textContent=String(over);el.title=over+(over===1?' überfälliger persönlicher Kontakt':' überfällige persönliche Kontakte')+' (§ 1863 BGB)';}
    else{el.className='ai-status-indicator';el.textContent='•';el.title='Keine überfälligen persönlichen Kontakte';}
  });
}
window.__kmRefreshIndicator=function(){return kmRefreshIndicator();};
window.__kmSnapshot=async function(){var st=await kmAllCasesStatus();var mk=function(r){return {caseLabel:r.label,_days:r.status.days,_dueIso:r.nextDue?isoOf(r.nextDue):''};};return {list:st,over:st.filter(function(r){return r.status.k==='over';}).map(mk),soon:st.filter(function(r){return r.status.k==='soon';}).map(mk)};};

// ---- Modal ----
function kmBadge(st){const map={over:'fr-over',soon:'fr-soon',ok:'fr-up',unknown:'fr-later'};const cls=map[st.k]||map.unknown;const txt=st.k==='over'?('überfällig ('+(-st.days)+' T.)'):st.k==='soon'?(st.days===0?'heute fällig':'in '+st.days+' T.'):st.k==='ok'?('in '+st.days+' T.'):'—';return '<span class="fr-badge '+cls+'">'+esc2(txt)+'</span>';}
// ---- Cross-Case-Datenschicht: alle Fälle automatisch, letzter Kontakt aus je eigener Doku ----
function parseDE2(v){var m=/^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(v||''));return m?new Date(+m[3],+m[2]-1,+m[1]):null;}
function parseAny(v){return parseIso(v)||parseDE2(v);}
function kmDokuContactsOf(entries){try{return (Array.isArray(entries)?entries:[]).filter(kmIsContactDoku).filter(function(e){if(e.eventKind!=='contact')return true;if(e.countsAsPersonalContact!==true)return false;return !Array.isArray(e.participants)||e.participants.indexOf('cared_person')>=0;}).map(function(e){return {id:e.sourceContactId||e.id||'',art:e.contactType||e.detail||'Persönlicher Kontakt',note:e.note||e.freeDetail||'',date:kmDokuDate(e)};}).filter(function(x){return x.date;}).filter(function(x,i,a){var key=x.id||[isoOf(x.date),x.art,String(x.note||'').trim().toLowerCase()].join('|');return a.findIndex(function(y){return (y.id||[isoOf(y.date),y.art,String(y.note||'').trim().toLowerCase()].join('|'))===key;})===i;}).sort(function(x,y){return y.date-x.date;});}catch(_e){return [];}}
async function kmReadCases(){
  if(typeof window.__dashAllCases!=='function')throw new Error('Fallübersicht ist nicht verfügbar.');
  const cases=await window.__dashAllCases({strict:true}),seen=new Set();
  if(!Array.isArray(cases))throw new Error('Ungültige Fallliste.');
  for(const c of cases){
    if(!c||!['string','number'].includes(typeof c.caseId)||!String(c.caseId).trim()||seen.has(String(c.caseId)))throw new Error('Ungültige oder mehrdeutige Fallliste.');
    if(c.documentationEntries!==undefined&&!Array.isArray(c.documentationEntries))throw new Error('Ungültiger Betreuungsverlauf.');
    seen.add(String(c.caseId));
  }
  return cases;
}
async function kmAllCasesStatus(cases){
  cases=cases||await kmReadCases();
  var store=await kmStoreLoad();
  var byId={};(store||[]).forEach(function(e){if(e&&e.caseId)byId[String(e.caseId)]=e;});
  var actId=activeCaseId();var rank={over:0,soon:1,ok:2,unknown:3};
  return (cases||[]).map(function(c){
    /* Online-Fälle besitzen heute UUIDs; ältere Kontaktmonitor-Einträge wurden noch unter der
       stabilen Name/Aktenzeichen-Kennung gespeichert. Bis zur nächsten Turnusänderung beide
       eindeutig auf denselben Fall abbilden, damit der gepflegte Rhythmus nicht auf 90 Tage
       zurückfällt. */
    var legacyId='';try{
      if(c&&c.caseData&&typeof caseIdentityOf==='function')legacyId=String(caseIdentityOf(c)||'');
      if(!legacyId&&actId&&String(c.caseId)===String(actId)&&typeof caseIdentityOf==='function')legacyId=String(caseIdentityOf(state)||'');
    }catch(_e){}
    var cfg=byId[String(c.caseId)]||(legacyId&&byId[legacyId])||{};
    var turnus=Number(cfg.turnusDays)||DEFAULT_TURNUS;
    var docs=kmDokuContactsOf(c.documentationEntries||[]);
    var lastDoku=docs.length?docs[0].date:null;
    var lastStore=parseIso(cfg.lastContact);
    var lastD=null,lastArt='';
    if(lastDoku&&(!lastStore||lastDoku>=lastStore)){lastD=lastDoku;lastArt=docs[0].art;}
    else if(lastStore){lastD=lastStore;lastArt=cfg.lastArt||'';}
    var beginD=(c.caseData&&c.caseData.care)?parseAny(c.caseData.care.startDate):null;
    var refD=lastD||parseIso(cfg.baseline)||beginD;
    var nextDue=null,status={k:'unknown',days:null};
    if(refD){var nd=new Date(refD);nd.setDate(nd.getDate()+turnus);nd.setHours(0,0,0,0);nextDue=nd;var diff=Math.round((nd-today0())/86400000);status=diff<0?{k:'over',days:diff}:(diff<=7?{k:'soon',days:diff}:{k:'ok',days:diff});}
    return {caseId:String(c.caseId),label:c.label||'Fall',turnus:turnus,lastD:lastD,lastArt:lastArt,nextDue:nextDue,status:status,profilHtml:kmProfilChipsHTML(c.caseData&&c.caseData.contactProfile),docs:docs,isActive:!!(actId&&String(c.caseId)===String(actId)),fromBegin:!lastD&&!parseIso(cfg.baseline)&&!!beginD};
  }).sort(function(a,b){
    if(rank[a.status.k]!==rank[b.status.k])return rank[a.status.k]-rank[b.status.k];
    var da=a.nextDue?a.nextDue.getTime():9e15,db=b.nextDue?b.nextDue.getTime():9e15;
    if(da!==db)return da-db;
    return String(a.label).localeCompare(String(b.label),'de');
  });
}
async function kmRefreshCache(){try{var st=await kmAllCasesStatus();kmCachedOverdue=st.filter(function(r){return r.status.k==='over';}).length;kmReadFailed=false;}catch(_e){kmCachedOverdue=null;kmReadFailed=true;}await kmRefreshIndicator();}
window.__kmRefreshCache=function(){return kmRefreshCache();};/* v180: als Abfrage statt als feste Kopie - beim Laden dieses Blocks ist der Katalog noch nicht veroeffentlicht, eine Kopie waere fuer immer die alte Liste. */Object.defineProperty(window,'__kmArten',{get:kmArten,configurable:true});
// Dokumentdaten-Provider (§ 1863): Kompaktpaket für Berichte/Vorlagen. Sync aus documentationEntries.
window.__kmContactsSummary=function(entries,opts){
  opts=opts||{};
  var docs=kmDokuContactsOf(entries||[]);
  var fromD=parseAny(opts.from),toD=parseAny(opts.to),yr=opts.year?String(opts.year):'';
  var inP=docs.filter(function(d){if(fromD&&d.date<fromD)return false;if(toD&&d.date>toD)return false;if(yr&&!fromD&&!toD&&String(d.date.getFullYear())!==yr)return false;return true;});
  var last=docs.length?docs[0]:null;
  var turnus=(opts.turnusDays&&Number(opts.turnusDays))||DEFAULT_TURNUS;
  var nextDue=last?(function(){var nd=new Date(last.date);nd.setDate(nd.getDate()+turnus);nd.setHours(0,0,0,0);return nd;})():null;
  var list=inP.slice().sort(function(a,b){return a.date-b.date;}).map(function(d){return {datum:deOf(isoOf(d.date)),art:d.art,notiz:String(d.note||'')};});
  return {anzahlImZeitraum:inP.length,ersterKontaktDatum:inP.length?deOf(isoOf(inP[inP.length-1].date)):'',letzterKontaktDatum:last?deOf(isoOf(last.date)):'',letzterKontaktArt:last?last.art:'',turnusTage:turnus,naechsteFaelligkeit:nextDue?deOf(isoOf(nextDue)):'',kontakteImZeitraum:list,zusammenfassung:'Persönliche Kontakte (§ 1863 BGB): '+inP.length+(inP.length===1?' Kontakt':' Kontakte')+' im Berichtszeitraum'+(last?('; zuletzt am '+deOf(isoOf(last.date))+(last.art?(' ('+last.art+')'):'')):'; bisher keiner dokumentiert')+'.'};
};
window.__kmDocData=async function(caseId,opts){
  opts=opts||{};
  const want=String(caseId||activeCaseId()||'');
  if(!want)return null;
  const cases=await kmReadCases(),st=await kmAllCasesStatus(cases);
  const r=st.find(x=>String(x.caseId)===want);
  if(!r)return null;
  const c=cases.find(x=>String(x.caseId)===want);
  const sum=window.__kmContactsSummary(c.documentationEntries||[],Object.assign({turnusDays:r.turnus},opts));
  sum.fall=r.label;sum.caseId=r.caseId;sum.status=r.status&&r.status.k;
  if(r.nextDue)sum.naechsteFaelligkeit=deOf(isoOf(r.nextDue));
  return sum;
};
// {kontakt.*}-Platzhalter für Freidokumente/Vorlagen (sync, aktiver Fall). Nur ersetzt, wenn Token da.
window.__kmContactTokens=['kontakt.letzter','kontakt.letzterDatum','kontakt.letzterArt','kontakt.naechste','kontakt.turnus','kontakt.anzahl','kontakt.liste','kontakt.zusammenfassung'];
window.__kmFillPlaceholders=function(text,entries){
  var t=String(text==null?'':text);
  if(t.indexOf('{kontakt.')<0)return t;
  var e=entries||(typeof state!=='undefined'&&state.caseData&&state.caseData.documentationEntries)||[];
  var d=window.__kmContactsSummary(e,{});
  var map={'kontakt.letzter':(d.letzterKontaktDatum||'—')+(d.letzterKontaktArt?(' ('+d.letzterKontaktArt+')'):''),'kontakt.letzterDatum':d.letzterKontaktDatum||'—','kontakt.letzterArt':d.letzterKontaktArt||'','kontakt.naechste':d.naechsteFaelligkeit||'—','kontakt.turnus':String(d.turnusTage)+' Tage','kontakt.anzahl':String(d.anzahlImZeitraum),'kontakt.liste':(d.kontakteImZeitraum||[]).map(function(k){return k.datum+' – '+k.art+(k.notiz?(' ('+k.notiz+')'):'');}).join('; ')||'—','kontakt.zusammenfassung':d.zusammenfassung};
  return t.replace(/\{(kontakt\.[A-Za-zÄÖÜäöü]+)\}/g,function(m,k){return (k in map)?map[k]:m;});
};

function kmRowHTML(r,expand){
  var cid=att(r.caseId);
  var turnusSel='<select onchange="window.__kmSetTurnus(\''+cid+'\',this.value)">'+TURNI.map(function(t){return '<option value="'+t[0]+'" '+(r.turnus===t[0]?'selected':'')+'>'+esc2(t[1])+'</option>';}).join('')+'</select>';
  var verlauf=(r.docs&&r.docs.length)?('<div class="km-last-verlauf"><a href="#" class="km-verlauf-link" onclick="event.preventDefault();window.__kmToggleVerlauf(\''+cid+'\')">Verlauf ('+r.docs.length+')</a></div>'):'';
  var lastCell=r.lastD?('<div class="km-last-main">'+esc2(deOf(isoOf(r.lastD)))+(r.lastArt?' <span class="km-sub">'+esc2(r.lastArt)+'</span>':'')+'</div>'):'<div class="km-last-main"><span class="km-sub">'+(r.fromBegin?'noch keiner · ab Betreuungsbeginn':'noch keiner')+'</span></div>';
  var out='<tr class="km-row km-status-'+att(r.status.k)+'">'
    +'<td class="km-fall"><strong>'+esc2(r.label)+'</strong>'+(r.isActive?' <span class="km-badge-act">aktiv</span>':'')+(r.profilHtml||'')+'</td>'
    +'<td>'+turnusSel+'</td>'
    +'<td>'+lastCell+verlauf+'</td>'
    +'<td class="km-due"><div class="km-due-content"><span class="km-due-date">'+(r.nextDue?esc2(deOf(isoOf(r.nextDue))):'—')+'</span>'+kmBadge(r.status)+'</div></td>'
    +'<td class="km-actions"><button type="button" class="btn light" onclick="window.__kmToggleLog(\''+cid+'\')">Kontakt eintragen</button> <button type="button" class="btn light" onclick="window.openContactProfileV255(\''+cid+'\',\''+att(String(r.label||'').replace(/'/g,"\\'"))+'\')">Profil</button></td>'
    +'</tr>';
  if(r.docs&&r.docs.length){out+='<tr class="km-detailrow" id="kmVerlauf_'+cid+'" style="'+(expand?'':'display:none')+'"><td colspan="5"><div class="km-verlauf"><div class="km-verlauf-h">Kontakte im Betreuungsverlauf ('+r.docs.length+') – auch die direkt in der Dokumentation erfassten</div>'+r.docs.map(function(d){return '<div class="km-verlauf-row"><span class="km-vdate">'+esc2(deOf(isoOf(d.date)))+'</span><span class="km-vart">'+esc2(d.art)+'</span>'+(d.note?'<span class="km-vnote">'+esc2(String(d.note).slice(0,120))+'</span>':'')+'</div>';}).join('')+'</div></td></tr>';}
  out+='<tr class="km-detailrow" id="kmLog_'+cid+'" style="display:none"><td colspan="5"><div class="km-logform">'
    +'<label>Datum <input type="date" id="kmLogDate_'+cid+'" value="'+att(isoOf(today0()))+'"></label>'
    +'<label>Art <input type="text" id="kmLogArt_'+cid+'" data-combo="km_art" autocomplete="off" value="'+att(kmArten()[0]||'')+'" placeholder="Art des Kontakts"></label>'   /* v180: Eingabefeld mit Vorschlagspanel statt Auswahlliste - eine <select> laesst keine eigene Eingabe zu, und genau die soll moeglich bleiben. Vorbelegt wie bisher mit dem ersten Eintrag. */
    +'<label class="km-note">Notiz <input type="text" id="kmLogNote_'+cid+'" data-combo="km_notiz" autocomplete="off" placeholder="kurze Notiz für den Betreuungsverlauf"></label>'
    +'<button type="button" class="btn" onclick="window.__kmLogSubmit(\''+cid+'\')">Speichern</button>'
    +'<button type="button" class="btn light" onclick="window.__kmToggleLog(\''+cid+'\')">Abbrechen</button>'
  +'</div></td></tr>';
  return out;
}
function kmProfilChipsHTML(cp){
  /* Kompakte Profil-Chips im Kontaktmonitor (Nutzerwunsch 14.08.2026): nur ERFASSTE
     Einschaetzungen aus dem Kontakt- und Zusammenarbeitsprofil, platzsparend unter dem Fallnamen. */
  if(!cp||typeof cp!=='object')return '';
  var teile=[];
  [['understanding','Verständigung'],['trust','Vertrauen'],['cooperation','Kooperation'],['participation','Beteiligung'],['conflicts','Konflikte'],['canInitiateContact','Kontaktaufnahme']].forEach(function(paar){
    var wert=String(cp[paar[0]]||'').trim();
    if(!wert||/^nicht erfasst$/i.test(wert))return;
    var warn=paar[0]==='conflicts'&&!/^kein/i.test(wert);
    teile.push('<span style="font-size:10px;line-height:1.5;background:'+(warn?'#fdf1dc':'#eef3f7')+';color:'+(warn?'#8a5a00':'#44586a')+';border-radius:999px;padding:1px 7px;white-space:nowrap">'+esc2(paar[1])+': '+esc2(wert)+'</span>');
  });
  if(Array.isArray(cp.contactMethods)&&cp.contactMethods.length)teile.push('<span style="font-size:10px;line-height:1.5;background:#eef3f7;color:#44586a;border-radius:999px;padding:1px 7px;white-space:nowrap">Wege: '+esc2(cp.contactMethods.length)+'</span>');
  if(!teile.length)return '';
  return '<div class="km-profil" style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap;max-width:340px">'+teile.join('')+'</div>';
}
var kmStatusList=[];
var kmFilter='';
async function kmRender(){if(window.__mobileCompletion?.active()){await kmMobileOpen();return}
  var box=document.getElementById('kmBody');if(!box)return;
  try{kmStatusList=await kmAllCasesStatus();kmReadFailed=false;}
  catch(error){
    kmStatusList=[];kmCachedOverdue=null;kmReadFailed=true;await kmRefreshIndicator();
    box.innerHTML='<p role="alert">Kontaktdaten konnten nicht geladen werden. '+esc2(error&&error.message||error)+'</p><button type="button" class="btn light" onclick="window.openKontaktMonitor()">Erneut versuchen</button>';
    return;
  }
  kmCachedOverdue=kmStatusList.filter(function(r){return r.status.k==='over';}).length;
  try{kmRefreshIndicator();}catch(_e){}
  var over=kmCachedOverdue, soon=kmStatusList.filter(function(r){return r.status.k==='soon';}).length, total=kmStatusList.length;
  var byName=kmStatusList.slice().sort(function(a,b){return String(a.label).localeCompare(String(b.label),'de');});
  var opts='<option value="">Alle Fälle ('+total+')</option>'+byName.map(function(r){return '<option value="'+att(r.caseId)+'" '+(kmFilter===r.caseId?'selected':'')+'>'+esc2(r.label)+'</option>';}).join('');
  var shown=kmFilter?kmStatusList.filter(function(r){return r.caseId===kmFilter;}):kmStatusList;
  var rows=shown.length?shown.map(function(r){return kmRowHTML(r,!!kmFilter);}).join(''):'<tr><td colspan="5" class="km-empty2">Keine Fälle vorhanden.'+(window.__wieOnline()?'':' Im Lokal-Modus wird der aktuell geöffnete Fall angezeigt.')+'</td></tr>';
  box.innerHTML=''
    +'<div class="km-intro">Überwacht den gesetzlich gebotenen persönlichen Kontakt (§ 1863 BGB) über ALLE Fälle. Kontakte lassen sich hier oder direkt in der Dokumentation erfassen – beide teilen sich den Betreuungsverlauf.'+(window.__wieOnline()?'':' <em>Lokal-Modus: nur der geöffnete Fall.</em>')+'</div>'
    +'<div class="km-toolbar"><label class="km-switch"><span>Fall</span><select onchange="window.__kmFilter(this.value)">'+opts+'</select></label>'
      +'<div class="km-stats">'+(over?'<span class="km-stat crit">'+over+' überfällig</span>':'')+(soon?'<span class="km-stat warn">'+soon+' bald fällig</span>':'')+'<span class="km-stat ok">'+(total===1?'1 Fall':total+' Fälle')+'</span></div></div>'+'<div class="km-exports"><span class="km-exp-lbl">Export:</span>'+'<button type="button" class="btn light km-exp-btn" onclick="window.__kmExport(\'casePdf\')">Kontaktübersicht (PDF)</button>'+'<button type="button" class="btn light km-exp-btn" onclick="window.__kmExport(\'caseXlsx\')">Kontaktübersicht (Excel)</button>'+'<button type="button" class="btn light km-exp-btn" onclick="window.__kmExport(\'allPdf\')">Gesamtübersicht (PDF)</button>'+'<button type="button" class="btn light km-exp-btn" onclick="window.__kmExport(\'allXlsx\')">Gesamtübersicht (Excel)</button>'+'</div>'
    +'<div class="km-scroll"><table class="km-table"><thead><tr><th>Fall</th><th>Turnus</th><th>Letzter Kontakt</th><th>Nächste Fälligkeit</th><th class="km-act-h">Aktion</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}
window.openKontaktMonitor=async function(){if(window.__mobileCompletion?.active()){await kmMobileOpen();return}
  document.getElementById('modalTitle').textContent='Kontaktmonitor (§ 1863 BGB)';
  document.getElementById('modalBody').innerHTML='<div id="kmBody"><p class="calmini-agenda-empty">Lädt … (alle Fälle werden zusammengestellt)</p></div>';
  document.getElementById('modal').classList.remove('hidden');
  await kmRender();
};
window.__kmFilter=function(v){kmFilter=v||'';kmRender();};
window.__kmToggleLog=function(cid){var r=document.getElementById('kmLog_'+cid);if(r)r.style.display=(r.style.display==='none'?'':'none');};
window.__kmToggleVerlauf=function(cid){var r=document.getElementById('kmVerlauf_'+cid);if(r)r.style.display=(r.style.display==='none'?'':'none');};
window.__kmSetTurnus=async function(cid,v){
  var list=await kmStoreLoad(true);
  var e=list.find(function(x){return x&&String(x.caseId)===String(cid);});
  var st=(kmStatusList||[]).find(function(x){return String(x.caseId)===String(cid);});
  if(!e){e={caseId:String(cid),caseLabel:(st&&st.label)||'Fall',turnusDays:DEFAULT_TURNUS,baseline:'',lastContact:'',lastArt:'',active:true,updatedAt:new Date().toISOString()};list.unshift(e);}
  e.turnusDays=Number(v)||DEFAULT_TURNUS;e.updatedAt=new Date().toISOString();
  await kmStoreSave(list);await kmRender();
};
/* kmLogContact ist bereits fallübergreifend und spiegelt in den Betreuungsverlauf - sie war nur
   nicht exportiert. Der Schnelldialog braucht deshalb keinen Fallwechsel, die caseId reist mit. */
window.__kmLogContact=function(caseId,caseLabel,dateIso,art,note){return kmLogContact(caseId,caseLabel,dateIso,art,note)};
window.__kmArtenList=function(){return kmArten()};
window.__kmLogSubmit=async function(cid){
  var st=(kmStatusList||[]).find(function(x){return String(x.caseId)===String(cid);});
  var label=(st&&st.label)||'Fall';
  var date=(document.getElementById('kmLogDate_'+cid)||{}).value||isoOf(today0());
  var art=(document.getElementById('kmLogArt_'+cid)||{}).value||kmArten()[0];
  var note=(document.getElementById('kmLogNote_'+cid)||{}).value||'';
  await kmLogContact(cid,label,date,art,note);
};

// ---- Sidebar-Button (Gruppe „Fallorganisation") + Indikator ----
function triggerHTML(){return '<button type="button" class="service-accounts-btn no-print" data-kontakt-menu onclick="window.openKontaktMonitor()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg></span><span>Kontaktmonitor</span></span><span class="ai-status-indicator" data-kontakt-status title="Überfällige persönliche Kontakte" style="margin-left:auto">•</span></button>';}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(function(box){if(box.querySelector('[data-kontakt-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML());});}
window.addEventListener('appLoginReady',install);
/* ===== Kontaktmonitor-Exporte (PDF/Excel) ===== */
/* Kontaktmonitor-Exporte (§ 1863): Kontaktübersicht je Fall + Gesamtübersicht alle Fälle, je PDF & Excel.
   Reine Bauer + ein Handler window.__kmExport(kind). Dateiname über die Dateinamen-Vorlagen (__fnTplName). */
function kmExpEsc(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function kmExpCol(i){var s='';i++;while(i>0){var m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;}
function kmStatusText(st){return !st?'—':st.k==='over'?('überfällig seit '+Math.abs(st.days)+' T.'):st.k==='soon'?(st.days===0?'heute fällig':('fällig in '+st.days+' T.')):st.k==='ok'?('nächster in '+st.days+' T.'):'—';}
// Datenpakete
function kmExportCaseData(r){
  var docs=(r&&r.docs)||[];
  var meta=[
    'Turnus: '+(r.turnus||90)+' Tage',
    'Letzter Kontakt: '+(r.lastD?(deOf(isoOf(r.lastD))+(r.lastArt?(' ('+r.lastArt+')'):'')):'noch keiner dokumentiert'),
    'Nächste Fälligkeit: '+(r.nextDue?deOf(isoOf(r.nextDue)):'—')+' · '+kmStatusText(r.status),
    'Dokumentierte persönliche Kontakte: '+docs.length,
    'Stand: '+deOf(isoOf(today0()))
  ];
  var rows=docs.slice().sort(function(a,b){return b.date-a.date;}).map(function(d){return [deOf(isoOf(d.date)),String(d.art||''),String(d.note||'')];});
  return {title:'Kontaktübersicht (§ 1863 BGB) – '+((r&&r.label)||'Fall'),meta:meta,headers:['Datum','Art des Kontakts','Notiz'],colw:[80,150,275],rows:rows,caseLabel:(r&&r.label)||'Fall'};
}
function kmExportAllData(st){
  st=st||[];
  var over=st.filter(function(r){return r.status&&r.status.k==='over';}).length;
  var soon=st.filter(function(r){return r.status&&r.status.k==='soon';}).length;
  var meta=[
    'Fälle gesamt: '+st.length+' · überfällig: '+over+' · bald fällig: '+soon,
    'Überwacht den gesetzlich gebotenen persönlichen Kontakt (§ 1863 BGB) über alle Fälle.',
    'Stand: '+deOf(isoOf(today0()))
  ];
  var rows=st.map(function(r){return [
    String(r.label||''),
    (r.turnus||90)+' T.',
    r.lastD?deOf(isoOf(r.lastD)):'—',
    String(r.lastArt||''),
    r.nextDue?deOf(isoOf(r.nextDue)):'—',
    kmStatusText(r.status),
    String((r.docs&&r.docs.length)||0)
  ];});
  return {title:'Kontaktmonitor (§ 1863 BGB) – Gesamtübersicht',meta:meta,headers:['Fall','Turnus','Letzter Kontakt','Art','Nächste Fälligkeit','Status','Kontakte'],colw:[118,42,64,74,68,82,42],rows:rows,caseLabel:''};
}
// Excel (ein Blatt) über den gemeinsamen Zip-Helfer phase4ZipStore
function kmBuildXlsx(sheetName,d){
  var enc=new TextEncoder();
  var aoa=[[d.title]].concat(d.meta.map(function(m){return [m];})).concat([[]]).concat([d.headers]).concat(d.rows);
  var rowsXml='';
  aoa.forEach(function(row,ri){
    var cells=row.map(function(v,ci){
      var ref=kmExpCol(ci)+(ri+1);var st=(ri===0)?1:((ri===(2+d.meta.length))?1:0);
      if(typeof v==='number')return '<c r="'+ref+'" s="'+st+'"><v>'+v+'</v></c>';
      return '<c r="'+ref+'" s="'+st+'" t="inlineStr"><is><t xml:space="preserve">'+kmExpEsc(v)+'</t></is></c>';
    }).join('');
    rowsXml+='<row r="'+(ri+1)+'">'+cells+'</row>';
  });
  var cw=(d.colw||[]).map(function(w,i){return '<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+Math.max(8,Math.round(w/6))+'" customWidth="1"/>';}).join('');
  var sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+(cw?('<cols>'+cw+'</cols>'):'')+'<sheetData>'+rowsXml+'</sheetData></worksheet>';
  var ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  var relsRoot='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  var wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+kmExpEsc(String(sheetName).slice(0,31))+'" sheetId="1" r:id="rId1"/></sheets></workbook>';
  var wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  var styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>';
  return phase4ZipStore([
    {name:'[Content_Types].xml',data:enc.encode(ct)},
    {name:'_rels/.rels',data:enc.encode(relsRoot)},
    {name:'xl/workbook.xml',data:enc.encode(wb)},
    {name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},
    {name:'xl/styles.xml',data:enc.encode(styles)},
    {name:'xl/worksheets/sheet1.xml',data:enc.encode(sheet)}
  ]);
}
// PDF (einfache Tabelle) mit PDFLib
async function kmBuildPdf(d){
  var doc=await PDFLib.PDFDocument.create();
  var W=595.28,Hh=841.89,mx=45;
  var reg=await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  var bold=await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  var blue=PDFLib.rgb(.12,.31,.47),dark=PDFLib.rgb(.16,.21,.26),grey=PDFLib.rgb(.42,.47,.52),line=PDFLib.rgb(.8,.84,.88);
  var page,y;
  var footerCompany='';
  try{
    var prof=(window.__officeProfile&&typeof window.__officeProfile.fetchProfile==='function')?await window.__officeProfile.fetchProfile():null;
    prof=prof||window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||null;
    footerCompany=String((prof&&(prof.companyName||prof.company||prof.name))||'').trim();
  }catch(_e){}
  if(!footerCompany){try{footerCompany=String((window.OFFICE&&window.OFFICE.name)||'').trim();}catch(_e){}}
  function clean(t){return String(t==null?'':t).replace(/[–—]/g,'-').replace(/[„“”‚‘’]/g,'"').replace(/…/g,'...').replace(/[^\x00-\xFF]/g,'?');}
  function ell(t,w,f,sz){t=clean(t);while(t.length>1&&f.widthOfTextAtSize(t,sz)>w)t=t.slice(0,-1);return t;}
  function wrap(t,w,f,sz,maxLines){var words=clean(t).split(/\s+/).filter(Boolean),cur='',out=[];words.forEach(function(word){var trial=cur?cur+' '+word:word;if(f.widthOfTextAtSize(trial,sz)>w&&cur){out.push(cur);cur=word;}else cur=trial;});if(cur)out.push(cur);if(!out.length)out=[''];out=out.slice(0,maxLines||2);var last=out.length-1;while(out[last]&&out[last].length>1&&f.widthOfTextAtSize(out[last],sz)>w)out[last]=out[last].slice(0,-1);return out;}
  function foot(){if(footerCompany)page.drawText(clean(footerCompany),{x:mx,y:22,size:7.5,font:reg,color:grey});}
  function tblHead(){var x=mx,heads=d.headers.map(function(h,c){return wrap(h,d.colw[c]-6,bold,8.5,2);}),h=Math.max(15,heads.reduce(function(m,l){return Math.max(m,l.length)},1)*10+4);for(var c=0;c<d.headers.length;c++){heads[c].forEach(function(ln,i){page.drawText(ln,{x:x,y:y-(i*9),size:8.5,font:bold,color:dark});});x+=d.colw[c];}y-=h-4;page.drawLine({start:{x:mx,y:y},end:{x:W-mx,y:y},thickness:.7,color:line});y-=11;}
  function newPage(withTitle){page=doc.addPage([W,Hh]);y=Hh-52;foot();if(withTitle){page.drawText(ell(d.title,W-2*mx,bold,15),{x:mx,y:y,size:15,font:bold,color:blue});y-=20;}tblHead();}
  page=doc.addPage([W,Hh]);y=Hh-52;foot();
  page.drawText(ell(d.title,W-2*mx,bold,15),{x:mx,y:y,size:15,font:bold,color:blue});y-=20;
  (d.meta||[]).forEach(function(m){page.drawText(ell(m,W-2*mx,reg,9.5),{x:mx,y:y,size:9.5,font:reg,color:dark});y-=13;});
  y-=8; tblHead();
  if(!d.rows.length){page.drawText('Keine Kontakte erfasst.',{x:mx,y:y,size:9.5,font:reg,color:grey});}
  d.rows.forEach(function(row){
    var lines=row.map(function(v,c){return wrap(v,d.colw[c]-6,reg,8.5,2);});
    var rowH=Math.max(14,lines.reduce(function(m,l){return Math.max(m,l.length)},1)*10+4);
    if(y<48+rowH)newPage(false);
    var x=mx;for(var c=0;c<row.length;c++){lines[c].forEach(function(ln,i){page.drawText(ln,{x:x,y:y-(i*10),size:8.5,font:reg,color:dark});});x+=d.colw[c];}
    y-=rowH;
  });
  return await doc.save();
}
var KM_XLSX_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function kmDlName(id,extra,fallback){try{if(typeof window.__fnTplName==='function'){var n=window.__fnTplName(id,extra||{});if(n)return n;}}catch(_e){}return fallback;}
window.__kmExport=async function(kind){
  const selectedCaseId=String(kmFilter||activeCaseId()||'');
  try{
    var st=await kmAllCasesStatus();
    if(kind==='casePdf'||kind==='caseXlsx'){
      var r=st.find(function(x){return String(x.caseId)===selectedCaseId;});
      if(!r)throw new Error('Der ausgewählte Fall ist nicht verfügbar. Bitte einen Fall auswählen.');
      var d=kmExportCaseData(r);
      var nmNoComma=String(r.label||'').replace(/,/g,' ').replace(/\s+/g,' ').trim(); // Exportnamen immer OHNE Komma
      if(kind==='casePdf')triggerDownload(await kmBuildPdf(d),kmDlName('kmContactsPdf',{NAME:nmNoComma},'Kontaktuebersicht '+nmNoComma+'.pdf'),'application/pdf');
      else triggerDownload(kmBuildXlsx('Kontakte',d),kmDlName('kmContactsXlsx',{NAME:nmNoComma},'Kontaktuebersicht '+nmNoComma+'.xlsx'),KM_XLSX_MIME);
    }else{
      var da=kmExportAllData(st);
      if(kind==='allPdf')triggerDownload(await kmBuildPdf(da),kmDlName('kmOverviewPdf',{},'Kontaktmonitor Gesamtuebersicht.pdf'),'application/pdf');
      else triggerDownload(kmBuildXlsx('Kontaktmonitor',da),kmDlName('kmOverviewXlsx',{},'Kontaktmonitor Gesamtuebersicht.xlsx'),KM_XLSX_MIME);
    }
    toast2('Export erstellt.');
  }catch(e){toast2('Export fehlgeschlagen: '+(e&&e.message||e));}
};
window.addEventListener('appLoginReady',function(){setTimeout(kmRefreshIndicator,1100);setTimeout(kmRefreshCache,2600);});
setTimeout(install,760);
setTimeout(kmRefreshIndicator,1400);
setTimeout(kmRefreshCache,3000);
setInterval(kmRefreshIndicator,4000);
setInterval(kmRefreshCache,45000);

let kmMobile=null;
async function kmMobileOpen(){const C=window.__mobileCompletion;if(!C?.active())return false;
 if(kmMobile?.state.guard&&!kmMobile.state.guard.released){kmMobile.state.pending=true;return true}
 if(!kmMobile)kmMobile=C.collection({id:'contact-monitor',title:'Kontaktmonitor',rowKind:'person',tabs:[{label:'Alle Fälle',key:'status',value:''},{label:'Überfällig',key:'status',value:'over'},{label:'Bald fällig',key:'status',value:'soon'}],subtitle:'Alle betreuten Fälle',unit:'Fällen',records:()=>kmStatusList.map(r=>({id:r.caseId,raw:r,title:r.label,meta:[{over:'Überfällig',soon:'Bald fällig',ok:'Im Turnus',unknown:'Noch offen'}[r.status.k],r.nextDue?deOf(isoOf(r.nextDue)):''].filter(Boolean).join(' · '),entries:[['Turnus',r.turnus+' Tage'],['Letzter Kontakt',r.lastD?deOf(isoOf(r.lastD)):'Noch keiner'],['Kontaktart',r.lastArt],['Nächste Fälligkeit',r.nextDue?deOf(isoOf(r.nextDue)):''],...(r.docs||[]).map(d=>[deOf(isoOf(d.date))+' · '+d.art,d.note||''])]})),filters:[{key:'status',label:'Kontaktbedarf',options:[['over','Überfällig'],['soon','In sieben Tagen'],['ok','Im Turnus'],['unknown','Noch offen']],match:(r,v)=>r.raw.status.k===v},{key:'turnus',label:'Turnus',options:TURNI.map(t=>[String(t[0]),t[1]]),match:(r,v)=>String(r.raw.turnus)===v},{key:'case',label:'Fall',options:()=>kmStatusList.map(r=>[r.caseId,r.label]),match:(r,v)=>String(r.id)===v}],
 detailEntries:r=>r.entries.slice(0,4),
 detailBody:(body,r)=>{const section=C.node('section','mobile-module-section km-mobile-history');section.append(C.node('h3','','Kontaktverlauf'));for(const d of r.raw.docs||[]){const entry=C.node('article','km-mobile-history-entry');entry.append(C.node('small','',deOf(isoOf(d.date))+' · '+d.art),C.node('p','',d.note||'Keine Notiz'));section.append(entry)}if(!(r.raw.docs||[]).length)section.append(C.node('p','','Noch keine Kontakte dokumentiert.'));body.append(section)},
 edit:r=>({title:'Kontaktturnus ändern',fields:[{key:'turnus',label:'Turnus',options:TURNI.map(t=>[String(t[0]),t[1]])}],values:r.raw,commit:async v=>{await window.__kmSetTurnus(r.id,v.turnus);kmStatusList=await kmAllCasesStatus()}}),actions:(r,api)=>[{label:'Kontakt eintragen',icon:'plus',onClick:()=>api.edit(r.id,{title:'Kontakt dokumentieren',fields:[{key:'date',label:'Datum',type:'date',required:true},{key:'art',label:'Kontaktart',combo:'km_art',required:true},{key:'note',label:'Notiz',type:'textarea',combo:'km_notiz'}],values:{date:isoOf(today0()),art:kmArten()[0]},commit:async v=>{await kmLogContact(r.id,r.title,v.date,v.art,v.note);kmStatusList=await kmAllCasesStatus()}})},{label:'Kontaktprofil',icon:'contacts',onClick:()=>window.openContactProfileV255(r.id,r.title)}],tools:()=>[{label:'Kontaktübersicht (PDF)',onClick:()=>window.__kmExport('casePdf')},{label:'Kontaktübersicht (Excel)',onClick:()=>window.__kmExport('caseXlsx')},{label:'Gesamtübersicht (PDF)',onClick:()=>window.__kmExport('allPdf')},{label:'Gesamtübersicht (Excel)',onClick:()=>window.__kmExport('allXlsx')},{label:'Aktualisieren',onClick:()=>kmMobileOpen()}]});
 kmMobile.render();const root=kmMobile.state.view.root;try{const rows=await kmAllCasesStatus();if(!root.isConnected)return true;kmStatusList=rows;kmCachedOverdue=rows.filter(r=>r.status.k==='over').length;kmReadFailed=false;kmMobile.render()}catch(e){if(root.isConnected){kmStatusList=[];kmCachedOverdue=null;kmReadFailed=true;kmMobile.render();kmMobile.state.view.content.prepend(C.node('p','mc-error','Kontaktdaten konnten nicht geladen werden.'))}}await kmRefreshIndicator();return true;
}
})();
