
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 0 — Adress- und Identitätsschicht
   ----------------------------------------------------------------------------
   Zweck: Falldaten so adressierbar machen, dass sich zwei Stände (Basis aus dem
   Snapshot, aktueller Bürostand, Stand von unterwegs) FELDWEISE vergleichen und
   wieder zusammenführen lassen.

   Dieser Block enthält AUSSCHLIESSLICH reine Funktionen — kein DOM, kein state,
   kein fetch. Nur so lässt sich der Korrektheitskern in Node prüfen, und daran
   hängt die Verlässlichkeit aller weiteren Etappen.

   ZWEI ADRESSKLASSEN (der entscheidende Entwurfspunkt):
   a) Skalare in Objekten -> Pfad wörtlich, z. B. `person.firstName`. Genau diese
      Form frisst `applyPatches` (server/routes/cases.js) und setzt NUR diesen
      Zweig — echtes feldweises Zusammenführen.
   b) Listeneinträge -> `liste#eintragsschlüssel.feld`, NIEMALS ein Index.
      Grund: `applyPatches` kann nicht löschen, und ein Index-Pfad wie
      `benefits.3` auf ein 2-elementiges Array erzeugt ein Loch (Position 2 wird
      beim Serialisieren zu `null`), an dem spätere Schleifen sterben. Beim
      Schreiben wird daher das Zielarray frisch gelesen, der Eintrag per
      Schlüssel gesucht und das GANZE Array als ein Patch gesendet.

   ABWEICHUNG VOM PLAN (bewusst, mit Begründung):
   1. `CI_MATCHERS` (Fallintake) wird NICHT wiederverwendet. Die Funktionen sind
      ASYMMETRISCH — sie vergleichen einen Intake-Datensatz gegen einen
      caseData-Datensatz und bilden dabei Feldnamen um (`a.type` gegen
      `b.category`, `a.description` gegen `b.details`). Im Außendienst stehen auf
      BEIDEN Seiten caseData-Einträge; die Matcher würden dort falsch greifen.
      Übernommen ist statt der Funktionen ihre fachliche Aussage: welche Felder
      einen Eintrag identifizieren. Die caseData-seitigen Namen stammen aus
      `ciExistFieldVal` und `ciExistListOf` derselben Datei.
   2. Statt SHA-256 ein synchroner 128-Bit-Hash (FNV-1a, vier Bahnen). `crypto
      .subtle.digest` ist asynchron; der Abgleich läuft über zehntausende Felder,
      und eine durchgängig asynchrone Kette würde den ganzen Aufbau verkomplizieren.
      Der Hash dient der IDENTITÄT und der Wiedererkennung, nicht der Sicherheit —
      dafür sind 128 Bit reichlich. (Die Verschlüsselung in Etappe 6 nutzt
      selbstverständlich echte Kryptografie.)
   ========================================================================== */
(function(){
  'use strict';

  /* ---------- Normalisierung ---------- */
  function nv(v){ return String(v==null?'':v).trim().toLowerCase().replace(/\s+/g,' '); }
  function isObj(v){ return v&&typeof v==='object'&&!Array.isArray(v); }
  function leer(v){ return v==null||v===''||(Array.isArray(v)&&!v.length)||(isObj(v)&&!Object.keys(v).length); }

  /* Kanonische Textform eines Wertes — Schlüssel sortiert, damit die Reihenfolge
     im Objekt das Ergebnis nicht verändert. */
  function kanon(v,fehlendUnterscheiden){
    // Ohne Option bleibt die historische Hash-Darstellung unveraendert.
    if(v==null)return fehlendUnterscheiden&&v===undefined?'undefined':'null';
    if(Array.isArray(v))return '['+v.map(function(x){return kanon(x,fehlendUnterscheiden);}).join(',')+']';
    if(isObj(v))return '{'+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+':'+kanon(v[k],fehlendUnterscheiden);}).join(',')+'}';
    return JSON.stringify(v);
  }

  /* 128-Bit-FNV-1a über vier Bahnen mit verschiedenen Startwerten. Synchron,
     abhängigkeitsfrei, in Node und Browser identisch. */
  function hash128(s){
    s=String(s);
    var o=[0x811c9dc5,0x01000193,0x7fffffff,0x9e3779b9],i,c,b;
    for(i=0;i<s.length;i++){
      c=s.charCodeAt(i);
      for(b=0;b<4;b++){ o[b]=(o[b]^(c+b*31))>>>0; o[b]=Math.imul(o[b],16777619)>>>0; }
    }
    return o.map(function(x){return ('0000000'+x.toString(16)).slice(-8);}).join('');
  }

  /* ---------- Listen-Steckbriefe ----------
     Je Listenpfad: nach welchen Feldern wird ein Eintrag WIEDERERKANNT.
     `recipes` wird der Reihe nach probiert; das erste Rezept, dessen Felder
     zusammen einen nicht-leeren Wert ergeben, gewinnt. Greift keines, entscheidet
     der Inhaltshash über alle nicht-leeren Felder.
     Feldnamen sind die caseData-seitigen (siehe Kopfkommentar, Abweichung 1). */
  var LISTS={
    'benefits':               {recipes:[['category','provider'],['category']]},
    'identifiers':            {recipes:[['type','number'],['type']]},
    'insurances':             {recipes:[['type','number'],['type','institution']]},
    'banks':                  {recipes:[['iban'],['institution','type'],['bankName','type']]},
    'socialNetwork':          {recipes:[['firstName','lastName','role'],['firstName','lastName']]},
    'contacts':               {recipes:[['institution','role','lastName','firstName'],['institution','role']]},
    'handkasse':              {recipes:[['date','purpose','amount']]},
	    'approvals':              {recipes:[['category','matter'],['category']]},
	    'fristen':                {recipes:[['title','dueDate'],['title']]},
	    'calendarEvents':         {recipes:[['id'],['title','startAt','endAt'],['title','startAt']]},
	    'todos':                  {recipes:[['id'],['title','dueAt'],['title','startAt']]},
	    'schuldenregulierung':    {recipes:[['glaeubiger','aktenzeichen'],['glaeubiger']]},
    'history':                {recipes:[['year','type','detail'],['year','detail']]},
    'documentationEntries':   {recipes:[['year','type','detail'],['year','detail']]},
    'assets.begin':           {recipes:[['category','details'],['category']]},
    'assets.end':             {recipes:[['category','details'],['category']]},
    'assets.debtsBegin':      {recipes:[['category','details'],['category']]},
    'assets.debtsEnd':        {recipes:[['category','details'],['category']]},
    'livelihood.income':      {recipes:[['category','provider'],['category']]},
    'livelihood.expenses':    {recipes:[['category','creditor','description'],['category','description']]},
    'assetManagement':        {recipes:[['type','amount'],['type']]},
    'healthInfo.diagnoses':   {recipes:[['icd'],['text']]},
    'healthInfo.medications': {recipes:[['name']]},
    'healthInfo.appointments':{recipes:[['doctor','reason','from'],['doctor','from']]},
    'healthInfo.hospital':    {recipes:[['clinic','reason','from'],['clinic','from']]},
    'healthInfo.procedures':  {recipes:[['procedure','doctor','from'],['procedure','from']]},
    /* Listen aus reinen Zeichenketten — der Wert IST die Identität. */
    'care.taskAreas':         {scalar:true},
    'care.taskAreaDetails':   {scalar:true},
    /* Nicht abgleichen: reine Undo-Historie der Kontakt-Zusammenführung bzw.
       berechnete Werte. Ein Rückschreiben wäre sinnlos bis schädlich. */
    'contactMerges':          {skip:true},
    /* Buero-Kontakte tragen immer eine id (Server-UUID bzw. 'ba…'); der Steckbrief ist nur
       der Rueckfall, damit ein id-loser Eintrag nicht auf den Inhaltshash faellt (dort wuerde
       jede Feldaenderung zu del+add). (Kontakt-Rueckweg 30.08.2026) */
    'bueroKontakte':          {recipes:[['institution','lastName','firstName'],['email']]},
    'derived':                {skip:true}
  };

  /* Schlüssel eines Listeneintrags. Dreistufig:
     1. vorhandene `id` (Kontakte, Doku-Einträge, Handkasse führen sie bereits)
     2. Steckbrief-Rezept
     3. Inhaltshash über alle nicht-leeren Felder */
  function adListKey(path,entry){
    var spec=LISTS[path]||{};
    if(spec.scalar)return 'v:'+nv(entry);
    if(!isObj(entry))return 'v:'+nv(entry);
    if(entry.id!=null&&String(entry.id).trim())return 'id:'+String(entry.id).trim();
    var rz=spec.recipes||[],i,f,teile,voll;
    for(i=0;i<rz.length;i++){
      teile=rz[i].map(function(k){return nv(entry[k]);});
      voll=teile.some(function(t){return t!=='';});
      if(voll)return 'k:'+rz[i].join('+')+':'+teile.join('|');
    }
    var rein={};
    Object.keys(entry).sort().forEach(function(k){ if(k.charAt(0)!=='_'&&!leer(entry[k]))rein[k]=entry[k]; });
    return 'h:'+hash128(kanon(rein));
  }

  /* ---------- Flachklopfen ----------
     Liefert eine Abbildung Adresse -> Wert. Adressen sind entweder
     `a.b.c` (Skalar in Objekten) oder `liste#schlüssel.feld` (Listeneintrag).
     Zusätzlich je Listeneintrag eine Existenz-Adresse `liste#schlüssel` mit dem
     Wert true — daran erkennt der Vergleich Neuanlagen und Löschungen. */
  function adFlatten(caseData,praefix,out){
    out=out||{}; praefix=praefix||'';
    if(!isObj(caseData))return out;
    Object.keys(caseData).forEach(function(k){
      if(k.charAt(0)==='_')return;
      var pfad=praefix?praefix+'.'+k:k, wert=caseData[k], spec=LISTS[pfad]||{};
      if(spec.skip)return;
      if(Array.isArray(wert)){
        var gesehen={};
        wert.forEach(function(eintrag){
          var s=adListKey(pfad,eintrag);
          /* Zwei inhaltsgleiche Einträge in derselben Liste: der Schlüssel wird
             durchnummeriert, damit nicht einer den anderen verdeckt. */
          if(gesehen[s])s=s+'~'+(++gesehen[s]); else gesehen[s]=1;
          var basis=pfad+'#'+s;
          out[basis]=true;
          if(isObj(eintrag)){
            Object.keys(eintrag).forEach(function(f){
              if(f.charAt(0)==='_')return;
              out[basis+'.'+f]=eintrag[f];
            });
          }else{
            out[basis+'.__wert']=eintrag;
          }
        });
      }else if(isObj(wert)){
        adFlatten(wert,pfad,out);
      }else{
        out[pfad]=wert;
      }
    });
    return out;
  }

  /* ---------- Vergleich ----------
     Liefert die Unterschiede zwischen zwei flachgeklopften Ständen.
     kind: 'add' (nur rechts), 'del' (nur links), 'set' (beide, anderer Wert). */
  function adDiff(links,rechts){
    var a=adFlatten(links), b=adFlatten(rechts), adressen={}, raus=[];
    Object.keys(a).forEach(function(k){adressen[k]=1;});
    Object.keys(b).forEach(function(k){adressen[k]=1;});
    Object.keys(adressen).sort().forEach(function(addr){
      var hat_a=Object.prototype.hasOwnProperty.call(a,addr),
          hat_b=Object.prototype.hasOwnProperty.call(b,addr),
          va=a[addr], vb=b[addr];
      if(hat_a&&hat_b){
        if(kanon(va)===kanon(vb))return;
        raus.push({addr:addr,kind:'set',from:va,to:vb});
      }else if(hat_b){
        if(leer(vb))return;                       /* leeres neues Feld ist keine Änderung */
        raus.push({addr:addr,kind:'add',from:undefined,to:vb});
      }else{
        raus.push({addr:addr,kind:'del',from:va,to:undefined});
      }
    });
    return raus;
  }

  /* Zerlegt eine Adresse wieder in ihre Bestandteile. */
  function adParse(addr){
    var i=String(addr).indexOf('#');
    if(i<0)return {list:'',key:'',field:String(addr),scalar:true};
    var liste=addr.slice(0,i), rest=addr.slice(i+1), p=rest.lastIndexOf('.');
    /* Der Schlüssel kann Punkte enthalten (z. B. in Namen), das Feld nicht —
       deshalb wird am LETZTEN Punkt getrennt, nicht am ersten. */
    if(p<0)return {list:liste,key:rest,field:'',scalar:false};
    return {list:liste,key:rest.slice(0,p),field:rest.slice(p+1),scalar:false};
  }

  /* Deterministische Änderungs-ID: gleiche Datei + gleiche Adresse + gleicher
     Wertübergang ergibt immer dieselbe ID. Damit erkennt ein zweiter Rückimport
     derselben Datei bereits angewandte Änderungen und überspringt sie. */
  function adChangeId(snapshotId,aenderung){
    return hash128([String(snapshotId||''),aenderung.addr,aenderung.kind,
                    kanon(aenderung.from),kanon(aenderung.to)].join(' '));
  }

  /* Alte Rückgabedateien behalten ihre Änderungs-IDs. Erst die Ablage wird
     nach Snapshot und Fall getrennt; Altzeilen gelten nur mit passenden Metadaten. */
  function adLedgerKey(snapshotId,row){
    return 'field:'+JSON.stringify([String(snapshotId||''),String(row.caseId||''),String(row.changeId||'')]);
  }
  function adLedgerEntry(ledger,bucket,snapshotId,row){
    var map=ledger&&ledger[bucket]||{}, key=adLedgerKey(snapshotId,row);
    var own=function(k){return Object.prototype.hasOwnProperty.call(map,k);};
    var entry=own(key)?map[key]:(own(row.changeId)?map[row.changeId]:null);
    return entry&&String(entry.snapshotId||'')===String(snapshotId||'')
      &&String(entry.caseId||'')===String(row.caseId||'')
      &&String(entry.addr||'')===String(row.addr||'')?entry:null;
  }

  window.__ad={
    nv:nv, kanon:kanon, hash128:hash128, LISTS:LISTS,
    listKey:adListKey, flatten:adFlatten, diff:adDiff, parse:adParse, changeId:adChangeId,
    ledgerKey:adLedgerKey, ledgerEntry:adLedgerEntry
  };
  /* Der Buero-Adressbuch-Schluessel existiert in ZWEI Formen: flaches Array (Aussendienst-
     Hinweg, Server-Abflachung) und {contacts,merges}-Objekt (baSave im Buero/unterwegs).
     EINE Normalisierung fuer alle Diff-/Vergleichs-Leser. (Kontakt-Rueckweg 30.08.2026) */
  window.__adKontakteAusRoh=function(raw){
    try{
      var v=typeof raw==='string'?JSON.parse(raw):raw;
      if(Array.isArray(v))return {contacts:v,merges:[]};
      if(v&&typeof v==='object')return {contacts:Array.isArray(v.contacts)?v.contacts:[],merges:Array.isArray(v.merges)?v.merges:[]};
    }catch(_e){}
    return {contacts:[],merges:[]};
  };
})();
