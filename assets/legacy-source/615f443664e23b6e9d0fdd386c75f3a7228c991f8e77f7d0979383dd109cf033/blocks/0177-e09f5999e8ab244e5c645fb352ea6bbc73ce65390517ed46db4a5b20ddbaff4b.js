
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

function visibleKeys(){
  const body=document.getElementById('modalBody');
  if(!body || body.dataset.accountingUnified!=='1')return [];

  return [...body.querySelectorAll('#accuContacts .accu-contact:not([hidden]) input[type="checkbox"]')]
    .map(input=>{
      const code=input.getAttribute('onchange')||'';
      const match=code.match(/accuToggle\((['"])(.*?)\1\s*,/);
      return match?match[2]:'';
    })
    .filter(Boolean);
}

function rerender(){
  if(typeof window.accOpenExportDialog==='function'){
    window.accOpenExportDialog();
  }else if(typeof window.__openAccountingExportV15730==='function'){
    window.__openAccountingExportV15730();
  }
}

window.accuSelect=function(mode){
  const S=window.Sacc;
  if(!S)return;

  if(!(S.selected instanceof Set)){
    S.selected=new Set(Array.isArray(S.selected)?S.selected:[]);
  }

  if(mode==='none'){
    S.selected.clear();
  }else if(mode==='all'){
    activeContacts().forEach(c=>S.selected.add(contactKey(c)));
  }else if(mode==='visible'){
    visibleKeys().forEach(key=>S.selected.add(key));
  }else if(mode==='suggested'){
    activeContacts()
      .filter(c=>Boolean(c.favorite))
      .forEach(c=>S.selected.add(contactKey(c)));
  }

  rerender();
};

document.addEventListener('click',event=>{
  const body=document.getElementById('modalBody');
  if(!body || body.dataset.accountingUnified!=='1')return;

  const button=event.target.closest('.accu-contact-actions button');
  if(!button || !body.contains(button))return;

  const text=button.textContent.trim();
  let mode='';
  if(text.includes('Vorschläge'))mode='suggested';
  else if(text.includes('Treffer'))mode='visible';
  else if(text.includes('Alle aktiven'))mode='all';
  else if(text.includes('Auswahl leeren'))mode='none';
  if(!mode)return;

  event.preventDefault();
  event.stopImmediatePropagation();
  window.accuSelect(mode);
},true);

document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.70');
})();
