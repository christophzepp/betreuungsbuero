
(function(){
  var STORAGE_KEY='betreuungsbuero.freeEditorView.v1';
  function mainTheme(){return document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light';}
  var theme=mainTheme(),view=theme==='dark'?'work':'paper';
  try{
    var saved=JSON.parse(localStorage.getItem(STORAGE_KEY+'.override')||'null');
    if(saved&&saved.theme===theme&&(saved.view==='paper'||saved.view==='work'))view=saved.view;
  }catch(_error){}

  function syncSwitch(bar){
    if(!bar) return;
    bar.querySelectorAll('[data-free-editor-view]').forEach(function(button){
      var active=button.getAttribute('data-free-editor-view')===view;
      button.setAttribute('aria-pressed',active?'true':'false');
    });
  }

  function ensureEditor(editor){
    if(!editor||editor.nodeType!==1) return;
    editor.setAttribute('data-editor-view',view);
    var bar=editor.previousElementSibling;
    if(!bar||!bar.classList.contains('free-editor-viewbar')){
      bar=document.createElement('div');
      bar.className='free-editor-viewbar no-print';
      bar.innerHTML='<span class="free-editor-view-label">Editoransicht</span>'
        +'<div class="free-editor-view-switch" role="group" aria-label="Editoransicht">'
        +'<button type="button" data-free-editor-view="paper" title="Weißen Papierhintergrund und echte Ausgabefarben anzeigen">Papieransicht</button>'
        +'<button type="button" data-free-editor-view="work" title="Dunkelblauen Arbeitshintergrund mit heller Schrift anzeigen">Arbeitsansicht</button>'
        +'</div>';
      editor.parentNode.insertBefore(bar,editor);
    }
    syncSwitch(bar);
  }

  function syncSupplementaryFields(root){
    if(!root||root.nodeType!==1) return;
    if(root.matches&&root.matches('.prompt-note,.internal-note,.office-box,.signature-row')){
      root.setAttribute('data-editor-view',view);
    }
    if(root.querySelectorAll){
      root.querySelectorAll('.prompt-note,.internal-note,.office-box,.signature-row').forEach(function(node){
        node.setAttribute('data-editor-view',view);
      });
    }
  }

  function scan(root){
    if(!root||root.nodeType!==1) return;
    syncSupplementaryFields(root);
    if(root.matches&&root.matches('.free-rich-editor')) ensureEditor(root);
    if(root.querySelectorAll) root.querySelectorAll('.free-rich-editor').forEach(ensureEditor);
  }

  function setView(next,manual=true){
    if(next!=='paper'&&next!=='work') return;
    view=next;
    try{if(manual)localStorage.setItem(STORAGE_KEY+'.override',JSON.stringify({theme:mainTheme(),view:view}));else localStorage.removeItem(STORAGE_KEY+'.override');}catch(_error){}
    document.querySelectorAll('.free-rich-editor').forEach(ensureEditor);
    document.querySelectorAll('.free-editor-viewbar').forEach(syncSwitch);
    syncSupplementaryFields(document.body);
  }

  window.addEventListener('click',function(event){
    var button=event.target.closest?event.target.closest('[data-free-editor-view]'):null;
    if(!button) return;
    event.preventDefault();
    setView(button.getAttribute('data-free-editor-view'));
  });

  function start(){
    scan(document.body);
    new MutationObserver(function(){
      var next=mainTheme();if(next===theme)return;
      theme=next;setView(theme==='dark'?'work':'paper',false);
    }).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    new MutationObserver(function(records){
      records.forEach(function(record){
        record.addedNodes.forEach(scan);
      });
    }).observe(document.body,{childList:true,subtree:true});
  }

  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',start,{once:true});
  }else{
    start();
  }
})();
