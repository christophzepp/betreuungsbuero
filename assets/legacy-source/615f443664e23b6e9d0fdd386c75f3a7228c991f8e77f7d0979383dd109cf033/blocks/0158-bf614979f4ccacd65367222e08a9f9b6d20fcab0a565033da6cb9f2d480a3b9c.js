
(function(){
  function isExportOpen(){
    const modal=document.getElementById('modal');
    return modal && !modal.classList.contains('hidden') && /^Export:/i.test(document.getElementById('modalTitle')?.textContent||'');
  }
  function scroller(){return document.querySelector('#modal .modal-box')}
  function body(){return document.getElementById('modalBody')}

  function holdViewport(top,left,duration=1500){
    const b=body();
    let stopped=false;
    const restore=()=>{
      const box=scroller();
      if(box && isExportOpen()){
        box.scrollTop=top;
        box.scrollLeft=left;
      }
    };
    restore();
    const observer=b?new MutationObserver(restore):null;
    if(observer)observer.observe(b,{subtree:true,childList:true,attributes:true,characterData:false});
    const start=performance.now();
    const tick=()=>{
      restore();
      if(!stopped && performance.now()-start<duration)requestAnimationFrame(tick);
      else observer?.disconnect();
    };
    requestAnimationFrame(tick);
    setTimeout(()=>{stopped=true;restore();observer?.disconnect()},duration+40);
  }

  function wrap(name){
    const old=window[name];
    if(typeof old!=='function'||old.__v15727Wrapped)return;
    const wrapped=async function(){
      const box=scroller();
      const top=box?.scrollTop||0,left=box?.scrollLeft||0;
      try{document.activeElement?.blur?.()}catch(_e){}
      const result=await old.apply(this,arguments);
      if(isExportOpen()){
        const input=arguments[0];
        if(input && input.tagName==='INPUT' && input.type==='file'){
          try{input.blur();input.value=''}catch(_e){}
        }
        holdViewport(top,left,1700);
      }
      return result;
    };
    wrapped.__v15727Wrapped=true;
    window[name]=wrapped;
    try{eval(name+'=window[name]')}catch(_e){}
  }
  ['addDocumentAttachments','addArchiveDocumentAttachment','removeDocumentAttachment','moveExportAttachment'].forEach(wrap);

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.27');
  console.info('Version 1.57.27: Anlagenänderungen ohne Scrollsprung in Safari.');
})();
