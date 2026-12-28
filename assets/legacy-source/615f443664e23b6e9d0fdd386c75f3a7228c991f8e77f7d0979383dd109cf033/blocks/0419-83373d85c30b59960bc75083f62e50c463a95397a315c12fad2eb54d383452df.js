
/* ============================================================================
   AUSSENDIENST — E-MAIL OFFLINE
   ----------------------------------------------------------------------------
   Zwei Hälften, die nie gleichzeitig laufen:

   (A) IM BÜRO  `__adMailSammeln()` holt Konten, Ordner, Nachrichten samt Text
       und Anhängen vom Server und legt sie in den Schnappschuss.

   (B) UNTERWEGS  `__adMailOffline()` beantwortet `/api/mailbox/*` aus genau
       diesen Daten. Abgefangen wird auf `fetch`-Ebene, weil dort ALLE 100
       Aufrufstellen zusammenlaufen (`api()` ist der Trichter, `jpost()` geht
       durch ihn hindurch, dazu sieben direkte `fetch`). Das Mail-Modul selbst
       bleibt dadurch unverändert — es merkt nicht, dass kein Server da ist.

   WARUM NICHT DER VORHANDENE DEMO-ZWEIG: `mxDemoApi` endet mit `return {ok:true}`
   für alles Unbekannte. Ein Versand unterwegs hätte damit Erfolg gemeldet und die
   Mail verschluckt. Hier gilt das Gegenteil — was offline nicht geht, sagt das.
   ============================================================================ */
(function () {
  'use strict';

  var MAIL = '/api/mailbox';

  /* ---------------------------------------------------------------- Hilfen */
  function jsonHolen(pfad) {
    return fetch(pfad, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('Serverfehler ' + r.status);
      return r.json();
    });
  }
  function alsDataUrl(blob) {
    return new Promise(function (fertig, daneben) {
      var l = new FileReader();
      l.onload = function () { fertig(String(l.result)); };
      l.onerror = function () { daneben(new Error('Anhang nicht lesbar.')); };
      l.readAsDataURL(blob);
    });
  }
  function anhangSchluessel(accId, ordner, uid, idx) {
    return accId + '|' + ordner + '|' + uid + '|' + idx;
  }

  /* ======================================================================
     (A) SAMMELN — läuft nur online, im Büro
     ====================================================================== */
  window.__adMailSammeln = async function (opt, melden) {
    opt = opt || {};
    var wochen = Math.max(1, +opt.wochen || 4);
    var mitAnhang = opt.anhaenge !== false;
    var anhangDeckel = (+opt.maxAnhangMB || 5) * 1024 * 1024;
    /* Der Server deckelt die Nachrichtenliste hart bei 100 je Ordner (mailbox-routes) -
       mehr anzufordern taeuscht nur. Nutzerentscheid 30.08.2026: die neuesten 100 je
       Ordner reichen unterwegs; der Erstell-Dialog sagt das dazu. */
    var proOrdner = Math.max(1, Math.min(100, +opt.proOrdner || 100));
    melden = melden || function () {};

    var grenze = Date.now() - wochen * 7 * 24 * 3600 * 1000;
    var daten = {
      konten: [], ordner: {}, nachrichten: [], anhaenge: {},
      entwuerfe: [], vorlagen: [], prefs: {}, postausgang: [], aktionen: [],
      erzeugtAm: new Date().toISOString(), fensterWochen: wochen
    };
    var bericht = { konten: 0, ordner: 0, nachrichten: 0, anhaenge: 0, uebersprungen: [], fehler: [] };

    /* --- Konten --- */
    melden('E-Mail: Konten werden gelesen …');
    var k = await jsonHolen(MAIL + '/accounts');
    daten.konten = (k && k.accounts) || [];
    /* Ordner-Auswahl aus dem Erstell-Dialog (Nutzerwunsch 30.08.2026): nur ein
       AUSDRUECKLICHES false laesst aus - Konten/Ordner ohne Eintrag reisen mit,
       damit zwischenzeitlich neu Angelegtes nicht still fehlt. */
    var wahl = opt.konten || null;
    function kontoErlaubt(id) { var e = wahl && wahl[id]; return !e || e.an !== false; }
    function ordnerErlaubt(id, pfad) {
      var e = wahl && wahl[id];
      if (!e) return true;
      if (e.an === false) return false;
      return !e.ordner || e.ordner[String(pfad)] !== false;
    }
    var abgewaehlt = daten.konten.filter(function (a) { return !kontoErlaubt(a.id); }).length;
    if (abgewaehlt) bericht.uebersprungen.push(abgewaehlt + ' Konto/Konten abgewählt');
    daten.konten = daten.konten.filter(function (a) { return kontoErlaubt(a.id); });
    bericht.konten = daten.konten.length;
    if (!daten.konten.length) { bericht.fehler.push(wahl ? 'Alle Mailkonten abgewählt.' : 'Kein Mailkonto eingerichtet.'); return { daten: daten, bericht: bericht }; }

    /* --- Beiwerk: Entwürfe, Vorlagen, Einstellungen --- */
    for (var quelle of [['drafts', 'entwuerfe'], ['templates', 'vorlagen'], ['prefs', 'prefs']]) {
      try {
        var r = await jsonHolen(MAIL + '/' + quelle[0]);
        daten[quelle[1]] = r[quelle[0]] || r[Object.keys(r)[0]] || (quelle[0] === 'prefs' ? {} : []);
      } catch (e) { bericht.fehler.push(quelle[0] + ': ' + (e.message || e)); }
    }

    /* --- Je Konto: Ordner, dann Nachrichten, dann Inhalte --- */
    for (var acc of daten.konten) {
      var basis = MAIL + '/accounts/' + encodeURIComponent(acc.id);
      var ordner = [];
      try {
        var fo = await jsonHolen(basis + '/folders');
        ordner = (fo && fo.folders) || [];
      } catch (e) { bericht.fehler.push(acc.label + ' – Ordner: ' + (e.message || e)); continue; }
      /* Abgewählte Ordner reisen GAR nicht mit - auch nicht als leere Hülle, sonst sähe
         der Ordnerbaum unterwegs nach "hier ist nichts" aus statt nach "nicht dabei". */
      ordner = ordner.filter(function (f) { return ordnerErlaubt(acc.id, f.path); });
      daten.ordner[acc.id] = ordner;
      bericht.ordner += ordner.length;

      for (var i = 0; i < ordner.length; i++) {
        var f = ordner[i];
        melden('E-Mail: ' + (acc.label || acc.email) + ' – ' + (f.name || f.path) + ' (' + (i + 1) + '/' + ordner.length + ') …');
        var liste = [];
        try {
          var lm = await jsonHolen(basis + '/messages?folder=' + encodeURIComponent(f.path) + '&limit=' + proOrdner);
          liste = (lm && lm.messages) || [];
        } catch (e) { bericht.fehler.push((f.name || f.path) + ': ' + (e.message || e)); continue; }

        /* Zeitfenster: nur was jung genug ist reist mit. */
        liste = liste.filter(function (m) {
          var t = Date.parse(m.date || '');
          return isNaN(t) ? true : t >= grenze;
        });

        for (var e2 = 0; e2 < liste.length; e2++) {
          var kopf = liste[e2];
          if (e2 % 10 === 0) melden('E-Mail: ' + (f.name || f.path) + ' – Nachricht ' + (e2 + 1) + '/' + liste.length + ' …');
          var voll = null;
          try {
            var vm = await jsonHolen(basis + '/message?folder=' + encodeURIComponent(f.path) + '&uid=' + encodeURIComponent(kopf.uid));
            voll = vm && vm.message;
          } catch (e3) { bericht.fehler.push('Nachricht ' + kopf.uid + ': ' + (e3.message || e3)); }
          /* Kopfdaten der Liste behalten (seen/flagged/preview stehen nur dort). */
          var satz = Object.assign({}, kopf, voll || {}, { __acc: acc.id, __folder: f.path });
          daten.nachrichten.push(satz);
          bericht.nachrichten++;

          if (mitAnhang && Array.isArray(satz.attachments)) {
            for (var a = 0; a < satz.attachments.length; a++) {
              var an = satz.attachments[a];
              if ((an.size || 0) > anhangDeckel) {
                bericht.uebersprungen.push((an.filename || 'Anhang') + ' (' + Math.round((an.size || 0) / 1048576) + ' MB)');
                an.__zuGross = true;
                continue;
              }
              try {
                var res = await fetch(basis + '/attachment?folder=' + encodeURIComponent(f.path) +
                  '&uid=' + encodeURIComponent(kopf.uid) + '&idx=' + an.index, { credentials: 'same-origin' });
                if (!res.ok) throw new Error('Serverfehler ' + res.status);
                daten.anhaenge[anhangSchluessel(acc.id, f.path, kopf.uid, an.index)] = await alsDataUrl(await res.blob());
                bericht.anhaenge++;
              } catch (e4) { bericht.uebersprungen.push((an.filename || 'Anhang') + ': ' + (e4.message || e4)); an.__fehlt = true; }
            }
          }
        }
      }
    }
    return { daten: daten, bericht: bericht };
  };

  /* D16: Falldateien des Dokumentenspeichers einsammeln - Nur-Lesen-Kopien je Fall,
     Zeitraumfilter ueber die letzte Aenderung. Grosse Bestaende fragen einmal nach. */
  window.__adDokSammeln = async function (zeitraum, faelle, melden) {
    const bericht = { dateien: 0, bytes: 0, fehler: [] };
    const daten = {};
    async function sha256(bytes){
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
    }
    let grenze = '';
    if (zeitraum !== 'alle') {
      const g = new Date(Date.now() - Number(zeitraum) * 86400000);
      grenze = g.getFullYear() + '-' + String(g.getMonth() + 1).padStart(2, '0') + '-' + String(g.getDate()).padStart(2, '0');
    }
    const plan = [];
    for (const f of (faelle || [])) {
      try {
        const r = await fetch('/api/documents/ordner-dateien?area=case&caseId=' + encodeURIComponent(f.id), { credentials: 'same-origin' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const liste = (j.files || []).filter(x => !grenze || String(x.updatedAt || '').slice(0, 10) >= grenze);
        if (liste.length) plan.push({ fall: f, liste });
      } catch (e) { bericht.fehler.push((f.label || f.id) + ': ' + (e.message || e)); }
    }
    const summe = plan.reduce((a, p) => a + p.liste.reduce((b, x) => b + (x.size || 0), 0), 0);
    if (summe > 250 * 1048576 && !confirm('Die Falldateien sind zusammen ' + Math.round(summe / 1048576) + ' MB groß - die Außendienstdatei wird entsprechend schwer. Trotzdem mitnehmen?')) {
      bericht.fehler.push('Übersprungen: vom Nutzer wegen Größe (' + Math.round(summe / 1048576) + ' MB) abgewählt.');
      return { daten: {}, bericht };
    }
    let n = 0;
    const gesamt = plan.reduce((a, p) => a + p.liste.length, 0);
    for (const p of plan) {
      const ziel = { label: p.fall.label || '', dateien: [] };
      for (const x of p.liste) {
        n++;
        if (melden && n % 5 === 1) melden('Falldateien: ' + n + ' von ' + gesamt + ' …');
        try {
          const r = await fetch('/api/documents/files/' + encodeURIComponent(x.id), { credentials: 'same-origin' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const buffer=await r.arrayBuffer();
          const buf = new Uint8Array(buffer);
          const actualSha=await sha256(buffer);
          if(!x.sha256)throw new Error('Prüfsumme fehlt im Inhaltsverzeichnis.');
          if(String(x.sha256).toLowerCase()!==actualSha)throw new Error('Prüfsumme stimmt nicht.');
          let b64 = '';
          for (let i2 = 0; i2 < buf.length; i2 += 32768) b64 += String.fromCharCode.apply(null, buf.subarray(i2, i2 + 32768));
          ziel.dateien.push({ name: x.name, pfad: x.pfad || '', mime: x.mimeType || '', size: x.size || 0, updatedAt: x.updatedAt || '', sha256:actualSha, dataBase64: btoa(b64) });
          bericht.dateien++; bericht.bytes += (x.size || 0);
        } catch (e) { bericht.fehler.push((p.fall.label||p.fall.id)+' / '+x.name + ': ' + (e.message || e)); }
      }
      if (ziel.dateien.length) daten[p.fall.id] = ziel;
    }
    return { daten, bericht };
  };
  window.__adDokumenteOffline = function (daten) {
    if (!daten || !Object.keys(daten).length) return false;
    window.__adDokumente = daten;
    return true;
  };

  /* ======================================================================
     (B) OFFLINE BEANTWORTEN — läuft nur in der Außendienst-Datei
     ====================================================================== */
  window.__adMailOffline = function (daten) {
    if (!daten || !daten.konten || !daten.konten.length) return false;
    daten.postausgang = daten.postausgang || [];
    daten.aktionen = daten.aktionen || [];
    window.__adMailDaten = daten;

    var echt = window.fetch.bind(window);

    function antwort(objekt, status) {
      return new Response(JSON.stringify(objekt), {
        status: status || 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    function fehler(text) { return antwort({ error: text }, 400); }

    /* Listenform einer Nachricht: ohne Text und Anhänge, sonst wird die Liste riesig. */
    function alsZeile(m) {
      var c = Object.assign({}, m);
      delete c.html; delete c.text; delete c.attachments;
      return c;
    }
    function nachrichtenVon(accId, ordner) {
      return daten.nachrichten.filter(function (m) {
        return String(m.__acc) === String(accId) && String(m.__folder) === String(ordner);
      });
    }
    function finde(accId, ordner, uid) {
      return daten.nachrichten.find(function (m) {
        return String(m.__acc) === String(accId) && String(m.__folder) === String(ordner) && String(m.uid) === String(uid);
      }) || daten.nachrichten.find(function (m) { return String(m.uid) === String(uid); });
    }
    function merken(art, inhalt) {
      daten.aktionen.push(Object.assign({ art: art, wann: new Date().toISOString() }, inhalt));
      if (typeof window.__adMailGeaendert === 'function') window.__adMailGeaendert();
    }

    async function beantworten(pfad, opts) {
      var methode = ((opts && opts.method) || 'GET').toUpperCase();
      var ohneQuery = pfad.split('?')[0];
      var q = new URLSearchParams(pfad.split('?')[1] || '');
      var koerper = {};
      try { if (opts && opts.body && typeof opts.body === 'string') koerper = JSON.parse(opts.body); } catch (_e) {}

      var accTreffer = /\/accounts\/([^/?]+)/.exec(ohneQuery);
      var accId = accTreffer ? decodeURIComponent(accTreffer[1]) : '';

      /* ---- Bestandslisten ---- */
      if (ohneQuery === MAIL + '/accounts' && methode === 'GET') return antwort({ accounts: daten.konten });
      if (ohneQuery === MAIL + '/drafts' && methode === 'GET') return antwort({ drafts: daten.entwuerfe });
      if (ohneQuery === MAIL + '/templates' && methode === 'GET') return antwort({ templates: daten.vorlagen });
      if (ohneQuery === MAIL + '/prefs' && methode === 'GET') return antwort({ prefs: daten.prefs || {} });
      if (ohneQuery === MAIL + '/rules' && methode === 'GET') return antwort({ rules: [] });
      if (ohneQuery === MAIL + '/snoozes' && methode === 'GET') return antwort({ snoozes: [] });

      /* ---- Ordner mit Zählern ---- */
      if (/\/folders$/.test(ohneQuery) && methode === 'GET') {
        var liste = (daten.ordner[accId] || []).map(function (f) {
          var drin = nachrichtenVon(accId, f.path);
          return Object.assign({}, f, {
            total: drin.length,
            unseen: drin.filter(function (m) { return !m.seen; }).length
          });
        });
        return antwort({ folders: liste });
      }

      /* ---- Nachrichtenliste (mit Suche, Sortierung, Blättern) ---- */
      if ((/\/messages$/.test(ohneQuery) || /\/cache$/.test(ohneQuery)) && methode === 'GET') {
        var ordner = q.get('folder') || 'INBOX';
        var suche = (q.get('q') || '').toLowerCase();
        var l = nachrichtenVon(accId, ordner);
        if (suche) {
          l = l.filter(function (m) {
            return ((m.subject || '') + ' ' + ((m.from && m.from.name) || '') + ' ' +
              ((m.from && m.from.address) || '') + ' ' + (m.preview || '') + ' ' + (m.text || ''))
              .toLowerCase().indexOf(suche) >= 0;
          });
        }
        l = l.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
        var ab = +(q.get('offset') || 0), wieviel = +(q.get('limit') || 50);
        return antwort({ total: l.length, messages: l.slice(ab, ab + wieviel).map(alsZeile), cached: true });
      }

      /* ---- Eine Nachricht ---- */
      if (/\/message$/.test(ohneQuery) && methode === 'GET') {
        var m1 = finde(accId, q.get('folder') || 'INBOX', q.get('uid'));
        if (!m1) return fehler('Diese Nachricht ist nicht mitgereist – sie liegt außerhalb des gewählten Zeitfensters, jenseits der 100 neuesten ihres Ordners oder in einem abgewählten Ordner.');
        return antwort({ message: m1 });
      }

      /* ---- Anhang aus der eingebetteten Kopie ---- */
      if (/\/attachment$/.test(ohneQuery) && methode === 'GET') {
        var ord = q.get('folder') || 'INBOX', uid = q.get('uid'), idx = +(q.get('idx') || 0);
        var url = daten.anhaenge[anhangSchluessel(accId, ord, uid, idx)];
        if (!url) return fehler('Dieser Anhang ist nicht mitgereist (zu groß oder abgewählt).');
        var teile = /^data:([^;]*);base64,(.*)$/.exec(url);
        if (!teile) return fehler('Der eingebettete Anhang ist beschädigt.');
        var roh = atob(teile[2]), puffer = new Uint8Array(roh.length);
        for (var i2 = 0; i2 < roh.length; i2++) puffer[i2] = roh.charCodeAt(i2);
        var mm = finde(accId, ord, uid);
        var name = (mm && mm.attachments && mm.attachments[idx] && mm.attachments[idx].filename) || ('anhang-' + (idx + 1));
        return new Response(puffer, {
          status: 200,
          headers: {
            'Content-Type': teile[1] || 'application/octet-stream',
            'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(name)
          }
        });
      }

      /* ---- Örtliche Änderungen: gelesen / markiert / verschoben ---- */
      if (/\/flags$/.test(ohneQuery)) {
        var mf = finde(accId, koerper.folder, koerper.uid);
        if (!mf) return fehler('Nachricht nicht gefunden.');
        if ('seen' in koerper) mf.seen = !!koerper.seen;
        if ('flagged' in koerper) mf.flagged = !!koerper.flagged;
        merken('flags', { konto: accId, ordner: mf.__folder, uid: mf.uid, seen: mf.seen, flagged: mf.flagged });
        return antwort({ ok: true });
      }
      if (/\/move$/.test(ohneQuery)) {
        var mv = finde(accId, koerper.folder, koerper.uid);
        if (!mv) return fehler('Nachricht nicht gefunden.');
        var von = mv.__folder;
        if (koerper.target) mv.__folder = koerper.target;
        merken('move', { konto: accId, uid: mv.uid, von: von, nach: mv.__folder });
        return antwort({ ok: true });
      }

      /* ---- Entwürfe: unterwegs frei bearbeitbar ---- */
      if (ohneQuery === MAIL + '/drafts' && methode === 'POST') {
        var id = koerper.id || ('ad-entwurf-' + Date.now() + '-' + Math.round(performance.now()));
        var vorhanden = daten.entwuerfe.findIndex(function (d) { return String(d.id) === String(id); });
        var satz = Object.assign({}, koerper, { id: id, updated_at: new Date().toISOString(), __ad: true });
        if (vorhanden >= 0) daten.entwuerfe[vorhanden] = satz; else daten.entwuerfe.push(satz);
        merken('entwurf', { id: id });
        return antwort({ ok: true, id: id });
      }
      if (/\/drafts\/[^/]+$/.test(ohneQuery) && methode === 'DELETE') {
        var dId = decodeURIComponent(ohneQuery.split('/').pop());
        daten.entwuerfe = daten.entwuerfe.filter(function (d) { return String(d.id) !== dId; });
        merken('entwurf-weg', { id: dId });
        return antwort({ ok: true });
      }

      /* ---- VERSAND: geht offline nicht und tut auch nicht so ----
         Die Mail wandert in den Postausgang und reist im Rückgabe-Paket mit.
         Die Antwort trägt `offline:true`, damit die Oberfläche es benennen kann. */
      if (/\/send$/.test(ohneQuery) && methode === 'POST') {
        var brief = Object.assign({}, koerper, {
          id: 'ad-post-' + Date.now() + '-' + daten.postausgang.length,
          konto: accId,
          angelegtAm: new Date().toISOString()
        });
        daten.postausgang.push(brief);
        merken('postausgang', { id: brief.id, betreff: brief.subject || '' });
        return antwort({
          ok: true, offline: true, queued: true, id: brief.id,
          hinweis: 'Ohne Internet kann nicht gesendet werden. Die Nachricht liegt im Außendienst-Postausgang und wird mit der Rückgabedatei ins Büro gebracht.'
        });
      }

      /* ---- Was der Server tun müsste: ehrlich ablehnen ---- */
      if (/\/(folders|folder-move|folder-rename|folder-delete|message-delete|label|snooze|autoreply|color|test|order)$/.test(ohneQuery)
        || methode === 'PUT' || methode === 'DELETE'
        || (methode === 'POST' && /\/accounts$/.test(ohneQuery))) {
        return fehler('Das geht nur im Büro mit Serververbindung — unterwegs bleibt das Postfach lesend.');
      }

      /* Unbekannt: NICHT stillschweigend „ok" melden. */
      return fehler('Offline nicht verfügbar: ' + ohneQuery);
    }

    window.fetch = function (eingabe, opts) {
      var pfad = typeof eingabe === 'string' ? eingabe : (eingabe && eingabe.url) || '';
      if (pfad.indexOf(MAIL) >= 0) {
        var o = opts || {};
        if (eingabe && typeof eingabe !== 'string' && eingabe.method) o = Object.assign({ method: eingabe.method }, opts);
        return beantworten(pfad.slice(pfad.indexOf(MAIL)), o)
          .catch(function (e) { return antwort({ error: String((e && e.message) || e) }, 500); });
      }
      return echt(eingabe, opts);
    };

    /* Der Nachrichten-Push des Servers existiert offline nicht — die stille
       Dauerschleife eines scheiternden EventSource wäre nur Last. */
    try {
      if (window.EventSource) {
        var EchtES = window.EventSource;
        window.EventSource = function (url) {
          if (String(url).indexOf(MAIL) >= 0) {
            return { close: function () {}, addEventListener: function () {}, removeEventListener: function () {}, readyState: 2 };
          }
          return new EchtES(url);
        };
      }
    } catch (_e) {}

    return true;
  };
})();
