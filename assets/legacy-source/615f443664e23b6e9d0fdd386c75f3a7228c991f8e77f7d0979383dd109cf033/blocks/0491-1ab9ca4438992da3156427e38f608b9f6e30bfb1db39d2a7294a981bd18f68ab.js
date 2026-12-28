
(()=>{
 'use strict';
 const U=()=>window.__mobileUI,N=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const active=()=>document.documentElement.classList.contains('mobile-online-active');
 const caseKey=()=>String(window.__activeServerCaseId||window.__mobileCompletion?.caseKey()||'local');
 const key=()=>caseKey()+':'+currentReport+':'+(window.__mobileCaseWizard?.documentInfo()?.id||'');
 let view=null,anchor=null,origin=null,sections=[],observer=null,frame=0,preview=null;
 const positions=new Map();
 function remember(){if(!view)return;positions.set(view.key,{scroll:view.content.scrollTop,closed:sections.filter(s=>s.el.classList.contains('mde-collapsed')).map(s=>s.key)});if(positions.size>40)positions.delete(positions.keys().next().value);}
 function stopPreview(){if(!preview)return;const p=preview;preview=null;p.cancelled=true;p.observer?.disconnect();p.pdf?.destroy();if(p.url)URL.revokeObjectURL(p.url);p.root?.remove();}
 function unwrap(){stopPreview();observer?.disconnect();observer=null;if(!view)return;if(view.key===key())remember();const rc=document.getElementById('reportContainer');if(rc)restoreMarkup(rc);if(anchor?.isConnected&&rc&&view.root.contains(rc)){anchor.replaceWith(rc);}else anchor?.remove();view.root.remove();view=null;anchor=null;sections=[];document.documentElement.classList.remove('mobile-document-open');}
 function restoreMarkup(rc){
  rc.querySelectorAll('[data-mobile-doc-section]').forEach(el=>{const h=el.querySelector(':scope > h2'),original=h?.querySelector('.mde-heading-original');if(original)h.replaceChildren(...original.childNodes);el.classList.remove('mde-section','mde-collapsed');delete el.dataset.mobileDocSection;});
  rc.querySelectorAll('.mde-context').forEach(el=>el.replaceWith(...el.querySelector('.mde-head-content').childNodes));
  rc.querySelectorAll('.mde-ki-notes').forEach(el=>el.replaceWith(el.querySelector('.prompt-note')));
  rc.querySelectorAll('.mde-cell-label').forEach(el=>el.remove());rc.querySelectorAll('.mde-table').forEach(el=>el.classList.remove('mde-table'));
 }
 function leave(){if(view?.root.closest('.mcw-document-host')){unwrap();window.__mobileCaseWizard?.inlineBack();return;}const target=origin;origin=null;const wizardReturn=document.getElementById('ciReturnBtn');const returnToWizard=!target&&wizardReturn&&getComputedStyle(wizardReturn).display!=='none';unwrap();if(returnToWizard){wizardReturn.click();return;}goStart();if(target&&target.caseId===caseKey())target.returnTo();}
 function expand(s,open=true,persist=true){s.el.classList.toggle('mde-collapsed',!open);s.button.setAttribute('aria-expanded',String(open));s.chevron.textContent=open?'−':'+';if(persist)remember();}
 function reveal(el){for(const s of sections)if(s.el===el||s.el.contains(el))expand(s);for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;requestAnimationFrame(()=>{el.scrollIntoView({block:'start',behavior:'auto'});if(el.matches('input,textarea,select,[contenteditable=true]'))el.focus({preventScroll:true});});}
 function section(el,title,body,k,defaultClosed){
  if(el.dataset.mobileDocSection)return;
  el.dataset.mobileDocSection=k;el.classList.add('mde-section');
  let h=el.querySelector(':scope > h2');if(!h){h=N('h2');el.prepend(h);}
  const original=N('span','mde-heading-original');original.append(...h.childNodes);
  if(!original.textContent)original.textContent=title;
  const b=U().button({label:title,onClick:()=>expand(s,el.classList.contains('mde-collapsed'))});b.className='mde-section-toggle no-print';
  const arrow=N('small','','+');arrow.setAttribute('aria-hidden','true');b.append(arrow);h.replaceChildren(original,b);
  if(!body.id)body.id='mde-section-'+sections.length;
  b.setAttribute('aria-controls',body.id);
  const s={el,title,body,key:k,button:b,chevron:arrow};sections.push(s);
  const saved=positions.get(view.key);expand(s,saved?saved.closed.includes(k)===false:!defaultClosed,false);
 }
 function decorate(){
  if(!view||!active())return;observer?.disconnect();
  const rc=document.getElementById('reportContainer'),paper=rc?.querySelector('#printArea');if(!paper)return;
  // The complete header, including recipient and period controls, remains in the document.
  if(!paper.querySelector(':scope > .mde-context')){
   const head=paper.querySelector(':scope > .report-head');
   if(head){const context=N('section','mde-context no-print'),body=N('div','mde-head-content');head.before(context);context.append(body);body.append(head);const period=paper.querySelector(':scope > .report-subtitle');if(period)body.append(period);section(context,'Dokumentangaben',body,'context',true);context.classList.remove('no-print');context.querySelector('h2').classList.add('no-print');}
  }
  rc.querySelectorAll('.section').forEach((el,i)=>{const body=el.querySelector(':scope > .section-body');if(body)section(el,el.querySelector(':scope > h2')?.textContent.trim()||'Abschnitt '+(i+1),body,'section:'+i,i>0);});
  rc.querySelectorAll('.prompt-note').forEach(el=>{if(el.parentElement.classList.contains('mde-ki-notes'))return;const details=N('details','mde-ki-notes no-print');details.append(N('summary','','Stichpunkte für die KI'));el.before(details);details.append(el);});
  // Reuse cells, their controls and event handlers; only add readable mobile labels.
  rc.querySelectorAll('table.data-table,table.official-table,table.housing-table').forEach(table=>{
   table.classList.add('mde-table');const heads=[...(table.tHead?.rows[table.tHead.rows.length-1]?.cells||[])].map(c=>c.textContent.trim());
   for(const body of [...table.tBodies,...(table.tFoot?[table.tFoot]:[])])for(const row of body.rows){let col=0;for(const cell of row.cells){const label=heads[col];col+=cell.colSpan||1;if(label&&!cell.querySelector(':scope > .mde-cell-label'))cell.prepend(N('span','mde-cell-label no-print',label));}}
  });
  rc.querySelectorAll('input[data-casebind]').forEach(el=>{if(!el.getAttribute('aria-label'))el.setAttribute('aria-label',({courtName:'Empfänger / Gericht',courtStreet:'Straße des Empfängers',courtPostalCity:'Postleitzahl und Ort des Empfängers'})[el.dataset.casebind.split('.').pop()]||el.placeholder||el.dataset.casebind);});
  rc.querySelectorAll('input[data-meta]').forEach(el=>{if(!el.getAttribute('aria-label'))el.setAttribute('aria-label',el.dataset.meta==='periodFrom'?'Berichtszeitraum von':el.dataset.meta==='periodTo'?'Berichtszeitraum bis':el.dataset.meta);});
  observer?.observe(rc,{childList:true,subtree:true});
 }
 function sectionMenu(){
  const rc=document.getElementById('reportContainer');U().openSheet('Abschnitte und Felder',body=>{
   body.classList.add('mde-menu');const search=N('input');search.type='search';search.placeholder='Abschnitt oder Feld suchen';search.setAttribute('aria-label','Abschnitt oder Feld suchen');body.append(search);
   const all=U().button({label:'Alle Abschnitte aufklappen',onClick:()=>{sections.forEach(s=>expand(s));U().closeSheet();}});body.append(all);const list=N('div','mde-menu');body.append(list);
   function draw(){list.replaceChildren();const q=search.value.trim().toLocaleLowerCase('de');
    for(const s of sections){if(!q||s.title.toLocaleLowerCase('de').includes(q))list.append(Object.assign(U().button({label:s.title,onClick:()=>{U().closeSheet();reveal(s.el);}}),{className:'mobile-ui-button mde-section-link'}));
     if(q)for(const f of s.body.querySelectorAll('.field')){const labelNode=(f.querySelector('.main-label')||f.querySelector('label'))?.cloneNode(true);labelNode?.querySelectorAll('.source-badge').forEach(b=>b.remove());const label=labelNode?.textContent.trim();const input=f.querySelector('input:not([type=hidden]),textarea,select,[contenteditable=true]');if(label&&input&&label.toLocaleLowerCase('de').includes(q))list.append(Object.assign(U().button({label,onClick:()=>{U().closeSheet();reveal(input);}}),{className:'mobile-ui-button mde-field-link'}));}}
    if(!q)for(const [sel,label]of [['#documentAttachmentsPanel','Anlagen'],['[data-doc-end-signature]','Unterschrift'],['.issues','Prüfhinweise']]){const el=rc.querySelector(sel);if(el)list.append(U().button({label,onClick:()=>{U().closeSheet();reveal(el);}}));}
    if(!list.children.length)list.append(N('p','','Keine passenden Abschnitte oder Felder.'));
   }search.oninput=draw;draw();
  });
 }
 function actions(){U().openSheet('Dokumentaktionen',body=>{
  body.classList.add('mde-menu');
  // Delegating to original buttons retains permissions, file pickers and every document-specific action.
  const buttons=[...document.querySelectorAll('#workspace .topbar button')];
  for(const source of buttons){if(source.hidden||source.closest('[hidden]'))continue;const copy=source.cloneNode(true);copy.querySelectorAll('br').forEach(br=>br.replaceWith(' '));const label=copy.textContent.replace(/\s+/g,' ').trim();if(!label)continue;
   body.append(U().button({label,disabled:source.disabled,onClick:()=>{U().closeSheet();source.click();}}));
  }
  body.append(U().button({label:'Archivfassungen verwalten',onClick:()=>{U().closeSheet();openArchiveView(currentReport);}}));
  body.append(U().button({label:'Dokumenteinstellungen',onClick:()=>{U().closeSheet();showDocumentInfo(currentReport);}}));
 });}
 async function showPreview(){
  if(!view)return;stopPreview();remember();const owner=view,identity=key(),reportId=currentReport;
  const content=N('div','mde-preview');content.append(N('p','','PDF-Vorschau wird erstellt …'));
  const pv=U().createView({kind:'detail',title:'Dokumentvorschau',subtitle:'Aktueller Arbeitsstand · ohne Anlagen',onBack:back,body:content,footer:[{label:'Bearbeiten',icon:'edit',onClick:back},{label:'Export',icon:'file',onClick:()=>{back();openExportDialog();}}]});pv.root.classList.add('mobile-document-editor','mde-preview-view');pv.root.style.zIndex='41';owner.root.after(pv.root);
  const task=preview={...pv,cancelled:false,pdf:null,url:null,observer:null};
  function back(){stopPreview();if(owner.root.isConnected)owner.header.querySelector('button')?.focus({preventScroll:true});}
  try{
   window.__housingReportSyncV259?.sync(reportId,{save:false});
   const cfg=phase3Config(reportId),bytes=await phase3ComponentBytes({type:'current',reportId,label:REPORTS.find(r=>r.id===reportId)?.title,formStyle:cfg.formStyle},cfg);
   if(task.cancelled)return;if(identity!==key()){if(preview===task)back();return;}
   await window.__ensureDocumentPdfJs();if(task.cancelled)return;
   task.pdf=await window.pdfjsLib.getDocument({data:new Uint8Array(bytes)}).promise;if(task.cancelled){task.pdf.destroy();return;}
   content.replaceChildren();const pages=task.pdf.numPages;const note=N('p','','PDF · '+pages+' '+(pages===1?'Seite':'Seiten'));content.append(note);
   // Render near the viewport only; large official forms must not allocate hundreds of canvases at once.
   const queue=[];let rendering=false;
   async function drain(){if(rendering)return;rendering=true;while(queue.length&&!task.cancelled){const {figure,index}=queue.shift();try{const page=await task.pdf.getPage(index),vp=page.getViewport({scale:1}),width=Math.max(240,content.clientWidth-26),scale=Math.min(2,window.devicePixelRatio||1)*width/vp.width,canvas=N('canvas'),ctx=canvas.getContext('2d'),renderVp=page.getViewport({scale});canvas.width=renderVp.width;canvas.height=renderVp.height;canvas.setAttribute('aria-label','Dokumentseite '+index);await page.render({canvasContext:ctx,viewport:renderVp}).promise;if(!task.cancelled){figure.replaceChildren(canvas,N('figcaption','','Seite '+index+' von '+pages));figure.style.minHeight='';}page.cleanup();}catch(e){if(!task.cancelled)figure.textContent='Seite konnte nicht geladen werden: '+e.message;}}rendering=false;}
   task.observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){task.observer.unobserve(e.target);queue.push({figure:e.target,index:Number(e.target.dataset.page)});}drain();},{root:pv.content,rootMargin:'300px'});
   for(let i=1;i<=pages;i++){const f=N('figure');f.dataset.page=i;f.style.minHeight=Math.round((content.clientWidth-26)*1.414)+'px';f.append(N('figcaption','','Seite '+i+' von '+pages));content.append(f);task.observer.observe(f);}
  }catch(e){if(!task.cancelled){content.replaceChildren(N('p','mde-preview-error','Die Vorschau konnte nicht erstellt werden: '+(e.message||e)),U().button({label:'Erneut versuchen',onClick:showPreview}),N('p','mde-preview-error','Ihre Eingaben bleiben erhalten. Die Ausgabeoptionen finden Sie unter Export.'));}}
 }
 function mount(){
  const rc=document.getElementById('reportContainer'),workspace=document.getElementById('workspace');
  const eligible=active()&&workspace&&!workspace.hidden&&!workspace.classList.contains('hidden')&&currentReport!=='accounting'&&(rc?.closest('#workspace')||rc?.closest('.mcw-document-host'))&&rc.querySelector('#printArea');
  if(!eligible){unwrap();return;}
  if(view?.key===key()&&view.root.isConnected){sections=sections.filter(s=>s.el.isConnected);decorate();return;}
  unwrap();const def=REPORTS.find(r=>r.id===currentReport);anchor=document.createComment('document editor original position');rc.before(anchor);
  const body=N('div');body.append(N('div','mde-status no-print','Eingaben werden laufend übernommen. Export erstellt die Dokumentausgabe.'),rc);
  view=U().createView({kind:'form',title:window.__mobileCaseWizard?.documentInfo()?.title||def?.title||'Dokument bearbeiten',subtitle:fullName()||'Aktueller Fall',onBack:leave,actions:[{label:'Abschnitte und Felder',icon:'overview',iconOnly:true,onClick:sectionMenu},{label:'Dokumentaktionen',icon:'more',iconOnly:true,onClick:actions}],body,footer:[{label:'Prüfen',icon:'check',onClick:()=>{const issues=rc.querySelector('.issues');if(issues)reveal(issues);}},{label:'Vorschau',icon:'file',onClick:showPreview},{label:'Export',icon:'arrow',primary:true,onClick:()=>openExportDialog()}]});
  view.key=key();view.root.classList.add('mobile-document-editor');anchor.after(view.root);document.documentElement.classList.add('mobile-document-open');
  observer=new MutationObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(decorate);});decorate();const saved=positions.get(view.key);if(saved)view.content.scrollTop=saved.scroll;
 }
 const exportStates=new Map();let exportFrame=0;
 function exportDialog(){
  const body=document.getElementById('modalBody');if(!body?.matches('[data-v15721-export="1"]')){document.querySelector('.mde-export-footer')?.remove();return;}
  if(!active()){body.querySelectorAll('.mde-export-section').forEach(el=>{const h=el.querySelector(':scope > h4'),original=h?.querySelector('.mde-export-title');if(original)h.replaceChildren(...original.childNodes);el.classList.remove('mde-export-section','mde-export-collapsed');});document.querySelector('.mde-export-footer')?.remove();return;}
  body.querySelectorAll(':scope > .v15721-section').forEach((el,i)=>{
   if(el.classList.contains('mde-export-section'))return;
   let h=el.querySelector(':scope > h4');if(!h&&el.dataset.role==='addressbook'){h=N('h4','','Adressbuch');el.prepend(h);}if(!h)return;
   const text=h.textContent.trim(),savedKey=key()+':export:'+(el.dataset.role||i),original=N('span','mde-export-title');original.append(...h.childNodes);
   const toggle=U().button({label:text});toggle.className='mde-export-toggle';const arrow=N('span','','+');arrow.setAttribute('aria-hidden','true');toggle.append(arrow);h.replaceChildren(original,toggle);el.classList.add('mde-export-section');
   const apply=closed=>{el.classList.toggle('mde-export-collapsed',closed);toggle.setAttribute('aria-expanded',String(!closed));arrow.textContent=closed?'+':'−';exportStates.set(savedKey,closed);};
   toggle.onclick=()=>apply(!el.classList.contains('mde-export-collapsed'));apply(exportStates.has(savedKey)?exportStates.get(savedKey):el.dataset.role!=='recipient');
  });
  const footer=body.querySelector(':scope > .v15721-footer');if(footer){
   let actions=body.parentElement.querySelector(':scope > .mde-export-footer');if(!actions){actions=N('div','mde-export-footer no-print');body.after(actions);}
   const back=U().button({label:'Zurück',onClick:()=>window.closeModal()});back.dataset.mdeExportBack='true';
   const proxies=[...footer.querySelectorAll('button')].map(source=>U().button({label:source.textContent.trim(),disabled:source.disabled,primary:source.classList.contains('btn')&&!source.classList.contains('light'),onClick:()=>source.click()}));
   actions.replaceChildren(back,...proxies);
  }
 }
 const modalBody=document.getElementById('modalBody');if(modalBody)new MutationObserver(()=>{cancelAnimationFrame(exportFrame);exportFrame=requestAnimationFrame(exportDialog);}).observe(modalBody,{childList:true,subtree:true,attributes:true,attributeFilter:['data-v15721-export','disabled']});
 window.addEventListener('resize',exportDialog);

 function openFromLibrary(id,returnTo){
  if(!active()||!REPORTS.some(r=>r.id===id))return false;
  if(!caseHasData()){toast('Bitte zuerst Stammdaten laden.');return false;}
  U().closeSheet();window.closeModal();origin={caseId:caseKey(),returnTo,library:true};
  const workspace=document.getElementById('workspace');
  if(workspace.hidden||workspace.classList.contains('hidden'))window.openReportFromStart(id);else window.openReport(id);
  mount();return true;
 }
 const previousRender=window.renderReport||renderReport;
 const render=function(){remember();stopPreview();const focused=document.activeElement,focusId=focused?.closest('#reportContainer')?focused.id:null;const selection=focusId&&typeof focused.selectionStart==='number'?[focused.selectionStart,focused.selectionEnd]:null;const identity=key();const result=previousRender.apply(this,arguments);mount();if(view&&identity===view.key){const saved=positions.get(identity);if(saved)view.content.scrollTop=saved.scroll;const next=focusId&&document.getElementById(focusId);if(next){next.focus({preventScroll:true});if(selection&&next.setSelectionRange)next.setSelectionRange(...selection);}}return result;};window.renderReport=render;try{renderReport=render;}catch(_e){}
 const previousFocus=window.focusField||focusField;
 const focus=function(id){if(view){const el=document.getElementById('field_'+id)||document.querySelector('[data-wrap="'+CSS.escape(id)+'"]');if(el)reveal(el);}return previousFocus.apply(this,arguments);};window.focusField=focus;try{focusField=focus;}catch(_e){}
 // Inline document cycles retain their real parent for their own restore operation.
 const inline=window.__docInline;if(inline){const adopt=inline.adoptInto;inline.adoptInto=function(host,node,kind,onClosed){if(kind==='editor'&&node?.id==='reportContainer'&&view){unwrap();origin=null;}return adopt.call(this,host,node,kind,onClosed);};}
 const oldApproval=window.__apToDoc;
 if(oldApproval)window.__apToDoc=function(){if(active())origin={caseId:caseKey(),returnTo:()=>window.openApprovalsModal()};return oldApproval.apply(this,arguments);};
 // Explicit document changes reset the source unless an entry point has supplied it.
 window.addEventListener('mobileBeforeNavigate',()=>{remember();stopPreview();origin=null;});
 const sync=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(mount);};
 window.addEventListener('resize',sync);new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
 const workspace=document.getElementById('workspace');if(workspace)new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['class','hidden']});
 window.__mobileDocumentEditor={mount,releaseInline:()=>{if(view?.root.closest('.mcw-document-host'))unwrap();},sections:sectionMenu,actions,preview:showPreview,back:leave,open:openFromLibrary,hasLibraryOrigin:()=>!!origin?.library&&origin.caseId===caseKey()};
 sync();
})();
