
(function(){
  'use strict';
  if(window.__contactSocialDocumentationV255)return;window.__contactSocialDocumentationV255=true;
  const H=new Proxy({},{get(_target,key){const value=window.__housingV255&&window.__housingV255[key];return typeof value==='function'?function(){return window.__housingV255[key].apply(window.__housingV255,arguments)}:value}});
  const t=value=>H.text(value),e=value=>H.html(value),a=value=>H.attr(value);
  let contactTargetV255=null,dokuEditV255=null,contactSyncRunV255=0,dataDomainSyncRunV255=0,contactOpenRunV255=0,contactSaveBusyV255=false;
  function activeData(){return H.ensureModels(H.data())}
  function activeId(){return H.currentCaseId()}
  function caseDataForV255(caseId){
    const id=String(caseId||'');let legacy='';try{legacy=String(typeof caseIdentityOf==='function'?caseIdentityOf(state):'')}catch(_e){}
    if(!id||id===activeId()||id===legacy)return activeData();
    try{const c=window.__onlineCaseCache?.get?.(id);if(c?.data)return H.ensureModels(c.data)}catch(_e){}
    try{const r=window.findCaseEntry?.(id);if(r?.state?.caseData)return H.ensureModels(r.state.caseData)}catch(_e){}
    return null;
  }
  function option(value,label,current){return `<option value="${a(value)}" ${String(current||'')===String(value)?'selected':''}>${e(label)}</option>`}
  function select(id,label,value,items){return `<div class="v255-field"><label for="${id}">${e(label)}</label><select id="${id}"><option value="">Nicht erfasst</option>${items.map(([v,l])=>option(v,l,value)).join('')}</select></div>`}
  function field(id,label,value,type='text'){return `<div class="v255-field"><label for="${id}">${e(label)}</label><input id="${id}" type="${type}" value="${a(value||'')}"></div>`}
  function area(id,label,value,placeholder=''){return `<div class="v255-field v255-wide"><label for="${id}">${e(label)}</label><textarea id="${id}" placeholder="${a(placeholder)}">${e(value||'')}</textarea></div>`}
  const UNDERSTANDING=[['good','gut'],['with_support','mit Unterstützung möglich'],['difficult','erschwert'],['impossible','derzeit nicht möglich'],['unknown','ungeklärt']];
  const TRUST=[['good','gut / tragfähig'],['developing','im Aufbau'],['strained','belastet'],['unknown','ungeklärt']];
  const COOPERATION=[['cooperative','kooperativ'],['variable','wechselhaft'],['difficult','erschwert'],['refused','wird abgelehnt'],['unknown','ungeklärt']];
  const PARTICIPATION=[['active','aktiv'],['with_support','mit Unterstützung'],['limited','eingeschränkt'],['none','derzeit nicht'],['unknown','ungeklärt']];
  const CONFLICTS=[['none','keine'],['occasional','gelegentlich'],['recurring','wiederkehrend'],['acute','akut'],['unknown','ungeklärt']];
  function contactProfileHtmlV255(label,p){
    const methods=Array.isArray(p.communicationMethods)?p.communicationMethods:[],channels=Array.isArray(p.initiationChannels)?p.initiationChannels:[];
    return `<div class="contact-profile-v255"><div class="v255-note" style="margin-bottom:12px">Fall: <strong>${e(label||'Aktueller Fall')}</strong>. Einschätzungen werden mit Stand und Quelle gespeichert und automatisch in Berichte übernommen.</div><div class="v255-grid">
      <section class="v255-card v255-wide"><h3>Verständigung und Zusammenarbeit</h3><div class="v255-grid">
        ${select('cpUnderstanding','Verständigung',p.understanding,UNDERSTANDING)}${select('cpTrust','Vertrauen',p.trust,TRUST)}${select('cpCooperation','Kooperation',p.cooperation,COOPERATION)}${select('cpParticipation','Beteiligung',p.participation,PARTICIPATION)}${select('cpConflicts','Konflikte',p.conflicts,CONFLICTS)}${field('cpAssessedAt','Stand der Einschätzung',p.assessedAt,'date')}
        <div class="v255-field v255-wide"><label>Kommunikationswege</label><div class="v255-checks">${[['spoken','gesprochen'],['simple_language','einfache Sprache'],['writing','schriftlich'],['gesture','Gestik / Zeichen'],['device','Kommunikationsgerät'],['third_party','mit Unterstützung einer Person']].map(([v,l])=>`<label><input class="cpMethod" type="checkbox" value="${a(v)}" ${methods.includes(v)?'checked':''}> ${e(l)}</label>`).join('')}</div></div>
        ${area('cpCommunicationSupport','Erforderliche Unterstützung bei der Verständigung',p.communicationSupport)}${area('cpConflictDescription','Konkrete Konflikte / Einordnung',p.conflictDescription)}${field('cpEvidence','Quelle der Einschätzung',p.evidenceSource)}
      </div></section>
      <section class="v255-card v255-wide"><h3>Kann die betreute Person selbst Kontakt aufnehmen?</h3><div class="v255-grid">
        ${select('cpCanInitiate','Einschätzung',p.canInitiateContact,[['ja','Ja'],['nein','Nein'],['bedingt','Bedingt']]).replace('<select id="cpCanInitiate"','<select id="cpCanInitiate" onchange="window.__contactProfileToggleReasonV255()"')}<div class="v255-field"><label>Unterstützung</label><input id="cpInitiationSupport" value="${a(p.initiationSupport||'')}"></div>
        <div class="v255-field v255-wide"><label>Mögliche Kontaktwege</label><div class="v255-checks">${[['phone','Telefon'],['mobile','Mobiltelefon'],['email','E-Mail'],['facility','über Einrichtung'],['third_party','über dritte Person'],['in_person','persönlich']].map(([v,l])=>`<label><input class="cpChannel" type="checkbox" value="${a(v)}" ${channels.includes(v)?'checked':''}> ${e(l)}</label>`).join('')}</div></div>
        <div id="cpLimitReasonBlockV255" class="v255-wide">${area('cpLimitReason','Falls nein / bedingt: Begründung',p.initiationLimitationReason,'Nur die konkrete Einschränkung der selbständigen Kontaktaufnahme')}</div>
      </div></section>
      <section class="v255-card v255-wide"><h3>Bemerkungen zu den Kontakten</h3><div class="v255-grid">${area('cpReportRemarks','Geprüfte Bemerkungen für Berichte',p.reportRemarks,'Diese Zusammenfassung wird zugleich als berichtsrelevanter Eintrag in der Falldokumentation geführt.')}</div><div class="v255-note" style="margin-top:8px">Einzelne Kontakte bleiben im Betreuungsverlauf. Nur diese geprüfte Zusammenfassung und ausdrücklich markierte Dokumentationseinträge fließen automatisch in Berichte ein.</div></section>
    </div><div class="button-row" style="justify-content:flex-end;margin-top:14px"><button class="btn secondary" onclick="window.openKontaktMonitor()">Zurück</button><button class="btn" onclick="window.saveContactProfileV255().catch(()=>{})">Speichern</button></div></div>`;
  }
  function validateContactDataV255(cd){
    const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
    if(!object(cd)||cd.contactProfile!==undefined&&!object(cd.contactProfile)||cd.documentationEntries!==undefined&&(!Array.isArray(cd.documentationEntries)||cd.documentationEntries.some(item=>!object(item))))throw new Error('Kontaktprofil oder Betreuungsverlauf ist ungültig. Bitte den Fall prüfen.');
  }
  function localContactTargetV255(id){
    const matches=(window.caseRegistry||[]).filter(entry=>String(entry?.id)===id);
    if(matches.length!==1||!matches[0].state?.caseData||String(window.caseIdentityOf?.(matches[0].state)||'')!==id)throw new Error('Der lokale Fall ist nicht eindeutig verfügbar.');
    return matches[0].state.caseData;
  }
  async function resolveContactTargetV255(caseId,label){
    const id=String(caseId||activeId()||'');if(!id)throw new Error('Kein Fall ausgewählt.');
    let cd=id===String(activeId())?H.data():null;
    if(!cd&&window.__appMode==='online'){
      cd=window.__onlineCaseCache?.get?.(id)?.data?.stammdaten;
      if(!cd){const rows=await window.__dashAllCases?.({strict:true}),matches=Array.isArray(rows)?rows.filter(row=>String(row?.caseId)===id):[];if(matches.length===1)cd=matches[0].caseData;}
    }else if(!cd)cd=localContactTargetV255(id);
    validateContactDataV255(cd);
    return {caseId:id,label:label||'',caseData:cd,isActive:id===String(activeId())&&cd===H.data(),app:H.app(),mode:window.__appMode,profileAtOpen:JSON.stringify(cd.contactProfile||{})};
  }
  window.openContactProfileV255=async function(caseId,label){
    const title=document.getElementById('modalTitle'),body=document.getElementById('modalBody'),modal=document.getElementById('modal');if(!title||!body||!modal)return;
    const run=++contactOpenRunV255;contactTargetV255=null;
    title.textContent='Kontakt- und Zusammenarbeitsprofil';body.innerHTML='<p>Lädt …</p>';modal.classList.remove('hidden');
    try{const target=await resolveContactTargetV255(caseId,label);if(run!==contactOpenRunV255)return;contactTargetV255=target}
    catch(error){if(run===contactOpenRunV255)body.innerHTML=`<div class="info-box" role="alert">Das Kontaktprofil konnte nicht geladen werden. ${e(error.message)}</div>`;return}
    if(!contactTargetV255){body.innerHTML='<div class="info-box">Der Fall konnte nicht geladen werden.</div>';return}
    body.innerHTML=contactProfileHtmlV255(contactTargetV255.label,contactTargetV255.caseData.contactProfile||{});window.__contactProfileToggleReasonV255();
    if(document.documentElement.classList.contains('mobile-online-active')&&window.__mobileUI){
      const ui=window.__mobileUI,form=body.querySelector('.contact-profile-v255');
      form.querySelector(':scope > .button-row')?.remove();
      const error=ui.node('p','mc-error');error.setAttribute('role','alert');form.append(error);
      let guard;const back=()=>guard.leave(()=>window.openKontaktMonitor());
      const view=ui.mount('contact-profile',ui.createView({kind:'form',title:'Kontaktprofil',subtitle:contactTargetV255.label||'Aktueller Fall',body:form,onBack:back,footer:[{label:'Abbrechen',onClick:back},{label:'Speichern',icon:'check',primary:true,onClick:async()=>{
        if(guard.busy)return;guard.busy=true;view.root.setAttribute('aria-busy','true');error.textContent='';
        try{await window.saveContactProfileV255({onSaved:()=>{guard.release();return window.openKontaktMonitor()}})}
        catch(err){error.textContent=err?.message||'Speichern fehlgeschlagen.'}
        finally{guard.busy=false;view.root.removeAttribute('aria-busy')}
      }}]}),'contact-profile-mobile');
      guard=ui.guardForm({root:view.root});
    }
  };
  window.__contactProfileToggleReasonV255=function(){const value=H.norm(document.getElementById('cpCanInitiate')?.value),block=document.getElementById('cpLimitReasonBlockV255');if(block)block.hidden=!['nein','bedingt'].includes(value)};
  function profileFromFormV255(){const val=id=>t(document.getElementById(id)?.value);return {version:1,understanding:val('cpUnderstanding'),communicationMethods:[...document.querySelectorAll('.cpMethod:checked')].map(el=>el.value),communicationSupport:val('cpCommunicationSupport'),trust:val('cpTrust'),cooperation:val('cpCooperation'),participation:val('cpParticipation'),conflicts:val('cpConflicts'),conflictDescription:val('cpConflictDescription'),canInitiateContact:val('cpCanInitiate'),initiationChannels:[...document.querySelectorAll('.cpChannel:checked')].map(el=>el.value),initiationSupport:val('cpInitiationSupport'),initiationLimitationReason:val('cpLimitReason'),reportRemarks:val('cpReportRemarks'),assessedAt:val('cpAssessedAt'),evidenceSource:val('cpEvidence'),updatedAt:new Date().toISOString()}}
  function contactRelationshipV255(p){
    const labels={good:'gut',with_support:'mit Unterstützung möglich',difficult:'erschwert',impossible:'nicht möglich',developing:'im Aufbau',strained:'belastet',cooperative:'kooperativ',variable:'wechselhaft',refused:'wird abgelehnt',active:'aktiv',limited:'eingeschränkt',none:'keine',occasional:'gelegentlich',recurring:'wiederkehrend',acute:'akut',unknown:'ungeklärt'};
    return [['Verständigung',p.understanding],['Vertrauen',p.trust],['Kooperation',p.cooperation],['Beteiligung',p.participation],['Konflikte',p.conflicts]].filter(([,v])=>t(v)).map(([l,v])=>`${l}: ${labels[v]||v}`).concat(t(p.communicationSupport)?[`Unterstützung bei der Verständigung: ${t(p.communicationSupport)}`]:[],t(p.conflictDescription)?[`Konflikte: ${t(p.conflictDescription)}`]:[]).join('\n');
  }
  function upsertContactProfileDokuV255(cd,p){
    const list=cd.documentationEntries=Array.isArray(cd.documentationEntries)?cd.documentationEntries:[],now=H.today(),summary=t(p.reportRemarks),detail=contactRelationshipV255(p);let entry=list.find(item=>item&&(item._contactProfileMirrorV255||item.sourceProfileId==='contact-profile-v255'));
    const payload={year:now.slice(0,4),date:now,occurredAt:now,actorGroup:'Betreuung',actor:'',type:'Kontakt- und Zusammenarbeitsprofil',detail:'Aktuelle Einschätzung',freeDetail:detail,note:summary,contactType:'',source:'contactprofile',sourceProfileId:'contact-profile-v255',topicCodes:['contact','cooperation'],reportRelevant:Boolean(summary),reportTargets:['initial.contact_notes'],reportSummary:summary,_contactProfileMirrorV255:true};
    if(entry)Object.assign(entry,payload);else{entry={id:H.uid('contact-profile-doku'),...payload};list.push(entry)}return entry;
  }
  async function persistDokuV255(caseId,entry,strict=false){
    if(window.__appMode!=='online'||!caseId||!entry){if(strict)throw new Error('Dokumentationsziel ist nicht verfügbar.');return}
    try{
      const hasServerId=entry.id&&!/^contact-profile-doku-|^v255-/.test(String(entry.id));
      const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/doku-entries${hasServerId?`/${encodeURIComponent(entry.id)}`:''}`,{method:hasServerId?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:(({id,_contactProfileMirrorV255,...rest})=>rest)(entry)})});
      if(!res.ok)throw new Error(`Dokumentation nicht bestätigt (HTTP ${res.status}).`);
      const json=await res.json();
      if(strict&&(hasServerId?json?.ok!==true:typeof json?.id!=='string'||!json.id.trim()))throw new Error('Ungültige Dokumentationsbestätigung.');
      if(!hasServerId&&json.id)entry.id=json.id;
    }catch(error){if(strict)throw error}
  }
  window.saveContactProfileV255=async function(options={}){
    if(contactSaveBusyV255)throw new Error('Das Kontaktprofil wird bereits gespeichert.');
    contactSaveBusyV255=true;const target=contactTargetV255;let profileSaved=false,dokuSaved=false;
    try{
      if(!target)throw new Error('Bitte das Kontaktprofil erneut öffnen.');
      if(target.mode!==window.__appMode||target.isActive&&(target.app!==H.app()||target.caseData!==H.data()||target.caseId!==String(activeId())))throw new Error('Der Fall wurde gewechselt oder neu geladen. Bitte das Profil erneut öffnen.');
      const online=window.__appMode==='online',form=profileFromFormV255();
      if(online&&typeof window.__onlineRealtime?.flushFristen!=='function')throw new Error('Bestätigte Falldatenspeicherung ist nicht verfügbar.');
      if(!online&&typeof (target.isActive?window.saveState:window.saveCaseRegistry)!=='function')throw new Error('Lokale Speicherfunktion ist nicht verfügbar.');
      const write=async()=>{
        const cd=online?H.data():(target.isActive?H.data():localContactTargetV255(target.caseId));
        if(target.mode!==window.__appMode||online&&String(activeId())!==target.caseId||!online&&cd!==target.caseData)throw new Error('Der Fall wurde geändert. Bitte das Profil erneut öffnen.');
        validateContactDataV255(cd);
        if(JSON.stringify(cd.contactProfile||{})!==target.profileAtOpen)throw new Error('Das Kontaktprofil wurde inzwischen geändert. Bitte erneut öffnen.');
        const previousProfile=cd.contactProfile,previousEntries=cd.documentationEntries,p={...previousProfile,...form};
        const staged={documentationEntries:(previousEntries||[]).map(entry=>({...entry}))},mirror=upsertContactProfileDokuV255(staged,p);
        const original=(previousEntries||[]).find(entry=>entry._contactProfileMirrorV255||entry.sourceProfileId==='contact-profile-v255'),originalSnapshot=JSON.stringify(original);
        cd.contactProfile=p;
        if(online){
          saveState();if(await window.__onlineRealtime.flushFristen(target.caseId)===false)throw new Error('Falldatenspeicherung nicht bestätigt.');profileSaved=true;
          await persistDokuV255(target.caseId,mirror,true);dokuSaved=true;
          // Ein Serverecho kann schon vor der Antwort eingetroffen sein; dessen neueren Stand erhalten.
          if(H.data()===cd&&String(activeId())===target.caseId){
            const list=cd.documentationEntries;if(!Array.isArray(list))throw new Error('Betreuungsverlauf muss neu geladen werden.');
            const echo=list.find(entry=>entry.id===mirror.id&&entry!==original);
            if(echo){const i=list.indexOf(original);if(i>=0)list.splice(i,1)}
            else{const i=list.indexOf(original);if(i>=0&&JSON.stringify(original)===originalSnapshot)list[i]=mirror;else if(!original)list.push(mirror)}
          }
          window.__onlineCaseCache?.delete?.(target.caseId);
        }else{
          cd.documentationEntries=staged.documentationEntries;
          try{if(target.isActive)saveState();else window.saveCaseRegistry({strict:true})}
          catch(error){cd.contactProfile=previousProfile;if(previousProfile===undefined)delete cd.contactProfile;cd.documentationEntries=previousEntries;if(previousEntries===undefined)delete cd.documentationEntries;throw error}
          profileSaved=dokuSaved=true;
        }
        target.profileAtOpen=JSON.stringify(p);
      };
      if(online&&!target.isActive){
        if(typeof window.__withCaseWrite!=='function')throw new Error('Der Zielfall kann nicht sicher zum Schreiben geöffnet werden.');
        await window.__withCaseWrite(target.caseId,write);
      }else await write();
      if(!profileSaved||!dokuSaved)throw new Error('Der Speicheraufruf hat die Änderung nicht bestätigt.');
      if(H.data()===target.caseData&&String(activeId())===target.caseId)await syncContactFieldsV255({save:true});
      H.notify('Kontakt- und Zusammenarbeitsprofil gespeichert; die Berichtsnotiz ist mit der Falldokumentation gekoppelt.');
      if(contactTargetV255===target){if(options.onSaved)await options.onSaved();else if(typeof window.openKontaktMonitor==='function')await window.openKontaktMonitor();}
    }catch(error){
      if(profileSaved&&!dokuSaved){window.__onlineCaseCache?.delete?.(target.caseId);if(contactTargetV255===target)contactTargetV255=null;error=new Error('Profil gespeichert; Betreuungsverlauf nicht bestätigt. Bitte den Fall neu laden und den Betreuungsverlauf vor erneuter Speicherung prüfen. '+error.message)}
      else if(!profileSaved)error=new Error('Speicherung des Kontaktprofils nicht bestätigt. '+error.message);
      H.notify(error.message);throw error;
    }finally{contactSaveBusyV255=false}
  };

  function reportPeriodV255(){const report=H.app()?.reports?.initial||{},care=activeData().care||{};return {from:t(care.takeoverDate||care.startDate||report.meta?.periodFrom),to:t(report.meta?.periodTo)}}
  function isoV255(value){const s=t(value);let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:''}
  function turnusTextV255(days){return ({30:'monatlich',60:'alle zwei Monate',90:'vierteljährlich',120:'alle vier Monate',180:'halbjährlich',365:'jährlich'})[Number(days)]||(Number(days)>0?`alle ${Number(days)} Tage`:'')}
  function inReportPeriodV255(entry){const d=isoV255(entry?.occurredAt||entry?.date),p=reportPeriodV255();if(!d)return true;return (!p.from||d>=isoV255(p.from))&&(!p.to||d<=isoV255(p.to))}
  function dokuMatchesTargetV255(item,target){const explicit=Array.isArray(item?.reportTargets)?item.reportTargets.filter(Boolean):[];if(explicit.length)return explicit.includes(target);const topics=Array.isArray(item?.topicCodes)?item.topicCodes:[];if(target==='initial.social_notes')return topics.some(topic=>['social_situation','family','social_contact'].includes(topic));if(target==='initial.contact_notes'||target==='annual.contact_description')return topics.some(topic=>['contact','cooperation'].includes(topic));return false}
  function markedDokuV255(target){return (activeData().documentationEntries||[]).filter(item=>item&&item.reportRelevant===true&&t(item.reportSummary)&&inReportPeriodV255(item)&&dokuMatchesTargetV255(item,target)).map(item=>t(item.reportSummary))}
  function setManagedForReportV255(reportId,id,value,source,managedSources=[source]){
    /* Report-uebergreifende Variante der managed-Feld-Mechanik: schreibt nur in leere
       oder selbst verwaltete Felder — manuell gepflegte Texte bleiben unberuehrt. */
    try{if(typeof ensureState==='function')ensureState()}catch(_e){}
    const reports=(typeof state!=='undefined'&&state)?state.reports:null;
    const report=reports?.[reportId];if(!report)return false;
    report.fields=report.fields||{};const entry=report.fields[id];
    if(entry?.cleared)return false;
    const leer=wert=>wert===undefined||wert===null||String(wert).trim()==='';
    const replaceable=!entry||(leer(entry.value)&&!entry.cleared)||managedSources.includes(entry.source);
    if(!replaceable)return false;
    if(leer(value)){
      if(!entry||!managedSources.includes(entry.source)||leer(entry.value))return false;
      setReportValue(reportId,id,'',source,true,false,true);return true;
    }
    if(String(entry?.value??'')===String(value)&&entry?.source===source)return false;
    setReportValue(reportId,id,String(value),source,true,false,true);return true;
  }
  /* Markierte Doku-Eintraege speisen auch Jahres- und Schlussbericht (Nutzerwunsch 14.08.2026). */
  function syncReportDokuV255(){
    let changed=false;
    const ziele=[['annual_assets','contact_description','annual.contact_description'],
      ['annual_noassets','contact_description','annual.contact_description'],
      ['annual_assets','other_report','annual.other_report'],
      ['annual_noassets','other_report','annual.other_report'],
      ['closing','changes_since_last','closing.changes_since_last']];
    for(const [reportId,fieldId,target] of ziele){
      changed=setManagedForReportV255(reportId,fieldId,markedDokuV255(target).join('\n'),'documentation',['documentation'])||changed;
    }
    return changed;
  }
  window.__syncReportDokuV255=syncReportDokuV255;
  window.__markedDokuV255=markedDokuV255;
  function uniqueV255(values){return [...new Map(values.map(t).filter(Boolean).map(value=>[H.norm(value),value])).values()]}
  async function syncContactFieldsV255(options={}){
    const id=activeId();if(!id)return false;
    const run=++contactSyncRunV255,target=H.app(),targetData=H.data(),targetReport=target?.reports?.initial,p=reportPeriodV255();
    let stats=null;try{stats=await window.__kmDocData?.(id,p)}catch(_e){}
    if(run!==contactSyncRunV255||String(activeId())!==String(id)||H.app()!==target||H.data()!==targetData||target?.reports?.initial!==targetReport)return false;
    const currentPeriod=reportPeriodV255();
    if(currentPeriod.from!==p.from||currentPeriod.to!==p.to||stats&&stats.caseId!=null&&String(stats.caseId)!==String(id))return false;
    const cp=activeData().contactProfile||{},ability=t(cp.canInitiateContact),reason=['nein','bedingt'].includes(H.norm(ability))?[t(cp.initiationLimitationReason),t(cp.initiationSupport)].filter(Boolean).join(' – '):'';
    let changed=false;
    changed=H.setManaged('relationship',contactRelationshipV255(cp),'contactProfile',['contactProfile'])||changed;
    changed=H.setManaged('can_initiate_contact',ability,'contactProfile',['contactProfile'])||changed;
    changed=H.setManaged('contact_limit_reason',reason,'contactProfile',['contactProfile','planning'])||changed;
    changed=H.setManaged('contact_notes',uniqueV255([cp.reportRemarks,...markedDokuV255('initial.contact_notes')]).join('\n'),'contactProfile',['contactProfile','documentation'])||changed;
    if(stats){changed=H.setManaged('first_contact',isoV255(stats.ersterKontaktDatum),'monitor',['monitor'])||changed;changed=H.setManaged('contact_count',Number(stats.anzahlImZeitraum)||'','monitor',['monitor'])||changed;changed=H.setManaged('future_contacts',turnusTextV255(stats.turnusTage),'monitor',['monitor'])||changed;}
    changed=(window.__syncReportDokuV255?.()||false)||changed;
    if(changed&&options.save!==false)try{saveState()}catch(_e){}if(changed&&options.render!==false&&typeof currentReport!=='undefined'&&['initial','annual_assets','annual_noassets','closing'].includes(currentReport)&&typeof renderReport==='function')renderReport();return changed;
  }
  window.__syncInitialContactFieldsV255=syncContactFieldsV255;

  function networkActiveV255(){return (activeData().socialNetwork||[]).filter(item=>item&&(!item.status||H.norm(item.status)==='aktiv'))}
  function roleV255(item){return H.norm([item?.role,item?.detail,item?.relationshipCode].filter(Boolean).join(' '))}
  function familyV255(item){if(item.contactClass)return item.contactClass==='family';return /famil|angehor|mutter|vater|eltern|sohn|tochter|\bkind\b|ehe|partner|geschwister|bruder|schwester|tante|onkel|gross|enkel|neffe|nichte|stief/.test(roleV255(item))}
  function privateV255(item){if(item.contactClass)return item.contactClass==='private';const role=roleV255(item);return !familyV255(item)&&/freund|bekannt|nachbar|bezugsperson|vertrauensperson|kontaktperson|verein|selbsthilfe|peer|mitbewohn|kolleg/.test(role)}
  function networkNameV255(item){return [item.title,item.firstName,item.lastName].filter(t).join(' ')||t(item.institution)||'Kontakt'}
  function networkAddressV255(item){return H.address({street:item.street,houseNumber:item.house,houseLetter:item.houseLetter,postalCode:item.postal,city:item.city,postbox:item.postbox,country:item.foreignAddress},false)}
  function contactLineV255(item){return [[item.role,item.detail].filter(t).join(' / '),networkNameV255(item),networkAddressV255(item),item.phone||item.mobile,item.email].filter(t).join(' – ')}
  function familySituationV255(){return uniqueV255(networkActiveV255().filter(familyV255).map(item=>{const facts=[];if(t(item.contactFrequency))facts.push(`Kontakt ${t(item.contactFrequency)}`);if(item.sameHousehold==='yes')facts.push('gemeinsamer Haushalt');else if(item.sameHousehold==='no')facts.push('kein gemeinsamer Haushalt');if(t(item.relationshipQuality))facts.push(`Beziehungsqualität ${t(item.relationshipQuality)}`);const supports=(item.supportTypes||[]).map(key=>({emotional:'emotional',practical:'praktisch',household:'Haushalt',health:'Gesundheit/Pflege',finance:'Finanzen',mobility:'Mobilität',authorities:'Behörden'})[key]||key);if(supports.length||t(item.supportDescription))facts.push(`Unterstützung: ${[supports.join(', '),t(item.supportDescription)].filter(Boolean).join(' – ')}`);if(item.conflictStatus&&item.conflictStatus!=='none')facts.push(`Konflikte: ${[item.conflictStatus,t(item.conflictDescription)].filter(Boolean).join(' – ')}`);if(item.reportRelevant&&t(item.reportNotes))facts.push(t(item.reportNotes));return facts.length?`${networkNameV255(item)}: ${facts.join('; ')}`:''})).join('\n')}
  function socialNotesV255(){const network=networkActiveV255().filter(item=>item.reportRelevant&&t(item.reportNotes)).map(item=>`${networkNameV255(item)}: ${t(item.reportNotes)}`);return uniqueV255([...network,...markedDokuV255('initial.social_notes')]).join('\n')}
  function syncSocialV255(options={}){let changed=false;changed=H.setManaged('relatives',uniqueV255(networkActiveV255().filter(familyV255).map(contactLineV255)).join('\n'),'social',['master','social'])||changed;changed=H.setManaged('social_contacts',uniqueV255(networkActiveV255().filter(privateV255).map(contactLineV255)).join('\n'),'social',['master','social'])||changed;changed=H.setManaged('family_situation',familySituationV255(),'social',['social'])||changed;changed=H.setManaged('social_notes',socialNotesV255(),'documentation',['social','documentation'])||changed;if(changed&&options.save!==false)try{saveState()}catch(_e){}return changed}
  window.__syncInitialSocialFieldsV255=syncSocialV255;

  function careAllowanceV255(){
    const cd=activeData(),benefits=[...(cd.benefits||[]),...(cd.livelihood?.income||[])].filter(item=>/pflegegeld(?!\s+für\s+pflegekinder)|pflegezulage|pflegezuschlag/i.test([item?.category,item?.type,item?.benefit,item?.benefitName,item?.description].filter(Boolean).join(' ')));if(!benefits.length)return '';
    const explicit=benefits.slice().reverse().map(item=>H.norm(item.status||item.state)).find(Boolean);if(/bewill|approved|laufend|aktiv/.test(explicit||''))return 'bewilligt';if(/beantragt|applied|antrag/.test(explicit||''))return 'beantragt';if(/nicht beantragt|not.applied/.test(explicit||''))return 'nicht beantragt';if(/nicht einschlag|not.applicable/.test(explicit||''))return 'nicht einschlägig';if(benefits.some(item=>Number(item.monthly||item.amount)>0))return 'bewilligt';return '';
  }
  function syncBenefitV255(options={}){const changed=H.setManaged('care_allowance',careAllowanceV255(),'benefit',['benefit']);if(changed&&options.save!==false)try{saveState()}catch(_e){}return changed}
  window.__syncInitialBenefitFieldsV255=syncBenefitV255;
  function installDocumentationHooksV255(){
    if(typeof window.openDokuEntryForm==='function'&&!window.openDokuEntryForm.__v255){const oldOpen=window.openDokuEntryForm;const wrapped=function(caseId,index){dokuEditV255={caseId,index:Number(index)};const result=oldOpen.apply(this,arguments);const form=document.querySelector('.doku-entry-form-grid-v170');if(!form||document.getElementById('dokuReportRelevantV255'))return result;let prior={};const target=caseDataForV255(caseId);if(target&&Number(index)>=0)prior=(target.documentationEntries||[])[Number(index)]||{};form.insertAdjacentHTML('beforeend',`<div class="addressbook-editor-section">Berichtsrelevanz</div><div class="wide"><label style="display:flex;align-items:center;gap:7px"><input id="dokuReportRelevantV255" type="checkbox" ${prior.reportRelevant?'checked':''}> In Berichten verwenden</label></div><div><label>Lebensbereich / Thema</label><select id="dokuTopicV255"><option value="">Nicht zugeordnet</option>${[['social_situation','Soziale Situation'],['family','Familiäre Situation'],['social_contact','Soziale Kontakte'],['contact','Persönliche Kontakte'],['cooperation','Zusammenarbeit']].map(([v,l])=>option(v,l,(prior.topicCodes||[])[0])).join('')}</select></div><div><label>Zielfeld</label><select id="dokuTargetV255"><option value="">Automatisch nach Thema</option>${[['initial.social_notes','Anfangsbericht: soziale Bemerkungen'],['initial.contact_notes','Anfangsbericht: Kontaktbemerkungen'],['annual.contact_description','Jahresbericht: Gestaltung der Kontakte'],['annual.other_report','Jahresbericht: Sonstige Entwicklungen'],['closing.changes_since_last','Schlussbericht: Änderungen der Verhältnisse']].map(([v,l])=>option(v,l,(prior.reportTargets||[])[0])).join('')}</select></div><div class="wide"><div class="v255-note">Wenn „In Berichten verwenden“ aktiviert ist, wird der oben erfasste Vorgangstext unverändert in das gewählte Berichtsfeld übernommen. KI- und Regelnotizen bleiben intern.</div></div>`);return result};wrapped.__v255=true;window.openDokuEntryForm=wrapped}
    if(typeof window.saveDokuEntry==='function'&&!window.saveDokuEntry.__v255){
      const oldSave=window.saveDokuEntry;
      const wrapped=async function(){
        const result=await oldSave.apply(this,arguments);
        if(result?.ok===true&&result.caseData===H.data())await syncAllV255({save:true});
        return result;
      };wrapped.__v255=true;window.saveDokuEntry=wrapped;
    }
  }
  function installSocialHooksV255(){
    const oldSaveSocial=window.saveSocialNetworkEntry;if(typeof oldSaveSocial==='function'&&!oldSaveSocial.__v255){const wrapped=async function(){const result=await oldSaveSocial.apply(this,arguments);syncSocialV255({save:false});try{saveState()}catch(_e){}return result};wrapped.__v255=true;window.saveSocialNetworkEntry=wrapped}
    const oldRemoveSocial=window.removeSocialNetworkEntry;if(typeof oldRemoveSocial==='function'&&!oldRemoveSocial.__v255){const wrapped=function(){const result=oldRemoveSocial.apply(this,arguments);syncSocialV255({save:false});try{saveState()}catch(_e){}return result};wrapped.__v255=true;window.removeSocialNetworkEntry=wrapped}
  }
  installDocumentationHooksV255();installSocialHooksV255();window.addEventListener('appLoginReady',()=>setTimeout(()=>{installDocumentationHooksV255();installSocialHooksV255()},100));setTimeout(()=>{installDocumentationHooksV255();installSocialHooksV255()},1200);
  document.addEventListener('betreuung:remote-change',event=>{const paths=event?.detail?.paths||[];if(!paths.some(path=>/^(person|accommodation|socialNetwork|contactProfile|documentationEntries|benefits|livelihood|goalDecisionPlanning)\b/.test(String(path))))return;H.ensureModels(H.data());H.sync({save:false});syncSocialV255({save:false});syncBenefitV255({save:false});window.__syncInitialPlanningProfileV255?.({save:false});void syncContactFieldsV255({save:false,render:true})});
  async function syncAllV255(options={}){
    H.ensureModels(H.data());
    const run=++dataDomainSyncRunV255,id=String(activeId()),target=H.app(),targetData=H.data(),targetReport=target?.reports?.initial,p=reportPeriodV255();
    // Erst den asynchronen Abruf abschließen; keine anderen Berichtsfelder vorher ändern.
    let changed=Boolean(await syncContactFieldsV255({save:false,render:false}));
    if(run!==dataDomainSyncRunV255||String(activeId())!==id||H.app()!==target||H.data()!==targetData||target?.reports?.initial!==targetReport)return false;
    const currentPeriod=reportPeriodV255();if(currentPeriod.from!==p.from||currentPeriod.to!==p.to)return false;
    changed=Boolean(H.sync({save:false}))||changed;
    changed=Boolean(syncSocialV255({save:false}))||changed;
    changed=Boolean(syncBenefitV255({save:false}))||changed;
    changed=Boolean(window.__syncInitialPlanningProfileV255?.({save:false}))||changed;
    if(changed&&options.save!==false)try{saveState()}catch(_e){}
    if(changed&&options.render!==false&&typeof currentReport!=='undefined'&&['initial','annual_assets','annual_noassets','closing'].includes(currentReport)&&typeof renderReport==='function')renderReport();
    return changed;
  }
  window.__syncInitialDataDomainsV255=syncAllV255;
  function activateAfterReadyV255(){if(!window.__housingV255){setTimeout(activateAfterReadyV255,50);return}H.installSourceLabels?.();installDocumentationHooksV255();installSocialHooksV255();H.ensureModels(H.data());const oldSeed=window.seedReport||((typeof seedReport==='function')?seedReport:null);if(typeof oldSeed==='function'&&!oldSeed.__v255){const wrapped=function(reportId){const result=oldSeed.apply(this,arguments);if(reportId==='initial')void syncAllV255({render:true});return result};wrapped.__v255=true;window.seedReport=wrapped;try{seedReport=wrapped}catch(_e){}}void syncAllV255({render:false});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',activateAfterReadyV255,{once:true});else activateAfterReadyV255();
})();
