
(()=>{
 'use strict';
 const U=()=>window.__mobileUI,N=(tag,cls,text)=>U().node(tag,cls,text);
 let library=null,query='',category='all',searchOpen=false,scroll=0;
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de');
 function groupPath(id){const path=[],seen=new Set();let group=REPORT_GROUPS.find(g=>g.id===id);while(group&&!seen.has(group.id)){path.unshift(group.title);seen.add(group.id);group=REPORT_GROUPS.find(g=>g.id===group.parent);}return path.join(' · ')||'Weitere Dokumente';}
 function belongs(id){if(category==='all')return true;const seen=new Set();while(id&&!seen.has(id)){if(id===category)return true;seen.add(id);id=REPORT_GROUPS.find(g=>g.id===id)?.parent;}return false;}
 function savePosition(){if(library?.root.isConnected)scroll=library.content.scrollTop;}
 function show(){
  if(!document.documentElement.classList.contains('mobile-online-active'))return false;
  U().closeSheet();window.closeModal();
  if(category!=='all'&&!REPORT_GROUPS.some(g=>g.id===category))category='all';
  const body=N('div'),tools=N('div','mdl-tools'),search=N('input','mdl-search'),count=N('p','mdl-count'),list=N('div','mdl-list');
  search.type='search';search.placeholder='Dokument oder Kategorie suchen';search.setAttribute('aria-label','Dokumente durchsuchen');search.value=query;search.hidden=!searchOpen&&!query;
  count.setAttribute('role','status');tools.append(search,count);body.append(tools,list);
  library=U().createView({title:'Dokumente',subtitle:fullName()||'Kein Fall geladen',onBack:()=>{savePosition();window.closeModal();goStart();},actions:[{label:'Dokumente suchen',icon:'search',iconOnly:true,onClick:()=>{searchOpen=!searchOpen;search.hidden=!searchOpen&&!query;if(!search.hidden)search.focus();}},{label:'Dokumente filtern',icon:'filter',iconOnly:true,onClick:filter}],body});
  U().mount('report-library',library,'mobile-document-library');
  function draw(){
   list.replaceChildren();const q=norm(query).trim();const reports=REPORTS.filter(r=>belongs(r.group)&&norm(r.title+' '+groupPath(r.group)).includes(q));
   count.textContent=reports.length+' von '+REPORTS.length+' Dokumenten'+(category==='all'?'':' · '+groupPath(category));
   const groups=[...new Set(reports.map(r=>r.group))];
   for(const group of groups){const section=N('section');section.append(N('h3','mdl-group',groupPath(group)));
    for(const report of reports.filter(r=>r.group===group)){
     const row=N('button','mdl-row'),copy=N('span');row.type='button';row.dataset.mobileReport=report.id;row.setAttribute('aria-label',report.title);
     copy.append(N('strong','',report.title));const required=allSchemaFields(report.id).some(f=>f.required);
     if(required)copy.append(N('small','',reportCompletion(report.id)+' % der Pflichtfelder ausgefüllt'));
     row.append(copy,N('span','mdl-arrow','›'));row.lastElementChild.setAttribute('aria-hidden','true');
     row.onclick=()=>{savePosition();window.__mobileDocumentEditor.open(report.id,show);};section.append(row);
    }list.append(section);
   }
   if(!reports.length)list.append(N('p','mdl-empty','Keine passenden Dokumente. Bitte Suche oder Kategorie ändern.'));
  }
  search.oninput=()=>{query=search.value;scroll=0;draw();};draw();library.content.scrollTop=scroll;
  return true;
 }
 function filter(){
  savePosition();let draft=category;const body=N('div','mobile-module-filter');const options=[['all','Alle Kategorien'],...REPORT_GROUPS.map(g=>[g.id,groupPath(g.id)])];
  const select=U().field(body,'Kategorie',options,draft,v=>draft=v);
  U().openFilter({title:'Dokumente filtern',content:body,onReset:()=>{draft='all';select.value=draft;},onApply:()=>{category=draft;scroll=0;show();}});
 }
 window.openMobileDocumentLibrary=show;
 // A phone-only list must not leave a modal over the restored desktop editor.
 function leavePhoneMode(){if(!document.documentElement.classList.contains('mobile-online-active')&&library?.root.isConnected&&document.getElementById('modalBody')?.contains(library.root)){savePosition();const root=library.root;library=null;root.remove();window.closeModal();}}
 window.addEventListener('resize',()=>requestAnimationFrame(leavePhoneMode));
 new MutationObserver(leavePhoneMode).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
})();
