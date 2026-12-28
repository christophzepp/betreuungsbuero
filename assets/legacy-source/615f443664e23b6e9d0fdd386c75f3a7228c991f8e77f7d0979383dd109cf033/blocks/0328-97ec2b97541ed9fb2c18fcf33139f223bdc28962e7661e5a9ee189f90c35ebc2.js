
(function(){
'use strict';
/* Nutzerwunsch: Bürostammdaten/Mail-Einstellungen/Karten-Einstellungen sollen denselben
   grün/neutral-Statuspunkt bekommen wie "Export- und Versandkonten"/"KI-Direktverbindung"
   (siehe service-accounts-status-v160 - identisches Muster: setTimeout(300/1000)+setInterval(1500)
   als robuster Fallback, zusaetzlich event-basiertes sofortiges Update wo verfuegbar). Bewusst kein
   Fehler-Zustand (rotes "!") bei diesen dreien - es gibt hier keinen "fehlgeschlagen"-Zustand wie bei
   einer KI-/Versand-Verbindung, nur "ausgefuellt" oder "noch leer". Der Gruppen-Aggregat-Indikator
   (refreshGroupIndicators, `.ai-status-indicator[data-group-verbindungen-status]`) bleibt bewusst
   UNVERAENDERT auf die bisherigen drei Quellen (Versandkonten/KI/Systemdiagnose) beschraenkt - die
   Nutzeranfrage betraf nur die drei Menüpunkte selbst, nicht die Definition von "alles grün" für die
   ganze Gruppe. */

function setIndicator(selector,state,titleOk,titleNeutral){
  document.querySelectorAll(selector).forEach(el=>{
    el.className=`ai-status-indicator ${state?'verified':''}`;
    el.textContent=state?'✓':'•';
    el.title=state?titleOk:titleNeutral;
  });
}

function updateOfficeProfileIndicator(){
  const configured=!!(window.officeProfile&&window.officeProfile.companyName);
  setIndicator('[data-office-profile-status]',configured,
    'Bürostammdaten sind hinterlegt.','Noch keine Bürostammdaten hinterlegt.');
}
window.addEventListener('officeProfileReady',updateOfficeProfileIndicator);

// Kalender-Verbindungen-Indikator: grün = mindestens eine Verbindung mit ausgewähltem Kalender/Liste,
// sonst neutral. Nur online (der Seitenleisten-Eintrag existiert nur dort). Kann nach Änderungen an den
// Verbindungen erneut aufgerufen werden (window.__updateCalConnIndicator, siehe Verbindungs-Dialog).
async function updateCalConnIndicator(){
  if(!window.__wieOnline()){ setIndicator('[data-calconn-status]',false,'Kalenderverbindung konfiguriert','Kalenderverbindung noch nicht konfiguriert'); return; }
  let configured=false;
  try{
    const res=await fetch('/api/calendar/connections',{credentials:'same-origin'});
    if(res.ok){ const conns=(await res.json()).connections||[]; configured=conns.some(c=>Array.isArray(c.calendars)&&c.calendars.length>0); }
  }catch(_e){}
  setIndicator('[data-calconn-status]',configured,'Kalenderverbindung konfiguriert','Kalenderverbindung noch nicht konfiguriert');
}
window.__updateCalConnIndicator=updateCalConnIndicator;
window.addEventListener('appLoginReady',()=>{ if(window.__wieOnline())setTimeout(updateCalConnIndicator,600); });

function updateMapSettingsIndicator(){
  const s=window.mapSettings;
  let configured=false,titleNeutral='Karten-Einstellungen sind noch nicht eingerichtet.';
  if(s){
    if(s.activeProvider==='osm'){
      // OpenStreetMap braucht bewusst keinen API-Schlüssel - von Anfang an positiv, siehe
      // Nutzeranfrage ("wird OSM benötigt, braucht es ja keinen Key").
      configured=true;
    }else if(s.activeProvider==='google'){
      configured=!!s.hasGoogleKey;
      titleNeutral='Kein Google-Maps-API-Schlüssel hinterlegt.';
    }else if(s.activeProvider==='here'){
      configured=!!s.hasHereKey;
      titleNeutral='Kein HERE-API-Schlüssel hinterlegt.';
    }
  }
  setIndicator('[data-map-settings-status]',configured,
    'Karten-Einstellungen sind eingerichtet.',titleNeutral);
}
window.addEventListener('mapSettingsReady',updateMapSettingsIndicator);

// Kein synchroner Cache fuer die SMTP-Konfiguration vorhanden (anders als officeProfile/mapSettings) -
// window.__officeCredentials.smtpConfigured wird nur im Online-Modus beim Login mitgegeben (siehe
// online-case-sync-script-v1) und ist im Lokal-Modus bewusst null, obwohl Mail-Einstellungen (eine
// buero-/serverweite, modusunabhaengige Konfiguration) in BEIDEN Modi sichtbar ist. Direkter Abruf via
// GET /api/admin/smtp-config statt dessen - der Button existiert ohnehin nur fuer Nutzer mit
// can_manage_mail_settings/Admin (siehe mail-settings-shortcut-script-v1), die diese Route bereits
// aufrufen duerfen. isConfigured()-Kriterium exakt aus server/mail.js gespiegelt (host+from_address+
// admin_recipient).
  // v187: Diese Anzeige war die EINZIGE der drei, die ins Netz geht - Bürostammdaten und Karten
// lesen aus Zwischenspeichern. Am 1,5-s-Takt bedeutete das 40 Abrufe einer Admin-Route je
// Minute, dauerhaft, für einen grünen Punkt; ohne das Recht can_manage_mail_settings zusätzlich
// alle 1,5 s eine rote 403-Zeile in der Konsole, in der echte Fehler untergehen. Die Annahme im
// Kommentar oben (Knopf nur für Berechtigte) trifft gemessen nicht zu.
// Eine Absage ist endgültig, sonst höchstens ein Abruf je Minute - und nach dem Speichern der
// Mail-Einstellungen sofort (window.__updateMailSettingsIndicator(true)).
let mailIndAbsage=false, mailIndZuletzt=0;
async function updateMailSettingsIndicator(sofort){
  if(!document.querySelector('[data-mail-settings-status]'))return;
  if(sofort===true)mailIndAbsage=false;            /* wer speichern durfte, darf auch lesen */
  if(mailIndAbsage)return;
  const jetzt=Date.now();
  if(sofort!==true&&mailIndZuletzt&&(jetzt-mailIndZuletzt)<60000)return;
  mailIndZuletzt=jetzt;
  try{
    const res=await fetch('/api/admin/smtp-config',{credentials:'same-origin'});
    if(res.status===401||res.status===403){
      mailIndAbsage=true;
      setIndicator('[data-mail-settings-status]',false,'',
        'Mail-Einstellungen: keine Berechtigung, den Status zu lesen.');
      return;
    }
    if(!res.ok)return;                              /* vorübergehend - in einer Minute erneut */
    const cfg=await res.json();
    const configured=!!(cfg.host&&cfg.fromAddress&&cfg.adminRecipient);
    setIndicator('[data-mail-settings-status]',configured,
      'Mail-Einstellungen sind konfiguriert.','Noch keine Mail-Einstellungen konfiguriert.');
  }catch(_e){/* Server nicht erreichbar - der nächste Lauf in einer Minute versucht es erneut */}
}
window.__updateMailSettingsIndicator=updateMailSettingsIndicator;

function updateAll(){updateOfficeProfileIndicator();updateMapSettingsIndicator();updateMailSettingsIndicator()}
setTimeout(updateAll,300);
setTimeout(updateAll,1000);
setInterval(updateAll,1500);
})();
