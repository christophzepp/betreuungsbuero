/* Manueller Excel-Abgleich. Die Vorschau hält die Quelldateien nur im geöffneten Dialog.
   Erst nach der Kontrollansicht verlässt die Auswahl den Browser Richtung Datenbank. */
(function(){
  'use strict';
  const w=window, rules=w.__caseExcelRules, pageSize=50;
  const esc=v=>String(v??'').replace(/[<>&"']/g,s=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[s]));
  const kinds={new:'Neuer Eintrag',newValue:'Ergänzung',conflict:'Konflikt',only:'Nur in der Akte',same:'Identisch',locked:'Geschützt',match:'Zuordnen'};
  const advice={take:'Excel übernehmen',keep:'Akte behalten',review:'Manuell prüfen'};
  const filters={changes:'Unterschiede',new:'Neu & ergänzt',conflict:'Konflikte',match:'Zuordnungen',locked:'Geschützt',only:'Nur Akte',same:'Identisch',selected:'Auswahl',all:'Alle Angaben'};
  const isNew=i=>i.kind==='new'||i.kind==='newValue';
  const isAddition=i=>isNew(i)&&i.change&&i.advice==='take';
  const inFilter=(i,k,selection)=>k==='all'||(k==='selected'?selection.has(i.id):k==='changes'?!!i.change||i.kind==='match'||i.kind==='locked':
    k==='new'?isNew(i):k==='match'?!!i.match:i.kind===k);
  function allowed(){
    const u=w.__currentUser;
    return !!(w.__appMode==='online'&&u?.id&&!u.isDemo&&!w.__demoModus&&!w.__adSnapshotId&&!w.__recoveryState?.active&&
      (u.isAdmin||u.allowCaseManagement&&u.canViewCases!==false&&u.canEditCases!==false&&w.__menuPermissionAllowed?.('menuCaseOrgCases')!==false));
  }
  const glyph='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M3 9V3h9l3 3v3M4 13h16l-3-3m3 3-3 3M20 17v4H4v-4"/></svg>';
  function triggerHTML(){
    return `<button type="button" class="service-accounts-btn no-print" data-case-compare-menu onclick="window.__caseExcelCompare.open()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg">${glyph}</span><span>Excel-Abgleich</span></span></button>`;
  }
  const opt=(value,text,selected=false)=>`<option value="${esc(value)}"${selected?' selected':''}>${esc(text)}</option>`;
  const titleOf=c=>[c.label||'Unbenannter Fall',c.fileNumber,c.birthDate||c.current?.stammdaten?.person?.birthDate].filter(Boolean).join(' · ');
  function open(caseId){
    if(!allowed()||document.getElementById('excelCompare'))return;
    const source=w.__activeServerCaseId, user=w.__currentUser.id, sync=w.__onlineCaseSync;
    const dialog=document.createElement('dialog');
    dialog.id='excelCompare';
    dialog.setAttribute('aria-labelledby','xcTitle');
    const $=id=>dialog.querySelector('#xc'+id);
    let target=caseId||source||'', files=[],cases=[], loading=true, saving=false, busy=false;
    let snapshot,excel,diff,choices,aiRequest,aiResult,watch,closed=false;
    let query='',group='',filter='changes',page=0,mode='setup',visible=[];
    const selected=new Set();
    function valid(){
      return !closed&&dialog.open&&allowed()&&w.__currentUser.id===user&&w.__activeServerCaseId===source;
    }
    function close(){
      if(closed)return;
      closed=true;
      aiRequest?.abort();
      clearInterval(watch);
      dialog.close();
      dialog.remove();
    }
    function checkSession(){
      if(!valid()){close();throw new Error('Das Konto oder der aktive Fall hat sich geändert.')}
    }
    async function flush(){
      checkSession();
      if(target===source){
        const check=await w.__onlineRealtime?.flush?.({documentSwitch:valid});
        checkSession();
        if(check===false)throw new Error('Die letzten Änderungen der Akte sind noch nicht gespeichert.');
        if(typeof check==='function')check();
      }
    }
    function error(message=''){
      $('Error').textContent=message;
      $('Error').hidden=!message;
    }
    async function data(body){
      checkSession();
      const response=await fetch('/api/cases/'+encodeURIComponent(target)+'/excel-compare',{
        cache:'no-store',credentials:'same-origin',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
      });
      const reply=await response.json().catch(()=>null);
      checkSession();
      if(!response.ok){
        const e=new Error(response.status===413?'Die Auswahl ist zu groß. Bitte in kleineren Schritten übernehmen.':
          reply?.error||(response.status===403?'Die Berechtigung für diese Akte fehlt.':'Der Server konnte den Abgleich nicht ausführen.'));
        e.status=response.status;
        throw e;
      }
      if(reply?.caseId!==target||!reply.revision||(body?(!reply.ok||reply.applied!==body.changes.length):!reply.current))
        throw new Error('Der Server hat den Vorgang nicht bestätigt.');
      return reply;
    }
    dialog.innerHTML=`<header><div class="xc-symbol">${glyph}</div><div class="xc-heading"><h2 id="xcTitle">Excel-Abgleich</h2><div id="xcSub"></div></div>
      <button id="xcClose" type="button" aria-label="Schließen" title="Schließen">×</button></header>
      <div id="xcError" role="alert" hidden></div><div id="xcBody"></div><footer id="xcFoot"></footer>`;
    document.body.append(dialog);
    $('Close').onclick=()=>{if(!saving)close()};
    dialog.addEventListener('cancel',e=>{e.preventDefault();if(!saving)close()});
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.addEventListener('close',close);
    dialog.showModal();
    watch=setInterval(()=>{if(!valid())close()},700);

    function setup(){
      mode='setup';
      selected.clear();
      snapshot=excel=diff=undefined;
      choices=Object.create(null);
      aiResult=new Map();
      visible=[];page=0;filter='changes';query=group='';
      error();
      dialog.dataset.step=mode;
      $('Sub').textContent='1 von 3 · Fall und Dateien auswählen';
      $('Body').innerHTML=`<section class="xc-setup">
        <label for="xcCase">Bestehende Fallakte</label>
        <select id="xcCase" ${loading?'disabled':''}>${opt('',loading?'Lade Fallliste …':'Fall auswählen …')}${cases.map(c=>opt(c.id,titleOf(c),c.id===target)).join('')}</select>
        <label for="xcFiles">Excel-Dateien</label>
        <div id="xcDrop"><b>Stammdaten oder Adressverzeichnis</b>
          <p>Eine oder beide Arbeitsmappen hier ablegen oder nacheinander auswählen.</p>
          <input type="file" id="xcFiles" accept=".xlsx,.xlsm" multiple class="xc-file">
          <button type="button" id="xcBrowse">Dateien auswählen</button><small>XLSX · XLSM</small></div>
        <div id="xcNames" aria-live="polite"></div>
        <p class="xc-muted">Die Dateien werden hier im Browser gelesen. Leere Felder in Excel löschen keine Daten. Erst nach deiner Bestätigung werden ausgewählte Werte in die Fallakte geschrieben.</p>
      </section>`;
      $('Foot').innerHTML='<button id="xcCancel">Abbrechen</button><button class="xc-primary" id="xcCompare" disabled>Vergleichen →</button>';
      $('Cancel').onclick=close;
      $('Browse').onclick=()=>$('Files').click();
      $('Case').onchange=()=>{target=$('Case').value;error();update()};
      $('Files').onchange=()=>{addFiles([...$('Files').files]);$('Files').value=''};
      const drop=$('Drop');
      drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
      drop.ondragleave=()=>drop.classList.remove('over');
      drop.ondrop=e=>{e.preventDefault();e.stopPropagation();drop.classList.remove('over');addFiles([...e.dataTransfer.files])};
      function addFiles(list){
        if(busy||!list.length)return;
        error();
        if(list.some(f=>!/\.(xlsx|xlsm)$/i.test(f.name)))return error('Bitte XLSX- oder XLSM-Dateien auswählen.');
        if(files.length+list.length>2)return error('Es passen höchstens zwei Arbeitsmappen in den Vergleich. Bitte zuerst eine Datei entfernen.');
        files.push(...list);update();
      }
      function update(){
        $('Compare').disabled=busy||!target||!files.length||loading;
        $('Compare').textContent=busy?'Vergleiche …':'Vergleichen →';
        $('Case').disabled=loading||busy;
        $('Browse').disabled=$('Files').disabled=busy;
        $('Names').innerHTML=files.map((f,i)=>`<div><span>${esc(f.name)}</span><button data-remove="${i}" ${busy?'disabled':''} aria-label="Datei entfernen">Entfernen</button></div>`).join('');
      }
      $('Names').onclick=e=>{if(!busy&&e.target.hasAttribute('data-remove')){files.splice(+e.target.dataset.remove,1);error();update()}};
      $('Compare').onclick=async()=>{
        if(busy||!target||!files.length)return;
        busy=true;update();error();
        try{
          excel=await w.__readCaseExcelComparison(files.slice());
          await flush();
          snapshot=await data();
          recalculate();
          compareView();
        }catch(e){if(valid())error(e.message||'Die Dateien konnten nicht verglichen werden.')}
        finally{busy=false;if(valid()&&mode==='setup')update()}
      };
      update();
    }
    function recalculate(){
      // Identische Buchungen sind einzeln wählbar. Bei geänderten Zuordnungen
      // niemals ein Häkchen auf eine zweite gleichlautende Zeile übertragen.
      const previous=new Map();
      for(const row of diff?.items||[]){
        if(!row.change)continue;
        const key=JSON.stringify(row.change);
        previous.set(key,!previous.has(key)&&selected.has(row.id));
      }
      diff=rules.compare({...snapshot.current,fileNumber:snapshot.fileNumber},excel,choices);
      selected.clear();aiResult.clear();
      const restored=new Map();
      for(const row of diff.items){
        if(row.change&&previous.size){
          const key=JSON.stringify(row.change);
          if(previous.get(key)){
            if(restored.has(key))selected.delete(restored.get(key));
            else{selected.add(row.id);restored.set(key,row.id)}
          }
        }
        row.left=row.kind==='match'&&row.match.options.length?row.before.map((v,n)=>'Akte '+(row.match.options[n].index+1)+'\n'+rules.show(v)).join('\n\n'):rules.show(row.before);
        row.right=rules.show(row.after);
      }
    }
    function warnings(){
      const notes=[...new Set([...(excel.warnings||[]),...diff.warnings])];
      return `${diff.idWarnings.length?`<div class="xc-warn"><b>Fallzuordnung prüfen</b> · ${diff.idWarnings.map(esc).join(' ')}</div>`:''}
      ${notes.length?`<details class="xc-notes"><summary>${notes.length} ${notes.length===1?'Hinweis':'Hinweise'} zu den Quelldaten</summary>${notes.map(t=>'<p>'+esc(t)+'</p>').join('')}</details>`:''}`;
    }
    function compareView(){
      error();mode='compare';dialog.dataset.step=mode;
      $('Sub').textContent='2 von 3 · '+titleOf(snapshot)+' · '+files.map(f=>f.name).join(' + ');
      const groups=[...new Set(diff.items.map(i=>i.group))].sort((a,b)=>a.localeCompare(b,'de'));
      $('Body').innerHTML=`${warnings()}<div class="xc-tools">
        <input id="xcSearch" type="search" aria-label="Feld oder Wert suchen" placeholder="Feld oder Wert suchen …" value="${esc(query)}">
        <select id="xcGroup" aria-label="Bereich">${opt('','Alle Bereiche')}${groups.map(g=>opt(g,g,g===group)).join('')}</select>
        <select id="xcFilter" aria-label="Anzeige filtern"></select>
        <button id="xcReview">KI-Zweitmeinung</button></div>
        <div class="xc-actions"><span id="xcCount" aria-live="polite"></span><button id="xcSafe">Empfohlene Ergänzungen wählen</button><button id="xcClear">Auswahl leeren</button></div>
        <div id="xcNotice" role="status" hidden></div>${grid()}`;
      $('Foot').innerHTML=`<button id="xcRestart">← Dateien</button><span id="xcChosen" aria-live="polite"></span><button class="xc-primary" id="xcNext">Auswahl prüfen →</button>`;
      $('Search').oninput=()=>{query=$('Search').value;page=0;draw()};
      $('Group').onchange=()=>{group=$('Group').value;page=0;draw()};
      $('Filter').onchange=()=>{
        filter=$('Filter').value;
        if(filter==='selected'){$('Search').value=query='';$('Group').value=group=''}
        page=0;draw();
      };
      $('Clear').onclick=()=>{selected.clear();draw()};
      $('Safe').onclick=()=>{visible.filter(isAddition).forEach(i=>selected.add(i.id));draw()};
      $('Review').onclick=review;
      $('Restart').onclick=setup;
      $('Next').onclick=()=>{if(selected.size){page=0;confirmView()}};
      $('Rows').onchange=e=>{
        const el=e.target;
        if(el.dataset.pick){
          if(el.checked)selected.add(el.dataset.pick);else selected.delete(el.dataset.pick);
          el.closest('tr').classList.toggle('xc-checked',el.checked);
          if(filter==='selected')draw();else stats();
        }else if(el.dataset.match){
          choices[el.dataset.match]=el.value==='new'?'new':Number(el.value);
          recalculate();page=0;
          if(filter==='match')filter='changes';
          if(group&&!diff.items.some(i=>i.group===group))group='';
          compareView();
          notice('Zuordnung aktualisiert. Bitte die Auswahl prüfen. Frühere KI-Hinweise wurden zurückgesetzt.');
        }
      };
      draw();
    }
    function notice(text){
      $('Notice').hidden=!text;
      $('Notice').textContent=text;
    }
    function grid(){
      return `<div class="xc-scroll" tabindex="0"><table><thead><tr><th>Feld / Eintrag</th><th>Fallakte</th><th>Excel</th><th>Empfehlung</th></tr></thead><tbody id="xcRows"></tbody></table>
        <p id="xcEmpty" hidden>Keine passenden Angaben. Prüfe die Filter oder wähle „Alle Angaben“.</p></div>
        <nav class="xc-pages" aria-label="Vergleichsseiten" id="xcPager"><button id="xcPrev">Zurück</button><span id="xcPage"></span><button id="xcMore">Weiter</button></nav>`;
    }
    function matchSelect(m){
      return `<select data-match="${esc(m.token)}" aria-label="${esc(m.entry)} zuordnen">${opt(-1,'Nicht zuordnen',m.selected===-1)}
        ${m.options.map(o=>opt(o.index,o.text,m.selected===o.index)).join('')}${opt('new','Als neuen Eintrag prüfen',m.selected==='new')}</select>`;
    }
    function recommendation(i){
      return `<b>${esc(advice[i.advice])}</b>${esc(i.reason)}`;
    }
    function renderRow(i){
      const on=selected.has(i.id),ai=aiResult.get(i.id);
      const caption=`<span><small>${esc(i.group)}</small><strong>${esc(i.label)}</strong>${i.context?'<small>'+esc(i.context)+'</small>':''}</span>`;
      return `<tr data-kind="${i.kind}" class="${on?'xc-checked':''}"><td>${mode==='compare'&&i.change?
        `<label><input type="checkbox" data-pick="${i.id}" ${on?'checked':''}>${caption}</label>`:caption}
        <span class="xc-badge">${kinds[i.kind]}</span></td>
        <td data-field="Fallakte"><div class="xc-value">${esc(i.left)}</div></td>
        <td data-field="Excel"><div class="xc-value">${esc(i.right)}</div></td>
        <td data-field="Empfehlung">${recommendation(i)}${mode==='compare'&&i.match?matchSelect(i.match):''}${ai?`<div class="xc-ai">KI · ${recommendation(ai)}</div>`:''}</td></tr>`;
    }
    function stats(){
      const n=selected.size;
      $('Chosen').textContent=n+' ausgewählt';
      $('Next').disabled=$('Clear').disabled=!n;
      $('Filter').querySelector('[value="selected"]').textContent='Auswahl ('+n+')';
    }
    function draw(){
      if(mode==='compare'){
        const q=query.trim().toLocaleLowerCase('de');
        const base=diff.items.filter(i=>(!group||i.group===group)&&(!q||[i.group,i.context,i.label,i.left,i.right].some(x=>String(x??'').toLocaleLowerCase('de').includes(q))));
        $('Filter').innerHTML=Object.entries(filters).map(([k,t])=>opt(k,t+' ('+(k==='selected'?selected.size:base.filter(i=>inFilter(i,k,selected)).length)+')',k===filter)).join('');
        visible=base.filter(i=>inFilter(i,filter,selected));
        const conflicts=visible.filter(i=>i.kind==='conflict').length;
        const safe=visible.filter(isAddition).length;
        $('Count').textContent=visible.length+' Treffer · '+conflicts+(conflicts===1?' Konflikt':' Konflikte');
        $('Safe').textContent='Empfohlene Ergänzungen wählen ('+safe+')';
        $('Safe').disabled=!safe;
        $('Safe').title='Alle gefilterten Ergänzungen mit der Empfehlung „Excel übernehmen“ wählen, auch auf weiteren Seiten.';
        $('Review').disabled=!conflicts;
        $('Review').title=conflicts?'Konflikte der gefilterten Liste prüfen':'Keine Konflikte in dieser Ansicht';
        stats();
      }else visible=diff.items.filter(i=>selected.has(i.id));
      const pages=Math.ceil(visible.length/pageSize);
      page=Math.min(page,Math.max(0,pages-1));
      $('Rows').innerHTML=visible.slice(page*pageSize,(page+1)*pageSize).map(renderRow).join('');
      $('Rows').closest('.xc-scroll').scrollTop=0;
      $('Empty').hidden=!!visible.length;
      $('Pager').hidden=pages<=1;
      $('Page').textContent='Seite '+(page+1)+' von '+pages;
      $('Prev').disabled=page===0;
      $('More').disabled=page+1>=pages;
      $('Prev').onclick=()=>{page--;draw()};
      $('More').onclick=()=>{page++;draw()};
    }
    function review(){
      const info=w.__caseExcelAIInfo();
      if(!info.available)return error(info.reason);
      const conflicts=visible.filter(i=>i.kind==='conflict'&&i.change);
      if(!conflicts.length)return;
      if(conflicts.length>60)return error('Bitte die Konflikte über Bereich oder Suche auf höchstens 60 eingrenzen.');
      mode='ai';dialog.dataset.step=mode;error();
      $('Body').innerHTML=`<section class="xc-review"><h3>KI-Zweitmeinung bei ${esc(info.label)}</h3>
        <p>Wähle die Konflikte für die KI aus. Feldname und beide Werte können personenbezogene Angaben enthalten.
        Nur die hier angekreuzten Wertepaare gehen mit dem Prompt „Excel-Abgleich“ an den Anbieter.
        Die Dateien bleiben im Browser. Deine Auswahl für die Fallakte bleibt unverändert.</p>
        <div id="xcPairs">${conflicts.map(i=>{
          const short=[i.before,i.after].every(x=>typeof x!=='string'||x.length<=256);
          return `<label><input type="checkbox" value="${i.id}" ${short?'checked':'disabled'}><span><b>${esc(i.group)} · ${esc(i.label)}</b>
            ${esc(i.left)} → ${esc(i.right)} ${short?'':'(mehr als 256 Zeichen, wird übersprungen)'}</span></label>`;
        }).join('')}</div></section>`;
      $('Foot').innerHTML='<button id="xcBack">Zurück</button><span id="xcProgress" role="status"></span><button class="xc-primary" id="xcSend">KI anfragen</button>';
      const pairs=() => {
        const ids=new Set([...$('Pairs').querySelectorAll('input:checked')].map(e=>e.value));
        return conflicts.filter(i=>ids.has(i.id));
      };
      $('Pairs').onchange=()=>{$('Send').disabled=!pairs().length};
      $('Pairs').onchange();
      $('Back').onclick=()=>{aiRequest?.abort();aiRequest=null;compareView()};
      $('Send').onclick=async()=>{
        const items=pairs();
        if(aiRequest||!items.length)return;
        error();
        const ctrl=aiRequest=new AbortController();
        $('Send').disabled=true;
        $('Pairs').inert=true;
        $('Back').textContent='Abbrechen';
        try{
          checkSession();
          const response=await w.__reviewCaseExcelComparison(items,{provider:info.provider,signal:ctrl.signal,
            onProgress:(done,total)=>{if(valid()&&aiRequest===ctrl)$('Progress').textContent=done+' von '+total+' geprüft'}});
          if(!valid()||ctrl.signal.aborted)return;
          for(const result of response)aiResult.set(result.id,result);
          compareView();
          notice('KI-Zweitmeinung für '+items.length+(items.length===1?' Konflikt':' Konflikte')+' ergänzt. Deine Auswahl ist unverändert.');
        }catch(e){
          if(valid()&&!ctrl.signal.aborted){compareView();error(e.message)}
        }finally{if(aiRequest===ctrl)aiRequest=null}
      };
    }
    function confirmView(){
      error();mode='confirm';dialog.dataset.step=mode;
      const changes=diff.items.filter(i=>selected.has(i.id)).map(i=>i.change);
      const replaced=diff.items.filter(i=>selected.has(i.id)&&i.kind==='conflict').length;
      $('Sub').textContent='3 von 3 · Übernahme in '+titleOf(snapshot);
      $('Body').innerHTML=`${warnings()}<p class="xc-summary"><b>${changes.length} ${changes.length===1?'Änderung':'Änderungen'}</b> · ${replaced} ${replaced===1?'bestehender Wert wird':'bestehende Werte werden'} ersetzt. Alle übrigen Angaben bleiben erhalten.</p>
        ${grid()}<label class="xc-consent"><input type="checkbox" id="xcConfirm"><span>Ich habe geprüft, dass ${esc(files.map(f=>f.name).join(' und '))} zur Akte <strong>${esc(titleOf(snapshot))}</strong> ${files.length===1?'gehört':'gehören'}.</span></label>`;
      $('Foot').innerHTML='<button id="xcBack">← Auswahl ändern</button><button id="xcApply" class="xc-primary" disabled>In Fallakte übernehmen</button>';
      $('Back').onclick=()=>{page=0;compareView()};
      $('Confirm').onchange=()=>{$('Apply').disabled=!$('Confirm').checked};
      draw();
      $('Apply').onclick=async()=>{
        if(saving||!$('Confirm').checked||!changes.length)return;
        error();saving=true;
        $('Close').disabled=$('Confirm').disabled=$('Apply').disabled=$('Back').disabled=true;
        $('Apply').textContent='Speichere …';
        let sent=false;
        try{
          if(changes.length>10000)throw new Error('Bitte maximal 10.000 Änderungen pro Schritt übernehmen.');
          await flush();
          sent=true;
          const result=await data({caseId:target,revision:snapshot.revision,changes});
          let refreshProblem=false;
          try{
            w.__onlineCaseCache?.delete?.(target);
            if(source===target&&!w.__onlineRealtime?.applyExcelComparison?.(target,result.events))refreshProblem=true;
            await w.__renderOnlineCasesPanel?.();
            checkSession();
          }catch{refreshProblem=true}
          if(!valid())return;
          const messages=[];
          if(refreshProblem)messages.push('Bitte die Fallansicht vor der weiteren Bearbeitung neu laden.');
          if(result.storageWarning)messages.push('Bitte den zugehörigen Fallordner prüfen.');
          mode='success';dialog.dataset.step=mode;
          $('Sub').textContent='Abgleich abgeschlossen';
          $('Body').innerHTML=`<section class="xc-success" role="status"><h3>${result.applied} ${result.applied===1?'Änderung':'Änderungen'} gespeichert</h3>
            <p>${esc(titleOf(snapshot))}</p>${messages.length?'<div class="xc-warn">'+esc(messages.join(' '))+'</div>':''}</section>`;
          $('Foot').innerHTML='<button class="xc-primary" id="xcDone">Fertig</button>';
          $('Done').onclick=close;
          $('Done').focus();
        }catch(e){
          if(!valid())return;
          if(e.status===400||e.status===413||!sent){
            compareView();error(e.message);
          }else{
            setup();
            error(e.status?e.message:'Die Speicherung wurde nicht bestätigt. Bitte vor einem neuen Versuch den Stand der Akte vergleichen.');
          }
        }finally{
          saving=false;
          if(valid())$('Close').disabled=false;
        }
      };
    }
    setup();
    Promise.resolve().then(()=>sync.list(true,true)).then(list=>{
      checkSession();
      cases=list.filter(c=>!c.archived&&!c.isDemo&&!c.is_demo);
      const missing=target&&!cases.some(c=>c.id===target);
      if(missing)target='';
      loading=false;setup();
      if(!cases.length)error('Keine aktive Fallakte verfügbar.');
      else if(missing)error('Der gewünschte Fall ist nicht verfügbar. Bitte eine aktive Akte auswählen.');
    }).catch(()=>{if(valid())error('Die Fallliste konnte nicht geladen werden. Bitte den Abgleich erneut öffnen.')});
  }
  w.__caseExcelCompare={open,allowed,triggerHTML};
})();
