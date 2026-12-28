
/* ==== online-forms-script-v1: zentrale Verwaltung der bueroweit trainierten Formular-Profile ====
   Datenquelle: session-authentifizierte Route /api/site-profiles (dieselbe Tabelle site_profiles wie
   die Extension). Ansehen / Umbenennen / URL-Muster / Feld-Zuordnung entfernen / Loeschen. Das
   Neu-ERFASSEN geaenderter Felder bleibt der Extension (Live-Seite noetig). Nur Online-Modus. */
(function(){
  'use strict';
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
  function ofToast(msg){ try{ if(typeof window.toast==='function')return window.toast(msg); if(typeof toast==='function')return toast(msg); }catch(_e){/* */} try{ alert(msg); }catch(_e){/* */} }
  let OF=[];

  /* Demo-Modus (Vollausbau 30.08.): Site-Profile-Attrappe. Die Haupt-App pflegt hier nur
   METADATEN (das Ausfüllen macht die Browser-Erweiterung auf der Live-Seite) - mit Profilen
   aus dem RAM funktioniert alles vollständig clientseitig. Neuladen = frischer Seed. */
function ofDemoStore(){
  if(window.__ofDemoStore)return window.__ofDemoStore;
  const jetzt=new Date().toISOString().slice(0,19).replace('T',' ');
  const stats={applyCount:0,fieldHits:0,fieldMisses:0,lastAppliedAt:'',stale:false};
  const feld=(key,label,name)=>({key:key,label:label,selectorChain:[{by:'name',v:name}]});
  window.__ofDemoStore={naechste:10,profile:[
    {id:'ofdemo1',name:'Amtsgericht Musterstadt – Betreuungsformulare',urlPattern:'https://justiz-musterstadt.example.de/formulare',
     mapping:{version:1,urlPatterns:['https://justiz-musterstadt.example.de/formulare'],contextDefault:'auto',
       fields:[feld('case:person.firstName','Vorname','vorname'),feld('case:person.lastName','Nachname','nachname'),feld('case:person.birthDate','Geburtsdatum','geburtsdatum'),feld('case:court.fileNumber','Aktenzeichen','aktenzeichen')],
       actions:[],portalUrl:'',portalNote:''},updatedAt:jetzt,updatedBy:'Vorführung',stats:stats},
    {id:'ofdemo2',name:'AOK Muster – Online-Postfach',urlPattern:'https://postfach.aok-muster.example.de',
     mapping:{version:1,urlPatterns:['https://postfach.aok-muster.example.de/login'],contextDefault:'auto',fields:[],actions:[],
       portalUrl:'https://postfach.aok-muster.example.de/login',portalNote:'Fiktives Übungsportal – der Link führt ins Leere.'},updatedAt:jetzt,updatedBy:'Vorführung',stats:stats},
    {id:'ofdemo3',name:'Stadtwerke Musterstadt – Kundenportal',urlPattern:'https://kundenportal.stadtwerke-musterstadt.example.de',
     mapping:{version:1,urlPatterns:['https://kundenportal.stadtwerke-musterstadt.example.de'],contextDefault:'auto',
       fields:[feld('case:person.lastName','Nachname','name'),feld('case:person.birthDate','Geburtsdatum','geburtstag')],actions:[],
       portalUrl:'https://kundenportal.stadtwerke-musterstadt.example.de',portalNote:''},updatedAt:jetzt,updatedBy:'Vorführung',stats:stats}
  ]};
  return window.__ofDemoStore;
}
window.__ofDemoFetch=function(url,init){
  const antwort=(obj,status)=>new Response(JSON.stringify(obj),{status:status||200,headers:{'Content-Type':'application/json'}});
  const methode=String((init&&init.method)||'GET').toUpperCase();
  const qi=String(url).indexOf('?'),pfad=qi<0?String(url):String(url).slice(0,qi);
  const st=ofDemoStore();
  const wer=(window.__currentUser&&(window.__currentUser.displayName||window.__currentUser.username))||'Vorführung';
  const jetzt=()=>new Date().toISOString().slice(0,19).replace('T',' ');
  if(pfad==='/api/site-profiles'&&methode==='GET')return antwort({profiles:st.profile});
  if(pfad==='/api/site-profiles'&&methode==='POST'){
    let body={};try{body=JSON.parse((init&&init.body)||'{}');}catch(_e){}
    if(!String(body.name||'').trim())return antwort({error:'Name fehlt.'},400);
    const id='ofdemo'+(st.naechste++);
    st.profile.push({id:id,name:String(body.name),urlPattern:String(body.urlPattern||''),
      mapping:body.mapping||{version:1,urlPatterns:[],contextDefault:'auto',fields:[],actions:[],portalUrl:'',portalNote:''},
      updatedAt:jetzt(),updatedBy:wer,stats:{applyCount:0,fieldHits:0,fieldMisses:0,lastAppliedAt:'',stale:false}});
    return antwort({id:id},201);
  }
  const m=pfad.match(/^\/api\/site-profiles\/([^/]+)$/);
  if(m){
    const id=decodeURIComponent(m[1]);
    const prof=st.profile.find(x=>x.id===id);
    if(!prof)return antwort({error:'Profil nicht gefunden.'},404);
    if(methode==='PUT'){
      let body={};try{body=JSON.parse((init&&init.body)||'{}');}catch(_e){}
      if('name' in body)prof.name=String(body.name);
      if('urlPattern' in body)prof.urlPattern=String(body.urlPattern||'');
      if('mapping' in body&&body.mapping)prof.mapping=body.mapping;
      prof.updatedAt=jetzt();prof.updatedBy=wer;
      return antwort({profile:prof});
    }
    if(methode==='DELETE'){st.profile=st.profile.filter(x=>x.id!==id);return antwort({ok:true});}
  }
  return null;
};
async function ofLoad(){
    const r=await fetch('/api/site-profiles',{credentials:'same-origin'});
    if(!r.ok) throw new Error('HTTP '+r.status);
    OF=(await r.json()).profiles||[];
  }
  function ofFind(id){ return OF.find(p=>p.id===id); }

  function ofFieldChips(prof){
    const fields=(prof.mapping&&prof.mapping.fields)||[];
    if(!fields.length) return '<div class="of-empty">Keine Feld-Zuordnungen.</div>';
    return fields.map((f,i)=>`<span class="of-field"><code>${esc(f.key||'(ohne Schlüssel)')}</code><button type="button" class="of-x" title="Zuordnung entfernen" data-of-delfield="${esc(prof.id)}" data-of-fi="${i}">×</button></span>`).join('');
  }
  /* Feinheiten (Nutzerwunsch 2026-07-17): Filter, zuklappbare Karten (einzeln + alle, Standard ZU),
     Mehrfachauswahl mit Sammel-Löschen, kompaktes automatisch mitwachsendes URL-Feld (per Maus weiter
     ziehbar) sowie Portal-Angaben (Login-URL + Notiz - NIE Zugangsdaten, Konten bleiben im Browser). */
  let ofQuery='';const ofCollapsed=new Set();const ofSel=new Set();let ofInitDone=false;
  function ofGrow(ta){ta.style.height='auto';ta.style.height=Math.min(320,Math.max(34,ta.scrollHeight+2))+'px';}
  function ofMatches(p){
    if(!ofQuery)return true;
    const q=ofQuery.toLowerCase();
    return [p.name,p.urlPattern,(p.mapping&&p.mapping.portalUrl)||'',(p.mapping&&p.mapping.portalNote)||'',...(((p.mapping&&p.mapping.urlPatterns)||[])),...(((p.mapping&&p.mapping.fields)||[]).map(f=>f.key||''))].join(' ').toLowerCase().includes(q);
  }
  function ofCard(prof){
    const m=prof.mapping||{};
    const pats=((m.urlPatterns&&m.urlPatterns.length)?m.urlPatterns:[prof.urlPattern]).filter(Boolean);
    const fields=m.fields||[];
    const acts=m.actions||[];
    const zu=ofCollapsed.has(prof.id);
    const portal=String(m.portalUrl||'').trim();
    const kurz=[`${fields.length} Feld(er)`,acts.length?`${acts.length} Aktion(en)`:'',portal?'Portal ✓':''].filter(Boolean).join(' · ');
    return `<div class="of-card ${zu?'of-zu':''}" data-of-card="${esc(prof.id)}">
      <div class="of-head">
        <input type="checkbox" class="of-check" data-of-check="${esc(prof.id)}" ${ofSel.has(prof.id)?'checked':''} title="Für Sammel-Löschen auswählen">
        <button type="button" class="of-caret" data-of-toggle="${esc(prof.id)}" title="${zu?'Aufklappen':'Zuklappen'}">${zu?'▸':'▾'}</button>
        ${zu?`<span class="of-name-ro">${esc(prof.name||'(ohne Name)')}</span>`:`<input class="of-name" value="${esc(prof.name||'')}" placeholder="Formular-/Portal-Name">`}
        <span class="of-count">${kurz}</span>
        ${portal?`<button type="button" class="btn light of-open" data-of-open="${esc(portal)}" title="Portal-/Login-Seite in neuem Tab öffnen – Anmeldung übernimmt der Browser-Passwortmanager">Portal öffnen ↗</button>`:''}
        ${zu?'':`<button type="button" class="btn danger of-del" data-of-del="${esc(prof.id)}">Löschen</button>`}
      </div>
      ${zu?'':`<div class="of-portalgrid">
        <div><label class="of-lab">Portal-/Login-URL (optional):</label><input class="of-portalurl" value="${esc(m.portalUrl||'')}" placeholder="https://…/login"></div>
        <div><label class="of-lab">Notiz zum Konto (nie Passwörter – die bleiben im Browser):</label><input class="of-portalnote" value="${esc(m.portalNote||'')}" placeholder="z. B. Konto buero@… im Firefox-Profil Büro"></div>
      </div>
      <label class="of-lab">URL-Muster (eines pro Zeile, Präfix der Seite):</label>
      <textarea class="of-pats" rows="1">${esc(pats.join('\n'))}</textarea>
      <div class="of-fields">${ofFieldChips(prof)}</div>
      ${acts.length?('<div class="of-sub">Aktionen: '+acts.map(a=>esc(a.label||a.action||'?')).join(', ')+'</div>'):''}
      <div class="of-foot">
        <span class="of-meta">${prof.updatedAt?('zuletzt geändert '+esc(prof.updatedAt)+(prof.updatedBy?(' · '+esc(prof.updatedBy)):'')):''}</span>
        <button type="button" class="btn of-save" data-of-save="${esc(prof.id)}">Speichern</button>
      </div>`}
    </div>`;
  }

  function ofRender(){
    const body=document.getElementById('modalBody');
    document.getElementById('modalTitle').textContent='Online-Formulare';
    if(!ofInitDone){ofInitDone=true;OF.forEach(p=>ofCollapsed.add(p.id));} // Standard: alles zugeklappt (kompakte Liste)
    [...ofSel].forEach(id=>{if(!OF.some(p=>p.id===id))ofSel.delete(id);});
    const sicht=OF.filter(ofMatches);
    const list=OF.length?(sicht.length?sicht.map(ofCard).join(''):'<div class="of-empty-big">Kein Eintrag passt zum Filter.</div>'):'<div class="of-empty-big">Noch keine Formulare angelernt.<br><span>Formulare werden über die Browser-Erweiterung „Formular-Assistent" auf der jeweiligen Behörden-Webseite trainiert (Panel → „Training"). Danach erscheinen sie hier zur zentralen Verwaltung.</span></div>';
    body.innerHTML=`<div class="of-view">
      <div class="of-intro">'+(window.__demoModus?'<b>Vorführbetrieb:</b> Beispielprofile für Online-Formulare und Portale. Änderungen bleiben nur in dieser Sitzung – büroweit gespeichert wird nichts. ':'')+'Büroweit angelernte Online-Formulare <b>und Portale</b>. Die Zuordnung <b>Feld ↔ Datenschlüssel</b> wird einmal je Website trainiert und gilt fallübergreifend; Portal-Einträge merken sich zusätzlich die Login-Seite (Konten und Passwörter verwaltet Ihr Browser). <b>Verschobene Felder einer Website neu erfassen</b> geht nur über „Training" in der Erweiterung auf der Live-Seite.</div>
      <div class="of-toolbar">
        <input id="ofSearch" type="search" placeholder="Filtern: Name, URL, Datenschlüssel …" value="${esc(ofQuery)}">
        <button type="button" class="btn light" id="ofExpandAll">Alle aufklappen</button>
        <button type="button" class="btn light" id="ofCollapseAll">Alle zuklappen</button>
        <button type="button" class="btn light" id="ofAddPortal" title="Portal ohne Formular-Training hinterlegen – Training kann später auf demselben Eintrag erfolgen">+ Portal hinterlegen</button>
        <button type="button" class="btn danger" id="ofDelSel" ${ofSel.size?'':'disabled'}>Auswahl löschen${ofSel.size?` (${ofSel.size})`:''}</button>
      </div>
      <div class="modal-scroll">${list}</div>
    </div>`;
    document.getElementById('modal').classList.remove('hidden');
    body.querySelectorAll('[data-of-del]').forEach(b=>b.addEventListener('click',()=>ofDelete(b.getAttribute('data-of-del'))));
    body.querySelectorAll('[data-of-save]').forEach(b=>b.addEventListener('click',()=>ofSave(b.getAttribute('data-of-save'))));
    body.querySelectorAll('[data-of-delfield]').forEach(b=>b.addEventListener('click',()=>ofRemoveField(b.getAttribute('data-of-delfield'),Number(b.getAttribute('data-of-fi')))));
    body.querySelectorAll('[data-of-toggle]').forEach(b=>b.addEventListener('click',()=>{const id=b.getAttribute('data-of-toggle');if(ofCollapsed.has(id))ofCollapsed.delete(id);else ofCollapsed.add(id);ofRender();}));
    body.querySelectorAll('[data-of-check]').forEach(c=>c.addEventListener('change',()=>{const id=c.getAttribute('data-of-check');if(c.checked)ofSel.add(id);else ofSel.delete(id);const btn=document.getElementById('ofDelSel');if(btn){btn.disabled=!ofSel.size;btn.textContent='Auswahl löschen'+(ofSel.size?` (${ofSel.size})`:'');}}));
    body.querySelectorAll('[data-of-open]').forEach(b=>b.addEventListener('click',()=>{try{window.open(b.getAttribute('data-of-open'),'_blank','noopener');}catch(_e){}}));
    // URL-Feld: klein starten, mit dem Inhalt wachsen; Maus-Ziehen (resize:vertical) bleibt möglich.
    body.querySelectorAll('.of-pats').forEach(ta=>{ofGrow(ta);ta.addEventListener('input',()=>ofGrow(ta));});
    const s=document.getElementById('ofSearch');
    if(s){let t=null;s.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(()=>{ofQuery=s.value.trim();ofRender();const s2=document.getElementById('ofSearch');if(s2){s2.focus();s2.setSelectionRange(s2.value.length,s2.value.length);}},250);});}
    const ea=document.getElementById('ofExpandAll');if(ea)ea.addEventListener('click',()=>{ofCollapsed.clear();ofRender();});
    const ca=document.getElementById('ofCollapseAll');if(ca)ca.addEventListener('click',()=>{OF.forEach(p=>ofCollapsed.add(p.id));ofRender();});
    const ap=document.getElementById('ofAddPortal');if(ap)ap.addEventListener('click',ofAddPortal);
    const ds=document.getElementById('ofDelSel');if(ds)ds.addEventListener('click',ofDeleteSelected);
  }

  /* Neues Portal ohne Training anlegen (Nutzerwunsch): Name + Login-URL genügen; die Feldzuordnungen
     kommen später über das Extension-Training auf DEMSELBEN Eintrag (URL-Muster = Portal-Ursprung). */
  async function ofAddPortal(){
    const name=prompt('Name des Portals (z. B. „AOK Online-Postfach"):');if(!name||!name.trim())return;
    const url=prompt('Portal-/Login-URL:','https://');if(!url||!/^https?:\/\/.+/.test(url.trim())){if(url!=null)ofToast('Bitte eine vollständige URL mit https:// angeben.');return;}
    let origin='';try{origin=new URL(url.trim()).origin;}catch(_e){origin=url.trim();}
    try{
      const r=await fetch('/api/site-profiles',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name.trim(),urlPattern:origin,mapping:{version:1,urlPatterns:[origin],contextDefault:'auto',fields:[],actions:[],portalUrl:url.trim(),portalNote:''}})});
      if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.error||('HTTP '+r.status));}
      ofToast('Portal hinterlegt – Zugangsdaten verwaltet weiterhin Ihr Browser.');
      await ofLoad();ofRender();
    }catch(e){ofToast('Anlegen fehlgeschlagen: '+(e.message||e));}
  }
  async function ofDeleteSelected(){
    if(!ofSel.size)return;
    const namen=[...ofSel].map(id=>{const p=ofFind(id);return p?('„'+(p.name||id)+'"'):id;}).join(', ');
    if(!confirm(ofSel.size+' Eintrag/Einträge wirklich löschen? '+namen+'\nDie Zuordnungen gehen verloren (die Websites selbst bleiben unverändert).'))return;
    let ok=0,fehler=0;
    for(const id of [...ofSel]){
      try{
        const r=await fetch('/api/site-profiles/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'});
        if(!r.ok)throw new Error();
        ok++;ofSel.delete(id);
      }catch(_e){fehler++;}
    }
    ofToast(ok+' Eintrag/Einträge gelöscht'+(fehler?(', '+fehler+' fehlgeschlagen'):'')+'.');
    await ofLoad();ofRender();
  }

  function ofRemoveField(id,fi){
    const p=ofFind(id); if(!p||!p.mapping||!Array.isArray(p.mapping.fields))return;
    p.mapping.fields.splice(fi,1); // lokal; erst „Speichern" persistiert
    ofRender();
  }
  async function ofSave(id){
    const p=ofFind(id); if(!p)return;
    const card=document.querySelector('[data-of-card="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]');
    if(!card)return;
    const name=card.querySelector('.of-name').value.trim();
    const pats=card.querySelector('.of-pats').value.split('\n').map(s=>s.trim()).filter(Boolean);
    const portalUrl=(card.querySelector('.of-portalurl')?.value||'').trim();
    const portalNote=(card.querySelector('.of-portalnote')?.value||'').trim();
    const mapping=Object.assign({},p.mapping,{urlPatterns:pats,fields:(p.mapping&&p.mapping.fields)||[],portalUrl,portalNote});
    try{
      const r=await fetch('/api/site-profiles/'+encodeURIComponent(id),{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,urlPattern:pats[0]||p.urlPattern,mapping})});
      if(!r.ok){ const e=await r.json().catch(()=>({})); throw new Error(e.error||('HTTP '+r.status)); }
      ofToast('Formular gespeichert.'); await ofLoad(); ofRender();
    }catch(e){ ofToast('Speichern fehlgeschlagen: '+(e.message||e)); }
  }
  async function ofDelete(id){
    const p=ofFind(id); if(!p)return;
    if(!confirm('Formular „'+(p.name||id)+'" wirklich löschen? Die Zuordnungen gehen verloren (die Website selbst bleibt unverändert).'))return;
    try{
      const r=await fetch('/api/site-profiles/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'});
      if(!r.ok){ const e=await r.json().catch(()=>({})); throw new Error(e.error||('HTTP '+r.status)); }
      ofToast('Formular gelöscht.'); await ofLoad(); ofRender();
    }catch(e){ ofToast('Löschen fehlgeschlagen: '+(e.message||e)); }
  }

  window.openOnlineFormsModal=async function(){
    document.getElementById('modalTitle').textContent='Online-Formulare';
    document.getElementById('modalBody').innerHTML='<div class="of-view"><div class="of-intro">Lädt …</div></div>';
    document.getElementById('modal').classList.remove('hidden');
    try{ await ofLoad(); ofRender(); }
    catch(e){ document.getElementById('modalBody').innerHTML='<div class="of-view"><div class="of-empty-big">Konnte Formulare nicht laden ('+esc(e.message||e)+').<br><span>Online-Formulare sind nur im Online-Modus mit Fallansicht-Recht verfügbar.</span></div></div>'; }
  };

  function ofTriggerHTML(){
    return '<button type="button" class="service-accounts-btn no-print" data-online-forms-menu onclick="window.openOnlineFormsModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="7" y1="8" x2="17" y2="8"></line><line x1="7" y1="12" x2="17" y2="12"></line><line x1="7" y1="16" x2="13" y2="16"></line></svg></span><span>Online-Formulare</span></span> <span class="ai-status-indicator" data-online-forms-count title="Vorhandene Online-Formulare">•</span></button>';
  }
  function ofInstall(){
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      if(box.querySelector('[data-online-forms-menu]'))return;
      box.insertAdjacentHTML('beforeend',ofTriggerHTML());
    });
  }
  window.addEventListener('appLoginReady',(e)=>{
    if(!(e.detail&&(e.detail.mode==='online'||e.detail.demo===true)))return; // Site-Profile leben serverseitig; Vorführung: RAM-Attrappe
    const u=window.__currentUser;
    if(u&&!u.isAdmin&&u.canViewCases===false)return; // wie Posteingang: Fallansicht-Recht
    ofInstall();
  });
})();
