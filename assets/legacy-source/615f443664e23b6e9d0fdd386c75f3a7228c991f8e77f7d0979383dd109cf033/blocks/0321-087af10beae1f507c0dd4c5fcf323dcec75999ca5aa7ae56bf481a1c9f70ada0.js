
(function(){
'use strict';
/* Nutzerwunsch Runde 12: Karten-/Navigationseinstellungen (Entfernungsberechnung, Adress-
   vervollstaendigung im Fahrtkostennachweis) - aus den Buerostammdaten herausgeloest in ein eigenes,
   buero-weites Modul, gleiches Zweisurface-Muster wie office-profile-script-v1 (Admin-Panel-Tab UND
   eigenstaendiger Seitenleisten-Editor, siehe map-settings-shortcut-script-v1/admin-panel-script-v1).
   Reine Datenzugriffsschicht (Fetch/Speichern + window.mapSettings-Cache), kein UI-Markup. */

async function fetchMapSettings(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const s=window.bueroLocal.mapSettings;
    return {activeProvider:s.activeProvider||'osm',hasGoogleKey:!!s.googleMapsApiKey,hasHereKey:!!s.hereApiKey};
  }
  try{
    const res=await fetch('/api/map-settings',{credentials:'same-origin'});
    if(!res.ok)return null;
    return (await res.json()).settings;
  }catch(_e){return null}
}

async function refreshMapSettingsCache(){
  const settings=await fetchMapSettings();
  if(!settings)return;
  window.mapSettings=settings;
  window.dispatchEvent(new CustomEvent('mapSettingsReady',{detail:settings}));
}

async function saveMapSettings(payload){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const merged={...window.bueroLocal.mapSettings,activeProvider:payload.activeProvider||window.bueroLocal.mapSettings.activeProvider};
    if(payload.googleMapsApiKey)merged.googleMapsApiKey=payload.googleMapsApiKey;
    if(payload.hereApiKey)merged.hereApiKey=payload.hereApiKey;
    window.bueroLocal.mapSettings=merged;
    window.saveBueroLocal();
    await refreshMapSettingsCache();
    return {ok:true};
  }
  try{
    const res=await fetch('/api/map-settings',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok)return {ok:false,error:'Speichern fehlgeschlagen.'};
    await refreshMapSettingsCache();
    return {ok:true};
  }catch(_e){return {ok:false,error:'Server nicht erreichbar.'}}
}

async function revealGoogleKey(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return window.bueroLocal.mapSettings.googleMapsApiKey||'';
  try{
    const res=await fetch('/api/map-settings/google-key/reveal',{credentials:'same-origin'});
    if(!res.ok)return '';
    return (await res.json()).apiKey||'';
  }catch(_e){return ''}
}

async function revealHereKey(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return window.bueroLocal.mapSettings.hereApiKey||'';
  try{
    const res=await fetch('/api/map-settings/here-key/reveal',{credentials:'same-origin'});
    if(!res.ok)return '';
    return (await res.json()).apiKey||'';
  }catch(_e){return ''}
}

window.__mapSettings={
  fetchSettings:fetchMapSettings, saveSettings:saveMapSettings, revealGoogleKey, revealHereKey,
  refreshCache:refreshMapSettingsCache
};

/* Karten-/Navigationsseite für „Ort"-Links (Nutzerwunsch): welche externe Karten-/Navi-Website beim
   Klick auf einen Ort geöffnet wird (z. B. der Ort eines Kalendertermins, siehe mapsLinkHTML). Reine
   ANZEIGE-/Navigationspräferenz pro Browser (localStorage) – bewusst getrennt vom aktiven
   Kartenanbieter für die Entfernungsberechnung (der braucht ggf. einen API-Schlüssel; das bloße
   Öffnen einer Karten-Website braucht keinen). Kein Server-Feld nötig → funktioniert online wie lokal
   identisch, ohne Serverneustart. Standard 'google' (= das bisherige, fest verdrahtete Verhalten). */
const MAP_LINK_KEY='betreuung.mapLinkProvider.v1';
const MAP_LINK_PROVIDERS={
  google:{label:'Google Maps',url:q=>`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`},
  apple:{label:'Apple Karten',url:q=>`https://maps.apple.com/?q=${encodeURIComponent(q)}`},
  osm:{label:'OpenStreetMap',url:q=>`https://www.openstreetmap.org/search?query=${encodeURIComponent(q)}`},
  bing:{label:'Bing Maps',url:q=>`https://www.bing.com/maps?q=${encodeURIComponent(q)}`}
};
function getMapLinkProvider(){try{const v=localStorage.getItem(MAP_LINK_KEY);return MAP_LINK_PROVIDERS[v]?v:'google';}catch(_e){return 'google';}}
function setMapLinkProvider(v){try{if(MAP_LINK_PROVIDERS[v])localStorage.setItem(MAP_LINK_KEY,v);}catch(_e){}}
function mapLinkUrl(address){const p=MAP_LINK_PROVIDERS[getMapLinkProvider()]||MAP_LINK_PROVIDERS.google;return p.url(String(address||''));}
window.__mapLinkProvider={get:getMapLinkProvider,set:setMapLinkProvider,providers:MAP_LINK_PROVIDERS,label(){return (MAP_LINK_PROVIDERS[getMapLinkProvider()]||MAP_LINK_PROVIDERS.google).label;}};
window.__mapLinkUrl=mapLinkUrl;
// Anschrift als anklickbaren Karten-/Navi-Link (Pin-Icon + Text), Ziel = eingestellte Ort-Link-Seite.
// Für Listen außerhalb des Kalenders (z. B. Adressverzeichnis). Leere Anschrift → ''. esc/escAttr sind
// global (Hauptskript). Klick öffnet neuen Tab; kein automatischer Abruf (Nutzer-initiierte Navigation).
window.__mapAddressLinkHTML=function(address){
  address=String(address||'').trim();
  if(!address)return '';
  const href=mapLinkUrl(address);
  const prov=(MAP_LINK_PROVIDERS[getMapLinkProvider()]||MAP_LINK_PROVIDERS.google).label;
  const pin='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';
  return `<a href="${escAttr(href)}" target="_blank" rel="noopener" class="ab-map-link" title="In ${escAttr(prov)} öffnen">${pin}${esc(address)}</a>`;
};
/* Klickbare E-Mail/Telefon im Adressverzeichnis (Nutzerwunsch: „wie die Orte") – gleiche Klasse
   ab-map-link, damit die Optik identisch ist. E-Mail-Links folgen einer Nutzerpraeferenz:
   internes Mail-Modul oder externes Standardmailprogramm. Explizite Intern/Extern-Buttons bleiben
   davon unberuehrt. */
const MAIL_LINK_MODE_KEY='betreuung.mailAddressLinkMode.v1';
const MAIL_LINK_MODES={
  external:{label:'Externes Standardmailprogramm'},
  internal:{label:'Internes Mail-Modul'}
};
function getMailAddressLinkMode(){
  try{
    const p=window.__uiPrefs&&window.__uiPrefs.mailAddressLinkMode;
    if(p==='internal'||p==='external')return p;
  }catch(_e){}
  try{
    const v=localStorage.getItem(MAIL_LINK_MODE_KEY);
    return (v==='internal'||v==='external')?v:'external';
  }catch(_e){return 'external';}
}
function setMailAddressLinkMode(v){
  const mode=v==='internal'?'internal':'external';
  try{localStorage.setItem(MAIL_LINK_MODE_KEY,mode);}catch(_e){}
  try{
    const data=Object.assign({},window.__uiPrefs||{});
    data.mailAddressLinkMode=mode;
    window.__uiPrefs=data;
    fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})}).catch(()=>{});
  }catch(_e){}
}
function openAddressEmail(email,name,subject){
  email=String(email||'').trim();
  if(!email)return;
  const mode=getMailAddressLinkMode();
  if(mode==='internal'){
    if(typeof window.__mxComposeToPopout==='function'){
      window.__mxComposeToPopout({name:name||'',email,subject:subject||''});
      return;
    }
    if(typeof window.__mxComposeTo==='function'){
      window.__mxComposeTo({name:name||'',email,subject:subject||''});
      return;
    }
    if(typeof window.openMailEditor==='function'){
      const reportId=(typeof currentReport!=='undefined'&&currentReport)?currentReport:'';
      window.openMailEditor({entryId:null,reportId,recipientEmail:email,subject:subject||'',body:''});
      return;
    }
    if(typeof toast==='function')toast('Das interne E-Mail-Modul ist nicht verfügbar.');
    return;
  }
  window.location.href='mailto:'+encodeURIComponent(email)+(subject?('?subject='+encodeURIComponent(subject)):'');
}
window.__mailAddressLinkMode={
  get:getMailAddressLinkMode,
  set:setMailAddressLinkMode,
  modes:MAIL_LINK_MODES,
  label(){return (MAIL_LINK_MODES[getMailAddressLinkMode()]||MAIL_LINK_MODES.external).label;}
};
window.__openAddressEmail=openAddressEmail;
window.__abMailLinkHTML=function(email){
  email=String(email||'').trim();
  if(!email)return '';
  const ico='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>';
  const label=window.__mailAddressLinkMode.label();
  return `<a href="mailto:${escAttr(email)}" class="ab-map-link" title="E-Mail öffnen (${escAttr(label)})" onclick="event.preventDefault();event.stopPropagation();window.__openAddressEmail&&window.__openAddressEmail(${escAttr(JSON.stringify(email))})">${ico}${esc(email)}</a>`;
};
window.__abTelLinkHTML=function(nummer){
  nummer=String(nummer||'').trim();
  if(!nummer)return '';
  // tel:-Ziel säubern: führendes + erhalten, sonst nur Ziffern (Leerzeichen, /, -, Klammern, Punkte
  // sind Anzeigeformat – „06131/61720" wählt sich als 0613161720). Bleibt nichts Wählbares übrig
  // (z. B. „nach Vereinbarung"), lieber reiner Text als ein kaputter Link.
  const ziel=(nummer.startsWith('+')?'+':'')+nummer.replace(/[^0-9]/g,'');
  if(ziel.replace('+','').length<3)return esc(nummer);
  const ico='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>';
  return `<a href="tel:${escAttr(ziel)}" class="ab-map-link" title="Über das System-Telefonprogramm anrufen">${ico}${esc(nummer)}</a>`;
};

window.addEventListener('appLoginReady',()=>{refreshMapSettingsCache();});
})();
