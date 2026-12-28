
(function(){
  'use strict';
  /* Streaming-Transport (Nutzerwunsch 2026-07-20): KI-Antworten erscheinen im Chat live, Wort fuer Wort.
     Spiegelt window.__aiFetch (direkter fetch zuerst; im Online-Modus Rueckfall auf /api/ai-relay mit
     stream:true), liefert aber die ROHE Antwort zurueck (nicht gepuffert), damit der SSE-Strom lesbar ist.
     Faellt der Strom aus, greift im Aufrufer stillschweigend der bisherige Nicht-Streaming-Weg. */
  window.__aiFetchStream=async function(url,opts){
    url=String(url||'').trim();opts=opts||{};try{if(window.__aiAbortSignal)opts.signal=window.__aiAbortSignal();}catch(_e){}
    try{ return {resp:await fetch(url,opts), via:'direct'}; }
    catch(err){
      const local=/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(url);
      if(local||(window.__appMode||'')!=='online')throw err;
      const relay=await fetch('/api/ai-relay',{method:'POST',signal:(window.__aiAbortSignal?window.__aiAbortSignal():undefined),credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:url,method:(opts.method||'GET'),headers:opts.headers||{},body:(typeof opts.body==='string')?opts.body:null,stream:true})});
      return {resp:relay, via:'relay'};
    }
  };
  /* Progressive Extraktion des "reply"-Feldes aus (noch unvollstaendigem) JSON, damit auch bei
     strukturierten Chat-Antworten (reply + Aktionen) der Antworttext live mitwachsen kann. */
  function extractReplySoFar(raw,field){
    field=field||'reply';const key='"'+field+'"';
    const m=raw.indexOf(key); if(m<0)return null;
    let i=m+key.length; while(i<raw.length&&raw[i]!==':')i++; i++;
    while(i<raw.length&&/\s/.test(raw[i]))i++;
    if(raw[i]!=='"')return ''; i++;
    let out='';
    while(i<raw.length){ const ch=raw[i];
      if(ch==='\\'){ const nx=raw[i+1]; if(nx===undefined)break;
        if(nx==='n')out+='\n';else if(nx==='t')out+='\t';else if(nx==='r')out+='\r';else if(nx==='"')out+='"';else if(nx==='\\')out+='\\';else if(nx==='/')out+='/';
        else if(nx==='u'){ if(i+5<raw.length){try{out+=String.fromCharCode(parseInt(raw.slice(i+2,i+6),16));}catch(_e){}i+=4;}else break; } else out+=nx;
        i+=2; continue; }
      if(ch==='"')break; out+=ch; i++;
    }
    return out;
  }
  function handleEvent(o,state,onDelta,replyField){
    if(!o||!o.type)return;
    if(o.type==='response.output_text.delta'&&typeof o.delta==='string'){
      state.raw+=o.delta;
      if(replyField){ const rep=extractReplySoFar(state.raw,replyField);
        if(rep!=null&&rep.length>state.shown.length){ const add=rep.slice(state.shown.length); state.shown=rep; try{onDelta&&onDelta(add);}catch(_e){} }
      }else{ try{onDelta&&onDelta(o.delta);}catch(_e){} }
    }else if(o.type==='response.completed'&&o.response){ state.completed=o.response;
      try{ const u=o.response.usage; state.usage=u&&(u.total_tokens||((u.input_tokens||0)+(u.output_tokens||0))); }catch(_e){}
    }
  }
  function drainSSE(buf,state,onDelta,replyField){
    let idx;
    while((idx=buf.indexOf('\n\n'))>=0){ const evt=buf.slice(0,idx); buf=buf.slice(idx+2);
      evt.split('\n').forEach(function(line){ line=line.replace(/\r$/,''); if(line.slice(0,5)==='data:'){ const js=line.slice(5).trim(); if(js&&js!=='[DONE]'){ try{ handleEvent(JSON.parse(js),state,onDelta,replyField);}catch(_e){} } } });
    }
    return buf;
  }
  /* Liest die (SSE-)Antwort von __aiFetchStream. Drei Wege:
     (a) echter SSE-Strom (direkt ODER durchgereichter Relay) -> inkrementell (Live-Effekt),
     (b) gepufferte Relay-JSON {status,contentType,body} mit SSE-Text im body -> auf einmal (korrekt, aber ohne Live),
     (c) sonst ok:false -> der Aufrufer nimmt den Nicht-Streaming-Weg.
     text ist IMMER der volle Rohtext (fuer parseJSONAnswer); shown dient nur der Live-Anzeige. */
  window.__aiConsumeOpenAIStream=async function(sr,onDelta,replyField){
    const resp=sr&&sr.resp; if(!resp)return {ok:false};
    const state={raw:'',shown:'',usage:null,completed:null};
    const ct=(resp.headers&&resp.headers.get&&(resp.headers.get('content-type')||''))||'';
    if(resp.ok&&/event-stream/i.test(ct)&&resp.body&&resp.body.getReader){
      const reader=resp.body.getReader(),dec=new TextDecoder(); let buf='';
      for(;;){ if(window.__aiAborted&&window.__aiAborted()){try{reader.cancel();}catch(_e){}break;} const rd=await reader.read(); if(rd.done)break; buf+=dec.decode(rd.value,{stream:true}); buf=drainSSE(buf,state,onDelta,replyField); }
      drainSSE(buf+'\n\n',state,onDelta,replyField);
      return {ok:true,text:state.raw,usage:state.usage,completed:state.completed};
    }
    let j=null; try{ j=await resp.json(); }catch(_e){ return {ok:false}; }
    if(j&&typeof j.status==='number'&&j.status>=200&&j.status<300&&typeof j.body==='string'){
      const body=j.body;
      if(/event-stream/i.test(j.contentType||'')||/"type"\s*:\s*"response\.output_text\.delta"/.test(body)||/^\s*data:/m.test(body)){
        drainSSE(body+'\n\n',state,onDelta,replyField);
        return {ok:true,text:state.raw,usage:state.usage,completed:state.completed};
      }
    }
    return {ok:false};
  };
})();
