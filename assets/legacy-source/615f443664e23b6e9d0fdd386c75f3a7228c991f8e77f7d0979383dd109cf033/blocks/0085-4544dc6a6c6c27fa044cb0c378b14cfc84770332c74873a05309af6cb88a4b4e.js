
/* Version 1.01 – extrahierte Adressbucheinträge sitzungsübergreifend wiederherstellen */
(function(){
  const ADDRESS_CACHE_KEY='betreuungsbuero.addressbook.cache.v1';

  function caseIdentity(){
    const p=state?.caseData?.person||{}, c=state?.caseData?.care||{};
    return [p.firstName,p.lastName,p.birthDate,c.fileNumber]
      .map(v=>String(v||'').trim().toLowerCase()).join('|');
  }

  function cloneContacts(){
    try{return JSON.parse(JSON.stringify(state?.caseData?.contacts||[]))}catch(_e){return []}
  }

  function cacheAddressbook(){
    const contacts=cloneContacts();
    if(!contacts.length)return;
    const payload={
      version:1,
      caseIdentity:caseIdentity(),
      sourceName:String(state?.files?.address||''),
      savedAt:new Date().toISOString(),
      contacts
    };
    try{localStorage.setItem(ADDRESS_CACHE_KEY,JSON.stringify(payload))}catch(e){console.warn('Adressbuch-Cache konnte nicht gespeichert werden.',e)}
  }

  function restoreAddressbook(){
    if(Array.isArray(state?.caseData?.contacts)&&state.caseData.contacts.length){
      cacheAddressbook();
      window.phase5UpdateAddressButtons?.();
      return false;
    }
    let payload=null;
    try{payload=JSON.parse(localStorage.getItem(ADDRESS_CACHE_KEY)||'null')}catch(_e){}
    if(!payload||!Array.isArray(payload.contacts)||!payload.contacts.length)return false;
    const current=caseIdentity();
    if(payload.caseIdentity&&current&&payload.caseIdentity!==current)return false;
    state.caseData=state.caseData||{};
    state.caseData.contacts=payload.contacts;
    state.files=state.files||{};
    if(!state.files.address&&payload.sourceName)state.files.address=payload.sourceName;
    try{saveState()}catch(_e){}
    window.phase5UpdateAddressButtons?.();
    return true;
  }

  const previousSaveState=window.saveState;
  if(typeof previousSaveState==='function'){
    window.saveState=function(){
      const result=previousSaveState.apply(this,arguments);
      cacheAddressbook();
      return result;
    };
  }

  const previousImportAddress=window.importAddress;
  if(typeof previousImportAddress==='function'){
    window.importAddress=async function(){
      const result=await previousImportAddress.apply(this,arguments);
      cacheAddressbook();
      window.phase5UpdateAddressButtons?.();
      return result;
    };
  }

  const previousDeleteAll=window.deleteAllContents;
  if(typeof previousDeleteAll==='function'){
    window.deleteAllContents=function(){
      const result=previousDeleteAll.apply(this,arguments);
      const wasActuallyCleared=!state?.ui?.caseLoaded && !(state?.caseData?.contacts||[]).length;
      if(wasActuallyCleared){try{localStorage.removeItem(ADDRESS_CACHE_KEY)}catch(_e){}}
      window.phase5UpdateAddressButtons?.();
      return result;
    };
  }

  function init(){
    const restored=restoreAddressbook();
    window.phase5UpdateAddressButtons?.();
    if(restored&&document.getElementById('reviewWarnings')){
      try{renderCaseReview?.()}catch(_e){}
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0));
  else setTimeout(init,0);
})();
