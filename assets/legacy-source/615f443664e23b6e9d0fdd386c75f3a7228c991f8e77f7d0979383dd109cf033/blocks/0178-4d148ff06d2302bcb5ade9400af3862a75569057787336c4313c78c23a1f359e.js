
(()=>{
'use strict';

function appState(){
  try{
    if(typeof state!=='undefined' && state)return state;
  }catch(_e){}
  return window.state||null;
}

function activeContacts(){
  const list=appState()?.caseData?.contacts;
  return Array.isArray(list)
    ? list.filter(c=>String(c.status||'').trim().toLowerCase()==='aktiv')
    : [];
}

function contactKey(c){
  return c?.key || [
    c?.role,
    c?.institution,
    c?.firstName,
    c?.lastName,
    c?.postal,
    c?.city,
    c?.email
  ].join('|');
}

function suggestedContacts(){
  if(typeof window.phase5SmartCandidates==='function'){
    const candidates=window.phase5SmartCandidates('accounting')||[];
    const unique=[];
    const seen=new Set();

    for(const item of candidates){
      const contact=item?.contact;
      if(!contact)continue;
      const key=contactKey(contact);
      if(!key||seen.has(key))continue;
      seen.add(key);
      unique.push(contact);
      if(unique.length>=8)break;
    }

    if(unique.length)return unique;
  }

  // Fallback: das Betreuungsgericht bzw. gerichtsbezogene aktive Kontakte.
  return activeContacts()
    .filter(c=>{
      const text=[
        c?.role,
        c?.institution,
        c?.contactType,
        c?.kind,
        c?.type
      ].filter(Boolean).join(' ').toLowerCase();
      return /betreuungsgericht|amtsgericht|gericht/.test(text);
    })
    .slice(0,8);
}

function renderAccountingExport(){
  if(typeof window.accOpenExportDialog==='function'){
    window.accOpenExportDialog();
    return;
  }
  if(typeof window.__openAccountingExportV15730==='function'){
    window.__openAccountingExportV15730();
  }
}

const previousAccuSelect=window.accuSelect;

window.accuSelect=function(mode){
  if(mode!=='suggested'){
    return typeof previousAccuSelect==='function'
      ? previousAccuSelect(mode)
      : undefined;
  }

  const S=window.Sacc;
  if(!S)return;

  if(!(S.selected instanceof Set)){
    S.selected=new Set(Array.isArray(S.selected)?S.selected:[]);
  }

  const suggestions=suggestedContacts();
  suggestions.forEach(contact=>S.selected.add(contactKey(contact)));

  renderAccountingExport();

  if(!suggestions.length && typeof window.toast==='function'){
    window.toast('Für die Rechnungslegung wurden keine passenden Adressbuchvorschläge gefunden.');
  }
};

document.addEventListener('click',event=>{
  const body=document.getElementById('modalBody');
  if(!body || body.dataset.accountingUnified!=='1')return;

  const button=event.target.closest('.accu-contact-actions button');
  if(!button || !body.contains(button))return;
  if(!button.textContent.includes('Vorschläge'))return;

  event.preventDefault();
  event.stopImmediatePropagation();
  window.accuSelect('suggested');
},true);

document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.70');
})();
