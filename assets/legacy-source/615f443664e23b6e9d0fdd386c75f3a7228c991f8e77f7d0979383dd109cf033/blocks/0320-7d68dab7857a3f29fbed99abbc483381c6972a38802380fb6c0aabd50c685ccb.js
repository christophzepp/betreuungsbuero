
(function(){
'use strict';
/* Nutzerwunsch Runde 11: Buerostammdaten (Firmenname/Ansprechpartner/Adresse/Kontakt/
   Bankverbindungen/Logo/Mitarbeitende) - buero-weit, in beiden Modi editierbar (Sidebar-Eintrag
   UND Admin-Panel-Tab, siehe office-profile-sidebar-script-v1 bzw. admin-panel-script-v1), und
   dynamisch im Briefkopf sowie der App-Marke (Sidebar-Logo/Login-Hero) genutzt (siehe
   office-branding-wiring-script-v1). Dieser Block ist bewusst NUR die Datenzugriffsschicht
   (Fetch/Speichern/Loeschen + ein synchron lesbarer window.officeProfile-Cache) - kein UI-Markup,
   damit Sidebar UND Admin-Panel dieselbe Logik ohne Duplikation nutzen koennen. */

async function fetchOfficeProfile(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const p=window.bueroLocal.officeProfile;
    return {...p,hasLogo:!!p.logoDataUrl,logoUrl:p.logoDataUrl||''};
  }
  try{
    const res=await fetch('/api/office-profile',{credentials:'same-origin'});
    if(!res.ok)return null;
    return (await res.json()).profile;
  }catch(_e){return null}
}

async function fetchBankAccounts(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return (window.bueroLocal.officeBankAccounts||[]).slice();
  try{
    const res=await fetch('/api/office-profile/bank-accounts',{credentials:'same-origin'});
    if(!res.ok)return [];
    return (await res.json()).bankAccounts||[];
  }catch(_e){return []}
}

async function fetchEmployees(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return (window.bueroLocal.officeEmployees||[]).slice();
  try{
    const res=await fetch('/api/office-profile/employees',{credentials:'same-origin'});
    if(!res.ok)return [];
    return (await res.json()).employees||[];
  }catch(_e){return []}
}

// Baut aus dem gerade zwischengespeicherten window.officeProfile eine synchron nutzbare
// logoUrl (direkt als <img src> verwendbar) sowie ein bereits formatiertes address-Feld -
// Cache wird auf 'appLoginReady' UND nach jedem Speichern neu aufgebaut, damit Briefkopf-/
// Marken-Code (office-branding-wiring-script-v1) den Cache jederzeit synchron lesen kann statt
// selbst asynchron nachzuladen.
async function refreshOfficeProfileCache(){
  const profile=await fetchOfficeProfile();
  if(!profile)return;
  const local=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
  /* v192: STABILE Adresse statt Date.now(). Vorher änderte sich die Adresse bei jedem Aufruf,
     das <img> lud jedes Mal neu - sichtbar als kurz verschwindendes Bürologo. `updatedAt`
     liefert der Server ohnehin mit und setzt es genau dann neu, wenn Bürostammdaten oder
     Logo geändert wurden; ein neues Logo erscheint also weiterhin sofort. */
  profile.logoUrl=local?(profile.logoDataUrl||''):(profile.hasLogo?`/api/office-profile/logo?v=${encodeURIComponent(profile.updatedAt||'0')}`:'');
  profile.formattedAddress=[[profile.street].filter(Boolean).join(' '),[profile.postalCode,profile.city].filter(Boolean).join(' '),profile.country].filter(Boolean).join(', ');
  // Absender-/Briefkopfname: bevorzugt Vor- und Nachname (die Anrede gehoert nicht in die
  // Absenderzeile), faellt bei fehlendem Personennamen auf den Firmennamen zurueck - so aendert
  // sich der Name im Adressfeld auch dann, wenn nur der Firmenname gepflegt wurde (Nutzerhinweis
  // Abschnitt BC: "der Name im Adressfeld wird nicht verändert").
  profile.contactName=[profile.firstName,profile.lastName].filter(Boolean).join(' ').trim()||(profile.companyName||'').trim();
  window.officeProfile=profile;
  window.dispatchEvent(new CustomEvent('officeProfileReady',{detail:profile}));
}

async function saveOfficeProfile(payload){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.officeProfile={...window.bueroLocal.officeProfile,...payload};
    window.saveBueroLocal();
    await refreshOfficeProfileCache();
    return {ok:true};
  }
  try{
    const res=await fetch('/api/office-profile',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok)return {ok:false,error:'Speichern fehlgeschlagen.'};
    await refreshOfficeProfileCache();
    return {ok:true};
  }catch(_e){return {ok:false,error:'Server nicht erreichbar.'}}
}

async function uploadLogo(file){
  if(!/^image\//.test(file.type||''))return {ok:false,error:'Bitte eine Bilddatei auswählen.'};
  if(!file.size||file.size>5*1024*1024)return {ok:false,error:'Das Logo muss zwischen 1 Byte und 5 MB groß sein.'};
  let dataBase64;
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary='';
    for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
    dataBase64=btoa(binary);
  }catch(_e){return {ok:false,error:'Die Bilddatei konnte nicht gelesen werden.'}}
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.officeProfile.logoDataUrl=`data:${file.type};base64,${dataBase64}`;
    window.saveBueroLocal();
    await refreshOfficeProfileCache();
    return {ok:true};
  }
  try{
    const res=await fetch('/api/office-profile/logo',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename:file.name,mimeType:file.type,dataBase64})});
    if(!res.ok){const d=await res.json().catch(()=>({}));return {ok:false,error:d.error||'Logo-Upload fehlgeschlagen.'}}
    await refreshOfficeProfileCache();
    return {ok:true};
  }catch(_e){return {ok:false,error:'Server nicht erreichbar.'}}
}

async function deleteLogo(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.officeProfile.logoDataUrl='';
    window.saveBueroLocal();
    await refreshOfficeProfileCache();
    return {ok:true};
  }
  try{
    const res=await fetch('/api/office-profile/logo',{method:'DELETE',credentials:'same-origin'});
    if(!res.ok)return {ok:false,error:'Logo konnte nicht entfernt werden.'};
    await refreshOfficeProfileCache();
    return {ok:true};
  }catch(_e){return {ok:false,error:'Server nicht erreichbar.'}}
}

async function saveBankAccount(id,payload){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.officeBankAccounts;
    if(id){const idx=list.findIndex(x=>x.id===id);if(idx>=0)list[idx]={...list[idx],...payload};}
    else list.push({id:window.newBueroLocalId(),...payload});
    window.saveBueroLocal();
    return {ok:true};
  }
  try{
    const url=id?`/api/office-profile/bank-accounts/${encodeURIComponent(id)}`:'/api/office-profile/bank-accounts';
    const res=await fetch(url,{method:id?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    return {ok:res.ok};
  }catch(_e){return {ok:false}}
}
async function deleteBankAccount(id){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.officeBankAccounts=window.bueroLocal.officeBankAccounts.filter(x=>x.id!==id);
    window.saveBueroLocal();
    return {ok:true};
  }
  try{const res=await fetch(`/api/office-profile/bank-accounts/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});return {ok:res.ok}}catch(_e){return {ok:false}}
}

async function saveEmployee(id,payload){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.officeEmployees;
    if(id){const idx=list.findIndex(x=>x.id===id);if(idx>=0)list[idx]={...list[idx],...payload};}
    else list.push({id:window.newBueroLocalId(),...payload});
    window.saveBueroLocal();
    return {ok:true};
  }
  try{
    const url=id?`/api/office-profile/employees/${encodeURIComponent(id)}`:'/api/office-profile/employees';
    const res=await fetch(url,{method:id?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const data=await res.json().catch(()=>({}));
    /* Bugjagd 30.08.2026: die Servermeldung (z. B. der Kennung-409) gehoert zum Ergebnis -
       der QM zeigte sonst "Mitarbeiter/in angelegt." obwohl nichts angelegt wurde. */
    return {ok:res.ok,error:data.error||''};
  }catch(_e){return {ok:false,error:''}}
}
async function deleteEmployee(id){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    window.bueroLocal.officeEmployees=window.bueroLocal.officeEmployees.filter(x=>x.id!==id);
    window.saveBueroLocal();
    return {ok:true};
  }
  try{const res=await fetch(`/api/office-profile/employees/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});return {ok:res.ok}}catch(_e){return {ok:false}}
}

window.__officeProfile={
  fetchProfile:fetchOfficeProfile, fetchBankAccounts, fetchEmployees, saveProfile:saveOfficeProfile,
  uploadLogo, deleteLogo, saveBankAccount, deleteBankAccount, saveEmployee, deleteEmployee,
  refreshCache:refreshOfficeProfileCache
};

window.addEventListener('appLoginReady',()=>{
  window.__officeProfileReadyPromise=Promise.resolve(refreshOfficeProfileCache())
    .catch(()=>null)
    .finally(()=>{
      try{window.dispatchEvent(new CustomEvent('officeProfileSettled',{detail:window.officeProfile||null}))}catch(_e){}
    });
});
})();
