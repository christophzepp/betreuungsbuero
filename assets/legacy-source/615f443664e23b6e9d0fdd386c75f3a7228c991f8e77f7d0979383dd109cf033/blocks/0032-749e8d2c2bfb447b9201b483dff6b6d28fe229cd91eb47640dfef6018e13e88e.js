
(function(){
  'use strict';
  if(window.__initialDataDomainsV255)return;
  window.__initialDataDomainsV255=true;
  const REPORT_ID='initial';
  const DOMAIN_LABELS={communication:'Kommunikation und Verständigung',orientation:'Orientierung und Entscheidungsfindung',mobility:'Mobilität',health_selfcare:'Gesundheit und Selbstversorgung',housing_household:'Wohnen und Haushaltsführung',daily_social:'Alltag und soziale Teilhabe',work_education:'Arbeit und Bildung',authorities_law:'Behörden und Recht',finance_assets:'Finanzen und Vermögen'};
  const SUPPORT_LABELS={ambulatory:'Ambulante Unterstützung',facility:'Einrichtung / Wohnheim',nursing:'Pflegedienst',family:'Angehörige',assistance:'Assistenz / Eingliederungshilfe',household:'Haushaltshilfe',social_service:'Sozialdienst',neighborhood:'Nachbarschaftshilfe',none:'Keine Unterstützung'};
  const CONTACT_LABELS={family:'Familie / Angehörige',private:'Private Bezugsperson',professional:'Professionelle Stelle'};
  const SUPPORT_TYPE_LABELS={emotional:'emotionale Unterstützung',practical:'praktische Unterstützung',household:'Unterstützung im Haushalt',health:'Unterstützung bei Gesundheit/Pflege',finance:'Unterstützung bei Finanzen',mobility:'Unterstützung bei Mobilität',authorities:'Unterstützung bei Behörden'};
  function text(value){return String(value==null?'':value).trim()}
  function html(value){return String(value==null?'':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
  function attr(value){return html(value)}
  function normV(value){try{return typeof norm==='function'?norm(value):text(value).toLowerCase()}catch(_e){return text(value).toLowerCase()}}
  function app(){try{return window.__appState?window.__appState():state}catch(_e){return null}}
  function data(){const a=app();return a&&a.caseData||{}}
  function currentCaseIdV255(){try{return String(window.__activeServerCaseId||(typeof caseIdentityOf==='function'?caseIdentityOf(state):'')||'')}catch(_e){return ''}}
  function todayV255(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`}
  function uidV255(prefix='v255'){return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`}
  function cloneV255(value){try{return typeof clone==='function'?clone(value):JSON.parse(JSON.stringify(value))}catch(_e){return value}}
  function emptyV255(value){try{return typeof isEmpty==='function'?isEmpty(value):value==null||text(value)===''}catch(_e){return value==null||text(value)===''}}
  function notifyV255(message){try{if(typeof toast==='function')toast(message);else console.log(message)}catch(_e){}}
  function housingNumberV255(value){const cleaned=text(value).replace(/\s/g,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.').replace(/[^0-9+\-.]/g,'');const number=Number(cleaned);return Number.isFinite(number)?number:0}
  function housingTotalV255(ac){const values=[ac?.monthlyCost,ac?.serviceCosts,ac?.electricityCosts,ac?.gasCosts],hasAny=values.some(value=>!emptyV255(value));return hasAny?Math.round(values.reduce((sum,value)=>sum+housingNumberV255(value),0)*100)/100:''}
  function sameHousingValueV255(a,b){if(emptyV255(a)&&emptyV255(b))return true;const left=text(a),right=text(b);if(left===right)return true;if(!/\d/.test(left)||!/\d/.test(right))return false;return housingNumberV255(left)===housingNumberV255(right)}
  const HOUSING_ENTRY_CONFIG_V257={
    security:{arrayKey:'housingSecurityEntries',legacyKey:'housingSecurity',legacyId:'housing-security-legacy',title:'Wohnsicherheit',statusOptions:[['secured','gesichert'],['at_risk','gefährdet'],['temporary','vorübergehend'],['unclear','ungeklärt']],reportLabels:{secured:'gesichert',at_risk:'gefährdet',temporary:'vorübergehend',unclear:'ungeklärt'},detailsLabel:'Erläuterung',placeholder:'z. B. Mietverhältnis, Kündigung, zeitliche Befristung'},
    accessibility:{arrayKey:'accessibilityEntries',legacyKey:'accessibility',legacyId:'accessibility-legacy',title:'Barrierefreiheit',statusOptions:[['accessible','barrierefrei'],['partial','teilweise barrierefrei'],['not_accessible','nicht barrierefrei'],['unclear','ungeklärt']],reportLabels:{accessible:'barrierefrei',partial:'teilweise barrierefrei',not_accessible:'nicht barrierefrei',unclear:'ungeklärt'},detailsLabel:'Erläuterung',placeholder:'z. B. Treppen, Aufzug, Bad, Hilfsmittel'},
    problems:{arrayKey:'currentProblemEntries',legacyKey:'currentProblems',legacyId:'current-problem-legacy',title:'Aktuelle Probleme',statusOptions:[['none','keine'],['present','vorhanden'],['unclear','ungeklärt']],reportLabels:{none:'keine aktuellen Probleme',present:'aktuelle Probleme vorhanden',unclear:'ungeklärt'},detailsLabel:'Beschreibung',placeholder:'Nur aktuelle, konkrete Probleme dokumentieren'},
    support:{arrayKey:'supportEntries',legacyKey:'supportForms',legacyId:'support-legacy',title:'Unterstützungsformen',support:true,statusOptions:[['active','aktiv'],['planned','geplant'],['ended','beendet'],['unknown','ungeklärt']],reportLabels:{active:'aktiv',planned:'geplant',ended:'beendet',unknown:'ungeklärt'},detailsLabel:'Details / sonstige Unterstützung',placeholder:'Umfang, Häufigkeit, Anbieter oder offene Bedarfe'}
  };
  function housingEntryConfigV257(kind){return HOUSING_ENTRY_CONFIG_V257[text(kind)]||null}
  function isoHousingDateV257(value){
    const raw=text(value);let match=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/),year,month,day;
    if(match){year=Number(match[1]);month=Number(match[2]);day=Number(match[3])}
    else{match=raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);if(!match)return'';year=Number(match[3]);month=Number(match[2]);day=Number(match[1])}
    if(year<1000||month<1||month>12||day<1||day>31)return'';const date=new Date(Date.UTC(year,month-1,day));if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return'';
    return `${String(year).padStart(4,'0')}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  }
  function normalizedHousingEntryV257(kind,input={},fallbackId=''){
    const config=housingEntryConfigV257(kind),now=text(input.updatedAt||input.createdAt),base={id:text(input.id)||fallbackId||uidV255(`housing-${kind}`),entryDate:isoHousingDateV257(input.entryDate),endDate:isoHousingDateV257(input.endDate),createdAt:text(input.createdAt)||now,updatedAt:text(input.updatedAt)||now};
    if(config?.support)return {...base,status:text(input.status)||'unknown',forms:[...new Set((Array.isArray(input.forms)?input.forms:[]).map(text).filter(Boolean))],details:text(input.details)};
    return {...base,status:text(input.status),details:text(input.details)};
  }
  function legacyHousingEntryV257(ac,kind){
    const config=housingEntryConfigV257(kind);if(!config)return null;
    if(config.support){const forms=Array.isArray(ac.supportForms)?ac.supportForms.map(text).filter(Boolean):[],details=text(ac.supportDetails);return forms.length||details?normalizedHousingEntryV257(kind,{status:'unknown',forms,details},config.legacyId):null}
    const legacy=ac[config.legacyKey]&&typeof ac[config.legacyKey]==='object'?ac[config.legacyKey]:{},status=text(legacy.status),details=text(legacy.details);return status||details?normalizedHousingEntryV257(kind,{status,details},config.legacyId):null;
  }
  function syncHousingEntryLegacyV257(ac,kind){
    const config=housingEntryConfigV257(kind);if(!config)return;const entries=Array.isArray(ac[config.arrayKey])?ac[config.arrayKey]:[];
    if(config.support){const forms=[],details=[];entries.forEach(entry=>{(entry.forms||[]).map(text).filter(Boolean).forEach(form=>{if(!forms.includes(form))forms.push(form)});if(text(entry.details))details.push(text(entry.details))});ac.supportForms=forms;ac.supportDetails=details.join('\n');return}
    const last=entries[entries.length-1];ac[config.legacyKey]=last?{status:text(last.status),details:text(last.details)}:{status:'',details:''};
  }
  function ensureHousingEntryListsV257(ac){
    Object.entries(HOUSING_ENTRY_CONFIG_V257).forEach(([kind,config])=>{
      if(!Array.isArray(ac[config.arrayKey])){const migrated=legacyHousingEntryV257(ac,kind);ac[config.arrayKey]=migrated?[migrated]:[]}
      else ac[config.arrayKey]=ac[config.arrayKey].map((entry,index)=>normalizedHousingEntryV257(kind,entry,`${config.legacyId}-${index+1}`)).filter(entry=>entry.id);
      syncHousingEntryLegacyV257(ac,kind);
    });
  }
  function housingEntriesV257(kind,cd=data()){const config=housingEntryConfigV257(kind);if(!config)return[];const ac=ensureModelsV255(cd).accommodation;return ac[config.arrayKey]}
  function housingEntriesForPeriodV257(kind,periodFrom='',periodTo='',cd=data()){
    const entries=housingEntriesV257(kind,cd),from=isoHousingDateV257(periodFrom),to=isoHousingDateV257(periodTo);if(from&&to&&from>to)return entries;return entries.filter(entry=>{const start=isoHousingDateV257(entry.entryDate),end=isoHousingDateV257(entry.endDate);return (!start||!to||start<=to)&&(!end||!from||end>=from)});
  }
  function housingReportPeriodV257(reportId=REPORT_ID,cd=data(),reportData=null){const report=reportData||app()?.reports?.[reportId]||{},meta=report.meta||{},care=cd.care||{},rawFrom=text(meta.periodFrom);return {periodFrom:rawFrom||text(care.takeoverDate||care.startDate),periodTo:text(meta.periodTo)}}
  function addHousingEntryV257(kind,payload={}){const config=housingEntryConfigV257(kind);if(!config)return null;const ac=ensureModelsV255().accommodation,now=todayV255(),entry=normalizedHousingEntryV257(kind,{...payload,createdAt:payload.createdAt||now,updatedAt:payload.updatedAt||now});ac[config.arrayKey].push(entry);syncHousingEntryLegacyV257(ac,kind);return cloneV255(entry)}
  function updateHousingEntryV257(kind,id,patch={}){const config=housingEntryConfigV257(kind);if(!config)return null;const ac=ensureModelsV255().accommodation,index=ac[config.arrayKey].findIndex(entry=>entry.id===text(id));if(index<0)return null;const prior=ac[config.arrayKey][index],entry=normalizedHousingEntryV257(kind,{...prior,...patch,id:prior.id,createdAt:prior.createdAt,updatedAt:patch.updatedAt||todayV255()});ac[config.arrayKey][index]=entry;syncHousingEntryLegacyV257(ac,kind);return cloneV255(entry)}
  function removeHousingEntryV257(kind,id){const config=housingEntryConfigV257(kind);if(!config)return false;const ac=ensureModelsV255().accommodation,index=ac[config.arrayKey].findIndex(entry=>entry.id===text(id));if(index<0)return false;ac[config.arrayKey].splice(index,1);syncHousingEntryLegacyV257(ac,kind);return true}
  function syncAccommodationCompatibilityV255(cd=data(),previous={},changedKey=''){
    cd.accommodation=cd.accommodation||{};const ac=cd.accommodation,prior=previous||{},key=text(changedKey).replace(/^accommodation\./,'');
    const pair=(modern,legacy)=>{
      if(key===modern){if(emptyV255(prior[legacy])||sameHousingValueV255(prior[legacy],prior[modern]))ac[legacy]=ac[modern]??'';return}
      if(key===legacy){if(emptyV255(prior[modern])||sameHousingValueV255(prior[modern],prior[legacy]))ac[modern]=ac[legacy]??'';return}
      if(emptyV255(ac[modern])&&!emptyV255(ac[legacy]))ac[modern]=ac[legacy];else if(emptyV255(ac[legacy])&&!emptyV255(ac[modern]))ac[legacy]=ac[modern];
    };
    pair('monthlyCost','basicRent');pair('gasCosts','heatingCosts');pair('heating','heatingType');pair('hotWaterPreparation','hotWater');
    const costKeys=new Set(['monthlyCost','basicRent','serviceCosts','electricityCosts','gasCosts','heatingCosts']);
    if(costKeys.has(key)&&!emptyV255(prior.totalHousingCost)){
      const oldTotal=housingTotalV255(prior);if(sameHousingValueV255(prior.totalHousingCost,oldTotal))ac.totalHousingCost=housingTotalV255(ac);
    }
    return ac;
  }
  function ensureModelsV255(cd=data()){
    cd.person=cd.person||{};cd.accommodation=cd.accommodation||{};
    const ac=cd.accommodation;
    ac.currentResidence=ac.currentResidence&&typeof ac.currentResidence==='object'?ac.currentResidence:{sameAsRegistered:null,institution:'',type:'',street:'',houseNumber:'',houseLetter:'',postalCode:'',city:'',postbox:'',foreignCity:'',country:''};
    ac.housingSecurity=ac.housingSecurity&&typeof ac.housingSecurity==='object'?ac.housingSecurity:{status:'',details:''};
    ac.accessibility=ac.accessibility&&typeof ac.accessibility==='object'?ac.accessibility:{status:'',details:''};
    ac.currentProblems=ac.currentProblems&&typeof ac.currentProblems==='object'?ac.currentProblems:{status:'',details:''};
    ac.supportForms=Array.isArray(ac.supportForms)?ac.supportForms:[];ac.supportDetails=text(ac.supportDetails);ensureHousingEntryListsV257(ac);
    cd.goalDecisionPlanning=cd.goalDecisionPlanning&&typeof cd.goalDecisionPlanning==='object'?cd.goalDecisionPlanning:{version:3,records:[],reportSelections:[]};
    cd.goalDecisionPlanning.version=3;cd.goalDecisionPlanning.records=Array.isArray(cd.goalDecisionPlanning.records)?cd.goalDecisionPlanning.records:[];cd.goalDecisionPlanning.reportSelections=Array.isArray(cd.goalDecisionPlanning.reportSelections)?cd.goalDecisionPlanning.reportSelections:[];
    if(!cd.goalDecisionPlanning.functionalProfile||typeof cd.goalDecisionPlanning.functionalProfile!=='object')cd.goalDecisionPlanning.functionalProfile={version:1,assessments:[],dailyLife:{},wishExpression:{},updatedAt:'',history:[]};
    const fp=cd.goalDecisionPlanning.functionalProfile;fp.version=1;fp.assessments=Array.isArray(fp.assessments)?fp.assessments:[];fp.dailyLife=fp.dailyLife&&typeof fp.dailyLife==='object'?fp.dailyLife:{};fp.wishExpression=fp.wishExpression&&typeof fp.wishExpression==='object'?fp.wishExpression:{};fp.history=Array.isArray(fp.history)?fp.history:[];
    cd.contactProfile=cd.contactProfile&&typeof cd.contactProfile==='object'?cd.contactProfile:{};
    cd.socialNetwork=Array.isArray(cd.socialNetwork)?cd.socialNetwork:[];cd.documentationEntries=Array.isArray(cd.documentationEntries)?cd.documentationEntries:[];
    return cd;
  }
  function setManagedV255(id,value,source,managedSources=[source]){
    try{if(typeof ensureState==='function')ensureState()}catch(_e){}
    const report=app()?.reports?.[REPORT_ID];if(!report)return false;
    report.fields=report.fields||{};const entry=report.fields[id];
    if(entry?.cleared)return false;
    const replaceable=!entry||(emptyV255(entry.value)&&!entry.cleared)||managedSources.includes(entry.source);
    if(!replaceable)return false;
    if(emptyV255(value)){
      if(!entry||!managedSources.includes(entry.source)||emptyV255(entry.value))return false;
      setReportValue(REPORT_ID,id,'',source,true,false,true);return true;
    }
    let same=false;try{same=JSON.stringify(entry?.value)===JSON.stringify(value)}catch(_e){same=entry?.value===value}
    if(same&&entry?.source===source)return false;
    setReportValue(REPORT_ID,id,cloneV255(value),source,true,false,true);return true;
  }
  function installSourceLabelsV255(){try{
    SOURCE_LABELS.housing='W';SOURCE_TITLES.housing='aus Wohnprofil';
    SOURCE_LABELS.housingReport='WV';SOURCE_TITLES.housingReport='aus dem Wohnverlauf im Berichtszeitraum';
    SOURCE_LABELS.empty=SOURCE_LABELS.empty||'-';SOURCE_TITLES.empty=SOURCE_TITLES.empty||'noch leer';
    SOURCE_LABELS.planningProfile='FP';SOURCE_TITLES.planningProfile='aus Fähigkeiten- und Alltagsprofil';
    SOURCE_LABELS.social='SN';SOURCE_TITLES.social='aus Sozialem Netzwerk';
    SOURCE_LABELS.contactProfile='KP';SOURCE_TITLES.contactProfile='aus Kontakt- und Zusammenarbeitsprofil';
    SOURCE_LABELS.documentation='D';SOURCE_TITLES.documentation='aus berichtsrelevanter Falldokumentation';
    SOURCE_LABELS.benefit='L';SOURCE_TITLES.benefit='aus Leistungen und Lebensunterhalt';
    if(typeof allSchemaFields==='function'){
      const hints={
        registered_address:'Wohnprofil: vollständige Meldeadresse der betreuten Person.',
        current_residence:'Wohnprofil: ausdrücklich erfasste Adresse des momentanen Aufenthalts; nur bei Altbeständen wird ersatzweise Einrichtung bzw. Meldeadresse verwendet.',
        residence_type:'Wohnprofil: ausdrücklich erfasste Art des momentanen Aufenthalts.',
        housing_notes:'Wohnprofil: Wohnsicherheit, Barrierefreiheit, aktuelle Probleme und Unterstützungsformen.',
        resources:'Fähigkeiten & Alltag: aktuelle, ausdrücklich für Berichte freigegebene Ressourcen nach Funktionsbereich.',
        impairments:'Fähigkeiten & Alltag: aktuelle, ausdrücklich für Berichte freigegebene funktionale Beeinträchtigungen – nicht aus Diagnosen oder Pflegegrad abgeleitet.',
        care_allowance:'Leistungen/Lebensunterhalt: nur aus einem ausdrücklichen Pflegegeldstatus oder einer laufenden Pflegegeldzahlung.',
        family_situation:'Soziales Netzwerk: Kontakthäufigkeit, Beziehungsqualität, gemeinsamer Haushalt, Unterstützung und Konflikte der Angehörigen.',
        social_notes:'Nur geprüfte, für den Anfangsbericht freigegebene Zusammenfassungen aus Sozialem Netzwerk und Falldokumentation.',
        relationship:'Kontaktmanager: aktuelle Einschätzung zu Verständigung, Vertrauen, Kooperation, Beteiligung und Konflikten.',
        daily_life:'Fähigkeiten & Alltag: gesondert erfasster aktueller Alltag; Ziele und Bedarfe werden nicht als Istzustand umgedeutet.',
        goal_notes:'Nur Berichtshinweise der ausdrücklich für Berichte ausgewählten Planungsdatensätze.',
        can_express_wishes:'Fähigkeiten & Alltag: ausdrückliche Einschätzung; das Vorhandensein von Wünschen allein gilt nicht als Nachweis.',
        first_contact:'Kontaktmanager/Falldokumentation: frühester als persönlicher Kontakt mit der betreuten Person gekennzeichneter Eintrag seit Betreuungsbeginn.',
        contact_count:'Kontaktmanager/Falldokumentation: Anzahl eindeutig gekennzeichneter persönlicher Kontakte im Berichtszeitraum.',
        can_initiate_contact:'Kontaktmanager: ausdrückliche Einschätzung zur selbständigen Kontaktaufnahme.',
        contact_limit_reason:'Kontaktmanager: nur die konkrete Begründung bzw. erforderliche Unterstützung bei „nein“ oder „bedingt“.',
        contact_notes:'Kontaktmanager und ausdrücklich freigegebene Kontakt-Zusammenfassungen aus der Falldokumentation.'
      };
      const fields=allSchemaFields(REPORT_ID);Object.entries(hints).forEach(([id,hint])=>{const field=fields.find(item=>item.id===id);if(field)field.hint=hint});
      const reportHints={
        annual_assets:{residence:'Wohnen: aktueller tatsächlicher Aufenthalt.',home_placement:'Wohnen: aus der erfassten Art des Aufenthalts.',closed_unit:'Wohnen: aus der erfassten Art des Aufenthalts.',care_providers:'Wohnen: passende Unterstützungsformen aus allen datierten Einträgen des Berichtszeitraums.',other_report:'Wohnen: alle datierten Einträge zu Wohnsicherheit, Barrierefreiheit, Problemen und Unterstützung im Berichtszeitraum; vorhandener eigener Text bleibt erhalten.'},
        annual_noassets:{residence:'Wohnen: aktueller tatsächlicher Aufenthalt.',home_placement:'Wohnen: aus der erfassten Art des Aufenthalts.',closed_unit:'Wohnen: aus der erfassten Art des Aufenthalts.',care_providers:'Wohnen: passende Unterstützungsformen aus allen datierten Einträgen des Berichtszeitraums.',other_report:'Wohnen: alle datierten Einträge zu Wohnsicherheit, Barrierefreiheit, Problemen und Unterstützung im Berichtszeitraum; vorhandener eigener Text bleibt erhalten.'},
        accounting:{personal_circumstances:'Wohnen: alle datierten Einträge der vier Wohnverlaufslisten im Rechnungszeitraum werden als eigener Abschnitt ergänzt; vorhandener eigener Text bleibt erhalten.'},
        closing:{changes_since_last:'Wohnen: nur Einträge, deren Beginn oder Ende im Berichtszeitraum liegt, werden als tatsächliche Veränderung ergänzt; vorhandener eigener Text bleibt erhalten.'}
      };
      Object.entries(reportHints).forEach(([reportId,byId])=>{const reportFields=allSchemaFields(reportId);Object.entries(byId).forEach(([id,hint])=>{const field=reportFields.find(item=>item.id===id);if(field)field.hint=hint})});
    }
    return true;
  }catch(_e){return false}}
  installSourceLabelsV255();

  function registeredPartsV255(cd=data()){
    const p=cd.person||{},street=text(p.streetOnly||p.street),house=text(p.houseNumber||p.house),letter=text(p.houseLetter),postal=text(p.postalCode||p.postal);
    return {street,houseNumber:house,houseLetter:letter,postalCode:postal,city:text(p.city),postbox:text(p.postbox),foreignCity:text(p.foreignCity),country:text(p.country),institution:''};
  }
  function addressV255(parts,includeInstitution=true){
    const street=[text(parts?.street),[text(parts?.houseNumber||parts?.house),text(parts?.houseLetter)].filter(Boolean).join('')].filter(Boolean).join(' ');
    const postbox=text(parts?.postbox)?`Postfach ${text(parts.postbox).replace(/^Postfach\s*/i,'')}`:'';
    const place=[text(parts?.postalCode||parts?.postal),text(parts?.city)].filter(Boolean).join(' '),foreign=text(parts?.foreignCity||parts?.foreignAddress);
    return [includeInstitution?text(parts?.institution):'',street||postbox,place,foreign,text(parts?.country)].filter(Boolean).join(', ');
  }
  function currentResidenceV255(cd=data()){
    ensureModelsV255(cd);const ac=cd.accommodation||{},r=ac.currentResidence||{},registered=addressV255(registeredPartsV255(cd),false);
    if(r.sameAsRegistered===true)return [text(r.institution),registered].filter(Boolean).join(', ');
    const explicit=addressV255(r,true);if(explicit)return explicit;
    const p=cd.person||{},legacy=[text(p.institution),text(p.address)].filter(Boolean).join(', ');
    return legacy||registered;
  }
  function housingNotesForPeriodV257(periodFrom='',periodTo='',cd=data()){
    ensureModelsV255(cd);const out=[];
    ['security','accessibility','problems','support'].forEach(kind=>{
      const config=housingEntryConfigV257(kind);housingEntriesForPeriodV257(kind,periodFrom,periodTo,cd).forEach(entry=>{
        const forms=config.support?(entry.forms||[]).map(key=>SUPPORT_LABELS[key]||key).filter(Boolean).join(', '):'',lead=config.support?forms:(config.reportLabels?.[entry.status]||config.statusOptions.find(([value])=>value===entry.status)?.[1]||text(entry.status));
        const value=[lead,text(entry.details)].filter(Boolean).join(' – ');if(value)out.push(`${config.title}: ${value}`);
      });
    });
    return out.join('\n');
  }
  function housingNotesV255(cd=data(),reportData=null,reportId=REPORT_ID){
    const period=housingReportPeriodV257(reportId,cd,reportData);return housingNotesForPeriodV257(period.periodFrom,period.periodTo,cd);
  }
  function residenceTypeV255(cd=data()){
    const type=text(cd.accommodation?.currentResidence?.type);if(type)return type;
    try{return typeof masterResidenceType==='function'?masterResidenceType():''}catch(_e){return ''}
  }
  function syncHousingV255(options={}){
    const cd=ensureModelsV255(),registered=addressV255(registeredPartsV255(cd),false);let changed=false;
    changed=setManagedV255('registered_address',registered,'housing',['master','housing'])||changed;
    changed=setManagedV255('current_residence',currentResidenceV255(cd),'housing',['master','housing'])||changed;
    changed=setManagedV255('residence_type',residenceTypeV255(cd),'housing',['master','housing'])||changed;
    changed=setManagedV255('housing_notes',housingNotesV255(cd),'housing',['housing'])||changed;
    if(changed&&options.save!==false)try{saveState()}catch(_e){}
    if(changed&&options.render&&typeof renderReport==='function'&&typeof currentReport!=='undefined'&&currentReport===REPORT_ID)renderReport();
    return changed;
  }
  window.__syncInitialHousingFieldsV255=syncHousingV255;

  /* V259: Die vier datierten Wohnverlaufslisten werden nicht nur im Anfangsbericht,
     sondern auch in den fachlich passenden Zeitraumdokumenten verwendet. Textfelder
     erhalten einen getrennt verwalteten Wohnblock. Bereits vorhandener manueller,
     KI-, Stamm- oder Vorberichtstext bleibt dabei wortgleich als Grundtext erhalten. */
  const HOUSING_REPORT_IDS_V259=new Set(['initial','annual_assets','annual_noassets','accounting','closing']);
  const HOUSING_PART_KEY_V259='housingTimelineV259';
  const HOUSING_BLOCK_HEADING_V259='Wohnsituation im Berichtszeitraum:';
  const HOUSING_CHANGE_HEADING_V259='Veränderungen der Wohnsituation im Berichtszeitraum:';
  function housingReportV259(reportId){try{return app()?.reports?.[reportId]||null}catch(_e){return null}}
  function sameHousingJsonV259(left,right){try{return JSON.stringify(left)===JSON.stringify(right)}catch(_e){return left===right}}
  function housingDateLabelV259(value){const iso=isoHousingDateV257(value),m=iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?`${m[3]}.${m[2]}.${m[1]}`:''}
  function strictHousingReportPeriodV259(reportId,reportData=null){
    const report=reportData||housingReportV259(reportId)||{},meta=report.meta||{},rawFrom=text(meta.periodFrom),rawTo=text(meta.periodTo),periodFrom=isoHousingDateV257(rawFrom),periodTo=isoHousingDateV257(rawTo);
    /* Jahresbericht, Rechnungslegung und Schlussbericht duerfen den Wohnverlauf nur
       innerhalb eines vollstaendigen, gueltigen Zeitraums ableiten. Eine offene
       Grenze wuerde sonst unbemerkt alte oder zukuenftige Zustaende einbeziehen. */
    const valid=Boolean(periodFrom&&periodTo)&&!(rawFrom&&!periodFrom)&&!(rawTo&&!periodTo)&&periodFrom<=periodTo;
    return {periodFrom,periodTo,rawFrom,rawTo,valid};
  }
  function datedHousingEntriesForPeriodV259(kind,period,cd=data()){
    if(!period?.valid)return[];
    return housingEntriesForPeriodV257(kind,period.periodFrom,period.periodTo,cd).filter(entry=>isoHousingDateV257(entry.entryDate)||isoHousingDateV257(entry.endDate));
  }
  function housingEntryPeriodLabelV259(entry){
    const start=housingDateLabelV259(entry.entryDate),end=housingDateLabelV259(entry.endDate);
    if(start&&end)return `${start} bis ${end}`;if(start)return `ab ${start}`;if(end)return `bis ${end}`;return'';
  }
  function housingEntryValueV259(kind,entry){
    const config=housingEntryConfigV257(kind);if(!config)return'';
    const status=config.reportLabels?.[entry.status]||config.statusOptions.find(([value])=>value===entry.status)?.[1]||text(entry.status);
    if(config.support){const forms=(entry.forms||[]).map(key=>SUPPORT_LABELS[key]||key).filter(Boolean).join(', ');return [forms,status,text(entry.details)].filter(Boolean).join(' – ')}
    return [status,text(entry.details)].filter(Boolean).join(' – ');
  }
  function housingSummaryForPeriodV259(reportId,cd=data(),reportData=null){
    const period=strictHousingReportPeriodV259(reportId,reportData),lines=[];if(!period.valid)return'';
    ['security','accessibility','problems','support'].forEach(kind=>{const config=housingEntryConfigV257(kind);datedHousingEntriesForPeriodV259(kind,period,cd).forEach(entry=>{const value=housingEntryValueV259(kind,entry),when=housingEntryPeriodLabelV259(entry);if(value)lines.push(`${config.title}${when?` (${when})`:''}: ${value}`)})});
    return lines.join('\n');
  }
  function housingDateInPeriodV259(value,period){const date=isoHousingDateV257(value);return Boolean(date&&period?.valid&&(!period.periodFrom||date>=period.periodFrom)&&(!period.periodTo||date<=period.periodTo))}
  function housingChangesForPeriodV259(reportId,cd=data(),reportData=null){
    const period=strictHousingReportPeriodV259(reportId,reportData),lines=[];if(!period.valid)return'';
    ['security','accessibility','problems','support'].forEach(kind=>{const config=housingEntryConfigV257(kind);housingEntriesV257(kind,cd).forEach(entry=>{const began=housingDateInPeriodV259(entry.entryDate,period),ended=housingDateInPeriodV259(entry.endDate,period);if(!began&&!ended)return;const events=[];if(began)events.push(`Beginn ${housingDateLabelV259(entry.entryDate)}`);if(ended)events.push(`Ende ${housingDateLabelV259(entry.endDate)}`);const value=housingEntryValueV259(kind,entry);if(value)lines.push(`${config.title} (${events.join(', ')}): ${value}`)})});
    return lines.join('\n');
  }
  function composeHousingBlockV259(heading,content){content=text(content);return content?`${heading}\n${content}`:''}
  function ensureHousingReportFieldV259(reportId,id){const report=housingReportV259(reportId);if(!report)return null;report.fields=report.fields||{};return report.fields[id]||(report.fields[id]={value:'',source:'empty',reviewed:true})}
  function setHousingTextPartV259(reportId,id,heading,content,options={}){
    const entry=ensureHousingReportFieldV259(reportId,id);if(!entry||entry.cleared)return false;const block=composeHousingBlockV259(heading,content),managed=entry.managedParts?.[HOUSING_PART_KEY_V259]||null,current=text(entry.value);
    /* Eine nach der letzten automatischen Zusammensetzung manuell geänderte Fassung
       ist ein bewusster Override und wird niemals zurücküberschrieben. */
    if(managed&&current!==text(managed.composed)&&entry.source==='manual')return false;
    const rebased=Boolean(managed&&current!==text(managed.composed)),base=managed&&!rebased?text(managed.base):current,baseSource=managed&&!rebased?managed.baseSource:(base?text(entry.source)||'manual':'empty'),composed=[base,block].filter(Boolean).join('\n\n');
    if(current===composed&&text(managed?.block)===block)return false;
    entry.managedParts={...(entry.managedParts||{}),[HOUSING_PART_KEY_V259]:{base,baseSource,block,composed}};
    const source=base?(baseSource==='empty'?'manual':baseSource):'housingReport';setReportValue(reportId,id,composed,source,true,false,options.save===false);return true;
  }
  function setHousingScalarV259(reportId,id,value,options={}){
    const entry=ensureHousingReportFieldV259(reportId,id);if(!entry||entry.cleared)return false;const replaceable=emptyV255(entry.value)||['master','housing','housingReport','empty'].includes(entry.source);if(!replaceable)return false;
    value=text(value);if(text(entry.value)===value&&(value?entry.source==='housingReport':true))return false;setReportValue(reportId,id,value,'housingReport',true,false,options.save===false);return true;
  }
  function housingProviderChecksV259(reportId,cd=data(),reportData=null){
    const period=strictHousingReportPeriodV259(reportId,reportData),values=[];if(!period.valid)return values;
    /* „Wer versorgt ...?“ ist ein Stichtagsfeld. Nur eine am Periodenende aktive
       Unterstuetzung darf dort angekreuzt werden; geplante, beendete und unklare
       Eintraege bleiben gleichwohl im narrativen Wohnverlauf erhalten. */
    housingEntriesV257('support',cd).filter(entry=>{if(entry.status!=='active')return false;const start=isoHousingDateV257(entry.entryDate),end=isoHousingDateV257(entry.endDate);return Boolean(start||end)&&(!start||start<=period.periodTo)&&(!end||end>=period.periodTo)}).forEach(entry=>(entry.forms||[]).forEach(form=>{let value='';if(form==='nursing')value='ambulante Pflegedienste';else if(form==='facility')value='Personal des Heims / der Einrichtung';else if(form==='family')value='Angehörige';else if(!['none'].includes(form))value='sonstige';if(value&&!values.includes(value))values.push(value)}));return values;
  }
  function normalizeHousingCheckValuesV259(value){if(Array.isArray(value))return value.map(text).filter(Boolean);return text(value).split(/[\n,;]+/).map(text).filter(Boolean)}
  function setHousingArrayPartV259(reportId,id,values,options={}){
    const entry=ensureHousingReportFieldV259(reportId,id);if(!entry||entry.cleared)return false;const current=normalizeHousingCheckValuesV259(entry.value),managed=entry.managedParts?.[HOUSING_PART_KEY_V259]||null;
    if(managed&&!sameHousingJsonV259(current,managed.composed)&&entry.source==='manual')return false;const rebased=Boolean(managed&&!sameHousingJsonV259(current,managed.composed)),base=managed&&!rebased?(Array.isArray(managed.base)?managed.base:[]):current,auto=[...new Set((values||[]).map(text).filter(Boolean))],composed=[...new Set([...base,...auto])];if(sameHousingJsonV259(current,composed)&&sameHousingJsonV259(managed?.auto||[],auto))return false;
    entry.managedParts={...(entry.managedParts||{}),[HOUSING_PART_KEY_V259]:{base:cloneV255(base),auto:cloneV255(auto),composed:cloneV255(composed),baseSource:managed?.baseSource||(base.length?text(entry.source)||'manual':'empty')}};
    const source=base.length?(entry.managedParts[HOUSING_PART_KEY_V259].baseSource||'manual'):'housingReport';setReportValue(reportId,id,composed,source,true,false,options.save===false);return true;
  }
  function annualHousingStatusV259(cd=data()){const type=text(cd.accommodation?.currentResidence?.type||residenceTypeV255(cd)),normalized=normV(type);return {residence:currentResidenceV255(cd),homePlacement:type?(/heim|einrichtung|station|wohnheim|pflegeheim/.test(normalized)?'ja':'nein'):'',closedUnit:type?(/geschlossen/.test(normalized)?'ja':'nein'):''}}
  function annualHousingStatusSnapshotV259(reportId,cd=data()){
    const report=housingReportV259(reportId),period=strictHousingReportPeriodV259(reportId,report),current=annualHousingStatusV259(cd),meta=report?.meta||(report.meta={}),snapshot=meta.housingStatusSnapshotV259;
    /* Die drei Stichtagsfelder stammen derzeit aus dem aktuellen Aufenthaltsobjekt.
       Deshalb wird der erste gueltige, periodengebundene Stand eingefroren. Ein spaeterer
       Umzug darf einen bereits begonnenen Jahresbericht nicht rueckwirkend veraendern. */
    if(period.valid&&snapshot&&snapshot.periodTo===period.periodTo)return snapshot;
    if(period.valid){meta.housingStatusSnapshotV259={...current,periodTo:period.periodTo,capturedAt:new Date().toISOString()};return meta.housingStatusSnapshotV259}
    return current;
  }
  function syncHousingReportV259(reportId,options={}){
    reportId=text(reportId);if(!HOUSING_REPORT_IDS_V259.has(reportId)||window.__reportSwapDepth?.[reportId])return {changed:false,fields:[],supported:false};
    if(reportId===REPORT_ID){const changed=syncHousingV255(options);return {changed,fields:changed?['registered_address','current_residence','residence_type','housing_notes']:[],supported:true}}
    const cd=ensureModelsV255(),changedFields=[],mark=(id,changed)=>{if(changed)changedFields.push(id)};
    if(reportId==='annual_assets'||reportId==='annual_noassets'){
      const status=annualHousingStatusSnapshotV259(reportId,cd);mark('residence',setHousingScalarV259(reportId,'residence',status.residence,options));mark('home_placement',setHousingScalarV259(reportId,'home_placement',status.homePlacement,options));mark('closed_unit',setHousingScalarV259(reportId,'closed_unit',status.closedUnit,options));
      mark('care_providers',setHousingArrayPartV259(reportId,'care_providers',housingProviderChecksV259(reportId,cd),options));mark('other_report',setHousingTextPartV259(reportId,'other_report',HOUSING_BLOCK_HEADING_V259,housingSummaryForPeriodV259(reportId,cd),options));
    }else if(reportId==='accounting')mark('personal_circumstances',setHousingTextPartV259(reportId,'personal_circumstances',HOUSING_BLOCK_HEADING_V259,housingSummaryForPeriodV259(reportId,cd),options));
    else if(reportId==='closing')mark('changes_since_last',setHousingTextPartV259(reportId,'changes_since_last',HOUSING_CHANGE_HEADING_V259,housingChangesForPeriodV259(reportId,cd),options));
    const changed=changedFields.length>0;if(changed&&options.save!==false)try{saveState()}catch(_e){}if(changed&&options.render&&typeof renderReport==='function'&&typeof currentReport!=='undefined'&&currentReport===reportId)renderReport();return {changed,fields:changedFields,supported:true,period:strictHousingReportPeriodV259(reportId)};
  }
  function syncHousingReportsV259(reportId=null,options={}){if(reportId)return syncHousingReportV259(reportId,options);const results={};HOUSING_REPORT_IDS_V259.forEach(id=>{results[id]=syncHousingReportV259(id,options)});return results}
  window.__syncHousingReportsV259=syncHousingReportsV259;
  window.__housingReportSyncV259={sync:syncHousingReportV259,syncAll:options=>syncHousingReportsV259(null,options),isSupported:id=>HOUSING_REPORT_IDS_V259.has(text(id)),summaryForPeriod:housingSummaryForPeriodV259,changesForPeriod:housingChangesForPeriodV259,period:strictHousingReportPeriodV259};

  function optV255(value,label,current){return `<option value="${attr(value)}" ${String(current??'')===String(value)?'selected':''}>${html(label)}</option>`}
  function fieldV255(id,label,value,{wide=false,type='text',placeholder='',combo='',inputmode=''}={}){const comboAttr=combo?` data-combo="${attr(combo)}" autocomplete="off"`:'';const inputmodeAttr=inputmode?` inputmode="${attr(inputmode)}"`:'';return `<div class="v255-field ${wide?'v255-wide':''}"><label for="${id}">${html(label)}</label><input id="${id}" type="${type}"${comboAttr}${inputmodeAttr} value="${attr(value??'')}" placeholder="${attr(placeholder)}"></div>`}
  function areaV255(id,label,value,{wide=true,placeholder=''}={}){return `<div class="v255-field ${wide?'v255-wide':''}"><label for="${id}">${html(label)}</label><textarea id="${id}" placeholder="${attr(placeholder)}">${html(value||'')}</textarea></div>`}
  function selectV255(id,label,value,options,{wide=false}={}){return `<div class="v255-field ${wide?'v255-wide':''}"><label for="${id}">${html(label)}</label><select id="${id}"><option value="">Nicht erfasst</option>${options.map(([v,l])=>optV255(v,l,value)).join('')}</select></div>`}
  function housingCardHeadV255(title,picker='',copyRegistered=false){const actions=[];if(picker)actions.push(`<button type="button" class="btn light" onclick="${picker}">Aus Adressbuch übernehmen</button>`);if(copyRegistered)actions.push('<button type="button" class="btn light" onclick="window.__housingCopyRegisteredV255()">Meldeadresse übernehmen</button>');return `<div class="v255-card-head"><h3>${html(title)}</h3>${actions.length?`<div class="v255-card-actions-v255">${actions.join('')}</div>`:''}</div>`}
  function housingHomeIconV255(){return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></svg>`}
  function housingEntryLabelV257(kind,entry){const config=housingEntryConfigV257(kind);if(!config)return'';const subject=config.support?(entry.forms||[]).map(key=>SUPPORT_LABELS[key]||key).filter(Boolean).join(', '):'';return subject||(config.statusOptions.find(([value])=>value===entry.status)?.[1]||text(entry.status)||'Ohne Status')}
  function housingEntryDateV257(value){const raw=text(value),match=raw.match(/^(\d{4})-(\d{2})-(\d{2})/);return match?`${match[3]}.${match[2]}.${match[1]}`:raw}
  function housingEntrySortV257(left,right){const a=isoHousingDateV257(left?.entryDate),b=isoHousingDateV257(right?.entryDate);if(a&&b&&a!==b)return b.localeCompare(a);if(a&&!b)return-1;if(!a&&b)return 1;return 0}
  function housingEntryEditorV257(kind,entry=null){
    const config=housingEntryConfigV257(kind),edit=Boolean(entry),title=`${config.title}: ${edit?'Eintrag bearbeiten':'Eintrag hinzufügen'}`;
    const forms=config.support?`<div class="v255-field v255-wide"><span class="v255-label">Unterstützungsform(en)</span><div class="housing-entry-supports-v257">${Object.entries(SUPPORT_LABELS).map(([key,label])=>`<label><input class="hvEntrySupportV257" type="checkbox" value="${attr(key)}" ${(entry?.forms||[]).includes(key)?'checked':''} onchange="window.__housingSupportToggleV257(this)"> ${html(label)}</label>`).join('')}</div></div>`:'';
    return `<div id="housingEntryOverlayV257" class="housing-entry-overlay-v257" data-kind="${attr(kind)}" data-entry-id="${attr(entry?.id||'')}" role="dialog" aria-modal="true" aria-label="${attr(title)}"><div class="housing-entry-dialog-v257"><header class="housing-entry-dialog-head-v257"><h3>${html(title)}</h3><button type="button" class="btn secondary" onclick="window.__housingCloseEntryV257()">Schließen</button></header><main class="housing-entry-dialog-body-v257"><div class="v255-grid">${fieldV255('hvEntryDateV257','Eintragsdatum',entry?.entryDate||todayV255(),{type:'date'})}${fieldV255('hvEntryEndDateV257','Enddatum',entry?.endDate||'',{type:'date'})}${selectV255('hvEntryStatusV257','Status',entry?.status||(config.support?'active':''),config.statusOptions,{wide:true})}${forms}${areaV255('hvEntryDetailsV257',config.detailsLabel,entry?.details||'',{wide:true,placeholder:config.placeholder})}</div></main><footer class="housing-entry-dialog-foot-v257"><button type="button" class="btn secondary" onclick="window.__housingCloseEntryV257()">Abbrechen</button><button type="button" class="btn" onclick="window.__housingSaveEntryV257()">Eintrag speichern</button></footer></div></div>`;
  }
  function refreshHousingEntryCardV257(kind){if(!housingEntryConfigV257(kind))return;housingRefreshWorkV260()}
  function persistHousingEntryV257(kind,message){syncHousingReportsV259(null,{save:false});try{saveState()}catch(_e){}refreshHousingEntryCardV257(kind);notifyV255(message)}
  window.__housingOpenEntryV257=function(kind,id=''){if(window.__mobileCompletion?.active()){hoMobileRender();hoMobile.edit(id?kind+':'+id:null,hoEntryForm(kind,id));return}
    const config=housingEntryConfigV257(kind),shell=document.querySelector('.housing-shell-v255');if(!config||!shell)return;document.getElementById('housingEntryOverlayV257')?.remove();const entry=id?housingEntriesV257(kind).find(item=>item.id===text(id)):null;if(id&&!entry){notifyV255('Der Wohneintrag wurde nicht gefunden.');return}shell.insertAdjacentHTML('beforeend',housingEntryEditorV257(kind,entry));setTimeout(()=>document.querySelector('#housingEntryOverlayV257 select,#housingEntryOverlayV257 textarea,#housingEntryOverlayV257 input')?.focus(),0);
  };
  window.__housingCloseEntryV257=function(){document.getElementById('housingEntryOverlayV257')?.remove()};
  window.__housingSupportToggleV257=function(changed){if(!changed?.checked)return;const boxes=[...document.querySelectorAll('#housingEntryOverlayV257 .hvEntrySupportV257')];if(changed.value==='none')boxes.forEach(box=>{if(box!==changed)box.checked=false});else{const none=boxes.find(box=>box.value==='none');if(none)none.checked=false}};
  window.__housingSaveEntryV257=function(){
    const overlay=document.getElementById('housingEntryOverlayV257');if(!overlay)return;const kind=text(overlay.dataset.kind),config=housingEntryConfigV257(kind),id=text(overlay.dataset.entryId),details=text(document.getElementById('hvEntryDetailsV257')?.value),entryDate=isoHousingDateV257(document.getElementById('hvEntryDateV257')?.value),endDate=isoHousingDateV257(document.getElementById('hvEntryEndDateV257')?.value),status=text(document.getElementById('hvEntryStatusV257')?.value);if(!config)return;
    if(!entryDate){notifyV255('Bitte ein gültiges Eintragsdatum angeben.');return}if(endDate&&endDate<entryDate){notifyV255('Das Enddatum darf nicht vor dem Eintragsdatum liegen.');return}if(!status){notifyV255('Bitte einen Status auswählen.');return}if(config.support&&status==='ended'&&!endDate){notifyV255('Bei Status „beendet“ ist ein Enddatum erforderlich.');return}
    const payload={entryDate,endDate,status,details,...(config.support?{forms:[...document.querySelectorAll('#housingEntryOverlayV257 .hvEntrySupportV257:checked')].map(el=>el.value)}:{})};
    const hasValue=config.support?payload.forms.length||details:status||details;if(!hasValue){notifyV255('Bitte mindestens eine Angabe erfassen.');return}
    if(id)updateHousingEntryV257(kind,id,payload);else addHousingEntryV257(kind,payload);window.__housingCloseEntryV257();persistHousingEntryV257(kind,id?'Wohneintrag aktualisiert.':'Wohneintrag gespeichert.');
  };
  window.__housingDeleteEntryV257=function(kind,id){const config=housingEntryConfigV257(kind);if(!config)return;if(!window.confirm(`Diesen Eintrag aus „${config.title}“ wirklich löschen?`))return;if(removeHousingEntryV257(kind,id))persistHousingEntryV257(kind,'Wohneintrag gelöscht.')};

  /* ===== Wohnen v260 (Nutzerwunsch 22.08.2026) =====================================
     Fallwechsler in der Werkzeugzeile, Kennzahlenband, linke Seitenspalte mit Anschrift,
     Wohnkosten und Wiedervorlagen sowie ein Arbeitsbereich mit den Reitern Verlauf /
     Adressen / Wohnkosten. Der Verlauf ist EINE Zeitleiste mit Filter-Chips statt vier
     untereinander gestapelter Einzellisten. Datenmodell, Eintragseditor und Speichern
     bleiben unveraendert - nur Darstellung und Navigation sind neu. */
  const HOUSING_KIND_ORDER_V260=['security','accessibility','problems','support'];
  const HOUSING_KIND_SHORT_V260={security:'Wohnsicherheit',accessibility:'Barrierefreiheit',problems:'Probleme',support:'Unterstützung'};
  const HOUSING_TONE_V260={
    security:{secured:'ok',at_risk:'bad',temporary:'warn',unclear:'grey'},
    accessibility:{accessible:'ok',partial:'warn',not_accessible:'bad',unclear:'grey'},
    problems:{none:'ok',present:'bad',unclear:'grey'},
    support:{active:'ok',planned:'warn',ended:'grey',unknown:'grey'}
  };
  const HOUSING_VIEW_V260={tab:'verlauf',art:'alle',nurLaufend:false,neuesteZuerst:true,suche:''};
  const HOUSING_ICONS_V260={
    security:'<path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    accessibility:'<circle cx="12" cy="4.4" r="1.7"/><path d="M6.5 8.6 12 10l5.5-1.4"/><path d="M12 10v4.6l3.8 5.4"/><path d="m12 14.6-3.8 5.4"/>',
    problems:'<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.4h.01"/>',
    support:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/>'
  };
  function housingIconV260(kind){return `<svg viewBox="0 0 24 24" aria-hidden="true">${HOUSING_ICONS_V260[kind]||HOUSING_ICONS_V260.problems}</svg>`}
  function housingEuroV260(value){
    if(emptyV255(value))return '';
    const zahl=housingNumberV255(value);
    if(!Number.isFinite(zahl))return text(value);
    try{return zahl.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}catch(_e){return zahl.toFixed(2)+' €'}
  }
  function housingStatusLabelV260(kind,status){const config=housingEntryConfigV257(kind);return config&&config.statusOptions.find(([value])=>value===text(status))?.[1]||text(status)||'ohne Status'}
  function housingLaufendV260(entry){const ende=isoHousingDateV257(entry&&entry.endDate);return !ende||ende>=todayV255()}
  function housingGrossV260(wert){const s=text(wert);return s?s.charAt(0).toUpperCase()+s.slice(1):''}
  function housingEventTitleV260(kind,entry){
    const config=housingEntryConfigV257(kind),status=text(entry&&entry.status);
    if(!config)return '';
    if(config.support)return housingEntryLabelV257(kind,entry)||('Unterstützung: '+housingStatusLabelV260(kind,status));
    if(kind==='problems')return housingGrossV260(config.reportLabels[status]||housingStatusLabelV260(kind,status));
    if(kind==='accessibility')return 'Wohnung '+housingStatusLabelV260(kind,status);
    return 'Wohnsicherheit '+housingStatusLabelV260(kind,status);
  }
  function housingEventsV260(ac){
    const liste=[];
    HOUSING_KIND_ORDER_V260.forEach(kind=>{
      const config=housingEntryConfigV257(kind);if(!config)return;
      (Array.isArray(ac&&ac[config.arrayKey])?ac[config.arrayKey]:[]).forEach(entry=>{
        if(!entry)return;
        const status=text(entry.status);
        liste.push({kind,entry,titel:housingEventTitleV260(kind,entry),status,
          statusLabel:housingStatusLabelV260(kind,status),
          ton:(HOUSING_TONE_V260[kind]||{})[status]||'grey',
          laufend:housingLaufendV260(entry),datum:isoHousingDateV257(entry.entryDate)});
      });
    });
    return liste;
  }
  function housingSichtbarV260(ev){
    if(HOUSING_VIEW_V260.art!=='alle'&&ev.kind!==HOUSING_VIEW_V260.art)return false;
    if(HOUSING_VIEW_V260.nurLaufend&&!ev.laufend)return false;
    const suche=text(HOUSING_VIEW_V260.suche).toLowerCase();
    if(!suche)return true;
    const config=housingEntryConfigV257(ev.kind);
    return [ev.titel,ev.statusLabel,text(ev.entry.details),config&&config.title].filter(Boolean).join(' ').toLowerCase().includes(suche);
  }
  function housingEventHtmlV260(ev){
    const entry=ev.entry;
    const zeit=[entry.endDate?('bis '+housingEntryDateV257(entry.endDate)):'ohne Enddatum',text(entry.updatedAt)?('Stand '+housingEntryDateV257(entry.updatedAt)):''].filter(Boolean).map(html).join('<br>');
    const tags=[`<span class="housing-tag-v260${ev.kind==='support'?' violet':''}">${html(housingEntryConfigV257(ev.kind).title)}</span>`,
      `<span class="housing-tag-v260 ${attr(ev.ton)}">${html(ev.statusLabel)}</span>`,
      `<span class="housing-tag-v260 grey">${ev.laufend?'laufend':'beendet'}</span>`];
    return `<article class="housing-ev-v260${ev.laufend?' laufend-v260':''}" data-housing-entry-id="${attr(entry.id)}" data-housing-entry-kind="${attr(ev.kind)}">`
      +`<span class="housing-ev-icon-v260 ${attr(ev.kind)}">${housingIconV260(ev.kind)}</span>`
      +`<div class="housing-ev-body-v260"><h4>${html(ev.titel)}</h4>${text(entry.details)?`<p class="housing-ev-text-v260">${html(entry.details)}</p>`:''}<div class="housing-tags-v260">${tags.join('')}</div></div>`
      +`<div class="housing-ev-when-v260"><b>${html(housingEntryDateV257(entry.entryDate)||'ohne Datum')}</b>${zeit}</div>`
      +`<div class="housing-ev-actions-v260"><button type="button" class="btn light" onclick="window.__housingOpenEntryV257('${attr(ev.kind)}','${attr(entry.id)}')">Bearbeiten</button><button type="button" class="btn danger" onclick="window.__housingDeleteEntryV257('${attr(ev.kind)}','${attr(entry.id)}')">Löschen</button></div></article>`;
  }
  function housingTimelineHtmlV260(ac){
    const alle=housingEventsV260(ac),sichtbar=alle.filter(housingSichtbarV260);
    sichtbar.sort((a,b)=>{
      const x=a.datum||'',y=b.datum||'';
      if(x===y)return HOUSING_KIND_ORDER_V260.indexOf(a.kind)-HOUSING_KIND_ORDER_V260.indexOf(b.kind);
      return HOUSING_VIEW_V260.neuesteZuerst?y.localeCompare(x):x.localeCompare(y);
    });
    if(!sichtbar.length){
      const kind=HOUSING_VIEW_V260.art!=='alle'?HOUSING_VIEW_V260.art:'security';
      const meldung=alle.length?'Kein Eintrag passt zu den gewählten Filtern.':'Für diesen Fall ist noch kein Verlaufseintrag erfasst.';
      return `<div class="housing-empty-v260">${html(meldung)}<div style="margin-top:11px"><button type="button" class="btn light" onclick="window.__housingOpenEntryV257('${attr(kind)}')">+ Eintrag in „${html(housingEntryConfigV257(kind).title)}“</button></div></div>`;
    }
    let jahr='';const teile=[];
    sichtbar.forEach(ev=>{
      const aktuell=(ev.datum||'').slice(0,4)||'ohne Datum';
      if(aktuell!==jahr){jahr=aktuell;teile.push(`<div class="housing-tl-year-v260">${html(jahr)}</div>`)}
      teile.push(housingEventHtmlV260(ev));
    });
    return `<div class="housing-tl-v260">${teile.join('')}</div>`;
  }
  /* Kennzahl = aktueller Stand: der juengste noch LAUFENDE Eintrag. Ein beendeter
     Eintrag mit spaeterem Eintragsdatum (etwa die alte Wohnung vor dem Umzug) darf den
     heutigen Stand nicht ueberschreiben; nur wenn nichts laeuft, zaehlt der juengste. */
  function housingNeuesterEintragV260(ac,kind){
    const config=housingEntryConfigV257(kind);if(!config)return null;
    const liste=(Array.isArray(ac&&ac[config.arrayKey])?[...ac[config.arrayKey]]:[]).sort(housingEntrySortV257);
    return liste.find(housingLaufendV260)||liste[0]||null;
  }
  function housingKpiV260(wert,label,unten,ton){
    const farbe=ton&&ton!=='grey'?' '+ton:'';
    return `<div class="housing-kpi-v260"><div class="housing-kpi-value-v260${farbe}">${html(wert)}</div><div class="housing-kpi-label-v260">${html(label)}</div><div class="housing-kpi-sub-v260">${html(unten||'')}</div></div>`;
  }
  function housingKpisHtmlV260(ac){
    const gesamt=housingTotalV255(ac);
    const posten=[['monthlyCost','Miete'],['serviceCosts','Nebenkosten'],['electricityCosts','Strom'],['gasCosts','Gas']].filter(([key])=>!emptyV255(ac&&ac[key])).map(([,label])=>label);
    const kacheln=[housingKpiV260(gesamt===''?'—':housingEuroV260(gesamt),'Wohnkosten monatlich',posten.join(', ')||'noch nicht erfasst')];
    ['security','accessibility','problems'].forEach(kind=>{
      const neu=housingNeuesterEintragV260(ac,kind),config=housingEntryConfigV257(kind);
      kacheln.push(housingKpiV260(neu?housingStatusLabelV260(kind,neu.status):'—',config.title,
        neu?('seit '+(housingEntryDateV257(neu.entryDate)||'ohne Datum')):'noch nicht erfasst',
        neu?(HOUSING_TONE_V260[kind]||{})[text(neu.status)]:''));
    });
    const stuetzen=Array.isArray(ac&&ac.supportEntries)?ac.supportEntries:[];
    const aktiv=stuetzen.filter(x=>text(x&&x.status)==='active'&&housingLaufendV260(x)).length;
    const geplant=stuetzen.filter(x=>text(x&&x.status)==='planned').length;
    const weitere=Math.max(0,stuetzen.length-aktiv-geplant);
    kacheln.push(housingKpiV260(String(aktiv),'Unterstützungen aktiv',
      [geplant?geplant+' geplant':'',weitere?weitere+' beendet oder ungeklärt':''].filter(Boolean).join(' · ')||'keine weiteren'));
    return `<div class="housing-kpis-v260" id="housingKpisV260">${kacheln.join('')}</div>`;
  }
  function housingPanelV260(titel,kopfExtra,inhalt){
    return `<section class="housing-panel-v260"><div class="housing-panel-head-v260"><span>${html(titel)}</span>${kopfExtra||''}</div><div class="housing-panel-body-v260">${inhalt}</div></section>`;
  }
  function housingSideHtmlV260(cd){
    const ac=cd.accommodation,residenz=ac.currentResidence||{},teile=registeredPartsV255(cd);
    const melde=addressV255(teile,false),gleich=residenz.sameAsRegistered===true;
    /* Der Aufenthalt zeigt IMMER die vollstaendige Anschrift - bei "identisch" zusaetzlich
       zum Kennzeichen und aus der Meldeadresse gebildet, weil die Aufenthaltsfelder dann
       nur deren Spiegel sind (Nutzerwunsch 22.08.2026). */
    const aufenthalt=gleich?addressV255({...teile,institution:residenz.institution},true):addressV255(residenz,true);
    const anschrift=`<div class="housing-addr-v260"><b class="housing-addr-title-v260">Meldeadresse</b>${html(melde||'noch nicht erfasst')}</div>`
      +`<div class="housing-addr-v260"><b class="housing-addr-title-v260">Momentaner Aufenthalt</b>`
      +(gleich?`<span class="housing-addr-flag-v260">identisch mit Meldeadresse</span><div style="margin-top:5px">${html(aufenthalt||'noch nicht erfasst')}</div>`:html(aufenthalt||'noch nicht erfasst'))
      +(text(residenz.type)?`<div style="margin-top:6px">Art: <b style="color:#204a6b">${html(residenz.type)}</b></div>`:'')+`</div>`;
    const posten=[['monthlyCost','Miete / Unterbringung','#2f6e9f'],['serviceCosts','Nebenkosten','#67a3cc'],['electricityCosts','Stromkosten','#a8cbe4'],['gasCosts','Gaskosten','#cfe3f1']];
    const gesamt=housingTotalV255(ac),summe=housingNumberV255(gesamt);
    const zeilen=posten.map(([key,label])=>`<div class="housing-cost-row-v260"><span>${html(label)}</span><b>${html(housingEuroV260(ac&&ac[key])||'—')}</b></div>`).join('');
    const balken=summe>0?`<div class="housing-bar-v260">${posten.map(([key,,farbe])=>{const wert=housingNumberV255(ac&&ac[key]);return wert>0?`<i style="width:${(wert/summe*100).toFixed(1)}%;background:${farbe}"></i>`:''}).join('')}</div>`
      +`<div class="housing-bar-key-v260">${posten.map(([key,label,farbe])=>housingNumberV255(ac&&ac[key])>0?`<span><i class="housing-bar-dot-v260" style="background:${farbe}"></i>${html(label.split(' / ')[0])}</span>`:'').join('')}</div>`:'';
    const hinweis=[text(ac.type)?('Unterkunftsart: '+text(ac.type)):'',text(ac.heating)?('Heizung: '+text(ac.heating)):'',text(ac.hotWaterPreparation)?('Warmwasser: '+text(ac.hotWaterPreparation)):''].filter(Boolean).join(' · ');
    const kosten=zeilen+`<div class="housing-cost-total-v260"><span>Gesamt monatlich</span><b>${html(gesamt===''?'—':housingEuroV260(gesamt))}</b></div>`+balken
      +(hinweis?`<div class="v255-note" style="margin-top:9px">${html(hinweis)}</div>`:'');
    return housingPanelV260('Aktuelle Anschrift','<button type="button" class="btn light" onclick="window.__housingTabV260(\'adressen\')">Bearbeiten</button>',anschrift)
      +housingPanelV260('Laufende Wohnkosten','<button type="button" class="btn light" onclick="window.__housingTabV260(\'kosten\')">Bearbeiten</button>',kosten);
  }
  let housingSwitcherAngemeldetV260=false;
  function housingRegisterSwitcherV260(){
    try{
      if(housingSwitcherAngemeldetV260||typeof window.__moduleCaseSwitchRegister!=='function')return;
      window.__moduleCaseSwitchRegister('housing',function(){try{const oeffnen=window.openHousingModal;if(typeof oeffnen==='function')oeffnen()}catch(_e){}});
      housingSwitcherAngemeldetV260=true;
    }catch(_e){}
  }
  function housingCaseSwitcherHtmlV260(){
    try{
      housingRegisterSwitcherV260();
      if(!window.__wieOnline())return ''; /* Demo: Cache+open() aus der RAM-Registry (s. demoBoot) */
      const cache=window.__onlineCaseCache;if(!cache||cache.size<2)return '';
      const aktiv=text(window.__activeServerCaseId||'');
      const faelle=[...cache.entries()].map(([id,eintrag])=>({id,label:text(eintrag&&eintrag.label)||'(ohne Bezeichnung)'}))
        .sort((a,b)=>a.label.localeCompare(b.label,'de',{sensitivity:'base'}));
      return `<span class="housing-tool-label-v260">Fall</span><select class="housing-case-select-v260" aria-label="Fall wechseln" title="Fall wechseln – lädt die Wohndaten dieses Falls zum Bearbeiten; beim Schließen wird zum Ursprungsfall zurückgeschaltet" onchange="window.__moduleCaseSwitchGo('housing',this.value)">${faelle.map(fall=>`<option value="${attr(fall.id)}" ${fall.id===aktiv?'selected':''}>${html(fall.label)}</option>`).join('')}</select>`;
    }catch(_e){return ''}
  }
  function housingToolsHtmlV260(ac){
    const gesamt=housingEventsV260(ac).length;
    return `<div class="housing-tools-v260">${housingCaseSwitcherHtmlV260()}`
      +`<input class="housing-search-v260" type="search" aria-label="Verlauf durchsuchen" placeholder="Verlaufseintrag, Unterstützungsform oder Erläuterung suchen …" value="${attr(HOUSING_VIEW_V260.suche)}" oninput="window.__housingSucheV260(this)">`
      +`<span class="housing-count-v260" id="housingCountV260">${gesamt} ${gesamt===1?'Eintrag':'Einträge'}</span></div>`;
  }
  function housingTabsHtmlV260(ac){
    const gesamt=housingEventsV260(ac).length;
    return `<div class="housing-tabs-v260" role="tablist">`+[['verlauf','Verlauf',gesamt],['adressen','Adressen',null],['kosten','Wohnkosten',null]]
      .map(([key,label,zahl])=>`<button type="button" role="tab" class="housing-tab-v260" data-housing-tab="${attr(key)}" aria-selected="${HOUSING_VIEW_V260.tab===key?'true':'false'}" onclick="window.__housingTabV260('${attr(key)}')">${html(label)}${zahl==null?'':`<span class="housing-tab-n-v260">${zahl}</span>`}</button>`).join('')+`</div>`;
  }
  function housingSubbarVerlaufHtmlV260(ac){
    const events=housingEventsV260(ac);
    const zahl=key=>key==='alle'?events.length:events.filter(ev=>ev.kind===key).length;
    const chip=(key,label)=>`<button type="button" class="housing-chip-v260" aria-pressed="${HOUSING_VIEW_V260.art===key?'true':'false'}" onclick="window.__housingFilterV260('${attr(key)}')">${html(label)}<span class="housing-chip-n-v260">${zahl(key)}</span></button>`;
    return `<div class="housing-subbar-v260" data-housing-subbar="verlauf"${HOUSING_VIEW_V260.tab==='verlauf'?'':' hidden'}>`
      +chip('alle','Alle')+HOUSING_KIND_ORDER_V260.map(kind=>chip(kind,HOUSING_KIND_SHORT_V260[kind])).join('')
      +`<span class="housing-subbar-spacer-v260"></span>`
      +`<button type="button" class="housing-chip-v260" aria-pressed="${HOUSING_VIEW_V260.nurLaufend?'true':'false'}" onclick="window.__housingNurLaufendV260()">Nur laufende</button>`
      +`<button type="button" class="housing-chip-v260" onclick="window.__housingSortV260()">${HOUSING_VIEW_V260.neuesteZuerst?'Neueste zuerst':'Älteste zuerst'}</button></div>`;
  }
  function housingTabV260(tab){
    HOUSING_VIEW_V260.tab=text(tab)||'verlauf';
    const shell=document.querySelector('.housing-shell-v255');if(!shell)return;
    shell.querySelectorAll('[data-housing-tab]').forEach(el=>el.setAttribute('aria-selected',el.dataset.housingTab===HOUSING_VIEW_V260.tab?'true':'false'));
    shell.querySelectorAll('[data-housing-subbar]').forEach(el=>{el.hidden=el.dataset.housingSubbar!==HOUSING_VIEW_V260.tab});
    shell.querySelectorAll('[data-housing-pane]').forEach(el=>{el.hidden=el.dataset.housingPane!==HOUSING_VIEW_V260.tab});
  }
  function housingRefreshWorkV260(){if(hoMobile&&window.__mobileCompletion?.active()){hoMobile.render();return}
    const shell=document.querySelector('.housing-shell-v255');if(!shell)return;
    const cd=ensureModelsV255(),ac=cd.accommodation,events=housingEventsV260(ac),sichtbar=events.filter(housingSichtbarV260).length;
    const zeitleiste=shell.querySelector('#housingTimelineV260');if(zeitleiste)zeitleiste.innerHTML=housingTimelineHtmlV260(ac);
    const leiste=shell.querySelector('[data-housing-subbar="verlauf"]');
    if(leiste){const hilfs=document.createElement('div');hilfs.innerHTML=housingSubbarVerlaufHtmlV260(ac);const neu=hilfs.firstElementChild;if(neu)leiste.replaceWith(neu)}
    const kpi=shell.querySelector('#housingKpisV260');if(kpi)kpi.outerHTML=housingKpisHtmlV260(ac);
    const seite=shell.querySelector('#housingSideV260');if(seite)seite.innerHTML=housingSideHtmlV260(cd);
    const zaehler=shell.querySelector('#housingCountV260');
    if(zaehler)zaehler.textContent=sichtbar===events.length?`${events.length} ${events.length===1?'Eintrag':'Einträge'}`:`${sichtbar} von ${events.length}`;
    const reiter=shell.querySelector('[data-housing-tab="verlauf"] .housing-tab-n-v260');if(reiter)reiter.textContent=String(events.length);
    try{if(typeof window.__fpNavIndikatorenV255==='function')window.__fpNavIndikatorenV255()}catch(_e){}
  }
  window.__housingTabV260=housingTabV260;
  window.__housingFilterV260=function(art){HOUSING_VIEW_V260.art=text(art)||'alle';housingRefreshWorkV260()};
  window.__housingNurLaufendV260=function(){HOUSING_VIEW_V260.nurLaufend=!HOUSING_VIEW_V260.nurLaufend;housingRefreshWorkV260()};
  window.__housingSortV260=function(){HOUSING_VIEW_V260.neuesteZuerst=!HOUSING_VIEW_V260.neuesteZuerst;housingRefreshWorkV260()};
  window.__housingSucheV260=function(feld){HOUSING_VIEW_V260.suche=text(feld&&feld.value);housingRefreshWorkV260()};
  window.__housingAddEntryFromSelectV260=function(feld){const kind=text(feld&&feld.value);if(feld)feld.value='';if(kind)window.__housingOpenEntryV257(kind)};
  /* Sprung in die benachbarten Menues. „Fähigkeiten & Alltag" ist ein Overlay ueber dem
     Modal und laesst das Wohnen-Menue offen; die uebrigen belegen dieselbe Modalflaeche
     und werden deshalb nach closeModal geoeffnet. */
  window.__housingSprungV260=function(ziel){
    const oeffnen=()=>{
      try{
        if(ziel==='ability'&&typeof window.openFunctionalProfileHubV255==='function')return window.openFunctionalProfileHubV255();
        if(ziel==='planning'&&typeof window.openGoalDecisionPlanning==='function')return window.openGoalDecisionPlanning();
        if(ziel==='livelihood'&&typeof window.openLebensunterhaltModal==='function')return window.openLebensunterhaltModal();
        if(ziel==='assets'&&typeof window.openVermoegenModal==='function')return window.openVermoegenModal();
        notifyV255('Das Menü ist derzeit nicht verfügbar.');
      }catch(_e){notifyV255('Das Menü konnte nicht geöffnet werden.')}
    };
    if(ziel==='ability'){oeffnen();return}
    try{if(typeof closeModal==='function')closeModal()}catch(_e){}
    setTimeout(oeffnen,60);
  };
  function housingBodyV255(){
    const cd=ensureModelsV255(),p=registeredPartsV255(cd),ac=cd.accommodation,r=ac.currentResidence||{};
    return `<div class="housing-shell-v255">
      <header class="housing-header-v255"><div class="housing-brand-v255"><span class="housing-brand-icon-v255">${housingHomeIconV255()}</span><div><h2>Wohnen</h2><p class="housing-sub-v260">Anschriften, laufende Wohnkosten und der Verlauf von Wohnsicherheit, Barrierefreiheit, Problemen und Unterstützung.</p></div></div><div class="housing-head-actions-v260"><select class="housing-add-select-v260" aria-label="Neuen Verlaufseintrag anlegen" onchange="window.__housingAddEntryFromSelectV260(this)"><option value="">+ Verlaufseintrag …</option>${HOUSING_KIND_ORDER_V260.map(kind=>`<option value="${attr(kind)}">${html(housingEntryConfigV257(kind).title)}</option>`).join('')}</select></div></header>
      ${housingToolsHtmlV260(ac)}
      ${housingKpisHtmlV260(ac)}
      <main class="housing-main-v255"><div class="housing-view-v255"><div class="housing-layout-v260">
        <aside class="housing-side-v260" id="housingSideV260">${housingSideHtmlV260(cd)}</aside>
        <section class="housing-work-v260">
        ${housingTabsHtmlV260(ac)}
        ${housingSubbarVerlaufHtmlV260(ac)}
        <div class="housing-subbar-v260" data-housing-subbar="adressen"${HOUSING_VIEW_V260.tab==='adressen'?'':' hidden'}><button type="button" class="housing-chip-v260" onclick="window.__housingPickRegisteredV255()">Meldeadresse aus dem Adressbuch</button><button type="button" class="housing-chip-v260" onclick="window.__housingPickCurrentV255()">Aufenthalt aus dem Adressbuch</button><button type="button" class="housing-chip-v260" onclick="window.__housingCopyRegisteredV255()">Meldeadresse übernehmen</button><span class="housing-subbar-spacer-v260"></span><span class="housing-subbar-note-v260">Änderungen werden erst mit „Adresse und Wohnkosten speichern“ übernommen.</span></div>
        <div class="housing-subbar-v260" data-housing-subbar="kosten"${HOUSING_VIEW_V260.tab==='kosten'?'':' hidden'}><button type="button" class="housing-chip-v260" onclick="window.__housingSprungV260('livelihood')">Lebensunterhalt öffnen</button><span class="housing-subbar-spacer-v260"></span><span class="housing-subbar-note-v260">Fließt in Jahresbericht, Wohngeld- und SGB-Anträge.</span></div>
        <div class="housing-pane-v260" data-housing-pane="verlauf" id="housingTimelineV260"${HOUSING_VIEW_V260.tab==='verlauf'?'':' hidden'}>${housingTimelineHtmlV260(ac)}</div>
        <div class="housing-pane-v260" data-housing-pane="adressen"${HOUSING_VIEW_V260.tab==='adressen'?'':' hidden'}><div class="v255-grid">
        <div class="housing-address-grid-v255">
        <section class="v255-card housing-address-card-v255 housing-registered-address-card-v255">${housingCardHeadV255('Meldeadresse','window.__housingPickRegisteredV255()')}<div class="v255-grid">${fieldV255('hvRegStreet','Straße',p.street,{wide:true})}${fieldV255('hvRegHouse','Hausnummer',p.houseNumber,{combo:'sd_hausnummer'})}${fieldV255('hvRegLetter','Zusatz',p.houseLetter,{combo:'sd_hausbuchstabe'})}${fieldV255('hvRegPostal','PLZ',p.postalCode,{combo:'sd_plz'})}${fieldV255('hvRegCity','Ort',p.city,{combo:'sd_ort'})}${fieldV255('hvRegPostbox','Postfach',p.postbox)}${fieldV255('hvRegCountry','Land',p.country,{combo:'sd_land'})}${fieldV255('hvRegForeignCity','Ort / Anschrift im Ausland',p.foreignCity,{wide:true})}</div></section>
        <section class="v255-card housing-address-card-v255 housing-current-address-card-v255">${housingCardHeadV255('Adresse des momentanen Aufenthalts','window.__housingPickCurrentV255()',true)}<div class="v255-checks housing-same-v255" style="margin-bottom:10px"><label><input id="hvSame" type="checkbox" ${r.sameAsRegistered===true?'checked':''} onchange="window.__housingToggleSameV255()"> Identisch mit Meldeadresse</label></div><div class="v255-grid" id="hvCurrentFields">
          ${selectV255('hvCurrentType','Art des Aufenthalts',r.type,[['eigene Häuslichkeit','eigene Häuslichkeit'],['Krankenhaus','Krankenhaus'],['Reha- oder Therapieeinrichtung','Reha- oder Therapieeinrichtung'],['sonstige Unterkunft','sonstige Unterkunft'],['Heim/Einrichtung','Heim/Einrichtung'],['geschlossene Abteilung','geschlossene Abteilung']],{wide:true})}
          ${fieldV255('hvInstitution','Einrichtung',r.institution,{wide:true,combo:'sd_wohneinrichtung'})}${fieldV255('hvStreet','Straße',r.street,{wide:true})}${fieldV255('hvHouse','Hausnummer',r.houseNumber,{combo:'sd_hausnummer'})}${fieldV255('hvLetter','Zusatz',r.houseLetter,{combo:'sd_hausbuchstabe'})}${fieldV255('hvPostal','PLZ',r.postalCode,{combo:'sd_plz'})}${fieldV255('hvCity','Ort',r.city,{combo:'sd_ort'})}${fieldV255('hvPostbox','Postfach',r.postbox)}${fieldV255('hvCountry','Land',r.country,{combo:'sd_land'})}${fieldV255('hvForeignCity','Ort / Anschrift im Ausland',r.foreignCity,{wide:true})}
        </div></section>
        </div><!--housing-address-grid-ende-v260-->
        </div></div>
        <div class="housing-pane-v260" data-housing-pane="kosten"${HOUSING_VIEW_V260.tab==='kosten'?'':' hidden'}><div class="v255-grid">
        <section class="v255-card v255-wide"><h3>Wohnung und laufende Wohnkosten</h3><div class="v255-grid v255-grid-3">
          ${fieldV255('hvAccommodationType','Unterkunftsart',ac.type,{combo:'sd_unterkunftsart'})}${fieldV255('hvMonthlyCost','Miete / Unterbringung',ac.monthlyCost,{inputmode:'decimal'})}${fieldV255('hvServiceCosts','Nebenkosten',ac.serviceCosts,{inputmode:'decimal'})}
          ${fieldV255('hvElectricityCosts','Stromkosten',ac.electricityCosts,{inputmode:'decimal'})}${fieldV255('hvGasCosts','Gaskosten',ac.gasCosts,{inputmode:'decimal'})}${fieldV255('hvHeating','Heizung',ac.heating,{combo:'sd_heizung'})}${fieldV255('hvHotWater','Warmwasseraufbereitung',ac.hotWaterPreparation,{combo:'sd_warmwasser'})}
        </div></section>
        </div></div>
        </section>
      </div></div></main><footer class="housing-footer-v255"><button class="btn secondary" onclick="closeModal()">Schließen</button><button class="btn" onclick="window.saveHousingV255()">Adresse und Wohnkosten speichern</button></footer></div>`;
  }
  function refreshHousingInstitutionCatalogV258(){
    try{window.__stammdatenSyncFinCombo?.()}catch(_e){}
    try{const registry=window.__suggestionRegistry;if(registry&&typeof registry.apply==='function')registry.apply()}catch(_e){}
  }
  window.__refreshHousingInstitutionCatalogV258=refreshHousingInstitutionCatalogV258;
  function loadHousingInstitutionSourcesV258(){
    const loader=window.__baLoadServerBuero;if(typeof loader!=='function')return;
    try{Promise.resolve(loader()).then(refreshHousingInstitutionCatalogV258).catch(()=>refreshHousingInstitutionCatalogV258())}catch(_e){refreshHousingInstitutionCatalogV258()}
  }
  window.openHousingModal=function(){if(hoMobileRender())return;
    ensureModelsV255();housingRegisterSwitcherV260();HOUSING_VIEW_V260.tab='verlauf';HOUSING_VIEW_V260.art='alle';HOUSING_VIEW_V260.nurLaufend=false;HOUSING_VIEW_V260.neuesteZuerst=true;HOUSING_VIEW_V260.suche='';const title=document.getElementById('modalTitle'),body=document.getElementById('modalBody'),modal=document.getElementById('modal');if(!title||!body||!modal)return;
    refreshHousingInstitutionCatalogV258();try{window.baComboReg?.()}catch(_e){}delete body.dataset.accountingUnified;title.textContent='';body.innerHTML=housingBodyV255();modal.classList.remove('hidden');window.__housingToggleSameV255();loadHousingInstitutionSourcesV258();
  };
  window.__housingCopyRegisteredV255=function(){
    const map=[['hvStreet','hvRegStreet'],['hvHouse','hvRegHouse'],['hvLetter','hvRegLetter'],['hvPostal','hvRegPostal'],['hvCity','hvRegCity'],['hvPostbox','hvRegPostbox'],['hvCountry','hvRegCountry'],['hvForeignCity','hvRegForeignCity']];map.forEach(([to,from])=>{const a=document.getElementById(to),b=document.getElementById(from);if(a&&b)a.value=b.value});
  };
  window.__housingToggleSameV255=function(){const same=Boolean(document.getElementById('hvSame')?.checked);if(same)window.__housingCopyRegisteredV255();document.querySelectorAll('#hvCurrentFields input:not(#hvInstitution),#hvCurrentFields select').forEach(el=>{if(el.id!=='hvCurrentType')el.disabled=same})};
  function housingContactValueV255(contact,...keys){for(const key of keys){const value=text(contact?.[key]);if(value)return value}return ''}
  function housingPickerAddressV255(contact){const status=text(contact?.status),address=addressV255({institution:housingContactValueV255(contact,'institution'),street:housingContactValueV255(contact,'street','streetOnly'),houseNumber:housingContactValueV255(contact,'house','houseNumber'),houseLetter:housingContactValueV255(contact,'houseLetter'),postalCode:housingContactValueV255(contact,'postal','postalCode'),city:housingContactValueV255(contact,'city'),postbox:housingContactValueV255(contact,'postbox'),foreignCity:housingContactValueV255(contact,'foreignCity','foreignAddress'),country:housingContactValueV255(contact,'country')},true);return [status&&`Status: ${status}`,address].filter(Boolean).join(' · ')}
  function fillHousingAddressV255(contact,current=false){
    if(!contact)return;if(current){const same=document.getElementById('hvSame');if(same)same.checked=false;window.__housingToggleSameV255()}
    const prefix=current?'hv':'hvReg',set=(suffix,value,{preserveEmpty=false}={})=>{const el=document.getElementById(prefix+suffix);if(el&&(!preserveEmpty||text(value)))el.value=text(value)};
    const postal=housingContactValueV255(contact,'postal','postalCode'),foreign=housingContactValueV255(contact,'foreignCity','foreignAddress'),pickedCountry=housingContactValueV255(contact,'country')||(!foreign&&/^\d{5}$/.test(postal)?'Deutschland':'');
    set('Street',housingContactValueV255(contact,'street','streetOnly'));set('House',housingContactValueV255(contact,'house','houseNumber'));set('Letter',housingContactValueV255(contact,'houseLetter'));set('Postal',postal);set('City',housingContactValueV255(contact,'city'));set('Postbox',housingContactValueV255(contact,'postbox'));set('Country',pickedCountry);set('ForeignCity',foreign);if(current)set('Institution',housingContactValueV255(contact,'institution'));
    notifyV255('Anschrift aus dem Adressbuch übernommen – bitte prüfen und speichern.');
  }
  function pickHousingAddressV255(current){
    if(typeof window.__abContactPicker!=='function'){notifyV255('Das Adressbuch ist noch nicht verfügbar.');return}
    window.__abContactPicker(contact=>fillHousingAddressV255(contact,current),{titel:current?'Momentanen Aufenthalt aus dem Adressbuch übernehmen':'Meldeadresse aus dem Adressbuch übernehmen',zusatz:housingPickerAddressV255,vorne:contact=>current&&!/beendet|inaktiv|ehemalig/i.test(text(contact?.status))&&(/unterkunft|einrichtung|heim|wohnen|vermiet/i.test([contact?._category,contact?.role,contact?.institution].filter(Boolean).join(' ')))});
  }
  window.__housingPickRegisteredV255=()=>pickHousingAddressV255(false);window.__housingPickCurrentV255=()=>pickHousingAddressV255(true);
  window.saveHousingV255=function(){
    const cd=ensureModelsV255(),p=cd.person,ac=cd.accommodation,priorAccommodation=cloneV255(ac),r=ac.currentResidence,val=id=>text(document.getElementById(id)?.value);
    p.streetOnly=p.street=val('hvRegStreet');p.houseNumber=p.house=val('hvRegHouse');p.houseLetter=val('hvRegLetter');p.postalCode=p.postal=val('hvRegPostal');p.city=val('hvRegCity');p.postbox=val('hvRegPostbox');p.country=val('hvRegCountry');p.foreignCity=val('hvRegForeignCity');p.address=addressV255(registeredPartsV255(cd),false);
    r.sameAsRegistered=Boolean(document.getElementById('hvSame')?.checked);r.type=val('hvCurrentType');r.institution=val('hvInstitution');r.street=val('hvStreet');r.houseNumber=val('hvHouse');r.houseLetter=val('hvLetter');r.postalCode=val('hvPostal');r.city=val('hvCity');r.postbox=val('hvPostbox');r.country=val('hvCountry');r.foreignCity=val('hvForeignCity');
    ac.type=val('hvAccommodationType');ac.monthlyCost=val('hvMonthlyCost');ac.serviceCosts=val('hvServiceCosts');ac.electricityCosts=val('hvElectricityCosts');ac.gasCosts=val('hvGasCosts');ac.heating=val('hvHeating');ac.hotWaterPreparation=val('hvHotWater');
    ['monthlyCost','serviceCosts','electricityCosts','gasCosts','heating','hotWaterPreparation'].forEach(key=>syncAccommodationCompatibilityV255(cd,priorAccommodation,key));
    Object.keys(HOUSING_ENTRY_CONFIG_V257).forEach(kind=>syncHousingEntryLegacyV257(ac,kind));
    try{if(typeof deriveCaseData==='function')deriveCaseData();if(typeof seedAllReports==='function')seedAllReports()}catch(_e){}syncHousingReportsV259(null,{save:false});try{saveState()}catch(_e){}refreshHousingInstitutionCatalogV258();notifyV255('Wohnangaben und laufende Wohnkosten gespeichert.');if(hoMobile?.state.guard?.busy)return;closeModal();try{if(typeof renderCaseReview==='function'&&document.getElementById('caseReview'))renderCaseReview()}catch(_e){}
  };

  function housingMenuHTMLV255(){return `<button type="button" class="service-accounts-btn no-print nav-ok" data-housing-menu data-housing-menu-ready onclick="window.openHousingModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></svg></span><span>Wohnen</span></span><span class="ai-status-indicator" data-housing-count style="margin-left:auto">•</span></button>`}
  function installHousingMenuV255(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-housing-menu]'))return;const body=box.querySelector('[data-group-body="fallakte"]'),health=body?.querySelector('[data-health-menu]'),overview=body?.querySelector('[data-case-overview-menu]');const anchor=health||overview;if(anchor)anchor.insertAdjacentHTML('afterend',housingMenuHTMLV255())})}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installHousingMenuV255,{once:true});else installHousingMenuV255();
  try{new MutationObserver(()=>requestAnimationFrame(installHousingMenuV255)).observe(document.documentElement,{childList:true,subtree:true})}catch(_e){}
  setTimeout(installHousingMenuV255,400);setTimeout(installHousingMenuV255,1600);
  const HOUSING_MASTER_PATHS_V255=new Set(['accommodation.monthlyCost','accommodation.basicRent','accommodation.serviceCosts','accommodation.electricityCosts','accommodation.gasCosts','accommodation.heatingCosts','accommodation.heating','accommodation.heatingType','accommodation.hotWaterPreparation','accommodation.hotWater']);
  document.addEventListener('input',event=>{const path=text(event?.target?.dataset?.casepath);if(!HOUSING_MASTER_PATHS_V255.has(path))return;try{const cd=data(),prior=cloneV255(cd.accommodation||{});if(typeof setPath==='function')setPath(cd,path,event.target.value);syncAccommodationCompatibilityV255(cd,prior,path)}catch(_e){}},true);
  document.addEventListener('betreuung:remote-change',event=>{const paths=event?.detail?.paths||[];if(!paths.some(path=>/^(person|accommodation)\b/.test(String(path))))return;const applyRemoteHousing=()=>{if(hoMobile&&window.__mobileCompletion?.active()&&document.querySelector('.ho-mobile')){hoMobile.render();return}syncHousingReportsV259(null,{save:false});const body=document.getElementById('modalBody');if(!body?.querySelector('.housing-shell-v255'))return;body.innerHTML=housingBodyV255();window.__housingToggleSameV255();if(typeof currentReport!=='undefined'&&HOUSING_REPORT_IDS_V259.has(currentReport)&&typeof renderReport==='function')renderReport()};if(typeof window.__uiSyncWhenIdle==='function')window.__uiSyncWhenIdle('remoteModal:housing',()=>document.getElementById('modalBody'),applyRemoteHousing);else applyRemoteHousing()});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.getElementById('housingEntryOverlayV257')){event.preventDefault();event.stopPropagation();window.__housingCloseEntryV257()}},true);
  window.__housingV255={text,html,attr,norm:normV,app,data,currentCaseId:currentCaseIdV255,today:todayV255,uid:uidV255,clone:cloneV255,empty:emptyV255,ensureModels:ensureModelsV255,setManaged:setManagedV255,registeredParts:registeredPartsV255,address:addressV255,currentResidence:currentResidenceV255,housingNotes:housingNotesV255,notesForPeriod:housingNotesForPeriodV257,residenceType:residenceTypeV255,sync:syncHousingV255,syncReports:syncHousingReportsV259,syncReport:syncHousingReportV259,housingSummaryForPeriod:housingSummaryForPeriodV259,housingChangesForPeriod:housingChangesForPeriodV259,strictReportPeriod:strictHousingReportPeriodV259,syncAccommodationCompatibility:syncAccommodationCompatibilityV255,entries:housingEntriesV257,entriesForPeriod:housingEntriesForPeriodV257,addEntry:addHousingEntryV257,updateEntry:updateHousingEntryV257,removeEntry:removeHousingEntryV257,entryConfig:HOUSING_ENTRY_CONFIG_V257,reportPeriod:housingReportPeriodV257,isoDate:isoHousingDateV257,notify:notifyV255,installSourceLabels:installSourceLabelsV255,domainLabels:DOMAIN_LABELS,events:housingEventsV260,timelineHtml:housingTimelineHtmlV260,kpiHtml:housingKpisHtmlV260,sideHtml:housingSideHtmlV260,view:HOUSING_VIEW_V260};

let hoMobile=null;
function hoEntryForm(kind,id){const C=window.__mobileCompletion,config=housingEntryConfigV257(kind),entry=id?housingEntriesV257(kind).find(r=>r.id===id):null;if(!config)return;return {title:config.title+(id?' bearbeiten':' erfassen'),fields:[{key:'entryDate',label:'Eintragsdatum',type:'date',required:true},{key:'endDate',label:'Enddatum',type:'date'},{key:'status',label:'Status',options:config.statusOptions,required:true},{key:'details',label:config.detailsLabel,type:'textarea'}],values:entry||{entryDate:todayV255(),status:config.support?'active':''},body:(body)=>{if(config.support){const wrap=C.node('section','mc-form-section');wrap.append(C.node('h3','','Unterstützungsformen'));for(const [key,label] of Object.entries(SUPPORT_LABELS)){const input=C.input(wrap,{key,label,type:'checkbox'},entry?.forms?.includes(key));input.dataset.supportKey=key;input.onchange=()=>{if(input.checked)wrap.querySelectorAll('input').forEach(el=>{if(el!==input&&(key==='none'||el.dataset.supportKey==='none'))el.checked=false})};}body.append(wrap)}},commit:v=>{if(v.endDate&&v.endDate<v.entryDate)throw Error('Das Enddatum darf nicht vor dem Eintragsdatum liegen.');if(config.support&&v.status==='ended'&&!v.endDate)throw Error('Bei beendeter Unterstützung ist ein Enddatum erforderlich.');if(config.support)v.forms=[...document.querySelectorAll('.ho-mobile [data-support-key]:checked')].map(e=>e.dataset.supportKey);if(id)updateHousingEntryV257(kind,id,v);else addHousingEntryV257(kind,v);persistHousingEntryV257(kind,'Wohneintrag gespeichert.')}}}
function hoMobileRender(){const C=window.__mobileCompletion;if(!C?.active())return false;
 if(!hoMobile)hoMobile=C.collection({id:'housing',title:'Wohnen',marker:'ho-mobile housing-shell-v255',tabs:[{label:'Alle',key:'kind',value:''},{label:'Verlauf',key:'kind',value:'history'},{label:'Adressen',key:'kind',value:'addresses'},{label:'Wohnkosten',key:'kind',value:'costs'}],subtitle:()=>{const p=data().person||{};return[p.firstName,p.lastName].filter(Boolean).join(' ')},records:()=>{const cd=ensureModelsV255(),ac=cd.accommodation;return [{id:'addresses',kind:'addresses',title:'Adressen',meta:'Meldeadresse und momentaner Aufenthalt',raw:{person:cloneV255(cd.person),residence:cloneV255(ac.currentResidence)},entries:[['Meldeadresse',addressV255(registeredPartsV255(cd),false)],['Momentaner Aufenthalt',addressV255(ac.currentResidence,true)]]},{id:'costs',kind:'costs',title:'Wohnkosten',meta:housingEuroV260(housingTotalV255(ac))+' monatlich',raw:cloneV255(ac),entries:[['Unterkunftsart',ac.type],['Miete / Unterbringung',ac.monthlyCost],['Nebenkosten',ac.serviceCosts],['Stromkosten',ac.electricityCosts],['Gaskosten',ac.gasCosts],['Heizung',ac.heating],['Warmwasser',ac.hotWaterPreparation]]},...housingEventsV260(ac).sort((a,b)=>String(b.datum).localeCompare(String(a.datum))).map(ev=>({id:ev.kind+':'+ev.entry.id,kind:ev.kind,raw:ev.entry,title:ev.titel,meta:[housingEntryConfigV257(ev.kind).title,housingStatusLabelV260(ev.kind,ev.entry.status),housingEntryDateV257(ev.entry.entryDate)].join(' · '),preview:ev.entry.details,entries:[['Art',housingEntryConfigV257(ev.kind).title],['Status',housingStatusLabelV260(ev.kind,ev.entry.status)],['Beginn',housingEntryDateV257(ev.entry.entryDate)],['Ende',housingEntryDateV257(ev.entry.endDate)],['Erläuterung',ev.entry.details],['Unterstützungsformen',(ev.entry.forms||[]).map(k=>SUPPORT_LABELS[k]||k).join(', ')]]}))]},filters:[{key:'kind',label:'Bereich',options:[['history','Verlauf'],['addresses','Adressen'],['costs','Wohnkosten'],...HOUSING_KIND_ORDER_V260.map(k=>[k,HOUSING_KIND_SHORT_V260[k]])],match:(r,v)=>v==='history'?!['addresses','costs'].includes(r.kind):r.kind===v},{key:'running',label:'Verlauf',options:[['yes','Laufende'],['no','Beendete']],match:(r,v)=>!['addresses','costs'].includes(r.kind)&&housingLaufendV260(r.raw)===(v==='yes')},{key:'year',label:'Jahr',options:()=>[...new Set(housingEventsV260(ensureModelsV255().accommodation).map(ev=>String(ev.datum).slice(0,4)).filter(Boolean))],match:(r,v)=>String(r.raw.entryDate||'').startsWith(v)}],
 createLabel:'Verlaufseintrag erfassen',create:api=>C.tools('Verlaufseintrag',HOUSING_KIND_ORDER_V260.map(kind=>({label:HOUSING_KIND_SHORT_V260[kind],onClick:()=>api.edit(null,hoEntryForm(kind))}))),
 edit:r=>['addresses','costs'].includes(r.kind)?{title:'Adressen und Wohnkosten',fields:[],body:body=>{const src=document.createElement('div');src.innerHTML=housingBodyV255();for(const key of ['adressen','kosten']){const pane=src.querySelector('[data-housing-pane="'+key+'"]');pane.hidden=false;body.append(pane)}const actions=C.node('div','mc-tools');for(const [label,fn] of [['Meldeadresse aus Adressbuch',window.__housingPickRegisteredV255],['Aufenthalt aus Adressbuch',window.__housingPickCurrentV255],['Meldeadresse übernehmen',window.__housingCopyRegisteredV255]])actions.append(C.button({label,onClick:fn}));body.prepend(actions);setTimeout(()=>window.__housingToggleSameV255(),0)},commit:()=>window.saveHousingV255()}:hoEntryForm(r.kind,r.raw.id),
 actions:(r,api)=>['addresses','costs'].includes(r.kind)?[]:[{label:'Löschen',onClick:()=>{window.__housingDeleteEntryV257(r.kind,r.raw.id);if(!housingEntriesV257(r.kind).some(x=>x.id===r.raw.id))api.list()}}],tools:()=>{const tmp=document.createElement('div');tmp.innerHTML=housingCaseSwitcherHtmlV260();return[tmp,{label:'Lebensunterhalt öffnen',onClick:()=>window.__housingSprungV260('livelihood')},{label:'Vermögen öffnen',onClick:()=>window.__housingSprungV260('assets')},{label:'Fähigkeiten & Alltag',onClick:()=>window.__housingSprungV260('ability')},{label:'Wünsche und Bedarfe',onClick:()=>window.__housingSprungV260('planning')}]}});return hoMobile.render();}
})();
