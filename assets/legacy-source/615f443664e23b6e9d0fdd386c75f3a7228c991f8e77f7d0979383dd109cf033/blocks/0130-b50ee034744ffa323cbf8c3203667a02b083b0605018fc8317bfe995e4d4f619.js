
(()=>{
  if(window.__openAIStructuredOutputFixV1566)return;
  window.__openAIStructuredOutputFixV1566=true;

  function openAIModelIdV1566(value){return String(value||'').replace(/^models\//,'').trim()}
  function isOpenAIModelIdV1566(value){return /^(?:gpt-|o[1-9](?:-|$))/i.test(openAIModelIdV1566(value))}
  function openAIModelSupportsStructuredV1566(value){
    const model=openAIModelIdV1566(value).toLowerCase();
    if(!model||!isOpenAIModelIdV1566(model))return false;
    if(/(?:audio|realtime|transcribe|tts|image|search|moderation|embedding|deep-research|computer-use|instruct|codex)/i.test(model))return false;
    if(/^chatgpt-/i.test(model))return false;
    if(/^gpt-3\.5(?:-|$)/i.test(model))return false;
    /* Alte GPT-4-/GPT-4-Turbo-Varianten sind auf Chat Completions ausgerichtet.
       GPT-4o und GPT-4.1 bleiben ausdrücklich zugelassen. */
    if(/^gpt-4(?:$|-(?:turbo|\d|preview))/i.test(model)&&!/^gpt-4o(?:-|$)/i.test(model)&&!/^gpt-4\.1(?:-|$)/i.test(model))return false;
    return true;
  }
  function uniqueModelsV1566(values){
    const seen=new Set(),out=[];
    for(const value of values||[]){const model=openAIModelIdV1566(value);if(!model||seen.has(model))continue;seen.add(model);out.push(model)}
    return out;
  }
  function compatibleOpenAIModelsV1566(pc){return uniqueModelsV1566(pc?.models||[]).filter(openAIModelSupportsStructuredV1566)}
  function preferredFastOpenAIModelV1566(models){
    const exact=['gpt-4o-mini','gpt-4.1-mini','gpt-5-mini','gpt-5-nano'];
    for(const id of exact){const found=models.find(m=>m===id||m.startsWith(id+'-'));if(found)return found}
    return models.find(m=>/(?:mini|nano|small|lite)/i.test(m))||models[0]||'';
  }
  function preferredQualityOpenAIModelV1566(models){
    return models.find(m=>/^gpt-5\.5(?:-|$)/i.test(m)&&!/pro/i.test(m))||
      models.find(m=>/^gpt-5(?:[.-]|$)/i.test(m)&&!/(?:mini|nano|pro|chat)/i.test(m))||
      models.find(m=>/^gpt-4\.1(?:-|$)/i.test(m)&&!/mini|nano/i.test(m))||
      models.find(m=>/^gpt-4o(?:-|$)/i.test(m)&&!/mini/i.test(m))||
      models.find(m=>/^o[1-9](?:-|$)/i.test(m)&&!/mini/i.test(m))||
      models[0]||'';
  }
  function fallbackOpenAIModelV1566(pc,requested='',phase='analysis'){
    let models=compatibleOpenAIModelsV1566(pc);
    if(!models.length&&openAIModelSupportsStructuredV1566(requested))models=[openAIModelIdV1566(requested)];
    if(!models.length)models=['gpt-4o-mini'];
    const wanted=openAIModelIdV1566(requested);
    if(wanted&&models.includes(wanted)&&openAIModelSupportsStructuredV1566(wanted))return wanted;
    return phase==='quality'?preferredQualityOpenAIModelV1566(models):(preferredFastOpenAIModelV1566(models)||preferredQualityOpenAIModelV1566(models));
  }
  function resolveOpenAIModelV1566(config,phase='analysis'){
    const pc=config?.openai||{},mode=config?.performanceMode||'balanced';
    initializeAIModeModels('openai',pc);
    let selected=mode==='quick'?pc.profileModels?.quick:mode==='quality'?pc.profileModels?.quality:(phase==='interview'?pc.profileModels?.balancedInterview:pc.profileModels?.balancedAnalysis);
    if(!openAIModelSupportsStructuredV1566(selected))selected=fallbackOpenAIModelV1566(pc,pc.model,mode==='quality'?'quality':phase);
    pc.model=selected||'';
    return pc.model;
  }
  function replaceLegacyProfileModelsV1566(pc,replacement){
    pc.profileModels=pc.profileModels||{};
    for(const key of ['quick','balancedAnalysis','balancedInterview','quality']){
      if(!openAIModelSupportsStructuredV1566(pc.profileModels[key]))pc.profileModels[key]=replacement;
    }
  }

  window.openAIModelSupportsStructuredV1566=openAIModelSupportsStructuredV1566;
  window.compatibleOpenAIModelsV1566=compatibleOpenAIModelsV1566;

  const availableModelOptionsBeforeV1566=availableModelOptions;
  availableModelOptions=function(provider,pc){
    const models=uniqueModelsV1566(availableModelOptionsBeforeV1566(provider,pc));
    if(provider==='openai'||models.some(isOpenAIModelIdV1566))return models.filter(openAIModelSupportsStructuredV1566);
    return models;
  };

  const initializeAIModeModelsBeforeV1566=initializeAIModeModels;
  initializeAIModeModels=function(provider,pc){
    if(provider!=='openai')return initializeAIModeModelsBeforeV1566(provider,pc);
    const models=compatibleOpenAIModelsV1566(pc);
    pc.profileModels=pc.profileModels||{};
    if(!models.length)return;
    const fast=preferredFastOpenAIModelV1566(models),quality=preferredQualityOpenAIModelV1566(models),current=models.includes(openAIModelIdV1566(pc.model))?openAIModelIdV1566(pc.model):'';
    const balanced=current||fast||quality;
    if(!models.includes(openAIModelIdV1566(pc.profileModels.quick)))pc.profileModels.quick=fast;
    if(!models.includes(openAIModelIdV1566(pc.profileModels.balancedAnalysis)))pc.profileModels.balancedAnalysis=balanced;
    if(!models.includes(openAIModelIdV1566(pc.profileModels.balancedInterview)))pc.profileModels.balancedInterview=fast;
    if(!models.includes(openAIModelIdV1566(pc.profileModels.quality)))pc.profileModels.quality=quality;
  };

  const ensureAIConfigBeforeV1566=ensureAIConfig;
  let ensureAIConfigRunningV1566=false;
  ensureAIConfig=function(){
    const config=ensureAIConfigBeforeV1566();
    // Whitespace (Leerzeichen/Zeilenumbruch/Tab) aus ALLEN Provider-API-Schlüsseln entfernen: ein solcher
    // Wert macht den Authorization-Header ungültig → Safari bricht mit „Load failed" ab (Chrome „Failed to
    // fetch"). Deckt auch per Online-Login gelieferte Büro-KI-Keys ab. Schlüssel enthalten nie Whitespace.
    try{for(const p of AI_PROVIDERS){const pc=config&&config[p];if(pc&&typeof pc.apiKey==='string'&&/\s/.test(pc.apiKey))pc.apiKey=pc.apiKey.replace(/\s+/g,'');}}catch(_e){}
    if(ensureAIConfigRunningV1566)return config;
    ensureAIConfigRunningV1566=true;
    try{
      const pc=config.openai||(config.openai={models:[],profileModels:{}});
      pc.models=uniqueModelsV1566(pc.models||[]);
      let compatible=compatibleOpenAIModelsV1566(pc);
      const hadLegacySelection=!openAIModelSupportsStructuredV1566(pc.model)||Object.values(pc.profileModels||{}).some(m=>m&&!openAIModelSupportsStructuredV1566(m));
      if(!compatible.length&&hadLegacySelection&&typeof aiProviderCredentialPresentRaw==='function'&&aiProviderCredentialPresentRaw('openai',pc)&&config.status?.openai==='verified'){
        pc.models.push('gpt-4o-mini');
        compatible=['gpt-4o-mini'];
      }
      if(compatible.length){
        const replacement=fallbackOpenAIModelV1566(pc,pc.model);
        replaceLegacyProfileModelsV1566(pc,replacement);
        initializeAIModeModels('openai',pc);
        pc.model=resolveOpenAIModelV1566(config,'analysis');
      }else if(hadLegacySelection){
        pc.model='';
        pc.profileModels={};
        if(config.status)config.status.openai='neutral';
      }
      config.openai=pc;
      return config;
    }finally{ensureAIConfigRunningV1566=false}
  };

  const resolveAIModelForPhaseBeforeV1566=resolveAIModelForPhase;
  resolveAIModelForPhase=function(config,phase='analysis'){
    config=config||ensureAIConfig();
    if((config.provider||'openai')!=='openai')return resolveAIModelForPhaseBeforeV1566(config,phase);
    return resolveOpenAIModelV1566(config,phase);
  };

  const providerCapabilityTextBeforeV1566=providerCapabilityText;
  providerCapabilityText=function(provider){
    if(provider==='openai')return 'OpenAI: Es werden ausschließlich Modelle angeboten, die die für Formulare und Archivnotizen benötigte strukturierte JSON-Ausgabe unterstützen. Veraltete Modelle wie GPT-3.5 Turbo werden automatisch ausgeblendet und ersetzt.';
    return providerCapabilityTextBeforeV1566(provider);
  };

  const testAIConnectionBeforeV1566=testAIConnection;
  testAIConnection=async function(){
    await testAIConnectionBeforeV1566();
    const config=ensureAIConfig();
    if(config.provider!=='openai'||config.status?.openai!=='verified')return;
    const pc=config.openai,compatible=compatibleOpenAIModelsV1566(pc);
    if(!compatible.length){
      pc.model='';pc.profileModels={};config.status.openai='error';
      saveState();updateAIMenuUI();
      aiProgress('Die Verbindung funktioniert, aber der Zugang liefert kein Modell mit strukturierter JSON-Ausgabe. Benötigt wird beispielsweise gpt-4o-mini, gpt-4.1-mini oder ein aktuelles GPT-5-Modell.',true);
      showAISettings();
      const progress=document.getElementById('aiConfigProgress');if(progress){progress.classList.remove('hidden');progress.innerHTML='<strong>Fehler:</strong> Kein kompatibles OpenAI-Modell gefunden. GPT-3.5 Turbo kann für diesen Arbeitsdialog nicht verwendet werden.'}
      return;
    }
    pc.models=compatible;
    initializeAIModeModels('openai',pc);
    pc.model=resolveOpenAIModelV1566(config,'analysis');
    config.openai=pc;config.status.openai='verified';saveState();updateAIMenuUI();showAISettings();
    const progress=document.getElementById('aiConfigProgress');if(progress){progress.classList.remove('hidden');progress.innerHTML=`<strong>Status:</strong> ${compatible.length} kompatible OpenAI-Modell(e) geladen. Aktuell ausgewählt: ${escapeHTMLText(modelOptionLabel(pc.model))}.`}
  };

  function openAIErrorV1566(status,text,model){const error=new Error(`OpenAI ${status}: ${String(text||'').slice(0,700)}`);error.status=status;error.responseText=String(text||'');error.model=model;return error}
  function retryableOpenAIModelErrorV1566(error){
    const text=String(error?.responseText||error?.message||'');
    return (error?.status===400||error?.status===404)&&/(?:text\.format|json_schema|structured output|not supported|model.*not found|does not exist|access to it)/i.test(text);
  }
	  function persistWorkingOpenAIModelV1566(model){
	    try{
	      const config=ensureAIConfig(),pc=config.openai;
	      if(!pc.models.includes(model))pc.models.push(model);
	      pc.model=model;replaceLegacyProfileModelsV1566(pc,model);initializeAIModeModels('openai',pc);
	      config.openai=pc;config.status.openai='verified';saveState();updateAIMenuUI();
	    }catch(error){console.warn('Das funktionierende OpenAI-Modell konnte nicht dauerhaft gespeichert werden.',error)}
	  }
	  function normalizeOpenAIJsonSchemaV1566(schema){
	    const clone=(typeof structuredClone==='function')?structuredClone(schema):JSON.parse(JSON.stringify(schema||{}));
	    function walk(node){
	      if(!node||typeof node!=='object')return node;
	      if(node.properties&&typeof node.properties==='object'){
	        node.type=node.type||'object';
	        node.additionalProperties=false;
	        node.required=Object.keys(node.properties);
	        Object.values(node.properties).forEach(walk);
	      }
	      if(node.items)walk(node.items);
	      ['anyOf','oneOf','allOf'].forEach(function(k){if(Array.isArray(node[k]))node[k].forEach(walk);});
	      return node;
	    }
	    return walk(clone);
	  }

	  callOpenAI=async function(prompt,schema,cfg,files){
	    const supp=cfg._supplementalFilesV45||[],options=cfg._requestOptions||{},pc=cfg.openai||{};
	    const strictSchema=normalizeOpenAIJsonSchemaV1566(schema);
	    const configured=openAIModelIdV1566(pc.model);
    const candidates=uniqueModelsV1566([
      openAIModelSupportsStructuredV1566(configured)?configured:'',
      fallbackOpenAIModelV1566(pc,configured),
      ...compatibleOpenAIModelsV1566(pc),
      'gpt-4o-mini'
    ]).filter(openAIModelSupportsStructuredV1566);

    async function send(model,native){
      const content=[{type:'input_text',text:prompt}];
      if(cfg.sendOriginalExcel)for(const file of files||[])if(file)content.unshift({type:'input_file',filename:file.name,file_data:file.dataUrl});
      if(native)for(const file of supp){
        if(!file?.dataUrl)continue;
        if(file.mime?.startsWith('image/'))content.unshift({type:'input_image',image_url:file.dataUrl,detail:'auto'});
        else if(typeof aiOpenAINativeFileV45!=='function'||aiOpenAINativeFileV45(file))content.unshift({type:'input_file',filename:file.name,file_data:file.dataUrl});
      }
	      const body={model,input:[{role:'user',content}],max_output_tokens:options.maxOutput,store:false,text:{format:{type:'json_schema',name:'betreuungsformular',strict:true,schema:strictSchema}}};
      if(/^(?:gpt-5|o[1-9])/i.test(model))body.reasoning={effort:options.reasoning||'low'};
      if(cfg._webSearch){body.tools=[{type:'web_search'}];body.tool_choice='required';delete body.text;} /* Internet-Recherche: Freitext + erzwungene Suche; mit json_schema würde das Modell nicht suchen (live getestet) */
      if(typeof window.__aiStreamOnDelta==='function'){
        try{
          const _sbody=Object.assign({},body);_sbody.stream=true;
          const _sr=await window.__aiFetchStream(pc.endpoint||'https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${pc.apiKey}`},body:JSON.stringify(_sbody)});
          const _st=await window.__aiConsumeOpenAIStream(_sr,window.__aiStreamOnDelta,cfg._webSearch?null:(window.__aiStreamReplyField||null));
          if(_st&&_st.ok&&typeof _st.text==='string'&&_st.text.trim()){
            try{if(window.__aiRecordUsage)window.__aiRecordUsage('openai',(_st.completed&&_st.completed.usage)||_st.usage,model);}catch(_e){}
            if(cfg._webSearch){let _wt=_st.text;try{const _cx=window.__aiFormatCitations(window.__aiOpenAICitations(_st.completed||{}));if(_cx)_wt+=_cx;}catch(_e){}return {reply:String(_wt).trim()};}
            return parseJSONAnswer(_st.text);
          }
        }catch(_estream){/* stiller Rueckfall auf den Nicht-Streaming-Weg */}
      }
      const response=await window.__aiFetch(pc.endpoint||'https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${pc.apiKey}`},body:JSON.stringify(body)});
      if(!response.ok)throw openAIErrorV1566(response.status,await response.text(),model);
      const _oaData=await response.json();
      try{if(window.__aiRecordUsage)window.__aiRecordUsage('openai',_oaData.usage,model);}catch(_e){}
      if(cfg._webSearch){var _wt=openAIOutputText(_oaData);try{var _cs=window.__aiFormatCitations(window.__aiOpenAICitations(_oaData));if(_cs)_wt+=_cs;}catch(_e){}return {reply:String(_wt).trim()};}
      return parseJSONAnswer(openAIOutputText(_oaData));
    }
    async function sendWithAttachmentFallback(model){
      const native=!!(cfg._supplementalNativeV45&&supp.length);
      try{return await send(model,native)}catch(error){
        if(native&&!retryableOpenAIModelErrorV1566(error)){
          console.warn('OpenAI-Dateiübertragung fehlgeschlagen; Wiederholung mit lokal extrahierten Textauszügen.',error);
          return await send(model,false);
        }
        throw error;
      }
    }

    let lastError=null;
    for(const model of candidates){
      try{
        const result=await sendWithAttachmentFallback(model);
        if(model!==configured)persistWorkingOpenAIModelV1566(model);
        return result;
      }catch(error){
        lastError=error;
        if(retryableOpenAIModelErrorV1566(error)){console.warn(`OpenAI-Modell ${model} ist für die strukturierte Ausgabe ungeeignet; nächstes kompatibles Modell wird versucht.`,error);continue}
        throw error;
      }
    }
    const original=openAIModelIdV1566(configured)||'das gespeicherte Modell';
    throw new Error(`Das OpenAI-Modell „${original}“ unterstützt die benötigte strukturierte JSON-Ausgabe nicht. Bitte die KI-Verbindung erneut testen und ein kompatibles Modell wie gpt-4o-mini auswählen.${lastError?' Technisches Detail: '+lastError.message:''}`);
  };

  function migrateOpenAIConfigOnLoadV1566(){
    const before=state?.ui?.aiDirect?.openai?.model||'';
    const config=ensureAIConfig(),after=config.openai?.model||'';
    if(before&&before!==after&&after&&typeof saveState==='function'){
      saveState();
      setTimeout(()=>toast(`Das veraltete OpenAI-Modell „${modelOptionLabel(before)}“ wurde durch „${modelOptionLabel(after)}“ ersetzt.`),250);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',migrateOpenAIConfigOnLoadV1566,{once:true});else migrateOpenAIConfigOnLoadV1566();

  document.title=document.title.replace(/v1\.56(?:\.\d+)?\b/,'v1.56.6');
  console.info('Version 1.56.6: OpenAI-Modelle für strukturierte Ausgaben validiert; KI-Arbeitsdialog und Archiv-Zusammenfassung repariert.');
})();
