
(function(){
  'use strict';
  /* Standard-Konto/-Kalender/-Aufgabenliste/-Mail-Ausgangskonto. Speicher wie fileNameStyle/downloadTarget:
     persönlich in bueroLocal.*, büroweit in office_json ui_prefs; persönlich hat Vorrang. */
  var SEP='';
  function bl(){return (window.bueroLocal=window.bueroLocal||{});}
  function up(){return window.__uiPrefs||{};}
  function norm(v){return (v&&typeof v==='object'&&v.calendarRef!=null&&v.calendarRef!=='')?{connectionId:v.connectionId||'',calendarRef:String(v.calendarRef)}:null;}
  window.__defaultCalendar=function(){return norm(bl().defaultCalendar)||norm(up().defaultCalendar);};
  window.__defaultTaskList=function(){return norm(bl().defaultTaskList)||norm(up().defaultTaskList);};
  window.__defaultFristCalendar=function(){return norm(bl().defaultFristCalendar)||norm(up().defaultFristCalendar)||window.__defaultCalendar();};
  window.__defaultFristTaskList=function(){return norm(bl().defaultFristTaskList)||norm(up().defaultFristTaskList)||window.__defaultTaskList();};
  /* Effektiv-Leser des Standard-Ausgangskontos - dieselbe Reihenfolge wie defaultAccountId()
     im Verfassen-Fenster, damit die Einstellungszeile zeigt, was dort wirklich gilt.
     Seit 27.08.2026 haengt die persoenliche Wahl am KONTO (MX.prefs), nicht mehr am Browser;
     bl().defaultSendAccount ist nur noch der Altwert, bis die Uebernahme ihn geholt hat. */
  window.__defaultSendAccount=function(){
    var z=window.__einstellungenVorgabe&&window.__einstellungenVorgabe('versand.standardkonto');
    if(z&&z.zwingend&&z.wert)return String(z.wert);
    try{var k=window.__mxNotify&&window.__mxNotify.standardkonto();if(k)return String(k);}catch(_e){}
    var e=bl().defaultSendAccount;if(e)return e;
    if(z&&z.wert)return String(z.wert);
    var v=up().defaultSendAccount;return v||'';};
  function saveBL(){try{if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();}catch(_e){}}
  function setLocal(key,conn,ref){var b=bl();if(ref!=null&&ref!=='')b[key]={connectionId:conn||'',calendarRef:String(ref)};else delete b[key];saveBL();}
  window.__setDefaultCalendar=function(conn,ref){setLocal('defaultCalendar',conn,ref);};
  window.__setDefaultTaskList=function(conn,ref){setLocal('defaultTaskList',conn,ref);};
  window.__setDefaultFristCalendar=function(conn,ref){setLocal('defaultFristCalendar',conn,ref);};
  window.__setDefaultFristTaskList=function(conn,ref){setLocal('defaultFristTaskList',conn,ref);};
  window.__setDefaultSendAccountLocal=function(v){var b=bl();if(v)b.defaultSendAccount=v;else delete b.defaultSendAccount;saveBL();};
  function putUi(mut){var data=Object.assign({},window.__uiPrefs||{});mut(data);return fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:data})}).then(function(r){if(r.ok){window.__uiPrefs=data;if(typeof toast==='function')toast('Büroweite Vorgabe gespeichert.');return true;}throw new Error('HTTP '+r.status);}).catch(function(){if(typeof toast==='function')toast('Speichern der Büro-Vorgabe fehlgeschlagen (nur Admin).');return false;});}
  window.__setDefaultCalendarAdmin=function(conn,ref){return putUi(function(d){if(ref!=null&&ref!=='')d.defaultCalendar={connectionId:conn||'',calendarRef:String(ref)};else delete d.defaultCalendar;});};
  window.__setDefaultTaskListAdmin=function(conn,ref){return putUi(function(d){if(ref!=null&&ref!=='')d.defaultTaskList={connectionId:conn||'',calendarRef:String(ref)};else delete d.defaultTaskList;});};
  window.__setDefaultFristCalendarAdmin=function(conn,ref){return putUi(function(d){if(ref!=null&&ref!=='')d.defaultFristCalendar={connectionId:conn||'',calendarRef:String(ref)};else delete d.defaultFristCalendar;});};
  window.__setDefaultFristTaskListAdmin=function(conn,ref){return putUi(function(d){if(ref!=null&&ref!=='')d.defaultFristTaskList={connectionId:conn||'',calendarRef:String(ref)};else delete d.defaultFristTaskList;});};
  window.__setDefaultSendAccountAdmin=function(v){return putUi(function(d){if(v)d.defaultSendAccount=v;else delete d.defaultSendAccount;});};
  function esc(x){return String(x==null?'':x).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  /* Optionen "Konto › Kalender/Liste" für die Einstellungs-Dropdowns (kind 'event'|'task'). */
  window.__defaultCalOptions=function(kind,sel,connsIn){
    kind=kind==='task'?'task':'event';
    var conns=connsIn||((typeof window.__calConnList==='function')?(window.__calConnList()||[]):[]);
    var selC=(sel&&sel.connectionId)||'',selR=(sel&&sel.calendarRef)||'';
    var out='<option value="">— keine Vorgabe —</option>';
    conns.forEach(function(cn){
      (cn.calendars||[]).filter(function(c){return c.kind===kind;}).forEach(function(c){
        var val=esc(JSON.stringify({c:cn.id||'',r:c.remoteId||''}));
        var isSel=(String(cn.id||'')===String(selC))&&(String(c.remoteId||'')===String(selR));
        out+='<option value="'+val+'"'+(isSel?' selected':'')+'>'+esc((cn.label||cn.email||'Konto')+' › '+(c.name||'(ohne Name)'))+'</option>';
      });
    });
    return out;
  };
  window.__splitCalVal=function(v){try{var o=JSON.parse(v);return {connectionId:o.c||'',calendarRef:o.r||''};}catch(_e){return {connectionId:'',calendarRef:String(v||'')};}};
  /* ===== KI-Zusatzfunktionen: Reasoning-Effort, Token-Zählung, Websuche-Quellen ===== */
  window.__aiEffortFromMode=function(cfg){var m=(cfg&&cfg.performanceMode)||'balanced';return m==='quick'?'low':(m==='quality'?'high':'medium');};
  window.__aiRecordUsage=function(prov,usage,model){try{var o={provider:prov||'',model:model||'',at:Date.now()};if(usage&&typeof usage==='object'){o.input=Number(usage.input_tokens||usage.prompt_tokens||usage.input||0)||0;o.output=Number(usage.output_tokens||usage.completion_tokens||usage.output||0)||0;o.total=Number(usage.total_tokens||usage.total||(o.input+o.output))||0;o.estimated=!!usage.estimated;}else{o.total=Number(usage)||0;o.input=0;o.output=0;}if(o.total){window.__aiLastUsage=o;var T=window.__aiUsageTotal||(window.__aiUsageTotal={calls:0,tokens:0,input:0,output:0});T.calls++;T.tokens+=o.total;T.input+=o.input||0;T.output+=o.output||0;}}catch(_e){}};
  window.__aiFormatCitations=function(list){if(!list||!list.length)return '';var seen={},out=[];list.forEach(function(c){var u=c&&c.url;if(!u||seen[u])return;seen[u]=1;out.push(out.length+1+'. '+(c.title||u)+' — '+u);});return out.length?('\n\nQuellen:\n'+out.join('\n')):'';};
  window.__aiOpenAICitations=function(data){var out=[];((data&&data.output)||[]).forEach(function(x){((x&&x.content)||[]).forEach(function(ct){((ct&&ct.annotations)||[]).forEach(function(a){if(a&&a.url)out.push({url:a.url,title:a.title||''});});});});return out;};
  window.__aiAnthropicCitations=function(d){var out=[];((d&&d.content)||[]).forEach(function(x){((x&&x.citations)||[]).forEach(function(c){if(c&&(c.url||c.source))out.push({url:c.url||c.source,title:c.title||''});});});return out;};
  window.__aiGeminiCitations=function(d){var out=[];var gm=d&&d.candidates&&d.candidates[0]&&d.candidates[0].groundingMetadata;((gm&&gm.groundingChunks)||[]).forEach(function(ch){var w=ch&&ch.web;if(w&&w.uri)out.push({url:w.uri,title:w.title||''});});return out;};
  window.__aiIsImage=function(f){return !!(f&&((f.mime&&/^image\//i.test(f.mime))||(f.name&&/\.(png|jpe?g|gif|webp|bmp|tiff?)$/i.test(f.name))));};
})();
