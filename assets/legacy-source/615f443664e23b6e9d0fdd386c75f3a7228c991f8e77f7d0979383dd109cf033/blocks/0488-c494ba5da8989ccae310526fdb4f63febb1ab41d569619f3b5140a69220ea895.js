
(()=>{
 'use strict';
 const views=new Map(),statuses=new Map();
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const button=(text,fn)=>{const b=el('button','ci-btn ghost',text);b.type='button';b.onclick=fn;return b;};
 const capture=c=>{c.capture();window.__mobileCaseWizard?.captureDocument();};
 function saveStatus(kind,id,status){statuses.set(kind+':'+id,status);const c=views.get(kind);if(c&&(c.getDraft?c.getDraft():c.draft)===id&&c.status?.isConnected){c.draft=id;c.status.dataset.status=status;c.status.textContent=status==='error'?'Speichern fehlgeschlagen – bitte erneut speichern':status==='saving'?'Wird gespeichert …':'Zwischenstand gespeichert';}}
 function cleanup(ov){const c=views.get(ov.id==='ciOverlay'?'ci':'co');c?.observer?.disconnect();if(c?.footerMarker?.isConnected)c.footerMarker.replaceWith(c.footer);ov.classList.remove('dcw','dcw-doc-mode');}
 function linkFields(root){root.querySelectorAll('.ci-fld').forEach((field,i)=>{const label=field.querySelector(':scope>label'),input=field.querySelector('input:not([type=hidden]),select,textarea');if(label&&input&&!label.control){if(!input.id)input.id=root.id+'-field-'+i;label.htmlFor=input.id;}});}
 function documents(c){
  const panel=c.ov.querySelector('.ci-panel'),cards=[...panel.querySelectorAll('.ci-doc-card')],add=panel.querySelector('#'+c.kind+'NewDocTitle')?.closest('.ci-card');
  if(!cards.length&&!add)return;c.ov.classList.add('dcw-doc-mode');
  const infos=cards.map(card=>({card,doc:c.docs.find(d=>card.id===c.kind+'Doc-'+d.id)})).filter(x=>x.doc);
  const contents=[...panel.children].filter(e=>e!==c.footer&&!cards.includes(e)&&e!==add);
  const support=el('details','dcw-support');const reports=infos.filter(x=>x.doc.grp==='report');support.append(el('summary','',reports.length?'Hinweise und Checkliste · '+reports.filter(x=>x.doc.done?.created).length+' von '+reports.length+' Dokumenten erstellt':'Hinweise und zusätzliche Aktionen')); 
  contents.forEach(e=>support.append(e));panel.prepend(support);
  const work=el('section','dcw-doc-workspace'),list=el('aside','dcw-doc-list'),detail=el('div','dcw-doc-detail');work.append(list,detail);panel.append(work);
  list.setAttribute('aria-label','Dokumentauswahl');
  const top=el('div','dcw-doc-list-head');top.append(el('h2','','Dokumente'));
  const search=el('input');search.type='search';search.placeholder='Titel oder Empfänger suchen';search.setAttribute('aria-label','Dokument suchen');search.value=c.search||'';
  const filter=el('select');filter.setAttribute('aria-label','Dokumentstatus');
  for(const [value,text] of [['all','Alle Dokumente'],['open','Noch offen'],['draft','In Bearbeitung'],...(reports.length?[['created','Erstellt']]:[]),['done','Export und Versand bestätigt']]){const o=el('option','',text);o.value=value;filter.append(o);}filter.value=c.filter||'all';
  const count=el('p','dcw-doc-count'),rows=el('div','dcw-doc-rows');top.append(search,filter,count);
  if(add)top.append(button('+ Dokument ergänzen',()=>select('new')));
  list.append(top,rows);cards.forEach(card=>detail.append(card));if(add){detail.append(add);add.classList.add('dcw-add-document');}
  const empty=el('div','ci-card dcw-empty','Keine passenden Dokumente. Ändern Sie die Suche oder ergänzen Sie ein Dokument.');detail.append(empty);
  let selected=c.open?.id||c.selected||infos[0]?.doc.id||(add?'new':null);
  const done=d=>!!(d.done?.export&&d.done?.send),stage=d=>done(d)?'done':d.done?.created?'created':d.done?.editor?'draft':'open';
  function select(id){
   capture(c);c.selected=id;selected=id;
   if(c.open){c.collapse();return;}renderSelection();
  }
  function renderSelection(){infos.forEach(({card,doc})=>card.hidden=selected!==doc.id);if(add)add.hidden=selected!=='new';empty.hidden=!!selected;rows.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',b.dataset.documentId===selected?'true':'false'));}
  function draw(){
   const query=search.value.trim().toLocaleLowerCase('de'),f=filter.value; c.search=search.value;c.filter=f;rows.replaceChildren();
   const shown=infos.filter(({doc:d})=>(f==='all'||stage(d)===f)&&[d.title,d.recipient,d.docType].join(' ').toLocaleLowerCase('de').includes(query));
   count.textContent=shown.length+' von '+infos.length+' Dokumenten · '+infos.filter(x=>done(x.doc)).length+' erledigt';
   shown.forEach(({doc:d})=>{const b=button('',()=>select(d.id));b.className='dcw-doc-row';b.dataset.documentId=d.id;b.setAttribute('aria-label','Dokument öffnen: '+d.title);b.append(el('strong','',d.title),el('span','',d.recipient||d.docType||'Ohne Empfänger'),el('small','dcw-doc-state',done(d)?'Export / Versand bestätigt':d.done?.created?'Erstellt':d.done?.editor?'In Bearbeitung':'Offen'));rows.append(b);});
   if(!shown.some(x=>x.doc.id===selected)&&selected!=='new'&&!c.open)selected=shown[0]?.doc.id||null;
   c.selected=selected;renderSelection();
  }
  search.oninput=filter.onchange=e=>{e.stopPropagation();draw();};draw();
  // Keep explicit confirmation separate from opening the editor or export dialog.
  cards.forEach(card=>{card.querySelectorAll('.ci-doc-phase input').forEach(input=>input.setAttribute('title',input.getAttribute('aria-label')||'Erledigung bestätigen'));const remove=card.querySelector('[title="aus dem Plan entfernen"]');if(remove)remove.setAttribute('aria-label','Dokument aus Plan entfernen: '+card.querySelector('h2').textContent);});
 }
 function prepare(ov,config){
  const old=views.get(config.kind);old?.observer?.disconnect();const same=old&&old.draft===config.draft&&old.step===config.step;
  const c={...config,ov,selected:same?old.selected:null,search:same?old.search:'',filter:same?old.filter:'all'};views.set(c.kind,c);ov.classList.add('dcw');ov.classList.remove('dcw-doc-mode');
  const head=ov.querySelector('.ci-head'),title=head.querySelector('h1'),sub=head.querySelector('.ci-sub'),identity=el('div','dcw-identity');
  title.textContent=config.kind==='ci'?'Fallbeginn':'Fallabschluss';identity.append(title,sub);head.prepend(identity);
  const actions=el('div','dcw-head-actions');head.querySelectorAll('button').forEach(b=>actions.append(b));head.append(actions);
  c.status=el('span','dcw-save-status');c.status.setAttribute('role','status');c.status.textContent='Zwischenstand wird automatisch gesichert';actions.prepend(c.status);if(c.draft)saveStatus(c.kind,c.draft,statuses.get(c.kind+':'+c.draft)||'saving');else c.status.textContent='Noch keine Eingaben';
  const busyButton=b=>{const fn=b.onclick;if(!fn)return;b.onclick=async function(e){if(b.disabled)return;b.disabled=true;try{return await fn.call(this,e);}finally{b.disabled=false;}};};
  actions.querySelectorAll('button').forEach(busyButton);
  const progress=ov.querySelector('.ci-steps');progress.replaceChildren(el('strong','','Schritt '+(c.step+1)+' von '+c.steps.length),el('span','',c.steps[c.step]));
  const bar=el('progress');bar.max=c.steps.length;bar.value=c.step+1;bar.setAttribute('aria-label','Aktueller Schritt');progress.append(bar);
  const nav=ov.querySelector('.ci-nav');nav.setAttribute('aria-label','Schritte im '+title.textContent);
  nav.querySelectorAll('.n-step').forEach((b,i)=>{b.setAttribute('aria-current',i===c.step?'step':'false');if(b.disabled)b.title='Nach den vorherigen Schritten verfügbar';});
  nav.querySelectorAll('.n-sub').forEach(e=>e.hidden=true);
  const foot=[...ov.querySelectorAll('.ci-panel .ci-foot')].filter(e=>!e.closest('.ci-doc-card')).at(-1);
  if(foot){c.footer=foot;c.footerMarker=document.createComment('desktop wizard footer');foot.before(c.footerMarker);foot.classList.add('dcw-footer');ov.append(foot);foot.querySelectorAll('button').forEach(busyButton);}
  documents(c);linkFields(ov);
  // Input capture also applies to desktop fields that only committed on "Weiter" previously.
  ov.oninput=ov.onchange=e=>{if(e.target.closest('.dcw-doc-list'))return;capture(c);c.queueSave();};
  c.observer=new MutationObserver(()=>linkFields(ov));c.observer.observe(ov.querySelector('.ci-panel'),{childList:true,subtree:true});
 }
 window.__desktopCaseWizard={prepare,cleanup,saveStatus};
})();

