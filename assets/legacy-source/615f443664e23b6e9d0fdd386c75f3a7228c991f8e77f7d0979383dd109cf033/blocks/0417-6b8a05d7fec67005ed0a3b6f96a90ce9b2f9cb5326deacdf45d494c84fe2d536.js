
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 6 — Verschlüsselung der Außendienst-Datei
   ----------------------------------------------------------------------------
   Diese Schicht kennt weder Fälle noch Bürodaten. Sie kennt nur die HÜLLE, in
   der beide Richtungen ihre Nutzlast tragen — der Snapshot in
   `#embeddedFieldData` und die kleine Rückgabedatei aus Etappe 3. Deshalb reicht
   EINE Umsetzung für beide Wege, und deshalb ist sie ohne DOM prüfbar.

   WAS DIESE VERSCHLÜSSELUNG SCHÜTZT — UND WAS NICHT:
   Sie schützt die DATEI im Ruhezustand: auf dem Stick, im Downloads-Ordner, im
   Mailanhang. Sie schützt NICHT das Gerät. Sobald die Datei geöffnet und das
   Passwort eingegeben ist, liegen die Falldaten unverschlüsselt im Speicher des
   Browsers — und die Zweitschrift aus Block 2b legt sie unverschlüsselt in
   IndexedDB ab, damit ein Absturz die Arbeit nicht frisst. Wer Zugriff auf das
   ENTSPERRTE Gerät hat, sieht alles. Bildschirmsperre und
   Festplattenverschlüsselung bleiben also nötig. Der Dialog sagt das genau so;
   eine Sicherheit zu behaupten, die es nicht gibt, wäre schlimmer als keine.

   DIE VIER ENTWURFSENTSCHEIDUNGEN:

   1. ERST KOMPRIMIEREN, DANN VERSCHLÜSSELN. Andersherum wäre es sinnlos:
      Geheimtext ist rauschartig und lässt sich nicht mehr packen — aus 70 MB
      würden 70 MB. Die Reihenfolge verrät über die Länge grob die Datenmenge;
      das ist hier hinnehmbar, weil die Fallliste ohnehin im Klartext steht.

   2. DER KOPF BLEIBT LESBAR — UND WIRD TROTZDEM MITGESCHÜTZT. Kennung,
      Erstellzeit, Ersteller, Bürokennung und Fallliste stehen unverschlüsselt in
      der Datei. Ohne das wüsste niemand, WELCHE der drei Dateien auf dem Stick
      die richtige ist, und der Passwortdialog könnte nicht einmal sagen, wonach
      er fragt. Damit dieser Komfort nicht zur Lücke wird, wandert derselbe Kopf
      als `additionalData` in die GCM-Authentifizierung: Wer die Fallliste oder
      die Kennung nachträglich ändert, macht die Datei unlesbar statt sie
      unbemerkt zu fälschen.

   3. KEIN VERIFIER-HASH. Ein gespeicherter Passwort-Prüfwert wäre ein zweiter,
      billiger Angriffspunkt zum Durchprobieren. Ein falsches Passwort scheitert
      hier am GCM-Auth-Tag — das kostet den Angreifer dieselben 310 000
      PBKDF2-Runden wie den ehrlichen Nutzer.

   4. GLEICHE MELDUNG FÜR FALSCHES PASSWORT UND VERÄNDERTE DATEI. Das ist keine
      Nachlässigkeit, sondern die Bauart: AES-GCM prüft Schlüssel und Kopfdaten
      in EINEM Schritt und kann nicht sagen, welches von beiden nicht stimmte.
      Der Meldungstext benennt beide Möglichkeiten, statt eine zu erfinden.
   ========================================================================== */
(function(){
  'use strict';

  /* 310 000 Runden: die Größenordnung, die OWASP für PBKDF2-HMAC-SHA256 nennt.
     Auf einem Bürorechner sind das Bruchteile einer Sekunde, für das Durchprobieren
     eines Wörterbuchs multipliziert es die Kosten um denselben Faktor. Die Zahl steht
     ZUSÄTZLICH in der Datei: Wird sie später erhöht, bleiben alte Dateien lesbar. */
  var ITER=310000;
  var SALZ_LAENGE=16;     /* 128 Bit — je Datei neu, damit vorberechnete Tabellen nichts nützen */
  var IV_LAENGE=12;       /* 96 Bit, die für AES-GCM vorgesehene Länge */

  var KEIN_CRYPTO='Dieser Browser stellt keine Web-Krypto bereit (crypto.subtle fehlt). '
    +'Verschlüsselte Außendienst-Dateien lassen sich hier weder erzeugen noch öffnen.';
  var FALSCH='Das Passwort ist falsch — oder die Datei wurde nachträglich verändert. '
    +'Beides führt zu derselben Meldung, weil die Verschlüsselung Passwort und Kopfdaten '
    +'(Kennung, Erstellzeit, Fallliste) in einem Schritt prüft.';

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

  /* Web-Krypto liegt im Browser sowohl global als auch an `window`; in der Prüfumgebung
     wird `crypto` einzeln gestellt. Beide Wege werden akzeptiert. */
  function wk(){
    var c=null;
    try{ c=(typeof window!=='undefined'&&window.crypto)||null; }catch(_e){}
    if(!c){ try{ c=(typeof crypto!=='undefined')?crypto:null; }catch(_e){} }
    return c;
  }
  function subtle(){ var c=wk(); return (c&&c.subtle)||null; }
  function zufall(n){
    var c=wk();
    if(!c||typeof c.getRandomValues!=='function')throw new Error(KEIN_CRYPTO);
    return c.getRandomValues(new Uint8Array(n));
  }

  /* Stückweise, sonst sprengt String.fromCharCode.apply bei 70 MB den Aufrufstapel
     (dieselbe Falle wie beim Packen in Etappe 1). */
  function b64(bytes){
    var s='',i,N=0x8000;
    for(i=0;i<bytes.length;i+=N)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+N));
    return btoa(s);
  }
  function vonB64(s){
    var bin=atob(String(s==null?'':s)),arr=new Uint8Array(bin.length),i;
    for(i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
    return arr;
  }

  /* Kanonische Textform mit SORTIERTEN Schlüsseln. Muss sein: `additionalData` wird
     beim Verschlüsseln und beim Entschlüsseln getrennt gebildet. Käme die Reihenfolge
     der Objektschlüssel unterschiedlich heraus (etwa weil JSON.parse sie anders
     einliest), scheiterte jede korrekt eingegebene Eingabe. */
  function kanon(v){
    if(v===undefined||v===null)return 'null';
    if(Array.isArray(v))return '['+v.map(kanon).join(',')+']';
    if(typeof v==='object')return '{'+Object.keys(v).sort().map(function(k){
      return JSON.stringify(k)+':'+kanon(v[k]);}).join(',')+'}';
    return JSON.stringify(v);
  }

  /* Genau die Felder, die mitgeschützt werden — `data` gehört ausdrücklich NICHT dazu
     (das ist der Geheimtext selbst) und wird deshalb aufgezählt statt ausgeschlossen.
     So kann kein später hinzugefügtes Feld versehentlich in die Authentifizierung
     rutschen und alte Dateien unlesbar machen. */
  function authFelder(h){
    return {typ:h.typ||'', v:(h.v==null?1:h.v), enc:h.enc||'', inner:h.inner||'plain',
            kopf:(h.kopf==null?null:h.kopf), kdf:(h.kdf==null?null:h.kdf), iv:h.iv||''};
  }
  function zusatzdaten(h){ return new TextEncoder().encode(kanon(authFelder(h))); }

  /* `extractable:false` an BEIDEN Stellen: weder das Passwortmaterial noch der
     abgeleitete AES-Schlüssel dürfen je wieder aus der Krypto-Schicht heraus in
     JavaScript sichtbar werden. */
  async function schluesselAus(passwort,salz,runden){
    var s=subtle(); if(!s)throw new Error(KEIN_CRYPTO);
    var roh=await s.importKey('raw',new TextEncoder().encode(String(passwort==null?'':passwort)),
                              {name:'PBKDF2'},false,['deriveKey']);
    return await s.deriveKey({name:'PBKDF2',salt:salz,iterations:runden,hash:'SHA-256'},
                             roh,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }

  /* ---------- Verschlüsseln ----------
     Herein kommt eine FERTIG GEPACKTE Hülle (`enc:'deflate-raw'|'plain'`), heraus geht
     dieselbe Hülle mit `enc:'aes-gcm-256'`. Die ursprüngliche Packart wandert nach
     `inner` — ohne sie wüsste die Gegenseite nach dem Entschlüsseln nicht, ob noch ein
     deflate-Strom oder schon Text vor ihr liegt. */
  async function verschluesseln(offen,passwort){
    if(passwort==null||passwort==='')throw new Error('Ohne Passwort kann nicht verschlüsselt werden.');
    var s=subtle(); if(!s)throw new Error(KEIN_CRYPTO);
    var salz=zufall(SALZ_LAENGE), iv=zufall(IV_LAENGE);
    var h={};
    if(offen.typ)h.typ=offen.typ;                 /* die Rückgabedatei erkennt sich daran */
    h.v=(offen.v==null?1:offen.v);
    h.enc='aes-gcm-256';
    h.inner=offen.enc||'plain';
    h.kopf=(offen.kopf==null?null:offen.kopf);
    h.kdf={name:'PBKDF2',iter:ITER,hash:'SHA-256',salt:b64(salz)};
    h.iv=b64(iv);
    var klar=(h.inner==='plain')
      ? new TextEncoder().encode(String(offen.data==null?'':offen.data))
      : vonB64(offen.data);
    var k=await schluesselAus(passwort,salz,ITER);
    var geheim=await s.encrypt({name:'AES-GCM',iv:iv,additionalData:zusatzdaten(h),tagLength:128},k,klar);
    h.data=b64(new Uint8Array(geheim));
    return h;
  }

  /* ---------- Entschlüsseln ----------
     Gegenstück: heraus kommt wieder eine gewöhnliche `deflate-raw`/`plain`-Hülle. Genau
     deshalb mussten die Leser in Block 2b, 3 und 4 nur um EINE Zeile ergänzt werden —
     ihr bestehender Entpackweg bleibt unverändert, und Dateien ohne Verschlüsselung
     laufen weiter durch dieselbe Stelle. */
  async function entschluesseln(h,passwort){
    if(!h||h.enc!=='aes-gcm-256')return h;        /* ältere Dateien: unverändert durchreichen */
    var s=subtle(); if(!s)throw new Error(KEIN_CRYPTO);
    var kdf=h.kdf||{};
    var runden=Math.max(1,parseInt(kdf.iter,10)||ITER);
    var k=await schluesselAus(passwort,vonB64(kdf.salt),runden);
    var klar;
    try{
      klar=await s.decrypt({name:'AES-GCM',iv:vonB64(h.iv),additionalData:zusatzdaten(h),tagLength:128},
                           k,vonB64(h.data));
    }catch(_e){
      var f=new Error(FALSCH);
      f.adPasswortFalsch=true;                    /* daran erkennt die Schleife: nochmal fragen */
      throw f;
    }
    var innen=h.inner||'plain';
    var raus={v:h.v,enc:innen,kopf:(h.kopf==null?null:h.kopf),
              data:(innen==='plain')?new TextDecoder().decode(klar):b64(new Uint8Array(klar))};
    if(h.typ)raus.typ=h.typ;
    return raus;
  }

  /* ---------- Passwortdialog ----------
     Kein `prompt()`: Das ist in manchen Browsern abgeschaltet, zeigt keinen Kopftext und
     verbirgt die Eingabe nicht. Ohne Oberfläche (Prüfumgebung) wird ehrlich abgebrochen,
     statt ein leeres Passwort zu erfinden. */
  function passwortFrage(opt){
    opt=opt||{};
    return new Promise(function(fertig){
      if(typeof document==='undefined'||!document.body)return fertig(null);
      var alt=document.getElementById('adPwOverlay'); if(alt){try{alt.remove();}catch(_e){}}
      var d=document.createElement('div');
      d.id='adPwOverlay';
      /* Über dem Startbildschirm aus Block 2b (z-index 99999) — sonst fragt der Dialog
         hinter einer Milchglasscheibe. */
      d.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(20,35,48,.72);display:flex;'
        +'align-items:center;justify-content:center;font-family:system-ui,sans-serif';
      d.innerHTML='<div style="background:#fff;border-radius:10px;padding:22px 24px;max-width:460px;'
        +'width:calc(100% - 32px);box-shadow:0 12px 40px rgba(0,0,0,.34)">'
        +'<div style="font-size:16px;font-weight:600;color:#24384a;margin-bottom:9px">'+esc(opt.titel||'Passwort')+'</div>'
        +'<div style="font-size:13px;color:#5a6b7a;line-height:1.5;margin-bottom:12px">'+(opt.text||'')+'</div>'
        +(opt.fehler?'<div style="font-size:12.5px;color:#a63a3a;background:#fdecec;border:1px solid #eebcbc;'
          +'border-radius:6px;padding:8px 10px;margin-bottom:11px;line-height:1.45">'+esc(opt.fehler)+'</div>':'')
        +'<input type="password" id="adPwEin" autocomplete="off" spellcheck="false" '
        +'style="width:100%;box-sizing:border-box;padding:9px 10px;font-size:14px;border:1px solid #cbd6e0;border-radius:6px">'
        +'<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">'
        +'<button type="button" id="adPwAb" style="padding:7px 14px;border-radius:6px;border:1px solid #cbd6e0;'
        +'background:#f4f8fb;color:#24384a;font-size:13px;cursor:pointer">Abbrechen</button>'
        +'<button type="button" id="adPwOk" style="padding:7px 16px;border-radius:6px;border:0;'
        +'background:#1f4e79;color:#fff;font-size:13px;cursor:pointer">'+esc(opt.okText||'Öffnen')+'</button>'
        +'</div></div>';
      document.body.appendChild(d);
      var ein=document.getElementById('adPwEin');
      var fertigGemeldet=false;
      function schluss(wert){
        if(fertigGemeldet)return; fertigGemeldet=true;
        try{d.remove();}catch(_e){}
        fertig(wert);
      }
      var ok=document.getElementById('adPwOk'); if(ok)ok.onclick=function(){schluss(ein?String(ein.value||''):'');};
      var ab=document.getElementById('adPwAb'); if(ab)ab.onclick=function(){schluss(null);};
      if(ein){
        ein.onkeydown=function(ev){
          if(ev&&ev.key==='Enter')schluss(String(ein.value||''));
          else if(ev&&ev.key==='Escape')schluss(null);
        };
        try{ein.focus();}catch(_e){}
      }
    });
  }

  function datum(iso){
    var s=String(iso||''); if(s.length<10)return s;
    return s.slice(0,10).split('-').reverse().join('.')+(s.length>=16?(', '+s.slice(11,16)+' Uhr'):'');
  }

  /* Der Klartext-Kopf ist genau dafür da: Man soll VOR der Passworteingabe sehen, welche
     Datei man in der Hand hat. Ohne diese Anzeige wäre der lesbare Kopf ein Preis ohne
     Gegenwert. */
  function kopfText(h){
    var k=(h&&h.kopf)||{}, teile=[];
    if(k.snapshotId)teile.push('Kennung <b>'+esc(k.snapshotId)+'</b>');
    if(k.erstellt)teile.push('erzeugt am '+esc(datum(k.erstellt)));
    if(k.ersteller)teile.push('von '+esc(k.ersteller));
    if(k.buero)teile.push('Büro '+esc(k.buero));
    var f=(k.faelle||[]).map(function(x){return x&&x.label;}).filter(Boolean);
    var s='<p style="margin:0 0 9px">Die Daten in dieser Datei sind mit einem Passwort verschlüsselt.</p>';
    if(teile.length)s+='<p style="margin:0 0 7px;color:#24384a">'+teile.join(' · ')+'</p>';
    if(f.length)s+='<p style="margin:0">Enthaltene Fälle: '+esc(f.join(', '))+'</p>';
    return s;
  }

  /* Passwort der laufenden Sitzung. Nur im Arbeitsspeicher, bewusst NICHT in
     localStorage/IndexedDB — sonst läge der Schlüssel neben dem Schloss. Zweck:
     Der Snapshot wird beim Öffnen einmal aufgeschlossen, und die Rückgabedatei aus
     Etappe 3 wird ohne weitere Nachfrage mit demselben Passwort verschlossen. */
  var gemerkt=null;

  /* ---------- Öffnen mit Nachfrage ----------
     Falsches Passwort führt zurück in die Schleife — KEIN stiller Abbruch. Nur ein
     ausdrückliches „Abbrechen" beendet den Vorgang, und dann mit einem Fehler, der
     `adAbbruch` trägt, damit der Aufrufer einen zweiten Versuch anbieten kann. */
  async function oeffnen(h,opt){
    if(!h||h.enc!=='aes-gcm-256')return h;
    opt=opt||{};
    if(!subtle())throw new Error(KEIN_CRYPTO);

    /* Bekanntes Passwort zuerst versuchen: Beim Rückweg wird dieselbe Hülle mehrfach
       gelesen; ohne das käme bei jedem Zwischenstand eine neue Abfrage. */
    if(gemerkt!=null){
      try{ return await entschluesseln(h,gemerkt); }
      catch(e){ if(!(e&&e.adPasswortFalsch))throw e; gemerkt=null; }
    }
    /* Fest übergebenes Passwort (Prüfpfad, automatisierte Abläufe): Fehler durchreichen,
       nicht in eine Dialogschleife laufen, die es dort gar nicht gibt. */
    if(opt.passwort!=null){
      var r=await entschluesseln(h,opt.passwort);
      gemerkt=String(opt.passwort);
      return r;
    }

    var fehler='';
    for(;;){
      var pw=await passwortFrage({titel:opt.titel||'Diese Datei ist verschlüsselt',
                                  text:opt.text||kopfText(h), fehler:fehler,
                                  okText:opt.okText||'Datei öffnen'});
      if(pw===null){
        var ab=new Error((opt.abbruchText||'Ohne das Passwort lassen sich die Daten dieser Datei nicht öffnen.')
          +' Das Passwort steht nirgends in der Datei — es gibt keinen Weg daran vorbei.');
        ab.adAbbruch=true;
        throw ab;
      }
      try{ var offen=await entschluesseln(h,pw); gemerkt=pw; return offen; }
      catch(e){
        if(e&&e.adPasswortFalsch){ fehler=e.message; continue; }
        throw e;
      }
    }
  }

  window.__adKrypto={
    ITER:ITER,
    verfuegbar:function(){return !!subtle();},
    verschluesseln:verschluesseln,
    entschluesseln:entschluesseln,
    oeffnen:oeffnen,
    passwortFrage:passwortFrage,
    kopfText:kopfText,
    passwort:function(){return gemerkt;},
    merken:function(p){gemerkt=(p==null?null:String(p));},
    /* für die Prüfung erreichbar — die kanonische Form ist der Angelpunkt der
       Kopf-Authentifizierung und muss einzeln nachweisbar sein */
    kanon:kanon
  };
})();
