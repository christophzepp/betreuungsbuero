
/* Version 1.60 – Telefon/Mobil/Fax der betroffenen Person: eigener Editor mit getrennten
   Vorwahl-/Nummernfeldern (wie beim Editor für das Soziale Netzwerk). Das kombinierte
   Anzeigefeld (data-casepath="person.landline"/"person.mobile"/"person.fax") speichert Vorwahl
   und Nummer bereits zusammengefügt; Eingaben darin lassen sich beim Excel-Export nicht wieder
   zuverlässig in die getrennten Vorwahl-/Nummern-Spalten zerlegen. */
(function(){
  'use strict';

  /* phoneV156 ist innerhalb der IIFE von masterdata-v156 deklariert und daher hier nicht
     erreichbar (auch nicht über window) - lokales Äquivalent zum Zusammenfügen von Vorwahl+Nummer. */
  function phoneJoinV160(...parts){return parts.map(v=>String(v??'').trim()).filter(Boolean).join(' ').replace(/\s+/g,' ').trim()}

  /* Ergänzt die von masterdata-v156 bereits eingelesenen Kontaktdaten um die dort zu einem
     Anzeigestring zusammengefügten, aber nie getrennt gespeicherten Vorwahl-/Nummernteile. */
  const oldExtractMasterPersonContactV160=window.extractMaster||extractMaster;
  window.extractMaster=function(master,history,assets,life,reporting){
    oldExtractMasterPersonContactV160(master,history,assets,life,reporting);
    const d=state.caseData;
    const h=XLSX.header(master,['Straße','PLZ','Ort','Mail']);
    if(!h)return;
    const idx=(...aliases)=>{for(const a of aliases){const i=h.norm.indexOf(norm(a));if(i>=0)return i}return-1};
    const row=master[h.r+1]||[];
    const get=(...aliases)=>{const i=idx(...aliases);return i>=0?String(row[i]??'').trim():''};
    d.person.landlineArea=get('Vorwahl Telefon');
    d.person.landlineNumber=get('Telefon');
    d.person.mobileArea=get('Vorwahl Mobil');
    d.person.mobileNumber=get('Mobil');
    d.person.faxArea=get('Vorwahl Fax');
    d.person.faxNumber=get('Fax');
  };
  try{extractMaster=window.extractMaster}catch(_e){}

  function pcField(id,label,value,wide=false,type='text',comboKey=''){
    const combo=comboKey?` data-combo="${escAttr(comboKey)}" autocomplete="off"`:'';
    return `<div class="${wide?'wide':''}"><label>${esc(label)}</label><input id="${id}" type="${type}"${combo} value="${escAttr(value||'')}"></div>`;
  }
  window.personContactEditorHTML=function(){
    const p=state.caseData.person||{};
    return `<div class="person-contact-editor-shell" style="display:flex;flex-direction:column;min-height:0;max-height:76vh">
    <div class="person-contact-editor-source" style="flex:0 0 auto;display:flex;justify-content:flex-end;padding:0 2px 10px">
      <button type="button" class="btn light" onclick="window.__pcPickFromAddressbook()" title="Daten eines vorhandenen Kontakts aus dem Adressbuch übernehmen">Aus Adressbuch übernehmen</button>
    </div>
    <div class="person-contact-editor-scroll" style="flex:1 1 auto;min-height:0;overflow:auto;padding:0 4px 4px">
      <div class="person-contact-editor-panel" data-pc-panel="address">
        <div class="addressbook-editor-grid">
          <div class="addressbook-editor-section">Anschrift</div>
          ${pcField('pcStreet','Straße',p.street||p.streetOnly,true)}
          <div class="wide person-contact-editor-pair mobile-contact-pair mobile-contact-pair-house" style="display:grid;grid-template-columns:1fr 90px;gap:8px"><div><label>Hausnummer</label><input id="pcHouse" data-combo="sd_hausnummer" autocomplete="off" value="${escAttr(p.house||p.houseNumber||'')}"></div><div><label>Zusatz</label><input id="pcHouseLetter" data-combo="sd_hausbuchstabe" autocomplete="off" value="${escAttr(p.houseLetter||'')}"></div></div>
          ${pcField('pcPostal','PLZ',p.postal||p.postalCode,false,'text','sd_plz')}
          ${pcField('pcCity','Ort',p.city,false,'text','sd_ort')}
          ${pcField('pcPostbox','Postfach',p.postbox)}
          ${pcField('pcCountry','Land',p.country,false,'text','sd_land')}
          ${pcField('pcForeignCity','Ort (Ausland)',p.foreignCity,true,'text','sd_ort')}
          ${pcField('pcInstitution','Institution',p.institution,true,'text','sd_institution')}
        </div>
      </div>
      <div class="person-contact-editor-panel" data-pc-panel="contact">
        <div class="addressbook-editor-grid">
          <div class="addressbook-editor-section">Kontakt</div>
          <div class="wide person-contact-editor-pair mobile-contact-pair mobile-contact-pair-phone" style="display:grid;grid-template-columns:90px 1fr;gap:8px"><div><label>Vorwahl</label><input id="pcLandlineArea" data-combo="sd_vorwahl_festnetz" autocomplete="off" value="${escAttr(p.landlineArea||'')}"></div><div><label>Telefon</label><input id="pcLandlineNumber" value="${escAttr(p.landlineNumber||'')}"></div></div>
          <div class="wide person-contact-editor-pair mobile-contact-pair mobile-contact-pair-phone" style="display:grid;grid-template-columns:90px 1fr;gap:8px"><div><label>Vorwahl Mobil</label><input id="pcMobileArea" data-combo="sd_vorwahl_mobil" autocomplete="off" value="${escAttr(p.mobileArea||'')}"></div><div><label>Mobil</label><input id="pcMobileNumber" value="${escAttr(p.mobileNumber||'')}"></div></div>
          <div class="wide person-contact-editor-pair mobile-contact-pair mobile-contact-pair-phone" style="display:grid;grid-template-columns:90px 1fr;gap:8px"><div><label>Vorwahl Fax</label><input id="pcFaxArea" data-combo="sd_vorwahl_festnetz" autocomplete="off" value="${escAttr(p.faxArea||'')}"></div><div><label>Fax</label><input id="pcFaxNumber" value="${escAttr(p.faxNumber||'')}"></div></div>
          ${pcField('pcEmail','E-Mail',p.email,true,'email')}
        </div>
      </div>
    </div>
    <div class="person-contact-editor-actions" style="flex:0 0 auto;display:flex;gap:8px;justify-content:flex-end;padding-top:12px;margin-top:4px;border-top:1px solid var(--line)"><button class="btn secondary" onclick="closeModal()">Abbrechen</button><button class="btn" onclick="savePersonContactEditor()">Speichern</button></div>
    </div>`;
  };
  window.openPersonContactEditor=function(){
    document.getElementById('modalTitle').textContent=document.documentElement.classList.contains('mobile-online-active')?'Kontaktdaten bearbeiten':'Kontaktdaten der betroffenen Person bearbeiten';
    document.getElementById('modalBody').innerHTML=window.personContactEditorHTML();
    document.getElementById('modal').classList.remove('hidden');
    window.__mobileUI?.adoptContactForm();
  };
  window.savePersonContactEditor=function(){
    const val=id=>document.getElementById(id)?.value.trim()||'';
    const p=state.caseData.person=state.caseData.person||{};
    p.street=val('pcStreet');p.streetOnly=p.street;
    p.house=val('pcHouse');p.houseNumber=p.house;
    p.houseLetter=val('pcHouseLetter');
    p.postal=val('pcPostal');p.postalCode=p.postal;
    p.city=val('pcCity');
    p.postbox=val('pcPostbox');
    p.foreignCity=val('pcForeignCity');
    p.country=val('pcCountry');
    p.institution=val('pcInstitution');
    p.landlineArea=val('pcLandlineArea');p.landlineNumber=val('pcLandlineNumber');
    p.mobileArea=val('pcMobileArea');p.mobileNumber=val('pcMobileNumber');
    p.faxArea=val('pcFaxArea');p.faxNumber=val('pcFaxNumber');
    p.email=val('pcEmail');
    /* Kombinierte Anzeigestrings (werden von vielen Dokumentvorlagen über sourcePath:'person.phone'
       etc. gelesen) aus den getrennten Feldern neu zusammensetzen, damit beide Darstellungen
       konsistent bleiben. */
    p.landline=phoneJoinV160(p.landlineArea,p.landlineNumber);
    p.mobile=phoneJoinV160(p.mobileArea,p.mobileNumber);
    p.fax=phoneJoinV160(p.faxArea,p.faxNumber);
    p.phone=p.landline||p.mobile;
    const street=[p.street,[p.house,p.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();
    const city=[p.postal,p.city].filter(Boolean).join(' ').trim();
    p.address=[street||(p.postbox?`Postfach ${p.postbox}`:''),city,p.foreignCity,p.country].filter(Boolean).join(', ');
    saveState();window.__mobileUI?.acceptContactForm();closeModal();renderCaseReview();deriveCaseData();seedAllReports();
  };
  /* Telefon/Mobil/Fax wieder als drei GETRENNTE Felder anzeigen (Nutzerwunsch) - jedes zeigt
     Vorwahl+Nummer zusammengefügt, ist aber schreibgeschützt: die eigentliche Bearbeitung läuft
     ausschließlich über den Editor (Button oben im Cluster-Titel), damit Vorwahl und Nummer beim
     Speichern zuverlässig getrennt bleiben. */
  function personContactPhoneFieldV160(label,area,number){
    const value=[area,number].filter(Boolean).join(' ');
    return `<div class="master-field-v156"><label>${esc(label)}</label><input value="${escAttr(value)}" placeholder="${MISSING_V156_FALLBACK}" readonly></div>`;
  }
  window.personContactPhoneFieldsV160=function(){
    const p=state.caseData.person||{};
    return personContactPhoneFieldV160('Telefon',p.landlineArea,p.landlineNumber)
      +personContactPhoneFieldV160('Mobil',p.mobileArea,p.mobileNumber)
      +personContactPhoneFieldV160('Fax',p.faxArea,p.faxNumber);
  };
  /* Button oben im Cluster-Titel (Nutzerwunsch: nicht mehr zwischen den Feldern versteckt).
     event.preventDefault()/stopPropagation() verhindern, dass der Klick zusätzlich das <details>-
     Element auf-/zuklappt, da der Button innerhalb von <summary> liegt. */
  window.personContactEditButtonV160=function(){
    return `<button type="button" class="master-row-edit-v160 person-contact-edit-top-v160" onclick="event.preventDefault();event.stopPropagation();openPersonContactEditor()" title="Kontaktdaten bearbeiten">✎ Bearbeiten</button>`;
  };
  const MISSING_V156_FALLBACK='--';
})();
