
(function(){
  if(window.__v15778SendDialogPosition)return;
  window.__v15778SendDialogPosition=true;

  function resetSendDialogPosition(){
    const modal=document.getElementById('modal');
    const body=document.getElementById('modalBody');
    if(!modal||!body||!body.querySelector('.v15775-history-preview'))return;
    const box=modal.querySelector('.modal-box');
    if(!box)return;
    box.scrollTop=0;
    if(typeof box.scrollTo==='function')box.scrollTo({top:0,left:0,behavior:'auto'});
  }

  const previous=window.showPostExportDialog;
  window.showPostExportDialog=function(){
    const result=previous.apply(this,arguments);
    requestAnimationFrame(()=>{
      resetSendDialogPosition();
      requestAnimationFrame(resetSendDialogPosition);
    });
    setTimeout(resetSendDialogPosition,60);
    return result;
  };
  try{showPostExportDialog=window.showPostExportDialog}catch(_e){}

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.78');
  console.info('Version 1.57.78: Versanddialog öffnet zuverlässig am oberen Anfang.');
})();
