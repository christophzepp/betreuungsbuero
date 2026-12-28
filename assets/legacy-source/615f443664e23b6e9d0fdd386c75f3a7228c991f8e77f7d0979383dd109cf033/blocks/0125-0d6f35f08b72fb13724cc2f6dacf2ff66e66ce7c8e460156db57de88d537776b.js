
(function(){
  'use strict';
  const MISSING_V156='--';
  if(typeof window.getPath!=='function')window.getPath=function(obj,path){return String(path||'').split('.').reduce((cur,key)=>cur==null?undefined:cur[key],obj)};
  const oldNewStateV156=window.newState||newState;
  window.newState=function(){
    const s=oldNewStateV156();
    const d=s.caseData;
    d.identifiers=[];d.insurances=[];d.assetManagement=[];
    d.person=d.person||{};d.care=d.care||{};d.health=d.health||{};d.accommodation=d.accommodation||{};
    return s;
  };
  try{newState=window.newState}catch(_e){}

  const oldNormalizeStateV156=window.normalizeState||normalizeState;
  window.normalizeState=function(){
    oldNormalizeStateV156();
    const d=state.caseData=state.caseData||{};
    for(const k of ['person','care','health','accommodation','provisions','derived'])d[k]=d[k]||{};
    for(const k of ['benefits','banks','identifiers','insurances','assetManagement','socialNetwork','contacts','history'])d[k]=Array.isArray(d[k])?d[k]:[];
    d.health.marks=Array.isArray(d.health.marks)?d.health.marks:String(d.health.marks||'').split(/[,;]+/).map(x=>x.trim()).filter(Boolean);
    for(const row of d.identifiers){row.number=String(row.number||MISSING_V156);row.validUntil=String(row.validUntil||MISSING_V156);row.status=String(row.status||MISSING_V156)}
    for(const key of Object.keys(d.provisions||{})){const p=d.provisions[key];if(p&&typeof p==='object')p.fileNumber=String(p.fileNumber||MISSING_V156)}
  };
  try{normalizeState=window.normalizeState}catch(_e){}
  window.normalizeState();

  function txtV156(v){return String(v??'').trim()}
  function missingV156(v){const s=txtV156(v);return s||MISSING_V156}
  /* Zeigt den MISSING_V156-Sentinelwert ("--") NICHT als tatsächlichen Feldinhalt an, sondern
     als grauen Platzhalter (siehe placeholder="${MISSING_V156}" an den Eingabefeldern) - sonst
     müsste man bei jedem neu angelegten Feld erst "--" manuell herauslöschen, bevor man den
     echten Wert eintippen kann. Der Datenmodell-Wert bleibt unverändert "--", nur die Anzeige im
     <input value="..."> wird auf leer gesetzt. */
  function dispV156(v){return v===MISSING_V156?'':(v??'')}
  function headerV156(rows,groups){
    const wanted=groups.map(g=>(Array.isArray(g)?g:[g]).map(norm));
    for(let r=0;r<rows.length;r++){
      const row=rows[r]||[],nv=row.map(norm);
      if(wanted.every(group=>group.some(alias=>nv.includes(alias))))return {r,row,norm:nv};
    }
    return null;
  }
  function idxV156(h,...aliases){
    if(!h)return-1;const list=aliases.flat().map(norm);
    for(const a of list){const i=h.norm.indexOf(a);if(i>=0)return i}
    for(const a of list){const i=h.norm.findIndex(x=>x.includes(a)||a.includes(x));if(i>=0)return i}
    return-1;
  }
  function valV156(row,h,...aliases){const i=idxV156(h,...aliases);return i>=0?(row?.[i]??''):''}
  function phoneV156(...parts){return parts.map(txtV156).filter(Boolean).join(' ').replace(/\s+/g,' ').trim()}
  function sectionEndV156(rows,start,patterns){
    for(let r=start;r<rows.length;r++){const a=norm(rows[r]?.[0]);if(patterns.some(p=>a.includes(norm(p))))return r}
    return rows.length;
  }
  function parseSgbV156(basis){
    const s=txtV156(basis),m=s.match(/^([IVXLCDM]+)\s*\((\d+)\)\s*[-–]\s*(.*)$/i);
    return m?{sgbRoman:m[1].toUpperCase(),sgbNumber:m[2],sgbName:m[3].trim()}:{sgbRoman:'',sgbNumber:'',sgbName:s};
  }
  function provisionKeyV156(label){return typeof provisionKey==='function'?provisionKey(label):norm(label).replaceAll(' ','_')}

  const oldExtractMasterV156=window.extractMaster||extractMaster;
  window.extractMaster=function(master,history,assets,life,reporting){
    oldExtractMasterV156(master,history,assets,life,reporting);
    const d=state.caseData;

    const pH=headerV156(master,[['Vorname'],['Nachname']]);
    if(pH){const row=master[pH.r+1]||[];
      d.person.firstName=txtV156(valV156(row,pH,'Vorname'));
      d.person.lastName=txtV156(valV156(row,pH,'Nachname'));
      d.person.birthName=txtV156(valV156(row,pH,'Geburtsname','Geburtsanme','Geburtsname der betroffenen Person'));
      d.person.salutation=txtV156(valV156(row,pH,'Anrede'));
      d.person.title=txtV156(valV156(row,pH,'Titel'));
      d.person.gender=txtV156(valV156(row,pH,'Geschlecht'));
      const n1=txtV156(valV156(row,pH,'Nationalität 1','Nationalität','Staatsangehörigkeit 1'));
      const n2=txtV156(valV156(row,pH,'Nationalität 2','Staatsangehörigkeit 2'));
      d.person.nationality=n1;d.person.nationality2=n2;d.person.nationalities=[n1,n2].filter(Boolean);
      d.person.maritalStatus=txtV156(valV156(row,pH,'Familienstand'));
      d.person.maritalSince=fmtDEDate(valV156(row,pH,'Familienstand seit','Familienstand seit…'));
      d.person.religion=txtV156(valV156(row,pH,'Religionszugehörigkeit','Religion'));
    }
    const bH=headerV156(master,[['Geburtsdatum'],['Geburtsort']]);
    if(bH){const row=master[bH.r+1]||[];d.person.birthDate=fmtDEDate(valV156(row,bH,'Geburtsdatum'));d.person.age=txtV156(valV156(row,bH,'Alter'));d.person.birthPlace=txtV156(valV156(row,bH,'Geburtsort'));d.person.birthCountry=txtV156(valV156(row,bH,'Geburtsland'))}

    const cH=headerV156(master,[['Straße'],['PLZ'],['Ort'],['Mail']]);
    if(cH){const row=master[cH.r+1]||[];
      d.person.street=txtV156(valV156(row,cH,'Straße'));d.person.houseNumber=txtV156(valV156(row,cH,'Hausnummer'));d.person.house=d.person.houseNumber;d.person.houseLetter=txtV156(valV156(row,cH,'Hausbuchstabe'));
      d.person.postalCode=txtV156(valV156(row,cH,'PLZ'));d.person.postal=d.person.postalCode;d.person.city=cleanTown(valV156(row,cH,'Ort'));d.person.postbox=txtV156(valV156(row,cH,'Postfach'));
      d.person.foreignCity=txtV156(valV156(row,cH,'Ort (Ausland)','Auslandsort'));d.person.country=txtV156(valV156(row,cH,'Land'));d.person.institution=txtV156(valV156(row,cH,'Institution'));
      d.person.landline=phoneV156(valV156(row,cH,'Ländervorwahl'),valV156(row,cH,'Vorwahl Telefon'),valV156(row,cH,'Telefon'));
      d.person.mobile=phoneV156(valV156(row,cH,'Ländervorwahl Mobil','Ländervorwahl'),valV156(row,cH,'Vorwahl Mobil'),valV156(row,cH,'Mobil'));
      d.person.phone=d.person.landline||d.person.mobile;d.person.email=txtV156(valV156(row,cH,'Mail','E-Mail'));
      d.person.fax=phoneV156(valV156(row,cH,'Ländervorwahl Fax','Ländervorwahl'),valV156(row,cH,'Vorwahl Fax'),valV156(row,cH,'Fax'));
      const street=[d.person.street,[d.person.houseNumber,d.person.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();
      const city=[d.person.postalCode,d.person.city].filter(Boolean).join(' ').trim();
      d.person.address=[street||(d.person.postbox?`Postfach ${d.person.postbox}`:''),city,d.person.foreignCity,d.person.country].filter(Boolean).join(', ');
    }

    const careH=headerV156(master,[['Behörde'],['Ort'],['Aktenzeichen']]);
    if(careH){
      const end=sectionEndV156(master,careH.r+1,['Aufgabenkreise','Gesundheit & Pflege']);
      for(let r=careH.r+1;r<end;r++){
        const row=master[r]||[],kind=norm(valV156(row,careH,'Behörde'));if(!kind)continue;
        const city=cleanTown(valV156(row,careH,'Ort')),file=txtV156(valV156(row,careH,'Aktenzeichen'));
        if(kind.includes('betreuungsbehorde')||kind.includes('betreungsbehorde')){d.care.authorityName=city?`Betreuungsbehörde ${city}`:'Betreuungsbehörde';d.care.authorityCity=city;d.care.authorityFileNumber=file||MISSING_V156}
        if(kind.includes('betreuungsgericht')){
          d.care.courtCity=city;d.care.fileNumber=file;d.care.courtName=city?`Amtsgericht ${city}`:d.care.courtName;
          d.care.requestDate=fmtDEDate(valV156(row,careH,'eA vom','eA vom…'));
          d.care.handoverDate=fmtDEDate(valV156(row,careH,'Übergabe an Geschäftsstelle am','Übergabe an Geschäftsstelle am…'));
          d.care.orderDate=fmtDEDate(valV156(row,careH,'Beschluss vom','Beschluss vom…'));
          d.care.startDate=fmtDEDate(valV156(row,careH,'Betreuung seit','Betreuung seit…'));
          d.care.reportPeriod=txtV156(valV156(row,careH,'Berichtzeitraum','Berichtszeitraum'));
          d.care.endDate=fmtDEDate(valV156(row,careH,'Betreuungsende am','Betreuungsende am…'));
          /* Vergütungsangaben (25.08.2026): tolerant einlesen — in der Excel darf Klartext ODER
             der interne Code stehen (groß/klein egal), __careVerguetungTextZuCode übersetzt beides
             auf den Antrags-Code. Bewusst exakter norm-Vergleich statt idxV156: dessen unscharfer
             Teilstring-Rückfall träfe bei fehlender Spalte die erste leere Kopfzelle (leerer
             String ist in jedem Alias enthalten) und würde den Maskenbestand fälschlich leeren.
             Fehlt die Spalte (Alt-Mappe), bleibt der Bestand unangetastet; Unbekanntes (null)
             wird verworfen, nie geraten. */
          for(const[vgPath,vgLabel]of(window.__careVerguetungSpalten||[])){
            const vgIdx=careH.norm.indexOf(norm(vgLabel));
            if(vgIdx<0)continue;
            const vgCode=window.__careVerguetungTextZuCode(vgPath,row[vgIdx]);
            if(vgCode!==null)d.care[vgPath.split('.')[1]]=vgCode;
          }
        }
      }
    }

    const hH=headerV156(master,[['Pflegegrad'],['GdB'],['Zuzahlungsbefreiung'],['Wertmarke']]);
    if(hH){const row=master[hH.r+1]||[];d.health.careLevel=txtV156(valV156(row,hH,'Pflegegrad'));d.health.disabilityDegree=txtV156(valV156(row,hH,'GdB'));
      d.health.marks=[];hH.norm.forEach((label,i)=>{if(label.startsWith('merkzeichen')){const v=txtV156(row[i]);if(v)d.health.marks.push(v)}});d.health.marksText=d.health.marks.join(', ');
      d.health.copaymentExemptionYear=txtV156(valV156(row,hH,'Zuzahlungsbefreiung'));d.health.valueStamp=txtV156(valV156(row,hH,'Wertmarke'));
    }

    const benH=headerV156(master,[['Leistungsbezug'],['Art der Leistung'],['Leistungsträger']]);d.benefits=[];
    if(benH){const end=sectionEndV156(master,benH.r+1,['Personenidentifikationsnummern']);for(let r=benH.r+1;r<end;r++){const row=master[r]||[],category=txtV156(valV156(row,benH,'Leistungsbezug')),basis=txtV156(valV156(row,benH,'Antragsberechtigungsgrundlage')),benefitName=txtV156(valV156(row,benH,'Art der Leistung')),applicationDate=fmtDEDate(valV156(row,benH,'Antragsstellung am','Antragstellung am')),validUntil=fmtDEDate(valV156(row,benH,'Laufzeit bis')),provider=txtV156(valV156(row,benH,'Leistungsträger')),fileNumber=txtV156(valV156(row,benH,'Aktenzeichen'));
      if(!category)continue;if(![basis,benefitName,applicationDate,validUntil,provider,fileNumber].some(Boolean))continue;const sgb=parseSgbV156(basis);
      d.benefits.push({category,type:category,basis,sgbRoman:sgb.sgbRoman,sgbNumber:sgb.sgbNumber,sgbName:sgb.sgbName,benefitName,benefit:benefitName,applicationDate,from:applicationDate,validUntil,to:validUntil,provider,fileNumber:fileNumber||MISSING_V156});
    }}

    const idH=headerV156(master,[['Art'],['Nummer'],['Laufzeit bis'],['Status']]);d.identifiers=[];
    if(idH){const end=sectionEndV156(master,idH.r+1,['Versicherungen','Versicherung']);for(let r=idH.r+1;r<end;r++){const row=master[r]||[],type=txtV156(valV156(row,idH,'Art'));if(!type||/^\d+\./.test(type))continue;d.identifiers.push({type,number:missingV156(valV156(row,idH,'Nummer')),validUntil:missingV156(fmtDEDate(valV156(row,idH,'Laufzeit bis'))),status:missingV156(valV156(row,idH,'Status'))})}}
    const findId=rx=>d.identifiers.find(x=>rx.test(norm(x.type)))?.number||'';d.person.taxId=findId(/steuer id/);d.person.pensionInsuranceNumber=findId(/rv nummer|rentenversicherung/);d.person.identityCardNumber=findId(/bundespersonalausweis/);

    const insH=headerV156(master,[['Versicherung'],['Institutionsname'],['Versicherungsnummer']]);d.insurances=[];
    if(insH){const end=sectionEndV156(master,insH.r+1,['Bankdaten']);for(let r=insH.r+1;r<end;r++){const row=master[r]||[],type=txtV156(valV156(row,insH,'Versicherung'));if(!type||/^\d+\./.test(type))continue;d.insurances.push({type,institution:txtV156(valV156(row,insH,'Institutionsname')),number:missingV156(valV156(row,insH,'Versicherungsnummer')),details:txtV156(row[3])})}}
    const healthInsurance=d.insurances.find(x=>/gesundheitsversicherung|krankenversicherung/.test(norm(x.type)));if(healthInsurance){d.health.insurer=healthInsurance.institution;d.health.insuranceNumber=healthInsurance.number}

    const bankH=headerV156(master,[['Kontoart'],['Institutionsname'],['IBAN'],['BIC']]);d.banks=[];
    if(bankH){const end=sectionEndV156(master,bankH.r+1,['Vermögensverwaltung']);for(let r=bankH.r+1;r<end;r++){const row=master[r]||[],type=txtV156(valV156(row,bankH,'Kontoart')),institution=txtV156(valV156(row,bankH,'Institutionsname')),iban=txtV156(valV156(row,bankH,'IBAN')),bic=txtV156(valV156(row,bankH,'BIC'));if(![type,institution,iban,bic].some(Boolean))continue;d.banks.push({type,institution,bankName:institution,iban:iban||MISSING_V156,bic:bic||MISSING_V156,accountHolder:fullName()})}}

    const amH=headerV156(master,[['Taschengeld-/Wochengeld-/Monatsgeld'],['Betrag in €'],['Verfügungsstellung via']]);d.assetManagement=[];
    if(amH){const end=sectionEndV156(master,amH.r+1,['Wohnung und Aufenthalt']);for(let r=amH.r+1;r<end;r++){const row=master[r]||[],type=txtV156(valV156(row,amH,'Taschengeld-/Wochengeld-/Monatsgeld'));if(!type||/^\d+\./.test(type))continue;d.assetManagement.push({type,amount:txtV156(valV156(row,amH,'Betrag in €')),method:txtV156(valV156(row,amH,'Verfügungsstellung via','Verfügungsstellung via…'))})}}

    const accH=headerV156(master,[['Unterkunftsart'],['Miete / Unterbringungskosten monatlich in €'],['Warmwasseraufbereitung']]);
    if(accH){const row=master[accH.r+1]||[];d.accommodation.type=txtV156(valV156(row,accH,'Unterkunftsart'));d.accommodation.monthlyCost=txtV156(valV156(row,accH,'Miete / Unterbringungskosten monatlich in €'));d.accommodation.basicRent=d.accommodation.monthlyCost;d.accommodation.serviceCosts=txtV156(valV156(row,accH,'Nebenkosten in €'));d.accommodation.electricityCosts=txtV156(valV156(row,accH,'Nebenkosten Strom in €'));d.accommodation.gasCosts=txtV156(valV156(row,accH,'Nebenkosten Gas in €'));d.accommodation.heating=txtV156(valV156(row,accH,'Heizung'));d.accommodation.heatingCosts=d.accommodation.gasCosts;d.accommodation.hotWaterPreparation=txtV156(valV156(row,accH,'Warmwasseraufbereitung'))}

    const provH=headerV156(master,[['Art'],['Status'],['Aktenzeichen']]);d.provisions=d.provisions||{};
    if(provH){const end=sectionEndV156(master,provH.r+1,['Soziales Netzwerk']);for(let r=provH.r+1;r<end;r++){const row=master[r]||[],label=txtV156(valV156(row,provH,'Art'));if(!label||/^\d+\./.test(label))continue;const key=provisionKeyV156(label);if(key)d.provisions[key]={label,status:txtV156(valV156(row,provH,'Status'))||MISSING_V156,fileNumber:missingV156(valV156(row,provH,'Aktenzeichen'))}}}

    const socialH=headerV156(master,[['Status'],['Rolle'],['Rollendetail'],['Vorname'],['Nachname']]);d.socialNetwork=[];
    if(socialH){for(let r=socialH.r+1;r<master.length;r++){const row=master[r]||[],status=txtV156(valV156(row,socialH,'Status'));if(!status)continue;const rec={status,role:txtV156(valV156(row,socialH,'Rolle')),detail:txtV156(valV156(row,socialH,'Rollendetail')),salutation:txtV156(valV156(row,socialH,'Anrede')),title:txtV156(valV156(row,socialH,'Titel')),firstName:txtV156(valV156(row,socialH,'Vorname')),lastName:txtV156(valV156(row,socialH,'Nachname')),institution:txtV156(valV156(row,socialH,'Institution')),birthName:txtV156(valV156(row,socialH,'Geburtsname')),birthDate:fmtDEDate(valV156(row,socialH,'Geburtsdatum')),birthPlace:txtV156(valV156(row,socialH,'Geburtsort')),birthCountry:txtV156(valV156(row,socialH,'Geburtsland')),nationality:txtV156(valV156(row,socialH,'Staatsangehörigkeit')),religion:txtV156(valV156(row,socialH,'Religionszugehörigkeit')),street:txtV156(valV156(row,socialH,'Straße')),house:txtV156(valV156(row,socialH,'Hausnummer')),houseLetter:txtV156(valV156(row,socialH,'Hausbuchstabe')),postal:txtV156(valV156(row,socialH,'PLZ')),city:cleanTown(valV156(row,socialH,'Ort')),phone:phoneV156(valV156(row,socialH,'Vorwahl Telefon'),valV156(row,socialH,'Telefon')),mobile:phoneV156(valV156(row,socialH,'Vorwahl Mobil'),valV156(row,socialH,'Mobil')),email:txtV156(valV156(row,socialH,'Mail'))};rec.fullName=[rec.title,rec.firstName,rec.lastName].filter(Boolean).join(' ')||rec.institution;rec.address=[[rec.street,rec.house].filter(Boolean).join(' '),[rec.postal,rec.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');if(rec.role||rec.firstName||rec.lastName||rec.institution)d.socialNetwork.push(rec)}}

    window.normalizeState();deriveCaseData();matchCourtAddress();seedAllReports();
  };
  try{extractMaster=window.extractMaster}catch(_e){}

  function fieldV156(path,label,wide=false){
    if(path==='care.reportPeriod'){
      const v=dispV156(valueAt(path)),parts=caseReportPeriodParts(v);
      return `<div class="master-field-v156 ${wide?'wide':''}"><label>${esc(label)}</label><div style="display:grid;grid-template-columns:minmax(0,1fr);gap:4px;align-items:start"><input data-casepath="${escAttr(path)}" value="${escAttr(v||'')}" placeholder="01.01. - 31.12." inputmode="numeric" pattern="\\d{2}\\.\\d{2}\\.\\s*-\\s*\\d{2}\\.\\d{2}\\."><details style="min-width:0;width:max-content;max-width:100%"><summary style="cursor:pointer;color:#1f4e78;font-size:12px;font-weight:700;line-height:18px;white-space:nowrap;text-align:left">Zeitraum wählen</summary><div style="display:grid;grid-template-columns:repeat(2,95px);gap:6px;margin-top:5px;align-items:center;justify-content:start"><input data-period-part="from" value="${escAttr(parts.from)}" placeholder="01.01." inputmode="numeric" pattern="\\d{2}\\.\\d{2}\\."><input data-period-part="to" value="${escAttr(parts.to)}" placeholder="31.12." inputmode="numeric" pattern="\\d{2}\\.\\d{2}\\."><button type="button" class="btn light" style="width:95px;height:34px;padding:0 8px;font-size:12px;line-height:1.1" onclick="window.__caseReportPeriodFull(this)">Ganzes Jahr</button><button type="button" class="btn" style="width:95px;height:34px;padding:0 8px;font-size:12px;line-height:1.1" onclick="window.__caseReportPeriodApply(this)">Speichern</button></div></details></div></div>`;
    }
    /* Verguetungsangaben: gleiche Auswahlliste wie in der klassischen Maske - der Wert wandert
       ueber dieselbe data-casepath-Bindung, ein `select` feuert dort ebenfalls `input`. */
    if((window.__careVerguetungsAuswahl||{})[path])return caseReviewAuswahlHTML(path,label,dispV156(valueAt(path)),`master-field-v156 ${wide?'wide':''}`);
    return `<div class="master-field-v156 ${wide?'wide':''}"><label>${esc(label)}</label><input data-casepath="${escAttr(path)}" value="${escAttr(dispV156(valueAt(path)))}" placeholder="${MISSING_V156}"></div>`;
  }
  const arrayDefsV156={
    benefits:{columns:[['category','Kategorie'],['basis','SGB / Grundlage'],['benefitName','Leistung'],['applicationDate','Antrag am'],['validUntil','Laufzeit bis'],['provider','Leistungsträger'],['fileNumber','Aktenzeichen']],template:{category:'',basis:'',benefitName:'',applicationDate:'',validUntil:'',provider:'',fileNumber:MISSING_V156}},
    identifiers:{columns:[['type','Art'],['number','Nummer'],['validUntil','Laufzeit bis'],['status','Status']],template:{type:'',number:MISSING_V156,validUntil:MISSING_V156,status:MISSING_V156}},
    insurances:{columns:[['type','Versicherung'],['institution','Institution'],['number','Versicherungsnummer'],['details','Details']],template:{type:'',institution:'',number:MISSING_V156,details:''}},
    banks:{columns:[['type','Kontoart'],['institution','Institut'],['iban','IBAN'],['bic','BIC'],['saldo','Saldo']],template:{type:'',institution:'',bankName:'',iban:MISSING_V156,bic:MISSING_V156,accountHolder:'',saldo:'',saldoDatum:'',verwendungszweck:'',connectionId:''}},
    assetManagement:{columns:[['type','Verfügungsart'],['amount','Betrag in €'],['method','Bereitstellung über']],template:{type:'',amount:'',method:''}},
    socialNetwork:{columns:[['role','Rolle'],['detail','Rollendetail'],['fullName','Name / Institution'],['address','Anschrift'],['phone','Telefon'],['mobile','Mobil'],['email','E-Mail']],template:{status:'Aktiv',role:'',detail:'',salutation:'',title:'',firstName:'',lastName:'',institution:'',street:'',house:'',postal:'',city:'',phone:'',mobile:'',email:'',fullName:'',address:''}}
  };
  function tableV156(path,compact=false){const def=arrayDefsV156[path],rows=getPath(state.caseData,path)||[],hasMultipleActions=path==='banks';return `<div class="master-table-wrap-v156"><table class="master-table-v156 mobile-card-table ${compact?'compact':''}"><thead><tr>${def.columns.map(c=>`<th>${esc(c[1])}</th>`).join('')}<th>${hasMultipleActions?'Aktionen':''}</th></tr></thead><tbody>${rows.length?rows.map((row,i)=>`<tr>${def.columns.map(([prop,label])=>`<td data-mobile-label="${escAttr(label)}"><input data-array-path-v156="${path}" data-array-index-v156="${i}" data-array-prop-v156="${prop}" value="${escAttr(dispV156(row?.[prop]))}" placeholder="${MISSING_V156}"></td>`).join('')}<td data-mobile-label="${hasMultipleActions?'Aktionen':''}" class="master-row-actions-v156 ${hasMultipleActions?'has-multiple-actions-v156':'has-single-action-v156'}"><div class="master-mobile-action-buttons-v156">${hasMultipleActions?`<button type="button" class="mt-gen-btn-v156" onclick="window.__mtBankIban('${path}',${i})" title="IBAN aus Bankleitzahl + Kontonummer berechnen">IBAN</button><button type="button" class="mt-gen-btn-v156" onclick="window.__mtBankBic('${path}',${i})" title="BIC online aus der IBAN ermitteln">BIC</button>`:''}<button type="button" class="master-row-remove-v156" onclick="removeMasterRowV156('${path}',${i})" title="Eintrag entfernen" aria-label="Eintrag entfernen">×</button></div></td></tr>`).join(''):`<tr><td data-mobile-label="" colspan="${def.columns.length+1}">Keine Einträge erkannt.</td></tr>`}</tbody></table></div><button type="button" class="master-add-v156" onclick="addMasterRowV156('${path}')">Eintrag hinzufügen</button>`}
  window.addMasterRowV156=function(path){
    const def=arrayDefsV156[path];if(!def)return;
    const arr=getPath(state.caseData,path)||[];
    arr.push(JSON.parse(JSON.stringify(def.template)));
    setPath(state.caseData,path,arr);saveState();renderCaseReview();
    /* Ohne Scroll bleibt die neue, leere Zeile unten in der Tabelle unbemerkt – Nutzer haben den
       Eindruck, der Button tue nichts. Kein automatischer Fokus mehr (Nutzerwunsch): das
       Markieren/Fokussieren des letzten Feldes bei jedem Klick war beim Hinzufügen mehrerer
       Zeilen hintereinander störend. */
    requestAnimationFrame(()=>{
      const inputs=[...document.querySelectorAll(`[data-array-path-v156="${path}"]`)];
      const last=inputs[inputs.length-1];
      if(last){last.scrollIntoView({block:'center',behavior:'smooth'})}
    });
  };
  window.removeMasterRowV156=function(path,index){const arr=getPath(state.caseData,path)||[];arr.splice(index,1);setPath(state.caseData,path,arr);saveState();renderCaseReview()};
  // ===== Bank-/ICD-Helfer (global, 2026-07-18) =====
  // Deutsche IBAN aus BLZ (8-stellig) + Kontonummer (<=10) offline berechnen (ISO 7064 mod-97).
  window.__ibanComputeDE=function(blz,kto){blz=String(blz||'').replace(/\D/g,'');kto=String(kto||'').replace(/\D/g,'');if(blz.length!==8||!kto||kto.length>10)return null;const bban=blz+kto.padStart(10,'0');const rearr=bban+'131400';let rem=0;for(let j=0;j<rearr.length;j++){rem=(rem*10+(rearr.charCodeAt(j)-48))%97;}return 'DE'+String(98-rem).padStart(2,'0')+bban;};
  // BIC online aus einer vollständigen deutschen IBAN ermitteln (openIBAN – öffentlicher Dienst).
  window.__ibanLookupBic=async function(iban){iban=String(iban||'').replace(/\s+/g,'').toUpperCase();if(!/^DE\d{20}$/.test(iban))return null;try{const r=await fetch('https://openiban.com/validate/'+encodeURIComponent(iban)+'?getBIC=true&validateBankCode=true');if(!r.ok)return null;const jj=await r.json();return (jj&&jj.bankData&&jj.bankData.bic)?{bic:jj.bankData.bic,bank:(jj.bankData.name||'')}:null;}catch(_e){return null;}};
  // ICD-Recherche über die KI-Direktverbindung (Code + exakte Bezeichnung).
  window.__icdLookup=async function(list){const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)||typeof providerCall!=='function')return null;const schema={type:'object',additionalProperties:false,required:['results'],properties:{results:{type:'array',items:{type:'object',additionalProperties:false,required:['icd','text'],properties:{icd:{type:'string'},text:{type:'string'}}}}}};const prompt='Du bist eine erfahrene medizinische Kodierfachkraft. Ordne jedem der folgenden Diagnosetexte den passenden ICD-10-GM-Code (deutsche amtliche Fassung) zu und formuliere die exakte, standardisierte deutsche Diagnosebezeichnung. Gib in results GENAU einen Eintrag pro Eingabe zurück, in identischer Reihenfolge. icd = der Code (z. B. "I25.29"); wenn kein eindeutiger Code bestimmbar ist, lasse icd leer. text = präzise Diagnosebezeichnung.\n\nDIAGNOSEN:\n'+list.map((t,j)=>(j+1)+'. '+t).join('\n');try{const out=await providerCall(prompt,schema,c,[]);return (out&&Array.isArray(out.results))?out.results:null;}catch(_e){return null;}};
  window.__mtBankIban=function(path,i){const rows=getPath(state.caseData,path)||[];const row=rows[i];if(!row)return;const blz=prompt('Bankleitzahl (8-stellig):','');if(blz===null)return;const kto=prompt('Kontonummer:','');if(kto===null)return;const iban=window.__ibanComputeDE(blz,kto);if(!iban){toast('IBAN nicht berechenbar (BLZ 8-stellig, Kontonummer max. 10-stellig).');return;}row.iban=iban;saveState();renderCaseReview();toast('IBAN berechnet: '+iban);};
  window.__mtBankBic=async function(path,i){const rows=getPath(state.caseData,path)||[];const row=rows[i];if(!row)return;if(typeof navigator!=='undefined'&&navigator.onLine===false){toast('Keine Internetverbindung für die BIC-Ermittlung.');return;}toast('BIC wird online ermittelt …');const res=await window.__ibanLookupBic(row.iban);if(!res){toast('BIC konnte nicht ermittelt werden – eine vollständige, gültige IBAN ist nötig.');return;}row.bic=res.bic;if(res.bank&&!String(row.institution||'').trim())row.institution=res.bank;saveState();renderCaseReview();toast('BIC ermittelt: '+res.bic);};
  window.addMarkV156=function(){state.caseData.health.marks=state.caseData.health.marks||[];state.caseData.health.marks.push('');saveState();renderCaseReview();requestAnimationFrame(()=>{const inputs=[...document.querySelectorAll('[data-mark-index-v156]')];const last=inputs[inputs.length-1];if(last)last.scrollIntoView({block:'center',behavior:'smooth'});});};
  window.removeMarkV156=function(index){state.caseData.health.marks.splice(index,1);state.caseData.health.marksText=state.caseData.health.marks.filter(Boolean).join(', ');saveState();renderCaseReview()};
  function marksV156(){const rows=state.caseData.health.marks||[];return `<div class="marks-v156">${rows.length?rows.map((v,i)=>`<div class="mark-v156"><input data-mark-index-v156="${i}" value="${escAttr(v)}" placeholder="Merkzeichen"><button type="button" onclick="removeMarkV156(${i})">×</button></div>`).join(''):'<span class="marks-empty-v156">Keine Merkzeichen eingetragen.</span>'}</div><button type="button" class="master-add-v156" onclick="addMarkV156()">Merkzeichen hinzufügen</button>`}
  function clusterV156(title,body,count='',wide=false,open=false,headerExtra=''){const countText=String(count??'');const _open=(window.__masterClusterOpen&&Object.prototype.hasOwnProperty.call(window.__masterClusterOpen,title))?window.__masterClusterOpen[title]:open;return `<details class="review-block master-cluster-v156 ${wide?'wide':''}" data-cluster-key="${escAttr(title)}" ${_open?'open':''}><summary><h4>${esc(title)}</h4>${headerExtra}${count!==''?`<span class="cluster-count-v156" title="${escAttr(countText)}">${esc(countText)}</span>`:''}</summary><div class="master-cluster-body-v156">${body}</div></details>`}
  window.setAllMasterClustersV156=function(open){document.querySelectorAll('#caseReview details.master-cluster-v156').forEach(box=>{box.open=!!open})};
  function taskAreasBodyV156(){const rows=state.caseData.care.taskAreaDetails||[];return `<div class="task-area-list"><div class="task-area-head"><span>Aufgabenkreis</span><span style="text-align:center">Einwilligungsvorbehalt</span><span></span></div>${rows.length?rows.map((x,i)=>`<div class="task-area-row"><input type="text" value="${escAttr(String(x.name||'').replace(/\u200B/g,''))}" oninput="updateTaskArea(${i},'name',this.value.replace(/\u200B/g,''))"><label class="task-area-consent" title="Einwilligungsvorbehalt für diesen Aufgabenkreis"><input type="checkbox" ${x.consentReservation?'checked':''} onchange="updateTaskArea(${i},'consentReservation',this.checked)"></label><button class="task-area-remove" type="button" onclick="removeTaskArea(${i})" title="Zeile entfernen">×</button></div>`).join(''):`<div class="task-area-row"><span class="task-area-empty-v156">Keine Aufgabenkreise erkannt.</span><span></span><span></span></div>`}</div><button class="master-add-v156" type="button" onclick="addTaskArea()">Aufgabenkreis hinzufügen</button>`}
  // Nutzerwunsch Runde 17: Vorsorge- und Sterbeangelegenheiten hatte als einzige Sektion mit
  // Array-artiger Optik (Art/Status/Aktenzeichen-Tabelle) KEINEN "Eintrag hinzufügen"-Button - im
  // Unterschied zu den echten Array-Sektionen (tableV156) ist provisions aber ein FEST benanntes,
  // schlüsselbasiertes Objekt (siehe provisionKey()) statt eines freien Arrays, daher kein simpler
  // Freitext-Zeilen-Zusatz wie bei tableV156, sondern eine Auswahl aus den bekannten, noch nicht
  // vorhandenen Vorsorgearten.
  // Nutzerwunsch: Katalog der auswählbaren Vorsorge-/Sterbe-Dokumentarten ergänzt. Die ersten acht
  // sind der bisherige Bestand; darunter die gängigen bislang fehlenden Arten. Diese erweitern nur die
  // "Eintrag hinzufügen"-Auswahl – es wird nichts automatisch in einen Fall eingetragen.
  const PROVISION_TYPES_V156=[['patientenverfuegung','Patientenverfügung'],['betreuungsverfuegung','Betreuungsverfügung'],['vorsorgevollmacht','Vorsorgevollmacht'],['testament','Testament'],['vorsorgeregister','Zentrales Vorsorgeregister'],['bestattungsinstitut','Bestattungsinstitut'],['organspende','Organspende'],['totenfuersorge','Totenfürsorge'],['sorgerechtsverfuegung','Sorgerechtsverfügung'],['kontovollmacht','Kontovollmacht (Bank)'],['generalvollmacht','Generalvollmacht'],['bestattungsvorsorge','Bestattungsvorsorgevertrag'],['sterbegeldversicherung','Sterbegeldversicherung'],['erbvertrag','Erbvertrag'],['digitaler_nachlass','Digitaler Nachlass'],['sonstiges_vorsorge','Sonstiges Vorsorgedokument']];
  function registerProvisionComboV156(){
    const key='provision_types_v156',registry=window.__suggestionRegistry;
    if(window.__finComboData&&(!registry||typeof registry.mayOverwrite!=='function'||registry.mayOverwrite(key))){
      window.__finComboData[key]=[['Dokumentarten',PROVISION_TYPES_V156.map(([,label])=>label)]];
    }
  }
  try{(window.__comboKeyDemand=window.__comboKeyDemand||{})['Stammdaten – Vorsorge']=['provision_types_v156']}catch(_e){}
  window.setTimeout(registerProvisionComboV156,0);
  window.addProvisionEntryV156=function(){
    state.caseData.provisions=state.caseData.provisions||{};
    const next=PROVISION_TYPES_V156.find(([key])=>!state.caseData.provisions[key]);
    if(!next)return;
    const [key,label]=next;
    state.caseData.provisions[key]={label,status:'',fileNumber:''};
    saveState();renderCaseReview();
  };
  window.changeProvisionTypeV156=function(oldKey,newValue){
    const typed=String(newValue||'').trim();
    if(!typed){renderCaseReview();return}
    state.caseData.provisions=state.caseData.provisions||{};
    const known=PROVISION_TYPES_V156.find(([key,label])=>key===typed||label.toLocaleLowerCase('de-DE')===typed.toLocaleLowerCase('de-DE'));
    const label=known?known[1]:typed;
    const customSlug=typed.toLocaleLowerCase('de-DE').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,48)||'dokument';
    const newKey=known?known[0]:`custom_${customSlug}`;
    if(newKey===oldKey){
      state.caseData.provisions[oldKey]={...(state.caseData.provisions[oldKey]||{}),label};
      saveState();renderCaseReview();return;
    }
    if(state.caseData.provisions[newKey]){
      if(typeof toast==='function')toast('Diese Dokumentart ist bereits vorhanden.');
      renderCaseReview();
      return;
    }
    const current=state.caseData.provisions[oldKey]||{};
    delete state.caseData.provisions[oldKey];
    state.caseData.provisions[newKey]={...current,label};
    saveState();renderCaseReview();
  };
  window.removeProvisionEntryV156=function(key){
    if(!state.caseData.provisions)return;
    delete state.caseData.provisions[key];
    saveState();renderCaseReview();
  };
  function provisionRowsV156(){
    const entries=Object.entries(state.caseData.provisions||{});
    const missing=PROVISION_TYPES_V156.filter(([key])=>!state.caseData.provisions?.[key]);
    registerProvisionComboV156();
    const addRow=missing.length?`<div class="master-add-row-v156"><button type="button" class="master-add-v156" onclick="addProvisionEntryV156()">Dokument hinzufügen</button></div>`:'';
    // Nutzerwunsch Runde 19: die "Art"-Spalte (Patientenverfügung/Testament/…) stand bisher als
    // reiner unformatierter Fließtext neben den echten <input>-Boxen von Status/Aktenzeichen - ohne
    // eigenen Rahmen wirkte sie dadurch optisch "außerhalb" der Tabelle, waehrend die
    // Eingabefelder rechts daneben ihren eigenen sichtbaren Kasten haben. Als schreibgeschütztes
    // <input readonly> gerendert (gleiche Optik wie andere readonly-Felder in dieser Ansicht, siehe
    // "#caseReview .master-field-v156 input[readonly]") - dadurch teilen sich alle drei Zellen einer
    // Zeile denselben Kasten-Look.
    return `<div class="master-table-wrap-v156"><table class="master-table-v156 mobile-card-table compact"><thead><tr><th>Art</th><th>Status</th><th>Aktenzeichen</th><th></th></tr></thead><tbody>${entries.length?entries.map(([key,p])=>`<tr><td data-mobile-label="Art"><input class="master-provision-type-v156" data-combo="provision_types_v156" autocomplete="off" value="${escAttr(p.label||key)}" onchange="changeProvisionTypeV156('${escAttr(key)}',this.value)"></td><td data-mobile-label="Status"><input data-casepath="provisions.${escAttr(key)}.status" value="${escAttr(dispV156(p.status))}" placeholder="${MISSING_V156}"></td><td data-mobile-label="Aktenzeichen"><input data-casepath="provisions.${escAttr(key)}.fileNumber" value="${escAttr(dispV156(p.fileNumber))}" placeholder="${MISSING_V156}"></td><td data-mobile-label="" class="master-row-actions-v156 has-single-action-v156"><div class="master-mobile-action-buttons-v156"><button type="button" class="master-row-remove-v156" onclick="removeProvisionEntryV156('${escAttr(key)}')" title="Eintrag entfernen" aria-label="Eintrag entfernen">×</button></div></td></tr>`).join(''):'<tr><td data-mobile-label="" colspan="4">Keine Einträge erkannt.</td></tr>'}</tbody></table>${addRow}</div>`;
  }

  window.renderCaseReview=function(){
    const d=state.caseData;window.normalizeState();deriveCaseData();syncTaskAreas();
    const identity=`<div class="master-field-grid-v156 cols3">${fotoTopV156()}${fieldV156('person.title','Titel')}${fieldV156('person.firstName','Vorname')}${fieldV156('person.lastName','Nachname')}${fieldV156('person.birthName','Geburtsname')}${fieldV156('person.gender','Geschlecht')}${fieldV156('person.birthDate','Geburtsdatum')}${fieldV156('person.birthPlace','Geburtsort')}${fieldV156('person.birthCountry','Geburtsland')}${fieldV156('person.nationality','Nationalität 1')}${fieldV156('person.nationality2','Nationalität 2')}${fieldV156('person.maritalStatus','Familienstand')}${fieldV156('person.maritalSince','Familienstand seit')}${fieldV156('person.religion','Religion')}</div>`;
    const contact=`<div class="master-field-grid-v156 cols3">${fieldV156('person.streetOnly','Straße')}${fieldV156('person.houseNumber','Hausnummer')}${fieldV156('person.houseLetter','Hausbuchstabe')}${fieldV156('person.postalCode','PLZ')}${fieldV156('person.city','Ort')}${fieldV156('person.postbox','Postfach')}${fieldV156('person.country','Land')}${fieldV156('person.email','E-Mail')}${typeof personContactPhoneFieldsV160==='function'?personContactPhoneFieldsV160():''}${fieldV156('person.address','Vollständige Anschrift',true)}</div>`;
    const courtIndicator=typeof courtVerificationHTML==='function'?courtVerificationHTML():'';
    const care=`<div class="master-field-grid-v156 cols3">${fieldV156('care.authorityName','Betreuungsbehörde')}${fieldV156('care.authorityCity','Ort der Behörde')}${fieldV156('care.authorityFileNumber','Aktenzeichen Behörde')}${fieldV156('care.courtName','Betreuungsgericht')}${fieldV156('care.courtStreet','Straße Gericht')}${fieldV156('care.courtPostbox','Postfach Gericht')}${fieldV156('care.courtPostal','PLZ Gericht')}${fieldV156('care.courtCity','Ort Gericht')}${fieldV156('care.fileNumber','Aktenzeichen Gericht')}${fieldV156('care.requestDate','eA vom')}${fieldV156('care.handoverDate','Übergabe Geschäftsstelle')}${fieldV156('care.orderDate','Beschluss vom')}${fieldV156('care.startDate','Betreuung seit')}${fieldV156('care.reportPeriod','Berichtszeitraum')}${fieldV156('care.endDate','Betreuungsende')}${fieldV156('care.remStage','Vergütungsstufe')}${fieldV156('care.assetStatus','Vermögensstatus')}${fieldV156('care.housingCategory','Wohnform (Vergütung)')}</div><div class="court-lookup-actions"><button type="button" data-courtlookup onclick="ensureCourtAddressOnline(false,true)">${d.care.courtAddressComplete?'Gerichtsadresse online prüfen':'Gerichtsadresse online ermitteln'}</button>${courtIndicator}<a href="${courtOfficialSearchUrl()}" target="_blank" rel="noopener">Amtliches Gerichtsverzeichnis öffnen</a></div>`;
    const health=`<div class="master-field-grid-v156 cols3">${fieldV156('health.careLevel','Pflegegrad')}${fieldV156('health.disabilityDegree','GdB')}${fieldV156('health.copaymentExemptionYear','Zuzahlungsbefreiung (Jahr)')}${fieldV156('health.valueStamp','Wertmarke',true)}</div><div class="master-subtitle-v156">Merkzeichen – einzeln erfasst</div>${marksV156()}`;
    const housing=`<div class="master-field-grid-v156 cols3">${fieldV156('accommodation.type','Unterkunftsart')}${fieldV156('accommodation.monthlyCost','Miete/Unterbringung')}${fieldV156('accommodation.serviceCosts','Nebenkosten')}${fieldV156('accommodation.electricityCosts','Stromkosten')}${fieldV156('accommodation.gasCosts','Gaskosten')}${fieldV156('accommodation.heating','Heizung')}${fieldV156('accommodation.hotWaterPreparation','Warmwasseraufbereitung')}</div>`;
    const summary=`<div class="master-import-summary-v156"><strong>Erkannte Datensätze:</strong><div class="master-import-summary-list-v156"><span>${d.benefits.length} Leistungen/Arbeitgeber</span><span>${d.identifiers.length} Identifikationsnummern</span><span>${d.insurances.length} Versicherungen</span><span>${d.banks.length} Bankverbindungen</span><span>${d.assetManagement.length} Vermögensverwaltungs-Einträge</span><span>${Object.keys(d.provisions||{}).length} Vorsorge-Einträge</span><span>${d.socialNetwork.length} Soziales Netzwerk</span><span>${d.care.taskAreaDetails?.length||0} Aufgabenkreise</span></div></div>`;
    const housingForm=d.accommodation.type&&d.accommodation.type!==MISSING_V156?d.accommodation.type:'Wohnform';
    const html=`<div class="master-review-v156">${summary}${clusterV156('Person und Identität',identity+fotoRowV156(),'Grunddaten',false,true)}${clusterV156('Kontakt und Anschrift',contact,'Kontaktdaten',false,true,typeof personContactEditButtonV160==='function'?personContactEditButtonV160():'')}${clusterV156('Betreuungsverfahren',care,'Behörde & Gericht',true,true)}${clusterV156('Gesundheit, GdB und Befreiungen',health,`${d.health.marks.length} Merkzeichen`)}${clusterV156('Wohnung und laufende Wohnkosten',housing,housingForm)}${clusterV156('Aktuelle Leistungen, Wohngeld und Arbeitgeber',tableV156('benefits'),`${d.benefits.length} Einträge`,true)}${clusterV156('Personenidentifikationsnummern',tableV156('identifiers',true),`${d.identifiers.length} Nummern`,true)}${clusterV156('Versicherungen',tableV156('insurances',true),`${d.insurances.length} Verträge`,true)}${clusterV156('Bankdaten',tableV156('banks',true),`${d.banks.length} Konten`,true)}${clusterV156('Vermögensverwaltung',tableV156('assetManagement',true),`${d.assetManagement.length} Einträge`,true)}${clusterV156('Vorsorge- und Sterbeangelegenheiten',provisionRowsV156(),`${Object.keys(d.provisions||{}).length} Einträge`,true)}${clusterV156('Soziales Netzwerk',typeof socialNetworkListV156==='function'?socialNetworkListV156():tableV156('socialNetwork',true),`${d.socialNetwork.length} Einträge`,true)}${clusterV156('Aufgabenkreise',taskAreasBodyV156(),`${d.care.taskAreaDetails?.length||0} Einträge`,true)}</div>`;
    document.getElementById('caseReview').innerHTML=html;
    // Nutzerfund: der Einleitungstext unter "2. Erkannte Stammdaten kontrollieren und bearbeiten" war
    // fest auf "Die Stammdaten wurden erkannt und gruppiert..." verdrahtet - unabhängig davon, ob
    // tatsächlich schon etwas eingelesen wurde. Direkt nach einem Neuladen/vor dem ersten Import
    // widersprach das sichtbar dem Status "Noch keine Dateien eingelesen" aus Abschnitt "1." darüber
    // (per Screenshot gemeldet). Der Text passt sich jetzt demselben caseHasData()-Signal an, das auch
    // "1." für seine eigene Statusmeldung verwendet.
    const reviewIntroEl=document.getElementById('caseReviewIntro');
    // Online-Modus (Nutzerwunsch): eigener Untertitel - die Daten kommen aus dem Server-Fall, werden
    // nicht "eingelesen/erkannt"; Lokal-Modus bleibt unveraendert.
    const isOnlineReview=window.__appMode==='online';
    /* Demo (30.08.): online-naher Wortlaut, aber ohne die Speicher-Behauptung - in der
       Vorführung bleibt jede Änderung im Wegwerf-Speicher des Tabs. */
    const isDemoReview=!!window.__demoModus;
    if(reviewIntroEl)reviewIntroEl.textContent=caseHasData()
      ?(isDemoReview
        ?'Die Stammdaten des geöffneten Vorführfalls sind hier gruppiert. Bitte kurz kontrollieren – Änderungen gelten für alle Dokumente, bleiben aber nur in dieser Vorführung.'
        :isOnlineReview
        ?'Die Stammdaten des geöffneten Falls sind hier gruppiert. Bitte kurz kontrollieren – Änderungen werden gespeichert und gelten für alle Dokumente.'
        :'Die Stammdaten wurden erkannt und gruppiert. Bitte dennoch kurz kontrollieren. Änderungen gelten danach für alle Dokumente.')
      :(isDemoReview
        ?'Öffnen Sie über den Fallwechsler oben links einen der fünf Vorführfälle, um die Stammdaten hier zu kontrollieren und zu bearbeiten.'
        :isOnlineReview
        ?'Laden Sie über die Datenadministration einen Fall ein, um die Stammdaten hier zu kontrollieren und zu bearbeiten.'
        :'Nach dem Einlesen der Dateien erscheinen hier die erkannten Stammdaten zur Kontrolle.');
    const addressFieldsV156=['person.streetOnly','person.houseNumber','person.houseLetter','person.postalCode','person.city','person.postbox','person.foreignCity','person.country'];
    function recomputeMasterAddressV156(){
      const p=state.caseData.person;
      const street=[p.street,[p.house||p.houseNumber,p.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();
      const city=[p.postal||p.postalCode,p.city].filter(Boolean).join(' ').trim();
      p.address=[street||(p.postbox?`Postfach ${p.postbox}`:''),city,p.foreignCity,p.country].filter(Boolean).join(', ');
      const addrEl=document.querySelector('#caseReview [data-casepath="person.address"]');
      if(addrEl&&document.activeElement!==addrEl)addrEl.value=p.address;
    }
    document.querySelectorAll('#caseReview [data-casepath]').forEach(el=>el.addEventListener('input',()=>{setPath(state.caseData,el.dataset.casepath,el.value);if(el.dataset.casepath==='person.streetOnly')state.caseData.person.street=el.value;if(el.dataset.casepath==='person.houseNumber')state.caseData.person.house=el.value;if(el.dataset.casepath==='person.postalCode')state.caseData.person.postal=el.value;if(addressFieldsV156.includes(el.dataset.casepath))recomputeMasterAddressV156();if(el.dataset.casepath.startsWith('care.court')){refreshCourtCompleteness();if(typeof resetCourtVerificationStatus==='function')resetCourtVerificationStatus()}deriveCaseData();seedAllReports();saveState();updateCaseHeader()}));
    document.querySelectorAll('#caseReview [data-array-path-v156]').forEach(el=>el.addEventListener('input',()=>{const arr=getPath(state.caseData,el.dataset.arrayPathV156)||[],row=arr[Number(el.dataset.arrayIndexV156)];if(row)row[el.dataset.arrayPropV156]=el.value;if(el.dataset.arrayPathV156==='banks'&&el.dataset.arrayPropV156==='institution')row.bankName=el.value;saveState();seedAllReports()}));
    document.querySelectorAll('#caseReview [data-mark-index-v156]').forEach(el=>el.addEventListener('input',()=>{state.caseData.health.marks[Number(el.dataset.markIndexV156)]=el.value;state.caseData.health.marksText=state.caseData.health.marks.filter(Boolean).join(', ');saveState()}));
    if(typeof updateCourtVerificationIndicator==='function')updateCourtVerificationIndicator();
    // Nutzerwunsch Runde 15: Prüfhinweise erweitert - bisher waren nur Name/Aktenzeichen/Behörde/
    // Gericht/Adressverzeichnis abgedeckt, alle übrigen Stammdaten-Abschnitte (Geburtsdatum, Anschrift,
    // Aufgabenkreise, Betreuungsbeginn) hatten trotz rechtlicher Relevanz überhaupt keine Prüfung.
    // Bewusst NICHT jedes optionale Feld (Bankverbindungen/Versicherungen/Vermögensverwaltung etc.)
    // geprüft - diese sind legitim oft leer und würden nur Warnmüdigkeit erzeugen.
    const warnings=[];if(!fullName())warnings.push('Name der betreuten Person fehlt.');if(!d.person.birthDate)warnings.push('Geburtsdatum der betreuten Person fehlt.');if(!(d.person.street&&d.person.postal&&d.person.city))warnings.push('Anschrift der betreuten Person ist unvollständig.');if(!(d.care.taskAreaDetails&&d.care.taskAreaDetails.length))warnings.push('Keine Aufgabenkreise erfasst.');if(!d.care.startDate)warnings.push('Beginn der Betreuung (Datum) fehlt.');if(!d.care.fileNumber)warnings.push('Aktenzeichen des Betreuungsgerichts fehlt.');if(!d.care.authorityName)warnings.push('Betreuungsbehörde wurde nicht erkannt.');if(!d.care.courtName)warnings.push('Betreuungsgericht fehlt.');if(d.care.courtName&&!d.care.courtAddressComplete)warnings.push('Die vollständige Postanschrift des Betreuungsgerichts konnte nicht vollständig ermittelt werden.');if(!state.files.address)warnings.push('Kein separates Adressverzeichnis geladen.');if(!(window.bueroLocal&&window.bueroLocal.officeProfile&&window.bueroLocal.officeProfile.companyName))warnings.push('Keine Bürostammdaten geladen.');if(!(window.__startWizardDone&&window.__startWizardDone.backup))warnings.push('Keine Datensicherung geladen.');
    document.getElementById('reviewWarnings').innerHTML=warnings.length?`<div class="status-line warn"><strong>Prüfhinweise:</strong><br>${warnings.map(esc).join('<br>')}</div>`:`<div class="status-line ok">Die erweiterten Stammdaten wurden erkannt und neu gruppiert. Bitte dennoch kurz kontrollieren.</div>`;updateCaseHeader();
  };
  try{renderCaseReview=window.renderCaseReview}catch(_e){}

  const oldPromptCaseContextV156=window.promptCaseContext||promptCaseContext;
  window.promptCaseContext=function(){const base=oldPromptCaseContextV156();const d=state.caseData;return {...base,person:{...d.person,name:fullName()},care:{...d.care,taskAreas:d.care.taskAreaDetails?.length?d.care.taskAreaDetails:d.care.taskAreas},identifiers:d.identifiers,insurances:d.insurances,banks:d.banks,assetManagement:d.assetManagement,health:d.health,healthInfo:d.healthInfo,approvals:d.approvals,benefits:d.benefits,accommodation:d.accommodation,provisions:d.provisions}};
  try{promptCaseContext=window.promptCaseContext}catch(_e){}

  try{window.normalizeState();if(document.getElementById('caseReview'))window.renderCaseReview();saveState()}catch(error){console.warn('Erweiterte Stammdatenansicht konnte nicht initialisiert werden.',error)}
  document.title=document.title.replace(/v1\.(?:55|56(?:\.[1-3])?)\b/,'v1.56.4');
  console.info('Version 1.56.4: Stammdatenboxen steuerbar, Wohnform-Badge und Vollbreite der Vermögensverwaltung aktiviert.');
})();
