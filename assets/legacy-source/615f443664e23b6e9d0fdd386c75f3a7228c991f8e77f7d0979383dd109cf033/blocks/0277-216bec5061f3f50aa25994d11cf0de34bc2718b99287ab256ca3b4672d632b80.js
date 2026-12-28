
/* Version 1.61 – Falldokumentation: liest den KOMPLETTEN bestehenden Betreuungsverlauf (nicht
   nur app-erzeugte Versandzeilen) in state.caseData.documentationEntries, erlaubt freies
   Anlegen/Bearbeiten/Löschen und schreibt eine neue Spalte H "Notizen" zurück. Rückwärts-
   kompatibel: der bestehende Versand-Export (Spalten A-G) bleibt unverändert erhalten, diese
   Erweiterung fügt nur eine zusätzliche Spalte und einen zusätzlichen, unabhängigen
   Schreib-Durchlauf hinzu. */
(function(){
  'use strict';

  /* ===== Lesen: kompletter Betreuungsverlauf -> state.caseData.documentationEntries ===== */
  const oldExtractMasterDokuV161=window.extractMaster||extractMaster;
  window.extractMaster=function(master,history,assets,life,reporting){
    oldExtractMasterDokuV161(master,history,assets,life,reporting);
    const d=state.caseData;
    d.documentationEntries=[];
    if(!Array.isArray(history)||!history.length)return;
    const h=XLSX.header(history,['Vorgangsart']);
    if(!h)return;
    const idx=(...aliases)=>{for(const a of aliases){const i=h.norm.indexOf(norm(a));if(i>=0)return i}return-1};
    const iYear=idx('Datum','Jahr'),iGroup=idx('Akteursgruppe','Akteursgruppe (das Gegenüber)'),iActor=idx('Akteursdetails','Akteursdetails (das Gegenüber)'),
      iType=idx('Vorgangsart'),iDetail=idx('Vorgangsdetails'),iFree=idx('weitere Vorgangsdetails (Freifeld)','Freifeld'),
      iContact=idx('Kontaktart','Kontaktart (Kontakt über…)'),iNote=idx('Notizen');
    for(let r=h.r+1;r<history.length;r++){
      const row=history[r]||[];
      const get=i=>i>=0?String(row[i]??'').trim():'';
      const _dv=get(iYear);const entry={row:r+1,year:(/(\d{4})$/.exec(_dv)||[])[1]||'',date:(/^\d{2}\.\d{2}\.\d{4}$/.test(_dv)?_dv:''),actorGroup:get(iGroup),actor:get(iActor),type:get(iType),detail:get(iDetail),freeDetail:get(iFree),contactType:get(iContact),note:get(iNote)};
      if(!Object.keys(entry).some(k=>k!=='row'&&entry[k]))continue;
      d.documentationEntries.push(entry);
    }
  };
  try{extractMaster=window.extractMaster}catch(_e){}

  const oldNormalizeStateDokuV161=window.normalizeState;
  if(typeof oldNormalizeStateDokuV161==='function'){
    window.normalizeState=function(){
      const r=oldNormalizeStateDokuV161.apply(this,arguments);
      if(state?.caseData&&!Array.isArray(state.caseData.documentationEntries))state.caseData.documentationEntries=[];
      return r;
    };
    try{normalizeState=window.normalizeState}catch(_e){}
  }

  /* ===== Gemeinsame Schnittstelle fuer automatisch erzeugte Falldokumentation =====
     Modul + genaue Quell-ID + Aktion ordnen bestaetigte Eintraege derselben Quelle zu:
     wiederholtes Speichern aktualisiert denselben Datensatz, ein Statuswechsel (z. B.
     Aufgabe geplant -> erledigt) darf dagegen bewusst einen zweiten Eintrag erzeugen. */
  function autoDokuNormV168(v){
    return String(v==null?'':v).toLowerCase().replace(/\s*\([^)]*\)\s*$/,'').replace(/[^a-z0-9äöüß]+/g,' ').trim();
  }
  function autoDokuTodayV168(){
    const d=new Date(),p=n=>String(n).padStart(2,'0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
  }
  function autoDokuTargetV168(caseId,caseLabel){
    const online=window.__appMode==='online',active=String(online?window.__activeServerCaseId||'':window.caseIdentityOf?.(state)||'');
    const requested=String(caseId||'').trim(),label=String(caseLabel||'').trim().toLowerCase(),candidates=new Map();
    const registry=Array.isArray(window.caseRegistry)?window.caseRegistry:[];
    if(online){
      for(const [id,cached] of window.__onlineCaseCache?.entries?.()||[])candidates.set(String(id),{caseData:cached?.data,isActive:false,serverCaseId:String(id),caseId:String(id),label:cached?.label||''});
    }else{
      for(const e of registry)if(e?.id)candidates.set(String(e.id),{caseData:e.state?.caseData,stateObj:e.state,isActive:false,serverCaseId:'',caseId:String(e.id),label:e.label||'',registryEntry:e});
    }
    if(active)candidates.set(active,{caseData:state.caseData,stateObj:state,isActive:true,serverCaseId:online?active:'',caseId:active,label:String(window.caseLabelOf?.(state)||candidates.get(active)?.label||'')});
    const hits=requested?(candidates.has(requested)?[candidates.get(requested)]:[]):label?[...candidates.values()].filter(e=>String(e.label).trim().toLowerCase()===label):(candidates.has(active)?[candidates.get(active)]:[]);
    if(hits.length>1)throw new Error('Der Dokumentationsfall ist mehrdeutig. Bitte eine eindeutige Fallkennung wählen.');
    if(!hits.length)return null;
    const target=hits[0],cd=target.caseData,list=cd?.documentationEntries;
    if(!online&&(registry.filter(e=>String(e?.id||'')===target.caseId).length>1||String(window.caseIdentityOf?.(target.stateObj)||'')!==target.caseId))throw new Error('Der lokale Dokumentationsfall ist nicht eindeutig.');
    if(!cd||typeof cd!=='object'||Array.isArray(cd)||list!==undefined&&(!Array.isArray(list)||list.some(e=>!e||typeof e!=='object'||Array.isArray(e))))throw new Error('Der Dokumentationsbestand fehlt oder ist beschädigt.');
    return target;
  }
  function autoDokuPresetV168(sourceModule,action,p){
    const mod=String(sourceModule||'').toLowerCase(),act=String(action||'').toLowerCase();
    const planned=act==='planned'||act==='created'||act==='angelegt'||act==='noted';
    const title=String(p.title||p.subject||p.matter||'').trim();
    const dateText=p.dueDate?`Fällig am ${String(p.dueDate).slice(0,10)}.`:(p.startAt?`Termin am ${String(p.startAt).slice(0,16).replace('T',' ')}.`:'');
    const note=String(p.description||p.note||'').trim();
    const place=String(p.location||'').trim();
    const amount=Number(p.amount);
    const amountText=Number.isFinite(amount)&&amount>0?amount.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €':'';
    const base={
      actorGroup:'Büroorganisation / interne Bearbeitung',actor:'Betreuungsbüro / Sachbearbeitung',
      type:'Büroorganisation / interne Bearbeitung',detail:'Sonstiger Vorgang',
      contactType:'Aktenvermerk / intern',freeDetail:[title,dateText,place&&`Ort: ${place}.`,note].filter(Boolean).join(' – '),
      isPlanning:planned
    };
    if(mod==='task'||mod==='aufgabe'){
      base.detail=planned?'Aufgabe angelegt':'Aufgabe erledigt';
      base.freeDetail=[`Aufgabe: ${title||'(ohne Titel)'}`,dateText,note].filter(Boolean).join(' – ');
    }else if(mod==='deadline'||mod==='frist'){
      base.detail=planned?'Frist notiert':(p.completionDetail||'Frist erledigt');
      base.type=planned?'Büroorganisation / interne Bearbeitung':'Anträge, Verfahren & Rechtliches';
      base.freeDetail=[`Frist: ${title||'(ohne Titel)'}`,dateText,p.institution&&`Gegenüber: ${p.institution}.`,note].filter(Boolean).join(' – ');
    }else if(mod==='calendar'||mod==='kalender'){
      base.detail=planned?'Kalendereintrag angelegt':'Kalendereintrag verstrichen';
      base.type='Kommunikation & Kontakt';
      base.contactType=/gericht/i.test(title+' '+place)?'Gerichtstermin':(/behörde|amt|jobcenter|kasse/i.test(title+' '+place)?'Behördentermin':'Aktenvermerk / intern');
      base.freeDetail=[`Termin: ${title||'(ohne Titel)'}`,dateText,place&&`Ort: ${place}.`,note].filter(Boolean).join(' – ');
    }else if(mod==='approval'||mod==='genehmigung'){
      base.actorGroup='Gerichte, Betreuungsbehörden & Justiz';base.actor='Betreuungsgericht (Amtsgericht)';
      base.type='Anträge, Verfahren & Rechtliches';base.detail=planned?'Genehmigung angelegt':'Genehmigung bearbeitet';
      base.freeDetail=[`Genehmigungsvorgang: ${title||'(ohne Bezeichnung)'}`,p.status&&`Status: ${p.status}.`,note].filter(Boolean).join(' – ');
    }else if(mod==='transfer'||mod==='ueberweisung'||mod==='überweisung'){
      base.actorGroup='Finanzen, Vermögen & Schulden';base.actor=p.actor||'Inkassounternehmen / Gläubiger';
      base.type='Finanzen, Vermögen & Schulden';base.detail=planned?'Überweisung angelegt':'Zahlung veranlasst';base.isPlanning=planned;
      base.freeDetail=[`Überweisung${amountText?' über '+amountText:''}`,p.recipient&&`an ${p.recipient}`,p.date&&`Ausführung: ${String(p.date).slice(0,10)}`,p.purpose&&`Verwendungszweck: ${p.purpose}`,p.category&&`Kategorie: ${p.category}`].filter(Boolean).join(' – ');
    }else if(mod==='cash'||mod==='handkasse'){
      base.actorGroup='Finanzen, Vermögen & Schulden';base.actor=p.recipient||'Betreute Person';
      base.type='Finanzen, Vermögen & Schulden';base.detail=p.type==='einnahme'?'Bareinzahlung gebucht':'Barauszahlung gebucht';base.isPlanning=false;
      base.freeDetail=[p.type==='einnahme'?'Bareinzahlung':'Barauszahlung',amountText,p.purpose,p.category].filter(Boolean).join(' – ');
    }else if(mod==='mail'||mod==='email'){
      base.actorGroup=p.actorGroup||'Sonstige Akteure';base.actor=p.actor||p.recipient||'Sonstige';
      base.type='Kommunikation & Kontakt';base.detail='E-Mail gesendet';base.contactType='Schriftlich (E-Mail)';base.isPlanning=false;
      base.freeDetail=[p.recipient&&`An: ${p.recipient}`,title&&`Betreff: ${title}`,note].filter(Boolean).join(' – ');
    }
    return Object.assign(base,p.entry||{});
  }
  function autoDokuIdentityV168(mod,id,action){return JSON.stringify([String(mod).trim().toLowerCase(),String(id).trim(),String(action).trim().toLowerCase()]);}
  function autoDokuMatchesV168(entry,mod,id,action){
    const meta=entry?._autoDoku;if(!meta||typeof meta!=='object')return false;
    const legacy=[mod,id,action].map(v=>String(v).trim().toLowerCase()).join(':'),wanted=autoDokuIdentityV168(mod,id,action);
    const complete=['sourceModule','sourceId','action'].every(k=>typeof meta[k]==='string'&&meta[k].trim());
    const identity=complete?autoDokuIdentityV168(meta.sourceModule,meta.sourceId,meta.action):'';
    if(meta.key!==legacy&&identity!==wanted)return false;
    if(!complete||meta.key!==[meta.sourceModule,meta.sourceId,meta.action].map(v=>v.trim().toLowerCase()).join(':'))throw new Error('Historischer Quellverweis ist unvollständig oder widersprüchlich. Bitte den Bestand abgleichen.');
    return identity===wanted;
  }
  const autoDokuInFlightV168=new Map(),autoDokuUnconfirmedV168=new Set();
  window.createAutoDokuEntry=async function(args){
    let unlock,lockKey,writeStarted=false,serverCaseId='';
    try{
      args=args||{};
      const sourceModule=String(args.sourceModule||'').trim(),sourceId=String(args.sourceId||'').trim(),action=String(args.action||'').trim();
      if(!sourceModule||!sourceId||!action)throw new Error('Modul, Quellkennung und Aktion fehlen.');
      const p=JSON.parse(JSON.stringify(args.payload||{})),app=state,mode=window.__appMode,active=window.__activeServerCaseId;
      const online=mode==='online';let target=autoDokuTargetV168(p.caseId,p.caseLabel);
      if(!target&&online&&String(p.caseId||'').trim())target={caseData:null,isActive:false,serverCaseId:String(p.caseId).trim(),caseId:String(p.caseId).trim()};
      if(!target)throw new Error('Der Dokumentationsfall ist nicht eindeutig verfügbar.');
      serverCaseId=target.serverCaseId;
      const check=()=>{if(state!==app||window.__appMode!==mode||window.__activeServerCaseId!==active||!online&&autoDokuTargetV168(target.caseId,'')?.caseData!==target.caseData)throw new Error('Fall oder Betriebsmodus hat sich geändert. Bitte den Bestand neu prüfen.');};
      const key=[sourceModule,sourceId,action].map(v=>String(v).trim().toLowerCase()).join(':');
      lockKey=JSON.stringify([mode,target.caseId,autoDokuIdentityV168(sourceModule,sourceId,action)]);
      while(autoDokuInFlightV168.has(lockKey))await autoDokuInFlightV168.get(lockKey);
      autoDokuInFlightV168.set(lockKey,new Promise(resolve=>{unlock=resolve}));
      check();if(autoDokuUnconfirmedV168.has(lockKey))throw new Error('Ein früherer Schreibabschluss ist unklar. Bitte neu laden und den Bestand abgleichen.');
      const localList=target.caseData?.documentationEntries,localBefore=new Map((localList||[]).map(e=>[e,JSON.stringify(e)]));
      let list=localList||[];
      if(online){
        const response=await fetch(`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries`,{credentials:'same-origin'});
        if(!response.ok)throw new Error('Aktuelle Dokumentation konnte nicht geladen werden.');
        const body=await response.json(),ids=new Set();
        if(!Array.isArray(body?.entries)||body.entries.some(e=>!e||typeof e.id!=='string'||!e.id.trim()||ids.has(e.id)||!e.data||typeof e.data!=='object'||Array.isArray(e.data)||(ids.add(e.id),false)))throw new Error('Ungültiger Dokumentationsbestand vom Server.');
        list=body.entries.map(e=>({...e.data,id:e.id}));
      }
      check();
      const matches=list.filter(e=>autoDokuMatchesV168(e,sourceModule,sourceId,action));if(matches.length>1)throw new Error('Mehrere Einträge zur gleichen Quelle. Bitte den Bestand abgleichen.');
      const prior=matches[0];
    const preset=autoDokuPresetV168(sourceModule,action,p);
    const now=new Date().toISOString(),entry=Object.assign({},prior||{},preset,{
      source:'auto:'+sourceModule,
      _autoDoku:{...prior?._autoDoku,key,sourceModule,sourceId,action,isPlanning:!!preset.isPlanning,createdAt:prior&&prior._autoDoku&&prior._autoDoku.createdAt||now,updatedAt:now}
    });
    if(p.contactLink)entry.contactLink=p.contactLink;if(p.mailMessageId)entry.mailMessageId=p.mailMessageId;if(p.mailDispatchId)entry.mailDispatchId=p.mailDispatchId;if(p.mailAccountId)entry.mailAccountId=p.mailAccountId;
    delete entry.isPlanning;
    const modKey=sourceModule.toLowerCase(),actKey=action.toLowerCase();
    const isPlanningAction=actKey==='planned'||actKey==='created'||actKey==='angelegt'||actKey==='noted';
    const useCurrentDate=isPlanningAction||((modKey==='task'||modKey==='aufgabe'||modKey==='deadline'||modKey==='frist')&&!isPlanningAction);
    const dateInput=String(useCurrentDate?(p.loggedAt||autoDokuTodayV168()):(p.date||autoDokuTodayV168())).slice(0,10);
    if(typeof window.__dokuApplyDate==='function')window.__dokuApplyDate(entry,dateInput);
    else{entry.date=dateInput;entry.year=dateInput.slice(0,4);}
      if(prior?.id)entry.id=prior.id;else delete entry.id;
      if(online){
        writeStarted=true;
        const response=await fetch(`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries${prior?'/'+encodeURIComponent(prior.id):''}`,{method:prior?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:entry})});
        if(!response.ok)throw new Error('Automatische Dokumentation konnte nicht gespeichert werden.');
        const reply=await response.json();
        if(prior){if(reply?.ok!==true)throw new Error('Ungültige Änderungsbestätigung.');}
        else{if(typeof reply?.id!=='string'||!reply.id.trim())throw new Error('Ungültige Eintragsbestätigung.');entry.id=reply.id;}
        window.__onlineCaseCache?.delete?.(serverCaseId);
        if(state===app&&window.__appMode===mode&&window.__activeServerCaseId===active&&target.isActive){
          const cd=target.caseData,items=cd.documentationEntries;
          if(items===undefined)cd.documentationEntries=[entry];
          else if(Array.isArray(items)){
            const originals=[...localBefore.keys()],identity=autoDokuIdentityV168(sourceModule,sourceId,action);
            const original=originals.find(e=>e.id===entry.id)||originals.find(e=>prior&&e._autoDoku&&['sourceModule','sourceId','action'].every(k=>typeof e._autoDoku[k]==='string')&&autoDokuIdentityV168(e._autoDoku.sourceModule,e._autoDoku.sourceId,e._autoDoku.action)===identity),current=items.find(e=>e.id===entry.id);
            if(current&&current!==original){} // Ein bereits eingetroffenes Echo bleibt maßgeblich.
            else if(original){const i=items.indexOf(original);if(i>=0&&JSON.stringify(original)===localBefore.get(original))items[i]=entry;}
            else items.push(entry);
          }
        }
      }else{
        const save=target.isActive?window.saveState:window.saveCaseRegistry;
        if(typeof save!=='function')throw new Error('Lokale Speicherfunktion nicht verfügbar.');
        const before=target.caseData.documentationEntries,updatedAt=target.stateObj.updatedAt,next=list.slice(),i=next.indexOf(prior);
        if(i>=0)next[i]=entry;else next.push(entry);target.caseData.documentationEntries=next;
        try{if(save({strict:true})===false)throw new Error('Lokale Speicherung fehlgeschlagen.');}
        catch(error){if(before===undefined)delete target.caseData.documentationEntries;else target.caseData.documentationEntries=before;if(updatedAt===undefined)delete target.stateObj.updatedAt;else target.stateObj.updatedAt=updatedAt;throw error;}
      }
      try{if(state===app&&window.__appMode===mode&&window.__activeServerCaseId===active){const body=document.getElementById('dokuListBody'),sel=document.getElementById('dokuListCaseSelect');if(body&&typeof window.renderDokuList==='function')window.renderDokuList(sel?sel.value:target.caseId);}}catch(error){try{toast('Dokumentation gespeichert; Anzeige konnte nicht aktualisiert werden.')}catch(_){} }
      return entry;
    }catch(error){
      if(writeStarted&&lockKey){autoDokuUnconfirmedV168.add(lockKey);window.__onlineCaseCache?.delete?.(serverCaseId);}
      console.warn(error);try{toast('Automatische Dokumentation nicht bestätigt. '+(error.message||String(error))+(writeStarted?' Bitte neu laden und vor einer Wiederholung den Bestand abgleichen.':''))}catch(_){}return null;
    }finally{if(unlock){autoDokuInFlightV168.delete(lockKey);unlock();}}
  };

  /* ===== Schreiben: state.caseData.documentationEntries -> "02 - Betreuungsverlauf" (inkl. neuer
     Spalte H). Löschungen/Bearbeitungen wirken NUR auf Zeilen, die bereits beim Einlesen eine
     bekannte Zeilennummer (`entry.row`) hatten - Anhänge (`entry.row` fehlt) landen immer am
     aktuellen Ende. Dadurch kollidiert dieser Durchlauf nicht mit dem bestehenden, unverändert
     gebliebenen Versandhistorie-Anhänge-Pfad, selbst wenn beide im selben Export laufen. */
  function dokuLastUsedRowV161(doc,dataStartRow){
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)return dataStartRow-1;
    let last=dataStartRow-1;
    for(const row of [...sheetData.getElementsByTagNameNS(ns,'row')]){
      const rn=+row.getAttribute('r')||0;
      if(rn<dataStartRow)continue;
      const hasContent=[...row.getElementsByTagNameNS(ns,'c')].some(c=>{
        const ref=c.getAttribute('r')||'';
        if(!/^[A-G]\d+$/i.test(ref))return false;
        return (c.textContent||'').trim().length>0;
      });
      if(hasContent&&rn>last)last=rn;
    }
    return last;
  }
  function dokuWriteRowV161(doc,rn,templateRow,entry){
    if(typeof window.stammdatenCloneRowStyle==='function')window.stammdatenCloneRowStyle(doc,templateRow,rn);
    phase4SetCell(doc,rn,'A',window.stammdatenClean(window.__dokuDatum(entry)),false);
    phase4SetCell(doc,rn,'B',window.stammdatenClean(entry.actorGroup),false);
    phase4SetCell(doc,rn,'C',window.stammdatenClean(entry.actor),false);
    phase4SetCell(doc,rn,'D',window.stammdatenClean(entry.type),false);
    phase4SetCell(doc,rn,'E',window.stammdatenClean(entry.detail),false);
    phase4SetCell(doc,rn,'F',window.stammdatenClean(entry.freeDetail),false);
    phase4SetCell(doc,rn,'G',window.stammdatenClean(entry.contactType),false);
    phase4SetCell(doc,rn,'H',window.stammdatenClean(entry.note),false);
  }
  window.dokuWriteEntries=function(doc,rowsSnapshot,entries){
    const h=XLSX.header(rowsSnapshot,['Vorgangsart']);
    if(!h)return false;
    const headerRow=h.r+1,dataStartRow=h.r+2;
    phase4SetCell(doc,headerRow,'A','Datum',false);phase4SetCell(doc,headerRow,'H','Notizen',false);
    const list=entries||[];
    const keptRows=new Set(list.filter(e=>e.row).map(e=>e.row));
    const originalRows=[];
    for(let r=h.r+1;r<rowsSnapshot.length;r++){
      if((rowsSnapshot[r]||[]).slice(0,7).some(v=>String(v??'').trim()))originalRows.push(r+1);
    }
    const toRemove=originalRows.filter(rn=>!keptRows.has(rn)).sort((a,b)=>b-a);
    for(const rn of toRemove)window.stammdatenRemoveRows(doc,rn,1);
    /* Jede Entfernung oben rückt alle darunterliegenden Zeilen im Dokument physisch um 1 nach
       oben - `entry.row` (vor diesem Export ermittelt) muss daher um die Anzahl der VOR ihr
       gelöschten Zeilen korrigiert werden, bevor darin geschrieben wird. Ohne diese Korrektur
       würde in eine bereits verschobene (falsche) Zeile geschrieben, was fälschlich wie ein
       doppelter Eintrag aussieht. */
    const removedAscending=[...toRemove].sort((a,b)=>a-b);
    const adjustRowV161=originalRow=>{let shift=0;for(const rr of removedAscending){if(rr<originalRow)shift++;else break}return originalRow-shift};
    for(const e of list.filter(e=>e.row&&keptRows.has(e.row))){
      const rn=adjustRowV161(e.row);
      dokuWriteRowV161(doc,rn,dataStartRow,e);
      e.row=rn;
    }
    const brandNew=list.filter(e=>!e.row);
    if(brandNew.length){
      let lastRow=dokuLastUsedRowV161(doc,dataStartRow);
      brandNew.forEach((e,i)=>{const rn=lastRow+1+i;e.row=rn;dokuWriteRowV161(doc,rn,dataStartRow,e)});
    }
    return true;
  };

  /* ===== Dirty-Tracking (gleiches FNV-1a-Muster wie beim Stammdaten-Sync-Indikator) ===== */
  function fnv1aV161(str){let h=0x811c9dc5;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,0x01000193)}return(h>>>0).toString(16)}
  const DOKU_HASH_KEY_V161=(typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02')+':last-doku-excel-hash';
  /* sourceExportId-Einträge (aus der Versandhistorie synchronisiert) bewusst aus dem Hash
     ausklammern - sie werden nicht über dokuWriteEntries geschrieben (siehe dort), sollen also
     auch nicht den "Falldokumentation braucht Excel-Sync"-Indikator auslösen. */
  function dokuRelevantSnapshotV161(){return JSON.stringify((state?.caseData?.documentationEntries||[]).filter(x=>!x.sourceExportId))}
  window.dokuPendingExcelChanges=function(){
    try{return fnv1aV161(dokuRelevantSnapshotV161())!==localStorage.getItem(DOKU_HASH_KEY_V161)}catch(_e){return true}
  };
  window.dokuMarkSynced=function(){
    try{localStorage.setItem(DOKU_HASH_KEY_V161,fnv1aV161(dokuRelevantSnapshotV161()))}catch(_e){}
  };
})();
