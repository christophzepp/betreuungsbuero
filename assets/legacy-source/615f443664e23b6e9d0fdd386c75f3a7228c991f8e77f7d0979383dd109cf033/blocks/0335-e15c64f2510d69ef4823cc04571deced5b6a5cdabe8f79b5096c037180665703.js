
(function(){
'use strict';
/* Browser-Extension "Formular-Assistent" (Plan Abschnitt BR, Phase E1): Verwaltung der
   persoenlichen API-Tokens, mit denen sich die Browser-Erweiterung gegen die neue Server-Fassade
   /api/ext/* authentifiziert (Bearer statt Session-Cookie - die Extension darf nicht von einem
   eingeloggten Tab abhaengen). Aufruf ueber den Nutzer-Menü-Eintrag "Erweiterungs-Zugänge"
   (login-gate-script-v1, nur Online-Modus). Serverseitig existiert je Token nur der SHA-256-Hash -
   der Klartext erscheint ausschliesslich EINMALIG direkt nach dem Anlegen und muss dann in die
   Extension kopiert werden. Admins sehen zusaetzlich alle Tokens des Bueros (Widerruf fremder). */

function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function fmtTs(ts){
  return window.__formatOfficeTime(ts,{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
}

let extTokens=[];// zuletzt geladene Liste
let extShowAll=false;// Admin-Ansicht: alle Tokens des Bueros
let extFreshToken=null;
let extEinbett=false; // laeuft dieser Dialog gerade eingebettet im Einstellungsmenue?// {token,label} - Klartext des soeben angelegten Tokens (einmalige Anzeige)

async function loadTokens(){
  const res=await fetch('/api/ext-tokens'+(extShowAll?'?all=1':''),{credentials:'same-origin'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||'Tokens konnten nicht geladen werden.');
  extTokens=data.tokens||[];
}

const EXT_ICON_KEY='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2"/><path d="M16.5 6.5l3 3"/><path d="M13.5 9.5l2.5 2.5"/></svg>';
const EXT_ICON_PUZZLE='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.4a2.3 2.3 0 1 1 0 4.4H2V19a2 2 0 0 0 2 2h3.8v-1.4a2.3 2.3 0 1 1 4.4 0V21H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"/></svg>';

function tokensTableHTML(){
  const isAdminView=extShowAll;
  if(!extTokens.length)return'<div class="ext-empty">Noch keine Zugänge angelegt.<br>Erstellen Sie oben ein Token, um die Browser-Erweiterung mit Ihrem Konto zu verbinden.</div>';
  return '<div class="ext-cards">'+extTokens.map(t=>`
    <div class="ext-card ${t.revoked?'off':''}">
      <div class="ext-card-main">
        <div class="ext-card-ic">${EXT_ICON_KEY}</div>
        <div style="min-width:0">
          <div class="ext-card-title">${esc(t.label)||'Ohne Bezeichnung'}</div>
          <div class="ext-card-meta">${isAdminView&&(t.displayName||t.username)?esc(t.displayName||t.username)+' · ':''}Erstellt ${fmtTs(t.createdAt)} · Zuletzt benutzt ${fmtTs(t.lastUsedAt)}</div>
        </div>
      </div>
      <div class="ext-card-right">
        ${t.revoked?'<span class="ext-badge off">Widerrufen</span>':`<span class="ext-badge on">Aktiv</span><button type="button" class="btn danger" style="padding:5px 11px" onclick="window.__extTokens.revoke('${esc(t.id)}')">Widerrufen</button>`}
      </div>
    </div>`).join('')+'</div>';
}

function freshTokenHTML(){
  if(!extFreshToken)return'';
  return `<div class="ext-fresh">
    <div style="font-weight:700;margin-bottom:6px;color:#1f4e78;display:flex;align-items:center;gap:7px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Neuer Zugang${extFreshToken.label?` „${esc(extFreshToken.label)}"`:''} erstellt – jetzt kopieren!</div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <code id="extFreshTokenValue" style="user-select:all;word-break:break-all;background:#fff;border:1px solid #bcd2e6;border-radius:7px;padding:7px 10px;flex:1 1 260px;font-size:12.5px">${esc(extFreshToken.token)}</code>
      <button type="button" class="btn" style="padding:7px 13px" onclick="window.__extTokens.copyFresh(this)">Kopieren</button>
    </div>
    <div style="margin-top:7px;font-size:11.5px;color:#5c6d78">Aus Sicherheitsgründen wird das Token nur EINMAL angezeigt (der Server speichert nur einen Prüfwert). In der Erweiterung unter „Server &amp; Zugang" eintragen.</div>
  </div>`;
}

// Direkt-Installation der Browser-Erweiterung (Nutzerwunsch): erkennt den Browser und bietet die vom
// Admin hinterlegte, passende Datei an. Firefox: 1-Klick-.xpi-Install; Chrome/Edge: Download + Anleitung
// „Entpackt laden" (dort ist Web-Install gesperrt); Safari: Hinweis (nicht web-installierbar).
function detectBrowser(){
  const ua=navigator.userAgent||'';
  if(/Firefox\/\d/.test(ua)&&!/Seamonkey/i.test(ua))return 'firefox';
  if(/Edg\//.test(ua))return 'edge';
  if(/(Chrome|Chromium|CriOS)\/\d/.test(ua)&&!/Edg\//.test(ua))return 'chrome';
  if(/Safari\//.test(ua)&&/Version\//.test(ua)&&!/(Chrome|Chromium|CriOS|Android)/.test(ua))return 'safari';
  return 'other';
}
const EXT_BROWSER_LABEL={firefox:'Firefox',chrome:'Chrome',edge:'Edge',safari:'Safari',other:'dein Browser'};
function installSectionHTML(){
  return '<div id="extInstallBox" style="background:#f2f8ff;border:1px solid #cfe2f5;border-radius:11px;padding:14px 16px;margin:0 0 16px"><div style="font-weight:700;color:#1f4e78">Erweiterung installieren</div><div style="color:#5c6d78;font-size:12.5px;margin-top:5px">Prüfe Browser und Verfügbarkeit …</div></div>';
}
async function renderInstallBox(){
  const box=document.getElementById('extInstallBox');if(!box)return;
  const b=detectBrowser();let A={};
  try{const r=await fetch('/api/ext-artifacts',{credentials:'same-origin'});A=((await r.json())||{}).artifacts||{};}catch(_e){}
  const notReady=label=>`<p style="margin:8px 0 0;color:#7a5b00">Für <strong>${esc(label)}</strong> ist derzeit keine Erweiterung hinterlegt. Bitte wende dich an eine:n Administrator:in – die Pakete werden unter Einstellungen → Browser-Erweiterung hinterlegt.</p>`;
  let body='';
  if(b==='firefox'){
    body=A.firefox?`<p style="margin:8px 0 10px">Für <strong>Firefox</strong> ist eine Erweiterung hinterlegt. Ein Klick startet die Installation direkt im Browser.</p><a class="btn" href="/api/ext-artifacts/firefox/download" style="text-decoration:none">↧ Erweiterung installieren</a><p style="margin:8px 0 0;color:#5c6d78;font-size:11.5px">Firefox fragt anschließend um Bestätigung. (In Standard-Firefox sind nur AMO-signierte Erweiterungen installierbar.)</p>`:notReady('Firefox');
  }else if(b==='chrome'||b==='edge'){
    const settings=b==='edge'?'edge://extensions':'chrome://extensions';
    body=A[b]?`<p style="margin:8px 0 8px">Für <strong>${EXT_BROWSER_LABEL[b]}</strong> lädst du die Erweiterung als Paket und fügst sie über „Entpackt laden" hinzu (${EXT_BROWSER_LABEL[b]} erlaubt keine direkte Web-Installation).</p><a class="btn" href="/api/ext-artifacts/${b}/download" style="text-decoration:none">↧ Paket herunterladen</a><ol style="margin:10px 0 0;padding-left:20px;color:#33475b;font-size:12.5px;line-height:1.6"><li>Heruntergeladene <code>.zip</code> entpacken.</li><li><code>${settings}</code> öffnen.</li><li>Oben <strong>Entwicklermodus</strong> einschalten.</li><li><strong>Entpackte Erweiterung laden</strong> klicken und den entpackten Ordner wählen.</li></ol>`:notReady(EXT_BROWSER_LABEL[b]);
  }else if(b==='safari'){
    body='<p style="margin:8px 0 0">In <strong>Safari</strong> lassen sich Erweiterungen nicht aus dem Web installieren – sie müssen als App (Mac App Store bzw. Xcode) bereitgestellt werden. Bitte nutze für den Formular-Assistenten <strong>Firefox</strong>, <strong>Chrome</strong> oder <strong>Edge</strong>.</p>';
  }else{
    body='<p style="margin:8px 0 0">Dein Browser wird für die Direkt-Installation nicht erkannt. Unterstützt werden <strong>Firefox</strong>, <strong>Chrome</strong> und <strong>Edge</strong>.</p>';
  }
  box.innerHTML=`<div style="font-weight:700;color:#1f4e78">Erweiterung installieren</div><div style="color:#5c6d78;font-size:12px;margin:2px 0 0">Erkannter Browser: <strong>${EXT_BROWSER_LABEL[b]}</strong></div>${body}`;
}
/* Super-Productivity-Plugin „Betreuungsbüro Sync" (Nutzerwunsch 30.08.2026). Es gehoert hierher
   und nicht zu den Kalender-/Aufgaben-Verbindungen: Es laeuft auf dem Rechner des Nutzers und
   meldet sich mit DEMSELBEN API-Token an wie die Browser-Erweiterung - der Token entsteht genau
   eine Karte weiter unten. Der Server packt den mitgelieferten Quellordner bei jedem Abruf frisch
   (/api/sp-plugin), damit Plugin und Serverfassung nie auseinanderlaufen. */
function spPluginSectionHTML(){
  return '<div id="extSpPluginBox" style="background:#f6f4fb;border:1px solid #ddd5ee;border-radius:11px;padding:14px 16px;margin:0 0 16px"><div style="font-weight:700;color:#4b3b76">Super Productivity: Aufgaben-Sync</div><div style="color:#5c6d78;font-size:12.5px;margin-top:5px">Verfügbarkeit wird geprüft …</div></div>';
}
async function renderSpPluginBox(){
  const box=document.getElementById('extSpPluginBox');if(!box)return;
  const kopf='<div style="font-weight:700;color:#4b3b76">Super Productivity: Aufgaben-Sync</div>';
  if(window.__demoModus){
    box.innerHTML=kopf+'<p style="margin:8px 0 0;color:#5c6d78;font-size:12.5px">In der Vorführung wird kein Plugin ausgeliefert.</p>';
    return;
  }
  let info=null;
  try{const r=await fetch('/api/sp-plugin',{credentials:'same-origin'});if(r.ok)info=await r.json();}catch(_e){}
  if(!info||!info.available){
    box.innerHTML=kopf+'<p style="margin:8px 0 0;color:#7a5b00;font-size:12.5px">Auf diesem Server ist kein Plugin hinterlegt. Der Aufgaben-Abgleich funktioniert alternativ über den CalDAV-Feed (Admin-Bereich → „Aufgaben-Feed (CalDAV)").</p>';
    return;
  }
  const kb=Math.max(1,Math.round((info.size||0)/1024));
  box.innerHTML=kopf
    +'<div style="color:#5c6d78;font-size:12px;margin:2px 0 0">Version <strong>'+esc(info.version||'?')+'</strong> · '+kb+' KB · '+(info.files||[]).length+' Dateien</div>'
    +'<p style="margin:8px 0 10px;font-size:12.5px">Gleicht die büroweiten Aufgaben beidseitig mit Super Productivity ab (ab Version 10). <strong>Fristen und Wiedervorlagen kommen schreibgeschützt an</strong> – Änderungen daran werden nie zurückgemeldet.</p>'
    +'<a class="btn" href="/api/sp-plugin/download" download style="text-decoration:none;display:inline-block">Plugin herunterladen (ZIP)</a>'
    +'<ol style="margin:10px 0 0 18px;padding:0;color:#33475b;font-size:12.5px;line-height:1.55">'
    +'<li>ZIP entpacken.</li>'
    +'<li>Super Productivity → Einstellungen → Plugins → entpackten Ordner laden.</li>'
    +'<li>Beim ersten Start Server-Adresse und einen Zugangs-Token eintragen – <strong>denselben Token wie für die Erweiterung</strong> (unten anlegen).</li>'
    +'</ol>';
}
function renderModal(){
  const isAdmin=!!window.__currentUser?.isAdmin;
  const active=extTokens.filter(t=>!t.revoked).length;
  /* Einbettung ins einheitliche Einstellungsmenü: mit einExtEinbettHost im DOM rendert der
     Dialog dorthin (ohne Titelwechsel); alle Aktionen re-rendern über renderModal ebenfalls. */
  const wirt=document.getElementById('einExtEinbettHost');
  /* Eingebettet gestartet, aber der Wirt ist inzwischen fort (Seitenwechsel/Schliessen):
     abbrechen statt das geteilte Modal zu kapern. */
  if(!wirt&&extEinbett){extEinbett=false;return;}
  /* Online abgeloest: aufgegangen im Bereich „Browser-Erweiterung". */
  if(!wirt&&!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('erweiterung');
  if(!wirt)document.getElementById('modalTitle').textContent='Erweiterungs-Zugänge';
  (wirt||document.getElementById('modalBody')).innerHTML=`
    <div class="ext-view">
      <div class="ext-hero">
        <div class="ext-hero-ic">${EXT_ICON_PUZZLE}</div>
        <div>
          <h3>Browser-Erweiterung „Formular-Assistent"</h3>
          <p>Mit einem Zugangs-Token meldet sich die Erweiterung (Chrome/Firefox) an Ihrem Konto an – unabhängig von einem eingeloggten Tab. Ein Token gilt mit den Online-Rechten Ihres Kontos und lässt sich jederzeit widerrufen.</p>
        </div>
      </div>
      ${freshTokenHTML()}
      ${installSectionHTML()}
      ${spPluginSectionHTML()}
      <div class="ext-create">
        <label>Neuen Zugang erstellen</label>
        <div class="ext-create-row">
          <input id="extTokenLabel" type="text" placeholder="Bezeichnung, z. B. „Chrome Arbeitsplatz“" maxlength="80">
          <button type="button" class="btn" onclick="window.__extTokens.create()">+ Token erstellen</button>
        </div>
        <p class="ext-hint">Der Klartext erscheint nur einmal direkt nach dem Erstellen – danach in die Erweiterung übertragen.</p>
      </div>
      <div class="ext-list-head">
        <h4>Vorhandene Zugänge${extTokens.length?` · ${active} aktiv`:''}</h4>
        ${isAdmin?`<label class="ext-toggle"><input type="checkbox" ${extShowAll?'checked':''} onchange="window.__extTokens.toggleAll(this.checked)">Alle Nutzer des Büros anzeigen</label>`:''}
      </div>
      ${tokensTableHTML()}
    </div>`;
  if(!wirt)document.getElementById('modal').classList.remove('hidden');
  renderInstallBox();
  renderSpPluginBox();
}

async function open(){
  if(typeof window.__menuPermissionAllowed==='function'&&!window.__menuPermissionAllowed('useExtension')){
    toast('Keine Berechtigung, die Browser-Erweiterung zu nutzen.');
    return;
  }
  extFreshToken=null;
  /* Eingebettet? VOR dem Netz-Roundtrip merken: wechselt der Nutzer waehrend loadTokens die
     Einstellungs-Seite, ist der Wirt weg - renderModal duerfte dann NICHT in den Standalone-
     Zweig fallen und das Einstellungsmenue ueberschreiben (Review-Befund). */
  extEinbett=!!document.getElementById('einExtEinbettHost');
  try{await loadTokens()}catch(e){toast(e.message||String(e));return}
  renderModal();
}

async function create(){
  const label=(document.getElementById('extTokenLabel')?.value||'').trim();
  try{
    const res=await fetch('/api/ext-tokens',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({label})});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(data.error||'Token konnte nicht angelegt werden.');
    extFreshToken={token:data.token,label};
    await loadTokens();
    renderModal();
    toast('Token angelegt – bitte jetzt kopieren (einmalige Anzeige).');
  }catch(e){toast(e.message||String(e))}
}

async function revoke(id){
  const t=extTokens.find(x=>x.id===id);
  if(!confirm(`Token${t?.label?` „${t.label}"`:''} wirklich widerrufen? Eine damit verbundene Erweiterung verliert sofort den Zugriff.`))return;
  try{
    const res=await fetch('/api/ext-tokens/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(data.error||'Widerruf fehlgeschlagen.');
    await loadTokens();
    // Klartext-Anzeige NICHT wegrendern, falls gerade frisch angelegt und noch nicht kopiert.
    renderModal();
    toast('Token widerrufen.');
  }catch(e){toast(e.message||String(e))}
}

async function toggleAll(on){
  extShowAll=!!on;
  try{await loadTokens()}catch(e){toast(e.message||String(e));extShowAll=!on;return}
  renderModal();
}

function copyFresh(btn){
  const el=document.getElementById('extFreshTokenValue');
  if(!el)return;
  const text=el.textContent;
  const done=()=>{if(btn){btn.textContent='Kopiert ✓';setTimeout(()=>{btn.textContent='Kopieren'},1800)}};
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(text).then(done).catch(()=>{selectFallback(el);done()});
  else{selectFallback(el);done()}
}
function selectFallback(el){
  const range=document.createRange();range.selectNodeContents(el);
  const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
  try{document.execCommand('copy')}catch(_e){}
}

/* vergessen(): Klartext des frisch angelegten Tokens aus der Modulvariablen loeschen -
   wird vom Einstellungsmenue beim Schliessen gerufen (Review-Befund 27.08.). */
window.__extTokens={open,create,revoke,toggleAll,copyFresh,vergessen:function(){extFreshToken=null;}};
})();
