
(()=>{
 'use strict';
 const mobile=()=>!!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active');
 const n=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const button=(text,fn,icon)=>window.__mobileUI.button({label:text,onClick:fn,icon});
 const contexts=new Map();
 let documentOwner=null;
 function captureDocument(){
  if(!documentOwner)return;
  const {doc,reportId}=documentOwner;
  if(currentReport!==reportId)return;
  doc.editorState={reportId,report:clone(state.reports[reportId]),attachments:clone(state.ui?.documentAttachments?.[reportId]||[])};
  doc.filled=true;
 }
 function steps(c){
  window.__mobileUI.openSheet('Schritte · '+c.title,body=>{
   body.classList.add('mcw-sheet');
   c.ov.querySelectorAll('.ci-nav .n-step').forEach((source,i)=>{
    const b=button((i+1)+' · '+c.steps[i],()=>{window.__mobileUI.closeSheet();c.capture();captureDocument();source.click();});
    b.disabled=source.disabled;b.setAttribute('aria-current',i===c.step?'step':'false');body.append(b);
   });
  });
 }
 function actions(c){
  window.__mobileUI.openSheet(c.title+' · Aktionen',body=>{
   body.classList.add('mcw-sheet');
   body.append(button('Zwischenstand speichern',async()=>{c.capture();captureDocument();if(await c.save()===false)return;window.__mobileUI.closeSheet();},'save'));
   body.append(button('Speichern und schließen',async()=>{c.capture();captureDocument();if(await c.save()===false)return;window.__mobileUI.closeSheet();c.close();},'back'));
   body.append(n('p','','Der Lauf kann später über „Gespeicherte Läufe“ fortgesetzt werden. Quelldateien müssen gegebenenfalls erneut ausgewählt werden.'));
  });
 }
 function tableLayout(root){
  root.querySelectorAll('table').forEach(table=>{
   if(table.closest('.ci-doc-exp-host'))return;
   const headers=[...table.querySelectorAll('thead th')].map(e=>e.textContent.trim());
   if(!headers.length)return;
   table.classList.add('mcw-table');
   table.querySelectorAll('tbody>tr').forEach(tr=>[...tr.children].forEach((td,i)=>{
    if(td.querySelector(':scope>.mcw-cell-label')||!headers[i])return;
    td.prepend(n('span','mcw-cell-label',headers[i]));
   }));
  });
 }
 function footer(c){
  const all=[...c.ov.querySelectorAll('.ci-panel .ci-foot')].filter(e=>!e.closest('.ci-doc-card'));
  const source=all[all.length-1];if(!source)return;
  const marker=document.createComment('wizard footer');source.before(marker);c.footerMarker=marker;c.footer=source;
  source.classList.add('mcw-footer');c.ov.append(source);source.querySelectorAll('button').forEach(b=>{if(b.textContent.includes('Ordnerstruktur als ZIP')){b.title=b.textContent;b.textContent='Ordner-ZIP';}});
 }
 function documentList(c){
  const cards=[...c.ov.querySelectorAll('.ci-doc-card')];const addCard=c.ov.querySelector('#'+c.kind+'NewDocTitle')?.closest('.ci-card');if(!cards.length&&!addCard)return;
  const panel=c.ov.querySelector('.ci-panel');
  const list=n('section','mcw-documents');list.setAttribute('aria-label','Dokumente im Arbeitsschritt');
  const toolbar=n('div','mcw-documents-tools');
  const search=n('input');search.type='search';search.placeholder='Dokument suchen';search.setAttribute('aria-label','Dokument suchen');
  const filter=n('select');filter.setAttribute('aria-label','Dokumentstatus');
  [['all','Alle Dokumente'],['open','Noch offen'],['draft','In Bearbeitung'],...(c.kind==='co'&&c.step===2?[['created','Erstellt']]:[]),['sent','Versand bestätigt']].forEach(([value,label])=>{const o=n('option','',label);o.value=value;filter.append(o);});
  toolbar.append(search,filter);list.append(toolbar);
  const count=n('p','mcw-count');list.append(count);const rows=n('div','mcw-doc-rows');list.append(rows);
  (cards[0]||addCard).before(list);
  const intro=panel.querySelector(':scope>.ci-card .desc');if(intro&&!(c.kind==='co'&&c.step===2))intro.textContent='Dokument auswählen, Inhalt bearbeiten und anschließend exportieren oder versenden. Die Dokumentliste bleibt beim Zurückgehen erhalten.';
  const introCard=intro?.closest('.ci-card');
  if(introCard){introCard.classList.add('mcw-doc-intro');const hints=n('details','mcw-document-hints'),summary=n('summary','','Hinweise und Checkliste');const checks=[...introCard.querySelectorAll('.co-check input')];if(checks.length)summary.textContent+=' · '+checks.filter(e=>e.checked).length+'/'+checks.length;hints.append(summary,intro);introCard.querySelectorAll('.co-check').forEach(e=>hints.append(e));introCard.querySelector('h2')?.after(hints);hints.open=!!c.hintsOpen;hints.ontoggle=()=>c.hintsOpen=hints.open;}
  if(addCard){const add=button('Dokument ergänzen',()=>{const marker=document.createComment('Dokument ergänzen');addCard.before(marker);window.__mobileUI.openSheet('Dokument ergänzen',body=>{body.classList.add('mcw');body.append(addCard);addCard.hidden=false;addCard.onclick=e=>{if(e.target.closest('button')?.getAttribute('onclick')?.includes('DocAdd')&&addCard.querySelector('input')?.value.trim())window.__mobileUI.closeSheet();};},{cleanup:()=>{addCard.onclick=null;addCard.hidden=true;if(marker.isConnected)marker.replaceWith(addCard);else addCard.remove();}});},'add');toolbar.prepend(add);addCard.hidden=true;}
  cards.forEach(card=>{
   const id=card.id.slice(6),doc=c.docs.find(d=>d.id===id);if(!doc)return;
   const status=doc.done?.send?'Versand bestätigt':doc.done?.created?'Erstellt':doc.done?.export?'Export geöffnet':doc.done?.editor?'In Bearbeitung':'Offen';
   const row=button('',()=>selectDocument(c,id),'file');row.setAttribute('aria-label','Dokument öffnen: '+doc.title);row.className='mcw-doc-row';row.dataset.wizardDocument=id;
   const text=n('span');text.append(n('strong','',doc.title),n('small','',doc.recipient||doc.docType||'Dokument'));row.append(text,n('span','mcw-doc-status',status));rows.append(row);
   card.classList.add('mcw-document-card');card.hidden=true;
   card.querySelector('.ci-doc-exp-host')?.classList.add('mcw-document-host');
  });
  function filterRows(){let shown=0;rows.querySelectorAll('[data-wizard-document]').forEach(row=>{const d=c.docs.find(d=>d.id===row.dataset.wizardDocument),matches=filter.value==='all'||(filter.value==='open'&&!d.done?.editor&&!d.done?.export&&!d.done?.send&&!d.done?.created)||(filter.value==='draft'&&d.done?.editor&&!d.done?.send)||(filter.value==='created'&&d.done?.created)||(filter.value==='sent'&&d.done?.send);row.hidden=!(matches&&row.textContent.toLocaleLowerCase('de').includes(search.value.trim().toLocaleLowerCase('de')));if(!row.hidden)shown++;});count.textContent=shown+' von '+cards.length+' Dokumenten';c.search=search.value;c.filter=filter.value;}
  search.value=c.search||'';filter.value=c.filter||'all';search.oninput=filterRows;filter.onchange=filterRows;filterRows();
  c.list=list;
  // On a rerender the original state decides which editor/export belongs to this document.
  if(c.open?.id)c.selected=c.open.id;
  if(c.selected&&cards.some(e=>e.id===c.kind+'Doc-'+c.selected))selectDocument(c,c.selected,false);
 }
 function selectDocument(c,id,scroll=true){
  c.selected=id;c.ov.classList.add('mcw-document-selected');
  const card=c.ov.querySelector('#'+CSS.escape(c.kind+'Doc-'+id));if(!card)return;
  c.ov.querySelectorAll('.mcw-document-card').forEach(e=>e.hidden=e!==card);
  c.ov.querySelectorAll('.ci-panel > *').forEach(e=>e.classList.toggle('mcw-document-sibling',e!==card));
  let bar=card.querySelector(':scope>.mcw-document-navigation');
  if(!bar){bar=n('div','mcw-document-navigation');bar.append(button('Alle Dokumente',()=>backToList(c),'back'));const i=c.docs.findIndex(d=>d.id===id),select=n('select');select.setAttribute('aria-label','Dokument wechseln');
   const present=c.docs.filter(d=>c.ov.querySelector('#'+CSS.escape(c.kind+'Doc-'+d.id)));
   present.forEach((d,j)=>{const o=n('option','',(j+1)+' · '+d.title);o.value=d.id;select.append(o);});select.value=id;
   select.onchange=()=>{const next=select.value;c.capture();captureDocument();c.selected=next;c.collapse();};bar.append(select);card.prepend(bar);
  }
  if(scroll)c.ov.querySelector('.ci-body').scrollTop=0;
 }
 function backToList(c){c.capture();captureDocument();c.selected=null;c.collapse();}
 function cleanup(c){
  if(!c)return;c.observer?.disconnect();c.ov.classList.remove('mcw','mcw-document-selected');
  c.ov.querySelectorAll('.mcw-head,.mcw-progress,.mcw-documents,.mcw-document-navigation').forEach(e=>e.remove());
  c.ov.querySelectorAll('.mcw-document-card').forEach(e=>{e.hidden=false;e.classList.remove('mcw-document-card');});
  c.ov.querySelectorAll('.mcw-document-sibling').forEach(e=>e.classList.remove('mcw-document-sibling'));
  c.ov.querySelectorAll('.mcw-cell-label').forEach(e=>e.remove());c.ov.querySelectorAll('.mcw-table').forEach(e=>e.classList.remove('mcw-table'));
  if(c.footerMarker?.isConnected)c.footerMarker.replaceWith(c.footer);c.footer?.classList.remove('mcw-footer');
 }
 function prepare(ov,config){
  const old=contexts.get(config.kind);old?.observer?.disconnect();
  const same=old&&old.draft===config.draft&&old.step===config.step;
  const c={...config,ov,title:config.kind==='ci'?'Fallbeginn':'Fallabschluss',selected:same?old.selected:null,search:same?old.search:'',filter:same?old.filter:'all',hintsOpen:same?old.hintsOpen:false};contexts.set(c.kind,c);
  window.__desktopCaseWizard?.cleanup(ov);
  if(!mobile()){ov.classList.remove('mcw','mcw-document-selected');ov.oninput=ov.onchange=null;window.__desktopCaseWizard?.prepare(ov,config);return;}
  ov.classList.remove('mcw-document-selected');ov.classList.add('mcw');
  const head=n('header','mcw-head');const title=n('div');title.append(n('strong','',c.title),n('small','',c.subtitle));
  const back=button('Zurück',()=>{c.capture();captureDocument();if(c.selected){backToList(c);return;}if(c.step>0)c.go(c.step-1);else actions(c);},'back');back.classList.add('mcw-icon');
  const more=button('Assistent-Aktionen',()=>actions(c),'more');more.classList.add('mcw-icon');head.append(back,title,more);
  const progress=button('Schritt '+(c.step+1)+' von '+c.steps.length+' · '+c.steps[c.step],()=>steps(c),'overview');progress.classList.add('mcw-progress');progress.setAttribute('aria-label','Schritte anzeigen');
  ov.prepend(head,progress);footer(c);documentList(c);tableLayout(ov);
  c.observer=new MutationObserver(()=>tableLayout(ov));c.observer.observe(ov.querySelector('.ci-panel'),{childList:true,subtree:true});
  ov.oninput=ov.onchange=e=>{if(e.target.closest('.mcw-documents'))return;c.capture();captureDocument();c.queueSave?.();};
  // File and folder inputs retain their original multi-file handlers.
  ov.querySelectorAll('input[type=file]').forEach(e=>e.dataset.mobileSourceDirect='true');
  window.dispatchEvent(new Event('mobileWizardViewChanged'));
 }
 const inline=window.__docInline;
 if(inline){const restore=inline.restore;inline.restore=function(){captureDocument();window.__mobileDocumentEditor?.releaseInline?.();documentOwner=null;return restore.apply(this,arguments);};}
 const expand=window.__docInlineExpand;
 window.__docInlineExpand=function(doc,host,phase,onClosed){
  if(!doc||!host)return expand.apply(this,arguments);
  if(doc.editorState){const x=doc.editorState;state.reports[x.reportId]=clone(x.report);state.ui.documentAttachments=state.ui.documentAttachments||{};state.ui.documentAttachments[x.reportId]=clone(x.attachments||[]);}
  const ok=expand.apply(this,arguments);
  if(ok){documentOwner={doc,reportId:currentReport};if(mobile()&&host.closest('.mcw')){host.classList.add('mcw-document-host');window.__mobileDocumentEditor?.mount();}}
  return ok;
 };
 // A deliberate replacement must supersede the per-document saved editor state.
 for(const kind of ['ci','co']){const name='__'+kind+'DocVorschlag',original=window[name];window[name]=function(id){const c=contexts.get(kind),doc=c?.docs.find(d=>d.id===id);captureDocument();documentOwner=null;const result=original.apply(this,arguments);if(doc)delete doc.editorState;return result;};}
 let leaving=false;
 window.addEventListener('mobileBeforeNavigate',event=>{
  const c=[...contexts.values()].find(c=>c.ov.classList.contains('ci-open')&&c.ov.classList.contains('mcw'));
  if(!c||event.defaultPrevented)return;
  event.preventDefault();if(leaving)return;leaving=true;
  (async()=>{try{c.capture();captureDocument();if(await c.save()===false)return;window.__mobileUI.closeSheet();c.close();event.detail.proceed();}catch(error){window.toast?.('Der Assistent bleibt geöffnet: '+error.message);}finally{leaving=false;}})();
 });
 window.__mobileCaseWizard={prepare,captureDocument,documentInfo:()=>documentOwner?.doc,inlineBack:()=>{const c=[...contexts.values()].find(c=>c.ov.classList.contains('ci-open')&&c.open);if(c){captureDocument();c.collapse();return true;}return false;}};
 let lastMode=mobile();const resize=()=>{const now=mobile();if(now===lastMode)return;lastMode=now;contexts.forEach(c=>{if(!c.ov.classList.contains('ci-open'))return;if(now!==c.ov.classList.contains('mcw')){c.capture();cleanup(c);c.redraw();}});};
 window.addEventListener('resize',resize);new MutationObserver(resize).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
})();

