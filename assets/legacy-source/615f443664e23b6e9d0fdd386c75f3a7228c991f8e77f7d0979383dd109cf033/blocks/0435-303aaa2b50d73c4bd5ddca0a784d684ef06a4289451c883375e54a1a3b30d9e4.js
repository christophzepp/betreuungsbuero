
(function(){
  'use strict';
  function approxTokens(text){
    text=String(text||'');
    if(!text)return 0;
    return Math.max(1,Math.round(text.length/4));
  }
  function resultText(result){
    try{
      if(result==null)return '';
      if(typeof result==='string')return result;
      if(typeof result.reply==='string')return result.reply;
      if(typeof result.text==='string')return result.text;
      if(typeof result.summary==='string')return result.summary;
      return JSON.stringify(result).slice(0,16000);
    }catch(_e){return ''}
  }
  function providerOf(cfg){
    return String((cfg&&cfg.provider)||'');
  }
  function modelOf(cfg,provider){
    try{return String(((cfg&&cfg[provider]&&cfg[provider].model)||(cfg&&cfg._routedModel)||''))}catch(_e){return ''}
  }
  function recordEstimateIfNeeded(provider,model,prompt,result,beforeAt){
    try{
      const last=window.__aiLastUsage;
      if(last&&last.at&&last.at>=beforeAt&&last.total)return;
      if(!window.__aiRecordUsage)return;
      const input=approxTokens(prompt);
      const output=approxTokens(resultText(result));
      if(input||output)window.__aiRecordUsage(provider,{input,output,total:input+output,estimated:true},model);
    }catch(_e){}
  }
  function appendAiCostToRecentToasts(){
    try{
      const line=window.__aiUsageLineFresh&&window.__aiUsageLineFresh(90000);
      if(!line)return;
      document.querySelectorAll('.toast,.work-toast').forEach(function(el){
        const txt=el.textContent||'';
        if(/Tokens|€/.test(txt))return;
        if(!/(^|\b)(KI|AI|OCR)(\b|[-\s])|Analyse|auswert/i.test(txt))return;
        const msg=el.querySelector('.toast-msg')||el;
        msg.textContent=String(msg.textContent||'').trim()+' · '+line;
      });
    }catch(_e){}
  }
  function install(){
    const base=window.providerCall||((typeof providerCall==='function')?providerCall:null);
    if(typeof base!=='function'||base.__aiToastTokenCostsV1)return;
    const wrapped=async function(prompt,schema,cfg,files,phase,supplemental){
      const beforeAt=Date.now();
      const provider=providerOf(cfg);
      const model=modelOf(cfg,provider);
      try{
        const result=await base.apply(this,arguments);
        recordEstimateIfNeeded(provider,model,prompt,result,beforeAt);
        appendAiCostToRecentToasts();
        return result;
      }catch(error){
        appendAiCostToRecentToasts();
        throw error;
      }
    };
    wrapped.__aiToastTokenCostsV1=true;
    window.providerCall=wrapped;
    try{providerCall=wrapped}catch(_e){}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
  setTimeout(install,0);
})();
