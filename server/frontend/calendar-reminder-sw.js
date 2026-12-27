'use strict';

// Keine HTTP-Abfangregel, kein Falldaten-Cache und keine aus dem Paket übernommenen Texte.
self.addEventListener('push',event=>{
  event.waitUntil((async()=>{
    let token;
    try { token=event.data.json().token; } catch { return; }
    if (typeof token!=='string' || !/^[\w-]{43}$/.test(token)) return;
    try {
      const res=await fetch('/api/calendar/reminders/display',{method:'POST',credentials:'same-origin',
        cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});
      if (!res.ok || (await res.json()).show!==true) return;
      await self.registration.showNotification('Kritische Frist',{body:'Bitte in der Software prüfen.'});
    } catch { /* Fehlende Bestätigung erlaubt keine Benachrichtigung. */ }
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(c=>new URL(c.url).origin===self.location.origin && new URL(c.url).pathname==='/');
    if (client) {
      await client.focus();
      client.postMessage({type:'open-calendar-reminders'});
    } else await self.clients.openWindow('/#calendar-reminders');
  })());
});
