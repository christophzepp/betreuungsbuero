
(function(){
  'use strict';
  const R=window.__remunerationPrefillRules;
  const cache=new Map(),pending=new Map();
  function app(){return typeof window.__appState==='function'?window.__appState():null}
  function context(){
    const cd=app()?.caseData,mode=window.__demoModus?'demo':window.__appMode||'local';
    const id=mode==='online'?String(window.__offenerFallId?.()||window.__activeServerCaseId||''):'';
    const guardian=String(cd?.rechtlicherBetreuer||'').trim();
    return {cd,mode,id,guardian,key:JSON.stringify([mode,window.__currentUser?.id||'',id,guardian])};
  }
  function editable(){return !window.__adSnapshotId&&!window.__mwReadOnly&&(window.__appMode!=='online'||window.__demoModus||!!(window.__currentUser?.isAdmin||window.__currentUser?.canEditCases))}
  function sources(ctx=context()){
    let stage;
    if(!ctx.guardian)stage=R.guardianStage('',[],{});
    else if(ctx.mode!=='online'){
      const local=window.bueroLocal||{};
      const persons=Array.isArray(local.persons)&&local.persons.length?local.persons:window.__qmPersons||[];
      stage=R.guardianStage(ctx.guardian,persons,local.qualifikationen?.entries);
    }else{
      const entry=cache.get(ctx.key);
      stage=entry?.stage||{value:'',ready:false,detail:'Einstufung des zuständigen Betreuers wird geladen.'};
    }
    return {remStage:{...stage,context:ctx.guardian},housingCategory:R.housing(ctx.cd),assetStatus:R.assets(ctx.cd)};
  }
  function sync(){const ctx=context();return ctx.cd?R.apply(ctx.cd,sources(ctx)):false}
  function hints(){
    const ctx=context();if(!ctx.cd)return;
    const src=sources(ctx),care=ctx.cd.care||{};
    for(const field of R.fields){
      document.querySelectorAll('select[data-casepath="care.'+field+'"]').forEach(select=>{
        if(document.activeElement!==select)select.value=care[field]||'';
        let hint=select.parentElement.querySelector('[data-remuneration-hint]');
        if(!hint){hint=document.createElement('div');hint.className='remuneration-prefill-hint';hint.dataset.remunerationHint=field;select.after(hint)}
        const manual=care._remunerationPrefill?.[field]?.mode==='manual';
        const copy=document.createElement('p');copy.textContent=(manual?'Manuell festgelegt. ':src[field].value&&src[field].kind!=='proposal'?'Automatisch: ':'')+src[field].detail;
        const nodes=[copy];
        if(manual){
          const button=document.createElement('button');button.type='button';button.textContent='Automatisch vorbelegen';button.disabled=!editable();
          button.setAttribute('aria-label',select.getAttribute('aria-label')+' automatisch vorbelegen');
          button.addEventListener('click',()=>{
            if(!editable()||context().cd!==ctx.cd)return;
            delete care._remunerationPrefill[field];care[field]='';sync();hints();
            if(typeof seedAllReports==='function')seedAllReports();else if(typeof saveState==='function')saveState();
            void refresh(true);
          });nodes.push(button);
        }else if(field==='remStage'&&cache.get(ctx.key)?.failed){
          const retry=document.createElement('button');retry.type='button';retry.textContent='Erneut laden';retry.onclick=()=>void refresh(true);nodes.push(retry);
        }
        hint.replaceChildren(...nodes);
      });
    }
  }
  function finish(ctx){
    if(context().key!==ctx.key||context().cd!==ctx.cd)return;
    const changed=sync();hints();
    if(changed&&editable()){
      if(typeof seedAllReports==='function')seedAllReports();else if(typeof saveState==='function')saveState();
    }
  }
  async function refresh(force=false){
    const ctx=context();if(!ctx.cd)return;
    if(ctx.mode!=='online'||!ctx.id||!ctx.guardian){sync();hints();return}
    if(pending.has(ctx.key)){
      await pending.get(ctx.key);
      if(context().key===ctx.key&&context().cd===ctx.cd){if(force)return refresh(true);finish(ctx)}
      return;
    }
    if(!force&&cache.has(ctx.key)&&Date.now()-cache.get(ctx.key).at<30000){sync();hints();return}
    const work=(async()=>{
      try{
        let body;
        // A guardian reassignment is saved by the existing debounced case sync. Wait for
        // that exact assignment; never use the previous guardian's response in this case.
        for(let attempt=0;attempt<3;attempt++){
          const response=await fetch('/api/cases/'+encodeURIComponent(ctx.id)+'/remuneration-prefill',{credentials:'same-origin',cache:'no-store'});
          if(!response.ok)throw new Error('Die Einstufung konnte nicht geladen werden.');
          body=await response.json();
          if(body.guardian===ctx.guardian)break;
          if(attempt<2)await new Promise(resolve=>setTimeout(resolve,700));
        }
        if(body?.guardian!==ctx.guardian||!body.stage||!['','1','2'].includes(body.stage.value))throw new Error('Die Betreuerzuordnung ist noch nicht gespeichert.');
        cache.set(ctx.key,{at:Date.now(),stage:body.stage});
      }catch(error){
        const old=cache.get(ctx.key);
        cache.set(ctx.key,{at:Date.now(),failed:true,stage:old?.stage?.ready!==false&&old?.stage?{...old.stage,detail:old.stage.detail+' (Aktualisierung fehlgeschlagen.)'}:{ready:false,value:'',detail:error.message+' Erneut laden.'}});
      }
      finish(ctx);
    })();
    pending.set(ctx.key,work);
    try{await work}finally{pending.delete(ctx.key)}
  }
  // Capture before the form's input handler calls deriveCaseData/saveState. This also
  // remembers a deliberately empty manual selection rather than instantly filling it again.
  document.addEventListener('input',event=>{
    const field=event.target?.dataset?.casepath?.replace(/^care\./,'');
    if(!R.fields.includes(field))return;
    const care=app()?.caseData?.care;if(!care)return;
    care._remunerationPrefill=care._remunerationPrefill||{};
    care._remunerationPrefill[field]={mode:'manual'};
    queueMicrotask(hints);
  },true);
  const originalField=window.caseReviewAuswahlHTML;
  window.caseReviewAuswahlHTML=function(path,label,value,cls){
    return originalField(path,label,value,cls).replace('<select ', '<select aria-label="'+escAttr(label)+'" ');
  };
  const originalDerive=window.deriveCaseData;
  window.deriveCaseData=function(){const result=originalDerive.apply(this,arguments);sync();return result};
  const originalSave=window.saveState;
  window.saveState=function(){sync();const result=originalSave.apply(this,arguments);hints();void refresh();return result};
  const originalRender=window.renderCaseReview;
  window.renderCaseReview=function(){sync();const result=originalRender.apply(this,arguments);hints();void refresh();return result};
  document.addEventListener('betreuung:qualifications-changed',()=>void refresh(true));
  document.addEventListener('betreuung:office-event',event=>{if(event.detail?.area==='officeJson'&&event.detail?.payload?.path==='/qualifikationen')void refresh(true)});
  document.addEventListener('betreuung:remote-change',()=>{sync();hints();void refresh(true)});
  window.addEventListener('focus',()=>void refresh(true));
  window.__remunerationPrefill={sync,refresh,hints,sources};
})();
