
(function(){
  'use strict';
  var escA=function(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};

  /* ===== 1) Sicherer Markdown-Renderer (escape first, dann Whitelist) ===== */
  window.__aiMarkdown=function(src){
    if(src==null)return '';
    var text=String(src).replace(/\r\n?/g,'\n');
    var codes=[];
    text=text.replace(/```[ \t]*([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g,function(_,lang,body){codes.push('<pre class="ai-code"><code>'+escA(body.replace(/\n$/,''))+'</code></pre>');return ' CODE'+(codes.length-1)+' ';});
    var lines=text.split('\n'),out=[],i=0;
    function inl(s){
      s=escA(s);
      s=s.replace(/`([^`]+)`/g,function(_,c){return '<code>'+c+'</code>';});
      s=s.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
      s=s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,'$1<em>$2</em>');
      s=s.replace(/~~([^~]+)~~/g,'<del>$1</del>');
      s=s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,function(_,t,u){return '<a href="'+u.replace(/"/g,'%22')+'" target="_blank" rel="noopener noreferrer">'+t+'</a>';});
      return s;
    }
    while(i<lines.length){
      var ln=lines[i];
      if(/^CODE\d+$/.test(ln.trim())){out.push(ln.trim());i++;continue;}
      if(/^\s*$/.test(ln)){i++;continue;}
      var h=ln.match(/^(#{1,4})\s+(.*)$/);
      if(h){var lv=h[1].length+2;out.push('<h'+lv+'>'+inl(h[2])+'</h'+lv+'>');i++;continue;}
      if(/^\s*([-*_])\1\1+\s*$/.test(ln)){out.push('<hr>');i++;continue;}
      if(/^\s*\|.*\|\s*$/.test(ln)&&i+1<lines.length&&/^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i+1])&&/-/.test(lines[i+1])){
        var cel=function(r){return r.trim().replace(/^\||\|$/g,'').split('|').map(function(x){return x.trim();});};
        var head=cel(ln);i+=2;var rows=[];
        while(i<lines.length&&/^\s*\|.*\|\s*$/.test(lines[i])){rows.push(cel(lines[i]));i++;}
        out.push('<table class="ai-table"><thead><tr>'+head.map(function(c){return '<th>'+inl(c)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(r){return '<tr>'+r.map(function(c){return '<td>'+inl(c)+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table>');
        continue;
      }
      if(/^\s*>\s?/.test(ln)){var q=[];while(i<lines.length&&/^\s*>\s?/.test(lines[i])){q.push(lines[i].replace(/^\s*>\s?/,''));i++;}out.push('<blockquote>'+inl(q.join(' '))+'</blockquote>');continue;}
      if(/^\s*[-*+]\s+/.test(ln)){var it=[];while(i<lines.length&&/^\s*[-*+]\s+/.test(lines[i])){it.push('<li>'+inl(lines[i].replace(/^\s*[-*+]\s+/,''))+'</li>');i++;}out.push('<ul>'+it.join('')+'</ul>');continue;}
      if(/^\s*\d+[.)]\s+/.test(ln)){var oi=[];while(i<lines.length&&/^\s*\d+[.)]\s+/.test(lines[i])){oi.push('<li>'+inl(lines[i].replace(/^\s*\d+[.)]\s+/,''))+'</li>');i++;}out.push('<ol>'+oi.join('')+'</ol>');continue;}
      var para=[ln];i++;
      while(i<lines.length&&!/^\s*$/.test(lines[i])&&!/^\s*([-*+]\s|\d+[.)]\s|#{1,4}\s|>|\|)/.test(lines[i])&&!/^CODE/.test(lines[i].trim())){para.push(lines[i]);i++;}
      out.push('<p>'+inl(para.join(' '))+'</p>');
    }
    var html=out.join('');
    return '<div class="ai-md">'+html.replace(/CODE(\d+)/g,function(_,n){return codes[+n]||'';})+'</div>';
  };
  // Antwortinhalt rendern: Assistent -> Markdown, sonst reiner escapeter Text
  window.__aiRenderMsg=function(m){ return (m&&m.role==='assistant'&&!m.err)?window.__aiMarkdown(m.content):escA(m&&m.content); };

  /* ===== 2) Laufende Sitzungs-Summe ===== */
  window.__aiUsageTotalLine=function(){ var T=window.__aiUsageTotal; if(!T||!T.tokens)return ''; return 'Sitzung: '+Number(T.tokens).toLocaleString('de-DE')+' Tokens · '+T.calls+' Anfrage'+(T.calls===1?'':'n'); };

  /* ===== 3) Abbruch / Stopp ===== */
  window.__aiActiveRequest=null;
  window.__aiBeginRequest=function(){ var t={aborted:false}; try{t.ctrl=new AbortController();}catch(_e){t.ctrl=null;} window.__aiActiveRequest=t; return t; };
  window.__aiStopActive=function(){ var t=window.__aiActiveRequest; if(!t)return; t.aborted=true; try{t.ctrl&&t.ctrl.abort();}catch(_e){} };
  window.__aiEndRequest=function(t){ if(window.__aiActiveRequest===t||!t)window.__aiActiveRequest=null; };
  window.__aiAborted=function(){ return !!(window.__aiActiveRequest&&window.__aiActiveRequest.aborted); };
  window.__aiAbortSignal=function(){ var t=window.__aiActiveRequest; return (t&&t.ctrl)?t.ctrl.signal:undefined; };

  /* ===== 4) Prompt-/Schnellaktions-Bibliothek (kuratiert + persoenlich erweiterbar) ===== */
  var CURATED={
    case:['Fasse den aktuellen Stand des Falls in Stichpunkten zusammen.','Welche nächsten Schritte empfiehlst du?','Welche Fristen oder Termine sind offen oder kritisch?','Entwirf ein kurzes Schreiben an das Betreuungsgericht.','Worauf sollte ich bei diesem Fall rechtlich besonders achten?'],
    mail:['Schlage einen höflichen Antwortentwurf vor.','Formuliere meinen Entwurf höflicher und klarer.','Fasse dich kürzer und sachlicher.','Prüfe Rechtschreibung und Grammatik.','Formuliere den Entwurf förmlicher (an eine Behörde).'],
    mailRead:['Fasse die E-Mail kompakt zusammen: Kernaussagen, Anliegen des Absenders sowie alle genannten Beträge, Daten und Fristen als übersichtliche Liste.','Übersetze den vollständigen Inhalt der E-Mail ins Deutsche. Ist sie bereits auf Deutsch, übertrage sie zusätzlich in einfache, klar verständliche Sprache. Struktur und Bedeutung beibehalten.','Bewerte Priorität und Handlungsbedarf dieser E-Mail: Dringlichkeit (hoch/mittel/niedrig) mit kurzer Begründung, danach die konkreten nächsten Schritte für das Betreuungsbüro in sinnvoller Reihenfolge.','Prüfe, welche Einträge sich aus der E-Mail ergeben: Termin(e) mit Datum/Uhrzeit, Aufgabe(n), Frist(en) mit Stichtag und genehmigungspflichtige Vorgänge. Liste jeden Vorschlag mit den konkreten Feldwerten auf.','Welche Punkte bleiben offen oder unklar? Formuliere die konkreten Rückfragen, die wir dem Absender stellen sollten.','Analysiere den Ton der E-Mail (z. B. sachlich, fordernd, mahnend, freundlich), die Erwartungshaltung des Absenders und empfiehl Tonfall und Stil für unsere Antwort.'],
    dokRead:['Fasse alle aktivierten Dokumente zusammen und ordne die Kernaussagen nach Dokument.','Erstelle eine chronologische Übersicht aller genannten Ereignisse, Bescheide, Zahlungen, Termine und Fristen mit Quellen.','Vergleiche die aktivierten Dokumente und zeige Widersprüche, Änderungen und übereinstimmende Angaben.','Welche Aufgaben, Fristen und nächsten Schritte ergeben sich aus den aktivierten Dokumenten?','Liste alle genannten Personen, Stellen, Aktenzeichen, Beträge und Kontaktdaten dokumentweise auf.','Welche Angaben fehlen oder sind unklar? Formuliere konkrete Rückfragen und nenne jeweils das betroffene Dokument.']
  };
  window.__aiPromptOnpick=window.__aiPromptOnpick||{};
  function isCurated(kind,t){ return (CURATED[kind]||[]).indexOf(String(t||'').trim())>=0; }
  window.__aiPromptIsCurated=isCurated;
  function promptList(kind){
    var l=null;
    try{ l=(window.__uiPrefs&&window.__uiPrefs.aiPromptPresets&&window.__uiPrefs.aiPromptPresets[kind]); }catch(_e){}
    if(!Array.isArray(l)){ try{ l=(window.bueroLocal&&window.bueroLocal.aiPromptPresets&&window.bueroLocal.aiPromptPresets[kind]); }catch(_e){} }
    var cur=(CURATED[kind]||[]).slice();
    if(!Array.isArray(l)) return cur;
    var out=l.map(function(x){return String(x||'').trim();}).filter(Boolean);
    cur.forEach(function(c){ if(out.indexOf(c)<0) out.push(c); }); /* Software-Standard nie verlieren */
    return out;
  }
  window.__aiPromptPresets=function(kind){ return promptList(kind); };
  function putAiPrompts(kind,list){
    try{
      var pref=Object.assign({},window.__uiPrefs||{});
      pref.aiPromptPresets=Object.assign({},pref.aiPromptPresets||{});
      pref.aiPromptPresets[kind]=list;
      window.__uiPrefs=pref;
      fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:pref})}).then(function(r){if(r.ok)window.__uiPrefs=pref;}).catch(function(){});
    }catch(_e){}
    try{ if(!window.bueroLocal.aiPromptPresets)window.bueroLocal.aiPromptPresets={}; window.bueroLocal.aiPromptPresets[kind]=list; if(window.saveBueroLocal)window.saveBueroLocal(); }catch(_e){}
  }
  window.__aiPromptSaveList=function(kind,list){ list=(list||[]).map(function(x){return String(x||'').trim();}).filter(Boolean); putAiPrompts(kind,list); window.__aiPromptRerender&&window.__aiPromptRerender(kind); };
  window.__aiPromptMove=function(kind,i,dir){ var l=promptList(kind).slice(); var j=i+dir; if(j<0||j>=l.length)return; var t=l[i];l[i]=l[j];l[j]=t; window.__aiPromptSaveList(kind,l); };
  window.__aiPromptDelete=function(kind,i){ var l=promptList(kind).slice(); if(isCurated(kind,l[i]))return; l.splice(i,1); window.__aiPromptSaveList(kind,l); };
  window.__aiPromptRun=function(kind,i){ if(kind==='mailRead'&&document.querySelector('.mx-mobile-ai-view')){window.__mobileUI.closeSheet();window.__mxReadPick(kind,i);return} if(window.__aiPickPrompt)window.__aiPickPrompt(kind,i); var m=document.getElementById('aiPromptMgr_'+kind); if(m)m.hidden=true; };
  window.__aiPromptAdd=function(kind){ var inp=document.getElementById('aiPromptNew_'+kind); var t=inp?String(inp.value||'').trim():''; if(!t)return; var l=promptList(kind).slice(); if(l.indexOf(t)<0)l.push(t); window.__aiPromptSaveList(kind,l); if(inp)inp.value=''; };
  window.__aiAddPreset=function(kind){ window.__aiPromptToggleMgr(kind); };
  window.__aiPromptToggleMgr=function(kind,ev){ if(ev)ev.stopPropagation(); if(kind==='mailRead'&&document.querySelector('.mx-mobile-ai-view')&&window.__mxReadPromptManager){window.__mxReadPromptManager();return} var m=document.getElementById('aiPromptMgr_'+kind); if(!m)return; var op=m.hidden; document.querySelectorAll('.ai-pm-pop').forEach(function(e){e.hidden=true;}); if(op){m.innerHTML=window.__aiPromptMgrHTML(kind);m.hidden=false;} };
  window.__aiPromptMgrHTML=function(kind){
    var l=promptList(kind);
    var rows=l.map(function(t,i){ var cur=isCurated(kind,t); return '<div class="aipm-row"><span class="aipm-txt" title="Klicken zum Starten – '+escA(t)+'" onclick="window.__aiPromptRun(\''+kind+'\','+i+')">'+escA(t)+'</span>'
      +'<button type="button" class="aipm-b" title="Nach oben" '+(i===0?'disabled':'')+' onclick="window.__aiPromptMove(\''+kind+'\','+i+',-1)">↑</button>'
      +'<button type="button" class="aipm-b" title="Nach unten" '+(i===l.length-1?'disabled':'')+' onclick="window.__aiPromptMove(\''+kind+'\','+i+',1)">↓</button>'
      +(cur?'<span class="aipm-lock" title="Software-Standard – nicht löschbar"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" style="vertical-align:-2px"><rect x="4.5" y="11" width="15" height="9" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg></span>':'<button type="button" class="aipm-b del" title="Löschen" onclick="window.__aiPromptDelete(\''+kind+'\','+i+')">×</button>')
      +'</div>'; }).join('')||'<div class="aipm-empty">Noch keine Schnellprompts – unten einen hinzufügen.</div>';
    return '<div class="aipm-head">Schnellprompts verwalten<small>büroweit · Klick auf Text startet · <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" style="vertical-align:-2px"><rect x="4.5" y="11" width="15" height="9" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg> = Software-Standard</small></div>'
      +'<div class="aipm-list">'+rows+'</div>'
      +'<div class="aipm-add"><input type="text" id="aiPromptNew_'+kind+'" placeholder="Neuen Schnellprompt eingeben …" onkeydown="if(event.key===\'Enter\'){event.preventDefault();window.__aiPromptAdd(\''+kind+'\')}"><button type="button" onclick="window.__aiPromptAdd(\''+kind+'\')">Hinzufügen</button></div>';
  };
  window.__aiPromptChipsInner=function(kind,onpick){
    var list=promptList(kind).slice(0,5);
    var mobileMail=kind==='mailRead'&&document.documentElement.classList.contains('mobile-online-active');
    var chips=list.map(function(t,i){ return '<button type="button" class="pc" title="'+escA(t)+'" onclick="'+onpick+'(\''+kind+'\','+i+')">'+escA(mobileMail&&window.__mxReadQuickLabel?window.__mxReadQuickLabel(t):t.length>22?t.slice(0,20)+'…':t)+'</button>'; }).join('');
    return chips+'<button type="button" class="pc add" title="Schnellprompts verwalten (alle anzeigen, neu, sortieren)" onclick="window.__aiPromptToggleMgr(\''+kind+'\',event)">'+(mobileMail?'Verwalten':'＋')+'</button>';
  };
  window.__aiPromptRerender=function(kind){
    try{
      var c=document.getElementById('aiChips_'+kind);
      if(c){ var op=window.__aiPromptOnpick[kind]||'window.__aiPickPrompt'; c.innerHTML=window.__aiPromptChipsInner(kind,op); }
      var m=document.getElementById('aiPromptMgr_'+kind);
      if(m&&!m.hidden)m.innerHTML=window.__aiPromptMgrHTML(kind);
    }catch(_e){}
  };
  window.__aiPromptChipsHTML=function(kind,onpick){
    window.__aiPromptOnpick[kind]=onpick;
    return '<div class="ai-prompt-wrap"><div class="ai-prompt-chips" id="aiChips_'+kind+'">'+window.__aiPromptChipsInner(kind,onpick)+'</div><div class="ai-pm-pop" id="aiPromptMgr_'+kind+'" hidden></div></div>';
  };
  document.addEventListener('click',function(ev){
    var open=document.querySelector('.ai-pm-pop:not([hidden])'); if(!open)return;
    if(ev.target.closest&&(ev.target.closest('.ai-pm-pop')||ev.target.closest('.pc.add')))return;
    document.querySelectorAll('.ai-pm-pop:not([hidden])').forEach(function(e){e.hidden=true;});
  },true);

  /* ===== 5) Spracheingabe (Diktat) ===== */
  window.__aiVoiceSupported=function(){ return !!(window.SpeechRecognition||window.webkitSpeechRecognition); };
  var _rec=null,_recBtn=null;
  window.__aiVoiceToggle=function(inputId,btn){
    var SR=window.SpeechRecognition||window.webkitSpeechRecognition; if(!SR){try{if(typeof toast==='function')toast('Spracheingabe wird von diesem Browser nicht unterstützt.');}catch(_e){}return;}
    if(_rec){try{_rec.stop();}catch(_e){}return;}
    var inp=document.getElementById(inputId); if(!inp)return;
    _rec=new SR(); _rec.lang='de-DE'; _rec.interimResults=true; _rec.continuous=false; _recBtn=btn||null;
    if(_recBtn)_recBtn.classList.add('rec');
    var base=inp.value?(inp.value.replace(/\s+$/,'')+' '):'';
    _rec.onresult=function(e){ var t=''; for(var k=0;k<e.results.length;k++)t+=e.results[k][0].transcript; inp.value=base+t; };
    _rec.onerror=function(){};
    _rec.onend=function(){ if(_recBtn)_recBtn.classList.remove('rec'); _rec=null;_recBtn=null; try{inp.focus();}catch(_e){} };
    try{_rec.start();}catch(_e){_rec=null;if(btn)btn.classList.remove('rec');}
  };

  /* ===== 6) Antwort-Aktionen (Kopieren / Neu generieren / Feedback) über Chat-Bridges ===== */
  window.__aiChatBridge=window.__aiChatBridge||{};  // kind -> {msgs:fn->array, input:id, send:fn, rerender:fn}
  window.__aiMsgActionsHTML=function(kind,idx){
    var copyIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
    var regenIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><path d="M21 3v6h-6"></path></svg>';
    var saveIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"></path><path d="M12 10v6"></path><path d="m9 13 3 3 3-3"></path></svg>';
    var goodIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v12"></path><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h3l3.2-5.4a2 2 0 0 1 3.8 1.28Z"></path></svg>';
    var badIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 14V2"></path><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-3l-3.2 5.4a2 2 0 0 1-3.8-1.28Z"></path></svg>';
    return '<div class="ai-msg-tools">'
      +'<button type="button" class="ai-msg-tool" title="Antwort kopieren" onclick="window.__aiCopyMsg(\''+kind+'\','+idx+')">'+copyIcon+'<span>Kopieren</span></button>'
      +'<button type="button" class="ai-msg-tool" title="Antwort als Textdatei im Dokumentenspeicher ablegen" onclick="window.__aiSaveMsg(\''+kind+'\','+idx+')">'+saveIcon+'<span>Ablegen</span></button>'
      +'<button type="button" class="ai-msg-tool" title="Antwort neu generieren" onclick="window.__aiRegen(\''+kind+'\')">'+regenIcon+'<span>Neu</span></button>'
      +'<button type="button" class="ai-msg-tool ai-feedback-tool" title="Hilfreich" aria-label="Hilfreich" onclick="window.__aiFeedback(this,\''+kind+'\','+idx+',1)">'+goodIcon+'</button>'
      +'<button type="button" class="ai-msg-tool ai-feedback-tool" title="Nicht hilfreich" aria-label="Nicht hilfreich" onclick="window.__aiFeedback(this,\''+kind+'\','+idx+',-1)">'+badIcon+'</button>'
      +'</div>';
  };
  window.__aiCopyMsg=function(kind,idx){ try{ var b=window.__aiChatBridge[kind]; var m=b&&b.msgs()&&b.msgs()[idx]; if(!m)return; var txt=String(m.content||''); if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt); else {var ta=document.createElement('textarea');ta.value=txt;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');}catch(_e){}ta.remove();} if(typeof toast==='function')toast('Antwort kopiert.'); }catch(_e){} };
  window.__aiSaveMsg=async function(kind,idx){
    /* D28d: Antwort als .md-Datei in den Dokumentenspeicher (Picker aus dok-ablage-v1) */
    try{
      var b=window.__aiChatBridge[kind]; var m=b&&b.msgs()&&b.msgs()[idx]; if(!m)return;
      var txt=String(m.content||''); if(!txt.trim()){if(typeof toast==='function')toast('Die Antwort ist leer.');return;}
      var abl=window.__dokExportAblage;
      if(!abl){if(typeof toast==='function')toast('Der Dokumentenspeicher-Baustein ist nicht geladen.');return;}
      var d=new Date(),p2=function(x){return String(x).padStart(2,'0');};
      var name='KI-Antwort '+d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())+' '+p2(d.getHours())+'-'+p2(d.getMinutes())+'.md';
      var ziel=await abl.picker(name);
      if(!ziel)return;
      var b64=btoa(unescape(encodeURIComponent(txt)));
      await abl.hochladen(ziel.area,ziel.caseId,ziel.folderId||'',name,'text/markdown',b64);
      if(typeof toast==='function')toast('„'+name+'“ im Dokumentenspeicher abgelegt.');
    }catch(e){if(typeof toast==='function')toast('Ablegen fehlgeschlagen: '+((e&&e.message)||String(e)));}
  };
  window.__aiRegen=function(kind){
    try{
      var b=window.__aiChatBridge[kind]; if(!b)return; var msgs=b.msgs(); if(!msgs||!msgs.length)return;
      var lu=-1; for(var k=msgs.length-1;k>=0;k--){ if(msgs[k].role==='user'){lu=k;break;} }
      if(lu<0)return; var txt=msgs[lu].content;
      msgs.length=lu;                       // letzte Nutzerfrage + deren Antwort entfernen
      var inp=document.getElementById(b.input); if(inp)inp.value=txt;
      if(b.rerender)b.rerender();
      if(b.send)b.send();
    }catch(_e){}
  };
  window.__aiFeedback=function(btn,kind,idx,val){
    try{ var b=window.__aiChatBridge[kind]; var m=b&&b.msgs()&&b.msgs()[idx]; if(m)m._fb=val;
      if(btn&&btn.parentNode){ var bs=btn.parentNode.querySelectorAll('button'); bs.forEach(function(x){x.classList.remove('on','dn');}); btn.classList.add(val>0?'on':'dn'); }
    }catch(_e){}
  };
})();
