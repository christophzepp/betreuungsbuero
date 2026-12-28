
/* ===== Dokumente-Modul, Etappe D2 (Nutzerauftrag 2026-07-25, nach Mockup v3) =====
   Zentraler Datei-Explorer gegen /api/documents (D1): virtueller Ordnerbaum je Fall/Büro,
   Blobs auf dem Server. Suchleiste ZUOBERST (Name filtert live, Volltext fragt den
   FTS-Index ab; KI-Antwort folgt in D5), klappbarer Baum mit Unterordnern (Zustand je
   Nutzer am SERVER via /api/documents/prefs, localStorage nur Rückfall), Drag & Drop
   (Dateien/Ordner verschieben, Papierkorb-Drop = Löschen, Finder-Dateien = Upload-Banner),
   „…"-Menü je Datei, Papierkorb mit 30-Tage-Auslauf, Sortierung über 4 Spalten,
   Kachelansicht, Einstellungen mit Speicherort (büroweit + je Fall, D1-Config).
   NUR Online-Modus (Server-Speicher). Leseansicht/Annotationen = D4, OCR-Warteschlange +
   KI-Suche = D5, Verbindungen = D6, WebDAV = D7 - ehrlich beschriftet statt vorgetäuscht. */
(function(){
'use strict';

/* ---------- Stil (injiziert, Muster mailx: Modal wächst solange .dok-app drinsteckt) ---------- */
var CSS=''
+'#modal .modal-box:has(.dok-app),#modal .modal-box:has(.dok-lese){width:min(1560px,97vw);max-width:none;height:min(950px,95vh);max-height:95vh}'
+'#modal #modalBody:has(.dok-app),#modal #modalBody:has(.dok-lese){flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;position:relative}'
+'#modal:has(.dok-lese.dok-lvoll){padding:0}'
+'#modal .modal-box:has(.dok-lese.dok-lvoll){width:100vw;max-width:none;height:100vh;max-height:none;border-radius:0;padding:0}'
+'#modal .modal-box:has(.dok-lese.dok-lvoll)>h2,#modal .modal-box:has(.dok-lese.dok-lvoll)>.modal-actions{display:none}'
+'#modal #modalBody:has(.dok-lese.dok-lvoll){padding:0}'
+'.dok-app{flex:1;min-height:0;display:grid;grid-template-columns:252px minmax(0,1fr);border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff;font-size:13px}'
+'.dok-app,.dok-app *{box-sizing:border-box}'
+'.dok-baum{border-right:1px solid var(--line);overflow:auto;padding:10px 8px;background:#fbfdfe;min-height:0}'
+'.dok-bh{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#5a6b7a;margin:4px 2px 6px;display:flex;align-items:center;gap:4px;cursor:pointer;border-radius:6px;padding:2px 4px}'
+'.dok-bh:hover{background:#f0f5fa}'
+'.dok-chev{width:14px;flex:0 0 auto;display:inline-flex;justify-content:center;color:#8aa2b8;font-size:10px;cursor:pointer}'
+'.dok-o{display:flex;align-items:center;gap:7px;padding:5px 8px;border-radius:7px;cursor:pointer;color:var(--ink)}'
+'.dok-o:hover{background:#f0f5fa}'
+'.dok-o.akt{background:var(--blue-soft);box-shadow:inset 3px 0 0 var(--blue);font-weight:600}'
+'.dok-o.dropziel,.dok-bh.dropziel,.dok-kachel.dropziel,.dok-tisch tr.dropziel{background:#dcebf7;box-shadow:inset 0 0 0 2px var(--blue)}'
+'.dok-o .lbl{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
+'.dok-o .anz{margin-left:auto;font-size:11px;color:#5a6b7a;background:#eef2f6;border-radius:8px;padding:0 7px;flex:0 0 auto}'
+'.dok-o.kind{margin-left:20px}'
+'.dok-o svg{flex:0 0 auto;color:#8aa2b8;width:15px;height:15px}'
+'.dok-mitte{display:flex;flex-direction:column;min-width:0;min-height:0;position:relative}'
+'.dok-kopf{display:flex;gap:8px;align-items:center;padding:9px 12px;border-bottom:1px solid var(--line);flex-wrap:wrap;background:#fff}'
+'.dok-kopf select{font:inherit;font-size:12.5px;padding:0 8px;border:1px solid #aebcc7;border-radius:7px;max-width:340px;height:29px}'
+'.dok-such{display:flex;gap:7px;align-items:center;margin:9px 12px 2px;background:#fff;border:1px solid var(--line);border-radius:9px;padding:6px 8px}'
+'.dok-such input{flex:1;font:inherit;font-size:13px;padding:5px 9px;border:1px solid #aebcc7;border-radius:7px;min-width:110px}'
+'.dok-seg{display:flex;border:1px solid #bdd0df;border-radius:8px;overflow:hidden;flex:0 0 auto;height:29px;align-items:stretch}'
+'.dok-seg button{border:0;background:#fff;color:var(--blue);padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer}'
+'.dok-seg button+button{border-left:1px solid #bdd0df}'
+'.dok-seg button.an{background:var(--blue);color:#fff}'
+'.dok-such select{font:inherit;font-size:12px;padding:0 7px;border:1px solid #aebcc7;border-radius:7px;height:29px}'
+'.dok-such .los{border:0;background:var(--blue);color:#fff;border-radius:7px;padding:0 13px;font-weight:700;cursor:pointer;font-size:12.5px;height:29px}'
+'.dok-such .zu{border:0;background:none;color:#5a6b7a;cursor:pointer;font-size:15px}'
+'.dok-wz{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:7px 12px 6px}'
+'.dok-btn{border:1px solid #bdd0df;background:#fff;color:var(--blue);border-radius:7px;padding:5px 10px;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:6px}'
+'.dok-btn:hover{background:var(--blue-soft)}'
+'.dok-btn:disabled{opacity:.42;cursor:default}'
+'.dok-btn.pri{background:var(--blue);border-color:var(--blue);color:#fff}'
+'.dok-btn.an{background:var(--blue);border-color:var(--blue);color:#fff}'
+'.dok-trenn{width:1px;height:20px;background:var(--line);margin:0 3px}'
+'.dok-pfad{display:flex;align-items:center;gap:9px;padding:1px 12px 7px;font-size:12.5px;color:#5a6b7a;flex-wrap:wrap}'
+'.dok-pfad b{color:var(--ink)}'
+'.dok-chip{font-size:11px;background:#eef2f6;border:1px solid var(--line);border-radius:9px;padding:1px 8px;white-space:nowrap}'
+'.dok-lauf{flex:1 1 auto;overflow:auto;padding:0 12px 12px;min-height:0}'
+'table.dok-tisch{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden;font-size:13px}'
+'.dok-tisch thead th{position:sticky;top:0;z-index:2;background:#fafcfe;border-bottom:1px solid var(--line);text-align:left;font-weight:600;color:#5a6b7a;padding:7px 9px;font-size:12px;white-space:nowrap}'
+'.dok-tisch thead th.srt{cursor:pointer}'
+'.dok-tisch thead th.srt:hover{color:var(--blue)}'
+'.dok-tisch td{border-bottom:1px solid #eef2f6;padding:6px 9px;vertical-align:middle}'
+'.dok-tisch td.tdn{max-width:0;width:99%}'
+'.dok-tisch tbody tr{cursor:pointer}'
+'.dok-tisch tbody tr:hover{background:#f6fafd}'
+'.dok-tisch tbody tr.gw{background:var(--blue-soft)}'
+'.dok-tisch tr:last-child td{border-bottom:0}'
+'.dok-dn{display:flex;align-items:center;gap:8px;font-weight:600;min-width:0}'
+'.dok-dn .dt{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
+'.dok-typ{width:25px;height:31px;border-radius:4px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;font-size:8.5px;font-weight:800;color:#fff;background:#5a6b7a}'
+'.dok-typ svg{display:block;width:17px;height:17px;stroke:currentColor}'
+'.dok-typ.pdf{background:#b3402e}.dok-typ.doc{background:#2b5797}.dok-typ.img{background:#3f9d5a}.dok-typ.xls{background:#1d6f42}.dok-typ.video{background:#7c3aed}.dok-typ.audio{background:#c2410c}'
+'.dok-ocr{font-size:10.5px;background:#fdf0e6;border:1px solid #ecd2b0;color:#8a5a2b;border-radius:8px;padding:0 7px;font-weight:600;white-space:nowrap}'
+'.dok-ocr.ok{background:#eef7ef;border-color:#bfdec4;color:#2c6b3a}'
+'.dok-ann{font-size:11px;background:#fdf0e6;color:#8a5a2b;border-radius:8px;padding:0 7px;white-space:nowrap}'
+'.dok-schnell{padding:6px 8px;border-bottom:1px solid var(--line);font-size:12.5px}'
+'.dok-schnell b{display:block;color:#5a6b7a;font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin:4px 0 2px}'
+'.dok-schnell .eintrag{display:flex;align-items:center;gap:4px;padding:2px 4px;border-radius:6px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
+'.dok-schnell .eintrag:hover{background:#eef4fa}'
+'.dok-kachel .kt img{width:100%;height:100%;object-fit:cover;border-radius:inherit}'
+'.dok-wz{flex-wrap:wrap}'
+'.dok-brot{padding:4px 8px 0;font-size:12px;color:#5a6b7a;display:flex;flex-wrap:wrap;gap:4px;align-items:center;min-height:16px}'
+'.dok-brot a{cursor:pointer;color:var(--blue)}.dok-brot a:hover{text-decoration:underline}.dok-brot .tr{color:#98a5b0;margin:0 2px}'
+'.dok-rename{font:inherit;padding:1px 4px;border:1px solid var(--blue2);border-radius:5px;min-width:180px}'
+'.dok-filter{font-size:12px;padding:2px 4px;border:1px solid #cdd9e3;border-radius:7px;background:#fff;color:#3d4c5a}'
+'#dokPanel{position:absolute;top:0;right:0;bottom:0;width:252px;background:#fbfdff;border-left:1px solid var(--line);padding:10px 12px;overflow:auto;z-index:5;box-shadow:-4px 0 12px rgba(20,40,60,.05)}'
+'#dokPanel .z{font-size:12.5px;margin-top:8px;line-height:1.5;word-break:break-word}#dokPanel>b{display:block;margin:2px 0 4px;line-height:1.35}#dokPanel .z a{white-space:nowrap}#dokPanel a{cursor:pointer;color:var(--blue)}#dokPanel a:hover{text-decoration:underline}'
+'.dok-mitte{position:relative}'
+'.dok-tagp{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:3px;vertical-align:baseline;cursor:pointer;border:1px solid rgba(0,0,0,.12)}'
+'.dok-mehr{border:1px solid transparent;background:none;border-radius:7px;width:26px;height:24px;cursor:pointer;color:#5a6b7a;font-weight:700}'
+'.dok-mehr:hover{border-color:#bdd0df;background:#f0f5fa;color:var(--blue)}'
+'.dok-fuss{padding:6px 3px 0;font-size:12px;color:#5a6b7a;display:flex;gap:14px}'
+'.dok-kacheln{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:11px}'
+'.dok-kachel{background:#fff;border:1px solid var(--line);border-radius:10px;padding:11px 9px;text-align:center;cursor:pointer;position:relative}'
+'.dok-kachel:hover{background:#f6fafd}'
+'.dok-kachel.gw{border-color:var(--blue);box-shadow:0 0 0 1.5px var(--blue);background:var(--blue-soft)}'
+'.dok-kachel .kt{width:54px;height:70px;margin:2px auto 7px;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:10px}'
+'.dok-kachel .kt svg{display:block;width:31px;height:31px;stroke:currentColor}'
+'.dok-kachel .kn{font-size:12px;font-weight:600;line-height:1.3;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}'
+'.dok-kachel small{color:#5a6b7a;font-size:11px}'
+'.dok-kachel .dok-mehr{position:absolute;top:4px;right:4px}'
+'.dok-leer{padding:26px;text-align:center;color:#5a6b7a;font-size:13px}'
+'.dok-leer .dok-btn{margin:8px 4px 0}'
+'#dokDropBanner{position:absolute;left:12px;right:12px;top:8px;z-index:40;display:none;align-items:center;justify-content:center;gap:8px;padding:18px;border:2px dashed var(--blue);border-radius:10px;background:#eaf1f8f0;color:var(--blue);font-weight:700;font-size:14px;pointer-events:none}'
+'#dokDropBanner.an{display:flex}'
+'#dokDropBanner.gesperrt{border-color:#c65b4a;color:#a63a3a;background:#fdececf0}'
+'.dok-pop{position:fixed;z-index:2147483000;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 14px 40px #0003;padding:5px;min-width:220px;font-size:13px}'
+'.dok-pop button{display:flex;width:100%;text-align:left;border:0;background:none;border-radius:7px;padding:7px 10px;cursor:pointer;font:inherit;color:var(--ink);gap:8px;align-items:center}'
+'.dok-pop button:hover{background:var(--blue-soft);color:var(--blue)}'
+'.dok-pop button.rot{color:#a63a3a}'
+'.dok-pop button.rot:hover{background:#fdecec;color:#a63a3a}'
+'.dok-pop button:disabled{opacity:.45;cursor:default}'
+'.dok-pop .sep{height:1px;background:var(--line);margin:4px 6px}'
+'.dok-pop svg{width:14px;height:14px;flex:0 0 auto;color:#8aa2b8}'
+'.dok-pop .kopf{font-size:11px;color:#5a6b7a;padding:5px 10px 3px;text-transform:uppercase;letter-spacing:.05em}'
+'.dok-dlg-hg{position:fixed;inset:0;z-index:2147482999;background:#16283a66;display:flex;align-items:center;justify-content:center}'
+'.dok-dlg{background:#fff;border-radius:12px;box-shadow:0 20px 70px #0004;padding:18px 20px;width:min(640px,92vw);max-height:88vh;overflow:auto;font-size:13px}'
+'.dok-dlg h3{margin:0 0 4px;color:var(--blue);font-size:16px}'
+'.dok-dlg .unter{color:#5a6b7a;font-size:12.5px;margin:0 0 12px}'
+'.dok-karte{border:1px solid var(--line);border-radius:9px;padding:10px 12px;margin:8px 0}'
+'.dok-karte b{font-size:13px}'
+'.dok-karte p{margin:3px 0 6px;font-size:12.5px;color:#5a6b7a}'
+'.dok-karte input{font:inherit;font-size:12.5px;padding:5px 8px;border:1px solid #aebcc7;border-radius:6px;width:100%}'
+'.dok-code{font-family:ui-monospace,monospace;background:#f1f5f9;border:1px dashed #aebcc7;border-radius:7px;padding:2px 8px;font-size:12px;overflow-wrap:anywhere}'
+'.dok-dlg-fuss{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}'
+'.dok-fund{background:#fff;border:1px solid var(--line);border-radius:10px;padding:11px 13px;margin:0 0 9px}'
+'.dok-fund .fk{display:flex;gap:9px;align-items:center;font-size:12.5px;color:#5a6b7a;flex-wrap:wrap}'
+'.dok-fund .fk b{color:var(--ink)}'
+'.dok-fund .fs{margin:6px 0;font-size:13px}'
+'.dok-fund mark{background:#fef08a;padding:0 2px;border-radius:2px}'
+'.dok-hinweis{font-size:12px;color:#5a6b7a;margin:6px 0}'
+'.dok-lade{color:#5a6b7a;font-size:13px;padding:12px 4px;display:flex;align-items:center;gap:7px}'
+'.dok-ic{width:14px;height:14px;flex:0 0 auto}'
+'.dok-ann{display:inline-flex;align-items:center;gap:3px}'
+'.dok-ann .dok-ic{width:11px;height:11px}'
+'.dok-chip{display:inline-flex;align-items:center;gap:5px}'
+'.dok-chip .dok-ic{width:12px;height:12px}'
+'#dokDropBanner .dok-ic{width:17px;height:17px}'
+'.dok-lock .dok-ic{width:11px;height:11px;color:#8aa2b8}'
+'.dok-bc{cursor:pointer}'
+'.dok-bc:hover{text-decoration:underline;color:var(--blue)}'
+'.dok-lese{flex:1;min-height:0;display:grid;grid-template-columns:225px minmax(0,1fr) 275px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff;font-size:13px}'
+'.dok-lese,.dok-lese *{box-sizing:border-box}'
+'.dok-lese.dok-lvoll{grid-template-columns:minmax(0,1fr);border:0;border-radius:0}'
+'.dok-lese.dok-lvoll>.dok-ldocs,.dok-lese.dok-lvoll>.dok-lnotizen{display:none}'
+'.dok-ldocs{border-right:1px solid var(--line);overflow:auto;padding:10px 8px;background:#fbfdfe;min-height:0}'
+'.dok-ld{padding:6px 9px;border-radius:7px;font-size:12.5px;cursor:pointer;margin-bottom:2px}'
+'.dok-ld:hover{background:#f0f5fa}'
+'.dok-ld b{display:block;word-break:break-word;font-weight:600}'
+'.dok-ld small{color:#5a6b7a}'
+'.dok-lmitte{display:flex;flex-direction:column;min-width:0;min-height:0}'
+'.dok-lkopf{display:flex;gap:4px 7px;align-items:center;padding:5px 12px;border-bottom:1px solid var(--line);flex-wrap:wrap;background:#fff}'
+'.dok-lkopf .titel{font-weight:700;font-size:13.5px}'
+'.dok-lkopf .sub{color:#5a6b7a;font-size:12px;margin-right:auto}'
+'.dok-lkopf .dok-vollbild{padding:5px 7px}'
+'.dok-farb{width:17px;height:17px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #b9c6d2;cursor:pointer;flex:0 0 auto}'
+'.dok-farb.an{box-shadow:0 0 0 2px var(--blue)}'
+'.dok-lauf2{flex:1;overflow:auto;min-height:0;padding:0 0 40px;background:#eef3f8;scroll-behavior:smooth}'
+'.dok-dlg:has(.dok-cfg-scroll){display:flex;flex-direction:column;overflow:hidden;padding:0}'
+'.dok-cfg-scroll{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:18px 20px 14px}.dok-cfg-scroll.dok-cfg-embed{flex:none;min-height:auto;max-height:none;overflow:visible;padding:2px 0 0}'
+'.dok-cfg-scroll>*{order:90;min-width:0;max-width:100%}'
+'.dok-cfg-scroll>h3{order:-3;margin-bottom:0}.dok-cfg-scroll>.unter{order:-2}'
+'.dok-cfg-scroll>.dok-karte{margin:0;box-sizing:border-box;overflow-wrap:anywhere}'
+'.cfg-sekt{font-size:11px;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:#41586b;border-bottom:1px solid var(--line);padding:18px 0 6px;margin:0 2px 2px;scroll-margin-top:64px}'
+'.dok-cfg-nav{order:-1;position:sticky;top:-18px;z-index:6;display:flex;gap:8px;flex-wrap:wrap;padding:8px 2px 10px;margin:0 -2px;background:#fff;border-bottom:1px solid var(--line)}'
+'.dok-cfg-embed .dok-cfg-nav{top:-16px}'
+'.dok-cfg-nav a{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:var(--blue);border:1px solid var(--line);border-radius:999px;padding:5px 13px;cursor:pointer;background:#fff;text-decoration:none;white-space:nowrap}'
+'.dok-cfg-nav a:hover{background:var(--blue-soft)}'
+'.dok-cfg-nav a.aktiv{background:var(--blue);border-color:var(--blue);color:#fff}'
+'.dok-cfg-nav a b{font-weight:800}'
+'.dok-cfg-nav .warnpunkt{width:8px;height:8px;border-radius:50%;background:#b3261e;display:none}'
+'.dok-cfg-nav .warnpunkt.an{display:inline-block}'
+'.dok-cfg-nav a.aktiv .warnpunkt{background:#ffb4a8}'
+'.dok-marke{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;white-space:nowrap}'
+'.dok-marke::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.85;flex:0 0 auto}'
+'.dok-marke.mb{background:#eef7ef;color:#237a3b;border:1px solid #cfe7d4}'
+'.dok-marke.mp{background:#eaf3fb;color:#25628f;border:1px solid #cadff0}'
+'.dok-marke.mg{background:#f3eefa;color:#6b4d95;border:1px solid #ddd0ee}'
+'.dok-cfg-grid{display:grid;grid-template-columns:1fr;gap:12px;min-width:0}'
+'.dok-cfg-grid>*{order:90;min-width:0;max-width:100%}'
+'.dok-cfg-grid>.dok-karte{margin:0;padding:13px 15px;border-radius:10px;transition:box-shadow .12s;overflow-wrap:anywhere;box-sizing:border-box}'
+'.dok-cfg-grid>.dok-karte:hover{box-shadow:0 2px 10px rgba(31,60,90,.09)}'
+'.dok-cfg-grid .dok-karte>b{font-size:14px;display:flex;align-items:center;gap:9px;flex-wrap:wrap}'
+'.dok-cfg-grid .dok-karte>p{max-width:80ch}'
+'.dok-bk-teil{font-size:11px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:#5a6b7a;margin:12px 0 4px}'
+'.dok-klappe{border:1px dashed #b9c6d2;border-radius:9px;margin-top:9px;padding:0}'
+'.dok-klappe>summary{cursor:pointer;font-size:12.5px;font-weight:700;color:var(--blue);padding:9px 13px;list-style-position:inside}'
+'.dok-klappe[open]{background:#fbfdfe}'
+'.dok-klappe[open]>summary{border-bottom:1px solid var(--line)}'
+'.dok-klappe>:not(summary){margin-left:13px;margin-right:13px}'
+'.dok-klappe>:last-child:not(summary){padding-bottom:11px}'
+'.dok-cfg-grid>.cfg-k12{order:1}.dok-cfg-grid>.cfg-k13{order:2}.dok-cfg-grid>.cfg-k14{order:3}'
+'.dok-cfg-grid>.cfg-k1{order:11}.dok-cfg-grid>.cfg-k10{order:12}.dok-cfg-grid>.cfg-k11{order:13}'
+'.dok-cfg-grid>.cfg-k8{order:21}.dok-cfg-grid>.cfg-k9{order:22}.dok-cfg-grid>.cfg-k7{order:23}.dok-cfg-grid>.cfg-k15{order:24}'
+'.dok-cfg-grid>.cfg-k6{order:31}'
+'.dok-cfg-grid>.cfg-k3{order:41}.dok-cfg-grid>.cfg-k4{order:42}.dok-cfg-grid>.cfg-k5{order:43}.dok-cfg-grid>.cfg-k16{order:44}.dok-cfg-grid>.cfg-k17{order:45}'
+'.dok-cfg-scroll label:has(>input[type=checkbox]){display:flex;align-items:center;gap:8px;flex-wrap:wrap}'
+'.dok-cfg-scroll input[type=checkbox]{margin:0;flex:0 0 auto;width:auto}'
+'.dok-cfg-scroll .dok-btn{min-height:26px}'
+'.dok-cfg-scroll .dok-karte select{min-width:150px}'
+'.dok-dlg:has(.dok-cfg-scroll)>.dok-dlg-fuss{flex:0 0 auto;margin:0;padding:12px 20px 14px;background:#fff;border-top:1px solid var(--line);border-radius:0 0 12px 12px}'
+'.dok-doksep{position:sticky;top:0;z-index:6;background:#e4edf5;border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:6px 14px;font-size:12.5px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}'
+'.dok-doksep small{color:#5a6b7a;margin-left:auto;white-space:nowrap}'
+'.dok-swrap{position:relative;width:var(--dokpw);margin:16px auto;background:#fff;box-shadow:0 8px 26px #00000018;border:1px solid #e2e9f0;overflow:hidden}'
+'.dok-swrap canvas,.dok-swrap img{display:block;width:100%}'
+'.dok-swrap .snr{position:absolute;right:8px;bottom:6px;color:#9db0c0;font-size:10.5px;background:#ffffffcc;border-radius:6px;padding:0 6px;z-index:3}'
+'.dok-swrap.blink{outline:3px solid var(--blue);outline-offset:-3px}'
+'.dok-lauf2[data-werk="kommentar"] .dok-swrap,.dok-lauf2[data-werk="marker"] .dok-swrap,.dok-lauf2[data-werk="stift"] .dok-swrap{cursor:crosshair;user-select:none;-webkit-user-select:none}'
+'.dok-ovpin{position:absolute;width:20px;height:20px;border-radius:50%;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px #0003;cursor:pointer;transform:translate(-50%,-50%);z-index:4}'
+'.dok-ovrect{position:absolute;opacity:.35;border-radius:2px;z-index:2;pointer-events:none}'
+'.dok-ovpath{position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none}'
+'.dok-ovlive{position:absolute;opacity:.35;background:#eab308;z-index:5;pointer-events:none}'
+'.dok-platz{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#8aa2b8;min-height:260px;padding:30px;text-align:center}'
+'.dok-lnotizen{border-left:1px solid var(--line);overflow:auto;padding:10px;background:#fbfdfe;min-height:0}'
+'.dok-nth{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#5a6b7a;margin:2px 2px 8px}'
+'.dok-nt{border-left:3px solid #e5c453;background:#fffbe9;border-radius:0 7px 7px 0;padding:6px 9px;margin:0 0 7px;font-size:12.5px;cursor:pointer}'
+'.dok-nt.z{border-left-color:#c65b4a;background:#fdf3f1}'
+'.dok-nt.m{border-left-color:#caa53d}'
+'.dok-nt b{font-size:11.5px}'
+'.dok-nt small{display:block;color:#5a6b7a}'
+'.dok-nt .lo{float:right;border:0;background:none;color:#a63a3a;cursor:pointer;font-size:13px}'
+'.dok-lai-host{flex:0 0 auto;min-width:0;border-top:1px solid var(--line);background:#fff}'
+'.dok-lai-host .mx-ai-bar{border-top:0}'
+'.dok-lai-host .mx-ai-log{height:min(250px,28vh)}'
+'.dok-lai-host .mx-ai-body{max-height:min(430px,49vh)}'
+'.dok-lai-host .mx-ai-case b{color:var(--blue);font-weight:600}'
+'.dok-lai-host .mx-ai-inputrow .dok-ai-reload{color:#8a97a1}'
+'.dok-lai-host .mx-ai-inputrow .dok-ai-reload:hover{color:var(--blue)}'
+'#dokAnnPop{position:fixed;z-index:2147483001;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 14px 40px #0003;padding:10px;width:262px;font-size:13px}'
+'#dokAnnPop textarea{width:100%;height:60px;font:inherit;font-size:12.5px;border:1px solid #aebcc7;border-radius:6px;padding:6px}'
+'#dokAnnPop .reihe{display:flex;gap:6px;justify-content:flex-end;margin-top:6px}'
+'.dok-aik{background:#fff;border:1px solid var(--line);border-left:4px solid var(--blue);border-radius:10px;padding:12px 14px;margin:0 0 12px}'
+'.dok-aikk{font-weight:700;color:var(--blue);font-size:13px;display:flex;gap:6px;align-items:center;margin-bottom:6px}'
+'.dok-aikt{font-size:13px;line-height:1.55}'
+'.dok-aikt p{margin:6px 0}'
+'.dok-aikt ul,.dok-aikt ol{margin:6px 0 6px 20px}'
+'.dok-zit{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;background:var(--blue-soft);border:1px solid #bdd0df;border-radius:9px;padding:1px 9px;color:var(--blue);margin:8px 6px 0 0;cursor:pointer}'
+'.dok-zit .dok-ic{width:11px;height:11px}'
+'.dok-ocr.kl{cursor:pointer}'
+'.dok-ocr.kl:hover{background:#fae5cf}'
+'.dok-mntrow{display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #eef2f6;font-size:12.5px}'
+'.dok-mntrow b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
+'.dok-mform{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}'
+'.dok-mform input{width:100%;font:inherit;font-size:12.5px;padding:5px 8px;border:1px solid #aebcc7;border-radius:6px}'
+'.dok-mform .voll{grid-column:1/-1}'
+'.dok-seg button{display:inline-flex;align-items:center;gap:5px}'
/* --- D34: schmales Fenster --- Umbruch statt Überlauf; der Baum wird zum Overlay. --- */
+'.dok-such{flex-wrap:wrap}'
+'.dok-such input{min-width:0}'
+'.dok-kopf,.dok-wz,.dok-pfad{min-width:0}'
+'.dok-kopf select{min-width:0;flex:1 1 170px}'
+'.dok-app{position:relative}'
+'.dok-app.dok-narrow{grid-template-columns:minmax(0,1fr)!important}'
+'.dok-app.dok-narrow>.dok-baum{position:absolute;top:0;bottom:0;left:0;z-index:40;width:min(268px,86%);transform:translateX(-101%);transition:transform .2s ease;box-shadow:2px 0 22px rgba(15,32,48,.22)}'
+'.dok-app.dok-narrow.dok-show-baum>.dok-baum{transform:none}'
/* Keine abdunkelnde Ebene mehr (D35): sie fing jeden Klick in den Inhalt ab und haette den
   Baum sofort wieder geschlossen - er soll aber offen bleiben, bis man ihn zuklappt. */
+'.dok-narrow-bd{display:none!important}'
+'.dok-app.dok-narrow.dok-show-baum>.dok-baum{border-right:2px solid var(--blue2)}'
+'.dok-narrowbar{display:none}'
+'.dok-app.dok-narrow>.dok-narrowbar{display:inline-flex;gap:6px;position:absolute;top:8px;left:10px;z-index:42}'
+'.dok-nbtn{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--line);background:#fff;border-radius:8px;padding:5px 11px;font-size:12px;font-weight:600;color:var(--blue);cursor:pointer;box-shadow:0 2px 6px rgba(15,32,48,.14)}'
+'.dok-nbtn:hover{background:var(--blue-soft)}'
/* Der Knopf sitzt ueber der Kopfzeile - dort Platz schaffen, sonst liegt er auf dem Bereichswähler. */
+'.dok-app.dok-narrow>.dok-mitte>.dok-kopf{padding-top:44px}';
try{
  if(!document.getElementById('dokumente-style-v1')){
    var st=document.createElement('style');st.id='dokumente-style-v1';st.textContent=CSS;document.head.appendChild(st);
  }
}catch(_e){}

/* ------------------------------ Zustand & Helfer ------------------------------ */
var D={
  bereich:'case', caseId:'', caseLabel:'', ordner:'', imKorb:false,
  baum:{folders:[],fileCounts:{},trashCount:0}, dateien:[], korbDateien:[],
  auswahl:{}, fokus:null, ablage:null,
  ansicht:'liste', sort:{feld:'name',auf:true}, zu:{},
  suchModus:'name', nameFilter:'', suche:null, laufend:0,
  spiegelQuellen:[], spiegelFehlt:false, spiegelAlt:true, histBack:[], histFwd:[], ortLetzt:null, ortLetztKey:'', navLauf:false, imSpiegel:false, spSrc:'', spSub:'', spTeile:[], spOrdner:[],
  lese:{an:false},
  mounts:[], mountsFehlt:false, mountsVerwalten:false, imMount:false, mntId:'', mntLabel:'', mntTeile:[], mntOrdner:[],
  faelle:[], cfg:null, drag:null, prefsTimer:null, offen:false
};
function T(m){try{(window.toast||console.log)(m);}catch(_e){}}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function jsn(s){return esc(s).replace(/'/g,"\\'");}
/* Datei-Kennung als DOM-id-Baustein: alles ausserhalb [A-Za-z0-9_-] wird '_' (D20 -
   die Leseansicht nutzte slug() seit jeher, die Definition FEHLTE aber komplett). */
function slug(s){return String(s==null?'':s).replace(/[^A-Za-z0-9_-]/g,'_');}
/* SVG-Icons statt Emojis (Nutzerwunsch 25.07.): Feder-Optik wie die uebrigen Menuesymbole. */
var IK={
upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
runter:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
ordnerplus:'<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="10" x2="12" y2="16"/><line x1="9" y1="13" x2="15" y2="13"/>',
schere:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
kopie:'<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
einf:'<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>',
stift:'<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
muell:'<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
buch:'<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
zahnrad:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
liste:'<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
raster:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
uhr:'<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
pfeil:'<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
lupe:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
blitz:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
kette:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
brief:'<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
zurueck:'<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
sperr:'<circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>',
chat:'<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>'
};
IK.hand='<path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>';
IK.merk='<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>';
IK.schloss='<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>';
IK.voll='<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>';
IK.vollzu='<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>';
function I(n){return '<svg class="dok-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+(IK[n]||'')+'</svg>';}

function el(id){return document.getElementById(id);}
function nutzer(){return window.__currentUser||{};}
/* Vorführbetrieb (Nutzerentscheid 30.08.2026: „sichtbar, aber ausgegraut"): Der Demo-Nutzer
   ist ein echter Servernutzer MIT Schreibrecht (Katalog-Standard editDocuments:true) - der
   Explorer bot deshalb die volle Schreiboberfläche an, und jeder Klick endete im Fehler. Ein
   einziges false hier graut Werkzeugleiste, Kontextmenüs, Drag&Drop, Inline-Umbenennen und
   OCR-Klick geschlossen aus; die dazu passenden CSS-Regeln (.dok-btn:disabled) gibt es längst. */
function darfSchreiben(){if(window.__demoModus)return false;var u=nutzer();return !!u.isAdmin||u.canEditDocuments!==false;}
function darfSpeicherort(){var u=nutzer();return !!u.isAdmin||!!u.canManageOfficeProfile;}
function scopeQuery(){return 'area='+encodeURIComponent(D.bereich)+(D.bereich==='case'?'&caseId='+encodeURIComponent(D.caseId):'');}
async function api(pfad,opts){
  var o=Object.assign({credentials:'same-origin'},opts||{});
  if(o.body&&typeof o.body!=='string'){o.headers=Object.assign({'Content-Type':'application/json'},o.headers||{});o.body=JSON.stringify(o.body);}
  var res=await fetch('/api/documents'+pfad,o);
  var json=null;try{json=await res.json();}catch(_e){}
  if(!res.ok){var err=new Error((json&&json.error)||('Serverfehler ('+res.status+')'));err.status=res.status;throw err;}
  return json||{};
}
function typVon(name,mime){
  var e=String(name||'').indexOf('.')>=0?String(name).split('.').pop().toLowerCase():'';
  if(e==='pdf'||/pdf/i.test(mime||''))return 'pdf';
  if(['jpg','jpeg','png','gif','tif','tiff','heic','webp','bmp'].indexOf(e)>=0||/^image\//i.test(mime||''))return 'img';
  if(['mp4','mov','m4v','webm','avi','mkv'].indexOf(e)>=0||/^video\//i.test(mime||''))return 'video';
  if(['mp3','m4a','wav','aac','ogg','opus','flac'].indexOf(e)>=0||/^audio\//i.test(mime||''))return 'audio';
  if(['xls','xlsx','csv','ods','numbers'].indexOf(e)>=0)return 'xls';
  return 'doc';
}
/* Badge-Kuerzel: Medien auf 3 Zeichen wie die uebrigen Typen (D20c) */
function typKurz(typ){return typ==='video'?'VID':(typ==='audio'?'AUD':String(typ||'').toUpperCase());}
function grFmt(b){
  b=Number(b)||0;
  if(b>=1e6)return String(Math.round(b/1e5)/10).replace('.',',')+' MB';
  if(b>=1e3)return Math.round(b/1e3)+' kB';
  return b+' B';
}
function datumFmt(iso){
  var m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m?(m[3]+'.'+m[2]+'.'+m[1]):String(iso||'');
}
function ordnerName(id){if(!id)return '(Hauptordner)';var f=D.baum.folders.find(function(x){return x.id===id;});return f?f.name:'?';}
function ordnerPfad(id){
  var teile=[],schutz=0;
  while(id&&schutz++<20){var f=D.baum.folders.find(function(x){return x.id===id;});if(!f)break;teile.unshift(f.name);id=f.parentId;}
  return teile;
}
function kinderVon(pid){return D.baum.folders.filter(function(f){return f.parentId===(pid||'');});}
function nachfahren(id){
  var ids=[id],stapel=[id];
  while(stapel.length){var p=stapel.pop();D.baum.folders.forEach(function(f){if(f.parentId===p){ids.push(f.id);stapel.push(f.id);}});}
  return ids;
}
function bereichLabel(){return D.bereich==='office'?'Büroorganisation':(D.bereich==='management'?'Geschützte Verwaltung':(D.caseLabel||'Fall'));}

/* ---------------------- Persoenliche Einstellungen (Server je Nutzer) ---------------------- */
function prefsLokalLies(){try{return JSON.parse(localStorage.getItem('dokPrefsV1')||'{}')||{};}catch(_e){return{};}}
function prefsAnwenden(p){
  p=p&&typeof p==='object'?p:{};
  D.zu=p.zu&&typeof p.zu==='object'?p.zu:{};
  if(Array.isArray(p.favoriten))D.favoriten=p.favoriten;
  if(Array.isArray(p.zuletzt))D.zuletzt=p.zuletzt;
  if(p.ansicht==='kacheln'||p.ansicht==='liste')D.ansicht=p.ansicht;
  if(p.sort&&p.sort.feld)D.sort={feld:String(p.sort.feld),auf:p.sort.auf!==false};
}
async function prefsLaden(){
  prefsAnwenden(prefsLokalLies());
  try{var r=await api('/prefs');prefsAnwenden(r.prefs||{});}
  catch(_e){/* Route erst nach dem naechsten Server-Neustart da -> localStorage-Rueckfall traegt */}
}
function prefsMerken(){
  var p={favoriten:D.favoriten||[],zuletzt:D.zuletzt||[],zu:D.zu,ansicht:D.ansicht,sort:D.sort};
  try{localStorage.setItem('dokPrefsV1',JSON.stringify(p));}catch(_e){}
  clearTimeout(D.prefsTimer);
  D.prefsTimer=setTimeout(function(){api('/prefs',{method:'PUT',body:{prefs:p}}).catch(function(){});},700);
}

/* ------------------------------ Laden & Oeffnen ------------------------------ */
function dokIstOffen(){return !!(D.offen&&document.querySelector('#modalBody .dok-app'));}
async function ladeMounts(){
  /* Wirft nie: die Einstellungen (auch eingebettet, ohne offenes Modul) haengen daran. */
  try{
    var mq=await api('/mounts');
    D.mounts=mq.mounts||[];D.mountsVerwalten=!!mq.verwalten;D.mountsFehlt=false;
  }catch(e2){D.mounts=[];D.mountsFehlt=(e2.status===404);}
}
async function ladeBaum(){
  var r=await api('/tree?'+scopeQuery());
  D.baum={folders:r.folders||[],fileCounts:r.fileCounts||{},trashCount:r.trashCount||0};
  if(D.ordner&&!D.baum.folders.some(function(f){return f.id===D.ordner;}))D.ordner='';
  /* Die alte Modulordner-/Spiegelansicht ist abgeschafft. Fachmodule verweisen
     direkt auf Dateien im zentralen Dokumentenspeicher. */
  D.spiegelQuellen=[];D.spiegelFehlt=false;D.spiegelAlt=false;
  await ladeMounts();
}
async function ladeListe(){
  if(D.imMount){
    var mr=await api('/mounts/'+encodeURIComponent(D.mntId)+'/list?pfad='+encodeURIComponent(D.mntTeile.join('/')));
    D.mntOrdner=mr.folders||[];
    var basis=D.mntTeile.length?D.mntTeile.join('/')+'/':'';
    D.dateien=(mr.files||[]).map(function(f){
      return {id:basis+f.name,name:f.name,mimeType:f.mime||'',size:f.size||0,pages:0,ocrStatus:'none',annotations:0,updatedAt:f.date||'',mount:true};
    });
    D.spOrdner=[];D.korbDateien=[];
    return;
  }
  D.mntOrdner=[];
  if(D.imSpiegel){
    var r=await api('/mirror/list?'+scopeQuery()+'&src='+encodeURIComponent(D.spSrc)+(D.spSub?'&sub='+encodeURIComponent(D.spSub):''));
    D.spOrdner=r.folders||[];
    D.dateien=(r.files||[]).map(function(f){
      return {id:f.key,name:f.name,mimeType:f.mime,size:f.size,pages:0,ocrStatus:'none',annotations:0,updatedAt:f.date||'',spiegel:true};
    });
    D.korbDateien=[];
    return;
  }
  D.spOrdner=[];
  if(D.imKorb){var tR=await api('/trash?'+scopeQuery());D.korbDateien=tR.files||[];D.dateien=[];return;}
  var lR=await api('/list?'+scopeQuery()+'&folderId='+encodeURIComponent(D.ordner));
  D.dateien=lR.files||[];
}
async function ladeFaelle(){
  try{
    var res=await fetch('/api/cases',{credentials:'same-origin'});
    if(!res.ok)return;
    var j=await res.json();
    D.faelle=(j.cases||[]).map(function(c){return {id:c.id,label:c.label||c.fileNumber||c.id,archived:!!c.archived};});
  }catch(_e){}
}
window.openDokumenteModal=async function(){
  if(window.__dokWvIndikator)setTimeout(window.__dokWvIndikator,400);
  var cap=window.__runtimeCapabilities?window.__runtimeCapabilities():{mode:(window.__adSnapshotId?'fieldService':window.__appMode),hasDocumentStore:window.__appMode==='online'};
  if(cap.mode==='fieldService'&&window.__adDokumente){adDokViewer();return;}   /* schreibgeschützte Außendienstkopie */
  if(!cap.hasDocumentStore&&!window.__demoModus){T(cap.mode==='fieldService'?'In dieser Außendienstdatei wurden keine Falldokumente mitgenommen.':'Der Datei-Explorer nutzt den Büro-Server und ist nur im Online-Modus verfügbar.');return;}
  D.offen=true;
  autoOcrStart();
  el('modalTitle').textContent='Datei-Explorer';
  el('modalBody').innerHTML='<div class="dok-app"><div class="dok-lade" style="padding:20px">Dokumente werden geladen …</div></div>';
  el('modal').classList.remove('hidden');
  try{
    await prefsLaden();
    await ladeFaelle();
    if(!D.caseId){D.caseId=window.__activeServerCaseId||'';}
    if(D.caseId&&!D.faelle.some(function(c){return c.id===D.caseId;}))D.caseId='';
    if(D.bereich==='case'&&!D.caseId){
      if(D.faelle.length){D.caseId=D.faelle[0].id;}
      else{D.bereich='office';}
    }
    if(D.bereich==='case')D.caseLabel=(D.faelle.find(function(c){return c.id===D.caseId;})||{}).label||'';
    await ladeBaum();await ladeListe();
    render();
  }catch(e){
    el('modalBody').innerHTML='<div class="dok-app"><div class="dok-leer">Dokumente konnten nicht geladen werden:<br>'+esc(e.message)
      +(e.status===404?'<br><br>Der Server kennt die Dokumente-Schnittstelle noch nicht - bitte den Server einmal neu starten.':'')+'</div></div>';
  }
};

/* ------------------------------ Rendern ------------------------------ */
function render(){
  if(!D.offen)return;
  scrollMerken();   /* D37: Stände der NOCH stehenden Oberfläche sichern */
  navHook();   /* Ordner-Verlauf (D18): Ortswechsel erfassen, egal von wo er kam */
  var schreib=darfSchreiben();
  var h='<div class="dok-app">';
  h+='<div class="dok-baum" id="dokBaum">'+schnellzugriffHTML()+baumHTML()+'</div>';
  h+='<div class="dok-mitte" id="dokMitte">';
  h+='<div id="dokDropBanner"><span id="dokDropText"></span></div>';
  h+='<div class="dok-kopf"><label style="font-size:12.5px;color:#5a6b7a">Bereich&nbsp;<select id="dokBereich" onchange="__dok.bereichWahl(this.value)">'+bereichOptionenHTML()+'</select></label>';
  h+='<span style="flex:1"></span>';
  h+='<button class="dok-btn'+(D.panelAn?' an':'')+'" title="Details-Leiste zur fokussierten Datei ein-/ausblenden" onclick="__dok.panelToggle()">Details</button>';
  h+='<button class="dok-btn" title="Einstellungen: Speicherort (büroweit + je Fall), Verbindungen, Freigabe" onclick="__dok.einstellungen()">'+I('zahnrad')+'Einstellungen</button></div>';
  h+='<div class="dok-such"><input id="dokSuchfeld" placeholder="'+(D.suchModus==='name'?'Im Ordner filtern (Name) …':(D.suchModus==='volltext'?'Volltext durchsuchen … (Enter)':'Frage stellen … (Enter startet die KI-Antwort)'))+'"'
    +' oninput="__dok.suchTippen()" onkeydown="if(event.key===\'Enter\')__dok.suchStart()">'
    +'<span class="dok-seg"><button '+(D.suchModus==='name'?'class="an"':'')+' onclick="__dok.suchModus(\'name\')">Name</button>'
    +'<button '+(D.suchModus==='volltext'?'class="an"':'')+' onclick="__dok.suchModus(\'volltext\')">Volltext</button>'
    +'<button '+(D.suchModus==='ki'?'class="an" ':'')+'title="Frage an die Dokumente stellen - Antwort über die KI-Direktverbindung mit Quellenangaben" onclick="__dok.suchModus(\'ki\')">KI-Antwort</button></span>'
    +'<select id="dokSuchraum" title="Suchraum: alle Ordner des Bereichs oder nur der aktuelle Ordner"><option value="bereich">Alle Ordner</option><option value="ordner">Dieser Ordner</option></select>'
    +(D.suchModus==='name'?('<select class="dok-filter" title="Nach Dateityp filtern" onchange="__dok.filterSetz(\'fTyp\',this.value)"><option value="">Typ: alle</option><option value="pdf"'+(D.fTyp==='pdf'?' selected':'')+'>PDF</option><option value="img"'+(D.fTyp==='img'?' selected':'')+'>Bilder</option><option value="video"'+(D.fTyp==='video'?' selected':'')+'>Video</option><option value="audio"'+(D.fTyp==='audio'?' selected':'')+'>Audio</option><option value="sonst"'+(D.fTyp==='sonst'?' selected':'')+'>Andere</option></select>'
    +'<select class="dok-filter" title="Nach Zeitraum filtern (Datei-Datum)" onchange="__dok.filterSetz(\'fZeit\',this.value)"><option value="">Zeit: alle</option><option value="7"'+(D.fZeit==='7'?' selected':'')+'>Letzte 7 Tage</option><option value="30"'+(D.fZeit==='30'?' selected':'')+'>Letzte 30 Tage</option><option value="365"'+(D.fZeit==='365'?' selected':'')+'>Letztes Jahr</option></select>'
    +'<select class="dok-filter" title="Nach Dateigröße filtern" onchange="__dok.filterSetz(\'fGr\',this.value)"><option value="">Größe: alle</option><option value="1"'+(D.fGr==='1'?' selected':'')+'>Über 1 MB</option><option value="10"'+(D.fGr==='10'?' selected':'')+'>Über 10 MB</option></select>'):'')
    +'<button class="los" id="dokSuchLos" style="'+(D.suchModus==='name'?'display:none':'')+'" onclick="__dok.suchStart()">Suchen</button>'
    +(D.suche?'<button class="zu" title="Suchergebnis schließen" onclick="__dok.sucheZu()">✕</button>':'')+'</div>';
  var haken=Object.keys(D.auswahl).length;
  var verwaltet=D.bereich==='management';
  var sperr=!schreib||verwaltet||D.imKorb||D.imSpiegel||D.imMount;
  var upSperr=!schreib||verwaltet||D.imKorb||D.imSpiegel;  /* Verwaltungsabbilder sind immer schreibgeschützt */
  h+='<div class="dok-wz">'
    +'<label class="dok-btn pri" style="cursor:pointer'+(upSperr?';opacity:.42;pointer-events:none':'')+'">'+I('upload')+'Hochladen<input type="file" multiple style="display:none" onchange="__dok.uploadWahl(this)"></label>'
    +'<button class="dok-btn" title="Neuer Ordner" '+(sperr?'disabled':'')+' onclick="__dok.neuerOrdner()">'+I('ordnerplus')+(D.panelAn?'+ Ordner':'Neuer Ordner')+'</button>'
    +'<span class="dok-trenn"></span>'
    +'<button class="dok-btn" '+((sperr||!haken)?'disabled':'')+' onclick="__dok.ablage(\'kopieren\')">'+I('kopie')+'Kopieren</button>'
    +'<button class="dok-btn" '+((sperr||!D.ablage)?'disabled':'')+' title="'+(D.ablage?esc(D.ablage.ids.length+' Datei(en) aus der Ablage einfügen'):'')+'" onclick="__dok.einfuegen()">'+I('einf')+'Einfügen</button>'
    +'<button class="dok-btn" '+((sperr||!haken)?'disabled':'')+' onclick="__dok.ablage(\'ausschneiden\')">'+I('schere')+'Ausschneiden</button>'
    +'<button class="dok-btn" '+((sperr||haken!==1)?'disabled':'')+' onclick="__dok.umbenennenAuswahl()">'+I('stift')+'Umbenennen</button>'
    +'<button class="dok-btn" '+((sperr||!haken)?'disabled':'')+' onclick="__dok.loeschenAuswahl()">'+I('muell')+'Löschen</button>'
    +'<span class="dok-trenn"></span>'
    +'<button class="dok-btn" title="Ordner-Leseansicht: alle Dokumente des Ordners seitenweise lesen + Anmerkungen" onclick="__dok.leseOeffnen()">'+I('buch')+(D.panelAn?'O-LA':'Ordner-Leseansicht')+'</button>'
    +'<span style="flex:1"></span>'
    +(D.laufend?'<span class="dok-chip" title="Laufende Uploads/Textauslesungen">'+I('uhr')+' '+D.laufend+' in Arbeit</span>':'')
    +'<button class="dok-btn'+(D.ansicht==='liste'?' an':'')+'" title="Listenansicht" onclick="__dok.ansicht(\'liste\')">'+I('liste')+'</button>'
    +'<button class="dok-btn'+(D.ansicht==='kacheln'?' an':'')+'" title="Kachelansicht" onclick="__dok.ansicht(\'kacheln\')">'+I('raster')+'</button>'
    +'</div>';
  /* Pfadzeile: im Spiegel klickbare Segmente (Quelle -> Unterordner) */
  h+='<div class="dok-pfad">'
    +'<span style="white-space:nowrap;margin-right:8px">'
    +'<button class="dok-btn" style="padding:0 8px;line-height:20px" '+(D.histBack.length?'':'disabled ')+'title="Zurück zum vorherigen Ordner" onclick="__dok.navZurueck()">&#8592;</button> '
    +'<button class="dok-btn" style="padding:0 8px;line-height:20px" '+(D.histFwd.length?'':'disabled ')+'title="Wieder vor" onclick="__dok.navVor()">&#8594;</button>'
    +'</span>'
    +'<span>'+(D.imMount?esc('Verbindungen'):('<span class="dok-bc" title="Zum Hauptordner" onclick="__dok.ordnerWahl(\'\')">'+esc(bereichLabel())+'</span>'))+' › ';
  if(D.imMount){
    h+=(D.mntTeile.length?'<span class="dok-bc" onclick="__dok.mountSprung(-1)">'+esc(D.mntLabel)+'</span>':'<b>'+esc(D.mntLabel)+'</b>');
    D.mntTeile.forEach(function(teil,i){
      h+=' › '+(i===D.mntTeile.length-1?'<b>'+esc(teil)+'</b>':'<span class="dok-bc" onclick="__dok.mountSprung('+i+')">'+esc(teil)+'</span>');
    });
    h+='</span><span class="dok-chip" title="Externe Verbindung: Lesen und Hochladen - Umbenennen/Löschen erfolgt auf der Gegenseite">Verbindung · Lesen + Upload</span>';
  }else if(D.imSpiegel){
    var qName=(D.spiegelQuellen.find(function(q){return q.key===D.spSrc;})||{}).name||D.spSrc;
    var qModulordner=D.spSrc==='fallchronik'?fallchronikModulordner():null;
    if(qModulordner)h+='<span class="dok-bc" onclick="__dok.ordnerWahl(\''+jsn(qModulordner.id)+'\')">'+esc(qModulordner.name)+'</span> › ';
    h+=(D.spTeile.length?'<span class="dok-bc" onclick="__dok.spiegelSprung(-1)">'+esc(qName)+'</span>':'<b>'+esc(qName)+'</b>');
    D.spTeile.forEach(function(teil,i){
      h+=' › '+(i===D.spTeile.length-1?'<b>'+esc(teil.name)+'</b>':'<span class="dok-bc" onclick="__dok.spiegelSprung('+i+')">'+esc(teil.name)+'</span>');
    });
    h+='</span><span class="dok-chip" title="Live-Sicht der Bestandsdaten - Bearbeitung erfolgt im jeweiligen Herkunftsmodul (Falldoku, Posteingang, Finanzen, Fallbeginn)">'+ '<span class="dok-lock">'+I('schloss')+'</span> Modulordner-Sicht · schreibgeschützt</span>';
  }else if(D.imKorb){
    h+='<b>Papierkorb</b></span>';
    h+='<span class="dok-chip">Aufbewahrung 30 Tage</span>';
  }else{
    /* Kette mit IDs statt nur Namen, damit jedes Segment anspringbar ist (D18b) */
    var kette=[],kid=D.ordner,schutz=0;
    while(kid&&schutz++<20){var kf=D.baum.folders.find(function(x){return x.id===kid;});if(!kf)break;kette.unshift({id:kf.id,name:kf.name});kid=kf.parentId;}
    h+=(kette.length?kette.map(function(p,i){
      return i===kette.length-1?'<b>'+esc(p.name)+'</b>':'<span class="dok-bc" onclick="__dok.ordnerWahl(\''+jsn(p.id)+'\')">'+esc(p.name)+'</span>';
    }).join(' › '):'<b>(Hauptordner)</b>')+'</span>';
  }
  if(!schreib)h+='<span class="dok-chip" title="Ihr Konto hat nur Leserecht für Dokumente">nur Lesen</span>';
  if(!(D.imSpiegel||D.imMount)&&!D.imKorb){
    h+='<span style="margin-left:14px;white-space:nowrap">'
      +'<button class="dok-btn" style="padding:0 8px;line-height:20px" onclick="__dok.alleHaken(true)">Alle auswählen</button> '
      +'<button class="dok-btn" style="padding:0 8px;line-height:20px" onclick="__dok.alleHaken(false)">Alle abwählen</button></span>';
  }
  h+='</div>';
  h+='<div class="dok-lauf" id="dokLauf">'+(D.suche?sucheHTML():inhaltHTML())+'</div>';
  h+='</div></div>';
  el('modalBody').innerHTML=h;
  /* D36: Der Neuaufbau verwirft die .dok-app - Schmalmodus und offenen Ordnerbaum sofort
     wieder anlegen, damit beim Ordnerklick nichts zuklappt. */
  try{if(window.__dokSchmalPruefen)window.__dokSchmalPruefen();}catch(_e){}
  scrollSetzen();   /* D37: Dateiliste/Baum/Details-Leiste stehen wieder wie zuvor */
  var sf=el('dokSuchfeld');if(sf&&D.suche)sf.value=D.suche.q;else if(sf&&D.suchModus==='name')sf.value=D.nameFilter||'';
  var sr=el('dokSuchraum');if(sr&&D.suche)sr.value=D.suche.raum;
  dropBannerAnbinden();
}
function bereichOptionenHTML(){
  /* Reihenfolge (Nutzerwunsch 25.07.): Bueroorganisation zuoberst, danach die Faelle. */
  var h = '<option value="office"'+(D.bereich==='office'?' selected':'')+'>Büroorganisation</option>';
  if(nutzer().isAdmin)h+='<option value="management"'+(D.bereich==='management'?' selected':'')+'>Verwaltung &amp; Sicherungen</option>';
  var aktive=D.faelle.filter(function(c){return !c.archived&&fallSichtbar(c);});
  if(aktive.length)h+='<optgroup label="Fallakten">';
  aktive.forEach(function(c){
    h+='<option value="case:'+esc(c.id)+'"'+(D.bereich==='case'&&D.caseId===c.id?' selected':'')+'>'+esc(c.label)+'</option>';
  });
  if(aktive.length)h+='</optgroup>';
  var archivierte=D.faelle.filter(function(c){return c.archived&&fallSichtbar(c);});
  if(archivierte.length){
    h+='<optgroup label="Archiv (abgeschlossene Fälle)">';
    archivierte.forEach(function(c){
      h+='<option value="case:'+esc(c.id)+'"'+(D.bereich==='case'&&D.caseId===c.id?' selected':'')+'>'+esc(c.label)+'</option>';
    });
    h+='</optgroup>';
  }
  return h;
}
var SVG_ORDNER='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
var SVG_KORB='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
var SVG_WOLKE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19a4.5 4.5 0 1 0-.42-8.98A6 6 0 0 0 5.34 11.6 3.5 3.5 0 0 0 6.5 19z"/></svg>';
function fallchronikQuelle(){
  if(D.bereich!=='case')return null;
  return D.spiegelQuellen.find(function(q){return q.key==='fallchronik';})||null;
}
function fallchronikModulordner(){
  if(D.bereich!=='case')return null;
  return D.baum.folders.find(function(f){
    return !f.parentId&&String(f.name||'').trim().toLowerCase()==='modulordner';
  })||null;
}
function spiegelQuellenZeileHTML(q,istKind){
  return '<div class="dok-o'+(D.imSpiegel&&D.spSrc===q.key?' akt':'')+(istKind?' kind':'')+'" onclick="__dok.spiegelWahl(\''+jsn(q.key)+'\')" title="'+esc(q.name)+' - Live-Sicht, das Original liegt im Herkunftsmodul">'
    +'<span class="dok-chev"></span>'+SVG_ORDNER+'<span class="lbl">'+esc(q.name)+'</span>'
    +'<span class="dok-lock">'+I('schloss')+'</span><span class="anz">'+(Number(q.count)||0)+'</span></div>';
}
function ordnerZeileHTML(f,istKind){
  var kinder=kinderVon(f.id);
  var modulordner=fallchronikModulordner();
  var chronik=(modulordner&&modulordner.id===f.id)?fallchronikQuelle():null;
  var zu=!!D.zu['ord:'+f.id];
  var h='<div class="dok-o'+((!D.imKorb&&!D.imSpiegel&&D.ordner===f.id)?' akt':'')+(istKind?' kind':'')+'" draggable="true"'
    +' ondragstart="__dok.dragOrdner(event,\''+jsn(f.id)+'\')" ondragend="__dok.dragEnde()"'
    +' ondragover="__dok.dragUeber(event,this,\''+jsn(f.id)+'\')" ondragleave="__dok.dragWeg(this)" ondrop="__dok.dropAuf(event,this,\''+jsn(f.id)+'\')"'
    +' onclick="__dok.ordnerWahl(\''+jsn(f.id)+'\')" oncontextmenu="__dok.ordnerMenue(event,\''+jsn(f.id)+'\')" title="'+esc(f.name)+' · '+ordStatText(f.id)+' (Rechtsklick: Ordner-Aktionen)">';
  h+=(kinder.length||chronik)?'<span class="dok-chev" onclick="event.stopPropagation();__dok.klappOrdner(\''+jsn(f.id)+'\')">'+(zu?'▸':'▾')+'</span>':'<span class="dok-chev"></span>';
  h+=SVG_ORDNER+'<span class="lbl">'+esc(f.name)+'</span><span class="anz">'+(D.baum.fileCounts[f.id]||0)+'</span></div>';
  if((kinder.length||chronik)&&!zu){
    kinder.forEach(function(k){h+=ordnerZeileHTML(k,true);});
    if(chronik)h+=spiegelQuellenZeileHTML(chronik,true);
  }
  return h;
}
function baumHTML(){
  var zuB=!!D.zu['sek:bereich'];
  var h='<div class="dok-tree-tools" style="display:flex;gap:6px;justify-content:flex-end;align-items:center;padding:0 6px 4px">'
    +'<a style="font-size:11px;color:#5a6b7a;cursor:pointer" onclick="__dok.baumAlleAuf()">alle ausklappen</a>'
    +'<span style="font-size:11px;color:#c6d2dc">·</span>'
    +'<a style="font-size:11px;color:#5a6b7a;cursor:pointer" onclick="__dok.baumAlleZu()">alle einklappen</a></div>';
  h+='<div class="dok-bh" onclick="__dok.klappSektion(\'bereich\')" ondragover="__dok.sekUeber(event,this)" ondragleave="__dok.dragWeg(this)" ondrop="__dok.sekDrop(event,this)">'
    +'<span class="dok-chev">'+(zuB?'▸':'▾')+'</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(bereichLabel())+'</span></div>';
  if(!zuB){
    h+='<div class="dok-o'+((!D.imKorb&&!D.imSpiegel&&!D.ordner)?' akt':'')+'" onclick="__dok.ordnerWahl(\'\')"'
      +' ondragover="__dok.dragUeber(event,this,\'\')" ondragleave="__dok.dragWeg(this)" ondrop="__dok.dropAuf(event,this,\'\')" title="Dateien ohne Ordner">'
      +'<span class="dok-chev"></span>'+SVG_ORDNER+'<span class="lbl">(Hauptordner)</span><span class="anz">'+(D.baum.fileCounts['']||0)+'</span></div>';
    kinderVon('').forEach(function(f){h+=ordnerZeileHTML(f,false);});
    if(!D.baum.folders.length){
      h+='<div class="dok-hinweis" style="padding:4px 8px">Noch keine Ordner in diesem Bereich.</div>';
    }
  }
  /* Verbindungen (D6): externe Ablagen als eigene Wurzeln - Lesen & Hochladen. */
  var zuV=!!D.zu['sek:verb'];
  h+='<div class="dok-bh" style="margin-top:12px" onclick="__dok.klappSektion(\'verb\')"><span class="dok-chev">'+(zuV?'▸':'▾')+'</span><span>Verbindungen</span></div>';
  if(!zuV){
    if(D.mountsFehlt){
      h+='<div class="dok-hinweis" style="padding:2px 8px 6px">Verbindungen erscheinen nach dem nächsten Server-Neustart.</div>';
    }else if(!D.mounts.length){
      h+='<div class="dok-hinweis" style="padding:2px 8px 6px">Noch keine Verbindungen - über „Einstellungen" hinzufügen.</div>';
    }
    D.mounts.forEach(function(m){
      h+='<div class="dok-o'+(D.imMount&&D.mntId===m.id?' akt':'')+'" onclick="__dok.mountWahl(\''+jsn(m.id)+'\')" title="'+esc(m.label)+' ('+(m.kind==='webdav'?'WebDAV/Nextcloud':'lokaler Ordner')+') - Lesen und Hochladen">'
        +'<span class="dok-chev"></span>'+SVG_WOLKE+'<span class="lbl">'+esc(m.label)+'</span></div>';
    });
  }
  var zuS=!!D.zu['sek:system'];
  h+='<div class="dok-bh" style="margin-top:12px" onclick="__dok.klappSektion(\'system\')"><span class="dok-chev">'+(zuS?'▸':'▾')+'</span><span>System</span></div>';
  if(!zuS){
    h+='<div class="dok-o'+(D.imKorb?' akt':'')+'" onclick="__dok.korbWahl()"'
      +' ondragover="__dok.dragUeber(event,this,\'__korb__\')" ondragleave="__dok.dragWeg(this)" ondrop="__dok.dropAuf(event,this,\'__korb__\')" title="Gelöschte Dateien, 30 Tage wiederherstellbar">'
      +'<span class="dok-chev"></span>'+SVG_KORB+'<span class="lbl">Papierkorb</span><span class="anz">'+D.baum.trashCount+'</span></div>';
  }

  return h;
}
function sortiere(liste){
  var l=liste.slice(),f=D.sort.feld,auf=D.sort.auf;
  l.sort(function(a,b){
    var r=0;
    if(f==='datum')r=String(a.updatedAt||'').localeCompare(String(b.updatedAt||''));
    else if(f==='groesse')r=(a.size||0)-(b.size||0);
    else if(f==='seiten')r=(a.pages||0)-(b.pages||0);
    else r=String(a.name||'').localeCompare(String(b.name||''),'de');
    return auf?r:-r;
  });
  return l;
}
function sortiereOrdner(liste){
  var l=liste.slice(),f=D.sort.feld,auf=D.sort.auf;
  l.sort(function(a,b){
    var r=0;
    if(f==='datum')r=String(a.updatedAt||a.createdAt||a.date||'').localeCompare(String(b.updatedAt||b.createdAt||b.date||''));
    else if(f==='groesse')r=(Number(a.size)||0)-(Number(b.size)||0);
    else if(f==='seiten')r=(Number(a.pages)||0)-(Number(b.pages)||0);
    else r=String(a.name||'').localeCompare(String(b.name||''),'de',{numeric:true,sensitivity:'base'});
    if(!r&&f!=='name')r=String(a.name||'').localeCompare(String(b.name||''),'de',{numeric:true,sensitivity:'base'});
    return auf?r:-r;
  });
  return l;
}
function gefiltert(){
  var q=D.suchModus==='name'?String(D.nameFilter||'').toLowerCase():'';
  var basis=D.imKorb?D.korbDateien:D.dateien;
  return sortiere(basis.filter(function(d){
    if(String(d.name||'').toLowerCase().indexOf(q)<0)return false;
    if(D.tagFilter&&String(d.tags||'').split(',').indexOf(D.tagFilter)<0)return false;
    if(D.fTyp){var ty=typVon(d.name,d.mimeType);if(D.fTyp==='sonst'?(ty==='pdf'||ty==='img'||ty==='video'||ty==='audio'):ty!==D.fTyp)return false;}
    if(D.fZeit){var g=new Date(Date.now()-Number(D.fZeit)*86400000);var ds=String(d.updatedAt||'').slice(0,10);if(!ds||ds<g.getFullYear()+'-'+String(g.getMonth()+1).padStart(2,'0')+'-'+String(g.getDate()).padStart(2,'0'))return false;}
    if(D.fGr&&(d.size||0)<Number(D.fGr)*1048576)return false;
    return true;
  }));
}
function statusHTML(d){return tagPunkteHTML(d)+wvChipHTML(d)+statusOhneTags(d);}
function statusOhneTags(d){
  if(D.imKorb)return '<span class="dok-ocr">gelöscht '+esc(datumFmt(d.deletedAt))+'</span>';
  if(d.spiegel||d.mount)return '—';
  var klick=!D.imKorb&&darfSchreiben();
  if(d.ocrStatus==='pending'){
    return '<span class="dok-ocr'+(klick?' kl':'')+'" '+(klick?'onclick="event.stopPropagation();__dok.ocrStart(\''+jsn(d.id)+'\')" ':'')
      +'title="'+(klick?'Text noch nicht ausgelesen - Klick startet die Texterkennung (OCR, läuft im Hintergrund)':'Text noch nicht ausgelesen - Volltextsuche findet diese Datei noch nicht')+'">OCR ausstehend</span>';
  }
  if(d.ocrStatus==='failed'){
    return '<span class="dok-ocr'+(klick?' kl':'')+'" '+(klick?'onclick="event.stopPropagation();__dok.ocrStart(\''+jsn(d.id)+'\')" ':'')
      +'title="'+(klick?'Texterkennung fehlgeschlagen - Klick versucht es erneut':'Texterkennung fehlgeschlagen')+'">OCR fehlgeschlagen</span>';
  }
  if(d.annotations)return '<span class="dok-ann">'+I('chat')+' '+d.annotations+'</span>';
  if(d.ocrStatus==='done')return '<span class="dok-ocr ok" title="Text ausgelesen - Volltextsuche findet diese Datei">Text ✓</span>';
  return '—';
}
function pfeil(f){return D.sort.feld===f?(D.sort.auf?' ▲':' ▼'):'';}
function inhaltHTML(){
  var liste=gefiltert();
  var q=String(D.nameFilter||'').toLowerCase();
  var nOrdner=(!D.imKorb&&!D.imSpiegel&&!D.imMount?kinderVon(D.ordner):[])
    .filter(function(o){return String(o.name||'').toLowerCase().indexOf(q)>=0;});
  var modulordner=fallchronikModulordner();
  var chronik=(modulordner&&D.ordner===modulordner.id)?fallchronikQuelle():null;
  var vOrdner=chronik&&String(chronik.name||'').toLowerCase().indexOf(q)>=0?[chronik]:[];
  var nvOrdner=sortiereOrdner(
    nOrdner.map(function(o){var st=(D.ordStat||{})[String(o.id)]||{};return {art:'normal',wert:o,name:o.name,createdAt:o.createdAt,size:Number(st.bytes)||0,pages:0};})
      .concat(vOrdner.map(function(o){return {art:'virtuell',wert:o,name:o.name,createdAt:o.createdAt||'',size:Number(o.size)||0,pages:Number(o.pages)||0};}))
  );
  var spOrdner=sortiereOrdner(D.imSpiegel?D.spOrdner.filter(function(o){return String(o.name||'').toLowerCase().indexOf(q)>=0;}):[]);
  var mOrdner=sortiereOrdner(D.imMount?D.mntOrdner.filter(function(o){return String(o.name||'').toLowerCase().indexOf(q)>=0;}):[]);
  if(!liste.length&&!nvOrdner.length&&!spOrdner.length&&!mOrdner.length){
    var leer='<div class="dok-leer">';
    if(D.imMount)leer+=(D.nameFilter?'Kein Treffer.':'Dieser Ordner der Verbindung ist leer.');
    else if(D.imSpiegel)leer+=(D.nameFilter?'Kein Treffer.':'Dieser Spiegelordner ist leer.');
    else if(D.imKorb)leer+='Der Papierkorb ist leer.';
    else leer+=(D.nameFilter?'Kein Treffer im Ordner.':'Dieser Ordner ist leer.');
    if(!D.imSpiegel&&!D.imKorb&&!D.baum.folders.length&&darfSchreiben()&&D.bereich==='case'){
      leer+='<br><button class="dok-btn pri" onclick="__dok.standardOrdner()">Registerstruktur 00–12 anlegen</button>'
        +' <button class="dok-btn" onclick="__dok.ogUebernehmen()">Struktur aus dem Ordnergenerator</button>'
        +'<div class="dok-hinweis">Tipp: Ordner lassen sich hier einzeln anlegen - oder komplette Ordner samt Unterordnern per Drag & Drop hochladen.</div>';
    }
    leer+='</div>';
    return leer;
  }
  if(D.ansicht==='kacheln'&&!D.imKorb){
    var kh='<div class="dok-kacheln">';
    nvOrdner.forEach(function(e){
      if(e.art==='virtuell'){
        var o=e.wert;
        kh+='<div class="dok-kachel" onclick="__dok.spiegelWahl(\''+jsn(o.key)+'\')" title="'+esc(o.name)+' - geschützte Live-Sicht">'
          +'<div class="kt" style="color:#8aa2b8;background:#f0f5fa;border:1px solid var(--line)">'+SVG_ORDNER+'</div>'
          +'<div class="kn">'+esc(o.name)+' <span class="dok-lock">'+I('schloss')+'</span></div><small>'+(Number(o.count)||0)+' Element'+(Number(o.count)===1?'':'e')+'</small></div>';
        return;
      }
      var f=e.wert;
      kh+='<div class="dok-kachel" draggable="true"'
        +' ondragstart="__dok.dragOrdner(event,\''+jsn(f.id)+'\')" ondragend="__dok.dragEnde()"'
        +' ondragover="__dok.dragUeber(event,this,\''+jsn(f.id)+'\')" ondragleave="__dok.dragWeg(this)" ondrop="__dok.dropAuf(event,this,\''+jsn(f.id)+'\')"'
        +' onclick="__dok.ordnerWahl(\''+jsn(f.id)+'\')" oncontextmenu="__dok.ordnerMenue(event,\''+jsn(f.id)+'\')" title="'+esc(f.name)+' öffnen">'
        +'<button class="dok-mehr" title="Ordner-Aktionen" onclick="event.stopPropagation();__dok.ordnerMenue(event,\''+jsn(f.id)+'\')">⋯</button>'
        +'<div class="kt" style="color:#8aa2b8;background:#f0f5fa;border:1px solid var(--line)">'+SVG_ORDNER+'</div>'
        +'<div class="kn">'+esc(f.name)+'</div><small>'+esc(ordStatText(f.id))+'</small></div>';
    });
    mOrdner.forEach(function(o){
      kh+='<div class="dok-kachel" onclick="__dok.mountSub(\''+jsn(o.name)+'\')" title="'+esc(o.name)+'">'
        +'<div class="kt" style="color:#8aa2b8;background:#f0f5fa;border:1px solid var(--line)">'+SVG_ORDNER+'</div>'
        +'<div class="kn">'+esc(o.name)+'</div><small>Ordner der Verbindung</small></div>';
    });
    spOrdner.forEach(function(o){
      kh+='<div class="dok-kachel" onclick="__dok.spiegelSub(\''+jsn(o.sub)+'\',\''+jsn(o.name)+'\')" title="'+esc(o.name)+'">'
        +'<div class="kt" style="color:#8aa2b8;background:#f0f5fa;border:1px solid var(--line)">'+SVG_ORDNER+'</div>'
        +'<div class="kn">'+esc(o.name)+'</div><small>'+o.count+' Element'+(o.count===1?'':'e')+'</small></div>';
    });
    if(!D.zeigAlle&&liste.length>400){D.gekuerzt=liste.length-300;liste=liste.slice(0,300);}else{D.gekuerzt=0;}
    liste.forEach(function(d){
      var typ=typVon(d.name,d.mimeType);
      kh+='<div class="dok-kachel'+(D.auswahl[d.id]?' gw':'')+'" data-dokid="'+esc(d.id)+'" data-doktyp="'+typ+'" oncontextmenu="__dok.dateiKontext(event,\''+jsn(d.id)+'\')"'
        +((d.spiegel||d.mount)?'':' draggable="true" ondragstart="__dok.dragDatei(event,\''+jsn(d.id)+'\')" ondragend="__dok.dragEnde()"')
        +' onclick="__dok.zeileWahl(\''+jsn(d.id)+'\',event)" ondblclick="__dok.oeffnen(\''+jsn(d.id)+'\')">'
        +'<button class="dok-mehr" onclick="event.stopPropagation();__dok.mehrMenue(event,\''+jsn(d.id)+'\')">⋯</button>'
        +'<div class="kt dok-typ '+typ+'">'+typKurz(typ)+'</div>'
        +'<div class="kn" title="'+esc(d.name)+'">'+tagPunkteHTML(d)+esc(d.name)+'</div><small>'+esc(datumFmt(d.updatedAt))+' · '+esc(grFmt(d.size))+'</small></div>';
    });
    var kAnzahl=nvOrdner.length+mOrdner.length+spOrdner.length+liste.length;
    kh+='</div><div class="dok-fuss"><span>'+kAnzahl+' Element'+(kAnzahl===1?'':'e')+'</span>'+(window.__demoModus?'<span>Vorführbetrieb: fiktive Dateien mit Beispielinhalt</span>':'')+'</div>';
    return kh;
  }
  var h='<table class="dok-tisch"><thead><tr>'
    +'<th style="width:28px">'+((D.imSpiegel||D.imMount)?'':'<input type="checkbox" '+(liste.length&&liste.every(function(d){return D.auswahl[d.id];})?'checked':'')+' onclick="__dok.alleHaken(this.checked)" title="Alle aus-/abwählen">')+'</th>'
    +'<th class="srt" onclick="__dok.sortWahl(\'name\')">Name'+pfeil('name')+'</th>'
    +'<th class="srt" style="width:100px" onclick="__dok.sortWahl(\'datum\')">'+(D.imKorb?'Gelöscht':'Geändert')+pfeil('datum')+'</th>'
    +'<th class="srt" style="width:82px" onclick="__dok.sortWahl(\'groesse\')">Größe'+pfeil('groesse')+'</th>'
    +'<th class="srt" style="width:72px" onclick="__dok.sortWahl(\'seiten\')">Seiten'+pfeil('seiten')+'</th>'
    +'<th style="width:118px">Status</th><th style="width:36px"></th></tr></thead><tbody>';
  nvOrdner.forEach(function(e){
    if(e.art==='virtuell'){
      var o=e.wert;
      h+='<tr onclick="__dok.spiegelWahl(\''+jsn(o.key)+'\')" title="'+esc(o.name)+' - geschützte Live-Sicht öffnen">'
        +'<td></td><td class="tdn"><span class="dok-dn"><span class="dok-typ" style="background:#f0f5fa;color:#8aa2b8;border:1px solid var(--line)">'+SVG_ORDNER+'</span><span class="dt">'+esc(o.name)+' <span class="dok-lock">'+I('schloss')+'</span></span></span></td>'
        +'<td>—</td><td>—</td><td>—</td><td><span class="dok-chip">'+(Number(o.count)||0)+' Element'+(Number(o.count)===1?'':'e')+'</span></td><td></td></tr>';
      return;
    }
    var f=e.wert;
    h+='<tr draggable="true"'
      +' ondragstart="__dok.dragOrdner(event,\''+jsn(f.id)+'\')" ondragend="__dok.dragEnde()"'
      +' ondragover="__dok.dragUeber(event,this,\''+jsn(f.id)+'\')" ondragleave="__dok.dragWeg(this)" ondrop="__dok.dropAuf(event,this,\''+jsn(f.id)+'\')"'
      +' onclick="__dok.ordnerWahl(\''+jsn(f.id)+'\')" oncontextmenu="__dok.ordnerMenue(event,\''+jsn(f.id)+'\')" title="'+esc(f.name)+' öffnen">'
      +'<td></td><td class="tdn"><span class="dok-dn"><span class="dok-typ" style="background:#f0f5fa;color:#8aa2b8;border:1px solid var(--line)">'+SVG_ORDNER+'</span><span class="dt">'+esc(f.name)+'</span></span></td>'
      +'<td>—</td><td>—</td><td>—</td><td><span class="dok-chip">'+esc(ordStatText(f.id))+'</span></td>'
      +'<td><button class="dok-mehr" title="Ordner-Aktionen" onclick="event.stopPropagation();__dok.ordnerMenue(event,\''+jsn(f.id)+'\')">⋯</button></td></tr>';
  });
  mOrdner.forEach(function(o){
    h+='<tr onclick="__dok.mountSub(\''+jsn(o.name)+'\')" title="'+esc(o.name)+' öffnen">'
      +'<td></td><td class="tdn"><span class="dok-dn"><span class="dok-typ" style="background:#f0f5fa;color:#8aa2b8;border:1px solid var(--line)">'+SVG_ORDNER+'</span><span class="dt">'+esc(o.name)+'</span></span></td>'
      +'<td>—</td><td>—</td><td>—</td><td><span class="dok-chip">Ordner</span></td><td></td></tr>';
  });
  spOrdner.forEach(function(o){
    h+='<tr onclick="__dok.spiegelSub(\''+jsn(o.sub)+'\',\''+jsn(o.name)+'\')" title="'+esc(o.name)+' öffnen">'
      +'<td></td><td class="tdn"><span class="dok-dn"><span class="dok-typ" style="background:#f0f5fa;color:#8aa2b8;border:1px solid var(--line)">'+SVG_ORDNER+'</span><span class="dt">'+esc(o.name)+'</span></span></td>'
      +'<td>—</td><td>—</td><td>—</td><td><span class="dok-chip">'+o.count+' Element'+(o.count===1?'':'e')+'</span></td><td></td></tr>';
  });
  if(!D.zeigAlle&&liste.length>400){D.gekuerzt=liste.length-300;liste=liste.slice(0,300);}else{D.gekuerzt=0;}
    liste.forEach(function(d){
    var typ=typVon(d.name,d.mimeType);
    h+='<tr class="'+(D.auswahl[d.id]?'gw':'')+'" data-dokid="'+esc(d.id)+'" oncontextmenu="__dok.dateiKontext(event,\''+jsn(d.id)+'\')" '+((D.imKorb||d.spiegel||d.mount)?'':'draggable="true" ondragstart="__dok.dragDatei(event,\''+jsn(d.id)+'\')" ondragend="__dok.dragEnde()"')
      +' onclick="__dok.zeileWahl(\''+jsn(d.id)+'\',event)" ondblclick="__dok.oeffnen(\''+jsn(d.id)+'\')">'
      +'<td>'+((d.spiegel||d.mount)?'':'<input type="checkbox" '+(D.auswahl[d.id]?'checked':'')+' onclick="event.stopPropagation();__dok.haken(\''+jsn(d.id)+'\',this.checked)">')+'</td>'
      +'<td class="tdn"><span class="dok-dn"><span class="dok-typ '+typ+'">'+typKurz(typ)+'</span><span class="dt" title="'+esc(d.name)+'" onclick="__dok.nameKlick(event,\''+jsn(d.id)+'\')">'+esc(d.name)+'</span></span></td>'
      +'<td>'+esc(datumFmt(D.imKorb?d.deletedAt:d.updatedAt))+'</td>'
      +'<td>'+esc(grFmt(d.size))+'</td><td>'+(d.pages||'—')+'</td>'
      +'<td>'+statusHTML(d)+'</td>'
      +'<td><button class="dok-mehr" title="Aktionen" onclick="event.stopPropagation();__dok.mehrMenue(event,\''+jsn(d.id)+'\')">⋯</button></td></tr>';
  });
  h+='</tbody></table>';
  var haken=Object.keys(D.auswahl).length;
  var anzahl=nvOrdner.length+mOrdner.length+spOrdner.length+liste.length;
  h+='<div class="dok-fuss">'+(D.gekuerzt?'<span style="color:#8a5a2b;font-weight:600">Nur 300 von '+(D.gekuerzt+300)+' angezeigt · <a style="cursor:pointer;text-decoration:underline" onclick="__dok.alleZeigen()">alle anzeigen</a></span>':'')+'<span>'+anzahl+' Element'+(anzahl===1?'':'e')+'</span>'+(window.__demoModus?'<span>Vorführbetrieb: fiktive Dateien mit Beispielinhalt</span>':'')
    +(haken?'<span>'+haken+' ausgewählt</span>':'')
    +(D.imKorb?'<span>Einträge werden nach 30 Tagen endgültig entfernt.</span>':'')
    +(D.imSpiegel?'<span>Modulordner-Sicht: Bearbeitung im Herkunftsmodul.</span>':'')+(D.imMount?'<span>Verbindung: Lesen und Hochladen.</span>':'')+'</div>';
  return h;
}

/* ------------------------------ Interaktion ------------------------------ */
/* Lokale Variable statt reinem window-Property: bare __dok-Referenzen bleiben auch in
   Nicht-Browser-Umgebungen (Testharnisch) aufloesbar. */
var __dok={};window.__dok=__dok;
__dok.bereichWahl=async function(v){
  D.auswahl={};D.ablage=null;D.suche=null;D.imKorb=false;D.ordner='';
  D.imSpiegel=false;D.spSrc='';D.spSub='';D.spTeile=[];D.spOrdner=[];
  D.imMount=false;D.mntId='';D.mntLabel='';D.mntTeile=[];D.mntOrdner=[];
  if(v==='office'){D.bereich='office';D.caseId='';D.caseLabel='';}
  else if(v==='management'&&nutzer().isAdmin){D.bereich='management';D.caseId='';D.caseLabel='';}
  else{var id=v.slice(5);D.bereich='case';D.caseId=id;D.caseLabel=(D.faelle.find(function(c){return c.id===id;})||{}).label||'';}
  try{await ladeBaum();await ladeListe();render();}catch(e){T(e.message);}
};
__dok.ordnerWahl=async function(id){
  D.ordner=id;D.imKorb=false;D.auswahl={};D.suche=null;
  D.imSpiegel=false;D.spSrc='';D.spSub='';D.spTeile=[];D.spOrdner=[];
  D.imMount=false;D.mntId='';D.mntLabel='';D.mntTeile=[];D.mntOrdner=[];
  D.nameFilter='';var sf=el('dokSuchfeld');if(sf&&D.suchModus==='name')sf.value='';
  try{await ladeListe();render();}catch(e){T(e.message);}
};
/* Zentraler Pfadsprung fuer fachliche Schnellzugriffe. Es wird ausschließlich
   der normale Registerbaum verwendet; virtuelle Modulordner gibt es nicht mehr. */
__dok.pfadWahl=async function(teile){
  D.imKorb=false;D.imSpiegel=false;D.imMount=false;D.auswahl={};D.suche=null;D.nameFilter='';
  try{
    await ladeBaum();
    var parent='';
    for(var i=0;i<(teile||[]).length;i++){
      var name=String(teile[i]||'');
      var folder=D.baum.folders.find(function(f){return f.parentId===parent&&f.name===name;});
      if(!folder){
        if(!parent)throw new Error('Ordner nicht gefunden: '+name);
        break; /* Unterordner entstehen erst mit der ersten Datei: tiefsten vorhandenen Ordner öffnen. */
      }
      parent=folder.id;
    }
    D.ordner=parent;
    await ladeListe();render();
  }catch(e){T(e.message||String(e));}
};
__dok.korbWahl=async function(){
  D.imKorb=true;D.auswahl={};D.suche=null;
  D.imSpiegel=false;D.spSrc='';D.spSub='';D.spTeile=[];D.spOrdner=[];
  D.imMount=false;D.mntId='';D.mntLabel='';D.mntTeile=[];D.mntOrdner=[];
  try{await ladeListe();render();}catch(e){T(e.message);}
};
__dok.spiegelWahl=async function(src){
  D.imSpiegel=true;D.imKorb=false;D.ordner='';D.spSrc=src;D.spSub='';D.spTeile=[];
  D.imMount=false;D.mntId='';D.mntLabel='';D.mntTeile=[];D.mntOrdner=[];
  D.auswahl={};D.suche=null;D.nameFilter='';
  if(src==='fallchronik'){
    var modulordner=fallchronikModulordner();
    if(modulordner){
      D.zu['sek:bereich']=false;
      D.zu['ord:'+modulordner.id]=false;
      prefsMerken();
    }
  }
  try{await ladeListe();render();}catch(e){T(e.message);}
};
__dok.spiegelSub=async function(sub,name){
  if(mntLaeuft)return;   /* D38: Doppelklick-Schutz wie bei den Verbindungen */
  mntLaeuft=true;
  D.spSub=sub;D.spTeile.push({sub:sub,name:name});D.auswahl={};D.nameFilter='';
  try{await ladeListe();render();}catch(e){T(e.message);D.spTeile.pop();render();}
  finally{mntLaeuft=false;}
};
__dok.spiegelSprung=async function(i){
  if(i<0){D.spSub='';D.spTeile=[];}
  else{D.spTeile=D.spTeile.slice(0,i+1);D.spSub=D.spTeile[i].sub;}
  D.auswahl={};
  try{await ladeListe();render();}catch(e){T(e.message);}
};
__dok.mountWahl=async function(id){
  var m=D.mounts.find(function(x){return x.id===id;});if(!m)return;
  D.imMount=true;D.imKorb=false;D.imSpiegel=false;D.ordner='';
  D.spSrc='';D.spSub='';D.spTeile=[];D.spOrdner=[];
  D.mntId=id;D.mntLabel=m.label;D.mntTeile=[];
  D.auswahl={};D.suche=null;D.nameFilter='';
  try{await ladeListe();render();}catch(e){T(e.message);}
};
/* D38: Ordner in Verbindungen oeffnen per EINFACHEM Klick - ein Doppelklick (im Datei-
   Explorer die normale Geste) feuerte zweimal und haengte den Namen doppelt an
   ('Dokumente/Dokumente' -> 404). Waehrend ein Wechsel laeuft, werden weitere ignoriert. */
var mntLaeuft=false;
__dok.mountSub=async function(name){
  if(mntLaeuft)return;
  mntLaeuft=true;
  D.mntTeile.push(name);D.auswahl={};D.nameFilter='';
  try{await ladeListe();render();}catch(e){T(e.message);D.mntTeile.pop();render();}
  finally{mntLaeuft=false;}
};
__dok.mountSprung=async function(i){
  if(i<0)D.mntTeile=[];else D.mntTeile=D.mntTeile.slice(0,i+1);
  D.auswahl={};
  try{await ladeListe();render();}catch(e){T(e.message);}
};
__dok.mntAnlegen=async function(kind){
  var body;
  if(kind==='webdav'){
    body={label:String((el('dokMwLabel')||{}).value||''),kind:'webdav',config:{url:String((el('dokMwUrl')||{}).value||''),username:String((el('dokMwUser')||{}).value||''),password:String((el('dokMwPass')||{}).value||'')}};
  }else{
    body={label:String((el('dokMlLabel')||{}).value||''),kind:'localdir',config:{path:String((el('dokMlPfad')||{}).value||'')}};
  }
  try{
    await api('/mounts',{method:'POST',body:body});
    T('Verbindung angelegt - Verbindungstest bestanden.');
    try{await ladeBaum();}catch(_lb){}
    cfgNeuZeichnen();
  }catch(e){T(e.message);}
};
__dok.mntTesten=async function(id){
  try{var r=await api('/mounts/'+encodeURIComponent(id)+'/test',{method:'POST',body:{}});
    T('Verbindung ok - oberste Ebene: '+r.folders+' Ordner, '+r.files+' Datei(en).');
  }catch(e){T('Test fehlgeschlagen: '+e.message);}
};
__dok.mntLoeschen=async function(id){
  if(!confirm('Verbindung entfernen? Auf der Gegenseite wird nichts gelöscht.'))return;
  try{
    await api('/mounts/'+encodeURIComponent(id),{method:'DELETE'});
    if(D.imMount&&D.mntId===id){D.imMount=false;D.mntId='';D.mntLabel='';D.mntTeile=[];}
    try{await ladeBaum();await ladeListe();}catch(_e){}
    cfgNeuZeichnen();render();
    T('Verbindung entfernt.');
  }catch(e){T(e.message);}
};
__dok.klappSektion=function(k){D.zu['sek:'+k]=!D.zu['sek:'+k];prefsMerken();render();};
__dok.klappOrdner=function(id){D.zu['ord:'+id]=!D.zu['ord:'+id];prefsMerken();render();};
__dok.ansicht=function(a){D.ansicht=a;prefsMerken();render();};
__dok.sortWahl=function(f){
  if(D.sort.feld===f)D.sort.auf=!D.sort.auf;else D.sort={feld:f,auf:true};
  prefsMerken();render();
};
__dok.zeileWahl=function(id,ev){
  if(ev&&ev.shiftKey&&D.fokus){
    var reihe=gefiltert().map(function(d){return d.id;});
    var a=reihe.indexOf(D.fokus),b=reihe.indexOf(id);
    if(a>=0&&b>=0){var von=Math.min(a,b),bis=Math.max(a,b);for(var i=von;i<=bis;i++)D.auswahl[reihe[i]]=1;render();wahlLeisteSync();return;}
  }
  if(ev&&(ev.metaKey||ev.ctrlKey)){if(D.auswahl[id])delete D.auswahl[id];else D.auswahl[id]=1;}
  else{D.auswahl={};D.auswahl[id]=1;}
  D.fokus=id;render();wahlLeisteSync();
};
__dok.haken=function(id,an){if(an)D.auswahl[id]=1;else delete D.auswahl[id];render();wahlLeisteSync();};
__dok.alleHaken=function(an){
  D.auswahl={};
  if(an)gefiltert().forEach(function(d){D.auswahl[d.id]=1;});
  render();wahlLeisteSync();
};
__dok.leseHinweis=function(){__dok.leseOeffnen();};
__dok.kiHinweis=function(){__dok.suchModus('ki');};

/* ---------- Ordner-Aktionen ---------- */
__dok.neuerOrdner=async function(parentId){
  if(!darfSchreiben())return;
  var ziel=(parentId===undefined)?D.ordner:parentId;
  var n=prompt('Name des neuen Ordners'+(ziel?(' in „'+ordnerName(ziel)+'"'):'')+':','');
  if(!n)return;
  try{await api('/folders',{method:'POST',body:{area:D.bereich,caseId:D.caseId,parentId:ziel,name:n}});
    await ladeBaum();render();T('Ordner „'+n+'" angelegt.');}catch(e){T(e.message);}
};
__dok.standardOrdner=async function(){
  if(!darfSchreiben())return;
  try{var r=await api('/folders/standard',{method:'POST',body:{area:D.bereich,caseId:D.caseId}});
    await ladeBaum();render();var n=Array.isArray(r.created)?r.created.length:0;
    T(n+' Register angelegt; Registerstruktur 00–12 vollständig.');}catch(e){T(e.message);}
};
__dok.ordnerMenue=function(ev,id){
  ev.preventDefault();ev.stopPropagation();
  var schreib=darfSchreiben();
  popupZeigen(ev,'<div class="kopf">'+esc(ordnerName(id))+'</div>'
    +(schreib?'<button onclick="__dok.popupZu();__dok.neuerOrdner(\''+jsn(id)+'\')">'+I('ordnerplus')+'Neuer Unterordner</button>'
    +'<button onclick="__dok.popupZu();__dok.ordnerUmbenennen(\''+jsn(id)+'\')">'+I('stift')+'Umbenennen</button>':'')
    +'<button onclick="__dok.popupZu();__dok.ordnerZip(\''+jsn(id)+'\')">'+I('runter')+'Als ZIP herunterladen</button>'
    +'<button title="Alle PDFs/Bilder dieses Ordners als EINE durchsuchbare PDF-Sammelmappe mit Inhaltsverzeichnis und Seitenstempeln" onclick="__dok.popupZu();__dok.eAkte(\''+jsn(id)+'\')">'+I('buch')+'E-Akte (PDF-Sammelmappe)</button>'
    +(schreib?'<div class="sep"></div>'
    +'<button class="rot" onclick="__dok.popupZu();__dok.ordnerLoeschen(\''+jsn(id)+'\')">'+I('muell')+'Ordner löschen</button>':'')
  );
};
__dok.ordnerUmbenennen=async function(id){
  var alt=ordnerName(id);
  var n=prompt('Neuer Ordnername:',alt);
  if(!n||n===alt)return;
  try{await api('/folders/'+encodeURIComponent(id),{method:'PATCH',body:{name:n}});await ladeBaum();render();T('Ordner umbenannt.');}catch(e){T(e.message);}
};
__dok.ordnerLoeschen=async function(id){
  try{
    await api('/folders/'+encodeURIComponent(id),{method:'DELETE'});
    if(D.ordner===id)D.ordner='';
    await ladeBaum();await ladeListe();render();T('Ordner gelöscht.');
  }catch(e){
    if(e.status===409&&confirm(e.message+'\n\nOrdner samt Unterordnern löschen? Die enthaltenen Dateien wandern in den Papierkorb (30 Tage wiederherstellbar).')){
      try{var r=await api('/folders/'+encodeURIComponent(id)+'?force=1',{method:'DELETE'});
        if(D.ordner===id)D.ordner='';
        await ladeBaum();await ladeListe();render();
        T('Ordner gelöscht - '+r.trashed+' Datei(en) liegen im Papierkorb.');}catch(e2){T(e2.message);}
    }else if(e.status!==409){T(e.message);}
  }
};

/* ---------- Datei-Aktionen ---------- */
function dateiVon(id){return (D.imKorb?D.korbDateien:D.dateien).find(function(d){return d.id===id;})||D.dateien.find(function(d){return d.id===id;});}
function auswahlIds(){return Object.keys(D.auswahl);}
__dok.ablage=function(art){
  var ids=auswahlIds();if(!ids.length)return;
  D.ablage={art:art,ids:ids,von:D.ordner};
  T(ids.length+' Datei(en) '+(art==='kopieren'?'kopiert':'ausgeschnitten')+' - Zielordner wählen und „Einfügen".');
  render();
};
__dok.einfuegen=async function(){
  if(!D.ablage)return;
  var a=D.ablage;D.ablage=null;
  if(a.art!=='kopieren'){verschiebeSicher(a.ids,D.ordner||'');return;}   /* D14: mit Konflikt-Nachfrage */
  try{
    for(var i=0;i<a.ids.length;i++){
      if(a.art==='kopieren')await api('/files/'+encodeURIComponent(a.ids[i])+'/copy',{method:'POST',body:{folderId:D.ordner}});
      else await api('/files/'+encodeURIComponent(a.ids[i]),{method:'PATCH',body:{folderId:D.ordner}});
    }
    D.auswahl={};await ladeBaum();await ladeListe();render();
    T(a.ids.length+' Datei(en) '+(a.art==='kopieren'?'eingefügt':'verschoben')+'.');
  }catch(e){T(e.message);}
};
__dok.umbenennenAuswahl=function(){var ids=auswahlIds();if(ids.length===1)__dok.umbenennen(ids[0]);};
__dok.umbenennen=async function(id){
  var d=dateiVon(id);if(!d)return;
  var n=prompt('Neuer Dateiname:',d.name);
  if(!n||n===d.name)return;
  try{var r=await api('/files/'+encodeURIComponent(id),{method:'PATCH',body:{name:n}});
    await ladeListe();render();T('Umbenannt in „'+r.name+'".');}catch(e){T(e.message);}
};
__dok.loeschenAuswahl=function(){__dok.loeschen(auswahlIds());};
__dok.loeschen=async function(ids){
  ids=Array.isArray(ids)?ids:[ids];
  if(!ids.length)return;
  if(!confirm(ids.length+' Datei(en) in den Papierkorb verschieben? (30 Tage wiederherstellbar)'))return;
  try{
    for(var i=0;i<ids.length;i++)await api('/files/'+encodeURIComponent(ids[i]),{method:'DELETE'});
    D.auswahl={};await ladeBaum();await ladeListe();render();
    T(ids.length+' Datei(en) in den Papierkorb verschoben.');
  }catch(e){T(e.message);}
};
__dok.wiederherstellen=async function(id){
  try{var r=await api('/files/'+encodeURIComponent(id)+'/restore',{method:'POST',body:{}});
    await ladeBaum();await ladeListe();render();
    T('Wiederhergestellt nach „'+ordnerName(r.folderId)+'".');}catch(e){T(e.message);}
};
__dok.endgueltig=async function(id){
  var d=dateiVon(id);
  if(!confirm('„'+(d?d.name:'Datei')+'" endgültig löschen? Das kann nicht rückgängig gemacht werden.'))return;
  try{await api('/files/'+encodeURIComponent(id)+'/purge',{method:'DELETE'});
    await ladeBaum();await ladeListe();render();T('Endgültig gelöscht.');}catch(e){T(e.message);}
};
__dok.herunterladen=async function(id){
  var d=dateiVon(id);if(!d)return;
  try{
    var url=d.mount
      ?'/api/documents/mounts/'+encodeURIComponent(D.mntId)+'/file?pfad='+encodeURIComponent(id)
      :d.spiegel
      ?'/api/documents/mirror/file?'+scopeQuery()+'&src='+encodeURIComponent(D.spSrc)+'&key='+encodeURIComponent(id)+(D.spSub?'&sub='+encodeURIComponent(D.spSub):'')
      :'/api/documents/files/'+encodeURIComponent(id);
    var res=await fetch(url,{credentials:'same-origin'});
    if(!res.ok)throw new Error('Download fehlgeschlagen ('+res.status+')');
    var blob=await res.blob();
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=d.name||'datei';
    document.body.appendChild(a);a.click();
    setTimeout(function(){try{URL.revokeObjectURL(a.href);a.remove();}catch(_e){}},4000);
  }catch(e){T(e.message);}
};

/* ---------- „…"-Menü + Ordner-Picker ---------- */
var popupEl=null;
function popupZeigen(ev,innen){
  __dok.popupZu();
  popupEl=document.createElement('div');
  popupEl.className='dok-pop';
  popupEl.innerHTML=innen;
  document.body.appendChild(popupEl);
  popupEl.style.maxHeight=(window.innerHeight-16)+'px';popupEl.style.overflowY='auto';
  var x=Math.min((ev.clientX||0),window.innerWidth-260),y=Math.min((ev.clientY||0)+6,window.innerHeight-popupEl.offsetHeight-8);
  popupEl.style.left=Math.max(8,x)+'px';popupEl.style.top=Math.max(8,y)+'px';
  setTimeout(function(){document.addEventListener('mousedown',popupAussen,true);},0);
}
function popupAussen(e){if(popupEl&&!popupEl.contains(e.target))__dok.popupZu();}
__dok.popupZu=function(){
  document.removeEventListener('mousedown',popupAussen,true);
  if(popupEl){try{popupEl.remove();}catch(_e){}popupEl=null;}
};
/* Escape schliesst NUR das oberste Untermenue bzw. den Einstellungs-Dialog des Explorers -
   nicht das ganze Modal (Nutzerfund 25.07.). Capture auf window laeuft VOR dem globalen
   Modal-Escape; stopPropagation haelt das Ereignis von allen nachgelagerten Handlern fern. */
window.addEventListener('keydown',function(e){
  if(e.key!=='Escape'&&e.key!=='Esc')return;
  if(dokMobil()&&el('mobileOnlineSheet')?.classList.contains('is-open')){e.preventDefault();e.stopImmediatePropagation();window.__mobileUI.closeSheet();return;}
  if(dokMobil()&&DM.dialog){e.preventDefault();e.stopImmediatePropagation();dmLeaveDialog();return;}
  if(document.getElementById('dokAnnPop')){e.preventDefault();if(dokMobil())e.stopImmediatePropagation();else e.stopPropagation();__dok.annPopZu();return;}
  if(popupEl){e.preventDefault();e.stopPropagation();__dok.popupZu();return;}
  if(document.getElementById('dokD8Dlg')){e.preventDefault();e.stopPropagation();__dok.d8Zu();return;}
  if(document.getElementById('dokDlg')){e.preventDefault();e.stopPropagation();__dok.dlgZu();return;}
  if(D.lese&&D.lese.an){
    e.preventDefault();e.stopPropagation();
    if(D.lese.voll){D.lese.voll=false;leseVollbildSync();return;}
    __dok.leseZurueck();return;
  }
  if(dokIstOffen()&&(Object.keys(D.auswahl||{}).length||D.tagFilter||D.ablage)){e.preventDefault();e.stopPropagation();D.auswahl={};D.tagFilter='';D.ablage=null;render();wahlLeisteSync();}
},true);
__dok.mehrMenue=function(ev,id){
  var d=dateiVon(id);if(!d)return;
  var schreib=darfSchreiben();
  var h='<div class="kopf" title="'+esc(d.name)+'">'+esc(d.name.length>34?d.name.slice(0,32)+'…':d.name)+'</div>';
  if(d.spiegel){
    h+='<button onclick="__dok.popupZu();__dok.leseOeffnen(\''+jsn(id)+'\')">'+I('buch')+'Öffnen (Leseansicht)</button>'
      +'<button onclick="__dok.popupZu();__dok.herunterladen(\''+jsn(id)+'\')">'+I('runter')+'Herunterladen</button>'
      +'<div class="sep"></div><div class="kopf">Bearbeitung im Herkunftsmodul</div>';
    popupZeigen(ev,h);return;
  }
  if(d.mount){
    h+='<button onclick="__dok.popupZu();__dok.leseOeffnen(\''+jsn(id)+'\')">'+I('buch')+'Öffnen (Leseansicht)</button>'
      +'<button onclick="__dok.popupZu();__dok.herunterladen(\''+jsn(id)+'\')">'+I('runter')+'Herunterladen</button>'
      +'<div class="sep"></div><div class="kopf">Verbindung: Lesen und Hochladen - Bearbeitung auf der Gegenseite</div>';
    popupZeigen(ev,h);return;
  }
  if(D.imKorb){
    h+='<button '+(schreib?'':'disabled ')+'onclick="__dok.popupZu();__dok.wiederherstellen(\''+jsn(id)+'\')">'+I('zurueck')+'Wiederherstellen</button>'
      +'<button '+(schreib?'':'disabled ')+'class="rot" onclick="__dok.popupZu();__dok.endgueltig(\''+jsn(id)+'\')">'+I('muell')+'Endgültig löschen</button>';
  }else{
    h+='<button onclick="__dok.popupZu();__dok.leseOeffnen(\''+jsn(id)+'\')">'+I('buch')+'Öffnen (Leseansicht)</button>'
      +'<button onclick="__dok.popupZu();__dok.herunterladen(\''+jsn(id)+'\')">'+I('runter')+'Herunterladen</button>'
      +'<div class="sep"></div>'
      +'<button '+(schreib?'':'disabled ')+'onclick="__dok.popupZu();__dok.umbenennen(\''+jsn(id)+'\')">'+I('stift')+'Umbenennen</button>'
      +'<button '+(schreib?'':'disabled ')+'onclick="__dok.zielWahl(event,\''+jsn(id)+'\',\'kopieren\')">'+I('kopie')+'Kopieren nach …</button>'
      +'<button '+(schreib?'':'disabled ')+'onclick="__dok.zielWahl(event,\''+jsn(id)+'\',\'verschieben\')">'+I('pfeil')+'Verschieben nach …</button>'
      +'<div class="sep"></div>'
      +'<button '+(schreib&&['pdf','img'].indexOf(typVon(d.name,d.mimeType))>=0?'':'disabled ')+'title="Textebene lesen bzw. Texterkennung (OCR) ausführen und für die Suche indexieren" onclick="__dok.popupZu();__dok.textErneut(\''+jsn(id)+'\')">'+I('lupe')+'Text auslesen (OCR)</button>'
      +'<button title="Zusammenfassung, wichtige Punkte und Fristen aus dem indexierten Text (erst Text auslesen/OCR)" onclick="__dok.popupZu();__dok.kiAnalyse(\''+jsn(id)+'\')">'+I('blitz')+'KI-Analyse</button>'
      +'<button '+((d.spiegel||d.mount)?'disabled ':'')+'onclick="__dok.popupZu();__dok.tagDialog(\''+jsn(id)+'\')">'+I('stift')+'Markierung …</button>'
      +'<button '+((d.spiegel||d.mount)?'disabled ':'')+'onclick="__dok.popupZu();__dok.notizDialog(\''+jsn(id)+'\')">'+I('stift')+'Notiz …'+(d.note?' •':'')+'</button>'
      +'<button '+((d.spiegel||d.mount)?'disabled ':'')+'title="Datei im Browser öffnen (neuer Tab) - Bilder, PDF, Video und Audio zeigt der Browser direkt" onclick="__dok.popupZu();__dok.oeffnen(\''+jsn(id)+'\')">'+I('buch')+'Öffnen (neuer Tab)</button>'
      +'<button '+((d.spiegel||d.mount)?'disabled ':'')+'title="Neuen E-Mail-Entwurf im eigenen Fenster öffnen - bei Mehrfachauswahl werden alle gewählten Dateien angehängt" onclick="__dok.popupZu();__dok.perMail(\''+jsn(id)+'\')">'+I('brief')+'Per E-Mail senden</button>'
      +'<button '+((d.spiegel||d.mount)?'disabled ':'')+'title="Zur zentralen Wiedervorlagenliste hinzufügen" onclick="__dok.popupZu();__dok.wvDialog(\''+jsn(id)+'\')">'+I('lupe')+'Wiedervorlage …'+(d.resubmitAt?' •':'')+'</button>'
      +'<button '+((d.spiegel||d.mount)?'disabled ':'')+'title="Frühere Fassungen dieser Datei (bei Überschreiben automatisch gesichert)" onclick="__dok.popupZu();__dok.versionenDialog(\''+jsn(id)+'\')">'+I('buch')+'Versionen …</button>'
      +'<button '+((d.spiegel||d.mount)||!schreib?'disabled ':'')+'title="Inhalt ersetzen - die bisherige Fassung bleibt als Version erhalten" onclick="__dok.popupZu();__dok.ersetzenWahl(\''+jsn(id)+'\')">'+I('pfeil')+'Neue Version hochladen …</button>'
      +'<button onclick="__dok.popupZu();__dok.favToggle(\''+jsn(id)+'\')">'+I('ordnerplus')+(istFav(id)?'Aus Schnellzugriff entfernen':'Zum Schnellzugriff (Favorit)')+'</button>'
      +'<button '+((D.bereich==='case'&&D.caseId&&darfSchreiben())?'':'disabled title="Nur in einer Fallakte mit Schreibrecht verfügbar" ')+'onclick="__dok.popupZu();__dok.dokuVerknuepfen(\''+jsn(id)+'\')">'+I('kette')+'In Falldoku verknüpfen</button>'
      +'<button '+((d.spiegel||d.mount)?'disabled ':'')+'title="Kopie in den Posteingang - vorhandener Text wird mitgegeben, dort OCR/KI-Vorschläge starten" onclick="__dok.popupZu();__dok.zumPosteingang(\''+jsn(id)+'\')">'+I('pfeil')+'In den Posteingang (KI-Prüfung)</button>'
      +'<div class="sep"></div>'
      +'<button '+(schreib?'':'disabled ')+'class="rot" onclick="__dok.popupZu();__dok.loeschen(\''+jsn(id)+'\')">'+I('muell')+'Löschen</button>';
  }
  popupZeigen(ev,h);
};
__dok.zielWahl=function(ev,id,art){
  var h='<div class="kopf">'+(art==='kopieren'?'Kopieren':'Verschieben')+' nach …</div>'
    +'<button onclick="__dok.zielAus(\''+jsn(id)+'\',\''+art+'\',\'\')">'+SVG_ORDNER+' (Hauptordner)</button>';
  function zweig(pid,tiefe){
    kinderVon(pid).forEach(function(f){
      h+='<button style="padding-left:'+(10+tiefe*16)+'px" onclick="__dok.zielAus(\''+jsn(id)+'\',\''+art+'\',\''+jsn(f.id)+'\')">'+SVG_ORDNER+' '+esc(f.name)+'</button>';
      zweig(f.id,tiefe+1);
    });
  }
  zweig('',1);
  popupZeigen(ev,h);
};
__dok.zielAus=async function(id,art,ziel){
  __dok.popupZu();
  try{
    if(art==='kopieren'){var r=await api('/files/'+encodeURIComponent(id)+'/copy',{method:'POST',body:{folderId:ziel}});T('Kopiert nach „'+ordnerName(ziel)+'" („'+r.name+'").');}
    else{await verschiebeSicher([id],ziel);return;}
    await ladeBaum();await ladeListe();render();
  }catch(e){T(e.message);}
};

/* ---------- Drag & Drop ---------- */
__dok.dragDatei=function(ev,id){
  var ids=D.auswahl[id]?auswahlIds():[id];
  D.drag={art:'datei',ids:ids};
  try{ev.dataTransfer.setData('text/plain',ids.join(','));ev.dataTransfer.effectAllowed='move';}catch(_e){}
};
__dok.dragOrdner=function(ev,id){
  D.drag={art:'ordner',id:id};
  try{ev.dataTransfer.setData('text/plain',id);ev.dataTransfer.effectAllowed='move';}catch(_e){}
  ev.stopPropagation();
};
__dok.dragEnde=function(){
  D.drag=null;
  document.querySelectorAll('.dok-o.dropziel,.dok-bh.dropziel,.dok-kachel.dropziel,.dok-tisch tr.dropziel').forEach(function(x){x.classList.remove('dropziel');});
};
function zielErlaubt(ziel){
  if(!D.drag||!darfSchreiben())return false;
  if(D.imSpiegel&&D.drag.art==='datei')return false;
  if(D.drag.art==='datei'){
    if(ziel==='__korb__')return !D.imKorb;
    if(D.imKorb)return true;               /* aus dem Papierkorb heraus = Wiederherstellen in Zielordner */
    return ziel!==D.ordner;
  }
  if(ziel==='__korb__')return false;
  if(D.drag.id===ziel)return false;
  if(ziel&&nachfahren(D.drag.id).indexOf(ziel)>=0)return false;
  var q=D.baum.folders.find(function(f){return f.id===D.drag.id;});
  return !!q&&q.parentId!==(ziel||'');
}
__dok.dragUeber=function(ev,elm,ziel){
  if(!zielErlaubt(ziel))return;
  ev.preventDefault();ev.stopPropagation();
  elm.classList.add('dropziel');
};
__dok.dragWeg=function(elm){elm.classList.remove('dropziel');};
__dok.dropAuf=async function(ev,elm,ziel){
  elm.classList.remove('dropziel');
  if(!zielErlaubt(ziel))return;
  ev.preventDefault();ev.stopPropagation();
  var drag=D.drag;D.drag=null;
  try{
    if(drag.art==='ordner'){
      await api('/folders/'+encodeURIComponent(drag.id),{method:'PATCH',body:{parentId:ziel}});
      delete D.zu['ord:'+ziel];prefsMerken();
      await ladeBaum();render();
      T('Ordner „'+ordnerName(drag.id)+'" ist jetzt Unterordner von „'+ordnerName(ziel)+'".');
      return;
    }
    if(ziel==='__korb__'){
      for(var i=0;i<drag.ids.length;i++)await api('/files/'+encodeURIComponent(drag.ids[i]),{method:'DELETE'});
      T(drag.ids.length+' Datei(en) in den Papierkorb verschoben.');
    }else if(D.imKorb){
      for(var j=0;j<drag.ids.length;j++)await api('/files/'+encodeURIComponent(drag.ids[j])+'/restore',{method:'POST',body:{folderId:ziel}});
      T(drag.ids.length+' Datei(en) wiederhergestellt nach „'+ordnerName(ziel)+'".');
    }else{
      for(var k=0;k<drag.ids.length;k++)await api('/files/'+encodeURIComponent(drag.ids[k]),{method:'PATCH',body:{folderId:ziel}});
      T(drag.ids.length+' Datei(en) nach „'+ordnerName(ziel)+'" verschoben.');
    }
    D.auswahl={};await ladeBaum();await ladeListe();render();
  }catch(e){T(e.message);}
};
__dok.sekUeber=function(ev,elm){
  if(!D.drag||D.drag.art!=='ordner'||!darfSchreiben())return;
  var q=D.baum.folders.find(function(f){return f.id===D.drag.id;});
  if(!q||!q.parentId)return;
  ev.preventDefault();elm.classList.add('dropziel');
};
__dok.sekDrop=async function(ev,elm){
  elm.classList.remove('dropziel');
  if(!D.drag||D.drag.art!=='ordner')return;
  ev.preventDefault();
  var id=D.drag.id;D.drag=null;
  try{await api('/folders/'+encodeURIComponent(id),{method:'PATCH',body:{parentId:''}});
    await ladeBaum();render();T('Ordner „'+ordnerName(id)+'" liegt wieder auf der obersten Ebene.');}catch(e){T(e.message);}
};

/* Upload aus dem Finder: Banner wie bei Nextcloud (Zaehler-Technik gegen Flackern). */
var dragTiefe=0;
function hatDateien(e){
  var t=e.dataTransfer&&e.dataTransfer.types;if(!t)return false;
  for(var i=0;i<t.length;i++)if(t[i]==='Files')return true;
  return false;
}
function dropBannerAnbinden(){
  var mitte=el('dokMitte'),banner=el('dokDropBanner'),text=el('dokDropText');
  if(!mitte||mitte.__dokDrop)return;
  mitte.__dokDrop=true;
  function an(){
    var gesperrt=D.imKorb||D.imSpiegel||!darfSchreiben();
    banner.classList.toggle('gesperrt',gesperrt);
    text.innerHTML=gesperrt
      ?(I('sperr')+' Hier ist keine Ablage möglich')
      :(I('upload')+' Zum Hochladen hier loslassen - Ziel: „'+esc(D.imMount?(D.mntLabel+(D.mntTeile.length?' › '+D.mntTeile.join(' › '):'')):(D.ordner?ordnerName(D.ordner):'(Hauptordner)'))+'"');
    banner.classList.add('an');
  }
  mitte.addEventListener('dragenter',function(e){if(hatDateien(e)){e.preventDefault();dragTiefe++;an();}});
  mitte.addEventListener('dragover',function(e){if(hatDateien(e))e.preventDefault();});
  mitte.addEventListener('dragleave',function(e){if(hatDateien(e)){dragTiefe=Math.max(0,dragTiefe-1);if(!dragTiefe)banner.classList.remove('an');}});
  mitte.addEventListener('drop',function(e){
    if(!hatDateien(e))return;
    e.preventDefault();dragTiefe=0;banner.classList.remove('an');
    if(D.imKorb||D.imSpiegel||!darfSchreiben()){T('Hier ist keine Ablage möglich.');return;}
    var fl=[];for(var i=0;i<(e.dataTransfer.files||[]).length;i++)fl.push(e.dataTransfer.files[i]);
    if(fl.length)dateienHochladen(fl);
  });
}

/* ---------- Upload + Textauslesen (PDF-Textebene; OCR-Warteschlange = D5) ---------- */
__dok.uploadWahl=function(input){
  var fl=[];for(var i=0;i<(input.files||[]).length;i++)fl.push(input.files[i]);
  input.value='';
  if(fl.length)dateienHochladen(fl);
};
function dateiAlsBase64(file){
  return new Promise(function(res,rej){
    var r=new FileReader();
    r.onload=function(){var s=String(r.result||'');res(s.slice(s.indexOf(',')+1));};
    r.onerror=function(){rej(new Error('Datei nicht lesbar: '+file.name));};
    r.readAsDataURL(file);
  });
}
/* 2026-07-27 auf den Strom-Upload umgestellt (Explorer-Knopf, Ziehen-und-Ablegen UND
   Ordner-Upload laufen alle durch diese eine Funktion). Die Base64-Umkodierung entfaellt
   ersatzlos; Fortschrittsbalken und Abbrechen kommen aus __dokStrom. Die Vorabpruefung nennt
   jetzt die ECHTE Servergrenze statt einer fest einkodierten 100 - und sagt beide Zahlen. */
async function dateienHochladen(dateien){
  if(D.imMount){await mountHochladen(dateien);return;}
  var okZahl=0,abgebrochen=0;
  var S=window.__dokStrom;
  if(S&&S.pruefen){try{await S.pruefen();}catch(_e){}}
  var maxB=(S&&S.grenze)?S.grenze():(1024*1024*1024);
  var maxT=(S&&S.grenzeText)?S.grenzeText():'1024 MB';
  var grT=(S&&S.gr)?S.gr:function(b){return (b/1048576).toFixed(1)+' MB';};
  for(var i=0;i<dateien.length;i++){
    var f=dateien[i];
    if(f.size>maxB){T('„'+f.name+'" ist '+grT(f.size)+' groß, erlaubt sind höchstens '+maxT+' - übersprungen.');continue;}
    D.laufend++;render();
    try{
      var r;
      if(S&&S.upload){
        r=await S.upload({area:D.bereich,caseId:D.caseId,folderId:D.ordner,file:f,name:f.name});
      }else{
        var b64=await dateiAlsBase64(f);
        r=await api('/files',{method:'POST',body:{area:D.bereich,caseId:D.caseId,folderId:D.ordner,fileName:f.name,mimeType:f.type||'application/octet-stream',dataBase64:b64}});
      }
      okZahl++;
      if(r.ocrStatus==='pending'&&typVon(f.name,f.type)==='pdf'){
        textAusPdf(r.id,f).catch(function(){});
      }else if(r.ocrStatus==='pending'){
        __dok.ocrStart(r.id);
      }
    }catch(e){
      if(e&&e.abgebrochen){abgebrochen++;}
      else T('„'+f.name+'": '+e.message);
    }
    finally{D.laufend=Math.max(0,D.laufend-1);}
  }
  try{await ladeBaum();await ladeListe();}catch(_e){}
  render();
  if(okZahl)T(okZahl+' Datei(en) hochgeladen'+(abgebrochen?(', '+abgebrochen+' abgebrochen'):'')+'.');
  else if(abgebrochen)T(abgebrochen+' Upload(s) abgebrochen - es wurde nichts gespeichert.');
}
/* Upload zur externen Verbindung: kein Volltext-Index (die Datei liegt auf der Gegenseite). */
/* BEWUSST NICHT auf den Strom umgestellt: der Inhalt muss hier ohnehin komplett im Server
   liegen, um ihn an den Anbieter (WebDAV/OneDrive/Google Drive/Lokalordner) weiterzureichen -
   ein Strom brächte nichts. Es gilt daher die Grenze des alten Weges, und die Meldung sagt das
   jetzt auch (bisher stand hier eine fest einkodierte 100). */
async function mountHochladen(dateien){
  var ok=0;
  var grM=(window.__dokStrom&&window.__dokStrom.gr)?window.__dokStrom.gr:function(b){return (b/1048576).toFixed(1)+' MB';};
  var maxM=(window.__dokStrom&&window.__dokStrom.grenzeAlt)||250*1024*1024;
  for(var i=0;i<dateien.length;i++){
    var f=dateien[i];
    if(f.size>maxM){T('„'+f.name+'" ist '+grM(f.size)+' groß; zur externen Verbindung sind höchstens '+grM(maxM)+' möglich - übersprungen.');continue;}
    D.laufend++;render();
    try{
      var b64=await dateiAlsBase64(f);
      await api('/mounts/'+encodeURIComponent(D.mntId)+'/upload',{method:'POST',body:{pfad:D.mntTeile.join('/'),fileName:f.name,dataBase64:b64}});
      ok++;
    }catch(e){T('„'+f.name+'": '+e.message);}
    finally{D.laufend=Math.max(0,D.laufend-1);}
  }
  try{await ladeListe();}catch(_e){}
  render();
  if(ok)T(ok+' Datei(en) zur Verbindung hochgeladen (extern gespeichert, ohne Volltext-Index).');
}
/* pdf.js kommt vom EIGENEN Server (/ocr-assets, wie die Finanz-OCR) - siehe __ocrAssets(). */
function skriptLaden(src){
  return new Promise(function(res,rej){
    var s=document.createElement('script');
    s.src=src;s.onload=res;s.onerror=function(){rej(new Error('Baustein nicht ladbar: '+src));};
    document.head.appendChild(s);
  });
}
async function pdfjsSicher(){
  if(window.pdfjsLib)return window.pdfjsLib;
  var oa=(typeof window.__ocrAssets==='function')?window.__ocrAssets():null;
  var quelle=oa&&oa.primary?oa.primary:{pdf:'/ocr-assets/pdf.min.js',pdfWorker:'/ocr-assets/pdf.worker.min.js'};
  await skriptLaden(quelle.pdf);
  if(!window.pdfjsLib)throw new Error('pdf.js steht nicht bereit.');
  try{window.pdfjsLib.GlobalWorkerOptions.workerSrc=quelle.pdfWorker;}catch(_e){}
  return window.pdfjsLib;
}
async function textAusPdf(fileId,file){
  D.laufend++;render();
  try{
    var pdfjs=await pdfjsSicher();
    var buf=new Uint8Array(await file.arrayBuffer());
    var pdf=await pdfjs.getDocument({data:buf}).promise;
    var seiten=[],gesamt=0;
    for(var s=1;s<=pdf.numPages;s++){
      var seite=await pdf.getPage(s);
      var tc=await seite.getTextContent();
      var text=(tc.items||[]).map(function(it){return it.str||'';}).join(' ').replace(/\s+/g,' ').trim();
      if(text){seiten.push({page:s,text:text});gesamt+=text.length;}
    }
    if(gesamt>40){
      await api('/files/'+encodeURIComponent(fileId)+'/text',{method:'POST',body:{pages:seiten,pagesTotal:pdf.numPages,ocrStatus:'done'}});
      T('„'+file.name+'": Text ausgelesen ('+pdf.numPages+' Seiten) - jetzt per Volltext auffindbar.');
    }else{
      await api('/files/'+encodeURIComponent(fileId),{method:'PATCH',body:{pages:pdf.numPages}});
      __dok.ocrStart(fileId);T('„'+file.name+'“: keine Textebene (Scan) - Texterkennung eingereiht.');
    }
  }catch(e){T('Textauslesen „'+file.name+'": '+e.message);}
  finally{
    D.laufend=Math.max(0,D.laufend-1);
    try{await ladeListe();}catch(_e){}
    render();
  }
}
__dok.textErneut=async function(id){
  var d=dateiVon(id);if(!d)return;
  if(typVon(d.name,d.mimeType)==='img'){__dok.ocrStart(id);return;}
  try{
    var res=await fetch('/api/documents/files/'+encodeURIComponent(id),{credentials:'same-origin'});
    if(!res.ok)throw new Error('Datei nicht ladbar ('+res.status+')');
    var blob=await res.blob();
    await textAusPdf(id,new File([blob],d.name,{type:d.mimeType||'application/pdf'}));
  }catch(e){T(e.message);}
};

/* ---------- Suche (Name lokal, Volltext via FTS-Index) ---------- */
__dok.suchModus=function(m){
  D.suchModus=m;
  if(m==='name'){D.suche=null;}else{D.nameFilter='';}
  render();
  var sf=el('dokSuchfeld');if(sf)sf.focus();
};
__dok.suchTippen=function(){
  if(D.suchModus!=='name')return;
  D.nameFilter=String((el('dokSuchfeld')||{}).value||'');
  var lauf=el('dokLauf');if(lauf&&!D.suche)lauf.innerHTML=inhaltHTML();
};
__dok.suchStart=async function(){
  if(D.suchModus==='name')return;
  var q=String((el('dokSuchfeld')||{}).value||'').trim();
  if(!q)return;
  var raum=String((el('dokSuchraum')||{}).value||'bereich');
  var lauf=el('dokLauf');
  if(lauf)lauf.innerHTML='<div class="dok-lade">'+I('lupe')+' Suche läuft - der Volltext-Index wird abgefragt …</div>';
  try{
    var extra=D.suchModus==='ki'?'&voll=1&limit=30':'';
    var r=await api('/search?'+scopeQuery()+'&q='+encodeURIComponent(q)+(raum==='ordner'&&D.ordner?'&folderId='+encodeURIComponent(D.ordner):'')+extra);
    D.suche={q:q,raum:raum,hits:r.hits||[],nameHits:r.nameHits||[],skipped:r.skipped||[],
      ki:D.suchModus==='ki'?{status:(r.hits&&r.hits.length)?'laeuft':'leer'}:null};
    render();
    if(D.suche.ki&&D.suche.ki.status==='laeuft')kiAntwortHolen(q);
  }catch(e){T(e.message);D.suche=null;render();}
};
/* KI-Antwort (D5): FTS-Fundstellen als Auszuege an die KI-Direktverbindung - Antwort als
   striktes JSON (antwort + quellen), damit die Zitat-Chips ohne Textparserei entstehen.
   Systemprompt kommt aus der Promptbibliothek (dok.suche, editierbar wie alle anderen). */
async function kiAntwortHolen(frage){
  var s=D.suche;if(!s||!s.ki)return;
  try{
    if(typeof providerCall!=='function')throw new Error('Der KI-Baustein ist nicht geladen.');
    /* Bis 2026-07-26 wurde hier nur auf ein leeres ensureAIConfig-Ergebnis geprueft - das kommt
       nie vor, die Funktion liefert immer ein Objekt. Der Zweig war damit tot und die Nutzerin
       bekam statt der Erklaerkarte den Roh-Fehlertext aus providerCall. */
    if(!(window.__aiVerbindungBereit?window.__aiVerbindungBereit():true)){if(D.suche===s)s.ki={status:'fehlt'};suchNurLauf();return;}
    var c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
    var teile=s.hits.slice(0,8).map(function(h,i){
      var txt=String(h.text||h.snippet||'').replace(/\[\[|\]\]/g,'');
      return (i+1)+'. Datei: '+h.file.name+' | Seite '+h.page+'\n'+txt.slice(0,3500);
    });
    var kopf=(window.__aiTplReg?window.__aiTplReg('dok.suche',DOK_SUCHE_STD):DOK_SUCHE_STD)||DOK_SUCHE_STD;
    var prompt=kopf+'\n\nFRAGE:\n'+frage+'\n\nTEXTAUSZÜGE:\n'+teile.join('\n\n');
    var schema={type:'object',additionalProperties:false,required:['antwort','quellen'],properties:{
      antwort:{type:'string'},
      quellen:{type:'array',items:{type:'object',additionalProperties:false,required:['datei','seite'],properties:{datei:{type:'string'},seite:{type:'number'}}}}}};
    window.__aiModuleKey='dokSuche';
    var obj=await providerCall(prompt,schema,c,[]);
    if(D.suche!==s)return; /* Nutzer hat inzwischen neu gesucht */
    s.ki={status:'fertig',antwort:String((obj&&obj.antwort)||''),quellen:Array.isArray(obj&&obj.quellen)?obj.quellen:[]};
  }catch(e){
    if(D.suche===s)s.ki={status:'fehler',text:String((e&&e.message)||e).slice(0,300)};
  }
  suchNurLauf();
}
function suchNurLauf(){var lauf=el('dokLauf');if(lauf&&D.suche)lauf.innerHTML=sucheHTML();}
__dok.sucheZu=function(){D.suche=null;render();};
function snippetHTML(s){
  return esc(String(s||'')).replace(/\[\[/g,'<mark>').replace(/\]\]/g,'</mark>');
}
function sucheHTML(){
  var s=D.suche;
  var h='<div class="dok-pfad" style="padding:6px 0 8px">Suche: <b>„'+esc(s.q)+'"</b>&nbsp;· '+s.hits.length+' Fundstelle(n)'
    +(s.nameHits.length?(' · '+s.nameHits.length+' Namenstreffer'):'')+'</div>';
  if(s.ki){
    if(s.ki.status==='laeuft'){
      h+='<div class="dok-aik"><div class="dok-aikk">'+I('blitz')+' KI-Antwort</div><div class="dok-lade" style="padding:2px 0">Die KI liest die Fundstellen und formuliert eine belegte Antwort …</div></div>';
    }else if(s.ki.status==='leer'){
      h+='<div class="dok-aik"><div class="dok-aikk">'+I('blitz')+' KI-Antwort</div>Keine indexierten Fundstellen - dazu kann die KI nichts Belegtes sagen.'
        +(s.skipped.length?' <span class="dok-hinweis">'+s.skipped.length+' Dokument(e) sind noch nicht ausgelesen (Status „OCR ausstehend").</span>':'')+'</div>';
    }else if(s.ki.status==='fehlt'){
      h+='<div class="dok-aik"><div class="dok-aikk">'+I('blitz')+' KI-Antwort</div>Dafür wird eine KI-Direktverbindung benötigt - das Einrichtungsmenü wurde geöffnet.</div>';
    }else if(s.ki.status==='fehler'){
      h+='<div class="dok-aik"><div class="dok-aikk">'+I('blitz')+' KI-Antwort</div>Fehlgeschlagen: '+esc(s.ki.text||'')+'</div>';
    }else{
      h+='<div class="dok-aik"><div class="dok-aikk">'+I('blitz')+' KI-Antwort</div>'
        +'<div class="dok-aikt">'+((typeof window.__aiMarkdown==='function')?window.__aiMarkdown(s.ki.antwort):esc(s.ki.antwort).replace(/\n/g,'<br>'))+'</div>';
      (s.ki.quellen||[]).slice(0,10).forEach(function(qz){
        var hit=s.hits.find(function(x){return x.file.name===qz.datei&&x.page===qz.seite;})
             ||s.hits.find(function(x){return x.file.name===qz.datei;});
        if(hit){
          h+='<span class="dok-zit" title="Fundstelle in der Leseansicht öffnen" onclick="__dok.leseAusSuche(\''+jsn(hit.file.id)+'\',\''+jsn(hit.file.folderId||'')+'\','+(Number(qz.seite)||hit.page)+')">'+I('buch')+esc(qz.datei)+' · S. '+esc(String(qz.seite))+'</span>';
        }else{
          h+='<span class="dok-zit" style="cursor:default" title="Quelle ohne passende Fundstelle">'+esc(qz.datei)+' · S. '+esc(String(qz.seite))+'</span>';
        }
      });
      h+='</div>';
    }
  }
  if(!s.hits.length&&!s.nameHits.length)h+='<div class="dok-leer">Keine Treffer.</div>';
  s.hits.forEach(function(tr){
    var pf=ordnerPfad(tr.file.folderId).join(' › ')||'(Hauptordner)';
    h+='<div class="dok-fund"><div class="fk"><b>'+esc(tr.file.name)+'</b><span>'+esc(pf)+'</span><span>Seite '+tr.page+'</span></div>'
      +'<div class="fs">„… '+snippetHTML(tr.snippet)+' …"</div>'
      +'<button class="dok-btn" onclick="__dok.trefferZeigen(\''+jsn(tr.file.folderId||'')+'\',\''+jsn(tr.file.id)+'\')">Im Ordner zeigen</button> '
      +'<button class="dok-btn" title="Auf der Fundseite öffnen" onclick="__dok.leseAusSuche(\''+jsn(tr.file.id)+'\',\''+jsn(tr.file.folderId||'')+'\','+tr.page+')">'+I('buch')+'Auf Seite '+tr.page+' öffnen</button></div>';
  });
  if(s.nameHits.length){
    h+='<div class="dok-pfad" style="padding:4px 0">Dateinamens-Treffer</div>';
    s.nameHits.forEach(function(f){
      h+='<div class="dok-fund"><div class="fk"><b>'+esc(f.name)+'</b><span>'+esc(ordnerPfad(f.folderId).join(' › ')||'(Hauptordner)')+'</span>'
        +'<button class="dok-btn" style="margin-left:auto" onclick="__dok.trefferZeigen(\''+jsn(f.folderId||'')+'\',\''+jsn(f.id)+'\')">Im Ordner zeigen</button></div></div>';
    });
  }
  if(s.skipped.length){
    h+='<div class="dok-hinweis">'+s.skipped.length+' Dokument(e) übersprungen (Text noch nicht ausgelesen): '
      +s.skipped.slice(0,5).map(function(x){return '„'+esc(x.name)+'"';}).join(', ')+(s.skipped.length>5?' …':'')
      +' - Klick auf den Status „OCR ausstehend" in der Dateiliste startet die Texterkennung.</div>';
  }
  return h;
}
__dok.trefferZeigen=async function(folderId,fileId){
  D.suche=null;D.ordner=folderId;D.imKorb=false;D.auswahl={};D.auswahl[fileId]=1;D.fokus=fileId;
  try{await ladeListe();render();}catch(e){T(e.message);}
};

/* ---------- Einstellungen (Speicherort büroweit + je Fall) ---------- */
function cfgNeuZeichnen(){
  /* Die Einstellungen leben doppelt (Dialog + eingebettet im Einstellungsmenue):
     nach Aenderungen den Ort neu zeichnen, der gerade offen ist - sonst legte sich
     der Vollbild-Dialog ueber das Einstellungsmenue und dessen Liste blieb alt. */
  if(el('dokDlg')){__dok.dlgZu();__dok.einstellungen();return;}
  var embed=document.querySelector('.dok-cfg-scroll.dok-cfg-embed');
  if(embed&&embed.parentElement)__dok.einstellungen(embed.parentElement);
}
function cfgScroller(wurzel){
  /* Scroller ist im Dialog die Karte selbst, eingebettet der naechste
     scrollende Vorfahr (sonst das Fenster). */
  var sc=wurzel.classList.contains('dok-cfg-embed')?null:wurzel;
  if(!sc){var p=wurzel.parentElement;
    while(p&&p!==document.body){var st=getComputedStyle(p);
      if(/auto|scroll/.test(st.overflowY)&&p.scrollHeight>p.clientHeight+4){sc=p;break;}
      p=p.parentElement;}}
  return sc;
}
__dok.cfgSpringen=function(a,i){
  var wurzel=a.closest('.dok-cfg-scroll');if(!wurzel)return;
  var ziel=wurzel.querySelector('.cfg-sekt[data-sekt="'+i+'"]');if(!ziel)return;
  /* Abzug = echte Leistenhoehe: die feste scroll-margin reicht nicht, sobald
     die Sprungleiste im schmalen Dialog auf zwei Zeilen umbricht. */
  var nav=wurzel.querySelector('.dok-cfg-nav');
  var abzug=(nav?nav.getBoundingClientRect().height:0)+10;
  var sc=cfgScroller(wurzel);
  if(sc)sc.scrollTo({top:sc.scrollTop+ziel.getBoundingClientRect().top-sc.getBoundingClientRect().top-abzug,behavior:'smooth'});
  else window.scrollTo({top:window.scrollY+ziel.getBoundingClientRect().top-abzug,behavior:'smooth'});
};
function cfgNavBinden(wurzel){
  /* Aktive Sprungmarke beim Scrollen. Capture am Fenster faengt auch Container-
     Scrolls - der richtige Scroller steht beim Binden noch nicht fest, weil die
     Karten erst nachladen und der Container bis dahin evtl. gar nicht scrollt. */
  var nav=wurzel&&wurzel.querySelector('.dok-cfg-nav');if(!nav)return;
  var tick=function(){
    if(!wurzel.isConnected){window.removeEventListener('scroll',tick,true);return;}
    var kante=nav.getBoundingClientRect().bottom+16,akt=0;
    [].forEach.call(wurzel.querySelectorAll('.cfg-sekt[data-sekt]'),function(s,ix){
      if(s.getBoundingClientRect().top<=kante)akt=ix;});
    [].forEach.call(nav.querySelectorAll('a[data-sprung]'),function(l,ix){
      l.classList.toggle('aktiv',ix===akt);});
  };
  window.addEventListener('scroll',tick,{passive:true,capture:true});
  tick();
}
__dok.einstellungen=async function(zielEl){
  /* D26b: mit zielEl (Element) wird OHNE Dialograhmen direkt in den Container gerendert
     (Admin-Panel-Tab); ohne Argument wie immer als Dialog ueber allem. */
  var eingebettet=!!(zielEl&&zielEl.nodeType===1);
  var cfg={defaultDir:'',storageRoot:'',legacyLocations:[]};
  try{cfg=await api('/config');}catch(e){T(e.message);}
  D.cfg=cfg;
  /* Verbindungsliste frisch holen: eingebettet laeuft ladeBaum nie, und nach dem
     Anlegen/Entfernen zeichnet cfgNeuZeichnen ueber genau diesen Weg neu. */
  await ladeMounts();
  var darf=darfSpeicherort();
  var admin=!!nutzer().isAdmin;
  var storageRoot=String(cfg.storageRoot||cfg.baseDir||'');
  var h=(eingebettet?'':'<div class="dok-dlg-hg" id="dokDlg" onclick="if(event.target===this)__dok.dlgZu()"><div class="dok-dlg">')
    +'<div class="dok-cfg-scroll'+(eingebettet?' dok-cfg-embed':'')+'">'+(eingebettet?'':'<h3>Einstellungen · Datei-Explorer</h3>')
    +'<p class="unter">Die Marke auf jeder Karte zeigt die Reichweite: <span class="dok-marke mb">Büroweit</span> gilt für alle im Büro, <span class="dok-marke mp">Nur Sie</span> für Ihr Konto, <span class="dok-marke mg">Dieses Gerät</span> nur für diesen Browser. Klapp-Zustand, Ansicht und Sortierung des Explorers merkt sich der Server automatisch je Nutzer.</p>'
    +'<div class="dok-cfg-nav">'+['Überblick','Ablage','Automatik','Sicherung','Verbindungen &amp; Freigabe'].map(function(t,i){return '<a data-sprung="'+i+'"'+(i?'':' class="aktiv"')+' onclick="__dok.cfgSpringen(this,'+i+')">'+(i?t:'<b>'+t+'</b>')+(i?'':'<span class="warnpunkt" title="Warnung: wenig Speicherplatz"></span>')+'</a>';}).join('')+'</div>'
    +'<div class="dok-cfg-grid">'
    +'<div class="cfg-sekt" data-sekt="0" style="order:0">Überblick – erst sehen, dann stellen</div>'
    +'<div class="cfg-sekt" data-sekt="1" style="order:10">Ablage</div>'
    +'<div class="cfg-sekt" data-sekt="2" style="order:20">Automatik</div>'
    +'<div class="cfg-sekt" data-sekt="3" style="order:30">Sicherung – Status · Manuell · Zeitpläne · Erweitert</div>'
    +'<div class="cfg-sekt" data-sekt="4" style="order:40">Verbindungen &amp; Freigabe</div>'
    +'<div class="dok-karte cfg-k16"><b>Import-Eingang (Anbieter → Serverspeicher)<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Gegenrichtung der Sicherung: Ein Quellordner auf einer Verbindung wird im Minutentakt gelesen - Neues und Geändertes landet als Kopie im gewählten Dokumenten-Ordner (Unterordner werden nachgebildet, nichts wird überschrieben, auf der Anbieterseite wird nie geschrieben oder gelöscht). Schleifenschutz: Ordner, in die eine Sicherung oder Synchronisation schreibt, können nicht Quellordner sein.</p>'
    +'<div id="dokImpListe"><div class="dok-lade">Wird geladen …</div></div>'
    +(darf?('<details class="dok-klappe"><summary>+ Import-Eingang anlegen …</summary>'
      +'<div class="dok-mform" style="margin-top:9px">'
      +'<input id="dokImpLabel" placeholder="Bezeichnung (z. B. Scans vom Bürokopierer)">'
      +'<select id="dokImpMount"><option value="">Verbindung wählen …</option></select>'
      +'<input id="dokImpPfad" placeholder="Quellordner auf der Verbindung (leer = Hauptordner)">'
      +'<select id="dokImpBereich" onchange="__dok.impZielLaden()"><option value="office">Ziel: Büroorganisation</option>'+(D.caseId?'<option value="case">Ziel: Aktuelle Fallakte</option>':'')+'</select>'
      +'<select id="dokImpZiel"><option value="">(Hauptordner)</option></select>'
      +'<button class="dok-btn pri" onclick="__dok.impNeu()">+ Import-Eingang anlegen</button>'
      +'</div></details>')
      :'<p style="color:#8a5a2b">Anlegen/Entfernen nur mit Bürostammdaten-Recht oder als Admin.</p>')
    +'</div>'
    +'<div class="dok-karte cfg-k17"><b>Fallordner-Paarung (Zwei-Wege)<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Ein Anbieter-Ordner und ein Speicher-Ordner bleiben in BEIDE Richtungen aktuell (Minutentakt): Neues und Geändertes wandert jeweils zur Gegenseite, bei gleichzeitiger Änderung wird die Anbieter-Fassung als „(Konflikt Anbieter …)“-Kopie gesichert und die Speicher-Fassung gilt. Löschungen wirken nie auf die Gegenseite. Umbenennen wird nicht verfolgt (ergibt ein Duplikat, nie einen Verlust); alte technische Modulpfade werden nicht mehr angeboten.</p>'
    +'<div id="dokPaarListe"><div class="dok-lade">Wird geladen …</div></div>'
    +(darf?('<button class="dok-btn" title="Listet die Unterordner des angegebenen Anbieter-Ordners und ordnet sie den Fällen nach Namen zu - je Häkchen entsteht eine Paarung auf die jeweilige Fallakte" onclick="__dok.paarErkennen()">Fallordner automatisch erkennen …</button>'
      +'<details class="dok-klappe"><summary>+ Paarung anlegen …</summary>'
      +'<div class="dok-mform" style="margin-top:9px">'
      +'<input id="dokPaarLabel" placeholder="Bezeichnung (z. B. Fall Müller ↔ OneDrive)">'
      +'<select id="dokPaarMount"><option value="">Verbindung wählen …</option></select>'
      +'<input id="dokPaarPfad" placeholder="Anbieter-Ordner (z. B. Betreuungen/Müller Hans)">'
      +'<select id="dokPaarBereich" onchange="__dok.paarZielLaden()"><option value="office">Speicher: Büroorganisation</option>'+(D.caseId?'<option value="case" selected>Speicher: Aktuelle Fallakte</option>':'')+'</select>'
      +'<select id="dokPaarZiel"><option value="">(Hauptordner)</option></select>'
      +'<button class="dok-btn pri" onclick="__dok.paarNeu()">+ Paarung anlegen</button>'
      +'</div>'
      +'</details>')
      :'<p style="color:#8a5a2b">Anlegen/Entfernen nur mit Bürostammdaten-Recht oder als Admin.</p>')
    +'</div>'
    +'<div class="dok-karte cfg-k1"><b>Dokumentenspeicher-Wurzel<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Alle neuen Dokumente liegen darunter in echten Ordnern und mit lesbaren Klarnamen. Die Datenbank bleibt Index; je Fall abweichende Blob-Orte werden nicht mehr angelegt.</p>'
    +'<p>Standard: <span class="dok-code">'+esc(cfg.defaultDir||'server/data/Dokumentenspeicher')+'</span></p>'
    +(darf?'<p>Abweichende zentrale Wurzel (leer = Standard):</p><input id="dokCfgBase" value="'+esc(storageRoot)+'" placeholder="z. B. /Volumes/NAS/Betreuung/Dokumentenspeicher">'
          :'<p>Zentrale Wurzel: '+(storageRoot?'<span class="dok-code">'+esc(storageRoot)+'</span>':'— (Standard)')+' <span style="color:#8a5a2b">(Änderung nur mit Bürostammdaten-Recht/Admin)</span></p>')
    +(Array.isArray(cfg.legacyLocations)&&cfg.legacyLocations.length
      ?'<p class="unter" style="margin-top:7px">Bisherige Blob-Orte (nur noch Lese-/Umstellungsquelle): '+cfg.legacyLocations.map(function(x){return '<span class="dok-code">'+esc(x)+'</span>';}).join(' · ')+'</p>'
      :'')
    +'</div>';
  h+='<div class="dok-karte cfg-k3"><b>Externe Verbindungen<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Nextcloud/eigener WebDAV und lokale Ordner (z. B. der lokal synchronisierte iCloud-Ordner). Lesen und Hochladen; Umbenennen/Löschen erfolgt auf der Gegenseite.</p>'
    +mntListeHTML(darf)
    +(darf?('<details class="dok-klappe"><summary>Verbindung hinzufügen …</summary>'+mntFormulareHTML()+'</details>'):'<p style="color:#8a5a2b">Anlegen/Entfernen nur mit Bürostammdaten-Recht oder als Admin.</p>')
    +'</div>'
    +'<div class="dok-karte cfg-k4"><b>OneDrive und Google Drive<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Eigene Anmeldung mit Datei-Berechtigung - die bestehenden Kalender-/Mail-Verbindungen bleiben unangetastet (deren Berechtigungen werden nicht verändert). Voraussetzung: In der eigenen App-Registrierung die unten gezeigte Rückkehr-Adresse eintragen; bei Microsoft (Azure) die delegierte Berechtigung „Files.ReadWrite", bei Google die aktivierte Drive-API.</p>'
    +(darf?(
      '<details class="dok-klappe"><summary>Bei Microsoft oder Google anmelden …</summary>'
      +'<div class="dok-mform" style="margin-top:9px">'
      +'<input id="dokOdLabel" placeholder="Bezeichnung (z. B. OneDrive Büro)">'
      +'<input id="dokOdCid" placeholder="Client-ID (Azure-App)">'
      +'<input id="dokOdSec" type="password" placeholder="Client-Secret">'
      +'<button class="dok-btn pri" onclick="__dok.mntOauth(\'onedrive\')">Bei Microsoft anmelden</button>'
      +'</div>'
      +'<div class="dok-mform" style="margin-top:8px">'
      +'<input id="dokGdLabel" placeholder="Bezeichnung (z. B. Google Drive Büro)">'
      +'<input id="dokGdCid" placeholder="Client-ID (Google-Cloud-OAuth-Client)">'
      +'<input id="dokGdSec" type="password" placeholder="Client-Secret">'
      +'<button class="dok-btn pri" onclick="__dok.mntOauth(\'gdrive\')">Bei Google anmelden</button>'
      +'</div>'
      +'<p style="color:#5a6b7a;font-size:12px;margin:6px 0 0;line-height:1.9">Rückkehr-Adressen (Redirect-URI) - in der App-Registrierung als Plattform „Web" ZEICHENGENAU eintragen:<br>'+'Microsoft: <span class="dok-code">'+esc(location.origin)+'/api/documents/oauth/onedrive/callback</span><br>'+'Google: <span class="dok-code">'+esc(location.origin)+'/api/documents/oauth/gdrive/callback</span></p>'
      +'<p style="margin:6px 0 0">'
      +'<button class="dok-btn" onclick="__dok.wdKopieren(location.origin+\'/api/documents/oauth/onedrive/callback\')">Microsoft-Adresse kopieren</button>'
      +'<button class="dok-btn" onclick="__dok.wdKopieren(location.origin+\'/api/documents/oauth/gdrive/callback\')">Google-Adresse kopieren</button></p>'
      +'</details>'
    ):'<p style="color:#8a5a2b">Anlegen nur mit Bürostammdaten-Recht oder als Admin.</p>')
    +'</div>'
    +'<div class="dok-karte cfg-k5"><b>Als Laufwerk freigeben (WebDAV)<span class="dok-marke mp">Nur Sie</span></b>'
    +'<p>Dokumentenspeicher als Netzlaufwerk im Finder (⌘K) bzw. Windows-Explorer - Anmeldung mit deinem Benutzernamen und einem App-Passwort (nie dein Anmelde-Passwort).</p>'
    +'<div id="dokWdBereich"><div class="dok-lade">Zugang wird geladen …</div></div>'
    +'</div>'
    +'<div class="dok-karte cfg-k6"><b>Sicherung & Synchronisation<span class="dok-marke mb">Büroweit</span></b>'
    +'<p><strong>Gesamtsicherung</strong> ist hier direkt aktivierbar, aber erst ein bewusst angelegter und aktivierter Zeitplan macht sie automatisch.</p>'
    +'<div id="dokBkBereich"><div class="dok-lade">Zeitpläne und Sicherungsstatus werden geladen …</div></div>'
    +'</div>'
    +'<div class="dok-karte cfg-k7"><b>Automatische Texterkennung<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Solange das Dokumente-Modul geöffnet ist, werden ausstehende Dateien im Hintergrund gedrosselt per Texterkennung (OCR) eingelesen - der Server selbst kann nicht erkennen, dafür braucht es einen geöffneten Browser.</p>'
    +'<label style="font-size:12.5px"><input type="checkbox" id="dokAutoOcr" '+(cfg.autoOcr?'checked ':'')+(darf?'':'disabled ')+'onchange="__dok.autoOcrToggle(this.checked)"> Ausstehende Dateien automatisch erkennen</label>'
    +'</div>'
    +(admin?('<div class="dok-karte cfg-k8"><b>Automatischer Plattenabgleich<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Schnell- und Vollprüfung laufen nach Zeitplan. Im Übernahmemodus „automatisch" werden nur eindeutige Finder-Änderungen übernommen. Löschungen benötigen eine eigene, standardmäßig ausgeschaltete Freigabe; Konflikte und verwaltete Sicherungsabbilder bleiben immer bestätigungspflichtig.</p>'
    +'<div id="dokWartungPlaene"><div class="dok-lade">Zeitpläne werden geladen …</div></div>'
    +'<div id="dokWartungStatus"><p class="unter">Noch kein Lauf in diesem Dialog.</p></div>'
    +'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px"><button class="dok-btn" onclick="__dok.wartungAbgleich(false,\'quick\')">Schnellprüfung jetzt</button><button class="dok-btn" onclick="__dok.wartungAbgleich(false,\'full\')">Vollprüfung jetzt</button><button class="dok-btn" onclick="__dok.wartungAbgleich(true,\'quick\')">Eindeutige Finder-Änderungen jetzt einlesen</button></div>'
    +'</div>'):'')
    +(function(){
      var ab=(window.__dokExportAblage&&window.__dokExportAblage.lesen())||{modus:'aus',ziel:'Exporte'};
      return '<div class="dok-karte cfg-k15"><b>Export-Ablage<span class="dok-marke mg">Dieses Gerät</span></b>'
        +'<p>Jeder Datei-Download der Software (Briefe, Excel-Blätter, PDF-Berichte, E-Akte …) kann zusätzlich als Kopie im Dokumentenspeicher landen - mit Nachfrage samt Ordnerwahl oder automatisch in den Ordner unten (aktive Fallakte, sonst Büroorganisation).</p>'
        +'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">'
        +'<select id="dokExpAblModus"><option value="aus"'+(ab.modus==='aus'?' selected':'')+'>Aus</option><option value="fragen"'+(ab.modus==='fragen'?' selected':'')+'>Nachfragen (Ordnerwahl)</option><option value="auto"'+(ab.modus==='auto'?' selected':'')+'>Automatisch</option></select>'
        +'<input id="dokExpAblZiel" value="'+esc(ab.ziel||'Exporte')+'" placeholder="Zielordner, z. B. Exporte" style="flex:1;min-width:160px">'
        +'<button class="dok-btn pri" onclick="__dok.exportAblageSpeichern()">Speichern</button></div>'
        +'<p class="unter" style="margin:6px 0 0">Der eigentliche Download bleibt unverändert. Bei „Automatisch" wird der Zielordner angelegt, falls er fehlt; bei „Nachfragen" ist er im Dialog vorausgewählt.</p></div>';
    })()
    +'<div class="dok-karte cfg-k9"><b>Scan-Eingang (überwachter Ordner)<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Der Server prüft den Ordner im Minutentakt (robust auch auf Netz-Volumes) und zieht neue Dateien automatisch herein - z. B. das Ziel des Dokumentenscanners. Importierte Originale wandern in den Unterordner _importiert, nichts wird gelöscht.</p>'
    +'<div id="dokScanBereich"><div class="dok-lade">Wird geladen …</div></div>'
    +'</div>'
    +'<div class="dok-karte cfg-k10"><b>Aufbewahrung<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Gilt für den Papierkorb UND für Dateiversionen: danach wird endgültig aufgeräumt.</p>'
    +'<label style="font-size:12.5px">Aufbewahrung <input id="dokTrashTage" type="number" min="1" max="3650" value="'+esc(String(cfg.trashDays||30))+'" style="width:70px" '+(darf?'':'disabled ')+'> Tage '
    +(darf?'<button class="dok-btn" onclick="__dok.trashSpeichern()">Speichern</button>':'')+'</label>'
    +'</div>'
    +'<div class="dok-karte cfg-k11"><b>Markierungen (Tags)<span class="dok-marke mb">Büroweit</span></b>'
    +'<p>Farbige Markierungen je Datei („…"-Menü → Markierung). Klick auf einen Farbpunkt in der Liste filtert danach.</p>'
    +'<div id="dokTagKatalog"></div>'
    +'</div>'
    +'<div class="dok-karte cfg-k12"><b>Speicherplatz<span class="dok-marke mb">Büroweit</span></b><div id="dokSpeicher"><div class="dok-lade">Wird geladen …</div></div></div>'
    +'<div class="dok-karte cfg-k13"><b>Duplikate</b>'
    +'<p>Findet inhaltsgleiche Dateien über ihren Fingerabdruck (SHA-256) - typisch bei doppelt gescannten Bescheiden.</p>'
    +'<div id="dokDub"><button class="dok-btn pri" onclick="__dok.dubSuchen()">Jetzt suchen</button></div>'
    +'</div>'
    +'<div class="dok-karte cfg-k14"><b>Letzte Aktivitäten</b>'
    +'<p>Wer hat wann was im Dokumente-Modul getan (Hochladen, Verschieben, Löschen …) - Aufbewahrung 180 Tage.</p>'
    +'<div id="dokAkt"><div class="dok-lade">Wird geladen …</div></div>'
    +'</div>'
    +'</div>'
    +'</div>'
    +'<div class="dok-dlg-fuss">'
    +(darf?'<button class="dok-btn pri" onclick="__dok.cfgSpeichern()">Speichern</button>':'')
    +(eingebettet?'':'<button class="dok-btn" onclick="__dok.dlgZu()">Schließen</button>')+'</div>'
    +(eingebettet?'':'</div></div>');
  if(eingebettet)zielEl.innerHTML=h;else document.body.insertAdjacentHTML('beforeend',h);
  try{var navTraeger=eingebettet?zielEl:document.getElementById('dokDlg');
    var navWurzel=navTraeger&&navTraeger.querySelector('.dok-cfg-scroll');
    if(navWurzel)cfgNavBinden(navWurzel);}catch(_nav){}
  __dok.wdLaden();
  __dok.bkLaden();
  __dok.speicherLaden();
  __dok.aktLaden();
  __dok.wartungLaden();
  __dok.impLaden();
  __dok.paarLaden();
  __dok.scanLaden();
};
/* ===== D8: Integration (KI-Analyse, Falldoku, E-Mail) + Automatische Sicherung ===== */
var DOK_ANALYSE_STD='Du bist Assistent in einem deutschen Betreuungsbüro (rechtliche Betreuung). Analysiere das folgende Dokument aus dem Dokumentenspeicher. Fasse es sachlich in 3-6 Sätzen zusammen, nenne die wichtigsten Punkte als kurze Stichpunkte und liste alle im Text genannten Fristen/Termine mit Datum. Keine Spekulation: nenne ausschließlich, was im Text steht.';
try{if(window.__aiTplReg)window.__aiTplReg('dok.analyse',DOK_ANALYSE_STD);}catch(_e){}
__dok.d8Zu=function(){var d=el('dokD8Dlg');if(d)d.remove();};
function d8Dlg(innen){
  __dok.d8Zu();
  document.body.insertAdjacentHTML('beforeend','<div class="dok-dlg-hg" id="dokD8Dlg" onclick="if(event.target===this)__dok.d8Zu()"><div class="dok-dlg">'+innen+'</div></div>');
}
async function dateiVomServerAlsBase64(id){
  var res=await fetch('/api/documents/files/'+encodeURIComponent(id)+'?download=1',{credentials:'same-origin'});
  if(!res.ok)throw new Error('Download fehlgeschlagen (HTTP '+res.status+').');
  var buf=new Uint8Array(await res.arrayBuffer());
  var s='';for(var i=0;i<buf.length;i+=32768)s+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));
  return {base64:btoa(s),groesse:buf.length};
}
/* KI-Analyse einer einzelnen Datei: nutzt den indexierten Text (Textebene/OCR aus D5). */
__dok.kiAnalyse=async function(id){
  if(typeof providerCall!=='function'){T('Der KI-Baustein ist nicht geladen.');return;}
  /* Ohne KI-Verbindung: Einrichtung oeffnen und es sagen. Der frühere 'if(!c)return' konnte nie
     greifen und brach damit wortlos in den Roh-Fehler von providerCall. */
  if(!(window.__aiVerbindungBereit?window.__aiVerbindungBereit():true)){T('Dafür wird eine KI-Direktverbindung benötigt - das Einrichtungsmenü wurde geöffnet.');return;}
  var c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  var d;
  try{d=await api('/files/'+encodeURIComponent(id)+'/text');}catch(e){T(e.message);return;}
  var text=(d.pages||[]).map(function(p){return '[Seite '+p.page+']\n'+String(p.text||'').trim();}).join('\n\n').trim();
  if(!text){T('Für „'+(d.name||'diese Datei')+'" ist noch kein Text erkannt - bitte zuerst „Text auslesen (OCR)" im „…"-Menü ausführen.');return;}
  if(text.length>60000)text=text.slice(0,60000)+'\n[… für die Analyse gekürzt]';
  T('KI-Analyse läuft …');
  try{
    var kopf=(window.__aiTplReg?window.__aiTplReg('dok.analyse',DOK_ANALYSE_STD):DOK_ANALYSE_STD)||DOK_ANALYSE_STD;
    var prompt=kopf+'\n\nDATEINAME: '+(d.name||'')+'\n\nDOKUMENTTEXT:\n'+text;
    var schema={type:'object',additionalProperties:false,required:['zusammenfassung','punkte','fristen'],properties:{
      zusammenfassung:{type:'string'},
      punkte:{type:'array',items:{type:'string'}},
      fristen:{type:'array',items:{type:'object',additionalProperties:false,required:['datum','was'],properties:{datum:{type:'string'},was:{type:'string'}}}}}};
    window.__aiModuleKey='dokAnalyse';
    var obj=await providerCall(prompt,schema,c,[]);
    var h='<h3>KI-Analyse · '+esc(d.name||'')+'</h3>'
      +'<div class="dok-karte"><b>Zusammenfassung</b><div style="margin-top:4px">'+(window.__aiMarkdown?window.__aiMarkdown(String((obj&&obj.zusammenfassung)||'')):esc(String((obj&&obj.zusammenfassung)||'')))+'</div></div>';
    var punkte=Array.isArray(obj&&obj.punkte)?obj.punkte:[];
    if(punkte.length)h+='<div class="dok-karte"><b>Wichtige Punkte</b><ul style="margin:6px 0 0 18px;padding:0">'+punkte.map(function(p){return '<li>'+esc(String(p))+'</li>';}).join('')+'</ul></div>';
    var fristen=Array.isArray(obj&&obj.fristen)?obj.fristen:[];
    window.__dokAnalyseFristen={liste:fristen,caseId:(D.bereich==='case'?D.caseId:''),label:D.caseLabel||'',datei:d.name||''};
    if(fristen.length)h+='<div class="dok-karte"><b>Fristen &amp; Termine</b>'+fristen.map(function(f,fi){
      return '<div class="dok-mntrow"><b>'+esc(String(f.datum||''))+'</b><span style="flex:1 1 auto">'+esc(String(f.was||''))+'</span>'
        +((D.bereich==='case'&&D.caseId)?('<button class="dok-btn pri" id="dokFristBtn'+fi+'" onclick="__dok.fristUebernehmen('+fi+')">Als Frist übernehmen</button>'):'<span class="dok-chip" title="Fristen gehören zu einer Fallakte">nur in Fallakten</span>')
        +'</div>';
    }).join('')+'</div>';
    h+='<p style="color:#8a5a2b;font-size:12px">KI-Angaben ohne Gewähr - bitte am Original prüfen (Leseansicht).</p>'
      +'<div class="dok-dlg-fuss"><button class="dok-btn" onclick="__dok.d8Zu()">Schließen</button></div>';
    d8Dlg(h);
  }catch(e){T('KI-Analyse: '+String((e&&e.message)||e).slice(0,300));}
};
/* Falldoku-Verknuepfung: legt einen Doku-Eintrag an und haengt die Datei als Anlage an -
   damit taucht sie auch im Spiegelordner "Falldokumentation" wieder auf (Kreisschluss D3). */
__dok.dokuVerknuepfen=function(id){
  if(D.bereich!=='case'||!D.caseId){T('Bitte zuerst eine Fallakte im Baum wählen.');return;}
  var meta=dateiVon(id)||{};
  var heute=new Date();
  var dd=String(heute.getDate()).padStart(2,'0')+'.'+String(heute.getMonth()+1).padStart(2,'0')+'.'+heute.getFullYear();
  d8Dlg('<h3>In Falldoku verknüpfen</h3>'
    +'<p class="unter">Legt einen Dokumentationseintrag im Fall „'+esc(D.caseLabel||'')+'" an und hängt „'+esc(meta.name||'')+'" als Anlage an.</p>'
    +'<div class="dok-karte"><b>Datum</b><br><input id="dokD8Datum" value="'+esc(dd)+'" style="margin-top:4px"></div>'
    +'<div class="dok-karte"><b>Notiz</b><br><textarea id="dokD8Notiz" rows="3" style="width:100%;box-sizing:border-box;margin-top:4px">Dokument abgelegt: '+esc(meta.name||'')+'</textarea></div>'
    +'<div class="dok-dlg-fuss"><button class="dok-btn pri" onclick="__dok.dokuAusfuehren(\''+jsn(id)+'\')">Eintrag anlegen</button><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
};
__dok.dokuAusfuehren=async function(id){
  var datum=String((el('dokD8Datum')||{}).value||'').trim();
  var notiz=String((el('dokD8Notiz')||{}).value||'').trim();
  var caseId=D.caseId;
  var meta=dateiVon(id)||{};
  __dok.d8Zu();
  T('Falldoku-Eintrag wird angelegt …');
  try{
    var jahr=(datum.match(/(\d{4})\s*$/)||[])[1]||String(new Date().getFullYear());
    var res=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({data:{date:datum,year:jahr,actorGroup:'',actor:'',type:'',detail:'',freeDetail:'',contactType:'',note:notiz,photos:[]}})});
    var j=null;try{j=await res.json();}catch(_e){}
    if(!res.ok)throw new Error((j&&j.error)||('HTTP '+res.status));
    var b=await dateiVomServerAlsBase64(id);
    var res2=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries/'+encodeURIComponent(j.id)+'/photos',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({filename:meta.name||'Dokument',mimeType:meta.mimeType||'application/octet-stream',dataBase64:b.base64})});
    var j2=null;try{j2=await res2.json();}catch(_e){}
    if(!res2.ok)throw new Error('Eintrag angelegt, aber Anlage fehlgeschlagen: '+((j2&&j2.error)||('HTTP '+res2.status)));
    T('Falldoku-Eintrag mit Anlage angelegt.');
  }catch(e){T('Falldoku-Verknüpfung: '+String((e&&e.message)||e).slice(0,300));}
};
/* E-Mail-Versand: Datei als Anhang in den Verfassen-Editor des Mail-Bausteins. */
__dok.mailSenden=async function(id){
  if(typeof window.__mxComposeMitAnhang!=='function'){T('Der E-Mail-Baustein ist in diesem Fenster nicht verfügbar.');return;}
  var meta=dateiVon(id)||{};
  T('Datei wird für den Versand vorbereitet …');
  try{
    var b=await dateiVomServerAlsBase64(id);
    if(b.groesse>25*1048576&&!confirm('Die Datei ist '+(b.groesse/1048576).toFixed(1).replace('.',',')+' MB groß - viele Postfächer lehnen so große Anhänge ab. Trotzdem anhängen?'))return;
    var ok=await window.__mxComposeMitAnhang({subject:String(meta.name||'').replace(/\.[^.]+$/,'')},[{filename:meta.name||'Dokument',mimeType:meta.mimeType||'application/octet-stream',dataBase64:b.base64}]);
    if(ok===false)T('Der Verfassen-Editor konnte nicht geöffnet werden (E-Mail-Konto eingerichtet?).');
  }catch(e){T(String((e&&e.message)||e).slice(0,300));}
};
/* ===== D14: Explorer-Handgefuehl ===== */
function ordStatText(fid){
  var s=(D.ordStat||{})[String(fid||'')];
  if(!s)return 'Ordner';
  return s.n+' Datei'+(s.n===1?'':'en')+' · '+mbFmt(s.bytes);
}
var ordStatLauf=false;
async function ladeOrdnerStat(){
  if(ordStatLauf||D.imMount||D.imSpiegel||D.imKorb)return;
  var key=D.bereich+':'+D.caseId;
  if(D.ordStatFuer===key)return;
  ordStatLauf=true;
  try{
    var r=await api('/ordner-statistik?'+scopeQuery());
    D.ordStat=r.stat||{};D.ordStatFuer=key;
    if(dokIstOffen()&&!D.suche)render();
  }catch(_e){D.ordStatFuer=key;}
  finally{ordStatLauf=false;}
}
__dok.alleZeigen=function(){D.zeigAlle=true;render();};
__dok.filterSetz=function(k,v){D[k]=v;D.zeigAlle=false;render();wahlLeisteSync();};
__dok.dateiKontext=function(ev,id){
  ev.preventDefault();ev.stopPropagation();
  if(!D.auswahl[id]){D.auswahl={};D.auswahl[id]=1;D.fokus=id;render();wahlLeisteSync();}
  __dok.mehrMenue(ev,id);
};
/* Inline-Umbenennen: F2 oder Klick auf den Namen der bereits fokussierten Zeile. */
var nameKlickTimer=null;
__dok.nameKlick=function(ev,id){
  if(D.fokus===id&&Object.keys(D.auswahl||{}).length===1&&D.auswahl[id]&&!D.imKorb){
    var d=dateiVon(id);
    if(d&&!d.spiegel&&!d.mount&&darfSchreiben()){
      ev.stopPropagation();
      clearTimeout(nameKlickTimer);
      nameKlickTimer=setTimeout(function(){inlineRename(id);},280);
      return;
    }
  }
};
function inlineRename(id){
  var zeile=document.querySelector('[data-dokid="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]');
  var span=zeile?zeile.querySelector('.dt'):null;
  var d=dateiVon(id);
  if(!span||!d||d.spiegel||d.mount||!darfSchreiben())return;
  var alt=d.name;
  span.innerHTML='<input class="dok-rename" value="'+esc(alt)+'" spellcheck="false">';
  var inp=span.querySelector('input');
  inp.focus();
  var punkt=alt.lastIndexOf('.');
  try{inp.setSelectionRange(0,punkt>0?punkt:alt.length);}catch(_e){}
  var fertig=false;
  async function speichern(){
    if(fertig)return;fertig=true;
    var neu=String(inp.value||'').trim();
    if(!neu||neu===alt){render();return;}
    try{
      var r=await api('/files/'+encodeURIComponent(id),{method:'PATCH',body:{name:neu}});
      T('Umbenannt in „'+r.name+'".');
      await ladeListe();render();wahlLeisteSync();
    }catch(e){T(e.message);render();}
  }
  inp.addEventListener('keydown',function(e){
    e.stopPropagation();
    if(e.key==='Enter'){e.preventDefault();speichern();}
    if(e.key==='Escape'){e.preventDefault();fertig=true;render();}
  });
  inp.addEventListener('blur',speichern);
  inp.addEventListener('click',function(e){e.stopPropagation();});
  inp.addEventListener('dblclick',function(e){e.stopPropagation();});
}
/* Verschieben mit Konflikt-Nachfrage: beide behalten (automatisch "(2)") / ersetzen
   (Ziel-Datei wandert in den Papierkorb, bleibt dort wiederherstellbar) / abbrechen. */
async function verschiebeSicher(ids,zielFolder){
  ids=(ids||[]).filter(function(id){var d=dateiVon(id);return d&&!d.spiegel&&!d.mount;});
  if(!ids.length){T('Nur Dateien des Dokumentenspeichers lassen sich verschieben.');return;}
  var zielDateien=[];
  try{
    var zr=await api('/ordner-dateien?'+scopeQuery()+(zielFolder?'&folderId='+encodeURIComponent(zielFolder):''));
    zielDateien=(zr.files||[]).filter(function(f){return f.pfad==='';});
  }catch(_e){}
  var zielNamen=new Set(zielDateien.map(function(f){return String(f.name).toLowerCase();}));
  var konflikte=ids.map(function(id){return dateiVon(id);}).filter(function(d){return d&&zielNamen.has(String(d.name).toLowerCase());});
  if(!konflikte.length)return verschiebeAusfuehren(ids,zielFolder,null);
  window.__dokKonflikt={ids:ids,ziel:zielFolder,zielDateien:zielDateien,konflikte:konflikte};
  d8Dlg('<h3>'+konflikte.length+' Namenskonflikt'+(konflikte.length===1?'':'e')+' im Zielordner</h3>'
    +'<div class="dok-karte" style="max-height:200px;overflow:auto">'+konflikte.map(function(d){return '<div style="font-size:12.5px">'+esc(d.name)+'</div>';}).join('')+'</div>'
    +'<p class="unter">„Ersetzen" legt die vorhandene Ziel-Datei in den Papierkorb (dort wiederherstellbar) - „Beide behalten" hängt automatisch „(2)" an.</p>'
    +'<div class="dok-dlg-fuss">'
    +'<button class="dok-btn pri" onclick="__dok.konfliktLos(\'behalten\')">Beide behalten</button>'
    +'<button class="dok-btn" onclick="__dok.konfliktLos(\'ersetzen\')">Ersetzen</button>'
    +'<button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
}
__dok.konfliktLos=function(art){
  var k=window.__dokKonflikt;__dok.d8Zu();
  if(!k)return;window.__dokKonflikt=null;
  verschiebeAusfuehren(k.ids,k.ziel,art==='ersetzen'?k:null);
};
async function verschiebeAusfuehren(ids,zielFolder,ersetzen){
  var vonEinheitlich=(!D.imKorb&&!D.suche)?(D.ordner||''):null;
  if(dokMobil()&&DM.pasteSource!==undefined){vonEinheitlich=DM.pasteSource;delete DM.pasteSource;}
  var ok=0,fehl=0;
  var undoListe=[];
  for(var i=0;i<ids.length;i++){
    var d=dateiVon(ids[i]);
    try{
      if(ersetzen&&d){
        var zielAlt=ersetzen.zielDateien.find(function(f){return String(f.name).toLowerCase()===String(d.name).toLowerCase();});
        if(zielAlt)await api('/files/'+encodeURIComponent(zielAlt.id),{method:'DELETE'});
      }
      await api('/files/'+encodeURIComponent(ids[i]),{method:'PATCH',body:{folderId:zielFolder}});
      if(vonEinheitlich!==null)undoListe.push(ids[i]);
      ok++;
    }catch(_e){fehl++;}
  }
  D.auswahl={};D.ablage=null;
  await ladeBaum();await ladeListe();render();wahlLeisteSync();
  var text=ok+(ok===1?' Datei':' Dateien')+' verschoben nach „'+(zielFolder?ordnerName(zielFolder):'(Hauptordner)')+'"'+(fehl?(', '+fehl+' fehlgeschlagen'):'')+'.';
  if(undoListe.length&&vonEinheitlich!==null){
    undoToast(text,{typ:'verschieben',ids:undoListe,zurueck:vonEinheitlich});
  }else{T(text);}
}
/* Rueckgaengig-Toast: eine Umkehr-Aktion fuer die letzte Sammelaktion. */
function undoToast(text,aktion){
  var alt=document.getElementById('dokUndo');if(alt)alt.remove();
  window.__dokUndoAktion=aktion;
  document.body.insertAdjacentHTML('beforeend',
    '<div id="dokUndo" style="position:fixed;left:50%;transform:translateX(-50%);bottom:74px;z-index:1400;background:#2c3a47;color:#fff;border-radius:10px;box-shadow:0 8px 28px rgba(20,40,60,.3);padding:9px 14px;display:flex;gap:12px;align-items:center;font-size:12.5px">'
    +'<span>'+esc(text)+'</span>'
    +'<button style="background:none;border:1px solid #7f93a5;color:#fff;border-radius:7px;padding:3px 10px;cursor:pointer;font-weight:600" onclick="__dok.undo()">Rückgängig</button>'
    +'<span style="cursor:pointer;color:#9fb2c2" onclick="document.getElementById(\'dokUndo\').remove()">✕</span></div>');
  setTimeout(function(){var e2=document.getElementById('dokUndo');if(e2)e2.remove();},9000);
}
__dok.undo=async function(){
  var a=window.__dokUndoAktion;window.__dokUndoAktion=null;
  var e2=document.getElementById('dokUndo');if(e2)e2.remove();
  if(!a)return;
  var ok=0;
  for(var i=0;i<a.ids.length;i++){
    try{
      if(a.typ==='verschieben')await api('/files/'+encodeURIComponent(a.ids[i]),{method:'PATCH',body:{folderId:a.zurueck}});
      else if(a.typ==='loeschen')await api('/files/'+encodeURIComponent(a.ids[i])+'/restore',{method:'POST',body:{}});
      ok++;
    }catch(_e){}
  }
  T(ok+' rückgängig gemacht.');
  await ladeBaum();await ladeListe();render();wahlLeisteSync();
};
/* Tastatur-Navigation (Pfeile, Enter, Entf, F2, Cmd/Strg+A/X/V). */
window.addEventListener('keydown',function(e){
  if(!dokIstOffen())return;
  if(document.getElementById('dokD8Dlg')||document.getElementById('dokDlg')||popupEl)return;
  if(D.lese&&D.lese.an)return;
  var a=document.activeElement;
  if(a&&/^(input|textarea|select)$/i.test(a.tagName))return;
  var meta=e.metaKey||e.ctrlKey;
  if(meta&&(e.key==='a'||e.key==='A')){e.preventDefault();e.stopPropagation();__dok.alleHaken(true);return;}
  if(meta&&(e.key==='x'||e.key==='X')){e.preventDefault();e.stopPropagation();if(!Object.keys(D.auswahl||{}).length&&D.fokus)D.auswahl[D.fokus]=1;__dok.ablage('ausschneiden');return;}
  if(meta&&(e.key==='c'||e.key==='C')){e.preventDefault();e.stopPropagation();if(!Object.keys(D.auswahl||{}).length&&D.fokus)D.auswahl[D.fokus]=1;__dok.ablage('kopieren');return;}
  if(meta&&(e.key==='v'||e.key==='V')){e.preventDefault();e.stopPropagation();__dok.einfuegen();return;}
  if(meta)return;
  if(e.key==='F2'){if(D.fokus){e.preventDefault();e.stopPropagation();inlineRename(D.fokus);}return;}
  if(e.key==='Enter'){if(D.fokus){e.preventDefault();e.stopPropagation();__dok.leseOeffnen(D.fokus);}return;}
  if(e.key==='Delete'||e.key==='Backspace'){
    if(D.imKorb)return;
    var ids=Object.keys(D.auswahl||{}).length?wahlEchte():(D.fokus?[D.fokus].filter(function(id){var d=dateiVon(id);return d&&!d.spiegel&&!d.mount;}):[]);
    if(!ids.length)return;
    e.preventDefault();e.stopPropagation();
    __dok.tastLoeschen(ids);
    return;
  }
  if(['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].indexOf(e.key)>=0){
    if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&D.ansicht!=='kacheln')return;
    var reihe=gefiltert().map(function(d){return d.id;});
    if(!reihe.length)return;
    e.preventDefault();e.stopPropagation();
    var idx=reihe.indexOf(D.fokus);
    var schritt=(e.key==='ArrowDown'||e.key==='ArrowRight')?1:-1;
    var neu=idx<0?(schritt>0?0:reihe.length-1):Math.min(reihe.length-1,Math.max(0,idx+schritt));
    var id=reihe[neu];
    if(e.shiftKey){D.auswahl[id]=1;}else{D.auswahl={};D.auswahl[id]=1;}
    D.fokus=id;render();wahlLeisteSync();
    try{
      var z=document.querySelector('[data-dokid="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]');
      if(z)z.scrollIntoView({block:'nearest'});
    }catch(_e){}
  }
},true);
__dok.tastLoeschen=async function(ids){
  if(!confirm(ids.length+(ids.length===1?' Datei':' Dateien')+' in den Papierkorb verschieben?'))return;
  var ok=0;
  for(var i=0;i<ids.length;i++){try{await api('/files/'+encodeURIComponent(ids[i]),{method:'DELETE'});ok++;}catch(_e){}}
  D.auswahl={};
  await ladeListe();render();wahlLeisteSync();
  undoToast(ok+(ok===1?' Datei':' Dateien')+' in den Papierkorb verschoben.',{typ:'loeschen',ids:ids.slice(0,ok===ids.length?ids.length:ok)});
};
/* Breadcrumb: klickbarer Pfad (Baum, Mount, Spiegel, Papierkorb). */
function brotSync(){
  var box=el('dokBrot');if(!box)return;
  var teile=[];
  var basisName=(D.bereich==='office')?'Büroorganisation':(D.caseLabel||'Fallakte');
  if(D.imKorb){
    teile.push({t:basisName,f:'__dok.papierkorbZu&&__dok.papierkorbZu()'});
    teile.push({t:'Papierkorb'});
  }else if(D.imMount){
    teile.push({t:'Verbindung'});
    (D.mntTeile||[]).forEach(function(seg,i){teile.push({t:seg,f:'__dok.mountSprung('+i+')'});});
  }else if(D.imSpiegel){
    teile.push({t:basisName});
    teile.push({t:'Modulordner'+(D.spSub?' · '+D.spSub:'')});
  }else{
    teile.push({t:basisName,f:'__dok.ordnerWahl(\'\')'});
    var kette=[];var fid=D.ordner;
    while(fid){
      var o=(D.baum&&D.baum.folders||[]).find(function(x){return String(x.id)===String(fid);});
      if(!o)break;
      kette.unshift(o);fid=o.parentId||o.parent_id||'';
    }
    kette.forEach(function(o){teile.push({t:o.name,f:'__dok.ordnerWahl(\''+jsn(o.id)+'\')'});});
  }
  box.innerHTML=teile.map(function(x,i){
    var letzter=i===teile.length-1;
    var inhalt=(x.f&&!letzter)?('<a onclick="'+x.f+'">'+esc(x.t)+'</a>'):('<b>'+esc(x.t)+'</b>');
    return inhalt;
  }).join('<span class="tr">›</span>');
}
/* Details-Panel: alles zur fokussierten Datei auf einen Blick. */
__dok.panelToggle=function(){D.panelAn=!D.panelAn;render();};
function panelSync(){
  var alt=document.getElementById('dokPanel');if(alt)alt.remove();
  var wirtReset=document.querySelector('.dok-mitte');
  if(wirtReset)wirtReset.style.paddingRight='';   /* Platz wieder freigeben */
  if(!D.panelAn||!dokIstOffen())return;
  var wirt=wirtReset;if(!wirt)return;
  var d=D.fokus?dateiVon(D.fokus):null;
  var h='<div id="dokPanel"><div style="display:flex;align-items:center;margin-bottom:4px"><b style="font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#5a6b7a">Details</b><span style="margin-left:auto;cursor:pointer;color:#5a6b7a;font-weight:700;padding:0 4px;border-radius:6px" title="Details-Leiste schließen" onclick="__dok.panelToggle()">✕</span></div>';
  if(!d){h+='<p style="color:#5a6b7a;font-size:12.5px">Keine Datei fokussiert - Zeile anklicken oder mit den Pfeiltasten wählen.</p>';}
  else{
    var typ=typVon(d.name,d.mimeType);
    h+='<b style="word-break:break-word">'+esc(d.name)+'</b>'
      +(function(){
        if(d.spiegel||d.mount)return '';
        var fu='/api/documents/files/'+encodeURIComponent(d.id);
        /* Demo: img/iframe/video laden die Adresse DIREKT im Browser - am fetch-Fänger
           vorbei, also gegen den echten Server (403). Statt kaputter Rahmen deshalb ein
           ehrlicher Platzhalter (adversariale Prüfrunde 30.08.). */
        if(window.__demoModus)return '<div style="margin:8px 0;padding:14px;border:1px dashed #c9d3dc;border-radius:8px;color:#5a6b7a;font-size:12px;text-align:center">Vorführbetrieb: Beispieldatei ohne Inhalt – keine Vorschau.</div>';
        var e2=String(d.name||'').indexOf('.')>=0?String(d.name).split('.').pop().toLowerCase():'';
        var istVideo=['mp4','mov','m4v','webm','avi','mkv'].indexOf(e2)>=0||/^video\//i.test(d.mimeType||'');
        var istAudio=['mp3','m4a','wav','aac','ogg','opus','flac'].indexOf(e2)>=0||/^audio\//i.test(d.mimeType||'');
        if(typ==='img')return '<div style="margin:6px 0"><img src="'+fu+'" alt="" loading="lazy" style="max-width:100%;max-height:170px;border-radius:8px;border:1px solid #e3e9ef;display:block;cursor:zoom-in" onclick="__dok.oeffnen(\''+jsn(d.id)+'\')"></div>';
        if(typ==='pdf')return '<div style="margin:6px 0;position:relative"><iframe src="'+fu+'#toolbar=0" style="width:100%;height:185px;border:1px solid #e3e9ef;border-radius:8px;background:#fff;pointer-events:none" title="PDF-Vorschau"></iframe><span style="position:absolute;inset:0;cursor:zoom-in" title="Im neuen Tab öffnen" onclick="__dok.oeffnen(\''+jsn(d.id)+'\')"></span></div>';
        if(istVideo)return '<div style="margin:6px 0"><video src="'+fu+'" controls preload="metadata" style="width:100%;max-height:185px;border-radius:8px;background:#000"></video></div>';
        if(istAudio)return '<div style="margin:6px 0"><audio src="'+fu+'" controls preload="none" style="width:100%"></audio></div>';
        return '<div style="margin:8px 0;display:flex;justify-content:center"><span class="dok-typ '+esc(typ)+'" style="font-size:15px;padding:14px 20px">'+esc(typ.toUpperCase())+'</span></div>';
      })()
      +'<div class="z">'+typ.toUpperCase()+' · '+grFmt(d.size||0)+(d.pages?(' · '+d.pages+' Seiten'):'')+'</div>'
      +'<div class="z">Geändert: '+esc(datumFmt(d.updatedAt)||'—')+'</div>'
      +'<div class="z">Texterkennung: '+esc(d.ocrStatus==='done'?'erledigt':(d.ocrStatus==='pending'?'ausstehend':(d.ocrStatus==='failed'?'fehlgeschlagen':'—')))+'</div>'
      /* Die drei „ändern"-Links schreiben (Tags/Notiz/Wiedervorlage) und hatten als einzige
         Stelle der Details-Leiste keine Rechteprüfung - im Vorführbetrieb wie beim
         Nur-Lese-Nutzer entfallen sie deshalb (adversariale Prüfrunde 30.08.2026). */
      +'<div class="z">Markierungen: '+(tagPunkteHTML(d)||'—')+(darfSchreiben()?' <a onclick="__dok.tagDialog(\''+jsn(d.id)+'\')">ändern</a>':'')+'</div>'
      +'<div class="z">Notiz: '+(d.note?esc(d.note):'—')+(darfSchreiben()?' <a onclick="__dok.notizDialog(\''+jsn(d.id)+'\')">ändern</a>':'')+'</div>'
      +'<div class="z">Wiedervorlage: '+(d.resubmitAt?esc(datumFmt(d.resubmitAt)):'—')+(darfSchreiben()?' <a onclick="__dok.wvDialog(\''+jsn(d.id)+'\')">ändern</a>':'')+'</div>'
      +'<div class="z"><a onclick="__dok.versionenDialog(\''+jsn(d.id)+'\')">Versionen …</a> · <a onclick="__dok.vorschau(\''+jsn(d.id)+'\')">Vorschau</a> · <a onclick="__dok.herunterladen(\''+jsn(d.id)+'\')">Herunterladen</a></div>'
      +'<div class="z" id="dokPanelAkt" style="border-top:1px solid #e3e9ef;margin-top:6px;padding-top:6px;color:#5a6b7a">Aktivitäten werden geladen …</div>';
  }
  h+='</div>';
  wirt.insertAdjacentHTML('beforeend',h);
  wirt.style.paddingRight='264px';   /* Tabelle+Toolbar ruecken neben das Panel */
  if(d)panelAktLaden(d.name);
}
var panelAktTimer=null;
function panelAktLaden(name){
  clearTimeout(panelAktTimer);
  panelAktTimer=setTimeout(async function(){
    try{
      var r=await api('/aktivitaet?limit=120');
      var box=document.getElementById('dokPanelAkt');if(!box)return;
      var passend=(r.eintraege||[]).filter(function(x){return x.ziel===name;}).slice(0,5);
      box.innerHTML='<b style="font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#5a6b7a">Letzte Aktivitäten</b>'
        +(passend.length?passend.map(function(x){return '<div style="font-size:11.5px;margin-top:2px">'+esc(window.__formatOfficeTime(x.ts))+' · '+esc(x.username||'')+' · '+esc(x.aktion)+'</div>';}).join(''):'<div style="font-size:11.5px;margin-top:2px">Keine Einträge zu diesem Dateinamen.</div>');
    }catch(_e){}
  },250);
}
var __d14RenderAlt=render;
render=function(){var r=__d14RenderAlt.apply(this,arguments);try{brotSync();}catch(_e){}try{panelSync();}catch(_e){}try{ladeOrdnerStat();}catch(_e){}return r;};
/* Aussendienst (D16): mitgenommene Falldateien offline lesen - Nur-Lesen-Kopien. */
function adB64Blob(x){
  var bin=atob(x.dataBase64||'');
  var u=new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
  return new Blob([u],{type:x.mime||'application/octet-stream'});
}
/* Auch ältere Außendienstdateien können noch historische physische Pfade enthalten.
   Im Nur-Lesen-Dialog wird deshalb nur die Anzeige bereinigt: Modulordner und die
   physische Buchstaben-/Fallwurzel werden niemals wieder eingeblendet. */
function adDokPfadSichtbar(pfad,fallLabel){
  var teile=String(pfad||'').split('/').filter(Boolean)
    .filter(function(teil){return String(teil).toLocaleLowerCase('de-DE')!=='modulordner';});
  if(teile[0]==='Fallakten'||teile[0]==='Fallakten-Archiv')teile.shift();
  if(teile.length>1&&/^[A-ZÄÖÜ]$/i.test(teile[0]))teile.shift();
  var label=String(fallLabel||'').normalize('NFC').toLocaleLowerCase('de-DE');
  var wurzel=teile.length?String(teile[0]).normalize('NFC').toLocaleLowerCase('de-DE'):'';
  if(label&&teile.length&&(wurzel===label||(wurzel.indexOf(label+' ')===0&&/ \d{6}$/.test(wurzel))))teile.shift();
  else if(teile.length>1&&!/^\d{2} - /.test(teile[0])&&/^\d{2} - /.test(teile[1]))teile.shift();
  return teile.join('/');
}
function adDokViewer (){
  var dd=window.__adDokumente||{};
  var h='<h3>Mitgenommene Falldateien (Außendienst)</h3>'
    +'<p class="unter">Nur-Lesen-Kopien aus dem Büro-Dokumentenspeicher zum Zeitpunkt des Exports. Neues oder Geändertes bitte über die normale Rückgabedatei bzw. zu Hause einpflegen.</p>';
  var faelle=Object.keys(dd);
  if(!faelle.length)h+='<p class="unter">Keine Dateien mitgenommen.</p>';
  faelle.forEach(function(cid){
    var g=dd[cid]||{};
    h+='<div class="dok-karte"><b>'+esc(g.label||cid)+'</b>'+(g.dateien||[]).map(function(x,i){
      var sichtPfad=adDokPfadSichtbar(x.pfad,g.label);
      return '<div class="dok-mntrow"><b style="flex:1 1 auto;word-break:break-word" title="'+esc((sichtPfad?sichtPfad+'/':'')+x.name)+'">'+esc((sichtPfad?sichtPfad+'/':'')+x.name)+'</b>'
        +'<span class="dok-chip">'+mbFmt(x.size||0)+(x.updatedAt?' · '+esc(datumFmt(x.updatedAt)):'')+'</span>'
        +'<button class="dok-btn pri" onclick="__dok.adOeffnen(\''+jsn(cid)+'\','+i+')">Öffnen</button>'
        +'<button class="dok-btn" onclick="__dok.adSpeichern(\''+jsn(cid)+'\','+i+')">Speichern</button></div>';
    }).join('')+'</div>';
  });
  h+='<div class="dok-dlg-fuss"><button class="dok-btn" onclick="__dok.d8Zu()">Schließen</button></div>';
  d8Dlg(h);
}
function adDatei(cid,i){var g=(window.__adDokumente||{})[cid];return g&&g.dateien&&g.dateien[i];}
__dok.adOeffnen=function(cid,i){
  var x=adDatei(cid,i);if(!x)return;
  var url=URL.createObjectURL(adB64Blob(x));
  var w=window.open(url);
  if(!w)T('Pop-up blockiert - bitte Pop-ups erlauben oder „Speichern" nutzen.');
  setTimeout(function(){try{URL.revokeObjectURL(url);}catch(_e){}},60000);
};
__dok.adSpeichern=function(cid,i){
  var x=adDatei(cid,i);if(!x)return;
  var a=document.createElement('a');
  a.href=URL.createObjectURL(adB64Blob(x));a.download=x.name||'Datei';
  document.body.appendChild(a);a.click();
  setTimeout(function(){try{URL.revokeObjectURL(a.href);a.remove();}catch(_e){}},4000);
};
/* Frist aus der KI-Analyse ins Fristen-Modul (D15) - Haus-Weg frWithCase (auch wenn der
   Zielfall nicht geladen ist; frWithCase laedt ihn dann und synchronisiert den Cache). */
function fristDatumIso(s){
  s=String(s||'').trim();
  var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if(m)return m[1]+'-'+m[2]+'-'+m[3];
  m=/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(s);
  if(m){var j=m[3].length===2?('20'+m[3]):m[3];return j+'-'+String(m[2]).padStart(2,'0')+'-'+String(m[1]).padStart(2,'0');}
  return '';
}
__dok.fristUebernehmen=async function(fi){
  var ctx=window.__dokAnalyseFristen;
  var f=ctx&&ctx.liste&&ctx.liste[fi];
  if(!f||!ctx.caseId){T('Keine Frist-Daten vorhanden.');return;}
  if(typeof window.__frWithCase!=='function'||!window.state){T('Der Fristen-Baustein ist nicht geladen.');return;}
  var iso=fristDatumIso(f.datum);
  if(!iso){T('Das Datum „'+String(f.datum||'')+'" ist nicht eindeutig lesbar - bitte die Frist im Fristen-Modul von Hand anlegen.');return;}
  var knopf=el('dokFristBtn'+fi);
  if(knopf){knopf.disabled=true;knopf.textContent='wird übernommen …';}
  try{
    var warAktiv=String(window.__activeServerCaseId||'');
    await window.__frWithCase(ctx.caseId,function(){
      if(!Array.isArray(window.state.caseData.fristen))window.state.caseData.fristen=[];
      window.state.caseData.fristen.push({
        id:'fr'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
        title:String(f.was||'Frist aus Dokument').slice(0,140),
        category:'sonstige',formName:'',institution:'',baseDate:'',
        dueDate:iso,
        note:'Aus KI-Analyse von „'+String(ctx.datei||'')+'" (Dokumente-Modul, '+new Date().toLocaleDateString('de-DE')+')'
      });
    });
    if(knopf){knopf.textContent='Übernommen ✓';}
    T('Frist „'+String(f.was||'').slice(0,60)+'" ('+datumFmt(iso)+') im Fall „'+(ctx.label||'')+'" angelegt.'+(warAktiv&&warAktiv!==String(ctx.caseId)?' Hinweis: dieser Fall ist jetzt geladen.':''));
  }catch(e){
    if(knopf){knopf.disabled=false;knopf.textContent='Als Frist übernehmen';}
    T('Frist-Übernahme: '+String((e&&e.message)||e).slice(0,250));
  }
};
/* ===== D23: Formen-Werkzeug (als Zeichnungs-Punktzuege) ===== */
/* Fuellt den rechten Werkzeug-Zusatzblock (Formwahl + Farben) passend zum aktiven
   Werkzeug - OHNE renderLese (die Seiten sollen beim Werkzeugwechsel stehen bleiben). */
function werkExtraSync(){
  var box=el('dokWerkExtra');
  if(!box||!D.lese||!D.lese.an)return;
  var w=D.lese.werk,h='';
  if(w==='form')h+=formWahlHTML()+'<span class="dok-trenn"></span>';
  if(w==='marker'||w==='stift'||w==='form'){
    h+=farbHTML('#eab308')+farbHTML('#f97316')+farbHTML('#c65b4a')+farbHTML('#db2777')+farbHTML('#16a34a')+farbHTML('#3f7fbf')+farbHTML('#7c3aed')+farbHTML('#111827')+'<span class="dok-trenn"></span>';
  }
  box.innerHTML=h;
}
function formPunkte(f,a,b){
  var x0=Math.min(a.x,b.x),y0=Math.min(a.y,b.y),x1=Math.max(a.x,b.x),y1=Math.max(a.y,b.y);
  var r=function(v){return Math.round(v*10)/10;};
  var Pt=function(x,y){return [r(Math.max(0,Math.min(100,x))),r(Math.max(0,Math.min(100,y)))];};
  if(f==='line')return [Pt(a.x,a.y),Pt(b.x,b.y)];
  if(f==='arrow'){
    var dx=b.x-a.x,dy=b.y-a.y,len=Math.sqrt(dx*dx+dy*dy)||1;
    var ux=dx/len,uy=dy/len,k=Math.min(6,Math.max(2.2,len*0.18));
    var k1=Pt(b.x-k*(ux*0.866-uy*0.5),b.y-k*(uy*0.866+ux*0.5));
    var k2=Pt(b.x-k*(ux*0.866+uy*0.5),b.y-k*(uy*0.866-ux*0.5));
    return [Pt(a.x,a.y),Pt(b.x,b.y),k1,Pt(b.x,b.y),k2];
  }
  if(f==='arrow2'){
    var dx2=b.x-a.x,dy2=b.y-a.y,len2=Math.sqrt(dx2*dx2+dy2*dy2)||1;
    var vx=dx2/len2,vy=dy2/len2,kk=Math.min(6,Math.max(2.2,len2*0.18));
    var e1=Pt(a.x+kk*(vx*0.866-vy*0.5),a.y+kk*(vy*0.866+vx*0.5));
    var e2=Pt(a.x+kk*(vx*0.866+vy*0.5),a.y+kk*(vy*0.866-vx*0.5));
    var f1=Pt(b.x-kk*(vx*0.866-vy*0.5),b.y-kk*(vy*0.866+vx*0.5));
    var f2=Pt(b.x-kk*(vx*0.866+vy*0.5),b.y-kk*(vy*0.866-vx*0.5));
    return [e1,Pt(a.x,a.y),e2,Pt(a.x,a.y),Pt(b.x,b.y),f1,Pt(b.x,b.y),f2];
  }
  if(f==='line2'){
    var dx3=b.x-a.x,dy3=b.y-a.y,len3=Math.sqrt(dx3*dx3+dy3*dy3)||1;
    var nx=-dy3/len3*1.1,ny=dx3/len3*1.1;
    return [Pt(a.x,a.y),Pt(b.x,b.y),Pt(b.x+nx,b.y+ny),Pt(a.x+nx,a.y+ny)];
  }
  if(f==='rect')return [Pt(x0,y0),Pt(x1,y0),Pt(x1,y1),Pt(x0,y1),Pt(x0,y0)];
  if(f==='tri'){var mx=(x0+x1)/2;return [Pt(mx,y0),Pt(x1,y1),Pt(x0,y1),Pt(mx,y0)];}
  /* ellipse/Kreis als 32-Eck - glatt genug und bleibt ein normaler Zeichnungs-Pfad */
  var cx=(x0+x1)/2,cy=(y0+y1)/2,rx=Math.max(0.3,(x1-x0)/2),ry=Math.max(0.3,(y1-y0)/2),pts=[];
  for(var i2=0;i2<=32;i2++){var w=i2/32*2*Math.PI;pts.push(Pt(cx+rx*Math.cos(w),cy+ry*Math.sin(w)));}
  return pts;
}
function formWahlHTML(){
  var akt=(D.lese&&D.lese.form)||'rect';
  var h=[['rect','&#9633;','Kasten'],['ellipse','&#9675;','Kreis'],['tri','&#9651;','Dreieck'],['arrow','&#8599;','Pfeil'],['arrow2','&#8596;','Pfeil in beide Richtungen'],['line','&#8213;','Linie'],['line2','=','Doppellinie']]
    .map(function(p){
      return '<button class="dok-btn'+(akt===p[0]?' pri':'')+'" style="padding:0 8px;line-height:20px" title="'+p[2]+'" onclick="__dok.leseForm(&quot;'+p[0]+'&quot;)">'+p[1]+'</button>';
    }).join('');
  h+='<button class="dok-btn'+((D.lese&&D.lese.formDash)?' pri':'')+'" style="padding:0 8px;line-height:20px" title="Gestrichelt zeichnen (gilt für alle Formen)" onclick="__dok.leseFormDash()">&#9476;</button>';
  return h;
}
__dok.leseForm=function(f){
  if(D.lese)D.lese.form=f;
  werkExtraSync();
};
__dok.leseFormDash=function(){
  if(D.lese)D.lese.formDash=!D.lese.formDash;
  werkExtraSync();
};
/* ===== D22: Lese-Liste Alle-Buttons + Zuletzt-Liste leeren ===== */
__dok.leseDocAlle=function(an){
  ((D.lese&&D.lese.docs)||[]).forEach(function(d){
    D.lese.aktiv[d.id]=!!an;
    var c=el('dokDoc_'+slug(d.id));
    if(c)c.style.display=an?'':'none';
  });
  if(D.lese&&D.lese.chat)D.lese.chat.cache=null;
  document.querySelectorAll('#dokLdocs input[type="checkbox"]').forEach(function(cb){cb.checked=an;});
  leseChatRender();
};
__dok.zuletztMenue=function(ev){
  ev.preventDefault();ev.stopPropagation();
  popupZeigen(ev,'<button onclick="__dok.popupZu();__dok.zuletztLeeren()">'+I('muell')+'Zuletzt-geöffnet-Liste leeren</button>');
};
__dok.zuletztLeeren=function(){
  D.zuletzt=[];prefsMerken();render();
  T('Die Zuletzt-geöffnet-Liste ist geleert.');
};
/* ===== D21: Leseansicht - Einzeldatei-Sicht + Signatur-Wahl ===== */
__dok.leseDocAn=function(fid,an){
  if(D.lese&&D.lese.aktiv)D.lese.aktiv[fid]=!!an;
  if(D.lese&&D.lese.chat)D.lese.chat.cache=null;
  var c=el('dokDoc_'+slug(fid));
  if(c)c.style.display=an?'':'none';
  leseChatRender();
};
async function sigWaehlen(){
  var liste=[];
  try{
    var res=await fetch('/api/signatures',{credentials:'same-origin'});
    var j=await res.json();
    liste=Array.isArray(j)?j:(j.signatures||j.list||j.rows||[]);
  }catch(_e){}
  liste=(liste||[]).filter(function(s){return s&&(s.data_url||s.dataUrl);});
  if(!liste.length){T('Noch keine Unterschrift hinterlegt - bitte zuerst im Signaturen-Bereich der Einstellungen anlegen.');return;}
  window.__dokSigNehmen=function(i){
    var s=liste[i];if(!s)return;
    D.lese.sigWahl={name:String(s.name||'Unterschrift'),dataUrl:String(s.data_url||s.dataUrl)};
    __dok.d8Zu();
    T('Signatur „'+D.lese.sigWahl.name+'" gewählt - jetzt in die Seite klicken. Entfernen geht über die Anmerkungsliste rechts.');
  };
  if(liste.length===1){window.__dokSigNehmen(0);return;}
  d8Dlg('<h3>Unterschrift wählen</h3>'+liste.map(function(s,i){
    return '<button class="dok-btn" style="display:flex;align-items:center;gap:10px;width:100%;margin:4px 0;justify-content:flex-start" onclick="__dokSigNehmen('+i+')">'
      +'<img src="'+esc(String(s.data_url||s.dataUrl))+'" alt="" style="height:34px;max-width:150px;object-fit:contain;background:#fff;border:1px solid #e3e9ef;border-radius:6px">'
      +'<span>'+esc(String(s.name||'Unterschrift'))+'</span></button>';
  }).join('')+'<div class="dok-dlg-fuss"><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
}
/* ===== D28c: Datei(en) per E-Mail senden (Gegenrichtung zur Anhang-Ablage) ===== */
__dok.perMail=async function(id){
  if(typeof window.__mxComposeMitAnhang!=='function'){T('Der E-Mail-Baustein ist nicht geladen.');return;}
  var ids=Object.keys(D.auswahl||{});
  if(ids.length<2||ids.indexOf(id)<0)ids=[id];
  var dateien=ids.map(function(x){return dateiVon(x);}).filter(function(d){return d&&!d.spiegel&&!d.mount;});
  if(!dateien.length){T('Keine sendbare Datei gewählt.');return;}
  var gesamt=dateien.reduce(function(a,d){return a+(Number(d.size)||0);},0);
  if(gesamt>20*1024*1024&&!confirm('Die Anhänge sind zusammen '+Math.round(gesamt/1048576)+' MB groß - viele Postfächer lehnen so große E-Mails ab. Trotzdem anhängen?'))return;
  var popW=null;
  if(typeof window.__mxComposePopoutMitAnhang==='function'){
    popW=window.open('','','width=900,height=800');
    if(!popW){T('Das Pop-up-Fenster wurde blockiert - bitte Pop-ups für diese Seite erlauben.');return;}
  }
  T(dateien.length===1?'Datei wird angehängt …':(dateien.length+' Dateien werden angehängt …'));
  try{
    var anhaenge=[];
    for(var i2=0;i2<dateien.length;i2++){
      var d2=dateien[i2];
      var res=await fetch('/api/documents/files/'+encodeURIComponent(d2.id),{credentials:'same-origin'});
      if(!res.ok)throw new Error('„'+d2.name+'" nicht ladbar ('+res.status+')');
      var blob=await res.blob();
      var b64=await new Promise(function(rs,rj){var fr=new FileReader();fr.onload=function(){rs(String(fr.result).split(',')[1]||'');};fr.onerror=rj;fr.readAsDataURL(blob);});
      anhaenge.push({filename:d2.name,mimeType:d2.mimeType||blob.type||'application/octet-stream',dataBase64:b64});
    }
    var ok=popW?await window.__mxComposePopoutMitAnhang({},anhaenge,popW):await window.__mxComposeMitAnhang({},anhaenge);
    if(ok===false)T('Der E-Mail-Editor konnte nicht geöffnet werden.');
  }catch(e){
    if(popW){try{popW.close();}catch(_e){}}
    T('Per E-Mail senden: '+((e&&e.message)||String(e)));
  }
};
/* ===== D19: Datei direkt oeffnen + Baum komplett ein-/ausklappen ===== */
__dok.oeffnen=function(id){
  var d=dateiVon(id);
  if(!d){T('Datei nicht gefunden.');return;}
  if(d.spiegel||d.mount){__dok.leseOeffnen(id);return;}
    /* Öffnet auch in der Vorführung: __dokDemoFetch liefert ein gültiges PDF. */
  var w=window.open('/api/documents/files/'+encodeURIComponent(id),'_blank');
  if(!w)T('Der Browser hat das neue Fenster blockiert - bitte Pop-ups für diese Seite erlauben.');
};
__dok.baumAlleZu=function(){
  (D.baum.folders||[]).forEach(function(f){if(kinderVon(f.id).length)D.zu['ord:'+f.id]=true;});
  prefsMerken();render();
};
__dok.baumAlleAuf=function(){
  Object.keys(D.zu).forEach(function(k){if(k.indexOf('ord:')===0)delete D.zu[k];});
  prefsMerken();render();
};
/* ===== D18: Ordner-Verlauf (Vor/Zurueck) =====
   Der render-Hook merkt sich JEDEN Ortswechsel (Baum, Pfadklick, Tastatur, Favoriten,
   Bereichswechsel, Mount/Live-Sicht) ohne die einzelnen Ausloeser anzufassen. Die
   Wiederherstellung laeuft ueber die Bestands-Sprungfunktionen, damit Mount- und
   Live-Sicht-Orte ihre Ladewege behalten. */
function ortAktuell(){
  return {bereich:D.bereich,caseId:D.caseId,caseLabel:D.caseLabel,ordner:D.ordner,imKorb:!!D.imKorb,
    imSpiegel:!!D.imSpiegel,spSrc:D.spSrc,spTeile:(D.spTeile||[]).map(function(x){return {sub:x.sub,name:x.name};}),
    imMount:!!D.imMount,mntId:D.mntId,mntTeile:(D.mntTeile||[]).slice()};
}
function ortSchluessel(o){return JSON.stringify(o);}
/* D37: Scrollstände über den Neuaufbau retten. scrollOrt ist der Ort, zu dem die zuletzt
   gemerkten Werte gehören - nur bei gleichem Ort wird die Liste wieder dorthin gesetzt. */
var scrollOrt=null,scrollLauf=0,scrollBaum=0,scrollPanel=0;
function scrollMerken(){
  try{
    var l=el('dokLauf');if(l)scrollLauf=l.scrollTop||0;
    var b=el('dokBaum');if(b)scrollBaum=b.scrollTop||0;
    var p=el('dokPanel');if(p)scrollPanel=p.scrollTop||0;
  }catch(_e){}
}
function scrollSetzen(){
  try{
    var jetzt=ortSchluessel(ortAktuell());
    var gleicherOrt=(scrollOrt!==null&&scrollOrt===jetzt);
    var l=el('dokLauf');if(l)l.scrollTop=gleicherOrt?scrollLauf:0;
    var b=el('dokBaum');if(b)b.scrollTop=scrollBaum;   /* Baum bleibt immer stehen */
    var p=el('dokPanel');if(p)p.scrollTop=gleicherOrt?scrollPanel:0;
    scrollOrt=jetzt;
  }catch(_e){}
}
function navHook(){
  if(D.navLauf)return;
  var jetzt=ortAktuell(),k=ortSchluessel(jetzt);
  if(D.ortLetztKey&&D.ortLetztKey!==k){
    D.histBack.push(D.ortLetzt);
    if(D.histBack.length>60)D.histBack.shift();
    D.histFwd=[];
  }
  D.ortLetzt=jetzt;D.ortLetztKey=k;
}
async function ortSetzen(o){
  D.navLauf=true;
  try{
    if(o.imMount){
      await __dok.mountWahl(o.mntId);
      for(var i=0;i<(o.mntTeile||[]).length;i++)await __dok.mountSub(o.mntTeile[i]);
    }else if(o.imSpiegel){
      await __dok.spiegelWahl(o.spSrc);
      for(var j=0;j<(o.spTeile||[]).length;j++)await __dok.spiegelSub(o.spTeile[j].sub,o.spTeile[j].name);
    }else{
      var lade=(o.bereich!==D.bereich||String(o.caseId||'')!==String(D.caseId||'')||D.imSpiegel||D.imMount);
      D.bereich=o.bereich;D.caseId=o.caseId;D.caseLabel=o.caseLabel;
      D.imSpiegel=false;D.spSrc='';D.spSub='';D.spTeile=[];D.spOrdner=[];
      D.imMount=false;D.mntId='';D.mntTeile=[];
      D.imKorb=!!o.imKorb;D.ordner=o.ordner||'';
      D.auswahl={};D.suche=null;
      if(lade)await ladeListe();
      render();
    }
  }catch(e){T((e&&e.message)||String(e));}
  D.navLauf=false;
  D.ortLetzt=ortAktuell();D.ortLetztKey=ortSchluessel(D.ortLetzt);
}
__dok.navZurueck=async function(){
  if(!D.histBack.length)return;
  var o=D.histBack.pop();
  D.histFwd.push(ortAktuell());
  await ortSetzen(o);
};
__dok.navVor=async function(){
  if(!D.histFwd.length)return;
  var o=D.histFwd.pop();
  D.histBack.push(ortAktuell());
  await ortSetzen(o);
};
/* ===== Automatischer Plattenabgleich (nur Online/Admin) ===== */
function wartungZeige(titel,r){
  var z=el('dokWartungStatus');if(!z)return;r=r||{};
  var s=r.summary||{};var zeilen=[];
  Object.keys(s).forEach(function(k){var v=s[k];if(v&&typeof v==='object')v=JSON.stringify(v);zeilen.push(esc(k)+': <b>'+esc(String(v))+'</b>');});
  var eintraege=Array.isArray(r.findings)?r.findings:[];
  if(!eintraege.length&&r.finder&&r.finder.scan&&Array.isArray(r.finder.scan.findings))eintraege=r.finder.scan.findings;
  var liste=eintraege.slice(0,12).map(function(x){var art=x.kind||x.status||'Hinweis',pf=x.storageRelpath||x.targetPath||x.sourcePath||'';return '<li><b>'+esc(String(art))+'</b>'+(pf?' · '+esc(String(pf)):'')+'</li>';}).join('');
  z.innerHTML='<div style="font-size:12.5px"><b>'+esc(titel)+'</b><div style="margin-top:4px">'+(zeilen.join(' · ')||'Lauf beendet.')+'</div>'+(liste?'<ul style="margin:6px 0 0 18px;padding:0">'+liste+'</ul>':'')+(eintraege.length>12?'<div class="unter">… '+(eintraege.length-12)+' weitere Hinweise.</div>':'')+'</div>';
}
function wartungTage(plan,id){
  var namen=['So','Mo','Di','Mi','Do','Fr','Sa'],set=new Set((plan.weekdays||[]).map(Number));
  return '<span style="display:flex;gap:5px;flex-wrap:wrap" title="Wochentage werden bei wöchentlichen Plänen verwendet">'+namen.map(function(n,i){return '<label><input type="checkbox" data-wday="'+i+'" data-plan="'+esc(id)+'" '+(set.has(i)?'checked ':'')+'>'+n+'</label>';}).join('')+'</span>';
}
function wartungPlanHTML(plan){
  var id=String(plan.id||'').replace(/[^A-Za-z0-9_-]/g,'_');
  return '<div class="dok-karte" style="margin:7px 0" data-wplan="'+esc(id)+'"><div style="display:flex;gap:9px;align-items:center;flex-wrap:wrap">'
    +'<label><input id="wpOn_'+id+'" type="checkbox" '+(plan.enabled?'checked ':'')+'> aktiv</label><b>'+esc(plan.label||plan.id)+'</b>'
    +'<select id="wpTyp_'+id+'"><option value="daily"'+(plan.scheduleType==='daily'?' selected':'')+'>täglich</option><option value="weekly"'+(plan.scheduleType==='weekly'?' selected':'')+'>wöchentlich</option></select>'
    +'<input id="wpZeit_'+id+'" type="time" value="'+esc(plan.timeHhmm||'02:30')+'">'
    +'<select id="wpPruef_'+id+'"><option value="quick"'+(plan.verification==='quick'?' selected':'')+'>Schnellprüfung</option><option value="full"'+(plan.verification==='full'?' selected':'')+'>Vollprüfung (SHA-256)</option></select>'
    +'<select id="wpModus_'+id+'"><option value="confirm"'+(plan.applyMode==='confirm'?' selected':'')+'>nur prüfen und bestätigen</option><option value="automatic"'+(plan.applyMode==='automatic'?' selected':'')+'>eindeutige Änderungen automatisch</option></select>'
    +'<label title="Standardmäßig aus"><input id="wpDel_'+id+'" type="checkbox" '+(plan.autoDelete?'checked ':'')+'> Finder-Löschungen automatisch</label>'
    +wartungTage(plan,id)
    +'<button class="dok-btn pri" onclick="__dok.wartungSpeichern(\''+jsn(plan.id)+'\')">Speichern</button><button class="dok-btn" onclick="__dok.wartungStart(\''+jsn(plan.id)+'\')">Jetzt ausführen</button></div>'
    +(plan.lastFinishedAt?'<p class="unter" style="margin:5px 0 0">Letzter Lauf: '+esc(plan.lastFinishedAt)+' · '+esc(plan.lastStatus||'')+'</p>':'')+'</div>';
}
__dok.wartungLaden=async function(){
  var box=el('dokWartungPlaene');if(!box)return;
  try{var r=await api('/maintenance-plans');D.wartungsplaene=r.plans||[];box.innerHTML=D.wartungsplaene.map(wartungPlanHTML).join('')||'<p class="unter">Keine Zeitpläne vorhanden.</p>';}
  catch(e){box.innerHTML='<p class="unter">'+esc(e.message||String(e))+'</p>';}
};
__dok.wartungSpeichern=async function(planId){
  var plan=(D.wartungsplaene||[]).find(function(x){return x.id===planId;});if(!plan)return;
  var id=String(plan.id).replace(/[^A-Za-z0-9_-]/g,'_');
  var weekdays=Array.from(document.querySelectorAll('[data-wday][data-plan="'+id+'"]:checked')).map(function(x){return Number(x.getAttribute('data-wday'));});
  try{await api('/maintenance-plans/'+encodeURIComponent(planId),{method:'PUT',body:{enabled:el('wpOn_'+id).checked,scheduleType:el('wpTyp_'+id).value,weekdays:weekdays,timeHhmm:el('wpZeit_'+id).value,verification:el('wpPruef_'+id).value,applyMode:el('wpModus_'+id).value,autoDelete:el('wpDel_'+id).checked}});T('Wartungsplan gespeichert.');await __dok.wartungLaden();}
  catch(e){T(e.message||String(e));}
};
__dok.wartungStart=async function(planId){
  var z=el('dokWartungStatus');if(z)z.innerHTML='<div class="dok-lade">Plattenabgleich läuft …</div>';
  try{var r=await api('/maintenance-plans/'+encodeURIComponent(planId)+'/run',{method:'POST',body:{}});wartungZeige('Geplanter Plattenabgleich',r);await __dok.wartungLaden();await ladeBaum();await ladeListe();render();}
  catch(e){wartungZeige('Abgleich fehlgeschlagen',{summary:{fehler:e.message||String(e)}});}
};
__dok.wartungAbgleich=async function(anwenden,verification){
  if(anwenden&&!confirm('Nur eindeutige Finder-Umbenennungen, -Verschiebungen und Inhaltsänderungen als neue Version einlesen? Löschungen, Kollisionen und verwaltete Abbilder werden nicht automatisch übernommen.'))return;
  var z=el('dokWartungStatus');if(z)z.innerHTML='<div class="dok-lade">Platte und Index werden abgeglichen …</div>';
  try{var r=await api(anwenden?'/integrity/apply':'/integrity/scan',{method:'POST',body:{verification:verification==='quick'?'quick':'full'}});wartungZeige(anwenden?'Eindeutige Finder-Änderungen eingelesen':'Leseabgleich',r);if(anwenden){await ladeBaum();await ladeListe();render();}}
  catch(e){wartungZeige('Abgleich fehlgeschlagen',{summary:{fehler:e.message||String(e)}});}
};
__dok.exportAblageSpeichern=function(){
  var m=(el('dokExpAblModus')||{}).value||'aus',z=String((el('dokExpAblZiel')||{}).value||'Exporte').trim()||'Exporte';
  if(window.__dokExportAblage)window.__dokExportAblage.schreiben({modus:m,ziel:z});
  T(m==='aus'?'Export-Ablage ausgeschaltet.':('Export-Ablage aktiv ('+(m==='auto'?'automatisch in „'+z+'"':'mit Nachfrage')+').'));
};
/* ===== D13: Wiedervorlage + Datei-in-den-Posteingang ===== */
function wvChipHTML(d){
  var wv=String((d&&d.resubmitAt)||'');if(!wv)return '';
  var heute=new Date();
  var heuteS=heute.getFullYear()+'-'+String(heute.getMonth()+1).padStart(2,'0')+'-'+String(heute.getDate()).padStart(2,'0');
  var faellig=wv<=heuteS;
  return '<span class="dok-ocr'+(faellig?'':' ok')+'" style="cursor:pointer'+(faellig?';background:#fbeaea;border-color:#eebcbc;color:#a63a3a':'')+'" title="Wiedervorlage'+(d.resubmitNote?': '+esc(d.resubmitNote):'')+' - Klick zum Ändern" onclick="event.stopPropagation();__dok.wvDialog(\''+jsn(d.id)+'\')">WV '+esc(datumFmt(wv))+'</span> ';
}
__dok.wvDialog=function(id){
  var d=dateiVon(id)||{};
  d8Dlg('<h3>Wiedervorlage · '+esc(d.name||'')+'</h3>'
    +'<div class="dok-karte"><b>Datum</b><br><input id="dokWvDatum" type="date" value="'+esc(d.resubmitAt||'')+'" style="margin-top:4px"></div>'
    +'<div class="dok-karte"><b>Notiz</b><br><input id="dokWvNotiz" value="'+esc(d.resubmitNote||'')+'" maxlength="500" data-combo="dok_wvNotiz" autocomplete="off" placeholder="Worum geht es bei der Wiedervorlage?" style="width:100%;box-sizing:border-box;margin-top:4px"></div>'
    +'<p class="unter">Die Wiedervorlage erscheint in der Fallübersicht und im Dashboard.</p>'
    +'<div class="dok-dlg-fuss"><button class="dok-btn pri" onclick="__dok.wvSpeichern(\''+jsn(id)+'\')">Speichern</button>'
    +(d.resubmitAt?'<button class="dok-btn" onclick="__dok.wvEntfernen(\''+jsn(id)+'\')">Wiedervorlage entfernen</button>':'')
    +'<button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
};
__dok.wvSpeichern=async function(id){
  var datum=String((el('dokWvDatum')||{}).value||'').trim();
  var notiz=String((el('dokWvNotiz')||{}).value||'').trim();
  __dok.d8Zu();
  if(!datum){T('Bitte ein Datum wählen.');return;}
  try{
    await api('/files/'+encodeURIComponent(id)+'/wiedervorlage',{method:'PATCH',body:{datum:datum,notiz:notiz}});
    if(window.__dokWvIndikator)window.__dokWvIndikator();
    if(window.__caseOverview&&window.__caseOverview.refresh)window.__caseOverview.refresh();
    T('Wiedervorlage gespeichert und in der Fallübersicht angelegt.');
    await ladeListe();render();
  }catch(e){T(e.message);}
};
__dok.wvEntfernen=async function(id){
  __dok.d8Zu();
  try{await api('/files/'+encodeURIComponent(id)+'/wiedervorlage',{method:'PATCH',body:{datum:''}});T('Wiedervorlage entfernt.');
    if(window.__dokWvIndikator)window.__dokWvIndikator();
    if(window.__caseOverview&&window.__caseOverview.refresh)window.__caseOverview.refresh();
    await ladeListe();render();}catch(e){T(e.message);}
};
__dok.zumPosteingang=async function(id){
  var d=dateiVon(id)||{};
  T('Kopie wird in den Posteingang gelegt …');
  try{
    var r=await api('/files/'+encodeURIComponent(id)+'/zum-posteingang',{method:'POST',body:{}});
    T('„'+(d.name||'Datei')+'" liegt als Kopie im Posteingang'+(r.mitText?' (inklusive erkanntem Text)':'')+' - dort OCR/KI-Vorschläge starten. Das Original bleibt hier.');
  }catch(e){T(e.status===404?'Diese Funktion erscheint nach dem nächsten Server-Neustart.':e.message);}
};
/* ===== D11: Versionen, Favoriten, Thumbnails, Vorschau, Scan-Eingang, Uebergabe ===== */
function fallSichtbar(c){var e=D.cfgLite&&D.cfgLite.eigeneFaelle;return !e||e.indexOf(c.id)>=0;}
function istFav(id){return (D.favoriten||[]).some(function(f){return f.id===id;});}
__dok.favToggle=function(id){
  var d=dateiVon(id)||{};
  var war=istFav(id);
  D.favoriten=(D.favoriten||[]).filter(function(f){return f.id!==id;});
  if(!war&&D.favoriten.length<12&&!d.spiegel&&!d.mount)D.favoriten.unshift({id:id,name:d.name||'',bereich:D.bereich,caseId:D.caseId,folderId:D.ordner||''});
  prefsMerken();render();
};
function zuletztMerken(id){
  try{
    var d=dateiVon(id);if(!d||d.spiegel||d.mount)return;
    D.zuletzt=(D.zuletzt||[]).filter(function(z){return z.id!==id;});
    D.zuletzt.unshift({id:id,name:d.name||'',bereich:D.bereich,caseId:D.caseId,folderId:D.ordner||''});
    D.zuletzt=D.zuletzt.slice(0,10);
    prefsMerken();
  }catch(_e){}
}
function schnellzugriffHTML(){
  var fav=D.favoriten||[],zul=D.zuletzt||[];
  if(!fav.length&&!zul.length)return '';
  var h='<div class="dok-schnell">';
  if(fav.length){
    h+='<b>Favoriten</b>';
    fav.slice(0,6).forEach(function(f){
      h+='<div class="eintrag" title="'+esc(f.name)+'" onclick="__dok.schnellSprung(\''+jsn(f.id)+'\')">'+I('buch')+'<span style="overflow:hidden;text-overflow:ellipsis">'+esc(f.name)+'</span>'
        +'<span style="margin-left:auto;color:#98a5b0;cursor:pointer" title="Entfernen" onclick="event.stopPropagation();__dok.favToggle(\''+jsn(f.id)+'\')">✕</span></div>';
    });
  }
  if(zul.length){
    h+='<div oncontextmenu="__dok.zuletztMenue(event)" style="display:contents">'
      +'<b title="Rechtsklick: Liste leeren" style="cursor:context-menu">Zuletzt geöffnet</b>';
    zul.slice(0,5).forEach(function(z){
      h+='<div class="eintrag" title="'+esc(z.name)+'" onclick="__dok.schnellSprung(\''+jsn(z.id)+'\')">'+I('lupe')+'<span style="overflow:hidden;text-overflow:ellipsis">'+esc(z.name)+'</span></div>';
    });
    h+='</div>';
  }
  return h+'</div>';
}
__dok.schnellSprung=function(id){
  var e=(D.favoriten||[]).concat(D.zuletzt||[]).find(function(x){return x.id===id;});
  if(!e)return;
  __dok.bereichWahl(e.bereich==='office'?'office':('case:'+e.caseId));
  setTimeout(function(){
    if(e.folderId){try{__dok.ordnerWahl(e.folderId);}catch(_e){}}
    setTimeout(function(){try{__dok.leseOeffnen(e.id);}catch(_e){T('Datei nicht mehr vorhanden?');}},500);
  },500);
};
/* Notiz je Datei (durchsuchbar ueber die Namenssuche) */
__dok.notizDialog=function(id){
  var d=dateiVon(id)||{};
  d8Dlg('<h3>Notiz · '+esc(d.name||'')+'</h3>'
    +'<div class="dok-karte"><textarea id="dokNotizFeld" rows="4" maxlength="2000" data-combo="dok_dateiNotiz" autocomplete="off" style="width:100%;box-sizing:border-box" placeholder="Kurze Bemerkung zur Datei - wird bei der Namenssuche mitdurchsucht">'+esc(d.note||'')+'</textarea></div>'
    +'<div class="dok-dlg-fuss"><button class="dok-btn pri" onclick="__dok.notizSpeichern(\''+jsn(id)+'\')">Speichern</button><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
};
__dok.notizSpeichern=async function(id){
  var note=String((el('dokNotizFeld')||{}).value||'');
  __dok.d8Zu();
  try{await api('/files/'+encodeURIComponent(id)+'/note',{method:'PATCH',body:{note:note}});await ladeListe();render();}catch(e){T(e.message);}
};
/* Versionsverlauf */
__dok.versionenDialog=async function(id){
  var d=dateiVon(id)||{};
  var r;
  try{r=await api('/files/'+encodeURIComponent(id)+'/versionen');}catch(e){T(e.status===404?'Versionen erscheinen nach dem nächsten Server-Neustart.':e.message);return;}
  var h='<h3>Versionen · '+esc(d.name||'')+'</h3>';
  if(!(r.versionen||[]).length){
    h+='<p class="unter">Noch keine früheren Fassungen. Versionen entstehen automatisch, wenn die Datei überschrieben wird (Netzlaufwerk, „Neue Version hochladen", Wiederherstellen).</p>';
  }else{
    h+='<div class="dok-karte" style="max-height:300px;overflow:auto">'+r.versionen.map(function(v){
      return '<div class="dok-mntrow"><b>'+esc(String(v.createdAt||'').replace('T',' ').slice(0,16))+'</b>'
        +'<span class="dok-chip">'+mbFmt(v.size)+(v.von?' · '+esc(v.von):'')+'</span>'
        +'<button class="dok-btn" onclick="__dok.versionLaden(\''+jsn(id)+'\',\''+jsn(v.id)+'\',\''+jsn(d.name||'Version')+'\')">Herunterladen</button>'
        +'<button class="dok-btn pri" onclick="__dok.versionRestore(\''+jsn(id)+'\',\''+jsn(v.id)+'\')">Wiederherstellen</button></div>';
    }).join('')+'</div>'
    +'<p style="color:#5a6b7a;font-size:12px">Aufbewahrung wie Papierkorb (einstellbar in den Einstellungen), höchstens 20 Versionen je Datei.</p>';
  }
  h+='<div class="dok-dlg-fuss"><button class="dok-btn" onclick="__dok.d8Zu()">Schließen</button></div>';
  d8Dlg(h);
};
__dok.versionLaden=async function(id,vid,name){
  try{await zipHerunterladen('/api/documents/files/'+encodeURIComponent(id)+'/versionen/'+encodeURIComponent(vid)+'/download',null,'Version_'+name);}catch(e){T(e.message);}
};
__dok.versionRestore=async function(id,vid){
  if(!confirm('Diese Fassung wiederherstellen? Die aktuelle Fassung wird vorher als Version gesichert.'))return;
  __dok.d8Zu();
  try{await api('/files/'+encodeURIComponent(id)+'/versionen/'+encodeURIComponent(vid)+'/restore',{method:'POST',body:{}});T('Fassung wiederhergestellt - Text wird bei Bedarf neu erkannt.');await ladeListe();render();}catch(e){T(e.message);}
};
/* 2026-07-27 ebenfalls auf den Strom umgestellt - eine neue Fassung ist derselbe Datenverkehr
   wie ein neuer Upload und hatte dieselbe 100-MB-Wand. */
__dok.ersetzenWahl=function(id){
  var inp=document.createElement('input');inp.type='file';
  inp.onchange=async function(){
    var f=inp.files&&inp.files[0];if(!f)return;
    var S=window.__dokStrom;
    if(S&&S.pruefen){try{await S.pruefen();}catch(_e){}}
    var maxB=(S&&S.grenze)?S.grenze():(1024*1024*1024);
    var maxT=(S&&S.grenzeText)?S.grenzeText():'1024 MB';
    var grT=(S&&S.gr)?S.gr:function(b){return (b/1048576).toFixed(1)+' MB';};
    if(f.size>maxB){T('Die Datei ist '+grT(f.size)+' groß, erlaubt sind höchstens '+maxT+'.');return;}
    T('Neue Fassung wird hochgeladen …');
    try{
      var r;
      if(S&&S.ersetzen){r=await S.ersetzen(id,f);}
      else{
        var b64=await dateiAlsBase64(f);
        r=await api('/files/'+encodeURIComponent(id)+'/ersetzen',{method:'POST',body:{dataBase64:b64,mimeType:f.type||''}});
      }
      T('Neue Fassung gespeichert ('+r.versionen+' Version'+(r.versionen===1?'':'en')+' aufgehoben).');
      await ladeListe();render();
    }catch(e){T(e&&e.abgebrochen?'Upload abgebrochen - die bestehende Fassung bleibt unverändert.':e.message);}
  };
  inp.click();
};
/* PDF-Vorschaubilder in der Kachelansicht (gedrosselt, mit kleinem Cache) */
var thumbC={};var thumbLauf=false;
async function thumbsNachladen(){
  if(thumbLauf||D.ansicht!=='kacheln'||D.imKorb)return;
  thumbLauf=true;
  try{
    var kacheln=[].slice.call(document.querySelectorAll('.dok-kachel[data-dokid]')).slice(0,24);
    for(var i=0;i<kacheln.length;i++){
      var k=kacheln[i];
      var id=k.getAttribute('data-dokid'),typ=k.getAttribute('data-doktyp');
      if(!id||k.getAttribute('data-thumb'))continue;
      var d=dateiVon(id);
      if(!d||d.spiegel||d.mount||(typ!=='pdf'&&typ!=='img'))continue;
      var kt=k.querySelector('.kt');if(!kt)continue;
      if(Object.keys(thumbC).length>150)thumbC={};
      var url=thumbC[id];
      if(!url){
        try{
          if(typ==='img'){
            if((d.size||0)>4*1048576)continue;
            var res=await fetch('/api/documents/files/'+encodeURIComponent(id),{credentials:'same-origin'});
            if(!res.ok)continue;
            url=URL.createObjectURL(await res.blob());
          }else{
            var pl=await pdfjsSicher();if(!pl)break;
            var doc=await pl.getDocument({url:'/api/documents/files/'+encodeURIComponent(id),withCredentials:true}).promise;
            var pg=await doc.getPage(1);
            var vp=pg.getViewport({scale:1});
            var sk=120/vp.height;
            var vp2=pg.getViewport({scale:sk});
            var cv=document.createElement('canvas');cv.width=Math.ceil(vp2.width);cv.height=Math.ceil(vp2.height);
            await pg.render({canvasContext:cv.getContext('2d'),viewport:vp2}).promise;
            url=cv.toDataURL('image/jpeg',0.75);
            try{doc.destroy();}catch(_e){}
          }
          thumbC[id]=url;
        }catch(_e){continue;}
      }
      if(!k.isConnected)continue;
      kt.innerHTML='<img src="'+url+'" alt="">';
      k.setAttribute('data-thumb','1');
    }
  }finally{thumbLauf=false;}
}
/* Schnellvorschau per Leertaste (Einzeldatei, ohne die Ordner-Leseansicht zu laden) */
window.addEventListener('keydown',function(e){
  if(e.code!=='Space'||!dokIstOffen())return;
  if(document.getElementById('dokD8Dlg')||document.getElementById('dokDlg')||popupEl)return;
  if(D.lese&&D.lese.an)return;
  var a=document.activeElement;
  if(a&&/^(input|textarea|select|button)$/i.test(a.tagName))return;
  if(!D.fokus)return;
  e.preventDefault();e.stopPropagation();
  __dok.vorschau(D.fokus);
},true);
__dok.vorschau=async function(id){
  var d=dateiVon(id);if(!d){return;}
  zuletztMerken(id);
  var typ=typVon(d.name,d.mimeType);
  var kopf='<h3>'+esc(d.name||'')+'</h3>';
  var fuss='<div class="dok-dlg-fuss">'
    +((d.spiegel||d.mount)?'':'<button class="dok-btn pri" onclick="__dok.d8Zu();__dok.leseOeffnen(\''+jsn(id)+'\')">Leseansicht öffnen</button>')
    +'<button class="dok-btn" onclick="__dok.herunterladen(\''+jsn(id)+'\')">Herunterladen</button>'
    +'<button class="dok-btn" onclick="__dok.d8Zu()">Schließen (Esc)</button></div>';
  if(d.spiegel||d.mount){d8Dlg(kopf+'<p class="unter">Schnellvorschau gibt es für Modulordner-/Verbindungs-Dateien nicht - bitte Leseansicht oder Download nutzen.</p>'+fuss);return;}
  if(typ==='img'){
    d8Dlg(kopf+'<div style="max-height:60vh;overflow:auto;text-align:center"><img src="/api/documents/files/'+esc(encodeURIComponent(id))+'" style="max-width:100%"></div>'+fuss);
    return;
  }
  if(typ!=='pdf'){
    d8Dlg(kopf+'<p class="unter">'+esc((d.mimeType||'Datei'))+' · '+grFmt(d.size||0)+(d.note?'<br>Notiz: '+esc(d.note):'')+'</p>'+fuss);
    return;
  }
  d8Dlg(kopf+'<div id="dokVorschauSeiten" style="max-height:62vh;overflow:auto;text-align:center"><div class="dok-lade">Vorschau wird geladen …</div></div>'+fuss);
  try{
    var pl=await pdfjsSicher();if(!pl)throw new Error('PDF-Baustein nicht geladen.');
    var doc=await pl.getDocument({url:'/api/documents/files/'+encodeURIComponent(id),withCredentials:true}).promise;
    var box=el('dokVorschauSeiten');if(!box)return;
    box.innerHTML='';
    var n=Math.min(doc.numPages,5);
    for(var s=1;s<=n;s++){
      var pg=await doc.getPage(s);
      var vp=pg.getViewport({scale:1});
      var sk=Math.min(620/vp.width,1.4);
      var vp2=pg.getViewport({scale:sk});
      var cv=document.createElement('canvas');cv.width=Math.ceil(vp2.width);cv.height=Math.ceil(vp2.height);
      cv.style.cssText='max-width:100%;box-shadow:0 1px 6px rgba(20,40,60,.18);margin:6px 0;border-radius:4px';
      await pg.render({canvasContext:cv.getContext('2d'),viewport:vp2}).promise;
      if(!el('dokVorschauSeiten'))break;
      box.appendChild(cv);
    }
    if(doc.numPages>n&&el('dokVorschauSeiten'))box.insertAdjacentHTML('beforeend','<p style="color:#5a6b7a;font-size:12px">… '+(doc.numPages-n)+' weitere Seiten in der Leseansicht.</p>');
    try{doc.destroy();}catch(_e){}
  }catch(e2){var bx=el('dokVorschauSeiten');if(bx)bx.innerHTML='<p style="color:#8a5a2b">'+esc(String((e2&&e2.message)||e2))+'</p>';}
};
/* Scan-Eingang + Aufbewahrung (Einstellungs-Karten) */
__dok.scanLaden=async function(){
  var ziel=el('dokScanBereich');if(!ziel)return;
  await ladeCfgLite();
  var se=(D.cfgLite&&D.cfgLite.scanEingang)||{an:false,ordner:'',ziel:{art:'inbox'},status:''};
  var darfS=darfSpeicherort();
  var fallOpts=(D.faelle||[]).filter(function(c){return !c.archived&&fallSichtbar(c);}).map(function(c){return '<option value="'+esc(c.id)+'"'+(se.ziel&&se.ziel.caseId===c.id?' selected':'')+'>'+esc(c.label)+'</option>';}).join('');
  ziel.innerHTML=
    '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">'
    +'<label style="font-size:12.5px"><input type="checkbox" id="dokScanAn" '+(se.an?'checked ':'')+(darfS?'':'disabled ')+'> aktiv</label>'
    +'<input id="dokScanOrdner" value="'+esc(se.ordner||'')+'" placeholder="Ordnerpfad auf dem Server-Rechner, z. B. /Users/…/Scans" style="flex:1 1 280px" '+(darfS?'':'disabled ')+'>'
    +'<select id="dokScanZiel" '+(darfS?'':'disabled ')+' onchange="__dok.scanZielWechsel()"><option value="inbox"'+((se.ziel||{}).art!=='case'?' selected':'')+'>In den Posteingang</option><option value="case"'+((se.ziel||{}).art==='case'?' selected':'')+'>In eine Fallakte (Hauptordner)</option></select>'
    +'<select id="dokScanFall" style="'+((se.ziel||{}).art==='case'?'':'display:none;')+'max-width:220px" '+(darfS?'':'disabled ')+'>'+fallOpts+'</select>'
    +(darfS?'<button class="dok-btn pri" onclick="__dok.scanSpeichern()">Speichern</button>':'')
    +'</div>'
    +(se.status?'<div style="font-size:12px;color:'+(/^Fehler/.test(se.status)?'#a63a3a':'#5a6b7a')+';margin-top:4px">Letzter Lauf: '+esc(se.status)+'</div>':'');
};
__dok.scanZielWechsel=function(){var f=el('dokScanFall');if(f)f.style.display=((el('dokScanZiel')||{}).value==='case')?'':'none';};
__dok.scanSpeichern=async function(){
  var art=(el('dokScanZiel')||{}).value==='case'?'case':'inbox';
  var body={scanEingang:{an:!!(el('dokScanAn')||{}).checked,ordner:(el('dokScanOrdner')||{}).value,
    ziel:art==='case'?{art:'case',caseId:(el('dokScanFall')||{}).value||'',folderId:''}:{art:'inbox'}}};
  try{await api('/config',{method:'PUT',body:body});T('Scan-Eingang gespeichert - der Server prüft im Minutentakt.');__dok.scanLaden();}catch(e){T(e.message);}
};
__dok.trashSpeichern=async function(){
  try{await api('/config',{method:'PUT',body:{trashDays:Number((el('dokTrashTage')||{}).value)}});T('Aufbewahrung gespeichert.');}catch(e){T(e.message);}
};
function gbFmt(b){return (b/1073741824).toFixed(1).replace('.',',')+' GB';}
/* Dashboard-Widget: Platten-Warnung + Dokumente-Kurzueberblick (befuellt sich selbst) */
window.__dokDashWidgetHTML=function(){
  setTimeout(async function(){
    var box=document.getElementById('dokDashW');if(!box)return;
    try{
      var sp=await api('/speicher');
      var akt=await api('/aktivitaet?limit=4');
      var ocr=await api('/ocr-ausstehend');
      var h='';
      if(sp.platte&&sp.platte.gesamt){
        var frei=sp.platte.frei,knapp=frei<5*1073741824||frei/sp.platte.gesamt<0.08;
        if(knapp)h+='<div style="background:#fbeaea;border:1px solid #eebcbc;color:#a63a3a;border-radius:10px;padding:8px 12px;margin:0 0 8px;font-weight:600">Wenig Plattenplatz auf dem Server: nur noch '+gbFmt(frei)+' frei - bitte aufräumen oder Speicherort erweitern (Dokumente → Einstellungen → Speicherplatz).</div>';
      }
      var letzte=(akt.eintraege||[]).filter(function(x){return x.aktion==='Datei hochgeladen';}).slice(0,3).map(function(x){return esc(x.ziel);}).join(', ');
      h+='<div style="border:1px solid var(--line,#dfe7ee);border-radius:10px;padding:8px 12px;margin:0 0 10px;font-size:12.5px;display:flex;gap:14px;flex-wrap:wrap;align-items:center">'
        +'<b>Dokumente</b>'
        +(letzte?'<span>Zuletzt: '+letzte+'</span>':'<span style="color:#5a6b7a">Noch keine Uploads protokolliert</span>')
        +'<span>Texterkennung ausstehend: '+((ocr.files||[]).length>=24?'24+':(ocr.files||[]).length)+'</span>'
        +'<span>Papierkorb: '+((sp.papierkorb||{}).anzahl||0)+'</span>'
        +'<button class="dok-btn dash-doc-open" onclick="window.openDokumenteModal&&window.openDokumenteModal()" style="margin-left:auto">Öffnen</button>'
        +'</div>';
      box.innerHTML=h;box.style.display='';
    }catch(_e){/* Widget ist Komfort - Dashboard bleibt unberührt */}
  },50);
  return '<div id="dokDashW" style="display:none"></div>';
};
/* Vollständiges Fallübergabepaket nach § 1872 BGB aus einem serverseitigen Lauf. */
window.__dokUebergabeDialog=async function(){
  if(!D.faelle||!D.faelle.length){try{var res=await fetch('/api/cases',{credentials:'same-origin'});var j=await res.json();D.faelle=(j.cases||[]).map(function(c){return {id:c.id,label:c.label||c.id,archived:!!c.archived};});}catch(_e){D.faelle=D.faelle||[];}}
  var vor=String(window.__activeServerCaseId||'');
  var opts=D.faelle.filter(fallSichtbar).map(function(c){return '<option value="'+esc(c.id)+'"'+(c.id===vor?' selected':'')+'>'+esc(c.label)+(c.archived?' (Archiv)':'')+'</option>';}).join('');
  d8Dlg('<h3>Vollständiges Übergabepaket (§ 1872 BGB)</h3>'
    +'<p class="unter">Ein ZIP enthält sämtliche Dokumente der Fallakte in ihrer Ordnerstruktur, Falldaten, Inhaltsverzeichnis-PDF, Übergabeprotokoll und SHA-256-Prüfsummen. Fehlt eine verzeichnete Datei, wird kein unvollständiges Paket ausgegeben.</p>'
    +'<div class="dok-karte"><b>Fallakte</b><br><select id="dokUeFall" style="margin-top:4px;max-width:100%">'+opts+'</select><div id="dokUeStatus" style="margin-top:8px"></div></div>'
    +'<div class="dok-dlg-fuss">'
    +'<button class="dok-btn pri" onclick="__dok.ueKomplett()">Vollständiges Übergabepaket herunterladen</button>'
    +'<button class="dok-btn" onclick="__dok.d8Zu()">Schließen</button></div>');
};
function ueFallDaten(){
  var cid=(el('dokUeFall')||{}).value||'';
  var f=(D.faelle||[]).find(function(x){return x.id===cid;})||{};
  return {cid:cid,label:f.label||''};
}
__dok.ueKomplett=async function(){
  var f=ueFallDaten(),z=el('dokUeStatus');if(!f.cid)return;
  if(z)z.innerHTML='<div class="dok-lade">Vollständigkeit wird geprüft und Paket wird erstellt …</div>';
  try{
    var r=await fetch('/api/documents/falluebergabe-zip?caseId='+encodeURIComponent(f.cid),{credentials:'same-origin'});
    if(!r.ok){
      var d={};try{d=await r.json();}catch(_json){}
      var fehlt=Array.isArray(d.missing)?d.missing:[];
      var li=fehlt.slice(0,20).map(function(x){return '<li>'+esc(String(x.path||x.name||x.fileId||'unbekannte Datei'))+'</li>';}).join('');
      if(z)z.innerHTML='<p style="color:#a63a3a;margin:0"><b>'+esc(d.error||('Paket fehlgeschlagen (HTTP '+r.status+').'))+'</b></p>'
        +(li?'<ul style="color:#a63a3a;margin:6px 0 0 18px;padding:0">'+li+'</ul>':'')
        +(fehlt.length>20?'<p class="unter">… '+(fehlt.length-20)+' weitere fehlende Dateien.</p>':'');
      return;
    }
    var blob=await r.blob(),dispo=String(r.headers.get('Content-Disposition')||'');
    var m=/filename\*=UTF-8''([^;]+)/i.exec(dispo),name='Falluebergabe_'+String(f.label||'Fall').replace(/[^A-Za-z0-9ÄÖÜäöüß _-]/g,'')+'.zip';
    if(m){try{name=decodeURIComponent(m[1]);}catch(_e){}}
    var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();
    setTimeout(function(){try{URL.revokeObjectURL(url);a.remove();}catch(_e){}},4000);
    var n=r.headers.get('X-Handover-Documents')||'';
    if(z)z.innerHTML='<p style="color:#2c7a46;margin:0"><b>Vollständiges Paket erstellt'+(n?(' · '+esc(n)+' Dokument(e)'):'')+'.</b></p>';
    T('Vollständiges Übergabepaket heruntergeladen.');
  }catch(e){
    if(z)z.innerHTML='<p style="color:#a63a3a;margin:0"><b>'+esc(String((e&&e.message)||e))+'</b></p>';
  }
};
__dok.ueZip=__dok.ueKomplett;
__dok.ueProtokoll=async function(){
  var f=ueFallDaten();if(!f.cid)return;
  if(!window.PDFLib){T('Der PDF-Baustein ist nicht geladen.');return;}
  T('Übergabeprotokoll wird erstellt …');
  try{
    var liste=(await api('/ordner-dateien?area=case&caseId='+encodeURIComponent(f.cid))).files||[];
    var gruppen={};
    liste.forEach(function(x){var top=(x.pfad||'').split('/')[0]||'(Hauptordner)';(gruppen[top]=gruppen[top]||{n:0,b:0});gruppen[top].n++;gruppen[top].b+=(x.size||0);});
    var PL=window.PDFLib;
    var doc=await PL.PDFDocument.create();
    var helv=await doc.embedFont(PL.StandardFonts.Helvetica);
    var helvB=await doc.embedFont(PL.StandardFonts.HelveticaBold);
    var pg=doc.addPage([595.28,841.89]);
    var y=770;
    pg.drawText('Übergabeprotokoll Dokumentenbestand',{x:60,y:y,size:19,font:helvB});y-=30;
    pg.drawText(eaText('Fallakte: '+f.label),{x:60,y:y,size:12,font:helv});y-=18;
    pg.drawText(eaText('Erstellt am '+new Date().toLocaleDateString('de-DE')+' · '+liste.length+' Dateien'),{x:60,y:y,size:10.5,font:helv});y-=30;
    pg.drawText('Ordner',{x:60,y:y,size:10.5,font:helvB});
    pg.drawText('Dateien',{x:400,y:y,size:10.5,font:helvB});
    pg.drawText('Größe',{x:480,y:y,size:10.5,font:helvB});y-=6;
    pg.drawLine({start:{x:60,y:y},end:{x:535,y:y},thickness:0.7,color:PL.rgb(0.35,0.42,0.48)});y-=16;
    Object.keys(gruppen).sort(function(a,b){return a.localeCompare(b,'de');}).forEach(function(g){
      if(y<180){pg=doc.addPage([595.28,841.89]);y=780;}
      var nm=eaText(g);if(nm.length>52)nm=nm.slice(0,50)+'…';
      pg.drawText(nm,{x:60,y:y,size:10,font:helv});
      pg.drawText(String(gruppen[g].n),{x:400,y:y,size:10,font:helv});
      pg.drawText(eaText(mbFmt(gruppen[g].b)),{x:480,y:y,size:10,font:helv});y-=15;
    });
    y-=4;pg.drawLine({start:{x:60,y:y},end:{x:535,y:y},thickness:0.7,color:PL.rgb(0.35,0.42,0.48)});y-=16;
    var gesamt=liste.reduce(function(s,x){return s+(x.size||0);},0);
    pg.drawText(eaText('Gesamt: '+liste.length+' Dateien · '+mbFmt(gesamt)),{x:60,y:y,size:10.5,font:helvB});y-=40;
    pg.drawText(eaText('Der vollständige Bestand wurde als ZIP-Sicherung und/oder E-Akte übergeben.'),{x:60,y:y,size:10,font:helv});y-=14;
    pg.drawText(eaText('Empfänger/Anlass: ________________________________________'),{x:60,y:y,size:10,font:helv});y-=60;
    pg.drawLine({start:{x:60,y:y},end:{x:260,y:y},thickness:0.8,color:PL.rgb(0,0,0)});
    pg.drawLine({start:{x:330,y:y},end:{x:535,y:y},thickness:0.8,color:PL.rgb(0,0,0)});y-=12;
    pg.drawText('Ort, Datum, übergeben durch',{x:60,y:y,size:9,font:helv});
    pg.drawText('Ort, Datum, übernommen durch',{x:330,y:y,size:9,font:helv});
    var out=await doc.save();
    var blob=new Blob([out],{type:'application/pdf'});
    var a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download='Uebergabeprotokoll_'+(f.label||'Fall').replace(/[^A-Za-z0-9ÄÖÜäöüß _-]/g,'').slice(0,40)+'_'+datumStamp()+'.pdf';
    document.body.appendChild(a);a.click();
    setTimeout(function(){try{URL.revokeObjectURL(a.href);a.remove();}catch(_e){}},4000);
    T('Übergabeprotokoll erstellt.');
  }catch(e){T('Protokoll: '+String((e&&e.message)||e).slice(0,300));}
};
/* Zuletzt-geoeffnet-Haken + Thumbnail-Nachladen an bestehende Ablaeufe haengen */
var __d11LeseAlt=__dok.leseOeffnen;
__dok.leseOeffnen=function(id){if(id)try{zuletztMerken(id);}catch(_e){}return __d11LeseAlt.apply(this,arguments);};
var __d11RenderAlt=render;
render=function(){var r=__d11RenderAlt.apply(this,arguments);try{thumbsNachladen();}catch(_e){}return r;};
/* ===== D10: Sammelaktionen, Tags, Auto-OCR, E-Akte, Duplikate, Speicher, Aktivitaet ===== */
var DOK_TAGS_STD=[{id:'t1',name:'zu bearbeiten',farbe:'#e5484d'},{id:'t2',name:'in Arbeit',farbe:'#e2a336'},{id:'t3',name:'erledigt',farbe:'#2c8a4b'},{id:'t4',name:'an Gericht gesendet',farbe:'#3b6fd4'},{id:'t5',name:'abgelegt',farbe:'#8a63c9'},{id:'t6',name:'wichtig',farbe:'#c9356e'}];
function tagDefs(){return (D.cfgLite&&Array.isArray(D.cfgLite.tags)&&D.cfgLite.tags.length)?D.cfgLite.tags:DOK_TAGS_STD;}
function tagPunkteHTML(d){
  var csv=String((d&&d.tags)||'');if(!csv)return '';
  var defs=tagDefs();
  return csv.split(',').filter(Boolean).map(function(tid){
    var def=defs.find(function(x){return x.id===tid;});if(!def)return '';
    return '<span class="dok-tagp" style="background:'+esc(def.farbe)+'" title="'+esc(def.name)+' - Klick filtert" onclick="event.stopPropagation();__dok.tagFilterSet(\''+jsn(tid)+'\')"></span>';
  }).join('');
}
async function ladeCfgLite(){try{D.cfgLite=await api('/config');}catch(_e){D.cfgLite=D.cfgLite||{};}}
__dok.tagFilterSet=function(tid){D.tagFilter=(D.tagFilter===tid)?'':tid;render();wahlLeisteSync();};
__dok.tagDialog=async function(id){
  if(!D.cfgLite)await ladeCfgLite();
  var meta=dateiVon(id)||{};
  var an=String(meta.tags||'').split(',').filter(Boolean);
  d8Dlg('<h3>Markierung · '+esc(meta.name||'')+'</h3>'
    +'<div class="dok-karte">'+tagDefs().map(function(x){
      return '<label style="display:block;font-size:13px;margin:3px 0"><input type="checkbox" class="dokTagWahl" value="'+esc(x.id)+'"'+(an.indexOf(x.id)>=0?' checked':'')+'> <span class="dok-tagp" style="background:'+esc(x.farbe)+'"></span> '+esc(x.name)+'</label>';
    }).join('')+'</div>'
    +'<div class="dok-dlg-fuss"><button class="dok-btn pri" onclick="__dok.tagSpeichern(\''+jsn(id)+'\')">Speichern</button><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
};
__dok.tagSpeichern=async function(id){
  var tags=[].map.call(document.querySelectorAll('.dokTagWahl:checked'),function(x){return x.value;});
  __dok.d8Zu();
  try{await api('/files/'+encodeURIComponent(id)+'/tags',{method:'PATCH',body:{tags:tags}});await ladeListe();render();wahlLeisteSync();}catch(e){T(e.message);}
};
/* Sammelleiste: erscheint bei Mehrfachauswahl oder aktivem Markierungs-Filter. */
function wahlLeisteSync(){
  var alt=document.getElementById('dokWahlLeiste');if(alt)alt.remove();
  if(!dokIstOffen())return;
  var ids=Object.keys(D.auswahl||{});
  var filterDef=D.tagFilter?tagDefs().find(function(x){return x.id===D.tagFilter;}):null;
  if(ids.length<2&&!filterDef)return;
  var h='<div id="dokWahlLeiste" style="position:fixed;left:50%;transform:translateX(-50%);bottom:26px;z-index:1300;background:#fff;border:1px solid #bdd0df;border-radius:12px;box-shadow:0 8px 28px rgba(20,40,60,.18);padding:7px 10px;display:flex;gap:6px;align-items:center;font-size:12.5px">';
  if(filterDef)h+='<span class="dok-chip"><span class="dok-tagp" style="background:'+esc(filterDef.farbe)+'"></span> Filter: '+esc(filterDef.name)+'</span><button class="dok-btn" onclick="__dok.tagFilterSet(\''+jsn(D.tagFilter)+'\')">Filter aus</button>';
  if(ids.length>=2){
    /* Diese Leiste hängt an document.body und war die EINZIGE Bedienstelle des Explorers
       ohne Rechteprüfung: Auch im Echtbetrieb bot sie Nur-Lese-Nutzern „Verschieben" und
       „Löschen" an (adversariale Prüfrunde 30.08.2026). „Als ZIP" ist ein Leseweg und bleibt. */
    var wlSchreib=darfSchreiben();
    var wlAus=wlSchreib?'':' disabled title="Im Vorführbetrieb bzw. ohne Schreibrecht nicht möglich"';
    h+='<b>'+ids.length+' ausgewählt</b>'
      +'<button class="dok-btn"'+wlAus+' onclick="__dok.multiVerschieben()">Verschieben …</button>'
      +'<button class="dok-btn" onclick="__dok.multiZip()">Als ZIP</button>'
      +'<button class="dok-btn" style="color:#a63a3a;border-color:#eebcbc"'+wlAus+' onclick="__dok.multiLoeschen()">Löschen</button>'
      +'<button class="dok-btn" onclick="__dok.wahlLeer()">✕</button>';
  }
  h+='</div>';
  document.body.insertAdjacentHTML('beforeend',h);
}
__dok.wahlLeer=function(){D.auswahl={};render();wahlLeisteSync();};
function wahlEchte(){
  return Object.keys(D.auswahl||{}).filter(function(id){var d=dateiVon(id);return d&&!d.spiegel&&!d.mount;});
}
__dok.multiVerschieben=function(){
  var ids=wahlEchte();
  if(!ids.length){T('Nur Dateien des Dokumentenspeichers lassen sich verschieben.');return;}
  var h='<h3>'+ids.length+' Dateien verschieben nach …</h3><div class="dok-karte" style="max-height:300px;overflow:auto">'
    +'<button class="dok-btn" style="display:block;width:100%;text-align:left;margin:2px 0" onclick="__dok.multiZielAus(\'\')">(Hauptordner)</button>';
  (function zweig(pid,tiefe){
    kinderVon(pid).forEach(function(f){
      h+='<button class="dok-btn" style="display:block;width:100%;text-align:left;margin:2px 0;padding-left:'+(10+tiefe*16)+'px" onclick="__dok.multiZielAus(\''+jsn(f.id)+'\')">'+esc(f.name)+'</button>';
      zweig(f.id,tiefe+1);
    });
  })('',0);
  h+='</div><div class="dok-dlg-fuss"><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>';
  d8Dlg(h);
};
__dok.multiZielAus=async function(fid){
  var ids=wahlEchte();
  __dok.d8Zu();
  await verschiebeSicher(ids,fid);
};
__dok.multiLoeschen=async function(){
  var ids=wahlEchte();
  if(!ids.length){T('Nur Dateien des Dokumentenspeichers lassen sich löschen.');return;}
  if(!confirm(ids.length+' Dateien in den Papierkorb verschieben? (30 Tage wiederherstellbar)'))return;
  var ok=0;
  for(var i=0;i<ids.length;i++){try{await api('/files/'+encodeURIComponent(ids[i]),{method:'DELETE'});ok++;}catch(_e){}}
  T(ok+' Dateien in den Papierkorb verschoben.');
  D.auswahl={};
  await ladeListe();render();wahlLeisteSync();
};
async function zipHerunterladen(url,opts,dateiname){
  var res=await fetch(url,Object.assign({credentials:'same-origin'},opts||{}));
  if(!res.ok){var j=null;try{j=await res.json();}catch(_e){}throw new Error((j&&j.error)||('HTTP '+res.status));}
  var blob=await res.blob();
  var a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=dateiname;
  document.body.appendChild(a);a.click();
  setTimeout(function(){try{URL.revokeObjectURL(a.href);a.remove();}catch(_e){}},4000);
}
__dok.multiZip=async function(){
  var ids=wahlEchte();
  if(!ids.length){T('Nur Dateien des Dokumentenspeichers lassen sich als ZIP laden.');return;}
  T('ZIP wird erstellt …');
  try{await zipHerunterladen('/api/documents/files/zip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:ids})},'Dokumente-Auswahl_'+datumStamp()+'.zip');}
  catch(e){T(e.message);}
};
function datumStamp(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
__dok.ordnerZip=async function(folderId){
  T('ZIP wird erstellt …');
  var nm=folderId?ordnerName(folderId):(D.bereich==='office'?'Büroorganisation':(D.caseLabel||'Fallakte'));
  nm=String(nm||'Ordner').replace(/[\/\\]/g,'-').trim()||'Ordner';
  try{await zipHerunterladen('/api/documents/ordner-zip?'+scopeQuery()+(folderId?'&folderId='+encodeURIComponent(folderId):''),null,'Dokumente_'+nm+'_'+datumStamp()+'.zip');}
  catch(e){T(e.message);}
};
/* E-Akte (D10): alle PDFs/Bilder eines Teilbaums als EINE Sammelmappe - Deckblatt,
   Inhaltsverzeichnis, fortlaufende Seitenstempel. Text-Ebenen der Quell-PDFs bleiben
   erhalten (durchsuchbar); reine Scans bleiben Bilder (ehrlich: kein OCR-Einbrennen). */
function eaText(s){
  return String(s||'').replace(/[\u201E\u201C\u201D]/g,'"').replace(/[\u2018\u2019\u201A]/g,"'").replace(/[\u2013\u2014]/g,'-').replace(/\u2026/g,'...').replace(/[^\x20-\x7E\xC4\xD6\xDC\xE4\xF6\xFC\xDF\xA7\xB0\u20AC]/g,'?');
}
__dok.eAkte=async function(folderId){
  if(!window.PDFLib){T('Der PDF-Baustein ist nicht geladen.');return;}
  var liste;
  try{liste=(await api('/ordner-dateien?'+scopeQuery()+(folderId?'&folderId='+encodeURIComponent(folderId):''))).files||[];}catch(e){T(e.message);return;}
  var geeignet=liste.filter(function(f){var typ=typVon(f.name,f.mimeType);return typ==='pdf'||typ==='img';});
  if(!geeignet.length){T('In diesem Ordner liegen keine PDFs oder Bilder.');return;}
  if(geeignet.length>150){T('Mehr als 150 Dokumente - bitte die E-Akte je Unterordner erstellen.');return;}
  var gesamt=geeignet.reduce(function(s,f){return s+(f.size||0);},0);
  if(gesamt>300*1048576){T('Über 300 MB - bitte die E-Akte je Unterordner erstellen.');return;}
  T('E-Akte wird erstellt: '+geeignet.length+' Dokumente werden geladen …');
  try{
    var PL=window.PDFLib;
    var quellen=[];var uebersprungen=liste.length-geeignet.length;
    for(var i=0;i<geeignet.length;i++){
      var f=geeignet[i];
      if(i>0&&i%10===0)T('E-Akte: '+i+' von '+geeignet.length+' geladen …');
      try{
        var res=await fetch('/api/documents/files/'+encodeURIComponent(f.id)+'?download=1',{credentials:'same-origin'});
        if(!res.ok)throw new Error('HTTP '+res.status);
        var bytes=new Uint8Array(await res.arrayBuffer());
        if(typVon(f.name,f.mimeType)==='pdf'){
          var q=await PL.PDFDocument.load(bytes,{ignoreEncryption:true});
          quellen.push({f:f,pdf:q,seiten:q.getPageCount()});
        }else{
          quellen.push({f:f,bild:bytes,png:/png$/i.test(f.mimeType||f.name),seiten:1});
        }
      }catch(_e){uebersprungen++;}
    }
    if(!quellen.length){T('Keines der Dokumente war lesbar.');return;}
    var doc=await PL.PDFDocument.create();
    var helv=await doc.embedFont(PL.StandardFonts.Helvetica);
    var helvB=await doc.embedFont(PL.StandardFonts.HelveticaBold);
    var A4=[595.28,841.89];
    var proSeite=30;
    var ivSeiten=Math.ceil(quellen.length/proSeite);
    var offset=1+ivSeiten;
    var lauf=offset+1;
    quellen.forEach(function(q){q.ab=lauf;lauf+=q.seiten;});
    var titel=(D.bereich==='office')?'Büroorganisation':('Fallakte '+(D.caseLabel||''));
    var ordTitel=folderId?ordnerName(folderId):'(gesamter Bereich)';
    var deck=doc.addPage(A4);
    deck.drawText('E-Akte',{x:60,y:720,size:34,font:helvB});
    deck.drawText(eaText(titel),{x:60,y:680,size:16,font:helv});
    deck.drawText(eaText('Ordner: '+ordTitel),{x:60,y:656,size:12,font:helv});
    deck.drawText(eaText('Erstellt am '+new Date().toLocaleDateString('de-DE')+' · '+quellen.length+' Dokumente · '+(lauf-1)+' Seiten'+(uebersprungen?(' · '+uebersprungen+' nicht einbettbare Dateien übersprungen'):'')),{x:60,y:632,size:10,font:helv,color:PL.rgb(0.35,0.42,0.48)});
    for(var s=0;s<ivSeiten;s++){
      var iv=doc.addPage(A4);
      iv.drawText('Inhaltsverzeichnis'+(ivSeiten>1?(' ('+(s+1)+'/'+ivSeiten+')'):''),{x:60,y:780,size:15,font:helvB});
      quellen.slice(s*proSeite,(s+1)*proSeite).forEach(function(q,idx){
        var y=750-idx*23;
        var nm=eaText((q.f.pfad?q.f.pfad+'/':'')+q.f.name);
        if(nm.length>78)nm=nm.slice(0,76)+'…';
        iv.drawText(eaText(nm),{x:60,y:y,size:9.5,font:helv});
        iv.drawText('S. '+q.ab,{x:500,y:y,size:9.5,font:helv});
      });
    }
    for(var qi=0;qi<quellen.length;qi++){
      var q=quellen[qi];
      if(q.pdf){
        var kopiert=await doc.copyPages(q.pdf,q.pdf.getPageIndices());
        kopiert.forEach(function(p){doc.addPage(p);});
      }else{
        var bild=q.png?await doc.embedPng(q.bild):await doc.embedJpg(q.bild);
        var seite=doc.addPage(A4);
        var maxB=A4[0]-80,maxH=A4[1]-110;
        var sk=Math.min(maxB/bild.width,maxH/bild.height,1);
        seite.drawImage(bild,{x:(A4[0]-bild.width*sk)/2,y:(A4[1]-bild.height*sk)/2,width:bild.width*sk,height:bild.height*sk});
      }
    }
    var seitenAlle=doc.getPages();
    for(var p=0;p<seitenAlle.length;p++){
      var sz=seitenAlle[p].getSize();
      seitenAlle[p].drawText('S. '+(p+1)+' / '+seitenAlle.length,{x:sz.width-86,y:14,size:7.5,font:helv,color:PL.rgb(0.35,0.42,0.48)});
    }
    var out=await doc.save();
    var blob=new Blob([out],{type:'application/pdf'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='E-Akte_'+((D.bereich==='office')?'Buero':(D.caseLabel||'Fall').replace(/[^A-Za-z0-9ÄÖÜäöüß _-]/g,'').slice(0,40))+'_'+datumStamp()+'.pdf';
    document.body.appendChild(a);a.click();
    setTimeout(function(){try{URL.revokeObjectURL(a.href);a.remove();}catch(_e){}},4000);
    T('E-Akte fertig: '+seitenAlle.length+' Seiten'+(uebersprungen?(', '+uebersprungen+' Dateien nicht einbettbar (liegen weiter im Ordner)'):'')+'.');
  }catch(e){T('E-Akte: '+String((e&&e.message)||e).slice(0,300));}
};
/* Auto-OCR (D10): gedrosselter Hintergrund-Lauf, solange das Modul geoeffnet ist. */
var autoOcrTimer=null;var autoOcrAktiv=false;
function autoOcrStart(){
  ladeCfgLite().then(function(){autoOcrTick();});
  if(!autoOcrTimer)autoOcrTimer=setInterval(autoOcrTick,10*60*1000);
}
async function autoOcrTick(){
  if(!dokIstOffen()||autoOcrAktiv)return;
  if(!D.cfgLite||!D.cfgLite.autoOcr)return;
  autoOcrAktiv=true;
  try{
    var r=await api('/ocr-ausstehend');
    var offen=(r.files||[]).slice(0,3);
    for(var i=0;i<offen.length;i++){
      if(!dokIstOffen())break;
      try{await __dok.textErneut(offen[i].id);}catch(_e){}
    }
  }catch(_e){}
  finally{autoOcrAktiv=false;}
}
__dok.autoOcrToggle=async function(an){
  try{await api('/config',{method:'PUT',body:{autoOcr:!!an}});D.cfgLite=D.cfgLite||{};D.cfgLite.autoOcr=!!an;T(an?'Automatische Texterkennung ist an.':'Automatische Texterkennung ist aus.');if(an)autoOcrTick();}
  catch(e){T(e.message);}
};
/* Speicherplatz, Duplikate, Aktivitaeten (Einstellungs-Karten) */
function mbFmt(b){return (b/1048576).toFixed(1).replace('.',',')+' MB';}
__dok.speicherLaden=async function(){
  var ziel=el('dokSpeicher');if(!ziel)return;
  try{
    var r=await api('/speicher');
    var max=1;(r.bereiche||[]).forEach(function(b){if(b.bytes>max)max=b.bytes;});
    var h=(r.bereiche||[]).sort(function(a,b){return b.bytes-a.bytes;}).map(function(b){
      return '<div style="display:flex;align-items:center;gap:8px;margin:3px 0;font-size:12.5px">'
        +'<span style="flex:0 0 210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+esc(b.label)+'">'+(b.archiviert?'Archiv · ':'')+esc(b.label)+'</span>'
        +'<span style="flex:1 1 auto;height:10px;background:#eef3f8;border-radius:5px;overflow:hidden"><span style="display:block;height:100%;width:'+Math.max(2,Math.round(b.bytes/max*100))+'%;background:'+(b.area==='office'?'#8a63c9':'#2f6e9f')+'"></span></span>'
        +'<span style="flex:0 0 150px;text-align:right;color:#5a6b7a">'+b.anzahl+' · '+mbFmt(b.bytes)+'</span>'
        +'<button class="dok-btn" title="Diesen Bereich als ZIP herunterladen" onclick="__dok.bereichZip(\''+jsn(b.area)+'\',\''+jsn(b.caseId)+'\',\''+jsn(b.label)+'\')">ZIP</button>'
        +'</div>';
    }).join('');
    var knapp=false;
    if(r.platte&&r.platte.gesamt){
      var frei=r.platte.frei;knapp=frei<5*1073741824||frei/r.platte.gesamt<0.08;
      h+='<div style="font-size:12px;margin-top:6px;'+(knapp?'color:#a63a3a;font-weight:600':'color:#5a6b7a')+'">'+(knapp?'ACHTUNG - wenig Platz: ':'Server-Platte: ')+'frei '+gbFmt(frei)+' von '+gbFmt(r.platte.gesamt)+(knapp?' - bitte aufräumen oder Speicherort erweitern!':'')+'</div>';
    }
    try{var navWp=ziel.closest('.dok-cfg-scroll');navWp=navWp&&navWp.querySelector('.dok-cfg-nav .warnpunkt');if(navWp)navWp.classList.toggle('an',knapp);}catch(_wp){}
    h+='<div style="font-size:12px;color:#5a6b7a;margin-top:4px">Papierkorb: '+r.papierkorb.anzahl+' Dateien · '+mbFmt(r.papierkorb.bytes)+'</div>';
    ziel.innerHTML=h||'<p style="color:#5a6b7a;font-size:12.5px">Noch keine Dateien.</p>';
  }catch(e){ziel.innerHTML='<p style="color:#8a5a2b;font-size:12.5px">'+(e.status===404?'Erscheint nach dem nächsten Server-Neustart.':esc(e.message))+'</p>';}
  var tk=el('dokTagKatalog');
  if(tk){
    await ladeCfgLite();
    var darfT=darfSpeicherort();
    tk.innerHTML=tagDefs().map(function(x,i){
      return '<div style="display:flex;gap:6px;align-items:center;margin:3px 0">'
        +'<input type="color" class="dokTagFarbe" value="'+esc(x.farbe)+'"'+(darfT?'':' disabled')+' style="width:34px;height:24px;padding:0;border:1px solid #cdd9e3;border-radius:6px">'
        +'<input class="dokTagName" value="'+esc(x.name)+'"'+(darfT?'':' disabled')+' data-id="'+esc(x.id)+'" style="flex:1 1 auto">'
        +'</div>';
    }).join('')+(darfT?'<button class="dok-btn pri" style="margin-top:4px" onclick="__dok.tagKatalogSpeichern()">Speichern</button>':'');
  }
};
__dok.tagKatalogSpeichern=async function(){
  var namen=document.querySelectorAll('.dokTagName');
  var farben=document.querySelectorAll('.dokTagFarbe');
  var tags=[];
  for(var i=0;i<namen.length;i++){
    var nm=String(namen[i].value||'').trim();
    if(nm)tags.push({id:namen[i].getAttribute('data-id')||('t'+(i+1)),name:nm,farbe:farben[i]?farben[i].value:'#8aa2b8'});
  }
  try{await api('/config',{method:'PUT',body:{tags:tags}});D.cfgLite=D.cfgLite||{};D.cfgLite.tags=tags;T('Markierungen gespeichert.');render();}
  catch(e){T(e.message);}
};
__dok.bereichZip=async function(area,caseId,label){
  T('ZIP wird erstellt …');
  var nm=String(label||(area==='office'?'Büroorganisation':'Fallakte')).replace(/[\/\\]/g,'-').trim()||'Bereich';
  try{await zipHerunterladen('/api/documents/ordner-zip?area='+encodeURIComponent(area)+(caseId?'&caseId='+encodeURIComponent(caseId):''),null,'Dokumente_'+nm+'_'+datumStamp()+'.zip');}
  catch(e){T(e.message);}
};
__dok.dubSuchen=async function(){
  var ziel=el('dokDub');if(!ziel)return;
  ziel.innerHTML='<div class="dok-lade">Fingerabdrücke werden berechnet …</div>';
  try{
    for(var i=0;i<20;i++){var s=await api('/duplikate-scan',{method:'POST',body:{}});if(!s.offen)break;}
    var r=await api('/duplikate');
    if(!(r.gruppen||[]).length){ziel.innerHTML='<p style="color:#2c6b3a;font-size:12.5px">Keine Duplikate gefunden.</p>';return;}
    ziel.innerHTML=r.gruppen.map(function(g){
      return '<div style="border:1px solid #e3e9ef;border-radius:8px;padding:6px 8px;margin:4px 0">'
        +g.files.map(function(f,idx){
          return '<div style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:2px 0">'
            +'<b style="flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(f.name)+'</b>'
            +'<span style="color:#5a6b7a">'+esc(f.ort)+' · '+mbFmt(f.size)+'</span>'
            +(idx>0?'<button class="dok-btn" style="color:#a63a3a;border-color:#eebcbc" onclick="__dok.dubKorb(\''+jsn(f.id)+'\')">In den Papierkorb</button>':'<span class="dok-chip">Original behalten</span>')
            +'</div>';
        }).join('')+'</div>';
    }).join('')+'<button class="dok-btn" style="margin-top:4px" onclick="__dok.dubSuchen()">Neu suchen</button>';
  }catch(e){ziel.innerHTML='<p style="color:#8a5a2b;font-size:12.5px">'+(e.status===404?'Erscheint nach dem nächsten Server-Neustart.':esc(e.message))+'</p>';}
};
__dok.dubKorb=async function(id){
  try{await api('/files/'+encodeURIComponent(id),{method:'DELETE'});T('In den Papierkorb verschoben.');__dok.dubSuchen();}catch(e){T(e.message);}
};
__dok.aktLaden=async function(){
  var ziel=el('dokAkt');if(!ziel)return;
  try{
    var r=await api('/aktivitaet?limit=50');
    if(!(r.eintraege||[]).length){ziel.innerHTML='<p style="color:#5a6b7a;font-size:12.5px">Noch keine Einträge.</p>';return;}
    ziel.innerHTML='<div style="max-height:240px;overflow:auto">'+r.eintraege.map(function(e2){
      var ts=window.__formatOfficeTime(e2.ts);
      return '<div style="font-size:12px;margin:2px 0;display:flex;gap:6px"><span style="color:#5a6b7a;flex:0 0 108px">'+esc(ts)+'</span><b style="flex:0 0 90px;overflow:hidden;text-overflow:ellipsis">'+esc(e2.username||'')+'</b><span style="flex:1 1 auto">'+esc(e2.aktion)+(e2.ziel?': '+esc(e2.ziel):'')+(e2.ort?' <span style="color:#8aa2b8">('+esc(e2.ort)+')</span>':'')+'</span></div>';
    }).join('')+'</div>';
  }catch(e){ziel.innerHTML='<p style="color:#8a5a2b;font-size:12.5px">'+(e.status===404?'Erscheint nach dem nächsten Server-Neustart.':esc(e.message))+'</p>';}
};
/* Mail-Anhaenge -> Dokumente (D10, Gegenrichtung): vom Mail-Baustein aufgerufen. */
window.__dokAblageDialog=async function(anhaenge){
  if(!Array.isArray(anhaenge)||!anhaenge.length){T('Keine Anhänge übergeben.');return;}
  if(!D.faelle||!D.faelle.length){try{var res=await fetch('/api/cases',{credentials:'same-origin'});var j=await res.json();D.faelle=(j.cases||[]).map(function(c){return {id:c.id,label:c.label||c.id,archived:!!c.archived};});}catch(_e){D.faelle=D.faelle||[];}}
  window.__dokAblageAnhaenge=anhaenge;
  var fallOpts='<option value="">Büroorganisation</option>'+D.faelle.filter(function(c){return !c.archived&&fallSichtbar(c);}).map(function(c){return '<option value="'+esc(c.id)+'">'+esc(c.label)+'</option>';}).join('');
  d8Dlg('<h3>'+anhaenge.length+' Anhänge in Dokumente ablegen</h3>'
    +'<div class="dok-karte"><b>Ziel</b><br>'
    +'<select id="dokAbFall" onchange="__dok.ablageOrdnerLaden()" style="margin:4px 0;max-width:100%">'+fallOpts+'</select><br>'
    +'<select id="dokAbOrdner" style="max-width:100%"><option value="">(Hauptordner)</option></select></div>'
    +'<div class="dok-karte" style="max-height:160px;overflow:auto">'+anhaenge.map(function(a){return '<div style="font-size:12.5px">'+esc(a.filename||a.name||'Anhang')+'</div>';}).join('')+'</div>'
    +'<div class="dok-dlg-fuss"><button class="dok-btn pri" onclick="__dok.ablageAusfuehren()">Ablegen</button><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
  __dok.ablageOrdnerLaden();
};
__dok.ablageOrdnerLaden=async function(){
  var fall=(el('dokAbFall')||{}).value||'';
  var sel=el('dokAbOrdner');if(!sel)return;
  sel.innerHTML='<option value="">(Hauptordner)</option>';
  try{
    var q=fall?('area=case&caseId='+encodeURIComponent(fall)):'area=office';
    var r=await api('/tree?'+q);
    var alle=r.folders||[];
    (function zweig(pid,tiefe){
      alle.filter(function(f){return String(f.parentId||'')===String(pid||'');}).sort(function(a,b){return String(a.name).localeCompare(String(b.name),'de');}).forEach(function(f){
        sel.insertAdjacentHTML('beforeend','<option value="'+esc(f.id)+'">'+'\u00A0'.repeat(tiefe*3)+esc(f.name)+'</option>');
        zweig(f.id,tiefe+1);
      });
    })('',0);
  }catch(_e){}
};
__dok.ablageAusfuehren=async function(){
  var anhaenge=window.__dokAblageAnhaenge||[];
  var fall=(el('dokAbFall')||{}).value||'';
  var ordner=(el('dokAbOrdner')||{}).value||'';
  __dok.d8Zu();
  var ok=0,fehl=0;
  for(var i=0;i<anhaenge.length;i++){
    var a=anhaenge[i];
    try{
      await api('/files',{method:'POST',body:{area:fall?'case':'office',caseId:fall,folderId:ordner,fileName:a.filename||a.name||'Anhang',mimeType:a.mimeType||'application/octet-stream',dataBase64:a.dataBase64}});
      ok++;
    }catch(_e){fehl++;}
  }
  T(ok+' Anhänge in Dokumente abgelegt'+(fehl?(', '+fehl+' fehlgeschlagen'):'')+'.');
};
/* OneDrive/Google Drive verbinden (D9): eigener OAuth-Flow des Dokumente-Moduls. */
__dok.mntOauth=async function(kind){
  var f=kind==='onedrive'?{l:'dokOdLabel',c:'dokOdCid',s:'dokOdSec'}:{l:'dokGdLabel',c:'dokGdCid',s:'dokGdSec'};
  var body={label:(el(f.l)||{}).value,clientId:(el(f.c)||{}).value,clientSecret:(el(f.s)||{}).value};
  try{
    var r=await api('/oauth/'+kind+'/vorbereiten',{method:'POST',body:body});
    var w=window.open(r.url,'','width=560,height=760');
    if(!w){T('Das Anmeldefenster wurde blockiert - bitte Pop-ups für diese Seite erlauben.');return;}
    T('Anmeldefenster geöffnet - nach der Anmeldung erscheint die Verbindung in der Liste.');
    var handler=function(){
      window.removeEventListener('focus',handler);
      setTimeout(function(){ cfgNeuZeichnen(); },400);
    };
    window.addEventListener('focus',handler);
  }catch(e){T(e.status===404?'Diese Funktion erscheint nach dem nächsten Server-Neustart.':e.message);}
};
/* Ordnergenerator-Uebernahme (D9): Standard- bzw. fallbezogene Struktur per /folders/bulk. */
__dok.ogUebernehmen=function(){
  if(D.mntId||D.imKorb){T('Bitte im Dokumentenspeicher (Fallakte oder Büroorganisation) nutzen.');return;}
  if(typeof window.__ogBaselineFrom!=='function'||typeof window.__ogAllPathsOf!=='function'){T('Der Ordnergenerator ist nicht geladen.');return;}
  var caseLike=null;
  try{ if(D.bereich==='case'&&window.state&&typeof window.caseIdentityOf==='function'&&String(window.caseIdentityOf(window.state))===String(D.caseId))caseLike=window.state; }catch(_e){}
  var pfade=[];
  try{ pfade=window.__ogAllPathsOf(window.__ogBaselineFrom(caseLike||{}))||[]; }catch(e){T('Ordnergenerator: '+String((e&&e.message)||e));return;}
  if(!pfade.length){T('Der Ordnergenerator lieferte keine Struktur.');return;}
  d8Dlg('<h3>Ordnerstruktur übernehmen</h3>'
    +'<p class="unter">'+(caseLike?'Struktur des Ordnergenerators inklusive der datengetriebenen Ordner dieses Falls.':'Standard-Struktur des Ordnergenerators (ohne Fallbezug).')+' Vorhandene Ordner bleiben unberührt - es wird nur ergänzt.</p>'
    +'<div class="dok-karte" style="max-height:300px;overflow:auto">'+pfade.map(function(pp){return '<label style="display:block;font-size:12.5px;margin:1px 0"><input type="checkbox" class="dokOgP" value="'+esc(pp)+'" checked> '+esc(pp)+'</label>';}).join('')+'</div>'
    +'<div class="dok-dlg-fuss"><button class="dok-btn pri" onclick="__dok.ogAnlegen()">Ausgewählte anlegen</button><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button></div>');
};
__dok.ogAnlegen=async function(){
  var pfade=[].map.call(document.querySelectorAll('.dokOgP:checked'),function(x){return x.value;});
  __dok.d8Zu();
  if(!pfade.length)return;
  try{
    var r=await api('/folders/bulk',{method:'POST',body:{area:D.bereich,caseId:D.caseId,paths:pfade}});
    T(r.created+' Ordner angelegt'+(r.created<pfade.length?', '+(pfade.length-r.created)+' gab es schon':'')+'.');
    await ladeBaum();await ladeListe();render();
  }catch(e){T(e.message);}
};
/* ---- Automatische Sicherung (Zeitplaene) im Einstellungs-Dialog ---- */
var BK_TAGE=['Mo','Di','Mi','Do','Fr','Sa','So'];
function bkZeitplanText(j){
  if(j.interval==='woechentlich'){var tt=String(j.weekdays||'').split(',').filter(Boolean).map(function(x){return BK_TAGE[Number(x)-1]||x;}).join(', ');return 'wöchentlich ('+tt+') um '+j.timeHhmm;}
  if(j.interval==='monatlich')return 'monatlich am '+(String(j.weekdays||'1').split(',')[0]||'1')+'. um '+j.timeHhmm;
  return 'täglich um '+j.timeHhmm;
}
function bkQuelleText(q){
  q=q||{};
  if(q.bereich==='office')return 'Büroorganisation';
  if(q.bereich==='case'){var f=(D.faelle||[]).find(function(x){return String(x.id)===String(q.caseId);});return 'Fallakte '+(f?f.label:String(q.caseId||''));}
  return 'Gesamter Dokumentenspeicher';
}
function bkZielText(z){
  z=z||{};
  if(z.art==='gesamt')return 'Gesamtsicherung nach '+(z.ordner||'?');
  if(z.art==='mount'){var m=(D.bkMounts||[]).find(function(x){return String(x.id)===String(z.mountId);});return 'Verbindung „'+(m?m.label:String(z.mountId||''))+'"'+(z.unterordner?' / '+z.unterordner:'');}
  return 'Dokumenten-ZIP nach '+(z.ordner||'?');
}
/* ===== D30: Zwei-Wege-Fallordner-Paarung ===== */
__dok.paarLaden=async function(){
  var ziel=el('dokPaarListe');if(!ziel)return;
  try{
    var r=await api('/pair-jobs');
    var mounts=[];
    try{var mr=await api('/mounts');mounts=Array.isArray(mr)?mr:((mr&&mr.mounts)||[]);}catch(_e){}
    D.paarMounts=mounts;D.paarVerwalten=!!r.verwalten;
    var mLabel=function(id){var m=mounts.find(function(x){return x.id===id;});return m?m.label:'(Verbindung fehlt)';};
    var h='';
    if(!r.jobs.length)h+='<p style="color:#5a6b7a;font-size:12.5px;margin:4px 0">Noch keine Paarung angelegt.</p>';
    r.jobs.forEach(function(j){
      h+='<div class="dok-mntrow"><b'+(j.enabled?'':' style="color:#98a5b0" title="pausiert"')+'>'+esc(j.label)+'</b>'
        +'<span class="dok-chip" title="Anbieter-Ordner">'+esc(mLabel(j.mountId))+(j.quellPfad?(' / '+esc(j.quellPfad)):'')+'</span>'
        +'<span class="dok-chip">⇄ '+(j.ziel&&j.ziel.area==='case'?'Fallakte':'Büroorganisation')+'</span>'
        +'<span class="dok-chip" title="Ergebnis des letzten Abgleichs">'+(j.lastRunAt?esc(j.lastResult||'gelaufen'):'noch nie gelaufen')+'</span>'
        +(D.paarVerwalten?('<button class="dok-btn" onclick="__dok.paarLauf(\''+jsn(j.id)+'\')">Jetzt abgleichen</button>'
          +'<button class="dok-btn" onclick="__dok.paarPause(\''+jsn(j.id)+'\','+(j.enabled?'false':'true')+')">'+(j.enabled?'Pausieren':'Fortsetzen')+'</button>'
          +'<button class="dok-btn" style="color:#a63a3a;border-color:#eebcbc" onclick="__dok.paarDel(\''+jsn(j.id)+'\')">Entfernen</button>'):'')
        +'</div>';
    });
    ziel.innerHTML=h;
    var sel=el('dokPaarMount');
    if(sel)sel.innerHTML='<option value="">Verbindung wählen …</option>'+mounts.map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.label)+'</option>';}).join('');
    __dok.paarZielLaden();
  }catch(e){
    ziel.innerHTML='<p style="color:#8a5a2b;font-size:12.5px">'+(e&&e.status===404?'Die Fallordner-Paarung erscheint nach dem nächsten Server-Neustart.':esc((e&&e.message)||String(e)))+'</p>';
  }
};
__dok.paarZielLaden=async function(){
  var sel=el('dokPaarZiel'),ber=el('dokPaarBereich');
  if(!sel||!ber)return;
  sel.innerHTML='<option value="">(Hauptordner)</option>';
  if(!(window.__dokExportAblage&&window.__dokExportAblage.ordnerListe))return;
  try{
    var area=ber.value==='case'?'case':'office';
    var liste=await window.__dokExportAblage.ordnerListe(area,area==='case'?D.caseId:'');
    sel.innerHTML=liste.map(function(o){return '<option value="'+esc(o.id)+'">'+esc(o.pfad)+'</option>';}).join('');
  }catch(_e){/* Hauptordner bleibt waehlbar */}
};
__dok.paarNeu=async function(){
  var mountId=(el('dokPaarMount')||{}).value||'';
  if(!mountId){T('Bitte zuerst eine Verbindung wählen.');return;}
  var area=((el('dokPaarBereich')||{}).value)==='case'?'case':'office';
  try{
    await api('/pair-jobs',{method:'POST',body:{
      label:(el('dokPaarLabel')||{}).value||'',
      mountId:mountId,
      quellPfad:(el('dokPaarPfad')||{}).value||'',
      ziel:{area:area,caseId:area==='case'?D.caseId:'',folderId:(el('dokPaarZiel')||{}).value||''}
    }});
    T('Paarung angelegt - der erste Abgleich startet innerhalb einer Minute.');
    if(el('dokPaarLabel'))el('dokPaarLabel').value='';
    __dok.paarLaden();
  }catch(e){T(e&&e.status===404?'Die Fallordner-Paarung erscheint nach dem nächsten Server-Neustart.':((e&&e.message)||String(e)));}
};
__dok.paarLauf=async function(id){
  try{await api('/pair-jobs/'+encodeURIComponent(id)+'/run',{method:'POST',body:{}});T('Abgleich gestartet …');setTimeout(function(){__dok.paarLaden();},2500);}
  catch(e){T((e&&e.message)||String(e));}
};
__dok.paarPause=async function(id,an){
  try{await api('/pair-jobs/'+encodeURIComponent(id),{method:'PATCH',body:{enabled:an==='true'||an===true}});__dok.paarLaden();}
  catch(e){T((e&&e.message)||String(e));}
};
__dok.paarDel=async function(id){
  if(!confirm('Diese Paarung entfernen? Dateien werden dabei auf keiner Seite gelöscht - nur der Abgleich endet.'))return;
  try{await api('/pair-jobs/'+encodeURIComponent(id),{method:'DELETE'});__dok.paarLaden();}
  catch(e){T((e&&e.message)||String(e));}
};
__dok.paarErkennen=async function(){
  var mountId=(el('dokPaarMount')||{}).value||'';
  if(!mountId){T('Bitte oben zuerst die Verbindung wählen (und darunter den Basis-Ordner, z. B. Betreuungen).');return;}
  var basis=(el('dokPaarPfad')||{}).value||'';
  T('Ordner werden gelesen …');
  var erg;
  try{erg=await api('/pair-jobs/erkennen',{method:'POST',body:{mountId:mountId,basisPfad:basis}});}
  catch(e){T(e&&e.status===404?'Die Fallordner-Paarung erscheint nach dem nächsten Server-Neustart.':((e&&e.message)||String(e)));return;}
  D._paarErk={mountId:mountId,zeilen:erg.ordner||[],faelle:erg.faelle||[]};
  var alt=document.getElementById('dokPaarErk');if(alt)alt.remove();
  var fallOpts=function(sel){return D._paarErk.faelle.map(function(c){return '<option value="'+esc(c.id)+'"'+(c.id===sel?' selected':'')+'>'+esc(c.label||c.id)+'</option>';}).join('');};
  var zeilen=D._paarErk.zeilen.map(function(z,i){
    if(z.vorhanden)return '<div class="dok-mntrow" style="color:#98a5b0"><b>'+esc(z.name)+'</b><span class="dok-chip">bereits gepaart</span></div>';
    return '<div class="dok-mntrow" data-erk-row="'+i+'"><input type="checkbox" '+((z.eindeutig&&z.caseId)?'checked':'')+'>'
      +'<b style="min-width:32%">'+esc(z.name)+'</b>'
      +(z.eindeutig&&z.caseId?'<span class="dok-chip" title="Am Namen erkannt">→ '+esc(z.caseLabel)+'</span>':'<span class="dok-chip" style="color:#8a5a2b">nicht eindeutig - bitte Fall wählen</span>')
      +'<select style="min-width:170px"><option value="">Fall wählen …</option>'+fallOpts(z.caseId)+'</select>'
      +'</div>';
  }).join('')||'<p style="color:#5a6b7a">Keine Unterordner gefunden.</p>';
  var w=document.createElement('div');
  w.id='dokPaarErk';
  w.className='dok-dlg-hg';
  w.onclick=function(ev){if(ev.target===w)w.remove();};
  w.innerHTML='<div class="dok-dlg" style="width:min(760px,94vw)"><h3>Fallordner erkennen</h3>'
    +'<p class="unter">Je Häkchen entsteht eine Zwei-Wege-Paarung „Anbieter-Ordner ⇄ Fallakte (Hauptordner)“. Die Zuordnung kommt aus dem Ordnernamen; unklare Ordner bitte von Hand zuweisen oder abgehakt lassen.</p>'
    +'<div style="max-height:46vh;overflow:auto">'+zeilen+'</div>'
    +'<div class="dok-dlg-fuss"><button class="dok-btn" onclick="document.getElementById(\'dokPaarErk\').remove()">Abbrechen</button>'
    +'<button class="dok-btn pri" onclick="__dok.paarErkAnlegen()">Ausgewählte Paarungen anlegen</button></div></div>';
  document.body.appendChild(w);
};
__dok.paarErkAnlegen=async function(){
  var box=document.getElementById('dokPaarErk');if(!box||!D._paarErk)return;
  var reihen=box.querySelectorAll('[data-erk-row]');
  var angelegt=0,fehl=[];
  for(var i2=0;i2<reihen.length;i2++){
    var row=reihen[i2];
    if(!row.querySelector('input[type="checkbox"]').checked)continue;
    var z=D._paarErk.zeilen[Number(row.getAttribute('data-erk-row'))];
    var caseId=row.querySelector('select').value||z.caseId||'';
    if(!caseId){fehl.push(z.name+': kein Fall gewählt');continue;}
    try{
      await api('/pair-jobs',{method:'POST',body:{label:z.name,mountId:D._paarErk.mountId,quellPfad:z.pfad,ziel:{area:'case',caseId:caseId,folderId:''}}});
      angelegt++;
    }catch(e){fehl.push(z.name+': '+((e&&e.message)||String(e)));}
  }
  box.remove();
  T(angelegt+' Paarung(en) angelegt'+(fehl.length?(' - Probleme: '+fehl.slice(0,2).join(' · ')+(fehl.length>2?' …':'')):'')+'.');
  __dok.paarLaden();
};
/* ===== D29: Import-Eingang (Anbieter -> Serverspeicher) ===== */
__dok.impLaden=async function(){
  var ziel=el('dokImpListe');if(!ziel)return;
  try{
    var r=await api('/import-jobs');
    var mounts=[];
    try{var mr=await api('/mounts');mounts=Array.isArray(mr)?mr:((mr&&mr.mounts)||[]);}catch(_e){}
    D.impMounts=mounts;D.impVerwalten=!!r.verwalten;
    var mLabel=function(id){var m=mounts.find(function(x){return x.id===id;});return m?m.label:'(Verbindung fehlt)';};
    var h='';
    if(!r.jobs.length)h+='<p style="color:#5a6b7a;font-size:12.5px;margin:4px 0">Noch kein Import-Eingang angelegt.</p>';
    r.jobs.forEach(function(j){
      h+='<div class="dok-mntrow"><b'+(j.enabled?'':' style="color:#98a5b0" title="pausiert"')+'>'+esc(j.label)+'</b>'
        +'<span class="dok-chip" title="Quellordner auf der Verbindung">'+esc(mLabel(j.mountId))+(j.quellPfad?(' / '+esc(j.quellPfad)):'')+'</span>'
        +'<span class="dok-chip">→ '+(j.ziel&&j.ziel.area==='case'?'Fallakte':'Büroorganisation')+'</span>'
        +'<span class="dok-chip" title="Ergebnis des letzten Laufs">'+(j.lastRunAt?esc(j.lastResult||'gelaufen'):'noch nie gelaufen')+'</span>'
        +(D.impVerwalten?('<button class="dok-btn" onclick="__dok.impLauf(\''+jsn(j.id)+'\')">Jetzt prüfen</button>'
          +'<button class="dok-btn" onclick="__dok.impPause(\''+jsn(j.id)+'\','+(j.enabled?'false':'true')+')">'+(j.enabled?'Pausieren':'Fortsetzen')+'</button>'
          +'<button class="dok-btn" style="color:#a63a3a;border-color:#eebcbc" onclick="__dok.impDel(\''+jsn(j.id)+'\')">Entfernen</button>'):'')
        +'</div>';
    });
    ziel.innerHTML=h;
    var sel=el('dokImpMount');
    if(sel)sel.innerHTML='<option value="">Verbindung wählen …</option>'+mounts.map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.label)+'</option>';}).join('');
    __dok.impZielLaden();
  }catch(e){
    ziel.innerHTML='<p style="color:#8a5a2b;font-size:12.5px">'+(e&&e.status===404?'Der Import-Eingang erscheint nach dem nächsten Server-Neustart.':esc((e&&e.message)||String(e)))+'</p>';
  }
};
__dok.impZielLaden=async function(){
  var sel=el('dokImpZiel'),ber=el('dokImpBereich');
  if(!sel||!ber)return;
  sel.innerHTML='<option value="">(Hauptordner)</option>';
  if(!(window.__dokExportAblage&&window.__dokExportAblage.ordnerListe))return;
  try{
    var area=ber.value==='case'?'case':'office';
    var liste=await window.__dokExportAblage.ordnerListe(area,area==='case'?D.caseId:'');
    sel.innerHTML=liste.map(function(o){return '<option value="'+esc(o.id)+'">'+esc(o.pfad)+'</option>';}).join('');
  }catch(_e){/* Hauptordner bleibt waehlbar */}
};
__dok.impNeu=async function(){
  var mountId=(el('dokImpMount')||{}).value||'';
  if(!mountId){T('Bitte zuerst eine Verbindung wählen.');return;}
  var area=((el('dokImpBereich')||{}).value)==='case'?'case':'office';
  try{
    await api('/import-jobs',{method:'POST',body:{
      label:(el('dokImpLabel')||{}).value||'',
      mountId:mountId,
      quellPfad:(el('dokImpPfad')||{}).value||'',
      ziel:{area:area,caseId:area==='case'?D.caseId:'',folderId:(el('dokImpZiel')||{}).value||''}
    }});
    T('Import-Eingang angelegt - der erste Lauf startet innerhalb einer Minute.');
    if(el('dokImpLabel'))el('dokImpLabel').value='';
    __dok.impLaden();
  }catch(e){T(e&&e.status===404?'Der Import-Eingang erscheint nach dem nächsten Server-Neustart.':((e&&e.message)||String(e)));}
};
__dok.impLauf=async function(id){
  try{await api('/import-jobs/'+encodeURIComponent(id)+'/run',{method:'POST',body:{}});T('Import-Lauf gestartet …');setTimeout(function(){__dok.impLaden();},2500);}
  catch(e){T((e&&e.message)||String(e));}
};
__dok.impPause=async function(id,an){
  try{await api('/import-jobs/'+encodeURIComponent(id),{method:'PATCH',body:{enabled:an==='true'||an===true}});__dok.impLaden();}
  catch(e){T((e&&e.message)||String(e));}
};
__dok.impDel=async function(id){
  if(!confirm('Diesen Import-Eingang entfernen? Bereits importierte Dateien bleiben im Dokumentenspeicher.'))return;
  try{await api('/import-jobs/'+encodeURIComponent(id),{method:'DELETE'});__dok.impLaden();}
  catch(e){T((e&&e.message)||String(e));}
};
function bkAktiverFallId(){
  return String(D.caseId||window.__activeServerCaseId||'').trim();
}
function bkAbbildFehler(value,out){
  out=out||[];
  if(!value||typeof value!=='object')return out;
  if(value.error)out.push(String(value.error));
  if(Array.isArray(value))value.forEach(function(item){bkAbbildFehler(item,out);});
  else Object.keys(value).forEach(function(key){
    if(key!=='error')bkAbbildFehler(value[key],out);
  });
  return out;
}
function bkManuellHTML(){
  var caseId=bkAktiverFallId();
  return '<div class="dok-mntrow" style="display:block;border:1px solid #d8e4ef;border-radius:9px;padding:10px;margin:5px 0 10px">'
    +'<b>Manuelle Sicherung und Downloads</b>'
    +'<p style="font-size:12.5px;margin:5px 0 8px">Die Online-Sicherung läuft vorrangig automatisch. Hier können Administratoren Sicherungsabbilder sofort aktualisieren und die lesbaren Dateien anschließend direkt im Explorer herunterladen. Eine geprüfte Gesamtsicherung steht zusätzlich am jeweiligen Vollsicherungs-Zeitplan als ZIP bereit.</p>'
    +'<div style="display:flex;gap:6px;flex-wrap:wrap">'
    +'<button type="button" class="dok-btn" onclick="__dok.bkAbbilder(\'\')">Alle Sicherungsabbilder jetzt aktualisieren</button>'
    +(caseId
      ?'<button type="button" class="dok-btn" onclick="__dok.bkAbbilder(\''+jsn(caseId)+'\')">Aktuellen Fall jetzt aktualisieren</button>'
        +'<button type="button" class="dok-btn" onclick="__dok.bkOrdnerOeffnen(\'case\')">Fall-Sicherungsdateien anzeigen</button>'
        +'<button type="button" class="dok-btn" onclick="__dok.bkFallpaket()">§ 1872-Fallpaket (ZIP)</button>'
      :'')
    +'<button type="button" class="dok-btn" onclick="__dok.bkOrdnerOeffnen(\'management\')">Büro- und Verwaltungssicherungen anzeigen</button>'
    +'</div></div>';
}
__dok.bkAbbilder=async function(caseId){
  try{
    var result=await api('/materializations/run',{method:'POST',body:caseId?{caseId:String(caseId)}:{}});
    var errors=bkAbbildFehler(result,[]);
    if(errors.length)throw new Error(errors[0]);
    try{await ladeBaum();await ladeListe();render();}catch(_refreshError){}
    T(caseId?'Die Sicherungsdateien des Falls sind aktuell.':'Alle Sicherungsabbilder sind aktuell.');
  }catch(error){T((error&&error.message)||String(error));}
};
__dok.bkOrdnerOeffnen=async function(kind){
  try{
    if(kind==='management'){
      __dok.dlgZu();
      await __dok.bereichWahl('management');
      return;
    }
    var caseId=bkAktiverFallId();
    if(!caseId){T('Bitte zuerst einen Fall öffnen.');return;}
    __dok.dlgZu();
    await __dok.bereichWahl('case:'+caseId);
    await __dok.pfadWahl(['01 - Stammdaten']);
  }catch(error){T((error&&error.message)||String(error));}
};
__dok.bkDirektDownload=function(url){
  var anchor=document.createElement('a');
  anchor.href=String(url||'');
  anchor.target='_blank';
  anchor.rel='noopener';
  anchor.download='';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
};
__dok.bkFallpaket=function(){
  var caseId=bkAktiverFallId();
  if(!caseId){T('Bitte zuerst einen Fall öffnen.');return;}
  __dok.bkDirektDownload('/api/documents/falluebergabe-zip?caseId='+encodeURIComponent(caseId));
};
__dok.bkDownload=function(jobId){
  __dok.bkDirektDownload('/api/documents/backup-jobs/'+encodeURIComponent(jobId)+'/download-latest');
};
__dok.bkLaden=async function(){
  /* Online: automatische und bewusst ausgelöste Sicherungen an einem Ort. */
  var ziel=el('dokBkBereich');if(!ziel)return;
  try{
    var r=await api('/backup-jobs');
    var gesundheit=null;
    try{gesundheit=await api('/backup-health');}catch(_e){}
    var mounts=[];
    try{var mr=await api('/mounts');mounts=Array.isArray(mr)?mr:((mr&&mr.mounts)||[]);}catch(_e){}
    D.bkMounts=mounts;D.bkVerwalten=!!r.verwalten;D.bkGesundheit=gesundheit;
    var jobs=Array.isArray(r.jobs)?r.jobs:[];
    D.bkJobs=jobs;
    var healthJobs={};
    ((gesundheit&&gesundheit.jobs)||[]).forEach(function(j){healthJobs[String(j.id||'')]=j;});
    var gesundHtml=bkHealthHTML(gesundheit);
    var h=gesundHtml?('<div class="dok-bk-teil">Stand der Sicherung</div>'+gesundHtml):'';
    if(D.bkVerwalten)h+=bkManuellHTML();
    h+='<div class="dok-bk-teil">Zeitpläne</div>'
      +'<p style="font-size:12px;color:#5a6b7a;margin:2px 0 6px;max-width:80ch">Die Gesamtsicherung eines Zeitplans sichert SQLite konsistent, den vollständigen Dokumentenspeicher, die ausgelieferte Programmfassung, Betriebskonfiguration, Erweiterungspakete sowie Rettungswerkzeuge. Das lokale Ziel muss außerhalb von Server und Datenverzeichnis liegen und die Schutzdatei <span class="dok-code">.betreuungsbuero-backup-ziel</span> enthalten.</p>';
    if(!jobs.length)h+='<p style="color:#8a5a2b;font-size:12.5px;margin:4px 0">Noch kein Zeitplan angelegt. Die Mechanik ist verfügbar, aber noch nicht aktiv.</p>';
    jobs.forEach(function(j){
      var hj=healthJobs[String(j.id||'')]||{};
      var opt=j.options||hj.options||{};
      var status=hj.status||'';
      var chips=(j.ziel&&j.ziel.art==='gesamt')?bkSchutzHTML(opt):'';
      chips+=bkOffsiteBacklogHTML(hj.offsiteBacklog);
      var backlogMussGeklaert=!!(hj.offsiteBacklog
        &&(hj.offsiteBacklog.available===false||hj.offsiteBacklog.blocksProfileChange
          ||Number(hj.offsiteBacklog.foreignTarget||0)||Number(hj.offsiteBacklog.invalid||0)));
      if(status&&status!=='ok'&&status!=='disabled'){
        chips+='<span class="dok-chip" style="color:'+(status==='critical'?'#a63a3a':'#8a5a2b')+'">'+esc(hj.reason||status)+'</span>';
      }
      h+='<div class="dok-mntrow"><b'+(j.enabled?'':' style="color:#98a5b0" title="pausiert"')+'>'+esc(j.label)+'</b>'
        +'<span class="dok-chip" title="'+esc(bkQuelleText(j.quelle)+' → '+bkZielText(j.ziel))+'">'+esc(bkZeitplanText(j))+'</span>'
        +'<span class="dok-chip">'+(j.lastSuccessAt?('letzter Erfolg '+esc(bkZeitFmt(j.lastSuccessAt))):(j.lastRunAt?('letzter Versuch '+esc(bkZeitFmt(j.lastRunAt))):'noch nie gelaufen'))+'</span>'
        +chips
        +(D.bkVerwalten?('<button type="button" class="dok-btn" onclick="__dok.bkBearbeiten(\''+jsn(j.id)+'\')">Bearbeiten</button>'
          +(j.ziel&&j.ziel.art==='gesamt'?'<button type="button" class="dok-btn" onclick="__dok.bkVorpruefung(\''+jsn(j.id)+'\')">Vorprüfung</button>':'')
          +'<button type="button" class="dok-btn" onclick="__dok.bkLauf(\''+jsn(j.id)+'\')">Jetzt ausführen</button>'
          +(j.ziel&&j.ziel.art==='gesamt'?'<button type="button" class="dok-btn" onclick="__dok.bkDownload(\''+jsn(j.id)+'\')">Letzte geprüfte Gesamtsicherung (ZIP)</button>':'')
          +'<button type="button" class="dok-btn" onclick="__dok.bkToggle(\''+jsn(j.id)+'\','+(j.enabled?'false':'true')+')">'+(j.enabled?'Pausieren':'Aktivieren')+'</button>'
          +(backlogMussGeklaert?'<button type="button" class="dok-btn" style="color:#8a5a2b;border-color:#e5c58a" onclick="__dok.bkBacklogVerlassen(\''+jsn(j.id)+'\')">Verlorenes Ziel klären</button>':'')
          +'<button type="button" class="dok-btn" style="color:#a63a3a;border-color:#eebcbc" onclick="__dok.bkLoeschen(\''+jsn(j.id)+'\')">Löschen</button>'):'')
        +'</div>';
      if(j.lastResult)h+='<div style="font-size:11.5px;color:'+(/Fehler|Zeitüberschreitung|WARNUNG/i.test(j.lastResult)?'#a63a3a':'#5a6b7a')+';margin:-2px 0 6px;word-break:break-word">'+esc(j.lastResult)+'</div>';
    });
    if(D.bkVerwalten)h+=bkFormHTML(mounts);
    else h+='<p style="color:#8a5a2b;font-size:12px;margin:6px 0 0">Sicherungszeitpläne dürfen ausschließlich Administratoren verwalten.</p>';
    ziel.innerHTML=h;
    if(D.bkEditId&&jobs.some(function(j){return String(j.id)===String(D.bkEditId);})){
      __dok.bkBearbeiten(D.bkEditId,true);
    }else{
      D.bkEditId='';D.bkEditBackupTargetId='';D.bkEditOriginalTarget='';
      __dok.bkFeldWechsel();
    }
  }catch(e){
    ziel.innerHTML='<p style="color:#8a5a2b;font-size:12.5px">'+(e.status===404?'Die automatische Sicherung erscheint nach dem nächsten Server-Neustart.':esc(e.message))+'</p>';
  }
};
function bkZeitFmt(value){
  if(!value)return '—';
  var d=new Date(value);
  return Number.isFinite(d.getTime())?d.toLocaleString('de-DE'):String(value);
}
function bkSchutzChip(text,ok){
  return '<span class="dok-chip" style="color:'+(ok?'#2f7d4a':'#a63a3a')+'">'+(ok?'✓ ':'! ')+esc(text)+'</span>';
}
function bkSchutzHTML(opt){
  opt=opt||{};
  var retention=opt.retention||{};
  var offsite=opt.offsite||{};
  var heartbeat=opt.heartbeat||{};
  var alert=opt.alert||{};
  var h=bkSchutzChip(opt.localTargetEncryptedAttested?'lokales Ziel verschlüsselt bestätigt':'lokale Verschlüsselung nicht bestätigt',!!opt.localTargetEncryptedAttested);
  h+=bkSchutzChip(retention.enabled
    ?('Generationen '+Number(retention.daily||0)+' / '+Number(retention.monthly||0)+' / '+Number(retention.yearly||0)+'; Diagnose '+Number(retention.diagnostic||0))
    :'Generationenplan aus',!!retention.enabled);
  h+=bkSchutzChip(offsite.enabled?'Offsite-Zweitkopie aktiv':'Offsite-Zweitkopie aus',!!offsite.enabled);
  if(offsite.enabled){
    h+=bkSchutzChip(offsite.immutableAttested?'Remoteziel unveränderbar bestätigt':'Unveränderbarkeit nicht bestätigt',!!offsite.immutableAttested);
    h+=bkSchutzChip(offsite.lifecycleAttested?'Remote-Aufbewahrung bestätigt':'Remote-Aufbewahrung nicht bestätigt',!!offsite.lifecycleAttested);
  }
  h+=bkSchutzChip(heartbeat.enabled?'Dead-Man-Heartbeat aktiv':'Dead-Man-Heartbeat aus',!!heartbeat.enabled);
  h+=bkSchutzChip(alert.email?'Warnmail vorgesehen':'Warnmail aus',!!alert.email);
  return h;
}
function bkOffsiteBacklogHTML(backlog){
  if(!backlog)return '';
  var details='verfügbar '+(backlog.available?'ja':'nein')
    +' · gesamt '+Number(backlog.total||0)
    +' · aktuelles Profil '+Number(backlog.currentProfile||0)
    +' · fremdes Profil '+Number(backlog.foreignProfile||0)
    +' · anderer Zeitplan '+Number(backlog.otherJob||0)
    +' · fremdes Ziel '+Number(backlog.foreignTarget||0)
    +' · ungültig '+Number(backlog.invalid||0)
    +' · für diesen Zeitplan offen '+Number(backlog.pendingForJob||0)
    +' · Profiländerung blockiert '+(backlog.blocksProfileChange?'ja':'nein')
    +(backlog.error?' · Fehler '+backlog.error:'');
  if(backlog.error)return '<span class="dok-chip" style="color:#a63a3a" title="'+esc(details)+'">! Offsite-Warteschlange nicht prüfbar</span>';
  if(!backlog.available)return '<span class="dok-chip" style="color:#8a5a2b" title="'+esc(details)+'">Offsite-Warteschlange nicht verfügbar</span>';
  var kritisch=!!(backlog.blocksProfileChange||Number(backlog.foreignProfile||0)||Number(backlog.foreignTarget||0)||Number(backlog.invalid||0));
  var fremderHinweis=!kritisch&&Number(backlog.otherJob||0)>0;
  var offen=Number(backlog.total||0)>0;
  return '<span class="dok-chip" style="color:'+(kritisch?'#a63a3a':(offen?'#8a5a2b':'#2f7d4a'))+'" title="'+esc(details)+'">'
    +(kritisch?'! ':(offen?'• ':'✓ '))+'Offsite-Rückstand '+Number(backlog.total||0)
    +(kritisch?' (Profil-/Zieländerung blockiert)':(fremderHinweis?' (gehört zu anderem Zeitplan; keine Blockade)':''))+'</span>';
}
function bkHealthHTML(info){
  if(!info)return '';
  var status=String(info.status||'');
  var farbe=status==='ok'?'#2f7d4a':(status==='critical'?'#a63a3a':'#8a5a2b');
  var titel=status==='ok'?'Sicherungsschutz in Ordnung'
    :(status==='not_configured'?'Keine automatische Vollsicherung aktiv'
      :(status==='critical'?'Sicherungsschutz benötigt sofort Aufmerksamkeit':'Sicherungsschutz unvollständig'));
  var text=info.lastSuccessfulTotalBackupAt
    ?'Letzte erfolgreiche Vollsicherung: '+bkZeitFmt(info.lastSuccessfulTotalBackupAt)+'.'
    :'Es wurde noch keine erfolgreiche automatische Vollsicherung nachgewiesen.';
  var scheduler=info.scheduler||{};
  var tick=scheduler.lastTickError
    ?'Planerfehler'+(scheduler.lastTickErrorAt?' am '+bkZeitFmt(scheduler.lastTickErrorAt):'')+': '+scheduler.lastTickError
    :(scheduler.lastTickAt?'Letzter vollständig beendeter Planerlauf: '+bkZeitFmt(scheduler.lastTickAt)+'.':'Noch kein vollständig beendeter Planerlauf nachgewiesen.');
  var mail=scheduler.lastMailError
    ?'Letzte Warnmail fehlgeschlagen: '+scheduler.lastMailError
    :(scheduler.lastMailAt?'Letzte Sicherungs-Systemmail: '+bkZeitFmt(scheduler.lastMailAt)+'.':'Noch keine Sicherungs-Systemmail versandt.');
  var warn=(info.warnings||[]).map(function(w){
    return esc((w.label?w.label+': ':'')+(w.message||w.code||'Unbekannte Warnung'));
  });
  var warnHtml=warn.length
    ?'<details'+(status==='critical'?' open':'')+' style="font-size:12px;margin-top:6px"><summary style="cursor:pointer;font-weight:600">'+warn.length+' Warnung'+(warn.length===1?'':'en')+' vollständig anzeigen</summary><ul style="margin:5px 0 0 18px;padding:0"><li>'+warn.join('</li><li>')+'</li></ul></details>'
    :'';
  var fuellung=status==='ok'?'#f0f7f1':(status==='critical'?'#fdeeec':'#fff7ec');
  return '<div class="dok-bk-status" style="border:1px solid '+farbe+';border-left-width:5px;border-radius:8px;padding:8px 10px;margin:3px 0 9px;background:'+fuellung+'">'
    +'<b style="color:'+farbe+'">'+esc(titel)+'</b><div style="font-size:12px;margin-top:3px">'+esc(text)+'</div>'
    +'<div style="font-size:11.5px;margin-top:5px;color:'+(scheduler.lastTickError?'#a63a3a':'#5a6b7a')+'">'+esc(tick)+'</div>'
    +'<div style="font-size:11.5px;margin-top:2px;color:'+(scheduler.lastMailError?'#a63a3a':'#5a6b7a')+'">'+esc(mail)+'</div>'
    +warnHtml+'</div>';
}
function bkFormHTML(mounts){
  var fallOpts=(D.faelle||[]).filter(fallSichtbar).map(function(f){return '<option value="'+esc(f.id)+'">'+esc(f.label)+'</option>';}).join('');
  var mountOpts=mounts.map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.label)+'</option>';}).join('');
  var tage=BK_TAGE.map(function(tg,i){return '<label style="margin-right:8px;font-size:12.5px;white-space:nowrap"><input type="checkbox" class="dokBkTag" value="'+(i+1)+'"'+(i<5?' checked':'')+'> '+tg+'</label>';}).join('');
  return '<div id="dokBkForm" style="border-top:1px solid #e3e9ef;margin-top:8px;padding-top:8px">'
    +'<div style="display:flex;align-items:center;gap:8px"><b id="dokBkFormTitel" style="font-size:12.5px">Neuer Zeitplan</b>'
    +'<button id="dokBkAbbrechen" type="button" class="dok-btn" style="display:none" onclick="__dok.bkBearbeitenAbbrechen()">Bearbeitung abbrechen</button></div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px">'
    +'<input id="dokBkLabel" placeholder="Bezeichnung (z. B. Tägliche Gesamtsicherung)" style="flex:1 1 220px">'
    +'<select id="dokBkQuelle" onchange="__dok.bkFeldWechsel()"><option value="alles">Gesamter Dokumentenspeicher</option><option value="office">Nur Büroorganisation</option><option value="case">Eine Fallakte</option></select>'
    +'<select id="dokBkFall" style="display:none;max-width:220px">'+fallOpts+'</select>'
    +'</div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px">'
    +'<select id="dokBkRhythmus" onchange="__dok.bkFeldWechsel()"><option value="laufend">Laufend (Synchronisation)</option><option value="stuendlich">Stündlich</option><option value="taeglich" selected>Täglich</option><option value="woechentlich">Wöchentlich</option><option value="monatlich">Monatlich</option></select>'
    +'<span id="dokBkTage" style="display:none">'+tage+'</span>'
    +'<input id="dokBkMonatstag" type="number" min="1" max="28" value="1" title="Monatstag (1-28)" style="display:none;width:58px">'
    +'<label id="dokBkZeitL" style="font-size:12.5px">um <input id="dokBkZeit" value="02:00" style="width:64px"> Uhr</label>'
    +'</div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px">'
    +'<select id="dokBkZielArt" onchange="__dok.bkFeldWechsel()"><option value="gesamt" selected>Gesamtsicherung (DB + alle Dateien)</option><option value="zip">Nur Dokumenten-ZIP</option><option value="mount">Dokumente auf Verbindung kopieren</option></select>'
    +'<input id="dokBkOrdner" placeholder="Externes Ziel, z. B. /mnt/betreuungsbuero-backup" style="flex:1 1 260px">'
    +'<select id="dokBkMount" style="display:none;max-width:200px">'+mountOpts+'</select>'
    +'<input id="dokBkUnter" placeholder="Unterordner auf der Verbindung (optional)" style="display:none;flex:1 1 200px">'
    +'<button id="dokBkSpeichern" type="button" class="dok-btn pri" onclick="__dok.bkNeu()">Anlegen und aktivieren</button>'
    +'</div>'
    +'<div id="dokBkGesamtOptionen" style="border:1px solid #dce5ec;border-radius:8px;padding:8px;margin-top:7px">'
    +'<b style="font-size:12px">Vollsicherung absichern</b>'
    +'<label style="display:block;margin-top:6px;font-size:12px"><input id="dokBkLocalEncrypted" type="checkbox"> Ich bestätige: Das lokale Sicherungsziel bzw. der Sicherungsdatenträger ist verschlüsselt.</label>'
    +'<details id="dokBkExperten" class="dok-klappe"><summary>Erweiterte Absicherung – Generationenplan, verschlüsselte Zweitkopie, Erfolgs-Heartbeat</summary>'
    +'<p style="font-size:12px;color:#5a6b7a;margin:9px 13px 0">Für den Normalbetrieb genügen die Vorgaben. Hier stellen Sie Aufbewahrungs-Generationen, Speicherwarnung und Wiederholungen ein – dazu eine unveränderbare Offsite-Zweitkopie (Restic) und den unabhängigen Erfolgs-Heartbeat.</p>'
    +'<div style="display:flex;flex-wrap:wrap;gap:8px 13px;align-items:center;margin-top:6px;font-size:12px">'
    +'<label><input id="dokBkRetention" type="checkbox" checked> Generationenplan</label>'
    +'<label>täglich <input id="dokBkDaily" type="number" min="0" max="3650" value="14" style="width:58px"></label>'
    +'<label>monatlich <input id="dokBkMonthly" type="number" min="0" max="120" value="12" style="width:58px"></label>'
    +'<label>jährlich <input id="dokBkYearly" type="number" min="0" max="100" value="10" style="width:58px"></label>'
    +'<label>Diagnose <input id="dokBkDiagnostic" type="number" min="0" max="100" value="6" style="width:58px"></label>'
    +'<label>Warnung unter <input id="dokBkMinFree" type="number" min="0" value="10" style="width:64px"> GB frei</label>'
    +'<label>oder unter <input id="dokBkWarningPercent" type="number" min="0" max="99" value="15" style="width:58px"> % frei</label>'
    +'</div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:8px 13px;align-items:center;margin-top:6px;font-size:12px">'
    +'<label>Konsistenz-Wiederholungen <input id="dokBkConsistency" type="number" min="0" max="5" value="2" style="width:52px"></label>'
    +'<label>Fehler-Wiederholungen <input id="dokBkRetries" type="number" min="0" max="5" value="2" style="width:52px"></label>'
    +'<label>Abstände (Min.) <input id="dokBkBackoff" value="5,30" style="width:86px"></label>'
    +'<label>Laufzeitgrenze <input id="dokBkTimeout" type="number" min="1" max="1440" value="180" style="width:64px"> Min.</label>'
    +'<label>überfällig nach <input id="dokBkOverdue" type="number" min="1" max="720" value="36" style="width:58px"> Std.</label>'
    +'<label><input id="dokBkCatchUp" type="checkbox" checked> nach Serverstart nachholen</label>'
    +'</div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:8px 13px;align-items:center;margin-top:6px;font-size:12px">'
    +'<label><input id="dokBkAlertEmail" type="checkbox" checked> Admin per System-E-Mail warnen</label>'
    +'<label>Warnung wiederholen nach <input id="dokBkAlertRepeat" type="number" min="1" max="720" value="24" style="width:58px"> Std.</label>'
    +'</div>'
    +'<div style="border-top:1px solid #e3e9ef;margin-top:7px;padding-top:7px;font-size:12px">'
    +'<label><input id="dokBkOffsite" type="checkbox" onchange="__dok.bkFeldWechsel()"> verschlüsselte Offsite-Zweitkopie mit Restic zwingend ausführen</label>'
    +'<div id="dokBkOffsiteFelder" style="display:none;flex-wrap:wrap;gap:6px;margin-top:6px">'
    +'<input id="dokBkOffsiteRepo" placeholder="Remote-Repository, z. B. s3:… oder sftp:…" style="flex:1 1 260px">'
    +'<input id="dokBkOffsitePasswordFile" placeholder="Absoluter Pfad zur Restic-Passwortdatei" style="flex:1 1 250px">'
    +'<input id="dokBkOffsiteTag" value="betreuungsbuero" title="Restic-Tag" style="width:150px">'
    +'<label>max. offene Übertragungen <input id="dokBkOffsiteMaxPending" type="number" min="1" max="365" value="14" style="width:58px"></label>'
    +'<label>Integritätsprüfung alle <input id="dokBkOffsiteCheckDays" type="number" min="1" max="365" value="7" style="width:58px"> Tage</label>'
    +'<label>Datenprüfsegmente <input id="dokBkOffsiteReadSlices" type="number" min="1" max="64" value="7" style="width:58px"></label>'
    +'<label style="flex-basis:100%"><input id="dokBkOffsiteImmutable" type="checkbox"> Ich bestätige: Das externe Ziel ist technisch unveränderbar oder append-only abgesichert.</label>'
    +'<label style="flex-basis:100%"><input id="dokBkOffsiteLifecycle" type="checkbox"> Ich bestätige: Aufbewahrung/Object-Lock und Löschfristen sind am externen Ziel eingerichtet und geprüft.</label>'
    +'</div>'
    +'<p style="color:#5a6b7a;font-size:11.5px;margin:5px 0 0">Eine normal beschreibbare NAS-Freigabe ist keine unveränderbare Zweitkopie. Die beiden Bestätigungen beziehen sich auf Einstellungen beim externen Speicheranbieter; die Software kann Object Lock oder Append-only dort nicht selbst einschalten. Passwörter werden nicht im Zeitplan gespeichert, nur der Pfad zu einer geschützten Passwortdatei.</p>'
    +'</div>'
    +'<div style="border-top:1px solid #e3e9ef;margin-top:7px;padding-top:7px;font-size:12px">'
    +'<label><input id="dokBkHeartbeat" type="checkbox" onchange="__dok.bkFeldWechsel()"> unabhängigen Erfolgs-Heartbeat nach jeder bestätigten Vollsicherung senden</label>'
    +'<div id="dokBkHeartbeatFelder" style="display:none;flex-wrap:wrap;gap:6px;margin-top:6px">'
    +'<input id="dokBkHeartbeatUrl" placeholder="HTTPS-URL des externen Dead-Man-Monitors" style="flex:1 1 260px">'
    +'<input id="dokBkHeartbeatSecretFile" placeholder="Absoluter Pfad zur geschützten Heartbeat-Secret-Datei" style="flex:1 1 260px">'
    +'<label>Zeitlimit <input id="dokBkHeartbeatTimeout" type="number" min="1000" max="60000" value="10000" style="width:72px"> ms</label>'
    +'</div>'
    +'<p style="color:#5a6b7a;font-size:11.5px;margin:5px 0 0">Der Monitor liegt außerhalb dieses Servers und meldet, wenn erwartete Erfolge ausbleiben. Gesendet wird nur nach einer vollständig validierten lokalen und – falls verlangt – Offsite-Sicherung.</p>'
    +'</div>'
    +'</details>'
    +'</div>'
    +'<div id="dokBkZielAktionen" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:7px">'
    +'<button type="button" class="dok-btn" onclick="__dok.bkVorpruefung()">Ziel und Schutz vorprüfen</button>'
    +'<button type="button" class="dok-btn" onclick="__dok.bkZielInitialisieren()">Zielmarke nach Bestätigung anlegen</button>'
    +'</div>'
    +'<p id="dokBkMarkerHinweis" style="color:#5a6b7a;font-size:11.5px;margin:4px 0 0">Schutz: Im externen Ziel muss die Datei <span class="dok-code">.betreuungsbuero-backup-ziel</span> liegen. Über „Zielmarke … anlegen“ kann ein Administrator sie nach einer gesonderten Bestätigung sicher initialisieren. Eine vorhandene ungültige Marke wird nie überschrieben. Offsite- und Heartbeat-Secrets müssen als nur für den Server lesbare Dateien (0600) vorbereitet sein.</p>'
    +'<div id="dokBkPreflight" aria-live="polite"></div>'
    +(mounts.length?'':'<p style="color:#5a6b7a;font-size:11.5px;margin:4px 0 0">Für das Ziel „Auf Verbindung kopieren" zuerst oben eine Verbindung anlegen.</p>')
    +'</div>';
}
__dok.bkFeldWechsel=function(){
  var z=(el('dokBkZielArt')||{}).value;
  var gesamt=z==='gesamt';
  var qEl=el('dokBkQuelle');if(qEl){if(gesamt)qEl.value='alles';qEl.disabled=gesamt;}
  var q=qEl&&qEl.value;var f=el('dokBkFall');if(f)f.style.display=(!gesamt&&q==='case')?'':'none';
  var rEl=el('dokBkRhythmus');if(rEl&&gesamt&&(rEl.value==='laufend'||rEl.value==='stuendlich'))rEl.value='taeglich';
  var r=rEl&&rEl.value;var tg=el('dokBkTage');if(tg)tg.style.display=(r==='woechentlich')?'':'none';
  var mt=el('dokBkMonatstag');if(mt)mt.style.display=(r==='monatlich')?'':'none';
  var zl=el('dokBkZeitL');if(zl)zl.style.display=(r==='stuendlich'||r==='laufend')?'none':'';
  var o=el('dokBkOrdner');if(o)o.style.display=(z==='zip'||z==='gesamt')?'':'none';
  var m=el('dokBkMount');if(m)m.style.display=(z==='mount')?'':'none';
  var u=el('dokBkUnter');if(u)u.style.display=(z==='mount')?'':'none';
  var h=el('dokBkMarkerHinweis');if(h)h.style.display=gesamt?'':'none';
  var za=el('dokBkZielAktionen');if(za)za.style.display=gesamt?'flex':'none';
  var go=el('dokBkGesamtOptionen');if(go)go.style.display=gesamt?'':'none';
  var os=el('dokBkOffsiteFelder');if(os)os.style.display=(gesamt&&el('dokBkOffsite')&&el('dokBkOffsite').checked)?'flex':'none';
  var hb=el('dokBkHeartbeatFelder');if(hb)hb.style.display=(gesamt&&el('dokBkHeartbeat')&&el('dokBkHeartbeat').checked)?'flex':'none';
};
function bkNummer(id,fallback){
  var n=Number((el(id)||{}).value);
  return Number.isFinite(n)?Math.floor(n):fallback;
}
function bkJobBody(){
  var rhythmus=(el('dokBkRhythmus')||{}).value||'taeglich';
  var tage=[].map.call(document.querySelectorAll('.dokBkTag:checked'),function(x){return x.value;}).join(',');
  var weekdays=rhythmus==='woechentlich'?tage:(rhythmus==='monatlich'?String((el('dokBkMonatstag')||{}).value||'1'):'');
  var zielArt=(el('dokBkZielArt')||{}).value||'gesamt';
  var quelle=zielArt==='gesamt'?'alles':((el('dokBkQuelle')||{}).value||'alles');
  var ziel=zielArt==='mount'
    ?{art:'mount',mountId:(el('dokBkMount')||{}).value||'',unterordner:(el('dokBkUnter')||{}).value||''}
    :{art:zielArt,ordner:(el('dokBkOrdner')||{}).value||''};
  var body={label:(el('dokBkLabel')||{}).value,interval:rhythmus,weekdays:weekdays,timeHhmm:(el('dokBkZeit')||{}).value,
    quelle:{bereich:quelle,caseId:quelle==='case'?((el('dokBkFall')||{}).value||''):''},ziel:ziel};
  if(zielArt==='gesamt'){
    var backoff=String((el('dokBkBackoff')||{}).value||'').split(',').map(function(v){return Number(v.trim());}).filter(function(v){return Number.isInteger(v)&&v>0;});
    var offsite=!!(el('dokBkOffsite')&&el('dokBkOffsite').checked);
    var currentTarget=String(ziel.ordner||'').trim();
    var targetId=currentTarget===String(D.bkEditOriginalTarget||'').trim()?String(D.bkEditBackupTargetId||''):'';
    body.options={
      localTargetEncryptedAttested:!!(el('dokBkLocalEncrypted')&&el('dokBkLocalEncrypted').checked),
      backupTargetId:targetId,
      consistencyRetries:bkNummer('dokBkConsistency',2),
      capacity:{warningPercent:bkNummer('dokBkWarningPercent',15)},
      retry:{maxRetries:bkNummer('dokBkRetries',2),backoffMinutes:backoff},
      timeoutMinutes:bkNummer('dokBkTimeout',180),
      catchUp:!!(el('dokBkCatchUp')&&el('dokBkCatchUp').checked),
      overdueHours:bkNummer('dokBkOverdue',36),
      alert:{email:!!(el('dokBkAlertEmail')&&el('dokBkAlertEmail').checked),repeatHours:bkNummer('dokBkAlertRepeat',24)},
      retention:{enabled:!!(el('dokBkRetention')&&el('dokBkRetention').checked),daily:bkNummer('dokBkDaily',14),
        monthly:bkNummer('dokBkMonthly',12),yearly:bkNummer('dokBkYearly',10),diagnostic:bkNummer('dokBkDiagnostic',6),
        minFreeGb:bkNummer('dokBkMinFree',10)},
      offsite:{enabled:offsite,mode:'restic',repository:(el('dokBkOffsiteRepo')||{}).value||'',
        passwordFile:(el('dokBkOffsitePasswordFile')||{}).value||'',tag:(el('dokBkOffsiteTag')||{}).value||'betreuungsbuero',
        required:true,maxPending:bkNummer('dokBkOffsiteMaxPending',14),checkDays:bkNummer('dokBkOffsiteCheckDays',7),
        readSlices:bkNummer('dokBkOffsiteReadSlices',7),
        immutableAttested:!!(el('dokBkOffsiteImmutable')&&el('dokBkOffsiteImmutable').checked),
        lifecycleAttested:!!(el('dokBkOffsiteLifecycle')&&el('dokBkOffsiteLifecycle').checked)},
      heartbeat:{enabled:!!(el('dokBkHeartbeat')&&el('dokBkHeartbeat').checked),
        url:(el('dokBkHeartbeatUrl')||{}).value||'',secretFile:(el('dokBkHeartbeatSecretFile')||{}).value||'',
        timeoutMs:bkNummer('dokBkHeartbeatTimeout',10000)}
    };
  }
  return body;
}
function bkSetWert(id,value){
  var feld=el(id);if(feld)feld.value=value===undefined||value===null?'':String(value);
}
function bkSetHaken(id,value){
  var feld=el(id);if(feld)feld.checked=!!value;
}
__dok.bkBearbeiten=function(id,nichtScrollen){
  var job=(D.bkJobs||[]).find(function(j){return String(j.id)===String(id);});
  if(!job){T('Zeitplan nicht gefunden.');return;}
  D.bkEditId=String(job.id);
  D.bkEditBackupTargetId=String(job.options&&job.options.backupTargetId||'');
  D.bkEditOriginalTarget=String(job.ziel&&job.ziel.art==='gesamt'&&job.ziel.ordner||'');
  bkSetWert('dokBkLabel',job.label||'');
  bkSetWert('dokBkQuelle',job.quelle&&job.quelle.bereich||'alles');
  bkSetWert('dokBkFall',job.quelle&&job.quelle.caseId||'');
  bkSetWert('dokBkRhythmus',job.interval||'taeglich');
  bkSetWert('dokBkZeit',job.timeHhmm||'02:00');
  var days=String(job.weekdays||'').split(',');
  [].forEach.call(document.querySelectorAll('.dokBkTag'),function(x){x.checked=days.indexOf(String(x.value))>=0;});
  if(job.interval==='monatlich')bkSetWert('dokBkMonatstag',days[0]||'1');
  bkSetWert('dokBkZielArt',job.ziel&&job.ziel.art||'gesamt');
  bkSetWert('dokBkOrdner',job.ziel&&job.ziel.ordner||'');
  bkSetWert('dokBkMount',job.ziel&&job.ziel.mountId||'');
  bkSetWert('dokBkUnter',job.ziel&&job.ziel.unterordner||'');
  var opt=job.options||{};
  var retention=opt.retention||{},capacity=opt.capacity||{},retry=opt.retry||{},alert=opt.alert||{};
  var offsite=opt.offsite||{},heartbeat=opt.heartbeat||{};
  bkSetHaken('dokBkLocalEncrypted',opt.localTargetEncryptedAttested);
  var klappe=el('dokBkExperten');if(klappe)klappe.open=true;
  bkSetHaken('dokBkRetention',retention.enabled);
  bkSetWert('dokBkDaily',retention.daily===undefined?14:retention.daily);
  bkSetWert('dokBkMonthly',retention.monthly===undefined?12:retention.monthly);
  bkSetWert('dokBkYearly',retention.yearly===undefined?10:retention.yearly);
  bkSetWert('dokBkDiagnostic',retention.diagnostic===undefined?6:retention.diagnostic);
  bkSetWert('dokBkMinFree',retention.minFreeGb===undefined?10:retention.minFreeGb);
  bkSetWert('dokBkWarningPercent',capacity.warningPercent===undefined?15:capacity.warningPercent);
  bkSetWert('dokBkConsistency',opt.consistencyRetries===undefined?2:opt.consistencyRetries);
  bkSetWert('dokBkRetries',retry.maxRetries===undefined?2:retry.maxRetries);
  bkSetWert('dokBkBackoff',Array.isArray(retry.backoffMinutes)?retry.backoffMinutes.join(','):'5,30');
  bkSetWert('dokBkTimeout',opt.timeoutMinutes===undefined?180:opt.timeoutMinutes);
  bkSetWert('dokBkOverdue',opt.overdueHours===undefined?36:opt.overdueHours);
  bkSetHaken('dokBkCatchUp',opt.catchUp!==false);
  bkSetHaken('dokBkAlertEmail',alert.email!==false);
  bkSetWert('dokBkAlertRepeat',alert.repeatHours===undefined?24:alert.repeatHours);
  bkSetHaken('dokBkOffsite',offsite.enabled);
  bkSetWert('dokBkOffsiteRepo',offsite.repository||'');
  bkSetWert('dokBkOffsitePasswordFile',offsite.passwordFile||'');
  bkSetWert('dokBkOffsiteTag',offsite.tag||'betreuungsbuero');
  bkSetWert('dokBkOffsiteMaxPending',offsite.maxPending===undefined?14:offsite.maxPending);
  bkSetWert('dokBkOffsiteCheckDays',offsite.checkDays===undefined?7:offsite.checkDays);
  bkSetWert('dokBkOffsiteReadSlices',offsite.readSlices===undefined?7:offsite.readSlices);
  bkSetHaken('dokBkOffsiteImmutable',offsite.immutableAttested);
  bkSetHaken('dokBkOffsiteLifecycle',offsite.lifecycleAttested);
  bkSetHaken('dokBkHeartbeat',heartbeat.enabled);
  bkSetWert('dokBkHeartbeatUrl',heartbeat.url||'');
  bkSetWert('dokBkHeartbeatSecretFile',heartbeat.secretFile||'');
  bkSetWert('dokBkHeartbeatTimeout',heartbeat.timeoutMs===undefined?10000:heartbeat.timeoutMs);
  var title=el('dokBkFormTitel');if(title)title.textContent='Zeitplan bearbeiten: '+String(job.label||'');
  var save=el('dokBkSpeichern');if(save)save.textContent='Änderungen speichern';
  var cancel=el('dokBkAbbrechen');if(cancel)cancel.style.display='';
  var preflight=el('dokBkPreflight');if(preflight)preflight.innerHTML='';
  __dok.bkFeldWechsel();
  if(!nichtScrollen){var form=el('dokBkForm');if(form&&form.scrollIntoView)form.scrollIntoView({behavior:'smooth',block:'start'});}
};
__dok.bkBearbeitenAbbrechen=function(){
  D.bkEditId='';D.bkEditBackupTargetId='';D.bkEditOriginalTarget='';
  __dok.bkLaden();
};
function bkPreflightHTML(result){
  result=result||{};
  var target=result.target||{},files=result.files||{},notification=result.notification||{},capacity=result.capacity||null;
  var readiness=result.readiness||{},recovery=result.recovery||{},remote=result.remote||{};
  var rows=[];
  rows.push(bkSchutzChip(readiness.localReady?'Lokaler Aufnahmeweg bereit':'Lokaler Aufnahmeweg unvollständig',!!readiness.localReady));
  rows.push(bkSchutzChip(readiness.recoveryReady
    ?'Recovery-Doppelabbild aktuell'+(recovery.key&&recovery.key.fingerprint?' ('+recovery.key.fingerprint+')':'')
    :'Recovery-Key oder Doppelabbild unvollständig',!!readiness.recoveryReady));
  rows.push(bkSchutzChip(readiness.remoteReady?'Remote-Repository lesbar':'Remote-Repository nicht vollständig geprüft/lesbar',!!readiness.remoteReady));
  rows.push(bkSchutzChip(readiness.protectionAttested?'Schutzmaßnahmen bestätigt':'Schutzmaßnahmen nicht vollständig bestätigt',!!readiness.protectionAttested));
  if(remote.maintenance&&remote.maintenance.required){
    rows.push(bkSchutzChip(remote.maintenance.ok
      ?'Getrennte Offsite-Wartung aktuell'
      :'Offsite-Wartung: '+(remote.maintenance.message||remote.maintenance.code||'Statusbeleg fehlt'),
    !!remote.maintenance.ok));
  }
  rows.push(bkSchutzChip(target.markerValid&&target.targetMatches
    ?'Zielmarke gültig'+(target.targetId?' ('+target.targetId+')':'')
    :(target.error||(!target.targetMatches?'TARGET_ID passt nicht zum Zeitplan':'Zielmarke fehlt oder ist ungültig')),
  !!(target.markerValid&&target.targetMatches)));
  if(files.offsitePassword&&files.offsitePassword.configured){
    rows.push(bkSchutzChip(files.offsitePassword.valid?'restic-Passwortdatei geschützt':'restic-Passwortdatei: '+(files.offsitePassword.error||'ungültig'),!!files.offsitePassword.valid));
  }
  if(files.heartbeatSecret&&files.heartbeatSecret.configured){
    rows.push(bkSchutzChip(files.heartbeatSecret.valid?'Heartbeat-Secret geschützt':'Heartbeat-Secret: '+(files.heartbeatSecret.error||'ungültig'),!!files.heartbeatSecret.valid));
  }
  if(notification.enabled){
    rows.push(bkSchutzChip(notification.configured&&notification.valid
      ?'Warnmail bereit'+(notification.recipient?' ('+notification.recipient+')':'')
      :'Warnmail: '+(notification.error||'Systemmail oder Admin-Empfänger nicht vollständig konfiguriert'),
    !!(notification.configured&&notification.valid)));
  }else rows.push(bkSchutzChip('Warnmail im Zeitplan ausgeschaltet',false));
  if(capacity){
    var capText=capacity.error||('frei '+bkBytesFmt(capacity.freeBytes)+' / '+(Number(capacity.freePercent)||0).toFixed(1).replace('.',',')+' %; Mindestreserve '+bkBytesFmt(capacity.minimumBytes)+' / '+Number(capacity.minimumPercent||0)+' %');
    rows.push(bkSchutzChip('Kapazität: '+capText,!!capacity.sufficient));
  }
  var warnings=(result.warnings||[]).map(function(w){return esc(String(w||'Unbekannte Warnung'));});
  return '<div style="border:1px solid '+(result.technicalReady&&result.protectionComplete?'#b9dec4':'#e5c58a')+';border-radius:8px;padding:8px;margin-top:7px;font-size:12px">'
    +'<b>'+(result.technicalReady?'Technische Vorprüfung bestanden':'Technische Voraussetzungen unvollständig')+' · '
    +(result.protectionComplete?'Schutz vollständig':'Schutzkonfiguration unvollständig')+'</b>'
    +'<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">'+rows.join('')+'</div>'
    +(warnings.length?'<details open style="margin-top:6px"><summary style="cursor:pointer">'+warnings.length+' Hinweis'+(warnings.length===1?'':'e')+'</summary><ul style="margin:4px 0 0 18px;padding:0"><li>'+warnings.join('</li><li>')+'</li></ul></details>':'')
    +'</div>';
}
function bkBytesFmt(bytes){
  var n=Number(bytes)||0;
  if(n>=1073741824)return (Math.round(n/107374182.4)/10).toLocaleString('de-DE')+' GB';
  return grFmt(n);
}
__dok.bkVorpruefung=async function(jobId){
  var box=el('dokBkPreflight');
  if(box)box.innerHTML='<div class="dok-lade" style="margin-top:7px">Sicherungsziel und Schutz werden geprüft …</div>';
  try{
    var payload;
    if(jobId)payload={jobId:String(jobId)};
    else{
      var body=bkJobBody();
      if(!body.ziel||body.ziel.art!=='gesamt')throw new Error('Die Vorprüfung gilt nur für eine Gesamtsicherung.');
      payload={ziel:body.ziel,options:body.options};
    }
    var result=await api('/backup-preflight',{method:'POST',body:payload});
    if(box)box.innerHTML=bkPreflightHTML(result);
    T(result.technicalReady&&result.protectionComplete?'Vorprüfung vollständig bestanden.':'Vorprüfung abgeschlossen – Hinweise bitte beachten.');
    return result;
  }catch(e){
    if(box)box.innerHTML='<div style="color:#a63a3a;font-size:12px;margin-top:7px">'+esc(e.message)+'</div>';
    T(e.message);
    return null;
  }
};
__dok.bkZielInitialisieren=async function(){
  var body=bkJobBody();
  if(!body.ziel||body.ziel.art!=='gesamt'){T('Eine Zielmarke ist nur für die Gesamtsicherung erforderlich.');return;}
  var ordner=String(body.ziel.ordner||'').trim();
  if(!ordner){T('Bitte zuerst den absoluten Zielordner angeben.');return;}
  if(!confirm('Zielmarke für diesen Sicherungsordner anlegen?\n\n'+ordner+'\n\nDie Software legt ausschließlich die geschützte Datei .betreuungsbuero-backup-ziel an. Eine vorhandene ungültige oder beschädigte Marke wird nicht überschrieben.'))return;
  try{
    var result=await api('/backup-target/initialize',{method:'POST',body:{ordner:ordner,confirm:true}});
    T(result.created?'Zielmarke sicher angelegt.':'Die gültige Zielmarke war bereits vorhanden.');
    await __dok.bkVorpruefung();
  }catch(e){T(e.message);var box=el('dokBkPreflight');if(box)box.innerHTML='<div style="color:#a63a3a;font-size:12px;margin-top:7px">'+esc(e.message)+'</div>';}
};
__dok.bkNeu=async function(){
  var body=bkJobBody();
  var id=String(D.bkEditId||'');
  try{
    await api('/backup-jobs'+(id?'/'+encodeURIComponent(id):''),{method:id?'PATCH':'POST',body:body});
    T(id?'Zeitplan geändert; die Laufhistorie bleibt erhalten.':'Zeitplan angelegt und aktiviert.');
    D.bkEditId='';D.bkEditBackupTargetId='';D.bkEditOriginalTarget='';
    __dok.bkLaden();
    if(window.__dokSettingsIndikator)window.__dokSettingsIndikator();
  }catch(e){T(e.message);}
};
__dok.bkToggle=async function(id,an){
  try{await api('/backup-jobs/'+encodeURIComponent(id),{method:'PATCH',body:{enabled:an}});__dok.bkLaden();}catch(e){T(e.message);}
};
__dok.bkLauf=async function(id){
  try{
    await api('/backup-jobs/'+encodeURIComponent(id)+'/run',{method:'POST',body:{}});
    T('Sicherungslauf gestartet - das Ergebnis erscheint gleich in der Liste.');
    setTimeout(function(){__dok.bkLaden();},2500);setTimeout(function(){__dok.bkLaden();},9000);
  }catch(e){T(e.message);}
};
__dok.bkLoeschen=async function(id){
  if(!confirm('Diesen Sicherungs-Zeitplan löschen? Bereits erstellte Sicherungen bleiben unberührt.'))return;
  try{
    await api('/backup-jobs/'+encodeURIComponent(id),{method:'DELETE'});
    if(String(D.bkEditId||'')===String(id)){D.bkEditId='';D.bkEditBackupTargetId='';D.bkEditOriginalTarget='';}
    __dok.bkLaden();
  }catch(e){T(e.message);}
};
function bkBacklogDialog(id){
  return new Promise(function(resolve){
    var vorhanden=el('dokBkBacklogDialog');if(vorhanden)vorhanden.remove();
    var phrase='BACKLOG VERLASSEN '+String(id);
    var wrap=document.createElement('div');
    wrap.id='dokBkBacklogDialog';
    wrap.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(15,32,48,.55);display:flex;align-items:center;justify-content:center;padding:18px';
    wrap.innerHTML='<div role="dialog" aria-modal="true" aria-labelledby="dokBkBacklogTitel" style="background:#fff;border-radius:12px;box-shadow:0 14px 50px rgba(0,0,0,.28);width:min(620px,96vw);padding:18px;color:#24384a">'
      +'<h3 id="dokBkBacklogTitel" style="margin:0 0 8px">Verlorenes Sicherungsziel kontrolliert verlassen</h3>'
      +'<p style="font-size:12.5px;margin:0 0 10px">Nur verwenden, wenn das frühere Ziel oder Offsite-Profil dauerhaft nicht mehr erreichbar ist. Der Zeitplan wird dauerhaft pausiert und als Eigentümer seiner Sicherungslinie behalten. Lokale Generationen werden <b>nicht gelöscht</b>; offene Sidecars werden als aufgegeben gekennzeichnet und erst später nach den kontrollierten Aufbewahrungsregeln behandelt.</p>'
      +'<label style="display:block;font-size:12px;font-weight:600">Begründung (10–500 Zeichen)<textarea id="dokBkBacklogGrund" maxlength="500" style="display:block;width:100%;min-height:70px;box-sizing:border-box;margin-top:4px"></textarea></label>'
      +'<label style="display:block;font-size:12px;font-weight:600;margin-top:9px">Bestätigungsphrase<input id="dokBkBacklogPhrase" autocomplete="off" spellcheck="false" placeholder="'+esc(phrase)+'" style="display:block;width:100%;box-sizing:border-box;margin-top:4px"></label>'
      +'<label style="display:block;font-size:12px;font-weight:600;margin-top:9px">Aktuelles Admin-Kennwort<input id="dokBkBacklogPassword" type="password" autocomplete="current-password" style="display:block;width:100%;box-sizing:border-box;margin-top:4px"></label>'
      +'<div style="display:flex;justify-content:flex-end;gap:7px;margin-top:14px"><button type="button" class="dok-btn" id="dokBkBacklogCancel">Abbrechen</button><button type="button" class="dok-btn pri" id="dokBkBacklogOk">Angaben prüfen</button></div></div>';
    document.body.appendChild(wrap);
    function fertig(value){wrap.remove();resolve(value);}
    el('dokBkBacklogCancel').onclick=function(){fertig(null);};
    el('dokBkBacklogOk').onclick=function(){
      fertig({reason:(el('dokBkBacklogGrund')||{}).value||'',confirmation:(el('dokBkBacklogPhrase')||{}).value||'',adminPassword:(el('dokBkBacklogPassword')||{}).value||''});
    };
    wrap.addEventListener('keydown',function(event){if(event.key==='Escape')fertig(null);});
    setTimeout(function(){var feld=el('dokBkBacklogGrund');if(feld)feld.focus();},0);
  });
}
__dok.bkBacklogVerlassen=async function(id){
  var phrase='BACKLOG VERLASSEN '+String(id);
  var eingabe=await bkBacklogDialog(id);
  if(!eingabe)return;
  if(eingabe.confirmation!==phrase){T('Bestätigungsphrase stimmt nicht. Es wurde nichts geändert.');return;}
  if(!confirm('Letzte Bestätigung: Der Zeitplan wird dauerhaft pausiert und als Eigentümer seiner Sicherungslinie behalten. Lokale Sicherungsgenerationen bleiben erhalten; offene Rückstandsmarkierungen werden kontrolliert als aufgegeben gekennzeichnet. Fortfahren?'))return;
  try{
    var result=await api('/backup-jobs/'+encodeURIComponent(id)+'/abandon-backlog',{method:'POST',body:{
      confirmation:phrase,reason:String(eingabe.reason||''),adminPassword:String(eingabe.adminPassword||''),
      snapshotsRemainAcknowledged:true
    }});
    T(result&&result.retainedAsLineage?'Sicherungslinie kontrolliert pausiert; der Eigentümer und alle lokalen Generationen bleiben erhalten.':'Administrative Klärung abgeschlossen.');
    if(String(D.bkEditId||'')===String(id)){D.bkEditId='';D.bkEditBackupTargetId='';D.bkEditOriginalTarget='';}
    await __dok.bkLaden();
  }catch(e){T((e&&e.message)||String(e));}
};
/* WebDAV-Zugang (D7): eigener Zugang je Nutzer; das Passwort ist nur EINMAL sichtbar. */
__dok.wdLaden=async function(){
  var ziel=el('dokWdBereich');if(!ziel)return;
  try{
    var r=await api('/webdav-zugang');
    var url=location.origin+(r.pfad||'/webdav/');
    var h='<div class="dok-mntrow" style="border-bottom:0;padding:2px 0"><b style="font-family:ui-monospace,monospace" title="'+esc(url)+'">'+esc(url)+'</b>'
      +'<button class="dok-btn" onclick="__dok.wdKopieren(\''+jsn(url)+'\')">Kopieren</button></div>'
      +'<div style="font-size:12.5px;margin:2px 0 6px">Benutzername: <b>'+esc(r.username||'')+'</b></div>';
    if(r.tokens.length){
      r.tokens.forEach(function(tk){
        h+='<div class="dok-mntrow"><b>'+esc(tk.label||'App-Passwort')+'</b>'
          +'<span class="dok-chip">seit '+esc(datumFmt(tk.createdAt))+(tk.lastUsedAt?' · zuletzt '+esc(datumFmt(tk.lastUsedAt)):' · noch nie benutzt')+'</span>'
          +'<button class="dok-btn" style="color:#a63a3a;border-color:#eebcbc" onclick="__dok.wdWiderruf(\''+jsn(tk.id)+'\')">Widerrufen</button></div>';
      });
    }else{
      h+='<p style="color:#5a6b7a;font-size:12.5px;margin:4px 0">Noch kein App-Passwort - eines erzeugen und im ⌘K-Dialog verwenden.</p>';
    }
    h+='<div id="dokWdNeu"></div>'
      +'<button class="dok-btn pri" style="margin-top:6px" onclick="__dok.wdNeu()">Neues App-Passwort erzeugen</button>'
      +'<p style="color:#5a6b7a;font-size:12px;margin:8px 0 0"><b>Finder:</b> „Gehe zu" → „Mit Server verbinden" (⌘K) → Adresse einfügen · <b>Windows:</b> „Netzlaufwerk verbinden". Gelöschtes wandert in den Papierkorb des Moduls (30 Tage wiederherstellbar).</p>';
    ziel.innerHTML=h;
  }catch(e){
    ziel.innerHTML='<p style="color:#8a5a2b;font-size:12.5px">'+(e.status===404?'Die Freigabe erscheint nach dem nächsten Server-Neustart.':esc(e.message))+'</p>';
  }
};
__dok.wdNeu=async function(){
  var label=prompt('Bezeichnung für dieses App-Passwort (z. B. „MacBook Büro"):','');
  if(label===null)return;
  try{
    var r=await api('/webdav-zugang',{method:'POST',body:{label:label}});
    await __dok.wdLaden();
    var box=el('dokWdNeu');
    if(box)box.innerHTML='<div class="dok-karte" style="background:#fffbe9;border-color:#e5c453;margin:8px 0"><b>Neues App-Passwort - es wird nur JETZT angezeigt:</b>'
      +'<div class="dok-mntrow" style="border-bottom:0"><b style="font-family:ui-monospace,monospace;font-size:15px">'+esc(r.passwort)+'</b>'
      +'<button class="dok-btn" onclick="__dok.wdKopieren(\''+jsn(r.passwort)+'\')">Kopieren</button></div></div>';
  }catch(e){T(e.message);}
};
__dok.wdWiderruf=async function(id){
  if(!confirm('App-Passwort widerrufen? Verbundene Netzlaufwerke verlieren sofort den Zugang.'))return;
  try{await api('/webdav-zugang/'+encodeURIComponent(id),{method:'DELETE'});await __dok.wdLaden();T('App-Passwort widerrufen.');}catch(e){T(e.message);}
};
__dok.wdKopieren=async function(text){
  try{await navigator.clipboard.writeText(text);T('Kopiert.');}
  catch(_e){prompt('Zum Kopieren (⌘C):',text);}
};
function mntListeHTML(darf){
  if(!D.mounts.length)return '<p style="color:#5a6b7a">Noch keine Verbindungen.</p>';
  var h='';
  D.mounts.forEach(function(m){
    h+='<div class="dok-mntrow"><b title="'+esc(m.kind==='webdav'?m.url:m.path)+'">'+esc(m.label)+'</b>'
      +'<span class="dok-chip">'+(m.kind==='webdav'?'WebDAV/Nextcloud':'lokaler Ordner')+'</span>'
      +'<button class="dok-btn" onclick="__dok.mntTesten(\''+jsn(m.id)+'\')">Testen</button>'
      +(darf?'<button class="dok-btn" style="color:#a63a3a;border-color:#eebcbc" onclick="__dok.mntLoeschen(\''+jsn(m.id)+'\')">Entfernen</button>':'')
      +'</div>';
  });
  return h;
}
function mntFormulareHTML(){
  return '<div class="dok-mform">'
    +'<input class="voll" id="dokMwLabel" placeholder="Bezeichnung (z. B. Nextcloud Kanzlei)">'
    +'<input class="voll" id="dokMwUrl" placeholder="https://cloud.example.de/remote.php/dav/files/BENUTZER/">'
    +'<input id="dokMwUser" placeholder="Benutzer">'
    +'<input id="dokMwPass" type="password" placeholder="App-Passwort">'
    +'<button class="dok-btn pri voll" onclick="__dok.mntAnlegen(\'webdav\')">WebDAV/Nextcloud verbinden</button>'
    +'</div>'
    +'<div class="dok-mform" style="margin-top:12px">'
    +'<input id="dokMlLabel" placeholder="Bezeichnung (z. B. iCloud Drive)">'
    +'<input id="dokMlPfad" placeholder="/Users/name/Library/Mobile Documents/com~apple~CloudDocs">'
    +'<button class="dok-btn pri voll" onclick="__dok.mntAnlegen(\'localdir\')">Lokalen Ordner verbinden</button>'
    +'<p class="voll" style="margin:2px 0 0;color:#5a6b7a;font-size:12px">Vollständigen Pfad angeben (kein ~). iCloud: Dateien müssen auf diesem Mac lokal geladen sein.</p>'
    +'</div>';
}
__dok.dlgZu=function(){var d=el('dokDlg');if(d)d.remove();if(window.__dokSettingsIndikator)window.__dokSettingsIndikator();};
__dok.cfgSpeichern=async function(){
  var storageRoot=String((el('dokCfgBase')||{}).value||'').trim();
  try{
    await api('/config',{method:'PUT',body:{storageRoot:storageRoot}});
    __dok.dlgZu();T('Zentrale Dokumentenspeicher-Wurzel gespeichert.');
  }catch(e){T(e.message);}
};

/* ---------- Echtzeit: Aenderungen anderer Fenster/Nutzer einspielen ---------- */
var rtTimer=null;
document.addEventListener('betreuung:office-event',function(e){
  try{
    if(!e.detail||e.detail.area!=='documents')return;
    if(!dokIstOffen()||D.suche)return;
    clearTimeout(rtTimer);
    rtTimer=setTimeout(function(){
      Promise.all([ladeBaum(),ladeListe()]).then(function(){if(dokIstOffen()&&!D.suche)render();}).catch(function(){});
    },500);
  }catch(_e){}
});

/* ============================ Ordner-Leseansicht (D4) ============================
   Alle Dokumente des aktuellen Ordners seitenweise UNTEREINANDER lesen (pdf.js von
   /ocr-assets, Bilder nativ, andere Typen als Platzhalter mit Download) + Anmerkungen
   (Kommentar-Pin, Markier-Rechteck, Freihand-Zeichnung) als SERVER-Datensaetze der
   D1-Annotations-API - nie ins Original gebrannt. "PDF mit Anmerkungen" erzeugt ueber
   die bereits eingebettete pdf-lib eine KOPIE mit eingezeichneten Overlays plus
   Anhangsseite mit den Kommentartexten. Spiegelordner sind lesbar, aber ohne
   Anmerkungswerkzeuge (Bearbeitung im Herkunftsmodul). Lazy: Dokumente laden erst beim
   Scrollen (IntersectionObserver), Seiten rendern erst nahe dem Sichtbereich. */
function eigenName(){var u=window.__currentUser||{};return String(u.displayName||u.username||'');}
function leseUrl(d){
  if(D.lese.quelle&&D.lese.quelle.mount){
    return '/api/documents/mounts/'+encodeURIComponent(D.lese.quelle.id)+'/file?pfad='+encodeURIComponent(d.id);
  }
  if(D.lese.quelle&&D.lese.quelle.spiegel){
    return '/api/documents/mirror/file?'+scopeQuery()+'&src='+encodeURIComponent(D.lese.quelle.src)+'&key='+encodeURIComponent(d.id)+(D.lese.quelle.sub?'&sub='+encodeURIComponent(D.lese.quelle.sub):'');
  }
  return '/api/documents/files/'+encodeURIComponent(d.id);
}
function leseDarfMalen(){return !(D.lese.quelle&&(D.lese.quelle.spiegel||D.lese.quelle.mount))&&darfSchreiben();}
__dok.leseAusSuche=async function(fileId,folderId,seite){
  await __dok.ordnerWahl(folderId||'');
  __dok.leseOeffnen(fileId,seite);
};
__dok.leseOeffnen=function(fileId,seite){
  var docs=(D.imKorb?[]:D.dateien).slice();
  if(!docs.length){T(D.imKorb?'Der Papierkorb hat keine Leseansicht.':'Dieser Ordner enthält keine Dokumente.');return;}
  var qName=D.imSpiegel?(((D.spiegelQuellen.find(function(q){return q.key===D.spSrc;})||{}).name)||'Modulordner'):'';
  D.lese={an:true,voll:false,docs:docs,aktiv:{},ann:{},pdf:{},werk:'hand',farbe:'#eab308',pw:640,io1:null,io2:null,
    chat:{open:false,msgs:[],busy:false,loading:false,cache:null},
    quelle:D.imMount?{mount:true,id:D.mntId}:(D.imSpiegel?{spiegel:true,src:D.spSrc,sub:D.spSub}:null),
    titel:D.imMount?(D.mntLabel+(D.mntTeile.length?' › '+D.mntTeile[D.mntTeile.length-1]:'')):(D.imSpiegel?qName+(D.spTeile.length?' › '+D.spTeile[D.spTeile.length-1].name:''):(D.ordner?ordnerName(D.ordner):'(Hauptordner)')),
    sprung:fileId?{fid:fileId,seite:seite||1}:null};
  docs.forEach(function(d){D.lese.aktiv[d.id]=true;});
  renderLese();
};
window.__dokOpenCaseFile=async function(caseId,fileId,area){
  if(!fileId)return;
  D.bereich=caseId?'case':area==='management'?'management':'office';D.caseId=String(caseId||'');D.ordner='';D.imKorb=false;D.imSpiegel=false;D.imMount=false;
  await window.openDokumenteModal();
  try{
    var all=(await api('/ordner-dateien?area='+encodeURIComponent(D.bereich)+'&caseId='+encodeURIComponent(D.caseId))).files||[];
    var target=all.find(function(file){return String(file.id)===String(fileId);});
    if(!target)throw new Error('Dokument nicht gefunden.');
    D.dateien=[target];
    D.fokus=target.id;
    __dok.leseOeffnen(target.id,1);
  }catch(error){T(error.message||'Dokument konnte nicht geöffnet werden.');}
};
__dok.leseZurueck=async function(){
  try{
    if(D.lese.io1)D.lese.io1.disconnect();
    if(D.lese.io2)D.lese.io2.disconnect();
    for(var k in (D.lese.pdf||{})){try{D.lese.pdf[k].destroy();}catch(_e){}}
  }catch(_e){}
  D.lese={an:false};
  try{await ladeBaum();await ladeListe();}catch(_e){}
  render();
};
function leseVollbildButtonHTML(){
  var an=!!(D.lese&&D.lese.voll);
  return '<button type="button" id="dokLeseVollbildBtn" class="dok-btn dok-vollbild'+(an?' an':'')+'" aria-pressed="'+(an?'true':'false')+'" title="'+(an?'Vollbildansicht beenden (Esc)':'Vollbildansicht')+'" onclick="__dok.leseVollbild()">'+I(an?'vollzu':'voll')+'</button>';
}
function leseVollbildSync(){
  var L=D.lese;if(!L||!L.an)return;
  var root=document.querySelector('#modalBody>.dok-lese'),btn=el('dokLeseVollbildBtn'),an=!!L.voll;
  if(root)root.classList.toggle('dok-lvoll',an);
  if(btn){
    btn.classList.toggle('an',an);
    btn.setAttribute('aria-pressed',an?'true':'false');
    btn.title=an?'Vollbildansicht beenden (Esc)':'Vollbildansicht';
    btn.innerHTML=I(an?'vollzu':'voll');
  }
}
__dok.leseVollbild=function(){
  if(!D.lese||!D.lese.an)return;
  D.lese.voll=!D.lese.voll;
  leseVollbildSync();
};
function renderLese(){
 try{
  var mt=el('modalTitle');if(mt)mt.textContent='Datei-Explorer · Leseansicht';
  var L=D.lese, malen=leseDarfMalen();
  var seitenGesamt=L.docs.reduce(function(a,d){return a+(+d.pages||1);},0);
  var h='<div class="dok-lese'+(L.voll?' dok-lvoll':'')+'">';
  h+='<div class="dok-ldocs" id="dokLdocs">'+ldocsHTML()+'</div>';
  h+='<div class="dok-lmitte"><div class="dok-lkopf">'
    +'<button class="dok-btn" onclick="__dok.leseZurueck()">‹ Explorer</button>'
    +'<span class="titel">'+esc(L.titel)+'</span>'
    +'<span class="sub">'+L.docs.length+' Dokument'+(L.docs.length===1?'':'e')+' · '+seitenGesamt+' Seite'+(seitenGesamt===1?'':'n')
    +(L.quelle&&L.quelle.spiegel?' · Modulordner (nur Lesen)':'')+(L.quelle&&L.quelle.mount?' · Verbindung (nur Lesen)':'')+'</span>'
    +'<span class="dok-werkzeuggruppe" aria-label="Anmerkungswerkzeuge">'
    +werkzeugHTML('hand','Hand','Blättern, nichts ändern',malen)
    +werkzeugHTML('kommentar','Kommentar','Klick auf die Seite setzt einen Kommentar-Pin',malen)
    +werkzeugHTML('marker','Markieren','Bereich auf der Seite aufziehen',malen)
    +werkzeugHTML('stift','Zeichnen','Freihand auf der Seite zeichnen',malen)
    +werkzeugHTML('sig','Signatur','Gespeicherte Unterschrift einfügen - Werkzeug wählen, dann in die Seite klicken',malen)
    +werkzeugHTML('form','Formen','Kasten, Kreis, Dreieck, Pfeil oder Linie aufziehen',malen)
    +'</span>'
    +'<span style="margin-left:auto;display:inline-flex;gap:6px;align-items:center;white-space:nowrap">'
    +'<span id="dokWerkExtra" style="display:inline-flex;gap:6px;align-items:center"></span>'
    +leseVollbildButtonHTML()
    +'<button class="dok-btn" title="Verkleinern" onclick="__dok.leseZoom(-80)">−</button>'
    +'<button class="dok-btn" title="Vergrößern" onclick="__dok.leseZoom(80)">＋</button>'
    +'</span>'
    +'</div>'
    +'<div class="dok-lauf2" id="dokLauf2" data-werk="'+esc(L.werk)+'" style="--dokpw:'+L.pw+'px">'+docContainerHTML()+'</div>'
    +'<div class="dok-lai-host" id="dokLeseAiHost"></div></div>';
  h+='<div class="dok-lnotizen"><div class="dok-nth">Anmerkungen in diesem Ordner</div><div id="dokNotizen"></div></div>';
  h+='</div>';
  el('modalBody').innerHTML=h;
  notizenRendern();
  leseChatRender();
  werkExtraSync();
  var lauf=el('dokLauf2');
  L.io1=new IntersectionObserver(function(eintraege){
    eintraege.forEach(function(e){if(e.isIntersecting)docLaden(e.target.getAttribute('data-fid'));});
  },{root:lauf,rootMargin:'800px'});
  L.io2=new IntersectionObserver(function(eintraege){
    eintraege.forEach(function(e){if(e.isIntersecting)seiteRendern(e.target);});
  },{root:lauf,rootMargin:'500px'});
  L.docs.forEach(function(d){var c=el('dokDoc_'+slug(d.id));if(c)L.io1.observe(c);});
  if(L.sprung){var z=el('dokDoc_'+slug(L.sprung.fid));if(z)z.scrollIntoView();}
 }catch(e){T('Leseansicht: '+((e&&e.message)||String(e)));}
}
function werkzeugHTML(w,label,tip,malen){
  var ic={form:'raster',sig:'stift',hand:'hand',kommentar:'chat',marker:'merk',stift:'stift'}[w];
  var aktivierbar=(w==='hand')||malen;
  return '<button class="dok-btn'+(D.lese.werk===w?' an':'')+'" '+(aktivierbar?'':'disabled ')
    +'title="'+esc(aktivierbar?tip:'Live-Sicht/Leserecht: Anmerkungen nur im Dokumentenspeicher mit Schreibrecht')+'"'
    +' onclick="__dok.leseWerk(\''+w+'\')">'+I(ic)+label+'</button>';
}
function farbHTML(f){
  return '<span class="dok-farb'+(D.lese.farbe===f?' an':'')+'" style="background:'+f+'" title="Farbe" onclick="__dok.leseFarbe(\''+f+'\')"></span>';
}
function ldocsHTML(){
  var h='<div class="dok-nth">Dokumente im Ordner</div>';
  h+='<div style="display:flex;gap:6px;justify-content:flex-end;align-items:center;padding:0 2px 6px"><a style="font-size:11px;color:#5a6b7a;cursor:pointer" onclick="__dok.leseDocAlle(true)">alle auswählen</a><span style="font-size:11px;color:#c6d2dc">·</span><a style="font-size:11px;color:#5a6b7a;cursor:pointer" onclick="__dok.leseDocAlle(false)">alle abwählen</a></div>';
  D.lese.docs.forEach(function(d,i){
    h+='<div class="dok-ld" onclick="var e=el(\'dokDoc_'+slug(d.id)+'\');if(e)e.scrollIntoView();">'+'<label style="float:right;margin-left:8px" title="Dokument in der Ansicht und im KI-Chat aktivieren oder deaktivieren" onclick="event.stopPropagation()"><input type="checkbox" '+(D.lese.aktiv[d.id]!==false?'checked ':'')+'onchange="__dok.leseDocAn(&quot;'+esc(d.id)+'&quot;,this.checked)"></label>'+'<b>'+(i+1)+'. '+esc(d.name)+'</b><small id="dokLdInfo_'+slug(d.id)+'">'+(d.pages?d.pages+' Seite'+(d.pages===1?'':'n'):esc(grFmt(d.size)))+'</small></div>';
  });
  return h;
}
function docContainerHTML(){
  var h='';
  D.lese.docs.forEach(function(d,i){
    var typ=typVon(d.name,d.mimeType);
    var exportOk=(typ==='pdf')&&!(D.lese.quelle&&(D.lese.quelle.spiegel||D.lese.quelle.mount));
    h+='<div id="dokDoc_'+slug(d.id)+'" data-fid="'+esc(d.id)+'">'
      +'<div class="dok-doksep"><b>Dokument '+(i+1)+' von '+D.lese.docs.length+':</b> <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px">'+esc(d.name)+'</span>'
      +(exportOk?'<button class="dok-btn" title="Kopie des PDFs mit eingezeichneten Anmerkungen + Anhangsseite herunterladen - das Original bleibt unverändert" onclick="__dok.leseExport(\''+jsn(d.id)+'\')">'+I('runter')+'PDF mit Anmerkungen</button>':'')
      +'<small id="dokDocInfo_'+slug(d.id)+'">'+(d.pages?d.pages+' Seite'+(d.pages===1?'':'n'):'')+'</small></div>'
      +'<div class="dok-dbody" id="dokBody_'+slug(d.id)+'" data-status="leer"><div class="dok-lade" style="justify-content:center;padding:26px 0">Wird beim Scrollen geladen …</div></div>'
      +'</div>';
  });
  return h;
}
async function docLaden(fid){
  var L=D.lese;if(!L.an)return;
  var body=el('dokBody_'+slug(fid));
  if(!body||body.dataset.status!=='leer')return;
  /* Der frühere Demo-Kurzschluss steht hier NICHT mehr: Er stammte aus der Zeit, als die
     Beispieldateien keinen Inhalt hatten, und verhinderte danach das Laden der inzwischen
     echten Vorführ-PDFs (Nutzerfund 30.08.: „wieso kann ich diese Dokumente nicht lesen?").
     Die Vorführung durchläuft jetzt denselben Weg wie der Echtbetrieb - __dokDemoFetch
     liefert das PDF. */
  body.dataset.status='laedt';
  body.innerHTML='<div class="dok-lade" style="justify-content:center;padding:26px 0">'+I('uhr')+' Dokument wird geladen …</div>';
  var d=L.docs.find(function(x){return x.id===fid;});
  if(!d){body.dataset.status='fehler';return;}
  try{
    if(!(L.quelle&&L.quelle.spiegel))annLaden(fid);
    var typ=typVon(d.name,d.mimeType);
    if(typ==='img'){
      var res=await fetch(leseUrl(d),{credentials:'same-origin'});
      if(!res.ok)throw new Error('Datei nicht ladbar ('+res.status+')');
      var url=URL.createObjectURL(await res.blob());
      body.innerHTML='';
      var wrap=seiteWrapBauen(fid,1,0);
      var img=document.createElement('img');
      img.src=url;img.alt=d.name;
      img.onload=function(){wrap.style.height='auto';};
      wrap.insertBefore(img,wrap.firstChild);
      wrap.dataset.done='1';
      body.appendChild(wrap);
      overlayRendern(fid,1);
      body.dataset.status='fertig';
      sprungPruefen(fid);
      return;
    }
    if(typ==='video'||typ==='audio'){
      body.innerHTML='';
      var wrapM=seiteWrapBauen(fid,1,1.2);
      wrapM.style.height='auto';
      wrapM.dataset.done='1';
      wrapM.innerHTML='<div class="dok-platz" style="padding:16px">'
        +(typ==='video'?'<video src="'+leseUrl(d)+'" controls preload="metadata" style="max-width:100%;max-height:62vh;border-radius:8px;background:#000"></video>'
                       :'<audio src="'+leseUrl(d)+'" controls preload="metadata" style="width:92%"></audio>')
        +'<div><b>'+esc(d.name)+'</b></div></div>';
      body.appendChild(wrapM);
      body.dataset.status='fertig';
      sprungPruefen(fid);
      return;
    }
    if(typ!=='pdf'){
      body.innerHTML='';
      var wrapS=seiteWrapBauen(fid,1,1.2);
      wrapS.style.height='auto';
      wrapS.dataset.done='1';
      wrapS.innerHTML='<div class="dok-platz">'+I('buch')
        +'<div><b>'+esc(d.name)+'</b><br>Für diesen Dateityp gibt es keine Seitenansicht.</div>'
        +'<button class="dok-btn" onclick="__dok.herunterladen(\''+jsn(d.id)+'\')">'+I('runter')+'Herunterladen</button></div>';
      body.appendChild(wrapS);
      body.dataset.status='fertig';
      sprungPruefen(fid);
      return;
    }
    var res2=await fetch(leseUrl(d),{credentials:'same-origin'});
    if(!res2.ok)throw new Error('Datei nicht ladbar ('+res2.status+')');
    var pdfjs=await pdfjsSicher();
    var doc=await pdfjs.getDocument({data:new Uint8Array(await res2.arrayBuffer())}).promise;
    if(!D.lese.an){try{doc.destroy();}catch(_e){}return;}
    L.pdf[fid]=doc;
    body.innerHTML='';
    for(var s=1;s<=doc.numPages;s++){
      var seite=await doc.getPage(s);
      var vp=seite.getViewport({scale:1});
      var wrap2=seiteWrapBauen(fid,s,vp.height/vp.width);
      body.appendChild(wrap2);
      L.io2.observe(wrap2);
    }
    var info=el('dokDocInfo_'+slug(fid));if(info)info.textContent=doc.numPages+' Seite'+(doc.numPages===1?'':'n');
    var info2=el('dokLdInfo_'+slug(fid));if(info2)info2.textContent=doc.numPages+' Seite'+(doc.numPages===1?'':'n');
    body.dataset.status='fertig';
    if(!d.pages||d.pages!==doc.numPages){
      d.pages=doc.numPages;
      if(!(L.quelle&&L.quelle.spiegel)&&darfSchreiben()){
        api('/files/'+encodeURIComponent(fid),{method:'PATCH',body:{pages:doc.numPages}}).catch(function(){});
      }
    }
    sprungPruefen(fid);
  }catch(e){
    body.dataset.status='fehler';
    body.innerHTML='<div class="dok-platz">Dokument konnte nicht geladen werden:<br>'+esc(e.message)+'</div>';
  }
}
function seiteWrapBauen(fid,nr,ratio){
  var wrap=document.createElement('div');
  wrap.className='dok-swrap';
  wrap.id='dokSeite_'+slug(fid)+'_'+nr;
  wrap.setAttribute('data-fid',fid);
  wrap.setAttribute('data-page',String(nr));
  wrap.setAttribute('data-ratio',String(ratio||0));
  if(ratio)wrap.style.height=Math.round(D.lese.pw*ratio)+'px';
  var snr=document.createElement('span');snr.className='snr';snr.textContent='Seite '+nr;
  wrap.appendChild(snr);
  wrap.addEventListener('pointerdown',function(ev){leseDown(ev,wrap);});
  return wrap;
}
async function seiteRendern(wrap){
  var L=D.lese;if(!L.an||wrap.dataset.done)return;
  var fid=wrap.getAttribute('data-fid'),nr=+wrap.getAttribute('data-page');
  var doc=L.pdf[fid];if(!doc)return;
  wrap.dataset.done='1';
  try{
    var seite=await doc.getPage(nr);
    var dpr=Math.min(2,window.devicePixelRatio||1);
    var vp1=seite.getViewport({scale:1});
    var vp=seite.getViewport({scale:(L.pw/vp1.width)*dpr});
    var canvas=document.createElement('canvas');
    canvas.width=Math.floor(vp.width);canvas.height=Math.floor(vp.height);
    wrap.insertBefore(canvas,wrap.firstChild);
    await seite.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise;
    overlayRendern(fid,nr);
  }catch(_e){delete wrap.dataset.done;}
}
__dok.leseWerk=function(w){
  if(w!=='hand'&&!leseDarfMalen())return;
  D.lese.werk=w;
  try{werkExtraSync();}catch(_e){/* Zusatzblock ist Komfort */}
  var lauf=el('dokLauf2');if(lauf)lauf.setAttribute('data-werk',w);
  document.querySelectorAll('.dok-lkopf .dok-btn').forEach(function(b){
    var m=/leseWerk\\?\('([a-z]+)'\)/.exec(b.getAttribute('onclick')||'');
    if(m)b.classList.toggle('an',m[1]===w);
  });
};
__dok.leseFarbe=function(f){
  D.lese.farbe=f;
  document.querySelectorAll('.dok-lkopf .dok-farb').forEach(function(x){x.classList.toggle('an',(x.getAttribute('onclick')||'').indexOf(f)>=0);});
};
__dok.leseZoom=function(dw){
  var L=D.lese;
  L.pw=Math.min(980,Math.max(dokMobil()?240:460,L.pw+dw));
  var lauf=el('dokLauf2');if(!lauf)return;
  lauf.style.setProperty('--dokpw',L.pw+'px');
  var sicht=lauf.getBoundingClientRect();
  lauf.querySelectorAll('.dok-swrap').forEach(function(wrap){
    var ratio=+wrap.getAttribute('data-ratio')||0;
    if(ratio)wrap.style.height=Math.round(L.pw*ratio)+'px';
    var r=wrap.getBoundingClientRect();
    var nah=r.bottom>sicht.top-600&&r.top<sicht.bottom+600;
    if(wrap.dataset.done&&ratio){
      var c=wrap.querySelector('canvas');
      if(nah){delete wrap.dataset.done;if(c)c.remove();seiteRendern(wrap);}
    }
  });
};

/* ---------- KI-Chat der Leseansicht: alle links aktivierten Dokumente ---------- */
var DOK_CHAT_STD='Du bist der Dokumentenassistent eines deutschen Betreuungsbüros. Beantworte Fragen ausschließlich anhand der in der Leseansicht aktivierten Dokumente und des Gesprächsverlaufs.\n\nREGELN:\n- Erfinde keine Tatsachen. Wenn eine Information nicht belegt ist, sage das klar.\n- Vergleiche Dokumente sorgfältig; benenne Widersprüche, unterschiedliche Stände und unklare Zuordnungen ausdrücklich.\n- Übernimm Daten, Beträge, Aktenzeichen und Fristen exakt. Berechne Fristen nur, wenn die nötigen Ausgangsdaten belegt sind, und erläutere die Berechnung knapp.\n- Nenne bei inhaltlichen Aussagen die Quelle in der Form [Dateiname, Seite X]. Wenn keine Seite verfügbar ist, nenne mindestens den Dateinamen.\n- Antworte fachlich, prägnant und auf Deutsch. Markdown-Listen und Tabellen sind erlaubt.\n- Antworte nur mit dem eigentlichen Antworttext, ohne Rollenpräfix.';
try{if(window.__aiTplReg)window.__aiTplReg('dok.chat',DOK_CHAT_STD);}catch(_e){}
function leseChatState(){
  if(!D.lese||!D.lese.an)return null;
  D.lese.chat=D.lese.chat||{open:false,msgs:[],busy:false,loading:false,cache:null};
  return D.lese.chat;
}
function leseAktiveDocs(){
  if(!D.lese||!D.lese.an)return [];
  return (D.lese.docs||[]).filter(function(d){return D.lese.aktiv[d.id]!==false;});
}
function leseChatSchema(){
  return {type:'object',properties:{reply:{type:'string',description:'Antwort auf die letzte Frage des Nutzers, mit Quellenhinweisen zu den aktivierten Dokumenten.'}},required:['reply'],additionalProperties:false};
}
function leseChatTranscript(msgs){
  var rows=(msgs||[]).filter(function(m){return m&&!m.err;}).map(function(m){
    return (m.role==='user'?'BETREUER: ':'KI-ASSISTENT: ')+String(m.content||'');
  });
  return rows.length?rows.join('\n\n'):'Noch kein bisheriger Verlauf.';
}
async function leseChatPdfText(d,blob){
  var doc=D.lese.pdf&&D.lese.pdf[d.id],eigen=false,parts=[];
  try{
    if(!doc){
      var pdfjs=await pdfjsSicher();
      doc=await pdfjs.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise;
      eigen=true;
    }
    for(var s=1;s<=doc.numPages;s++){
      var page=await doc.getPage(s),tc=await page.getTextContent();
      var text=(tc.items||[]).map(function(it){return it.str||'';}).join(' ').replace(/\s+/g,' ').trim();
      if(text)parts.push('[Seite '+s+']\n'+text);
    }
  }catch(_e){}finally{if(eigen&&doc)try{doc.destroy();}catch(_e2){}}
  return parts.join('\n\n');
}
async function leseChatDokument(d){
  var item={id:d.id,name:d.name||'Dokument',mime:d.mimeType||'',size:Number(d.size)||0,text:'',native:null,warning:''};
  if(!(D.lese.quelle&&(D.lese.quelle.spiegel||D.lese.quelle.mount))){
    try{
      var indexed=await api('/files/'+encodeURIComponent(d.id)+'/text');
      var pages=Array.isArray(indexed.pages)?indexed.pages:[];
      item.text=pages.map(function(p){return '[Seite '+(Number(p.page)||1)+']\n'+String(p.text||'').trim();}).filter(function(x){return x.trim();}).join('\n\n');
    }catch(_e){}
  }
  if(item.text.trim())return item;
  try{
    var res=await fetch(leseUrl(d),{credentials:'same-origin'});
    if(!res.ok)throw new Error('Datei nicht ladbar ('+res.status+')');
    var blob=await res.blob();
    if(typVon(d.name,d.mimeType)==='pdf')item.text=await leseChatPdfText(d,blob);
    if(!item.text.trim()&&typeof aiProcessSupplementalFileV45==='function'){
      var file=new File([blob],d.name||'Dokument',{type:d.mimeType||blob.type||'application/octet-stream'});
      var processed=await aiProcessSupplementalFileV45(file);
      item.text=String(processed.text||'');
      if(!item.text.trim())item.native=processed;
      item.warning=String(processed.warning||'');
    }
  }catch(e){item.warning=String((e&&e.message)||e);}
  return item;
}
async function leseChatKontextLaden(){
  var a=leseChatState(),docs=leseAktiveDocs();
  if(!a)return {text:'',native:[],usable:0,total:0};
  var sig=docs.map(function(d){return d.id+':'+String(d.updatedAt||d.updated_at||d.size||'');}).join('|');
  if(a.cache&&a.cache.sig===sig)return a.cache;
  a.loading=true;leseChatRender();
  try{
    var items=[];
    for(var i=0;i<docs.length;i++)items.push(await leseChatDokument(docs[i]));
    var perDoc=Math.max(1600,Math.min(16000,Math.floor(72000/Math.max(1,items.length))));
    var text=items.map(function(x,n){
      var raw=String(x.text||''),cut=raw.slice(0,perDoc);
      var note=raw.length>cut.length?'\n[Textauszug wegen Kontextgrenze gekürzt]':'';
      if(!cut.trim())cut=x.native?'[Kein lokaler Textauszug; die Originaldatei wird dem gewählten KI-Anbieter soweit unterstützt direkt übergeben.]':'[Kein auswertbarer Text verfügbar'+(x.warning?': '+x.warning:'')+'.]';
      return '=== DOKUMENT '+(n+1)+': '+x.name+' ===\n'+cut+note;
    }).join('\n\n');
    a.cache={sig:sig,text:text,native:items.map(function(x){return x.native;}).filter(Boolean),textUsable:items.filter(function(x){return String(x.text||'').trim();}).length,usable:items.filter(function(x){return String(x.text||'').trim()||x.native;}).length,total:items.length};
    return a.cache;
  }finally{
    a.loading=false;
    leseChatRender();
  }
}
function leseChatPrompt(ctx){
  var a=leseChatState(),base=(window.__aiTpl?window.__aiTpl('dok.chat'):DOK_CHAT_STD)||DOK_CHAT_STD;
  return base+'\n\nORDNER / LESEKONTEXT:\n'+String(D.lese.titel||'(ohne Ordnerbezeichnung)')
    +'\n\nAKTIVIERTE DOKUMENTE ('+ctx.total+'):\n'+ctx.text
    +'\n\nBISHERIGER GESPRÄCHSVERLAUF:\n'+leseChatTranscript(a&&a.msgs)
    +'\n\nAntworte jetzt auf die letzte Nachricht des Betreuers.';
}
function leseChatRender(){
  var host=el('dokLeseAiHost'),a=leseChatState();
  if(!host||!a)return;
  var docs=leseAktiveDocs(),n=docs.length;
  var count=n+' Dokument'+(n===1?'':'e')+' aktiv';
  var h='<div class="mx-ai-bar"><button type="button" class="mx-ai-bartog" onclick="__dok.leseChatUmschalten()">'+I('chat')
    +'<span class="t">KI-Assistent</span><span class="mx-ai-case"><b>'+count+'</b>'+(a.msgs.length?' · '+a.msgs.length+' Nachricht'+(a.msgs.length===1?'':'en'):'')+((window.__aiUsageTotalLine&&window.__aiUsageTotalLine())?'<span class="ai-usage-total">'+window.__aiUsageTotalLine()+'</span>':'')+'</span><span class="cv">'+(a.open?'▾':'▸')+'</span></button>'
    +(window.__mxAiBarIcons?window.__mxAiBarIcons():'')+'</div>';
  if(a.open){
    var bubbles=(a.msgs||[]).map(function(m,mi){
      var cls=m.role==='user'?'user':('assistant'+(m.err?' err':''));
      var b='<div class="mx-ai-msg '+cls+'">'+(window.__aiRenderMsg?window.__aiRenderMsg(m):esc(m.content||''))+'</div>'+(m._usage?'<div class="mx-ai-usage" style="font-size:10px;opacity:.55;margin:-1px 0 5px 3px">'+esc(m._usage)+'</div>':'');
      if(m.role==='assistant'&&!m.err&&window.__aiMsgActionsHTML)b+=window.__aiMsgActionsHTML('dokRead',mi);
      return b;
    }).join('');
    var empty='<div class="mx-ai-empty">'+(n?'Frag zu allen aktivierten Dokumenten oder nutze einen Schnellprompt. Quellen werden mit Dateiname und Seite genannt.':'Aktiviere links mindestens ein Dokument für den Chat.')+'</div>';
    var quick=window.__aiPromptChipsHTML?window.__aiPromptChipsHTML('dokRead','window.__dokReadPick'):'';
    var mic=(window.__aiVoiceSupported&&window.__aiVoiceSupported())?'<button type="button" class="mx-ib mx-ai-ctxi" title="Diktat (Spracheingabe)" onclick="event.stopPropagation();window.__aiVoiceToggle(\'dokAiInput\',this)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>':'';
    h+='<div class="mx-ai-body">'
      +'<div class="mx-ai-log" id="dokAiLog">'+(bubbles||empty)+((a.busy||a.loading)?'<div class="mx-ai-busy">'+(a.loading?'Aktivierte Dokumente werden gelesen …':'Antwort wird erstellt …')+'</div>':'')+'</div>'
      +quick
      +'<div class="mx-ai-inputrow">'
      +'<textarea id="dokAiInput" rows="1" placeholder="Frage zu den aktivierten Dokumenten …" oninput="this.style.height=\'auto\';this.style.height=Math.min(this.scrollHeight,120)+\'px\'" onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();__dok.leseChatSenden()}"></textarea>'
      +'<button type="button" class="mx-ib mx-ai-ctxi dok-ai-reload" title="Dokumenttexte für den nächsten Chat neu laden" onclick="__dok.leseChatNeuLaden()"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15.5-6.4L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.4L3 16"/><path d="M3 21v-5h5"/></svg></button>'
      +mic+'<button type="button" class="ai-stop-btn" title="Antwort abbrechen" onclick="window.__aiStopActive()">Stop</button>'
      +'<button type="button" class="mx-ib" title="Senden" '+((a.busy||a.loading||!n)?'disabled ':'')+'onclick="__dok.leseChatSenden()">'+I('pfeil')+'</button>'
      +'</div>'
      +(window.__mxAiWebRow?window.__mxAiWebRow():'')
      +'<div class="mx-ai-hint">Alle links aktivierten Dokumente werden für jede Anfrage als Kontext an den gewählten KI-Anbieter übertragen. Abgewählte Dokumente bleiben außen vor.</div>'
      +'</div>';
  }
  host.innerHTML=h;
  window.__mxAiApplyTheme(host,'fileAiChatTheme');
  var log=el('dokAiLog');if(log)log.scrollTop=log.scrollHeight;
  if(window.__aiChatBridge)window.__aiChatBridge.dokRead={msgs:function(){var s=leseChatState();return s?s.msgs:[];},input:'dokAiInput',send:function(){return __dok.leseChatSenden();},rerender:leseChatRender};
}
__dok.leseChatUmschalten=function(){
  var a=leseChatState();if(!a)return;
  a.open=!a.open;leseChatRender();
  if(a.open)setTimeout(function(){var i=el('dokAiInput');if(i)i.focus();},0);
};
__dok.leseChatNeuLaden=function(){
  var a=leseChatState();if(!a)return;
  a.cache=null;T('Die aktivierten Dokumenttexte werden bei der nächsten Chat-Anfrage neu geladen.');
};
window.__dokReadPick=function(kind,i){
  try{
    var list=(window.__aiPromptPresets?window.__aiPromptPresets('dokRead'):[])||[],text=list[i],inp=el('dokAiInput');
    if(text==null||!inp)return;
    inp.value=text;
    __dok.leseChatSenden();
  }catch(_e){}
};
__dok.leseChatSenden=async function(){
  var a=leseChatState(),inp=el('dokAiInput'),text=String((inp&&inp.value)||'').trim();
  if(!a||a.busy||a.loading||!text)return;
  if(!leseAktiveDocs().length){T('Bitte links mindestens ein Dokument aktivieren.');return;}
  a.msgs.push({role:'user',content:text});if(inp)inp.value='';
  a.busy=true;leseChatRender();
  var req=window.__aiBeginRequest?window.__aiBeginRequest():null;
  try{
    var cfg=typeof ensureAIConfig==='function'?ensureAIConfig():{};
    var ctx=await leseChatKontextLaden();
    if(!ctx.usable)throw new Error('Keines der aktivierten Dokumente enthält bereits auswertbaren Text. Bitte zuerst die Texterkennung starten.');
    var sendNative=false;
    if(ctx.native.length&&typeof aiRunOriginalsChoice==='function')sendNative=await aiRunOriginalsChoice('documentChat',{moduleLabel:'KI-Assistent (Datei-Explorer)',bigBlock:true,remember:true});
    else window.__aiOriginalsOnce=null;
    if(!ctx.textUsable&&!sendNative)throw new Error('Die aktivierten Dokumente enthalten keinen ausgelesenen Text. Bitte die Originalübertragung wählen oder zuerst die Texterkennung starten.');
    window.__aiModuleKey='documentChat';
    var stream=window.__aiChatStream?window.__aiChatStream(function(){return el('dokAiLog');},{bubbleClass:'mx-ai-msg assistant'}):null,obj;
    try{
      if(window.__mxAiWebSearch)window.__aiWebSearchOnce=true;
      obj=await providerCall(leseChatPrompt(ctx),leseChatSchema(),cfg,[],'chat',ctx.native);
    }finally{try{if(stream)stream.done();}catch(_e){}}
    a.msgs.push({role:'assistant',content:String((obj&&obj.reply)||'').trim()||'Dazu konnte ich anhand der aktivierten Dokumente keine Antwort erstellen.'});
    try{if(window.__aiUsageSnapshot)a.msgs[a.msgs.length-1]._usage=window.__aiUsageSnapshot();}catch(_e){}
  }catch(e){
    var abgebrochen=(req&&req.aborted)||/abort/i.test(String((e&&(e.name||e.message))||''));
    a.msgs.push({role:'assistant',err:!abgebrochen,content:abgebrochen?'Antwort abgebrochen.':'Fehler bei der KI-Anfrage: '+String((e&&e.message)||e)});
  }finally{
    try{if(window.__aiEndRequest)window.__aiEndRequest(req);}catch(_e){}
    a.busy=false;leseChatRender();
    var next=el('dokAiInput');if(next)next.focus();
  }
};
/* ---------- Anmerkungen: Laden/Zeichnen/Overlay ---------- */
async function annLaden(fid){
  if(D.lese.ann[fid])return;
  D.lese.ann[fid]=[];
  try{
    var r=await api('/annotations?fileId='+encodeURIComponent(fid));
    D.lese.ann[fid]=r.annotations||[];
    (D.lese.ann[fid]).forEach(function(a){overlayRendern(fid,a.page);});
    notizenRendern();
  }catch(_e){}
}
function overlayRendern(fid,nr){
  var wrap=el('dokSeite_'+slug(fid)+'_'+nr);if(!wrap)return;
  wrap.querySelectorAll('.dok-ovpin,.dok-ovrect,.dok-ovpath').forEach(function(x){x.remove();});
  var liste=(D.lese.ann[fid]||[]).filter(function(a){return a.page===nr;});
  var pinNr=0;
  (D.lese.ann[fid]||[]).forEach(function(a){if(a.art==='Kommentar'){a.__nr=++pinNr;}});
  liste.forEach(function(a){
    var g=a.geo||{};
    if(a.art==='Signatur'&&g.dataUrl){
      var sig=document.createElement('img');
      sig.className='dok-ovrect';
      sig.src=g.dataUrl;
      sig.style.left=(g.x||0)+'%';sig.style.top=(g.y||0)+'%';
      sig.style.width=(g.w||26)+'%';sig.style.height='auto';sig.style.opacity='1';
      sig.title='Signatur'+(g.name?': '+g.name:'')+' - Entfernen über die Anmerkungsliste rechts';
      wrap.appendChild(sig);
      return;
    }
    if(a.art==='Kommentar'){
      var pin=document.createElement('div');
      pin.className='dok-ovpin';
      pin.style.left=(g.x||0)+'%';pin.style.top=(g.y||0)+'%';
      pin.style.background=g.farbe||'#e5a50a';
      pin.textContent=String(a.__nr||'');
      pin.title=a.text||'Kommentar';
      pin.addEventListener('pointerdown',function(ev){ev.stopPropagation();});
      pin.addEventListener('click',function(ev){ev.stopPropagation();annPopSehen(ev,a);});
      wrap.appendChild(pin);
    }else if(a.art==='Markierung'&&g.w){
      var rect=document.createElement('div');
      rect.className='dok-ovrect';
      rect.style.left=g.x+'%';rect.style.top=g.y+'%';
      rect.style.width=g.w+'%';rect.style.height=g.h+'%';
      rect.style.background=g.farbe||'#fde68a';
      wrap.appendChild(rect);
    }else if(a.art==='Zeichnung'&&Array.isArray(g.punkte)&&g.punkte.length>1){
      var svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('class','dok-ovpath');
      svg.setAttribute('viewBox','0 0 100 100');
      svg.setAttribute('preserveAspectRatio','none');
      var pl=document.createElementNS('http://www.w3.org/2000/svg','polyline');
      pl.setAttribute('points',g.punkte.map(function(p){return p[0]+','+p[1];}).join(' '));
      if(g.strich==='dash')pl.setAttribute('stroke-dasharray','7 5');
      pl.setAttribute('fill','none');
      pl.setAttribute('stroke',g.farbe||'#c65b4a');
      pl.setAttribute('stroke-width','2.2');
      pl.setAttribute('stroke-linecap','round');
      pl.setAttribute('stroke-linejoin','round');
      pl.setAttribute('vector-effect','non-scaling-stroke');
      pl.setAttribute('opacity','.9');
      svg.appendChild(pl);
      wrap.appendChild(svg);
    }
  });
}
function leseDown(ev,wrap){
  var L=D.lese;
  if(L.werk==='hand'||!leseDarfMalen())return;
  if(ev.button!==undefined&&ev.button!==0)return;
  ev.preventDefault();
  var fid=wrap.getAttribute('data-fid'),nr=+wrap.getAttribute('data-page');
  var r=wrap.getBoundingClientRect();
  function pos(e){return {x:Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)),y:Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100))};}
  var p0=pos(ev);
  if(L.werk==='sig'){
    if(!L.sigWahl){sigWaehlen();return;}
    annSpeichern(fid,nr,'Signatur','Signatur: '+L.sigWahl.name,{x:p0.x,y:p0.y,w:26,dataUrl:L.sigWahl.dataUrl,name:L.sigWahl.name});
    return;
  }
  if(L.werk==='kommentar'){annPopNeu(ev,fid,nr,p0);return;}
  try{wrap.setPointerCapture(ev.pointerId);}catch(_e){}
  if(L.werk==='form'){
    var fart=L.form||'rect';
    var svgF=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svgF.setAttribute('class','dok-ovpath');svgF.setAttribute('viewBox','0 0 100 100');svgF.setAttribute('preserveAspectRatio','none');
    svgF.style.zIndex='5';
    var plF=document.createElementNS('http://www.w3.org/2000/svg','polyline');
    plF.setAttribute('fill','none');plF.setAttribute('stroke',L.farbe);plF.setAttribute('stroke-width','2.2');
    plF.setAttribute('stroke-linecap','round');plF.setAttribute('stroke-linejoin','round');plF.setAttribute('vector-effect','non-scaling-stroke');
    if(L.formDash)plF.setAttribute('stroke-dasharray','7 5');
    svgF.appendChild(plF);wrap.appendChild(svgF);
    var moveF=function(e){
      var p=pos(e);
      plF.setAttribute('points',formPunkte(fart,p0,p).map(function(q){return q[0]+','+q[1];}).join(' '));
    };
    var upF=function(e){
      wrap.removeEventListener('pointermove',moveF);wrap.removeEventListener('pointerup',upF);
      wrap.removeEventListener('pointercancel',upF);var p=pos(e);svgF.remove();if(e.type==='pointercancel')return;
      if(Math.abs(p.x-p0.x)+Math.abs(p.y-p0.y)<0.8)return;
      var geoF={punkte:formPunkte(fart,p0,p),farbe:L.farbe};
      if(L.formDash)geoF.strich='dash';
      annSpeichern(fid,nr,'Zeichnung','Form: '+({rect:'Kasten',ellipse:'Kreis',line:'Linie',line2:'Doppellinie',arrow:'Pfeil',arrow2:'Doppelpfeil',tri:'Dreieck'}[fart]||fart)+(L.formDash?' (gestrichelt)':''),geoF);
    };
    wrap.addEventListener('pointermove',moveF);wrap.addEventListener('pointerup',upF);wrap.addEventListener('pointercancel',upF);
    return;
  }
  if(L.werk==='marker'){
    var live=document.createElement('div');
    live.className='dok-ovlive';live.style.background=L.farbe;
    wrap.appendChild(live);
    var move=function(e){
      var p=pos(e);
      var x=Math.min(p0.x,p.x),y=Math.min(p0.y,p.y);
      live.style.left=x+'%';live.style.top=y+'%';
      live.style.width=Math.abs(p.x-p0.x)+'%';live.style.height=Math.abs(p.y-p0.y)+'%';
    };
    var up=function(e){
      wrap.removeEventListener('pointermove',move);wrap.removeEventListener('pointerup',up);wrap.removeEventListener('pointercancel',up);
      var p=pos(e);live.remove();if(e.type==='pointercancel')return;
      var geo={x:Math.round(Math.min(p0.x,p.x)*10)/10,y:Math.round(Math.min(p0.y,p.y)*10)/10,
               w:Math.round(Math.abs(p.x-p0.x)*10)/10,h:Math.round(Math.abs(p.y-p0.y)*10)/10,farbe:L.farbe};
      if(geo.w<1.2||geo.h<0.8)return;
      annSpeichern(fid,nr,'Markierung','',geo);
    };
    wrap.addEventListener('pointermove',move);
    wrap.addEventListener('pointerup',up);
    wrap.addEventListener('pointercancel',up);
    return;
  }
  if(L.werk==='stift'){
    var punkte=[[Math.round(p0.x*10)/10,Math.round(p0.y*10)/10]];
    var svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class','dok-ovpath');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none');
    svg.style.zIndex='5';
    var pl=document.createElementNS('http://www.w3.org/2000/svg','polyline');
    pl.setAttribute('fill','none');pl.setAttribute('stroke',L.farbe);pl.setAttribute('stroke-width','2.2');
    pl.setAttribute('stroke-linecap','round');pl.setAttribute('stroke-linejoin','round');pl.setAttribute('vector-effect','non-scaling-stroke');
    svg.appendChild(pl);wrap.appendChild(svg);
    var move2=function(e){
      var p=pos(e);
      var letzt=punkte[punkte.length-1];
      if(Math.abs(p.x-letzt[0])+Math.abs(p.y-letzt[1])<0.6)return;
      punkte.push([Math.round(p.x*10)/10,Math.round(p.y*10)/10]);
      pl.setAttribute('points',punkte.map(function(q){return q[0]+','+q[1];}).join(' '));
    };
    var up2=function(e){
      wrap.removeEventListener('pointermove',move2);wrap.removeEventListener('pointerup',up2);wrap.removeEventListener('pointercancel',up2);
      svg.remove();
      if(e.type==='pointercancel'||punkte.length<2)return;
      annSpeichern(fid,nr,'Zeichnung','Freihand-Anstreichung',{punkte:punkte,farbe:L.farbe});
    };
    wrap.addEventListener('pointermove',move2);
    wrap.addEventListener('pointerup',up2);
    wrap.addEventListener('pointercancel',up2);
  }
}
async function annSpeichern(fid,nr,art,text,geo){
  try{
    var r=await api('/annotations',{method:'POST',body:{fileId:fid,page:nr,art:art,text:text,geo:geo,author:eigenName()}});
    (D.lese.ann[fid]=D.lese.ann[fid]||[]).push({id:r.id,fileId:fid,page:nr,art:art,text:text,geo:geo,author:eigenName(),createdAt:new Date().toISOString()});
    overlayRendern(fid,nr);notizenRendern();
    T(art==='Kommentar'?'Kommentar gespeichert - eigener Datensatz, das Original bleibt unverändert.':(art==='Markierung'?'Bereich markiert.':'Anstreichung gesetzt.'));
  }catch(e){T(e.message);}
}
__dok.annLoeschen=async function(id,fid){
  try{
    await api('/annotations/'+encodeURIComponent(id),{method:'DELETE'});
    var a=(D.lese.ann[fid]||[]).find(function(x){return x.id===id;});
    D.lese.ann[fid]=(D.lese.ann[fid]||[]).filter(function(x){return x.id!==id;});
    if(a)overlayRendern(fid,a.page);
    notizenRendern();
    __dok.annPopZu();
    T('Anmerkung gelöscht.');
  }catch(e){T(e.message);}
};
/* Kommentar-Popover: neu anlegen bzw. bestehenden ansehen/loeschen. */
__dok.annPopZu=function(){var p=el('dokAnnPop');if(p)p.remove();};
function annPopBox(ev,innen){
  __dok.annPopZu();
  var p=document.createElement('div');p.id='dokAnnPop';p.innerHTML=innen;
  document.body.appendChild(p);
  p.style.left=Math.max(8,Math.min(ev.clientX,window.innerWidth-280))+'px';
  p.style.top=Math.max(8,Math.min(ev.clientY+10,window.innerHeight-170))+'px';
  return p;
}
function annPopNeu(ev,fid,nr,p0){
  var p=annPopBox(ev,'<b style="font-size:12px;color:#5a6b7a">Kommentar · Seite '+nr+'</b>'
    +'<textarea id="dokAnnText" data-combo="dok_kommentar" autocomplete="off" placeholder="Kommentar …"></textarea>'
    +'<div class="reihe"><button class="dok-btn" onclick="__dok.annPopZu()">Abbrechen</button>'
    +'<button class="dok-btn pri" id="dokAnnOk">Speichern</button></div>');
  el('dokAnnText').focus();
  el('dokAnnOk').addEventListener('click',function(){
    var text=String((el('dokAnnText')||{}).value||'').trim();
    if(!text){__dok.annPopZu();return;}
    __dok.annPopZu();
    annSpeichern(fid,nr,'Kommentar',text,{x:Math.round(p0.x*10)/10,y:Math.round(p0.y*10)/10,farbe:D.lese.farbe});
  });
}
function annPopSehen(ev,a){
  var darf=leseDarfMalen();
  annPopBox(ev,'<b style="font-size:12px;color:#5a6b7a">Kommentar '+(a.__nr?('Nr. '+a.__nr+' '):'')+'· Seite '+a.page+'</b>'
    +'<div style="margin:6px 0;white-space:pre-wrap">'+esc(a.text||'')+'</div>'
    +'<small style="color:#5a6b7a">'+esc(a.author||'')+(a.createdAt?' · '+esc(datumFmt(a.createdAt)):'')+'</small>'
    +'<div class="reihe">'+(darf?'<button class="dok-btn" style="color:#a63a3a;border-color:#eebcbc" onclick="__dok.annLoeschen(\''+jsn(a.id)+'\',\''+jsn(a.fileId)+'\')">'+I('muell')+'Löschen</button>':'')
    +'<button class="dok-btn" onclick="__dok.annPopZu()">Schließen</button></div>');
}
function notizenRendern(){
  var ziel=el('dokNotizen');if(!ziel)return;
  var h='',gesamt=0;
  D.lese.docs.forEach(function(d){
    var liste=D.lese.ann[d.id]||[];
    liste.forEach(function(a){
      gesamt++;
      var kl=a.art==='Zeichnung'?' z':(a.art==='Markierung'?' m':'');
      h+='<div class="dok-nt'+kl+'" onclick="__dok.leseSpringen(\''+jsn(d.id)+'\','+a.page+')">'
        +(leseDarfMalen()?'<button class="lo" title="Anmerkung löschen" onclick="event.stopPropagation();__dok.annLoeschen(\''+jsn(a.id)+'\',\''+jsn(d.id)+'\')">×</button>':'')
        +'<b>'+esc(a.art)+' · S. '+a.page+' · '+esc(d.name.length>26?d.name.slice(0,24)+'…':d.name)+'</b>'
        +(a.text?'<br>'+esc(a.text.length>110?a.text.slice(0,108)+'…':a.text):'')
        +'<small>'+esc(a.author||'')+(a.createdAt?' · '+esc(datumFmt(a.createdAt)):'')+'</small></div>';
    });
  });
  if(!gesamt){
    h='<div class="dok-hinweis">'+(leseDarfMalen()
      ?'Noch keine Anmerkungen - Werkzeug oben wählen und in die Seite klicken bzw. ziehen.'
      :'Spiegelordner: Anmerkungen sind im Dokumentenspeicher möglich.')+'</div>';
  }
  ziel.innerHTML=h;
}
__dok.leseSpringen=async function(fid,nr){
  var body=el('dokBody_'+slug(fid));
  if(body&&body.dataset.status==='leer')await docLaden(fid);
  var wrap=el('dokSeite_'+slug(fid)+'_'+nr)||el('dokDoc_'+slug(fid));
  if(wrap){
    wrap.scrollIntoView({block:'center'});
    wrap.classList.add('blink');
    setTimeout(function(){wrap.classList.remove('blink');},1200);
  }
};
function sprungPruefen(fid){
  var s=D.lese.sprung;
  if(!s||s.fid!==fid)return;
  D.lese.sprung=null;
  setTimeout(function(){__dok.leseSpringen(fid,s.seite||1);},60);
}
/* ---------- Export: Kopie mit eingezeichneten Anmerkungen (pdf-lib) ---------- */
function hexRgb(hex){
  var m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex||''));
  if(!m)return PDFLib.rgb(0.92,0.7,0.03);
  return PDFLib.rgb(parseInt(m[1],16)/255,parseInt(m[2],16)/255,parseInt(m[3],16)/255);
}
/* WinAnsi-vertraeglicher Text: gaengige typografische Zeichen ersetzen, Rest > Latin-1 -> '?'. */
function pdfText(s){
  var map={'\u201E':'"','\u201C':'"','\u201D':'"','\u2018':"'",'\u2019':"'",'\u2013':'-','\u2014':'-','\u2026':'...','\u20AC':'EUR','\u00A0':' '};
  return String(s||'').replace(/[\u0000-\u001f]/g,' ')
    .split('').map(function(ch){
      if(map[ch]!==undefined)return map[ch];
      return ch.charCodeAt(0)<=255?ch:'?';
    }).join('');
}
/* Anzeige-%-Koordinaten (Ursprung oben links, MIT Seitenrotation gerendert) in PDF-Punkte
   (Ursprung unten links, UNROTIERTER Raum) umrechnen. 90/270 nach Standard-Mapping -
   praktisch getestet ist der Regelfall 0 Grad. */
function pdfPunkt(u,v,W,H,rot){
  u=u/100;v=v/100;
  if(rot===90)return {x:v*W,y:u*H};
  if(rot===180)return {x:W-u*W,y:v*H};
  if(rot===270)return {x:W-v*W,y:H-u*H};
  return {x:u*W,y:H-v*H};
}
__dok.leseExport=async function(fid){
  var d=D.lese.docs.find(function(x){return x.id===fid;});
  if(!d)return;
  var liste=(D.lese.ann[fid]||[]).slice();
  if(!liste.length){T('Dieses Dokument hat noch keine Anmerkungen.');return;}
  if(!window.PDFLib){T('Der PDF-Baustein (pdf-lib) steht nicht bereit.');return;}
  T('Export läuft - Anmerkungen werden in eine Kopie gezeichnet …');
  try{
    var res=await fetch(leseUrl(d),{credentials:'same-origin'});
    if(!res.ok)throw new Error('Datei nicht ladbar ('+res.status+')');
    var pdfDoc=await PDFLib.PDFDocument.load(await res.arrayBuffer(),{ignoreEncryption:true});
    var font=await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
    var fontB=await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    var seiten=pdfDoc.getPages();
    for(var si=0;si<liste.length;si++){
      var sa=liste[si];
      if(sa.art==='Signatur'&&sa.geo&&sa.geo.dataUrl){
        try{
          var roh=String(sa.geo.dataUrl),b64=roh.split(',')[1]||'';
          sa.__img=/^data:image\/jpe?g/i.test(roh)?await pdfDoc.embedJpg(b64):await pdfDoc.embedPng(b64);
        }catch(_e){/* Signatur ohne einbettbares Bild wird uebersprungen */}
      }
    }
    liste.sort(function(a,b){return (a.page-b.page)||String(a.createdAt||'').localeCompare(String(b.createdAt||''));});
    var nr=0;
    liste.forEach(function(a){if(a.art==='Kommentar')a.__exNr=++nr;});
    liste.forEach(function(a){
      var seite=seiten[a.page-1];if(!seite)return;
      var rot=((seite.getRotation().angle||0)%360+360)%360;
      var W=seite.getWidth(),H=seite.getHeight();
      var g=a.geo||{};
      var farbe=hexRgb(g.farbe);
      if(a.art==='Signatur'&&a.__img){
        var ps=pdfPunkt(g.x,g.y,W,H,rot);
        var wpt=(Number(g.w)||26)/100*W;
        var hpt=wpt*(a.__img.height/a.__img.width);
        seite.drawImage(a.__img,{x:ps.x,y:ps.y-hpt,width:wpt,height:hpt});
        return;
      }
      if(a.art==='Markierung'&&g.w){
        var e1=pdfPunkt(g.x,g.y,W,H,rot),e2=pdfPunkt(g.x+g.w,g.y+g.h,W,H,rot);
        var x=Math.min(e1.x,e2.x),y=Math.min(e1.y,e2.y);
        seite.drawRectangle({x:x,y:y,width:Math.abs(e2.x-e1.x),height:Math.abs(e2.y-e1.y),color:farbe,opacity:0.32});
      }else if(a.art==='Zeichnung'&&Array.isArray(g.punkte)&&g.punkte.length>1){
        for(var i=1;i<g.punkte.length;i++){
          var s1=pdfPunkt(g.punkte[i-1][0],g.punkte[i-1][1],W,H,rot);
          var s2=pdfPunkt(g.punkte[i][0],g.punkte[i][1],W,H,rot);
          seite.drawLine({start:s1,end:s2,thickness:1.6,color:farbe,opacity:0.9,dashArray:(g.strich==='dash'?[6,4]:undefined)});
        }
      }else if(a.art==='Kommentar'){
        var p=pdfPunkt(g.x,g.y,W,H,rot);
        seite.drawCircle({x:p.x,y:p.y,size:8,color:farbe});
        var txt=String(a.__exNr||'');
        seite.drawText(txt,{x:p.x-(txt.length>1?4.6:2.6),y:p.y-3.2,size:9,font:fontB,color:PDFLib.rgb(1,1,1)});
      }
    });
    /* Anhangsseite(n) mit den Texten */
    var A4W=595.28,A4H=841.89,rand=50,breite=A4W-2*rand;
    var seiteA=pdfDoc.addPage([A4W,A4H]);
    var y=A4H-60;
    seiteA.drawText(pdfText('Anmerkungen · '+d.name),{x:rand,y:y,size:13,font:fontB,color:PDFLib.rgb(0.12,0.31,0.47)});
    y-=14;
    seiteA.drawText(pdfText('Erstellt am '+datumFmt(new Date().toISOString())+' - die Anmerkungen liegen als eigene Datensätze in der Software; dieses PDF ist eine Kopie.'),{x:rand,y:y,size:8.5,font:font,color:PDFLib.rgb(0.35,0.42,0.48)});
    y-=22;
    function zeilen(text,gr,f){
      var worte=pdfText(text).split(/\s+/),z=[],akt='';
      worte.forEach(function(w){
        var probe=akt?akt+' '+w:w;
        if(f.widthOfTextAtSize(probe,gr)>breite){if(akt)z.push(akt);akt=w;}
        else akt=probe;
      });
      if(akt)z.push(akt);
      return z.length?z:[''];
    }
    liste.forEach(function(a){
      var kopf=(a.art==='Kommentar'?('Nr. '+(a.__exNr||'')+' · '):'')+a.art+' · Seite '+a.page
        +(a.author?' · '+a.author:'')+(a.createdAt?' · '+datumFmt(a.createdAt):'');
      var koerper=a.text?zeilen(a.text,10,font):[];
      var noetig=13+koerper.length*12+8;
      if(y-noetig<50){seiteA=pdfDoc.addPage([A4W,A4H]);y=A4H-60;}
      seiteA.drawText(pdfText(kopf),{x:rand,y:y,size:9.5,font:fontB,color:PDFLib.rgb(0.2,0.2,0.2)});
      y-=13;
      koerper.forEach(function(z){
        seiteA.drawText(z,{x:rand,y:y,size:10,font:font,color:PDFLib.rgb(0.1,0.1,0.1)});
        y-=12;
      });
      y-=8;
    });
    var bytes=await pdfDoc.save();
    var blob=new Blob([bytes],{type:'application/pdf'});
    var aTag=document.createElement('a');
    aTag.href=URL.createObjectURL(blob);
    aTag.download=String(d.name).replace(/\.pdf$/i,'')+' (mit Anmerkungen).pdf';
    document.body.appendChild(aTag);aTag.click();
    setTimeout(function(){try{URL.revokeObjectURL(aTag.href);aTag.remove();}catch(_e){}},4000);
    T('PDF mit Anmerkungen erstellt - das Original bleibt unverändert.');
  }catch(e){T('Export fehlgeschlagen: '+e.message);}
};

/* ============================ Texterkennung (D5) ============================
   Warteschlange fuer Scans/Bilder: Tesseract von /ocr-assets (Haus-Loader-Muster
   financeEnsureLocalOcr), Worker ueber den gemeinsamen Pool (__ocrAcquireSlot) sofern
   vorhanden. PDF: Textebene JE SEITE zuerst (>=100 Zeichen = uebernehmen), nur echte
   Scanseiten werden gerendert (scale 2.4) und erkannt. Ergebnis geht seitenweise an
   /files/:id/text -> Status „Text ✓", sofort per Volltext & KI auffindbar. */
var OQ={liste:[],aktiv:false,tessP:null};
async function tesseractSicher(){
  if(window.Tesseract)return;
  var oa=(typeof window.__ocrAssets==='function')?window.__ocrAssets():null;
  var prim=(oa&&oa.primary&&oa.primary.tesseract)||'/ocr-assets/tesseract.min.js';
  var fall=(oa&&oa.fallback&&oa.fallback.tesseract)||null;
  if(!OQ.tessP)OQ.tessP=skriptLaden(prim).catch(function(e){if(!fall)throw e;return skriptLaden(fall);});
  await OQ.tessP;
  if(!window.Tesseract)throw new Error('Die OCR-Komponente ist nicht verfügbar.');
}
function dokLeise(mitListe){
  var tu=function(){
    if(!dokIstOffen()||D.suche)return;
    if(mitListe){ladeListe().then(function(){if(dokIstOffen()&&!D.suche)render();}).catch(function(){});}
    else render();
  };
  if(window.__uiSyncWhenIdle)window.__uiSyncWhenIdle('dokOcr',function(){return el('modalBody');},tu);
  else tu();
}
__dok.ocrStart=function(fid){
  if(!darfSchreiben()){T('Zum Auslesen wird das Dokumente-Schreibrecht benötigt.');return;}
  if(OQ.liste.indexOf(fid)>=0){T('Diese Datei ist bereits in der Warteschlange.');return;}
  OQ.liste.push(fid);
  T('Texterkennung eingereiht'+(OQ.liste.length>1?' ('+OQ.liste.length+' in der Warteschlange)':'')+' - läuft im Hintergrund.');
  ocrLoop();
};
async function ocrLoop(){
  if(OQ.aktiv)return;
  OQ.aktiv=true;
  try{
    while(OQ.liste.length){
      var fid=OQ.liste[0];
      D.laufend++;dokLeise(false);
      try{await ocrDatei(fid);}
      catch(e){
        T('Texterkennung fehlgeschlagen: '+String((e&&e.message)||e).slice(0,200));
        try{await api('/files/'+encodeURIComponent(fid),{method:'PATCH',body:{ocrStatus:'failed'}});}catch(_e){}
      }finally{
        D.laufend=Math.max(0,D.laufend-1);
        OQ.liste.shift();
        dokLeise(true);
      }
    }
  }finally{OQ.aktiv=false;}
}
async function ocrDatei(fid){
  var meta=await api('/files/'+encodeURIComponent(fid)+'/meta');
  var d=meta.file;
  var typ=typVon(d.name,d.mimeType);
  if(typ!=='pdf'&&typ!=='img')throw new Error('„'+d.name+'": für diesen Dateityp gibt es keine Texterkennung.');
  var res=await fetch('/api/documents/files/'+encodeURIComponent(fid),{credentials:'same-origin'});
  if(!res.ok)throw new Error('„'+d.name+'" nicht ladbar ('+res.status+')');
  await tesseractSicher();
  var slot=null,eigen=false;
  async function worker(){
    if(slot)return slot.worker;
    if(typeof window.__ocrAcquireSlot==='function'){slot=await window.__ocrAcquireSlot();}
    else{
      slot={worker:await ((typeof window.__ocrCreateWorker==='function')?window.__ocrCreateWorker('deu+eng',1,{}):Tesseract.createWorker('deu+eng'))};
      eigen=true;
    }
    try{await slot.worker.setParameters({tessedit_pageseg_mode:'3',preserve_interword_spaces:'1',user_defined_dpi:'300'});}catch(_e){}
    return slot.worker;
  }
  try{
    var pages=[],total=1;
    if(typ==='img'){
      var bmp=await createImageBitmap(await res.blob());
      var canvas=document.createElement('canvas');
      canvas.width=bmp.width;canvas.height=bmp.height;
      canvas.getContext('2d').drawImage(bmp,0,0);
      var w=await worker();
      var out=await w.recognize(canvas);
      var txt=String((out&&out.data&&out.data.text)||'').trim();
      if(txt)pages.push({page:1,text:txt});
    }else{
      var pdfjs=await pdfjsSicher();
      var pdf=await pdfjs.getDocument({data:new Uint8Array(await res.arrayBuffer())}).promise;
      total=pdf.numPages;
      for(var p=1;p<=total;p++){
        var seite=await pdf.getPage(p);
        var nativ='';
        try{var tc=await seite.getTextContent();nativ=(tc.items||[]).map(function(it){return it.str||'';}).join(' ').replace(/\s+/g,' ').trim();}catch(_e){}
        if(nativ.length>=100){pages.push({page:p,text:nativ});continue;}
        var vp=seite.getViewport({scale:2.4});
        var c2=document.createElement('canvas');
        c2.width=vp.width;c2.height=vp.height;
        await seite.render({canvasContext:c2.getContext('2d'),viewport:vp}).promise;
        var w2=await worker();
        var o2=await w2.recognize(c2);
        var t2=String((o2&&o2.data&&o2.data.text)||'').trim();
        if(t2||nativ)pages.push({page:p,text:t2||nativ});
        if(p%5===0)T('Texterkennung „'+d.name+'": Seite '+p+' von '+total+' …');
      }
      try{pdf.destroy();}catch(_e){}
    }
    await api('/files/'+encodeURIComponent(fid)+'/text',{method:'POST',body:{pages:pages,pagesTotal:total,ocrStatus:pages.length?'done':'failed'}});
    if(pages.length)T('„'+d.name+'": Texterkennung abgeschlossen ('+pages.length+' Seite'+(pages.length===1?'':'n')+' mit Text) - jetzt per Volltext und KI auffindbar.');
    else T('„'+d.name+'": es konnte kein Text erkannt werden.');
  }finally{
    if(slot){
      if(!eigen&&typeof window.__ocrReleaseSlot==='function'){try{window.__ocrReleaseSlot(slot);}catch(_e){}}
      else if(slot.worker){try{await slot.worker.terminate();}catch(_e){}}
    }
  }
}
/* Standard-Systemprompt der KI-Suche - editierbar in der Promptbibliothek (dok.suche). */
var DOK_SUCHE_STD='Du bist die Recherche-Hilfe im Dokumentenspeicher eines rechtlichen Betreuungsbüros. Beantworte die FRAGE ausschließlich anhand der nummerierten TEXTAUSZÜGE aus den Dokumenten.\n\nREGELN:\n- Erfinde nichts. Steht die Antwort nicht in den Auszügen, sage das klar.\n- Antworte knapp, fachlich und auf Deutsch; nenne Daten, Beträge und Fristen exakt so, wie sie in den Auszügen stehen.\n- Berechne Fristen nur, wenn die nötigen Angaben (z. B. Zustelldatum, Fristdauer) in den Auszügen stehen - benenne dann die Rechenschritte kurz.\n- Fülle quellen mit den belegenden Auszügen: datei = exakter Dateiname aus dem Auszug, seite = dessen Seitenzahl. Nur tatsächlich verwendete Auszüge angeben.\n- In antwort ist einfache Markdown-Auszeichnung erlaubt (Fett, Listen).';
try{if(window.__aiTplReg)window.__aiTplReg('dok.suche',DOK_SUCHE_STD);}catch(_e){}

/* ---------- Sidebar-Eintrag (Fallakte-Gruppe, Muster Gesundheit/Posteingang) ---------- */
function triggerHTML(){
  return '<button type="button" class="service-accounts-btn no-print" data-dokumente-menu onclick="window.openDokumenteModal()">'
    +'<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg">'
    +'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>'
    +'</span><span>Datei-Explorer</span></span> <span class="ai-status-indicator" data-dokumente-wv style="margin-left:auto" title="Dokumente in Wiedervorlage">•</span></button>';
}
/* D32: Anzahl der Dokumente mit gesetzter Wiedervorlage (0 = neutraler Punkt). Die Route
   liefert nur Dateien, die der/die Angemeldete sehen darf - der Zaehler zeigt also nie mehr
   als die eigene Sicht. */
window.__dokWvIndikator=async function(){
  var ziele=document.querySelectorAll('[data-dokumente-wv]');
  if(!ziele.length)return;
  var eintraege=null;
  try{
    var r=await fetch('/api/documents/wiedervorlagen',{credentials:'same-origin'});
    if(r.ok){var j=await r.json();eintraege=Array.isArray(j.eintraege)?j.eintraege:[];}
  }catch(_e){eintraege=null;}
  var n=eintraege?eintraege.length:0;
  var faellig=eintraege?eintraege.filter(function(x){return x&&x.faellig;}).length:0;
  var titel=!eintraege?'Wiedervorlagen konnten nicht geladen werden.'
    :(n?(n+' Dokument'+(n===1?'':'e')+' in Wiedervorlage'+(faellig?(', davon '+faellig+' fällig'):', noch keines fällig')+'.')
       :'Keine Dokumente in Wiedervorlage.');
  ziele.forEach(function(el){
    el.className='ai-status-indicator';
    el.textContent=(eintraege&&n)?String(n):'•';
    el.title=titel;
  });
};
function installDokumenteMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(function(box){
    if(box.querySelector('[data-dokumente-menu]'))return;
    var tmp=document.createElement('div');tmp.innerHTML=triggerHTML();
    var btn=tmp.firstElementChild;
    /* Oberste Ebene, direkt vor der Gruppe "Fallakte" - also unter "Adressbuch".
       Die endgueltige Position setzt ohnehin reorder() (ORDER-Liste). */
    var grp=box.querySelector('details[data-group-fallakte]');
    if(grp)box.insertBefore(btn,grp);else box.appendChild(btn);
  });
}
/* ===== D34: Schmalmodus des Explorers (Muster mx-narrow des Mail-Moduls) =====
   Unter DOK_THRESH wird der Ordnerbaum zum Overlay; ein „☰ Ordner"-Knopf oben links
   klappt ihn auf, ein Klick auf einen Ordner (oder auf den Hintergrund) wieder zu.
   Gemessen wird die BREITE DER APP (nicht des Fensters) - so wirkt es im Solo-Fenster,
   im Modal und im eingebetteten Fall gleichermassen. ResizeObserver deckt das
   Verkleinern des Solo-Fensters ab, window.resize ist der Rückfall. */
(function(){
  var DOK_THRESH=760;
  /* Der Wunsch des Nutzers ueberlebt den Neuaufbau der Oberflaeche (render() ersetzt
     modalBody.innerHTML komplett) - deshalb lebt der Zustand hier, nicht im DOM. */
  var baumOffen=false;
  function knopfText(){return baumOffen?'✕ Ordner ausblenden':'☰ Ordner';}
  function einbauen(app){
    if(!app.querySelector(':scope>.dok-narrowbar')){
      var bar=document.createElement('div');bar.className='dok-narrowbar';
      bar.innerHTML='<button type="button" class="dok-nbtn" data-doktg="baum" title="Ordnerleiste ein- oder ausblenden - sie bleibt offen, bis sie hier wieder geschlossen wird">'+knopfText()+'</button>';
      bar.addEventListener('click',function(e){
        var b=e.target.closest('[data-doktg]');if(!b)return;
        e.preventDefault();e.stopPropagation();
        baumOffen=app.classList.toggle('dok-show-baum');
        b.textContent=knopfText();
      });
      app.appendChild(bar);
    }
    /* Auf schmalen Geraeten liegt der Ordnerbaum als Ueberlagerung ueber dem Inhalt. Waehlt man
       dort einen Ordner, will man dessen Inhalt sehen - die Ueberlagerung muss sich also selbst
       schliessen, sonst verdeckt sie genau das Ergebnis des eigenen Klicks. Der Griff zum Auf-
       und Zuklappen eines Astes (.dok-chev) ist davon ausgenommen: er waehlt keinen Ordner aus. */
    var baum=app.querySelector(':scope>.dok-baum');
    if(baum&&!baum.__dokAutoZu){
      baum.__dokAutoZu=true;
      baum.addEventListener('click',function(e){
        if(!app.classList.contains('dok-narrow'))return;
        if(e.target.closest('.dok-chev'))return;
        if(!e.target.closest('.dok-o,.dok-bh'))return;
        baumOffen=false;
        app.classList.remove('dok-show-baum');
        var knopf=app.querySelector(':scope>.dok-narrowbar [data-doktg]');
        if(knopf)knopf.textContent=knopfText();
      });
    }
  }
  function pruefe(app){
    if(!app||dokMobil())return;
    var b=app.getBoundingClientRect().width;
    var schmal=b>0&&b<DOK_THRESH;
    if(schmal!==app.classList.contains('dok-narrow')){
      app.classList.toggle('dok-narrow',schmal);
      if(schmal)einbauen(app);else app.classList.remove('dok-show-baum');
    }
    /* Nach einem Neuaufbau ist die App frisch: gemerkten Zustand wieder herstellen. */
    if(schmal)app.classList.toggle('dok-show-baum',baumOffen);
  }
  function verdrahte(app){
    if(app.__dokResp)return;app.__dokResp=true;
    /* D35: KEIN automatisches Schliessen - weder beim Ordnerklick noch beim Klick daneben.
       Der Baum bleibt sichtbar, bis der Umschalt-Knopf ihn wieder zuklappt. */
    try{var ro=new ResizeObserver(function(){pruefe(app);});ro.observe(app);app.__dokRo=ro;}catch(_e){}
    pruefe(app);
  }
  function sicherstellen(){
    var app=document.querySelector('#modal .dok-app');
    if(app){verdrahte(app);pruefe(app);}
    return app;
  }
  window.__dokSchmalPruefen=function(){return sicherstellen();};
  var offen=false;
  function planen(){if(offen)return;offen=true;setTimeout(function(){offen=false;sicherstellen();},50);}
  function start(){
    var mb=document.getElementById('modalBody');
    if(mb){try{new MutationObserver(planen).observe(mb,{childList:true,subtree:true});}catch(_e){}}
    window.addEventListener('resize',function(){var app=document.querySelector('#modal .dok-app');if(app)pruefe(app);});
    sicherstellen();
  }
  if(document.readyState!=='loading')start();else document.addEventListener('DOMContentLoaded',start);
})();
/* Mobile Datei-Explorer: Originalknoten und Fachfunktionen im gemeinsamen Ansichtsrahmen. */
var DM={view:null,storage:null,detail:null,select:false,search:false,tree:false,form:null,guard:null,dialog:null,busy:false,error:'',scroll:0,context:'',readStorage:null};
function dokMobil(){return document.documentElement.classList.contains('mobile-online-active')&&!!window.__mobileUI;}
function dmNode(tag,cls,text){return window.__mobileUI.node(tag,cls,text);}
function dmButton(opts){return window.__mobileUI.button(opts);}
function dmMark(view,cls){view.root.classList.add('mobile-module-view','dok-mobile-view');if(cls)view.root.classList.add(cls);view.root.dataset.mobileModule='documents';el('modal').dataset.mobileView='documents';el('modal').dataset.mobileViewProfile='bespoke';return view;}
function dmAccess(root){
  root.querySelectorAll('button[title],input[title],select[title]').forEach(function(e){if(!e.getAttribute('aria-label'))e.setAttribute('aria-label',e.title);});
  root.querySelectorAll('button:not([type])').forEach(function(e){e.type='button';});
  root.querySelectorAll('[onclick]:not(button):not(input):not(select):not(label)').forEach(function(e){if(e.children.length&&e.matches('tr,.dok-kachel'))return;e.tabIndex=0;e.setAttribute('role','button');e.onkeydown=function(v){if(v.target===e&&(v.key==='Enter'||v.key===' ')){v.preventDefault();e.click();}};});
  root.querySelectorAll('button.dok-mehr').forEach(function(e){if(!e.getAttribute('aria-label'))e.setAttribute('aria-label','Dateiaktionen');});
  root.querySelectorAll('[data-dokid]').forEach(function(row){row.tabIndex=0;row.setAttribute('role','button');row.onkeydown=function(e){if(e.target===row&&(e.key==='Enter'||e.key===' ')){e.preventDefault();row.click();}};var name=row.querySelector('.tdn');if(name&&!name.querySelector('.dok-mobile-meta')){var cells=row.children,meta=[cells[2]?.textContent,cells[3]?.textContent,cells[4]?.textContent&&cells[4].textContent!=='—'?cells[4].textContent+' Seiten':''].filter(Boolean).join(' · ');name.append(dmNode('small','dok-mobile-meta',meta));}var checkbox=row.querySelector('input[type=checkbox]');if(checkbox)checkbox.setAttribute('aria-label','Datei auswählen');});
  root.querySelectorAll('a[onclick]').forEach(function(e){if(!e.hasAttribute('href'))e.setAttribute('role','button');});
}
function dmAdopt(){
  DM.mobile=dokMobil();if(!dokMobil()||DM.form||D.lese.an)return;
  var app=el('modalBody').querySelector('.dok-app');if(!app||!el('dokLauf'))return;
  app.querySelectorAll('.dok-tisch').forEach(function(t){t.classList.add('mobile-keep-table');t.classList.remove('mobile-card-table');});app.classList.add('dok-mobile-app');app.classList.toggle('dok-mobile-selecting',DM.select);
  DM.storage=dmNode('div','dok-mobile-storage');DM.storage.hidden=true;DM.storage.append(...app.children);app.append(DM.storage);
  var d=DM.detail&&dmOriginalFileLookup(DM.detail);if(!d)DM.detail=null;
  var ui=window.__mobileUI,read=!!d,view=dmMark(ui.createView({kind:read?'detail':'list',title:read?'Datei':'Datei-Explorer',subtitle:read?d.name:bereichLabel(),onBack:read?function(){DM.detail=null;render();}:undefined,actions:read?[{label:'Weitere Dateiaktionen',icon:'more',iconOnly:true,onClick:function(e){__dok.mehrMenue(e,d.id);}}]:[
    {label:'Dateien durchsuchen',icon:'search',iconOnly:true,onClick:function(){DM.search=!DM.search;render();if(DM.search)el('dokSuchfeld').focus();}},
    {label:'Dateien filtern',icon:'filter',iconOnly:true,disabled:D.suchModus!=='name',onClick:dmFilter},
    {label:'Weitere Explorer-Aktionen',icon:'more',iconOnly:true,onClick:dmActions}
  ]}));DM.view=view;app.append(view.root);
  if(read){
    var oldPanel=D.panelAn;D.panelAn=true;panelSync();D.panelAn=oldPanel;var panel=el('dokPanel');if(panel){panel.firstElementChild.hidden=true;var pdf=panel.querySelector('iframe[title="PDF-Vorschau"]');if(pdf&&D.imKorb){pdf.parentElement.remove();}else if(pdf){var preview=dmButton({label:'PDF-Vorschau öffnen',icon:'document',onClick:function(){__dok.vorschau(d.id);}});preview.classList.add('dok-mobile-preview');pdf.parentElement.replaceWith(preview);}if(D.imMount||D.imSpiegel||D.imKorb){panel.querySelectorAll('a[onclick]').forEach(function(a){if(D.imKorb||!/herunterladen/.test(a.getAttribute('onclick')))a.remove();});}view.content.append(panel);}
    view.actionBar.hidden=false;
    if(D.imKorb)view.actionBar.append(dmButton({label:'Wiederherstellen',primary:true,disabled:!darfSchreiben(),onClick:function(){__dok.wiederherstellen(d.id);}}));
    else view.actionBar.append(dmButton({label:'Lesen',primary:true,onClick:function(){__dok.leseOeffnen(d.id);}}),dmButton({label:'Herunterladen',onClick:function(){__dok.herunterladen(d.id);}}));
  }else{
    var controls=dmNode('div','mobile-module-controls dok-mobile-controls'),tabs=dmNode('div','mobile-module-segments');
    tabs.append(dmButton({label:'Dateien',onClick:function(){DM.select=false;D.auswahl={};render();}}),dmButton({label:'Ordner und Fälle',onClick:dmTree}));tabs.firstElementChild.setAttribute('aria-pressed','true');controls.append(tabs);
    var path=DM.storage.querySelector('.dok-pfad');if(path)controls.append(path);
    var search=DM.storage.querySelector('.dok-such');search.hidden=!DM.search&&!D.suche&&!D.nameFilter;controls.append(search);var input=search.querySelector('#dokSuchfeld');input.type='search';input.setAttribute('aria-label','Dateien durchsuchen');if(D.suchModus!=='name'&&!D.suche&&DM.query)input.value=DM.query;
    view.header.after(controls);view.content.append(el('dokLauf'));if(D.gekuerzt&&D.ansicht==='kacheln')view.content.append(dmButton({label:'Alle '+(D.gekuerzt+300)+' Dateien anzeigen',onClick:function(){__dok.alleZeigen();}}));dmListMeta();dmSelection();
    if(darfSchreiben()&&D.bereich!=='management'&&!D.imKorb&&!D.imSpiegel){var fab=dmButton({label:'Dateien hochladen',icon:'plus',iconOnly:true,primary:true,onClick:function(){dmUpload([]);}});fab.classList.add('mobile-module-fab');view.root.append(fab);}
  }
  if(DM.error){var notice=dmNode('div','mobile-module-notice dok-mobile-error',DM.error);notice.setAttribute('role','alert');notice.append(dmButton({label:'Erneut laden',onClick:function(){(DM.retry||dmRefresh)();}}));view.content.prepend(notice);}
  dmAccess(app);var context=ortSchluessel(ortAktuell());if(context===DM.context&&!read)view.content.scrollTop=DM.scroll;DM.context=context;
}
function dmListMeta(){if(!DM.view||DM.detail)return;var controls=DM.view.root.querySelector('.dok-mobile-controls');if(!controls)return;var note=controls.querySelector('.dok-mobile-count');if(!note){note=dmNode('small','mobile-module-count dok-mobile-count');controls.append(note);}var filters=['fTyp','fZeit','fGr','tagFilter'].filter(function(k){return D[k];}).length;note.textContent=gefiltert().length+(gefiltert().length===1?' Datei':' Dateien')+(filters?' · '+filters+' Filter aktiv':'')+(D.imKorb?' · Papierkorb':'')+(!darfSchreiben()?' · nur Lesen':'');}
function dmSelection(){if(!dokMobil()||!DM.view||DM.detail)return;var footer=DM.view.actionBar;footer.replaceChildren();footer.hidden=!DM.select;if(DM.select){footer.append(dmButton({label:Object.keys(D.auswahl).length+' ausgewählt · Aktionen',primary:true,onClick:dmActions}),dmButton({label:'Auswahl beenden',onClick:function(){DM.select=false;D.auswahl={};render();}}));}}
function dmProxy(title,sources,extra){window.__mobileUI.openSheet(title,function(body){body.classList.add('mobile-module-menu');for(var source of sources){if(!source)continue;var label=source.getAttribute('aria-label')||source.title||source.textContent.trim();body.append(dmButton({label:label,disabled:source.disabled,onClick:(function(s){return function(){window.__mobileUI.closeSheet();s.click();};})(source)}));}if(extra)extra(body);});}
function dmActions(){
  var app=el('modalBody').querySelector('.dok-app');if(!app)return;
  var buttons=[...app.querySelectorAll('.dok-wz>button,.dok-kopf>button')].filter(function(b){return !/panelToggle/.test(b.getAttribute('onclick')||'');});
  dmProxy('Explorer-Aktionen',buttons,function(body){body.prepend(dmButton({label:DM.select?'Auswahl beenden':'Dateien auswählen',disabled:!!D.suche,onClick:function(){window.__mobileUI.closeSheet();DM.select=!DM.select;if(!DM.select)D.auswahl={};render();}}));
    if(DM.select){body.append(dmButton({label:'Alle Dateien auswählen',onClick:function(){window.__mobileUI.closeSheet();__dok.alleHaken(true);}}),dmButton({label:'Auswahl als ZIP',disabled:!Object.keys(D.auswahl).length,onClick:function(){window.__mobileUI.closeSheet();__dok.multiZip();}}),dmButton({label:'Auswahl verschieben',disabled:!darfSchreiben()||!wahlEchte().length,onClick:function(){window.__mobileUI.closeSheet();__dok.multiVerschieben();}}));}
    body.append(dmButton({label:'Neu laden',onClick:function(){window.__mobileUI.closeSheet();dmRefresh();}}),dmButton({label:'Ordner und Fälle',onClick:dmTree}),dmButton({label:'Ordner verschieben',disabled:!darfSchreiben()||D.imMount||D.imSpiegel||D.bereich==='management',onClick:dmMoveFolder}));
  });
}
function dmTree(){
  var tree=el('dokBaum'),area=el('dokBereich');if(!tree||!area)return;DM.tree=true;
  window.__mobileUI.openSheet('Ordner und Fälle',function(body){body.classList.add('dok-mobile-tree');var label=dmNode('label','mobile-module-field','Bereich oder Fall');area.setAttribute('aria-label','Bereich oder Fall');label.append(area);body.append(label,tree);
    var actions=dmNode('div','dok-mobile-tree-actions');body.append(actions);actions.append(dmButton({label:'Alle Ordner aufklappen',onClick:function(){__dok.baumAlleAuf();}}),dmButton({label:'Alle Ordner zuklappen',onClick:function(){__dok.baumAlleZu();}}),dmButton({label:'Zuletzt geöffnet leeren',onClick:function(){__dok.zuletztLeeren();}}));dmAccess(body);
  },{cleanup:function(){DM.tree=false;if(DM.storage?.isConnected){DM.storage.append(tree);DM.storage.append(area);}}});
}
async function dmFilter(){if(!D.cfgLite)await ladeCfgLite();var ui=window.__mobileUI,body=dmNode('div','mobile-module-filter'),draft={fTyp:D.fTyp||'',fZeit:D.fZeit||'',fGr:D.fGr||'',tagFilter:D.tagFilter||'',sort:D.sort.feld,order:D.sort.auf?'asc':'desc'};
 function draw(){body.replaceChildren();var field=function(label,key,opts){ui.field(body,label,opts,draft[key],function(v){draft[key]=v;});};field('Dateityp','fTyp',[['','Alle Dateitypen'],['pdf','PDF'],['img','Bilder'],['video','Video'],['audio','Audio'],['sonst','Andere Dateien']]);field('Zeitraum','fZeit',[['','Alle Zeiträume'],['7','Letzte 7 Tage'],['30','Letzte 30 Tage'],['365','Letztes Jahr']]);field('Dateigröße','fGr',[['','Alle Größen'],['1','Über 1 MB'],['10','Über 10 MB']]);field('Markierung','tagFilter',[['','Alle Markierungen'],...tagDefs().map(function(t){return[t.id,t.name];})]);field('Sortieren nach','sort',[['name','Name'],['datum','Geändert'],['groesse','Größe'],['seiten','Seiten']]);field('Reihenfolge','order',[['asc','Aufsteigend'],['desc','Absteigend']]);}draw();ui.openFilter({title:'Dateien filtern',content:body,onReset:function(){Object.assign(draft,{fTyp:'',fZeit:'',fGr:'',tagFilter:'',sort:'name',order:'asc'});draw();},onApply:function(){for(var k of ['fTyp','fZeit','fGr','tagFilter'])D[k]=draft[k];D.sort={feld:draft.sort,auf:draft.order==='asc'};D.zeigAlle=false;prefsMerken();render();}});
}
async function dmRefresh(){try{await ladeBaum();await ladeListe();DM.error='';DM.retry=null;render();}catch(e){DM.error=e.message;render();}}
function dmMoveFolder(){
  window.__mobileUI.closeSheet();var body=dmNode('div','mobile-module-filter'),from=D.ordner||D.baum.folders[0]?.id||'',to='';
  function draw(){body.replaceChildren();window.__mobileUI.field(body,'Ordner',D.baum.folders.map(function(f){return[f.id,ordnerPfad(f.id).join(' › ')];}),from,function(v){from=v;to='';draw();});window.__mobileUI.field(body,'Zielordner',[['','Hauptordner'],...D.baum.folders.filter(function(f){return f.id!==from&&!nachfahren(from).includes(f.id);}).map(function(f){return[f.id,ordnerPfad(f.id).join(' › ')];})],to,function(v){to=v;});}draw();window.__mobileUI.openFilter({title:'Ordner verschieben',content:body,applyLabel:'Verschieben',onApply:async function(){if(!from)return false;await api('/folders/'+encodeURIComponent(from),{method:'PATCH',body:{parentId:to}});await ladeBaum();render();}});
}
var dmOriginalRender=render;render=function(){
 if(!dokMobil())return dmOriginalRender.apply(this,arguments);
 if(DM.navigation||DM.form||DM.dialog?.guard?.active()||document.querySelector('[data-mobile-chat-layer]')||D.lese.an||!el('modalBody').querySelector('.dok-app,.dok-lese'))return;
 var tree=DM.tree;if(tree)window.__mobileUI.closeSheet();if(DM.view?.root.isConnected&&!DM.detail)DM.scroll=DM.view.content.scrollTop;
 var result=dmOriginalRender.apply(this,arguments);dmAdopt();if(tree)dmTree();return result;
};
var dmOriginalRow=__dok.zeileWahl;__dok.zeileWahl=function(id,ev){if(!dokMobil())return dmOriginalRow(id,ev);if(DM.select){D.fokus=id;__dok.haken(id,!D.auswahl[id]);}else{DM.detail=id;D.fokus=id;D.auswahl={};render();}};
var dmOriginalName=__dok.nameKlick;__dok.nameKlick=function(ev,id){if(!dokMobil())return dmOriginalName(ev,id);ev.stopPropagation();__dok.zeileWahl(id,ev);};
var dmOriginalTyping=__dok.suchTippen;__dok.suchTippen=function(){if(dokMobil())DM.query=el('dokSuchfeld')?.value||'';dmOriginalTyping();if(dokMobil()){el('dokLauf').querySelectorAll('.dok-tisch').forEach(function(t){t.classList.add('mobile-keep-table');});dmListMeta();dmAccess(el('dokLauf'));}};
var dmOriginalSelection=wahlLeisteSync;wahlLeisteSync=function(){if(!dokMobil())return dmOriginalSelection();el('dokWahlLeiste')?.remove();dmSelection();};
for(var dmNavName of ['bereichWahl','ordnerWahl','korbWahl','mountWahl','mountSub','mountSprung','spiegelWahl','spiegelSub','spiegelSprung','navZurueck','navVor','pfadWahl','trefferZeigen']){(function(name){var previous=__dok[name];__dok[name]=function(){if(!dokMobil())return previous.apply(this,arguments);return dmNavigate(previous,[...arguments]);};})(dmNavName);}
var dmOriginalPopup=popupZeigen;popupZeigen=function(ev,inside){if(!dokMobil())return dmOriginalPopup(ev,inside);__dok.popupZu();popupEl=dmNode('div','dok-pop dok-mobile-popup');popupEl.innerHTML=inside;var keep=popupEl;window.__mobileUI.openSheet(keep.querySelector('.kopf')?.textContent||'Dateiaktionen',function(body){body.classList.add('dok-mobile-popup-sheet');body.append(keep);dmAccess(keep);if(!darfSchreiben())keep.querySelectorAll('button').forEach(function(b){if(/__dok\.(tagDialog|notizDialog|wvDialog)\(/.test(b.getAttribute('onclick')||''))b.disabled=true;});},{cleanup:function(){keep.remove();if(popupEl===keep)popupEl=null;}});};
var dmOriginalPopupClose=__dok.popupZu;__dok.popupZu=function(){if(popupEl?.classList.contains('dok-mobile-popup'))window.__mobileUI.closeSheet();return dmOriginalPopupClose();};
function dmDialogAdopt(id){
 if(!dokMobil())return;var overlay=el(id),card=overlay?.querySelector('.dok-dlg');if(!card||card.querySelector('.dok-mobile-dialog'))return;
 var heading=card.querySelector('h3'),title=heading?.textContent||'Datei bearbeiten';if(heading)heading.remove();var footer=card.querySelector(':scope>.dok-dlg-fuss');if(footer)footer.remove();var content=dmNode('div','dok-mobile-fields');content.append(...card.childNodes);
 var view=dmMark(window.__mobileUI.createView({kind:content.querySelector('input,textarea,select')?'form':'detail',title:title,subtitle:bereichLabel(),onBack:dmLeaveDialog,body:content,footer:footer?[footer]:[]}),'dok-mobile-dialog');card.append(view.root);el('modalBody').append(overlay);overlay.classList.add('dok-mobile-overlay');overlay.onclick=function(e){if(e.target===overlay)dmLeaveDialog();};card.querySelectorAll('[onclick]').forEach(function(b){if(/^__dok\.(d8Zu|dlgZu)\(\);?$/.test(b.getAttribute('onclick'))){b.removeAttribute('onclick');b.onclick=dmLeaveDialog;}});dmAccess(card);
 var close=id==='dokDlg'?dmOriginalSettingsClose:dmOriginalD8Close;
 var record={id:id,view:view,guard:null,parent:DM.dialog};record.guard=window.__mobileUI.guardForm({root:view.root,discard:function(){close();dmDialogRestore(record);}});DM.dialog=record;if(id==='dokDlg'){record.edited=false;var dirty=record.guard.dirty;record.guard.dirty=function(){return record.edited&&dirty();};view.root.addEventListener('input',function(){record.edited=true;});view.root.addEventListener('change',function(){record.edited=true;});}
}
var dmOriginalD8=d8Dlg;d8Dlg=function(inside){dmOriginalD8(inside);dmDialogAdopt('dokD8Dlg');};
var dmOriginalD8Close=__dok.d8Zu,dmOriginalSettingsClose=__dok.dlgZu;
function dmDialogRestore(record){if(DM.dialog===record){DM.dialog=record.parent?.view.root.isConnected?record.parent:null;DM.dialog?.guard.activate();}}
function dmForceDialogClose(){var r=DM.dialog;if(!r)return;r.guard.release();(r.id==='dokDlg'?dmOriginalSettingsClose:dmOriginalD8Close)();dmDialogRestore(r);}
function dmLeaveDialog(){var r=DM.dialog;if(r)r.guard.leave(function(){render();});}
for(var dmCloseName of ['d8Zu','dlgZu']){(function(name){var old=__dok[name];__dok[name]=function(){var r=DM.dialog;if(dokMobil()&&r?.id===(name==='d8Zu'?'dokD8Dlg':'dokDlg')){r.guard.release();dmDialogRestore(r);}return old();};})(dmCloseName);}
var dmOriginalSettings=__dok.einstellungen;__dok.einstellungen=async function(target){await dmOriginalSettings(target);if(!target)dmDialogAdopt('dokDlg');};
async function dmSaveDialog(action){var r=DM.dialog;if(!r||r.guard.busy)return false;r.guard.busy=true;var buttons=[...r.view.root.querySelectorAll('button,input,select,textarea')],disabled=buttons.map(function(b){return b.disabled;});buttons.forEach(function(b){b.disabled=true;});try{await action();dmForceDialogClose();try{await ladeListe();}catch(e){DM.error='Gespeichert. Die Dateiliste konnte noch nicht aktualisiert werden: '+e.message;}render();return true;}catch(e){dmInlineError(r.view.content,e.message);return false;}finally{r.guard.busy=false;buttons.forEach(function(b,i){b.disabled=disabled[i];});}}
function dmInlineError(parent,message){var n=parent.querySelector('.dok-mobile-inline-error');if(!n){n=dmNode('p','mobile-module-notice dok-mobile-inline-error');n.setAttribute('role','alert');parent.prepend(n);}n.textContent=message;}
for(var dmSaveName of ['notizSpeichern','tagSpeichern','wvSpeichern','wvEntfernen']){(function(name){var old=__dok[name];__dok[name]=function(id){if(!dokMobil()||!DM.dialog)return old(id);return dmSaveDialog(async function(){var suffix,body;if(name==='notizSpeichern'){suffix='note';body={note:el('dokNotizFeld').value};}else if(name==='tagSpeichern'){suffix='tags';body={tags:[...document.querySelectorAll('.dokTagWahl:checked')].map(function(e){return e.value;})};}else{suffix='wiedervorlage';body=name==='wvEntfernen'?{datum:''}:{datum:el('dokWvDatum').value,notiz:el('dokWvNotiz').value};if(name==='wvSpeichern'&&!body.datum)throw Error('Bitte ein Datum wählen.');}await api('/files/'+encodeURIComponent(id)+'/'+suffix,{method:'PATCH',body:body});if(suffix==='wiedervorlage'){window.__dokWvIndikator?.();window.__caseOverview?.refresh?.();}});};})(dmSaveName);}
function dmNameForm(title,value,save){d8Dlg('<h3>'+esc(title)+'</h3><label class="mobile-module-field">Name<input id="dokMobileName" value="'+esc(value)+'" autocomplete="off"></label><div class="dok-dlg-fuss"><button class="dok-btn" onclick="__dok.d8Zu()">Abbrechen</button><button id="dokMobileNameSave" class="dok-btn pri">Speichern</button></div>');el('dokMobileName').setAttribute('aria-label','Name');el('dokMobileNameSave').onclick=function(){return dmSaveDialog(async function(){var n=el('dokMobileName').value.trim();if(!n)throw Error('Bitte einen Namen eingeben.');await save(n);await ladeBaum();});};}
var dmOriginalNewFolder=__dok.neuerOrdner;__dok.neuerOrdner=function(parent){if(!dokMobil())return dmOriginalNewFolder(parent);if(!darfSchreiben()||D.bereich==='management'||D.imMount||D.imSpiegel||D.imKorb)return;var target=parent===undefined?D.ordner:parent;dmNameForm('Neuer Ordner','',function(name){return api('/folders',{method:'POST',body:{area:D.bereich,caseId:D.caseId,parentId:target,name:name}});});};
var dmOriginalRenameFolder=__dok.ordnerUmbenennen;__dok.ordnerUmbenennen=function(id){if(!dokMobil())return dmOriginalRenameFolder(id);if(!darfSchreiben())return;dmNameForm('Ordner umbenennen',ordnerName(id),function(name){return api('/folders/'+encodeURIComponent(id),{method:'PATCH',body:{name:name}});});};
var dmOriginalRename=__dok.umbenennen;__dok.umbenennen=function(id){if(!dokMobil())return dmOriginalRename(id);if(!darfSchreiben())return;dmNameForm('Datei umbenennen',dateiVon(id)?.name||'',function(name){return api('/files/'+encodeURIComponent(id),{method:'PATCH',body:{name:name}});});};
function dmUpload(files,replaceId){
 if(!dokMobil()||DM.form||!darfSchreiben()||D.bereich==='management'||D.imKorb||D.imSpiegel)return;
 var ui=window.__mobileUI,body=dmNode('div','dok-mobile-upload-fields'),data={files:files.map(function(f){return{file:f,name:f.name,done:false,id:null};}),area:D.bereich,caseId:D.caseId,folderId:D.ordner,mountId:D.imMount?D.mntId:'',mountPath:D.mntTeile.join('/'),replaceId:replaceId||'',error:'',folders:(D.baum.folders||[]).map(function(f){return Object.assign({},f);})};
 var view=dmMark(ui.createView({kind:'form',title:replaceId?'Neue Dateiversion':'Dateien hochladen',subtitle:bereichLabel()+' · '+(D.imMount?D.mntLabel:ordnerName(D.ordner)),onBack:function(){DM.guard.leave(function(){});},body:body,footer:[{label:'Abbrechen',onClick:function(){DM.guard.leave(function(){});}},{label:'Hochladen',primary:true,onClick:submit}]}),'dok-mobile-upload');
 var app=el('modalBody').querySelector('.dok-mobile-app');if(app)app.hidden=true;el('modalBody').append(view.root);DM.form={view:view,data:data};
 function finish(){DM.guard?.release();DM.guard=null;DM.form=null;view.root.remove();if(app)app.hidden=false;render();}
 function draw(){body.replaceChildren();if(data.error)dmInlineError(body,data.error);var wrap=dmNode('label','mobile-module-field','Dateien auswählen'),input=dmNode('input');input.type='file';input.multiple=!replaceId;input.setAttribute('aria-label','Dateien auswählen');input.onchange=function(){var selected=[...input.files];if(replaceId)data.files=[];data.files.push(...selected.map(function(f){return{file:f,name:f.name,done:false,id:null};}));draw();};wrap.append(input);body.append(wrap);if(!data.mountId&&!replaceId){var directory=dmNode('label','mobile-module-field','Ordner samt Unterordnern auswählen'),picker=dmNode('input');picker.type='file';picker.multiple=true;picker.setAttribute('webkitdirectory','');picker.setAttribute('aria-label','Ordner hochladen');picker.onchange=function(){data.files.push(...[...picker.files].map(function(file){return{file:file,name:file.name,relativePath:file.webkitRelativePath,done:false,id:null};}));draw();};directory.append(picker);body.append(directory);}
  if(!data.mountId&&!replaceId)ui.field(body,'Zielordner',[['','Hauptordner'],...D.baum.folders.map(function(f){return[f.id,ordnerPfad(f.id).join(' › ')];})],data.folderId,function(v){data.folderId=v;});
  for(var [index,item] of data.files.entries()){var row=dmNode('section','mobile-module-section'),label=dmNode('label','mobile-module-field','Dateiname'),name=dmNode('input');name.value=item.name;name.disabled=!!item.id||item.done||!!replaceId;name.setAttribute('aria-label','Dateiname '+(index+1));name.oninput=(function(it){return function(){it.name=this.value;};})(item);label.append(name);row.append(label,dmNode('small','',(item.relativePath?item.relativePath+' · ':'')+grFmt(item.file.size)+(item.done?' · Hochgeladen':item.error?' · '+item.error:'')));if(!item.done)row.append(dmButton({label:'Datei entfernen',onClick:(function(i){return function(){data.files.splice(i,1);draw();};})(index)}));body.append(row);}
  if(!data.files.length)body.append(dmNode('p','mobile-module-notice','Dateien vom Gerät auswählen.'));
 }draw();DM.guard=ui.guardForm({root:view.root,discard:finish,extra:function(){return JSON.stringify(data.files.map(function(x){return[x.name,x.file.size,x.id,x.done];}));}});
 async function submit(){if(DM.busy)return;if(!data.files.length){dmInlineError(body,'Bitte mindestens eine Datei auswählen.');return;}data.error='';DM.busy=true;DM.guard.busy=true;view.root.setAttribute('aria-busy','true');view.root.querySelectorAll('button,input,select').forEach(function(e){e.disabled=true;});
  try{var S=window.__dokStrom;if(S?.pruefen)await S.pruefen();for(var item of data.files){if(item.done)continue;try{var folder=data.folderId;for(var part of (item.relativePath||'').split('/').slice(0,-1)){if(!part||part==='.'||part==='..')throw Error('Ungültiger Ordnerpfad.');var match=data.folders.find(function(f){return f.parentId===folder&&f.name===part;});if(!match){var created=await api('/folders',{method:'POST',body:{area:data.area,caseId:data.caseId,parentId:folder,name:part}});match={id:created.id,parentId:folder,name:part};data.folders.push(match);}folder=match.id;}var limit=data.mountId?(S?.grenzeAlt||250*1048576):(S?.grenze?.()||1024*1048576);if(item.file.size>limit)throw Error('Datei überschreitet die Upload-Grenze ('+grFmt(limit)+').');if(!item.name.trim())throw Error('Bitte einen Dateinamen eingeben.');var r;
    if(data.mountId)r=await api('/mounts/'+encodeURIComponent(data.mountId)+'/upload',{method:'POST',body:{pfad:data.mountPath,fileName:item.name,dataBase64:await dateiAlsBase64(item.file)}});
    else if(data.replaceId)r=S?.ersetzen?await S.ersetzen(data.replaceId,item.file):await api('/files/'+encodeURIComponent(data.replaceId)+'/ersetzen',{method:'POST',body:{mimeType:item.file.type,dataBase64:await dateiAlsBase64(item.file)}});
    else r=S?.upload?await S.upload({area:data.area,caseId:data.caseId,folderId:folder,file:item.file,name:item.name}):await api('/files',{method:'POST',body:{area:data.area,caseId:data.caseId,folderId:folder,fileName:item.name,mimeType:item.file.type||'application/octet-stream',dataBase64:await dateiAlsBase64(item.file)}});
    item.id=r?.id||data.replaceId;item.done=true;item.error='';if(r?.ocrStatus==='pending'&&item.id){if(typVon(item.name,item.file.type)==='pdf')textAusPdf(item.id,item.file).catch(function(){});else __dok.ocrStart(item.id);}
   }catch(e){item.error=e.abgebrochen?'Upload abgebrochen':e.message;}}
   if(data.files.every(function(x){return x.done;})){await ladeBaum();await ladeListe();finish();T('Dateien hochgeladen.');}else{data.error='Nicht alle Dateien wurden hochgeladen. Erfolgreiche Dateien werden beim erneuten Versuch übersprungen.';}
  }catch(e){data.error=e.message;}finally{DM.busy=false;if(DM.guard)DM.guard.busy=false;view.root.setAttribute('aria-busy','false');view.actionBar.querySelectorAll('button').forEach(function(b){b.disabled=false;});if(DM.form)draw();}
 }
}
var dmOriginalUploadChoice=__dok.uploadWahl;__dok.uploadWahl=function(input){if(!dokMobil())return dmOriginalUploadChoice(input);var files=[...input.files];input.value='';dmUpload(files);};
var dmOriginalReplace=__dok.ersetzenWahl;__dok.ersetzenWahl=function(id){if(!dokMobil())return dmOriginalReplace(id);dmUpload([],id);};
/* Die originalen Reader-Aktionen bleiben erhalten, werden mobil aber in eigene Gruppen gesetzt. */
function dmReadToolSection(title,content){
 var section=dmNode('section','dok-mobile-tool-section');
 section.setAttribute('aria-label',title);section.append(dmNode('h3','dok-mobile-tool-title',title),content);return section;
}
function dmReadToolsPrepare(tools){
 tools.classList.add('dok-mobile-tools');
 var group=tools.querySelector('.dok-werkzeuggruppe'),extra=el('dokWerkExtra'),full=el('dokLeseVollbildBtn');
 var minus=tools.querySelector('button[onclick="__dok.leseZoom(-80)"]'),plus=tools.querySelector('button[onclick="__dok.leseZoom(80)"]');
 group.querySelectorAll('button').forEach(function(button){
  var label=button.textContent.trim();button.setAttribute('aria-label',label);
  [...button.childNodes].filter(function(n){return n.nodeType===3;}).forEach(function(n){n.remove();});
  button.append(dmNode('span','dok-mobile-tool-label',label));
 });
 var zoom=dmNode('div','dok-mobile-zoom'),value=dmNode('output','dok-mobile-zoom-value');value.setAttribute('aria-label','Vergrößerung');value.setAttribute('aria-live','polite');
 minus.setAttribute('aria-label','Verkleinern');plus.setAttribute('aria-label','Vergrößern');zoom.append(minus,value,plus);
 var display=dmNode('div','dok-mobile-read-display'),displayButtons=dmNode('div','dok-mobile-display-buttons');
 displayButtons.append(dmButton({label:'Seitenbreite',onClick:function(){__dok.leseZoom(dmReadFitWidth()-D.lese.pw);}}),full);display.append(zoom,displayButtons);
 // Entfernt nur die doppelte Explorer-Navigation und Kontextzeile aus dem Werkzeugblatt.
 tools.replaceChildren(dmReadToolSection('Werkzeug wählen',group),dmReadToolSection('Zeichenoptionen',extra),dmReadToolSection('Ansicht',display));
 var note=dmNode('p','dok-mobile-read-hint');note.setAttribute('role','status');tools.prepend(note);
 dmReadExtraAdopt();dmReadToolsSync();
}
function dmReadFitWidth(){return Math.max(240,Math.min(640,document.documentElement.clientWidth-30));}
function dmReadExtraAdopt(){
 var box=el('dokWerkExtra');if(!dokMobil()||!box?.closest('.dok-mobile-tools'))return;
 box.querySelectorAll('.dok-trenn').forEach(function(n){n.remove();});
 var shapes=[...box.querySelectorAll('button')],colors=[...box.querySelectorAll('.dok-farb')];
 if(shapes.length){
  var shapeGroup=dmNode('div','dok-mobile-shapes');shapeGroup.setAttribute('role','group');shapeGroup.setAttribute('aria-label','Form');
  shapes.forEach(function(button){
   var dash=(button.getAttribute('onclick')||'').includes('leseFormDash'),label=dash?'Gestrichelt':button.title;
   button.removeAttribute('style');button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(button.classList.contains('pri')));
   var symbol=dmNode('span','dok-mobile-shape-symbol',button.textContent);symbol.setAttribute('aria-hidden','true');
   button.replaceChildren(symbol,dmNode('span','',label==='Pfeil in beide Richtungen'?'Doppelpfeil':label));
   if(dash)button.classList.add('dok-mobile-dashed');shapeGroup.append(button);
  });box.append(shapeGroup);
 }
 if(colors.length){
  var palette=dmNode('div','dok-mobile-colors');palette.setAttribute('role','group');palette.setAttribute('aria-label','Farbe');
  var names=['Gelb','Orange','Rot','Pink','Grün','Blau','Violett','Schwarz'];
  colors.forEach(function(color,index){
   var button=document.createElement('button');button.type='button';button.className=color.className;
   button.style.setProperty('--dok-swatch',color.style.background);button.title=names[index];button.setAttribute('aria-label',names[index]);
   button.setAttribute('onclick',color.getAttribute('onclick'));button.setAttribute('aria-pressed',String(color.classList.contains('an')));
   palette.append(button);color.remove();
  });box.append(dmNode('h4','dok-mobile-tool-title','Farbe'),palette);
 }
 box.parentElement.hidden=!box.children.length;
 dmAccess(box);
}
function dmReadToolsSync(){
 if(!dokMobil()||!D.lese?.an)return;var tools=document.querySelector('.dok-mobile-tools');if(!tools)return;
 var allowed=leseDarfMalen(),w=D.lese.werk;
 var hints={hand:'Mit der Hand verschiebst du die Seite.',kommentar:'Tippe im Dokument auf die Stelle für deinen Kommentar.',marker:'Wähle eine Farbe und markiere anschließend im Dokument.',stift:'Wähle eine Farbe und zeichne anschließend im Dokument.',sig:'Tippe im Dokument auf die gewünschte Stelle für die Signatur.',form:'Wähle Form und Farbe. Ziehe die Form anschließend im Dokument auf.'};
 tools.querySelector('.dok-mobile-read-hint').textContent=allowed?hints[w]:'Nur Lesen: Für Anmerkungen ist Schreibrecht im Dokumentenspeicher erforderlich.';
 tools.querySelectorAll('.dok-werkzeuggruppe button').forEach(function(button){button.setAttribute('aria-pressed',String(button.classList.contains('an')));});
 tools.querySelectorAll('.dok-farb').forEach(function(button){button.setAttribute('aria-pressed',String(button.classList.contains('an')));});
 var full=el('dokLeseVollbildBtn');if(full){var label=D.lese.voll?'Vollbild beenden':'Vollbild';full.setAttribute('aria-label',label);var text=full.querySelector('.dok-mobile-tool-label');if(!text){text=dmNode('span','dok-mobile-tool-label');full.append(text);}text.textContent=label;}
 tools.querySelector('.dok-mobile-zoom-value').textContent=Math.round(D.lese.pw/dmReadFitWidth()*100)+' %';
 tools.querySelector('button[onclick="__dok.leseZoom(-80)"]').disabled=D.lese.pw<=240;
 tools.querySelector('button[onclick="__dok.leseZoom(80)"]').disabled=D.lese.pw>=980;
}
var dmOriginalExtra=werkExtraSync;werkExtraSync=function(){var r=dmOriginalExtra();dmReadExtraAdopt();return r;};
var dmOriginalReaderColor=__dok.leseFarbe;__dok.leseFarbe=function(f){var r=dmOriginalReaderColor(f);dmReadToolsSync();return r;};
var dmOriginalReaderZoom=__dok.leseZoom;__dok.leseZoom=function(dw){var r=dmOriginalReaderZoom(dw);dmReadToolsSync();return r;};
var dmOriginalFullscreenSync=leseVollbildSync;leseVollbildSync=function(){var r=dmOriginalFullscreenSync();dmReadToolsSync();return r;};
function dmReadAdopt(){
 if(!dokMobil())return;var root=el('modalBody').querySelector('.dok-lese');if(!root)return;root.classList.add('dok-mobile-reader');
 var tools=root.querySelector('.dok-lkopf'),docs=el('dokLdocs'),notes=root.querySelector('.dok-lnotizen'),scroll=el('dokLauf2'),ai=el('dokLeseAiHost');
 dmReadToolsPrepare(tools);
 var storage=dmNode('div','dok-mobile-storage');storage.hidden=true;storage.append(docs,notes,tools);root.append(storage);DM.readStorage=storage;
 var view=dmMark(window.__mobileUI.createView({kind:'detail',title:'Dokument lesen',subtitle:D.lese.titel,onBack:function(){__dok.leseZurueck();},actions:[{label:'Dokumente auswählen',icon:'list',iconOnly:true,onClick:function(){dmReadSheet('Dokumente im Ordner',docs);}},{label:'Weitere Lesewerkzeuge',icon:'more',iconOnly:true,onClick:function(){dmProxy('Ansicht',[...tools.querySelectorAll('.dok-mobile-read-display button')]);}}],footer:[{label:'Werkzeuge',onClick:function(){dmReadSheet('Anmerkungswerkzeuge',tools);}},{label:'Anmerkungen',onClick:function(){dmReadSheet('Anmerkungen',notes);}},{label:'KI-Assistent',onClick:function(){__dok.leseChatUmschalten();ai.scrollIntoView({block:'end'});}}]}),'dok-mobile-read-view');
 view.content.append(scroll,ai);root.querySelector('.dok-lmitte').remove();root.append(view.root);DM.view=view;dmAccess(root);scroll.querySelectorAll(':scope>[data-fid]').forEach(function(doc){doc.style.setProperty('--dok-mobile-doc-head',(doc.querySelector('.dok-doksep')?.offsetHeight||100)+'px');});docs.querySelectorAll('.dok-ld').forEach(function(row,index){row.onclick=function(event){if(event.target.closest('label,input'))return;window.__mobileUI.closeSheet();el('dokDoc_'+slug(D.lese.docs[index].id))?.scrollIntoView({block:'start'});};});
 D.lese.pw=dmReadFitWidth();scroll.style.setProperty('--dokpw',D.lese.pw+'px');dmReadToolsSync();
}
function dmReadSheet(title,node){window.__mobileUI.openSheet(title,function(body,panel){
 body.classList.add('dok-mobile-read-sheet');body.append(node);dmAccess(node);
 if(node.classList.contains('dok-mobile-tools')){
  panel.classList.add('dok-mobile-tools-panel');dmReadToolsSync();
  var footer=dmNode('footer','mobile-ui-actions');footer.append(dmButton({label:'Zum Dokument',primary:true,onClick:function(){window.__mobileUI.closeSheet();}}));panel.append(footer);
 }
},{cleanup:function(){if(DM.readStorage?.isConnected)DM.readStorage.append(node);}});}
var dmOriginalRead=renderLese;renderLese=function(){var r=dmOriginalRead.apply(this,arguments);dmReadAdopt();return r;};
var dmOriginalReadBack=__dok.leseZurueck;__dok.leseZurueck=function(){if(dokMobil())window.__mobileUI.closeSheet();return dmOriginalReadBack();};
var dmOriginalTool=__dok.leseWerk;__dok.leseWerk=function(w){var r=dmOriginalTool(w);if(dokMobil()){dmReadToolsSync();if(['hand','kommentar','sig'].includes(w))window.__mobileUI.closeSheet();dmAccess(el('modalBody'));}return r;};
function dmLoadStatus(){if(!dokMobil())return;var app=el('modalBody').querySelector('.dok-app');if(!app||app.querySelector('.dok-mobile-view')||el('dokLauf'))return;var message=app.textContent,failed=message.includes('nicht geladen');app.classList.add('dok-mobile-app');var body=dmNode('div','mobile-module-notice',message);if(failed)body.setAttribute('role','alert');var view=dmMark(window.__mobileUI.createView({kind:'list',title:'Datei-Explorer',subtitle:bereichLabel(),body:body,footer:failed?[{label:'Erneut laden',primary:true,onClick:function(){window.openDokumenteModal();}}]:[]}));app.replaceChildren(view.root);DM.view=view;}
var dmOriginalOpen=window.openDokumenteModal;window.openDokumenteModal=async function(){
 if(dokMobil()&&(DM.form||DM.dialog?.guard?.active()||document.querySelector('[data-mobile-chat-layer]')))return;
 if(D.lese.an){D.lese.io1?.disconnect();D.lese.io2?.disconnect();for(var doc of Object.values(D.lese.pdf||{})){try{doc.destroy();}catch(_e){}}D.lese={an:false};}
 DM.detail=null;DM.error='';DM.retry=null;var pending=dmOriginalOpen.apply(this,arguments);dmLoadStatus();var result=await pending;dmLoadStatus();return result;
};
var dmOriginalAnnBox=annPopBox;annPopBox=function(ev,inside){var p=dmOriginalAnnBox(ev,inside);if(dokMobil()){p.classList.add('dok-mobile-annotation');el('modalBody').append(p);dmAccess(p);}return p;};
var dmOriginalPerMail=__dok.perMail;__dok.perMail=async function(id){
 if(!dokMobil())return dmOriginalPerMail(id);var ids=auswahlIds();if(ids.length<2||!ids.includes(id))ids=[id];var files=ids.map(dateiVon).filter(function(f){return f&&!f.spiegel&&!f.mount;});if(!files.length)return;
 if(files.reduce(function(n,f){return n+(f.size||0);},0)>20*1048576&&!confirm('Die Anlagen sind zusammen größer als 20 MB. Trotzdem an einen E-Mail-Entwurf anhängen?'))return;
 try{var attachments=[];for(var file of files){var content=await dateiVomServerAlsBase64(file.id);attachments.push({filename:file.name,mimeType:file.mimeType||'application/octet-stream',dataBase64:content.base64});}await window.__mxComposeMitAnhang({},attachments);}catch(e){T('E-Mail-Entwurf: '+e.message);}
};
/* Hintergrundaktualisierungen dürfen den beim Chat geparkten Explorer nicht ersetzen. */
window.addEventListener('mobileCaseChatReturned',function(){if(dokMobil()&&DM.view?.root.isConnected){dmAccess(DM.view.root);}});
/* Ortswechsel atomar anzeigen: fehlgeschlagene Abrufe dürfen alte Dateien nicht einem neuen Ziel zuordnen. */
var dmOriginalApi=api;api=async function(path,options){try{return await dmOriginalApi(path,options);}catch(e){if(dokMobil()&&DM.navigation&&(!options||!options.method||options.method==='GET'))DM.navigation.error=e;throw e;}};
var dmOriginalLoadList=ladeListe;ladeListe=async function(){
 if(!dokMobil())return dmOriginalLoadList();
 var context=ortSchluessel(ortAktuell()),query=scopeQuery(),result,files=[],folders=[],trash=[];
 if(D.imMount){var base=D.mntTeile.length?D.mntTeile.join('/')+'/':'';result=await api('/mounts/'+encodeURIComponent(D.mntId)+'/list?pfad='+encodeURIComponent(D.mntTeile.join('/')));folders=result.folders||[];files=(result.files||[]).map(function(f){return{id:base+f.name,name:f.name,mimeType:f.mime||'',size:f.size||0,pages:0,ocrStatus:'none',annotations:0,updatedAt:f.date||'',mount:true};});}
 else if(D.imSpiegel){result=await api('/mirror/list?'+query+'&src='+encodeURIComponent(D.spSrc)+(D.spSub?'&sub='+encodeURIComponent(D.spSub):''));folders=result.folders||[];files=(result.files||[]).map(function(f){return{id:f.key,name:f.name,mimeType:f.mime,size:f.size,pages:0,ocrStatus:'none',annotations:0,updatedAt:f.date||'',spiegel:true};});}
 else if(D.imKorb){result=await api('/trash?'+query);trash=result.files||[];}
 else{result=await api('/list?'+query+'&folderId='+encodeURIComponent(D.ordner));files=result.files||[];}
 if(context!==ortSchluessel(ortAktuell()))return;
 D.dateien=files;D.korbDateien=trash;D.mntOrdner=D.imMount?folders:[];D.spOrdner=D.imSpiegel?folders:[];
};
function dmStateCopy(){var copy={};for(var k of ['bereich','caseId','caseLabel','ordner','imKorb','imSpiegel','spSrc','spSub','spTeile','spOrdner','imMount','mntId','mntLabel','mntTeile','mntOrdner','baum','dateien','korbDateien','auswahl','ablage','suche','nameFilter','fokus','histBack','histFwd','ortLetzt','ortLetztKey'])copy[k]=D[k]===undefined?undefined:JSON.parse(JSON.stringify(D[k]));return copy;}
async function dmNavigate(fn,args){
 if(DM.busy||DM.navigation)return;
 var saved=dmStateCopy(),detail=DM.detail,scroll=DM.scroll,root=DM.view?.root;
 window.__mobileUI.closeSheet();DM.navigation={error:null};DM.detail=null;DM.scroll=0;DM.error='';DM.retry=null;
 if(root){root.inert=true;root.setAttribute('aria-busy','true');}
 try{await fn.apply(__dok,args);if(DM.navigation.error)throw DM.navigation.error;}
 catch(e){Object.assign(D,saved);DM.detail=detail;DM.scroll=scroll;DM.error='Der Ordnerwechsel ist fehlgeschlagen: '+e.message;DM.retry=function(){return dmNavigate(fn,args);};}
 finally{DM.navigation=null;if(root){root.inert=false;root.removeAttribute('aria-busy');}render();}
}
/* Der Desktop-Verlauf lädt bei Wechseln innerhalb desselben Falls nicht erneut. Mobil wird der vollständige Zielort geladen. */
var dmOriginalSetPlace=ortSetzen;ortSetzen=async function(o){if(!dokMobil())return dmOriginalSetPlace(o);D.navLauf=true;try{Object.assign(D,o);D.spSub=o.spTeile?.at(-1)?.sub||'';D.mntLabel=D.mounts.find(function(m){return m.id===o.mntId;})?.label||'';D.auswahl={};D.suche=null;D.nameFilter='';await ladeBaum();await ladeListe();}finally{D.navLauf=false;}D.ortLetzt=ortAktuell();D.ortLetztKey=ortSchluessel(D.ortLetzt);};
var dmAnn=null,dmOriginalAnnNew=annPopNeu,dmOriginalAnnClose=__dok.annPopZu,dmOriginalAnnSee=annPopSehen;
function dmAnnFinish(){if(dmAnn){dmAnn.guard.release();dmAnn=null;}dmOriginalAnnClose();}
__dok.annPopZu=function(){if(dokMobil()&&dmAnn)return dmAnn.guard.leave(function(){});return dmOriginalAnnClose();};
annPopNeu=function(ev,fid,nr,p0){
 if(!dokMobil())return dmOriginalAnnNew(ev,fid,nr,p0);
 if(dmAnn){dmAnn.guard.leave(function(){annPopNeu(ev,fid,nr,p0);});return;}
 var box=annPopBox(ev,'<b>Kommentar · Seite '+nr+'</b><label class="mobile-module-field">Kommentar<textarea id="dokAnnText" aria-label="Kommentar" placeholder="Kommentar …"></textarea></label><div class="reihe"><button class="dok-btn" onclick="__dok.annPopZu()">Abbrechen</button><button class="dok-btn pri" id="dokAnnOk">Speichern</button></div>');
 var record={guard:window.__mobileUI.guardForm({root:box,discard:dmAnnFinish})};dmAnn=record;
 el('dokAnnText').focus();el('dokAnnOk').onclick=async function(){if(record.guard.busy)return;var text=el('dokAnnText').value.trim();if(!text){dmInlineError(box,'Bitte einen Kommentar eingeben.');return;}record.guard.busy=true;box.querySelectorAll('button,textarea').forEach(function(b){b.disabled=true;});try{var geo={x:Math.round(p0.x*10)/10,y:Math.round(p0.y*10)/10,farbe:D.lese.farbe};var body={fileId:fid,page:nr,art:'Kommentar',text:text,geo:geo,author:eigenName()};var result=await api('/annotations',{method:'POST',body:body});(D.lese.ann[fid]=D.lese.ann[fid]||[]).push(Object.assign({id:result.id,createdAt:new Date().toISOString()},body));overlayRendern(fid,nr);notizenRendern();dmAnnFinish();}catch(e){dmInlineError(box,e.message);}finally{record.guard.busy=false;box.querySelectorAll('button,textarea').forEach(function(b){b.disabled=false;});}};
};
annPopSehen=function(ev,a){if(dokMobil()&&dmAnn){dmAnn.guard.leave(function(){dmOriginalAnnSee(ev,a);});return;}return dmOriginalAnnSee(ev,a);};
var dmAnnReadBack=__dok.leseZurueck;__dok.leseZurueck=function(){if(dokMobil()&&dmAnn)return dmAnn.guard.leave(function(){dmAnnReadBack();});return dmAnnReadBack();};
document.addEventListener('keydown',function(e){if(!dokMobil()||e.key!=='Escape')return;if(dmAnn){e.preventDefault();e.stopImmediatePropagation();__dok.annPopZu();}else if(DM.dialog){e.preventDefault();e.stopImmediatePropagation();dmLeaveDialog();}},true);
var dmOriginalVersionRestore=__dok.versionRestore;__dok.versionRestore=function(id,vid){if(!dokMobil()||!DM.dialog)return dmOriginalVersionRestore(id,vid);if(!confirm('Diese Fassung wiederherstellen? Die aktuelle Fassung wird vorher als Version gesichert.'))return;return dmSaveDialog(function(){return api('/files/'+encodeURIComponent(id)+'/versionen/'+encodeURIComponent(vid)+'/restore',{method:'POST',body:{}});});};
var dmOriginalDokuSave=__dok.dokuAusfuehren;__dok.dokuAusfuehren=function(id){if(!dokMobil()||!DM.dialog)return dmOriginalDokuSave(id);var record=DM.dialog,meta=dateiVon(id)||{},caseId=D.caseId,datum=el('dokD8Datum').value.trim(),note=el('dokD8Notiz').value.trim();return dmSaveDialog(async function(){
 async function post(path,body){var response=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),result=await response.json();if(!response.ok)throw Error(result.error||'HTTP '+response.status);return result;}
 var content=await dateiVomServerAlsBase64(id),base='/api/cases/'+encodeURIComponent(caseId)+'/doku-entries';
 if(!record.entryId){var entry=await post(base,{data:{date:datum,year:(datum.match(/(\d{4})\s*$/)||[])[1]||String(new Date().getFullYear()),actorGroup:'',actor:'',type:'',detail:'',freeDetail:'',contactType:'',note:note,photos:[]}});record.entryId=entry.id;el('dokD8Datum').readOnly=true;el('dokD8Notiz').readOnly=true;}
 try{await post(base+'/'+encodeURIComponent(record.entryId)+'/photos',{filename:meta.name||'Dokument',mimeType:meta.mimeType||'application/octet-stream',dataBase64:content.base64});}catch(e){throw Error('Der Eintrag ist angelegt. Nur die Anlage fehlt noch: '+e.message+' Beim erneuten Versuch wird derselbe Eintrag ergänzt.');}
 });};
var dmOriginalFoldersBulk=__dok.ogAnlegen;__dok.ogAnlegen=function(){if(!dokMobil()||!DM.dialog)return dmOriginalFoldersBulk();var paths=[...document.querySelectorAll('.dokOgP:checked')].map(function(e){return e.value;});return dmSaveDialog(async function(){if(!paths.length)throw Error('Bitte mindestens einen Ordner auswählen.');await api('/folders/bulk',{method:'POST',body:{area:D.bereich,caseId:D.caseId,paths:paths}});await ladeBaum();});};
/* Der Quellordner ist beim Einfügen bereits verlassen; Dateimetadaten und Rückgängig-Ziel mitnehmen. */
var dmOriginalFileLookup=dateiVon;dateiVon=function(id){return dmOriginalFileLookup(id)||(dokMobil()?DM.clipboard?.files.find(function(f){return f.id===id;}):null);};
var dmOriginalClipboard=__dok.ablage;__dok.ablage=function(kind){if(dokMobil()){DM.clipboard={files:auswahlIds().map(dateiVon).filter(Boolean).map(function(f){return Object.assign({},f);}),from:D.ordner};}return dmOriginalClipboard(kind);};
var dmOriginalPaste=__dok.einfuegen;__dok.einfuegen=async function(){if(!dokMobil())return dmOriginalPaste();if(!D.ablage||DM.pasting)return;var clipboard=D.ablage;DM.pasting=true;try{
 if(clipboard.art!=='kopieren'){DM.pasteSource=clipboard.von;await verschiebeSicher(clipboard.ids,D.ordner||'');return;}
 var pending=[];for(var id of clipboard.ids){try{await api('/files/'+encodeURIComponent(id)+'/copy',{method:'POST',body:{folderId:D.ordner}});}catch(e){pending.push(id);DM.error='Eine Datei konnte nicht eingefügt werden: '+e.message;}}
 D.ablage=pending.length?Object.assign({},clipboard,{ids:pending}):null;D.auswahl={};await ladeBaum();await ladeListe();render();
 }catch(e){DM.error=e.message;render();}finally{DM.pasting=false;}};

var dmOriginalCfgScroll=cfgScroller;cfgScroller=function(root){return dokMobil()&&root.closest('.dok-mobile-dialog')?root.closest('.mobile-ui-body'):dmOriginalCfgScroll(root);};

window.addEventListener('resize',function(){clearTimeout(DM.resizeTimer);DM.resizeTimer=setTimeout(function(){var mobile=dokMobil();if(DM.mobile===mobile||DM.form||DM.dialog?.guard.active()||dmAnn||document.querySelector('[data-mobile-chat-layer]'))return;DM.mobile=mobile;if(el('modalBody').querySelector('.dok-lese')&&D.lese.an){renderLese();}else if(el('modalBody').querySelector('.dok-app'))render();},80);});
var dmOriginalSearch=__dok.suchStart;__dok.suchStart=async function(){
 if(!dokMobil())return dmOriginalSearch();if(D.suchModus==='name')return;
 var query=el('dokSuchfeld')?.value.trim(),room=el('dokSuchraum')?.value||'bereich',mode=D.suchModus,context=ortSchluessel(ortAktuell()),token=DM.searchToken=(DM.searchToken||0)+1;if(!query)return;
 DM.query=query;DM.select=false;D.auswahl={};var lauf=el('dokLauf');if(lauf)lauf.innerHTML='<div class="dok-lade">Volltext wird durchsucht …</div>';
 try{var result=await api('/search?'+scopeQuery()+'&q='+encodeURIComponent(query)+(room==='ordner'&&D.ordner?'&folderId='+encodeURIComponent(D.ordner):'')+(mode==='ki'?'&voll=1&limit=30':''));if(token!==DM.searchToken||context!==ortSchluessel(ortAktuell())||mode!==D.suchModus)return;D.suche={q:query,raum:room,hits:result.hits||[],nameHits:result.nameHits||[],skipped:result.skipped||[],ki:mode==='ki'?{status:result.hits?.length?'laeuft':'leer'}:null};DM.error='';DM.retry=null;render();if(D.suche?.ki?.status==='laeuft')kiAntwortHolen(query);}
 catch(e){if(token!==DM.searchToken||context!==ortSchluessel(ortAktuell()))return;DM.error='Suche fehlgeschlagen: '+e.message;DM.retry=function(){__dok.suchStart();};render();}
};

window.addEventListener('appLoginReady',function(e){
  /* Nur Online-Modus (Server-Speicher); Sichtbarkeit folgt dem Dokumente-Leserecht.
     Vorführung: die RAM-Attrappe (__dokDemoFetch) liefert das Nur-Lese-Listing. */
  if(!e.detail||(e.detail.mode!=='online'&&e.detail.demo!==true))return;
  var u=window.__currentUser;
  if(u&&!u.isAdmin&&u.canViewDocuments===false)return;
  installDokumenteMenu();
  setTimeout(installDokumenteMenu,1200);
  setTimeout(function(){window.__dokWvIndikator();},1400);
});
})();
