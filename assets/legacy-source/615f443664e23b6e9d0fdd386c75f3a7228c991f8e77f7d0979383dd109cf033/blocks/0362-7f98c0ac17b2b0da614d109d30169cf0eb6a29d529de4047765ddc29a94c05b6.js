
(function(){
  var LUPE='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';
  function $(id){return document.getElementById(id);}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function escAttr(s){return esc(s).replace(/`/g,'&#96;');}
  function curReport(){try{return (typeof currentReport!=='undefined')?currentReport:(window.currentReport||'');}catch(e){return window.currentReport||'';}}
  function b64(bytes){if(typeof bytesToBase64==='function')return bytesToBase64(bytes);var bin='',cs=0x8000;for(var i=0;i<bytes.length;i+=cs)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+cs));return btoa(bin);}
  function textToHtml(t){var s=String(t==null?'':t).replace(/\r\n/g,'\n').replace(/\s+$/,'');if(!s)return '';return s.split(/\n{2,}/).map(function(par){return '<p>'+esc(par).replace(/\n/g,'<br>')+'</p>';}).join('');}

  var __im=null;

  // --- 1) Wrapper um downloadPdfBytes: zuletzt exportierte PDF stashen (fuer "immer als Anlage") ---
  if(typeof window.downloadPdfBytes==='function' && !window.__dlPdfWrapV160){
    var _origDl=window.downloadPdfBytes;
    window.downloadPdfBytes=function(bytes,name){
      try{window.__lastExportedPdf={bytes:bytes,filename:name,reportId:curReport(),at:Date.now()};}catch(e){}
      return _origDl.apply(this,arguments);
    };
    window.__dlPdfWrapV160=true;
  }

  // --- Haupt-PDF ermitteln: Freidokument neu erzeugen (deterministisch), sonst zuletzt exportierte ---
  async function inlineMainPdf(reportId,entryFilename){
    try{
      if(reportId==='free_document' && typeof window.freeDocumentCreateRichPdf==='function'){
        var bytes=await window.freeDocumentCreateRichPdf(true);
        if(bytes && bytes.length){var nm=(entryFilename?String(entryFilename).replace(/\.(pdf|zip)$/i,''):'Dokument')+'.pdf';return {bytes:bytes,name:nm};}
      }
    }catch(e){console.warn('[mail-inline] PDF-Neuerzeugung fehlgeschlagen',e);}
    var last=window.__lastExportedPdf;
    if(last && last.bytes && last.bytes.length){
      var fresh=(Date.now()-(last.at||0))<180000;
      var sameReport=(!reportId || !last.reportId || last.reportId===reportId);
      if(fresh && sameReport)return {bytes:last.bytes,name:last.filename||((entryFilename||'Dokument')+'.pdf')};
    }
    return null;
  }

  function syncFromDom(){
    var st=__im;if(!st)return;
    if($('imailTo'))st.to=$('imailTo').value;
    if($('imailCc'))st.cc=$('imailCc').value;
    if($('imailBcc'))st.bcc=$('imailBcc').value;
    if($('imailSubject'))st.subject=$('imailSubject').value;
    if($('imailBody'))st.bodyHtml=$('imailBody').innerHTML;
  }

  function imFontOptions(){return (window.__richFontOptionsHTML?window.__richFontOptionsHTML():'<option value="">Schrift</option><option value="Arial">Arial</option><option value="Helvetica">Helvetica</option><option value="Times New Roman">Times New Roman</option><option value="Georgia">Georgia</option><option value="Verdana">Verdana</option><option value="Tahoma">Tahoma</option><option value="Courier New">Courier New</option>');}
  function tbtn(cmd,label,title){return '<button type="button" class="ime-tb" title="'+title+'" onmousedown="event.preventDefault()" onclick="window.__imRich(\''+cmd+'\')">'+label+'</button>';}
  function toolbarBtns(){
    /* 13.08.2026: Listen-, Link- und Formatloeschen-Schaltflaechen als Linien-Icons im Stil
       der uebrigen Software (stroke-SVG statt Emoji/Textzeichen); B/I/U/S bleiben als
       Buchstaben - das ist die etablierte Editor-Konvention. */
    var ulIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="4.5" cy="6" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.1" fill="currentColor" stroke="none"/><path d="M9 6h11M9 12h11M9 18h11"/></svg>';
    var olIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.6 5.2l1.4-.9v3.4M3.4 10.9c.5-.6 1.6-.7 2-.1.4.5-.1 1.1-.7 1.7l-1.4 1.2h2.3M3.5 16.6h1.4c.6 0 1 .4 1 .9s-.4.9-1 .9c.6 0 1 .4 1 .9s-.4.9-1 .9H3.5"/></svg>';
    var linkIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg>';
    var clearIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h12M10 5l-3.2 14"/><path d="M15.5 14.5l5 5M20.5 14.5l-5 5"/></svg>';
    return tbtn('bold','<b>B</b>','Fett')+tbtn('italic','<i>I</i>','Kursiv')+tbtn('underline','<u>U</u>','Unterstrichen')+tbtn('strikeThrough','<s>S</s>','Durchgestrichen')
      +'<span class="ime-tb-sep"></span>'
      +'<select class="ime-font-select" title="Schriftart" onmousedown="window.__imRememberFont()" onchange="window.__imFont(this.value);this.value=\'\'">'+imFontOptions()+'</select>'
      +'<span class="ime-tb-sep"></span>'
      +tbtn('insertUnorderedList',ulIco,'Aufz&auml;hlung')+tbtn('insertOrderedList',olIco,'Nummerierung')
      +'<button type="button" class="ime-tb" title="Link einf&uuml;gen" onmousedown="event.preventDefault()" onclick="window.__imLink()">'+linkIco+'</button>'
      +'<span class="ime-tb-sep"></span>'
      +tbtn('removeFormat',clearIco,'Formatierung entfernen');
  }
  function attRows(){
    var st=__im;if(!st)return '';
    if(!st.items.length)return '<div class="ime-att-empty">Keine Anlagen.</div>';
    return st.items.map(function(it){return '<label class="ime-att-row"><input type="checkbox" '+(it.selected?'checked':'')+' onchange="window.__imToggleAtt(\''+escAttr(it.id)+'\',this.checked)"><span class="ime-att-nm">'+esc(it.name)+(it.main?' <span class="ime-att-badge">Dokument</span>':'')+'</span>'+(it.bytes?'<span class="ime-att-sz">'+Math.round(it.bytes.length/1024)+' KB</span>':'')+'</label>';}).join('');
  }

  function renderInline(){
    var host=$('inlineMailEditor'),st=__im;if(!host||!st)return;
    if(st.sent){
      host.innerHTML='<div class="ime-head">Direkt per Mail senden</div><div class="ime-success"><strong>&#10003; Mail wurde gesendet</strong><div>An: '+esc(st.sentTo||st.to)+'</div><button type="button" class="btn light" onmousedown="event.preventDefault()" onclick="window.__imReset()">Weitere Mail verfassen</button></div>';
      return;
    }
    var dis=st.sending?'disabled':'';
    host.innerHTML=''
      +'<div class="ime-head">Direkt per Mail senden</div>'
      +'<div class="ime-subtitle">Sendet direkt aus dem B&uuml;ro-Postfach; das Men&uuml; bleibt offen.</div>'
      +(st.loading?'<div class="ime-loading">Anlagen und Textvorschlag werden geladen &hellip;</div>':'')
      +'<div class="ime-field"><label>An</label><div class="ime-inp"><input id="imailTo" value="'+escAttr(st.to||'')+'" placeholder="empfaenger@example.de"><button type="button" class="ime-pick" title="Aus Adressbuch w&auml;hlen" onmousedown="event.preventDefault()" onclick="window.__imPick(\'to\')">'+LUPE+'</button></div></div>'
      +'<div class="ime-field"><label>CC</label><div class="ime-inp"><input id="imailCc" value="'+escAttr(st.cc||'')+'" placeholder="optional"><button type="button" class="ime-pick" title="Aus Adressbuch w&auml;hlen" onmousedown="event.preventDefault()" onclick="window.__imPick(\'cc\')">'+LUPE+'</button></div></div>'
      +'<div class="ime-field"><label>BCC</label><div class="ime-inp"><input id="imailBcc" value="'+escAttr(st.bcc||'')+'" placeholder="optional"><button type="button" class="ime-pick" title="Aus Adressbuch w&auml;hlen" onmousedown="event.preventDefault()" onclick="window.__imPick(\'bcc\')">'+LUPE+'</button></div></div>'
      +'<div class="ime-field"><label>Betreff</label><input id="imailSubject" value="'+escAttr(st.subject||'')+'"></div>'
      +'<div class="ime-field"><label>Nachricht</label><div class="ime-rich"><div class="ime-toolbar">'+toolbarBtns()+'</div><div id="imailBody" class="ime-content" contenteditable="true" data-ph="Nachricht verfassen &hellip;">'+(st.bodyHtml||'')+'</div></div></div>'
      +'<div class="ime-field"><label>Anlagen</label><div id="imailAtt">'+attRows()+'</div><div style="margin-top:6px"><label class="btn light" style="cursor:pointer;font-size:12px">+ Datei hinzuf&uuml;gen<input type="file" multiple style="display:none" onchange="window.__imAddFiles(this)"></label><button type="button" class="btn light" style="font-size:12px;margin-left:8px" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,&quot;Als Anlage anhängen&quot;)">Aus Datei-Explorer</button></div></div>'
      +'<div class="ime-field" style="margin-top:6px"><label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-size:12px">'
      +'<input type="checkbox" id="imailPdfSchutz" '+(st.pdfSchutz?'checked':'')+' onchange="window.__imPdfSchutzToggle(this.checked)" style="width:auto"> PDF-Anh&auml;nge mit Kennwort sch&uuml;tzen</label>'
      +(st.pdfSchutz?('<div style="display:flex;gap:6px;margin-top:5px"><input id="imailPdfKennwort" type="text" value="'+escAttr(st.pdfKennwort||'')+'" placeholder="Kennwort f&uuml;r die PDF-Anh&auml;nge" oninput="window.__imPdfKennwortInput(this.value)" autocomplete="off" style="flex:1"><button type="button" class="btn light" style="font-size:12px;white-space:nowrap" onclick="window.__imPdfKennwortGenerieren()">Sicheres Kennwort</button></div>'
      +'<label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-size:12px;margin-top:6px"><input type="checkbox" id="imailPdfKennwortMail" '+(st.pdfKennwortMail!==false?'checked':'')+' onchange="window.__imPdfKennwortMailToggle(this.checked)" style="width:auto"> Kennwort zus&auml;tzlich per separater E-Mail an die Empf&auml;nger senden</label>'
      +'<div style="font-size:11px;color:#66737f;margin-top:3px">'+(st.pdfKennwortMail!==false?'Die Kennwort-E-Mail geht direkt nach der Dokument-E-Mail an dieselben Empf&auml;nger.':'Kennwort getrennt &uuml;bermitteln (z.&nbsp;B. telefonisch).')+' Es wird nirgends gespeichert.</div>'):'')
      +'</div>'
      +(st.error?'<div class="ime-error">'+esc(st.error)+'</div>':'')
      +'<div class="ime-actions"><button type="button" class="btn" id="imailSendBtn" style="margin-left:auto" onmousedown="event.preventDefault()" onclick="window.__imSend()" '+dis+'>'+(st.sending?'Wird gesendet &hellip;':'Senden')+'</button></div>';
  }

  async function initInlineAsync(){
    var st=__im;if(!st)return;
    // Standard-Text des Dokuments (aus dem i-Menue) + Signatur
    var bodyText='';
    try{if(typeof getExportOptions==='function'){var eo=getExportOptions(st.reportId);bodyText=String((eo&&eo.body)||'');}}catch(e){}
    var sig='';
    try{var sres=await fetch('/api/send-mail/signature',{credentials:'same-origin'});if(sres.ok)sig=String((await sres.json()).signature||'').replace(/\s+$/,'');}catch(e){}
    /* 13.08.2026: In den Mail-Einstellungen eingetippte <br>-Schreibweisen wuerden vom
       Escaping wortwoertlich angezeigt - vor der HTML-Wandlung in Zeilenumbrueche uebersetzen. */
    if(sig)sig=sig.replace(/<br\s*\/?>/gi,'\n');
    var bh=textToHtml(bodyText);
    if(sig)bh=(bh||'')+'<p></p>'+textToHtml(sig);
    st.bodyHtml=bh;
    // Anlagen: Haupt-PDF + Dokument-Anlagen
    var items=[];
    var main=await inlineMainPdf(st.reportId,st.entry&&st.entry.filename);
    if(main)items.push({id:'main',name:main.name,bytes:main.bytes,mimeType:'application/pdf',selected:true,main:true});
    try{
      if(typeof gatherMailEditorAttachments==='function'){
        var g=await gatherMailEditorAttachments(st.reportId,st.reportId==='accounting');
        (g||[]).forEach(function(a){if(main&&a.name===main.name)return;items.push({id:'att-'+items.length,name:a.name,bytes:a.bytes,mimeType:a.mimeType||'application/octet-stream',selected:true});});
      }
    }catch(e){}
    st.items=items;st.loading=false;
    renderInline();
  }

  function injectInlineMailEditor(){
    var modalBody=$('modalBody');if(!modalBody)return;
    var confirmBox=modalBody.querySelector('.phase4-confirm-box');if(!confirmBox)return; // nur der Sende-Dialog
    if(modalBody.querySelector('#inlineMailEditor'))return;
    // alten "Direkt per Mail senden"-Button (separater Modal) entfernen
    modalBody.querySelectorAll('.phase4-send-row-primary button').forEach(function(b){if(/openMailEditor/.test(b.getAttribute('onclick')||''))b.remove();});
    var smtpReady=!!(window.__officeCredentials&&window.__officeCredentials.smtpConfigured);
    if(!smtpReady)return;
    var entryId=null;try{entryId=(typeof phase4CurrentHistoryId!=='undefined')?phase4CurrentHistoryId:(window.phase4CurrentHistoryId||null);}catch(e){entryId=window.phase4CurrentHistoryId||null;}
    var entry=(typeof phase4Find==='function'&&entryId)?phase4Find(entryId):null;
    var host=document.createElement('div');host.id='inlineMailEditor';host.className='inline-mail-ed';
    confirmBox.parentNode.insertBefore(host,confirmBox);
    __im={entryId:entryId,reportId:curReport(),entry:entry,to:(entry&&entry.recipientEmail)||'',cc:'',bcc:'',subject:(entry&&entry.subject)||'',bodyHtml:'',items:[],loading:true,sending:false,sent:false,error:''};
    renderInline();
    initInlineAsync();
  }

  window.__imRememberFont=function(){var ed=$('imailBody'),sel=window.getSelection&&window.getSelection();try{if(ed&&sel&&sel.rangeCount&&ed.contains(sel.getRangeAt(0).commonAncestorContainer))window.__imFontRange=sel.getRangeAt(0).cloneRange();}catch(_e){}};
  window.__imRestoreFont=function(){var ed=$('imailBody'),sel=window.getSelection&&window.getSelection();try{if(ed&&sel&&window.__imFontRange&&ed.contains(window.__imFontRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(window.__imFontRange);}}catch(_e){}return ed;};
  window.__imFont=function(font){var ed=window.__imRestoreFont()||$('imailBody');if(!ed)return;try{if(window.__richApplyFont)window.__richApplyFont(ed,font);else document.execCommand('fontName',false,font);}catch(_e){}ed.dispatchEvent(new Event('input',{bubbles:true}));if(__im)__im.bodyHtml=ed.innerHTML;};
  window.__imRich=function(cmd,val){var ed=$('imailBody');if(!ed)return;ed.focus();try{document.execCommand(cmd,false,val||null);}catch(e){}};
  window.__imLink=function(){var u=window.prompt('Link-URL:','https://');if(u)window.__imRich('createLink',u);};
  window.__imToggleAtt=function(id,ch){var st=__im;if(!st)return;var it=st.items.find(function(x){return x.id===id;});if(it)it.selected=ch;};
  window.__imReset=function(){var st=__im;if(!st)return;st.sent=false;st.error='';renderInline();};
  window.__imAddFiles=async function(input){
    var st=__im;if(!st||!input.files)return;syncFromDom();
    var files=Array.prototype.slice.call(input.files);
    for(var i=0;i<files.length;i++){var f=files[i];var bytes=new Uint8Array(await f.arrayBuffer());st.items.push({id:'man-'+st.items.length+'-'+f.name,name:f.name,bytes:bytes,mimeType:f.type||'application/octet-stream',selected:true});}
    renderInline();
  };
  window.__imPick=function(field){
    var flabel={to:'An',cc:'CC',bcc:'BCC'}[field]||field;
    // Volles Adressbuch (Nutzerwunsch): ALLE Kontakte anzeigen, alphabetisch; ohne E-Mail-Adresse
    // ausgegraut/nicht wählbar. Kein Filter-/Toolbar-Header wie im Adressbuch selbst.
    // contacts()/contactName() sind im Haupt-Skript gekapselt (nicht global erreichbar) - daher
    // direkt aus state.caseData.contacts lesen und die Namenslogik selbst nachbilden.
    var nameOf=function(c){var person=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ');return [c.institution,person].filter(Boolean).join(' – ')||c.role||'Kontakt';};
    var src=(typeof state!=='undefined'&&state&&state.caseData&&Array.isArray(state.caseData.contacts))?state.caseData.contacts:[];
    var list=src.slice().sort(function(a,b){return String(nameOf(a)).localeCompare(String(nameOf(b)),'de',{sensitivity:'base'});});
    var ex=$('imPickOverlay');if(ex)ex.remove();
    var ov=document.createElement('div');ov.id='imPickOverlay';ov.className='im-pick-ov';
    var rows=list.length?list.map(function(c){
      var meta=[c.role,c.phone||c.mobile,c.city,c.fileNumber?('Az. '+c.fileNumber):''].filter(Boolean).join(' · ');
      var hasMail=!!(c.email&&String(c.email).trim());
      return '<button type="button" class="im-pick-row'+(hasMail?'':' noemail')+'" '+(hasMail?'data-email="'+escAttr(c.email)+'"':'disabled')+'><span class="im-pick-nm">'+esc(nameOf(c))+'</span><span class="im-pick-em">'+(hasMail?esc(c.email):'(keine E-Mail-Adresse)')+'</span>'+(meta?'<span class="im-pick-meta">'+esc(meta)+'</span>':'')+'</button>';
    }).join(''):'<div class="im-pick-empty">Keine Kontakte im Adressbuch dieses Falls.</div>';
    ov.innerHTML='<div class="im-pick-box"><div class="im-pick-head"><span class="im-pick-title">Kontakt f&uuml;r <b>'+esc(flabel)+'</b></span><input id="imPickSearch" placeholder="Suchen &hellip;"><button type="button" class="im-pick-x" onclick="var o=document.getElementById(\'imPickOverlay\');if(o)o.remove();">&times;</button></div><div class="im-pick-list">'+rows+'</div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click',function(e){if(e.target===ov)ov.remove();});
    var idFor='imail'+field.charAt(0).toUpperCase()+field.slice(1);
    ov.querySelectorAll('.im-pick-row[data-email]').forEach(function(b){b.addEventListener('click',function(){
      var em=b.getAttribute('data-email');var inp=$(idFor);
      if(inp){var cur=(inp.value||'').trim();var parts=cur?cur.split(/[,;]\s*/).filter(Boolean):[];if(parts.indexOf(em)<0)parts.push(em);inp.value=parts.join(', ');}
      syncFromDom();ov.remove();
    });});
    var s=$('imPickSearch');
    if(s)s.addEventListener('input',function(){var q=s.value.toLowerCase();ov.querySelectorAll('.im-pick-row').forEach(function(b){b.style.display=b.textContent.toLowerCase().indexOf(q)>=0?'':'none';});});
    if(s)setTimeout(function(){s.focus();},30);
  };
  window.__imPdfSchutzToggle=function(an){
    var st=__im;if(!st)return;
    st.pdfSchutz=!!an;if(!an)st.pdfKennwort='';
    renderInline();
  };
  window.__imPdfKennwortInput=function(wert){
    var st=__im;if(st)st.pdfKennwort=String(wert||'');
  };
  window.__imPdfKennwortGenerieren=function(){
    var st=__im;if(!st)return;
    st.pdfKennwort=window.__sicheresPdfKennwort();
    renderInline();
  };
  window.__imPdfKennwortMailToggle=function(an){
    var st=__im;if(!st)return;
    st.pdfKennwortMail=!!an;
    renderInline();
  };
  window.__imSend=async function(){
    var st=__im;if(!st||st.sending)return;
    syncFromDom();
    var to=(st.to||'').trim();
    if(!to){st.error='Bitte eine Empfänger-E-Mail-Adresse angeben.';renderInline();return;}
    st.sending=true;st.error='';renderInline();
    var pdfKennwort=st.pdfSchutz?String(st.pdfKennwort||'').trim():'';
    if(st.pdfSchutz&&!pdfKennwort){st.sending=false;st.error='Bitte ein Kennwort f\u00fcr die PDF-Anh\u00e4nge angeben (oder den Schutz deaktivieren).';renderInline();return;}
    var pdfKennwortMail=st.pdfSchutz&&st.pdfKennwortMail!==false;
    var selected=st.items.filter(function(i){return i.selected;});
    var extraAttachments=selected.map(function(i){return {filename:i.name,mimeType:i.mimeType||'application/octet-stream',dataBase64:b64(i.bytes)};});
    var tmp=document.createElement('div');tmp.innerHTML=st.bodyHtml||'';
    var text=tmp.innerText||tmp.textContent||'';
    var html=(typeof window.sanitizeRichHtml==='function')?window.sanitizeRichHtml(st.bodyHtml||''):(st.bodyHtml||'');
    var caseId=window.__activeServerCaseId||null;
    var onlineMode=window.__appMode==='online'&&!!caseId;
    var url=onlineMode?('/api/cases/'+encodeURIComponent(caseId)+'/send-mail'):'/api/send-mail';
    try{
      var res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({to:to,cc:(st.cc||'').trim(),bcc:(st.bcc||'').trim(),subject:st.subject||'',body:text,html:html,extraAttachments:extraAttachments,pdfKennwort:pdfKennwort,pdfKennwortMail:pdfKennwortMail})});
      var data={};try{data=await res.json();}catch(e){}
      if(!res.ok)throw new Error(data.error||'Mail konnte nicht gesendet werden.');
      if(data&&data.kennwortMailFehler&&typeof toast==='function')toast('⚠️ '+data.kennwortMailFehler);
      st.sending=false;st.sent=true;st.sentTo=to;renderInline();
      // Status "Per Mail versendet" gruen markieren - phase4MarkStatus ist ein Toggle, daher nur setzen wenn noch nicht bestaetigt
      if(st.entryId&&typeof phase4MarkStatus==='function'){
        var already=false;
        try{already=(typeof phase4IsConfirmed==='function'&&typeof phase4Find==='function')?phase4IsConfirmed(phase4Find(st.entryId),'sent','mail'):false;}catch(e){}
        if(!already)phase4MarkStatus(st.entryId,'sent','mail');
      }
      if(typeof toast==='function')toast('✓ Mail wurde gesendet.');
    }catch(err){
      st.sending=false;st.error=(err&&err.message)||'Mail konnte nicht gesendet werden.';renderInline();
    }
  };

  // --- Wrapper um showPostExportDialog: Inline-Editor nach dem Rendern einfuegen ---
  if(typeof window.showPostExportDialog==='function' && !window.__mailInlineWrapV160){
    var _origShow=window.showPostExportDialog;
    window.showPostExportDialog=function(){
      var r=_origShow.apply(this,arguments);
      try{setTimeout(injectInlineMailEditor,0);}catch(e){}
      return r;
    };
    window.__mailInlineWrapV160=true;
  }
})();
