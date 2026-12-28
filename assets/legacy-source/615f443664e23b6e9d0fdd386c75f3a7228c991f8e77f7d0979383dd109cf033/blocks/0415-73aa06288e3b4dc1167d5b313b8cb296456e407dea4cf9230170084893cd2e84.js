
/* Dokumenten-KI-Chat: neue Hülle im cc2-Stil. Überschreibt bewusst NUR die beiden Markup-Bauer
   (prepareDirectAI = Startbildschirm, aiWorkbenchHTML = Arbeitsdialog) – die gesamte Ablauflogik
   (runDirectAI, aiSetStage, askNextAIQuestion, submitAIInterviewAnswer …) bleibt unangetastet und
   findet ihre gewohnten Element-IDs weiterhin vor. */
(function(){
  'use strict';
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  var IC={
    spark:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3l1.9 4.7L18.6 9.6l-4.7 1.9L12 16.2l-1.9-4.7L5.4 9.6l4.7-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>',
    doc:'<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    sun:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/></svg>',
    dots:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>',
    send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 12l14-7-6 14-2.5-5.5z"/><path d="M10.5 13.5L19 5"/></svg>',
    skip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 5l9 7-9 7z"/><path d="M18 5v14"/></svg>',
    clip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 11l-8.5 8.5a4.5 4.5 0 01-6.4-6.4L13 4.8a3 3 0 014.2 4.2l-8.3 8.3a1.5 1.5 0 01-2.1-2.1l7.8-7.8"/></svg>',
    mic:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/></svg>',
    check:'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 12.5l5 5L20 6.5"/></svg>',
    up:'<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 16V4M8 8l4-4 4 4"/><path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>',
    shield:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l7 3v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6z"/></svg>',
    save:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg>',
    form:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9 5h9v14H6V8z"/><path d="M9 5V8H6"/></svg>'
  };
  var STEPS=[[1,'Analyse'],[2,'Formulierung'],[3,'Prüfung'],[4,'Interview'],[5,'Abschluss']];

  function docLabel(){
    try{var def=(typeof REPORTS!=='undefined'&&typeof currentReport!=='undefined')?REPORTS.find(function(r){return r.id===currentReport;}):null;return (def&&def.title)||'Dokument';}catch(_e){return 'Dokument';}
  }
  function barHTML(withTools){
    var t='<div class="dc2-bar"><span class="cc2-spark">'+IC.spark+'</span>'
      +'<span class="cc2-titletxt">KI-Dokumentenassistent</span>'
      +'<span class="dc2-chip">'+IC.doc+'<span class="lbl">'+esc(docLabel())+'</span></span>'
      +'<span class="cc2-grow"></span>';
    if(withTools){
      t+='<span class="cc2-tok" id="aiWorkTok"></span>'
        +'<button type="button" class="cc2-icon" title="Hell/Dunkel umschalten" onclick="window.__docChatTheme()">'+IC.sun+'</button>'
        +'<button type="button" class="cc2-icon" title="Weitere Aktionen" onclick="window.__docChatMore(event)">'+IC.dots+'</button>';
    }
    t+='<button type="button" class="cc2-icon" title="Schließen" onclick="closeModal()">'+IC.x+'</button></div>';
    return t;
  }
  function stepsHTML(){
    var row=STEPS.map(function(s,i){
      return (i?'<span class="dc2-sep"></span>':'')
        +'<span class="ai-stage-chip dc2-step'+(s[0]===1?' active':'')+'" data-stage="'+s[0]+'"><i>'+s[0]+'</i>'+esc(s[1])+'</span>';
    }).join('');
    return '<div class="dc2-steps"><div class="dc2-track"><div id="aiWorkProgress" class="dc2-fill"></div></div>'
      +'<div class="dc2-steprow">'+row+'<span class="cc2-grow"></span><span id="aiWorkCounter" class="dc2-counter">Vorbereitung</span></div></div>';
  }

  /* ---------- Startbildschirm ---------- */
  window.prepareDirectAI=function(){
    var c=ensureAIConfig(),p=c.provider;
    if(!aiProviderKeyConfigured(p)){showAISettings();toast('Bitte zunächst den Zugang konfigurieren.');return}
    var qs=openQuestions();
    if(!qs.length){toast('Für dieses Formular sind derzeit keine offenen KI-Felder vorhanden.');return}
    aiPreflightSupplementalFilesV45=[];
    var master=window.__wbVorhanden('master'),address=window.__wbVorhanden('address'),
        sendFiles=c.sendOriginalExcel&&['openai','gemini'].indexOf(p)>=0;
    var li=function(t){return '<li>'+IC.check+'<span>'+t+'</span></li>';};
    var items=li(esc(String(qs.length))+' offene Formularangabe(n)')
      +li('Aktuelle Falldaten und vorhandene Formulareingaben')
      +li('Falldokumentation im Berichtszeitraum')
      +li('Interne KI-Stichpunkte und bevorzugter Vorbericht')
      +li(sendFiles?((master||address)?'Originale Excel-Dateien werden mitgesendet.':'Originaldateien sind nicht mehr im Browser verfügbar; es werden die extrahierten Inhalte gesendet.'):'Die lokal extrahierten Inhalte der Excel-Dateien werden gesendet.');
    document.getElementById('modalTitle').textContent='KI-Dokumentenassistent';
    document.getElementById('modalBody').innerHTML='<div class="dc2">'+barHTML(false)
      +'<div class="dc2-body">'
      +'<p class="dc2-intro">Der Assistent liest das Formular, füllt alle sicher ableitbaren Angaben selbst aus und fragt anschließend nur die verbleibenden Punkte bei dir nach. Du kannst knapp antworten – die fachliche Formulierung übernimmt die KI.</p>'
      +'<div class="dc2-cards">'
        +'<div class="dc2-card"><span class="n">'+esc(String(qs.length))+'</span><span class="l">offene Angaben</span></div>'
        +'<div class="dc2-card"><span class="n">'+esc(providerLabel(p))+'</span><span class="l">Anbieter</span></div>'
        +'<div class="dc2-card"><span class="n">'+esc(docLabel())+'</span><span class="l">Dokument</span></div>'
      +'</div>'
      +'<div class="dc2-sec-t">Was an den Anbieter gesendet wird</div><ul class="dc2-send-list">'+items+'</ul>'
      +'<div id="aiPreflightDropV45" class="dc2-drop" ondragover="event.preventDefault();this.classList.add(\'dragover\')" ondragleave="this.classList.remove(\'dragover\')" ondrop="aiDropPreflightV45(event)">'
        +'<div class="dc2-drop-head"><span class="ic">'+IC.up+'</span><span class="tx"><strong>Zusätzliche Unterlagen (optional)</strong>'
        +'<small>Office-Dokumente, PDF, Bilder und Textdateien hier ablegen oder auswählen. Moderne Office-Dateien werden zusätzlich lokal in Text umgewandelt. Maximal '+AI_SUPP_MAX_FILES_V45+' Dateien, zusammen '+aiHumanBytesV45(AI_SUPP_MAX_TOTAL_BYTES_V45)+'.</small></span>'
        +'<button type="button" class="dc2-pill" onclick="document.getElementById(\'aiPreflightInputV45\').click()">'+IC.clip+'Dateien auswählen</button></div>'
        +'<input id="aiPreflightInputV45" type="file" multiple hidden onchange="aiHandlePreflightFilesV45(this.files)">'
        +'<div id="aiPreflightFileListV45" class="ai-file-list"><div class="ai-file-empty">Noch keine zusätzlichen Unterlagen ausgewählt.</div></div>'
      +'</div>'
      +'<div class="dc2-warn">'+IC.shield+'<span>Dabei können besonders schützenswerte Betreuungs-, Gesundheits-, Vermögens- oder Sozialdaten an den ausgewählten Anbieter übertragen werden.</span></div>'
      +'</div>'
      +'<div class="dc2-foot"><button id="aiStartWorkflowV45" class="btn" onclick="runDirectAI()">KI-Arbeitsdialog starten</button>'
      +'<button class="btn secondary" onclick="closeModal()">Abbrechen</button></div>'
      +'</div>';
    document.getElementById('modal').classList.remove('hidden');
  };

  /* ---------- Arbeitsdialog ---------- */
  window.__docChatResolveTheme=function(){
    var H=window.__AIChatTheme;
    var theme=H
      ?H.initial('docAiChatTheme','dark',document)
      :(document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light');
    window.__docChatDark=theme==='dark';
    return theme;
  };
  window.aiWorkbenchHTML=function(){
    var sv=false; try{sv=!!(window.__aiVoiceSupported&&window.__aiVoiceSupported());}catch(_e){}
    var _docChatTheme=window.__docChatResolveTheme();
    return '<div class="dc2 dc2-work'+(window.__docChatDark?' dc2-dark':'')+'" data-ai-chat-theme="'+_docChatTheme+'">'
      +barHTML(true)
      +'<div class="cc2-pop dc2-more" id="aiDocMore" hidden style="top:44px;right:4px">'
        +'<button type="button" class="cc2-mi" onclick="document.getElementById(\'aiSessionInputV45\').click();window.__docChatCloseMenus()"><span class="ci">'+IC.clip+'</span>Unterlagen hinzufügen</button>'
        +'<button type="button" class="cc2-mi" onclick="downloadAIWorkflowPackage();window.__docChatCloseMenus()"><span class="ci">'+IC.save+'</span>JSON &amp; Protokoll sichern</button>'
        +'<hr>'
        +'<button type="button" class="cc2-mi" onclick="finishAIInterview();window.__docChatCloseMenus()"><span class="ci">'+IC.form+'</span>Zum Formular</button>'
      +'</div>'
      +stepsHTML()
      +'<input id="aiSessionInputV45" type="file" multiple hidden onchange="aiHandleSessionFilesV45(this.files)">'
      +'<div id="aiSessionFilesV45" class="ai-session-files"></div>'
      +'<div class="dc2-main">'
        +'<section class="dc2-panel dc2-activity"><div class="dc2-panel-t">Arbeitsstand</div>'
        +'<div id="aiActivityLog" class="ai-activity-log dc2-timeline"></div></section>'
        +'<section class="dc2-panel dc2-chat"><div class="dc2-panel-t">Gespräch &amp; Rückfragen</div>'
        +'<div id="aiChatLog" class="ai-chat-log dc2-log"></div>'
        +'<div id="aiChatControls" class="dc2-composer" aria-disabled="true">'
          +'<div class="cc2-inputrow">'
            +'<textarea id="aiChatInput" rows="1" placeholder="Die KI bereitet die Rückfragen vor …" disabled onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();submitAIInterviewAnswer()}"></textarea>'
            +(sv?'<button type="button" class="cc2-cbtn" title="Diktat (Spracheingabe)" onclick="window.__aiVoiceWork&&window.__aiVoiceWork(this)">'+IC.mic+'</button>':'')
            +'<button type="button" class="cc2-cbtn" title="Unterlagen hinzufügen" onclick="document.getElementById(\'aiSessionInputV45\').click()">'+IC.clip+'</button>'
            +'<button type="button" class="cc2-cbtn" id="aiChatSkip" title="Diese Frage überspringen" onclick="skipAIQuestion()" disabled>'+IC.skip+'</button>'
            +'<button type="button" class="cc2-cbtn cc2-send" id="aiChatSend" title="Antwort senden" onclick="submitAIInterviewAnswer()" disabled>'+IC.send+'</button>'
          +'</div>'
          +'<div class="cc2-subrow"><span>Enter sendet · Umschalt+Enter für neue Zeile</span><span class="cc2-grow"></span>'
          /* Internet-Recherche - identisch zum Fall-Chat (.cc2-ws, setzt eine Merker-Variable;
             gearmt wird die Einmal-Flagge __aiWebSearchOnce im providerCall-Vorschalter unten). */
          +'<label class="cc2-ws" title="Internetrecherche für diesen Dialog (wechselt auf einen recherchefähigen Anbieter)"><input type="checkbox" id="docChatWebToggle"'+(window.__docChatWebSearch?' checked':'')+' onchange="window.__docChatWebSearch=this.checked"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18"/></svg><span>Internetrecherche</span></label>'
          +'<span style="color:#93a4b3;font-size:11px">Schützenswerte Daten können an den Anbieter übertragen werden.</span></div>'
        +'</div></section>'
      +'</div>'
      +'<div class="dc2-foot"><span class="cc2-grow"></span>'
      +'<button id="aiExportBtn" class="btn light hidden" onclick="downloadAIWorkflowPackage()">JSON &amp; Protokoll sichern</button>'
      +'<button id="aiFinishBtn" class="btn hidden" onclick="finishAIInterview()">Zum Formular</button></div>'
      +'</div>';
  };

  /* ---------- Komfort ---------- */
  window.__docChatDark=false;
  window.__docChatTheme=function(){
    var el=document.querySelector('.dc2-work');if(!el)return;
    var theme=el.classList.contains('dc2-dark')?'light':'dark';
    var H=window.__AIChatTheme;
    window.__docChatDark=theme==='dark';
    if(H){
      H.apply(el,'dc2-dark',theme);
      H.save('docAiChatTheme',theme,'dark','light');
    }else{
      el.classList.toggle('dc2-dark',window.__docChatDark);
      el.setAttribute('data-ai-chat-theme',theme);
      try{localStorage.setItem('docAiChatTheme',theme);}catch(_e){}
    }
  };
  window.__docChatCloseMenus=function(){var m=document.getElementById('aiDocMore'); if(m)m.hidden=true;};
  window.__docChatMore=function(ev){
    if(ev)ev.stopPropagation();
    var m=document.getElementById('aiDocMore'); if(m)m.hidden=!m.hidden;
  };
  document.addEventListener('click',function(e){
    var m=document.getElementById('aiDocMore');
    if(m&&!m.hidden&&!m.contains(e.target)&&!(e.target.closest&&e.target.closest('[onclick*="__docChatMore"]')))m.hidden=true;
  });
  /* Eingabefeld wächst mit (wie im freien Chat) */
  document.addEventListener('input',function(e){
    var t=e.target;
    if(t&&t.id==='aiChatInput'){t.style.height='auto';t.style.height=Math.min(t.scrollHeight,150)+'px';}
  });
})();
/* Internetrecherche im Dokumentenchat (Nutzerwunsch, identisch zum Fall-Chat).
   Die Ablauflogik (runDirectAI, askNextAIQuestion, submitAIInterviewAnswer, finishAIInterview …)
   bleibt bewusst UNANGETASTET - stattdessen wird die Einmal-Flagge __aiWebSearchOnce direkt vor
   jedem providerCall gesetzt, solange der Dialog offen ist UND der Schalter an ist. Damit greift
   die Recherche in ALLEN Phasen (Analyse, Formulierung, Rückfragen, Abschluss), ohne dass ein
   anderer KI-Aufruf der App betroffen waere. Wrapper-Idiom wie beim Buero-Schluessel-Vorrang. */
if(typeof providerCall==='function'){
  const providerCallBeforeDocWebSearch=window.providerCall||providerCall;
  window.providerCall=async function(prompt,schema,c,files=[],phase='analysis',supplementalFiles){
    try{ if(window.__docChatWebSearch&&document.querySelector('.dc2'))window.__aiWebSearchOnce=true; }catch(_e){}
    return providerCallBeforeDocWebSearch(prompt,schema,c,files,phase,supplementalFiles);
  };
  try{providerCall=window.providerCall}catch(_e){}
}
