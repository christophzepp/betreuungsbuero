
/* Version 1.61 – Falldokumentationsmenü: Liste/Anlegen/Bearbeiten/Löschen von
   Dokumentationseinträgen, mit Regelvorschlag (lokale Stichwort-Heuristik) und KI-Vorschlag
   (echter KI-Aufruf über die bestehende providerCall-Anbindung) als reine Ausfüllhilfen -
   werden NICHT in die Excel geschrieben, nur die Notizen-Spalte wird persistiert. Ein eigener
   Fall-Wähler erlaubt das Dokumentieren für einen ANDEREN als den gerade sichtbaren Fall, ohne
   die aktuelle Ansicht zu wechseln (schreibt direkt in den Ziel-Registry-Eintrag). */
(function(){
  'use strict';

  /* ===== Vorgabelisten aus dem "Daten"-Blatt lesen (dieselben festen Bereiche, die auch die
     Dropdown-Validierung in "02 - Betreuungsverlauf" speisen). ===== */
  function dokuColLettersV161(ref){let n=0;for(const ch of String(ref||'').toUpperCase())n=n*26+ch.charCodeAt(0)-64;return n}
  function dokuExtractRangeV161(rows,colLetter,r1,r2){
    const col=dokuColLettersV161(colLetter)-1;
    const out=[];
    for(let r=r1-1;r<r2&&r<rows.length;r++){const v=String((rows[r]||[])[col]??'').trim();if(v&&!out.includes(v))out.push(v)}
    return out;
  }
  window.dokuBuildSuggestions=async function(){
    if(!parsedMasterArchive)return;
    try{
      const sh=parsedMasterArchive?.sheets?.find(x=>norm(x.name)===norm('Daten'));
      /* Das "Daten"-Blatt wird für alle sechs Vorgabelisten NUR EINMAL geparst (statt sechsmal
         parallel via Promise.all) - XLSX.sheet() liest das komplette Blatt neu ein, und ein
         sechsfacher Parallel-Parse desselben (teils sehr großen) Blatts kostete bei echten
         Fällen mehrere Sekunden zusätzliche Ladezeit beim Stammdatenimport. */
      const rows=sh?await XLSX.sheet(parsedMasterArchive,sh):[];
      window.__dokuSuggestions={
        year:dokuExtractRangeV161(rows,'Z',2,82),
        actorGroup:dokuExtractRangeV161(rows,'A',263,269),
        actor:dokuExtractRangeV161(rows,'A',272,317),
        type:dokuExtractRangeV161(rows,'A',320,327),
        detail:dokuExtractRangeV161(rows,'A',330,405),
        contactType:dokuExtractRangeV161(rows,'A',247,260)
      };
      dokuEnsureSuggestionDefaultsV161();
    }catch(error){console.warn('Vorgabelisten für die Falldokumentation konnten nicht gelesen werden.',error)}
  };
  const oldImportMasterDokuUiV161=window.importMaster;
  if(typeof oldImportMasterDokuUiV161==='function'){
    window.importMaster=async function(){
      const r=await oldImportMasterDokuUiV161.apply(this,arguments);
      try{await window.dokuBuildSuggestions()}catch(_e){}
      return r;
    };
    try{importMaster=window.importMaster}catch(_e){}
  }

  /* ===== Durchsuchbare Vorschlagsbox (eigenständig, gleiches Muster wie bei den Stammdaten
     dieser Sitzung: EINE gemeinsame, wiederverwendete Box statt einer pro Feld). ===== */
  function dokuEnsureSuggestionDefaultsV161(){
    const uniq=list=>{const seen=new Set(),out=[];(list||[]).forEach(v=>{v=String(v==null?'':v).trim();const k=v.toLowerCase();if(v&&!seen.has(k)){seen.add(k);out.push(v)}});return out};
    const defs=window.__suggestionDefaultsV1||{},ci=defs.ci||{},existing=window.__dokuSuggestions||{};
    const pick=(...lists)=>uniq(lists.flatMap(x=>Array.isArray(x)?x:[]));
    const actorGroups=pick(existing.actorGroup,ci.dokugruppe,defs.dokugruppe,[
      'Betroffene Person / unmittelbares Umfeld','Gerichte, Betreuungsbehörden & Justiz','Sozialleistungsträger & öffentliche Stellen','Gesundheit, Pflege & Rehabilitation','Wohnen, Energie & Kommunikation','Finanzen, Vermögen & Schulden','Arbeit, Bildung & Teilhabe','Vorsorge, Nachlass & Sterbeangelegenheiten','Büroorganisation / interne Bearbeitung','Sonstige Akteure'
    ]);
    const types=pick(existing.type,ci.dokuart,defs.dokuart,[
      'Alltagsorganisation & praktische Unterstützung','Anträge, Verfahren & Rechtliches','Arbeit, Beschäftigung, Bildung & Teilhabe','Beratung, Abstimmung & Hilfeplanung','Betreuungsspezifischer Vorgang','Dokumenten- und Aktenbearbeitung','Finanzen, Vermögen & Schulden','Gesundheit, Pflege & Rehabilitation','Kommunikation & Kontakt','Kontrolle, Prüfung & Nachverfolgung','Wohnen, Aufenthalt & Unterbringung','Vorsorge, Nachlass & Sterbeangelegenheiten','Büroorganisation / interne Bearbeitung','Sonstiger Vorgang'
    ]);
    const actors=pick(existing.actor,ci.dokuakteur,ci.kontaktrolle,[
      'Betreute Person','Familie / Angehörige','Betreuungsgericht (Amtsgericht)','Betreuungsbehörde','Jobcenter','Agentur für Arbeit','Sozialamt','Rentenversicherung / DRV','Krankenkasse / Pflegekasse','Versorgungsamt / Schwerbehindertenrecht','Bank / Sparkasse','Versicherung','Vermieter:in / Wohnungsunternehmen / Hausverwaltung','Hausärzt:in','Fachärzt:innen','Krankenhaus, Klinik, Psychiatrie','Ambulanter Pflegedienst','Stationäre Pflegeeinrichtung / Wohnheim','Rechtsanwält:in / Notar:in','Inkassounternehmen / Gläubiger','Arbeitgeber:in / Ausbildungsbetrieb','Schule / Bildungsträger','Sonstige'
    ]);
    const details=pick(existing.detail,ci.dokudetail,[
      'Antragsstellung','Antrag gestellt','Unterlagen angefordert','Unterlagen eingereicht','Rückfrage beantwortet','Bescheid erhalten','Widerspruch eingelegt','Termin vereinbart','Termin wahrgenommen','Telefonat geführt','E-Mail eingegangen','E-Mail gesendet','Brief eingegangen','Brief versendet','Hausbesuch durchgeführt','Fallbesprechung durchgeführt','Dokument geprüft','Dokument versendet','Zahlung veranlasst','Frist notiert','Sonstiger Vorgang'
    ]);
    const contactTypes=pick(existing.contactType,ci.dokukontakt,[
      'persönlich','persönlich (Betreuungsbüro)','persönlich (Hausbesuch)','telefonisch','Schriftlich (Brief, Fax)','Schriftlich (E-Mail)','E-Mail','Helferkonferenz / Fallbesprechung','Behördentermin','Gerichtstermin','Sonstiges'
    ]);
    window.__dokuSuggestions=existing;
    const ensureSuggestion=(key,vals)=>{if(!Array.isArray(existing[key])||!existing[key].length)existing[key]=vals};
    ensureSuggestion('actorGroup',actorGroups);ensureSuggestion('actor',actors);ensureSuggestion('type',types);ensureSuggestion('detail',details);ensureSuggestion('contactType',contactTypes);
    const data=window.__finComboData;
    const hasItems=raw=>Array.isArray(raw)&&raw.some(g=>Array.isArray(g)?Array.isArray(g[1])&&g[1].length:g&&Array.isArray(g.items)&&g.items.length);
    const ensureCombo=(key,vals)=>{if(data&&!hasItems(data[key])&&vals.length)data[key]=[['',vals]]};
    ensureCombo('doku_actorGroup',existing.actorGroup);ensureCombo('doku_actor',existing.actor);ensureCombo('doku_type',existing.type);ensureCombo('doku_detail',existing.detail);ensureCombo('doku_contactType',existing.contactType);
    return existing;
  }
  window.__dokuEnsureSuggestionDefaults=dokuEnsureSuggestionDefaultsV161;
  function dokuFilterSuggestV161(list,query){
    const q=norm(query||'');
    if(!q)return(list||[]).slice(0,20);
    return(list||[]).filter(v=>norm(v).includes(q)).slice(0,20);
  }
  let dokuSuggestBoxV161=null,dokuSuggestActiveElV161=null;
  function dokuSuggestBoxGetV161(){
    if(dokuSuggestBoxV161)return dokuSuggestBoxV161;
    const box=document.createElement('div');
    box.className='case-switcher-panel doku-suggest-box-v161';
    box.style.display='none';
    document.body.appendChild(box);
    box.addEventListener('mousedown',e=>{
      const item=e.target.closest('[data-suggest-value]');if(!item)return;
      e.preventDefault();
      if(dokuSuggestActiveElV161){
        dokuSuggestActiveElV161.value=item.dataset.suggestValue;
        dokuSuggestActiveElV161.dispatchEvent(new Event('input',{bubbles:true}));
        dokuSuggestActiveElV161.dispatchEvent(new Event('change',{bubbles:true}));
      }
      box.style.display='none';
    });
    document.addEventListener('click',e=>{
      if(box.style.display==='none')return;
      if(e.target===dokuSuggestActiveElV161||box.contains(e.target))return;
      box.style.display='none';
    });
    dokuSuggestBoxV161=box;
    return box;
  }
  function dokuSuggestShowV161(el,key){
    dokuEnsureSuggestionDefaultsV161();
    const list=(window.__dokuSuggestions||{})[key]||[];
    const hits=dokuFilterSuggestV161(list,el.value);
    if(!hits.length){dokuSuggestBoxGetV161().style.display='none';return}
    const box=dokuSuggestBoxGetV161();
    dokuSuggestActiveElV161=el;
    box.innerHTML=hits.map(v=>`<div class="case-switcher-item" data-suggest-value="${escAttr(v)}">${esc(v)}</div>`).join('');
    const r=el.getBoundingClientRect();
    box.style.left=`${r.left+window.scrollX}px`;
    box.style.top=`${r.bottom+window.scrollY+2}px`;
    box.style.width=`${Math.max(r.width,220)}px`;
    box.style.display='block';
  }
  function dokuAttachSuggestV161(id,key){
    const el=document.getElementById(id);if(!el||el.dataset.dokuSuggestWired)return;
    el.dataset.dokuSuggestWired='1';
    el.addEventListener('focus',()=>dokuSuggestShowV161(el,key));
    el.addEventListener('input',()=>dokuSuggestShowV161(el,key));
  }
  function dokuWireSuggestFieldsV161(){
    dokuEnsureSuggestionDefaultsV161();
    const map={dokuActorGroup:'actorGroup',dokuActor:'actor',dokuType:'type',dokuDetail:'detail',dokuContactType:'contactType'};
    Object.keys(map).forEach(id=>{
      const el=document.getElementById(id),key=map[id];if(!el)return;
      if(window.__finComboData){el.setAttribute('data-combo','doku_'+key);el.setAttribute('autocomplete','off');}
      else dokuAttachSuggestV161(id,key);
    });
  }

  /* ===== Regelvorschlag: lokale, sofortige Stichwort-Heuristik (keine KI nötig) - orientiert
     sich an der bereits bestehenden phase4ExcelClassification()-Logik für automatisch erzeugte
     Versandzeilen, erweitert um eine Kontaktart-Erkennung und angewandt auf freien Notiztext. */
  window.dokuRuleSuggest=function(text){
    const hay=String(text||'').toLowerCase();
    let actorGroup='',actor='',type='',detail='',contactType='';
    if(/betreuungsgericht|amtsgericht|\bgericht\b/.test(hay)){actorGroup='Gerichte, Betreuungsbehörden & Justiz';actor='Betreuungsgericht (Amtsgericht)'}
    else if(/betreuungsbehörde/.test(hay)){actorGroup='Gerichte, Betreuungsbehörden & Justiz';actor='Betreuungsbehörde'}
    else if(/jobcenter|bürgergeld|sgb\s*ii\b/.test(hay)){actorGroup='Sozialleistungsträger & öffentliche Stellen';actor='Jobcenter'}
    else if(/familienkasse|kindergeld|agentur für arbeit/.test(hay)){actorGroup='Sozialleistungsträger & öffentliche Stellen';actor='Agentur für Arbeit'}
    else if(/krankenkasse|pflegekasse/.test(hay)){actorGroup='Gesundheit, Pflege & Rehabilitation';actor='Krankenkasse / Pflegekasse'}
    else if(/hausarzt|hausärztin/.test(hay)){actorGroup='Gesundheit, Pflege & Rehabilitation';actor='Hausärzt:in'}
    else if(/klinik|krankenhaus|psychiatrie/.test(hay)){actorGroup='Gesundheit, Pflege & Rehabilitation';actor='Krankenhaus, Klinik, Psychiatrie'}
    else if(/vermieter|\bmiete\b|wohnung(?!samt)/.test(hay)){actorGroup='Wohnen, Energie & Kommunikation';actor='Vermieter:in / Wohnungsunternehmen / Hausverwaltung'}
    else if(/\bbank\b|sparkasse|\biban\b/.test(hay)){actorGroup='Finanzen, Vermögen & Schulden';actor='Bank / Sparkasse'}
    else if(/familie|angehörige/.test(hay)){actorGroup='Betroffene Person / unmittelbares Umfeld';actor='Familie / Angehörige'}
    else if(/betreute person|klient/.test(hay)){actorGroup='Betroffene Person / unmittelbares Umfeld';actor='Betreute Person'}

    if(/telefon|angerufen|telefonat|rückruf/.test(hay))contactType='telefonisch';
    else if(/e-?mail/.test(hay))contactType='Schriftlich (E-Mail)';
    else if(/\bbrief\b|\bfax\b|\bpost\b/.test(hay))contactType='Schriftlich (Brief, Fax)';
    else if(/hausbesuch/.test(hay))contactType='persönlich (Hausbesuch)';
    else if(/im büro|termin im büro/.test(hay))contactType='persönlich (Betreuungsbüro)';
    else if(/gespräch|besuch|persönlich/.test(hay))contactType='persönlich';

    if(/antrag|beantragt|bewilligung/.test(hay)){type='Anträge, Verfahren & Rechtliches';detail='Antragsstellung'}
    else if(/anruf|telefonat|gespräch|\btermin\b/.test(hay)){type='Kommunikation, Kontakt & Terminierung'}
    else if(/geld|konto|vermögen|schulden/.test(hay)){type='Finanzen, Vermögen & Schulden'}
    else if(/arzt|klinik|pflege|gesundheit/.test(hay)){type='Gesundheit, Pflege & Rehabilitation'}
    else if(/wohnung|umzug|\bmiete\b/.test(hay)){type='Wohnen, Aufenthalt & Unterbringung'}

    return{actorGroup,actor,type,detail,contactType};
  };

  /* ===== KI-Vorschlag: echter KI-Aufruf über die bestehende Direktverbindung. ===== */
  window.dokuAiSuggest=async function(text,contextHint){
    ensureAIConfig();
    dokuEnsureSuggestionDefaultsV161();
    const vocab=window.__dokuSuggestions||{};
    /* enum statt freiem String erzwingt strukturell (nicht nur per Prompt-Anweisung), dass die KI
       exakt einen Wert aus der jeweiligen Excel-Vorgabeliste zurückgibt - ohne enum kam es bei
       echten Modellen vor, dass eigene Formulierungen erfunden wurden (z.B. "Betreuungsperson"
       statt eines der tatsächlichen Akteursgruppen-Werte), die dann nicht zur Dropdown-Validierung
       der Excel-Arbeitsmappe passen. */
    const enumOrString=list=>(Array.isArray(list)&&list.length)?{type:'string',enum:list}:{type:'string'};
    const schema={type:'object',properties:{actorGroup:enumOrString(vocab.actorGroup),actor:enumOrString(vocab.actor),type:enumOrString(vocab.type),detail:enumOrString(vocab.detail),contactType:enumOrString(vocab.contactType),summary:{type:'string'}},required:['actorGroup','actor','type','detail','contactType','summary'],additionalProperties:false};
    const prompt=window.__aiTpl('doku.classify')+`${contextHint?`\n\nHINWEIS ZUM KONTEXT: ${contextHint}`:''}\n\nNotiz: "${String(text||'').slice(0,6000)}"\n\nAkteursgruppe (genau einen wählen): ${(vocab.actorGroup||[]).join(', ')}\n\nAkteursdetails (genau einen wählen): ${(vocab.actor||[]).join(', ')}\n\nVorgangsart (genau einen wählen): ${(vocab.type||[]).join(', ')}\n\nVorgangsdetails (genau einen wählen): ${(vocab.detail||[]).join(', ')}\n\nKontaktart (genau einen wählen): ${(vocab.contactType||[]).join(', ')}`;
    return await providerCall(prompt,schema,state.ui.aiDirect,[]);
  };

  /* ===== Zielfall-Auflösung: entweder der sichtbare Fall (state) oder - für fallübergreifendes
     Dokumentieren - ein NICHT-aktiver Registry-Eintrag, direkt bearbeitet ohne Fallwechsel. ===== */
  function dokuTargetV161(caseId,strict=false){
    if(strict){
      const online=window.__appMode==='online',localId=String(window.caseIdentityOf?.(state)||''),activeId=online?String(window.__activeServerCaseId||''):localId,id=String(caseId||activeId);
      let target=null;
      if(activeId&&(id===activeId||online&&id===localId))target={isActive:true,caseData:state.caseData,label:'Aktueller Fall',onlineCaseId:online?activeId:undefined};
      else if(online){const cached=window.__onlineCaseCache?.get?.(id);if(cached?.data)target={isActive:false,caseData:cached.data,label:cached.label||id,onlineCaseId:id};}
      else{const matches=(window.caseRegistry||[]).filter(entry=>String(entry?.id)===id);if(matches.length===1&&String(window.caseIdentityOf?.(matches[0].state)||'')===id)target={isActive:false,caseData:matches[0].state.caseData,label:matches[0].label,registryEntry:matches[0]};}
      const cd=target?.caseData,list=cd?.documentationEntries;
      if(!cd||typeof cd!=='object'||Array.isArray(cd)||list!==undefined&&(!Array.isArray(list)||list.some(entry=>!entry||typeof entry!=='object'||Array.isArray(entry))))return null;
      return target;
    }
    const activeId=typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null;
    if(!caseId||caseId===activeId)return{isActive:true,caseData:state.caseData,label:(typeof fullName==='function'?fullName():'')||'Aktueller Fall'};
    const entry=window.findCaseEntry?.(caseId);
    if(!entry){
      /* Online: Fremdfall aus dem Login-Cache dokumentieren - Persistenz übernimmt der
         Realtime-Wrapper über die doku-entries-Routen (gleiches Muster wie beim aktiven Fall). */
      const c=(window.__appMode==='online'&&window.__onlineCaseCache&&window.__onlineCaseCache.get)?window.__onlineCaseCache.get(caseId):null;
      if(c&&c.data){
        if(!Array.isArray(c.data.documentationEntries))c.data.documentationEntries=[];
        return{isActive:false,caseData:c.data,label:c.label||String(caseId),onlineCaseId:caseId};
      }
      return null;
    }
    entry.state=entry.state||{};entry.state.caseData=entry.state.caseData||{};
    if(!Array.isArray(entry.state.caseData.documentationEntries))entry.state.caseData.documentationEntries=[];
    return{isActive:false,caseData:entry.state.caseData,label:entry.label,registryEntry:entry};
  }

  let dokuEditingIndexV161=-1,dokuEditingCaseIdV161=null,dokuSaveBusyV161=false;
  let dokuPendingPhotosV166=[],dokuOriginalPhotoIdsV166=[];

  function dokuPhotosV166(e){
    const list=Array.isArray(e&&e.photos)?e.photos.filter(Boolean):[];
    try{if(typeof dokuAttachmentModeV168==='function'&&dokuAttachmentModeV168()==='lokal')return list.filter(p=>dokuAttachmentKindV167(p)==='image')}catch(_e){}
    return list;
  }
  function dokuAttachmentKindV167(p){
    const mt=String(p&&p.mimeType||'').toLowerCase(),fn=String(p&&p.filename||'').toLowerCase();
    if(mt.startsWith('image/')||/\.(jpe?g|png|webp|gif|heic)$/i.test(fn))return 'image';
    if(mt.startsWith('audio/')||/\.(mp3|m4a|wav|aac|ogg)$/i.test(fn))return 'audio';
    if(mt.startsWith('video/')||/\.(mp4|mov|webm)$/i.test(fn))return 'video';
    if(mt==='application/pdf'||/\.pdf$/i.test(fn))return 'pdf';
    return 'document';
  }
  function dokuMediaAttachmentsV167(e){return dokuPhotosV166(e).filter(p=>['image','audio','video'].includes(dokuAttachmentKindV167(p)))}
  function dokuDocumentAttachmentsV167(e){return dokuPhotosV166(e).filter(p=>!['image','audio','video'].includes(dokuAttachmentKindV167(p)))}
  function dokuNonImageAttachmentsV167(e){return dokuPhotosV166(e).filter(p=>dokuAttachmentKindV167(p)!=='image')}
  function dokuAttachmentModeV168(){
    if(window.__adSnapshotId)return 'aussendienst';
    return window.__appMode==='online'?'online':'lokal';
  }
  function dokuAttachmentIconV167(p){
    const k=dokuAttachmentKindV167(p);
    if(k==='audio')return '♪';
    if(k==='video')return '▶';
    if(k==='pdf')return 'PDF';
    return 'DOC';
  }
  function dokuAttachmentTypeLabelV167(p){
    const k=dokuAttachmentKindV167(p);
    if(k==='image')return 'Bild';
    if(k==='audio')return 'Audio';
    if(k==='video')return 'Video';
    if(k==='pdf')return 'PDF';
    return 'Dokument';
  }
  function dokuHumanBytesV166(n){
    n=Number(n)||0;
    if(n>=1024*1024)return (n/1024/1024).toFixed(n>=10*1024*1024?0:1).replace('.',',')+' MB';
    if(n>=1024)return Math.round(n/1024)+' KB';
    return n?n+' B':'';
  }
  function dokuServerCaseIdV166(caseId,target){
    if(target&&target.onlineCaseId)return String(target.onlineCaseId);
    if(target&&target.isActive&&window.__activeServerCaseId)return String(window.__activeServerCaseId);
    return String(caseId||'');
  }
  function dokuPhotoApiUrlV166(caseId,entryId,photoId,query){
    const target=dokuTargetV161(caseId);
    const srv=dokuServerCaseIdV166(caseId,target);
    if(!srv||!entryId||!photoId)return '';
    return `/api/cases/${encodeURIComponent(srv)}/doku-entries/${encodeURIComponent(entryId)}/photos/${encodeURIComponent(photoId)}${query||''}`;
  }
  function dokuPhotoSrcV166(caseId,e,p,original){
    if(!original&&(p.previewDataUrl||p.dataUrl))return p.previewDataUrl||p.dataUrl;
    if(p.dataUrl)return p.dataUrl;
    return dokuPhotoApiUrlV166(caseId,e&&e.id,p&&p.id,original?'':'?variant=preview');
  }
  function dokuDownloadUrlV167(url){return !url||/^data:/i.test(url)||/[?&]download=1\b/.test(url)?url:(url+(url.includes('?')?'&':'?')+'download=1')}
  function dokuJsArgV166(v){return escAttr(JSON.stringify(String(v||''))).replace(/'/g,'&#39;')}
  function dokuPhotoCountHTMLV166(e){
    const m=dokuMediaAttachmentsV167(e).length,d=dokuDocumentAttachmentsV167(e).length,n=m+d;
    return n?`<span class="doku-entry-photo-count-v166" title="${n} Anlage${n===1?'':'n'}">▣ ${n}</span>`:'';
  }
  function dokuEntryPhotosHTMLV166(caseId,e){
    const photos=dokuMediaAttachmentsV167(e);
    if(!photos.length)return '';
    return `<div class="doku-entry-photos-v166">${photos.map(p=>{
      const src=dokuPhotoSrcV166(caseId,e,p,false);
      const original=dokuPhotoSrcV166(caseId,e,p,true);
      const k=dokuAttachmentKindV167(p);
      if(k==='image')return src?`<button type="button" class="doku-photo-thumb-v166" title="${escAttr(p.filename||'Bild öffnen')}" onclick="event.preventDefault();event.stopPropagation();dokuOpenPhotoZoomV166(${dokuJsArgV166(original)},${dokuJsArgV166(p.filename||'Bild')})"><img alt="${escAttr(p.filename||'Bild')}" src="${escAttr(src)}"></button>`:'';
      return original?`<button type="button" class="doku-photo-thumb-v166 is-media" title="${escAttr(p.filename||'Medium öffnen')}" onclick="event.preventDefault();event.stopPropagation();dokuOpenMediaPlayerV167(${dokuJsArgV166(original)},${dokuJsArgV166(p.filename||'Medium')},${dokuJsArgV166(k)})">${esc(dokuAttachmentIconV167(p))}</button>`:'';
    }).join('')}</div>`;
  }
  function dokuEntryDocumentsHTMLV167(caseId,e){
    const docs=dokuDocumentAttachmentsV167(e);
    if(!docs.length)return '';
    return `<div class="doku-entry-docs-v167">${docs.map(p=>{
      const href=dokuPhotoSrcV166(caseId,e,p,true);
      const isPdf=dokuAttachmentKindV167(p)==='pdf';
      const open=isPdf&&href?` onclick="event.preventDefault();event.stopPropagation();dokuOpenPdfQuickViewV167(${dokuJsArgV166(href)},${dokuJsArgV166(p.filename||'PDF')})"`:'';
      return `<div class="doku-entry-doc-row-v167 ${isPdf?'is-clickable':''}"${open}><div class="doku-doc-icon-v167">${esc(dokuAttachmentIconV167(p))}</div><div><strong title="${escAttr(p.filename||'Dokument')}">${esc(p.filename||'Dokument')}</strong><span>${esc(dokuAttachmentTypeLabelV167(p))}${p.size?' · '+esc(dokuHumanBytesV166(p.size)):''}${isPdf?' · Quick-Ansicht':''}</span></div>${href?`<a href="${escAttr(dokuDownloadUrlV167(href))}" download="${escAttr(p.filename||'Dokument')}" title="Original herunterladen" onclick="event.stopPropagation()">↓</a>`:''}</div>`;
    }).join('')}</div>`;
  }
  function dokuPhotoFormHTMLV166(caseId,e){
    const mode=dokuAttachmentModeV168();
    const accept=mode==='lokal'
      ?'image/*'
      :'image/*,audio/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation';
    const docs=mode==='lokal'?'':`<div class="doku-photo-docs-v167"><div class="doku-photo-docs-title-v167">Dokumente</div><div id="dokuDocumentStripV167" class="doku-photo-strip-v166">${dokuDocumentStripHTMLV167(caseId,e)}</div></div>`;
    return `<div class="wide doku-photo-compact-v166"><div class="doku-photo-head-v166"><label>${mode==='lokal'?'Bilder':'Anlagen'}</label><button type="button" class="doku-photo-add-v166" onclick="document.getElementById('dokuPhotoInputV166')?.click()">${mode==='lokal'?'+ Foto':'+ Anlage'}</button></div><input id="dokuPhotoInputV166" type="file" accept="${accept}" multiple hidden onchange="dokuAddPhotoFilesV166(this)"><div id="dokuPhotoStripV166" class="doku-photo-strip-v166">${dokuPhotoStripHTMLV166(caseId,e)}</div>${docs}</div>`;
  }
  function dokuPhotoStripHTMLV166(caseId,e){
    const photos=(dokuPendingPhotosV166||[]).map((p,i)=>({...p,__idx:i})).filter(p=>['image','audio','video'].includes(dokuAttachmentKindV167(p)));
    if(!photos.length)return '<span class="doku-photo-empty-v166">Noch keine Anlagen angehängt.</span>';
    return photos.map((p)=>{
      const src=dokuPhotoSrcV166(caseId,e||{id:p.entryId,photos:photos},p,false);
      const original=dokuPhotoSrcV166(caseId,e||{},p,true),k=dokuAttachmentKindV167(p);
      const thumb=k==='image'?`<button type="button" class="doku-photo-thumb-v166" title="Großansicht" onclick="dokuOpenPhotoZoomV166(${dokuJsArgV166(original)},${dokuJsArgV166(p.filename||'Bild')})">${src?`<img alt="${escAttr(p.filename||'Bild')}" src="${escAttr(src)}">`:''}</button>`:`<button type="button" class="doku-photo-thumb-v166 is-media" title="Abspielen" onclick="dokuOpenMediaPlayerV167(${dokuJsArgV166(original)},${dokuJsArgV166(p.filename||'Medium')},${dokuJsArgV166(k)})">${esc(dokuAttachmentIconV167(p))}</button>`;
      return `<div class="doku-photo-item-v166">${thumb}<div class="doku-photo-meta-v166"><strong title="${escAttr(p.filename||'Anlage')}">${esc(p.filename||'Anlage')}</strong><span>${esc(dokuAttachmentTypeLabelV167(p))}${p.size?' · '+esc(dokuHumanBytesV166(p.size)):''}</span></div><div class="doku-photo-actions-v166"><button type="button" title="Original herunterladen" onclick="dokuDownloadPhotoV166(${dokuJsArgV166(caseId||'')},${p.__idx})">↓</button><button type="button" class="danger" title="Entfernen" onclick="dokuRemovePhotoV166(${p.__idx})">×</button></div></div>`;
    }).join('');
  }
  function dokuDocumentStripHTMLV167(caseId,e){
    const docs=(dokuPendingPhotosV166||[]).map((p,i)=>({...p,__idx:i})).filter(p=>!['image','audio','video'].includes(dokuAttachmentKindV167(p)));
    if(!docs.length)return '<span class="doku-photo-empty-v166">Noch keine Dokumente angehängt.</span>';
    return docs.map(p=>{
      const href=dokuPhotoSrcV166(caseId,e||{},p,true),isPdf=dokuAttachmentKindV167(p)==='pdf';
      return `<div class="doku-photo-item-v166"><button type="button" class="doku-doc-icon-v167" title="${isPdf?'Quick-Ansicht':'Dokument'}" ${isPdf&&href?`onclick="dokuOpenPdfQuickViewV167(${dokuJsArgV166(href)},${dokuJsArgV166(p.filename||'PDF')})"`:'disabled'}>${esc(dokuAttachmentIconV167(p))}</button><div class="doku-photo-meta-v166"><strong title="${escAttr(p.filename||'Dokument')}">${esc(p.filename||'Dokument')}</strong><span>${esc(dokuAttachmentTypeLabelV167(p))}${p.size?' · '+esc(dokuHumanBytesV166(p.size)):''}${isPdf?' · Quick-Ansicht':''}</span></div><div class="doku-photo-actions-v166"><button type="button" title="Original herunterladen" onclick="dokuDownloadPhotoV166(${dokuJsArgV166(caseId||'')},${p.__idx})">↓</button><button type="button" class="danger" title="Entfernen" onclick="dokuRemovePhotoV166(${p.__idx})">×</button></div></div>`;
    }).join('');
  }
  function dokuRenderPhotosV166(){
    const el=document.getElementById('dokuPhotoStripV166');if(!el)return;
    const caseId=document.getElementById('dokuFormCaseSelect')?.value||dokuEditingCaseIdV161;
    const target=dokuTargetV161(caseId);
    const e=(dokuEditingIndexV161>=0&&target)?(target.caseData.documentationEntries||[])[dokuEditingIndexV161]||{}:{};
    el.innerHTML=dokuPhotoStripHTMLV166(caseId,e);
    const docs=document.getElementById('dokuDocumentStripV167');if(docs)docs.innerHTML=dokuDocumentStripHTMLV167(caseId,e);
    try{fdFormAnlagenPruefen()}catch(_e){}
  }
  function dokuReadAsDataURLV166(file){
    return new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(String(rd.result||''));rd.onerror=()=>reject(rd.error||new Error('Datei konnte nicht gelesen werden.'));rd.readAsDataURL(file);});
  }
  function dokuPad2V166(n){return String(Math.max(0,Number(n)||0)).padStart(2,'0')}
  function dokuSanitizeFilePartV166(v){
    return String(v||'').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'';
  }
  function dokuPhotoFallbackPlaceV166(){
    return 'Ort unbekannt';
  }
  function dokuCaseNameForPhotoV166(caseId){
    const target=dokuTargetV161(caseId);
    if(target&&target.isActive&&typeof fullName==='function')return dokuSanitizeFilePartV166(fullName());
    return dokuSanitizeFilePartV166(target&&target.label)||'Fall';
  }
  function dokuDateTimeFromDokuFormV166(){
    const iso=String(document.getElementById('dokuDate')?.value||'').trim();
    const base=iso&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T00:00:00'):new Date();
    const now=new Date();
    return {yy:String(base.getFullYear()).slice(2),mo:dokuPad2V166(base.getMonth()+1),dd:dokuPad2V166(base.getDate()),hh:dokuPad2V166(now.getHours()),mi:dokuPad2V166(now.getMinutes())};
  }
  function dokuParseExifDateV166(v){
    const m=String(v||'').match(/(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2})/);
    return m?{yy:m[1].slice(2),mo:m[2],dd:m[3],hh:m[4],mi:m[5]}:null;
  }
  function dokuReadExifAsciiV166(view,offset,count){
    let s='';for(let i=0;i<count&&offset+i<view.byteLength;i++){const c=view.getUint8(offset+i);if(c===0)break;s+=String.fromCharCode(c)}
    return s.trim();
  }
  function dokuExifRationalV166(view,offset,little){
    const a=view.getUint32(offset,little),b=view.getUint32(offset+4,little);
    return b?a/b:0;
  }
  function dokuExifValueV166(view,tiff,entry,little){
    const type=view.getUint16(entry+2,little),count=view.getUint32(entry+4,little),raw=entry+8;
    const size={1:1,2:1,3:2,4:4,5:8,7:1,10:8}[type]||1;
    const pos=(count*size<=4)?raw:tiff+view.getUint32(raw,little);
    if(type===2)return dokuReadExifAsciiV166(view,pos,count);
    if(type===3)return count===1?view.getUint16(pos,little):Array.from({length:count},(_,i)=>view.getUint16(pos+i*2,little));
    if(type===4)return count===1?view.getUint32(pos,little):Array.from({length:count},(_,i)=>view.getUint32(pos+i*4,little));
    if(type===5)return Array.from({length:count},(_,i)=>dokuExifRationalV166(view,pos+i*8,little));
    return null;
  }
  function dokuExifIfdV166(view,tiff,offset,little){
    const out={};if(!offset||tiff+offset+2>view.byteLength)return out;
    const base=tiff+offset,n=view.getUint16(base,little);
    for(let i=0;i<n;i++){
      const entry=base+2+i*12;if(entry+12>view.byteLength)break;
      const tag=view.getUint16(entry,little);
      out[tag]=dokuExifValueV166(view,tiff,entry,little);
    }
    return out;
  }
  function dokuGpsCoordV166(vals,ref){
    if(!Array.isArray(vals)||vals.length<3)return '';
    let v=Number(vals[0]||0)+Number(vals[1]||0)/60+Number(vals[2]||0)/3600;
    if(/[SW]/i.test(String(ref||'')))v=-v;
    return Number.isFinite(v)?v.toFixed(5):'';
  }
  function dokuXmpPlaceV166(buffer){
    try{
      const text=new TextDecoder('latin1').decode(new Uint8Array(buffer.slice(0,Math.min(buffer.byteLength,1024*1024))));
      const pick=name=>{
        const re=new RegExp('<(?:[A-Za-z0-9]+:)?'+name+'[^>]*>([^<]{1,160})<\\\\/(?:[A-Za-z0-9]+:)?'+name+'>','i');
        const m=text.match(re);return m?m[1].replace(/&amp;/g,'&').trim():'';
      };
      return [pick('City'),pick('Location'),pick('State'),pick('Country')].filter(Boolean).join(' ');
    }catch(_e){return ''}
  }
  function dokuExtractPhotoMetaV166(buffer){
    const meta={date:null,place:''};
    meta.place=dokuSanitizeFilePartV166(dokuXmpPlaceV166(buffer));
    try{
      const view=new DataView(buffer);
      if(view.byteLength<4||view.getUint16(0)!==0xffd8)return meta;
      let p=2;
      while(p+4<view.byteLength){
        if(view.getUint8(p)!==0xff)break;
        const marker=view.getUint8(p+1),len=view.getUint16(p+2);
        if(marker===0xe1&&dokuReadExifAsciiV166(view,p+4,6)==='Exif'){
          const tiff=p+10,little=dokuReadExifAsciiV166(view,tiff,2)==='II';
          const ifd0=dokuExifIfdV166(view,tiff,view.getUint32(tiff+4,little),little);
          const exif=ifd0[0x8769]?dokuExifIfdV166(view,tiff,ifd0[0x8769],little):{};
          const gps=ifd0[0x8825]?dokuExifIfdV166(view,tiff,ifd0[0x8825],little):{};
          meta.date=dokuParseExifDateV166(exif[0x9003]||exif[0x9004]||ifd0[0x0132]);
          if(!meta.date&&gps[0x001d]&&gps[0x0007]){
            const dm=String(gps[0x001d]).match(/(\d{4}):(\d{2}):(\d{2})/),t=gps[0x0007];
            if(dm&&Array.isArray(t))meta.date={yy:dm[1].slice(2),mo:dm[2],dd:dm[3],hh:dokuPad2V166(Math.floor(t[0]||0)),mi:dokuPad2V166(Math.floor(t[1]||0))};
          }
          if(!meta.place&&gps[2]&&gps[4]){
            const lat=dokuGpsCoordV166(gps[2],gps[1]),lon=dokuGpsCoordV166(gps[4],gps[3]);
            if(lat&&lon)meta.place=dokuSanitizeFilePartV166(lat+' '+lon);
          }
          break;
        }
        p+=2+len;
      }
    }catch(_e){}
    return meta;
  }
  function dokuPhotoExtV166(file){
    const raw=(String(file&&file.name||'').match(/\.([a-z0-9]{2,5})$/i)||[])[1]||'jpg';
    return (/^jpeg$/i.test(raw)?'jpg':raw.toLowerCase()).replace(/[^a-z0-9]/g,'')||'jpg';
  }
  function dokuAllowedAttachmentV167(file){
    const mt=String(file&&file.type||'').toLowerCase(),name=String(file&&file.name||'').toLowerCase();
    const mode=dokuAttachmentModeV168();
    if(/^image\//.test(mt))return true;
    if(mode==='lokal')return false;
    if(mode==='aussendienst'&&(/^audio\//.test(mt)||/^video\//.test(mt)))return false;
    if(/^audio\//.test(mt)||/^video\//.test(mt))return true;
    if(['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet','application/vnd.oasis.opendocument.presentation'].includes(mt))return true;
    return /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp)$/i.test(name);
  }
  function dokuMimeFallbackV167(file){
    const mt=String(file&&file.type||'').toLowerCase();if(mt)return mt;
    const ext=dokuPhotoExtV166(file);
    const map={pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',odt:'application/vnd.oasis.opendocument.text',ods:'application/vnd.oasis.opendocument.spreadsheet',odp:'application/vnd.oasis.opendocument.presentation',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',aac:'audio/aac',ogg:'audio/ogg',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif'};
    return map[ext]||'application/octet-stream';
  }
  function dokuBuildPhotoFilenameV166(file,meta,caseId){
    const dt=(meta&&meta.date)||dokuDateTimeFromDokuFormV166();
    const name=dokuCaseNameForPhotoV166(caseId);
    const place=dokuSanitizeFilePartV166((meta&&meta.place)||dokuPhotoFallbackPlaceV166());
    const ext=dokuPhotoExtV166(file);
    try{
      const d=new Date(2000+Number(dt.yy||0),Number(dt.mo||1)-1,Number(dt.dd||1),Number(dt.hh||0),Number(dt.mi||0));
      if(typeof window.__fnTplName==='function'){
        const base=window.__fnTplName('dokuPhoto',{NAME:name,PERSON:name,ORT:place},d);
        if(base)return `${base}.${ext}`;
      }
    }catch(_e){}
    return `${dt.yy}${dt.mo}${dt.dd} ${dt.hh}${dt.mi} ${name}${place?' '+place:''}.${ext}`;
  }
  function dokuPreviewFromDataUrlV166(dataUrl,mimeType){
    return new Promise(resolve=>{
      const img=new Image();
      img.onload=()=>{
        try{
          const max=320;let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
          const sc=Math.min(1,max/w,max/h);w=Math.max(1,Math.round(w*sc));h=Math.max(1,Math.round(h*sc));
          const cv=document.createElement('canvas');cv.width=w;cv.height=h;
          const cx=cv.getContext('2d');cx.drawImage(img,0,0,w,h);
          resolve(cv.toDataURL((mimeType||'').includes('png')?'image/png':'image/jpeg',0.74));
        }catch(_e){resolve(dataUrl)}
      };
      img.onerror=()=>resolve(dataUrl);
      img.src=dataUrl;
    });
  }
  window.dokuAddPhotoFilesV166=async function(input){
    const files=[...(input&&input.files?input.files:[])];
    try{if(input)input.value=''}catch(_e){}
    if(!files.length)return;
    for(const file of files){
      if(!dokuAllowedAttachmentV167(file)){toast('Dieser Dateityp kann hier nicht angehängt werden.');continue}
      if(file.size>250*1024*1024){toast('Eine Anlage ist zu groß (maximal 250 MB).');continue}
      try{
        const caseId=document.getElementById('dokuFormCaseSelect')?.value||dokuEditingCaseIdV161;
        const buffer=await file.arrayBuffer();
        const mime=dokuMimeFallbackV167(file),kind=dokuAttachmentKindV167({mimeType:mime,filename:file.name});
        const photoMeta=kind==='image'?dokuExtractPhotoMetaV166(buffer):{date:null,place:''};
        const filename=dokuBuildPhotoFilenameV166(file,photoMeta,caseId);
        const dataUrl=await dokuReadAsDataURLV166(file);
        const previewDataUrl=kind==='image'?await dokuPreviewFromDataUrlV166(dataUrl,mime):'';
        const mode=dokuAttachmentModeV168();
        const storedDataUrl=(mode==='online'||kind!=='image')?dataUrl:(previewDataUrl||dataUrl);
        const storedSize=(storedDataUrl&&storedDataUrl!==dataUrl)?Math.round((storedDataUrl.split(',')[1]||'').length*0.75):(file.size||0);
        dokuPendingPhotosV166.push({id:'local-'+Date.now()+'-'+Math.random().toString(16).slice(2),filename,mimeType:mime,kind,size:storedSize,originalSize:file.size||0,previewDataUrl:previewDataUrl||storedDataUrl,dataUrl:storedDataUrl,_pending:true,photoTakenAt:photoMeta.date?`${photoMeta.date.yy}${photoMeta.date.mo}${photoMeta.date.dd}-${photoMeta.date.hh}${photoMeta.date.mi}`:'',photoPlace:photoMeta.place||''});
      }catch(error){console.error(error);toast('Eine Anlage konnte nicht gelesen werden.')}
    }
    dokuRenderPhotosV166();
  };
  window.dokuRemovePhotoV166=function(index){
    dokuPendingPhotosV166.splice(index,1);
    dokuRenderPhotosV166();
  };
  window.dokuDownloadPhotoV166=function(caseId,index){
    const p=(dokuPendingPhotosV166||[])[index];if(!p)return;
    const e=(dokuEditingIndexV161>=0?(dokuTargetV161(caseId)?.caseData.documentationEntries||[])[dokuEditingIndexV161]:{})||{};
    const href=p.dataUrl||dokuPhotoApiUrlV166(caseId,e.id,p.id,'?download=1');
    if(!href)return toast('Original ist noch nicht verfügbar.');
    const a=document.createElement('a');a.href=href;a.download=p.filename||'Foto';document.body.appendChild(a);a.click();setTimeout(()=>a.remove(),0);
  };
  /* Bildansicht. Signatur rückwärtskompatibel: (src,name) zeigt ein Bild; optional liste=[{src,name}] aller Bilder des
     Eintrags und pos=Startindex → ‹ › und ←/→ blättern, „n von m“ unten; Esc/Klick schließt (wie bisher). */
  window.dokuOpenPhotoZoomV166=function(src,name,liste,pos){
    const reihe=Array.isArray(liste)?liste.map(x=>(x&&typeof x==='object')?{src:String(x.src||''),name:String(x.name||'')}:{src:String(x||''),name:''}).filter(x=>x.src):[];
    let i=reihe.length?Math.max(0,Math.min(reihe.length-1,Number(pos)||0)):-1;
    if(!src&&i>=0){src=reihe[i].src;name=reihe[i].name}
    if(!src)return;
    const ov=document.createElement('div');
    ov.style.cssText='position:fixed;inset:0;z-index:2147483400;background:rgba(10,18,28,.82);display:flex;align-items:center;justify-content:center;padding:30px;cursor:zoom-out';
    const img=document.createElement('img');
    img.src=src;img.alt=name||'Foto';
    img.style.cssText='max-width:92vw;max-height:92vh;border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.55);background:#fff';
    ov.appendChild(img);
    const remove=()=>{try{document.body.removeChild(ov);}catch(_e){}document.removeEventListener('keydown',onKey,true);};
    let zeige=null;
    if(reihe.length>1){
      img.style.maxHeight='84vh';img.style.maxWidth='calc(100vw - 150px)';
      const cap=document.createElement('div');
      cap.style.cssText='position:absolute;left:0;right:0;bottom:16px;text-align:center;color:#fff;font-size:13px;opacity:.9;pointer-events:none;padding:0 70px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      const knopf=(txt,label,seite)=>{const b=document.createElement('button');b.type='button';b.textContent=txt;b.setAttribute('aria-label',label);b.style.cssText='position:absolute;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.16);color:#fff;font-size:28px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0 0 3px;'+seite+':18px';return b};
      const prev=knopf('‹','Voriges Bild','left'),next=knopf('›','Nächstes Bild','right');
      zeige=()=>{const x=reihe[i];img.src=x.src;img.alt=x.name||'Foto';cap.textContent=(x.name?x.name+' · ':'')+(i+1)+' von '+reihe.length;prev.disabled=i<=0;next.disabled=i>=reihe.length-1;prev.style.opacity=prev.disabled?'.3':'1';next.style.opacity=next.disabled?'.3':'1'};
      const schritt=d=>{const n=i+d;if(n<0||n>=reihe.length)return;i=n;zeige()};
      prev.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();schritt(-1)});
      next.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();schritt(1)});
      ov.appendChild(prev);ov.appendChild(next);ov.appendChild(cap);
      zeige();
    }
    const onKey=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(e.stopImmediatePropagation)e.stopImmediatePropagation();remove();return}
      if(zeige&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();e.stopPropagation();if(e.stopImmediatePropagation)e.stopImmediatePropagation();const n=i+(e.key==='ArrowLeft'?-1:1);if(n>=0&&n<reihe.length){i=n;zeige()}}
    };
    ov.addEventListener('click',remove);
    document.addEventListener('keydown',onKey,true);
    document.body.appendChild(ov);
  };
  window.dokuOpenMediaPlayerV167=function(src,name,kind){
    if(!src)return;
    const ov=document.createElement('div');
    ov.style.cssText='position:fixed;inset:0;z-index:2147483400;background:rgba(10,18,28,.82);display:flex;align-items:center;justify-content:center;padding:30px;cursor:zoom-out';
    const box=document.createElement('div');
    box.style.cssText='width:min(720px,92vw);background:#fff;border-radius:10px;padding:14px;box-shadow:0 18px 60px rgba(0,0,0,.55);cursor:auto';
    const head=document.createElement('div');
    head.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px';
    const title=document.createElement('div');
    title.textContent=name||'Medium';
    title.style.cssText='font-weight:800;color:#1f4e78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    const close=document.createElement('button');
    close.type='button';close.textContent='×';close.title='Schließen';
    close.style.cssText='width:30px;height:28px;border:1px solid #c8d6df;border-radius:7px;background:#fff;color:#1f4e78;font-weight:900;cursor:pointer';
    const el=document.createElement(kind==='video'?'video':'audio');
    el.src=src;el.controls=true;el.preload='metadata';
    el.style.cssText=kind==='video'?'width:100%;max-height:70vh;background:#000;border-radius:7px':'width:100%';
    head.appendChild(title);head.appendChild(close);box.appendChild(head);box.appendChild(el);ov.appendChild(box);
    const remove=()=>{try{el.pause();}catch(_e){}try{document.body.removeChild(ov);}catch(_e){}document.removeEventListener('keydown',onKey,true);};
    const onKey=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(e.stopImmediatePropagation)e.stopImmediatePropagation();remove();}};
    close.addEventListener('click',remove);
    ov.addEventListener('click',e=>{if(e.target===ov)remove();});
    document.addEventListener('keydown',onKey,true);
    document.body.appendChild(ov);
    try{el.focus();}catch(_e){}
  };
  window.dokuOpenPdfQuickViewV167=function(src,name){
    if(!src)return;
    const ov=document.createElement('div');
    ov.style.cssText='position:fixed;inset:0;z-index:2147483400;background:rgba(10,18,28,.82);display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out';
    const box=document.createElement('div');
    box.style.cssText='width:min(980px,94vw);height:min(840px,92vh);background:#fff;border-radius:10px;padding:12px;box-shadow:0 18px 60px rgba(0,0,0,.55);cursor:auto;display:flex;flex-direction:column;gap:10px';
    const head=document.createElement('div');
    head.style.cssText='display:flex;align-items:center;gap:10px;justify-content:space-between';
    const title=document.createElement('div');
    title.textContent=name||'PDF';
    title.style.cssText='font-weight:800;color:#1f4e78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    const actions=document.createElement('div');
    actions.style.cssText='display:flex;gap:6px;align-items:center';
    const dl=document.createElement('a');
    dl.href=dokuDownloadUrlV167(src);dl.download=name||'Dokument.pdf';dl.textContent='↓';
    dl.title='Original herunterladen';
    dl.style.cssText='width:30px;height:28px;border:1px solid #c8d6df;border-radius:7px;background:#fff;color:#1f4e78;text-decoration:none;font-weight:900;display:inline-flex;align-items:center;justify-content:center';
    const close=document.createElement('button');
    close.type='button';close.textContent='×';close.title='Schließen';
    close.style.cssText='width:30px;height:28px;border:1px solid #c8d6df;border-radius:7px;background:#fff;color:#1f4e78;font-weight:900;cursor:pointer';
    actions.appendChild(dl);actions.appendChild(close);head.appendChild(title);head.appendChild(actions);
    const frame=document.createElement('iframe');
    frame.src=src;
    frame.title=name||'PDF';
    frame.style.cssText='border:1px solid #d5e1e8;border-radius:7px;width:100%;height:100%;background:#f7fafc';
    box.appendChild(head);box.appendChild(frame);ov.appendChild(box);
    const remove=()=>{try{document.body.removeChild(ov);}catch(_e){}document.removeEventListener('keydown',onKey,true);};
    const onKey=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(e.stopImmediatePropagation)e.stopImmediatePropagation();remove();}};
    close.addEventListener('click',remove);
    ov.addEventListener('click',e=>{if(e.target===ov)remove();});
    document.addEventListener('keydown',onKey,true);
    document.body.appendChild(ov);
  };
  function dokuDownloadBlobV166(bytes,name,type){
    const url=URL.createObjectURL(new Blob([bytes],{type:type||'application/octet-stream'})),a=document.createElement('a');
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  function dokuExportBaseNameV166(caseId,e,suffix){
    const d=String(window.__dokuDatum?window.__dokuDatum(e):(e&&e.year)||'').replace(/\./g,'-');
    const n=dokuCaseNameForPhotoV166(caseId);
    return dokuSanitizeFilePartV166([d,n,suffix].filter(Boolean).join(' '))||('Dokumentation '+(suffix||'Export'));
  }
  function dokuExportDateObjV166(e){
    const now=new Date(),s=String(window.__dokuDatum?window.__dokuDatum(e):(e&&e.date)||'').trim();
    let m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
    if(m)return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]),now.getHours(),now.getMinutes());
    m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if(m)return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),now.getHours(),now.getMinutes());
    return now;
  }
  function dokuExportTemplateNameV166(id,caseId,e,fallbackSuffix,ext){
    try{
      if(typeof window.__fnTplName==='function'){
        const n=window.__fnTplName(id,{NAME:dokuCaseNameForPhotoV166(caseId),PERSON:dokuCaseNameForPhotoV166(caseId)},dokuExportDateObjV166(e));
        if(n)return n+(ext||'');
      }
    }catch(_e){}
    return dokuExportBaseNameV166(caseId,e,fallbackSuffix)+(ext||'');
  }
  function dokuOfficeNameV166(){
    try{
      const op=(window.officeProfile)||(window.bueroLocal&&window.bueroLocal.officeProfile)||null;
      return (op&&(op.companyName||op.company||op.name))||((typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)||'');
    }catch(_e){return ''}
  }
  async function dokuPhotoBytesV166(caseId,e,p){
    const src=p&&p.dataUrl?p.dataUrl:dokuPhotoApiUrlV166(caseId,e&&e.id,p&&p.id,'?download=1');
    if(!src)throw new Error('Foto nicht verfügbar.');
    const res=await fetch(src,/^data:/i.test(src)?{}:{credentials:'include'});if(!res.ok)throw new Error('Foto konnte nicht geladen werden.');
    return new Uint8Array(await res.arrayBuffer());
  }
  async function dokuPhotoPreviewBytesV166(caseId,e,p){
    const src=(p&&(p.previewDataUrl||p.dataUrl))||(p?dokuPhotoApiUrlV166(caseId,e&&e.id,p.id,'?variant=preview'):'');
    if(!src)return null;
    const res=await fetch(src,/^data:/i.test(src)?{}:{credentials:'include'});if(!res.ok)return null;
    return new Uint8Array(await res.arrayBuffer());
  }
  function dokuUniqueZipNameV166(name,used){
    const clean=(dokuSanitizeFilePartV166(String(name||'Foto').replace(/\.[^.]+$/,''))||'Foto');
    const ext=(String(name||'').match(/\.([a-z0-9]{2,5})$/i)||[])[1]||'jpg';
    let out=clean+'.'+ext.toLowerCase(),i=2;
    while(used.has(out.toLowerCase()))out=clean+' '+(i++)+'.'+ext.toLowerCase();
    used.add(out.toLowerCase());return out;
  }
  window.dokuDownloadEntryPhotosZipV166=async function(caseId,index){
    try{
      const target=dokuTargetV161(caseId);const e=(target&&target.caseData&&target.caseData.documentationEntries||[])[index];
      const photos=dokuPhotosV166(e);if(!photos.length){toast('Dieser Eintrag enthält keine Anlagen.');return}
      const used=new Set(),entries=[];
      for(const p of photos)entries.push({name:dokuUniqueZipNameV166(p.filename,used),data:await dokuPhotoBytesV166(caseId,e,p)});
      const zip=(typeof phase4ZipStore==='function')?phase4ZipStore(entries):null;
      if(!zip)throw new Error('ZIP-Funktion ist nicht verfügbar.');
      dokuDownloadBlobV166(zip,dokuExportTemplateNameV166('dokuPhotosZip',caseId,e,'Anlagen','.zip'),'application/zip');
      toast(photos.length+' Anlage(n) als ZIP heruntergeladen.');
    }catch(error){console.error(error);toast('Anlagen konnten nicht als ZIP heruntergeladen werden: '+(error.message||error))}
  };
  function dokuPdfWrapV166(text,maxChars){
    const words=String(text||'').replace(/\s+/g,' ').trim().split(' ').filter(Boolean),out=[];let line='';
    words.forEach(w=>{if((line+' '+w).trim().length>maxChars){if(line)out.push(line);line=w}else line=(line+' '+w).trim()});
    if(line)out.push(line);return out.length?out:[''];
  }
  window.dokuExportEntryPdfV166=async function(caseId,index){
    try{
      if(!window.PDFLib)throw new Error('PDF-Funktion ist nicht verfügbar.');
      const target=dokuTargetV161(caseId);const e=(target&&target.caseData&&target.caseData.documentationEntries||[])[index];
      if(!e){toast('Eintrag nicht gefunden.');return}
      const {PDFDocument,StandardFonts,rgb}=window.PDFLib;
      const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
      let page=pdf.addPage([595,842]),y=790;
      const margin=46,line=15;
      const footer=pg=>{const firm=dokuOfficeNameV166();if(firm)pg.drawText(firm,{x:margin,y:28,size:8,font:font,color:rgb(.35,.42,.47)});};
      const addPage=()=>{footer(page);page=pdf.addPage([595,842]);y=790;};
      const draw=(text,size=10,f=font,color=rgb(0.12,0.18,0.23))=>{dokuPdfWrapV166(text,88).forEach(t=>{if(y<58)addPage();page.drawText(t,{x:margin,y,size,font:f,color});y-=line;});};
      const rule=()=>{if(y<65)addPage();page.drawLine({start:{x:margin,y:y+4},end:{x:549,y:y+4},thickness:.5,color:rgb(.82,.87,.9)});y-=10;};
      draw('Dokumentationseintrag',18,bold,rgb(.12,.31,.47));
      draw(dokuCaseNameForPhotoV166(caseId),11,bold);draw(window.__dokuDatum?window.__dokuDatum(e):(e.year||''),10);rule();
      [['Akteursgruppe',e.actorGroup],['Akteursdetails',e.actor],['Vorgangsart',e.type],['Vorgangsdetails',e.detail],['Kontaktart',e.contactType]].forEach(([k,v])=>{if(v)draw(k+': '+v,10);});
      if(e.freeDetail){y-=5;draw('Weitere Vorgangsdetails',11,bold);draw(e.freeDetail,10);}
      if(e.note){y-=5;draw('Notizen / KI-Kontext',11,bold);draw(e.note,10);}
      const photos=dokuPhotosV166(e).filter(p=>dokuAttachmentKindV167(p)==='image');
      if(photos.length){
        y-=5;draw('Fotos ('+photos.length+')',11,bold);
        let x=margin,thumb=74,gap=12;
        for(const p of photos){
          if(y<thumb+92){addPage();x=margin}
          try{
            const b=await dokuPhotoPreviewBytesV166(caseId,e,p);
            let img=null;if(b){if(b[0]===0xff&&b[1]===0xd8)img=await pdf.embedJpg(b);else if(b[0]===0x89&&b[1]===0x50)img=await pdf.embedPng(b);}
            if(img){
              const d=img.scaleToFit(thumb,thumb);
              page.drawRectangle({x,y:y-thumb,width:thumb,height:thumb,borderColor:rgb(.78,.84,.88),borderWidth:.6,color:rgb(.97,.98,.99)});
              page.drawImage(img,{x:x+(thumb-d.width)/2,y:y-thumb+(thumb-d.height)/2,width:d.width,height:d.height});
            }else{
              page.drawRectangle({x,y:y-thumb,width:thumb,height:thumb,borderColor:rgb(.78,.84,.88),borderWidth:.6,color:rgb(.97,.98,.99)});
            }
          }catch(_e){
            page.drawRectangle({x,y:y-thumb,width:thumb,height:thumb,borderColor:rgb(.78,.84,.88),borderWidth:.6,color:rgb(.97,.98,.99)});
          }
          const label=dokuPdfWrapV166(p.filename||'Foto',16).slice(0,2);
          label.forEach((t,i)=>page.drawText(t,{x,y:y-thumb-12-(i*10),size:7,font,color:rgb(.20,.29,.36)}));
          x+=thumb+gap;
          if(x+thumb>550){x=margin;y-=thumb+38;}
        }
        if(x!==margin)y-=thumb+38;
      }
      const other=dokuNonImageAttachmentsV167(e);
      if(other.length){
        y-=5;draw('Weitere Anlagen ('+other.length+')',11,bold);
        other.forEach(p=>draw((p.filename||'Anlage')+(p.size?' · '+dokuHumanBytesV166(p.size):''),9));
      }
      footer(page);
      const bytes=await pdf.save();
      dokuDownloadBlobV166(bytes,dokuExportTemplateNameV166('dokuEntryPdf',caseId,e,'Dokumentationseintrag','.pdf'),'application/pdf');
      toast('Eintrag als PDF exportiert.');
    }catch(error){console.error(error);toast('PDF konnte nicht erstellt werden: '+(error.message||error))}
  };
  function dokuEntryTitleV166(e){
    return [e&&e.actorGroup,e&&e.actor].filter(Boolean).join(' – ')||'(ohne Akteur)';
  }
  function dokuEntrySublineV166(e){
    return [e&&e.type,e&&e.detail].filter(Boolean).join(' – ');
  }
  function dokuEllipsisV166(text,max){
    text=String(text||'').replace(/\s+/g,' ').trim();
    return text.length>max?text.slice(0,Math.max(0,max-1)).trim()+'…':text;
  }
  async function dokuDrawDetailPageV166(pdf,fonts,caseId,e,forceNew){
    const {rgb}=window.PDFLib;
    let page=forceNew?pdf.addPage([595,842]):(pdf.getPageCount()?pdf.getPages()[pdf.getPageCount()-1]:pdf.addPage([595,842]));
    let y=790;const margin=46,line=15;
    const footer=pg=>{const firm=dokuOfficeNameV166();if(firm)pg.drawText(firm,{x:margin,y:28,size:8,font:fonts.font,color:rgb(.35,.42,.47)});};
    const addPage=()=>{footer(page);page=pdf.addPage([595,842]);y=790;};
    const draw=(text,size=10,f=fonts.font,color=rgb(0.12,0.18,0.23))=>{dokuPdfWrapV166(text,88).forEach(t=>{if(y<58)addPage();page.drawText(t,{x:margin,y,size,font:f,color});y-=line;});};
    const rule=()=>{if(y<65)addPage();page.drawLine({start:{x:margin,y:y+4},end:{x:549,y:y+4},thickness:.5,color:rgb(.82,.87,.9)});y-=10;};
    draw('Dokumentationseintrag',18,fonts.bold,rgb(.12,.31,.47));
    draw(dokuCaseNameForPhotoV166(caseId),11,fonts.bold);draw(window.__dokuDatum?window.__dokuDatum(e):(e.year||''),10);rule();
    [['Akteursgruppe',e.actorGroup],['Akteursdetails',e.actor],['Vorgangsart',e.type],['Vorgangsdetails',e.detail],['Kontaktart',e.contactType]].forEach(([k,v])=>{if(v)draw(k+': '+v,10);});
    if(e.freeDetail){y-=5;draw('Weitere Vorgangsdetails',11,fonts.bold);draw(e.freeDetail,10);}
    if(e.note){y-=5;draw('Notizen / KI-Kontext',11,fonts.bold);draw(e.note,10);}
    const photos=dokuPhotosV166(e).filter(p=>dokuAttachmentKindV167(p)==='image');
    if(photos.length){
      y-=5;draw('Fotos ('+photos.length+')',11,fonts.bold);
      let x=margin,thumb=74,gap=12;
      for(const p of photos){
        if(y<thumb+92){addPage();x=margin}
        try{
          const b=await dokuPhotoPreviewBytesV166(caseId,e,p);
          let img=null;if(b){if(b[0]===0xff&&b[1]===0xd8)img=await pdf.embedJpg(b);else if(b[0]===0x89&&b[1]===0x50)img=await pdf.embedPng(b);}
          page.drawRectangle({x,y:y-thumb,width:thumb,height:thumb,borderColor:rgb(.78,.84,.88),borderWidth:.6,color:rgb(.97,.98,.99)});
          if(img){const d=img.scaleToFit(thumb,thumb);page.drawImage(img,{x:x+(thumb-d.width)/2,y:y-thumb+(thumb-d.height)/2,width:d.width,height:d.height});}
        }catch(_e){page.drawRectangle({x,y:y-thumb,width:thumb,height:thumb,borderColor:rgb(.78,.84,.88),borderWidth:.6,color:rgb(.97,.98,.99)});}
        dokuPdfWrapV166(p.filename||'Foto',16).slice(0,2).forEach((t,i)=>page.drawText(t,{x,y:y-thumb-12-(i*10),size:7,font:fonts.font,color:rgb(.20,.29,.36)}));
        x+=thumb+gap;if(x+thumb>550){x=margin;y-=thumb+38;}
      }
      if(x!==margin)y-=thumb+38;
    }
    const other=dokuNonImageAttachmentsV167(e);
    if(other.length){
      y-=5;draw('Weitere Anlagen ('+other.length+')',11,fonts.bold);
      other.forEach(p=>draw((p.filename||'Anlage')+(p.size?' · '+dokuHumanBytesV166(p.size):''),9));
    }
    footer(page);
  }
  function dokuVisibleExportNameV166(id,caseId,suffix){
    try{
      if(typeof window.__fnTplName==='function'){
        const n=window.__fnTplName(id,{NAME:dokuCaseNameForPhotoV166(caseId),PERSON:dokuCaseNameForPhotoV166(caseId)});
        if(n)return n+'.pdf';
      }
    }catch(_e){}
    return dokuExportBaseNameV166(caseId,{},suffix)+'.pdf';
  }
  window.dokuExportVisibleOverviewPdfV166=async function(caseId){
    try{
      const data=dokuFilteredEntriesV166(caseId),list=data.list||[];
      if(!list.length){toast('Keine sichtbaren Einträge für den Export vorhanden.');return}
      if(!window.PDFLib)throw new Error('PDF-Funktion ist nicht verfügbar.');
      const {PDFDocument,StandardFonts,rgb}=window.PDFLib,pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
      let page=pdf.addPage([595,842]),y=790;const margin=46,firm=dokuOfficeNameV166();
      const footer=pg=>{if(firm)pg.drawText(firm,{x:margin,y:28,size:8,font,color:rgb(.35,.42,.47)});};
      const newPage=()=>{footer(page);page=pdf.addPage([595,842]);y=790;};
      page.drawText('Falldokumentation Übersicht',{x:margin,y,size:18,font:bold,color:rgb(.12,.31,.47)});y-=20;
      page.drawText(dokuCaseNameForPhotoV166(caseId)+' · '+list.length+' sichtbare Einträge',{x:margin,y,size:9,font,color:rgb(.35,.42,.47)});y-=24;
      list.forEach(e=>{
        if(y<70)newPage();
        const dt=window.__dokuDatum?window.__dokuDatum(e):(e.year||'');
        page.drawText(String(dt||''),{x:margin,y,size:9,font:bold,color:rgb(.12,.31,.47)});
        page.drawText(dokuEllipsisV166(dokuEntryTitleV166(e),62),{x:122,y,size:9,font:bold,color:rgb(.12,.18,.23)});
        y-=13;
        const sub=dokuEllipsisV166([dokuEntrySublineV166(e),e.contactType].filter(Boolean).join(' · '),92);
        if(sub){page.drawText(sub,{x:122,y,size:8,font,color:rgb(.35,.42,.47)});y-=14;}
        else y-=6;
      });
      footer(page);
      dokuDownloadBlobV166(await pdf.save(),dokuVisibleExportNameV166('dokuVisibleOverviewPdf',caseId,'Falldokumentation Uebersicht'),'application/pdf');
      toast('Übersicht-PDF exportiert.');
    }catch(error){console.error(error);toast('Übersicht-PDF konnte nicht erstellt werden: '+(error.message||error))}
  };
  window.dokuExportVisibleDetailsPdfV166=async function(caseId){
    try{
      const data=dokuFilteredEntriesV166(caseId),list=data.list||[];
      if(!list.length){toast('Keine sichtbaren Einträge für den Export vorhanden.');return}
      if(!window.PDFLib)throw new Error('PDF-Funktion ist nicht verfügbar.');
      const {PDFDocument,StandardFonts}=window.PDFLib,pdf=await PDFDocument.create();
      const fonts={font:await pdf.embedFont(StandardFonts.Helvetica),bold:await pdf.embedFont(StandardFonts.HelveticaBold)};
      for(const e of list)await dokuDrawDetailPageV166(pdf,fonts,caseId,e,true);
      dokuDownloadBlobV166(await pdf.save(),dokuVisibleExportNameV166('dokuVisibleDetailsPdf',caseId,'Falldokumentation Details'),'application/pdf');
      toast('Detail-PDF exportiert.');
    }catch(error){console.error(error);toast('Detail-PDF konnte nicht erstellt werden: '+(error.message||error))}
  };
  function dokuPhotosForSaveV166(online){
    const mode=dokuAttachmentModeV168();
    return (dokuPendingPhotosV166||[]).map(p=>{
      const kind=p.kind||dokuAttachmentKindV167(p);
      if(mode==='lokal'&&kind!=='image')return null;
      const meta={id:p.id,filename:p.filename,mimeType:p.mimeType,size:p.size,originalSize:p.originalSize,uploadedAt:p.uploadedAt,previewDataUrl:p.previewDataUrl,photoTakenAt:p.photoTakenAt||'',photoPlace:p.photoPlace||'',kind};
      if(mode==='aussendienst'&&(kind==='audio'||kind==='video')){
        meta.aussendienstHinweis='Audio-/Videodatei wurde nicht in die Außendienst-Rückgabe übertragen.';
        meta.excludedFromAussendienst=true;
        return meta;
      }
      if((!online||p._pending)&&p.dataUrl)meta.dataUrl=(mode==='lokal'&&kind==='image'&&p.previewDataUrl)?p.previewDataUrl:p.dataUrl;
      if(online&&p._pending)meta._pending=true;
      return meta;
    }).filter(Boolean);
  }
  function dokuConfirmedPhotosV166(payload,entryId){
    const entry=payload?.entry,data=entry?.data;
    if(entry?.id!==entryId||!data||typeof data!=='object'||Array.isArray(data)||!Array.isArray(data.photos))throw new Error('Ungültige Anlagenbestätigung.');
    const ids=new Set();
    for(const photo of data.photos){
      if(!photo||typeof photo!=='object'||Array.isArray(photo)||typeof photo.id!=='string'||!photo.id.trim()||photo._pending||ids.has(photo.id))throw new Error('Ungültiger bestätigter Anlagenbestand.');
      ids.add(photo.id);
    }
    return data;
  }
  async function dokuUploadPhotoV166(serverCaseId,entryId,p){
    const base64=String(p.dataUrl||'').split(',')[1]||'';
    const res=await fetch(`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries/${encodeURIComponent(entryId)}/photos`,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({filename:p.filename,mimeType:p.mimeType,dataBase64:base64,previewDataUrl:p.previewDataUrl,photoTakenAt:p.photoTakenAt||'',photoPlace:p.photoPlace||'',kind:p.kind||dokuAttachmentKindV167(p)})
    });
    if(!res.ok){let msg='Foto-Upload fehlgeschlagen.';try{msg=(await res.json()).error||msg}catch(_e){}throw new Error(msg)}
    const payload=await res.json(),data=dokuConfirmedPhotosV166(payload,entryId);
    if(typeof payload.photo?.id!=='string'||!data.photos.some(photo=>photo.id===payload.photo.id))throw new Error('Die hochgeladene Anlage wurde nicht bestätigt.');
    return payload;
  }
  async function dokuSyncPhotosOnlineV166(serverCaseId,entryId,rec,originalIds=dokuOriginalPhotoIdsV166){
    const photos=dokuPhotosV166(rec),kept=photos.filter(p=>!p._pending&&p.id),expected=new Set(kept.map(p=>String(p.id))),removed=new Set();
    let current={...rec,photos:kept};
    const confirmed=payload=>{
      const data=dokuConfirmedPhotosV166(payload,entryId),ids=new Set(data.photos.map(p=>p.id));
      if([...expected].some(id=>!ids.has(id))||[...removed].some(id=>ids.has(id)))throw new Error('Der bestätigte Anlagenbestand weicht von der Änderung ab.');
      return data;
    };
    for(const oldId of originalIds){
      if(expected.has(String(oldId)))continue;
      const res=await fetch(`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries/${encodeURIComponent(entryId)}/photos/${encodeURIComponent(oldId)}`,{method:'DELETE'});
      if(!res.ok)throw new Error('Anlage konnte nicht entfernt werden.');
      const payload=await res.json();if(payload?.ok!==true)throw new Error('Entfernen der Anlage wurde nicht bestätigt.');
      removed.add(String(oldId));current=confirmed(payload);
    }
    for(const p of photos){
      if(!p._pending)continue;
      const payload=await dokuUploadPhotoV166(serverCaseId,entryId,p),id=payload.photo?.id;
      if(expected.has(id)||originalIds.includes(id))throw new Error('Uploadbestätigung enthält eine bereits vorhandene Anlagenkennung.');
      expected.add(id);current=confirmed(payload);
    }
    return current;
  }


  window.__casePickerCurrentHint=window.__casePickerCurrentHint||function(){
    return document.documentElement.classList.contains('mobile-online-active')?'':' (aktueller Fall)';
  };
  window.__casePickerCurrentLabel=window.__casePickerCurrentLabel||function(){
    return document.documentElement.classList.contains('mobile-online-active')?'Dieser Fall':'Aktueller Fall';
  };
  function dokuCaseOptionsHTML(selectedId){
    const activeId=typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null;
    const activeLabel=(typeof fullName==='function'?fullName():'')||window.__casePickerCurrentLabel();
    // Online liegen die geladenen Fälle NICHT in caseRegistry, sondern im __onlineCaseCache
    // (bekannte Zwei-Speicher-Falle, s. Fall-Umschalter/Fallsuche 2026-07-16).
    const activeSrv=String(window.__activeServerCaseId||'');
    const others=(window.__appMode==='online'
      ?[...((window.__onlineCaseCache&&window.__onlineCaseCache.entries)?window.__onlineCaseCache.entries():[])].map(([id,c])=>({id,label:(c&&c.label)||String(id)}))
      :(window.caseRegistry||[])
    ).filter(e=>e.id!==activeId&&String(e.id)!==activeSrv).sort((a,b)=>String(a.label||'').localeCompare(String(b.label||''),'de'));
    const opts=[`<option value="${escAttr(activeId||'')}">${esc(activeLabel)}${window.__casePickerCurrentHint()}</option>`]
      .concat(others.map(e=>`<option value="${escAttr(e.id)}">${esc(e.label)}</option>`));
    const sel=selectedId||activeId||'';
    return opts.map(o=>o.replace('<option value="'+escAttr(sel)+'"','<option selected value="'+escAttr(sel)+'"')).join('');
  }

  /* ===== Filter- und Sortierzustand der Falldokumentations-Liste. Wird beim Fallwechsel
     (innerhalb der Liste) zurückgesetzt, bleibt aber innerhalb desselben Falls über
     renderDokuList-Aufrufe hinweg erhalten. ===== */
  /* Seit 09/2026 zusätzlich: day (ISO-Tag oder null, Kalender-Tagesfilter), quick (alle|manuell|auto|planung|kontakt|
     anlagen|bericht, Schnellauswahl-Chips) und source (Quellenschlüssel, siehe fdQuelleKey). planning bleibt aus
     Kompatibilität erhalten; die neue Ansicht steuert Planung über quick. */
  let dokuFilterStateV162={caseId:null,query:'',year:'all',actorGroup:'all',type:'all',contactType:'all',planning:'all',sortDir:'newest',day:null,quick:'alle',source:'all'};
  function dokuDefaultFilterStateV162(caseId,keepSort){
    return{caseId,query:'',year:'all',actorGroup:'all',type:'all',contactType:'all',planning:'all',sortDir:keepSort?dokuFilterStateV162.sortDir||'newest':'newest',day:null,quick:'alle',source:'all'};
  }
  function dokuFilterOptsV162(list,key){
    const vals=[...new Set(list.map(e=>String(e[key]||'').trim()).filter(Boolean))];
    vals.sort((a,b)=>a.localeCompare(b,'de'));
    return vals;
  }
  function dokuOptionsHTMLV162(values,selected,allLabel){
    return `<option value="all" ${selected==='all'?'selected':''}>${esc(allLabel)}</option>`+values.map(v=>`<option value="${escAttr(v)}" ${selected===v?'selected':''}>${esc(v)}</option>`).join('');
  }
  function dokuYearSortKeyV162(y){
    const n=parseInt(String(y||'').replace(/[^0-9]/g,''),10);
    return Number.isFinite(n)?n:-Infinity;
  }
  window.dokuFilterControlV162=function(){
    const f=dokuFilterStateV162;
    f.query=document.getElementById('dokuFilterSearch')?.value||'';
    f.year=document.getElementById('dokuFilterYear')?.value||'all';
    f.actorGroup=document.getElementById('dokuFilterActorGroup')?.value||'all';
    f.type=document.getElementById('dokuFilterType')?.value||'all';
    f.contactType=document.getElementById('dokuFilterContactType')?.value||'all';
    f.planning=document.getElementById('dokuFilterPlanning')?.value||'all';
    f.sortDir=document.getElementById('dokuFilterSort')?.value||'newest';
    /* Neue Felder der Dreispalt-Ansicht: nur lesen, wenn sie im DOM stehen (Tag und Schnellauswahl werden
       über fdSetTag/fdSetQuick gesetzt und dürfen hier nicht zurückfallen). */
    const srcEl=document.getElementById('dokuFilterSource');if(srcEl)f.source=srcEl.value||'all';
    window.renderDokuList(f.caseId);
  };
  window.dokuResetFiltersV162=function(){
    dokuFilterStateV162=dokuDefaultFilterStateV162(dokuFilterStateV162.caseId,false);
    window.renderDokuList(dokuFilterStateV162.caseId);
  };
  window.dokuSetAllEntriesV162=function(open){
    document.querySelectorAll('#dokuListBody .doku-entry-card-v163').forEach(el=>{el.classList.toggle('is-open',!!open)});
  };
  window.dokuToggleEntryV163=function(btn){
    const card=btn&&btn.closest&&btn.closest('.doku-entry-card-v163');
    if(card)card.classList.toggle('is-open');
  };
  /* opts (optional, seit 09/2026): {ohneTag} lässt den Tagesfilter weg (Kalender folgt allen anderen Filtern),
     {ohneQuick} lässt die Schnellauswahl weg (Chip-Zähler), {ohneFilter} liefert list=all sortiert.
     Rückgabe unverändert {target,all,list}; __idx = echter Array-Index in documentationEntries. */
  function dokuFilteredEntriesV166(caseId,opts){
    const o=opts||{};
    const target=dokuTargetV161(caseId);
    if(!target)return{target:null,all:[],list:[]};
    dokuNormalizeAutoEntriesV164(target.caseData);
    if(dokuFilterStateV162.caseId!==caseId)dokuFilterStateV162=dokuDefaultFilterStateV162(caseId,true);
    const f=dokuFilterStateV162,mergedDoku=new Map();
    const dokuDisplayKey=function(e){
      const dt=window.__dokuDatum?window.__dokuDatum(e):(e.date||e.year||'');
      return [dt,e.actorGroup,e.actor,e.type,e.detail,e.freeDetail||e.note,e.contactLink?JSON.stringify(e.contactLink):''].map(v=>String(v||'').trim().toLowerCase()).join('|');
    };
    const all=(target.caseData.documentationEntries||[]).map((e,idx)=>({...e,__idx:idx})).reduce((acc,e)=>{
      const k=dokuDisplayKey(e);
      if(!k.replace(/\|/g,'')){acc.push(e);return acc;}
      const prior=mergedDoku.get(k);
      if(!prior){mergedDoku.set(k,e);acc.push(e);return acc;}
      const contacts=[prior.contactType,e.contactType].flatMap(v=>String(v||'').split(/\s*[·,;/]\s*/)).map(v=>v.trim()).filter(Boolean);
      prior.contactType=[...new Set(contacts)].join(' · ');
      if(!prior.note&&e.note)prior.note=e.note;
      if(!prior.freeDetail&&e.freeDetail)prior.freeDetail=e.freeDetail;
      return acc;
    },[]);
    const q=norm(f.query);
    let list=o.ohneFilter?all.slice():all.filter(e=>{
      if(!o.ohneTag&&f.day&&fdIso(e)!==f.day)return false;
      if(!o.ohneQuick&&f.quick&&f.quick!=='alle'&&!fdQuickPasst(e,f.quick))return false;
      if(f.source&&f.source!=='all'&&fdQuelleKey(e)!==f.source)return false;
      if(f.year!=='all'&&String(e.year||'')!==f.year)return false;
      if(f.actorGroup!=='all'&&String(e.actorGroup||'')!==f.actorGroup)return false;
      if(f.type!=='all'&&String(e.type||'')!==f.type)return false;
      if(f.contactType!=='all'&&String(e.contactType||'')!==f.contactType)return false;
      const isPlanning=!!(e._autoDoku&&e._autoDoku.isPlanning);
      if(f.planning==='hide'&&isPlanning)return false;
      if(f.planning==='only'&&!isPlanning)return false;
      if(q){
        const photoNames=dokuPhotosV166(e).map(p=>p.filename).filter(Boolean).join(' ');
        const hay=norm([e.year,e.actorGroup,e.actor,e.type,e.detail,e.freeDetail,e.contactType,e.note,e.contactLink?.snapshot?.label,fdKontaktInfo(e.contactLink),photoNames].filter(Boolean).join(' '));
        if(!hay.includes(q))return false;
      }
      return true;
    });
    /* Sortierung nur in der Darstellung: Tagesdatum (ISO), fehlend → Jahr, dann Erfassungsreihenfolge (__idx).
       Das Array documentationEntries selbst wird nie umsortiert. */
    const dir=f.sortDir==='oldest'?1:-1;
    list=list.slice().sort((a,b)=>{
      const ka=fdSortKey(a),kb=fdSortKey(b);
      if(ka!==kb)return (ka<kb?-1:1)*dir;
      return (a.__idx-b.__idx)*dir;
    });
    return{target,all,list};
  }

  function dokuFilterToolbarHTMLV162(all,f,resultCount){
    const years=dokuFilterOptsV162(all,'year').sort((a,b)=>dokuYearSortKeyV162(b)-dokuYearSortKeyV162(a));
    const actorGroups=dokuFilterOptsV162(all,'actorGroup');
    const types=dokuFilterOptsV162(all,'type');
    const contactTypes=dokuFilterOptsV162(all,'contactType');
    const filtersActive=f.year!=='all'||f.actorGroup!=='all'||f.type!=='all'||f.contactType!=='all'||f.planning!=='all';
    const count=typeof resultCount==='number'?resultCount:all.length;
    return `<div class="doku-search-row-v162"><div><label>Suche</label><input id="dokuFilterSearch" type="search" value="${escAttr(f.query)}" oninput="dokuFilterControlV162()" placeholder="Notiz, Akteur, Vorgang …"></div><div class="doku-result-chip-v162">${count} Treffer</div></div>
    <details class="doku-filter-details-v162" ${filtersActive?'open':''}><summary>Filter &amp; Sortierung</summary><div class="doku-filter-grid-v162">
      <label>Jahr<select id="dokuFilterYear" onchange="dokuFilterControlV162()">${dokuOptionsHTMLV162(years,f.year,'Alle Jahre')}</select></label>
      <label>Akteursgruppe<select id="dokuFilterActorGroup" onchange="dokuFilterControlV162()">${dokuOptionsHTMLV162(actorGroups,f.actorGroup,'Alle Akteursgruppen')}</select></label>
      <label>Vorgangsart<select id="dokuFilterType" onchange="dokuFilterControlV162()">${dokuOptionsHTMLV162(types,f.type,'Alle Vorgangsarten')}</select></label>
      <label>Kontaktart<select id="dokuFilterContactType" onchange="dokuFilterControlV162()">${dokuOptionsHTMLV162(contactTypes,f.contactType,'Alle Kontaktarten')}</select></label>
      <label>Planungseinträge<select id="dokuFilterPlanning" onchange="dokuFilterControlV162()"><option value="all" ${f.planning==='all'?'selected':''}>Anzeigen</option><option value="hide" ${f.planning==='hide'?'selected':''}>Ausblenden</option><option value="only" ${f.planning==='only'?'selected':''}>Nur Planung</option></select></label>
      <label>Sortierung<select id="dokuFilterSort" onchange="dokuFilterControlV162()"><option value="newest" ${f.sortDir!=='oldest'?'selected':''}>Neueste zuerst</option><option value="oldest" ${f.sortDir==='oldest'?'selected':''}>Älteste zuerst</option></select></label>
      <div class="doku-filter-reset-v162"><button type="button" onclick="dokuResetFiltersV162()">Filter zurücksetzen</button></div>
    </div></details>`;
  }

  function dokuEntryListHTML(caseId){
    const target=dokuTargetV161(caseId);
    if(!target)return'<p>Fall nicht gefunden.</p>';
    const data=dokuFilteredEntriesV166(caseId),all=data.all,list=data.list;
    const f=dokuFilterStateV162;
    if(!all.length)return dokuFilterToolbarHTMLV162(all,f,0)+'<p class="doku-empty-v161">Noch keine Dokumentationseinträge für diesen Fall.</p>';
    const collapseActions=list.length?'<div class="doku-collapse-actions-v162"><div class="doku-collapse-left-v166"><button type="button" onclick="dokuSetAllEntriesV162(true)">Alle aufklappen</button><button type="button" onclick="dokuSetAllEntriesV162(false)">Alle zuklappen</button></div><div class="doku-collapse-export-v166"><button type="button" class="doku-bulk-export-v166" title="Sichtbare Einträge als Übersicht-PDF exportieren" onclick="dokuExportVisibleOverviewPdfV166('+dokuJsArgV166(caseId||'')+')">☷</button><button type="button" class="doku-bulk-export-v166" title="Sichtbare Einträge als Detail-PDF exportieren" onclick="dokuExportVisibleDetailsPdfV166('+dokuJsArgV166(caseId||'')+')">▤</button></div></div>':'';
    const cards=!list.length?'<p class="doku-empty-v161">Keine Einträge für die gewählten Filter gefunden.</p>':`<div class="doku-list-v161">`+list.map(e=>{
      const realIdx=e.__idx;
      const actorLine=[e.actorGroup,e.actor].filter(Boolean).join(' – ')||'(ohne Akteur)';
      const sub=[e.type,e.detail].filter(Boolean).join(' – ');
      const planning=!!(e._autoDoku&&e._autoDoku.isPlanning);
      const automatic=!!e._autoDoku;
      return`<div class="doku-entry-card-v163"><div class="doku-entry-summary-v163"><button type="button" class="doku-entry-toggle-v163" onclick="dokuToggleEntryV163(this)"><span class="doku-entry-title-v162">${(function(){var _d=(window.__dokuDatum?window.__dokuDatum(e):(e.year||''));return _d?`<span class="doku-entry-year-v162">${esc(_d)}</span>`:'';})()}<span class="doku-entry-actor-v162">${esc(actorLine)}</span></span></button><span class="doku-entry-actions-v161"><button type="button" title="Eintrag als PDF exportieren" onclick="event.preventDefault();event.stopPropagation();dokuExportEntryPdfV166('${escAttr(caseId||'')}',${realIdx})">PDF</button><button type="button" title="Alle Anlagen dieses Eintrags als ZIP herunterladen" onclick="event.preventDefault();event.stopPropagation();dokuDownloadEntryPhotosZipV166('${escAttr(caseId||'')}',${realIdx})">ZIP</button><button type="button" class="master-row-edit-v160" title="Bearbeiten" onclick="event.preventDefault();event.stopPropagation();openDokuEntryForm('${escAttr(caseId||'')}',${realIdx})">✎</button><button type="button" class="master-row-remove-v156 doku-entry-delete-v170" title="Löschen" onclick="event.preventDefault();event.stopPropagation();removeDokuEntry('${escAttr(caseId||'')}',${realIdx})">×</button></span></div><div class="doku-entry-body-v162">${(sub||e.contactType||automatic||dokuPhotosV166(e).length)?`<div class="doku-entry-sub-v161">${automatic?`<span class="doku-entry-tag-v162" title="Automatisch aus ${escAttr(e._autoDoku.sourceModule||'einem Modul')} erzeugt">${planning?'Planung · automatisch':'Automatisch'}</span>`:''}${sub?`<span class="doku-entry-tag-v162">${esc(sub)}</span>`:''}${e.contactType?`<span class="doku-entry-contact-v162">${esc(e.contactType)}</span>`:''}${dokuPhotoCountHTMLV166(e)}</div>`:''}${e.freeDetail?`<div class="doku-entry-textbox-v164 doku-entry-free-v164"><div class="doku-entry-textbox-label-v164">Freifeld</div><div class="doku-entry-textbox-content-v164">${esc(e.freeDetail)}</div></div>`:''}${dokuEntryPhotosHTMLV166(caseId,e)}${dokuEntryDocumentsHTMLV167(caseId,e)}</div></div>`;
    }).join('')+`</div>`;
    return dokuFilterToolbarHTMLV162(all,f,list.length)+collapseActions+cards;
  }

  function dokuNormalizeAutoEntriesV164(caseData){
    const list=caseData&&Array.isArray(caseData.documentationEntries)?caseData.documentationEntries:[];
    let changed=false;
    const join=(a,b)=>[String(a||'').trim(),String(b||'').trim()].filter(Boolean).join('\n');
    list.forEach(e=>{
      if(!e||typeof e!=='object')return;
      const note=String(e.note||'').trim();
      if(!note)return;
      const source=String(e.source||'').trim();
      const generated=!!e.sourceExportId||['healthinfo','kontaktmonitor','case_intake'].includes(source)||/^(Von:|An:|Datum:|Fallbeginn-Import\b)/.test(note);
      if(!generated)return;
      if(e.sourceExportId&&String(e.freeDetail||'').trim()===note){e.note='';changed=true;return;}
      e.freeDetail=join(e.freeDetail,note);
      e.note='';
      changed=true;
    });
    if(changed){
      try{if(caseData===state.caseData&&typeof saveState==='function')saveState()}catch(_e){}
      try{if(caseData!==state.caseData&&typeof window.saveCaseRegistry==='function')window.saveCaseRegistry()}catch(_e){}
    }
  }

  /* Modulansicht (seit 09/2026 Dreispalt Kalender+Filter | Liste | Lesebereich, siehe P2-Abschnitt am Blockende).
     Die Wurzel bleibt .doku-mobile-list-shell-v170 (Mobil-Registry, Prüfstand-Pins) und erhält zusätzlich die
     Klasse fd-shell. Filter- und Anzeigezustand starten auf dem aktiven Fall; eine gemerkte Auswahl
     (fdState.naechsteAuswahl, gesetzt von Speichern/Neu/Bearbeiten) wird beim ersten Zeichnen übernommen. */
  window.openDocumentationView=function(){
    /* Ein geändertes, noch sichtbares Formular (P3) wird nicht stillschweigend verworfen – erst die Schutzabfrage;
       das Öffnen wird danach nachgeholt. */
    const offenesFormular=fdFormBereinigen();
    if(offenesFormular&&offenesFormular.dirty&&!document.getElementById('modal').classList.contains('hidden')){
      if(!offenesFormular.frage){offenesFormular.frage=true;offenesFormular.pending={act:'reopen'};fdFormFrageAktualisieren()}
      return;
    }
    fdRecRelease();
    const activeId=typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null;
    document.getElementById('modalTitle').textContent='Falldokumentation';
    dokuFilterStateV162=dokuDefaultFilterStateV162(activeId,false);
    const memo=fdState.naechsteAuswahl;
    fdZustandZuruecksetzen();
    fdState.naechsteAuswahl=memo||null;
    const body=document.getElementById('modalBody');
    body.innerHTML=fdShellHTML(activeId);
    const shell=body.querySelector('.doku-mobile-list-shell-v170');
    if(shell)shell.classList.add('fd-shell');
    document.getElementById('modal').classList.remove('hidden');
    document.querySelector('.mobile-online-shell')?.classList.remove('is-hidden');
    fdRender(activeId);
  };
  /* Zeichnet in der Dreispalt-Ansicht Kalender, Liste und Lesebereich neu (Zustand bleibt: Filter, gewählter
     Index, Klappen; ein offenes Formular wird nicht zerstört). Ohne Dreispalt (Rückfall) füllt sie wie bisher
     #dokuListBody mit der Kartenliste. Auto-Doku, Realtime und Kontaktmonitor rufen sie unverändert. */
  window.renderDokuList=function(caseId){
    if(fdShell()){fdRender(caseId);return}
    const body=document.getElementById('dokuListBody');if(body)body.innerHTML=dokuEntryListHTML(caseId);
  };

  /* openDokuEntryForm(caseId,index) ist seit P3 (09/2026) ein Bauteil für zwei Behälter und steht am Blockende
     (Abschnitt „Formular als Bauteil“); Signatur und Feld-IDs sind unverändert. */
  /* Nutzerwunsch: „+"-Icon in der Seitenleiste legt direkt einen neuen Dokumentationseintrag
     für den aktiven Fall an (Modal öffnet openDokuEntryForm selbst). */
  window.__dokuQuickAdd=function(){
    if(typeof window.openDokuEntryForm!=='function'){if(window.toast)toast('Die Falldokumentation ist nicht verfügbar.');return;}
    let activeId=null;try{activeId=(typeof window.caseIdentityOf==='function')?window.caseIdentityOf(state):null;}catch(_e){}
    window.openDokuEntryForm(activeId,-1);
  };

  /* ===== Notizfeld: startet klein und wächst automatisch mit dem eingegebenen Text mit.
     Der native Ziehgriff (resize:vertical) bleibt zusätzlich aktiv, damit das Feld bei Bedarf
     auch manuell größer gezogen werden kann; overflow:auto sorgt dafür, dass bei manuellem
     Verkleinern unter die Textlänge ein Scrollbalken statt abgeschnittenem Text erscheint. */
  function dokuAutoGrowTextareaV162(el){
    if(!el)return;
    el.style.height='auto';
    el.style.height=Math.max(el.scrollHeight,el.__dokuMinHeightV162||0)+'px';
  }
  function dokuAttachAutoGrowV162(id,minRows){
    const el=document.getElementById(id);if(!el)return;
    el.style.resize='vertical';el.style.overflow='auto';
    const cs=getComputedStyle(el);
    const lineHeight=parseFloat(cs.lineHeight)||18;
    const boxExtra=(parseFloat(cs.paddingTop)||0)+(parseFloat(cs.paddingBottom)||0)+(parseFloat(cs.borderTopWidth)||0)+(parseFloat(cs.borderBottomWidth)||0);
    el.__dokuMinHeightV162=lineHeight*(minRows||2)+boxExtra;
    dokuAutoGrowTextareaV162(el);
    el.addEventListener('input',()=>dokuAutoGrowTextareaV162(el));
  }

  function dokuRenderSuggestionPreviewV161(title,suggestion,summary){
    const el=document.getElementById('dokuSuggestionPreview');if(!el)return;
    const rows=[['Bereich (Gegenüber)',suggestion.actorGroup],['Gegenüber',suggestion.actor],['Themenfeld',suggestion.type],['Vorgang',suggestion.detail],['Kontaktart',suggestion.contactType]]
      .filter(([,v])=>v);
    el.innerHTML=`<div class="doku-suggestion-box-v161"><strong>${esc(title)}</strong>${summary?`<div class="doku-suggestion-summary-v161">${esc(summary)}</div>`:''}<ul>${rows.map(([l,v])=>`<li>${esc(l)}: ${esc(v)}</li>`).join('')}</ul><button type="button" class="btn light" onclick="applyDokuSuggestionValues(${escAttr(JSON.stringify(suggestion)).replace(/"/g,'&quot;')})">Übernehmen</button></div>`;
  }
  window.applyDokuRuleSuggestion=function(){
    const text=[document.getElementById('dokuNote')?.value,document.getElementById('dokuFreeDetail')?.value].filter(Boolean).join(' ');
    if(!text.trim()){toast('Bitte zuerst eine Notiz eingeben.');return}
    const suggestion=window.dokuRuleSuggest(text);
    dokuRenderSuggestionPreviewV161('Regelvorschlag',suggestion,'');
  };
  window.applyDokuAiSuggestion=async function(contextHint){
    const text=[document.getElementById('dokuNote')?.value,document.getElementById('dokuFreeDetail')?.value].filter(Boolean).join(' ');
    if(!text.trim()){toast('Bitte zuerst eine Notiz eingeben.');return}
    const btn=document.getElementById('dokuAiSuggestBtn');if(btn){btn.disabled=true;btn.textContent='KI wird gefragt …'}
    try{
      const result=await window.dokuAiSuggest(text,contextHint);
      dokuRenderSuggestionPreviewV161('KI-Vorschlag',result,result?.summary||'');
    }catch(error){console.error(error);toast('KI-Vorschlag fehlgeschlagen: '+(error.message||error))}
    finally{if(btn){btn.disabled=false;btn.textContent='KI-Vorschlag anfordern'}}
  };
  window.applyDokuSuggestionValues=function(suggestion){
    const set=(id,v)=>{const el=document.getElementById(id);if(el&&v){el.value=v;try{el.dispatchEvent(new Event('input',{bubbles:true}))}catch(_e){}}};
    set('dokuActorGroup',suggestion.actorGroup);set('dokuActor',suggestion.actor);set('dokuType',suggestion.type);
    set('dokuDetail',suggestion.detail);set('dokuContactType',suggestion.contactType);
    toast('Vorschlag übernommen - bitte prüfen und bei Bedarf anpassen.');
  };

  window.saveDokuEntry=async function(){
    if(dokuSaveBusyV161){toast('Ein Eintrag wird bereits gespeichert.');return}
    dokuSaveBusyV161=true;
    try{
    const form=fdState.form,context=form?.writeContext;
    if(form?.saveIssue){toast(form.saveIssue);return}
    if(!context||context.mode!==window.__appMode||context.isActive&&(context.app!==state||context.caseData!==state.caseData||window.__appMode==='online'&&context.serverCaseId!==String(window.__activeServerCaseId||''))){toast('Der Fall wurde gewechselt oder neu geladen. Bitte das Formular erneut öffnen.');return}
    const caseId=document.getElementById('dokuFormCaseSelect')?.value||dokuEditingCaseIdV161;
    const target=dokuTargetV161(caseId,true);if(!target){toast('Fall nicht gefunden.');return}
    if(String(caseId||'')===context.caseId&&target.caseData!==context.caseData){toast('Der Zielfall wurde neu geladen. Bitte das Formular erneut öffnen.');return}
    const val=id=>document.getElementById(id)?.value.trim()||'';
    const online=window.__appMode==='online';
    if(!online&&typeof (target.isActive?window.saveState:window.saveCaseRegistry)!=='function'){toast('Die lokale Speicherfunktion ist nicht verfügbar.');return}
    const allPhotos=dokuPhotosForSaveV166(online),originalPhotoIds=[...dokuOriginalPhotoIdsV166];
    const formSnapshot=JSON.stringify(fdFormWerteLesen()),photoSignature=fdAnlSig();
    /* Beim Bearbeiten wird der bestehende Eintrag als Grundlage genommen, damit Fremdfelder (row, id,
       source, _autoDoku, Berichtsfelder, __hiKey/__gdpKey, eventKind …) erhalten bleiben und nur die
       Formularfelder ersetzt werden. id bleibt fuer den Online-Modus (Phase 2.1.1) erhalten, damit
       online-realtime-sync-script-v1 weiss, welche Server-Zeile aktualisiert werden muss. */
    const editing=form.idx>=0&&String(caseId||'')===context.caseId,list=target.caseData.documentationEntries||[];
    const matches=editing?list.filter(entry=>entry===context.entry||context.entry?.id&&entry.id===context.entry.id):[];
    if(editing&&(matches.length!==1||JSON.stringify(matches[0])!==context.snapshot)){toast('Der Eintrag wurde geändert oder entfernt. Bitte das Formular erneut öffnen.');return}
    const orig=editing?matches[0]:{},originalSnapshot=JSON.stringify(orig);
    const rec=Object.assign({},orig,{
      row:editing?orig.row:undefined,
      id:editing?orig.id:undefined,
      actorGroup:val('dokuActorGroup'),actor:val('dokuActor'),type:val('dokuType'),
      detail:val('dokuDetail'),freeDetail:val('dokuFreeDetail'),contactType:val('dokuContactType'),note:val('dokuNote'),
      photos:online?allPhotos.filter(p=>!p._pending):allPhotos,
      contactLink:fdKontaktAktuell()
    });
    if(document.getElementById('dokuReportRelevantV255')){
      rec.reportRelevant=Boolean(document.getElementById('dokuReportRelevantV255').checked);
      rec.topicCodes=val('dokuTopicV255')?[val('dokuTopicV255')]:[];rec.reportTargets=val('dokuTargetV255')?[val('dokuTargetV255')]:[];
      rec.reportSummary=rec.reportRelevant?rec.freeDetail:'';
      if(rec.reportRelevant&&!rec.reportSummary){toast('Bitte zuerst einen Inhalt eingeben oder „In Berichten verwenden“ deaktivieren.');return}
    }
    delete rec.__pendingEcho;delete rec.__idx;
    try{if(window.__dokuApplyDate)window.__dokuApplyDate(rec,val('dokuDate'));}catch(_e){}
    if(!rec.date&&!rec.year){rec.date=(document.getElementById('dokuDateKeep')?.value||'');rec.year=(document.getElementById('dokuYearKeep')?.value||'');}
    if(rec.occurredAt){try{rec.occurredAt=(window.__dokuIso?window.__dokuIso(rec.date):'')||rec.occurredAt}catch(_e){}}
    if(!rec.actorGroup&&!rec.type&&!rec.note&&!rec.freeDetail&&!allPhotos.length){toast('Bitte mindestens Bereich (Gegenüber), Themenfeld, eine Rohnotiz oder eine Anlage angeben.');return}
    const serverCaseId=dokuServerCaseIdV166(caseId,target);
    if(online&&!serverCaseId){toast('Der Serverfall ist nicht verfügbar.');return}
    const cached=online?window.__onlineCaseCache?.get?.(serverCaseId)?.data:null,cachedList=cached?.documentationEntries;
    const cachedOriginal=Array.isArray(cachedList)&&editing?cachedList.find(entry=>entry.id===rec.id):null,cachedSnapshot=JSON.stringify(cachedOriginal);
    let recordSaved=false,writeStarted=false;
    try{
      if(online&&serverCaseId){
        writeStarted=true;
        if(rec.id){
          /* Entfernte Verweise bis zur bestätigten Anlagen-Löschroute erhalten. */
          const data={...rec,photos:rec.photos.concat(dokuPhotosV166(orig).filter(photo=>originalPhotoIds.includes(String(photo.id))&&!rec.photos.some(kept=>kept.id===photo.id)))};
          const res=await fetch(`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries/${encodeURIComponent(rec.id)}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});
          if(!res.ok){let msg='Dokumentation konnte nicht gespeichert werden.';try{msg=(await res.json()).error||msg}catch(_e){}throw new Error(msg)}
          if((await res.json())?.ok!==true)throw new Error('Ungültige Speicherbestätigung.');
        }else{
          const res=await fetch(`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:rec})});
          if(!res.ok){let msg='Dokumentation konnte nicht gespeichert werden.';try{msg=(await res.json()).error||msg}catch(_e){}throw new Error(msg)}
          const payload=await res.json();
          if(typeof payload?.id!=='string'||!payload.id.trim())throw new Error('Ungültige Eintragsbestätigung.');
          rec.id=payload.id;
        }
        recordSaved=true;
        if(window.__appMode!==context.mode)throw new Error('Der Betriebsmodus wurde während der Speicherung gewechselt.');
        const synced=await dokuSyncPhotosOnlineV166(serverCaseId,rec.id,{...rec,photos:allPhotos},originalPhotoIds);
        Object.assign(rec,synced,{id:rec.id});
      }
      if(online){
        const merge=(items,original,snapshot)=>{
          if(!Array.isArray(items))return;
          const echo=items.find(entry=>entry.id===rec.id&&entry!==original);if(echo)return;
          const i=items.indexOf(original);
          if(i>=0&&JSON.stringify(original)===snapshot)items[i]=rec;else if(!editing)items.push(rec);
        };
        if(target.caseData.documentationEntries===undefined)target.caseData.documentationEntries=[];
        merge(target.caseData.documentationEntries,editing?orig:null,originalSnapshot);
        if(cachedList!==target.caseData.documentationEntries)merge(cachedList,cachedOriginal,cachedSnapshot);
      }else{
        const before=target.caseData.documentationEntries,updatedAt=state.updatedAt,next=list.slice();if(editing)next[next.indexOf(orig)]=rec;else next.push(rec);
        target.caseData.documentationEntries=next;
        try{if(target.isActive)saveState();else window.saveCaseRegistry({strict:true})}
        catch(error){if(before===undefined)delete target.caseData.documentationEntries;else target.caseData.documentationEntries=before;if(target.isActive){if(updatedAt===undefined)delete state.updatedAt;else state.updatedAt=updatedAt}throw error}
      }
    }catch(error){
      console.error(error);
      const raw=String(error&&error.message||'');
      const msg=/is not a function|undefined|null|TypeError|SyntaxError|ReferenceError/.test(raw)?'Dokumentation konnte nicht gespeichert werden. Bitte erneut versuchen.':(raw||'Dokumentation konnte nicht gespeichert werden.');
      if(online&&writeStarted){
        if(fdState.form===form)form.saveIssue=recordSaved?'Eintrag gespeichert; Anlagen nicht vollständig bestätigt. Bitte den Fall neu laden und prüfen, bevor erneut gespeichert wird. Die Eingaben bleiben hier sichtbar.':'Speicherung nicht bestätigt. Bitte den Fall neu laden und den Bestand vor erneutem Speichern abgleichen. Die Eingaben bleiben hier sichtbar.';
        window.__onlineCaseCache?.delete?.(serverCaseId);
      }
      toast(online?(recordSaved?'Eintrag gespeichert; Anlagen nicht vollständig bestätigt. Bitte den Fall neu laden und prüfen. ':'Speicherung nicht bestätigt. Bitte vor erneutem Speichern den Bestand prüfen. ')+msg:msg);
      return;
    }
    const result={ok:true,caseId:serverCaseId||caseId,entry:rec,caseData:target.caseData};
    if(fdState.form!==form||context.isActive&&context.app!==state)return result;
    const photosChanged=fdAnlSig()!==photoSignature,formChanged=JSON.stringify(fdFormWerteLesen())!==formSnapshot;
    if(online&&!photosChanged){dokuPendingPhotosV166=dokuPhotosV166(rec).map(photo=>({...photo}));dokuOriginalPhotoIdsV166=dokuPendingPhotosV166.map(photo=>String(photo.id)).filter(Boolean);}
    if(formChanged||photosChanged){
      const savedList=target.caseData.documentationEntries||[],savedIndex=savedList.findIndex(entry=>entry===rec||rec.id&&entry.id===rec.id);
      form.mode='edit';form.idx=dokuEditingIndexV161=savedIndex;form.caseId=dokuEditingCaseIdV161=caseId;form.basis={...rec};form.dirty=true;
      form.writeContext={caseId:String(caseId||''),caseData:target.caseData,isActive:target.isActive,app:state,mode:window.__appMode,serverCaseId,entry:rec,snapshot:JSON.stringify(rec)};
      if(savedIndex<0)form.writeContext=null;
      if(photosChanged)form.saveIssue='Eintrag gespeichert. Die inzwischen geänderten Anlagen müssen vor erneutem Speichern mit dem Bestand abgeglichen werden. Bitte den Fall prüfen; die Eingaben bleiben hier sichtbar.';
      toast(form.saveIssue||'Eintrag gespeichert. Neuere Eingaben bleiben zum weiteren Bearbeiten offen.');return result;
    }
    try{window.__kmRefreshCache&&window.__kmRefreshCache()}catch(_e){}
    /* Bauteil-Formular (P3): im Modul schließt sich das Formular im Lesebereich, der gespeicherte Eintrag wird gewählt
       (neue Einträge = letzter Index), Kalender/Liste/Pille werden neu gezeichnet; Filter, die den Eintrag verbergen
       würden, werden zurückgesetzt. Von außen (eigener Dialog) öffnet sich wie bisher die Modulansicht mit dem
       gespeicherten Eintrag. */
    const currentList=target.caseData.documentationEntries||[],idxNeu=currentList.findIndex(entry=>entry===rec||rec.id&&entry.id===rec.id);
    const inlineForm=fdFormInline()&&fdModulansichtOffen();
    fdRecRelease();
    fdState.form=null;result.formClosed=true;
    fdState.naechsteAuswahl={caseId:caseId||'',idx:idxNeu,zeit:Date.now()};
    if(inlineForm){
      const shell=fdShell(),read=shell&&shell.querySelector('.fd-read');
      if(read)read.innerHTML='';
      fdState.leseSig=null;fdState.leseIdx=null;
      let zurueckgesetzt=false;
      if(!dokuFilteredEntriesV166(caseId).list.some(e=>e.__idx===idxNeu)){
        dokuFilterStateV162=dokuDefaultFilterStateV162(caseId,true);
        const q=document.getElementById('dokuFilterSearch');if(q)q.value='';
        zurueckgesetzt=true;
      }
      const sel=document.getElementById('dokuListCaseSelect'),v=String(caseId==null?'':caseId);
      if(sel&&[...sel.options].some(o=>o.value===v))sel.value=v;
      toast(zurueckgesetzt?'Eintrag gespeichert – Filter zurückgesetzt, damit er sichtbar ist.':'Eintrag gespeichert.');
      if(fdMobilAktiv())fdState.mobilScreen='lesen';
      fdRender(caseId);
      /* Die Anzeige enthält bereits die gemeinsam gespeicherte Berichtsfreigabe. */
      setTimeout(()=>{try{if(fdModulansichtOffen())window.renderDokuList(caseId)}catch(_e){}},0);
      return result;
    }
    toast('Eintrag gespeichert.');
    window.openDocumentationView();
    /* openDocumentationView() setzt die Liste zunächst auf den AKTIVEN Fall zurück - danach
       gezielt auf den soeben dokumentierten Fall umschalten (kann bei fallübergreifender
       Dokumentation ein anderer sein) und die Liste dafür auch tatsächlich neu rendern, nicht nur
       die Dropdown-Auswahl optisch setzen. */
    setTimeout(()=>{
      const sel=document.getElementById('dokuListCaseSelect');
      if(sel)sel.value=caseId||'';
      window.renderDokuList(caseId);
    },0);
    return result;
    }finally{dokuSaveBusyV161=false}
  };
  /* Ein Schreibweg fuer Dokumentation, Anlage und Transkript aus dem Schnelldialog.
     Kein DOM: caseId, Felder und Dateien kommen als Argumente. Die Datei-Aufbereitung nutzt
     dieselben Helfer wie dokuAddPhotoFilesV166, die Online-Uebertragung dieselbe Upload-Route
     wie saveDokuEntry - so bleiben Dateinamen, Vorschau und Groessengrenzen deckungsgleich. */
  window.__dokuQuickCreateEntry=async function(opts){
    if(dokuSaveBusyV161)throw new Error('Eine Dokumentation wird bereits gespeichert.');
    dokuSaveBusyV161=true;
    try{
    const o=opts||{},caseId=String(o.caseId||'');
    const target=dokuTargetV161(caseId,true);
    if(!target)throw new Error('Fall nicht gefunden.');
    const f=o.fields||{},mode=window.__appMode,online=mode==='online',app=state,activeId=window.__activeServerCaseId;
    const serverCaseId=dokuServerCaseIdV166(caseId,target);
    const checkTarget=()=>{
      const current=dokuTargetV161(caseId,true);
      if(mode!==window.__appMode||current?.caseData!==target.caseData||target.isActive&&(app!==state||online&&activeId!==window.__activeServerCaseId))throw new Error('Der Fall wurde gewechselt oder neu geladen. Bitte die Eingaben im gewünschten Fall erneut prüfen.');
    };
    if(online&&!serverCaseId)throw new Error('Der Serverfall ist nicht verfügbar.');
    if(!online&&typeof (target.isActive?window.saveState:window.saveCaseRegistry)!=='function')throw new Error('Die lokale Speicherfunktion ist nicht verfügbar.');
    const rec={actorGroup:String(f.actorGroup||'Büroorganisation / interne Bearbeitung'),
      actor:String(f.actor||'Betreuungsbüro'),type:String(f.type||'Kommunikation & Kontakt'),
      detail:String(f.detail||''),freeDetail:String(f.freeDetail||''),
      contactType:String(f.contactType||'Aktenvermerk / intern'),note:String(f.note||''),
      source:String(f.source||'falluebersicht'),photos:[]};
    try{if(window.__dokuApplyDate)window.__dokuApplyDate(rec,String(f.date||''))}catch(_e){}
    if(!rec.date&&!rec.year){rec.date=deDateSafeV169();rec.year=String(new Date().getFullYear())}
    const prepared=[];
    for(const file of [...(o.files||[])]){
      if(!dokuAllowedAttachmentV167(file))throw new Error('Dieser Dateityp kann hier nicht angehängt werden.');
      if(file.size>250*1024*1024)throw new Error('Eine Anlage ist zu groß (maximal 250 MB).');
      const buffer=await file.arrayBuffer();
      const mime=dokuMimeFallbackV167(file),kind=dokuAttachmentKindV167({mimeType:mime,filename:file.name});
      const meta=kind==='image'?dokuExtractPhotoMetaV166(buffer):{date:null,place:''};
      const dataUrl=await dokuReadAsDataURLV166(file);
      const preview=kind==='image'?await dokuPreviewFromDataUrlV166(dataUrl,mime):'';
      prepared.push({id:'local-'+Date.now()+'-'+Math.random().toString(16).slice(2),
        filename:dokuBuildPhotoFilenameV166(file,meta,caseId),mimeType:mime,kind,
        size:file.size||0,originalSize:file.size||0,previewDataUrl:preview||dataUrl,dataUrl,
        photoTakenAt:meta.date?(meta.date.yy+meta.date.mo+meta.date.dd+'-'+meta.date.hh+meta.date.mi):'',
        photoPlace:meta.place||'',...(online?{_pending:true}:{})});
    }
    checkTarget();
    let requested=false;
    try{
      if(online){
        requested=true;
        const res=await fetch('/api/cases/'+encodeURIComponent(serverCaseId)+'/doku-entries',
          {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:rec})});
        if(!res.ok){let m='Dokumentation konnte nicht gespeichert werden.';try{m=(await res.json()).error||m}catch(_e){}throw new Error(m)}
        const payload=await res.json();
        if(typeof payload?.id!=='string'||!payload.id.trim())throw new Error('Ungültige Eintragsbestätigung.');
        rec.id=payload.id;checkTarget();
        Object.assign(rec,await dokuSyncPhotosOnlineV166(serverCaseId,rec.id,{...rec,photos:prepared},[]),{id:rec.id});
        const merge=cd=>{if(!cd)return;const list=cd.documentationEntries;if(list===undefined)cd.documentationEntries=[rec];else if(Array.isArray(list)&&!list.some(e=>e.id===rec.id))list.push(rec)};
        merge(target.caseData);
        const cached=window.__onlineCaseCache?.get?.(serverCaseId)?.data;if(cached!==target.caseData)merge(cached);
      }else{
        rec.photos=prepared;
        const before=target.caseData.documentationEntries,updatedAt=app.updatedAt;
        target.caseData.documentationEntries=[...(before||[]),rec];
        try{if(target.isActive)saveState();else window.saveCaseRegistry({strict:true})}
        catch(error){if(before===undefined)delete target.caseData.documentationEntries;else target.caseData.documentationEntries=before;if(target.isActive){if(updatedAt===undefined)delete app.updatedAt;else app.updatedAt=updatedAt}throw error}
      }
    }catch(error){
      if(online&&requested){
        window.__onlineCaseCache?.delete?.(serverCaseId);
        const failure=new Error((rec.id?'Eintrag gespeichert; Anlagenabschluss unklar. ':'Speicherung nicht bestätigt. ')+'Bitte vor erneutem Speichern den Fall neu laden und den Bestand prüfen. '+String(error?.message||''));
        failure.dokuUnconfirmed=true;failure.dokuEntryId=rec.id||null;throw failure;
      }
      throw error;
    }
    return rec;
    }finally{dokuSaveBusyV161=false}
  };
  /* Rueckfall-Datum, falls __dokuApplyDate (noch) nicht geladen ist - gleiche Schreibweise
     wie im Schnellnotiz-Weg der Falluebersicht. */
  function deDateSafeV169(){
    const d=new Date(),p=n=>String(n).padStart(2,'0');
    return p(d.getDate())+'.'+p(d.getMonth()+1)+'.'+d.getFullYear();
  }
  window.removeDokuEntry=async function(caseId,index){
    if(dokuSaveBusyV161){toast('Eine Dokumentation wird bereits gespeichert.');return {ok:false}}
    dokuSaveBusyV161=true;
    let serverCaseId='',requested=false;
    try{
      const target=dokuTargetV161(caseId,true),mode=window.__appMode,online=mode==='online',app=state,activeId=window.__activeServerCaseId;
      index=Number(index);const list=target?.caseData?.documentationEntries,entry=Array.isArray(list)&&Number.isInteger(index)&&index>=0?list[index]:null;
      if(!entry)throw new Error('Der Dokumentationseintrag ist nicht mehr verfügbar.');
      const snapshot=JSON.stringify(entry),form=fdState.form,viewCase=fdFallId();
      serverCaseId=dokuServerCaseIdV166(caseId,target);
      if(online&&(!serverCaseId||typeof entry.id!=='string'||!entry.id.trim()))throw new Error('Der Servereintrag kann nicht eindeutig zugeordnet werden.');
      if(!online&&typeof (target.isActive?window.saveState:window.saveCaseRegistry)!=='function')throw new Error('Die lokale Speicherfunktion ist nicht verfügbar.');
      if(!confirm('Diesen Eintrag wirklich löschen?'))return {ok:false};
      if(mode!==window.__appMode||dokuTargetV161(caseId,true)?.caseData!==target.caseData||target.isActive&&(app!==state||online&&activeId!==window.__activeServerCaseId)||JSON.stringify(entry)!==snapshot)throw new Error('Der Fall oder Eintrag wurde geändert. Bitte erneut prüfen.');
      if(online){
        requested=true;
        const response=await fetch(`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries/${encodeURIComponent(entry.id)}`,{method:'DELETE',credentials:'same-origin'});
        if(!response.ok||(await response.json())?.ok!==true)throw new Error('Löschung wurde nicht bestätigt.');
        const current=target.caseData.documentationEntries,i=Array.isArray(current)?current.findIndex(e=>e===entry||e.id===entry.id):-1;
        if(i>=0){if(JSON.stringify(current[i])===snapshot)current.splice(i,1);else toast('Eintrag auf dem Server gelöscht. Neuere lokale Änderungen bleiben sichtbar; bitte den Bestand abgleichen.');}
        window.__onlineCaseCache?.delete?.(serverCaseId);
      }else{
        const before=target.caseData.documentationEntries,updatedAt=app.updatedAt;
        target.caseData.documentationEntries=before.filter(e=>e!==entry);
        try{if(target.isActive)saveState();else window.saveCaseRegistry({strict:true})}
        catch(error){target.caseData.documentationEntries=before;if(target.isActive){if(updatedAt===undefined)delete app.updatedAt;else app.updatedAt=updatedAt}throw error}
      }
      try{window.__kmRefreshCache&&window.__kmRefreshCache()}catch(_e){}
      if(app===state&&form===fdState.form&&viewCase===fdFallId()&&mode===window.__appMode&&(!online||activeId===window.__activeServerCaseId))window.renderDokuList(caseId);
      return {ok:true,caseId,entry};
    }catch(error){
      if(requested)window.__onlineCaseCache?.delete?.(serverCaseId);
      toast((requested?'Löschung nicht bestätigt. Bitte vor einem weiteren Versuch den Fall neu laden und prüfen. ':'')+String(error?.message||'Eintrag konnte nicht gelöscht werden.'));
      return {ok:false};
    }finally{dokuSaveBusyV161=false}
  };

  /* ===== Sidebar-Menüeintrag ===== */
  function dokuInstallMenuV161(){
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      if(box.querySelector('[data-doku-menu]'))return;
      const b=document.createElement('button');
      b.type='button';b.dataset.dokuMenu='1';b.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg></span><span>Falldokumentation</span></span><span style="margin-left:auto;display:flex;align-items:center;gap:5px"><span class="mx-nav-mini" role="button" tabindex="0" title="Eintrag hinzufügen" onclick="event.preventDefault();event.stopPropagation();window.__dokuQuickAdd()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();event.stopPropagation();window.__dokuQuickAdd()}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></span><span class="ai-status-indicator" data-doku-count title="Dokumentationseinträge im laufenden Jahr">•</span></span>';b.onclick=window.openDocumentationView;
      const ref=[...box.children].find(x=>x.tagName==='BUTTON'&&x.textContent.includes('Export- und Versandhistorie'));
      if(ref)ref.insertAdjacentElement('afterend',b);else box.appendChild(b);
    });
  }
  setTimeout(dokuInstallMenuV161,0);
  setTimeout(dokuInstallMenuV161,800);
  /* Indikator (Nutzerwunsch): Anzahl Doku-Einträge des aktiven Falls im laufenden Jahr;
     0 = neutraler Punkt. Billiger Array-Filter, daher wie die Fristen im 2s-Takt aktuell. */
  function refreshDokuIndicator(){
    let n=0;
    try{
      const y=String(new Date().getFullYear());
      const list=(typeof state!=='undefined'&&state&&state.caseData&&state.caseData.documentationEntries)||[];
      n=list.filter(e=>e&&String(e.year||'').trim()===y).length;
    }catch(_e){n=0;}
    document.querySelectorAll('[data-doku-count]').forEach(el=>{
      el.className='ai-status-indicator';
      el.textContent=n?String(n):'•';
      el.title=n?(n+' '+(n===1?'Eintrag':'Einträge')+' im laufenden Jahr'):'Keine Einträge im laufenden Jahr';
    });
  }
  window.__refreshDokuIndicator=refreshDokuIndicator;
  window.addEventListener('appLoginReady',()=>{try{refreshDokuIndicator();}catch(_e){}});
  setTimeout(refreshDokuIndicator,1300);
  setInterval(refreshDokuIndicator,2000);
  const oldEnterWorkspaceDokuV161=window.enterWorkspace;
  if(typeof oldEnterWorkspaceDokuV161==='function'){
    window.enterWorkspace=function(){const r=oldEnterWorkspaceDokuV161.apply(this,arguments);dokuInstallMenuV161();return r};
    try{enterWorkspace=window.enterWorkspace}catch(_e){}
  }

  /* ===================================================================================
     Falldokumentation – Grundlagen des Umbaus (P1, 09/2026). Zustand, Datums-, Wording-,
     Quellen- und Anlagen-Helfer sowie die Filter-Setter für die neue Dreispalt-Ansicht
     (Kalender · Liste · Lesebereich). Die Oberfläche selbst folgt in P2/P3; alles hier ist
     reine Logik ohne DOM-Zwang und arbeitet auf dokuFilterStateV162/dokuFilteredEntriesV166.
     Präfix aller neuen Namen: fd (Funktionen, Klassen), Fassaden am window: window.fd…
     und window.__dokuEscape. Namen und Signaturen der bestehenden window-Funktionen bleiben.
     =================================================================================== */
  /* Anzeigezustand der Modulansicht. sel = echter Array-Index (__idx) des gewählten Eintrags,
     month = 'JJJJ-MM' des Kalenders, form = {mode:'neu'|'edit', idx, caseId, werte, dirty,
     frage, pending} sobald das Formular im Lesebereich offen ist (P3), lb = Index der offenen
     Bildansicht, menu = Exportmenü offen, mobilScreen = 'liste'|'lesen'|'form'|'filter'. */
  let fdState={sel:null,month:null,excelOffen:false,excelFormOffen:false,rohOffen:false,anlOffen:true,lb:null,form:null,menu:false,mobilScreen:'liste',caseId:null,naechsteAuswahl:null,leseSig:null,leseIdx:null,sheet:false,mSuche:false,mStrip:true,mKal:'woche',weekRef:null};
  function fdZustand(){return fdState}
  function fdZustandZuruecksetzen(){fdState={sel:null,month:null,excelOffen:false,excelFormOffen:false,rohOffen:false,anlOffen:true,lb:null,form:null,menu:false,mobilScreen:'liste',caseId:null,naechsteAuswahl:null,leseSig:null,leseIdx:null,sheet:false,mSuche:false,mStrip:true,mKal:'woche',weekRef:null};return fdState}

  /* ---------- Datum ---------- */
  const FD_MONATE=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
  const FD_TAGE=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
  const FD_TAGE_K=['So','Mo','Di','Mi','Do','Fr','Sa'];
  function fdPad2(n){return String(n).padStart(2,'0')}
  function fdIsoAusDate(d){return d.getFullYear()+'-'+fdPad2(d.getMonth()+1)+'-'+fdPad2(d.getDate())}
  function fdHeute(){return fdIsoAusDate(new Date())}
  function fdDateAusIso(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?new Date(Number(m[1]),Number(m[2])-1,Number(m[3])):null}
  function fdIstIso(v){return /^\d{4}-\d{2}-\d{2}$/.test(String(v||''))}
  /* Tagesdatum eines Eintrags als ISO oder null (bloßes Jahr, leer, unlesbar → null). */
  function fdIso(e){
    if(!e)return null;
    const de=window.__dokuDatum?window.__dokuDatum(e):String(e.date||'');
    const iso=window.__dokuIso?window.__dokuIso(de):(fdIstIso(de)?de:'');
    return fdIstIso(iso)?iso:null;
  }
  function fdJahrVon(e){
    if(!e)return '';
    const iso=fdIso(e);if(iso)return iso.slice(0,4);
    if(window.__dokuYearOf){const y=String(window.__dokuYearOf(e)||'').trim();if(y)return y}
    return String(e.year||'').trim();
  }
  /* Sortierschlüssel: Tagesdatum, sonst Jahr (als 'JJJJ-00-00'), sonst leer. */
  function fdSortKey(e){
    const iso=fdIso(e);if(iso)return iso;
    const y=dokuYearSortKeyV162(fdJahrVon(e));
    return Number.isFinite(y)?String(y).padStart(4,'0')+'-00-00':'';
  }
  function fdDatumLang(iso){const x=fdDateAusIso(iso);if(!x)return String(iso||'');return FD_TAGE[x.getDay()]+', '+x.getDate()+'. '+FD_MONATE[x.getMonth()]+' '+x.getFullYear()}
  function fdDatumKurz(iso){const x=fdDateAusIso(iso);if(!x)return '';return fdPad2(x.getDate())+'.'+fdPad2(x.getMonth()+1)+'.'}
  function fdDatumDE(iso){const x=fdDateAusIso(iso);if(!x)return String(iso||'');return fdPad2(x.getDate())+'.'+fdPad2(x.getMonth()+1)+'.'+x.getFullYear()}
  function fdWochentagKurz(iso){const x=fdDateAusIso(iso);return x?FD_TAGE_K[x.getDay()]:''}
  function fdWochentagLang(iso){const x=fdDateAusIso(iso);return x?FD_TAGE[x.getDay()]:''}
  function fdMonatVon(iso){return fdIstIso(iso)?String(iso).slice(0,7):''}
  function fdMonatLabel(ym){const m=/^(\d{4})-(\d{2})$/.exec(String(ym||''));return m?FD_MONATE[Number(m[2])-1]+' '+m[1]:String(ym||'')}
  function fdMonatSchieben(ym,delta){const m=/^(\d{4})-(\d{2})$/.exec(String(ym||''))||[null,String(new Date().getFullYear()),fdPad2(new Date().getMonth()+1)];const x=new Date(Number(m[1]),Number(m[2])-1+Number(delta||0),1);return x.getFullYear()+'-'+fdPad2(x.getMonth()+1)}
  /* Kalendermonat der Ansicht: gemerkter Monat, sonst gewählter Tag, sonst heute. */
  function fdAktMonat(){
    if(fdState.month)return fdState.month;
    const f=dokuFilterStateV162;
    fdState.month=fdMonatVon(f&&f.day)||fdHeute().slice(0,7);
    return fdState.month;
  }
  /* Anzeige des Datums eines Eintrags: Tagesdatum lang, sonst 'JJJJ · ohne Tagesdatum', sonst 'ohne Datum'. */
  function fdDatumAnzeige(e){const iso=fdIso(e);if(iso)return fdDatumLang(iso);const y=fdJahrVon(e);return y?y+' · ohne Tagesdatum':'ohne Datum'}
  /* Gruppenschlüssel für die Monatsgruppen der Liste: 'JJJJ-MM' oder 'JJJJ' (nur Jahr) oder ''. */
  function fdGruppenKey(e){const iso=fdIso(e);if(iso)return iso.slice(0,7);return fdJahrVon(e)}
  function fdGruppenLabel(key){
    if(/^\d{4}-\d{2}$/.test(key))return fdMonatLabel(key)+(key>fdHeute().slice(0,7)?' · geplant':'');
    if(/^\d{4}$/.test(key))return key+' · ohne Tagesdatum';
    return 'ohne Datum';
  }

  /* ---------- Beschlossenes Wording (Anzeige; Excel-Köpfe bleiben) ---------- */
  function fdLabels(){
    return {date:'Datum',actorGroup:'Bereich (Gegenüber)',actorGroupKurz:'Bereich',actor:'Gegenüber',type:'Themenfeld',detail:'Vorgang',
      freeDetail:'Inhalt',contactType:'Kontaktart',note:'Rohnotiz',eintrag:'Eintrag',eintraege:'Einträge',neu:'Neuer Eintrag',
      bearbeiten:'Eintrag bearbeiten',modul:'Falldokumentation',quelle:'Quelle',pers:'Persönlicher Kontakt',persMarke:'Persönlicher Kontakt · § 1863 BGB',
      persChip:'Persönliche Kontakte',anlagen:'Anlagen',planung:'Planung',bericht:'Bericht',berichtMarke:'In Berichten verwenden',
      regel:'Regelvorschlag ermitteln',ki:'KI-Vorschlag anfordern',excelOk:'Excel aktuell',excelOffen:'Excel: Übertragung offen'};
  }
  function fdEintragWort(n){return Number(n)===1?'Eintrag':'Einträge'}
  /* Excel-Kopfzeilen A–H genau wie dokuWriteEntries sie schreibt, plus die Werte eines Eintrags. */
  function fdExcelZeile(e){
    const kopf=['Datum','Akteursgruppe (das Gegenüber)','Akteursdetails (das Gegenüber)','Vorgangsart','Vorgangsdetails','weitere Vorgangsdetails (Freifeld)','Kontaktart (Kontakt über…)','Notizen'];
    const werte=[(window.__dokuDatum?window.__dokuDatum(e):String((e&&e.date)||(e&&e.year)||'')),e&&e.actorGroup||'',e&&e.actor||'',e&&e.type||'',e&&e.detail||'',e&&e.freeDetail||'',e&&e.contactType||'',e&&e.note||''];
    return {spalten:'ABCDEFGH'.split(''),kopf,werte:werte.map(v=>String(v==null?'':v))};
  }

  /* ---------- Quelle, Planung, Persönlicher Kontakt, Bericht ---------- */
  function fdQuellenKatalog(){
    return {manuell:'Von Hand',mail:'E-Mail',inbox:'Posteingang',calendar:'Kalender',task:'Aufgabe',deadline:'Frist',transfer:'Banking',cash:'Handkasse',
      approval:'Genehmigung','case-overview':'Fallübersicht','case-intake':'Fallaufnahme',kontaktmonitor:'Kontaktmonitor',healthinfo:'Gesundheit',
      contactprofile:'Kontaktprofil',goalplanning:'Zielplanung',versand:'Versand'};
  }
  const FD_QUELLE_ALIAS={deadlines:'deadline',frist:'deadline',aufgabe:'task',case_intake:'case-intake',falluebersicht:'case-overview',manual:'manuell'};
  /* Schlüssel der Quelle: sourceExportId → 'versand'; _autoDoku.sourceModule; sonst source ('auto:<modul>' oder Modulname);
     unbekannte source-Werte ohne _autoDoku gelten als von Hand. */
  function fdQuelleKey(e){
    if(!e)return 'manuell';
    if(e.sourceExportId)return 'versand';
    let m=String(e._autoDoku&&e._autoDoku.sourceModule||'').trim().toLowerCase();
    if(!m){const s=String(e.source||'').trim().toLowerCase();m=s.startsWith('auto:')?s.slice(5):s}
    m=FD_QUELLE_ALIAS[m]||m;
    if(!m)return e._autoDoku?'auto':'manuell';
    if(fdQuellenKatalog()[m])return m;
    return e._autoDoku?m:'manuell';
  }
  function fdQuelleLabel(e){const k=fdQuelleKey(e);return fdQuellenKatalog()[k]||(k==='auto'?'Automatisch':k)}
  function fdQuelleLabelVonKey(k){return fdQuellenKatalog()[k]||(k==='auto'?'Automatisch':String(k||''))}
  function fdIstAuto(e){return fdQuelleKey(e)!=='manuell'}
  function fdIstPlanung(e){return !!(e&&e._autoDoku&&e._autoDoku.isPlanning)}
  function fdHatBericht(e){return !!(e&&e.reportRelevant)}
  function fdHatAnlagen(e){return dokuPhotosV166(e).length>0}
  /* Persönlicher Kontakt: identisch mit kmIsContactDoku des Kontaktmonitors (dort ohne window-Fassade),
     daher hier als Kopie; der Artenkatalog kommt über den Getter window.__kmArten bzw. km_art. */
  function fdKmArten(){
    try{const g=window.__kmArten;if(Array.isArray(g))return g}catch(_e){}
    const a=[];
    try{const g=(window.__finComboData||{})['km_art'];if(Array.isArray(g))g.forEach(x=>{(x&&x[1]||[]).forEach(v=>{if(v&&a.indexOf(v)<0)a.push(v)})})}catch(_e){}
    ['Hausbesuch','Persönliches Gespräch','Besuch in der Einrichtung','Telefonischer Kontakt','Angehörigen-/Betreuungsgespräch','Helferkonferenz / Fallbesprechung'].forEach(v=>{if(a.indexOf(v)<0)a.push(v)});
    return a;
  }
  function fdIstPers(e){
    if(!e)return false;
    if(typeof window.__kmIsContactDoku==='function'){try{return !!window.__kmIsContactDoku(e)}catch(_e){}}
    if(e.eventKind==='contact')return true;
    if(e.source==='kontaktmonitor')return true;
    if(/Persönlicher Kontakt/i.test(e.type||''))return true;
    const ct=String(e.contactType||'').trim();if(!ct)return false;
    if(fdKmArten().indexOf(ct)>=0)return true;
    return /persönlich|hausbesuch|gespräch|besuch|kontakt/i.test(ct);
  }
  /* Fußzeile des Lesebereichs: Herkunft und letzte Änderung. */
  function fdHerkunftText(e){return fdIstAuto(e)?'Automatisch aus '+fdQuelleLabel(e)+' übernommen':'Von Hand erfasst'}
  function fdGeaendertText(e){
    const u=e&&e._autoDoku&&e._autoDoku.updatedAt;
    if(u){const d=new Date(u);if(!isNaN(d))return fdDatumDE(fdIsoAusDate(d))+' '+fdPad2(d.getHours())+':'+fdPad2(d.getMinutes())}
    const iso=fdIso(e);return iso?fdDatumDE(iso):fdJahrVon(e);
  }

  /* ---------- Anlagen nach Art (über dokuPhotosV166 + dokuAttachmentKindV167) ---------- */
  const FD_ARTEN=['image','audio','video','pdf','document'];
  const FD_ART_NAME={image:'Bild',audio:'Audio',video:'Video',pdf:'PDF',document:'Datei'};
  const FD_ART_PLURAL={image:'Bilder',audio:'Audio-Aufnahmen',video:'Videos',pdf:'PDFs',document:'Dateien'};
  function fdArtName(k){return FD_ART_NAME[k]||'Datei'}
  function fdArtPlural(k){return FD_ART_PLURAL[k]||'Dateien'}
  function fdAnzahlArt(k,n){n=Number(n)||0;return n+' '+(n===1?(k==='audio'?'Audio-Aufnahme':fdArtName(k)):fdArtPlural(k))}
  /* Liefert {image:[{p,i}],audio:[…],video:[…],pdf:[…],document:[…],alle:[…]}; i = Index in dokuPhotosV166(e)
     (dieselbe Zählung wie die bestehenden Foto-Helfer), p = das Anlagenobjekt unverändert. */
  function fdAnlagenNachArt(e){
    const out={image:[],audio:[],video:[],pdf:[],document:[],alle:[]};
    dokuPhotosV166(e).forEach((p,i)=>{const k=dokuAttachmentKindV167(p);const eintrag={p,i,kind:out[k]?k:'document'};(out[eintrag.kind]).push(eintrag);out.alle.push(eintrag)});
    return out;
  }
  function fdAnlagenZaehler(e){const c={};dokuPhotosV166(e).forEach(p=>{const k=dokuAttachmentKindV167(p);c[k]=(c[k]||0)+1});return c}
  function fdAnlagenZaehlerText(e){const c=fdAnlagenZaehler(e);return FD_ARTEN.filter(k=>c[k]).map(k=>fdAnzahlArt(k,c[k])).join(', ')}
  /* Quelle der Bytes wie heute: Vorschau/dataUrl lokal, sonst Server-URL. */
  function fdAnlageSrc(caseId,e,p,original){return dokuPhotoSrcV166(caseId,e,p,!!original)}
  function fdAnlageDownloadUrl(caseId,e,p){return dokuDownloadUrlV167(p&&p.dataUrl?p.dataUrl:dokuPhotoApiUrlV166(caseId,e&&e.id,p&&p.id,'?download=1'))}
  function fdAnlageMeta(p){
    const teile=[];
    const t=String(p&&p.photoTakenAt||'');const m=/^(\d{2})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(t);
    if(m)teile.push(m[3]+'.'+m[2]+'.20'+m[1]+' '+m[4]+':'+m[5]);
    else if(p&&p.uploadedAt){const d=new Date(p.uploadedAt);if(!isNaN(d))teile.push(fdDatumDE(fdIsoAusDate(d))+' '+fdPad2(d.getHours())+':'+fdPad2(d.getMinutes()))}
    if(p&&(p.size||p.originalSize))teile.push(dokuHumanBytesV166(p.size||p.originalSize));
    return teile.join(' · ');
  }

  /* ---------- Filter: Schnellauswahl, Tag, Quelle, aktive Chips, Zähler ---------- */
  const FD_QUICK=['alle','manuell','auto','planung','kontakt','anlagen','bericht'];
  function fdQuickNamen(){const l=fdLabels();return {alle:'Alle',manuell:'Von Hand',auto:'Automatisch',planung:l.planung,kontakt:l.persChip,anlagen:'Mit '+l.anlagen,bericht:'Für Berichte'}}
  function fdQuickPasst(e,quick){
    switch(quick){
      case 'manuell':return !fdIstAuto(e);
      case 'auto':return fdIstAuto(e);
      case 'planung':return fdIstPlanung(e);
      case 'kontakt':return fdIstPers(e);
      case 'anlagen':return fdHatAnlagen(e);
      case 'bericht':return fdHatBericht(e);
      default:return true;
    }
  }
  /* Zähler je Schnellauswahl-Chip: alle übrigen Filter (Jahr, Bereich, Themenfeld, Kontaktart, Quelle, Suche)
     gelten, Tag und Schnellauswahl nicht. */
  function fdChipZaehler(caseId){
    const basis=dokuFilteredEntriesV166(caseId,{ohneTag:true,ohneQuick:true}).list;
    const z={alle:basis.length,manuell:0,auto:0,planung:0,kontakt:0,anlagen:0,bericht:0};
    basis.forEach(e=>{FD_QUICK.forEach(k=>{if(k!=='alle'&&fdQuickPasst(e,k))z[k]++})});
    return z;
  }
  /* Vorhandene Quellen der Einträge (für das Feld „Quelle"), sortiert nach Beschriftung. */
  function fdQuellenVorhanden(all){
    const keys=[...new Set((all||[]).map(fdQuelleKey))];
    keys.sort((a,b)=>fdQuelleLabelVonKey(a).localeCompare(fdQuelleLabelVonKey(b),'de'));
    return keys.map(k=>({key:k,label:fdQuelleLabelVonKey(k)}));
  }
  function fdAktiveFilter(f){
    f=f||dokuFilterStateV162;const out=[],l=fdLabels();
    if(f.day)out.push({k:'day',t:fdDatumDE(f.day)});
    if(f.quick&&f.quick!=='alle')out.push({k:'quick',t:fdQuickNamen()[f.quick]||f.quick});
    if(f.year&&f.year!=='all')out.push({k:'year',t:String(f.year)});
    if(f.actorGroup&&f.actorGroup!=='all')out.push({k:'actorGroup',t:String(f.actorGroup)});
    if(f.type&&f.type!=='all')out.push({k:'type',t:String(f.type)});
    if(f.contactType&&f.contactType!=='all')out.push({k:'contactType',t:String(f.contactType)});
    if(f.source&&f.source!=='all')out.push({k:'source',t:l.quelle+': '+fdQuelleLabelVonKey(f.source)});
    if(f.planning&&f.planning!=='all')out.push({k:'planning',t:f.planning==='only'?'Nur Planung':'Ohne Planung'});
    if(f.query)out.push({k:'query',t:'„'+f.query+'"'});
    return out;
  }
  function fdFilterAktiv(f){return fdAktiveFilter(f).length>0}
  function fdNeuzeichnen(){
    if(typeof window.__fdRender==='function'){try{window.__fdRender();return}catch(_e){console.error(_e)}}
    window.renderDokuList(dokuFilterStateV162.caseId);
  }
  /* Setter am window (Chips, Kalender, Sortierung, Quelle, aktive Chips). Jeder Setter zeichnet neu. */
  window.fdSetTag=function(iso){
    const f=dokuFilterStateV162;
    f.day=(iso&&fdIstIso(iso)&&f.day!==iso)?iso:null;
    if(f.day)fdState.month=f.day.slice(0,7);
    if(iso&&fdIstIso(iso))fdState.weekRef=iso;
    fdNeuzeichnen();
  };
  window.fdHeuteWaehlen=function(){const f=dokuFilterStateV162;f.day=fdHeute();fdState.month=f.day.slice(0,7);fdState.weekRef=f.day;fdNeuzeichnen()};
  window.fdMonatWechseln=function(delta){fdState.month=fdMonatSchieben(fdAktMonat(),delta);fdNeuzeichnen()};
  window.fdSetQuick=function(k){dokuFilterStateV162.quick=FD_QUICK.includes(k)?k:'alle';fdNeuzeichnen()};
  window.fdSetSource=function(v){dokuFilterStateV162.source=v?String(v):'all';fdNeuzeichnen()};
  window.fdSetSort=function(dir){dokuFilterStateV162.sortDir=dir==='oldest'?'oldest':'newest';fdNeuzeichnen()};
  window.fdLoeseFilter=function(k){
    const f=dokuFilterStateV162;
    if(k==='day')f.day=null;else if(k==='quick')f.quick='alle';else if(k==='query'){f.query='';const inp=document.getElementById('dokuFilterSearch');if(inp)inp.value=''}
    else if(k in f)f[k]='all';
    fdNeuzeichnen();
  };

  /* ---------- Einträge ansprechen ---------- */
  /* Eintrag (Kopie mit __idx) zum echten Array-Index, aus dokuFilteredEntriesV166(...).all. */
  function fdEintragZuIdx(caseId,idx){if(idx==null||idx<0)return null;return dokuFilteredEntriesV166(caseId,{ohneTag:true,ohneQuick:true,ohneFilter:true}).all.find(e=>e.__idx===idx)||null}
  /* Auswahl stabil halten: fällt der gewählte Eintrag aus der Liste, wird der erste sichtbare gewählt. */
  function fdAuswahlSichern(list){
    if(!Array.isArray(list)||!list.length){fdState.sel=null;return null}
    if(fdState.sel!=null&&list.some(e=>e.__idx===fdState.sel))return fdState.sel;
    fdState.sel=list[0].__idx;return fdState.sel;
  }
  function fdFormularOffen(){return !!fdState.form||!!document.querySelector('#modalBody .doku-entry-form-shell-v170')}
  function fdModulansichtOffen(){const m=document.getElementById('modal');return !!(m&&!m.classList.contains('hidden')&&document.querySelector('#modalBody .fd-shell'))}
  function fdIstAktiverFall(caseId){const t=dokuTargetV161(caseId);return !!(t&&t.isActive)}

  /* ---------- Excel-Stand-Pille und Exportmenü (3.1) ---------- */
  /* Nur der aktive Fall hat einen Excel-Hash; für andere Fälle bleibt die Pille neutral. dokuMarkSynced wird hier NIE gerufen. */
  function fdExcelStand(caseId){
    const l=fdLabels(),aktiv=fdIstAktiverFall(caseId);
    let offen=false;
    if(aktiv){try{offen=typeof window.dokuPendingExcelChanges==='function'&&!!window.dokuPendingExcelChanges()}catch(_e){offen=true}}
    return {aktiv,offen,label:offen?l.excelOffen:l.excelOk,kurz:offen?'Excel offen':'Excel ok',hinweis:aktiv?'Stand der Excel-Übertragung (Blatt „02 - Betreuungsverlauf")':'Der Excel-Stand wird nur für den geladenen Fall geführt.'};
  }
  window.fdExcelStandHTML=function(caseId){
    const s=fdExcelStand(caseId);
    return '<span class="sync'+(s.offen?' offen':'')+'" id="fdExcelStand" title="'+escAttr(s.hinweis)+'"><i></i><span class="lang">'+esc(s.label)+'</span><span class="kurz">'+esc(s.kurz)+'</span></span>';
  };
  window.fdExcelStandAktualisieren=function(caseId){
    const el=document.getElementById('fdExcelStand');if(!el)return;
    const s=fdExcelStand(caseId!=null?caseId:dokuFilterStateV162.caseId);
    el.className='sync'+(s.offen?' offen':'');el.title=s.hinweis;el.innerHTML='<i></i><span class="lang">'+esc(s.label)+'</span><span class="kurz">'+esc(s.kurz)+'</span>';
  };
  window.fdExcelUebertragen=function(caseId){
    const id=caseId!=null?caseId:dokuFilterStateV162.caseId;
    if(id&&!fdIstAktiverFall(id)){toast('Die Excel-Übertragung gilt für den geladenen Fall – bitte diesen Fall zuerst laden.');return}
    if(typeof window.phase4DownloadUpdatedWorkbook==='function'){
      const r=window.phase4DownloadUpdatedWorkbook();
      if(r&&typeof r.then==='function')r.then(()=>{try{window.fdExcelStandAktualisieren(id)}catch(_e){}}).catch(()=>{});
      return r;
    }
    toast('Die Excel-Übertragung erfolgt über das Sicherungsmenü in der Seitenleiste.');
  };
  /* Menüeinträge: 'uebersicht' → Übersicht der Auswahl als PDF, 'details' → Auswahl mit Inhalten als PDF, 'excel' → Jetzt in Excel übertragen. */
  window.fdExportMenuAktion=function(aktion,caseId){
    fdState.menu=false;
    const id=caseId!=null?caseId:(dokuFilterStateV162.caseId||'');
    try{fdRenderMenu(false)}catch(_e){}
    if(aktion==='uebersicht')return window.dokuExportVisibleOverviewPdfV166(id);
    if(aktion==='details')return window.dokuExportVisibleDetailsPdfV166(id);
    if(aktion==='excel')return window.fdExcelUebertragen(id);
    toast('Unbekannte Exportaktion.');
  };
  window.fdMenuToggle=function(force){
    fdState.menu=typeof force==='boolean'?force:!fdState.menu;
    if(typeof window.__fdRenderMenu==='function'){try{window.__fdRenderMenu(fdState.menu)}catch(_e){console.error(_e)}}
    return fdState.menu;
  };
  function fdExportMenuHTML(caseId){
    const a=dokuJsArgV166(caseId||'');
    return '<div class="menu-list" role="menu">'
      +'<button type="button" role="menuitem" onclick="fdExportMenuAktion(\'uebersicht\','+a+')">'+FD_I.pdf+'Übersicht der Auswahl als PDF</button>'
      +'<button type="button" role="menuitem" onclick="fdExportMenuAktion(\'details\','+a+')">'+FD_I.pdf+'Auswahl mit Inhalten als PDF</button>'
      +'<hr>'
      +'<button type="button" role="menuitem" onclick="fdExportMenuAktion(\'excel\','+a+')">'+FD_I.table+'Jetzt in Excel übertragen</button>'
      +'</div>';
  }
  /* Klick außerhalb schließt das Exportmenü (nur wenn es offen ist). */
  document.addEventListener('click',function(ev){
    if(!fdState.menu)return;
    if(ev.target&&ev.target.closest&&ev.target.closest('.fd-head .menu'))return;
    window.fdMenuToggle(false);
  },true);

  /* ---------- Escape und Tastatur (3.6) ---------- */
  /* Fassade für modal-escape-close-v160: immer nur die oberste Ebene. Schutzabfrage offen → „Weiter bearbeiten";
     Formular offen → Abbrechen (P3 hängt sich über window.__fdFormAbbrechen ein, dort mit Schutzabfrage bei dirty);
     Bildansicht/Menü offen → schließen; sonst Dialog schließen. */
  window.__dokuEscape=function(){
    const S=fdState;
    if(S.form&&S.form.frage){S.form.frage=false;S.form.pending=null;fdFormFrageAktualisieren();return true}
    if(S.form&&typeof window.__fdFormAbbrechen==='function'){window.__fdFormAbbrechen();return true}
    if(S.lb!=null){S.lb=null;fdNeuzeichnen();return true}
    if(S.menu){window.fdMenuToggle(false);return true}
    if(S.sheet){window.fdMobilSheet(false);return true}
    if(S.mobilScreen==='lesen'&&fdMobilAktiv()&&fdShell()){window.fdMobilZurueck();return true}
    closeModal();return true;
  };
  /* ⌘/Strg + Enter im Formular speichert (beide Behälter: Modulansicht und eigener Dialog). */
  document.addEventListener('keydown',function(ev){
    if(!(ev.metaKey||ev.ctrlKey)||ev.key!=='Enter')return;
    const modal=document.getElementById('modal');if(!modal||modal.classList.contains('hidden'))return;
    const body=document.getElementById('modalBody');
    if(!body||!body.querySelector('.doku-entry-form-shell-v170')||!document.getElementById('dokuNote'))return;
    if(fdState.form&&fdState.form.frage)return;
    ev.preventDefault();
    if(fdState.form){window.fdFormSpeichern();return}
    try{window.saveDokuEntry()}catch(e){console.error(e)}
  });

  /* ===================================================================================
     Falldokumentation – Desktop-Oberfläche (P2, 09/2026, Entwurf 1 „Arbeitsfläche“).
     Kopf (Titel · Fallwechsler · Suche · Excel-Stand · Exportieren · + Neuer Eintrag · ×),
     Dreispalt .fd-app = Schiene (Kalender, Chips, Felder) | Liste (Monatsgruppen, Zeilen) |
     Lesebereich (Aktenseite mit Anlagen nach Art, Rohnotiz, Excel-Zeile, Fußzeile).
     Wurzel ist weiterhin .doku-mobile-list-shell-v170 (Mobil-Registry, Prüfstand-Pins); die
     Klasse fd-shell kommt nach dem Rendern per classList dazu, damit der literale Pin
     class="doku-mobile-list-shell-v170" im Quelltext erhalten bleibt.
     renderDokuList(caseId) zeichnet Schiene, Liste und Lesebereich neu und lässt den Kopf
     stehen (das Suchfeld behält Fokus und Cursor). Ein offenes Formular (P3, fdState.form bzw.
     .fd-form im Lesebereich) wird nie zerstört – dann werden nur Schiene und Liste erneuert.
     Hooks für P3: window.__fdFormVerlassen(aktion) → true, wenn eine Schutzabfrage die Aktion
     abgefangen hat ({act:'waehle',idx}|{act:'neu'}|{act:'del',idx}|{act:'schliessen'});
     window.__fdFormAbbrechen() (Escape, aus P1). Mobil-Ebenen folgen in P4 über fdState.mobilScreen.
     =================================================================================== */
  /* ---------- Symbole (Linienstil des Entwurfs) ---------- */
  function fdSvg(p,extra){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'+(extra||'')+'>'+p+'</svg>'}
  const FD_I={
    left:fdSvg('<path d="m15 6-6 6 6 6"></path>'),right:fdSvg('<path d="m9 6 6 6-6 6"></path>'),down:fdSvg('<path d="m6 9 6 6 6-6"></path>'),
    search:fdSvg('<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>'),plus:fdSvg('<path d="M12 5v14M5 12h14"></path>'),x:fdSvg('<path d="M6 6l12 12M18 6 6 18"></path>'),
    clip:fdSvg('<path d="m21 11.5-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"></path>'),
    cal:fdSvg('<rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M3 10h18M8 3v4M16 3v4"></path>'),
    edit:fdSvg('<path d="M4 20h4l10-10-4-4L4 16z"></path><path d="m12.5 7.5 4 4"></path>'),
    pdf:fdSvg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><path d="M14 3v6h6"></path>'),
    zip:fdSvg('<path d="M4 7h16v13H4z"></path><path d="M4 7l2-3h12l2 3M12 7v4M10 11h4"></path>'),trash:fdSvg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"></path>'),
    book:fdSvg('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>'),
    mail:fdSvg('<rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="m3 7 9 6 9-6"></path>'),
    task:fdSvg('<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="m8 12 3 3 5-6"></path>'),deadline:fdSvg('<circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l3 2M9 2h6"></path>'),
    inbox:fdSvg('<path d="M3 13h5l2 3h4l2-3h5"></path><path d="M5 5h14l2 8v6H3v-6z"></path>'),transfer:fdSvg('<path d="M3 10h18M5 10V20M19 10v10M12 10v10M2 20h20M12 3 2 10h20z"></path>'),
    approval:fdSvg('<path d="M12 3v18M5 7l7-4 7 4M3 15l2-8 2 8a3 3 0 0 1-4 0zM17 15l2-8 2 8a3 3 0 0 1-4 0z"></path>'),
    image:fdSvg('<rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="9" cy="10" r="2"></circle><path d="m21 17-5-5-7 7"></path>'),
    mic:fdSvg('<rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"></path>'),
    video:fdSvg('<rect x="3" y="6" width="13" height="12" rx="2"></rect><path d="m16 10 5-3v10l-5-3z"></path>'),
    file:fdSvg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><path d="M14 3v6h6M8 13h8M8 17h6"></path>'),
    play:fdSvg('<path d="M7 5v14l11-7z" fill="currentColor" stroke="none"></path>'),pause:fdSvg('<path d="M8 5v14M16 5v14" stroke-width="3"></path>'),
    table:fdSvg('<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M3 10h18M3 15h18M9 4v16M15 4v16"></path>'),
    check:fdSvg('<path d="m5 12 4 4L19 6"></path>'),spark:fdSvg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"></path>'),
    heart:fdSvg('<path d="M12 21s-7-4.6-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.4-9 9-9 9z"></path>'),
    folder:fdSvg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>'),
    person:fdSvg('<circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path>')
  };
  const FD_QUELLE_ICON={mail:FD_I.mail,inbox:FD_I.inbox,calendar:FD_I.cal,task:FD_I.task,deadline:FD_I.deadline,transfer:FD_I.transfer,cash:FD_I.transfer,approval:FD_I.approval,
    'case-overview':FD_I.folder,'case-intake':FD_I.folder,kontaktmonitor:FD_I.person,healthinfo:FD_I.heart,contactprofile:FD_I.person,goalplanning:FD_I.check,versand:FD_I.mail};
  const FD_ART_ICON={image:FD_I.image,audio:FD_I.mic,video:FD_I.video,pdf:FD_I.pdf,document:FD_I.file};

  /* ---------- Zugriff auf Wurzel und Fall ---------- */
  function fdShell(){return document.querySelector('#modalBody .fd-shell')}
  function fdAktivFallId(){try{return (typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null)||''}catch(_e){return ''}}
  /* Aktiver Fall kann als null, '' oder seine Kennung ankommen – für den Anzeigezustand ist das derselbe Fall. */
  function fdNormCase(caseId){const a=fdAktivFallId();return (!caseId||caseId===a)?a:String(caseId)}
  function fdFallId(){return dokuFilterStateV162.caseId||''}
  function fdErsteZeile(s){return String(s||'').split(/\r?\n/).map(x=>x.trim()).find(Boolean)||''}
  function fdZeit(s){if(!isFinite(s)||s<0)return '0:00';s=Math.round(s);return Math.floor(s/60)+':'+fdPad2(s%60)}

  /* ---------- Kopf und Rahmen ---------- */
  function fdShellHTML(caseId){
    const l=fdLabels();
    return '<div class="doku-mobile-list-shell-v170" data-fd-shell="1">'
      +'<div class="fd-m-top"></div>'
      +'<div class="fd-head doku-toolbar-v161">'
        +'<h3>'+esc(l.modul)+'</h3>'
        +'<select id="dokuListCaseSelect" class="fd-case mobile-case-picker-v171" aria-label="Fall" title="Fall wechseln" onchange="renderDokuList(this.value)">'+dokuCaseOptionsHTML(caseId)+'</select>'
        +'<div class="fd-search">'+FD_I.search+'<input id="dokuFilterSearch" type="search" placeholder="Inhalt, Gegenüber, Vorgang, Dateiname …" aria-label="Suche" autocomplete="off" oninput="dokuFilterControlV162()"></div>'
        +'<span class="fd-spacer"></span>'
        +window.fdExcelStandHTML(caseId)
        +'<div class="menu"><button type="button" class="fd-btn quiet" aria-haspopup="menu" aria-expanded="false" onclick="fdMenuToggle()">Exportieren '+FD_I.down+'</button></div>'
        +'<button type="button" class="fd-btn primary" title="'+escAttr(l.neu)+'" onclick="fdNeu()">'+FD_I.plus+'<span>'+esc(l.neu)+'</span></button>'
        +'<button type="button" class="fd-ib" aria-label="Schließen" title="Schließen (Esc)" onclick="fdSchliessen()">'+FD_I.x+'</button>'
      +'</div>'
      +'<div class="fd-strip"></div>'
      +'<div class="fd-app"><aside class="fd-rail" aria-label="Kalender und Filter"></aside><div class="fd-list" aria-label="Einträge"></div><div class="fd-read" aria-label="Eintrag" tabindex="-1"></div></div>'
      +'<button type="button" class="fd-fab" onclick="fdNeu()" aria-label="'+escAttr(l.neu)+'" title="'+escAttr(l.neu)+'">'+FD_I.plus+'</button>'
      +'<div class="fd-m-bar"></div>'
      +'<div class="fd-sheet-slot"></div>'
      +'</div>';
  }

  /* ---------- Schiene: Kalender, Schnellauswahl, Eingrenzen ---------- */
  /* Der Kalender rechnet auf allen Filtern außer dem Tag (der Tag ist selbst ein Filterchip). */
  function fdKalenderHTML(caseId,f,kompakt){
    const ym=fdAktMonat(),m=/^(\d{4})-(\d{2})$/.exec(ym)||[null,String(new Date().getFullYear()),fdPad2(new Date().getMonth()+1)];
    const y=Number(m[1]),mo=Number(m[2]),heute=fdHeute();
    const first=new Date(y,mo-1,1),start=(first.getDay()+6)%7,days=new Date(y,mo,0).getDate();
    const basis=dokuFilteredEntriesV166(caseId,{ohneTag:true}).list,perDay={};
    basis.forEach(e=>{const iso=fdIso(e);if(!iso)return;const p=perDay[iso]=perDay[iso]||{n:0,pers:false,plan:0};p.n++;if(fdIstPers(e))p.pers=true;if(fdIstPlanung(e))p.plan++});
    let cells='';
    for(let i=0;i<start;i++)cells+='<span class="fd-cal-cell leer" aria-hidden="true"></span>';
    for(let t=1;t<=days;t++){
      const s=y+'-'+fdPad2(mo)+'-'+fdPad2(t),info=perDay[s],zukunft=s>heute,aktiv=f.day===s;
      const cls=['fd-cal-cell',info?'hat':'',s===heute?'heute':'',aktiv?'aktiv':'',info&&info.pers?'pers':'',info&&zukunft?'zukunft':''].filter(Boolean).join(' ');
      const dots=info?'<span class="fd-cal-dots">'+'<i></i>'.repeat(Math.min(info.n,3))+'</span>':'';
      cells+='<button type="button" class="'+cls+'" data-day="'+s+'" onclick="fdSetTag(\''+s+'\')" aria-pressed="'+(aktiv?'true':'false')+'" aria-label="'+fdDatumDE(s)+(info?', '+info.n+' '+fdEintragWort(info.n)+(zukunft?' geplant':''):'')+'">'+t+dots+'</button>';
    }
    const count=basis.filter(e=>fdGruppenKey(e)===ym).length;
    return '<div class="fd-cal"><div class="fd-cal-head"><button type="button" class="fd-ib" onclick="fdMonatWechseln(-1)" aria-label="Vormonat">'+FD_I.left+'</button><strong>'+esc(fdMonatLabel(ym))+'</strong><button type="button" class="fd-ib" onclick="fdMonatWechseln(1)" aria-label="Folgemonat">'+FD_I.right+'</button></div>'
      +'<div class="fd-cal-wd"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span></div><div class="fd-cal-grid">'+cells+'</div>'
      +'<div class="fd-cal-foot"><span>'+count+' '+fdEintragWort(count)+' im Monat</span><button type="button" class="fd-link" onclick="fdHeuteWaehlen()">Heute</button></div>'
      +(kompakt?'':'<div class="fd-legend"><span><i class="dot"></i> Einträge am Tag (bis drei Punkte)</span><span><i class="hohl"></i> geplant, in der Zukunft</span><span><i class="ring"></i> '+esc(fdLabels().pers)+' (§ 1863 BGB)</span></div>')+'</div>';
  }
  /* Die Feld-IDs entsprechen denen der bisherigen Filterleiste, weil dokuFilterControlV162 sie namentlich liest. */
  function fdFilterFelderHTML(caseId,all,f){
    const l=fdLabels(),qn=fdQuickNamen(),z=fdChipZaehler(caseId);
    const chips=FD_QUICK.map(k=>'<button type="button" class="fd-chip'+(f.quick===k?' on':'')+'" onclick="fdSetQuick(\''+k+'\')" aria-pressed="'+(f.quick===k?'true':'false')+'">'+esc(qn[k])+(k==='alle'?'':' <span class="n">'+z[k]+'</span>')+'</button>').join('');
    const years=dokuFilterOptsV162(all,'year').sort((a,b)=>dokuYearSortKeyV162(b)-dokuYearSortKeyV162(a));
    const quellen=fdQuellenVorhanden(all);
    const quelleOpts='<option value="all"'+(f.source==='all'?' selected':'')+'>Alle Quellen</option>'+quellen.map(q=>'<option value="'+escAttr(q.key)+'"'+(f.source===q.key?' selected':'')+'>'+esc(q.label)+'</option>').join('');
    return '<div class="fd-rail-h">Anzeigen</div><div class="fd-chips">'+chips+'</div>'
      +'<div class="fd-rail-h" style="margin-top:14px">Eingrenzen</div>'
      +'<div class="fd-fld"><label for="dokuFilterYear">Jahr</label><select id="dokuFilterYear" onchange="dokuFilterControlV162()">'+dokuOptionsHTMLV162(years,f.year,'Alle Jahre')+'</select></div>'
      +'<div class="fd-fld"><label for="dokuFilterActorGroup">'+esc(l.actorGroup)+'</label><select id="dokuFilterActorGroup" onchange="dokuFilterControlV162()">'+dokuOptionsHTMLV162(dokuFilterOptsV162(all,'actorGroup'),f.actorGroup,'Alle Bereiche')+'</select></div>'
      +'<div class="fd-fld"><label for="dokuFilterType">'+esc(l.type)+'</label><select id="dokuFilterType" onchange="dokuFilterControlV162()">'+dokuOptionsHTMLV162(dokuFilterOptsV162(all,'type'),f.type,'Alle Themenfelder')+'</select></div>'
      +'<div class="fd-fld"><label for="dokuFilterContactType">'+esc(l.contactType)+'</label><select id="dokuFilterContactType" onchange="dokuFilterControlV162()">'+dokuOptionsHTMLV162(dokuFilterOptsV162(all,'contactType'),f.contactType,'Alle Kontaktarten')+'</select></div>'
      +'<div class="fd-fld"><label for="dokuFilterSource">'+esc(l.quelle)+'</label><select id="dokuFilterSource" onchange="dokuFilterControlV162()">'+quelleOpts+'</select></div>';
  }
  function fdRailHTML(caseId,all,f){return fdKalenderHTML(caseId,f)+fdFilterFelderHTML(caseId,all,f)}

  /* ---------- Liste: Kopf, aktive Chips, Monatsgruppen, Zeilen ---------- */
  function fdBearbInfo(){
    const F=fdState.form;if(!F)return null;
    const w=F.werte||{};const d=(fdIstIso(w.date)?w.date:null)||(fdIstIso(F.day)?F.day:null)||fdHeute();
    return {mode:F.mode,idx:F.idx,date:d};
  }
  function fdTagsHTML(e,inBearb){
    const t=[],kc=fdAnlagenZaehler(e),l=fdLabels();
    if(inBearb)t.push('<span class="fd-tag edit">'+FD_I.edit+'in Bearbeitung</span>');
    if(fdIstAuto(e)){const k=fdQuelleKey(e);t.push('<span class="fd-tag quelle" title="'+escAttr(l.quelle)+'">'+(FD_QUELLE_ICON[k]||FD_I.spark)+esc(fdQuelleLabel(e))+'</span>')}
    if(fdIstPlanung(e))t.push('<span class="fd-tag plan">'+esc(l.planung)+'</span>');
    if(fdIstPers(e))t.push('<span class="fd-tag pers">'+esc(l.pers)+'</span>');
    if(fdHatBericht(e))t.push('<span class="fd-tag ber">'+esc(l.bericht)+'</span>');
    FD_ARTEN.forEach(k=>{if(kc[k])t.push('<span class="fd-tag" title="'+escAttr(fdAnzahlArt(k,kc[k]))+'">'+FD_ART_ICON[k]+kc[k]+'</span>')});
    return t.length?'<span class="fd-row-tags">'+t.join('')+'</span>':'';
  }
  function fdRowHTML(e,sel,bearb){
    const iso=fdIso(e),datum=iso?fdDatumKurz(iso):(fdJahrVon(e)||'—'),wt=iso?fdWochentagKurz(iso):'';
    const inBearb=!!(bearb&&bearb.mode==='edit'&&bearb.idx===e.__idx);
    const zeile3=fdErsteZeile(e.freeDetail);
    return '<button type="button" class="doku-entry-card-v163 fd-row'+(sel?' is-sel':'')+(fdIstPlanung(e)?' plan':'')+'" data-idx="'+e.__idx+'" onclick="fdWaehle('+e.__idx+')" aria-current="'+(sel?'true':'false')+'">'
      +'<span class="fd-row-date"><b>'+esc(datum)+'</b><small>'+esc(wt)+'</small></span>'
      +'<span class="fd-row-body"><span class="fd-row-l1"><span class="doku-entry-actor-v162 fd-row-actor">'+esc(e.actor||e.actorGroup||'(ohne Gegenüber)')+'</span>'+(e.contactType?'<span class="fd-row-contact">'+esc(e.contactType)+'</span>':'')+'</span>'
      +'<span class="fd-row-l2">'+esc(e.detail||e.type||'(ohne Vorgang)')+'</span>'
      +(zeile3?'<span class="fd-row-l3">'+esc(zeile3)+'</span>':'')
      +fdTagsHTML(e,inBearb)+'</span></button>';
  }
  function fdListeRowsHTML(list,f,bearb){
    const l=fdLabels();
    const ghost=bearb&&bearb.mode==='neu'?'<div class="fd-row ghost is-sel" aria-current="true"><span class="fd-row-date"><b>'+esc(fdDatumKurz(bearb.date))+'</b><small>'+esc(fdWochentagKurz(bearb.date))+'</small></span><span class="fd-row-body"><span class="fd-row-l1"><span class="fd-row-actor">'+esc(l.neu)+'</span></span><span class="fd-row-l3">noch nicht gespeichert – Formular rechts</span></span></div>':'';
    if(!list.length){
      const aktiv=fdFilterAktiv(f);
      const leer=f.day?'Keine '+l.eintraege+' am '+fdDatumDE(f.day)+'.':(aktiv?'Keine '+l.eintraege+' für diese Auswahl.':'Noch keine '+l.eintraege+' für diesen Fall.');
      const knopf=f.day?'<button type="button" class="fd-btn" onclick="fdNeu()">'+FD_I.plus+' '+esc(l.eintrag)+' für diesen Tag anlegen</button>'
        :(aktiv?'<button type="button" class="fd-btn quiet" onclick="dokuResetFiltersV162()">Filter zurücksetzen</button>':'<button type="button" class="fd-btn" onclick="fdNeu()">'+FD_I.plus+' '+esc(l.neu)+'</button>');
      return ghost+'<div class="fd-leer-liste"><span>'+esc(leer)+'</span>'+knopf+'</div>';
    }
    const counts={};list.forEach(e=>{const k=fdGruppenKey(e);counts[k]=(counts[k]||0)+1});
    let out=ghost,last=null;
    list.forEach(e=>{
      const k=fdGruppenKey(e);
      if(k!==last){last=k;out+='<div class="fd-grp"><span>'+esc(fdGruppenLabel(k))+'</span><span>'+counts[k]+'</span></div>'}
      out+=fdRowHTML(e,e.__idx===fdState.sel&&!(bearb&&bearb.mode==='neu'),bearb);
    });
    return out;
  }
  function fdChipsHTML(f){
    const a=fdAktiveFilter(f);if(!a.length)return '';
    return '<div class="fd-aktiv-chips">'+a.map(x=>'<span class="fd-achip">'+esc(x.t)+'<button type="button" onclick="fdLoeseFilter(\''+x.k+'\')" aria-label="Filter entfernen: '+escAttr(x.t)+'">×</button></span>').join('')+'<button type="button" class="fd-link" onclick="dokuResetFiltersV162()" style="font-size:12px;margin-left:4px">alle lösen</button></div>';
  }
  function fdListeHTML(caseId,list,all,f){
    const l=fdLabels(),bearb=fdBearbInfo();
    return '<div class="fd-list-top"><strong>'+list.length+'</strong>&nbsp;von '+all.length+' '+esc(l.eintraege)+'<span class="fd-spacer"></span><select id="dokuFilterSort" aria-label="Sortierung" onchange="dokuFilterControlV162()"><option value="newest"'+(f.sortDir!=='oldest'?' selected':'')+'>Neueste zuerst</option><option value="oldest"'+(f.sortDir==='oldest'?' selected':'')+'>Älteste zuerst</option></select><button type="button" class="fd-ib fd-m-export" onclick="fdMobilExport()" aria-label="Exportieren" title="Exportieren">'+FD_I.down+'</button></div>'
      +fdChipsHTML(f)
      +'<div id="dokuListBody" class="doku-mobile-scroll-v170"><div class="doku-list-v161 fd-rows">'+fdListeRowsHTML(list,f,bearb)+'</div></div>';
  }

  /* ---------- Lesebereich ---------- */
  /* Bildreihe eines Eintrags für die Bildansicht (‹ › blättert, Esc schließt): nur Bilder mit verfügbarem Original. */
  window.fdBildZoom=function(caseId,idx,k){
    const target=dokuTargetV161(caseId),e=target?(target.caseData.documentationEntries||[])[Number(idx)]:null;
    if(!e)return;
    const bilder=fdAnlagenNachArt(e).image.map(o=>({src:fdAnlageSrc(caseId,e,o.p,true),name:o.p.filename||'Bild'}));
    const start=bilder[Number(k)];
    if(!start||!start.src){toast('Original ist noch nicht verfügbar.');return}
    const reihe=bilder.filter(b=>b.src);
    window.dokuOpenPhotoZoomV166(start.src,start.name,reihe,reihe.indexOf(start));
  };
  function fdBildKachelHTML(caseId,e,p,k){
    const src=fdAnlageSrc(caseId,e,p,false),orig=fdAnlageSrc(caseId,e,p,true),name=p.filename||'Bild';
    const idx=(e&&e.__idx!=null&&Number.isFinite(Number(e.__idx)))?Number(e.__idx):-1;
    const klick=(idx>=0&&k!=null&&Number.isFinite(Number(k)))?'fdBildZoom('+dokuJsArgV166(caseId||'')+','+idx+','+Number(k)+')':'dokuOpenPhotoZoomV166('+dokuJsArgV166(orig)+','+dokuJsArgV166(name)+')';
    return '<button type="button" class="fd-tile" onclick="'+klick+'" aria-label="Bild öffnen: '+escAttr(name)+'"'+(orig?'':' disabled')+'><span class="fd-pic">'+(src?'<img alt="'+escAttr(name)+'" src="'+escAttr(src)+'" loading="lazy">':'<span class="fd-pic-leer">'+FD_I.image+'</span>')+'</span><span class="fd-cap"><b title="'+escAttr(name)+'">'+esc(name)+'</b><small>'+esc(fdAnlageMeta(p)||fdArtName('image'))+'</small></span></button>';
  }
  function fdVideoKachelHTML(caseId,e,p){
    const orig=fdAnlageSrc(caseId,e,p,true),name=p.filename||'Video';
    return '<button type="button" class="fd-tile" onclick="dokuOpenMediaPlayerV167('+dokuJsArgV166(orig)+','+dokuJsArgV166(name)+',\'video\')" aria-label="Video abspielen: '+escAttr(name)+'"'+(orig?'':' disabled')+'><span class="fd-pic vid"><span class="fd-play">'+FD_I.play+'</span></span><span class="fd-cap"><b title="'+escAttr(name)+'">'+esc(name)+'</b><small>'+esc([fdArtName('video'),fdAnlageMeta(p)].filter(Boolean).join(' · '))+'</small></span></button>';
  }
  /* Audio-Leiste: echtes <audio> (preload=metadata), Abspielknopf, Fortschrittsleiste mit Sprung per Klick, Laufzeit. */
  function fdAudioHTML(caseId,e,p){
    const src=fdAnlageSrc(caseId,e,p,true),name=p.filename||'Aufnahme',meta=fdAnlageMeta(p);
    return '<div class="fd-audio"><button type="button" class="play" onclick="fdAudioToggle(this)" aria-label="Abspielen"'+(src?'':' disabled')+'>'+FD_I.play+'</button>'
      +'<div class="fd-audio-body"><div class="fd-audio-l1"><b title="'+escAttr(name)+'">'+esc(name)+'</b><span class="t dauer">–:––</span></div>'
      +'<div class="fd-audio-l2"><span class="fd-prog" role="progressbar" aria-label="Abspielposition" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" onclick="fdAudioSpringen(this,event)"><i style="width:0%"></i></span><span class="t pos">0:00</span></div>'
      +'<div class="fd-audio-l3">'+FD_I.mic+'<span>Sprachaufnahme'+(meta?' · '+esc(meta):'')+'</span>'+(src?'<a class="fd-link" href="'+escAttr(fdAnlageDownloadUrl(caseId,e,p))+'" download="'+escAttr(name)+'">Herunterladen</a>':'')+'</div>'
      +'<audio preload="metadata" hidden'+(src?' src="'+escAttr(src)+'"':'')+'></audio></div></div>';
  }
  function fdDokChipHTML(caseId,e,p,kind){
    const href=fdAnlageSrc(caseId,e,p,true),name=p.filename||(kind==='pdf'?'PDF':'Dokument'),meta=fdAnlageMeta(p);
    const groesse=(p.size||p.originalSize)?'<small>'+esc(dokuHumanBytesV166(p.size||p.originalSize))+'</small>':'';
    const inner=FD_ART_ICON[kind]+'<span class="n" title="'+escAttr(name)+'">'+esc(name)+'</span>'+groesse;
    if(kind==='pdf'&&href)return '<span class="fd-att-wrap"><button type="button" class="fd-att" onclick="dokuOpenPdfQuickViewV167('+dokuJsArgV166(href)+','+dokuJsArgV166(name)+')" title="'+escAttr('Quick-Ansicht'+(meta?' · '+meta:''))+'">'+inner+'</button><a class="fd-att-dl" href="'+escAttr(dokuDownloadUrlV167(href))+'" download="'+escAttr(name)+'" title="Original herunterladen" aria-label="Herunterladen: '+escAttr(name)+'">↓</a></span>';
    if(href)return '<a class="fd-att" href="'+escAttr(dokuDownloadUrlV167(href))+'" download="'+escAttr(name)+'" title="'+escAttr('Herunterladen'+(meta?' · '+meta:''))+'">'+inner+'</a>';
    return '<span class="fd-att" title="Keine Datei verfügbar">'+inner+'</span>';
  }
  /* Anlagen nach Art: Bilder als Kacheln, Audio als Leiste, Video als Kachel, PDF/Dokumente als Chips. Klappe Standard offen. */
  function fdAnlagenHTML(caseId,e){
    const l=fdLabels(),arten=fdAnlagenNachArt(e),alle=arten.alle;
    if(!alle.length)return '';
    const offen=fdState.anlOffen!==false,a=dokuJsArgV166(caseId||'');
    let h='<div class="fd-anlagen"><div class="fd-lbl"><button type="button" class="tog" onclick="fdAnlToggle()" aria-expanded="'+(offen?'true':'false')+'"><span aria-hidden="true">'+(offen?'▾':'▸')+'</span>'+esc(l.anlagen)+' · '+alle.length+(offen?'':' · '+esc(fdAnlagenZaehlerText(e)))+'</button>'+(offen?'<button type="button" class="fd-link" onclick="dokuDownloadEntryPhotosZipV166('+a+','+e.__idx+')">Alle als ZIP</button>':'')+'</div>';
    if(!offen)return h+'</div>';
    let body='';
    if(arten.image.length)body+='<div class="fd-media">'+arten.image.map((o,k)=>fdBildKachelHTML(caseId,e,o.p,k)).join('')+'</div>';
    const auf=alle.filter(o=>o.kind==='audio'||o.kind==='video');
    if(auf.length)body+='<div class="fd-aufnahmen"'+(arten.image.length?' style="margin-top:10px"':'')+'>'+auf.map(o=>o.kind==='video'?'<div class="fd-media">'+fdVideoKachelHTML(caseId,e,o.p)+'</div>':fdAudioHTML(caseId,e,o.p)).join('')+'</div>';
    const dok=alle.filter(o=>o.kind==='pdf'||o.kind==='document');
    if(dok.length)body+='<div class="fd-docs"'+((arten.image.length||auf.length)?' style="margin-top:10px"':'')+'>'+dok.map(o=>fdDokChipHTML(caseId,e,o.p,o.kind)).join('')+'</div>';
    return h+body+'</div>';
  }
  /* Excel-Streifen: Spalten A–H genau wie dokuWriteEntries sie schreibt (fdExcelZeile). */
  function fdExcelHTML(e){
    const z=fdExcelZeile(e),offen=!!fdState.excelOffen;
    return '<div class="fd-excel"><div class="fd-excel-h"><span>'+FD_I.table+' In Excel: Blatt <b>02 - Betreuungsverlauf</b>, eine Zeile</span><button type="button" class="fd-link" onclick="fdExcelToggle()" aria-expanded="'+(offen?'true':'false')+'">'+(offen?'Zeile verbergen':'Zeile zeigen')+'</button></div>'
      +(offen?'<div class="fd-excel-scroll"><table><thead><tr>'+z.kopf.map((k,i)=>'<th><small>Spalte '+z.spalten[i]+'</small>'+esc(k)+'</th>').join('')+'</tr></thead><tbody><tr>'+z.werte.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr></tbody></table></div>':'')+'</div>';
  }
  /* Vorschau im Formular (Nutzerwunsch 06.09.2026): dieselbe Zeile A-H wie oben, aber aus den gerade
     eingetippten Werten - so ist vor dem Speichern sichtbar, was in der Excel-Datei landet. Standard
     zugeklappt wie im Lesebereich; der Aufklappzustand steht in fdState.excelFormOffen. */
  function fdExcelZeileAusWerten(w){
    const v=w||{};
    const z=fdExcelZeile({actorGroup:v.actorGroup,actor:v.actor,type:v.type,detail:v.detail,freeDetail:v.freeDetail,contactType:v.contactType,note:v.note});
    z.werte[0]=fdIstIso(v.date)?fdDatumDE(v.date):String(v.date||'');
    return z;
  }
  function fdExcelFormHTML(w){
    const z=fdExcelZeileAusWerten(w),offen=!!fdState.excelFormOffen;
    return '<div class="fd-excel"><div class="fd-excel-h"><span>'+FD_I.table+' In Excel: Blatt <b>02 - Betreuungsverlauf</b>, eine Zeile</span><button type="button" class="fd-link" onclick="fdExcelFormToggle()" aria-expanded="'+(offen?'true':'false')+'">'+(offen?'Zeile verbergen':'Zeile zeigen')+'</button></div>'
      +(offen?'<div class="fd-excel-scroll"><table><thead><tr>'+z.kopf.map((k,i)=>'<th><small>Spalte '+z.spalten[i]+'</small>'+esc(k)+'</th>').join('')+'</tr></thead><tbody><tr>'+z.werte.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr></tbody></table></div>':'')+'</div>';
  }
  window.fdExcelFormToggle=function(){fdState.excelFormOffen=!fdState.excelFormOffen;fdExcelFormAktualisieren()};
  function fdExcelFormAktualisieren(){
    const root=fdFormRoot(),halter=root&&root.querySelector('[data-fd-excel]'),F=fdState.form;
    if(!halter||!F)return;
    halter.innerHTML=fdExcelFormHTML(fdFormWerteAktuell(F));
  }
  function fdLesenHTML(caseId,e,ctx){
    const l=fdLabels(),f=ctx.f||dokuFilterStateV162;
    if(!e){
      return '<div class="fd-leer-lese">'+FD_I.book+'<div>'+esc(f.day?'Keine '+l.eintraege+' am '+fdDatumDE(f.day)+'.':l.eintrag+' links auswählen – oder einen Tag im Kalender antippen.')+'</div>'
        +(f.day?'<button type="button" class="fd-btn" style="margin-top:12px" onclick="fdNeu()">'+FD_I.plus+' '+esc(l.eintrag)+' für diesen Tag anlegen</button>':'')+'</div>';
    }
    const idx=e.__idx,a=dokuJsArgV166(caseId||'');
    const pills=[];
    if(e.contactType)pills.push('<span class="fd-pill">'+esc(e.contactType)+'</span>');
    if(fdIstPlanung(e))pills.push('<span class="fd-pill plan">'+esc(l.planung)+'</span>');
    if(fdIstPers(e))pills.push('<span class="fd-pill pers">'+esc(l.persMarke)+'</span>');
    if(fdHatBericht(e))pills.push('<span class="fd-pill ber">'+esc(l.berichtMarke)+'</span>');
    const hatAnl=fdHatAnlagen(e);
    const nav='<button type="button" class="fd-ib" onclick="fdBlaettern(-1)" aria-label="Voriger Eintrag" title="Voriger Eintrag (↑)"'+(ctx.pos>0?'':' disabled')+'>'+FD_I.left+'</button><button type="button" class="fd-ib" onclick="fdBlaettern(1)" aria-label="Nächster Eintrag" title="Nächster Eintrag (↓)"'+(ctx.pos>=0&&ctx.pos<ctx.n-1?'':' disabled')+'>'+FD_I.right+'</button>';
    const actions='<div class="fd-read-actions"><button type="button" class="fd-btn" onclick="fdBearbeiten('+idx+')">'+FD_I.edit+'Bearbeiten</button>'
      +'<button type="button" class="fd-btn quiet" title="Diesen Eintrag als PDF exportieren" onclick="dokuExportEntryPdfV166('+a+','+idx+')">'+FD_I.pdf+'PDF</button>'
      +(hatAnl?'<button type="button" class="fd-btn quiet" title="Alle Anlagen als ZIP herunterladen" onclick="dokuDownloadEntryPhotosZipV166('+a+','+idx+')">'+FD_I.zip+'ZIP</button>':'')
      +'<button type="button" class="fd-btn quiet danger" onclick="fdLoeschen('+idx+')">'+FD_I.trash+'Löschen</button><span class="fd-spacer"></span>'+nav+'</div>';
    const sub=['<b>'+esc(e.actor||'(ohne Gegenüber)')+'</b>',e.actorGroup?esc(e.actorGroup):'',e.type?esc(e.type):''].filter(Boolean).join('<span class="sep">·</span>');
    const inhalt=String(e.freeDetail||'').trim(),note=String(e.note||'').trim();
    const roh='<details class="fd-roh"'+(fdState.rohOffen?' open':'')+' ontoggle="fdRohToggle(this.open)"><summary>'+esc(l.note)+(note?'':' · leer')+'</summary>'+(note?'<p class="fd-text">'+esc(note)+'</p>':'<p class="fd-text">Keine '+esc(l.note)+' – der '+esc(l.eintrag)+' wurde direkt eingeordnet.</p>')+'</details>';
    return '<div class="fd-read-head"><div class="fd-read-date"><span>'+esc(fdDatumAnzeige(e))+'</span>'+pills.join('')+'</div><h2>'+esc(e.detail||'(ohne Vorgang)')+'</h2><div class="fd-read-sub">'+sub+'</div>'+(e.contactLink?.snapshot?'<div class="fd-kontakt-lese"><b>Verknüpfter Kontakt: '+esc(e.contactLink.snapshot.label)+'</b><span>'+esc(fdKontaktInfo(e.contactLink))+'</span></div>':'')+actions+'</div>'
      +'<div class="fd-read-body"><div><div class="fd-lbl"><span>'+esc(l.freeDetail)+'</span></div><p class="fd-text'+(inhalt?'':' leer')+'">'+(inhalt?esc(inhalt):'Kein '+esc(l.freeDetail)+' erfasst.')+'</p></div>'
      +fdAnlagenHTML(caseId,e)+roh+fdExcelHTML(e)+'</div>'
      +'<div class="fd-read-foot"><span>'+esc(fdHerkunftText(e))+'</span><span>Zuletzt geändert '+esc(fdGeaendertText(e))+'</span></div>';
  }

  /* ---------- Zeichnen ---------- */
  function fdRenderRail(shell,caseId,all,f){const rail=shell.querySelector('.fd-rail');if(!rail)return;if(fdMobilAktiv()&&fdState.sheet){rail.innerHTML='';return}rail.innerHTML=fdRailHTML(caseId,all,f)}
  function fdRenderListe(shell,caseId,list,all,f){
    const listEl=shell.querySelector('.fd-list');if(!listEl)return;
    const alt=document.getElementById('dokuListBody'),scroll=(alt&&alt.closest('.fd-shell')===shell)?alt.scrollTop:0;
    listEl.innerHTML=fdListeHTML(caseId,list,all,f);
    const neu=document.getElementById('dokuListBody');if(neu&&scroll)neu.scrollTop=scroll;
  }
  /* Lesebereich nur neu zeichnen, wenn sich etwas geändert hat (Signatur) – so überlebt z. B. eine laufende
     Audio-Wiedergabe das Tippen im Suchfeld. Ein offenes Formular (P3) wird nie überschrieben. */
  function fdRenderLesen(shell,caseId,list,behalteScroll){
    const read=shell.querySelector('.fd-read');if(!read)return;
    if(fdState.form||read.querySelector('.fd-form'))return;
    const pos=list.findIndex(e=>e.__idx===fdState.sel),e=pos>=0?list[pos]:null;
    let sig=[e?e.__idx:'-',fdState.anlOffen?1:0,fdState.excelOffen?1:0,pos,list.length,dokuFilterStateV162.day||'',caseId||'',dokuAttachmentModeV168()].join('|');
    try{sig+='|'+(e?JSON.stringify(e):'')}catch(_e){sig+='|'+Date.now()}
    if(fdState.leseSig===sig&&read.firstElementChild)return;
    const gleich=fdState.leseIdx===(e?e.__idx:null)&&read.firstElementChild;
    const alterScroll=read.scrollTop;
    read.innerHTML=fdLesenHTML(caseId,e,{pos,n:list.length,f:dokuFilterStateV162});
    fdState.leseSig=sig;fdState.leseIdx=e?e.__idx:null;
    read.scrollTop=(gleich||behalteScroll)?alterScroll:0;
    read.querySelectorAll('.fd-audio').forEach(fdAudioVerdrahten);
  }
  function fdRenderMenu(offen){
    const head=document.querySelector('#modalBody .fd-shell .fd-head');if(!head)return;
    const menu=head.querySelector('.menu');if(!menu)return;
    menu.querySelectorAll('.menu-list').forEach(x=>x.remove());
    const btn=menu.querySelector('button');if(btn)btn.setAttribute('aria-expanded',offen?'true':'false');
    if(offen)menu.insertAdjacentHTML('beforeend',fdExportMenuHTML(fdFallId()));
  }
  /* Gesamtes Neuzeichnen von Schiene, Liste und Lesebereich; der Kopf bleibt stehen. caseId wie bei renderDokuList. */
  function fdRender(caseIdArg){
    const shell=fdShell();if(!shell)return false;
    let caseId=caseIdArg!=null?caseIdArg:(dokuFilterStateV162.caseId||'');
    const cur=dokuFilterStateV162.caseId;
    if((cur==null||cur==='')&&(caseId==null||caseId===''))dokuFilterStateV162.caseId=caseId;
    /* Fallwechsel bei offenem Formular (P3): Schutzabfrage bei ungespeicherten Änderungen – der Fallwechsler springt
       bis zur Antwort auf den bisherigen Fall zurück, ein unverändertes Formular schließt sich still. */
    if(fdState.form&&fdState.form.behaelter==='inline'&&fdState.caseId!=null&&fdNormCase(caseId)!==fdState.caseId){
      if(fdFormAbfangen({act:'fallwechsel',caseId,ohneRender:true})){
        const sel=document.getElementById('dokuListCaseSelect');
        if(sel){const alt=[...sel.options].find(o=>fdNormCase(o.value)===fdState.caseId);if(alt)sel.value=alt.value}
        return true;
      }
    }
    const data=dokuFilteredEntriesV166(caseId);
    if(!data.target){
      const rail=shell.querySelector('.fd-rail'),listEl=shell.querySelector('.fd-list'),read=shell.querySelector('.fd-read');
      if(rail)rail.innerHTML='';
      if(listEl)listEl.innerHTML='<div class="fd-leer-liste"><span>Fall nicht gefunden.</span></div>';
      if(read&&!fdState.form)read.innerHTML='<div class="fd-leer-lese">'+FD_I.book+'<div>Fall nicht gefunden.</div></div>';
      fdRenderMobil(shell,caseId,[],[],dokuFilterStateV162);
      return true;
    }
    const norm=fdNormCase(caseId);
    if(fdState.caseId!==norm){fdState.caseId=norm;fdState.sel=null;fdState.month=null;fdState.lb=null;fdState.menu=false;fdState.leseSig=null;fdState.leseIdx=null;fdState.weekRef=null;fdState.mobilScreen='liste';shell.classList.remove('fd-m-fall-offen')}
    const memo=fdState.naechsteAuswahl;
    if(memo){
      if(fdNormCase(memo.caseId)===norm){
        fdState.sel=memo.idx;
        const e=fdEintragZuIdx(caseId,memo.idx),iso=e?fdIso(e):null;if(iso)fdState.month=iso.slice(0,7);
        fdState.naechsteAuswahl=null;
      }else if(!memo.zeit||Date.now()-memo.zeit>30*60*1000)fdState.naechsteAuswahl=null;
    }
    const list=data.list,all=data.all,f=dokuFilterStateV162;
    fdAuswahlSichern(list);
    const sel=document.getElementById('dokuListCaseSelect');
    if(sel&&sel.value!==String(caseId)&&[...sel.options].some(o=>o.value===String(caseId)))sel.value=String(caseId);
    const q=document.getElementById('dokuFilterSearch');
    /* Suchfeld spiegeln: beim Tippen sind Feld und Zustand bereits gleich; weicht ein leerer Zustand ab (Chip gelöst,
       „alle lösen“, Fallwechsel), wird das Feld auch bei Fokus geleert, sonst würde der nächste Filterwechsel den alten Text wieder einlesen. */
    if(q&&q.value!==(f.query||'')&&(document.activeElement!==q||!f.query))q.value=f.query||'';
    try{window.fdExcelStandAktualisieren(caseId)}catch(_e){}
    fdRenderRail(shell,caseId,all,f);
    fdRenderListe(shell,caseId,list,all,f);
    fdRenderLesen(shell,caseId,list,false);
    fdRenderMenu(!!fdState.menu);
    fdRenderMobil(shell,caseId,list,all,f);
    return true;
  }
  /* Auswahlwechsel: Zeilenmarkierung in place (Liste scrollt nicht), Lesebereich neu. */
  function fdRenderAuswahl(){
    const shell=fdShell();if(!shell)return;
    shell.querySelectorAll('.fd-row[data-idx]').forEach(r=>{const on=Number(r.getAttribute('data-idx'))===fdState.sel;r.classList.toggle('is-sel',on);r.setAttribute('aria-current',on?'true':'false')});
    const caseId=fdFallId(),d=dokuFilteredEntriesV166(caseId);
    fdRenderLesen(shell,caseId,d.list,false);
    fdRenderMobil(shell,caseId,d.list,d.all,dokuFilterStateV162);
  }
  function fdRenderLesenNur(){
    const shell=fdShell();if(!shell)return;
    const caseId=fdFallId();
    fdRenderLesen(shell,caseId,dokuFilteredEntriesV166(caseId).list,true);
  }
  /* Neuzeichnen-Hook für die fd-Setter (P1): ohne Dreispalt-Wurzel (Rückfall-Liste) weiter über renderDokuList. */
  window.__fdRender=function(){if(!fdRender())window.renderDokuList(dokuFilterStateV162.caseId);return true};
  window.__fdRenderMenu=fdRenderMenu;

  /* ---------- Aktionen am window (Zeilen, Blättern, Klappen, Neu, Bearbeiten, Löschen, Schließen) ---------- */
  function fdFormAbfangen(aktion){
    if(!fdState.form||typeof window.__fdFormVerlassen!=='function')return false;
    try{return window.__fdFormVerlassen(aktion)===true}catch(_e){return false}
  }
  window.fdWaehle=function(idx){
    idx=Number(idx);if(!Number.isFinite(idx))return;
    if(fdFormAbfangen({act:'waehle',idx}))return;
    fdState.sel=idx;fdState.lb=null;
    if(fdMobilAktiv())fdState.mobilScreen='lesen';
    fdRenderAuswahl();
  };
  window.fdBlaettern=function(delta){
    const list=dokuFilteredEntriesV166(fdFallId()).list,pos=list.findIndex(e=>e.__idx===fdState.sel),ziel=pos+Number(delta||0);
    if(pos<0||ziel<0||ziel>=list.length)return;
    window.fdWaehle(list[ziel].__idx);
  };
  window.fdAnlToggle=function(){fdState.anlOffen=fdState.anlOffen===false;fdRenderLesenNur()};
  window.fdExcelToggle=function(){fdState.excelOffen=!fdState.excelOffen;fdRenderLesenNur()};
  window.fdRohToggle=function(offen){fdState.rohOffen=!!offen};
  /* Neu/Bearbeiten öffnen das Bauteil-Formular (P3) im Lesebereich; bei offener Modulansicht rendert
     openDokuEntryForm selbst in .fd-read (Tagesfilter wird als Datum vorbelegt). */
  window.fdNeu=function(){
    if(fdFormAbfangen({act:'neu'}))return;
    fdState.menu=false;
    window.openDokuEntryForm(fdFallId(),-1);
  };
  window.fdBearbeiten=function(idx){
    idx=Number(idx);if(!Number.isFinite(idx)||idx<0)return;
    if(fdFormAbfangen({act:'edit',idx}))return;
    fdState.menu=false;
    window.openDokuEntryForm(fdFallId(),idx);
  };
  window.fdLoeschen=async function(idx){
    idx=Number(idx);if(!Number.isInteger(idx)||idx<0)return;
    if(fdFormAbfangen({act:'del',idx}))return;
    const caseId=fdFallId(),target=dokuTargetV161(caseId,true);if(!target)return;
    const list=dokuFilteredEntriesV166(caseId).list,pos=list.findIndex(e=>e.__idx===idx);
    const neighbor=pos>=0?(list[pos+1]||list[pos-1]||null):null,entry=neighbor?target.caseData.documentationEntries[neighbor.__idx]:null;
    const view=fdState,selection=fdState.sel,form=fdState.form;
    const result=await window.removeDokuEntry(caseId,idx);
    if(result?.ok===true&&fdState===view&&fdFallId()===caseId&&fdState.sel===selection&&fdState.form===form){
      const current=target.caseData.documentationEntries||[],i=entry?current.findIndex(e=>e===entry||entry.id&&e.id===entry.id):-1;
      fdState.sel=i>=0?i:null;fdRender(caseId);
    }
  };
  window.fdSchliessen=function(){
    if(fdFormAbfangen({act:'schliessen',ohneRender:true}))return;
    fdState.menu=false;
    closeModal();
  };

  /* ---------- Audio-Leiste ---------- */
  function fdAudioVerdrahten(root){
    const au=root&&root.querySelector('audio');if(!au)return null;if(au.__fd)return au;au.__fd=true;
    const fill=root.querySelector('.fd-prog i'),prog=root.querySelector('.fd-prog'),pos=root.querySelector('.t.pos'),dauer=root.querySelector('.t.dauer'),btn=root.querySelector('button.play');
    const upd=()=>{
      const d=au.duration,c=au.currentTime||0,pct=(isFinite(d)&&d>0)?Math.min(100,c/d*100):0;
      if(fill)fill.style.width=pct+'%';
      if(prog)prog.setAttribute('aria-valuenow',String(Math.round(pct)));
      if(pos)pos.textContent=fdZeit(c);
      if(dauer&&isFinite(d)&&d>0)dauer.textContent=fdZeit(d);
    };
    const knopf=()=>{if(!btn)return;const l=au.paused;btn.innerHTML=l?FD_I.play:FD_I.pause;btn.setAttribute('aria-label',l?'Abspielen':'Pause');root.classList.toggle('spielt',!l)};
    au.addEventListener('loadedmetadata',upd);au.addEventListener('durationchange',upd);au.addEventListener('timeupdate',upd);
    au.addEventListener('play',knopf);au.addEventListener('pause',knopf);au.addEventListener('ended',()=>{knopf();upd()});
    au.addEventListener('error',()=>{if(dauer)dauer.textContent='nicht abspielbar';if(btn)btn.disabled=true});
    upd();return au;
  }
  window.fdAudioToggle=function(btn){
    const root=btn&&btn.closest&&btn.closest('.fd-audio');if(!root)return;
    const au=fdAudioVerdrahten(root);if(!au)return;
    if(au.paused){
      document.querySelectorAll('.fd-audio audio').forEach(x=>{if(x!==au&&!x.paused){try{x.pause()}catch(_e){}}});
      const p=au.play();if(p&&typeof p.catch==='function')p.catch(()=>{toast('Die Aufnahme konnte nicht abgespielt werden.')});
    }else au.pause();
  };
  window.fdAudioSpringen=function(bar,ev){
    const root=bar&&bar.closest&&bar.closest('.fd-audio');if(!root)return;
    const au=fdAudioVerdrahten(root);if(!au||!isFinite(au.duration)||!au.duration)return;
    const r=bar.getBoundingClientRect(),x=Math.min(Math.max(0,((ev&&ev.clientX||0)-r.left)/(r.width||1)),1);
    au.currentTime=x*au.duration;
  };

  /* ---------- Tastatur: ↑ ↓ Pos1 Ende wechseln den Eintrag (kein Formular offen, Fokus nicht in einem Feld) ---------- */
  document.addEventListener('keydown',function(ev){
    if(!['ArrowDown','ArrowUp','Home','End'].includes(ev.key)||ev.metaKey||ev.ctrlKey||ev.altKey)return;
    const modal=document.getElementById('modal');if(!modal||modal.classList.contains('hidden'))return;
    const shell=fdShell();if(!shell)return;
    if(fdState.form||shell.querySelector('.fd-form')||document.querySelector('#modalBody .doku-entry-form-shell-v170'))return;
    if(fdState.menu||shell.querySelector('.fd-head .menu-list'))return;
    const t=ev.target;
    if(t&&(/^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO|IFRAME)$/.test(t.tagName)||t.isContentEditable))return;
    if(!shell.contains(t)&&t!==document.body&&t!==document.documentElement)return;
    const list=dokuFilteredEntriesV166(fdFallId()).list;if(!list.length)return;
    let pos=list.findIndex(e=>e.__idx===fdState.sel);
    if(ev.key==='ArrowDown')pos=Math.min(list.length-1,pos+1);
    else if(ev.key==='ArrowUp')pos=pos<0?0:Math.max(0,pos-1);
    else if(ev.key==='Home')pos=0;
    else pos=list.length-1;
    ev.preventDefault();
    if(list[pos].__idx!==fdState.sel)window.fdWaehle(list[pos].__idx);
    const row=shell.querySelector('.fd-row.is-sel');if(row&&row.scrollIntoView)row.scrollIntoView({block:'nearest'});
  });

  /* ===================================================================================
     Falldokumentation – Formular als Bauteil (P3, 09/2026). Ein Aufbau, zwei Behälter:
     im Modul ersetzt es die Leseansicht in .fd-read (Kalender und Liste bleiben stehen); von
     außen (Postfach, Fallübersicht, KI-Fallchat, Sprachmemo) steht es wie bisher allein in
     #modalBody (.fd-form-solo, „Zurück zur Liste“ → openDocumentationView). Vertrag: Wurzel
     .doku-entry-form-shell-v170 (fd-form kommt per classList dazu, damit der literale Pin im
     Quelltext bleibt), Raster .addressbook-editor-grid.doku-entry-form-grid-v170, Fußleiste
     .button-row.doku-entry-form-actions-v170, Felder #dokuFormCaseSelect, #dokuDate (+ hidden
     #dokuDateKeep/#dokuYearKeep), #dokuContactType, #dokuActorGroup, #dokuActor, #dokuType,
     #dokuDetail, #dokuFreeDetail, #dokuNote, #dokuAiSuggestBtn, #dokuSuggestionPreview, der
     Anlagenblock dokuPhotoFormHTMLV166 und nativ #dokuReportRelevantV255/#dokuTopicV255/
     #dokuTargetV255 (der V255-Hook findet sie vor und injiziert nichts doppelt).
     Speicherweg bleibt saveDokuEntry (liest die Felder wie bisher). Zustand: fdState.form =
     {mode:'neu'|'edit', idx, caseId, day, werte, dirty, frage, pending, behaelter:'inline'|'solo',
     anlSig, sollHinweis, basis}. Schutzabfrage .fd-frage („Speichern · Verwerfen · Weiter
     bearbeiten“) über window.__fdFormVerlassen(aktion) für Zeilenwechsel/‹ ›/Neu/Löschen/×
     (P2-Aktionen), Fallwechsel (fdRender), Abbrechen/Esc (window.__fdFormAbbrechen) und das
     erneute Öffnen von außen; die abgefangene Aktion wird danach nachgeholt (fdFuehreAus).
     ⌘/Strg + Enter speichert (P1-Listener → fdFormSpeichern).
     =================================================================================== */
  const FD_IST_MAC=/Mac|iPhone|iPad/.test(String(navigator.platform||'')+String(navigator.userAgent||''));
  /* Vokabulare der Berichtsrelevanz – identisch mit dem V255-Hook (contact-social-documentation-script-v255). */
  const FD_V255_TOPICS=[['social_situation','Soziale Situation'],['family','Familiäre Situation'],['social_contact','Soziale Kontakte'],['contact','Persönliche Kontakte'],['cooperation','Zusammenarbeit']];
  const FD_V255_TARGETS=[['initial.social_notes','Anfangsbericht: soziale Bemerkungen'],['initial.contact_notes','Anfangsbericht: Kontaktbemerkungen'],['annual.contact_description','Jahresbericht: Gestaltung der Kontakte'],['annual.other_report','Jahresbericht: Sonstige Entwicklungen'],['closing.changes_since_last','Schlussbericht: Änderungen der Verhältnisse']];
  FD_I.camera=fdSvg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle>');
  function fdIstMobil(){
    try{if(document.documentElement.classList.contains('mobile-online-active'))return true}catch(_e){}
    try{return !!(window.matchMedia&&window.matchMedia('(pointer:coarse)').matches&&window.innerWidth<=1024)}catch(_e){return false}
  }
  function fdFormRoot(){return document.querySelector('#modalBody .doku-entry-form-shell-v170')}
  function fdFormInline(){const F=fdState.form;return !!(F&&F.behaelter==='inline')}
  /* Formularzustand ohne Formular im DOM (Dialog wurde von einem anderen Modul überschrieben) verfällt. */
  function fdFormBereinigen(){if(fdState.form&&!fdFormRoot()){fdRecRelease();fdState.form=null}return fdState.form}
  function fdAnlSig(){return JSON.stringify((dokuPendingPhotosV166||[]).map(p=>{const {dataUrl,previewDataUrl,...meta}=p||{};return meta}))}
  function fdOptionen(paare,sel){return paare.map(([v,l])=>'<option value="'+escAttr(v)+'"'+(String(sel||'')===v?' selected':'')+'>'+esc(l)+'</option>').join('')}

  /* ---------- Werte, Zustandstext, Aufbau ---------- */
  /* Grundwerte aus dem Eintrag (Bearbeiten) bzw. leer mit Tagesdatum (Neu: gewählter Kalendertag, sonst heute);
     darüber legt sich der Tippstand fdState.form.werte, damit ein Neuzeichnen nichts verliert.
     Beim Bearbeiten zählt NUR das gespeicherte e.date – kein aus Freitext/Ziffern geratenes Datum (__dokuDatum), sonst
     würde ein unverändertes Speichern eines Nur-Jahr-Eintrags ein Tagesdatum festschreiben; year hält Object.assign. */
  /* Kontaktverknüpfung: Identität und damaliger Anzeigename bleiben getrennt vom Excel-Vokabular.
     Nur Bereich/Gegenüber lassen sich aus der Rolle ableiten, niemals das dokumentierte Ereignis. */
  function fdKontaktName(c){
    return [c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c.role||'Unbenannter Kontakt';
  }
  function fdKontaktVorschlag(c){
    const role=String(c.role||'').trim(),hay=role.toLocaleLowerCase('de');
    const regeln=[
      [/betreuungsgericht/, 'Gerichte, Betreuungsbehörden & Justiz','Betreuungsgericht (Amtsgericht)'],
      [/betreuungsbehörde/, 'Gerichte, Betreuungsbehörden & Justiz','Betreuungsbehörde'],
      [/hausärzt|hausarzt/, 'Gesundheit, Pflege & Rehabilitation','Hausärzt:in'],
      [/fachärzt|facharzt/, 'Gesundheit, Pflege & Rehabilitation','Fachärzt:innen'],
      [/krankenhaus|klinik|psychiatrie/, 'Gesundheit, Pflege & Rehabilitation','Krankenhaus, Klinik, Psychiatrie'],
      [/pflegeheim|stationäre pflege|wohnheim/, 'Gesundheit, Pflege & Rehabilitation','Stationäre Pflegeeinrichtung / Wohnheim'],
      [/pflegedienst|ambulante pflege/, 'Gesundheit, Pflege & Rehabilitation','Ambulanter Pflegedienst'],
      [/krankenkasse|pflegekasse|gesundheitsversicherung/, 'Gesundheit, Pflege & Rehabilitation','Krankenkasse / Pflegekasse'],
      [/jobcenter/, 'Sozialleistungsträger & öffentliche Stellen','Jobcenter'],
      [/sozialamt/, 'Sozialleistungsträger & öffentliche Stellen','Sozialamt'],
      [/rentenversicherung|\bdrv\b/, 'Sozialleistungsträger & öffentliche Stellen','Rentenversicherung / DRV'],
      [/agentur für arbeit/, 'Sozialleistungsträger & öffentliche Stellen','Agentur für Arbeit'],
      [/vermieter|wohnungsunternehmen|hausverwaltung/, 'Wohnen, Energie & Kommunikation','Vermieter:in / Wohnungsunternehmen / Hausverwaltung'],
      [/\bbank\b|sparkasse/, 'Finanzen, Vermögen & Schulden','Bank / Sparkasse'],
      [/rechtsanw|notar/, 'Gerichte, Betreuungsbehörden & Justiz','Rechtsanwält:in / Notar:in'],
      [/inkasso|gläubiger/, 'Finanzen, Vermögen & Schulden','Inkassounternehmen / Gläubiger'],
      [/\bfamilie\b|angehörig/, 'Betroffene Person / unmittelbares Umfeld','Familie / Angehörige'],
      [/^betreute person$/, 'Betroffene Person / unmittelbares Umfeld','Betreute Person']
    ];
    const passend=regeln.filter(r=>r[0].test(hay)),regel=passend.length===1?passend[0]:null;
    return regel?{actorGroup:regel[1],actor:regel[2]}:{};
  }
  function fdKontaktVorbelegung(werte,vorher,vorschlag){
    const w=Object.assign({},werte),auto={},alt=vorher||{},neu=vorschlag||{};
    const frei=k=>!String(w[k]||'').trim()||(Object.prototype.hasOwnProperty.call(alt,k)&&w[k]===alt[k]);
    // Ein manuell eingeordnetes Gegenüber bekommt keinen widersprüchlichen Bereich (und umgekehrt).
    const passt=['actorGroup','actor'].every(k=>frei(k)||w[k]===neu[k]);
    ['actorGroup','actor'].forEach(k=>{if(frei(k)){w[k]=passt?(neu[k]||''):'';if(w[k])auto[k]=w[k]}});
    return {werte:w,auto};
  }
  function fdKontaktLink(c,scope,caseId){
    return {scope,caseId:scope==='case'?String(caseId||''):'',contactId:String(c.id||''),personId:String(c._personId||''),
      contactKey:String(c.key||(typeof window.phase5ContactKey==='function'?window.phase5ContactKey(c):'')||''),
      snapshot:{label:fdKontaktName(c),institution:String(c.institution||''),person:[c.title,c.firstName,c.lastName].filter(Boolean).join(' '),
        role:String(c.role||''),fileNumber:String(c.fileNumber||''),processNumber:String(c.processNumber||''),customerNumber:String(c.customerNumber||''),email:String(c.email||''),
        phone:String(c.phone||[c.phoneArea,c.phoneNumber].filter(Boolean).join(' ')||'')}};
  }
  window.__fdKontaktUebernehmen=function(c,scope,caseId){const F=fdState.form;if(!F)return;F.kontaktLaden={};F.kontaktFall=document.getElementById('dokuFormCaseSelect')?.value||F.caseId||'';F.kontaktZeilen=[{c,link:fdKontaktLink(c,scope,caseId)}];window.fdKontaktWaehlen(0);};
  function fdKontaktAktuell(){
    const F=fdState.form;if(!F)return null;
    const link=Object.prototype.hasOwnProperty.call(F.werte||{},'contactLink')?F.werte.contactLink:F.basis&&F.basis.contactLink;
    if(!link||!link.snapshot)return null;
    const caseId=document.getElementById('dokuFormCaseSelect')?.value||F.caseId||'';
    // Auch programmatische Fallwechsel ohne change-Ereignis dürfen keine fremde Fallverknüpfung speichern.
    if(link.scope==='case'&&link.caseId!==dokuServerCaseIdV166(caseId,dokuTargetV161(caseId)))return null;
    return link;
  }
  function fdKontaktInfo(link){
    if(!link||!link.snapshot)return '';
    const s=link.snapshot;
    return [s.role,s.fileNumber?'Az.: '+s.fileNumber:'',s.processNumber?'Vorgang: '+s.processNumber:'',s.customerNumber?'Kunde: '+s.customerNumber:'',link.scope==='office'?'Büro-Adressbuch':'Fallkontakt'].filter(Boolean).join(' · ');
  }
  function fdKontaktFeldHTML(link){
    return '<div class="wide fd-fld fd-kontakt"><label for="dokuLinkedContact">Verknüpfter Kontakt (optional)</label>'
      +'<div class="fd-kontakt-zeile"><input id="dokuLinkedContact" readonly value="'+escAttr(link?.snapshot?.label||'')+'" placeholder="Kein Kontakt ausgewählt" aria-describedby="fdKontaktInfo">'
      +'<button type="button" class="fd-btn quiet" id="fdKontaktButton" onclick="fdKontaktOeffnen()" aria-expanded="false" aria-controls="fdKontaktAuswahl">Kontakt auswählen</button>'
      +'<button type="button" class="fd-btn quiet" id="fdKontaktEntfernen" onclick="fdKontaktEntfernen()"'+(link?'':' hidden')+'>Verknüpfung entfernen</button></div>'
      +'<div class="hilfe" id="fdKontaktInfo">'+esc(fdKontaktInfo(link)||'Bereich und Gegenüber werden bei eindeutiger Rolle vorbelegt. Eigene Eingaben bleiben erhalten.')+'</div>'
      +'<section id="fdKontaktAuswahl" class="fd-kontakt-auswahl" aria-label="Kontakt auswählen" hidden></section></div>';
  }
  function fdKontaktFeldAktualisieren(){
    const link=fdKontaktAktuell(),el=document.getElementById('dokuLinkedContact'),info=document.getElementById('fdKontaktInfo'),del=document.getElementById('fdKontaktEntfernen');
    if(el)el.value=link?.snapshot?.label||'';
    if(info)info.textContent=fdKontaktInfo(link)||'Bereich und Gegenüber werden bei eindeutiger Rolle vorbelegt. Eigene Eingaben bleiben erhalten.';
    if(del)del.hidden=!link;
  }
  window.fdKontaktSchliessen=function(){
    const F=fdState.form;if(F)F.kontaktLaden=null;
    const box=document.getElementById('fdKontaktAuswahl'),btn=document.getElementById('fdKontaktButton');
    if(box)box.hidden=true;if(btn){btn.setAttribute('aria-expanded','false');btn.focus()}
  };
  window.fdKontaktOeffnen=async function(){
    const F=fdState.form,box=document.getElementById('fdKontaktAuswahl');if(!F||F.speichert||!box)return;
    const caseId=document.getElementById('dokuFormCaseSelect')?.value||F.caseId||'',target=dokuTargetV161(caseId);if(!target)return;
    const token={};F.kontaktLaden=token;F.kontaktFall=caseId;F.kontaktZeilen=[];
    box.hidden=false;document.getElementById('fdKontaktButton')?.setAttribute('aria-expanded','true');
    box.innerHTML='<div class="fd-kontakt-kopf"><b>Kontakt auswählen</b><button type="button" class="fd-btn quiet" onclick="fdKontaktSchliessen()">Auswahl schließen</button></div>'
      +'<label for="fdKontaktSuche">Name, Institution, Rolle oder Aktenzeichen suchen</label><input type="search" id="fdKontaktSuche" autocomplete="off" oninput="fdKontaktTreffer()">'
      +'<label class="check"><input id="fdKontaktBeendet" type="checkbox" onchange="fdKontaktTreffer()"> Beendete Kontakte anzeigen</label>'
      +'<div id="fdKontaktLadehinweis" class="hilfe" role="status">Kontakte werden geladen …</div><div id="fdKontaktTreffer" class="fd-kontakt-treffer"></div>';
    box.onkeydown=ev=>{if(ev.key==='Escape'){ev.stopPropagation();ev.preventDefault();fdKontaktSchliessen()}else if(ev.key==='Enter'&&ev.target.id==='fdKontaktSuche')ev.preventDefault()};
    document.getElementById('fdKontaktSuche')?.focus();
    const srv=dokuServerCaseIdV166(caseId,target),online=window.__appMode==='online';
    const laden=async url=>{const r=await fetch(url,{credentials:'same-origin'});if(!r.ok)throw new Error('Kontakte nicht verfügbar');const p=await r.json();if(!Array.isArray(p.contacts))throw new Error('Ungültige Kontaktliste');return p.contacts.map(x=>Object.assign({},x.data,{id:x.id}))};
    const result=await Promise.allSettled(online?[
      laden('/api/cases/'+encodeURIComponent(srv)+'/contacts'),laden('/api/office-contacts')
    ]:[Promise.resolve(target.caseData.contacts||[]),typeof window.__baBueroContacts==='function'?window.__baBueroContacts():Promise.resolve([])]);
    if(fdState.form!==F||F.kontaktLaden!==token||!document.contains(box)||caseId!==(document.getElementById('dokuFormCaseSelect')?.value||F.caseId||''))return;
    const fehler=[];
    result.forEach((r,i)=>{if(r.status==='rejected'){fehler.push(i?'Büro-Adressbuch':'Fallkontakte');return}
      r.value.filter(c=>c&&typeof c==='object').forEach(c=>{F.kontaktZeilen.push({c,link:fdKontaktLink(c,i?'office':'case',srv)});for(const p of c.people||[]){const person={...c,_personId:p.id,title:'',firstName:p.name,lastName:'',email:p.email||c.email,phone:p.phone||c.phone};F.kontaktZeilen.push({c:person,link:fdKontaktLink(person,i?'office':'case',srv)});}});
    });
    const status=document.getElementById('fdKontaktLadehinweis');
    status.innerHTML=fehler.length?esc(fehler.join(' und ')+' konnten nicht geladen werden. ')+'<button type="button" class="fd-link" onclick="fdKontaktOeffnen()">Erneut versuchen</button>':'Die Auswahl wird mit dem Dokumentationseintrag gespeichert.';
    fdKontaktTreffer();
  };
  window.fdKontaktTreffer=function(){
    const F=fdState.form,box=document.getElementById('fdKontaktTreffer');if(!F||!box)return;
    const q=norm(document.getElementById('fdKontaktSuche')?.value||''),beendet=!!document.getElementById('fdKontaktBeendet')?.checked;
    const rows=(F.kontaktZeilen||[]).map((r,i)=>({...r,i})).filter(r=>(beendet||!['beendet','ended','inactive','inaktiv'].includes(norm(r.c.status||'')))&&(!q||norm([r.link.snapshot.label,fdKontaktInfo(r.link),r.c.city,r.c.email].join(' ')).includes(q)));
    rows.sort((a,b)=>a.link.scope.localeCompare(b.link.scope)||a.link.snapshot.label.localeCompare(b.link.snapshot.label,'de'));
    box.innerHTML=rows.length?rows.map(r=>'<button type="button" class="fd-kontakt-option" onclick="fdKontaktWaehlen('+r.i+')"><b>'+esc(r.link.snapshot.label)+'</b><span>'+esc([fdKontaktInfo(r.link),r.c.city,r.c.email,['beendet','ended','inactive','inaktiv'].includes(norm(r.c.status||''))?'Beendet':''].filter(Boolean).join(' · '))+'</span></button>').join(''):'<p class="hilfe">Keine passenden Kontakte gefunden.</p>';
  };
  window.fdKontaktWaehlen=function(index){
    const F=fdState.form,row=F?.kontaktZeilen?.[index];if(!F||F.speichert||!row||!F.kontaktLaden||F.kontaktFall!==(document.getElementById('dokuFormCaseSelect')?.value||F.caseId||''))return;
    const w=fdFormWerteLesen(),next=fdKontaktVorbelegung(w,F.kontaktAuto,fdKontaktVorschlag(row.c));
    F.kontaktAuto=next.auto;F.werte=Object.assign(next.werte,{contactLink:row.link});
    ['actorGroup','actor'].forEach(k=>{const el=document.getElementById(k==='actorGroup'?'dokuActorGroup':'dokuActor');if(el)el.value=next.werte[k]||''});
    fdKontaktFeldAktualisieren();fdFormGeaendert();fdKontaktSchliessen();
  };
  window.fdKontaktEntfernen=function(){
    const F=fdState.form;if(!F||F.speichert)return;
    const next=fdKontaktVorbelegung(fdFormWerteLesen(),F.kontaktAuto,{});F.kontaktAuto={};
    F.werte=Object.assign(next.werte,{contactLink:null});
    ['actorGroup','actor'].forEach(k=>{const el=document.getElementById(k==='actorGroup'?'dokuActorGroup':'dokuActor');if(el)el.value=next.werte[k]||''});
    fdKontaktSchliessen();fdKontaktFeldAktualisieren();fdFormGeaendert();
  };

  function fdFormWerteBasis(e,ctx){
    const o=ctx||{},neu=!!o.neu;
    return {
      date:neu?(fdIstIso(o.day)?o.day:fdHeute()):((window.__dokuIso?window.__dokuIso(e&&e.date):'')||''),
      contactType:(e&&e.contactType)||'',actorGroup:(e&&e.actorGroup)||'',actor:(e&&e.actor)||'',type:(e&&e.type)||'',detail:(e&&e.detail)||'',
      freeDetail:(e&&e.freeDetail)||'',note:(e&&e.note)||'',contactLink:(e&&e.contactLink)||null,
      reportRelevant:!!(e&&e.reportRelevant),
      topic:(e&&Array.isArray(e.topicCodes)&&e.topicCodes[0])||'',
      target:(e&&Array.isArray(e.reportTargets)&&e.reportTargets[0])||''
    };
  }
  function fdFormWerteLesen(){
    const v=id=>{const el=document.getElementById(id);return el?String(el.value==null?'':el.value):''};
    const chk=document.getElementById('dokuReportRelevantV255');
    return {contactLink:fdKontaktAktuell(),caseId:v('dokuFormCaseSelect'),date:v('dokuDate'),contactType:v('dokuContactType'),actorGroup:v('dokuActorGroup'),actor:v('dokuActor'),type:v('dokuType'),detail:v('dokuDetail'),freeDetail:v('dokuFreeDetail'),note:v('dokuNote'),reportRelevant:!!(chk&&chk.checked),topic:v('dokuTopicV255'),target:v('dokuTargetV255')};
  }
  function fdFormWerteAktuell(F){return Object.assign(fdFormWerteBasis(F.basis||null,{neu:F.mode==='neu',day:F.day}),F.werte||{})}
  function fdFormZustandText(F,w){
    if(!F)return '';
    if(F.mode==='neu')return 'Noch nicht gespeichert · '+(fdIstIso(w.date)?'Datum '+fdDatumDE(w.date):'ohne Datum');
    const e=F.basis||{},iso=fdIso(e);
    return 'Vom '+(iso?fdDatumDE(iso):(fdJahrVon(e)||'—'))+(e.detail?' · '+e.detail:'')+(F.dirty?' · geändert':'');
  }
  function fdFormHTML(caseId,index,e,ctx){
    const l=fdLabels(),F=fdState.form||{},neu=index<0,inline=!!(ctx&&ctx.inline);
    const w=Object.assign(fdFormWerteBasis(e,{neu,day:ctx&&ctx.day}),F.werte||{});
    const opts=dokuCaseOptionsHTML(caseId),mehrere=(opts.match(/<option/g)||[]).length>1,target=dokuTargetV161(caseId);
    const fall=mehrere
      ?'<select id="dokuFormCaseSelect" class="mobile-case-picker-v171">'+opts+'</select>'
      :'<div class="fd-fall-text">'+esc((target&&target.label)||'Aktueller Fall')+'</div><input type="hidden" id="dokuFormCaseSelect" value="'+escAttr(caseId||'')+'">';
    const anzahl=(dokuPendingPhotosV166||[]).length,recHinweis=fdRecHinweis(),mode=dokuAttachmentModeV168();
    const zustand=fdFormZustandText(Object.assign({},F,{mode:neu?'neu':'edit',basis:e||null}),w);
    const kopf='<div class="fd-form-kopf"><div class="fd-form-bar"><span class="fd-form-bar-ico">'+FD_I.edit+'</span><span class="fd-form-bar-text"><b>'+esc(neu?l.neu:l.bearbeiten)+'</b><span class="fd-form-zustand">'+esc(zustand)+'</span></span>'
      +'<button type="button" class="fd-ib" onclick="fdFormAbbrechen()" aria-label="'+(inline?'Abbrechen':'Zurück zur Liste')+'" title="'+(inline?'Abbrechen (Esc)':'Zurück zur Liste (Esc)')+'">'+(fdMobilAktiv()?FD_I.back:FD_I.x)+'</button></div><div class="fd-frage-slot"></div></div>';
    const grid='<div class="addressbook-editor-grid doku-entry-form-grid-v170">'
      +'<div class="addressbook-editor-section fd-fsec"><span>Fall</span></div>'
      +'<div class="wide fd-fld"><label'+(mehrere?' for="dokuFormCaseSelect"':'')+'>Dokumentieren für</label>'+fall+'</div>'
      +fdKontaktFeldHTML(w.contactLink)
      +'<div class="addressbook-editor-section fd-fsec"><span>Datum und Kontakt</span></div>'
      +'<div class="fd-fld" data-soll="date"><label for="dokuDate">'+esc(l.date)+'</label><input type="date" id="dokuDate" value="'+escAttr(w.date||'')+'"><input type="hidden" id="dokuDateKeep" value="'+escAttr((e&&e.date)||'')+'"><input type="hidden" id="dokuYearKeep" value="'+escAttr((e&&e.year)||'')+'"></div>'
      +'<div class="fd-fld" data-soll="contactType"><label for="dokuContactType">'+esc(l.contactType)+'</label><input id="dokuContactType" value="'+escAttr(w.contactType)+'" placeholder="telefonisch, persönlich (Hausbesuch), Schriftlich (E-Mail) …"><div class="hilfe">„persönlich …“ zählt als '+esc(l.pers)+' (§ 1863 BGB).</div></div>'
      +'<div class="addressbook-editor-section fd-fsec"><span>Einordnung</span><button type="button" class="fd-link" onclick="fdWieZuletzt()" title="Übernimmt Bereich, Themenfeld und Vorgang aus dem jüngsten Eintrag mit diesem Gegenüber">Wie zuletzt bei diesem Gegenüber</button></div>'
      +'<div class="fd-fld"><label for="dokuActorGroup">'+esc(l.actorGroup)+'</label><input id="dokuActorGroup" value="'+escAttr(w.actorGroup)+'"></div>'
      +'<div class="fd-fld"><label for="dokuActor">'+esc(l.actor)+'</label><input id="dokuActor" value="'+escAttr(w.actor)+'"></div>'
      +'<div class="fd-fld"><label for="dokuType">'+esc(l.type)+'</label><input id="dokuType" value="'+escAttr(w.type)+'"></div>'
      +'<div class="fd-fld"><label for="dokuDetail">'+esc(l.detail)+'</label><input id="dokuDetail" value="'+escAttr(w.detail)+'"></div>'
      +'<div class="addressbook-editor-section fd-fsec"><span>Inhalt</span></div>'
      +'<div class="wide fd-fld fd-fld-sr"><label>Inhalt</label><textarea id="dokuFreeDetail" class="doku-note-autogrow-v162" rows="6" placeholder="Freitext: was ist passiert, was wurde besprochen/veranlasst …">'+esc(w.freeDetail)+'</textarea></div>'
      +'<div class="addressbook-editor-section fd-fsec"><span>'+esc(l.note)+'</span><span class="fd-fsec-note">bleibt intern</span></div>'
      +'<div class="wide fd-fld fd-fld-sr"><label for="dokuNote">'+esc(l.note)+'</label><textarea id="dokuNote" class="doku-note-autogrow-v162 roh" rows="3" placeholder="Stichworte, Diktat, Kurzform – daraus schlägt die Software die Einordnung vor">'+esc(w.note)+'</textarea></div>'
      +'<div class="wide doku-suggest-actions-v161 fd-vorschlag"><button type="button" class="fd-btn quiet" onclick="applyDokuRuleSuggestion()">'+FD_I.check+esc(l.regel)+'</button><button type="button" class="fd-btn quiet ki" id="dokuAiSuggestBtn" onclick="applyDokuAiSuggestion()">'+esc(l.ki)+'</button><span class="erg">Vorschläge erscheinen darunter mit „Übernehmen“.</span></div>'
      +'<div class="wide" id="dokuSuggestionPreview"></div>'
      +'<div class="addressbook-editor-section fd-fsec"><span>'+esc(l.anlagen)+'<span id="fdAnlCount">'+(anzahl?' · '+anzahl:'')+'</span></span></div>'
      +'<div class="wide fd-anl-btns"><button type="button" class="fd-btn quiet" onclick="fdFormFoto()" title="'+(fdIstMobil()?'Kamera öffnen':'Bild auswählen')+'">'+FD_I.camera+'Foto</button>'
        +'<button type="button" class="fd-btn quiet" onclick="fdFormDatei()" title="'+(mode==='lokal'?'Dateiauswahl (lokal nur Bilder)':'Dateiauswahl (PDF, Bilder, Audio, Video, Dokumente)')+'">'+FD_I.clip+'Datei</button>'
        +'<button type="button" class="fd-btn quiet" id="fdRecBtn" onclick="fdRecToggle()" aria-pressed="false"'+(recHinweis?' disabled title="'+escAttr(recHinweis)+'"':' title="Sprachnotiz aufnehmen"')+'>'+FD_I.mic+'<span>Aufnahme</span></button></div>'
      +dokuPhotoFormHTMLV166(caseId,e||{})
      +'<div class="addressbook-editor-section fd-fsec"><span>Berichtsrelevanz</span></div>'
      +'<div class="wide fd-fld"><label class="check"><input id="dokuReportRelevantV255" type="checkbox"'+(w.reportRelevant?' checked':'')+'> In Berichten verwenden</label><div class="hilfe">Der Inhalt wird unverändert in das gewählte Berichtsfeld übernommen; Rohnotiz und Vorschläge bleiben intern.</div></div>'
      +'<div class="fd-fld"><label for="dokuTopicV255">Lebensbereich / Thema</label><select id="dokuTopicV255"><option value="">Nicht zugeordnet</option>'+fdOptionen(FD_V255_TOPICS,w.topic)+'</select></div>'
      +'<div class="fd-fld"><label for="dokuTargetV255">Zielfeld</label><select id="dokuTargetV255"><option value="">Automatisch nach Thema</option>'+fdOptionen(FD_V255_TARGETS,w.target)+'</select></div>'
      +'<div class="addressbook-editor-section fd-fsec"><span>Excel-Zeile</span><span class="fd-fsec-note">'+(neu?'So entsteht die neue Zeile':'So ändert sich die Zeile')+'</span></div>'
      +'<div class="wide" data-fd-excel>'+fdExcelFormHTML(w)+'</div>'
      +'</div>';
    const fuss='<div class="button-row doku-entry-form-actions-v170 fd-form-f"><span class="status">'+(neu?'Wird als neue Zeile in „02 - Betreuungsverlauf“ geschrieben.':'Ändert die bestehende Excel-Zeile.')+'</span><span class="fd-spacer"></span><span class="kbd">Esc bricht ab · '+(FD_IST_MAC?'⌘':'Strg')+' + Enter speichert</span>'
      +'<button type="button" class="fd-btn quiet" onclick="fdFormAbbrechen()">'+(inline?'Abbrechen':'Zurück zur Liste')+'</button><button type="button" class="fd-btn primary" id="fdFormSaveBtn" onclick="fdFormSpeichern()">'+FD_I.check+'Speichern</button></div>';
    return '<div class="doku-entry-form-shell-v170" data-fd-form="1">'+kopf+'<div class="fd-form-b">'+grid+'</div>'+fuss+'</div>';
  }

  /* Der Wrapper (V255: dokuEditV255) merkt sich Fall und Index bei JEDEM Aufruf von
     window.openDokuEntryForm – auch wenn die Schutzabfrage den Aufruf abfängt und das alte Formular offen bleibt.
     Deshalb werden sie nach einem abgefangenen Aufruf und vor jedem Speichern über die Wrapper-Kette auf den
     Eintrag ausgerichtet, den saveDokuEntry tatsächlich schreibt (gleiche Fall-/Index-Regel wie dort);
     das Original bricht dabei über fdState.__rearm sofort ab, V255 injiziert nicht doppelt (Checkbox vorhanden). */
  function fdWrapperNeuAusrichten(){
    if(!fdState.form||typeof window.openDokuEntryForm!=='function')return;
    const caseId=document.getElementById('dokuFormCaseSelect')?.value||dokuEditingCaseIdV161;
    const editing=dokuEditingIndexV161>=0&&caseId===dokuEditingCaseIdV161;
    fdState.__rearm=true;
    try{window.openDokuEntryForm(caseId,editing?dokuEditingIndexV161:-1)}catch(_e){}
    finally{fdState.__rearm=false}
  }
  /* ---------- Öffnen (öffentliche Fassade, Signatur unverändert: index −1 = neu, ≥ 0 = Bearbeiten) ---------- */
  window.openDokuEntryForm=function(caseId,index){
    if(fdState.__rearm)return;
    const target=dokuTargetV161(caseId,true);if(!target){toast('Fall nicht gefunden.');return}
    index=Number(index);if(!Number.isFinite(index)||index<0)index=-1;
    /* Ein geändertes, noch sichtbares Formular wird nicht stillschweigend ersetzt (Seitenleisten-„+“, Fremdaufruf). */
    const offen=fdFormBereinigen();
    if(offen&&offen.dirty){
      if(!offen.frage){offen.frage=true;offen.pending={act:'open',caseId,index};fdFormFrageAktualisieren()}
      fdWrapperNeuAusrichten();
      return;
    }
    fdRecRelease();
    dokuEditingCaseIdV161=caseId;dokuEditingIndexV161=index;
    const e=index>=0?(target.caseData.documentationEntries||[])[index]||{}:{};
    dokuPendingPhotosV166=dokuPhotosV166(e).map(p=>({...p}));
    dokuOriginalPhotoIdsV166=dokuPendingPhotosV166.filter(p=>p.id&&!/^local-/.test(String(p.id))).map(p=>String(p.id));
    const shell=fdModulansichtOffen()?fdShell():null,read=shell?shell.querySelector('.fd-read'):null,inline=!!read;
    const f=dokuFilterStateV162,day=(index<0&&inline&&fdIstIso(f.day))?f.day:null;
    fdState.formSerial=(fdState.formSerial||0)+1;
    fdState.form={mode:index>=0?'edit':'neu',idx:index,caseId:caseId||'',day,werte:{},dirty:false,frage:false,pending:null,behaelter:inline?'inline':'solo',anlSig:fdAnlSig(),sollHinweis:false,basis:index>=0?Object.assign({},e):null,speichert:false};
    fdState.form.writeContext={caseId:String(caseId||''),caseData:target.caseData,isActive:target.isActive,app:state,mode:window.__appMode,serverCaseId:dokuServerCaseIdV166(caseId,target),entry:index>=0?e:null,snapshot:JSON.stringify(e)};
    const html=fdFormHTML(caseId,index,index>=0?e:null,{inline,day});
    if(inline){
      fdState.menu=false;fdState.lb=null;fdState.sheet=false;
      if(fdMobilAktiv())fdState.mobilScreen='form';
      if(index>=0&&fdNormCase(caseId)===fdState.caseId)fdState.sel=index;
      read.innerHTML=html;fdState.leseSig=null;fdState.leseIdx=null;read.scrollTop=0;
    }else{
      document.getElementById('modalTitle').textContent=index>=0?'Eintrag bearbeiten':'Neuer Eintrag';
      document.getElementById('modalBody').innerHTML=html;
      document.getElementById('modal').classList.remove('hidden');
    }
    const root=fdFormRoot();
    if(root){root.classList.add('fd-form');if(!inline)root.classList.add('fd-form-solo')}
    dokuWireSuggestFieldsV161();
    dokuAttachAutoGrowV162('dokuFreeDetail',6);
    dokuAttachAutoGrowV162('dokuNote',3);
    fdFormVerdrahten(root);
    if(inline){try{fdRenderMenu(false)}catch(_e){}fdRender(fdFallId())}
    if(index<0&&!fdIstMobil()){setTimeout(()=>{const el=document.getElementById('dokuDate');if(el&&fdState.form&&document.contains(el)){try{el.focus({preventScroll:true})}catch(_e){try{el.focus()}catch(_e2){}}}},0)}
  };

  /* ---------- Tippstand, Zustandsbalken, Geisterzeile ---------- */
  function fdFormVerdrahten(root){
    if(!root||root.__fdWired)return;root.__fdWired=true;
    const h=ev=>fdFormGeaendert(ev);
    /* Direkt an den Feldern, damit auch nicht-blubbernde Ereignisse externer Vorbefüller (KI-Chat, Postfach:
       dispatchEvent(new Event('input'))) ankommen; blubbernde Ereignisse später eingefügter Felder fängt die Wurzel. */
    root.querySelectorAll('.doku-entry-form-grid-v170 input:not([type=file]):not([type=hidden]),.doku-entry-form-grid-v170 select,.doku-entry-form-grid-v170 textarea').forEach(el=>{if(el.__fdWired)return;el.__fdWired=true;el.addEventListener('input',h);el.addEventListener('change',h)});
    const hr=ev=>{const t=ev.target;if(!t||t.__fdWired)return;if(t.type==='file'||t.id==='dokuPhotoInputV166')return;if(!t.closest||!t.closest('.doku-entry-form-grid-v170'))return;fdFormGeaendert(ev)};
    root.addEventListener('input',hr);root.addEventListener('change',hr);
  }
  function fdFormGeaendert(ev){
    const F=fdState.form;if(!F)return;
    const t=ev&&ev.target;
    if(t&&(t.type==='file'||t.id==='dokuPhotoInputV166'||t.id==='dokuLinkedContact'||t.closest?.('#fdKontaktAuswahl')))return;
    if(t?.id==='dokuFormCaseSelect'){
      F.kontaktLaden=null;F.kontaktZeilen=[];
      if(F.werte.contactLink||F.basis?.contactLink){fdKontaktEntfernen();toast('Fall gewechselt – bitte den passenden Kontakt neu auswählen.')}
      else{const box=document.getElementById('fdKontaktAuswahl');if(box)box.hidden=true;document.getElementById('fdKontaktButton')?.setAttribute('aria-expanded','false')}
    }
    if(t?.id==='dokuActorGroup'&&F.kontaktAuto)delete F.kontaktAuto.actorGroup;
    if(t?.id==='dokuActor'&&F.kontaktAuto)delete F.kontaktAuto.actor;
    F.werte=fdFormWerteLesen();
    F.dirty=true;
    fdFormZustandAktualisieren();
    if(fdState.excelFormOffen)fdExcelFormAktualisieren();
    if(F.mode==='neu')fdGhostAktualisieren();
    if(t&&t.closest){const fld=t.closest('.fd-fld.fd-soll-leer');if(fld&&String(t.value||'').trim())fld.classList.remove('fd-soll-leer')}
  }
  function fdFormZustandAktualisieren(){
    const F=fdState.form,root=fdFormRoot();if(!F||!root)return;
    const z=root.querySelector('.fd-form-zustand');if(z)z.textContent=fdFormZustandText(F,fdFormWerteAktuell(F));
  }
  function fdGhostAktualisieren(){
    const g=document.querySelector('#modalBody .fd-shell #dokuListBody .fd-row.ghost');if(!g)return;
    const b=fdBearbInfo();if(!b)return;
    const d=g.querySelector('.fd-row-date b'),s=g.querySelector('.fd-row-date small');
    if(d)d.textContent=fdDatumKurz(b.date);
    if(s)s.textContent=fdWochentagKurz(b.date);
  }
  /* Anlagen kommen über dokuAddPhotoFilesV166/dokuRemovePhotoV166 (→ dokuRenderPhotosV166) – dort eingehängt. */
  function fdFormAnlagenPruefen(){
    const F=fdState.form;if(!F)return;
    const sig=fdAnlSig();
    if(sig!==F.anlSig){F.dirty=true;fdFormZustandAktualisieren()}
    const n=(dokuPendingPhotosV166||[]).length,c=document.getElementById('fdAnlCount');if(c)c.textContent=n?' · '+n:'';
  }

  /* ---------- Schutzabfrage ---------- */
  function fdFrageHTML(){
    return '<div class="fd-frage" role="alertdialog" aria-label="Ungespeicherte Änderungen"><span>Ungespeicherte Änderungen – was soll passieren?</span><span class="frage-btns">'
      +'<button type="button" class="fd-btn primary" onclick="fdFrageAntwort(\'save\')">'+FD_I.check+'Speichern</button>'
      +'<button type="button" class="fd-btn quiet danger" onclick="fdFrageAntwort(\'verwerfen\')">Verwerfen</button>'
      +'<button type="button" class="fd-btn quiet" onclick="fdFrageAntwort(\'weiter\')">Weiter bearbeiten</button></span></div>';
  }
  function fdFormFrageAktualisieren(){
    const F=fdState.form,root=fdFormRoot();if(!root)return;
    const slot=root.querySelector('.fd-frage-slot');if(!slot)return;
    const offen=!!(F&&F.frage);
    slot.innerHTML=offen?fdFrageHTML():'';
    if(offen){
      try{slot.scrollIntoView({block:'nearest'})}catch(_e){}
      const b=slot.querySelector('button');if(b){try{b.focus({preventScroll:true})}catch(_e){}}
    }
  }
  window.fdFrageAntwort=async function(antwort){
    const F=fdState.form;if(!F)return;
    const p=F.pending;F.frage=false;F.pending=null;
    if(antwort==='weiter'){fdFormFrageAktualisieren();return}
    if(antwort==='verwerfen'){fdFormVerwerfen();if(p)fdFuehreAus(p);return}
    fdFormFrageAktualisieren();
    const ok=await fdFormSpeichern({ausFrage:true});
    if(ok&&p)fdFuehreAus(p);
  };
  /* Nachholen der abgefangenen Aktion (Beschreibung statt Klickziel, wie im Entwurf). */
  function fdFuehreAus(p){
    if(!p||!p.act)return;
    try{
      switch(p.act){
        case 'waehle':window.fdWaehle(p.idx);break;
        case 'edit':window.fdBearbeiten(p.idx);break;
        case 'neu':window.fdNeu();break;
        case 'del':window.fdLoeschen(p.idx);break;
        case 'schliessen':window.fdSchliessen();break;
        case 'open':window.openDokuEntryForm(p.caseId,p.index);break;
        case 'fallwechsel':{
          const sel=document.getElementById('dokuListCaseSelect'),v=String(p.caseId==null?'':p.caseId);
          if(sel&&[...sel.options].some(o=>o.value===v))sel.value=v;
          window.renderDokuList(p.caseId);break;
        }
        case 'zurueck':case 'reopen':if(!fdModulansichtOffen())window.openDocumentationView();break;
        default:break;
      }
    }catch(e){console.error(e)}
  }
  /* Hook für die P2-Aktionen (fdWaehle/fdBlaettern/fdNeu/fdBearbeiten/fdLoeschen/fdSchliessen) und fdRender (Fallwechsel):
     true = Schutzabfrage hat die Aktion abgefangen (sie wird nach der Antwort nachgeholt); false = kein Hindernis,
     ein unverändertes Formular wurde dabei still geschlossen. */
  window.__fdFormVerlassen=function(aktion){
    const F=fdFormBereinigen();if(!F)return false;
    if(F.dirty){F.frage=true;F.pending=aktion||null;fdFormFrageAktualisieren();return true}
    fdFormSchliessen({ohneRender:!!(aktion&&aktion.ohneRender)});
    return false;
  };

  /* ---------- Schließen, Abbrechen, Speichern ---------- */
  function fdFormSchliessen(opts){
    const o=opts||{},F=fdState.form;
    fdRecRelease();
    fdState.form=null;
    if(!F)return;
    if(F.behaelter==='inline'){
      if(fdMobilAktiv())fdState.mobilScreen=(F.mode==='edit'&&fdState.sel!=null)?'lesen':'liste';
      const shell=fdShell(),read=shell&&shell.querySelector('.fd-read');
      if(read&&read.querySelector('.doku-entry-form-shell-v170'))read.innerHTML='';
      fdState.leseSig=null;fdState.leseIdx=null;
      if(!o.ohneRender&&shell)fdRender(fdFallId());
    }
  }
  function fdFormVerwerfen(){
    const F=fdState.form;if(!F)return;
    const solo=F.behaelter==='solo';
    fdFormSchliessen();
    if(solo)window.openDocumentationView();
  }
  /* Abbrechen (× im Zustandsbalken, Fußleiste, Escape): bei Änderungen die Schutzabfrage, sonst zurück zur Leseansicht
     (Modul) bzw. zur Liste (eigener Dialog). Ein zweites Abbrechen bei offener Frage bedeutet „Weiter bearbeiten“. */
  window.fdFormAbbrechen=function(){
    const F=fdFormBereinigen();if(!F)return;
    if(F.frage){F.frage=false;F.pending=null;fdFormFrageAktualisieren();return}
    if(F.dirty){F.frage=true;F.pending=F.behaelter==='solo'?{act:'zurueck'}:null;fdFormFrageAktualisieren();return}
    fdFormVerwerfen();
  };
  window.__fdFormAbbrechen=window.fdFormAbbrechen;
  /* Speichern über saveDokuEntry (mit allen Wrappern). Datum und Kontaktart sind Soll-Felder: fehlen sie, hält der erste
     Klick einmal an und markiert die Felder; der zweite speichert trotzdem (kein harter Block – die Pflichtregel
     „Bereich, Themenfeld, Rohnotiz oder Anlage“ prüft saveDokuEntry selbst). Erfolg braucht die Bestätigung und den Abschluss dieses Formulars. */
  window.fdFormSpeichern=async function(opts){
    const o=opts||{},F=fdFormBereinigen();
    if(!F||F.speichert)return false;
    if(F.frage&&!o.ausFrage)return false;
    if(fdRecLaeuft()){toast('Die Aufnahme läuft noch – bitte zuerst beenden.');return false}
    if(!o.ausFrage&&!F.sollHinweis){
      const w=fdFormWerteLesen(),fehlt=[];
      if(!fdIstIso(w.date))fehlt.push('date');
      if(!String(w.contactType||'').trim())fehlt.push('contactType');
      if(fehlt.length){
        F.sollHinweis=true;
        const root=fdFormRoot();
        fehlt.forEach(k=>{const fld=root&&root.querySelector('.fd-fld[data-soll="'+k+'"]');if(fld)fld.classList.add('fd-soll-leer')});
        toast((fehlt.length>1?'Datum und Kontaktart sind':(fehlt[0]==='date'?'Das Datum ist':'Die Kontaktart ist'))+' noch leer – erneut „Speichern“ drücken, um trotzdem zu speichern.');
        const first=document.getElementById(fehlt[0]==='date'?'dokuDate':'dokuContactType');
        if(first){try{first.scrollIntoView({block:'center'})}catch(_e){}try{first.focus({preventScroll:true})}catch(_e){}}
        return false;
      }
    }
    const app=state,data=state.caseData,mode=window.__appMode,activeId=window.__activeServerCaseId,serial=fdState.formSerial;
    F.werte=fdFormWerteLesen();
    F.speichert=true;
    const btn=document.getElementById('fdFormSaveBtn');if(btn)btn.disabled=true;
    fdWrapperNeuAusrichten();
    let result;
    try{result=await window.saveDokuEntry()}
    catch(e){console.error(e);toast('Dokumentation konnte nicht gespeichert werden. Bitte erneut versuchen.')}
    finally{if(fdState.form===F){F.speichert=false;if(btn&&btn===document.getElementById('fdFormSaveBtn'))btn.disabled=false}}
    return result?.ok===true&&result.formClosed===true&&!fdState.form&&fdState.formSerial===serial&&state===app&&state.caseData===data&&window.__appMode===mode&&window.__activeServerCaseId===activeId;
  };

  /* ---------- Einordnung wie zuletzt bei diesem Gegenüber ---------- */
  window.fdWieZuletzt=function(){
    const F=fdState.form;if(!F)return;
    const actorEl=document.getElementById('dokuActor'),actor=String((actorEl&&actorEl.value)||'').trim();
    if(!actor){toast('Bitte zuerst das Gegenüber eintragen.');if(actorEl){try{actorEl.focus()}catch(_e){}}return}
    const caseId=document.getElementById('dokuFormCaseSelect')?.value||dokuEditingCaseIdV161;
    const target=dokuTargetV161(caseId);if(!target)return;
    const key=actor.toLowerCase(),eigen=F.mode==='edit'?F.idx:-1;
    const kandidaten=(target.caseData.documentationEntries||[]).map((e,i)=>({e,i})).filter(o=>o.e&&o.i!==eigen&&String(o.e.actor||'').trim().toLowerCase()===key);
    if(!kandidaten.length){toast('Kein früherer Eintrag mit diesem Gegenüber gefunden.');return}
    kandidaten.sort((a,b)=>{const ka=fdSortKey(a.e),kb=fdSortKey(b.e);if(ka!==kb)return ka<kb?1:-1;return b.i-a.i});
    const q=kandidaten[0].e;let n=0;
    [['dokuActorGroup',q.actorGroup],['dokuType',q.type],['dokuDetail',q.detail]].forEach(([id,v])=>{
      const el=document.getElementById(id);if(!el||!v)return;
      el.value=String(v);n++;try{el.dispatchEvent(new Event('input',{bubbles:true}))}catch(_e){}
    });
    toast(n?'Einordnung wie zuletzt bei „'+actor+'“ übernommen – bitte prüfen.':'Der jüngste Eintrag mit diesem Gegenüber trägt keine Einordnung.');
  };

  /* ---------- Anlagen: Foto, Datei, Aufnahme ---------- */
  /* Foto: Bildauswahl; auf Mobilgeräten öffnet capture="environment" die Kamera. Das Feld ist das bestehende
     #dokuPhotoInputV166 (onchange → dokuAddPhotoFilesV166); accept/capture werden nur für diesen Klick gesetzt. */
  window.fdFormFoto=function(){
    const inp=document.getElementById('dokuPhotoInputV166');if(!inp)return;
    const accept=inp.getAttribute('accept');
    inp.setAttribute('accept','image/*');
    if(fdIstMobil())inp.setAttribute('capture','environment');else inp.removeAttribute('capture');
    try{inp.click()}catch(_e){}
    setTimeout(()=>{if(accept!=null)inp.setAttribute('accept',accept);inp.removeAttribute('capture')},1500);
  };
  window.fdFormDatei=function(){
    const inp=document.getElementById('dokuPhotoInputV166');if(!inp)return;
    inp.removeAttribute('capture');
    try{inp.click()}catch(_e){}
  };
  /* Sprachnotiz per MediaRecorder nach dem Muster der Fallübersicht (recorderStart): Start/Stopp am selben Knopf,
     Ergebnis Sprachnotiz.<ext> → dokuAddPhotoFilesV166({files:[file]}). Ohne MediaRecorder oder außerhalb des
     Online-Modus (lokal nur Bilder, Außendienst ohne Audio) bleibt der Knopf deaktiviert mit Hinweis. */
  let fdRec={media:null,stream:null,chunks:[],timer:null,startedAt:0,busy:false};
  function fdRecMoeglich(){return !!(navigator.mediaDevices&&typeof navigator.mediaDevices.getUserMedia==='function'&&typeof MediaRecorder!=='undefined')}
  function fdRecHinweis(){
    if(!fdRecMoeglich())return 'Sprachaufnahme wird von diesem Browser nicht unterstützt.';
    const mode=dokuAttachmentModeV168();
    if(mode==='lokal')return 'Sprachaufnahmen sind nur im Online-Modus möglich – lokal werden nur Bilder gespeichert.';
    if(mode==='aussendienst')return 'Im Außendienst-Paket sind keine Sprachaufnahmen möglich.';
    return '';
  }
  function fdRecLaeuft(){return !!(fdRec.media&&fdRec.media.state==='recording')}
  function fdRecUhr(){const s=fdRec.startedAt?Math.max(0,Math.floor((Date.now()-fdRec.startedAt)/1000)):0;return fdPad2(Math.floor(s/60))+':'+fdPad2(s%60)}
  function fdRecKnopf(){
    const b=document.getElementById('fdRecBtn');if(!b)return;
    const an=fdRecLaeuft();
    b.classList.toggle('rec',an);
    b.innerHTML=an?'<i></i><span>Stopp · '+fdRecUhr()+'</span>':FD_I.mic+'<span>Aufnahme</span>';
    b.title=an?'Aufnahme beenden und als Sprachnotiz anhängen':'Sprachnotiz aufnehmen';
    b.setAttribute('aria-pressed',an?'true':'false');
  }
  function fdRecRelease(){
    try{if(fdRec.media&&fdRec.media.state!=='inactive'){fdRec.media.onstop=null;fdRec.media.stop()}}catch(_e){}
    try{if(fdRec.stream)fdRec.stream.getTracks().forEach(t=>{try{t.stop()}catch(_e){}})}catch(_e){}
    if(fdRec.timer){clearInterval(fdRec.timer);fdRec.timer=null}
    fdRec.media=null;fdRec.stream=null;fdRec.chunks=[];fdRec.startedAt=0;fdRec.busy=false;
    fdRecKnopf();
  }
  window.fdRecToggle=async function(){
    if(fdRec.busy)return;
    if(fdRecLaeuft()){fdRec.busy=true;try{fdRec.media.stop()}catch(_e){fdRecRelease()}return}
    const hinweis=fdRecHinweis();if(hinweis){toast(hinweis);return}
    fdRec.busy=true;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!fdState.form||!document.getElementById('fdRecBtn')){stream.getTracks().forEach(t=>{try{t.stop()}catch(_e){}});fdRec.busy=false;return}
      const candidates=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'];
      const mime=candidates.find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
      const media=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
      fdRec.stream=stream;fdRec.chunks=[];fdRec.media=media;fdRec.startedAt=Date.now();
      media.ondataavailable=ev=>{if(ev.data&&ev.data.size)fdRec.chunks.push(ev.data)};
      media.onerror=()=>{toast('Die Sprachaufnahme wurde unterbrochen.');fdRecRelease()};
      media.onstop=async()=>{
        const actual=media.mimeType||mime||'audio/webm';
        const blob=new Blob(fdRec.chunks,{type:actual});
        const ext=/mp4|m4a/i.test(actual)?'m4a':(/ogg/i.test(actual)?'ogg':'webm');
        const dauer=fdRecUhr();
        try{if(fdRec.stream)fdRec.stream.getTracks().forEach(t=>{try{t.stop()}catch(_e){}})}catch(_e){}
        if(fdRec.timer){clearInterval(fdRec.timer);fdRec.timer=null}
        fdRec.media=null;fdRec.stream=null;fdRec.chunks=[];fdRec.startedAt=0;fdRec.busy=false;
        fdRecKnopf();
        if(!blob.size){toast('Die Aufnahme war leer.');return}
        if(!fdState.form)return;
        const file=new File([blob],'Sprachnotiz.'+ext,{type:actual,lastModified:Date.now()});
        try{await window.dokuAddPhotoFilesV166({files:[file],value:''});toast('Sprachnotiz ('+dauer+') angehängt.')}
        catch(e){console.error(e);toast('Die Sprachnotiz konnte nicht angehängt werden.')}
      };
      media.start(500);
      fdRec.busy=false;fdRecKnopf();
      fdRec.timer=setInterval(fdRecKnopf,500);
    }catch(e){fdRecRelease();toast((e&&e.message)||'Mikrofon konnte nicht geöffnet werden.')}
  };

  /* ===================================================================================
     Falldokumentation – Mobil-Ebenen (P4, 09/2026, Entwurf 1 „Mobil“). Unter
     html.mobile-online-active (Telefon, ≤ 1024 px) zeigt dieselbe Wurzel .fd-shell eine
     Spalte mit vier Ebenen, gesteuert über Zustandsklassen an der Wurzel:
       fd-mobil-liste  Kopf (.fd-m-top: Titel · Fallname · Suche/Kalender/Filter mit Zähler),
                       Wochenstreifen (.fd-strip, „Monat“ klappt das Raster aus), aktive Chips,
                       „n von m“ + Sortierung, der Scroller #dokuListBody.doku-mobile-scroll-v170
                       (einziger Vollhöhen-Scroller, unten 84 px Polster) und der runde „+“ (.fd-fab);
       fd-mobil-lesen  Kopf mit Zurück-Pfeil und ‹ ›, Leseansicht wie am Schreibtisch, Aktionsleiste
                       unten (.fd-m-bar: Bearbeiten · PDF · Anlagen · Löschen);
       fd-mobil-form   das Bauteil-Formular (P3) in .fd-read, Zustandsbalken als Kopf mit Zurück-Pfeil
                       (Schutzabfrage über fdFormAbbrechen), einspaltig, Felder 44 px, Fußleiste statisch;
       fd-m-sheet      Filterblatt (.fd-sheet) von unten mit denselben Chips und Feldern; die Felder
                       (#dokuFilterYear …) stehen dann NUR im Blatt (Schiene leer), sonst NUR in der
                       (mobil ausgeblendeten) Schiene – so liest dokuFilterControlV162 immer genau ein Feld.
     Weitere Klassen: fd-m-suche (Suchzeile = .fd-head mit #dokuFilterSearch), fd-m-strip-aus
     (Wochenstreifen eingeklappt), fd-m-fall-offen (Fallwechsler-Zeile sichtbar).
     Zustand in fdState: mobilScreen ('liste'|'lesen'|'form'), sheet, mSuche, mStrip, mKal
     ('woche'|'monat'), weekRef (ISO des Wochenankers). Am Schreibtisch bleiben die Behälter leer
     und ohne Zustandsklassen; die Desktop-Regeln verstecken sie (mailx-style), die Mobilregeln
     stehen in mobile-phone-curation-v2, die Dunkelregeln in dark-documentation-surfaces-v1.
     =================================================================================== */
  FD_I.back=fdSvg('<path d="M19 12H5M11 18l-6-6 6-6"></path>');
  FD_I.filter=fdSvg('<path d="M3 5h18l-7 8v6l-4 2v-8z"></path>');
  /* Mobil-Ebenen gelten genau dann, wenn auch die Mobilregeln gelten (html.mobile-online-active). */
  function fdMobilAktiv(){try{return document.documentElement.classList.contains('mobile-online-active')}catch(_e){return false}}
  /* Aufgelöste Ebene: offenes Inline-Formular → 'form'; 'lesen' nur mit gewähltem Eintrag; sonst 'liste'. */
  function fdMobilScreen(){
    const F=fdState.form;
    if(F&&F.behaelter==='inline'&&fdFormRoot())return 'form';
    if(fdState.mobilScreen==='lesen'&&fdState.sel!=null)return 'lesen';
    return 'liste';
  }
  function fdWeekRef(f){const d=fdState.weekRef;if(fdIstIso(d))return d;if(f&&fdIstIso(f.day))return f.day;return fdHeute()}
  function fdMobilFallName(caseId){
    const sel=document.getElementById('dokuListCaseSelect');
    const o=sel&&sel.options[sel.selectedIndex];
    if(o&&o.textContent)return String(o.textContent).trim();
    const t=dokuTargetV161(caseId);return (t&&t.label)||'';
  }
  /* Wochenstreifen: ‹ Mo–So › mit Punkten, hohlen Punkten (geplant, Zukunft) und grünem Ring (persönlicher
     Kontakt) – dieselbe Basis wie der Monatskalender (alle Filter außer dem Tag). */
  function fdWocheHTML(caseId,f){
    const ref=fdDateAusIso(fdWeekRef(f))||new Date(),mo=new Date(ref);mo.setDate(ref.getDate()-((ref.getDay()+6)%7));
    const heute=fdHeute(),basis=dokuFilteredEntriesV166(caseId,{ohneTag:true}).list,perDay={};
    basis.forEach(e=>{const iso=fdIso(e);if(!iso)return;const p=perDay[iso]=perDay[iso]||{n:0,pers:false};p.n++;if(fdIstPers(e))p.pers=true});
    let cells='';
    for(let i=0;i<7;i++){
      const x=new Date(mo);x.setDate(mo.getDate()+i);
      const s=fdIsoAusDate(x),info=perDay[s],aktiv=f.day===s;
      const cls=['fd-wd',info?'hat':'',s===heute?'heute':'',aktiv?'aktiv':'',info&&info.pers?'pers':'',info&&s>heute?'zukunft':''].filter(Boolean).join(' ');
      cells+='<button type="button" class="'+cls+'" data-day="'+s+'" onclick="fdSetTag(\''+s+'\')" aria-pressed="'+(aktiv?'true':'false')+'" aria-label="'+fdDatumDE(s)+(info?', '+info.n+' '+fdEintragWort(info.n)+(s>heute?' geplant':''):'')+'"><small>'+FD_TAGE_K[x.getDay()]+'</small><b>'+x.getDate()+'</b><span class="fd-cal-dots">'+(info?'<i></i>'.repeat(Math.min(info.n,3)):'')+'</span></button>';
    }
    const so=new Date(mo);so.setDate(mo.getDate()+6);
    const spanne=mo.getDate()+'.'+(mo.getMonth()!==so.getMonth()?' '+FD_MONATE[mo.getMonth()].slice(0,3)+'.':'')+' – '+so.getDate()+'. '+FD_MONATE[so.getMonth()].slice(0,3)+'. '+so.getFullYear();
    return '<div class="fd-week"><button type="button" class="fd-ib" onclick="fdMobilWoche(-1)" aria-label="Vorwoche">'+FD_I.left+'</button>'+cells+'<button type="button" class="fd-ib" onclick="fdMobilWoche(1)" aria-label="Folgewoche">'+FD_I.right+'</button></div>'
      +'<div class="fd-strip-foot"><span>'+esc(spanne)+'</span><span><button type="button" class="fd-link" onclick="fdHeuteWaehlen()">Heute</button> · <button type="button" class="fd-link" onclick="fdMobilKal(\'monat\')">Monat</button></span></div>';
  }
  function fdStripHTML(caseId,f){
    if(fdState.mKal==='monat'){
      /* Der Fuß des Rasters (.fd-cal-foot) ist im Streifen ausgeblendet; die Streifen-Fußzeile trägt Zähler, Heute und Woche. */
      const ym=fdAktMonat(),n=dokuFilteredEntriesV166(caseId,{ohneTag:true}).list.filter(e=>fdGruppenKey(e)===ym).length;
      return fdKalenderHTML(caseId,f,true)+'<div class="fd-strip-foot"><span>'+n+' '+fdEintragWort(n)+' im Monat</span><span><button type="button" class="fd-link" onclick="fdHeuteWaehlen()">Heute</button> · <button type="button" class="fd-link" onclick="fdMobilKal(\'woche\')">Woche</button></span></div>';
    }
    return fdWocheHTML(caseId,f);
  }
  function fdMobilTopHTML(caseId,screen,list,pos,f){
    const l=fdLabels();
    if(screen==='lesen'){
      const n=list.length;
      return '<button type="button" class="fd-ib" onclick="fdMobilZurueck()" aria-label="Zurück zur Liste">'+FD_I.back+'</button><h4>'+esc(l.eintrag)+'<small>'+(pos>=0?(pos+1)+' von '+n:'')+'</small></h4>'
        +'<button type="button" class="fd-ib" onclick="fdBlaettern(-1)" aria-label="Voriger Eintrag"'+(pos>0?'':' disabled')+'>'+FD_I.left+'</button>'
        +'<button type="button" class="fd-ib" onclick="fdBlaettern(1)" aria-label="Nächster Eintrag"'+(pos>=0&&pos<n-1?'':' disabled')+'>'+FD_I.right+'</button>';
    }
    const stand=fdExcelStand(caseId),n=fdAktiveFilter(f).length;
    return '<h4>'+esc(l.modul)+'<button type="button" class="fd-m-fall" onclick="fdMobilFallwechsel()" title="Fall wechseln">'+esc(fdMobilFallName(caseId))+(stand.aktiv&&stand.offen?' · Excel offen':'')+'</button></h4>'
      +'<button type="button" class="fd-ib" onclick="fdMobilSuche()" aria-label="Suche" aria-pressed="'+(fdState.mSuche?'true':'false')+'">'+FD_I.search+'</button>'
      +'<button type="button" class="fd-ib" onclick="fdMobilStrip()" aria-label="Kalender" aria-pressed="'+(fdState.mStrip!==false?'true':'false')+'">'+FD_I.cal+'</button>'
      +'<button type="button" class="fd-ib" onclick="fdMobilSheet(true)" aria-label="Filter'+(n?' ('+n+' aktiv)':'')+'">'+FD_I.filter+(n?'<span class="badge">'+n+'</span>':'')+'</button>';
  }
  function fdMobilBarHTML(caseId,e){
    const a=dokuJsArgV166(caseId||''),idx=e.__idx,l=fdLabels();
    return '<button type="button" onclick="fdBearbeiten('+idx+')">'+FD_I.edit+'Bearbeiten</button>'
      +'<button type="button" onclick="dokuExportEntryPdfV166('+a+','+idx+')">'+FD_I.pdf+'PDF</button>'
      +(fdHatAnlagen(e)?'<button type="button" onclick="dokuDownloadEntryPhotosZipV166('+a+','+idx+')">'+FD_I.zip+esc(l.anlagen)+'</button>':'')
      +'<button type="button" class="danger" onclick="fdLoeschen('+idx+')">'+FD_I.trash+'Löschen</button>';
  }
  function fdMobilSheetHTML(caseId,all,f,n){
    return '<div class="fd-sheet" onclick="if(event.target===this)fdMobilSheet(false)"><div class="fd-sheet-in mobile-ui-sheet" role="dialog" aria-modal="true" aria-label="Filter"><div class="grab"></div>'
      +'<h5>Filter <button type="button" class="fd-link" onclick="dokuResetFiltersV162()">zurücksetzen</button></h5>'
      +'<div class="mobile-ui-body">'+fdFilterFelderHTML(caseId,all,f)+'</div>'
      +'<div class="fd-sheet-act"><button type="button" class="fd-btn primary" onclick="fdMobilSheet(false)">Anwenden · '+n+' '+fdEintragWort(n)+'</button></div></div></div>';
  }
  /* Zustandsklassen und Mobil-Behälter nachziehen; wird am Ende jedes fdRender/fdRenderAuswahl gerufen.
     Am Schreibtisch werden die Behälter geleert und die Klassen entfernt. */
  function fdRenderMobil(shell,caseId,list,all,f){
    if(!shell)return;
    const top=shell.querySelector('.fd-m-top'),strip=shell.querySelector('.fd-strip'),bar=shell.querySelector('.fd-m-bar'),slot=shell.querySelector('.fd-sheet-slot');
    const mobil=fdMobilAktiv(),screen=mobil?fdMobilScreen():'liste';
    shell.classList.toggle('fd-mobil-liste',mobil&&screen==='liste');
    shell.classList.toggle('fd-mobil-lesen',mobil&&screen==='lesen');
    shell.classList.toggle('fd-mobil-form',mobil&&screen==='form');
    shell.classList.toggle('fd-m-suche',mobil&&!!fdState.mSuche);
    shell.classList.toggle('fd-m-strip-aus',mobil&&fdState.mStrip===false);
    shell.classList.toggle('fd-m-sheet',mobil&&!!fdState.sheet);
    if(!mobil){[top,strip,bar,slot].forEach(el=>{if(el&&el.firstChild)el.innerHTML=''});shell.classList.remove('fd-m-fall-offen');return}
    list=list||[];all=all||[];f=f||dokuFilterStateV162;
    const pos=list.findIndex(e=>e.__idx===fdState.sel),e=pos>=0?list[pos]:null;
    if(top)top.innerHTML=screen==='form'?'':fdMobilTopHTML(caseId,screen,list,pos,f);
    if(strip)strip.innerHTML=(screen==='liste'&&fdState.mStrip!==false)?fdStripHTML(caseId,f):'';
    if(bar)bar.innerHTML=(screen==='lesen'&&e)?fdMobilBarHTML(caseId,e):'';
    if(slot){
      const alt=slot.querySelector('.fd-sheet-in .mobile-ui-body'),scroll=alt?alt.scrollTop:0;
      slot.innerHTML=fdState.sheet?fdMobilSheetHTML(caseId,all,f,list.length):'';
      const neu=slot.querySelector('.fd-sheet-in .mobile-ui-body');if(neu&&scroll)neu.scrollTop=scroll;
    }
    window.__mobileUI?.adoptDocumentation(shell);
  }
  function fdMobilNeuzeichnen(){
    const shell=fdShell();if(!shell)return;
    const caseId=fdFallId(),d=dokuFilteredEntriesV166(caseId);
    fdRenderMobil(shell,caseId,d.list,d.all,dokuFilterStateV162);
  }
  /* ---------- Aktionen der Mobil-Ebenen ---------- */
  window.fdMobilExport=function(){
    const ui=window.__mobileUI;if(!ui)return;
    ui.openSheet('Exportieren',content=>{
      content.innerHTML=fdExportMenuHTML(fdFallId());
      content.querySelector('.menu-list').className='mobile-ui-list';
      content.querySelectorAll('button').forEach(button=>{button.classList.add('mobile-ui-row');button.addEventListener('click',()=>ui.closeSheet(),true)});
    });
  };
  window.fdMobilZurueck=function(){
    if(fdState.form&&fdFormInline()){window.fdFormAbbrechen();return}
    fdState.mobilScreen='liste';fdState.lb=null;
    fdMobilNeuzeichnen();
    const row=document.querySelector('#modalBody .fd-shell .fd-row.is-sel');
    if(row&&row.scrollIntoView){try{row.scrollIntoView({block:'nearest'})}catch(_e){}}
  };
  /* Suche ein-/ausklappen; beim Zuklappen wird eine gesetzte Suche gelöst (wie im Entwurf). */
  window.fdMobilSuche=function(force){
    const an=typeof force==='boolean'?force:!fdState.mSuche;
    fdState.mSuche=an;
    if(!an&&dokuFilterStateV162.query){window.fdLoeseFilter('query');return}
    fdMobilNeuzeichnen();
    if(an){const inp=document.getElementById('dokuFilterSearch');if(inp){try{inp.focus({preventScroll:true})}catch(_e){try{inp.focus()}catch(_e2){}}}}
  };
  window.fdMobilStrip=function(){fdState.mStrip=fdState.mStrip===false;fdMobilNeuzeichnen()};
  window.fdMobilKal=function(modus){
    fdState.mKal=modus==='monat'?'monat':'woche';
    if(fdState.mKal==='monat')fdState.month=fdMonatVon(dokuFilterStateV162.day)||fdMonatVon(fdWeekRef(dokuFilterStateV162));
    fdMobilNeuzeichnen();
  };
  window.fdMobilWoche=function(delta){
    const x=fdDateAusIso(fdWeekRef(dokuFilterStateV162))||new Date();
    x.setDate(x.getDate()+7*Number(delta||0));
    fdState.weekRef=fdIsoAusDate(x);
    fdMobilNeuzeichnen();
  };
  /* Filterblatt öffnen/schließen: die Felder wandern zwischen Blatt und Schiene, daher volles Neuzeichnen. */
  window.fdMobilSheet=function(offen){
    fdState.sheet=!!offen;
    if(!fdRender(fdFallId()))fdMobilNeuzeichnen();
  };
  /* Fallwechsel am Telefon: der Fallwechsler (#dokuListCaseSelect) sitzt in der ausgeblendeten Kopfzeile; die
     Zeile wird eingeblendet und – wo der Browser es erlaubt – die Auswahl direkt geöffnet. */
  window.fdMobilFallwechsel=function(){
    const sel=document.getElementById('dokuListCaseSelect'),shell=fdShell();if(!sel||!shell)return;
    if(sel.options.length<2){toast('Es ist nur dieser Fall verfügbar.');return}
    const war=shell.classList.contains('fd-m-fall-offen');
    shell.classList.toggle('fd-m-fall-offen',!war);
    if(war)return;
    if(typeof sel.showPicker==='function'){try{sel.showPicker();return}catch(_e){}}
    try{sel.focus()}catch(_e){}
  };

  /* Wird der Dialog auf anderem Weg geschlossen (closeModal aus einem Fremdmodul), bleibt weder Formularzustand noch
     ein offenes Mikrofon zurück. */
  (function(){
    const m=document.getElementById('modal');if(!m||typeof MutationObserver==='undefined')return;
    new MutationObserver(()=>{
      if(!m.classList.contains('hidden'))return;
      if(fdRec.stream||fdRec.media)fdRecRelease();
      if(fdState.form)fdState.form=null;
    }).observe(m,{attributes:true,attributeFilter:['class']});
  })();
})();
