
/* ===== Runde 13: KI-Router (Automatikmodus) + Prompt-Caching =====
   Nutzerwunsch: mehrere KI-Anbieter parallel nutzen; ein Router waehlt je Aufgabe
   (Aufgabenkomplexitaet / Preis-Leistung / Datenschutz / Anbieter-Prioritaet) automatisch
   Anbieter+Modell aus allen KONFIGURIERTEN Anbietern. Manuell bleibt moeglich
   (routerMode 'manual' = bisheriges Verhalten; expliziter Modell-Override je Sitzung via
   cfg._manualOverride, z. B. Modellwahl im KI-Fallbesprechungs-Chat).

   Architektur: bewusst als AEUSSERSTER providerCall-Wrapper am DATEIENDE - er laeuft damit
   VOR dem Online-Zugangsdaten-Wrapper (der injiziert den serverseitigen Key fuer den dann
   bereits gerouteten cfg.provider) und vor v45/v43 (v43 setzt pc.model ueber
   resolveAIModelForPhase, das hier um cfg._routedModel erweitert wird).

   Prompt-Caching: AI_CACHE_BREAK markiert die Grenze zwischen stabilem Prompt-Praefix
   (Anweisungen/Wertelisten - bei Sammelaufrufen fuer jedes Dokument identisch) und dem
   dynamischen Rest. Anthropic: Praefix als eigener content-Block mit cache_control
   (ephemeral, ~5 Min TTL; Mindestgroesse beachtet). OpenAI/IONOS/Gemini cachen identische
   Praefixe automatisch serverseitig - dort wird der Marker nur entfernt (die Prompts sind
   bereits statisch-zuerst strukturiert, siehe inboxBuildPrompt). */
(function(){
'use strict';
const AI_CACHE_BREAK='\n<<<CACHE_BREAK>>>\n';
window.AI_CACHE_BREAK=AI_CACHE_BREAK;
const ROUTER_PROVIDERS=AI_PROVIDERS;

// Modell-Klassifizierung als Preis/Leistungs-Heuristik ueber den Modellnamen (es gibt keine
// clientseitige Preistabelle; die Namensmuster mini/flash/haiku vs. opus/pro/large/70b sind
// ueber alle fuenf Anbieter hinweg stabil).
function aiModelTierV160(name){
  const n=String(name||'').toLowerCase().replace(/^models\//,'');
  if(!n)return 'medium';
  if(/(mini|flash|haiku|lite|small|nano|tiny|ministral|phi4-mini|[-:]0\.5b|[-:]1\.5b|[-:]1b|[-:]3b|[-:]4b|[-:]7b|[-:]8b|12b)/.test(n))return 'light';
  if(/(opus|gpt-5(?!.*(mini|nano))|gpt-4\.1(?!.*mini)|gpt-4o(?!-mini)|\bo3\b|\bo4\b(?!.*mini)|sonnet|deepseek-r1|magistral|command-r-plus|maverick|pro(?!mpt)|large|70b|72b|120b|235b|405b|gpt-oss)/.test(n))return 'strong';
  return 'medium';
}
function aiPickModelForTier(pc,tier){
  const models=Array.isArray(pc&&pc.models)?pc.models.filter(Boolean):[];
  if(!models.length)return String((pc&&pc.model)||'');
  const byTier=t=>models.find(m=>aiModelTierV160(m)===t);
  if(tier==='strong')return byTier('strong')||byTier('medium')||models[0];
  if(tier==='light')return byTier('light')||byTier('medium')||models[0];
  return byTier('medium')||byTier('light')||models[0];
}
// Aufgabenprofil je Phase: analysis (Dokumentausfuellung) und draft (Briefentwurf) verlangen
// Formulierungs-/Analysequalitaet (stark); extract (Posteingang/Beleg-Klassifizierung gegen
// feste Schemata) ist guenstig machbar (leicht); interview/chat mittel. docs=true, wenn
// Originaldateien/Anlagen mitgesendet werden (Datenschutz staerker gewichten).
function aiTaskProfileV160(phase,files,supp){
  const heavy=(phase==='analysis'||phase==='draft');
  const tier=heavy?'strong':(phase==='extract'?'light':'medium');
  const docs=!!((files&&files.length)||(supp&&supp.length));
  return {heavy,tier,docs};
}
// Referenz auf die VOR diesem Skript geltende (im Online-Modus bereits Office-Key-bewusste)
// Pruefung - der Router braucht die Wahrheit JE Anbieter, waehrend die unten exportierte
// Fassung im Automatikmodus "irgendein Anbieter konfiguriert" liefert.
const baseKeyConfigured=aiProviderKeyConfigured;
function aiRouterDecide(c,phase,files,supp,webSearch){
  if(!c)return null;
  const profile=aiTaskProfileV160(phase,files,supp);
  const cands=[];
  for(const p of ROUTER_PROVIDERS){
    if(webSearch&&!(p==='openai'||p==='anthropic'||p==='gemini'))continue; /* Internet-Recherche: nur recherchefähige Anbieter */
    const pc=(c[p])||{};
    const prio=Number(pc.priority??2);
    if(prio<=0)continue;
    let ok=false;try{ok=!!baseKeyConfigured(p)}catch(_e){}
    if(!ok)continue;
    // Ollama ohne "Hochleistungs-Backend verfuegbar" fuer grosse Aufgaben meiden (Nutzerregel).
    if(p==='ollama'&&profile.heavy&&!pc.highPerformance)continue;
    // Ollama MIT Hochleistungs-Backend nutzt fuer intensive Aufgaben immer das staerkste Modell.
    const wantTier=(p==='ollama'&&pc.highPerformance&&profile.heavy)?'strong':profile.tier;
    const model=aiPickModelForTier(pc,wantTier);
    let score=prio*100;
    const privacy=p==='ollama'?3:(p==='ionos'?2:0);
    score+=privacy*(profile.docs?15:6);
    if(model&&aiModelTierV160(model)===wantTier)score+=15;else if(model)score+=5;
    cands.push({provider:p,model,score,prio,wantTier});
  }
  if(!cands.length)return null;
  cands.sort((a,b)=>b.score-a.score);
  const best=cands[0];
  const reasons=[`Priorität ${best.prio}`,profile.heavy?'anspruchsvolle Aufgabe → starkes Modell':(profile.tier==='light'?'Standardaufgabe → sparsames Modell':'mittlere Aufgabe'),
    best.provider==='ollama'?'lokale Verarbeitung (Datenschutz)':(best.provider==='ionos'?'deutsches Rechenzentrum (Datenschutz)':'') ,profile.docs?'Dokumente im Anhang':''].filter(Boolean);
  return {provider:best.provider,model:best.model||'',reason:reasons.join(', ')};
}
window.aiRouterDecide=aiRouterDecide;

// resolveAIModelForPhase: geroutetes Modell hat Vorrang (v43-Wrapper setzt darueber pc.model).
const baseResolvePhase=resolveAIModelForPhase;
resolveAIModelForPhase=function(c,phase){
  if(c&&c._routedModel)return c._routedModel;
  return baseResolvePhase(c,phase);
};

// aiProviderKeyConfigured: im Automatikmodus gelten Funktionen als nutzbar, sobald IRGENDEIN
// Anbieter konfiguriert ist (die Guards prüfen sonst nur den aktiven Anbieter).
aiProviderKeyConfigured=function(provider){
  let ok=false;try{ok=!!baseKeyConfigured(provider)}catch(_e){}
  if(ok)return true;
  try{
    const c=ensureAIConfig();
    if(c.routerMode==='auto')return ROUTER_PROVIDERS.some(p=>{try{return !!baseKeyConfigured(p)}catch(_e){return false}});
  }catch(_e){}
  return false;
};

// callAnthropic mit Prompt-Caching: Praefix vor AI_CACHE_BREAK als eigener Block mit
// cache_control (nur ab ~4000 Zeichen - darunter ignoriert die API den Cache ohnehin).
// Nachbau der aktiven v45-Fassung inkl. nativer PDF-/Bild-Anlagen + Text-Fallback.
const baseCallAnthropic=callAnthropic;
callAnthropic=async function(prompt,schema,cfg){
  const pStr=String(prompt||'');
  if(!pStr.includes(AI_CACHE_BREAK))return baseCallAnthropic(prompt,schema,cfg);
  const idx=pStr.indexOf(AI_CACHE_BREAK);
  const prefix=pStr.slice(0,idx),rest=pStr.slice(idx+AI_CACHE_BREAK.length);
  if(prefix.length<4000)return baseCallAnthropic(prefix+'\n'+rest,schema,cfg);
  const supp=cfg._supplementalFilesV45||[],o=cfg._requestOptions||{};
  async function send(native){
    const content=[];
    if(native)for(const f of supp){
      if(f.mime==='application/pdf')content.push({type:'document',source:{type:'base64',media_type:'application/pdf',data:f.data},title:f.name});
      else if(['image/jpeg','image/png','image/gif','image/webp'].includes(f.mime))content.push({type:'image',source:{type:'base64',media_type:f.mime,data:f.data}});
    }
    content.push({type:'text',text:prefix,cache_control:{type:'ephemeral'}});
    content.push({type:'text',text:rest});
    const body={model:cfg.anthropic.model,max_tokens:o.maxOutput||3000,messages:[{role:'user',content}],tools:[{name:'submit_form_fields',description:'Gibt ausschließlich die ausgefüllten Formularfelder als strukturiertes JSON zurück.',input_schema:schema}],tool_choice:{type:'tool',name:'submit_form_fields'}};if(cfg._webSearch){body.tools=[{type:'web_search_20250305',name:'web_search',max_uses:5}];body.tool_choice={type:'auto'};}
    const r=await window.__aiFetch(cfg.anthropic.endpoint||'https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':cfg.anthropic.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify(body)});
    if(!r.ok)throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0,700)}`);
    const d=await r.json();if(cfg._webSearch){try{window.__aiRecordUsage&&window.__aiRecordUsage('anthropic',(d.usage&&(d.usage.input_tokens+d.usage.output_tokens))||0);}catch(_e){}var _at=(d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('').trim();try{var _ac=window.__aiFormatCitations(window.__aiAnthropicCitations(d));if(_ac)_at+=_ac;}catch(_e){}return {reply:_at};}
    const tool=(d.content||[]).find(x=>x.type==='tool_use'&&x.name==='submit_form_fields');
    if(tool?.input)return tool.input;
    return parseJSONAnswer((d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join(''));
  }
  try{return await send(cfg._supplementalNativeV45&&supp.length)}
  catch(e){
    if(cfg._supplementalNativeV45&&supp.length){console.warn('Anthropic-Dateiübertragung fehlgeschlagen; Wiederholung mit Textauszügen.',e);return await send(false)}
    throw e;
  }
};

// Sperre (Nutzerwunsch, wiederhergestellt): ist gar keine KI-Verbindung eingerichtet, oeffnet
// JEDE KI-Funktion das KI-Direktverbindungs-Menue, statt einen leeren/fehlerhaften Call
// abzusetzen. Zentraler Gate am aeussersten providerCall-Wrapper deckt alle KI-Aufrufe ab.
/* Auch global bereitgestellt (siehe unten): das Dokumente-Modul liegt in einer eigenen IIFE und
   kann die Funktion sonst nicht sehen. */
function aiConnectionConfigured(c){
  try{
    const base=(typeof ensureAIConfig==='function')?ensureAIConfig():(c||{});
    const mode=String((c&&c.routerMode)||(base&&base.routerMode)||'manual');
    const provs=ROUTER_PROVIDERS;
    const has=function(p){try{return aiProviderCredentialPresentRaw(p,(base&&base[p])||{})}catch(_e){return false}};
    if(mode==='auto')return provs.some(has);
    return has((c&&c.provider)||(base&&base.provider)||'openai');
  }catch(_e){return true;} // im Zweifel durchlassen, um keinen falschen Blocker zu erzeugen
}
/* Einheitliche Vorabpruefung fuer Bausteine, die VOR providerCall selbst entscheiden wollen.
   Liefert true, wenn eine KI-Verbindung eingerichtet ist; sonst false und oeffnet - genau wie
   der providerCall-Wrapper - zeitversetzt die Einrichtung, damit die eigene Fehleranzeige des
   Aufrufers nicht sofort ueberschrieben wird. */
window.__aiVerbindungBereit=function(){
  let c=null;try{c=(typeof ensureAIConfig==="function")?ensureAIConfig():null;}catch(_e){}
  let ok=false;try{ok=!!aiConnectionConfigured(c);}catch(_e){ok=!!c;}
  if(!ok&&!window.__aiGateOpening){
    window.__aiGateOpening=true;
    setTimeout(function(){window.__aiGateOpening=false;try{if(typeof showAISettings==="function")showAISettings()}catch(_e){}},0);
  }
  return ok;
};
try{window.aiConnectionConfigured=aiConnectionConfigured;}catch(_e){}
// Aeusserster providerCall-Wrapper: routet im Automatikmodus Anbieter+Modell und entfernt den
// Cache-Marker fuer Anbieter mit automatischem Praefix-Caching.
const basePipelineProviderCall=providerCall;
providerCall=async function(prompt,schema,c,files=[],phase='analysis',supplementalFiles){
  if(!aiConnectionConfigured(c)){
    // showAISettings() zeitversetzt oeffnen, damit die Fehlerbehandlung des Aufrufers das
    // Konfigurationsformular nicht ueberschreibt (es rendert nach dem synchronen catch).
    if(!window.__aiGateOpening){window.__aiGateOpening=true;setTimeout(function(){window.__aiGateOpening=false;try{if(typeof showAISettings==='function')showAISettings()}catch(_e){}try{if(typeof toast==='function')toast('Bitte zunächst die KI-Direktverbindung konfigurieren.')}catch(_e){}},0);}
    throw new Error('Keine KI-Verbindung eingerichtet. Bitte konfigurieren Sie die KI-Direktverbindung.');
  }
  let cfg=c;
  try{
    const base=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
    const routerOn=String((cfg&&cfg.routerMode)||(base&&base.routerMode)||'manual')==='auto';
    /* Internet-Recherche (Nutzerwunsch): der Chat setzt window.__aiWebSearchOnce vor providerCall.
       Im Automatikmodus wählt der Router dann nur recherchefähige Anbieter; im Manuell-Modus (oder
       wenn der geroutete Anbieter nicht suchen kann) wird für DIESEN Aufruf auf einen konfigurierten,
       recherchefähigen Anbieter (OpenAI/Anthropic/Gemini) gewechselt. */
    const _wsWant=!!window.__aiWebSearchOnce;try{window.__aiWebSearchOnce=false;}catch(_e){}
    if(routerOn&&!(cfg&&cfg._manualOverride)){
      const route=aiRouterDecide(cfg||base,phase,files,supplementalFiles,_wsWant);
      if(route&&route.provider){
        cfg=(typeof clone==='function')?clone(cfg||base):JSON.parse(JSON.stringify(cfg||base));
        cfg.provider=route.provider;
        if(route.model)cfg._routedModel=route.model;
        window.__aiLastRoute={provider:route.provider,model:route.model||'',phase,reason:route.reason,at:new Date().toISOString()};
        try{console.info('[KI-Router]',phase,'→',route.provider,route.model||'(Standardmodell)','·',route.reason)}catch(_e){}
      }
    }
    if(_wsWant){
      cfg=(typeof clone==='function')?clone(cfg||base):JSON.parse(JSON.stringify(cfg||base));
      const _canSearch=function(p){return p==='openai'||p==='anthropic'||p==='gemini';};
      /* Nutzerschalter (KI-Direktverbindung): kein automatischer Anbieterwechsel. Dann bleibt
         der gewaehlte Anbieter und die Recherche entfaellt fuer DIESEN Aufruf - bewusst still
         weiterlaufen statt abbrechen, damit die eigentliche Frage trotzdem beantwortet wird. */
      const _keinWechsel=!!((cfg&&cfg.noProviderSwitchOnSearch)||(base&&base.noProviderSwitchOnSearch));
      if(!_canSearch(cfg.provider)&&_keinWechsel){
        window.__aiLastRoute={provider:cfg.provider,model:'',phase,reason:'Internet-Recherche übersprungen – automatischer Anbieterwechsel ist abgeschaltet',at:new Date().toISOString()};
        try{console.info('[KI-Router]',phase,'· Recherche übersprungen (kein Anbieterwechsel gewünscht)')}catch(_e){}
      }
      else if(!_canSearch(cfg.provider)){
        let _alt=null;for(const _p of ['openai','anthropic','gemini']){try{if(baseKeyConfigured(_p)){_alt=_p;break;}}catch(_e){}}
        if(_alt){cfg.provider=_alt;delete cfg._routedModel;window.__aiLastRoute={provider:_alt,model:'',phase,reason:'Internet-Recherche → Wechsel auf recherchefähigen Anbieter',at:new Date().toISOString()};try{console.info('[KI-Router] Websuche →',_alt)}catch(_e){}}
      }
      if(_canSearch(cfg.provider))cfg._webSearch=true;
    }
  }catch(_e){/* Router ist optional - im Zweifel unveraendert weiterreichen */}
  if(typeof prompt==='string'&&prompt.includes(AI_CACHE_BREAK)&&String((cfg&&cfg.provider)||'')!=='anthropic'){
    prompt=prompt.split(AI_CACHE_BREAK).join('\n');
  }
  return basePipelineProviderCall(prompt,schema,cfg,files,phase,supplementalFiles);
};
})();
