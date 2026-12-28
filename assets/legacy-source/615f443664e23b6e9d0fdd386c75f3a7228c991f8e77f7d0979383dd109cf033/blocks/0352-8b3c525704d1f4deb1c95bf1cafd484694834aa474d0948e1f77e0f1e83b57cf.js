
/* Lebensunterhalt-Modal (Nutzerwunsch): eigener CRUD-Editor für state.caseData.livelihood (income/
   expenses), gespiegelt nach dem Handkasse-Muster. Excel-Blatt „06 - Lebensunterhalt" + Berichte ziehen
   daraus. Online-Sync automatisch (livelihood nicht in STAMMDATEN_EXCLUDE). Immer aktueller Fall. */
(function(){
  const FREQ=((window.__suggestionDefaultsV1&&window.__suggestionDefaultsV1.freq)||[]).slice();
  let luAiSuggestions=[];
  function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
  function esc(s){s=s==null?'':String(s);return window.esc?window.esc(s):s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}
  function num(v){const n=parseFloat(String(v==null?'':v).replace(',','.'));return isFinite(n)?n:0}
  function euro(n){return (Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}
  function nid(){return 'lu'+Math.random().toString(36).slice(2,9)}
  function L(){const cd=state.caseData||(state.caseData={});if(!cd.livelihood||typeof cd.livelihood!=='object')cd.livelihood={income:[],expenses:[]};for(const k of ['income','expenses'])if(!Array.isArray(cd.livelihood[k]))cd.livelihood[k]=[];return cd.livelihood}
  function lst(k){return L()[k]}
  function materialize(){const l=L();for(const k of ['income','expenses'])l[k].forEach(e=>{if(e&&!e.id)e.id=nid()})}
  function caseOpen(){const cd=state.caseData||{},p=cd.person||{},c=cd.care||{};return !!(p.firstName||p.lastName||c.fileNumber)}
  function monthly(k){return lst(k).reduce((s,e)=>s+num(e.monthly),0)}
  function freqCell(k,id,val){return `<input data-combo="luFreq" autocomplete="off" value="${att(val||'')}" placeholder="Frequenz" oninput="window.__luField('${k}','${id}','frequency',this.value)">`}
  function amt(k,id,key,val){return `<input class="hk-amt" type="number" step="0.01" value="${att(val!=null?val:'')}" oninput="window.__luField('${k}','${id}','${key}',this.value,false)" onchange="window.__luField('${k}','${id}','${key}',this.value)">`}
  function txt(k,id,key,val,ph,comboId){return `<input${comboId?` data-combo="${comboId}" autocomplete="off"`:''} value="${att(val||'')}" placeholder="${att(ph||'')}" oninput="window.__luField('${k}','${id}','${key}',this.value,false)" onchange="window.__luField('${k}','${id}','${key}',this.value)">`}
  function dateCell(k,id,key,val){return `<input type="date" value="${att(val||'')}" title="Ratenzahlungsvereinbarung bis…" oninput="window.__luField('${k}','${id}','${key}',this.value,false)" onchange="window.__luField('${k}','${id}','${key}',this.value)">`}
  function luNorm(s){return String(s||'').toLowerCase().replace(/\s+/g,' ').trim()}
  function luBenefitKeyFromParts(category,description,provider,fileNumber,from,to){return luNorm([category,description,provider,fileNumber,from,to].join('|'))}
  function luBenefitKey(b){return luBenefitKeyFromParts(b&&((b.category||b.type)||''),b&&((b.benefitName||b.benefit)||''),b&&b.provider,b&&b.fileNumber,b&&((b.applicationDate||b.from)||''),b&&((b.validUntil||b.to)||''))}
  function luIncomeBenefitKey(e){return luBenefitKeyFromParts(e&&e.category,e&&e.description,e&&e.provider,e&&e.fileNumber,e&&((e.validFrom||e.from)||''),e&&((e.validTo||e.to)||''))}
  function luBenefitFromIncome(e,old){
    const category=String(e.category||old?.category||old?.type||'Leistung').trim();
    const description=String(e.description||old?.benefitName||old?.benefit||category||'Leistung').trim();
    const provider=String(e.provider||old?.provider||'').trim();
    const fileNumber=String(e.fileNumber||old?.fileNumber||'').trim()||'--';
    const applicationDate=String(e.validFrom||e.from||old?.applicationDate||old?.from||'').trim();
    const validUntil=String(e.validTo||e.to||old?.validUntil||old?.to||'').trim();
    const out=Object.assign({},old||{},{
      category,type:category,basis:String(e.basis||old?.basis||'').trim(),
      benefitName:description,benefit:description,
      applicationDate,from:applicationDate,validUntil,to:validUntil,
      provider,fileNumber,
      frequency:String(e.frequency||old?.frequency||'').trim(),
      total:num(e.total??old?.total),
      monthly:num(e.monthly??old?.monthly),
      source:'livelihood'
    });
    out.__livelihoodIncomeId=e.id||old?.__livelihoodIncomeId||'';
    return out;
  }
  function luIncomeFromBenefit(b){
    return {
      id:nid(),
      category:b.category||b.type||'Leistung',
      description:b.benefitName||b.benefit||b.type||'Leistung',
      provider:b.provider||'',
      frequency:b.frequency||'monatlich',
      total:b.total??'',
      monthly:b.monthly??'',
      fileNumber:b.fileNumber&&b.fileNumber!=='--'?b.fileNumber:'',
      validFrom:b.applicationDate||b.from||'',
      validTo:b.validUntil||b.to||'',
      source:'stammdaten',
      __syncBenefit:true,
      __benefitKey:luBenefitKey(b)
    };
  }
  function luSyncIncomeToBenefits(options){
    const opts=options||{},cd=state.caseData||(state.caseData={}),benefits=Array.isArray(cd.benefits)?cd.benefits:(cd.benefits=[]),income=lst('income');
    const activeKeys=new Set();
    income.forEach(e=>{
      if(!e)return;
      const hasContent=[e.category,e.description,e.provider,e.monthly,e.total,e.fileNumber].some(v=>String(v??'').trim());
      if(!hasContent)return;
      const oldKey=e.__benefitKey||'';
      let idx=-1;
      if(oldKey)idx=benefits.findIndex(b=>luBenefitKey(b)===oldKey||b.__livelihoodIncomeId===e.id);
      if(idx<0){const nextKey=luIncomeBenefitKey(e);idx=benefits.findIndex(b=>nextKey&&luBenefitKey(b)===nextKey)}
      const next=luBenefitFromIncome(e,idx>=0?benefits[idx]:null);
      if(idx>=0)benefits[idx]=next;else benefits.push(next);
      e.__syncBenefit=true;e.__benefitKey=luBenefitKey(next);activeKeys.add(e.__benefitKey);
    });
    for(let i=benefits.length-1;i>=0;i--){
      const b=benefits[i],key=luBenefitKey(b);
      if(b&&b.source==='livelihood'&&!activeKeys.has(key))benefits.splice(i,1);
    }
    if(typeof deriveCaseData==='function')deriveCaseData();
    if(typeof seedAllReports==='function')seedAllReports();
    if(opts.renderMaster&&typeof renderCaseReview==='function'&&document.getElementById('caseReview'))renderCaseReview();
  }
  function luLoadBenefitsIntoIncome(){
    const benefits=(state.caseData&&Array.isArray(state.caseData.benefits))?state.caseData.benefits:[];
    if(!benefits.length){toast('Keine Leistungen in den Stammdaten vorhanden.');return}
    materialize();
    let added=0,updated=0;
    benefits.forEach(b=>{
      const key=luBenefitKey(b);if(!key)return;
      let e=lst('income').find(x=>x&&(x.__benefitKey===key||luIncomeBenefitKey(x)===key));
      const next=luIncomeFromBenefit(b);
      if(e){
        ['category','description','provider','frequency','total','monthly','fileNumber','validFrom','validTo'].forEach(prop=>{if(next[prop]!==''&&next[prop]!=null)e[prop]=next[prop]});
        e.__syncBenefit=true;e.__benefitKey=key;updated++;
      }else{lst('income').push(next);added++;}
    });
    luSyncIncomeToBenefits();
    saveState();render();toast(`${added} Leistung(en) geladen, ${updated} aktualisiert.`);
  }
  function luRemoveBenefitForIncome(e){
    const key=e&&e.__benefitKey;if(!key)return;
    const benefits=(state.caseData&&Array.isArray(state.caseData.benefits))?state.caseData.benefits:[];
    const i=benefits.findIndex(b=>luBenefitKey(b)===key||b.__livelihoodIncomeId===e.id);
    if(i>=0)benefits.splice(i,1);
  }
  function luItemKey(e,k){return luNorm([e.category,e.description,k==='income'?e.provider:e.creditor].join('|'))}
  function luFindMatch(k,item){const target=luItemKey(item,k);return lst(k).find(e=>target&&luItemKey(e,k)===target)||lst(k).find(e=>luNorm(e.description)===luNorm(item.description)&&luNorm((k==='income'?e.provider:e.creditor))===luNorm(item.provider||item.creditor))}
  function luSuggestionHTML(){
    if(!luAiSuggestions.length)return '';
    const rows=luAiSuggestions.map((s,i)=>{
      const k=s.kind==='expenses'?'expenses':'income';
      const who=k==='income'?(s.provider||''):(s.creditor||s.provider||'');
      const action=s.action==='change'?'Änderung':'Neu';
      const amount=s.monthly?euro(num(s.monthly)):(s.total?euro(num(s.total)):'');
      return `<label class="lu-ai-row" style="display:grid;grid-template-columns:26px 76px 1fr 140px 90px;gap:8px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin:6px 0;background:#fbfdff">
        <input id="luAiSug_${i}" type="checkbox" checked>
        <span style="font-weight:700;color:${s.action==='change'?'#8a5a12':'#1f5d85'}">${action}</span>
        <span><b>${esc(s.description||'(ohne Bezeichnung)')}</b><br><small style="color:var(--muted)">${esc(s.category||'')} ${who?'· '+esc(who):''}${s.validFrom?' · ab '+esc(s.validFrom):''}${s.validTo?' · bis '+esc(s.validTo):''}</small></span>
        <span style="color:var(--muted)">${esc(s.evidenceType||'Unterlage')}</span>
        <span style="text-align:right;font-weight:700">${esc(amount)}</span>
        ${s.note?`<span style="grid-column:3 / 6;color:var(--muted);font-size:12px">${esc(s.note)}</span>`:''}
      </label>`;
    }).join('');
    return `<div class="lu-ai-box" style="border:1px solid #bfd7ea;background:#f5fbff;border-radius:10px;padding:10px 12px;margin:8px 0 14px">
      <div style="display:flex;align-items:center;gap:10px;justify-content:space-between;margin-bottom:4px">
        <b style="color:#1f557c">KI-Vorschläge aus Unterlagen</b>
        <span style="display:flex;gap:8px"><button type="button" class="btn light" style="font-size:12px;padding:5px 10px" onclick="window.__luClearAiSuggestions()">Verwerfen</button><button type="button" class="btn" style="font-size:12px;padding:5px 10px" onclick="window.__luApplyAiSuggestions()">Ausgewählte übernehmen</button></span>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:6px">Bitte prüfen: Bescheide werden als neue oder geänderte Leistungen vorgeschlagen; Bankauszüge/Kontoübersichten können wiederkehrende Einkünfte erkennen.</div>
      ${rows}
    </div>`;
  }
  function incRows(){
    return lst('income').map(e=>`<tr>
      <td>${txt('income',e.id,'category',e.category,'Kategorie','luIncomeCats')}</td>
      <td>${txt('income',e.id,'description',e.description,'Bezeichnung')}</td>
      <td>${txt('income',e.id,'provider',e.provider,'Leistungsträger')}</td>
      <td>${freqCell('income',e.id,e.frequency)}</td>
      <td>${amt('income',e.id,'total',e.total)}</td>
      <td>${amt('income',e.id,'monthly',e.monthly)}</td>
      <td><button class="hk-del" title="Einnahme löschen" onclick="window.__luDelete('income','${e.id}')">×</button></td>
    </tr>`).join('')||`<tr><td colspan="7" style="color:var(--muted);padding:8px">Noch keine Einnahme.</td></tr>`;
  }
  function expRows(){
    return lst('expenses').map(e=>{
      // Aus der Schuldenregulierung gespiegelte Rate: schreibgeschützt (dort verwalten).
      if(e&&e.source==='schuldenregulierung'){
        return `<tr style="background:#f6f8fb">
          <td style="color:#33475b">${esc(e.category||'')}</td>
          <td style="color:#33475b">${esc(e.description||'')}</td>
          <td style="color:#33475b">${esc(e.creditor||'')}</td>
          <td style="color:#33475b">${esc(e.frequency||'')}</td>
          <td class="hk-amt" style="color:#33475b">${(e.total!=null&&e.total!=='')?euro(num(e.total)):''}</td>
          <td class="hk-amt" style="color:#33475b">${euro(num(e.monthly))}</td>
          <td style="color:#33475b">${esc(e.status||'')}</td>
          <td style="color:#33475b;font-size:11px">${esc(e.ratenzahlungBis||'')}</td>
          <td><span title="Aus dem Modul „Schuldenregulierung“ – dort verwalten." style="font-size:10.5px;color:#5a6b7b;white-space:nowrap">🔒 SR</span></td>
        </tr>`;
      }
      return `<tr>
      <td>${txt('expenses',e.id,'category',e.category,'Kategorie','luExpenseCats')}</td>
      <td>${txt('expenses',e.id,'description',e.description,'Bezeichnung')}</td>
      <td>${txt('expenses',e.id,'creditor',e.creditor,'Gläubiger')}</td>
      <td>${freqCell('expenses',e.id,e.frequency)}</td>
      <td>${amt('expenses',e.id,'total',e.total)}</td>
      <td>${amt('expenses',e.id,'monthly',e.monthly)}</td>
      <td>${txt('expenses',e.id,'status',e.status,'Status / Stadium','luStatus')}</td>
      <td>${dateCell('expenses',e.id,'ratenzahlungBis',e.ratenzahlungBis)}</td>
      <td><button class="hk-del" title="Ausgabe löschen" onclick="window.__luDelete('expenses','${e.id}')">×</button></td>
    </tr>`;
    }).join('')||`<tr><td colspan="9" style="color:var(--muted);padding:8px">Noch keine Ausgabe.</td></tr>`;
  }
/* Echtzeit-Kollaboration: Patches anderer Fenster/Nutzer zeichnen dieses Modul neu, wenn es
   gerade offen ist (Marker verhindert das Kapern fremder Modale). Tipp-Schutz: während in einem
   Feld des Modals getippt wird, wird NICHT neu gezeichnet (sonst ginge die Eingabe verloren). */
document.addEventListener('betreuung:remote-change',function(ev){
  try{
    var ps=(ev&&ev.detail&&ev.detail.paths)||[];
    if(ps.length&&!ps.some(function(p){return /^(livelihood|schuldenregulierung)/.test(String(p))}))return;
    var b=document.getElementById('modalBody');
    if(!b||!b.querySelector('.lu-view'))return;
    /* Fokus-Schutz (Nutzerfund 2026-07-19): tippt der Nutzer gerade im Modal, wird das
       Neuzeichnen aufgeschoben und beim Verlassen des Feldes nachgeholt statt verworfen. */
    var doRender=function(){var b2=document.getElementById('modalBody');if(b2&&b2.querySelector('.lu-view'))render()};
    if(typeof window.__uiSyncWhenIdle==='function'){window.__uiSyncWhenIdle('remoteModal:lu',function(){return document.getElementById('modalBody')},doRender);return;}
    var ae=document.activeElement;
    if(ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
    render();
  }catch(_e){}
});
  function bodyHTML(){
    if(window.__srSyncToLivelihood)window.__srSyncToLivelihood();
    materialize();
    const inM=monthly('income'),exM=monthly('expenses'),avail=inM-exM;
    const hint=caseOpen()?'':'<div class="hk-hint">Es ist kein Fall geöffnet. Bitte zuerst einen Fall öffnen.</div>';
    return `<div class="lu-view">${hint}${window.__moduleCaseSwitcherHTML?window.__moduleCaseSwitcherHTML('livelihood','Fall wechseln (lädt die Lebensunterhalt-Daten dieses Falls zum Bearbeiten)'):''}
      <div class="modal-scroll" style="padding-right:4px">
      <p class="mobile-desktop-context-note-v173" style="color:var(--muted);margin:4px 0 8px">Monatlicher Lebensunterhalt der betreuten Person (Einnahmen &amp; Ausgaben). Wird ins Stammdatenblatt „06 - Lebensunterhalt" exportiert und dient den Berichten als Datengrundlage.</p>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 12px">
        <input id="luAnalysisInput" type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.json,.xml,.html,.htm,.eml,.docx,.odt,.ods,.xlsx,.xls,.xlsm" onchange="window.__luAnalyzeDocuments(this.files);this.value=''">
        <button type="button" class="btn light" onclick="document.getElementById('luAnalysisInput')?.click()">Bescheide/Kontoauszüge auswerten</button>
        <button type="button" class="btn light" onclick="window.__luLoadBenefits()">Leistungen aus Stammdaten laden</button>
        <span style="font-size:12px;color:var(--muted)">Bescheide, Bankauszüge und Kontoübersichten per OCR/KI prüfen; Übernahme erfolgt erst nach Auswahl.</span>
      </div>
      ${luSuggestionHTML()}
      <h4 style="color:#1f7a3d">Einnahmen</h4>
      <div style="overflow-x:auto"><table class="hk-table">
        <thead><tr><th>Kategorie</th><th>Bezeichnung</th><th>Leistungsträger</th><th>Frequenz</th><th>Summe gesamt (€)</th><th>monatlich (€)</th><th></th></tr></thead>
        <tbody>${incRows()}</tbody></table></div>
      <div class="lu-sec-sum">Einnahmen monatlich: ${euro(inM)}</div>
      <button type="button" class="btn light" onclick="window.__luAdd('income')">+ Einnahme hinzufügen</button>
      <h4 style="color:#8a1f1f">Ausgaben</h4>
      <p style="color:var(--muted);font-size:11px;margin:-2px 0 6px">Laufende Raten aus „Schuldenregulierung" erscheinen hier automatisch und schreibgeschützt (🔒 SR) – dort verwalten.</p>
      <div style="overflow-x:auto"><table class="hk-table">
        <thead><tr><th>Kategorie</th><th>Bezeichnung</th><th>Gläubiger</th><th>Frequenz</th><th>Summe gesamt (€)</th><th>monatlich (€)</th><th>Status / Stadium</th><th>Ratenzahlung bis…</th><th></th></tr></thead>
        <tbody>${expRows()}</tbody></table></div>
      <div class="lu-sec-sum">Ausgaben monatlich: ${euro(exM)}</div>
      <button type="button" class="btn light" onclick="window.__luAdd('expenses')">+ Ausgabe hinzufügen</button>
      <div class="lu-net"><span>Einnahmen: ${euro(inM)}</span><span>Ausgaben: ${euro(exM)}</span><span>Verfügbar monatlich: <span class="${avail<0?'neg':''}">${euro(avail)}</span></span></div>
      </div>
    </div>`;
  }
  function docLinks(){
    if(typeof window.__finReportLink!=='function')return '';
    return '<span style="color:var(--muted);font-size:12px;align-self:center">In Bericht übernehmen &amp; öffnen:</span>'+
      window.__finReportLink('annual_assets','Jahresbericht')+window.__finReportLink('accounting','Rechnungslegung')+window.__finReportLink('initial','Anfangsbericht')+window.__finReportLink('closing','Endbericht');
  }
  function render(){if(lumOwned()&&LUM.form)return;if(lumMobile()){lumRender();return}const b=document.getElementById('modalBody');if(!b)return;const sc=b.querySelector('.modal-scroll')||b;const top=sc.scrollTop;b.innerHTML=bodyHTML();const s2=b.querySelector('.modal-scroll')||b;s2.scrollTop=top;}
  window.openLebensunterhaltModal=function(){if(lumMobile()){lumOpen();return}document.getElementById('modalTitle').textContent='Lebensunterhalt';document.getElementById('modalBody').innerHTML=bodyHTML();document.getElementById('modal').classList.remove('hidden');if(window.__finMountFooterLinks)window.__finMountFooterLinks();};
  window.__luRender=render;
  window.__luLoadBenefits=luLoadBenefitsIntoIncome;
  /* Kopflose Anlage fuer den Schnelldialog (2026-07-26): wie __luAdd, aber ohne render(). */
  window.__luQuickCreate=function(k,initial){
    const base=k==='income'?{id:nid(),category:'',description:'',provider:'',frequency:'',total:'',monthly:''}
                            :{id:nid(),category:'',description:'',creditor:'',frequency:'',total:'',monthly:'',status:''};
    const entry=Object.assign(base,initial&&typeof initial==='object'?initial:{});
    if(!entry.id)entry.id=nid();
    lst(k).push(entry);
    if(k==='income')luSyncIncomeToBenefits();
    saveState();
    const b=document.getElementById('modalBody');
    if(b&&b.querySelector('.lu-view'))render();
    return entry;
  };
  window.__luAdd=function(k,initial){const base=k==='income'?{id:nid(),category:'',description:'',provider:'',frequency:'',total:'',monthly:''}:{id:nid(),category:'',description:'',creditor:'',frequency:'',total:'',monthly:'',status:''};const entry=Object.assign(base,initial&&typeof initial==='object'?initial:{});lst(k).push(entry);if(k==='income')luSyncIncomeToBenefits();saveState();render();return entry;};
  window.__luField=function(k,id,key,val,redraw=true){const e=lst(k).find(x=>x.id===id);if(!e)return;e[key]=val;if(k==='income')luSyncIncomeToBenefits();saveState();if(redraw&&(key==='monthly'||key==='total'))render();};
  window.__luDelete=function(k,id){if(!confirm('Diesen Eintrag wirklich löschen?'))return;const l=lst(k);const i=l.findIndex(x=>x.id===id);const removed=i>=0?l[i]:null;if(i>=0)l.splice(i,1);if(k==='income'){luRemoveBenefitForIncome(removed);luSyncIncomeToBenefits();}saveState();render();};
  function luSchema(){const S={type:'string'},N={type:'number'};const item={type:'object',additionalProperties:false,required:['kind','action','category','description','provider','creditor','frequency','monthly','total','status','validFrom','validTo','decisionDate','evidenceType','confidence','note'],properties:{kind:{type:'string',enum:['income','expenses']},action:{type:'string',enum:['new','change','ignore','review']},category:S,description:S,provider:S,creditor:S,frequency:S,monthly:N,total:N,status:S,validFrom:S,validTo:S,decisionDate:S,evidenceType:S,confidence:N,note:S}};return {type:'object',additionalProperties:false,required:['summary','items'],properties:{summary:S,items:{type:'array',items:item}}};}
  async function luProcessFile(file,i,total){
    try{window.__workToast&&window.__workToast.update('lu-ai',{title:'Lebensunterhalt: OCR/KI',message:`Unterlage ${i+1} von ${total} wird gelesen …`,progress:.08+(.34*(i/Math.max(1,total)))});}catch(_e){}
    let p=null;
    if(typeof aiProcessSupplementalFileV45==='function')p=await aiProcessSupplementalFileV45(file);
    const mime=String(file.type||p?.mime||'').toLowerCase(),ext=String(file.name||'').split('.').pop().toLowerCase();
    if((!p||!String(p.text||'').trim())&&(mime==='application/pdf'||mime.startsWith('image/')||['pdf','png','jpg','jpeg','webp'].includes(ext))&&typeof accLocalOcrTextV1575==='function'){
      const inv={__ocrToastId:'lu-ai',__ocrToastTitle:'Lebensunterhalt: OCR/KI',__ocrToastGrouped:true};
      const r=await accLocalOcrTextV1575(file,inv);
      p=Object.assign(p||{name:file.name,size:file.size,mime:file.type||'application/octet-stream'}, {text:r&&r.text||'', method:r&&r.method||'OCR'});
      if(!p.dataUrl&&typeof fileToDataURL==='function'){p.dataUrl=await fileToDataURL(file);p.data=String(p.dataUrl).split(',')[1]||'';}
    }
    if(!p){const dataUrl=typeof fileToDataURL==='function'?await fileToDataURL(file):'';p={name:file.name,size:file.size,mime:file.type||'application/octet-stream',dataUrl,data:String(dataUrl).split(',')[1]||'',text:'',method:'Originaldatei'};}
    return p;
  }
  function luPrompt(files){
    const base=(window.__aiTpl?window.__aiTpl('lu.system'):(window.AI_PROMPT_DEFAULTS&&window.AI_PROMPT_DEFAULTS['lu.system']))||'Analysiere Unterlagen zum Lebensunterhalt einer rechtlich betreuten Person.';
    const ctx={casePerson:((state.caseData&&state.caseData.person)||{}),existing:L()};
    return base+`\n\nAKTUELLER FALL UND BESTEHENDE EINTRÄGE:\n${JSON.stringify(ctx)}\n\nDATEIEN:\n${files.map(f=>`${f.name}: ${f.method||f.mime||''}, Textzeichen ${(f.text||'').length}`).join('\n')}\n\nGib ausschließlich JSON zurück.`;
  }
  window.__luAnalyzeDocuments=async function(fileList){
    if(lumMobile()&&lumOwned())return lumAnalyze([...(fileList||[])]);
    const files=[...(fileList||[])];if(!files.length)return;
    const cfg=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
    if(!cfg||typeof providerCall!=='function'||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(cfg.provider)){toast('Bitte zuerst die KI-Direktverbindung konfigurieren.');if(typeof showAISettings==='function')showAISettings();return;}
    try{window.__workToast&&window.__workToast.start('lu-ai',{title:'Lebensunterhalt: OCR/KI',message:'Unterlagen werden vorbereitet …',progress:.04});}catch(_e){}
    try{
      const processed=[];for(let i=0;i<files.length;i++)processed.push(await luProcessFile(files[i],i,files.length));
      try{window.__workToast&&window.__workToast.update('lu-ai',{title:'Lebensunterhalt: OCR/KI',message:'KI erkennt Bescheide, Änderungen und regelmäßige Einkünfte …',progress:.58});}catch(_e){}
      window.__aiModuleKey='livelihood';
      const obj=await providerCall(luPrompt(processed),luSchema(),cfg,[],'extract',processed);
      luAiSuggestions=(obj&&Array.isArray(obj.items)?obj.items:[]).filter(x=>x&&x.action!=='ignore').map(x=>Object.assign({kind:'income',action:'review',category:'',description:'',provider:'',creditor:'',frequency:'monatlich',monthly:0,total:0,status:'',validFrom:'',validTo:'',decisionDate:'',evidenceType:'',confidence:0,note:''},x));
      try{window.__workToast&&window.__workToast.success('lu-ai',luAiSuggestions.length?`${luAiSuggestions.length} Vorschlag/Vorschläge erkannt.`:'Keine belastbaren Vorschläge erkannt.',{title:'Lebensunterhalt: OCR/KI'});}catch(_e){}
      render();
    }catch(e){console.error(e);try{window.__workToast&&window.__workToast.error('lu-ai','Analyse fehlgeschlagen: '+(e&&e.message||e),{title:'Lebensunterhalt: OCR/KI'});}catch(_e){}toast('Analyse fehlgeschlagen: '+(e&&e.message||e));}
  };
  window.__luClearAiSuggestions=function(){luAiSuggestions=[];render();};
  window.__luApplyAiSuggestions=function(){
    let applied=0;
    luAiSuggestions.forEach((s,i)=>{const cb=document.getElementById('luAiSug_'+i);if(cb&&!cb.checked)return;const k=s.kind==='expenses'?'expenses':'income';const base=k==='income'?{id:nid(),category:'',description:'',provider:'',frequency:'monatlich',total:'',monthly:''}:{id:nid(),category:'',description:'',creditor:'',frequency:'monatlich',total:'',monthly:'',status:''};const item=Object.assign(base,s);if(k==='expenses'&&!item.creditor)item.creditor=item.provider||'';let e=s.action==='change'?luFindMatch(k,item):null;if(!e)e=luFindMatch(k,item);if(e&&s.action!=='new'){['category','description','provider','creditor','frequency','total','monthly','status','validFrom','validTo','decisionDate'].forEach(key=>{if(item[key]!==''&&item[key]!=null)e[key]=item[key];});applied++;return}if(!e){lst(k).push(item);applied++;}});
    luSyncIncomeToBenefits();luAiSuggestions=[];saveState();render();toast(applied?`${applied} Vorschlag/Vorschläge übernommen.`:'Keine Vorschläge übernommen.');
  };
  // Mobile editor over the existing livelihood arrays and benefit synchronization.
  const LUM={root:null,tab:'income',screen:'list',key:'income',id:'',query:'',search:false,category:'all',frequency:'all',status:'all',origin:'all',sort:'original',limit:60,form:null,guard:null,busy:false,caseId:'',caseData:null,baseline:'',benefitsBaseline:'',suggestionContext:null,selected:new Set()};
  const lumUI=()=>window.__mobileUI;
  const lumN=(tag,cls,text)=>lumUI().node(tag,cls,text);
  const lumB=(label,onClick,extra={})=>lumUI().button({label,onClick,...extra});
  function lumMobile(){return !!lumUI()&&document.documentElement.classList.contains('mobile-online-active')}
  function lumCase(){return String(window.__offenerFallId?.()||window.__activeServerCaseId||'')}
  function lumOwned(){return !!LUM.root?.isConnected&&document.querySelector('#modal:not(.hidden) #modalBody')?.contains(LUM.root)}
  function lumCanWrite(){return caseOpen()&&!window.__mwReadOnly&&(typeof permissionValue!=='function'||permissionValue(window.__currentUser,'editCases'))}
  function lumEditable(k,e){return lumCanWrite()&&!(k==='expenses'&&e?.source==='schuldenregulierung')}
  function lumFind(k,id){return ['income','expenses'].includes(k)?lst(k).find(e=>e.id===id):null}
  function lumName(){try{return fullName()||'Kein Fall geöffnet'}catch(_e){return 'Lebensunterhalt'}}
  function lumOrigin(e){return e.source==='schuldenregulierung'?'Schuldenregulierung':e.source==='stammdaten'?'Stammdaten':e.source==='document-analysis'?'Unterlagenauswertung':String(e.sourceRef||'').startsWith('bank:')?'Banking':e.source||'Manuell'}
  function lumValue(v){return v==null||String(v).trim()===''?'Wert offen':euro(num(v))}
  function lumReset(){LUM.guard?.release();LUM.guard=null;LUM.form=null;LUM.baseline='';LUM.benefitsBaseline=''}
  function lumMount(options){const view=lumUI().createView(options);lumUI().mount('livelihood',view,'lu-view lu-mobile-view');window.__finUnmountFooterLinks?.();LUM.root=view.root;view.root.dataset.livelihoodScreen=LUM.screen;view.root.addEventListener('click',ev=>{if(LUM.busy){ev.preventDefault();ev.stopImmediatePropagation()}},true);return view}
  function lumRows(){const k=LUM.tab==='expenses'?'expenses':'income',q=luNorm(LUM.query);return lst(k).filter(e=>(LUM.category==='all'||e.category===LUM.category)&&(LUM.frequency==='all'||e.frequency===LUM.frequency)&&(LUM.status==='all'||e.status===LUM.status)&&(LUM.origin==='all'||(LUM.origin==='linked'?!!e.__syncBenefit:lumOrigin(e)===LUM.origin))&&(!q||[e.category,e.description,e.provider,e.creditor,e.frequency,e.total,e.monthly,e.status,e.fileNumber,lumOrigin(e)].some(v=>luNorm(v).includes(q)))).slice().sort((a,b)=>LUM.sort==='amount'?num(b.monthly)-num(a.monthly):LUM.sort==='category'?String(a.category||'').localeCompare(String(b.category||''),'de'):0)}
  function lumSummary(body){const inc=monthly('income'),exp=monthly('expenses'),box=lumN('div','lum-summary');box.append(lumN('small','','Monatlich verfügbar'),lumN('strong',inc-exp<0?'lum-negative':'',euro(inc-exp)));const totals=lumN('div','lum-totals');for(const [label,value] of [['Einnahmen',inc],['Ausgaben',exp]]){const item=lumN('div');item.append(lumN('small','',label),lumN('b','',euro(value)));totals.append(item)}box.append(totals,lumN('small','lum-total-scope','Gesamte Monatswerte vor Filter'));body.append(box)}
  function lumRender(){
    if(LUM.form)return;
    window.__srSyncToLivelihood?.();materialize();
    if(LUM.screen==='suggestions'&&luAiSuggestions.length)return lumSuggestions();
    if(LUM.screen==='detail'&&lumFind(LUM.key,LUM.id))return lumDetail(LUM.key,LUM.id);
    LUM.screen='list';LUM.id='';const body=lumN('div','lum-list');
    lumMount({title:'Lebensunterhalt',subtitle:lumName(),body,actions:[{label:'Lebensunterhalt durchsuchen',icon:'search',iconOnly:true,onClick:()=>{if(LUM.tab==='balance')LUM.tab='income';LUM.search=!LUM.search;lumRender();if(LUM.search)LUM.root.querySelector('[type=search]')?.focus()}},{label:'Lebensunterhalt filtern',icon:'filter',iconOnly:true,onClick:lumFilter},{label:'Weitere Lebensunterhaltsaktionen',icon:'more',iconOnly:true,onClick:lumMenu}],footer:lumCanWrite()?[{label:'Posten hinzufügen',icon:'plus',primary:true,onClick:()=>lumForm(LUM.tab==='expenses'?'expenses':'income','')}]:[]});
    if(!caseOpen()||!lumCanWrite())body.append(lumN('p','lum-notice',caseOpen()?'Schreibgeschützte Ansicht.':'Bitte zuerst einen Fall öffnen.'));
    const tabs=lumN('nav','lum-segments');tabs.setAttribute('aria-label','Lebensunterhaltsbereich');for(const [v,label] of [['income','Einnahmen'],['expenses','Ausgaben'],['balance','Bilanz']]){const b=lumB(label,()=>{LUM.tab=v;LUM.limit=60;lumRender()});b.setAttribute('aria-pressed',String(v===LUM.tab));tabs.append(b)}body.append(tabs);lumSummary(body);
    if(luAiSuggestions.length&&LUM.suggestionContext?.caseId===lumCase())body.append(lumB(luAiSuggestions.length+' Vorschläge prüfen',lumSuggestions,{className:'lum-analysis-link'}));
    if(LUM.tab==='balance'){
      for(const [k,label] of [['income','Einnahmen nach Kategorie'],['expenses','Ausgaben nach Kategorie']]){const map=new Map();lst(k).forEach(e=>map.set(e.category||'Ohne Kategorie',(map.get(e.category||'Ohne Kategorie')||0)+num(e.monthly)));body.append(lumUI().section(label,[...map].map(([name,value])=>[name,euro(value)])))}
      body.append(lumN('p','lum-notice','Die Bilanz verwendet die gespeicherten Monatsbeträge aller Posten. Gesamtbetrag und Zahlintervall werden unverändert geführt.'));return;
    }
    if(LUM.search||LUM.query){const wrap=lumN('div','lum-search'),input=lumN('input');input.type='search';input.value=LUM.query;input.placeholder='Bezeichnung, Träger, Kategorie …';input.setAttribute('aria-label','Posten durchsuchen');input.oninput=()=>{LUM.query=input.value;LUM.limit=60;fill()};wrap.append(input,lumB('Suche löschen',()=>{LUM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));body.append(wrap)}
    const count=lumN('p','lum-count'),rows=lumN('div','lum-rows');body.append(count,rows);
    function fill(){const matches=lumRows();count.textContent=matches.length+' von '+lst(LUM.tab).length+' Posten';rows.replaceChildren();if(!matches.length)rows.append(lumN('p','lum-empty','Keine Posten in dieser Auswahl.'));for(const e of matches.slice(0,LUM.limit)){const row=lumN('button','lum-row');row.type='button';row.dataset.livelihoodId=e.id;row.dataset.livelihoodKey=LUM.tab;row.onclick=()=>lumDetail(LUM.tab,e.id);const top=lumN('div','lum-row-top');top.append(lumN('strong','',e.description||e.category||'Posten ohne Bezeichnung'),lumN('strong','lum-amount',lumValue(e.monthly)));row.append(top,lumN('small','','pro Monat · '+(e.frequency||'Intervall offen')),lumN('p','',[e.category,e.provider||e.creditor].filter(Boolean).join(' · ')),lumN('small','lum-row-foot',[e.status,lumOrigin(e)].filter(Boolean).join(' · ')));rows.append(row)}if(matches.length>LUM.limit)rows.append(lumB('Weitere '+Math.min(60,matches.length-LUM.limit)+' anzeigen',()=>{LUM.limit+=60;fill()}))}fill();
  }
  function lumFilter(){const body=lumN('div','lum-filter'),all=[...lst('income'),...lst('expenses')],draft={category:LUM.category,frequency:LUM.frequency,status:LUM.status,origin:LUM.origin,sort:LUM.sort},choices=k=>[...new Set(all.map(e=>e[k]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de')).map(v=>[v,v]);const draw=()=>{body.replaceChildren();for(const [key,label,opts] of [['category','Kategorie',[['all','Alle Kategorien'],...choices('category')]],['frequency','Zahlintervall',[['all','Alle Intervalle'],...choices('frequency')]],['status','Status',[['all','Alle Status'],...choices('status')]],['origin','Herkunft',[['all','Alle Posten'],['Manuell','Manuell'],['Stammdaten','Aus Stammdaten geladen'],['linked','Mit Stammdaten verknüpft'],['Schuldenregulierung','Schuldenregulierung'],['Banking','Banking'],['Unterlagenauswertung','Unterlagenauswertung']]],['sort','Sortierung',[['original','Reihenfolge der Erfassung'],['category','Kategorie A–Z'],['amount','Höchster Monatswert zuerst']]]])lumUI().field(body,label,opts,draft[key],v=>draft[key]=v)};draw();lumUI().openFilter({title:'Lebensunterhalt filtern',content:body,onReset:()=>{Object.assign(draft,{category:'all',frequency:'all',status:'all',origin:'all',sort:'original'});draw()},onApply:()=>{Object.assign(LUM,draft,{limit:60});if(LUM.tab==='balance')LUM.tab='income';lumRender()}})}
  function lumFields(k,e){const fields=[['Kategorie',e.category],['Bezeichnung',e.description],[k==='income'?'Leistungsträger':'Gläubiger',k==='income'?e.provider:e.creditor],['Zahlintervall',e.frequency],['Gesamtbetrag',lumValue(e.total)],['Monatlicher Betrag',lumValue(e.monthly)]];for(const [label,key] of [['Status','status'],['Ratenzahlung bis','ratenzahlungBis'],['Aktenzeichen','fileNumber'],['Gültig ab','validFrom'],['Gültig bis','validTo'],['Bescheiddatum','decisionDate'],['Rechtsgrundlage','basis'],['Hinweis','note'],['Unterlagenart','evidenceType']])if(e[key]!=null&&e[key]!=='')fields.push([label,e[key]]);fields.push(['Herkunft',lumOrigin(e)]);if(e.__syncBenefit)fields.push(['Stammdaten','Mit Leistungen verknüpft']);return fields}
  function lumDetail(k,id){const e=lumFind(k,id);if(!e){LUM.screen='list';return lumRender()}LUM.screen='detail';LUM.key=k;LUM.id=id;const body=lumN('div','lum-detail');body.append(lumUI().section(k==='income'?'Einnahme':'Ausgabe',lumFields(k,e)));if(e.source==='schuldenregulierung')body.append(lumN('p','lum-notice','Diese Rate wird in der Schuldenregulierung gepflegt und hier automatisch übernommen. Sie ist in dieser Ansicht schreibgeschützt.'));lumMount({kind:'detail',title:k==='income'?'Einnahme':'Ausgabe',subtitle:lumName(),onBack:()=>{LUM.screen='list';LUM.tab=k;lumRender()},actions:lumEditable(k,e)?[{label:'Posten löschen',icon:'close',iconOnly:true,onClick:()=>lumDelete(k,id)}]:[],body,footer:lumEditable(k,e)?[{label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>lumForm(k,id)}]:[]})}
  function lumBack(){const run=()=>{lumReset();LUM.screen=LUM.id&&lumFind(LUM.key,LUM.id)?'detail':'list';lumRender()};if(LUM.guard)return LUM.guard.leave(run);run()}
  function lumInput(form,name,label,type,value,combo){const wrap=lumN('label','lum-field'),input=lumN(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.name=name;input.value=value??'';input.setAttribute('aria-label',label);if(type==='number')input.step='0.01';if(combo){input.dataset.combo=combo;input.autocomplete='off'}wrap.append(lumN('span','',label),input);form.append(wrap);return input}
  function lumForm(k,id){const e=id?lumFind(k,id):null;if(!lumEditable(k,e)||id&&!e)return;LUM.key=k;LUM.id=id;LUM.caseId=lumCase();LUM.caseData=state.caseData;LUM.baseline=e?JSON.stringify(e):'';LUM.benefitsBaseline=JSON.stringify({income:lst('income'),benefits:state.caseData.benefits});LUM.screen='form';const form=lumN('form','lum-form');form.noValidate=true;form.onsubmit=ev=>{ev.preventDefault();lumSave()};const draft=e||{};
    if(!id){const select=lumUI().field(form,'Art',[['income','Einnahme'],['expenses','Ausgabe']],k,v=>{form.dataset.kind=v;who.textContent=v==='income'?'Leistungsträger':'Gläubiger';party.setAttribute('aria-label',who.textContent);category.dataset.combo=v==='income'?'luIncomeCats':'luExpenseCats';extra.hidden=v!=='expenses'});select.name='kind'}form.dataset.kind=k;
    const category=lumInput(form,'category','Kategorie','text',draft.category,k==='income'?'luIncomeCats':'luExpenseCats');lumInput(form,'description','Bezeichnung','textarea',draft.description);const party=lumInput(form,'party',k==='income'?'Leistungsträger':'Gläubiger','text',k==='income'?draft.provider:draft.creditor),who=party.parentNode.querySelector('span');lumInput(form,'frequency','Zahlintervall','text',draft.frequency,'luFreq');lumInput(form,'total','Gesamtbetrag in €','number',draft.total);lumInput(form,'monthly','Monatlicher Betrag in €','number',draft.monthly);const extra=lumN('div','lum-extra-fields');extra.hidden=k!=='expenses';lumInput(extra,'status','Status / Stadium','text',draft.status,'luStatus');lumInput(extra,'ratenzahlungBis','Ratenzahlung bis','date',draft.ratenzahlungBis);form.append(extra);LUM.form=form;lumMount({kind:'form',title:id?'Posten bearbeiten':'Neuer Posten',subtitle:lumName()+' · Noch nicht gespeichert',body:form,onBack:lumBack,footer:[{label:'Abbrechen',onClick:lumBack},{label:'Speichern',icon:'check',primary:true,onClick:lumSave}]});LUM.guard=lumUI().guardForm({root:LUM.root,discard:lumReset})}
  function lumSnapshot(){return JSON.stringify({livelihood:L(),benefits:state.caseData.benefits})}
  function lumPersist(run,syncIncome){const cd=state.caseData,copy=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v)),before={livelihood:copy(cd.livelihood),benefits:copy(cd.benefits),derived:copy(cd.derived),reports:copy(state.reports)};try{const result=run(),persist=saveState;try{saveState=()=>{};if(syncIncome)luSyncIncomeToBenefits()}finally{saveState=persist}persist();luRefreshInd();return result}catch(error){for(const k of ['livelihood','benefits','derived']){if(before[k]===undefined)delete cd[k];else cd[k]=before[k]}if(before.reports===undefined)delete state.reports;else state.reports=before.reports;throw error}}
  function lumCommit(values){if(!lumCanWrite()||LUM.caseId!==lumCase()||LUM.caseData!==state.caseData)throw new Error('Der geöffnete Fall hat sich geändert. Ihre Eingaben bleiben erhalten.');const k=LUM.id?LUM.key:values.kind;if(!['income','expenses'].includes(k))throw new Error('Bitte Einnahme oder Ausgabe wählen.');const e=LUM.id?lumFind(k,LUM.id):null;if(LUM.id&&(!e||!lumEditable(k,e)||JSON.stringify(e)!==LUM.baseline))throw new Error('Dieser Posten wurde zwischenzeitlich geändert oder gelöscht. Ihre Eingaben bleiben zur Prüfung erhalten.');if(k==='income'&&JSON.stringify({income:lst('income'),benefits:state.caseData.benefits})!==LUM.benefitsBaseline)throw new Error('Die verknüpften Leistungen haben sich geändert. Bitte den aktuellen Stand prüfen.');for(const field of ['total','monthly'])if(values[field]!==''&&!Number.isFinite(Number(values[field])))throw new Error('Bitte gültige Beträge eingeben.');return lumPersist(()=>{const row=e||{id:nid()};Object.assign(row,{category:String(values.category??''),description:String(values.description??''),frequency:String(values.frequency??''),total:String(values.total??''),monthly:String(values.monthly??''),[k==='income'?'provider':'creditor']:String(values.party??'')});if(k==='expenses')Object.assign(row,{status:String(values.status??''),ratenzahlungBis:String(values.ratenzahlungBis??'')});if(!e)lst(k).push(row);return {key:k,id:row.id}},k==='income')}
  function lumError(error){let box=LUM.root?.querySelector('.lum-error');if(!box){box=lumN('p','lum-notice lum-error');box.setAttribute('role','alert');LUM.root?.querySelector('.mobile-ui-body')?.prepend(box)}box.textContent=error.message||String(error);box.scrollIntoView({block:'nearest'})}
  async function lumSave(){if(!LUM.form||LUM.busy)return;const invalid=[...LUM.form.querySelectorAll('input,select,textarea')].find(e=>!e.closest('[hidden]')&&!e.checkValidity());if(invalid){invalid.reportValidity();return}LUM.busy=true;LUM.guard.busy=true;try{const result=lumCommit(Object.fromEntries(new FormData(LUM.form)));Object.assign(LUM,{key:result.key,id:result.id,baseline:JSON.stringify(lumFind(result.key,result.id)),benefitsBaseline:JSON.stringify({income:lst('income'),benefits:state.caseData.benefits})});await window.__saveCaseNow?.();lumReset();Object.assign(LUM,{key:result.key,id:result.id,tab:result.key,screen:'detail'});lumRender();toast('Posten gespeichert.')}catch(error){lumError(error)}finally{LUM.busy=false;if(LUM.guard)LUM.guard.busy=false}}
  function lumDelete(k,id){const e=lumFind(k,id);if(!e||!lumEditable(k,e))return;const context=state.caseData,snapshot=JSON.stringify(e);lumUI().openSheet('Posten löschen?',body=>{body.classList.add('mobile-module-menu');body.append(lumN('p','',e.description||e.category||'Posten'),lumN('p','',k==='income'?'Die zugehörige Leistung in den Stammdaten wird ebenfalls entfernt.':'Die Ausgabe wird aus dem Lebensunterhalt entfernt.'),lumB('Abbrechen',()=>lumUI().closeSheet()),lumB('Posten endgültig löschen',()=>{const now=lumFind(k,id);if(context!==state.caseData||!now||!lumEditable(k,now)||JSON.stringify(now)!==snapshot){lumUI().closeSheet();lumError(new Error('Der Posten hat sich geändert. Bitte erneut prüfen.'));return}try{lumPersist(()=>{lst(k).splice(lst(k).indexOf(now),1);if(k==='income')luRemoveBenefitForIncome(now)},k==='income');lumUI().closeSheet();LUM.screen='list';LUM.tab=k;lumRender()}catch(error){lumUI().closeSheet();lumError(error)}}))})}
  async function lumBusy(run,message){if(LUM.busy)return;const root=LUM.root,guard=lumUI().guardForm({root});LUM.busy=true;guard.busy=true;root.setAttribute('aria-busy','true');const status=lumN('p','lum-notice',message||'Wird geladen …');status.setAttribute('role','status');root.querySelector('.mobile-ui-body')?.prepend(status);try{return await run()}catch(error){lumError(error)}finally{LUM.busy=false;guard.release();root.removeAttribute('aria-busy');status.remove()}}
  function lumReports(){lumUI().openSheet('In Bericht übernehmen',body=>{body.classList.add('mobile-module-menu');body.append(lumN('p','','Der gewählte Fall bleibt geöffnet. Der Jahresbericht übernimmt die Einnahmen; die Rechnungslegung öffnet den vorhandenen Vermögensimport.'));const links=lumN('div');links.innerHTML=docLinks();for(const b of links.querySelectorAll('button')){const match=b.getAttribute('onclick')?.match(/__finOpenReport\('([^']+)'\)/);if(match)body.append(lumB(b.textContent.replace(/^→\s*/,''),()=>{if(!lumCanWrite()||window.__moduleCaseSwitchKeep?.('livelihood')===false)return;lumUI().closeSheet();window.__finOpenReport?.(match[1])}))}})}
  function lumLoadBenefits(){if(!lumCanWrite())return;lumUI().openSheet('Leistungen aus Stammdaten laden',body=>{body.classList.add('mobile-module-menu');body.append(lumN('p','',(state.caseData.benefits||[]).length+' Leistungen für '+lumName()+'. Bestehende passende Einnahmen werden aktualisiert; weitere werden ergänzt.'),lumB('Abbrechen',()=>lumUI().closeSheet()),lumB('Leistungen übernehmen',()=>{if(!lumCanWrite())return;lumUI().closeSheet();try{luLoadBenefitsIntoIncome()}catch(error){lumError(error)}}))})}
  function lumMenu(){lumUI().openSheet('Lebensunterhaltsaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,run)=>body.append(lumB(label,()=>{lumUI().closeSheet();run()}));if(lumCanWrite()){add('Bescheide / Kontoauszüge auswerten',lumChooseFiles);add('Leistungen aus Stammdaten laden',lumLoadBenefits);add('In Bericht übernehmen',lumReports)}if(luAiSuggestions.length&&LUM.suggestionContext?.caseId===lumCase())add('Auswertung prüfen',lumSuggestions);const switcher=window.__moduleCaseSwitcherHTML?.('livelihood');if(switcher)add('Fall wechseln',()=>lumUI().openSheet('Lebensunterhalt eines anderen Falls',b=>{const content=lumN('div','lum-case-switch');content.innerHTML=switcher;const select=content.querySelector('select');select?.setAttribute('aria-label','Fall für Lebensunterhalt');if(select)select.onchange=()=>{lumUI().closeSheet();lumBusy(()=>window.__moduleCaseSwitchGo('livelihood',select.value),'Fall wird geladen …')};b.append(content)}))})}
  function lumChooseFiles(){if(!lumCanWrite())return;const input=lumN('input');input.type='file';input.multiple=true;input.hidden=true;input.accept='.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.json,.xml,.html,.htm,.eml,.docx,.odt,.ods,.xlsx,.xls,.xlsm';input.id='luMobileAnalysisInput';input.onchange=()=>{const files=[...input.files];input.remove();lumAnalyze(files)};LUM.root.append(input);input.click()}
  function lumAnalysisCurrent(context){return context.caseId===lumCase()&&context.caseData===state.caseData&&lumCanWrite()}
  async function lumAnalyze(files){if(!files.length||!lumCanWrite())return;const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;if(!cfg||typeof providerCall!=='function'||!aiProviderKeyConfigured(cfg.provider)){toast('Bitte zuerst die KI-Direktverbindung konfigurieren.');return}const context={caseId:lumCase(),caseData:state.caseData,baseline:lumSnapshot()};return lumBusy(async()=>{const processed=[];for(let i=0;i<files.length;i++)processed.push(await luProcessFile(files[i],i,files.length));if(!lumAnalysisCurrent(context))throw new Error('Der Fall hat sich während der Auswertung geändert. Bitte erneut starten.');window.__aiModuleKey='livelihood';const obj=await providerCall(luPrompt(processed),luSchema(),cfg,[],'extract',processed);if(!lumAnalysisCurrent(context))throw new Error('Die Auswertung gehört zu einem inzwischen geschlossenen Fall. Es wurde nichts übernommen.');luAiSuggestions=(Array.isArray(obj?.items)?obj.items:[]).filter(s=>s&&s.action!=='ignore').map(s=>({...s,kind:s.kind==='expenses'?'expenses':'income'}));LUM.suggestionContext=context;LUM.selected=new Set(luAiSuggestions.map((_,i)=>i));if(luAiSuggestions.length)lumSuggestions();else{LUM.screen='list';lumRender();toast('Keine belastbaren Vorschläge erkannt.')}},'Unterlagen werden ausgewertet …')}
  function lumSuggestions(){LUM.screen='suggestions';const body=lumN('div','lum-suggestions');body.append(lumN('p','lum-notice','Bitte alle erkannten Angaben prüfen. Erst „Ausgewählte übernehmen“ ändert die gespeicherten Posten.'));luAiSuggestions.forEach((s,i)=>{const card=lumN('article','lum-suggestion'),label=lumN('label','lum-suggestion-choice'),cb=lumN('input');cb.type='checkbox';cb.checked=LUM.selected.has(i);cb.setAttribute('aria-label','Vorschlag '+(i+1)+' übernehmen');cb.onchange=()=>cb.checked?LUM.selected.add(i):LUM.selected.delete(i);label.append(cb,lumN('strong','',(s.action==='change'?'Änderung':'Vorschlag')+' · '+(s.kind==='expenses'?'Ausgabe':'Einnahme')));card.append(label,lumUI().section(s.description||'Ohne Bezeichnung',lumFields(s.kind,{...s,source:'document-analysis'})));if(s.confidence!=null)card.append(lumN('p','lum-confidence','Erkennungssicherheit: '+Math.round(Number(s.confidence)*100)+' %'));body.append(card)});lumMount({title:'Auswertung prüfen',subtitle:lumName()+' · '+luAiSuggestions.length+' Vorschläge',kind:'detail',body,onBack:()=>{LUM.screen='list';lumRender()},actions:[{label:'Auswertung verwerfen',icon:'close',iconOnly:true,onClick:()=>{luAiSuggestions=[];LUM.suggestionContext=null;LUM.screen='list';lumRender()}}],footer:lumCanWrite()?[{label:'Ausgewählte übernehmen',primary:true,icon:'check',onClick:lumApply}]:[]})}
  function lumApply(){if(LUM.busy||!lumCanWrite())return;try{const context=LUM.suggestionContext;if(!context||!lumAnalysisCurrent(context)||context.baseline!==lumSnapshot())throw new Error('Der Fall oder seine Posten haben sich seit Beginn der Auswertung geändert. Bitte die Vorschläge mit dem aktuellen Stand prüfen und neu auswerten.');const selected=luAiSuggestions.filter((_,i)=>LUM.selected.has(i));if(!selected.length){toast('Bitte mindestens einen Vorschlag auswählen.');return}for(const s of selected){const match=luFindMatch(s.kind,s);if(match&&!lumEditable(s.kind,match))throw new Error('Eine vorgeschlagene Änderung betrifft eine Rate aus der Schuldenregulierung. Bitte dort bearbeiten.')}lumPersist(()=>{for(const s of selected){const k=s.kind,item={id:nid(),category:'',description:'',provider:'',creditor:'',frequency:'monatlich',total:'',monthly:'',status:'',...s};if(k==='expenses'&&!item.creditor)item.creditor=item.provider||'';const e=luFindMatch(k,item);if(e&&s.action!=='new'){for(const key of ['category','description','provider','creditor','frequency','total','monthly','status','validFrom','validTo','decisionDate'])if(item[key]!==''&&item[key]!=null)e[key]=item[key]}else if(!e)lst(k).push({...item,source:'document-analysis'})}},true);luAiSuggestions=[];LUM.suggestionContext=null;LUM.screen='list';lumRender();toast('Ausgewählte Vorschläge übernommen.')}catch(error){lumError(error)}}
  function lumOpen(){if(LUM.form&&lumOwned()&&LUM.caseId===lumCase())return;lumReset();if(LUM.caseId!==lumCase()){Object.assign(LUM,{category:'all',frequency:'all',status:'all',origin:'all',query:'',tab:'income'});if(LUM.suggestionContext?.caseId!==lumCase()){luAiSuggestions=[];LUM.suggestionContext=null}}LUM.caseId=lumCase();LUM.screen='list';LUM.id='';LUM.limit=60;lumRender()}
  let lumTimer;function lumObserve(){if(lumTimer)return;lumTimer=setTimeout(()=>{lumTimer=null;if(!lumOwned()||LUM.busy||LUM.form)return;if(!lumMobile()){document.getElementById('modalBody').innerHTML=bodyHTML();LUM.root=null;document.getElementById('modalTitle').textContent='Lebensunterhalt';window.__finMountFooterLinks?.()}},40)}
  window.addEventListener('resize',()=>{if(lumMobile()&&!lumOwned()&&document.querySelector('#modal:not(.hidden) .lu-view'))lumOpen();else lumObserve()});
  window.addEventListener('mobileCaseChatReturned',()=>{if(lumOwned()){LUM.guard?.activate();if(!LUM.form)lumRender()}});
  new MutationObserver(lumObserve).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  window.__livelihoodMobile={active:lumOwned,refresh:()=>{if(lumOwned())lumRender()}};

  function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-lebensunterhalt-menu onclick="window.openLebensunterhaltModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg></span><span>Lebensunterhalt</span></span><span class="ai-status-indicator" data-lebensunterhalt-status title="Lebensunterhalt" style="margin-left:auto">•</span></button>`}
  function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-lebensunterhalt-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())});luRefreshInd();}
  /* Sidebar-Indikator (Nutzerwunsch): neutral=keine Daten, grün=Einnahmen≥Ausgaben, rot=Ausgaben>Einnahmen. */
  function luRefreshInd(){
    try{
      const inc=lst('income'),exp=lst('expenses');
      const has=(inc&&inc.length)||(exp&&exp.length);
      const inM=monthly('income'),exM=monthly('expenses');
      document.querySelectorAll('[data-lebensunterhalt-status]').forEach(el=>{
        if(!has){el.className='ai-status-indicator';el.textContent='•';el.title='Keine Lebensunterhalts-Daten eingetragen.';}
        else if(exM>inM){el.className='ai-status-indicator error';el.textContent='!';el.title='Ausgaben ('+euro(exM)+') größer als Einnahmen ('+euro(inM)+').';}
        else{el.className='ai-status-indicator verified';el.textContent='✓';el.title='Lebensunterhalt gesichert (Einnahmen '+euro(inM)+' ≥ Ausgaben '+euro(exM)+').';}
      });
    }catch(_e){}
  }
  setInterval(luRefreshInd,1500);
  window.addEventListener('appLoginReady',install);
  setTimeout(install,720);
})();
