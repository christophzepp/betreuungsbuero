
/* Version 1.60 – Soziales Netzwerk: eigener Editor mit getrennten Vorwahl-/Nummern- und
   Adressfeldern (die generische Inline-Tabelle bot nur ein einziges kombiniertes Feld je
   Telefon/Mobil/Fax/Adresse an; Eingaben darin landeten nie in den granularen state-Feldern,
   die der Excel-Export tatsächlich benötigt). */
(function(){
  'use strict';

  /* Ergänzt die von masterdata-v156 bereits befüllten Einträge um die dort verworfenen bzw.
     nie getrennt erfassten Felder (Vorwahlen, Fax, Postfach, Auslandsadresse, Aktenzeichen,
     Vorgangsnummer, Bankverbindung), indem dieselbe Kopf-/Zeilensuche erneut über das rohe
     Sheet läuft. */
  const oldExtractMasterSocialV160=window.extractMaster||extractMaster;
  window.extractMaster=function(master,history,assets,life,reporting){
    oldExtractMasterSocialV160(master,history,assets,life,reporting);
    const d=state.caseData;
    const h=XLSX.header(master,['Status','Rolle','Rollendetail','Vorname','Nachname']);
    if(!h||!Array.isArray(d.socialNetwork)||!d.socialNetwork.length)return;
    const idx=(...aliases)=>{for(const a of aliases){const i=h.norm.indexOf(norm(a));if(i>=0)return i}return-1};
    const get=(row,...aliases)=>{const i=idx(...aliases);return i>=0?String(row[i]??'').trim():''};
    const iStatus=idx('Status'),iFirst=idx('Vorname'),iLast=idx('Nachname'),iInst=idx('Institution');
    let entryIdx=0;
    for(let r=h.r+1;r<master.length&&entryIdx<d.socialNetwork.length;r++){
      const row=master[r]||[];
      const status=String(row[iStatus]??'').trim();
      if(!status)continue;
      const rec=d.socialNetwork[entryIdx];
      if(rec&&rec.status===status&&(rec.firstName||'')===String(row[iFirst]??'').trim()&&(rec.lastName||'')===String(row[iLast]??'').trim()&&(rec.institution||'')===String(row[iInst]??'').trim()){
        rec.postbox=get(row,'Postfach');
        rec.foreignAddress=get(row,'Auslandsadresse');
        rec.phoneArea=get(row,'Vorwahl Telefon');
        rec.mobileArea=get(row,'Vorwahl Mobil');
        rec.faxArea=get(row,'Vorwahl Fax');
        rec.fax=get(row,'Fax');
        rec.fileNumber=get(row,'Aktenzeichen');
        rec.reference=get(row,'Vorgangsnummer');
        rec.iban=get(row,'Bankverbindung (IBAN)');
        rec.bic=get(row,'Bankverbindung (BIC)');
        rec.bankName=get(row,'Bankname');
      }
      entryIdx++;
    }
  };
  try{extractMaster=window.extractMaster}catch(_e){}

  const SOCIAL_TEMPLATE_V160={status:'Aktiv',role:'',detail:'',salutation:'',title:'',firstName:'',lastName:'',institution:'',birthName:'',birthDate:'',birthPlace:'',birthCountry:'',nationality:'',religion:'',street:'',house:'',houseLetter:'',postal:'',city:'',postbox:'',foreignAddress:'',phoneArea:'',phone:'',mobileArea:'',mobile:'',email:'',faxArea:'',fax:'',fileNumber:'',reference:'',iban:'',bic:'',bankName:'',contactClass:'',relationshipCode:'',sameHousehold:'',contactFrequency:'',lastContactDate:'',relationshipQuality:'',supportTypes:[],supportDescription:'',conflictStatus:'',conflictDescription:'',reportRelevant:false,reportNotes:'',verifiedAt:'',evidenceSource:''};

  function socialNetworkListV160(){
    const rows=state.caseData.socialNetwork||[];
    return `<div class="master-table-wrap-v156"><table class="master-table-v156 mobile-card-table compact"><thead><tr><th>Rolle</th><th>Name / Institution</th><th>Anschrift</th><th>Telefon</th><th>Mobil</th><th>E-Mail</th><th>Aktionen</th></tr></thead><tbody>${rows.length?rows.map((r,i)=>{
      const fullName=[r.title,r.firstName,r.lastName].filter(Boolean).join(' ')||r.institution||'';
      const address=[[r.street,[r.house,r.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),[r.postal,r.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      const phone=[r.phoneArea,r.phone].filter(Boolean).join(' ');
      const mobile=[r.mobileArea,r.mobile].filter(Boolean).join(' ');
      const relation=[r.contactClass,r.contactFrequency,r.sameHousehold==='yes'?'gemeinsamer Haushalt':'',r.conflictStatus==='active'?'Konflikt aktiv':''].filter(Boolean).join(' · ');
      return `<tr><td data-mobile-label="Rolle">${esc([r.role,r.detail].filter(Boolean).join(' – ')||'--')}${relation?`<div style="font-size:11px;color:#607483;margin-top:3px">${esc(relation)}</div>`:''}</td><td data-mobile-label="Name / Institution">${esc(fullName||'--')}</td><td data-mobile-label="Anschrift">${esc(address||'--')}</td><td data-mobile-label="Telefon">${esc(phone||'--')}</td><td data-mobile-label="Mobil">${esc(mobile||'--')}</td><td data-mobile-label="E-Mail">${esc(r.email||'--')}</td><td data-mobile-label="Aktionen" class="master-row-actions-v156 has-multiple-actions-v156"><div class="master-mobile-action-buttons-v156"><button type="button" class="master-row-edit-v160" onclick="openSocialNetworkEditor(${i})" title="Bearbeiten" aria-label="Eintrag bearbeiten">✎</button><button type="button" class="master-row-remove-v156" onclick="removeSocialNetworkEntry(${i})" title="Eintrag entfernen" aria-label="Eintrag entfernen">×</button></div></td></tr>`;
    }).join(''):'<tr><td data-mobile-label="" colspan="7">Keine Einträge erkannt.</td></tr>'}</tbody></table></div><button type="button" class="master-add-v156" onclick="openSocialNetworkEditor(-1)">Eintrag hinzufügen</button>`;
  }
  window.socialNetworkListV156=socialNetworkListV160;

  window.removeSocialNetworkEntry=function(index){
    const arr=state.caseData.socialNetwork||[];
    arr.splice(index,1);
    saveState();renderCaseReview();
  };

  let socialEditorIndexV160=-1;
  function socialField(id,label,path,wide=false,type='text',combo=''){
    return `<div class="${wide?'wide':''}"><label>${esc(label)}</label><input id="${id}" type="${type}"${combo?` data-combo="${escAttr(combo)}" autocomplete="off"`:''} value="${escAttr(path||'')}"></div>`;
  }
  window.socialNetworkEditorHTML=function(){
    const arr=state.caseData.socialNetwork||[];
    const f=socialEditorIndexV160>=0?(arr[socialEditorIndexV160]||{}):{};
    // Pilot fallübergreifend: Fall-Picker NUR bei neuem Eintrag + online + >=2 geladenen Fällen
    // (sonst leer -> Modul unverändert). Speichern läuft dann über den generischen __withCaseWrite.
    let __snCasePicker='';
    try{
      if(socialEditorIndexV160<0 && window.__wieOnline() && window.__onlineCaseCache && window.__onlineCaseCache.size>=2 && typeof window.__withCaseWrite==='function'){
        const __actId=window.__activeServerCaseId||'';
        const __items=[...window.__onlineCaseCache.entries()].map(([id,e])=>({id,label:(e&&e.label)||'(ohne Bezeichnung)'})).sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
        const __opts=__items.map(it=>`<option value="${escAttr(it.id)}" ${it.id===__actId?'selected':''}>${esc(it.label)}</option>`).join('');
        __snCasePicker=`<div class="review-field social-network-case-picker" style="flex:0 0 auto;padding:2px 2px 8px"><label><span class="social-network-case-label-desktop">In welchen Fall speichern (fallübergreifend, ohne den aktiven Fall zu verlassen)</span><span class="social-network-case-label-mobile">Ziel-Fall</span></label><select id="snTargetCase" class="mobile-case-picker-v171">${__opts}</select></div>`;
      }
    }catch(_e){}
    return `<div class="social-network-editor-shell" style="display:flex;flex-direction:column;min-height:0;max-height:76vh">${__snCasePicker}
    <div class="social-network-editor-source" style="flex:0 0 auto;display:flex;justify-content:flex-end;padding:0 2px 10px">
      <button type="button" class="btn light" onclick="window.__snPickFromAddressbook()" title="Daten eines vorhandenen Kontakts aus dem Adressbuch übernehmen">Aus Adressbuch übernehmen</button>
    </div>
    <div class="social-network-editor-scroll" style="flex:1 1 auto;min-height:0;overflow:auto;padding:0 4px 4px">
    <div class="addressbook-editor-grid">
      <div class="addressbook-editor-section">Grunddaten</div>
      ${socialField('snStatus','Status',f.status||'Aktiv')}
      ${socialField('snRole','Rolle',f.role)}
      ${socialField('snDetail','Rollendetail',f.detail)}
      ${socialField('snSalutation','Anrede',f.salutation,false,'text','ab_salutation')}
      ${socialField('snTitle','Titel',f.title)}
      ${socialField('snFirstName','Vorname',f.firstName)}
      ${socialField('snLastName','Nachname',f.lastName)}
      ${socialField('snInstitution','Institution',f.institution)}
      <div class="addressbook-editor-section">Geburt und Herkunft</div>
      ${socialField('snBirthName','Geburtsname',f.birthName)}
      ${socialField('snBirthDate','Geburtsdatum',f.birthDate)}
      ${socialField('snBirthPlace','Geburtsort',f.birthPlace)}
      ${socialField('snBirthCountry','Geburtsland',f.birthCountry)}
      ${socialField('snNationality','Staatsangehörigkeit',f.nationality)}
      ${socialField('snReligion','Religionszugehörigkeit',f.religion)}
      <div class="addressbook-editor-section">Anschrift</div>
      <div><label>Straße</label><input id="snStreet" value="${escAttr(f.street||'')}"></div>
      <div class="mobile-contact-pair mobile-contact-pair-house" style="display:grid;grid-template-columns:1fr 90px;gap:8px"><div><label>Hausnummer</label><input id="snHouse" data-combo="sd_hausnummer" autocomplete="off" value="${escAttr(f.house||'')}"></div><div><label>Zusatz</label><input id="snHouseLetter" data-combo="ab_houseLetter" autocomplete="off" value="${escAttr(f.houseLetter||'')}"></div></div>
      ${socialField('snPostal','PLZ',f.postal)}
      ${socialField('snCity','Ort',f.city)}
      ${socialField('snPostbox','Postfach',f.postbox)}
      ${socialField('snForeignAddress','Auslandsadresse',f.foreignAddress,true)}
      <div class="addressbook-editor-section">Kontakt</div>
      <div class="mobile-contact-pair mobile-contact-pair-phone" style="display:grid;grid-template-columns:90px 1fr;gap:8px"><div><label>Vorwahl</label><input id="snPhoneArea" value="${escAttr(f.phoneArea||'')}"></div><div><label>Telefon</label><input id="snPhone" value="${escAttr(f.phone||'')}"></div></div>
      <div class="mobile-contact-pair mobile-contact-pair-phone" style="display:grid;grid-template-columns:90px 1fr;gap:8px"><div><label>Vorwahl Mobil</label><input id="snMobileArea" value="${escAttr(f.mobileArea||'')}"></div><div><label>Mobil</label><input id="snMobile" value="${escAttr(f.mobile||'')}"></div></div>
      <div class="mobile-contact-pair mobile-contact-pair-phone" style="display:grid;grid-template-columns:90px 1fr;gap:8px"><div><label>Vorwahl Fax</label><input id="snFaxArea" value="${escAttr(f.faxArea||'')}"></div><div><label>Fax</label><input id="snFax" value="${escAttr(f.fax||'')}"></div></div>
      ${socialField('snEmail','E-Mail',f.email,false,'email')}
      <div class="addressbook-editor-section">Beziehung und Unterstützung</div>
      <div><label>Kontaktart</label><select id="snContactClass"><option value="">Nicht zugeordnet</option><option value="family" ${f.contactClass==='family'?'selected':''}>Familie / Angehörige</option><option value="private" ${f.contactClass==='private'?'selected':''}>Private Bezugsperson</option><option value="professional" ${f.contactClass==='professional'?'selected':''}>Professionelle Stelle</option></select></div>
      ${socialField('snRelationshipCode','Verwandtschaft / Beziehung',f.relationshipCode||f.detail)}
      <div><label>Gemeinsamer Haushalt</label><select id="snSameHousehold"><option value="">Nicht erfasst</option><option value="yes" ${f.sameHousehold==='yes'?'selected':''}>Ja</option><option value="no" ${f.sameHousehold==='no'?'selected':''}>Nein</option><option value="unknown" ${f.sameHousehold==='unknown'?'selected':''}>Unbekannt</option></select></div>
      <div><label>Kontakthäufigkeit</label><select id="snContactFrequency"><option value="">Nicht erfasst</option>${['täglich','mehrmals wöchentlich','wöchentlich','mehrmals monatlich','monatlich','unregelmäßig','kein Kontakt','unbekannt'].map(v=>`<option ${f.contactFrequency===v?'selected':''}>${esc(v)}</option>`).join('')}</select></div>
      ${socialField('snLastContactDate','Letzter bekannter Kontakt',f.lastContactDate,false,'date')}
      <div><label>Beziehungsqualität</label><select id="snRelationshipQuality"><option value="">Nicht erfasst</option>${['gut','stabil','wechselhaft','angespannt','konflikthaft','unbekannt'].map(v=>`<option ${f.relationshipQuality===v?'selected':''}>${esc(v)}</option>`).join('')}</select></div>
      <div class="wide"><label>Unterstützungsformen</label><div style="display:flex;gap:10px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--line);border-radius:8px">${[['emotional','emotional'],['practical','praktisch'],['household','Haushalt'],['health','Gesundheit/Pflege'],['finance','Finanzen'],['mobility','Mobilität'],['authorities','Behörden']].map(([v,l])=>`<label style="display:flex;align-items:center;gap:5px;font-weight:500"><input class="snSupportType" type="checkbox" value="${v}" ${(Array.isArray(f.supportTypes)?f.supportTypes:[]).includes(v)?'checked':''}> ${l}</label>`).join('')}</div></div>
      <div class="wide"><label>Beschreibung der Unterstützung</label><textarea id="snSupportDescription" rows="2">${esc(f.supportDescription||'')}</textarea></div>
      <div><label>Konflikte</label><select id="snConflictStatus"><option value="">Nicht erfasst</option><option value="none" ${f.conflictStatus==='none'?'selected':''}>Keine</option><option value="latent" ${f.conflictStatus==='latent'?'selected':''}>Latent</option><option value="active" ${f.conflictStatus==='active'?'selected':''}>Aktiv</option><option value="unknown" ${f.conflictStatus==='unknown'?'selected':''}>Unbekannt</option></select></div>
      ${socialField('snVerifiedAt','Stand der Einschätzung',f.verifiedAt,false,'date')}
      <div class="wide"><label>Konfliktbeschreibung</label><textarea id="snConflictDescription" rows="2">${esc(f.conflictDescription||'')}</textarea></div>
      ${socialField('snEvidenceSource','Informationsquelle',f.evidenceSource,true)}
      <div class="wide"><label style="display:flex;align-items:center;gap:7px"><input id="snReportRelevant" type="checkbox" ${f.reportRelevant?'checked':''}> Für Berichte berücksichtigen</label></div>
      <div class="wide"><label>Zusammenfassende Berichtsinformation</label><textarea id="snReportNotes" rows="2">${esc(f.reportNotes||'')}</textarea></div>
      <div class="addressbook-editor-section">Referenzen</div>
      ${socialField('snFileNumber','Aktenzeichen',f.fileNumber)}
      ${socialField('snReference','Vorgangsnummer',f.reference)}
      ${socialField('snIban','Bankverbindung (IBAN)',f.iban)}
      ${socialField('snBic','Bankverbindung (BIC)',f.bic)}
      ${socialField('snBankName','Bankname',f.bankName,true)}
    </div>
    </div>
    <div class="social-network-editor-actions" style="flex:0 0 auto;display:flex;gap:8px;justify-content:flex-end;padding-top:12px;margin-top:4px;border-top:1px solid var(--line)"><button class="btn secondary" onclick="closeModal()">Abbrechen</button><button class="btn" onclick="saveSocialNetworkEntry()">Speichern</button></div>
    </div>`;
  };
  // Kontakt aus dem Adressbuch in den Editor „Soziales Netzwerk" übernehmen (Nutzerwunsch).
  window.__snFillFromContact=function(c){
    if(!c)return;
    const set=(id,v)=>{const el=document.getElementById(id);if(el&&v!=null&&String(v).trim()!=='' ){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}};
    set('snSalutation',c.salutation);set('snTitle',c.title);set('snFirstName',c.firstName);set('snLastName',c.lastName);
    set('snRole',c.role);set('snDetail',c.detail||c.roleDetail);set('snInstitution',c.institution);
    set('snBirthName',c.birthName);set('snBirthDate',c.birthDate);set('snBirthPlace',c.birthPlace);set('snBirthCountry',c.birthCountry);
    set('snNationality',c.nationality);set('snReligion',c.religion);
    set('snStreet',c.street);set('snHouse',c.house);set('snHouseLetter',c.houseLetter);set('snPostal',c.postal);set('snCity',c.city);set('snPostbox',c.postbox);set('snForeignAddress',c.foreignAddress);
    set('snPhoneArea',c.phoneArea);set('snPhone',c.phone);set('snMobileArea',c.mobileArea);set('snMobile',c.mobile);set('snFaxArea',c.faxArea);set('snFax',c.fax);set('snEmail',c.email);
    set('snFileNumber',c.fileNumber);set('snReference',c.reference);set('snIban',c.iban);set('snBic',c.bic);set('snBankName',c.bankName);
    if(typeof toast==='function')toast('Kontaktdaten übernommen – bitte prüfen und speichern.');
  };
  // Generischer Adressbuch-Kontakt-Picker (Overlay mit Suche). onPick(contact) wird bei Auswahl aufgerufen.
  /* opts (alle optional, Aufrufe ohne opts verhalten sich unveraendert):
       fallKontakte  Kontaktliste STATT state.caseData.contacts - noetig fuer Module mit eigenem
                     Fallwechsler (Banking): der geoeffnete Fall ist dort nicht der gemeinte, und
                     Fall-Kontakte reisen nicht im Stammdaten-Blob mit (Tabelle case_contacts).
       fallLabel     Quellen-Beschriftung statt „Fall"
       titel         Ueberschrift des Dialogs
       zusatz(c)     zusaetzliche Zeile je Treffer (z. B. IBAN)
       vorne(c)      true => Kontakt wird oben einsortiert (stabil, ohne Umsortieren des Rests)
       suchExtra(c)  weiterer Text, den die Suche durchsucht
       leer          Text, wenn nichts da ist */
  window.__abContactPicker=function(onPick,opts){
    opts=opts||{};
    const caseC=(Array.isArray(opts.fallKontakte)?opts.fallKontakte
      :(Array.isArray(state.caseData?.contacts)?state.caseData.contacts:[])).filter(c=>c&&!c.__merged);
    let buero=[];try{if(typeof window.__baWideRows==='function')buero=(window.__baWideRows()||[]).filter(r=>r&&r.__buero);}catch(_e){}
    let all=[...caseC.map(c=>({c,src:opts.fallLabel||'Fall'})),...buero.map(c=>({c,src:'Büro'}))];
    if(typeof opts.vorne==='function'){
      const j=[],n=[];
      for(const it of all){let v=false;try{v=!!opts.vorne(it.c)}catch(_e){}(v?j:n).push(it);}
      all=[...j,...n];
    }
    const nameOf=(c)=>[c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')||c.email||'Kontakt';
    const rowHtml=(item,i)=>{const c=item.c;
      let zus='';if(typeof opts.zusatz==='function'){try{zus=String(opts.zusatz(c)||'')}catch(_e){zus=''}}
      return `<div class="snpick-row" data-i="${i}" style="padding:9px 12px;border-bottom:1px solid #eef2f6;cursor:pointer"><div style="font-weight:600;font-size:13px">${esc(nameOf(c))} <span style="font-weight:400;color:#8a97a1;font-size:11px">· ${item.src}</span></div><div style="font-size:12px;color:#7a8790">${esc([c.role,[c.postal,c.city].filter(Boolean).join(' '),c.email].filter(Boolean).join(' · '))}</div>${zus?`<div style="font-size:12px;color:#1f6f46;font-weight:600;margin-top:1px">${esc(zus)}</div>`:''}</div>`;};
    const ov=document.createElement('div');
    ov.style.cssText='position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.5);padding:20px';
    ov.innerHTML=`<div style="background:#fff;border-radius:14px;max-width:560px;width:100%;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 24px 70px rgba(0,0,0,.4);overflow:hidden">
      <div style="padding:16px 18px 10px"><div style="font-size:16px;font-weight:700;color:#1f3a5f;margin-bottom:8px">${esc(opts.titel||'Kontakt aus dem Adressbuch übernehmen')}</div>
      <input id="snPickSearch" type="search" placeholder="Name, Institution, Ort, E-Mail …" style="width:100%;height:36px;border:1px solid var(--line,#c9d6df);border-radius:8px;padding:0 10px;box-sizing:border-box"></div>
      <div id="snPickList" style="flex:1 1 auto;overflow:auto;min-height:0">${all.length?all.map((item,i)=>rowHtml(item,i)).join(''):`<div style="padding:14px;color:#8a97a1">${esc(opts.leer||'Keine Kontakte im Adressbuch dieses Falls.')}</div>`}</div>
      <div style="display:flex;justify-content:flex-end;padding:12px 18px;border-top:1px solid #eef2f6"><button type="button" class="btn secondary" data-close="1">Abbrechen</button></div></div>`;
    document.body.appendChild(ov);
    const close=()=>{try{ov.remove()}catch(_e){}};
    ov.addEventListener('click',e=>{
      if(e.target===ov||e.target.getAttribute('data-close')){close();return;}
      const row=e.target.closest('.snpick-row');
      if(row){const i=+row.getAttribute('data-i');const item=all[i];if(item){if(typeof onPick==='function')onPick(item.c);close();}}
    });
    const search=ov.querySelector('#snPickSearch'),list=ov.querySelector('#snPickList');
    search.addEventListener('input',()=>{
      const q=search.value.toLowerCase();
      const extraOf=(c)=>{if(typeof opts.suchExtra!=='function')return '';try{return String(opts.suchExtra(c)||'')}catch(_e){return ''}};
      const filtered=all.map((item,i)=>({item,i})).filter(({item})=>nameOf(item.c).toLowerCase().includes(q)||[item.c.role,item.c.city,item.c.email,item.c.institution,extraOf(item.c)].filter(Boolean).join(' ').toLowerCase().includes(q));
      list.innerHTML=filtered.length?filtered.map(({item,i})=>rowHtml(item,i)).join(''):'<div style="padding:14px;color:#8a97a1">Kein Treffer.</div>';
    });
    search.focus();
  };
  window.__snPickFromAddressbook=function(){window.__abContactPicker(window.__snFillFromContact);};
  // Kontaktdaten der betroffenen Person aus einem Adressbuch-Kontakt übernehmen (nur Anschrift + Kontakt).
  window.__pcFillFromContact=function(c){
    if(!c)return;
    const set=(id,v)=>{const el=document.getElementById(id);if(el&&v!=null&&String(v).trim()!==''){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}};
    set('pcStreet',c.street);set('pcHouse',c.house);set('pcHouseLetter',c.houseLetter);set('pcPostal',c.postal);set('pcCity',c.city);
    set('pcPostbox',c.postbox);set('pcForeignCity',c.foreignCity||c.foreignAddress);set('pcCountry',c.country);set('pcInstitution',c.institution);
    set('pcLandlineArea',c.phoneArea);set('pcLandlineNumber',c.phone);set('pcMobileArea',c.mobileArea);set('pcMobileNumber',c.mobile);
    set('pcFaxArea',c.faxArea);set('pcFaxNumber',c.fax);set('pcEmail',c.email);
    if(typeof toast==='function')toast('Kontaktdaten übernommen – bitte prüfen und speichern.');
  };
  window.__pcPickFromAddressbook=function(){window.__abContactPicker(window.__pcFillFromContact);};
  window.openSocialNetworkEditor=function(index){
    socialEditorIndexV160=index;
    const mobile=document.documentElement.classList.contains('mobile-online-active');
    document.getElementById('modalTitle').textContent=mobile?(index>=0?'Kontakt bearbeiten':'Kontakt hinzufügen'):(index>=0?'Kontakt im Sozialen Netzwerk bearbeiten':'Neuer Kontakt im Sozialen Netzwerk');
    document.getElementById('modalBody').innerHTML=window.socialNetworkEditorHTML();
    document.getElementById('modal').classList.remove('hidden');
    window.__mobileUI?.adoptContactForm();
  };
  function snNormTextV160(v){return String(v||'').trim().toLowerCase().replace(/\s+/g,' ')}
  function snNormPhoneV160(...parts){return parts.map(v=>String(v||'')).join('').replace(/\D/g,'')}
  function snContactNameV160(c){
    return snNormTextV160(c?.institution)||snNormTextV160([c?.firstName,c?.lastName].filter(Boolean).join(' '))||snNormTextV160(c?.fullName);
  }
  function snContactPlaceV160(c){return snNormTextV160([c?.postal,c?.city].filter(Boolean).join(' '))}
  function snContactPhoneV160(c){
    return snNormPhoneV160(c?.phoneArea,c?.phoneNumber||c?.phone,c?.mobileArea,c?.mobileNumber||c?.mobile,c?.faxArea,c?.faxNumber||c?.fax);
  }
  function snSameAddressContactV160(a,b){
    const emailA=snNormTextV160(a?.email),emailB=snNormTextV160(b?.email);
    if(emailA&&emailB&&emailA===emailB)return true;
    const nameA=snContactNameV160(a),nameB=snContactNameV160(b);
    if(!nameA||!nameB||nameA!==nameB)return false;
    const phoneA=snContactPhoneV160(a),phoneB=snContactPhoneV160(b);
    if(phoneA&&phoneB&&phoneA===phoneB)return true;
    const placeA=snContactPlaceV160(a),placeB=snContactPlaceV160(b);
    if(placeA&&placeB&&placeA===placeB)return true;
    return false;
  }
  function snSocialToAddressContactV160(rec){
    const phoneNumber=String(rec.phone||'').trim(),mobileNumber=String(rec.mobile||'').trim(),faxNumber=String(rec.fax||'').trim();
    const contact={
      status:rec.status||'Aktiv',role:rec.role||'Soziales Netzwerk',detail:rec.detail||'',roleDetail:rec.detail||'',
      salutation:rec.salutation||'',title:rec.title||'',firstName:rec.firstName||'',lastName:rec.lastName||'',institution:rec.institution||'',
      birthName:rec.birthName||'',birthDate:rec.birthDate||'',birthPlace:rec.birthPlace||'',birthCountry:rec.birthCountry||'',
      nationality:rec.nationality||'',religion:rec.religion||'',
      street:rec.street||'',house:rec.house||'',houseLetter:rec.houseLetter||'',postal:rec.postal||'',city:rec.city||'',
      postbox:rec.postbox||'',foreignAddress:rec.foreignAddress||'',
      phoneArea:rec.phoneArea||'',phoneNumber,phone:[rec.phoneArea,phoneNumber].filter(Boolean).join('/'),
      mobileArea:rec.mobileArea||'',mobileNumber,mobile:[rec.mobileArea,mobileNumber].filter(Boolean).join('/'),
      faxArea:rec.faxArea||'',faxNumber,fax:[rec.faxArea,faxNumber].filter(Boolean).join('/'),
      email:rec.email||'',fileNumber:rec.fileNumber||'',reference:rec.reference||'',iban:rec.iban||'',bic:rec.bic||'',bankName:rec.bankName||''
    };
    try{contact.key=window.phase5ContactKey?window.phase5ContactKey(contact):contactKey(contact)}catch(_e){}
    return contact;
  }
  function snAddSocialContactToAddressbookV160(rec){
    const contact=snSocialToAddressContactV160(rec);
    if(!snContactNameV160(contact)&&!snNormTextV160(contact.email)&&!snContactPhoneV160(contact))return false;
    const list=state.caseData.contacts=Array.isArray(state.caseData.contacts)?state.caseData.contacts:[];
    if(list.some(c=>c&&!c.__merged&&snSameAddressContactV160(c,contact)))return false;
    list.push(contact);
    return true;
  }
  window.saveSocialNetworkEntry=async function(){
    const val=id=>document.getElementById(id)?.value.trim()||'';
    const firstName=val('snFirstName'),lastName=val('snLastName'),institution=val('snInstitution');
    if(!firstName&&!lastName&&!institution){toast('Bitte mindestens Name oder Institution angeben.');return}
    const isNewSocialEntry=socialEditorIndexV160<0;
    const rec={
      status:val('snStatus')||'Aktiv',role:val('snRole'),detail:val('snDetail'),salutation:val('snSalutation'),title:val('snTitle'),
      firstName,lastName,institution,
      birthName:val('snBirthName'),birthDate:val('snBirthDate'),birthPlace:val('snBirthPlace'),birthCountry:val('snBirthCountry'),
      nationality:val('snNationality'),religion:val('snReligion'),
      street:val('snStreet'),house:val('snHouse'),houseLetter:val('snHouseLetter'),postal:val('snPostal'),city:val('snCity'),
      postbox:val('snPostbox'),foreignAddress:val('snForeignAddress'),
      phoneArea:val('snPhoneArea'),phone:val('snPhone'),mobileArea:val('snMobileArea'),mobile:val('snMobile'),
      faxArea:val('snFaxArea'),fax:val('snFax'),email:val('snEmail'),
      fileNumber:val('snFileNumber'),reference:val('snReference'),iban:val('snIban'),bic:val('snBic'),bankName:val('snBankName'),
      contactClass:val('snContactClass'),relationshipCode:val('snRelationshipCode'),sameHousehold:val('snSameHousehold'),contactFrequency:val('snContactFrequency'),lastContactDate:val('snLastContactDate'),relationshipQuality:val('snRelationshipQuality'),
      supportTypes:[...document.querySelectorAll('.snSupportType:checked')].map(input=>input.value),supportDescription:val('snSupportDescription'),conflictStatus:val('snConflictStatus'),conflictDescription:val('snConflictDescription'),
      reportRelevant:Boolean(document.getElementById('snReportRelevant')?.checked),reportNotes:val('snReportNotes'),verifiedAt:val('snVerifiedAt'),evidenceSource:val('snEvidenceSource')
    };
    const __snSel=document.getElementById('snTargetCase');
    const __snActive=window.__activeServerCaseId||'';
    const __snTarget=__snSel?__snSel.value:'';
    // Fallübergreifend: neuen Kontakt in einen ANDEREN geladenen Fall schreiben, ohne den aktiven zu verlassen.
    if(__snTarget && __snTarget!==__snActive && window.__appMode==='online' && typeof window.__withCaseWrite==='function'){
      const __snLabel=(__snSel.options[__snSel.selectedIndex]||{}).text||'';
      try{
        await window.__withCaseWrite(__snTarget, ()=>{
          const a=state.caseData.socialNetwork=state.caseData.socialNetwork||[];
          a.push(rec);
          if(isNewSocialEntry)snAddSocialContactToAddressbookV160(rec);
        });
        closeModal();
        if(window.toast)toast('Kontakt in Fall „'+__snLabel+'" gespeichert.');
      }catch(_e){ if(window.toast)toast('Speichern im Zielfall fehlgeschlagen.'); }
      return;
    }
    const arr=state.caseData.socialNetwork=state.caseData.socialNetwork||[];
    if(socialEditorIndexV160>=0)arr[socialEditorIndexV160]=rec;else arr.push(rec);
    const addedToAddressbook=isNewSocialEntry&&snAddSocialContactToAddressbookV160(rec);
    saveState();window.__mobileUI?.acceptContactForm();closeModal();renderCaseReview();
    if(addedToAddressbook&&window.toast)toast('Kontakt gespeichert und ins Adressbuch übernommen.');
  };
})();
