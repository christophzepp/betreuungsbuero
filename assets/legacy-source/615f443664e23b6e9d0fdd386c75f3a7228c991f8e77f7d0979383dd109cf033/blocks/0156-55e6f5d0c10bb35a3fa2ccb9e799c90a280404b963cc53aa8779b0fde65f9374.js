
(function(){
  const modal=document.getElementById('modal');
  function isExport(){return /^Export:/i.test(document.getElementById('modalTitle')?.textContent||'')}
  function box(){return document.querySelector('#modal .modal-box')}
  function lockScroll(top,left,duration){
    const m=modal,b=box();if(!b)return;
    m?.classList.add('v15726-export-updating');
    /* Höhe NIE über 90vh pinnen: sonst zwingt ein (transient) zu groß gemessener Wert die .modal-box
       höher als das Sichtfenster, der interne #modalBody-Scroll greift nicht mehr und der Inhalt quillt
       über den Dialog hinaus über die Seite (gemeldeter Bug: Dokument scheint hinter dem Menü durch). */
    const capH=Math.round((window.innerHeight||800)*0.9);
    const h=Math.min(b.getBoundingClientRect().height,capH),w=b.getBoundingClientRect().width;
    b.style.minHeight=h+'px';b.style.maxHeight=h+'px';b.style.width=w+'px';
    const start=performance.now();
    const keep=()=>{
      const current=box();
      if(current){current.scrollTop=top;current.scrollLeft=left}
      if(performance.now()-start<duration){requestAnimationFrame(keep)}
      else{
        const current2=box();
        if(current2){current2.scrollTop=top;current2.scrollLeft=left;current2.style.minHeight='';current2.style.maxHeight='';current2.style.width=''}
        m?.classList.remove('v15726-export-updating');
      }
    };
    requestAnimationFrame(keep);
  }
  const priorOpen=window.openExportDialog;
  if(typeof priorOpen==='function'){
    window.openExportDialog=function(){
      modal?.classList.add('v15726-export-opening');
      const r=priorOpen.apply(this,arguments);
      /* Frühere Reparaturschichten bauen den Dialog bis ca. 250 ms nachträglich um.
         Erst danach wird er sichtbar, damit kein Zwischenzustand flackert. */
      /* Beim Sichtbarwerden den ECHTEN Scroller zurücksetzen: das ist #modalBody (overflow:auto), NICHT
         die .modal-box (die scrollt bei diesem Dialog nicht). Wird das versäumt, bleibt der Dialog auf
         halber Höhe stehen, wenn während der Aufbauphase (300–360 ms) oder danach etwas #modalBody
         scrollt (z.B. Fokus auf ein eingefügtes Feld, spät nachgeladene Adressbuch-Empfängerliste) –
         gemeldeter Bug „rendert erst dann richtig, wenn man einmal nach ganz oben gescrollt hat".
         Deshalb #modalBody beim Reveal + eine Frame später + kurz danach nach ganz oben setzen. */
      const revealTop=()=>{
        const b=box();if(b){b.scrollTop=0;b.scrollLeft=0}
        const mb=document.getElementById('modalBody');if(mb){mb.scrollTop=0;mb.scrollLeft=0;void mb.offsetHeight}
      };
      setTimeout(()=>{
        revealTop();
        modal?.classList.remove('v15726-export-opening');
        requestAnimationFrame(revealTop);
        setTimeout(revealTop,90);
      },360);
      return r;
    };
    try{openExportDialog=window.openExportDialog}catch(_e){}
  }
  function wrap(name){
    const old=window[name];if(typeof old!=='function'||old.__v15726Wrapped)return;
    const fn=async function(){
      const b=box(),top=b?.scrollTop||0,left=b?.scrollLeft||0;
      modal?.classList.add('v15726-export-updating');
      try{return await old.apply(this,arguments)}
      finally{if(isExport())lockScroll(top,left,520);else modal?.classList.remove('v15726-export-updating')}
    };
    fn.__v15726Wrapped=true;window[name]=fn;
    try{eval(name+'=window[name]')}catch(_e){}
  }
  ['addDocumentAttachments','addArchiveDocumentAttachment','removeDocumentAttachment','moveExportAttachment'].forEach(wrap);
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.26');
  console.info('Version 1.57.26: Exportdialog beim Öffnen und bei Anlagenänderungen ohne sichtbare Sprünge.');
})();
