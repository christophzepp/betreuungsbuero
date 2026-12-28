
/* Qualifikationsmanager (Büroorganisation): je Person Qualifikation, Einstufung (nur Betreuer A/B/C),
   Fortbildungen, Sonderaufgaben, Zeugnis-/Nachweis-Uploads, Betreuungszahl. Speicher büroweit in
   office_json 'qualifikationen'. Personen = Mitarbeitende + Login-Nutzer, dedupliziert nach Name. */
(function(){
  'use strict';
  var QM={persons:[],store:{entries:{}},counts:{},sel:null,filter:'',onlyBetreuer:false,draft:null,dirty:false,loaded:false};
  var SONDER_PRESETS_STD=['Telefon','Banksachen','Post','Buchhaltung','Termine/Kalender','Fahrdienst','EDV/IT','Empfang','Aktenführung','Berichte'];
/* v179 (#223): Die Vorschlagsknoepfe kommen jetzt aus dem bueroweiten Katalog (Schluessel
   qm_sonder) statt fest aus dem Programm. Gleiche Knoepfe wie bisher, nur pflegbar. Ist der
   Katalog nicht geladen oder leer, greift unveraendert die eingebaute Liste darueber. */
function sonderPresets(){try{var g=(window.__finComboData||{})['qm_sonder'];if(Array.isArray(g)&&g.length){var a=[];g.forEach(function(x){(x&&x[1]||[]).forEach(function(v){if(v&&a.indexOf(v)<0)a.push(v);});});if(a.length)return a;}}catch(_e){}return SONDER_PRESETS_STD;}
Object.defineProperty(window,'__qmSonderPresets',{get:sonderPresets,configurable:true});
  var EINSTUFUNG=[['','— aus Qualifikation ableiten —'],['1','1 – ohne Hochschulabschluss'],['2','2 – Hochschulabschluss oder vergleichbare Ausbildung']];

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function qmId(){return 'q'+Math.random().toString(36).slice(2,9);}
  function online(){return window.__appMode==='online';}
  function norm(f,l){return (String(f||'').trim()+' '+String(l||'').trim()).toLowerCase().replace(/\s+/g,' ').trim();}
  function toast(m){try{(window.toast||function(){})(m);}catch(_e){}}
  function isBetreuerRole(r){return /betreuer/i.test(String(r||''));}
  function canSeeAll(){if(window.__adSnapshotId)return true;var u=window.__currentUser;return !!(u&&(u.isAdmin||u.canViewAllQualifications));}
  async function officeCompanyFooterName(){
    var fallback='';
    try{fallback=(window.OFFICE&&window.OFFICE.name)||'';}catch(_e){}
    var profile=null;
    try{if(window.__officeProfile&&typeof window.__officeProfile.fetchProfile==='function')profile=await window.__officeProfile.fetchProfile();}catch(_e){}
    try{profile=profile||(window.officeProfile)||(window.bueroLocal&&window.bueroLocal.officeProfile)||null;}catch(_e){}
    return String((profile&&profile.companyName)||fallback||'').trim();
  }

  /* ---- Store (office_json 'qualifikationen') ---- */
  async function storeLoad(){
    if(online()){
      try{var r=await fetch('/api/office-json/qualifikationen',{credentials:'same-origin'});
        if(r.ok){var d=await r.json();var data=(d&&d.data)||{};if(!data.entries)data.entries={};return data;}}catch(_e){}
      return {entries:{}};
    }
    var loc=(window.bueroLocal&&window.bueroLocal.qualifikationen)||{entries:{}};
    if(!loc.entries)loc.entries={};
    return loc;
  }
  async function storeSave(store){
    if(online()){
      const response=await fetch('/api/office-json/qualifikationen',{method:'PUT',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({data:store})});if(!response.ok)throw new Error('Qualifikationsdaten konnten nicht gespeichert werden.');
      document.dispatchEvent(new Event('betreuung:qualifications-changed'));
      return;
    }
    window.bueroLocal=window.bueroLocal||{};window.bueroLocal.qualifikationen=store;
    try{if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();}catch(_e){}
    document.dispatchEvent(new Event('betreuung:qualifications-changed'));
  }
  window.__qmStoreLoad=storeLoad; window.__qmStoreSave=storeSave;
  window.__qmGatherPersons=gatherPersons; window.__qmCaseCounts=caseCounts; window.__qmPersonKey=norm;
  /* Synchron lesbarer Personen-Cache: die Dateinamen-Bausteine (MITARBEITER/MITARBEITERMx/BETREUER)
     laufen im a[download]-Interceptor und koennen dort nicht auf gatherPersons() warten.
     Gleiches Muster wie __qmHours. */
  window.__qmPersons=window.__qmPersons||[];
  window.__qmRefreshPersons=async function(){try{window.__qmPersons=await gatherPersons();}catch(_e){}return window.__qmPersons;};
  /* Sicherungs-Audit 30.08.2026: EINE Aufloesung fuer alle menschenlesbaren Ausgaben.
     Fallfelder (rechtlicherBetreuer/vertretung) tragen seit Etappe 2 Personen-IDs - in
     Antragstexten, Vordruck-Kopffeldern und Dateinamen stand dadurch die rohe UUID.
     Regel: UUID -> Name aus dem Personen-Cache; unaufloesbar (kalter Cache, fremde
     Installation) -> LEER, damit die Aufrufer auf ihre lesbaren Rueckfaelle
     (Bueroprofil, Nutzername) fallen statt eine UUID zu drucken. Altwerte (Namen)
     laufen unveraendert durch. Bei kaltem Cache wird im Hintergrund nachgeladen. */
  window.__personAnzeigename=function(wert){
    var v=String(wert==null?'':wert).trim();
    if(!v)return '';
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))return v;
    try{
      var liste=window.__qmPersons||[];
      if(!liste.length){try{window.__qmRefreshPersons();}catch(_e){}}
      for(var i=0;i<liste.length;i++){if(String(liste[i].key||'')===v)return liste[i].name||'';}
    }catch(_e){}
    return '';
  };
  window.__qmHours=window.__qmHours||{};
  function qmHoursMap(s){var m={},e=(s&&s.entries)||{};Object.keys(e).forEach(function(k){m[k]=(e[k]&&e[k].stundenumfang)||'';});return m;}
  /* Etappe 2: Die Aufrufer geben weiter NAMEN (Buerostammdaten-Spalte, Personen-/Nutzerformular),
     die Ablage haengt aber am Personen-Schluessel (online = Personen-ID). Aufgeloest wird ueber
     den Personen-Cache; solange der noch nicht geladen ist (oder lokal, ohne Register), bleibt
     der Namensschluessel selbst der Schluessel - exakt der Altbestand des Lokalmodus. */
  function qmSchluesselFuer(first,last){
    var k=norm(first,last); if(!k)return '';
    try{
      /* Bei Namensgleichheit (z. B. aktive Nachfolgerin + deaktivierte Vorgaengerin) gewinnt
         die aktive INTERNE Person - sonst landeten Stunden/Qualifikationen am Alt-Datensatz. */
      var alle=(window.__qmPersons||[]).filter(function(x){return norm(x.firstName,x.lastName)===k;});
      var p=alle.find(function(x){return x.aktiv!==false&&x.art!=='extern';})||alle[0];
      if(p&&p.key)return p.key;
    }catch(_e){}
    return k;
  }
  window.__qmGetStundenumfang=function(first,last){var k=qmSchluesselFuer(first,last);return (window.__qmHours&&window.__qmHours[k])||'';};
  window.__qmSetStundenumfang=async function(first,last,val){
    var k=qmSchluesselFuer(first,last);if(!k)return;
    /* Kaltcache-Falle (Bugjagd 30.08.2026): blieb der Schluessel unaufgeloest (= noch der
       Namensschluessel), obwohl wir online sind, war nur der Personen-Cache leer oder veraltet
       (z. B. direkt nach dem Anlegen einer neuen Person). Dann EINMAL frisch laden und erneut
       aufloesen - sonst landet der Wert unter dem Namensschluessel und ist unter der
       Personen-ID nie wieder auffindbar (Datenspaltung). */
    if(k===norm(first,last)){
      /* Auch im Aussendienst (bueroLocal.persons reist mit) - gatherPersons waehlt selbst
         den richtigen Pfad; im alten Namens-Lokalmodus bleibt der Namensschluessel. */
      try{await gatherPersons();}catch(_e){}
      k=qmSchluesselFuer(first,last)||k;
    }
    var s=await storeLoad();if(!s.entries)s.entries={};
    var e=s.entries[k]||{qualification:'',einstufung:'',einstufungNote:'',qualiFiles:[],fortbildungen:[],sonderaufgaben:[],stundenumfang:'',notes:''};
    e.stundenumfang=String(val==null?'':val).trim();s.entries[k]=e;await storeSave(s);window.__qmHours=qmHoursMap(s);};
  window.__qmRefreshHours=async function(){
    try{window.__qmHours=qmHoursMap(await storeLoad());}catch(_e){}
    /* Die synchronen Leser (__qmGetStundenumfang in Personen-/Nutzerformular und
       Buerostammdaten-Spalte) brauchen den Personen-Cache zur Namens-zu-ID-Aufloesung.
       Beide Renderer awaiten diese Funktion - hier ist der eine Ort, ihn zu waermen
       (Bugjagd 30.08.2026: kalt zeigte die Std./Woche-Spalte leer). */
    try{if(!(window.__qmPersons||[]).length)await gatherPersons();}catch(_e){}
  };

  /* ---- Personen zusammenführen (Mitarbeitende + Login-Nutzer, dedup nach Name) ---- */
  /* Personenregister (Etappe 2, 29.08.2026): EINE Quelle fuer jede Personenliste - /api/persons.
     `key` ist jetzt die PERSONEN-ID (frueher der Namensschluessel); alle gespeicherten Verweise
     (Fallfelder, Vertretungsplan, Qualifikationen-Schluessel) wurden serverseitig mitmigriert.
     Zurueckgegeben werden ALLE Personen - auch deaktivierte und externe: Anzeige-Karten
     (Controlling, nameVon) brauchen die Historie. Die AUSWAHLEN filtern selbst (aktiv, art).
     RUECKFALL fuer den Lokal-/Aussendienstbetrieb (kein Server): erst die mitgereiste
     bueroLocal.persons-Liste (traegt dieselben IDs), sonst der alte Namensschluessel-Weg -
     lokal gibt es kein Register, dort bleiben die Schluessel Namen. */
  async function gatherPersons(){
    function ausRegister(liste){
      var list=(liste||[]).map(function(p){return {
        key:p.id,firstName:p.firstName||'',lastName:p.lastName||'',
        name:(String(p.firstName||'')+' '+String(p.lastName||'')).trim()||p.kennung||'(ohne Name)',
        role:p.funktion||'',maKennung:p.kennung||'',
        art:p.art==='extern'?'extern':'intern',userId:p.userId||null,aktiv:p.aktiv!==false,
        /* Nutzerentscheidung 30.08.2026: das ausdrueckliche Haekchen entscheidet. Nur wo es
           (noch) fehlt - alte Aussendienst-Dateien, Lokalmodus - greift die alte Textregel. */
        isBetreuer:(p.istBetreuer!=null?!!p.istBetreuer:isBetreuerRole(p.funktion)),
        sources:[p.userId?'Nutzer':'Mitarbeiter'],weeklyHours:''};});
      list.sort(function(a,b){return a.name.localeCompare(b.name,'de',{sensitivity:'base'});});
      window.__qmPersons=list;
      return list;
    }
    if(window.__appMode==='online'){
      try{ var r=await fetch('/api/persons',{credentials:'same-origin'});
        if(r.ok){var d=await r.json();return ausRegister(d.persons||[]);} }catch(_e){}
    }
    try{ if(window.bueroLocal&&Array.isArray(window.bueroLocal.persons)&&window.bueroLocal.persons.length){
      var reg=ausRegister(window.bueroLocal.persons);
      /* Im Aussendienst LOKAL angelegte Mitarbeitende stehen nur in officeEmployees, nicht im
         mitgereisten Register - ohne diesen Merge waeren sie in QM/Auswahlen/Controlling
         unsichtbar (Bugjagd 30.08.2026). Namensschluessel, wie im alten Lokalmodus. */
      var regNamen={};reg.forEach(function(p){var nk=norm(p.firstName,p.lastName);if(nk)regNamen[nk]=1;});
      (Array.isArray(window.bueroLocal.officeEmployees)?window.bueroLocal.officeEmployees:[]).forEach(function(e){
        var nk=norm(e.firstName,e.lastName);
        if(!nk||regNamen[nk])return;
        regNamen[nk]=1;
        reg.push({key:nk,firstName:e.firstName||'',lastName:e.lastName||'',
          name:((String(e.firstName||'')+' '+String(e.lastName||'')).trim())||e.maKennung||'(ohne Name)',
          role:e.role||'',maKennung:e.maKennung||'',art:'intern',userId:null,aktiv:true,
          isBetreuer:(e.istBetreuer!=null?!!e.istBetreuer:isBetreuerRole(e.role)),sources:['Mitarbeiter'],weeklyHours:e.weeklyHours||''});
      });
      reg.sort(function(a,b){return a.name.localeCompare(b.name,'de',{sensitivity:'base'});});
      window.__qmPersons=reg;
      return reg;
    } }catch(_e){}
    var map={};
    function add(firstName,lastName,role,maKennung,src){
      var key=norm(firstName,lastName); if(!key)return;
      if(!map[key])map[key]={key:key,firstName:firstName||'',lastName:lastName||'',role:role||'',maKennung:maKennung||'',sources:[],weeklyHours:'',art:'intern',aktiv:true,userId:null};
      var p=map[key];
      if(!p.firstName&&firstName)p.firstName=firstName;
      if(!p.lastName&&lastName)p.lastName=lastName;
      if(!p.role&&role)p.role=role;
      if(!p.maKennung&&maKennung)p.maKennung=maKennung;
      if(src){ if(src.weeklyHours!=null&&src.weeklyHours!=='')p.weeklyHours=src.weeklyHours; p.sources.push(src.type); }
    }
    try{ var emps=(window.__officeProfile&&await window.__officeProfile.fetchEmployees())||[];
      emps.forEach(function(e){add(e.firstName,e.lastName,e.role,e.maKennung,{type:'Mitarbeiter',weeklyHours:e.weeklyHours});}); }catch(_e){}
    try{ var cu=window.__currentUser; if(cu)add(cu.firstName,cu.lastName,cu.jobTitle||cu.role,cu.maKennung,{type:'ich'}); }catch(_e){}
    var list=Object.keys(map).map(function(k){var p=map[k];
      p.name=((p.firstName+' '+p.lastName).trim())||p.maKennung||'(ohne Name)';
      p.isBetreuer=isBetreuerRole(p.role);
      p.sources=p.sources.filter(function(v,i,a){return a.indexOf(v)===i;});
      return p;});
    list.sort(function(a,b){return a.name.localeCompare(b.name,'de',{sensitivity:'base'});});
    window.__qmPersons=list;
    return list;
  }

  async function caseCounts(){
    var counts={};
    try{ var cases=(window.__dashAllCases&&await window.__dashAllCases())||[];
      cases.forEach(function(c){var b=c&&c.caseData&&c.caseData.rechtlicherBetreuer;if(b){counts[b]=(counts[b]||0)+1;}}); }catch(_e){}
    return counts;
  }

  function entryFor(key){var e=QM.store.entries[key];return e?JSON.parse(JSON.stringify(e)):{qualification:'',einstufung:'',einstufungNote:'',qualiFiles:[],fortbildungen:[],sonderaufgaben:[],stundenumfang:'',notes:''};}

  /* ---- Datei einlesen (Bilder verkleinern, sonst base64) ---- */
  function readFile(file){
    return new Promise(function(resolve){
      if(!file){resolve(null);return;}
      var isImg=/^image\//i.test(file.type||'');
      var fr=new FileReader();
      fr.onload=function(){
        var dataUrl=fr.result;
        if(isImg){
          var img=new Image();
          img.onload=function(){
            try{var maxW=1400,maxH=1900,w=img.naturalWidth,h=img.naturalHeight,sc=Math.min(1,maxW/w,maxH/h);
              w=Math.max(1,Math.round(w*sc));h=Math.max(1,Math.round(h*sc));
              var cv=document.createElement('canvas');cv.width=w;cv.height=h;var cx=cv.getContext('2d');
              cx.fillStyle='#fff';cx.fillRect(0,0,w,h);cx.drawImage(img,0,0,w,h);
              dataUrl=cv.toDataURL('image/jpeg',0.82);
            }catch(_e){}
            resolve({id:qmId(),name:file.name,type:'image/jpeg',dataUrl:dataUrl});
          };
          img.onerror=function(){resolve({id:qmId(),name:file.name,type:file.type||'',dataUrl:dataUrl});};
          img.src=dataUrl;
        } else { resolve({id:qmId(),name:file.name,type:file.type||'application/octet-stream',dataUrl:dataUrl}); }
      };
      fr.onerror=function(){resolve(null);};
      fr.readAsDataURL(file);
    });
  }
  function dlFile(f){try{var a=document.createElement('a');a.href=f.dataUrl;a.download=f.name||'datei';document.body.appendChild(a);a.click();a.remove();}catch(_e){}}
  window.__qmDlFile=function(fid,which,idx){try{var arr=which==='q'?QM.draft.qualiFiles:QM.draft.fortbildungen[idx].files;var f=(arr||[]).find(function(x){return x.id===fid;});if(f)dlFile(f);}catch(_e){}};

  /* ---- Render ---- */
  function visiblePersons(){
    var all=QM.persons;
    if(!canSeeAll()){ var mk=norm((window.__currentUser||{}).firstName,(window.__currentUser||{}).lastName);
      /* key ist seit Etappe 2 die Personen-ID - die eigene Person haengt am Namen. */
      all=all.filter(function(p){return norm(p.firstName,p.lastName)===mk;}); }
    var f=QM.filter.trim().toLowerCase();
    return all.filter(function(p){
      if(QM.onlyBetreuer&&!p.isBetreuer)return false;
      if(f&&(p.name+' '+p.role+' '+p.maKennung).toLowerCase().indexOf(f)<0)return false;
      return true;
    });
  }
  function listHTML(){
    var ps=visiblePersons();
    var canAddEmp=!!(window.__currentUser&&(window.__currentUser.isAdmin||window.__currentUser.canManageOfficeProfile));
    var rows=ps.map(function(p){
      var b=[]; if(p.isBetreuer)b.push('<span class="qm-badge betreuer">Betreuer</span>');
      if(p.isBetreuer)b.push('<span class="qm-badge count">'+(QM.counts[p.key]||0)+' Betr.</span>');
      (p.sources||[]).forEach(function(sname){if(sname!=='ich')b.push('<span class="qm-badge src">'+esc(sname)+'</span>');});
      var has=QM.store.entries[p.key]?' ●':'';
      return '<div class="qm-person'+(p.key===QM.sel?' sel':'')+'" data-qmkey="'+esc(p.key)+'">'
        +'<div class="nm">'+esc(p.name)+'<span style="color:#237a3b">'+has+'</span></div>'
        +(p.role?'<div class="rl">'+esc(p.role)+(p.maKennung?' · '+esc(p.maKennung):'')+'</div>':'')
        +(b.length?'<div class="qm-badges">'+b.join('')+'</div>':'')+'</div>';
    }).join('')||'<div class="qm-empty" style="padding:20px">Keine Personen gefunden.</div>';
    return '<div class="qm-list-head">'
      +'<input class="qm-search" id="qmSearch" placeholder="Person suchen …" value="'+esc(QM.filter)+'">'
      +'<div class="qm-filterrow"><label><input type="checkbox" id="qmOnlyB"'+(QM.onlyBetreuer?' checked':'')+'> nur Betreuer</label>'
      +'<span style="margin-left:auto">'+ps.length+' Pers.</span></div>'
      +(canAddEmp?'<div style="display:flex;gap:6px"><button class="qm-btn" style="flex:1;justify-content:center;font-size:11.5px;padding:5px 8px" onclick="window.__qm.newEmployee()" title="Neue/n Mitarbeiter/in ohne Login anlegen – spiegelt in Bürostammdaten und Admin-Panel.">＋ Mitarbeiter/in</button></div>':'')
      +'<div style="display:flex;gap:6px">'
      +'<button class="qm-btn" style="flex:1;justify-content:center;font-size:11.5px;padding:5px 8px" onclick="window.__qm.exportPdfTable()" title="Alle Qualifikationen als PDF-Tabelle (Querformat)">Tabelle als PDF</button>'
      +'<button class="qm-btn" style="flex:1;justify-content:center;font-size:11.5px;padding:5px 8px" onclick="window.__qm.exportXlsx()" title="Alle Qualifikationen als Excel-Datei (.xlsx). Das Blatt „Qualifikationen" steckt zusätzlich in der Büroorganisations-Excel.">Tabelle als Excel</button>'
      +'</div>'
      +'</div>'
      +'<div class="qm-persons" id="qmPersons">'+rows+'</div>';
  }
  function nextMaSuggestion(){var nums=(QM.persons||[]).map(function(p){var m=/^MA\s*(\d+)$/i.exec(String(p.maKennung||'').trim());return m?Number(m[1]):0;});return 'MA '+((nums.length?Math.max.apply(null,nums.concat(0)):0)+1);}
  function newEmpFormHTML(){
    return '<div class="qm-sec"><h4>Neue/n Mitarbeiter/in anlegen (ohne Login-Zugang)</h4>'
      +'<div style="font-size:11.5px;color:var(--muted);margin-bottom:12px">Wird in den Bürostammdaten geführt und erscheint auch im Admin-Panel unter „Nutzer &amp; Rechte" (dort optional „Zugang anlegen"). Für rechtliche Betreuer die Funktion „Berufsbetreuer/in" wählen.</div>'
      +'<div class="qm-grid2">'
      +'<div class="qm-field"><label>Vorname</label><input id="qmNeFirst"></div>'
      +'<div class="qm-field"><label>Nachname</label><input id="qmNeLast"></div>'
      +'<div class="qm-field"><label>Funktion / Rolle</label><input id="qmNeRole" data-combo="office_jobTitle" autocomplete="off" placeholder="z. B. Berufsbetreuer/in"></div>'
      +'<div class="qm-field"><label>Kennung (MA …)</label><input id="qmNeKennung" placeholder="'+esc(nextMaSuggestion())+'"></div>'
      +'<div class="qm-field"><label>E-Mail (optional)</label><input id="qmNeEmail"></div>'
      +'<div class="qm-field"><label>Stundenumfang (Std./Woche)</label><input id="qmNeHours" type="number" min="0" step="0.5"></div>'
      +'</div>'
      +'<div style="display:flex;gap:8px;margin-top:14px"><button class="qm-btn pri" onclick="window.__qm.saveNewEmployee()">Anlegen</button><button class="qm-btn" onclick="window.__qm.cancelNewEmployee()">Abbrechen</button></div>'
      +'</div>';
  }
  function detailHTML(){
    if(QM.sel==='__newemp')return newEmpFormHTML();
    if(!QM.sel){return '<div class="qm-empty qm-mobile-selection-hint-v174">Bitte links eine Person auswählen, um Qualifikation, Einstufung, Fortbildungen, Sonderaufgaben und Nachweise zu erfassen.</div>';}
    var p=QM.persons.find(function(x){return x.key===QM.sel;})||{name:QM.sel};
    var d=QM.draft;
    var h='<div class="qm-dhead"><div><div class="qm-dname">'+esc(p.name)+'</div>'
      +'<div class="qm-dsub">'+esc(p.role||'—')+(p.maKennung?' · '+esc(p.maKennung):'')+(p.isBetreuer?' · rechtlicher Betreuer':'')+'</div></div>'
      +(p.isBetreuer?'<div class="qm-metric"><div class="n">'+(QM.counts[p.key]||0)+'</div><div class="l">Betreuungen</div></div>':'')
      +'</div>';
    // Qualifikation + Einstufung
    h+='<div class="qm-sec"><h4>Qualifikation &amp; Einstufung</h4>';
    h+='<div class="qm-field"><label>Qualifikation / Berufsabschluss</label><textarea id="qmQual" rows="1" data-combo="qm_qual" autocomplete="off" placeholder="z. B. Sozialpädagogin (B.A.), Rechtsfachwirtin …">'+esc(d.qualification)+'</textarea></div>';
    if(p.isBetreuer){
      h+='<div class="qm-grid2">'
        +'<div class="qm-field"><label>Vergütungsstufe (VBVG)</label><select id="qmEinstufung">'
        +EINSTUFUNG.map(function(o){return '<option value="'+o[0]+'"'+(window.__remunerationPrefillRules.explicitStage(d.einstufung)===o[0]?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')
        +'</select></div>'
        +'<div class="qm-field"><label>Notiz zur Einstufung</label><input id="qmEinstufungNote" value="'+esc(d.einstufungNote)+'"></div>'
        +'</div>';
    }
    h+='<div class="qm-field"><label>Stundenumfang der Stelle (Std./Woche)</label><input id="qmStunden" type="number" min="0" step="0.5" value="'+esc(d.stundenumfang)+'" placeholder="'+esc(p.weeklyHours||'')+'">'+(p.weeklyHours&&!d.stundenumfang?'<div style="font-size:10.5px;color:#8a97a4;margin-top:3px">aus Stammdaten: '+esc(p.weeklyHours)+' Std.</div>':'')+'</div>';
    h+='</div>';
    // Zeugnisse / Nachweise
    h+='<div class="qm-sec"><h4>Zeugnisse &amp; Qualifikationsnachweise</h4>';
    h+='<div class="qm-files">'+((d.qualiFiles||[]).map(function(f){return '<span class="qm-file"><a href="#" onclick="event.preventDefault();window.__qmDlFile(\''+f.id+'\',\'q\')">'+esc(f.name)+'</a><button title="Entfernen" onclick="window.__qm.rmQualiFile(\''+f.id+'\')">×</button></span>';}).join('')||'<span style="font-size:11.5px;color:#8a97a4">Noch keine Nachweise hochgeladen.</span>')+'</div>';
    h+='<label class="qm-btn" style="margin-top:8px"><input type="file" multiple accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg,.tif,.tiff,.doc,.docx" style="display:none" onchange="window.__qm.upQuali(this)">＋ Nachweis hochladen</label>';
    h+='</div>';
    // Fortbildungen
    h+='<div class="qm-sec"><h4>Fortbildungen</h4>';
    h+=(d.fortbildungen||[]).map(function(fb,i){
      return '<div class="qm-item"><div class="qm-item-head"><div><div class="qm-item-title">'+esc(fb.title||'(ohne Titel)')+'</div>'
        +'<div class="qm-item-meta">'+[fb.date,fb.institution,(fb.hours?fb.hours+' Std.':'')].filter(Boolean).map(esc).join(' · ')+'</div></div>'
        +'<button class="qm-x" title="Löschen" onclick="window.__qm.rmFortbildung('+i+')">×</button></div>'
        +(fb.note?'<div class="qm-item-note">'+esc(fb.note)+'</div>':'')
        +'<div class="qm-files">'+(fb.files||[]).map(function(f){return '<span class="qm-file"><a href="#" onclick="event.preventDefault();window.__qmDlFile(\''+f.id+'\',\'f\','+i+')">'+esc(f.name)+'</a><button onclick="window.__qm.rmFortbFile('+i+',\''+f.id+'\')">×</button></span>';}).join('')
        +'<label class="qm-file" style="cursor:pointer;background:#fff"><input type="file" multiple accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg,.doc,.docx" style="display:none" onchange="window.__qm.upFortb('+i+',this)">＋ Unterlage</label></div>'
        +'</div>';
    }).join('');
    h+='<div class="qm-add">'
      +'<div class="qm-field" style="margin:0"><label>Titel</label><input id="qmFbTitle" data-combo="qm_fbTitle" autocomplete="off" placeholder="Titel der Fortbildung"></div>'
      +'<div class="qm-field" style="margin:0"><label>Datum</label><input id="qmFbDate" type="date"></div>'
      +'<div class="qm-field" style="margin:0"><label>Anbieter</label><input id="qmFbInst" placeholder="Anbieter"></div>'
      +'<div class="qm-field full" style="margin:0"><label>Notiz / Inhalt (optional)</label><input id="qmFbNote" placeholder="Notiz"></div>'
      +'<div class="full"><button class="qm-btn" onclick="window.__qm.addFortbildung()">＋ Fortbildung hinzufügen</button></div>'
      +'</div>';
    h+='</div>';
    // Sonderaufgaben
    h+='<div class="qm-sec"><h4>Sonderaufgaben</h4>';
    h+='<div class="qm-chips" style="margin-bottom:8px">'+((d.sonderaufgaben||[]).map(function(t,i){return '<span class="qm-chip">'+esc(t)+'<button onclick="window.__qm.rmSonder('+i+')">×</button></span>';}).join('')||'<span style="font-size:11.5px;color:#8a97a4">Keine Sonderaufgaben erfasst.</span>');
    h+='</div><div class="qm-chips">'+sonderPresets().map(function(t,i){return '<button class="qm-preset" onclick="window.__qm.addSonderPreset('+i+')">＋ '+esc(t)+'</button>';}).join('')+'</div>';
    h+='<div style="display:flex;gap:7px;margin-top:8px"><input id="qmSonderFree" class="qm-search" style="flex:1" data-combo="qm_sonder" autocomplete="off" placeholder="Eigene Aufgabe …" onkeydown="if(event.key===\'Enter\'){event.preventDefault();window.__qm.addSonderFree()}"><button class="qm-btn" onclick="window.__qm.addSonderFree()">Hinzufügen</button></div>';
    h+='</div>';
    // Notizen
    h+='<div class="qm-sec"><h4>Notizen</h4><div class="qm-field" style="margin:0"><textarea id="qmNotes" rows="1" placeholder="Sonstige Anmerkungen …">'+esc(d.notes)+'</textarea></div></div>';
    // Save bar
    h+='<div class="qm-savebar"><button class="qm-btn pri" onclick="window.__qm.save()">Speichern</button>'
      +'<button class="qm-btn" onclick="window.__qm.exportPdf()" title="Qualifikationsprofil dieser Person als PDF">PDF-Profil</button>'
      +(QM.dirty?'<span class="qm-dirty">Ungespeicherte Änderungen</span>':'')+'<span class="sp"></span></div>';
    return h;
  }
  function render(){if(qmMobileRender())return;
    var body=document.getElementById('modalBody'); if(!body)return;
    // Panes bewusst GETRENNT befüllen: so kann unausgeglichenes Teil-HTML die beiden Spalten nie
    // mehr ineinander schachteln (Altfehler: fehlendes </div> zog die Detailspalte in die Liste).
    body.innerHTML='<div class="qm-wrap"><div class="qm-list"></div><div class="qm-detail" id="qmDetail"></div></div>';
    var _lw=body.querySelector('.qm-wrap > .qm-list'); if(_lw)_lw.innerHTML=listHTML();
    var _dw=document.getElementById('qmDetail'); if(_dw)_dw.innerHTML=detailHTML();
    qmBindGrow(body);
    var se=document.getElementById('qmSearch'); if(se)se.addEventListener('input',function(){QM.filter=this.value;renderList();});
    var ob=document.getElementById('qmOnlyB'); if(ob)ob.addEventListener('change',function(){QM.onlyBetreuer=this.checked;renderList();});
    var pl=document.getElementById('qmPersons'); if(pl)pl.addEventListener('click',function(e){var row=e.target.closest('[data-qmkey]');if(row)QMselect(row.getAttribute('data-qmkey'));});
  }
  function renderList(){var l=document.querySelector('.qm-wrap .qm-list'); if(l){l.innerHTML=listHTML();
    var se=document.getElementById('qmSearch');if(se){se.addEventListener('input',function(){QM.filter=this.value;renderList();});se.focus();se.setSelectionRange(se.value.length,se.value.length);}
    var ob=document.getElementById('qmOnlyB');if(ob)ob.addEventListener('change',function(){QM.onlyBetreuer=this.checked;renderList();});
    var pl=document.getElementById('qmPersons');if(pl)pl.addEventListener('click',function(e){var row=e.target.closest('[data-qmkey]');if(row)QMselect(row.getAttribute('data-qmkey'));});}}
  function renderDetail(){var det=document.getElementById('qmDetail')||(qmMobileGuard?qmMobileFormRoot?.querySelector('#qmDetail'):null);if(det){
      const mobile=window.__mobileCompletion?.active(),aux={};if(mobile){capture(det);for(const id of ['qmFbTitle','qmFbDate','qmFbInst','qmFbNote','qmSonderFree']){const el=det.querySelector('#'+id);if(el)aux[id]=el.value}}
      det.innerHTML=detailHTML();for(const id in aux){const el=det.querySelector('#'+id);if(el)el.value=aux[id]}qmBindGrow(det);qmMobileAfterDetail();}}
  /* Textfelder: klein starten, mit dem Inhalt mitwachsen (Deckel 320px) – eine manuelle
     Größenänderung per Maus (resize:vertical) hat Vorrang und schaltet das Mitwachsen ab. */
  function qmGrow(el){
    if(!el||el.__qmManual)return;
    el.style.height='auto';
    el.style.height=Math.min(Math.max(el.scrollHeight+2,34),320)+'px';
    el.__qmAuto=el.offsetHeight;
  }
  function qmBindGrow(root){
    try{(root||document).querySelectorAll('.qm-field textarea').forEach(function(t){
      if(t.__qmBound)return; t.__qmBound=1;
      qmGrow(t);
      t.addEventListener('input',function(){qmGrow(t);});
      t.addEventListener('mouseup',function(){ if(Math.abs(t.offsetHeight-(t.__qmAuto||0))>4)t.__qmManual=1; });
    });}catch(_e){}
  }

  function capture(root){
    if(!QM.draft)return;
    function v(id){var e=root?root.querySelector('#'+id):document.getElementById(id);return e?e.value:undefined;}
    var x;
    if((x=v('qmQual'))!==undefined)QM.draft.qualification=x;
    if((x=v('qmEinstufung'))!==undefined)QM.draft.einstufung=x;
    if((x=v('qmEinstufungNote'))!==undefined)QM.draft.einstufungNote=x;
    if((x=v('qmStunden'))!==undefined)QM.draft.stundenumfang=x;
    if((x=v('qmNotes'))!==undefined)QM.draft.notes=x;
  }
  function markDirty(){QM.dirty=true;}
  function QMselect(key){
    if(QM.dirty){ if(!window.confirm('Ungespeicherte Änderungen verwerfen?'))return; }
    QM.sel=key; QM.draft=entryFor(key); QM.dirty=false;
    render();
  }

  window.__qm={
    upQuali:async function(input){capture();var files=[].slice.call(input.files||[]);for(var i=0;i<files.length;i++){var f=await readFile(files[i]);if(f)QM.draft.qualiFiles.push(f);}markDirty();renderDetail();},
    rmQualiFile:function(id){capture();QM.draft.qualiFiles=(QM.draft.qualiFiles||[]).filter(function(f){return f.id!==id;});markDirty();renderDetail();},
    addFortbildung:function(){capture();function v(id){var e=document.getElementById(id);return e?e.value.trim():'';}
      var t=v('qmFbTitle');if(!t){toast('Bitte einen Titel für die Fortbildung angeben.');return;}
      QM.draft.fortbildungen=QM.draft.fortbildungen||[];QM.draft.fortbildungen.unshift({id:qmId(),title:t,date:v('qmFbDate'),institution:v('qmFbInst'),hours:'',note:v('qmFbNote'),files:[]});
      if(window.__mobileCompletion?.active())for(const id of ['qmFbTitle','qmFbDate','qmFbInst','qmFbNote']){const el=document.getElementById(id);if(el)el.value=''}
      markDirty();renderDetail();},
    rmFortbildung:function(i){capture();QM.draft.fortbildungen.splice(i,1);markDirty();renderDetail();},
    upFortb:async function(i,input){capture();var files=[].slice.call(input.files||[]);var fb=QM.draft.fortbildungen[i];if(!fb)return;fb.files=fb.files||[];for(var k=0;k<files.length;k++){var f=await readFile(files[k]);if(f)fb.files.push(f);}markDirty();renderDetail();},
    rmFortbFile:function(i,id){capture();var fb=QM.draft.fortbildungen[i];if(!fb)return;fb.files=(fb.files||[]).filter(function(f){return f.id!==id;});markDirty();renderDetail();},
    addSonder:function(t){capture();QM.draft.sonderaufgaben=QM.draft.sonderaufgaben||[];if(QM.draft.sonderaufgaben.indexOf(t)<0){QM.draft.sonderaufgaben.push(t);markDirty();renderDetail();}},
    addSonderPreset:function(i){var t=sonderPresets()[i];if(t)this.addSonder(t);},
    addSonderFree:function(){capture();var e=document.getElementById('qmSonderFree');var t=e?e.value.trim():'';if(!t)return;QM.draft.sonderaufgaben=QM.draft.sonderaufgaben||[];if(QM.draft.sonderaufgaben.indexOf(t)<0)QM.draft.sonderaufgaben.push(t);if(window.__mobileCompletion?.active()&&e)e.value='';markDirty();renderDetail();},
    rmSonder:function(i){capture();QM.draft.sonderaufgaben.splice(i,1);markDirty();renderDetail();},
    save:async function(){if(window.__mobileCompletion?.active())return qmMobileSave();
      if(!QM.sel)return; capture();
      QM.store.entries[QM.sel]=JSON.parse(JSON.stringify(QM.draft));
      await storeSave(QM.store);
      QM.dirty=false; toast('Qualifikationsdaten gespeichert.'); render();
    },
    exportPdf:async function(){
      if(!QM.sel)return; capture();
      var p=QM.persons.find(function(x){return x.key===QM.sel;})||{name:QM.sel}; var d=QM.draft;
      if(typeof PDFLib==='undefined'){toast('PDF-Bibliothek nicht geladen.');return;}
      try{
        var pdf=await PDFLib.PDFDocument.create();
        var reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica), bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
        var blue=PDFLib.rgb(.12,.31,.47), muted=PDFLib.rgb(.38,.44,.48), white=PDFLib.rgb(1,1,1), ink=PDFLib.rgb(.1,.12,.15);
        var A4=[595.28,841.89], page, y;
        var footerCompany=await officeCompanyFooterName();
        function sane(s){return String(s==null?'':s).replace(/[‐-―]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/€/g,'EUR').replace(/[^\x00-\xFF]/g,'');}
        function qFoot(){var company=footerCompany;if(company){page.drawLine({start:{x:45,y:34},end:{x:550,y:34},thickness:.45,color:PDFLib.rgb(.82,.87,.9)});page.drawText(sane(company),{x:45,y:22,size:7.5,font:reg,color:muted});}}
        function wrap(text,font,size,maxW){var words=sane(text).split(/\s+/),cur='',out=[];words.forEach(function(w){var t=cur?cur+' '+w:w;if(font.widthOfTextAtSize(t,size)>maxW&&cur){out.push(cur);cur=w;}else cur=t;});if(cur)out.push(cur);return out.length?out:[''];}
        function newPage(){page=pdf.addPage(A4);y=798;qFoot();page.drawText('Qualifikationsprofil',{x:45,y:y,size:17,font:bold,color:blue});y-=21;page.drawText(sane(p.name)+(p.role?'  -  '+sane(p.role):''),{x:45,y:y,size:10,font:reg,color:muted});y-=10;page.drawLine({start:{x:45,y:y},end:{x:550,y:y},thickness:.6,color:PDFLib.rgb(.8,.85,.9)});y-=18;}
        function secBar(t){if(y<120)newPage();page.drawRectangle({x:42,y:y-5,width:511,height:20,color:blue});page.drawText(sane(t),{x:49,y:y+0,size:10,font:bold,color:white});y-=28;}
        function kv(label,val){if(val==null||val==='')val='—';if(y<80)newPage();if(label){page.drawText(sane(label),{x:49,y:y,size:8.5,font:bold,color:muted});y-=12;}var lines=wrap(val,reg,10,478);lines.forEach(function(ln){if(y<70)newPage();page.drawText(ln,{x:label?55:49,y:y,size:10,font:reg,color:ink});y-=13;});y-=6;}
        newPage();
        secBar('Person');
        kv('Name',p.name); kv('Funktion / Rolle',p.role||'—'); if(p.maKennung)kv('Kennung',p.maKennung);
        kv('Rechtlicher Betreuer',p.isBetreuer?'Ja':'Nein');
        if(p.isBetreuer)kv('Aktuell betreute Personen',String(QM.counts[p.key]||0));
        kv('Stundenumfang der Stelle',d.stundenumfang?(d.stundenumfang+' Std./Woche'):'—');
        secBar('Qualifikation & Einstufung');
        kv('Qualifikation / Berufsabschluss',d.qualification||'—');
        if(p.isBetreuer){var ein=(EINSTUFUNG.filter(function(o){return o[0]===window.__remunerationPrefillRules.explicitStage(d.einstufung);})[0]||['',''])[1];kv('Verguetungsstufe (VBVG)',ein||'—');if(d.einstufungNote)kv('Notiz zur Einstufung',d.einstufungNote);}
        secBar('Fortbildungen ('+((d.fortbildungen||[]).length)+')');
        if((d.fortbildungen||[]).length){d.fortbildungen.forEach(function(fb){kv(fb.title||'(ohne Titel)',[fb.date,fb.institution,(fb.hours?fb.hours+' Std.':''),fb.note].filter(Boolean).join('  -  ')||'—');});}else{kv('','Keine Fortbildungen erfasst.');}
        secBar('Sonderaufgaben');
        kv('',(d.sonderaufgaben||[]).length?d.sonderaufgaben.join(', '):'Keine erfasst.');
        secBar('Nachweise & Notizen');
        kv('Hochgeladene Nachweise',String((d.qualiFiles||[]).length)+' Datei(en)');
        var fbFiles=(d.fortbildungen||[]).reduce(function(n,fb){return n+((fb.files||[]).length);},0);
        kv('Fortbildungsunterlagen',String(fbFiles)+' Datei(en)');
        if(d.notes)kv('Notizen',d.notes);
        var bytes=await pdf.save({useObjectStreams:false});
        var blob=new Blob([bytes],{type:'application/pdf'});
        /* Wer wird gerade exportiert? Der a[download]-Interceptor loest daraus die Bausteine
           MITARBEITER/MITARBEITERKENNUNG auf. Nur waehrend dieses Klicks gesetzt. */
        window.__qmExportPerson={key:p.key||'',name:p.name||'',maKennung:p.maKennung||''};
        /* Den Namen hier nach der Vorlage bauen (nicht dem Interceptor ueberlassen): nur so ist
           der gerenderte Standard auch wirklich die Vorgabe - bei unveraenderter Vorlage reicht
           __exportRenameByTpl sonst den technischen Rohnamen durch. __fnTplName beruecksichtigt
           eine vom Nutzer geaenderte Vorlage; __fnFinal verhindert doppeltes Templating. */
        var qpName='';
        try{ if(typeof window.__fnTplName==='function')qpName=window.__fnTplName('qualifikationsprofilPdf',{MITARBEITER:p.name||'',NAME:p.name||'',MITARBEITERKENNUNG:p.maKennung||''}); }catch(_e){}
        if(!qpName)qpName='Qualifikationsprofil_'+String(p.name||'Person').replace(/[^\w\-]+/g,'_');
        var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=qpName+'.pdf';a.__fnFinal=true;document.body.appendChild(a);a.click();
        setTimeout(function(){window.__qmExportPerson=null;},0);
        setTimeout(function(){try{URL.revokeObjectURL(a.href);}catch(_e){}a.remove();},2000);
        toast('PDF-Profil erstellt.');
      }catch(e){toast('PDF-Erstellung fehlgeschlagen.');}
    },
    exportCsv:async function(){
      try{
        var rows=(window.__qmBuildRows&&await window.__qmBuildRows())||[];
        var csv=window.rowsToCsv?window.rowsToCsv(rows):rows.map(function(r){return r.map(function(c){return '"'+String(c==null?'':c).replace(/"/g,'""')+'"';}).join(';');}).join('\r\n');
        var blob=new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'});
        var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Qualifikationen.csv';document.body.appendChild(a);a.click();setTimeout(function(){try{URL.revokeObjectURL(a.href);}catch(_e){}a.remove();},1500);
        toast('Qualifikationen als CSV erstellt.');
      }catch(e){toast('CSV-Export fehlgeschlagen.');}
    },
    /* Eigenständige .xlsx – nutzt denselben Blatt-Bauer wie das „Qualifikationen"-Blatt
       der Büroorganisations-Mappe, damit beide Ausgaben identisch aufgebaut sind. */
    exportXlsx:async function(){
      try{
        var sheetXml=window.__boQualiSheetXml;
        if(typeof sheetXml!=='function'||typeof phase4ZipStore!=='function'){toast('Excel-Baustein nicht verfügbar.');return;}
        var rows=(window.__qmBuildRows&&await window.__qmBuildRows())||[];
        var enc=new TextEncoder();
        var ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>';
        var rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
        var wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Qualifikationen" sheetId="1" r:id="rId1"/></sheets></workbook>';
        var wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
        var entries=[
          {name:'[Content_Types].xml',data:enc.encode(ct)},
          {name:'_rels/.rels',data:enc.encode(rootRels)},
          {name:'xl/workbook.xml',data:enc.encode(wb)},
          {name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},
          {name:'xl/worksheets/sheet1.xml',data:enc.encode(sheetXml(rows))}
        ];
        var blob=new Blob([phase4ZipStore(entries)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
        var qx='';try{if(typeof window.__fnTplName==='function')qx=window.__fnTplName('qualifikationenXlsx',{});}catch(_e){}
        var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(qx||'Qualifikationen')+'.xlsx';a.__fnFinal=true;document.body.appendChild(a);a.click();setTimeout(function(){try{URL.revokeObjectURL(a.href);}catch(_e){}a.remove();},1500);
        toast('Qualifikationen als Excel erstellt.');
      }catch(e){console.error(e);toast('Excel-Export fehlgeschlagen.');}
    },
    /* Gesamttabelle als PDF (A4 quer, mit Seitenumbruch und Kopfwiederholung). */
    exportPdfTable:async function(){
      try{
        if(typeof PDFLib==='undefined'){toast('PDF-Bibliothek nicht geladen.');return;}
        var rows=(window.__qmBuildRows&&await window.__qmBuildRows())||[];
        if(rows.length<2){toast('Keine Daten für den Export vorhanden.');return;}
        var pdf=await PDFLib.PDFDocument.create();
        var reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica), bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
        var blue=PDFLib.rgb(.12,.31,.47), muted=PDFLib.rgb(.43,.49,.54), ink=PDFLib.rgb(.08,.11,.14), line=PDFLib.rgb(.76,.82,.86), light=PDFLib.rgb(.92,.96,.98);
        var W=841.89,H=595.28,page,y;
        var footerCompany=await officeCompanyFooterName();
        function sane(s){return String(s==null?'':s).replace(/[‐-―]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/€/g,'EUR').replace(/[^\x00-\xFF]/g,'');}
        var margin=40,tableW=W-margin*2;
        var COLS=[0,1,2,3,4,5,7], Wd=[142,104,70,70,115,104,156];
        function fitWord(word,font,size,maxW){var out=word;while(out.length>1&&font.widthOfTextAtSize(out,size)>maxW)out=out.slice(0,-1);return out;}
        function wrap(text,font,size,maxW,maxLines){var words=sane(text).split(/\s+/).filter(Boolean),cur='',out=[];words.forEach(function(w){w=fitWord(w,font,size,maxW);var t=cur?cur+' '+w:w;if(font.widthOfTextAtSize(t,size)>maxW&&cur){out.push(cur);cur=w;}else cur=t;});if(cur)out.push(cur);if(!out.length)out=[''];return out.slice(0,maxLines||2);}
        function footer(){var company=footerCompany;page.drawLine({start:{x:margin,y:31},end:{x:W-margin,y:31},thickness:.45,color:line});if(company)page.drawText(sane(company),{x:margin,y:19,size:7.5,font:reg,color:muted});}
        function header(){
          page=pdf.addPage([W,H]); y=H-42;
          footer();
          page.drawText(sane('Qualifikationsmanager'),{x:margin,y:y,size:16,font:bold,color:blue}); y-=17;
          page.drawText(sane('Stand: '+new Date().toLocaleDateString('de-DE')),{x:margin,y:y,size:9.2,font:reg,color:muted}); y-=21;
          page.drawRectangle({x:margin,y:y-25,width:tableW,height:29,color:light});
          page.drawLine({start:{x:margin,y:y+4},end:{x:W-margin,y:y+4},thickness:.7,color:line});
          page.drawLine({start:{x:margin,y:y-25},end:{x:W-margin,y:y-25},thickness:.7,color:line});
          var x=margin;
          COLS.forEach(function(ci,k){
            wrap(String((rows[0]||[])[ci]||''),bold,8.1,Wd[k]-8,2).forEach(function(ln,i){page.drawText(ln,{x:x+4,y:y-8-(i*9),size:8.1,font:bold,color:blue});});
            if(k>0)page.drawLine({start:{x:x,y:y+4},end:{x:x,y:y-25},thickness:.45,color:line});
            x+=Wd[k];
          });
          y-=31;
        }
        header();
        for(var r=1;r<rows.length;r++){
          var lineSets=COLS.map(function(ci,k){return wrap(String((rows[r]||[])[ci]==null?'':(rows[r]||[])[ci]),reg,8,Wd[k]-8,2);});
          var rowH=Math.max(20,lineSets.reduce(function(m,l){return Math.max(m,l.length)},1)*9.4+8);
          if(y<42+rowH)header();
          var top=y+2,bottom=y-rowH+2,x=margin;
          if(r%2===0)page.drawRectangle({x:margin,y:bottom,width:tableW,height:rowH,color:PDFLib.rgb(.985,.99,.995)});
          COLS.forEach(function(ci,k){
            lineSets[k].forEach(function(ln,i){page.drawText(ln,{x:x+4,y:y-10-(i*9.4),size:8,font:reg,color:ink});});
            if(k>0)page.drawLine({start:{x:x,y:top},end:{x:x,y:bottom},thickness:.35,color:PDFLib.rgb(.86,.9,.93)});
            x+=Wd[k];
          });
          page.drawLine({start:{x:margin,y:bottom},end:{x:W-margin,y:bottom},thickness:.5,color:line});
          y-=rowH;
        }
        var bytes=await pdf.save({useObjectStreams:false});
        var blob=new Blob([bytes],{type:'application/pdf'});
        var qn='';try{if(typeof window.__fnTplName==='function')qn=window.__fnTplName('qualifikationenPdf',{});}catch(_e){}
        var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(qn||'Qualifikationen')+'.pdf';a.__fnFinal=true;document.body.appendChild(a);a.click();setTimeout(function(){try{URL.revokeObjectURL(a.href);}catch(_e){}a.remove();},1500);
        toast('Qualifikationen als PDF erstellt.');
      }catch(e){console.error(e);toast('PDF-Export fehlgeschlagen.');}
    },
    newEmployee:function(){QM.sel='__newemp';QM.draft=null;QM.dirty=false;render();var f=document.getElementById('qmNeFirst');if(f)f.focus();},
    cancelNewEmployee:function(){if(qmMobileGuard){qmMobileGuard.leave(()=>{qmMobileGuard=null;qmMobile.state.guard=null;QM.sel=null;QM.draft=null;qmMobile.list()});return}QM.sel=null;QM.draft=null;render();},
    saveNewEmployee:async function(){
      function v(id){var e=document.getElementById(id);return e?e.value.trim():'';}
      var first=v('qmNeFirst'), last=v('qmNeLast');
      if(!first&&!last){toast('Bitte mindestens Vor- oder Nachname angeben.');return;}
      var kennEl=document.getElementById('qmNeKennung');
      var maKennung=(kennEl&&kennEl.value.trim())||((kennEl&&kennEl.placeholder)||'').trim();
      var role=v('qmNeRole'), email=v('qmNeEmail'), hours=v('qmNeHours');
      if(!(window.__officeProfile&&window.__officeProfile.saveEmployee)){toast('Mitarbeiter-Speicher nicht verfügbar.');return;}
      try{
        var erg=await window.__officeProfile.saveEmployee(null,{firstName:first,lastName:last,role:role,email:email,maKennung:maKennung});
        if(!erg||!erg.ok){toast((erg&&erg.error)||'Anlegen fehlgeschlagen.');return;}
        QM.persons=window.__qmPersons=await gatherPersons();
        /* Stunden ERST NACH dem Neuladen schreiben - dann loest der Namensschluessel sicher
           auf die frische Personen-ID auf statt einen Waisen-Eintrag zu hinterlassen. */
        if(hours&&window.__qmSetStundenumfang)await window.__qmSetStundenumfang(first,last,hours);
        QM.counts=await caseCounts();
        /* key = Personen-ID (Etappe 2): nach dem Neuladen die frisch angelegte Person ueber
           den Namen wiederfinden. */
        var nk=norm(first,last);
        var neuP=QM.persons.find(function(p){return norm(p.firstName,p.lastName)===nk;});
        if(neuP){QM.sel=neuP.key;QM.draft=entryFor(neuP.key);}else{QM.sel=null;QM.draft=null;}
        QM.dirty=false;
        toast('Mitarbeiter/in angelegt.');
        qmMobileGuard?.release();qmMobileGuard=null;if(qmMobile)qmMobile.state.guard=null;render();
      }catch(e){toast('Anlegen fehlgeschlagen.');}
    }
  };

  window.openQualifikationsManager=async function(){
    document.getElementById('modalTitle').textContent='Qualifikationsmanager';
    document.getElementById('modalBody').innerHTML='<div class="qm-empty">Lädt Mitarbeitende und Qualifikationsdaten …</div>';
    document.getElementById('modal').classList.remove('hidden');
    const loading=document.getElementById('modalBody').firstElementChild;
    QM.store=await storeLoad();
    window.__qmHours=qmHoursMap(QM.store);
    QM.persons=window.__qmPersons=await gatherPersons();
    QM.counts=await caseCounts();
    QM.loaded=true;
    if(window.__mobileCompletion?.active()&&!loading.isConnected)return;
    if(!canSeeAll()){ var mk=norm((window.__currentUser||{}).firstName,(window.__currentUser||{}).lastName);
      var eigene=QM.persons.find(function(p){return norm(p.firstName,p.lastName)===mk;});
      if(eigene){QM.sel=eigene.key;QM.draft=entryFor(eigene.key);} }
    QM.dirty=false;
    render();
  };

  /* ---- Sidebar-Eintrag (unter Fahrtkostennachweis in der Büroorganisation) ---- */
  function qualiTriggerHTML(){
    return '<button type="button" class="service-accounts-btn no-print" data-quali-menu onclick="window.openQualifikationsManager()">'
      +'<span style="display:inline-flex;align-items:center;gap:8px">'
      +'<span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5v-5"/></svg></span>'
      +'<span>Qualifikationsmanager</span></span>'
      +'<span class="ai-status-indicator" data-quali-count title="Qualifikationsmanager">•</span></button>';
  }
  function installQualiMenu(){
    document.querySelectorAll('.sidebar-bottom').forEach(function(box){
      if(box.querySelector('[data-quali-menu]'))return;
      box.insertAdjacentHTML('beforeend',qualiTriggerHTML());
    });
  }
  window.__installQualiMenu=installQualiMenu;
  window.addEventListener('appLoginReady',function(){ installQualiMenu(); [400,1000,2000].forEach(function(t){setTimeout(installQualiMenu,t);}); if(window.__qmRefreshHours)window.__qmRefreshHours(); });
  if(document.readyState!=='loading')setTimeout(installQualiMenu,300); else document.addEventListener('DOMContentLoaded',function(){setTimeout(installQualiMenu,300);});

var qmMobile=null,qmMobileGuard=null,qmMobileFormRoot=null;
function qmMobileForm(key){const C=window.__mobileCompletion,U=window.__mobileUI;if(!C?.active())return;QM.sel=key;if(key!=='__newemp'&&!QM.draft)QM.draft=entryFor(key);const body=C.node('div','qm-detail mc-native-content');body.id='qmDetail';body.innerHTML=detailHTML();const bar=body.querySelector('.qm-savebar')||(key==='__newemp'?body.querySelector('.qm-sec>div:last-child'):null);const actions=bar?[...bar.children].filter(el=>el.tagName==='BUTTON'):[];bar?.remove();const back=()=>qmMobileGuard?.leave(()=>{qmMobileGuard=null;QM.dirty=false;QM.draft=null;qmMobile.state.guard=null;key==='__newemp'?qmMobile.list():qmMobile.detail(key)});if(!actions.some(el=>/Abbrechen/.test(el.textContent)))actions.unshift(C.button({label:'Abbrechen',onClick:back}));const v=U.mount('qualifications',U.createView({kind:'form',title:key==='__newemp'?'Mitarbeiter/in anlegen':'Qualifikation bearbeiten',subtitle:QM.persons.find(p=>p.key===key)?.name||'Büro',body,footer:actions,onBack:back}),'mc-view qm-mobile-form');qmMobileFormRoot=v.root;qmBindGrow(body);qmMobileGuard?.release();qmMobileGuard=U.guardForm({root:v.root,extra:()=>JSON.stringify(QM.draft)});qmMobile.state.guard=qmMobileGuard;
}
function qmMobileRender(){const C=window.__mobileCompletion;if(!C?.active())return false;if(qmMobileGuard?.root.isConnected)return true;if(!qmMobile)qmMobile=C.collection({id:'qualifications',title:'Qualifikationen',rowKind:'person',tabs:[{label:'Personen',key:'evidence',value:''},{label:'Mit Nachweisen',key:'evidence',value:'yes'},{label:'Ohne Nachweis',key:'evidence',value:'no'}],subtitle:'Büro · Personen und Nachweise',unit:'Personen',records:()=>visiblePersons().map(p=>{const d=entryFor(p.key);return{id:p.key,raw:{...d,person:p},title:p.name,meta:[p.role,p.maKennung,p.isBetreuer?'Rechtlicher Betreuer':'',window.__remunerationPrefillRules.explicitStage(d.einstufung)?'Stufe '+window.__remunerationPrefillRules.explicitStage(d.einstufung):''].filter(Boolean).join(' · '),preview:d.qualification,entries:[['Qualifikation / Berufsabschluss',d.qualification],['Vergütungsstufe',EINSTUFUNG.find(e=>e[0]===window.__remunerationPrefillRules.explicitStage(d.einstufung))?.[1]],['Einstufungsnotiz',d.einstufungNote],['Stundenumfang',d.stundenumfang||p.weeklyHours],['Betreuungen',p.isBetreuer?String(QM.counts[p.key]||0):''],['Sonderaufgaben',(d.sonderaufgaben||[]).join(', ')],['Notizen',d.notes],...(d.fortbildungen||[]).map(f=>['Fortbildung: '+f.title,[f.date,f.institution,f.hours,f.note].filter(Boolean).join(' · ')])]}}),filters:[{key:'role',label:'Personengruppe',options:[['betreuer','Rechtliche Betreuer'],['other','Weitere Personen']],match:(r,v)=>r.raw.person.isBetreuer===(v==='betreuer')},{key:'level',label:'Vergütungsstufe',options:EINSTUFUNG.filter(x=>x[0]),match:(r,v)=>window.__remunerationPrefillRules.explicitStage(r.raw.einstufung)===v},{key:'evidence',label:'Nachweise',options:[['yes','Mit Nachweisen'],['no','Ohne Nachweise']],match:(r,v)=>!!((r.raw.qualiFiles||[]).length||(r.raw.fortbildungen||[]).some(f=>f.files?.length))===(v==='yes')}],actions:r=>[{label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>{QM.draft=entryFor(r.id);QM.dirty=false;qmMobileForm(r.id)}},{label:'PDF-Profil',icon:'file',onClick:()=>{QM.sel=r.id;QM.draft=entryFor(r.id);window.__qm.exportPdf()}}],detailBody:(body,r)=>{QM.sel=r.id;QM.draft=entryFor(r.id);const files=C.node('section','mc-native-content');for(const f of r.raw.qualiFiles||[])files.append(C.button({label:f.name,onClick:()=>window.__qmDlFile(f.id,'q')}));(r.raw.fortbildungen||[]).forEach((fb,i)=>(fb.files||[]).forEach(f=>files.append(C.button({label:fb.title+': '+f.name,onClick:()=>window.__qmDlFile(f.id,'f',i)}))));body.append(files)},tools:()=>[{label:'Tabelle als PDF',onClick:()=>window.__qm.exportPdfTable()},{label:'Tabelle als Excel',onClick:()=>window.__qm.exportXlsx()},...(window.__currentUser&&(window.__currentUser.isAdmin||window.__currentUser.canManageOfficeProfile)?[{label:'Mitarbeiter/in anlegen',onClick:()=>{QM.draft=null;qmMobileForm('__newemp')}}]:[])]});return qmMobile.render();}
async function qmMobileSave(){if(qmMobileGuard?.busy)return;capture();const U=window.__mobileUI,C=window.__mobileCompletion,root=qmMobileFormRoot;let err=root.querySelector('.mc-error');if(!err){err=C.node('p','mc-error');root.querySelector('.mobile-ui-body').append(err)}err.textContent='';qmMobileGuard.busy=true;root.setAttribute('aria-busy','true');try{const next=JSON.parse(JSON.stringify(QM.store));next.entries[QM.sel]=JSON.parse(JSON.stringify(QM.draft));await storeSave(next);QM.store=next;QM.dirty=false;qmMobileGuard.release();qmMobileGuard=null;qmMobile.state.guard=null;qmMobile.detail(QM.sel);toast('Qualifikationsdaten gespeichert.')}catch(e){err.textContent=e.message||'Speichern fehlgeschlagen. Ihre Eingaben bleiben erhalten.'}finally{if(qmMobileGuard)qmMobileGuard.busy=false;root.removeAttribute('aria-busy')}}
function qmMobileAfterDetail(){if(!window.__mobileCompletion?.active()||!qmMobileFormRoot?.isConnected)return;const body=document.getElementById('qmDetail'),bar=body?.querySelector('.qm-savebar');if(bar){qmMobileFormRoot.querySelector('.mobile-ui-actions').replaceChildren(window.__mobileCompletion.button({label:'Abbrechen',onClick:()=>qmMobileGuard.leave(()=>{qmMobileGuard=null;qmMobile.state.guard=null;QM.dirty=false;QM.draft=null;qmMobile.detail(QM.sel)})}),...bar.querySelectorAll('button'));bar.remove()}qmMobileGuard?.activate()}
window.addEventListener('mobileCaseChatReturned',()=>{if(qmMobileGuard?.root.isConnected){qmMobileAfterDetail();qmMobileGuard.activate()}});
})();
