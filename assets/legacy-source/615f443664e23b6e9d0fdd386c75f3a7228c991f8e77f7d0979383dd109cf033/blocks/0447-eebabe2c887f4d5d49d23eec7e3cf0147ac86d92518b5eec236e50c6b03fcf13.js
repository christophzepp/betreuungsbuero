
/* Admin-Tab "KI-Fernzugriff (MCP)" - 2026-07-26, PLAN-MCP-Server.md. Nutzt die bk2-Optik des
   Banking-Moduls (Stylesheet ist bereits geladen). */
(function(){
'use strict';
const esc=s=>window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const att=s=>window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s).replace(/"/g,'&quot;');
async function api(method,url,body){
  const res=await fetch(url,{method,credentials:'same-origin',
    headers:body!==undefined?{'Content-Type':'application/json'}:undefined,
    body:body===undefined?undefined:JSON.stringify(body)});
  let d=null;try{d=await res.json()}catch(_e){}
  if(!res.ok)throw new Error((d&&d.error)||('Serverfehler ('+res.status+')'));
  return d||{};
}
window.__mcpAdminRender=async function(host){
  if(!host)return;
  host.innerHTML='<p>Lade …</p>';
  let d=null;
  try{d=await api('GET','/api/mcp-admin/overview')}
  catch(e){host.innerHTML='<div class="bk2"><div class="bk2-err">'+esc(e.message)+' – der Server-Neustart mit den MCP-Routen fehlt vermutlich noch.</div></div>';return}
  /* Scope-Einschraenkung je Client: '' = uneingeschraenkt. Haekchen-Aenderung speichert sofort
     (PATCH), wirkt zur Laufzeit auch auf bestehende Token. */
  const scopeBox=(c,sc,lbl)=>{const akt=!c.scopes||c.scopes.split(' ').includes(sc);
    return '<label style="display:inline-flex;align-items:center;gap:3px;margin-right:7px;font-size:11px;cursor:pointer"><input type="checkbox" data-mcpsc="'+att(sc)+'" '+(akt?'checked':'')+' onchange="window.__mcpAdminScopes(\''+att(c.id)+'\',this)" style="width:auto;margin:0">'+lbl+'</label>'};
  const clients=d.clients.map(c=>'<tr data-mcpclient="'+att(c.id)+'"><td><div>'+esc(c.name)+'</div><div class="bk2-zweck">'+esc(c.id)+'</div></td>'
    +'<td>'+esc((c.erstellt||'').slice(0,16))+'</td><td>'+esc((c.zuletzt||'–').slice(0,16))+'</td>'
    +'<td>'+(c.widerrufen?'<span class="bk2-chip storniert">widerrufen</span>':'<span class="bk2-chip ausgefuehrt">aktiv · '+c.tokens+' Token</span>')+'</td>'
    +'<td>'+(c.widerrufen?'':scopeBox(c,'bb.read','Lesen')+scopeBox(c,'bb.propose','Ändern')+scopeBox(c,'bb.pay','Zahlen'))+'</td>'
    +'<td>'+(c.widerrufen?'':'<button type="button" class="bk2-btn warn" onclick="window.__mcpAdminRevoke(\''+att(c.id)+'\',this)">Widerrufen</button>')+'</td></tr>').join('');
  const log=d.log.map(l=>'<tr><td>'+esc((l.at||'').slice(5,16))+'</td><td>'+esc(l.tool)+'</td>'
    +'<td>'+(l.ok?'✓':'<span style="color:#a13030">✗</span>')+'</td><td class="bk2-zweck">'+esc(l.detail||'')+'</td></tr>').join('');
  /* Layout 30.08.2026 (Nutzerwunsch): Die Server-URL ist das, was man hier tatsaechlich
     BRAUCHT - sie stand zweimal als blosser Fliesstext und liess sich nicht kopieren.
     Jetzt eine eigene Verbindungs-Karte ganz oben: Adresse gross, Kopieren-Knopf, und der
     Ein/Aus-Zustand als Marke daneben (vorher musste man dafuer die Checkbox unten suchen). */
  host.innerHTML='<div class="bk2">'
    +'<div class="bk2-panel mcp-verbindung">'
    +'<div class="bk2-panel-t">Verbindung'
    +(d.enabled?'<span class="bk2-chip ausgefuehrt">eingeschaltet</span>'
               :'<span class="bk2-chip storniert">ausgeschaltet</span>')+'</div>'
    +'<p class="bk2-hint" style="margin:0 0 8px">Diese Adresse in ChatGPT, Claude oder Cursor als <strong>Connector</strong> eintragen – Registrierung und Anmeldung laufen dann automatisch.</p>'
    +'<div class="mcp-url-zeile">'
    +'<input type="text" id="mcpAdmResource" value="'+att(d.effectiveResource)+'" readonly onclick="this.select()">'
    +'<button type="button" class="bk2-btn primary" onclick="window.__mcpCopyResource(this)">Adresse kopieren</button>'
    +'</div>'
    +'</div>'
    +'<div class="bk2-hint" style="margin-top:12px">Die KI meldet sich mit einem <strong>Nutzerkonto dieser Software</strong> an und sieht genau dessen Fälle und Rechte. Lesen läuft sofort; jede Änderung wird erst nach Bestätigung im Chat gespeichert, Zahlungen doppelt.</div>'
    +'<div class="bk2-settings-grid mcp-voll" style="margin-top:12px">'
    +'<div class="bk2-panel"><div class="bk2-panel-t">Betrieb</div>'
    +'<div class="bk2-form">'
    /* class="wide" (grid-column:1/-1): ohne sie stand das Kaestchen in einer 190px-Spalte des
       bk2-form-Rasters und die Beschriftung brach auf zwei Zeilen um (Nutzerbefund 30.08.2026). */
    +'<label class="wide" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="mcpAdmEnabled" '+(d.enabled?'checked':'')+' style="width:auto"> KI-Fernzugriff eingeschaltet (Not-Aus)</label>'
    +'<label class="wide">Öffentliche Adresse des Servers<input id="mcpAdmUrl" value="'+att(d.publicUrl)+'" placeholder="https://buero.example.com"><span class="feld-hilfe">Nur nötig, wenn das Büro über einen Tunnel oder eine eigene Domain erreichbar ist – ohne <code>/mcp</code> am Ende. Leer = automatisch erkennen.</span></label>'
    +'</div>'
    +'<div style="display:flex;gap:8px;margin-top:10px"><button type="button" class="bk2-btn primary" onclick="window.__mcpAdminSave(this)">Speichern</button></div>'
    +'<div id="mcpAdmMsg" style="margin-top:8px"></div>'
    +'<div class="bk2-hint" style="margin-top:10px">Offene Vorschläge: '+esc(String(d.offeneVorschlaege))
      +(d.clients.length?' · Ein Widerruf entwertet sofort alle Zugänge des Clients.':'')+'</div>'
    +'</div>'
    +'<div class="bk2-panel"><div class="bk2-panel-t">Verbundene Clients ('+d.clients.length+')</div>'
    +(d.clients.length?'<div class="bk2-scroll" style="max-height:240px"><table class="bk2-tab"><thead><tr><th>Client</th><th style="width:110px">Registriert</th><th style="width:110px">Zuletzt</th><th style="width:130px">Status</th><th style="width:190px">Rechte</th><th style="width:110px"></th></tr></thead><tbody>'+clients+'</tbody></table></div>'
      :'<div class="bk2-empty">Noch kein Client verbunden – tragen Sie die Adresse oben in Ihrem KI-Programm ein.</div>')
    +'</div>'
    +'</div>'
    +'<div class="bk2-panel"><div class="bk2-panel-t">Aufrufprotokoll (letzte '+d.log.length+')</div>'
    +(d.log.length?'<div class="bk2-scroll" style="max-height:280px"><table class="bk2-tab"><thead><tr><th style="width:92px">Zeit</th><th style="width:210px">Werkzeug</th><th style="width:30px"></th><th>Detail</th></tr></thead><tbody>'+log+'</tbody></table></div>'
      :'<div class="bk2-empty">Noch keine Aufrufe.</div>')
    +'</div>'
    +'</div>';
};
window.__mcpCopyResource=async function(btn){
  const f=document.getElementById('mcpAdmResource');
  if(!f)return;
  const alt=btn.textContent;
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText)await navigator.clipboard.writeText(f.value);
    else{
      /* Rueckfall ohne Clipboard-API (unsicherer Kontext): execCommand WIRFT NICHT, es liefert
         false - ohne diese Pruefung stuende "Kopiert" da, obwohl nichts kopiert wurde. */
      f.select();
      if(!document.execCommand('copy'))throw new Error('execCommand');
    }
    btn.textContent='Kopiert ✓';
  }catch(_e){f.select();btn.textContent='Bitte mit ⌘C kopieren';}
  setTimeout(()=>{btn.textContent=alt;},1800);
};
window.__mcpAdminSave=async function(btn){
  const g=id=>document.getElementById(id);
  const el=g('mcpAdmMsg');
  try{
    await api('PUT','/api/mcp-admin/settings',{enabled:g('mcpAdmEnabled').checked,publicUrl:g('mcpAdmUrl').value});
    if(el)el.innerHTML='<div class="bk2-ok">Gespeichert.</div>';
  }catch(e){if(el)el.innerHTML='<div class="bk2-err">'+esc(e.message)+'</div>'}
};
window.__mcpAdminScopes=async function(id,box){
  const tr=box.closest('tr');
  const scopes=Array.from(tr.querySelectorAll('input[data-mcpsc]')).filter(x=>x.checked).map(x=>x.getAttribute('data-mcpsc'));
  if(!scopes.length){box.checked=true;alert('Mindestens ein Recht muss bleiben – zum vollständigen Sperren bitte „Widerrufen" nutzen.');return}
  try{await api('PATCH','/api/mcp-admin/clients/'+encodeURIComponent(id)+'/scopes',{scopes})}
  catch(e){box.checked=!box.checked;alert(e.message)}
};
window.__mcpAdminRevoke=async function(id,btn){
  if(!confirm('Diesen Client widerrufen? Alle seine Token werden sofort ungültig.'))return;
  try{await api('POST','/api/mcp-admin/clients/'+encodeURIComponent(id)+'/revoke');
    const host=btn.closest('.bk2').parentElement;window.__mcpAdminRender(host);}
  catch(e){alert(e.message)}
};
})();
