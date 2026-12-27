// Same rules in the browser preview and in the SQLite transaction. No arbitrary JSON patches.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.__caseExcelRules=factory();
})(globalThis,function(){
  'use strict';
  const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const empty=v=>v==null||(typeof v==='string'&&!v.trim());
  const scalar=v=>typeof v==='string'||typeof v==='boolean'||Number.isFinite(v);
  const words=s=>s.split(/\s+/).filter(Boolean);
  const fail=()=>{throw new Error('Unzulässige oder widersprüchliche Auswahl im Excel-Abgleich.')};
  const schema=new Map();
  const address='street house houseLetter postal city postbox country';
  const person='salutation title firstName lastName institution';
  const phones='phoneArea phoneNumber phone mobileArea mobileNumber mobile email faxArea faxNumber fax';
  const central=new Set(words(person+' '+address+' '+phones+' iban bic bankName people contactWays addresses preferredChannel phoneHours absentFrom absentUntil absenceNote tags groups customFields'));
  function section(path,title,fields,keys){
    schema.set(path,{title,fields:words(fields),keys:keys&&keys.split('|').map(words)});
  }
  function strings(path,title){schema.set(path,{title,strings:true})}
  section('person','Person',person+' '+address+' '+phones+' birthName gender nationality nationality2 maritalStatus maritalSince religion birthDate birthPlace birthCountry houseNumber postalCode foreignCity phoneCountryCode landlineArea landlineNumber phoneAreaCode mobileAreaCode faxAreaCode landline taxId pensionInsuranceNumber idCardNumber identityCardNumber idCardValidUntil idCardStatus residencePermitNumber residencePermitValidUntil residencePermitStatus contributionNumber contributionStatus socialOfficeNumber');
  section('care','Betreuung','courtCity fileNumber preliminaryOrderDate requestDate officeHandoverDate handoverDate orderDate startDate reportPeriod accountingPeriod takeoverDate endDate authorityCity authorityFileNumber remStage assetStatus housingCategory reviewDate homePlacement');
  section('care.taskAreaDetails','Aufgabenkreise','name consentReservation','name');
  section('health','Gesundheit','careLevel disabilityDegree copayExemption copaymentExemptionYear valueMark valueStamp insurer insuranceNumber insuranceType');
  strings('health.marks','Merkzeichen');
  section('benefits','Sozialleistungen','category type basis sgbRoman sgbNumber sgbName benefitName benefit applicationDate from validUntil to provider fileNumber','fileNumber benefitName|fileNumber|benefitName provider|benefitName|category provider');
  section('identifiers','Kennnummern','type number validUntil status','type number|type');
  section('insurances','Versicherungen','type institution number details','number|type institution|type');
  section('banks','Konten','type institution bankName iban bic accountHolder','iban|institution type|institution');
  section('assetManagement','Vermögensverwaltung','type amount method','type method|type');
  section('budget','Verfügungsgeld','type amount method');
  section('accommodation','Wohnen','type monthlyCost basicRent serviceCosts electricityCosts gasCosts heatingType heating hotWater hotWaterPreparation heatingCosts');
  for(const [key,title] of Object.entries({housingSecurityEntries:'Wohnsicherheit',accessibilityEntries:'Barrierefreiheit',currentProblemEntries:'Wohnprobleme',supportEntries:'Unterstützung beim Wohnen'})){
    section('accommodation.'+key,title,'entryDate endDate status details','entryDate details|entryDate|details');
    strings('accommodation.'+key+'.forms',title);
  }
  const provisionKeys=words('vorsorgevollmacht patientenverfuegung betreuungsverfuegung testament vorsorgeregister bestattungsinstitut organspende totenfuersorge sorgerechtsverfuegung kontovollmacht generalvollmacht bestattungsvorsorge sterbegeldversicherung erbvertrag digitaler_nachlass sonstiges_vorsorge');
  const directives=words('vvStatus vvLoc pvStatus pvLoc bvStatus bvLoc testStatus testLoc vrStatus vrLoc biStatus biLoc');
  for(const key of provisionKeys){
    section('provisions.'+key,'Vorsorge','label status fileNumber location');
    if(provisionKeys.indexOf(key)>=6)directives.push(key+'_st',key+'_loc');
  }
  const contactKeys='firstName lastName institution role|firstName lastName role|firstName lastName|institution role|email|phone|mobile|institution|lastName';
  section('socialNetwork','Soziales Netzwerk',person+' '+address+' '+phones+' status role detail birthName birthDate birthPlace birthCountry nationality religion foreignAddress fileNumber reference iban bic bankName',contactKeys);
  for(const [key,title] of Object.entries({begin:'Anfangsvermögen',end:'Endvermögen',debtsBegin:'Schulden zu Beginn',debtsEnd:'Schulden am Ende'}))
    section('assets.'+key,title,'category details institution amount','category details institution|category details|details|category institution|category');
  for(const key of ['income','expenses']){
    const party=key==='income'?'provider':'creditor';
    section('livelihood.'+key,key==='income'?'Einnahmen':'Ausgaben','category description frequency total monthly status ratenzahlungBis __luSpecial '+party,
      'category description '+party+'|category description|description|category '+party);
  }
  section('fristen','Fristen','status title category formName institution baseDate dueDate interval remindDays priority note','title dueDate|title institution|title');
  section('approvals','Genehmigungen','date category matter wille status decisionDate umsetzungDate note','date matter|category matter|matter|date');
  section('handkasse','Handkasse','date type recipient purpose category amount interval','date type purpose amount|date type purpose|date type recipient');
  section('healthInfo','Gesundheitsangaben','bloodType allergies pflegegrad diagnosesNotes notes insurance insuranceNumber '+directives.join(' '));
  section('healthInfo.diagnoses','Diagnosen','icd text since','icd|text');
  section('healthInfo.medications','Medikamente','name dose schedule','name');
  section('healthInfo.doctors','Ärztliche Kontakte','name field phone email','name field|name');
  section('healthInfo.emergency','Notfallkontakte','name relation phone email','name relation|name');
  const gdp='goalDecisionPlanning.',fp=gdp+'functionalProfile.';
  section(gdp+'records','Ziele und Entscheidungen','type title area status description statement priority responsible targetDate reviewDate source progress favorite sourceReference confidence','type title|title');
  section(gdp+'records.smart','SMART-Ziel','formulation specific measurable attractive realistic timeBound');
  section(gdp+'records.decision','Entscheidung','question will options support result reasoning decisionDate');
  section(fp+'assessments','Fähigkeiten','domain resources impairments source assessedAt reviewDate active includeInReports','domain assessedAt|domain');
  section(fp+'dailyLife','Alltag','summary routine household selfCare occupation socialParticipation assistance source assessedAt reviewDate includeInReports');
  section(fp+'wishExpression','Willensäußerung','status reason support source assessedAt reviewDate includeInReports');
  strings(fp+'wishExpression.communicationMethods','Kommunikation');
  section('documentationEntries','Betreuungsverlauf','date year actorGroup actor type detail freeDetail contactType note','date type actor detail freeDetail|date type actor detail|date type actor|date type detail|date type|date note|date freeDetail');
  section('contacts','Adressbuch',person+' '+address+' '+phones+' _category status role fileNumber processNumber iban bic bankName clientFirstName clientLastName clientStreet clientHouse clientHouseLetter clientPostal clientCity clientBirthDate courtNameRef courtFileNumberRef customerNumber preferredChannel phoneHours absentFrom absentUntil absenceNote note',contactKeys);
  section('contacts.addresses','Anschriften','label '+address,'label street|street house postal|label|street');
  section('contacts.people','Ansprechpersonen','name department role email phone fax salutation preferredChannel phoneHours absentFrom absentUntil absenceNote','name department|name|email');
  for(const prefix of ['contacts','contacts.people'])section(prefix+'.contactWays','Kontaktwege','type label value preferred','type value|type label|value');
  section('contacts.customFields','Zusatzfelder','label type value','label');
  for(const key of ['tags','groups','customFields.options'])strings('contacts.'+key,'Adressbuch');

  // Column names used by older and newer editors. Treat two names for one field
  // as one choice. Do not copy separate technical IDs, relationships or metadata.
  const aliases={
    person:{houseNumber:'house',postalCode:'postal',landlineArea:'phoneAreaCode',landlineNumber:'phoneNumber',mobileArea:'mobileAreaCode',faxArea:'faxAreaCode',identityCardNumber:'idCardNumber'},
    care:{requestDate:'preliminaryOrderDate',handoverDate:'officeHandoverDate'},
    benefits:{category:'type',benefitName:'benefit',applicationDate:'from',validUntil:'to'},
    banks:{institution:'bankName'},health:{copaymentExemptionYear:'copayExemption',valueStamp:'valueMark'},
    accommodation:{heatingType:'heating',hotWater:'hotWaterPreparation',monthlyCost:'basicRent',gasCosts:'heatingCosts'},
    'goalDecisionPlanning.records':{description:'statement'}
  };
  function aliasKey(name,key){
    const map=aliases[name];
    return map&&Object.keys(map).find(k=>map[k]===key)||key;
  }
  function get(row,name,key){
    if(name==='documentationEntries'&&key==='year'){
      const date=isoDay(row.date);
      if(date)return date.slice(0,4);
    }
    const alias=aliases[name]?.[key];
    return !empty(row[key])||!alias?row[key]:row[alias];
  }
  function blocked(name,row){
    if(name==='fristen'&&(row.calEventId||row.todoId||row.calendarPlan||row.derivedKey||row.source&&row.source!=='manual'))
      return 'Verknüpfte Frist im Fristenmodul bearbeiten.';
    if(row.source==='schuldenregulierung')return 'Betrag in der Schuldenregulierung ändern.';
    if(name==='documentationEntries'&&(row._autoDoku||row.sourceExportId||row.sourceProfileId))
      return 'Dieser Vermerk gehört zu einem anderen Vorgang. Bitte dort bearbeiten.';
    if(row.__merged)return 'Zusammengeführter Kontakt. Bitte im Adressbuch prüfen.';
    return '';
  }
  function child(name,key){return name?name+'.'+key:key}
  function children(name){
    const result=[];
    for(const key of schema.keys()){
      if(name&&!key.startsWith(name+'.'))continue;
      result.push(key.slice(name?name.length+1:0).split('.')[0]);
    }
    return [...new Set(result)];
  }
  function permittedChildren(name){
    return children(name).filter(k=>name||!['contacts','documentationEntries'].includes(k));
  }

  const monetary=new Set(words('amount total monthly monthlyCost basicRent serviceCosts electricityCosts gasCosts heatingCosts'));
  const dateField=key=>/date$|validUntil$|^from$|^to$|^since$|^assessedAt$|^maritalSince$|^ratenzahlungBis$|^absent(From|Until)$/i.test(key);
  function isoDay(value){
    const iso=String(value).trim().replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/,(_,d,m,y)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'));
    if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||iso.startsWith('0000-'))return '';
    const time=Date.parse(iso+'T00:00:00Z');
    return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===iso?iso:'';
  }
  function valueAllowed(key,v){
    if(!scalar(v)||empty(v))return false;
    if(typeof v==='string'&&(v.length>65536||v.includes('\0')))return false;
    if(monetary.has(key)){
      const m=/^[+-]?(\d+)(?:[.,](\d{1,2}))?$/.exec(String(v).trim());
      return !!m&&Number.isSafeInteger(Number(m[1]+(m[2]||'').padEnd(2,'0')));
    }
    if(dateField(key))return !!isoDay(v)||(key==='since'&&/^[1-9]\d{3}$/.test(String(v)));
    if(key==='year')return /^[1-9]\d{3}$/.test(String(v));
    if(['consentReservation','__luSpecial','active','includeInReports','preferred','favorite'].includes(key))return typeof v==='boolean';
    return typeof v!=='boolean'||key==='homePlacement';
  }
  function fieldAllowed(name,key,value){
    if(!valueAllowed(key,value))return false;
    if(name==='handkasse'&&key==='type')return ['einnahme','ausgabe'].includes(value);
    if(name==='handkasse'&&key==='amount')return Number(String(value).replace(',','.'))>0;
    if(name==='fristen'&&key==='remindDays')return /^\d+$/.test(String(value))&&Number.isSafeInteger(Number(value));
    if(name==='fristen'&&key==='status')return ['offen','erledigt'].includes(value);
    if(name==='fristen'&&key==='priority')return ['normal','high'].includes(value);
    if(name==='approvals'&&key==='status')return ['beabsichtigt','erwogen','beantragt','genehmigt','abgelehnt','erledigt','nicht_erforderlich'].includes(value);
    if(['lastName','firstName','fileNumber'].includes(key)&&/[\r\n]/.test(String(value)))return false;
    return true;
  }
  // Dieselben zusammengesetzten Werte wie in den Stammdaten bzw. im Adressbuch.
  function computedPhone(name,key,row){
    if(!['person','contacts'].includes(name)||!['phone','landline','mobile','fax'].includes(key))return false;
    if(name==='person'&&key==='phone')return !empty(get(row,name,'landlineNumber'))||!empty(row.mobileNumber)||!empty(row.landline)||!empty(row.mobile);
    return !empty(get(row,name,key+'Number'));
  }
  function syncPhone(row,name,key){
    if(name!=='person'&&name!=='contacts')return;
    const individual=name==='person';
    const prefix=key.replace(/(Number|Area)$/,'');
    if(['landline','phone','mobile','fax'].includes(prefix)&&prefix!==key){
      const number=get(row,name,prefix+'Number');
      if(!empty(number)){
        row[prefix]=[get(row,name,prefix+'Area'),number].filter(v=>!empty(v))
          .map(v=>String(v).trim()).join(individual?' ':'/');
      }
    }
    if(individual&&['landline','mobile'].includes(prefix))row.phone=row.landline||row.mobile||row.phone||'';
  }
  function put(row,name,k,v){
    const spec=schema.get(name);
    if(!spec?.fields?.includes(k)||!fieldAllowed(name,k,v)||!empty(row[k])&&!scalar(row[k]))fail();
    if(name==='contacts'&&row.centralContactId&&central.has(k))fail();
    if(name==='documentationEntries'){
      if(k==='date')row.year=isoDay(v).slice(0,4);
      if(k==='year'&&isoDay(row.date)&&!same('year',get(row,name,'year'),v))fail();
    }
    const key=aliasKey(name,k),mirror=aliases[name]?.[key];
    row[key]=v;
    if(mirror)row[mirror]=v;
    syncPhone(row,name,key);
    // Keep only computed views of affected fields in sync.
    if(name==='person'){
      if(words('street houseNumber houseLetter postalCode city postbox foreignCity country').includes(key)){
        const line=[row.street,(row.houseNumber??row.house??'')+(row.houseLetter||'')].filter(Boolean).join(' ');
        row.address=[line||(row.postbox?'Postfach '+row.postbox:''),[row.postalCode??row.postal,row.city].filter(Boolean).join(' '),row.foreignCity,row.country].filter(Boolean).join(', ');
      }
      if(key==='nationality'||key==='nationality2')row.nationalities=[row.nationality,row.nationality2].filter(Boolean);
    }
    if(name==='care'&&['authorityCity','courtCity'].includes(key)){
      const target=key==='courtCity'?'courtName':'authorityName';
      const prefix=key==='courtCity'?'Amtsgericht':'Betreuungsbehörde';
      if(!row[target]||String(row[target]).startsWith(prefix+' '))row[target]=prefix+' '+v;
    }
  }
  const stringKey=v=>String(v).trim().normalize('NFC').toLocaleLowerCase('de');
  function stringList(values){
    const found=new Map();
    for(const value of values){
      if(typeof value!=='string'||!value.trim())continue;
      const key=stringKey(value);
      if(!found.has(key))found.set(key,value.trim());
    }
    return [...found.values()];
  }
  function build(name,value){
    const spec=schema.get(name);
    if(spec?.strings){
      if(typeof value!=='string'||!value.trim()||value.length>(name.startsWith('contacts.')?100:1000)||value.includes('\0'))fail();
      return value.trim();
    }
    if(!record(value)||!Object.keys(value).length)fail();
    if(name==='documentationEntries'&&isoDay(value.date)&&!empty(value.year)&&!same('year',get(value,name,'year'),value.year))fail();
    const row={};
    for(const [k,v] of Object.entries(value)){
      const next=child(name,k),sub=schema.get(next);
      if(sub&&subkeys(name).includes(k)){
        if(sub.keys||sub.strings){
          if(!Array.isArray(v)||!v.length)fail();
          row[k]=v.map(x=>build(next,x));
          if(sub.strings&&stringList(row[k]).length!==row[k].length)fail();
        }else row[k]=build(next,v);
      }else put(row,name,k,v);
    }
    if(!validNew(name,row))fail();
    return row;
  }
  function validNew(name,row){
    if(name==='contacts')return ['firstName','lastName','institution','phone','mobile','email','phoneNumber','mobileNumber'].some(k=>!empty(row[k]));
    if(name==='contacts.people')return !empty(row.name);
    if(name==='contacts.addresses')return !empty(row.label);
    if(name.endsWith('.contactWays')||name==='contacts.customFields')return !!(row.label&&row.type&&!empty(row.value));
    if(name==='fristen')return !!row.title&&!!row.dueDate;
    if(name==='handkasse')return !!row.purpose&&['einnahme','ausgabe'].includes(row.type)&&Number(String(row.amount).replace(',','.'))>0;
    if(name.startsWith('assets.'))return !empty(row.amount);
    if(name==='care.taskAreaDetails')return !!row.name;
    return true;
  }
  function prepared(sd){
    const care=sd?.care;
    if(!Array.isArray(care?.taskAreas)||!care.taskAreas.length||
        !(empty(care.taskAreaDetails)||Array.isArray(care.taskAreaDetails)&&care.taskAreaDetails.length===0))return sd??{};
    return {...sd,care:{...care,taskAreaDetails:care.taskAreas.map(name=>({name}))}};
  }
  function apply(current,changes){
    if(!record(current)||!Array.isArray(changes)||!changes.length||changes.length>10000)fail();
    const seen=new Set(),taskNames=changes.some(x=>x?.path?.[0]==='stammdaten'&&x.path[1]==='care'&&x.path[2]==='taskAreaDetails');
    if(taskNames)current={...current,stammdaten:prepared(current.stammdaten)};
    const result=typeof structuredClone==='function'?structuredClone(current):JSON.parse(JSON.stringify(current));
    for(const c of changes){
      if(!record(c)||Object.keys(c).length!==2||!Array.isArray(c.path)||c.path.length<2||c.path.length>12)fail();
      const p=c.path;
      if(!['stammdaten','contacts','documentationEntries'].includes(p[0]))fail();
      let name='',node=result,prior=current,i=0;
      if(p[0]==='stammdaten'){node=result.stammdaten;prior=current.stammdaten;i=1}
      if(!record(node))fail();
      for(;i<p.length;i++){
        const key=p[i];
        if(typeof key!=='string'||blocked(name,node))fail();
        if(i===p.length-1){
          const token=JSON.stringify([...p.slice(0,-1),aliasKey(name,key)]);
          if(seen.has(token))fail();
          seen.add(token);
          put(node,name,key,c.value);
          break;
        }
        if(!subkeys(name).includes(key)&&!(i===0&&p[0]!=='stammdaten'))fail();
        if(name==='contacts'&&node.centralContactId&&central.has(key))fail();
        name=child(name,key);
        const spec=schema.get(name);
        prior=prior?.[key];
        if(spec?.keys||spec?.strings){
          if(empty(node[key]))node[key]=[];
          if(!Array.isArray(node[key]))fail();
          const list=node[key],index=p[++i];
          if(index==='+'){
            if(i!==p.length-1)fail();
            const row=build(name,c.value);
            if(spec.strings&&list.some(x=>stringKey(x)===stringKey(row)))fail();
            list.push(row);
            break;
          }
          if(!Number.isSafeInteger(index)||index<0||!Array.isArray(prior)||index>=prior.length||!record(list[index])||i===p.length-1)fail();
          node=list[index];prior=prior?.[index];
        }else{
          if(empty(node[key]))node[key]={};
          if(!record(node[key]))fail();
          node=node[key];
        }
      }
    }
    const sd=result.stammdaten;
    if(taskNames)sd.care.taskAreas=sd.care.taskAreaDetails.map(x=>x.name).filter(Boolean);
    if(changes.some(x=>x.path[0]==='stammdaten'&&x.path[1]==='health'&&x.path[2]==='marks'))sd.health.marksText=sd.health.marks.join(', ');
    return result;
  }
  function canon(key,x){
    if(typeof x==='boolean')return x;
    let s=String(x).trim().replace(/\r\n/g,'\n').normalize('NFC');
    if(dateField(key))s=isoDay(s)||s;
    if(monetary.has(key)&&valueAllowed(key,x))s=String(Number(s.replace(',','.')));
    if(['iban','bic'].includes(key))s=s.replace(/\s+/g,'').toUpperCase();
    return s;
  }
  function same(key,a,b){
    if(empty(a)||empty(b))return empty(a)&&empty(b);
    if(!scalar(a)||!scalar(b))return false;
    return canon(key,a)===canon(key,b);
  }

  const labels={
    firstName:'Vorname',lastName:'Nachname',birthName:'Geburtsname',title:'Titel',salutation:'Anrede',gender:'Geschlecht',
    institution:'Institution',religion:'Religion',nationality:'Staatsangehörigkeit',nationality2:'Zweite Staatsangehörigkeit',
    maritalStatus:'Familienstand',maritalSince:'Familienstand seit',birthDate:'Geburtsdatum',birthPlace:'Geburtsort',birthCountry:'Geburtsland',
    street:'Straße',house:'Hausnummer',houseNumber:'Hausnummer',houseLetter:'Hausbuchstabe',postal:'PLZ',postalCode:'PLZ',city:'Ort',
    postbox:'Postfach',country:'Land',foreignCity:'Auslandsort',foreignAddress:'Auslandsanschrift',
    phoneCountryCode:'Ländervorwahl',phone:'Telefon',phoneArea:'Telefonvorwahl',phoneNumber:'Telefonnummer',landline:'Festnetz',
    landlineArea:'Festnetzvorwahl',landlineNumber:'Festnetznummer',mobile:'Mobil',mobileArea:'Mobilvorwahl',mobileNumber:'Mobilnummer',
    fax:'Fax',faxArea:'Faxvorwahl',faxNumber:'Faxnummer',email:'E-Mail',taxId:'Steuer-ID',pensionInsuranceNumber:'Rentenversicherungsnummer',
    identityCardNumber:'Ausweisnummer',idCardValidUntil:'Ausweis gültig bis',idCardStatus:'Ausweisstatus',
    residencePermitNumber:'Aufenthaltstitel',residencePermitValidUntil:'Aufenthaltstitel gültig bis',residencePermitStatus:'Status Aufenthaltstitel',
    contributionNumber:'Beitragsnummer',contributionStatus:'Beitragsstatus',socialOfficeNumber:'Nummer Sozialamt',
    courtCity:'Gerichtsort',fileNumber:'Aktenzeichen',requestDate:'Einstweilige Anordnung',handoverDate:'Übergabe Geschäftsstelle',
    orderDate:'Beschlussdatum',startDate:'Betreuungsbeginn',endDate:'Enddatum',reviewDate:'Überprüfung',takeoverDate:'Übernahme',
    authorityCity:'Ort der Behörde',authorityFileNumber:'Aktenzeichen der Behörde',remStage:'Vergütungsstufe',assetStatus:'Vermögensstatus',
    housingCategory:'Wohnform',reportPeriod:'Berichtszeitraum',accountingPeriod:'Rechnungsjahr',homePlacement:'Heimunterbringung',
    name:'Name',consentReservation:'Einwilligungsvorbehalt',careLevel:'Pflegegrad',disabilityDegree:'Grad der Behinderung',
    copaymentExemptionYear:'Zuzahlungsbefreiung',valueStamp:'Wertmarke',insurer:'Krankenkasse',insuranceNumber:'Versicherungsnummer',
    insuranceType:'Versicherungsart',insurance:'Versicherung',bloodType:'Blutgruppe',allergies:'Allergien',diagnosesNotes:'Zusatz zu Diagnosen',
    notes:'Notizen',icd:'ICD',text:'Bezeichnung',since:'Seit',dose:'Dosis',schedule:'Einnahme',field:'Fachgebiet',relation:'Verhältnis',
    type:'Art',category:'Kategorie',basis:'Grundlage',sgbName:'Gesetz',sgbNumber:'SGB-Nr.',sgbRoman:'SGB-Band',benefitName:'Leistungsart',
    applicationDate:'Antrag vom',validUntil:'Gültig bis',provider:'Leistungsträger',number:'Nummer',status:'Status',bankName:'Bank',
    iban:'IBAN',bic:'BIC',accountHolder:'Kontoinhaber',method:'Bereitstellung',amount:'Betrag',monthlyCost:'Grundmiete',
    serviceCosts:'Nebenkosten',electricityCosts:'Stromkosten',gasCosts:'Heizkosten',heatingType:'Heizungsart',hotWater:'Warmwasser',
    entryDate:'Eintragsdatum',details:'Details',forms:'Formen',label:'Bezeichnung',location:'Ort',role:'Rolle',detail:'Einzelheit',reference:'Bezug',
    description:'Beschreibung',frequency:'Turnus',total:'Gesamtbetrag',monthly:'Monatlich',creditor:'Gläubiger',ratenzahlungBis:'Raten bis',
    __luSpecial:'Sonderposten',formName:'Formular',baseDate:'Bezugsdatum',dueDate:'Fälligkeit',interval:'Intervall',remindDays:'Vorlauf in Tagen',
    priority:'Priorität',note:'Notiz',date:'Datum',wille:'Wille',matter:'Vorgang',decisionDate:'Entscheidung am',umsetzungDate:'Umsetzung am',
    recipient:'Empfänger',purpose:'Verwendungszweck',area:'Lebensbereich',responsible:'Zuständig',targetDate:'Zieldatum',source:'Quelle',
    progress:'Fortschritt',favorite:'Favorit',sourceReference:'Fundstelle',confidence:'Konfidenz',formulation:'Formulierung',specific:'Spezifisch',
    measurable:'Messbar',attractive:'Attraktiv',realistic:'Realistisch',timeBound:'Terminiert',question:'Frage',will:'Wille',options:'Optionen',
    support:'Unterstützung',result:'Ergebnis',reasoning:'Begründung',domain:'Bereich',resources:'Ressourcen',impairments:'Einschränkungen',
    assessedAt:'Erfasst am',active:'Aktiv',includeInReports:'In Berichte übernehmen',summary:'Zusammenfassung',routine:'Tagesablauf',
    household:'Haushalt',selfCare:'Selbstversorgung',occupation:'Beschäftigung',socialParticipation:'Teilhabe',assistance:'Assistenz',
    reason:'Grund',communicationMethods:'Kommunikationsformen',year:'Jahr',actorGroup:'Gruppe',actor:'Beteiligte',contactType:'Kontaktart',
    freeDetail:'Freitext',_category:'Adressgruppe',processNumber:'Vorgangsnummer',customerNumber:'Kundennummer',
    preferredChannel:'Bevorzugter Kanal',phoneHours:'Telefonzeiten',absentFrom:'Abwesend ab',absentUntil:'Abwesend bis',
    absenceNote:'Abwesenheit',department:'Abteilung',value:'Wert',preferred:'Bevorzugt',tags:'Schlagwörter',groups:'Gruppen',
    addresses:'Anschriften',people:'Ansprechpersonen',contactWays:'Kontaktwege',customFields:'Zusatzfelder',smart:'SMART-Ziel',decision:'Entscheidung',
    clientFirstName:'Vorname im Fall',clientLastName:'Nachname im Fall',clientBirthDate:'Geburtsdatum im Fall',clientStreet:'Straße im Fall',
    clientHouse:'Hausnummer im Fall',clientHouseLetter:'Hausbuchstabe im Fall',clientPostal:'PLZ im Fall',clientCity:'Ort im Fall',
    courtNameRef:'Gericht im Fall',courtFileNumberRef:'Aktenzeichen im Fall'
  };
  const docNames=['Vorsorgevollmacht','Patientenverfügung','Betreuungsverfügung','Testament','Vorsorgeregister','Bestattungsinstitut',
    'Organspende','Totenfürsorge','Sorgerechtsverfügung','Kontovollmacht','Generalvollmacht','Bestattungsvorsorge','Sterbegeldversicherung',
    'Erbvertrag','Digitaler Nachlass','Sonstiges Vorsorgedokument'];
  directives.forEach((key,i)=>labels[key]=docNames[Math.floor(i/2)]+(i%2?' · Ort':' · Status'));
  function label(key){return labels[key]||key}
  function show(value){
    if(empty(value))return '—';
    if(typeof value==='boolean')return value?'Ja':'Nein';
    if(Array.isArray(value))return value.map(show).join(' · ');
    if(record(value))return Object.entries(value).map(([k,v])=>label(k)+' – '+show(v)).join('\n');
    return String(value);
  }
  function brief(row){
    return [row.date||row.entryDate||row.dueDate,row.institution,[row.firstName,row.lastName].filter(Boolean).join(' '),
      row.matter||row.name||row.purpose||row.title||row.benefitName||row.details||row.description||row.actor||row.text||row.domain||row.iban||row.label,
      row.role||row.type||row.category,row.email||row.amount].filter(x=>!empty(x)&&scalar(x)).join(' · ').slice(0,160);
  }
  function advice(key,before,after,added){
    if(added){
      if(['handkasse','fristen'].includes(key))return ['review','Vor dem Anlegen Datum und mögliche Dopplungen prüfen.'];
      if(/^(assets\.|livelihood\.|banks$|assetManagement$)/.test(key))return ['review','Betrag oder Konto und mögliche Doppelungen mit dem Beleg prüfen.'];
      return ['take','Kein entsprechender Eintrag in der Akte gefunden.'];
    }
    if(empty(before))return ['take','Das Feld in der Akte ist leer.'];
    if(String(before).toLocaleLowerCase('de')===String(after).toLocaleLowerCase('de'))
      return ['keep','Nur die Groß- und Kleinschreibung unterscheidet sich.'];
    if(/Date$|birth|number|iban|bic|amount|monthly|total|cost|status|reservation|priority|^date$|^year$|^end$|^start$/i.test(key))
      return ['keep','Widersprüchliche Angaben. Vor einer Änderung den Originalbeleg prüfen.'];
    const a=String(before).trim(),b=String(after).trim();
    if(a.length>=5&&b.startsWith(a+' '))return ['take','Excel enthält den bisherigen Text mit einem Zusatz. Bitte den Zusatz prüfen.'];
    if(b.length>=5&&a.startsWith(b+' '))return ['keep','Die Akte enthält zusätzliche Angaben.'];
    return ['review','Beide Werte sind belegt. Aus der Datei geht nicht hervor, welcher aktueller ist.'];
  }
  const normalized=s=>String(s??'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
  function indexKey(row,name,keys){
    const values=[];
    for(const k of keys){
      const x=get(row,name,k);
      if(empty(x)||!scalar(x))return null;
      let v=normalized(canon(k,x));
      if(k==='id')v=String(x);
      if(['phone','mobile'].includes(k))v=v.replace(/[\s/()-]/g,'');
      if(!v)return null;
      values.push(v);
    }
    return JSON.stringify(values);
  }
  // clean() supplies a stable schema order and omits technical IDs. Even older
  // incomplete rows can be recognised by their content without guessing by index.
  function signature(data){
    return JSON.stringify(data,(k,v)=>scalar(v)?(/^\d+$/.test(k)?stringKey(v):canon(k,v)):v);
  }
  // An ID can identify an existing row but is never assigned to a new one.
  function rowIndex(name,spec,rows){
    const keys=[['id'],...spec.keys];
    const indexes=keys.map(fields=>{
      const map=new Map();
      rows.forEach((row,i)=>{
        if(!record(row))return;
        const key=indexKey(row,name,fields);
        if(!key)return;
        if(!map.has(key))map.set(key,[]);
        map.get(key).push(i);
      });
      return map;
    });
    let fallback;
    return (input,content)=>{
      for(let j=0;j<keys.length;j++){
        const key=indexKey(input,name,keys[j]),found=indexes[j].get(key);
        if(found?.length)return {found,keys:keys[j]};
      }
      if(!fallback){
        fallback=new Map();
        rows.forEach((row,i)=>{
          if(!record(row))return;
          const key=signature(clean(name,row));
          if(!fallback.has(key))fallback.set(key,[]);
          fallback.get(key).push(i);
        });
      }
      return {found:fallback.get(content)||[],keys:[]};
    };
  }
  const childCache=new Map();
  function subkeys(name){
    if(!childCache.has(name))childCache.set(name,permittedChildren(name));
    return childCache.get(name);
  }
  function clean(name,x){
    if(!record(x))return {};
    const spec=schema.get(name),out={};
    for(const k of spec?.fields||[]){
      const value=get(x,name,k);
      if(k!==aliasKey(name,k)||empty(value)||!scalar(value)||computedPhone(name,k,x))continue;
      out[k]=typeof value==='string'?value.trim():value;
    }
    for(const k of subkeys(name)){
      const path=child(name,k),item=schema.get(path);
      if(item?.strings&&Array.isArray(x[k])){
        const values=stringList(x[k]);
        if(values.length)out[k]=values;
      }else if(item?.keys&&Array.isArray(x[k])){
        const rows=x[k].map(v=>clean(path,v)).filter(v=>Object.keys(v).length);
        if(rows.length)out[k]=rows;
      }else if(record(x[k])){
        const fields=clean(path,x[k]);
        if(Object.keys(fields).length)out[k]=fields;
      }
    }
    return out;
  }
  function evidence(current,excel){
    const a=current.stammdaten?.person||{},b=excel.hasMaster?excel.stammdaten?.person||{}:{};
    const number=current.stammdaten?.care?.fileNumber;
    const fields=[['firstName','clientFirstName',a.firstName,b.firstName],['lastName','clientLastName',a.lastName,b.lastName],
      ['birthDate','clientBirthDate',a.birthDate,b.birthDate],
      ['fileNumber','courtFileNumberRef',empty(number)?current.fileNumber:number,excel.hasMaster?excel.stammdaten?.care?.fileNumber:null]];
    const warnings=new Set();
    const comparable=(l,r)=>scalar(l)&&!empty(l)&&scalar(r)&&!empty(r);
    const mismatch=(key,l,r)=>comparable(l,r)&&!same(key,normalized(l),normalized(r));
    if(mismatch('fileNumber',number,current.fileNumber))warnings.add('Das Aktenzeichen der Fallübersicht weicht von den Stammdaten ab.');
    let master=false,refs=false;
    const addresses=excel.hasAddress&&Array.isArray(excel.contacts)?excel.contacts:[];
    for(const [key,column,left,right] of fields){
      if(comparable(left,right))master=true;
      if(mismatch(key,left,right))warnings.add(label(key));
      for(const row of addresses){
        const ref=row?.[column];
        if(comparable(left,ref))refs=true;
        if(mismatch(key,left,ref)||mismatch(key,right,ref))warnings.add('Adressverzeichnis · '+label(key));
      }
    }
    if(!master&&!refs)warnings.add('Die Dateien enthalten keine vergleichbaren Fallkennzeichen.');
    else if(!refs&&addresses.length)warnings.add('Das Adressverzeichnis enthält keine vergleichbaren Fallkennzeichen.');
    else if(excel.hasMaster&&!master)warnings.add('Die Stammdatendatei enthält keine vergleichbaren Fallkennzeichen.');
    return [...warnings];
  }

  // Every entry is traceable to a field or a single row. Unmatched database
  // entries remain read-only. File order is never used as an identity.
  function compare(current,excel,choices={}){
    const items=[],matches=[],warnings=new Set(excel.warnings||[]);
    const idWarnings=evidence(current,excel);
    const add=(kind,group,label,context,before,after,change,reason,key)=>{
      const [suggestion,why]=change?advice(key,before,after,kind==='new'):['keep',reason];
      items.push({id:'c'+items.length,group,label,context,before,after,kind,change,advice:reason&&change?'review':suggestion,reason:reason||why});
    };
    function pair(name,old,incoming,path,source,context='',lock='',matched=''){
      const spec=schema.get(name),title=spec?.title;
      if(name.startsWith('provisions.'))context=docNames[provisionKeys.indexOf(name.split('.')[1])];
      lock=lock||blocked(name,old);
      for(const field of spec?.fields||[]){
        const k=aliasKey(name,field);
        if(k!==field)continue;
        // The year belongs to the date. A separate selectable year would let
        // the annual filter disagree with the actual date of the same entry.
        if(name==='documentationEntries'&&k==='year'&&isoDay(incoming.date))continue;
        if(computedPhone(name,k,incoming))continue;
        const a=get(old,name,k),b=get(incoming,name,k);
        if(empty(a)&&empty(b))continue;
        const mirror=aliases[name]?.[k];
        const conflict=mirror&&!empty(incoming[k])&&!empty(incoming[mirror])&&!same(k,incoming[k],incoming[mirror]);
        const reason=lock||(conflict?'Excel enthält widersprüchliche Angaben im selben Feld.':'')||
          (name==='documentationEntries'&&k==='year'&&isoDay(old.date)?'Das Jahr ergibt sich aus dem Datum des Vermerks.':'')||
          (name==='contacts'&&old.centralContactId&&central.has(k)?'Gemeinsame Daten im zentralen Adressbuch bearbeiten.':'');
        let kind='',change=null,why='';
        if(empty(b)){kind='only';why='Kein Excel-Wert. Der Eintrag bleibt erhalten.'}
        else if(!conflict&&same(k,a,b)){kind='same';why='Die Angaben stimmen überein.'}
        else if(reason||!fieldAllowed(name,k,b)||!empty(a)&&!scalar(a)){kind='locked';why=reason||'Dieses Feld bitte im Fachmodul prüfen.'}
        else{
          kind=empty(a)?'newValue':'conflict';
          change={path:[...path,k],value:b};
          if(matched&&kind==='newValue')why='Zuordnung manuell prüfen, bevor das leere Feld ergänzt wird.';
        }
        add(kind,title,label(k),context,a,b,change,why,k);
      }
      for(const key of subkeys(name)){
        if(!name&&['contacts','documentationEntries'].includes(key))continue;
        const next=child(name,key),sub=schema.get(next);
        if(empty(old[key])&&empty(incoming[key]))continue;
        const a=old[key],b=incoming[key],nextPath=[...path,key];
        const reason=lock||(name==='contacts'&&old.centralContactId?'Gemeinsame Daten im zentralen Adressbuch bearbeiten.':'');
        if(sub?.keys||sub?.strings){
          if(!empty(a)&&!Array.isArray(a)||!empty(b)&&!Array.isArray(b)){
            warnings.add(sub.title+' hat ein abweichendes Datenformat und bleibt unverändert.');continue;
          }
          lists(next,a||[],b||[],nextPath,source+'/'+key,context,reason);
        }else if((empty(a)||record(a))&&(empty(b)||record(b)))pair(next,a||{},b||{},nextPath,source+'/'+key,context,reason,matched);
        else warnings.add((sub?.title||key)+' hat ein abweichendes Format und bleibt unverändert.');
      }
    }
    function lists(name,prior,incoming,path,source,context,lock){
      const spec=schema.get(name),title=spec.title;
      const used=new Set();
      const find=spec.keys?rowIndex(name,spec,prior):null;
      const byString=spec.strings?new Map(prior.map((x,i)=>[stringKey(x),i])):null;
      const fileKeys=new Set();
      for(const [n,row] of incoming.entries()){
        const token=source+'/'+n,place='Excel-Eintrag '+(n+1);
        if(spec.strings){
          if(typeof row!=='string'||empty(row))continue;
          const value=row.trim(),key=stringKey(value),i=byString.get(key)??-1;
          const dup=fileKeys.has(key);fileKeys.add(key);
          let why=i>=0?'Bereits vorhanden.':dup?'In der Datei doppelt enthalten.':lock;
          if(!why)try{build(name,value)}catch{why='Wert unzulässig. Bitte in Excel prüfen.'}
          if(i>=0)used.add(i);
          add(i>=0||dup?'same':why?'locked':'new',title,label(path.at(-1)),context,prior[i],value,
            why?null:{path:[...path,'+'],value},why,name);
          continue;
        }
        const data=clean(name,row);
        if(!Object.keys(data).length)continue;
        const content=signature(data),duplicate=fileKeys.has(content);
        fileKeys.add(content);
        const {found,keys}=find(row,content);
        const available=found.filter(i=>!used.has(i));
        const foreignId=keys[0]!=='id'&&!empty(row.id);
        const strong=keys[0]==='id'||keys.length>1&&name!=='handkasse'&&name!=='documentationEntries';
        const exact=available.find(i=>Object.entries(data).every(([k,v])=>scalar(v)&&same(k,get(prior[i],name,k),v))||
          signature(clean(name,prior[i]))===content);
        // A second identical Excel row may be intentional (two payments, for
        // example). It must never be appended by a bulk recommendation.
        let index=exact??(found.length===1&&available.length===1?found[0]:-1);
        const weak=index>=0&&exact===undefined&&(!strong||
          (['contacts','socialNetwork'].includes(name)&&keys[0]!=='id'&&['firstName','lastName'].some(k=>!empty(row[k])&&!empty(prior[index][k])&&normalized(row[k])!==normalized(prior[index][k]))));
        const needsChoice=found.length&&(foreignId||(index<0||weak||duplicate)&&exact===undefined);
        let manual=false;
        if(needsChoice||(!found.length&&duplicate)){
          const choice=choices[token];
          const options=available.map(i=>({index:i,text:'Akte '+(i+1)+' · '+(brief(prior[i])||title)}));
          const selected=choice==='new'||available.includes(choice)?choice:-1;
          const match={token,group:title,entry:place,context,after:data,options,selected,
            reason:foreignId?'Die Excel-ID stimmt mit keinem Akteneintrag überein. Bitte die Zuordnung prüfen.':
              duplicate?'Diese Zeile ist mehrfach in Excel enthalten.':'Die Zuordnung ist nicht eindeutig. Bitte den passenden Eintrag wählen.'};
          matches.push(match);
          if(selected===-1){
            add('match',title,place,context,available.map(i=>clean(name,prior[i])),data,null,match.reason,name);
            items.at(-1).match=match;
            continue;
          }
          index=selected==='new'?-1:selected;
          manual=true;
        }
        const start=items.length;
        if(index<0){
          let why=lock;
          if(!why)try{build(name,data)}catch{why='Eintrag unvollständig oder ungültig. Bitte in Excel prüfen.'}
          add(why?'locked':'new',title,place,context,undefined,data,why?null:{path:[...path,'+'],value:data},
            why||(manual?'Die Zeile wird als zusätzlicher Eintrag angelegt.':foreignId?'Die Excel-ID ist in der Akte unbekannt. Bitte vor dem Anlegen prüfen.':''),name);
        }else{
          used.add(index);
          const part=[context,brief(prior[index])||'Eintrag '+(index+1)].filter(Boolean).join(' · ');
          pair(name,prior[index],row,[...path,index],token,part,lock,manual);
        }
        if(manual&&items[start])items[start].match=matches.find(x=>x.token===token);
      }
      for(const [i,row] of prior.entries()){
        if(used.has(i)||empty(row))continue;
        const content=spec.strings?row:clean(name,row);
        if(empty(content)||record(content)&&!Object.keys(content).length)continue;
        add('only',title,'Akteneintrag '+(i+1),context,content,undefined,null,'Keine zugeordnete Excel-Zeile. Bleibt erhalten.',name);
      }
    }
    if(excel.hasMaster){
      pair('',prepared(current.stammdaten),prepared(excel.stammdaten),['stammdaten'],'master');
      lists('documentationEntries',current.documentationEntries||[],excel.documentationEntries||[],['documentationEntries'],'doku','','');
      if(excel.stammdaten?.fristen?.some?.(r=>r?.routing))
        warnings.add('Kalender- und Aufgabenverknüpfungen werden nicht aus Excel übernommen. Neue Fristen bitte im Fristenmodul prüfen.');
      if(excel.stammdaten?.goalDecisionPlanning?.reportSelections?.length||excel.stammdaten?.goalDecisionPlanning?.functionalProfile?.assessments?.some?.(a=>a?.linkedNeedIds?.length)||excel.stammdaten?.goalDecisionPlanning?.records?.some?.(r=>r?.parentId||r?.links?.length||r?.linkedEntries?.length||r?.history?.length))
        warnings.add('Berichtsauswahl, Verknüpfungen und Änderungshistorien der Planung bleiben in der Akte erhalten. Neue Verknüpfungen bitte im Fachmodul prüfen.');
    }
    if(excel.hasAddress){
      lists('contacts',current.contacts||[],excel.contacts||[],['contacts'],'contacts','','');
      if(excel.contacts?.some(c=>c?.centralContactId||c?.imageData||c?.preferredAddressId||c?.substituteContactId||c?._standardRecipients||c?.people?.some?.(p=>p?.substitutePersonId)))
        warnings.add('Kontaktbilder, Vertretungen und Verknüpfungen einschließlich Standardempfängern bleiben der Adressbuchverwaltung vorbehalten.');
    }
    return {items,matches,warnings:[...warnings],idWarnings};
  }
  return {apply,compare,show};
});
