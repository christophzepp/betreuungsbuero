'use strict';
// Reine Leseansicht, keine Skripte oder externen Ressourcen.
const {formatXJustizSubject}=require('./xjustiz');
const escape=value=>String(value??'').replace(/[<>"'&]/g,k=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[k]));
const timestamp=value=>value?new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})+' (Berlin)':'Nicht belegt';
const list=rows=>'<dl>'+rows.map(([key,value])=>'<dt>'+escape(key)+'</dt><dd>'+escape(value||'Keine Angabe')+'</dd>').join('')+'</dl>';
const states={structure:'Struktur lesbar',active:'Aktive oder eingebettete Inhalte erkannt',
  invalid:'Ungültig oder verschlüsselt',other:'Format nicht geprüft'};

// Nur die separate lokale Test-CLI übergibt eine Simulation. Der HTTP-Dienst
// übernimmt keine Informationen zur Echtheit aus Browser oder Dateinamen.
function reportHtml(r,simulation=null) {
  const title=simulation?'OSCI-Testprotokoll':'Lokaler Prüfbericht';
  const warning=simulation?'Simulation mit Testzertifikaten. Keine Zustellung an die Justiz.':'Offline-Prüfung. Transport und Identitäten sind nicht bestätigt.';
  const docs=r.documents.map((f,i)=>`<li><b>${i+1}. ${escape(f.name)}</b>
    <p>${escape(f.extension.toUpperCase())} · ${Number(f.size).toLocaleString('de-DE')} Bytes · ${escape(states[f.state])}${f.pages?' · Seitenzahl '+Number(f.pages):''}</p>
    ${f.referenced?'':'<p>Kein Verweis im XJustiz-Datensatz</p>'}
    ${f.signature||f.detached?'<p>Signaturhinweis vorhanden. Keine bestätigte qualifizierte Signatur.</p>':''}
    ${(f.checks||[]).map(c=>`<p>DSS offline · ${escape(timestamp(c.checkedAt))} · ${c.detached?'Abgesetzt':'Eingebettet'}</p>
      ${c.signatures.map(s=>list([['Signierte Daten',s.integrity?'Technisch intakt. Spätere Änderungen am PDF möglich.':'Integrität nicht bestätigt'],
        ['Angabe im Zertifikat',s.subject],['Seriennummer',s.serial],['Angegebene Zeit',timestamp(s.signingTime)],
        ['Format',s.format],['Ergebnis',s.indication],['Detail',s.detail]])).join('')||'<p>Keine auswertbare Signatur gefunden.</p>'}`).join('')}
    ${f.signatureRange==='trailing'?'<p>Nach dem letzten angegebenen Signaturbereich folgen weitere Daten. Aktuelle Fassung gesondert prüfen.</p>':''}
    ${f.signatureRange==='invalid'?'<p>Signaturbereich im PDF nicht eindeutig lesbar.</p>':''}
    <code>SHA-256 · ${escape(f.sha256)}</code></li>`).join('');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Betreuungsbüro</title>
  <style>
  *{box-sizing:border-box}body{margin:0;background:#f2f5f8;color:#142f48;font:15px/1.48 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
  main{background:white;max-width:860px;margin:32px auto;padding:36px 46px;border-top:6px solid #155c88}
  header{display:flex;justify-content:space-between;align-items:baseline;color:#386386;gap:12px;flex-wrap:wrap}
  h1{font-size:30px;line-height:1.15;letter-spacing:-.7px;margin:20px 0 15px}
  aside{background:#fff5da;border-left:4px solid #d49217;padding:12px 15px;color:#754507}
  h2{font-size:17px;margin:26px 0 10px}dl{display:grid;grid-template-columns:194px 1fr;margin:0}
  dt,dd{margin:0;border-bottom:1px solid #e1e8ed;padding:6px 0;overflow-wrap:anywhere;min-width:0}
  dt,footer{color:#516a7f}ul{list-style:none;padding:0}li{break-inside:avoid;padding:14px;background:#f5f8fb;overflow-wrap:anywhere;margin-bottom:8px}
  p{margin:5px 0}code{font-size:12px}footer{margin-top:22px;font-size:13px}
  @media(max-width:680px){main{margin:0;padding:20px}dl{display:block}dt{border:none;font-size:13px;padding:8px 0 0}}
  @media print{@page{size:A4;margin:16mm}body{background:white;font-size:10pt}main{margin:0;padding:0;border:0}h1{font-size:20pt}h2{font-size:12pt;break-after:avoid;margin:12px 0 5px}dl{display:grid}dt,dd{padding:3px 0}aside{background:none}footer{font-size:9pt}}
  </style></head><body><main><header><b>Betreuungsbüro / eBO</b><span>Prüfung vom ${escape(timestamp(r.checkedAt))}</span></header>
  <h1>${title}</h1><aside>${warning} Kein amtlicher Prüfvermerk und kein Fristnachweis.</aside>
  ${r.simulation?'<aside>Testkopie aus der lokalen Simulation.</aside>':''}
  ${r.missing?.length?'<aside>Unvollständige Übernahme. Fehlende Dateien · '+escape(r.missing.join(', '))+'</aside>':''}
  <h2>Nachricht</h2>${list([['Betreff',r.subject||formatXJustizSubject(r)],['Absender laut Datei',r.from],[r.address?'Absender-ID aus Profil':'Absender-ID laut Datei',r.fromSafeId],
    ['Empfänger laut Datei',r.to],[r.eeb&&r.address?'Ziel-ID aus Eingang':'Ziel-ID laut Datei',r.toSafeId],['Zeichen Absender',r.ownRef],['Zeichen Empfänger',r.otherRef],
    ['XJustiz '+(r.version||''),r.messageId]])}
  ${r.eebRequested?list([['eEB angefordert',r.eebFiles?.join(', ')||'Ja']]):''}
  ${r.eeb?list([['Bezug',r.replyTo],['eEB',r.eeb.receivedOn||'Störungsmeldung '+r.eeb.reasonCode],['Erläuterung',r.eeb.reason]]):''}
  ${r.address?list([['Absenderprofil',r.address.senderMatches?'Lokal übereinstimmend':'Zuordnung offen'],
    ['XJustiz-Stichtage',r.address.currentProfile?'Versionsstand aktuell':'Version oder Codeliste prüfen. Paket neu erstellen.'],
    ['Adressierung',r.address.singleRecipient?'Eine Ziel-ID angegeben':'Keine eindeutige Ziel-ID'],
    ['SAFE-Abgleich','Ausstehend']]):''}
  <h2>${simulation?'Simulierte Laufzettel':'Übermittlung'}</h2>
  ${list([['Übermittlungsweg',simulation?'Lokales OSCI-Testsystem':'Nicht belegt'],
    ['OSCI-Nachrichten-ID',simulation?.messageId||'Nicht belegt'],['Eingang',timestamp(simulation?.creation)],
    ['Abholung',timestamp(simulation?.reception)],['Herkunftsnachweis',simulation?'Test-VHN mit Testzertifikat':r.vhn?'Dateiangabe ungeprüft':'Nicht belegt'],
    ...(!simulation&&r.vhn?[['VHN-Prüfsummen',r.vhn.unreadable?'Nicht auswertbar':r.vhn.matches+' von '+r.vhn.total+' gefunden. Herkunft ungeprüft.']]:[]),
    ...(!simulation&&r.signedVhnPresent?[['VHN-Signaturdatei','Vorhanden, ungeprüft']]:[])])}
  <h2>Dokumente in XJustiz-Reihenfolge</h2><ul>${docs||'<li>Keine Dokumentanlagen</li>'}</ul>
  <p>${Number(r.count)} Dateien einschließlich Metadaten, ${Number(r.bytes).toLocaleString('de-DE')} Bytes</p>
  <h2>Qualifizierte elektronische Signaturen</h2>
  <p>Keine qualifizierte Signaturprüfung. Ersteller, Berufsmerkmal, Signaturzeit, Seriennummer, Format und Gültigkeit sind nicht bestätigt.</p>
  ${r.orphaned.length?'<p>Ohne eindeutige Zuordnung · '+escape(r.orphaned.join(', '))+'</p>':''}
  <footer>Die Formatangabe stammt aus dem Dateinamen. Sichtprüfung, Druckbarkeit und Schadsoftwarefreiheit bleiben zu prüfen. ${warning}</footer>
  </main></body></html>`;
}
module.exports={reportHtml};
