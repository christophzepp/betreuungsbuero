
(function(){
  'use strict';
  /* Nutzerwunsch 2026-07-20: (1) Token-/Kosten-Anzeige je KI-Antwort, (2) Live-Streaming auch in
     den Mail-KI-Chats, (3) Bürodaten-Kontext für die Mail-Chats (umfassendere Antworten). */

  /* ---------- Token-/Kosten-Anzeige ---------- */
  // Grobe Richtpreise in USD je 1 Mio Tokens [Eingabe, Ausgabe] (Standardmodelle) - reine Schaetzung.
  var AI_PRICES={ openai:[0.15,0.60], anthropic:[3,15], gemini:[0.10,0.40], ionos:[0,0], ollama:[0,0] };
  var USD_EUR=0.92;
  window.__aiUsageLine=function(u){
    u=u||window.__aiLastUsage; if(!u||!u.total)return '';
    var line=(u.estimated?'ca. ':'')+Number(u.total).toLocaleString('de-DE')+' Tokens';
    if(u.provider)line+=' · '+u.provider;
    var pr=AI_PRICES[u.provider];
    if(pr&&(pr[0]||pr[1])){
      var usd=(u.input&&u.output)?(u.input/1e6*pr[0]+u.output/1e6*pr[1]):(u.total/1e6*((pr[0]+pr[1])/2));
      var eur=usd*USD_EUR;
      if(eur>0)line+=' · ≈ '+(eur<0.01?'<0,01':eur.toFixed(eur<1?3:2).replace('.',','))+' €';
    }
    return line;
  };
  window.__aiUsageLineFresh=function(maxAgeMs){
    try{
      var u=window.__aiLastUsage;
      if(!u||!u.total)return '';
      if(maxAgeMs&&u.at&&Date.now()-u.at>maxAgeMs)return '';
      return window.__aiUsageLine(u);
    }catch(_e){return ''}
  };
  // Momentaufnahme der zuletzt gemessenen Nutzung als String (an eine Nachricht heften).
  window.__aiUsageSnapshot=function(){ try{return window.__aiUsageLine(window.__aiLastUsage);}catch(_e){return '';} };

  /* ---------- Generische Live-Streaming-Blase (fuer alle Chats, auch Pop-out-Fenster) ---------- */
  window.__aiChatStream=function(getContainer, opts){
    opts=opts||{};
    var bubble=null, container=null, cls=opts.bubbleClass||'ai-msg assistant';
    window.__aiStreamReplyField=('replyField' in opts)?opts.replyField:'reply';
    window.__aiStreamOnDelta=function(chunk){
      try{
        if(!container) container=(typeof getContainer==='function')?getContainer():getContainer;
        if(!container)return;
        if(!bubble){ bubble=(container.ownerDocument||document).createElement('div'); bubble.className=cls; bubble.setAttribute('data-ai-streaming','1'); container.appendChild(bubble); }
        bubble.textContent += chunk;
        container.scrollTop=container.scrollHeight;
      }catch(_e){}
    };
    return { done:function(){ try{ if(bubble&&bubble.parentNode)bubble.parentNode.removeChild(bubble); }catch(_e){} window.__aiStreamOnDelta=null; window.__aiStreamReplyField=null; } };
  };

  /* ---------- Buero-Kontext fuer die Mail-KI-Chats ----------
     mxAiPrompt/mxReadAiPrompt sind synchron; daher wird der Kontext vorab async in einen Cache
     geladen (window.__aiEnsureOfficeContext, kurz vor dem providerCall) und synchron gelesen
     (window.__aiOfficeContext). */
  var _oc={str:'',at:0,busy:null};
  function fmtProfile(p){
    if(!p||typeof p!=='object')return '';
    var q={}; Object.keys(p).forEach(function(k){ if(/logo|dataurl|base64|hash/i.test(k))return; var v=p[k]; if(v==null||v==='')return; if(typeof v==='object')return; q[k]=v; });
    var j=''; try{ j=JSON.stringify(q); }catch(_e){ j=''; }
    return j&&j!=='{}'?('BÜROSTAMMDATEN: '+j.slice(0,900)):'';
  }
  window.__aiEnsureOfficeContext=async function(force){
    try{
      if(!force && _oc.str && (Date.now()-_oc.at)<90000) return _oc.str;
      if(_oc.busy) return await _oc.busy;
      _oc.busy=(async function(){
        var parts=[];
        try{ var prof=(window.__officeProfile&&window.__officeProfile.fetchProfile)?await window.__officeProfile.fetchProfile():null; var pf=fmtProfile(prof); if(pf)parts.push(pf); }catch(_e){}
        try{
          if(typeof window.__baBueroContacts==='function'){
            var bc=(await window.__baBueroContacts())||[];
            var lines=bc.map(function(c){
              var nm=[c.firstName,c.lastName].filter(Boolean).join(' ')||c.institution||'';
              if(!nm)return null;
              return '- '+nm+(c.role?' ('+c.role+')':'')+((c.institution&&nm!==c.institution)?' – '+c.institution:'')+(c.email?' · '+c.email:'')+(c.phone?' · '+c.phone:'')+(c.city?' · '+c.city:'');
            }).filter(Boolean);
            if(lines.length)parts.push('BÜRO-ADRESSBUCH ('+lines.length+' Kontakte):\n'+lines.slice(0,120).join('\n')+(lines.length>120?('\n… ('+(lines.length-120)+' weitere)'):''));
          }
        }catch(_e){}
        try{
          var reg=window.caseRegistry||[];
          var cl=reg.map(function(e){
            var lbl=e.label||''; if(!lbl&&window.caseLabelOf&&e.state){ try{lbl=window.caseLabelOf(e.state)||'';}catch(_x){} }
            if(!lbl)return null;
            return '- '+lbl+(e.fileNumber?' · Az. '+e.fileNumber:'');
          }).filter(Boolean);
          if(cl.length)parts.push('BETREUTE FÄLLE DES BÜROS ('+cl.length+'):\n'+cl.slice(0,200).join('\n')+(cl.length>200?('\n… ('+(cl.length-200)+' weitere)'):''));
        }catch(_e){}
        _oc={str:parts.join('\n\n'),at:Date.now(),busy:null};
        return _oc.str;
      })();
      return await _oc.busy;
    }catch(_e){ _oc.busy=null; return _oc.str||''; }
  };
  window.__aiCompactData=function(obj,opts){
    opts=opts||{};var maxStr=opts.maxStr||3500,maxArr=opts.maxArr||60;
    function walk(v,d){
      if(v==null)return v;
      if(typeof v==='string'){ if(/^data:[a-z0-9;+/.\-]*,/i.test(v))return '[Datei/Bild ausgelassen]'; return v.length>maxStr?(v.slice(0,maxStr)+' … [gekürzt]'):v; }
      if(typeof v!=='object')return v;
      if(d>7)return null;
      if(Array.isArray(v)){var a=v,note=null;if(a.length>maxArr){note='[… '+(a.length-maxArr)+' ältere ausgelassen]';a=a.slice(-maxArr);}var o=a.map(function(x){return walk(x,d+1);});if(note)o.unshift(note);return o;}
      var r={};for(var k in v){if(!Object.prototype.hasOwnProperty.call(v,k))continue;
        if(/(^|_)(photo|logo|logodataurl|dataurl|datauri|filedata|bytes|thumbnail|avatar|base64)$/i.test(k)){if(v[k])r[k]='[Datei/Bild ausgelassen]';continue;}
        r[k]=walk(v[k],d+1);}
      return r;
    }
    try{return JSON.stringify(walk(obj,0));}catch(_e){try{return JSON.stringify(obj);}catch(_e2){return '{}';}}
  };
  window.__aiSortModels=function(models){
    function gen(id){var m=String(id||'').toLowerCase().replace(/^models\//,'');var n=m.match(/(\d+(?:\.\d+)?)/);return n?parseFloat(n[1]):0;}
    try{return (models||[]).slice().sort(function(a,b){var ga=gen(a),gb=gen(b);if(gb!==ga)return gb-ga;return String(a).localeCompare(String(b));});}catch(_e){return models||[];}
  };
  window.__aiOfficeContext=function(){
    var t=_oc.str||''; if(!t)return '';
    return '\n\n=== BÜRO-GESAMTBILD (büroweite Daten – nur zur Einordnung, erfinde nichts) ===\n'+t;
  };
})();
