
(function(){
  'use strict';
  if(window.__goalDecisionPlanningModuleV1)return;
  window.__goalDecisionPlanningModuleV1=true;

  const ALL_CASES='__all_cases__';
  const TYPE_INFO={
    wish:{label:'Wunsch',plural:'Wünsche',icon:'heart',color:'green'},
    goal:{label:'Ziel',plural:'Ziele',icon:'target',color:''},
    need:{label:'Bedarf',plural:'Bedarfe',icon:'clipboard',color:'amber'},
    measure:{label:'Maßnahme',plural:'Maßnahmen',icon:'check-square',color:'green'},
    decision:{label:'Entscheidung',plural:'Entscheidungen',icon:'scale',color:'violet'},
    review:{label:'Prüfung',plural:'Prüfungen',icon:'inspect',color:'red'},
    note:{label:'Notiz (Bestand)',plural:'Notizen (Bestand)',icon:'message',color:''}
  };
  const ENTRY_TYPES=['wish','goal','need','measure','decision','review'];
  const EDITOR_COPY={
    wish:{
      title:'Kurzbezeichnung des Wunsches *',titlePlaceholder:'Wunsch kurz und eindeutig benennen',
      description:'Wortlaut / geäußerter Wunsch *',descriptionPlaceholder:'Möglichst in den Worten der betroffenen Person',
      priority:'Bedeutung für die Person',responsible:'Unterstützende Person / Stelle',
      targetDate:'Gewünschter Zeitpunkt / Zeithorizont',reviewDate:'Erneut besprechen am',
      source:'Geäußert / erfasst bei',sourcePlaceholder:'Gespräch, Schreiben, Angehörige ...',progress:'Klärungsstand (%)'
    },
    goal:{
      title:'Zielbezeichnung *',titlePlaceholder:'Konkretes Ziel kurz benennen',
      description:'Ausgangslage / Zielbeschreibung *',descriptionPlaceholder:'Ausgangslage und angestrebte Veränderung beschreiben',
      priority:'Priorität',responsible:'Verantwortlich',
      targetDate:'Zieldatum',reviewDate:'Prüftermin / Wiedervorlage',
      source:'Quelle',sourcePlaceholder:'Gespräch, Dokument, Angehörige ...',progress:'Fortschritt (%)'
    },
    need:{
      title:'Bedarfsbezeichnung *',titlePlaceholder:'Benötigte Unterstützung kurz benennen',
      description:'Festgestellter Bedarf / benötigte Unterstützung *',descriptionPlaceholder:'Beschreiben, was benötigt wird und wodurch der Bedarf erkennbar ist',
      priority:'Dringlichkeit',responsible:'Zuständige Person / Stelle',
      targetDate:'Bedarf besteht ab',reviewDate:'Bedarf erneut prüfen am',
      source:'Festgestellt durch / Quelle',sourcePlaceholder:'Gespräch, Beobachtung, Bericht ...',progress:'Deckungsgrad (%)'
    },
    measure:{
      title:'Maßnahme *',titlePlaceholder:'Ergriffene oder geplante Maßnahme kurz benennen',
      description:'Durchführung / Vorgehen *',descriptionPlaceholder:'Beschreiben, was konkret getan wird oder geplant ist',
      priority:'Priorität',responsible:'Verantwortliche Person / Stelle',
      targetDate:'Beginn / Zieldatum',reviewDate:'Wirksamkeit prüfen am',
      source:'Anlass / Grundlage',sourcePlaceholder:'Zugeordneter Bedarf, Beschluss, Gespräch ...',progress:'Umsetzungsstand (%)'
    },
    decision:{
      title:'Entscheidungsthema *',titlePlaceholder:'Anstehende oder getroffene Entscheidung benennen',
      description:'Ausgangslage / Entscheidungsanlass *',descriptionPlaceholder:'Anlass, Rahmen und betroffene Interessen beschreiben',
      priority:'Entscheidungsdringlichkeit',responsible:'Beteiligte Person / Stelle',
      targetDate:'Entscheidung benötigt bis',reviewDate:'Entscheidung überprüfen am',
      source:'Anlass / Quelle',sourcePlaceholder:'Gespräch, Antrag, Schreiben ...',progress:'Klärungsstand (%)'
    },
    review:{
      title:'Prüfauftrag *',titlePlaceholder:'Was soll geprüft werden?',
      description:'Fragestellung / Prüfkriterien *',descriptionPlaceholder:'Prüfauftrag und maßgebliche Kriterien beschreiben',
      priority:'Prüfpriorität',responsible:'Prüfverantwortlich',
      targetDate:'Bezugsdatum',reviewDate:'Prüftermin / Fälligkeit',
      source:'Prüfanlass / Quelle',sourcePlaceholder:'Wiedervorlage, Änderung, Dokument ...',progress:'Prüfstand (%)'
    }
  };
  const AREAS=['Persönliche Wünsche','Gesundheit & Pflege','Wohnen','Finanzen & Vermögen','Arbeit, Bildung & Teilhabe','Soziales Umfeld','Behörden & Recht','Vorsorge','Alltag & Selbstständigkeit','Sonstiges'];
  const STATUSES=['Entwurf','Offen','In Bearbeitung','Zur Entscheidung','Zur Prüfung','Zurückgestellt','Erreicht','Abgeschlossen','Verworfen'];
  function centralSuggestions(key,fallback){
    const groups=(window.__finComboData||{})[key]||[];
    const values=groups.flatMap(group=>Array.isArray(group)&&Array.isArray(group[1])?group[1]:[]);
    const clean=[...new Set(values.map(value=>String(value==null?'':value).trim()).filter(Boolean))];
    return clean.length?clean:fallback;
  }
  function areaOptions(){return centralSuggestions('gdp_area',AREAS)}
  function statusOptions(){return centralSuggestions('gdp_status',STATUSES)}
  function priorityOptions(){return centralSuggestions('gdp_priority',['Niedrig','Normal','Hoch','Dringend'])}
  const LINK_MODULES=[
    ['doku','Falldokumentation'],['task','Aufgaben'],['deadline','Fristen'],['calendar','Kalender'],
    ['approval','Genehmigungen']
  ];
  const AREA_LINK_DEFAULTS={
    'Persönliche Wünsche':['doku'],
    'Gesundheit & Pflege':['doku','task','calendar'],
    'Wohnen':['doku','approval','task','deadline'],
    'Finanzen & Vermögen':['doku','approval'],
    'Arbeit, Bildung & Teilhabe':['doku','task','calendar'],
    'Soziales Umfeld':['doku','calendar'],
    'Behörden & Recht':['doku','approval','deadline'],
    'Vorsorge':['doku','approval'],
    'Alltag & Selbstständigkeit':['doku','task','calendar'],
    'Sonstiges':['doku']
  };
  const S={
    caseId:'',tab:'all',query:'',filtersOpen:false,status:'all',area:'all',review:'all',sort:'desc',
    hideCompleted:false,selectedKey:'',lastRows:[],analysisEntries:[],analysisFile:null,analysisSummary:''
  };

  function e(value){return String(value==null?'':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
  function js(value){return String(value==null?'':value).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\r?\n/g,'\\n')}
  function text(value){return String(value==null?'':value).trim()}
  function arr(value){return Array.isArray(value)?value:[]}
  /* Auf dem Telefon gehoert das Datum neben den Stand ("Offen"), nicht in die rechte Spalte
     neben den Stern - dort belegte es eine eigene, fast leere Zeile. Das laesst sich mit CSS
     allein nicht loesen: die Kennzeichen stehen in .gdp-tags, das Datum ausserhalb in
     .gdp-record-end. Deshalb entscheidet der Renderer, wo der Eintrag gebaut wird.
     Am Schreibtisch bleibt alles, wie es war. */
  function gdpMobil(){
    try{return document.documentElement.classList.contains('mobile-online-active')}catch(_e){return false}
  }
  function q(id){return document.getElementById(id)}
  function toastSafe(message){try{(window.toast||console.log)(message)}catch(_e){}}
  function today(){return new Date().toISOString().slice(0,10)}
  function isoDate(value){
    const s=text(value);if(!s)return '';
    let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return `${m[1]}-${m[2]}-${m[3]}`;
    m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    const d=new Date(s);return isNaN(d)?'':d.toISOString().slice(0,10);
  }
  function deDate(value){const s=isoDate(value);if(!s)return 'ohne Datum';const [y,m,d]=s.split('-');return `${d}.${m}.${y}`}
  function formatTime(value){if(!value)return '';try{return new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short'}).format(new Date(value))}catch(_e){return text(value)}}
  function uid(){return `gdp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`}
  function done(record){return /erreicht|abgeschlossen|verworfen/i.test(record&&record.status||'')}
  function currentApp(){try{return window.__appState?window.__appState():(typeof state!=='undefined'?state:null)}catch(_e){return null}}
  function currentData(){const app=currentApp();return app&&app.caseData||{}}
  function currentCaseId(){
    if(window.__activeServerCaseId)return String(window.__activeServerCaseId);
    try{if(typeof caseIdentityOf==='function')return String(caseIdentityOf(currentApp())||'current')}catch(_e){}
    return 'current';
  }
  function currentCaseName(){
    try{if(typeof fullName==='function'){const value=text(fullName());if(value)return value}}catch(_e){}
    const person=currentData().person||{};
    return text([person.firstName||person.vorname,person.lastName||person.nachname].filter(Boolean).join(' '))||'Aktueller Fall';
  }
  function officeName(){
    const app=currentApp()||{},candidates=[
      app.ui&&app.ui.office&&app.ui.office.name,
      app.office&&app.office.name,
      window.bueroLocal&&window.bueroLocal.office&&window.bueroLocal.office.name,
      window.__officeSettings&&window.__officeSettings.name
    ];
    return candidates.map(text).find(Boolean)||'Betreuungsbüro';
  }
  function dataStore(data,create){
    if(!data||typeof data!=='object')return {version:3,records:[],reportSelections:[]};
    if(!data.goalDecisionPlanning&&create)data.goalDecisionPlanning={version:3,records:[],reportSelections:[]};
    const store=data.goalDecisionPlanning||{version:3,records:[],reportSelections:[]};
    if(create){
      if(!Array.isArray(store.records))store.records=[];
      if(!Array.isArray(store.reportSelections))store.reportSelections=[];
      store.records.forEach(record=>{
        if(record&&typeof record==='object'&&!Array.isArray(record.linkedEntries))record.linkedEntries=[];
      });
      store.version=3;
    }
    return store;
  }
  function planningContext(data=currentData()){
    const records=arr(dataStore(data,false).records).map(record=>{
      const copy=JSON.parse(JSON.stringify(record||{}));
      delete copy.history;
      delete copy.moduleLinks;
      delete copy.linkedEntries;
      return {
        ...copy,
        typeLabel:TYPE_INFO[copy.type]?.label||copy.type||'Eintrag',
        title:text(copy.title),
        description:text(copy.description||copy.statement),
        smart:copy.smart&&typeof copy.smart==='object'?copy.smart:{},
        decision:copy.decision&&typeof copy.decision==='object'?copy.decision:{}
      };
    });
    const byType={
      wishes:records.filter(record=>record.type==='wish'),
      goals:records.filter(record=>record.type==='goal'),
      needs:records.filter(record=>record.type==='need'),
      measures:records.filter(record=>record.type==='measure'),
      decisions:records.filter(record=>record.type==='decision'),
      reviews:records.filter(record=>record.type==='review')
    };
    return {
      version:1,
      generatedAt:new Date().toISOString(),
      usageHint:'Diese fallbezogenen Angaben bei semantisch passenden Dokumentfeldern, Berichten, E-Mails, Schreiben und Antworten berücksichtigen. Aussagen nicht erweitern oder erfinden; Status, Quelle und geäußerten Willen beachten.',
      summary:{
        total:records.length,
        open:records.filter(record=>!done(record)).length,
        wishes:byType.wishes.length,
        goals:byType.goals.length,
        needs:byType.needs.length,
        measures:byType.measures.length,
        decisions:byType.decisions.length,
        reviews:byType.reviews.length
      },
      entries:records,
      byType
    };
  }
  function planningRecordText(record){
    const parts=[],details=[];
    const title=text(record.title),description=text(record.description||record.statement);
    if(title)parts.push(title);
    if(description&&description!==title)parts.push(description);
    if(record.area)details.push(`Lebensbereich: ${record.area}`);
    if(record.status)details.push(`Status: ${record.status}`);
    if(record.priority)details.push(`Priorität: ${record.priority}`);
    if(record.responsible)details.push(`Verantwortlich: ${record.responsible}`);
    if(record.targetDate)details.push(`Ziel-/Bezugsdatum: ${deDate(record.targetDate)}`);
    if(record.reviewDate)details.push(`Prüftermin: ${deDate(record.reviewDate)}`);
    if(record.source)details.push(`Quelle: ${record.source}`);
    const smart=record.smart||{},decision=record.decision||{};
    if(text(smart.formulation))parts.push(`SMART-Formulierung: ${text(smart.formulation)}`);
    [['specific','Spezifisch'],['measurable','Messbar'],['attractive','Attraktiv'],['realistic','Realistisch'],['timeBound','Terminiert']].forEach(([key,label])=>{
      if(text(smart[key]))details.push(`${label}: ${text(smart[key])}`);
    });
    [['question','Entscheidungsfrage'],['will','Geäußerter Wille'],['options','Erörterte Optionen'],['support','Erforderliche Unterstützung'],['result','Ergebnis'],['reasoning','Begründung']].forEach(([key,label])=>{
      if(text(decision[key]))parts.push(`${label}: ${text(decision[key])}`);
    });
    if(text(decision.decisionDate))details.push(`Entscheidungsdatum: ${deDate(decision.decisionDate)}`);
    return `${parts.join(' — ')}${details.length?` (${details.join('; ')})`:''}`.trim();
  }
  function planningCompose(records,heading){
    const lines=arr(records).map(planningRecordText).filter(Boolean);
    return lines.length?`${heading}:\n${lines.map(line=>`• ${line}`).join('\n')}`:'';
  }
  function planningRecordGroups(records){
    return {
      wishes:records.filter(record=>record.type==='wish'),
      goals:records.filter(record=>record.type==='goal'),
      needs:records.filter(record=>record.type==='need'),
      measures:records.filter(record=>record.type==='measure'),
      decisions:records.filter(record=>record.type==='decision'),
      reviews:records.filter(record=>record.type==='review')
    };
  }
  function planningRecordsForField(field,records){
    if(!field||!['text','textarea','richtext'].includes(field.type))return null;
    const groups=planningRecordGroups(records),all=arr(records);
    const rejectedWish=groups.wishes.filter(record=>/verworfen|abgelehnt|nicht erfüll|unerfüll/i.test(`${record.status||''} ${record.description||''}`));
    const againstWill=[...groups.decisions,...groups.wishes].filter(record=>/widerstand|gegen den willen|ablehn|nicht einverstanden|verweiger/i.test(JSON.stringify(record)));
    const explicit={
      goals:[groups.goals,'Ziele'],
      measures:[groups.measures,'Ergriffene und geplante Maßnahmen'],
      against_will:[againstWill,'Wille und Entscheidungen bei möglichem Handeln gegen den Willen'],
      view_goals:[[...groups.wishes,...groups.goals,...groups.decisions],'Wünsche, Ziele und Entscheidungen der betreuten Person'],
      view_need:[groups.needs,'Bedarfe und erforderliche Unterstützung'],
      special_matters:[[...groups.needs,...groups.measures,...groups.decisions,...groups.reviews],'Besondere Bedarfe, Maßnahmen, Entscheidungen und Prüfungen'],
      goal_notes:[all,'Bedarfe und Wille'],
      wishes_care:[groups.wishes,'Wünsche zur Betreuung und Lebensgestaltung'],
      wishes_assets:[groups.wishes.filter(record=>/finanz|vermögen/i.test(record.area||'')),'Wünsche zu Vermögen und Finanzen'],
      desired_outcome:[[...groups.goals,...groups.wishes],'Gewünschte Ergebnisse und Ziele'],
      prevent_outcome:[[...rejectedWish,...groups.decisions,...groups.reviews],'Nicht gewünschte Ergebnisse und maßgebliche Entscheidungen'],
      unfulfillable_wishes:[[...rejectedWish,...groups.decisions],'Nicht umsetzbare oder verworfene Wünsche und Entscheidungen'],
      ca_vorgang:[groups.decisions,'Entscheidungsvorgänge'],
      ca_begruendung:[groups.decisions,'Wille, Abwägung und Begründung'],
      ca_ergaenzung:[[...groups.reviews,...groups.needs],'Ergänzende Bedarfe und Prüfungen']
    };
    if(explicit[field.id])return explicit[field.id];
    /* Amtliche Kurzfelder dürfen nie über die unscharfe Label-Heuristik mit kompletten
       Planungsbeständen gefüllt werden. Insbesondere machte das Wort „Begründung“ aus der
       Kontaktbegründung bisher einen Sammelplatz für sämtliche Entscheidungen. */
    if(field.id==='contact_limit_reason'||field.id==='goal_notes')return null;
    if(field.id==='free_document')return null;
    const key=`${field.id||''} ${field.label||''}`.toLocaleLowerCase('de');
    if(/ziel/.test(key))return [groups.goals,'Ziele'];
    if(/wunsch|wille|sichtweise/.test(key))return [[...groups.wishes,...groups.decisions],'Wünsche und Wille'];
    if(/bedarf|unterstützung|erforderlich/.test(key))return [groups.needs,'Bedarfe und erforderliche Unterstützung'];
    if(/entscheid|begründ|abwäg/.test(key))return [groups.decisions,'Entscheidungen und Begründungen'];
    if(/prüf|überprüf/.test(key))return [groups.reviews,'Prüfungen'];
    return null;
  }
  function planningSeedReport(reportId,{save:shouldSave=false,records=null}={}){
    if(typeof ensureState==='function')ensureState();
    const report=typeof state!=='undefined'&&state.reports&&state.reports[reportId];
    const schema=typeof SCHEMAS!=='undefined'&&SCHEMAS[reportId];
    if(!report||!schema)return {reportId,updated:0,skipped:0,fields:[]};
    const sourceRecords=arr(records||dataStore(currentData(),false).records);
    const fields=typeof allSchemaFields==='function'?allSchemaFields(reportId):arr(schema.sections).flatMap(section=>arr(section.fields));
    let updated=0,skipped=0;
    const updatedFields=[];
    fields.forEach(field=>{
      const match=planningRecordsForField(field,sourceRecords);
      if(!match)return;
      const value=planningCompose(match[0],match[1]);
      if(!value)return;
      const existing=report.fields[field.id]||{};
      const replaceable=(((typeof isEmpty==='function')?isEmpty(existing.value):!text(existing.value))&&!existing.cleared)||existing.source==='planning';
      if(!replaceable){skipped++;return}
      if(typeof setReportValue==='function'){
        setReportValue(reportId,field.id,value,'planning',true,false,true);
        updated++;updatedFields.push(field.id);
      }
    });
    report.meta=report.meta||{};
    report.meta.goalDecisionPlanningSync={
      at:new Date().toISOString(),
      recordIds:sourceRecords.map(record=>record.id).filter(Boolean),
      updatedFields,
      skippedFields:skipped
    };
    if(shouldSave&&typeof saveState==='function')saveState();
    return {reportId,updated,skipped,fields:updatedFields};
  }
  function planningSyncAllReports(records=null){
    const sourceRecords=arr(records||dataStore(currentData(),false).records);
    const reportIds=typeof REPORTS!=='undefined'?REPORTS.map(report=>report.id):Object.keys((typeof SCHEMAS!=='undefined'&&SCHEMAS)||{});
    const results=reportIds.map(reportId=>planningSeedReport(reportId,{save:false,records:sourceRecords}));
    /* Der Anfangsbericht besitzt besonders knappe amtliche Felder. Eine spätere, kuratierte
       Zuordnung darf die generische Sammelbefüllung unmittelbar nach einer Auswahl bereinigen. */
    try{window.__syncInitialPlanningFieldsV254?.({records:sourceRecords,save:false})}catch(_e){}
    if(typeof saveState==='function')saveState();
    if(typeof currentReport!=='undefined'&&typeof renderReport==='function'&&document.getElementById('reportContainer'))renderReport();
    return {
      entries:sourceRecords.length,
      documents:results.filter(result=>result.updated>0).length,
      fields:results.reduce((sum,result)=>sum+result.updated,0),
      skipped:results.reduce((sum,result)=>sum+result.skipped,0),
      reports:results
    };
  }
  function planningList(data,type=''){
    const wanted=ENTRY_TYPES.includes(text(type))?text(type):'';
    return arr(dataStore(data,false).records)
      .filter(record=>record&&(!wanted||record.type===wanted))
      .map(record=>JSON.parse(JSON.stringify(record)));
  }
  function planningApplyChange(data,change={}){
    const store=dataStore(data,true);
    const mode=change.mode==='loeschen'?'loeschen':change.mode==='aenderung'?'aenderung':'neu';
    const type=ENTRY_TYPES.includes(text(change.entryType||change.type))?text(change.entryType||change.type):'';
    if(!type)return {ok:false,error:'Unbekannte Eintragsart.'};
    const targetId=text(change.targetId||change.matchId);
    const targetTitle=text(change.targetTitle);
    let target=null;
    if(mode!=='neu'){
      if(targetId)target=store.records.find(record=>record&&record.id===targetId&&record.type===type)||null;
      else if(targetTitle){
        const label=targetTitle.toLocaleLowerCase('de');
        const matches=store.records.filter(record=>record&&record.type===type&&text(record.title).toLocaleLowerCase('de')===label);
        if(matches.length===1)target=matches[0];
      }
      if(!target)return {ok:false,error:'Der vorhandene Eintrag wurde nicht eindeutig ausgewählt.'};
    }
    if(mode==='loeschen'){
      store.records=store.records.filter(record=>record!==target);
      return {ok:true,deletedId:target.id,record:target};
    }
    const now=new Date().toISOString();
    const record=target||{id:uid(),type,createdAt:now,history:[],links:[],linkedEntries:[]};
    ['title','description','area','status','priority','responsible','targetDate','reviewDate','source'].forEach(key=>{
      const value=text(change[key]);
      if(mode==='neu'||value)record[key]=value;
    });
    record.type=type;
    record.title=text(record.title);
    record.description=text(record.description);
    record.statement=type==='wish'?record.description:'';
    record.area=text(record.area)||'Nicht zugeordnet';
    record.status=text(record.status)||'Offen';
    record.priority=text(record.priority)||'Normal';
    record.progress=Math.max(0,Math.min(100,Number(change.progress!=null?change.progress:record.progress)||0));
    record.favorite=typeof change.favorite==='boolean'?change.favorite:Boolean(record.favorite);
    if(type==='goal'){
      const prior=record.smart&&typeof record.smart==='object'?record.smart:{};
      const source=change.smart&&typeof change.smart==='object'?change.smart:{};
      record.smart={};
      ['formulation','specific','measurable','attractive','realistic','timeBound'].forEach(key=>record.smart[key]=text(source[key])||text(prior[key]));
    }else delete record.smart;
    if(type==='decision'){
      const prior=record.decision&&typeof record.decision==='object'?record.decision:{};
      const source=change.decision&&typeof change.decision==='object'?change.decision:{};
      record.decision={};
      ['question','will','options','support','result','reasoning','decisionDate'].forEach(key=>record.decision[key]=text(source[key])||text(prior[key]));
    }else delete record.decision;
    record.updatedAt=now;
    if(!Array.isArray(record.history))record.history=[];
    record.history.push({at:now,action:mode==='neu'?'Eintrag angelegt':'Eintrag geändert',note:text(change.reason)||record.status});
    if(!target)store.records.push(record);
    return {ok:true,record};
  }
  /* D42: Auswahllisten nach aussen (Posteingang). Bewusst dieselben Funktionen wie der Editor,
     damit es keine zweite Fachliste gibt - sie lesen die systemweiten Vorschlagslisten. */
  function planningOptions(){
    try{return {areas:areaOptions(),statuses:statusOptions(),priorities:priorityOptions()}}
    catch(_e){return {areas:[],statuses:[],priorities:[]}}
  }
  window.__goalDecisionPlanningBridge={
    options:planningOptions,
    context:planningContext,
    list:planningList,
    applyChange:planningApplyChange,
    seedReport:planningSeedReport,
    syncAllReports:planningSyncAllReports,
    /* Formulareditor-Vorbefuellung (24.08.2026): fertiger Bullet-Block je Eintragstyp -
       exakt die planningCompose-Textform, die auch die Berichts-Uebernahme nutzt. */
    composeByType:(data,type,heading)=>planningCompose(planningList(data,type),heading)
  };
  /* ---------- D39: Spiegelung in die Falldokumentation ----------
     Jeder Eintrag bekommt genau EINEN Doku-Eintrag, wiedererkennbar an __gdpKey. Beim
     Bearbeiten wird dieser aktualisiert (kein zweiter Eintrag), beim Löschen entscheidet
     der Löschdialog. Feldnamen wie im Gesundheitsmodul (hiDocPayload). */
  const DOC_TYPE_LABEL={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Überprüfung'};
  function docDE(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?(m[3]+'.'+m[2]+'.'+m[1]):''}
  function gdpDocPayload(record){
    const typ=DOC_TYPE_LABEL[record&&record.type]||'Eintrag';
    const heute=today();
    const zeilen=[];
    const kopf=[record.area?('Bereich: '+text(record.area)):'',record.status?('Status: '+text(record.status)):'',record.priority?('Priorität: '+text(record.priority)):''].filter(Boolean).join(' · ');
    if(kopf)zeilen.push(kopf);
    const termine=[record.targetDate?('Zieldatum: '+docDE(record.targetDate)):'',record.reviewDate?('Überprüfung am: '+docDE(record.reviewDate)):''].filter(Boolean).join(' · ');
    if(termine)zeilen.push(termine);
    if(text(record.description))zeilen.push(text(record.description));
    if(record.type==='goal'&&record.smart){
      const s=record.smart,teile=[['Formulierung',s.formulation],['Spezifisch',s.specific],['Messbar',s.measurable],['Attraktiv',s.attractive],['Realistisch',s.realistic],['Terminiert',s.timeBound]]
        .filter(p=>text(p[1])).map(p=>p[0]+': '+text(p[1]));
      if(teile.length)zeilen.push('SMART - '+teile.join(' | '));
    }
    if(record.type==='decision'&&record.decision){
      const d=record.decision,teile=[['Fragestellung',d.question],['Wille der betreuten Person',d.will],['Abgewogene Möglichkeiten',d.options],['Unterstützung',d.support],['Ergebnis',d.result],['Begründung',d.reasoning]]
        .filter(p=>text(p[1])).map(p=>p[0]+': '+text(p[1]));
      if(teile.length)zeilen.push(teile.join('\n'));
    }
    if(text(record.progress)&&Number(record.progress)>0)zeilen.push('Fortschritt: '+Number(record.progress)+' %');
    return {
      year:String(heute).slice(0,4),date:docDE(heute),
      actorGroup:'Betreute Person',
      actor:text(record.responsible)||currentCaseName()||'Betreuung',
      type:typ,detail:text(record.title)||typ,
      freeDetail:zeilen.filter(Boolean).join('\n')||typ,
      contactType:'Aktenvermerk / intern',note:'',source:'goalplanning'
    };
  }
  function gdpDocServer(method,payload){
    try{
      if(window.__appMode!=='online')return;
      const cid=window.__activeServerCaseId;if(!cid)return;
      if(method==='DELETE'){if(!payload||!payload.id)return;fetch('/api/cases/'+encodeURIComponent(cid)+'/doku-entries/'+encodeURIComponent(payload.id),{method:'DELETE',credentials:'same-origin'}).catch(()=>{});return}
      const url='/api/cases/'+encodeURIComponent(cid)+'/doku-entries'+((method==='PUT'&&payload.id)?('/'+encodeURIComponent(payload.id)):'');
      fetch(url,{method:method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
        .then(r=>r.ok?r.json().catch(()=>({})):({}))
        .then(d=>{if(method==='POST'&&d&&d.id)payload.id=d.id}).catch(()=>{});
    }catch(_e){}
  }
  function gdpDocKey(record){return 'gdp_'+String(record&&record.id||'')}
  function gdpDocFind(data,record){
    const liste=data&&Array.isArray(data.documentationEntries)?data.documentationEntries:null;
    if(!liste)return -1;
    return liste.findIndex(x=>x&&x.__gdpKey===gdpDocKey(record));
  }
  /* Anlegen oder Aktualisieren - wird nach jedem Speichern im Editor gerufen. */
  function gdpDocSync(record){
    try{
      if(!record||!record.id)return;
      const data=currentData();if(!data)return;
      if(!Array.isArray(data.documentationEntries))data.documentationEntries=[];
      const idx=gdpDocFind(data,record);
      const payload=Object.assign({__gdpKey:gdpDocKey(record)},gdpDocPayload(record));
      if(idx>=0){
        payload.id=data.documentationEntries[idx].id;
        data.documentationEntries[idx]=payload;
        if(payload.id)gdpDocServer('PUT',payload);
      }else{
        payload.id=uid();
        payload.__pendingEcho=true;   /* Echtzeit-Echo darf keine Dublette erzeugen */
        data.documentationEntries.push(payload);
        gdpDocServer('POST',payload);
      }
    }catch(_e){}
  }
  /* Nur auf ausdrücklichen Wunsch im Löschdialog. */
  function gdpDocRemove(record){
    try{
      const data=currentData();if(!data)return false;
      const idx=gdpDocFind(data,record);
      if(idx<0)return false;
      const eintrag=data.documentationEntries[idx];
      data.documentationEntries.splice(idx,1);
      if(eintrag&&eintrag.id)gdpDocServer('DELETE',eintrag);
      return true;
    }catch(_e){return false}
  }
  function gdpDocVorhanden(record){return gdpDocFind(currentData(),record)>=0}
  function save(){
    try{if(typeof saveState==='function')saveState();else if(window.saveState)window.saveState()}catch(error){console.error(error);toastSafe('Speichern war nicht möglich.')}
    updateMenuCount();
  }
  function caseContexts(){
    const activeId=currentCaseId(),cases=new Map();
    try{
      if(window.__appMode==='online'&&window.__onlineCaseCache instanceof Map){
        window.__onlineCaseCache.forEach((entry,id)=>{
          const raw=entry&&entry.data||{},data=raw.stammdaten||raw.caseData||{};
          cases.set(String(id),{id:String(id),label:text(entry&&entry.label)||'Unbenannter Fall',data,isActive:String(id)===activeId});
        });
      }else{
        const registry=Array.isArray(window.caseRegistry)?window.caseRegistry:Object.values(window.caseRegistry||{});
        registry.filter(entry=>entry&&!entry.archived).forEach(entry=>{
          const id=String(entry.id||'');if(!id)return;
          const snapshot=entry.state||entry.snapshot||{};
          cases.set(id,{id,label:text(entry.label)||'Unbenannter Fall',data:snapshot.caseData||entry.caseData||{},isActive:id===activeId});
        });
      }
    }catch(error){console.warn('Fallliste für Zielplanung nicht vollständig lesbar',error)}
    cases.set(activeId,{id:activeId,label:currentCaseName(),data:currentData(),isActive:true});
    return [...cases.values()].sort((a,b)=>a.label.localeCompare(b.label,'de',{numeric:true,sensitivity:'base'}));
  }
  function normalizeCase(){
    const contexts=caseContexts(),active=currentCaseId();
    if(S.caseId===ALL_CASES)return contexts;
    if(!S.caseId||!contexts.some(ctx=>ctx.id===S.caseId))S.caseId=contexts.some(ctx=>ctx.id===active)?active:(contexts[0]&&contexts[0].id)||active;
    return contexts;
  }
  function selectedContexts(){
    const contexts=normalizeCase();
    return S.caseId===ALL_CASES?contexts:contexts.filter(ctx=>ctx.id===S.caseId).slice(0,1);
  }
  function selectedContext(){return S.caseId===ALL_CASES?null:selectedContexts()[0]||null}
  function editableContext(){const ctx=selectedContext();return ctx&&ctx.isActive?ctx:null}
  function rows(){
    const out=[];
    selectedContexts().forEach(ctx=>{
      arr(dataStore(ctx.data,false).records).forEach(record=>out.push({...record,__caseId:ctx.id,__caseLabel:ctx.label,__key:`${ctx.id}::${record.id}`}));
    });
    return out;
  }
  function chronologicalDate(record){
    const decisionDate=record&&record.decision&&record.decision.decisionDate;
    return isoDate(record&&(
      record.eventDate||
      (record.type==='decision'&&(record.decisionDate||decisionDate))||
      record.createdAt||record.updatedAt||record.targetDate||record.reviewDate
    ))||'';
  }
  function filteredRows(){
    const query=text(S.query).toLocaleLowerCase('de'),now=today(),limit=new Date();limit.setDate(limit.getDate()+30);const next30=limit.toISOString().slice(0,10);
    const result=rows().filter(record=>{
      if(S.tab!=='all'&&record.type!==S.tab)return false;
      if(query&&!JSON.stringify(record).toLocaleLowerCase('de').includes(query))return false;
      if(S.status!=='all'&&record.status!==S.status)return false;
      if(S.area!=='all'&&record.area!==S.area)return false;
      if(S.hideCompleted&&done(record))return false;
      const review=isoDate(record.reviewDate);
      if(S.review==='overdue'&&(!review||review>=now))return false;
      if(S.review==='next30'&&(!review||review<now||review>next30))return false;
      if(S.review==='none'&&review)return false;
      return true;
    });
    result.sort((a,b)=>{
      const da=chronologicalDate(a),db=chronologicalDate(b),direction=S.sort==='asc'?1:-1;
      return direction*(da.localeCompare(db)||text(a.title).localeCompare(text(b.title),'de'));
    });
    S.lastRows=result;
    if(result.length&&!result.some(record=>record.__key===S.selectedKey))S.selectedKey='';
    if(!result.length)S.selectedKey='';
    return result;
  }
    function activeRecord(id){return arr(dataStore(currentData(),true).records).find(record=>record.id===id)||null}
  function icon(name){
    const paths={
      target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/><path d="m15 9 6-6"/><path d="M17 3h4v4"/>',
      heart:'<path d="M20.8 6.6a5 5 0 0 0-8.8-1.9 5 5 0 0 0-8.8 1.9c-1 3 1.4 6 8.8 11 7.4-5 9.8-8 8.8-11Z"/>',
      alert:'<path d="M12 3 2 21h20L12 3z"/><path d="M12 9v5"/><path d="M12 18h.01"/>',
      clipboard:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2"/><path d="M9 9h6M9 13h6M9 17h4"/>',
      scale:'<path d="M12 3v18M3 7h18M7 21h10"/><path d="m2 16 3-8 3 8a5 5 0 0 1-6 0ZM16 16l3-8 3 8a5 5 0 0 1-6 0Z"/>',
      inspect:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/><path d="m7.5 10.5 2 2 4-4"/>',
      signpost:'<path d="M12 3v18"/><path d="M5 5h12l3 3-3 3H5z"/><path d="M7 13h10l-3 3 3 3H7z"/>',
      refresh:'<path d="M20 11a8 8 0 1 0 1 5"/><path d="M20 4v7h-7"/>',
      message:'<path d="M21 15a4 4 0 0 1-4 4H7l-4 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>',
      plus:'<path d="M12 5v14M5 12h14"/>',
      edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
      trash:'<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/>',
      copy:'<rect x="9" y="9" width="12" height="12" rx="2"/><rect x="3" y="3" width="12" height="12" rx="2"/>',
      pdf:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 14h8M8 18h5"/>',
      report:'<path d="M4 20V4h16v16z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
      close:'<path d="M18 6 6 18M6 6l12 12"/>',
      search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
      filter:'<path d="M3 5h18M6 12h12M10 19h4"/>',
      calendar:'<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
      check:'<path d="m5 12 4 4L19 6"/>',
      task:'<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
      clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
      scan:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m10 11 .8 2.2 2.2.8-2.2.8L10 18l-.8-2.2L7 15l2.2-.8z"/><path d="m16.5 13 .5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z"/>',
      folder:'<path d="M3 5h7l2 3h9v11H3z"/>',
      health:'<path d="M20.8 6.6a5 5 0 0 0-8.8-1.9 5 5 0 0 0-8.8 1.9c-1 3 1.4 6 8.8 11 7.4-5 9.8-8 8.8-11Z"/><path d="M8 12h2l1-2 2 4 1-2h2"/>',
      euro:'<path d="M18 7a7 7 0 1 0 0 10M4 10h10M4 14h9"/>',
      asset:'<path d="m3 10 9-6 9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8M3 18h18M2 22h20"/>',
      debt:'<path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h3"/>',
      badge:'<path d="M7 3h10l2 4-7 14L5 7z"/><path d="M9 7h6"/>',
      mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
      user:'<circle cx="12" cy="7" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
      log:'<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
      sparkles:'<path d="m12 3 1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2z"/><path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/><path d="m5 14 .6 1.4L7 16l-1.4.6L5 18l-.6-1.4L3 16l1.4-.6z"/>',
      eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
      arrow:'<path d="m9 18 6-6-6-6"/>',
      mic:'<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
      link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
      star:'<path d="m12 2.8 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2-4.5-4.4 6.3-.9z"/>'
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]||paths.target}</svg>`;
  }
  function typeIcon(type,extraClass){
    const info=TYPE_INFO[type]||TYPE_INFO.goal;
    return `<span class="gdp-card-icon ${info.color} ${extraClass||''}">${icon(info.icon)}</span>`;
  }
  function editorCopy(type){return EDITOR_COPY[type]||EDITOR_COPY.goal}
  function statusTagClass(status){
    if(/erreicht|abgeschlossen/i.test(status||''))return 'green';
    if(/verworfen/i.test(status||''))return 'red';
    if(/zurückgestellt|zur prüfung|zur entscheidung/i.test(status||''))return 'amber';
    return '';
  }
  function caseOptions(){
    const contexts=normalizeCase();
    return `<option value="${ALL_CASES}" ${S.caseId===ALL_CASES?'selected':''}>Alle Fälle (aggregiert)</option>`+
      contexts.map(ctx=>`<option value="${e(ctx.id)}" ${ctx.id===S.caseId?'selected':''}>${e(ctx.label)}${ctx.isActive?window.__casePickerCurrentHint():''}</option>`).join('');
  }
  function summaryHtml(all){
    const open=all.filter(record=>!done(record)).length;
    const goals=all.filter(record=>record.type==='goal'&&!done(record)).length;
    const decisions=all.filter(record=>record.type==='decision'&&!done(record)).length;
    const due=all.filter(record=>record.reviewDate&&isoDate(record.reviewDate)<=today()&&!done(record)).length;
    return `<div class="gdp-summary">
      <div class="gdp-summary-item"><span class="gdp-summary-value">${all.length}</span><span class="gdp-summary-label">gesamt</span></div>
      <div class="gdp-summary-item"><span class="gdp-summary-value">${open}</span><span class="gdp-summary-label">offen</span></div>
      <div class="gdp-summary-item"><span class="gdp-summary-value">${goals+decisions}</span><span class="gdp-summary-label">aktiv</span></div>
      <div class="gdp-summary-item"><span class="gdp-summary-value">${due}</span><span class="gdp-summary-label">fällig</span></div>
    </div>`;
  }
  function leftHtml(all){
    const now=today();
    const focus=all.filter(record=>record.favorite||(!done(record)&&(
      /hoch|dringend/i.test(record.priority||'')||
      (record.reviewDate&&isoDate(record.reviewDate)<=now)||
      (record.type==='decision'&&/entwurf|offen|zur entscheidung/i.test(record.status||''))
    ))).sort((a,b)=>
      Number(Boolean(b.favorite))-Number(Boolean(a.favorite))||
      String(a.reviewDate||'9999-12-31').localeCompare(String(b.reviewDate||'9999-12-31'))
    ).slice(0,12);
    const due=all.filter(record=>record.reviewDate&&!done(record))
      .sort((a,b)=>String(a.reviewDate).localeCompare(String(b.reviewDate))).slice(0,8);
    const fpPruef=typeof window.__fpPrueftermineV255==='function'?window.__fpPrueftermineV255():[];
    const focusItem=record=>{
      const info=TYPE_INFO[record.type]||TYPE_INFO.goal;
      return `<button class="gdp-focus-item" type="button" onclick="window.__goalDecisionPlanning.select('${js(record.__key)}')">
        <span class="${record.favorite?'gdp-focus-star':'gdp-focus-kind'}">${icon(record.favorite?'star':info.icon)}</span>
        <span><strong>${e(record.title||info.label)}</strong><span class="gdp-focus-meta">${e(info.label)} · ${e(record.priority||'Normal')}${record.reviewDate?' · Prüfung '+e(deDate(record.reviewDate)):''}${S.caseId===ALL_CASES?' · '+e(record.__caseLabel||''):''}</span></span>
      </button>`;
    };
    return `<aside class="gdp-sidebar">
      <section class="gdp-panel">${summaryHtml(all)}</section>
      <section class="gdp-panel gdp-focus-panel">
        <div class="gdp-panel-head"><span class="gdp-panel-title">${icon('star')} Favoriten & wichtige Einträge</span><span>${focus.length}</span></div>
        <div class="gdp-focus-list">${focus.length?focus.map(focusItem).join(''):`<div class="gdp-empty" style="padding:22px 10px">Noch keine Favoriten oder dringenden Einträge.</div>`}</div>
      </section>
      <section class="gdp-panel gdp-review-panel" style="flex:0 1 38%!important">
        <div class="gdp-panel-head"><span class="gdp-panel-title">${icon('inspect')} Prüfungen & Wiedervorlagen</span><span>${due.length+fpPruef.length}</span></div>
        <div class="gdp-review-list">${(due.length||fpPruef.length)?fpPruef.map(item=>`<div class="gdp-review-item" onclick="window.__fpHubSprungV255('${js(item.bereich)}')"><strong>${e(item.label)}</strong><div class="gdp-review-meta">${e(deDate(item.date))} · Fähigkeiten &amp; Alltag</div></div>`).join('')+due.map(record=>`
          <div class="gdp-review-item" onclick="window.__goalDecisionPlanning.select('${js(record.__key)}')">
            <strong>${e(record.title||TYPE_INFO[record.type]?.label)}</strong>
            <div class="gdp-review-meta">${e(deDate(record.reviewDate))} · ${e(record.__caseLabel||'')}</div>
          </div>`).join(''):`<div class="gdp-empty" style="padding:18px 8px">Keine Prüftermine vorhanden.</div>`}</div>
      </section>
    </aside>`;
  }
    function toolbarHtml(count){
    return `<div class="gdp-toolbar">
      <div class="gdp-search-row">
        <div class="gdp-case-compact"><label class="gdp-label" for="gdpCase">Fall</label><select id="gdpCase" class="gdp-case-select" onchange="window.__goalDecisionPlanning.setCase(this.value)">${caseOptions()}</select></div>
        <div class="gdp-search-field"><label class="gdp-label" for="gdpSearch">Suche</label><div class="gdp-search-wrap">${icon('search')}<input id="gdpSearch" class="gdp-input" value="${e(S.query)}" placeholder="Wunsch, Ziel, Bedarf, Maßnahme, Entscheidung oder Begründung suchen ..." oninput="window.__goalDecisionPlanning.search(this.value)"></div></div>
        <button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.toggleFilters()">${icon('filter')} ${S.filtersOpen?'Filter ausblenden':'Filter anzeigen'}</button>
        <div class="gdp-count">${count} Treffer</div>
      </div>
      ${S.filtersOpen?`<div class="gdp-filter-grid">
        <div><label class="gdp-label">Art</label><select class="gdp-select" onchange="window.__goalDecisionPlanning.setFilter('tab',this.value)"><option value="all">Alle Arten</option>${ENTRY_TYPES.map(id=>`<option value="${id}" ${S.tab===id?'selected':''}>${e(TYPE_INFO[id].plural)}</option>`).join('')}</select></div>
        <div><label class="gdp-label">Status</label><select class="gdp-select" onchange="window.__goalDecisionPlanning.setFilter('status',this.value)"><option value="all">Alle Status</option>${statusOptions().map(v=>`<option ${S.status===v?'selected':''}>${e(v)}</option>`).join('')}</select></div>
        <div><label class="gdp-label">Lebensbereich</label><select class="gdp-select" onchange="window.__goalDecisionPlanning.setFilter('area',this.value)"><option value="all">Alle Bereiche</option>${areaOptions().map(v=>`<option ${S.area===v?'selected':''}>${e(v)}</option>`).join('')}</select></div>
        <div><label class="gdp-label">Prüftermin</label><select class="gdp-select" onchange="window.__goalDecisionPlanning.setFilter('review',this.value)"><option value="all" ${S.review==='all'?'selected':''}>Alle Prüftermine</option><option value="overdue" ${S.review==='overdue'?'selected':''}>Überfällig</option><option value="next30" ${S.review==='next30'?'selected':''}>Nächste 30 Tage</option><option value="none" ${S.review==='none'?'selected':''}>Ohne Prüftermin</option></select></div>
        <div><label class="gdp-label">Chronologie</label><select class="gdp-select" onchange="window.__goalDecisionPlanning.setFilter('sort',this.value)"><option value="desc" ${S.sort==='desc'?'selected':''}>Neueste zuerst</option><option value="asc" ${S.sort==='asc'?'selected':''}>Älteste zuerst</option></select></div>
      </div><div class="gdp-check-row">
        <label><input type="checkbox" ${S.hideCompleted?'checked':''} onchange="window.__goalDecisionPlanning.setFilter('hideCompleted',this.checked)"> Abgeschlossene ausblenden</label>
      </div>`:''}
    </div>`;
  }
  function recordCard(record){
    const info=TYPE_INFO[record.type]||TYPE_INFO.goal,expanded=record.__key===S.selectedKey,active=record.__caseId===currentCaseId();
    const date=chronologicalDate(record);
    const excerpt=record.type==='goal'&&record.smart&&record.smart.formulation||record.statement||record.description||record.decision&&record.decision.result||'Noch keine Beschreibung erfasst.';
    const overdue=record.reviewDate&&isoDate(record.reviewDate)<today()&&!done(record);
    const herkunft=active&&typeof window.__fpHerkunftV255==='function'?window.__fpHerkunftV255(record.id):null;
    return `<div class="gdp-record-block ${expanded?'expanded':''}" data-gdp-key="${e(record.__key)}">
      <article class="gdp-record ${expanded?'selected':''}" onclick="window.__goalDecisionPlanning.select('${js(record.__key)}')">
        ${typeIcon(record.type)}
        <div><h3>${e(record.title||info.label)}</h3><p>${e(excerpt)}</p><div class="gdp-tags">
          <span class="gdp-tag ${info.color}">${e(info.label)}</span>
          ${record.area?`<span class="gdp-tag">${e(record.area)}</span>`:''}
          ${record.status?`<span class="gdp-tag ${statusTagClass(record.status)}">${e(record.status)}</span>`:''}
          ${herkunft?`<span class="gdp-tag violet" style="cursor:pointer" title="Mit Fähigkeiten &amp; Alltag verknüpft – öffnet den Bereich" onclick="event.stopPropagation();window.__fpHubSprungV255('${js(herkunft.domain)}')">aus: ${e(herkunft.label)}</span>`:''}
          ${record.priority&&/hoch|dringend/i.test(record.priority)?`<span class="gdp-tag amber">${e(record.priority)}</span>`:''}
          ${overdue?'<span class="gdp-tag red">Prüfung überfällig</span>':''}
          ${record.__caseLabel&&S.caseId===ALL_CASES?`<span class="gdp-tag violet">${e(record.__caseLabel)}</span>`:''}
          ${gdpMobil()?`<span class="gdp-record-date gdp-record-date-inline">${e(deDate(date))}</span>`:''}
        </div></div>
        <div class="gdp-record-end">${gdpMobil()?'':`<span class="gdp-record-date">${e(deDate(date))}</span>`}
          <button class="gdp-icon-btn ${record.favorite?'gdp-favorite':''}" type="button" title="${record.favorite?'Favorit entfernen':'Als Favorit markieren'}" onclick="event.stopPropagation();window.__goalDecisionPlanning.toggleFavorite('${js(record.id)}')" ${active?'':'disabled'}>${icon('star')}</button>
          <span class="gdp-record-arrow">${icon('arrow')}</span>
        </div>
      </article>
      ${expanded?detailHtml(record,true):''}
    </div>`;
  }
  function detailHtml(record,inline){
    if(!record)return `<div class="gdp-detail"><div class="gdp-empty">Eintrag auswählen oder neu anlegen.</div></div>`;
    const info=TYPE_INFO[record.type]||TYPE_INFO.goal,labels=editorCopy(record.type),active=record.__caseId===currentCaseId(),smart=record.smart||{},decision=record.decision||{};
    const pct=Math.max(0,Math.min(100,Number(record.progress)||0));
    const reportSelected=arr(dataStore(currentData(),false).reportSelections).includes(record.id);
    return `<div class="gdp-detail ${inline?'gdp-detail-inline':''}">
      <div class="gdp-detail-head">
        <div><h3>Details & Verknüpfungen</h3><div class="gdp-detail-sub">${e(record.__caseLabel||'')} · zuletzt geändert ${e(formatTime(record.updatedAt||record.createdAt))}</div></div>
        <div class="gdp-inline-actions">
          <button class="gdp-icon-btn" title="${reportSelected?'Aus der Dokumentübernahme abwählen':'In passende Felder aller Dokumente übernehmen'}" onclick="window.__goalDecisionPlanning.toggleReport('${js(record.id)}')" ${active?'':'disabled'}>${icon('report')}</button>
          <button class="gdp-icon-btn" title="Bearbeiten" onclick="window.__goalDecisionPlanning.edit('${js(record.type)}','${js(record.id)}')" ${active?'':'disabled'}>${icon('edit')}</button>
          <button class="gdp-icon-btn" title="Duplizieren" onclick="window.__goalDecisionPlanning.duplicate('${js(record.id)}')" ${active?'':'disabled'}>${icon('copy')}</button>
          <button class="gdp-icon-btn" title="Löschen" onclick="window.__goalDecisionPlanning.remove('${js(record.id)}')" ${active?'':'disabled'}>${icon('trash')}</button>
        </div>
      </div>
      <section class="gdp-section"><h4 class="gdp-section-title">Inhalt</h4><div class="gdp-detail-text">${e(record.statement||record.description||'Noch kein Inhalt erfasst.')}</div></section>
      <section class="gdp-section"><div class="gdp-grid-2">
        ${fieldBox('Lebensbereich',record.area||'Nicht zugeordnet')}${fieldBox(labels.priority,record.priority||'Normal')}
        ${fieldBox(labels.targetDate,deDate(record.targetDate))}${fieldBox(labels.reviewDate,deDate(record.reviewDate))}
        ${fieldBox(labels.responsible,record.responsible||'Nicht festgelegt')}${fieldBox(labels.source,record.source||'Manuell erfasst')}
      </div></section>
      ${record.type==='goal'?`<section class="gdp-section"><h4 class="gdp-section-title">S.M.A.R.T. formuliertes Ziel</h4><div class="gdp-detail-text">${e(smart.formulation||record.description||'Noch nicht SMART formuliert.')}</div><div class="gdp-grid-2" style="margin-top:8px">${fieldBox('Spezifisch',smart.specific)}${fieldBox('Messbar',smart.measurable)}${fieldBox('Attraktiv',smart.attractive)}${fieldBox('Realistisch',smart.realistic)}${fieldBox('Terminiert',smart.timeBound)}</div><div style="margin-top:10px"><div class="gdp-progress"><i style="width:${pct}%"></i></div><div class="gdp-detail-sub">${pct}% Fortschritt</div></div></section>`:''}
      ${record.type==='decision'?`<section class="gdp-section"><h4 class="gdp-section-title">Entscheidungsdokumentation</h4><div class="gdp-grid-2">${fieldBox('Entscheidungsfrage',decision.question)}${fieldBox('Ergebnis',decision.result)}${fieldBox('Geäußerter Wille',decision.will)}${fieldBox('Unterstützung',decision.support)}</div>${decision.reasoning?`<div class="gdp-detail-text" style="margin-top:9px"><strong>Begründung:</strong><br>${e(decision.reasoning)}</div>`:''}</section>`:''}
      ${arr(record.links).filter(link=>LINK_MODULES.some(([module])=>module===link.module)).length?`<section class="gdp-section"><h4 class="gdp-section-title">Schnellzugriffe zu Modulen</h4><div class="gdp-detail-sub" style="margin:0 0 7px">Diese Schaltflächen öffnen die verknüpften Arbeitsbereiche. Es wurden keine Daten dorthin kopiert.</div><div class="gdp-inline-actions">${arr(record.links).filter(link=>LINK_MODULES.some(([module])=>module===link.module)).map(link=>`<button class="gdp-btn small ghost" type="button" onclick="window.__goalDecisionPlanning.openModule('${js(link.module)}')">${e(link.label||link.module)}</button>`).join('')}</div></section>`:''}
      <section class="gdp-section"><h4 class="gdp-section-title">Weiterarbeiten</h4><div class="gdp-linked-actions">
        <div class="gdp-linked-action-row primary">
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','calendar')" ${active?'':'disabled'}>${icon('calendar')} Termin aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','task')" ${active?'':'disabled'}>${icon('task')} Aufgabe aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','deadline')" ${active?'':'disabled'}>${icon('clock')} Frist aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','followup')" ${active?'':'disabled'}>${icon('link')} Wiedervorlage aus Eintrag anlegen</button>
        </div>
        <div class="gdp-linked-action-row secondary">
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','approval')" ${active?'':'disabled'}>${icon('badge')} Genehmigung aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.chooseLinkedAction('${js(record.id)}','health')" ${active?'':'disabled'}>${icon('health')} Gesundheit aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.chooseLinkedAction('${js(record.id)}','subsistence')" ${active?'':'disabled'}>${icon('euro')} Lebensunterhalt aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','asset')" ${active?'':'disabled'}>${icon('asset')} Vermögen aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','debt')" ${active?'':'disabled'}>${icon('debt')} Schulden aus Eintrag anlegen</button>
          <button class="gdp-btn small ghost" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(record.id)}','contacts')" ${active?'':'disabled'}>${icon('user')} Kontakt aus Eintrag anlegen</button>
        </div>
      </div></section>
      <section class="gdp-section"><h4 class="gdp-section-title">Änderungsverlauf</h4><div class="gdp-timeline">${arr(record.history).length?arr(record.history).slice().reverse().map(item=>`<div class="gdp-history"><strong>${e(item.action||'Geändert')}</strong><br>${e(formatTime(item.at))}${item.note?` · ${e(item.note)}`:''}</div>`).join(''):'<div class="gdp-history">Bei der nächsten Änderung wird hier ein Verlauf angelegt.</div>'}</div></section>
    </div>`;
  }
  function fieldBox(label,value){return `<div class="gdp-field-box"><span>${e(label)}</span><strong>${e(value||'—')}</strong></div>`}
  function render(options){if(gdpMobileRender(options))return;
    options=options||{};
    const body=q('modalBody');if(!body)return;
    const all=rows(),filtered=filteredRows();
    body.innerHTML=`<div class="gdp-shell">
      <header class="gdp-header"><div class="gdp-brand"><span class="gdp-brand-logo">${icon('target')}</span><div><h2>Wünsche, Ziele & Entscheidungsplanung</h2><p>Persönlichen Willen nachvollziehbar erfassen, Unterstützung planen und Entscheidungen begründet dokumentieren.</p></div></div><div class="gdp-actions">
        <button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.exportPdf()">${icon('pdf')}<span>PDF</span></button>
        <button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.reportFiltered()" title="Alle Einträge in passende Felder aller Dokumente übernehmen">${icon('report')}<span>In Bericht</span></button>
        
        <input id="gdpDocumentAnalysisInput" type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.rtf,.doc,.docx,.docm,.odt,.xls,.xlsx,.xlsm,.ods,.ppt,.pptx,.odp,.csv,.json,.xml,.html,.htm,.eml" onchange="window.__goalDecisionPlanning.analyzeDocument(this.files);this.value=''">
        <button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.pickDocument()" ${editableContext()?'':'disabled'} title="Wünsche, Ziele, Bedarfe, Maßnahmen, Prüfungen oder Entscheidungen aus einem Dokument erkennen">${icon('scan')}<span>Aus Dokument erkennen</span></button>
        <button class="gdp-btn primary" type="button" onclick="window.__goalDecisionPlanning.edit('goal')" ${editableContext()?'':'disabled'}>${icon('plus')}<span>Neuer Eintrag</span></button>
      </div></header>
      <main class="gdp-main">${leftHtml(all)}<section class="gdp-workspace">${toolbarHtml(filtered.length)}<div class="gdp-content"><div class="gdp-records">${filtered.length?filtered.map(recordCard).join(''):`<div class="gdp-empty">Keine passenden Einträge. Über „Neuer Eintrag“ können Wünsche, Ziele, Bedarfe, Maßnahmen, Prüfungen und Entscheidungen erfasst werden.</div>`}</div></div></section></main>
      <footer class="gdp-footer"><div class="gdp-footer-actions"><button class="gdp-btn ghost" onclick="window.__goalDecisionPlanning.resetFilters()">${icon('filter')} Filter zurücksetzen</button><button class="gdp-btn" onclick="closeModal()">Schließen</button></div></footer>
    </div>`;
    if(options.focusSearch)setTimeout(()=>{const input=q('gdpSearch');if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length)}},0);
  }
  function formValue(id){return text(q(id)&&q(id).value)}
  function autoGrowTextarea(node,initial){
    if(!node)return;
    const minimum=Number(node.dataset.minHeight)||108;
    const current=initial?minimum:Math.max(minimum,node.offsetHeight||minimum);
    node.style.height='auto';
    node.style.height=`${Math.max(current,node.scrollHeight||minimum)}px`;
  }
  function initializeEditorTextareas(){
    document.querySelectorAll('#gdpOverlay textarea.gdp-autogrow').forEach(node=>autoGrowTextarea(node,true));
  }
  function editorHtml(type,record,prefill){
    const base=record||{},draft=prefill||{},r={...base,...draft},info=TYPE_INFO[type]||TYPE_INFO.goal,copy=editorCopy(type),smart=r.smart||{},decision=r.decision||{},isGoal=type==='goal',isDecision=type==='decision';
    const title=Object.prototype.hasOwnProperty.call(draft,'title')?draft.title:(base.title||'');
    const description=Object.prototype.hasOwnProperty.call(draft,'description')?draft.description:(base.statement||base.description||'');
    const linked=new Set(arr(r.links).map(link=>link.module));
    const autoLinked=new Set(!record&&!linked.size?(AREA_LINK_DEFAULTS[r.area]||[]):[]);
    return `<div class="gdp-overlay" id="gdpOverlay"><div class="gdp-dialog wide" data-record-id="${e(r.id||'')}" data-record-type="${e(type)}">
      <div class="gdp-dialog-head"><h3>${info.label} ${r.id?'bearbeiten':'erfassen'}</h3><button class="gdp-icon-btn" type="button" onclick="window.__goalDecisionPlanning.closeOverlay()">${icon('close')}</button></div>
      <div class="gdp-dialog-body"><div class="gdp-form-grid">
        <div class="gdp-form-field"><label class="gdp-label">Art</label><select id="gdpFormType" class="gdp-select" onchange="window.__goalDecisionPlanning.changeEditorType(this.value)">${ENTRY_TYPES.map(id=>`<option value="${id}" ${type===id?'selected':''}>${e(TYPE_INFO[id].label)}</option>`).join('')}</select></div>
        <div class="gdp-form-field"><label class="gdp-label">${e(copy.title)}</label><input id="gdpFormTitle" class="gdp-input" value="${e(title)}" placeholder="${e(copy.titlePlaceholder)}"></div>
        <div class="gdp-form-field"><label class="gdp-label">Lebensbereich</label><select id="gdpFormArea" class="gdp-select" onchange="window.__goalDecisionPlanning.suggestLinksForArea(this.value)"><option value="">Nicht zugeordnet</option>${areaOptions().map(v=>`<option ${r.area===v?'selected':''}>${e(v)}</option>`).join('')}</select></div>
        <div class="gdp-form-field"><label class="gdp-label">Status</label><select id="gdpFormStatus" class="gdp-select">${statusOptions().map(v=>`<option ${r.status===v||(!r.status&&v==='Offen')?'selected':''}>${e(v)}</option>`).join('')}</select></div>
        <div class="gdp-form-span gdp-form-field"><label class="gdp-label">${e(copy.description)}</label><textarea id="gdpFormDescription" class="gdp-textarea gdp-autogrow" data-min-height="108" oninput="window.__goalDecisionPlanning.autoGrowTextarea(this)" placeholder="${e(copy.descriptionPlaceholder)}">${e(description)}</textarea></div>
        <div class="gdp-form-field"><label class="gdp-label">${e(copy.priority)}</label><select id="gdpFormPriority" class="gdp-select">${priorityOptions().map(v=>`<option ${r.priority===v||(!r.priority&&v==='Normal')?'selected':''}>${e(v)}</option>`).join('')}</select></div>
        <div class="gdp-form-field"><label class="gdp-label">${e(copy.responsible)}</label><input id="gdpFormResponsible" class="gdp-input" value="${e(r.responsible||'')}" placeholder="Person oder Stelle"></div>
        <div class="gdp-form-field"><label class="gdp-label">${e(copy.targetDate)}</label><input id="gdpFormTargetDate" type="date" class="gdp-input" value="${e(isoDate(r.targetDate))}"></div>
        <div class="gdp-form-field"><label class="gdp-label">${e(copy.reviewDate)}</label><input id="gdpFormReviewDate" type="date" class="gdp-input" value="${e(isoDate(r.reviewDate))}"></div>
        <div class="gdp-form-field"><label class="gdp-label">${e(copy.source)}</label><input id="gdpFormSource" class="gdp-input" value="${e(r.source||'')}" placeholder="${e(copy.sourcePlaceholder)}"></div>
        <div class="gdp-form-field"><label class="gdp-label">${e(copy.progress)}</label><input id="gdpFormProgress" type="number" min="0" max="100" class="gdp-input" value="${e(r.progress==null?0:r.progress)}"></div>
        <div class="gdp-form-span"><div class="gdp-focus-choice"><label><input id="gdpFormFavorite" type="checkbox" ${r.favorite?'checked':''}> Als Favorit / besonders wichtig markieren</label><span>Wird links in der Fokusliste hervorgehoben.</span></div></div>
        <div class="gdp-form-span gdp-form-field"><label class="gdp-label">Berichtsnotiz zu Zielen und Maßnahmen</label><textarea id="gdpFormReportNote" class="gdp-textarea gdp-autogrow" data-min-height="58" oninput="window.__goalDecisionPlanning.autoGrowTextarea(this)" placeholder="Nur diese geprüfte Zusammenfassung wird als Bemerkung in den Anfangsbericht übernommen.">${e(r.reportNote||'')}</textarea></div>
        <div class="gdp-form-span gdp-module-links-panel">
          <div class="gdp-module-links-head"><span class="gdp-module-links-icon">${icon('link')}</span><div>
            <span class="gdp-module-links-title">Schnellzugriffe am Eintrag anzeigen</span>
            <p class="gdp-module-links-help">Ausgewählte Module erscheinen nach dem Speichern als Schaltflächen in den Eintragsdetails. Es werden keine Daten kopiert und keine Aufgabe, Frist, Genehmigung oder sonstige Eintragung angelegt.</p>
            <p id="gdpModuleLinksHint" class="gdp-module-links-help" aria-live="polite">${r.area&&autoLinked.size?`Für „${e(r.area)}“ sinnvoll vorausgewählt. Die Auswahl bleibt frei änderbar.`:'Die Auswahl des Lebensbereichs schlägt passende Schnellzugriffe vor.'}</p>
          </div></div>
          <div class="gdp-module-link-grid">${LINK_MODULES.map(([module,label])=>`<label class="gdp-module-link-choice" title="${e(label)} später direkt aus diesem Eintrag öffnen"><input class="gdpLinkChoice" type="checkbox" value="${e(module)}" data-label="${e(label)}" data-auto-selected="${autoLinked.has(module)?'1':'0'}" onchange="window.__goalDecisionPlanning.markLinkManual(this)" ${linked.has(module)||autoLinked.has(module)?'checked':''}><span>${e(label)}</span></label>`).join('')}</div>
        </div>
        ${isGoal?`<div class="gdp-form-span"><div class="gdp-ai-note">Der SMART-Assistent strukturiert ausschließlich Ihre Angaben. Er ergänzt keine Diagnosen, Wünsche, Tatsachen oder Einwilligungen.</div><div class="gdp-inline-actions" style="margin-top:8px"><button class="gdp-btn primary small" type="button" onclick="window.__goalDecisionPlanning.runSmart()">${icon('sparkles')} Mit KI SMART formulieren</button><span id="gdpSmartStatus" class="gdp-detail-sub"></span></div><div id="gdpSmartResult"></div></div>
          <div class="gdp-form-span"><label class="gdp-label">SMART-Gesamtformulierung</label><textarea id="gdpSmartFormulation" class="gdp-textarea">${e(smart.formulation||'')}</textarea></div>
          ${smartField('Spezifisch','gdpSmartSpecific',smart.specific)}${smartField('Messbar','gdpSmartMeasurable',smart.measurable)}${smartField('Attraktiv','gdpSmartAttractive',smart.attractive)}${smartField('Realistisch','gdpSmartRealistic',smart.realistic)}${smartField('Terminiert','gdpSmartTimeBound',smart.timeBound)}`:''}
        ${isDecision?`<div class="gdp-form-span"><h4 class="gdp-section-title">Unterstützte Entscheidungsfindung</h4></div>
          <div class="gdp-form-span"><div class="gdp-ai-note">Der KI-Assistent strukturiert ausschließlich Ihre Angaben. Er trifft keine Entscheidung und ergänzt keinen Willen, keine Optionen, Tatsachen, Ergebnisse oder Einwilligungen.</div><div class="gdp-inline-actions" style="margin-top:8px"><button class="gdp-btn primary small" type="button" onclick="window.__goalDecisionPlanning.runDecisionAI()">${icon('sparkles')} Mit KI Entscheidungsfindung ausfüllen</button><span id="gdpDecisionAiStatus" class="gdp-detail-sub"></span></div><div id="gdpDecisionAiResult"></div></div>
          ${decisionField('Entscheidungsfrage','gdpDecisionQuestion',decision.question)}${decisionField('Geäußerter Wille','gdpDecisionWill',decision.will)}
          ${decisionField('Erörterte Optionen','gdpDecisionOptions',decision.options)}${decisionField('Erforderliche Unterstützung','gdpDecisionSupport',decision.support)}
          ${decisionField('Ergebnis','gdpDecisionResult',decision.result)}${decisionField('Begründung','gdpDecisionReasoning',decision.reasoning)}`:''}
      </div></div>
      <div class="gdp-dialog-foot"><button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.closeOverlay()">Abbrechen</button><button class="gdp-btn primary" type="button" onclick="window.__goalDecisionPlanning.saveEditor()">${icon('check')} Speichern</button></div>
    </div></div>`;
  }
  function smartField(label,id,value){return `<div class="gdp-form-field"><label class="gdp-label">${label}</label><textarea id="${id}" class="gdp-textarea gdp-autogrow" data-min-height="58" oninput="window.__goalDecisionPlanning.autoGrowTextarea(this)">${e(value||'')}</textarea></div>`}
  function decisionField(label,id,value){return `<div class="gdp-form-field"><label class="gdp-label">${label}</label><textarea id="${id}" class="gdp-textarea gdp-autogrow" data-min-height="58" oninput="window.__goalDecisionPlanning.autoGrowTextarea(this)">${e(value||'')}</textarea></div>`}
  function showEditor(type,id,prefill){
    const ctx=editableContext();if(!ctx){toastSafe('Zum Bearbeiten bitte einen einzelnen, aktiv geladenen Fall auswählen.');return}
    const record=id?activeRecord(id):null;
    const shell=document.querySelector('.gdp-shell');if(!shell)return;
    shell.insertAdjacentHTML('beforeend',editorHtml(type||record&&record.type||'goal',record,prefill));gdpMobileEditor();
    setTimeout(()=>{initializeEditorTextareas();q('gdpFormTitle')&&q('gdpFormTitle').focus()},0);
  }
  function markLinkManual(input){
    if(input)input.dataset.autoSelected='0';
  }
  function suggestLinksForArea(area){
    const recommended=new Set(AREA_LINK_DEFAULTS[area]||[]);
    document.querySelectorAll('#gdpOverlay .gdpLinkChoice').forEach(input=>{
      if(input.dataset.autoSelected==='1'){
        input.checked=false;
        input.dataset.autoSelected='0';
      }
      if(recommended.has(input.value)&&!input.checked){
        input.checked=true;
        input.dataset.autoSelected='1';
      }
    });
    const hint=q('gdpModuleLinksHint');
    if(hint)hint.textContent=recommended.size
      ?`Für „${area}“ sinnvoll vorausgewählt. Manuell gesetzte Häkchen bleiben erhalten.`
      :'Keine automatische Vorauswahl. Die Schnellzugriffe können frei gewählt werden.';
  }
  function collectEditor(){
    const dialog=document.querySelector('#gdpOverlay .gdp-dialog'),id=dialog&&dialog.dataset.recordId||'',type=formValue('gdpFormType')||'goal';
    const prior=id?activeRecord(id):null,now=new Date().toISOString();
    const links=[...document.querySelectorAll('#gdpOverlay .gdpLinkChoice:checked')].map(input=>({module:input.value,label:input.dataset.label||input.value}));
    const record={
      ...(prior||{}),id:id||uid(),type,title:formValue('gdpFormTitle'),description:formValue('gdpFormDescription'),
      statement:type==='wish'?formValue('gdpFormDescription'):'',
      area:formValue('gdpFormArea'),status:formValue('gdpFormStatus')||'Offen',priority:formValue('gdpFormPriority')||'Normal',
      responsible:formValue('gdpFormResponsible'),targetDate:formValue('gdpFormTargetDate'),reviewDate:formValue('gdpFormReviewDate'),
      source:formValue('gdpFormSource'),progress:Math.max(0,Math.min(100,Number(formValue('gdpFormProgress'))||0)),
      favorite:Boolean(q('gdpFormFavorite')&&q('gdpFormFavorite').checked),
      reportNote:formValue('gdpFormReportNote'),
      updatedAt:now,createdAt:prior&&prior.createdAt||now,parentId:prior&&prior.parentId||dialog&&dialog.dataset.parentId||'',
      links,history:arr(prior&&prior.history).slice()
    };
    if(type==='goal')record.smart={formulation:formValue('gdpSmartFormulation'),specific:formValue('gdpSmartSpecific'),measurable:formValue('gdpSmartMeasurable'),attractive:formValue('gdpSmartAttractive'),realistic:formValue('gdpSmartRealistic'),timeBound:formValue('gdpSmartTimeBound')};
    else delete record.smart;
    if(type==='decision')record.decision={question:formValue('gdpDecisionQuestion'),will:formValue('gdpDecisionWill'),options:formValue('gdpDecisionOptions'),support:formValue('gdpDecisionSupport'),result:formValue('gdpDecisionResult'),reasoning:formValue('gdpDecisionReasoning'),decisionDate:prior&&prior.decision&&prior.decision.decisionDate||today()};
    else delete record.decision;
    record.history.push({at:now,action:prior?'Eintrag geändert':'Eintrag angelegt',note:record.status});
    return record;
  }
  function registerPrompt(){
    const id='planning.smart',decisionId='planning.decision',extractId='planning.document.extract';
    window.AI_PROMPT_DEFAULTS=window.AI_PROMPT_DEFAULTS||{};
    window.AI_PROMPT_DEFAULTS[id]=`Du unterstützt bei der Formulierung eines S.M.A.R.T.-Ziels in der rechtlichen Betreuung.
Nutze ausschließlich die übermittelten Angaben. Ergänze keine Tatsachen, Diagnosen, Wünsche, Einwilligungen, Fristen oder Bewertungen.
Bewahre den geäußerten Willen und kennzeichne fehlende Informationen in dem jeweiligen Feld mit "Noch zu klären".
Formuliere sachlich, respektvoll und handlungsorientiert. Gib ausschließlich das verlangte JSON-Objekt zurück.`;
    window.AI_PROMPT_DEFAULTS[decisionId]=`Du unterstützt einen rechtlichen Betreuer dabei, eine bereits beschriebene unterstützte Entscheidungsfindung nachvollziehbar zu strukturieren.

Nutze ausschließlich die übermittelten Angaben. Triff keine Entscheidung für die betroffene Person und ergänze keine Tatsachen, Diagnosen, Wünsche, Einwilligungen, Optionen, Ergebnisse oder Begründungen.
Trenne die Inhalte fachlich sauber:
- question: die konkrete, neutral formulierte Entscheidungsfrage.
- will: der ausdrücklich geäußerte Wille der betroffenen Person, möglichst nah an ihrem Wortlaut und klar von Einschätzungen Dritter getrennt.
- options: ausschließlich tatsächlich erörterte Handlungsoptionen einschließlich ausdrücklich genannter Vor- und Nachteile.
- support: tatsächlich erforderliche oder geleistete Unterstützung, damit die Person die Entscheidung verstehen, abwägen oder mitteilen kann.
- result: nur eine ausdrücklich dokumentierte Entscheidung oder ein ausdrücklich dokumentierter Zwischenstand.
- reasoning: nur ausdrücklich dokumentierte Gründe, Abwägungen und maßgebliche Gesichtspunkte.

Wenn eine Angabe nicht vorliegt, gib für das betreffende Feld eine leere Zeichenfolge zurück. Löse Widersprüche oder Unsicherheiten nicht durch Vermutungen auf. Formuliere sachlich, respektvoll, verständlich und ohne rechtliche oder medizinische Neubewertung.
Gib ausschließlich das verlangte JSON-Objekt zurück.`;
    window.AI_PROMPT_DEFAULTS[extractId]=`Du analysierst ein vom Nutzer ausgewähltes Dokument für das Modul "Bedarfe & Wille" einer Software für die rechtliche Betreuung.

Erkenne ausschließlich Inhalte, die im Dokument ausdrücklich belegt oder unmittelbar und eindeutig daraus ableitbar sind:
- Wunsch: geäußerter Wille, Vorliebe oder persönliche Präferenz ohne zwingend festgelegtes Umsetzungsziel.
- Ziel: konkret angestrebter zukünftiger Zustand.
- Bedarf: notwendige Unterstützung, Versorgung oder Rahmenbedingung.
- Prüfung: offene Frage oder Sachlage, die fachlich, rechtlich oder praktisch geprüft werden muss.
- Entscheidung: dokumentierte anstehende oder getroffene Entscheidung mit Anlass, Ergebnis oder Begründung.

Regeln:
- Erfinde keine Tatsachen, Diagnosen, Wünsche, Einwilligungen, Termine, Zuständigkeiten oder Entscheidungen.
- Bewahre bei geäußertem Willen möglichst den Wortlaut und die Perspektive der betroffenen Person.
- Bei Widersprüchen, erheblicher Unsicherheit oder nur lose angedeuteten Inhalten: als Prüfung einordnen oder weglassen.
- Fehlende Angaben bleiben als leere Zeichenfolge leer. Verwende keine erfundenen Platzhalter.
- Nenne für jeden Fund eine kurze Fundstelle oder Belegpassage in sourceReference.
- Gib höchstens acht voneinander unterscheidbare, fachlich relevante Funde zurück.
- Das Ergebnis wird nicht automatisch gespeichert, sondern dem Nutzer als bearbeitbarer Entwurf vorgelegt.
- Gib ausschließlich das verlangte JSON-Objekt zurück.`;
    window.AI_PROMPT_LIBRARY=window.AI_PROMPT_LIBRARY||[];
    if(!window.AI_PROMPT_LIBRARY.some(item=>item.id===id))window.AI_PROMPT_LIBRARY.push({
      id,group:'Bedarfe & Wille',name:'SMART-Ziel formulieren',
      where:'Fallakte → Bedarfe & Wille → SMART-Assistent',
      func:'Strukturiert Stichpunkte zu einem S.M.A.R.T.-Ziel, ohne neue Tatsachen zu ergänzen.',
      model:'Gewähltes KI-Modell'
    });
    if(!window.AI_PROMPT_LIBRARY.some(item=>item.id===decisionId))window.AI_PROMPT_LIBRARY.push({
      id:decisionId,group:'Bedarfe & Wille',name:'Unterstützte Entscheidungsfindung strukturieren',
      where:'Fallakte → Bedarfe & Wille → Unterstützte Entscheidungsfindung',
      func:'Strukturiert Entscheidungsfrage, geäußerten Willen, erörterte Optionen, Unterstützung, Ergebnis und Begründung, ohne eine Entscheidung zu treffen.',
      model:'Gewähltes KI-Modell'
    });
    if(!window.AI_PROMPT_LIBRARY.some(item=>item.id===extractId))window.AI_PROMPT_LIBRARY.push({
      id:extractId,group:'Bedarfe & Wille',name:'Einträge aus Dokument erkennen',
      where:'Fallakte → Bedarfe & Wille → Aus Dokument erkennen',
      func:'Erkennt belegte Wünsche, Ziele, Bedarfe, Maßnahmen, Prüfaufträge und Entscheidungen und erstellt prüfbare Formularentwürfe.',
      model:'Gewähltes KI-Modell'
    });
  }
  function documentAnalysisSchema(){
    const stringField={type:'string'};
    const decision={
      type:'object',additionalProperties:false,
      required:['question','will','options','support','result','reasoning'],
      properties:{
        question:stringField,will:stringField,options:stringField,
        support:stringField,result:stringField,reasoning:stringField
      }
    };
    const entry={
      type:'object',additionalProperties:false,
      required:['type','title','description','area','priority','responsible','targetDate','reviewDate','sourceReference','confidence','decision'],
      properties:{
        type:{type:'string',enum:ENTRY_TYPES},
        title:stringField,description:stringField,
        area:{type:'string',enum:['',...areaOptions()]},
        priority:{type:'string',enum:priorityOptions()},
        responsible:stringField,targetDate:stringField,reviewDate:stringField,
        sourceReference:stringField,confidence:{type:'number'},decision
      }
    };
    return {
      type:'object',additionalProperties:false,required:['summary','entries'],
      properties:{summary:stringField,entries:{type:'array',items:entry}}
    };
  }
  function normalizeAnalysisEntry(item){
    if(!item||!ENTRY_TYPES.includes(String(item.type||'')))return null;
    const title=text(item.title).trim(),description=text(item.description).trim();
    if(!title||!description)return null;
    let confidence=Number(item.confidence);
    if(!Number.isFinite(confidence))confidence=0;
    if(confidence>1)confidence/=100;
    confidence=Math.max(0,Math.min(1,confidence));
    const allowedAreas=areaOptions(),allowedPriorities=priorityOptions();
    const area=allowedAreas.includes(text(item.area))?text(item.area):'';
    const priority=allowedPriorities.includes(text(item.priority))
      ?text(item.priority)
      :(allowedPriorities.includes('Normal')?'Normal':allowedPriorities[0]||'Normal');
    const decision=item.decision||{};
    return {
      type:String(item.type),title,description,area,priority,
      responsible:text(item.responsible).trim(),
      targetDate:isoDate(item.targetDate),reviewDate:isoDate(item.reviewDate),
      sourceReference:text(item.sourceReference).trim(),confidence,
      decision:{
        question:text(decision.question).trim(),will:text(decision.will).trim(),
        options:text(decision.options).trim(),support:text(decision.support).trim(),
        result:text(decision.result).trim(),reasoning:text(decision.reasoning).trim()
      }
    };
  }
  function analysisConfidenceLabel(value){
    const percent=Math.round(Math.max(0,Math.min(1,Number(value)||0))*100);
    return percent>=80?`hohe Sicherheit (${percent} %)`:percent>=55?`prüfen (${percent} %)`:`unsicher (${percent} %)`;
  }
  function analysisFileSize(size){
    if(typeof aiHumanBytesV45==='function')return aiHumanBytesV45(size);
    const bytes=Number(size)||0;
    return bytes<1024?`${bytes} B`:bytes<1048576?`${Math.round(bytes/1024)} KB`:`${(bytes/1048576).toFixed(1)} MB`;
  }
  function showDocumentAnalysisLoading(file){
    q('gdpOverlay')?.remove();
    const shell=document.querySelector('.gdp-shell');if(!shell)return;
    shell.insertAdjacentHTML('beforeend',`<div class="gdp-overlay" id="gdpOverlay"><div class="gdp-dialog">
      <div class="gdp-dialog-head"><h3>Dokument auswerten</h3><button class="gdp-icon-btn" type="button" onclick="window.__goalDecisionPlanning.closeOverlay()">${icon('close')}</button></div>
      <div class="gdp-dialog-body"><div class="gdp-analysis-loading"><span class="gdp-spinner"></span><div><strong>${e(file.name)}</strong> wird gelesen und fachlich eingeordnet.</div><div class="gdp-detail-sub" style="margin-top:6px">Es wird noch nichts gespeichert.</div></div></div>
    </div></div>`);
  }
  function renderDocumentAnalysisResults(){
    q('gdpOverlay')?.remove();
    const shell=document.querySelector('.gdp-shell');if(!shell)return;
    const file=S.analysisFile||{},entries=arr(S.analysisEntries);
    const list=entries.length?`<div class="gdp-analysis-list">${entries.map((item,index)=>{
      const info=TYPE_INFO[item.type]||TYPE_INFO.review;
      return `<article class="gdp-analysis-item">
        ${typeIcon(item.type)}
        <div>
          <h4>${e(item.title)}</h4>
          <p>${e(item.description)}</p>
          ${item.sourceReference?`<div class="gdp-analysis-evidence"><strong>Fundstelle:</strong> ${e(item.sourceReference)}</div>`:''}
          <div class="gdp-analysis-meta">
            <span class="gdp-tag">${e(info.label)}</span>
            ${item.area?`<span class="gdp-tag">${e(item.area)}</span>`:''}
            <span class="gdp-tag">${e(analysisConfidenceLabel(item.confidence))}</span>
          </div>
        </div>
        <button class="gdp-btn small ghost gdp-analysis-action" type="button" onclick="window.__goalDecisionPlanning.applyDetected(${index})">${icon('inspect')} Im Formular prüfen</button>
      </article>`;
    }).join('')}</div>`:`<div class="gdp-empty"><strong>Keine ausreichend belegten Einträge erkannt.</strong><br>Das Dokument enthält möglicherweise keine eindeutigen Wünsche, Ziele, Bedarfe, Maßnahmen, Prüfaufträge oder Entscheidungen.</div>`;
    shell.insertAdjacentHTML('beforeend',`<div class="gdp-overlay" id="gdpOverlay"><div class="gdp-dialog">
      <div class="gdp-dialog-head"><h3>Erkannte Einträge prüfen</h3><button class="gdp-icon-btn" type="button" onclick="window.__goalDecisionPlanning.closeOverlay()">${icon('close')}</button></div>
      <div class="gdp-dialog-body">
        <div class="gdp-analysis-file">${icon('scan')}<div><strong>${e(file.name||'Dokument')}</strong><div class="gdp-detail-sub">${e(analysisFileSize(file.size))}${file.mime?` · ${e(file.mime)}`:''}</div></div></div>
        ${S.analysisSummary?`<p class="gdp-analysis-summary">${e(S.analysisSummary)}</p>`:''}
        ${list}
        <div class="gdp-analysis-warning"><strong>Prüfschritt:</strong> Die KI hat nur Formularentwürfe vorbereitet. Erst nach Ihrer fachlichen Prüfung und einem Klick auf „Speichern“ wird ein Eintrag angelegt.</div>
      </div>
      <div class="gdp-dialog-foot"><button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.pickDocument()">${icon('scan')} Andere Datei</button><button class="gdp-btn" type="button" onclick="window.__goalDecisionPlanning.closeOverlay()">Schließen</button></div>
    </div></div>`);
  }
  function pickDocument(){
    if(!editableContext()){toastSafe('Bitte einen aktiv geladenen Einzelfall auswählen.');return}
    const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;
    if(!cfg||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(cfg.provider)){
      toastSafe('Bitte zuerst den KI-Zugang in den Einstellungen prüfen.');
      if(typeof showAISettings==='function')showAISettings();
      return;
    }
    q('gdpDocumentAnalysisInput')?.click();
  }
  async function analyzeDocument(fileList){
    const file=fileList&&fileList[0];if(!file)return;
    if(!editableContext()){toastSafe('Bitte einen aktiv geladenen Einzelfall auswählen.');return}
    const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;
    if(!cfg||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(cfg.provider)){
      toastSafe('Bitte zuerst den KI-Zugang in den Einstellungen prüfen.');return;
    }
    const toastId='planning-document-analysis';
    showDocumentAnalysisLoading(file);
    try{window.__workToast&&window.__workToast.start(toastId,{title:'KI: Bedarfe & Wille',message:'Dokument wird gelesen …',progress:.08})}catch(_e){}
    try{
      if(typeof aiProcessSupplementalFileV45!=='function')throw new Error('Die Dokumentverarbeitung ist nicht verfügbar.');
      const processed=await aiProcessSupplementalFileV45(file);
      const nativeProvider=['openai','gemini'].includes(String(cfg.provider||'').toLowerCase());
      if(!processed.text&&String(processed.mime||'').startsWith('image/')&&!nativeProvider&&typeof window.accLocalOcrTextV1575==='function'){
        try{
          if(typeof accEnsureLocalOcrV1575==='function')await accEnsureLocalOcrV1575();
          const ocr=await window.accLocalOcrTextV1575(file,{});
          processed.text=text(ocr&&ocr.text).trim();
          if(processed.text)processed.method='Bildtext lokal erkannt';
        }catch(error){console.warn('Lokale Texterkennung für Bedarfe & Wille fehlgeschlagen',error)}
      }
      try{window.__workToast&&window.__workToast.update(toastId,{title:'KI: Bedarfe & Wille',message:'Wünsche, Ziele und Entscheidungen werden eingeordnet …',progress:.48})}catch(_e){}
      const template=typeof window.__aiTpl==='function'?window.__aiTpl('planning.document.extract'):window.AI_PROMPT_DEFAULTS['planning.document.extract'];
      const localContext=typeof aiSupplementalTextContextV45==='function'?aiSupplementalTextContextV45([processed]):text(processed.text);
      const caseContext=editableContext();
      const prompt=`${template}

FALLKONTEXT:
${JSON.stringify({fall:caseContext&&caseContext.label||currentCaseName()},null,2)}

DOKUMENT:
${localContext||`DATEI: ${file.name}\nKein lokaler Textauszug verfügbar. Werte das nativ übermittelte Original aus.`}`;
      if(typeof aiRunOriginalsChoice==='function'){
        await aiRunOriginalsChoice('planningDocument',{bigBlock:true,moduleLabel:'Bedarfe & Wille: Dokument erkennen'});
      }else{
        window.__aiOriginalsOnce=null;
      }
      window.__aiModuleKey='planningDocument';
      const result=await providerCall(prompt,documentAnalysisSchema(),{...cfg,sendOriginalExcel:true},[processed]);
      const output=result&&result.result||result&&result.data||result;
      const values=typeof output==='string'?(typeof parseJSONAnswer==='function'?parseJSONAnswer(output):JSON.parse(output)):output;
      S.analysisEntries=arr(values&&values.entries).map(normalizeAnalysisEntry).filter(Boolean);
      S.analysisSummary=text(values&&values.summary).trim();
      S.analysisFile={name:file.name,size:file.size,mime:file.type||processed.mime||'',method:processed.method||''};
      renderDocumentAnalysisResults();
      try{window.__workToast&&window.__workToast.success(toastId,`${S.analysisEntries.length} prüfbare Einträge erkannt.`,{title:'KI: Bedarfe & Wille'})}catch(_e){}
    }catch(error){
      console.error(error);q('gdpOverlay')?.remove();
      try{window.__workToast&&window.__workToast.error(toastId,'Dokumentanalyse fehlgeschlagen: '+String(error&&error.message||error).slice(0,260),{title:'KI: Bedarfe & Wille'})}catch(_e){}
      toastSafe('Das Dokument konnte nicht ausgewertet werden: '+(error.message||error));
    }
  }
  function applyDetected(index){
    const item=S.analysisEntries[Number(index)];if(!item)return;
    const fileName=S.analysisFile&&S.analysisFile.name||'Dokument';
    const source=`Dokument: ${fileName}${item.sourceReference?` · Fundstelle: ${item.sourceReference}`:''}`;
    const prefill={
      title:item.title,description:item.description,area:item.area,status:'Entwurf',
      priority:item.priority,responsible:item.responsible,targetDate:item.targetDate,
      reviewDate:item.reviewDate,source,progress:0,favorite:false,links:[]
    };
    if(item.type==='decision')prefill.decision=item.decision;
    q('gdpOverlay')?.remove();
    showEditor(item.type,'',prefill);
    const dialog=document.querySelector('#gdpOverlay .gdp-dialog');
    if(dialog)dialog.dataset.analysisIndex=String(index);
  }
  async function runSmart(){
    const status=q('gdpSmartStatus'),description=formValue('gdpFormDescription'),title=formValue('gdpFormTitle');
    if(!description){toastSafe('Bitte zuerst Stichpunkte oder eine Zielbeschreibung eingeben.');return}
    try{
      const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;
      if(!cfg||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(cfg.provider)){
        if(status)status.textContent='KI-Zugang ist noch nicht vollständig eingerichtet.';
        toastSafe('Bitte zuerst den KI-Zugang in den Einstellungen prüfen.');return;
      }
      if(status)status.innerHTML='<span class="gdp-spinner"></span> Formulierung wird erstellt ...';
      const schema={type:'object',additionalProperties:false,required:['formulation','specific','measurable','attractive','realistic','timeBound'],properties:{
        formulation:{type:'string'},specific:{type:'string'},measurable:{type:'string'},attractive:{type:'string'},realistic:{type:'string'},timeBound:{type:'string'}
      }};
      const template=typeof window.__aiTpl==='function'?window.__aiTpl('planning.smart'):window.AI_PROMPT_DEFAULTS['planning.smart'];
      const context={title,description,area:formValue('gdpFormArea'),targetDate:formValue('gdpFormTargetDate'),responsible:formValue('gdpFormResponsible')};
      const result=await providerCall(`${template}\n\nANGABEN:\n${JSON.stringify(context,null,2)}`,schema,cfg,[]);
      const output=result&&result.result||result&&result.data||result;
      const values=typeof output==='string'?JSON.parse(output):output;
      const mapping={gdpSmartFormulation:'formulation',gdpSmartSpecific:'specific',gdpSmartMeasurable:'measurable',gdpSmartAttractive:'attractive',gdpSmartRealistic:'realistic',gdpSmartTimeBound:'timeBound'};
      Object.entries(mapping).forEach(([field,key])=>{if(q(field)){q(field).value=text(values&&values[key]);autoGrowTextarea(q(field),true)}});
      if(status)status.textContent='Vorschlag übernommen. Bitte fachlich prüfen.';
      const resultBox=q('gdpSmartResult');if(resultBox)resultBox.innerHTML='<div class="gdp-ai-result"><h4>KI-Vorschlag eingefügt</h4><div class="gdp-detail-text">Alle Felder bleiben vor dem Speichern bearbeitbar.</div></div>';
    }catch(error){
      console.error(error);if(status)status.textContent='Formulierung fehlgeschlagen.';
      toastSafe('SMART-Formulierung konnte nicht erstellt werden: '+(error.message||error));
    }
  }
  async function runDecisionAI(){
    const status=q('gdpDecisionAiStatus');
    const context={
      title:formValue('gdpFormTitle'),
      description:formValue('gdpFormDescription'),
      area:formValue('gdpFormArea'),
      status:formValue('gdpFormStatus'),
      responsible:formValue('gdpFormResponsible'),
      targetDate:formValue('gdpFormTargetDate'),
      reviewDate:formValue('gdpFormReviewDate'),
      source:formValue('gdpFormSource'),
      decision:{
        question:formValue('gdpDecisionQuestion'),
        will:formValue('gdpDecisionWill'),
        options:formValue('gdpDecisionOptions'),
        support:formValue('gdpDecisionSupport'),
        result:formValue('gdpDecisionResult'),
        reasoning:formValue('gdpDecisionReasoning')
      }
    };
    const hasInput=[context.title,context.description,context.source,...Object.values(context.decision)].some(value=>text(value).trim());
    if(!hasInput){toastSafe('Bitte zuerst Angaben zur Entscheidungsfindung eingeben.');return}
    try{
      const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;
      if(!cfg||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(cfg.provider)){
        if(status)status.textContent='KI-Zugang ist noch nicht vollständig eingerichtet.';
        toastSafe('Bitte zuerst den KI-Zugang in den Einstellungen prüfen.');return;
      }
      if(status)status.innerHTML='<span class="gdp-spinner"></span> Entscheidungsfindung wird strukturiert ...';
      const stringField={type:'string'};
      const schema={
        type:'object',additionalProperties:false,
        required:['question','will','options','support','result','reasoning'],
        properties:{question:stringField,will:stringField,options:stringField,support:stringField,result:stringField,reasoning:stringField}
      };
      const template=typeof window.__aiTpl==='function'?window.__aiTpl('planning.decision'):window.AI_PROMPT_DEFAULTS['planning.decision'];
      const result=await providerCall(`${template}\n\nANGABEN:\n${JSON.stringify(context,null,2)}`,schema,cfg,[]);
      const output=result&&result.result||result&&result.data||result;
      const values=typeof output==='string'?(typeof parseJSONAnswer==='function'?parseJSONAnswer(output):JSON.parse(output)):output;
      const mapping={
        gdpDecisionQuestion:'question',
        gdpDecisionWill:'will',
        gdpDecisionOptions:'options',
        gdpDecisionSupport:'support',
        gdpDecisionResult:'result',
        gdpDecisionReasoning:'reasoning'
      };
      Object.entries(mapping).forEach(([field,key])=>{
        const node=q(field);
        if(!node)return;
        node.value=text(values&&values[key]);
        autoGrowTextarea(node,true);
      });
      if(status)status.textContent='Vorschlag übernommen. Bitte fachlich prüfen.';
      const resultBox=q('gdpDecisionAiResult');
      if(resultBox)resultBox.innerHTML='<div class="gdp-ai-result"><h4>KI-Vorschlag eingefügt</h4><div class="gdp-detail-text">Die Entscheidungsfindung wurde nur strukturiert. Alle Felder bleiben vor dem Speichern bearbeitbar.</div></div>';
    }catch(error){
      console.error(error);
      if(status)status.textContent='Strukturierung fehlgeschlagen.';
      toastSafe('Die Entscheidungsfindung konnte nicht ausgefüllt werden: '+(error.message||error));
    }
  }
  let pendingLinkedAction=null;
  function linkedWait(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
  function linkedDate(value,fallbackDays){
    const direct=isoDate(value);
    if(direct)return direct;
    const date=new Date();
    date.setDate(date.getDate()+Number(fallbackDays||0));
    return date.toISOString().slice(0,10);
  }
  function linkedTypeLabel(record){return (TYPE_INFO[record&&record.type]||{}).label||'Eintrag'}
  function linkedBody(record){
    return text(record&&record.smart&&record.smart.formulation
      ||record&&record.statement
      ||record&&record.description
      ||record&&record.decision&&record.decision.result
      ||'').trim();
  }
  function linkedSource(record){
    return `Quelle: Bedarfe & Wille · ${linkedTypeLabel(record)} „${text(record&&record.title||'Ohne Titel')}“ · Eintrags-ID ${text(record&&record.id||'')}`;
  }
  function setLinkedField(id,value){
    const field=q(id);
    if(!field||value==null)return;
    field.value=String(value);
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function setLinkedCase(id){
    const select=q(id);
    if(!select)return;
    const wanted=currentCaseName().toLowerCase();
    let option=[...select.options].find(item=>text(item.value||item.textContent).toLowerCase()===wanted)
      ||[...select.options].find(item=>text(item.value||item.textContent).toLowerCase().includes(wanted));
    if(!option){
      option=new Option(currentCaseName(),currentCaseName());
      select.add(option);
    }
    select.value=option.value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function chooseLinkedAction(id,kind){
    const record=activeRecord(id);
    if(!record){toastSafe('Eintrag nicht gefunden.');return}
    const choices={
      health:[
        {kind:'health:appointments',icon:'calendar',label:'Behandlung oder Termin',hint:'Termin, Anlass und Notiz in Gesundheit anlegen'},
        {kind:'health:diagnoses',icon:'health',label:'Diagnose oder Erkrankung',hint:'Gesundheitlichen Befund zur Prüfung anlegen'},
        {kind:'health:medications',icon:'document',label:'Medikation',hint:'Medikament und Einnahmehinweis anlegen'},
        {kind:'health:doctors',icon:'user',label:'Behandler oder Praxis',hint:'Behandlerkontakt in Gesundheit anlegen'}
      ],
      subsistence:[
        {kind:'subsistence:income',icon:'euro',label:'Einnahme',hint:'Leistung oder laufende Einnahme anlegen'},
        {kind:'subsistence:expenses',icon:'euro',label:'Ausgabe',hint:'Bedarf oder laufende Ausgabe anlegen'}
      ]
    }[kind];
    if(!choices)return;
    const shell=document.querySelector('.gdp-shell');if(!shell)return;
    q('gdpOverlay')?.remove();
    const title=kind==='health'?'Gesundheitseintrag auswählen':'Eintrag für Lebensunterhalt auswählen';
    shell.insertAdjacentHTML('beforeend',`<div class="gdp-overlay" id="gdpOverlay"><div class="gdp-dialog compact" role="dialog" aria-modal="true" aria-label="${e(title)}">
      <div class="gdp-dialog-head"><h3>${e(title)}</h3><button class="gdp-icon-btn" type="button" title="Schließen" aria-label="Schließen" onclick="window.__goalDecisionPlanning.closeOverlay()">${icon('close')}</button></div>
      <div class="gdp-dialog-body"><p class="gdp-detail-sub" style="margin:0 0 12px">Welche fachliche Eintragung soll aus „${e(record.title||'Eintrag')}“ vorbereitet werden?</p>
        <div class="gdp-inline-actions">${choices.map(choice=>`<button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.createLinkedAction('${js(id)}','${js(choice.kind)}')">${icon(choice.icon)}<span><strong>${e(choice.label)}</strong><small style="display:block;font-weight:400;margin-top:2px">${e(choice.hint)}</small></span></button>`).join('')}</div>
      </div>
      <div class="gdp-dialog-foot"><button class="gdp-btn ghost" type="button" onclick="window.__goalDecisionPlanning.closeOverlay()">Abbrechen</button></div>
    </div></div>`);
  }
  async function createLinkedAction(id,kind){
    const record=activeRecord(id);
    if(!record){toastSafe('Eintrag nicht gefunden.');return}
    const options={
      task:{label:'Aufgabe',target:'task',title:`${linkedTypeLabel(record)}: ${record.title}`},
      deadline:{label:'Frist',target:'deadline',title:`Frist: ${record.title}`},
      calendar:{label:'Termin',target:'calendar',title:record.title},
      followup:{label:'Wiedervorlage',target:'task',title:`Wiedervorlage: ${record.title}`},
      approval:{label:'Genehmigung',target:'approval',title:record.title},
      'health:appointments':{label:'Gesundheitstermin',target:'health',subtype:'appointments',title:record.title},
      'health:diagnoses':{label:'Diagnose',target:'health',subtype:'diagnoses',title:record.title},
      'health:medications':{label:'Medikation',target:'health',subtype:'medications',title:record.title},
      'health:doctors':{label:'Behandlerkontakt',target:'health',subtype:'doctors',title:record.title},
      'subsistence:income':{label:'Einnahme',target:'subsistence',subtype:'income',title:record.title},
      'subsistence:expenses':{label:'Ausgabe',target:'subsistence',subtype:'expenses',title:record.title},
      asset:{label:'Vermögensposition',target:'asset',title:record.title},
      debt:{label:'Schuldeneintrag',target:'debt',title:record.title},
      contacts:{label:'Kontakt',target:'contacts',title:record.title}
    };
    const action=options[kind];
    if(!action)return;
    const due=kind==='followup'
      ?linkedDate(record.reviewDate||record.targetDate,7)
      :linkedDate(record.targetDate||record.reviewDate,0);
    const description=[linkedBody(record),linkedSource(record)].filter(Boolean).join('\n\n');
    const meta={
      token:uid(),sourceModule:'goalDecisionPlanning',sourceId:record.id,sourceType:record.type,
      sourceRef:`goalDecisionPlanning:${record.id}`,actionKind:kind,followupKind:kind,
      itemType:kind==='followup'?'followup':kind==='deadline'?'deadline':kind==='task'?'task':'',
      targetModule:action.target,
      actionLabel:action.label,targetTitle:action.title
    };
    pendingLinkedAction=meta;
    closeModal();
    try{
      if(action.target==='approval'){
        if(typeof window.openApprovalsModal!=='function'||typeof window.__apAdd!=='function')throw new Error('Genehmigungsmodul nicht verfügbar');
        const expressedWill=text(record&&record.decision&&record.decision.will||'').trim();
        const allowedWills=['Einwilligung','Widerstand','Beratungsbedarf','Einwilligung nach Beratung','Widerstand nach Beratung'];
        window.openApprovalsModal();
        const created=window.__apAdd({
          date:today(),
          matter:action.title,
          wille:allowedWills.includes(expressedWill)?expressedWill:'',
          status:'beabsichtigt',
          note:[
            linkedBody(record),
            expressedWill&&!allowedWills.includes(expressedWill)?`Geäußerter Wille: ${expressedWill}`:'',
            linkedSource(record)
          ].filter(Boolean).join('\n\n'),
          sourceModule:meta.sourceModule,
          sourceId:meta.sourceId,
          sourceType:meta.sourceType,
          sourceRef:meta.sourceRef,
          linkedActionKind:meta.actionKind
        });
        if(!created||!created.id)throw new Error('Genehmigungsentwurf konnte nicht angelegt werden');
        linkedActionSaved(meta,created);
        document.querySelector('.ap-main input[data-combo="apCats"]')?.focus();
        toastSafe('Genehmigungsentwurf wurde aus dem Eintrag angelegt. Bitte Art und Angaben prüfen.');
        return;
      }else if(action.target==='health'){
        if(typeof window.openHealthModal!=='function'||typeof window.__hiAdd!=='function')throw new Error('Gesundheitsmodul nicht verfügbar');
        window.openHealthModal();
        const source={sourceModule:meta.sourceModule,sourceId:meta.sourceId,sourceType:meta.sourceType,sourceRef:meta.sourceRef};
        let initial={};
        if(action.subtype==='appointments')initial=Object.assign({
          doctor:text(record.responsible),reason:action.title,from:due,to:'',
          note:description,recommendation:''
        },source);
        else if(action.subtype==='diagnoses')initial=Object.assign({
          icd:'',text:action.title,since:record.targetDate||today()
        },source);
        else if(action.subtype==='medications')initial=Object.assign({
          name:action.title,dose:'',schedule:description
        },source);
        else initial=Object.assign({
          name:text(record.responsible)||action.title,field:text(record.area),phone:'',email:''
        },source);
        const created=window.__hiAdd(action.subtype,initial);
        if(!created)throw new Error('Gesundheitseintrag konnte nicht angelegt werden');
        linkedActionSaved(meta,{id:created.id,title:action.title});
        toastSafe(`${action.label} wurde aus dem Eintrag angelegt. Bitte die fachlichen Angaben prüfen.`);
        return;
      }else if(action.target==='subsistence'){
        if(typeof window.openLebensunterhaltModal!=='function'||typeof window.__luAdd!=='function')throw new Error('Modul Lebensunterhalt nicht verfügbar');
        window.openLebensunterhaltModal();
        const source={sourceModule:meta.sourceModule,sourceId:meta.sourceId,sourceType:meta.sourceType,sourceRef:meta.sourceRef};
        const initial=action.subtype==='income'
          ?Object.assign({category:text(record.area),description,provider:text(record.responsible),frequency:'',total:'',monthly:''},source)
          :Object.assign({category:text(record.area),description,creditor:text(record.responsible),frequency:'',total:'',monthly:'',status:'offen'},source);
        const created=window.__luAdd(action.subtype,initial);
        if(!created)throw new Error('Eintrag für Lebensunterhalt konnte nicht angelegt werden');
        linkedActionSaved(meta,{id:created.id,title:action.title});
        toastSafe(`${action.label} wurde aus dem Eintrag angelegt. Bitte Beträge und Angaben prüfen.`);
        return;
      }else if(action.target==='asset'){
        if(typeof window.openVermoegenModal!=='function'||typeof window.__vaAdd!=='function')throw new Error('Vermögensaufstellung nicht verfügbar');
        window.openVermoegenModal();
        const created=window.__vaAdd('begin',{
          category:text(record.area),
          details:[action.title,linkedBody(record)].filter(Boolean).join(' - '),
          institution:text(record.responsible),
          amount:'',
          sourceModule:meta.sourceModule,
          sourceId:meta.sourceId,
          sourceType:meta.sourceType,
          sourceRef:meta.sourceRef,
          linkedActionKind:meta.actionKind
        });
        if(!created)throw new Error('Vermögensposition konnte nicht angelegt werden');
        linkedActionSaved(meta,{id:created.id,title:action.title});
        toastSafe('Vermögensposition wurde aus dem Eintrag angelegt. Bitte Vermögensart und Wert prüfen.');
        return;
      }else if(action.target==='debt'){
        if(typeof window.openSchuldenModal!=='function'||typeof window.__srAdd!=='function')throw new Error('Schuldenmodul nicht verfügbar');
        window.openSchuldenModal();
        const created=window.__srAdd({
          forderungsbeginn:record.targetDate||today(),
          glaeubiger:text(record.responsible),
          kategorie:text(record.area),
          verwendungszweck:action.title,
          notizen:description,
          sourceModule:meta.sourceModule,
          sourceId:meta.sourceId,
          sourceType:meta.sourceType,
          sourceRef:meta.sourceRef
        });
        if(!created)throw new Error('Schuldeneintrag konnte nicht angelegt werden');
        linkedActionSaved(meta,{id:created.id,title:action.title});
        toastSafe('Schuldeneintrag wurde aus dem Eintrag angelegt. Bitte Gläubiger und Forderungsdaten prüfen.');
        return;
      }else if(action.target==='contacts'){
        if(typeof window.openAddressbookContactEditor!=='function')throw new Error('Kontaktmodul nicht verfügbar');
        const opened=window.openAddressbookContactEditor('',{
          status:'Aktiv',
          role:text(record.area),
          institution:text(record.responsible)||action.title,
          _gdpLinkedMeta:meta
        });
        if(opened===false)throw new Error('Kontaktmaske konnte nicht geöffnet werden');
        toastSafe('Kontaktmaske wurde mit Angaben aus dem Eintrag vorbereitet. Bitte Kategorie und Kontaktdaten prüfen und speichern.');
        return;
      }else if(action.target==='task'){
        if(typeof window.openTodoFullView!=='function'||typeof window.__todoShowNewForm!=='function')throw new Error('Aufgabenmodul nicht verfügbar');
        await window.openTodoFullView();
        window.__todoShowNewForm();
        await linkedWait(180);
        setLinkedField('todoNewTitle',action.title);
        setLinkedField('todoNewStart',today());
        setLinkedField('todoNewDue',due);
        setLinkedField('todoNewPriority',/hoch|dringend/i.test(record.priority||'')?'high':'normal');
        setLinkedField('todoNewDescription',description);
        setLinkedCase('todoNewCaseLabel');
        const form=q('todoFullNewForm');
        if(form){
          form.dataset.gdpLinkedToken=meta.token;
          form.dataset.itemType=meta.itemType||'task';
        }
        q('todoNewTitle')?.focus();
      }else if(action.target==='calendar'){
        if(typeof window.openCalendarFullView!=='function'||typeof window.__calendarShowNewForm!=='function')throw new Error('Kalendermodul nicht verfügbar');
        await window.openCalendarFullView();
        window.__calendarShowNewForm();
        await linkedWait(180);
        setLinkedField('calNewTitle',action.title);
        setLinkedField('calNewStartDate',due);
        setLinkedField('calNewEndDate',due);
        setLinkedField('calNewStartTime','09:00');
        setLinkedField('calNewEndTime','10:00');
        setLinkedField('calNewDescription',description);
        setLinkedCase('calNewCaseLabel');
        const form=q('calFullNewForm');
        if(form)form.dataset.gdpLinkedToken=meta.token;
        q('calNewTitle')?.focus();
      }else{
        if(typeof window.openFristenModal!=='function'||typeof window.__frNew!=='function')throw new Error('Fristenmodul nicht verfügbar');
        await window.openFristenModal();
        window.__frNew();
        await linkedWait(120);
        setLinkedField('frF_title',action.title);
        setLinkedField('frF_baseDate',today());
        setLinkedField('frF_dueDate',due);
        setLinkedField('frF_priority',/hoch|dringend/i.test(record.priority||'')?'high':'normal');
        setLinkedField('frF_routing','both');
        setLinkedField('frF_remindDays','7');
        setLinkedField('frF_note',description);
        const form=document.querySelector('.fr-editor');
        if(form)form.dataset.gdpLinkedToken=meta.token;
        q('frF_title')?.focus();
      }
      toastSafe(`${action.label} ist mit Angaben aus dem Eintrag vorbereitet. Bitte prüfen und speichern.`);
    }catch(error){
      pendingLinkedAction=null;
      console.error(error);
      toastSafe(`${action.label} konnte nicht vorbereitet werden.`);
    }
  }
  function pendingFor(target,token){
    return pendingLinkedAction&&pendingLinkedAction.targetModule===target&&pendingLinkedAction.token===token
      ?pendingLinkedAction
      :null;
  }
  function cancelLinkedAction(target,token){
    if(pendingFor(target,token))pendingLinkedAction=null;
  }
  const LINK_SNAPSHOT_FIELDS={
    task:['title','description','startAt','dueAt','done','priority','caseId','caseLabel','sourceModule','sourceId','sourceType','sourceRef','itemType','linkedActionKind'],
    calendar:['title','description','location','onlineUrl','startAt','endAt','allDay','caseId','caseLabel','sourceModule','sourceId','sourceType','sourceRef','linkedActionKind'],
    deadline:['title','category','formName','institution','baseDate','dueDate','interval','routing','remindDays','priority','status','note','sourceModule','sourceId','sourceType','sourceRef','linkedActionKind'],
    approval:['date','category','matter','wille','status','decisionDate','umsetzungDate','note','sourceModule','sourceId','sourceType','sourceRef','linkedActionKind']
  };
  function linkedSnapshot(module,item){
    const source=item&&typeof item==='object'?item:{},snapshot={};
    (LINK_SNAPSHOT_FIELDS[module]||[]).forEach(key=>{
      const value=source[key];
      snapshot[key]=value==null?'':(typeof value==='boolean'||typeof value==='number'?value:String(value));
    });
    return snapshot;
  }
  function linkedSnapshotEqual(left,right){
    return JSON.stringify(left||{})===JSON.stringify(right||{});
  }
  function linkedActionSaved(meta,target){
    if(!meta||!pendingLinkedAction||meta.token!==pendingLinkedAction.token)return;
    pendingLinkedAction=null;
    const record=activeRecord(meta.sourceId);
    if(!record)return;
    const now=new Date().toISOString();
    record.updatedAt=now;
    record.linkedEntries=arr(record.linkedEntries);
    record.linkedEntries.push({
      id:uid(),
      targetModule:meta.targetModule,
      actionKind:meta.actionKind||meta.followupKind||'',
      targetId:String(target&&target.id||''),
      title:text(target&&(target.title||target.matter)||meta.targetTitle),
      createdAt:now,
      sourceRef:meta.sourceRef,
      baseline:linkedSnapshot(meta.targetModule,target)
    });
    record.history=arr(record.history);
    record.history.push({
      at:now,
      action:`${meta.actionLabel} angelegt`,
      note:`${text(target&&target.title||meta.targetTitle)}${target&&target.id?` · ${meta.actionLabel}-ID ${target.id}`:''}`
    });
    save();
  }
  window.__goalDecisionPlanningGetLinkedAction=pendingFor;
  window.__goalDecisionPlanningCancelLinkedAction=cancelLinkedAction;
  window.__goalDecisionPlanningLinkedActionSaved=linkedActionSaved;
  const LINKED_DELETE_ADAPTERS={
    task:{
      get:id=>typeof window.__gdpTodoGet==='function'?window.__gdpTodoGet(id):null,
      list:id=>typeof window.__gdpTodoList==='function'?window.__gdpTodoList(id):[],
      remove:id=>typeof window.__gdpTodoDelete==='function'?window.__gdpTodoDelete(id):false,
      label:item=>{
        const kind=typeof todoItemType==='function'?todoItemType(item):String(item&&item.itemType||'');
        return kind==='followup'?'Wiedervorlage':kind==='deadline'?'Frist':'Aufgabe';
      }
    },
    deadline:{
      get:id=>typeof window.__gdpFristGet==='function'?window.__gdpFristGet(id):null,
      list:id=>typeof window.__gdpFristList==='function'?window.__gdpFristList(id):[],
      remove:id=>typeof window.__gdpFristDelete==='function'?window.__gdpFristDelete(id):false,
      label:()=> 'Frist'
    },
    calendar:{
      get:id=>typeof window.__gdpCalendarGet==='function'?window.__gdpCalendarGet(id):null,
      list:id=>typeof window.__gdpCalendarList==='function'?window.__gdpCalendarList(id):[],
      remove:id=>typeof window.__gdpCalendarDelete==='function'?window.__gdpCalendarDelete(id):false,
      label:()=> 'Termin'
    },
    approval:{
      get:id=>typeof window.__gdpApprovalGet==='function'?window.__gdpApprovalGet(id):null,
      list:id=>typeof window.__gdpApprovalList==='function'?window.__gdpApprovalList(id):[],
      remove:id=>typeof window.__gdpApprovalDelete==='function'?window.__gdpApprovalDelete(id):false,
      label:()=> 'Genehmigung'
    }
  };
  async function linkedCall(fn,...args){
    try{return typeof fn==='function'?await fn(...args):null}
    catch(error){console.error(error);return null}
  }
  async function inspectLinkedEntries(record){
    const links=new Map();
    arr(record&&record.linkedEntries).forEach(link=>{
      const targetModule=String(link&&link.targetModule||''),targetId=String(link&&link.targetId||'');
      if(LINKED_DELETE_ADAPTERS[targetModule]&&targetId){
        links.set(`${targetModule}:${targetId}`,{...link,targetModule,targetId});
      }
    });
    for(const [targetModule,adapter] of Object.entries(LINKED_DELETE_ADAPTERS)){
      const found=arr(await linkedCall(adapter.list,record.id));
      found.forEach(item=>{
        const targetId=String(item&&item.id||'');
        if(!targetId)return;
        const key=`${targetModule}:${targetId}`;
        if(!links.has(key)){
          links.set(key,{
            targetModule,
            targetId,
            actionKind:String(item.linkedActionKind||item.followupKind||item.itemType||''),
            title:text(item.title||item.matter),
            baseline:null
          });
        }
      });
    }
    const result=[];
    for(const link of links.values()){
      const adapter=LINKED_DELETE_ADAPTERS[link.targetModule];
      const current=await linkedCall(adapter.get,link.targetId);
      if(!current)continue;
      const hasBaseline=link.baseline&&typeof link.baseline==='object'&&Object.keys(link.baseline).length>0;
      const status=hasBaseline
        ?(linkedSnapshotEqual(link.baseline,linkedSnapshot(link.targetModule,current))?'unchanged':'changed')
        :'legacy';
      result.push({
        ...link,
        current,
        status,
        label:adapter.label(current,link),
        title:text(current.title||current.matter||link.title)
      });
    }
    return result;
  }
  function linkedStatusLabel(status){
    if(status==='unchanged')return 'Unverändert - kann mitgelöscht werden';
    if(status==='changed')return 'Bearbeitet - bleibt erhalten';
    return 'Älterer Eintrag - bleibt zur Sicherheit erhalten';
  }
  async function showDeleteDialog(id){
    const record=activeRecord(id);
    if(!record)return;
    const links=await inspectLinkedEntries(record);
    const unchanged=links.filter(link=>link.status==='unchanged');
    const shell=document.querySelector('.gdp-shell');
    if(!shell)return;
    q('gdpOverlay')?.remove();
    const rows=links.map(link=>`
      <div class="gdp-delete-row">
        <div>
          <strong>${esc(link.label)}: ${esc(link.title||'Ohne Titel')}</strong>
          <small>Verknüpfter ${esc(link.label)}</small>
        </div>
        <span class="gdp-delete-state ${link.status==='changed'?'changed':link.status==='legacy'?'legacy':''}">${esc(linkedStatusLabel(link.status))}</span>
      </div>`).join('');
    shell.insertAdjacentHTML('beforeend',`
      <div class="gdp-overlay" id="gdpOverlay">
        <div class="gdp-dialog wide">
          <div class="gdp-dialog-head">
            <h3>Eintrag löschen</h3>
            <button class="gdp-icon-btn" title="Schließen" onclick="window.__goalDecisionPlanning.closeOverlay()">${icon('close')}</button>
          </div>
          <div class="gdp-dialog-body">
            <p class="gdp-delete-intro">
              <strong class="gdp-delete-title">${esc(record.title||'Eintrag')}</strong>
              ${links.length
                ?`Zu diesem Eintrag gehören ${links.length} Folgeeinträge. Bereits bearbeitete Folgeeinträge werden nicht automatisch gelöscht.`
                :'Zu diesem Eintrag wurden keine verknüpften Aufgaben, Fristen, Termine, Wiedervorlagen oder Genehmigungen gefunden.'}
            </p>
            ${links.length?`<div class="gdp-delete-list">${rows}</div>`:''}
            ${gdpDocVorhanden(record)?`<label class="gdp-delete-option" style="display:flex;gap:9px;align-items:flex-start;cursor:pointer">
              <input type="checkbox" id="gdpDelDoc" style="margin-top:3px">
              <span><strong>Dokumentationseintrag ebenfalls löschen</strong>
              <p>Ohne Häkchen bleibt der Eintrag in der Falldokumentation als Nachweis erhalten - er belegt, dass dieser Punkt bestand und bearbeitet wurde.</p></span>
            </label>`:''}
            <div class="gdp-delete-options">
              <div class="gdp-delete-option">
                <strong>Nur diesen Eintrag löschen</strong>
                <p>Der Eintrag in „Bedarfe &amp; Wille“ wird gelöscht. Verknüpfte Aufgaben, Fristen, Termine, Wiedervorlagen und Genehmigungen bleiben bestehen.</p>
              </div>
              <div class="gdp-delete-option">
                <strong>Diesen Eintrag und ${unchanged.length} unveränderte Folgeeinträge löschen</strong>
                <p>Zusätzlich werden nur Folgeeinträge entfernt, die seit ihrer Anlage nicht bearbeitet wurden. Bearbeitete und ältere, nicht sicher vergleichbare Einträge bleiben bestehen.</p>
              </div>
            </div>
          </div>
          <div class="gdp-dialog-foot">
            <button class="gdp-btn ghost" onclick="window.__goalDecisionPlanning.closeOverlay()">Abbrechen</button>
            <button class="gdp-btn danger" onclick="window.__goalDecisionPlanning.confirmDelete('${js(id)}','origin')">Nur diesen Eintrag löschen</button>
            <button class="gdp-btn danger-solid" ${unchanged.length?'':'disabled'} onclick="window.__goalDecisionPlanning.confirmDelete('${js(id)}','cascade')">Eintrag + ${unchanged.length} unveränderte Folgeeinträge löschen</button>
          </div>
        </div>
      </div>`);
  }
  function removePlanningOrigin(id){
    const store=dataStore(currentData(),true);
    store.records=store.records.filter(item=>item.id!==id);
    store.reportSelections=store.reportSelections.filter(item=>item!==id);
    S.selectedKey='';
    save();
  }
  async function confirmDelete(id,mode){
    const record=activeRecord(id);
    if(!record)return;
    const links=await inspectLinkedEntries(record);
    const unchanged=links.filter(link=>link.status==='unchanged');
    if(mode==='cascade'){
      let removed=0,failed=0;
      for(const link of unchanged){
        const adapter=LINKED_DELETE_ADAPTERS[link.targetModule];
        const result=await linkedCall(adapter&&adapter.remove,link.targetId);
        if(result===false||result==null)failed++;else removed++;
      }
      if(failed){
        q('gdpOverlay')?.remove();
        render();
        toastSafe(`${removed} unveränderte Folgeeinträge gelöscht. ${failed} konnten nicht gelöscht werden; der Eintrag in „Bedarfe & Wille“ blieb erhalten.`);
        return;
      }
    }
    /* D39: Das Häkchen steht im noch offenen Dialog - jetzt lesen, dann erst löschen. */
    const dokuMit=!!(q('gdpDelDoc')&&q('gdpDelDoc').checked);
    const dokuWeg=dokuMit?gdpDocRemove(record):false;
    removePlanningOrigin(id);
    q('gdpOverlay')?.remove();
    render();
    if(dokuWeg)toastSafe('Eintrag und zugehöriger Dokumentationseintrag gelöscht.');
    else toastSafe(mode==='cascade'&&unchanged.length
      ?`Eintrag und ${unchanged.length} unveränderte Folgeeinträge gelöscht. Bearbeitete Folgeeinträge blieben erhalten.`
      :'Eintrag gelöscht. Verknüpfte Folgeeinträge blieben erhalten.');
  }
  function openModule(module){
    const actions={
      overview:'openCaseOverview',doku:'openDocumentationView',task:'openTodoFullView',deadline:'openFristenModal',
      calendar:'openCalendarFullView',approval:'openApprovalsModal',health:'openHealthModal',
      subsistence:'openLebensunterhaltModal',debt:'openSchuldenModal',contacts:'showImportedAddressbook',
      mail:'openMailApp',inbox:'openInboxModal',documents:'openOrdnergeneratorModal'
    };
    if(module==='casecycle'){
      const shell=document.querySelector('.gdp-shell');if(shell)shell.insertAdjacentHTML('beforeend',`<div class="gdp-overlay" id="gdpOverlay"><div class="gdp-dialog"><div class="gdp-dialog-head"><h3>Fallbeginn oder Fallabschluss</h3><button class="gdp-icon-btn" onclick="window.__goalDecisionPlanning.closeOverlay()">${icon('close')}</button></div><div class="gdp-dialog-body"><div class="gdp-inline-actions"><button class="gdp-btn primary" onclick="window.__goalDecisionPlanning.openModule('intake')">Fallbeginn starten</button><button class="gdp-btn" onclick="window.__goalDecisionPlanning.openModule('outtake')">Fallabschluss starten</button></div></div></div></div>`);return;
    }
    if(module==='intake'||module==='outtake'){
      const name=module==='intake'?'openCaseIntake':'openCaseOuttake';
      closeModal();if(typeof window[name]==='function')window[name]();else if(typeof globalThis[name]==='function')globalThis[name]();return;
    }
    const name=actions[module];
    if(!name){toastSafe('Dieses Modul ist noch nicht verfügbar.');return}
    closeModal();
    const fn=window[name]||globalThis[name];
    if(typeof fn==='function')fn();else toastSafe('Das verknüpfte Modul konnte nicht geöffnet werden.');
  }
  function downloadBlob(blob,name){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
  function wrapText(textValue,font,size,maxWidth){
    const words=text(textValue).split(/\s+/),lines=[];let line='';
    words.forEach(word=>{const candidate=line?line+' '+word:word;if(font.widthOfTextAtSize(candidate,size)<=maxWidth)line=candidate;else{if(line)lines.push(line);line=word}});
    if(line)lines.push(line);return lines.length?lines:[''];
  }
  async function exportPdf(){
    const records=filteredRows();if(!records.length){toastSafe('Keine Einträge für den Export vorhanden.');return}
    try{
      if(!window.PDFLib)throw new Error('PDF-Bibliothek ist nicht verfügbar');
      const {PDFDocument,StandardFonts,rgb}=window.PDFLib,pdf=await PDFDocument.create(),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
      const blue=rgb(.08,.29,.45),muted=rgb(.35,.45,.52),line=rgb(.78,.85,.89),margin=48;
      let page=pdf.addPage([595.28,841.89]),y=790;
      const footer=p=>{p.drawText(officeName(),{x:margin,y:25,size:8,font:regular,color:muted})};
      const nextPage=()=>{footer(page);page=pdf.addPage([595.28,841.89]);y=790};
      page.drawText('Wünsche, Ziele & Entscheidungsplanung',{x:margin,y,size:18,font:bold,color:blue});y-=22;
      page.drawText(S.caseId===ALL_CASES?'Alle Fälle':(selectedContext()||{}).label||currentCaseName(),{x:margin,y,size:11,font:bold,color:blue});y-=18;
      page.drawText(`Export vom ${new Date().toLocaleString('de-DE')} · ${records.length} Einträge`,{x:margin,y,size:9,font:regular,color:muted});y-=20;
      for(const record of records){
        const info=TYPE_INFO[record.type]||TYPE_INFO.goal,body=record.type==='goal'&&record.smart&&record.smart.formulation||record.statement||record.description||record.decision&&record.decision.result||'';
        const bodyLines=wrapText(body,regular,9,499),needed=58+Math.min(bodyLines.length,8)*12;
        if(y-needed<55)nextPage();
        page.drawLine({start:{x:margin,y:y+6},end:{x:547,y:y+6},thickness:.6,color:line});
        page.drawText(`${info.label} · ${record.title||'(ohne Titel)'}`,{x:margin,y:y-8,size:11,font:bold,color:blue});y-=24;
        page.drawText(`${record.area||'Ohne Bereich'} · ${record.status||'Ohne Status'} · Prüfung: ${deDate(record.reviewDate)}`,{x:margin,y,size:8,font:regular,color:muted});y-=14;
        bodyLines.slice(0,8).forEach(lineText=>{page.drawText(lineText,{x:margin,y,size:9,font:regular,color:rgb(.12,.25,.34)});y-=12});
        y-=10;
      }
      footer(page);
      const bytes=await pdf.save(),now=new Date(),pad=n=>String(n).padStart(2,'0'),stamp=`${String(now.getFullYear()).slice(-2)}${pad(now.getMonth()+1)}${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}`;
      const scope=(S.caseId===ALL_CASES?'Alle Fälle':(selectedContext()||{}).label||currentCaseName()).replace(/[\\/:*?"<>|]+/g,' ').trim();
      let exportName='';
      try{if(typeof window.__fnTplName==='function')exportName=window.__fnTplName('bedarfeWillePdf',{NAME:scope,PERSON:scope},now)}catch(_e){}
      downloadBlob(new Blob([bytes],{type:'application/pdf'}),`${exportName||`${stamp} ${scope} Bedarfe und Wille`}.pdf`);
      toastSafe('Gefilterte Einträge aus Bedarfe & Wille als PDF exportiert.');
    }catch(error){console.error(error);toastSafe('PDF konnte nicht erstellt werden: '+(error.message||error))}
  }
  function updateMenuCount(){
    const store=dataStore(currentData(),false),now=today();
    const due=arr(store.records).filter(record=>!done(record)&&((record.reviewDate&&isoDate(record.reviewDate)<=now)||(record.type==='decision'&&/offen|zur entscheidung|entwurf/i.test(record.status||'')))).length;
    const message=due===1
      ?`1 fällige Prüfung oder offene Entscheidung für ${currentCaseName()}`
      :due>1
        ?`${due} fällige Prüfungen oder offene Entscheidungen für ${currentCaseName()}`
        :`Keine fälligen Prüfungen oder offenen Entscheidungen für ${currentCaseName()}`;
    document.querySelectorAll('[data-goal-planning-count]').forEach(node=>{node.textContent=String(due);node.title=message;node.setAttribute('aria-label',message)});
  }
  function installMenu(){
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      const body=box.querySelector('[data-group-body="fallakte"]'),overview=body&&body.querySelector('[data-case-overview-menu]');
      let button=box.querySelector('[data-goal-planning-menu]');
      if(!body||!overview){
        if(button)button.remove();
        return;
      }
      if(!button){
        button=document.createElement('button');
        button.type='button';button.className='service-accounts-btn no-print nav-ok';button.setAttribute('data-goal-planning-menu','');
        button.onclick=()=>window.openGoalDecisionPlanning();
        button.innerHTML=`<span style="display:flex;align-items:center;gap:9px;min-width:0"><span class="nav-icon-svg">${icon('target')}</span><span style="text-align:left;line-height:1.15">Bedarfe &amp; Wille</span></span><span class="ai-status-indicator" data-goal-planning-count style="margin-left:auto"></span>`;
      }
      button.removeAttribute('data-goal-planning-ready');
      button.style.setProperty('display','none','important');
      /* Position seit 2026-07-26: regroup() sortiert den Knopf ueber die GROUPS-Liste zwischen
         Gesundheit und Genehmigungen ein. Hier nur noch einhaengen, wenn der Knopf nicht (mehr)
         im Dokument haengt - die fruehere Erzwingung "direkt hinter die Fallübersicht" stand mit
         regroup() im Dauerkonflikt. isConnected statt parentNode: nach einem innerHTML-Neuaufbau
         eines Vorfahren bleibt parentNode gesetzt, obwohl der Knopf nicht mehr im Dokument ist. */
      if(!button.isConnected)overview.insertAdjacentElement('afterend',button);
      button.setAttribute('data-goal-planning-ready','');
      button.style.removeProperty('display');
      /* Eigenstaendiger Menuepunkt „Fähigkeiten & Alltag“ (Nutzerwunsch 14.08.2026):
         gleiches Einhaenge-Muster; regroup()/GROUPS ordnet ihn direkt UEBER Bedarfe & Wille ein. */
      let fpButton=box.querySelector('[data-functional-profile-menu]');
      if(!fpButton){
        fpButton=document.createElement('button');
        fpButton.type='button';fpButton.className='service-accounts-btn no-print nav-ok';fpButton.setAttribute('data-functional-profile-menu','');
        fpButton.onclick=()=>window.openFunctionalProfileHubV255?window.openFunctionalProfileHubV255():window.openFunctionalProfileV255();
        fpButton.innerHTML=`<span style="display:flex;align-items:center;gap:9px;min-width:0"><span class="nav-icon-svg">${icon('badge')}</span><span style="text-align:left;line-height:1.15">Fähigkeiten &amp; Alltag</span></span><span class="ai-status-indicator" data-ability-count style="margin-left:auto">•</span>`;
      }
      fpButton.removeAttribute('data-functional-profile-ready');
      fpButton.style.setProperty('display','none','important');
      if(!fpButton.isConnected)button.insertAdjacentElement('beforebegin',fpButton);
      fpButton.setAttribute('data-functional-profile-ready','');
      fpButton.style.removeProperty('display');
    });
    updateMenuCount();
  }

  window.openGoalDecisionPlanning=function(recordId){
    registerPrompt();
    S.caseId=currentCaseId();
    S.selectedKey=recordId?`${S.caseId}::${recordId}`:S.selectedKey;
    const modal=q('modal');if(!modal)return;
    q('modalTitle').textContent='';
    modal.classList.remove('hidden');
    render();
  };
  window.__goalDecisionPlanning={
    async setCase(value){
      S.caseId=String(value||'');S.selectedKey='';
      const ctx=caseContexts().find(item=>item.id===S.caseId);
      if(ctx&&!ctx.isActive){
        try{
          if(window.__appMode==='online'&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function')await window.__onlineCaseSync.open(ctx.id,ctx.label);
          else if(typeof window.switchToCase==='function')await window.switchToCase(ctx.id);
          S.caseId=ctx.id;
        }catch(error){console.error(error);toastSafe('Der Fall konnte nicht aktiviert werden. Die Ansicht bleibt schreibgeschützt.')}
      }
      render();
    },
    setTab(value){S.tab=value;S.selectedKey='';render()},
    search(value){S.query=value;render({focusSearch:true})},
    toggleFilters(){S.filtersOpen=!S.filtersOpen;render({focusSearch:true})},
    setFilter(key,value){S[key]=value;S.selectedKey='';render()},
    resetFilters(){Object.assign(S,{query:'',status:'all',area:'all',review:'all',sort:'desc',hideCompleted:false,tab:'all'});render()},
    select(key){
      S.selectedKey=S.selectedKey===key?'':key;render();
      if(S.selectedKey)setTimeout(()=>{
        const node=[...document.querySelectorAll('[data-gdp-key]')].find(item=>item.dataset.gdpKey===S.selectedKey);
        if(node)node.scrollIntoView({block:'nearest'});
      },0);
    },
    /* Kopflose Schnittstelle fuer die Schnellaktion der Fallübersicht: Auswahllisten und
       Feldbeschriftungen (EDITOR_COPY) werden mitgeliefert, damit der Schnelldialog je Art
       dieselben Begriffe verwendet, ohne das Modul zu oeffnen. */
    quickOptions(){
      let copy={};
      try{copy=JSON.parse(JSON.stringify(EDITOR_COPY))}catch(_e){copy={}}
      return {types:ENTRY_TYPES.map(id=>[id,(TYPE_INFO[id]||{}).label||id]),areas:areaOptions(),statuses:statusOptions(),priorities:priorityOptions(),copy};
    },
    /* Legt einen Eintrag ohne Modul-Formular an. Geschrieben wird IMMER in den gerade aktiven
       Fall - fuer einen Fremdfall muss der Aufrufer window.__withCaseWrite verwenden.
       render() wird bewusst NICHT gerufen: das Vollbild-Modal gehoert in diesem Moment der
       Fallübersicht, ein Neuzeichnen wuerde deren Inhalt ueberschreiben. */
    quickCreate(input){
      const src=input&&typeof input==='object'?input:{};
      const type=ENTRY_TYPES.includes(src.type)?src.type:'goal';
      const title=text(src.title),description=text(src.description);
      if(!title||!description)return null;
      const now=new Date().toISOString(),status=text(src.status)||'Offen';
      const record={
        id:uid(),type,title,description,
        statement:type==='wish'?description:'',
        area:text(src.area),status,priority:text(src.priority)||'Normal',
        responsible:text(src.responsible),targetDate:text(src.targetDate),reviewDate:text(src.reviewDate),
        source:text(src.source)||'Schnellaktion Fallübersicht',
        progress:Math.max(0,Math.min(100,Number(src.progress)||0)),
        favorite:false,updatedAt:now,createdAt:now,parentId:'',links:[],linkedEntries:[],
        history:[{at:now,action:'Eintrag angelegt',note:status}]
      };
      if(type==='goal')record.smart={formulation:'',specific:'',measurable:'',attractive:'',realistic:'',timeBound:''};
      if(type==='decision')record.decision={question:'',will:'',options:'',support:'',result:'',reasoning:'',decisionDate:today()};
      dataStore(currentData(),true).records.unshift(record);
      gdpDocSync(record);   /* wie im Editor: genau ein Doku-Spiegel je Eintrag */
      save();
      return record;
    },
    edit(type,id){showEditor(type,id)},
    changeEditorType(type){if(gdpMobileGuard){gdpMobileCarried=gdpMobileGuard.dirty();gdpMobileGuard.release();gdpMobileGuard=null}
      const old=document.querySelector('#gdpOverlay .gdp-dialog'),id=old&&old.dataset.recordId||'';
      const analysisIndex=old&&old.dataset.analysisIndex;
      const record=id?activeRecord(id):null;
      const prefill={
        title:formValue('gdpFormTitle'),description:formValue('gdpFormDescription'),
        area:formValue('gdpFormArea'),status:formValue('gdpFormStatus'),priority:formValue('gdpFormPriority'),
        responsible:formValue('gdpFormResponsible'),targetDate:formValue('gdpFormTargetDate'),
        reviewDate:formValue('gdpFormReviewDate'),source:formValue('gdpFormSource'),
        progress:Math.max(0,Math.min(100,Number(formValue('gdpFormProgress'))||0)),
        favorite:Boolean(q('gdpFormFavorite')&&q('gdpFormFavorite').checked),
        reportNote:formValue('gdpFormReportNote'),
        links:[...document.querySelectorAll('#gdpOverlay .gdpLinkChoice:checked')].map(input=>({module:input.value,label:input.dataset.label||input.value}))
      };
      if(q('gdpSmartFormulation'))prefill.smart={
        formulation:formValue('gdpSmartFormulation'),specific:formValue('gdpSmartSpecific'),
        measurable:formValue('gdpSmartMeasurable'),attractive:formValue('gdpSmartAttractive'),
        realistic:formValue('gdpSmartRealistic'),timeBound:formValue('gdpSmartTimeBound')
      };
      if(q('gdpDecisionQuestion'))prefill.decision={
        question:formValue('gdpDecisionQuestion'),will:formValue('gdpDecisionWill'),
        options:formValue('gdpDecisionOptions'),support:formValue('gdpDecisionSupport'),
        result:formValue('gdpDecisionResult'),reasoning:formValue('gdpDecisionReasoning')
      };
      q('gdpOverlay')?.remove();
      const shell=document.querySelector('.gdp-shell');if(shell)shell.insertAdjacentHTML('beforeend',editorHtml(type,record,prefill));
      const dialog=document.querySelector('#gdpOverlay .gdp-dialog');
      if(dialog&&analysisIndex!=null)dialog.dataset.analysisIndex=analysisIndex;
      gdpMobileEditor();setTimeout(initializeEditorTextareas,0);
    },
    closeOverlay(){if(gdpMobileGuard){const g=gdpMobileGuard;g.leave(()=>{gdpMobileGuard=null;this.closeOverlay()});return}
      const dialog=document.querySelector('#gdpOverlay .gdp-dialog');
      if(dialog&&dialog.dataset.analysisIndex!=null&&S.analysisFile){renderDocumentAnalysisResults();return}
      q('gdpOverlay')?.remove();
    },
    saveEditor(){
      const dialog=document.querySelector('#gdpOverlay .gdp-dialog');
      const analysisIndex=dialog&&dialog.dataset.analysisIndex!=null?Number(dialog.dataset.analysisIndex):-1;
      const record=collectEditor();
      if(!record.title||!record.description){toastSafe('Titel und Inhalt sind erforderlich.');return}
      const store=dataStore(currentData(),true),index=store.records.findIndex(item=>item.id===record.id);
      if(index>=0)store.records[index]=record;else store.records.unshift(record);
      gdpDocSync(record);   /* D39: Falldokumentation anlegen bzw. aktualisieren */
      S.selectedKey=`${currentCaseId()}::${record.id}`;
      if(analysisIndex>=0)S.analysisEntries.splice(analysisIndex,1);
      save();gdpMobileGuard?.release();gdpMobileGuard=null;q('gdpOverlay')?.remove();render();
      if(analysisIndex>=0&&S.analysisEntries.length){
        renderDocumentAnalysisResults();
        toastSafe(`Eintrag gespeichert. ${S.analysisEntries.length} erkannte Einträge sind noch zu prüfen.`);
      }else toastSafe('Eintrag gespeichert.');
    },
    pickDocument,
    analyzeDocument,
    applyDetected,
    runSmart,
    runDecisionAI,
    autoGrowTextarea,
    suggestLinksForArea,
    markLinkManual,
    duplicate(id){
      const original=activeRecord(id);if(!original)return;
      const copy=JSON.parse(JSON.stringify(original));copy.id=uid();copy.title=`${copy.title} (Kopie)`;copy.createdAt=copy.updatedAt=new Date().toISOString();copy.linkedEntries=[];copy.history=[{at:copy.createdAt,action:'Eintrag dupliziert',note:`Aus ${original.title}`}];
      dataStore(currentData(),true).records.unshift(copy);S.selectedKey=`${currentCaseId()}::${copy.id}`;save();render();toastSafe('Eintrag dupliziert.');
    },
    remove(id){
      showDeleteDialog(id);
    },
    confirmDelete,
    toggleFavorite(id){
      const record=activeRecord(id);if(!record)return;
      record.favorite=!record.favorite;
      record.updatedAt=new Date().toISOString();
      record.history=arr(record.history);
      record.history.push({at:record.updatedAt,action:record.favorite?'Als Favorit markiert':'Favorit entfernt'});
      save();render();
    },
    createReview(parentId){
      const parent=activeRecord(parentId);showEditor('review','',{title:`Prüfung: ${parent&&parent.title||''}`,description:`Prüfen, ob der Eintrag weiterhin dem aktuellen Wunsch, Bedarf und Willen entspricht.`});
      setTimeout(()=>{const dialog=document.querySelector('#gdpOverlay .gdp-dialog');if(dialog)dialog.dataset.parentId=parentId},0);
    },
    createLinkedAction,
    chooseLinkedAction,
    toggleReport(id){
      const store=dataStore(currentData(),true),set=new Set(store.reportSelections);
      if(set.has(id)){
        set.delete(id);store.reportSelections=[...set];save();render();
        toastSafe('Aus der Berichtsauswahl entfernt. Bereits übernommene Dokumenttexte bleiben erhalten.');
        return;
      }
      set.add(id);store.reportSelections=[...set];
      const selected=store.records.filter(record=>set.has(record.id));
      const result=planningSyncAllReports(selected);
      save();render();
      toastSafe(`${selected.length} Eintrag/Einträge in ${result.fields} passende Dokumentfelder übernommen.${result.skipped?` ${result.skipped} bereits bearbeitete Felder blieben unverändert.`:''}`);
    },
    reportFiltered(){
      const ctx=editableContext();if(!ctx){toastSafe('Bitte einen aktiv geladenen Einzelfall auswählen.');return}
      const store=dataStore(currentData(),true),records=arr(store.records),ids=records.map(record=>record.id);
      store.reportSelections=[...new Set(ids)];
      const result=planningSyncAllReports(records);
      save();render();
      toastSafe(`${result.entries} Eintrag/Einträge in ${result.fields} passende Felder von ${result.documents} Dokument(en) übernommen.${result.skipped?` ${result.skipped} bereits bearbeitete Felder blieben unverändert.`:''}`);
    },
    exportPdf,
    refresh(){render();toastSafe('Ansicht aktualisiert.')},
    openModule
  };

  registerPrompt();
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!q('gdpOverlay'))return;
    event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();q('gdpOverlay').remove();
  },true);
  let menuInstallQueued=false;
  function concealMisplacedMenuButtons(){
    document.querySelectorAll('[data-goal-planning-menu]').forEach(button=>{
      const body=button.parentElement;
      /* Seit 2026-07-26 bestimmt regroup()/GROUPS die Position innerhalb der Fallakte-Gruppe
         (zwischen Gesundheit und Genehmigungen). Versteckt wird nur noch, was GAR NICHT im
         Gruppen-Body haengt (Phantom vor dem Umgruppieren). Die alte Zusatzbedingung "direkt
         hinter der Fallübersicht" hat jede korrekte regroup-Platzierung sofort wieder versteckt -
         das war die Ursache des immer wieder verschwindenden Menuepunkts. */
      if(body&&body.getAttribute('data-group-body')==='fallakte')return;
      button.removeAttribute('data-goal-planning-ready');
      button.style.setProperty('display','none','important');
    });
  }
  function scheduleMenuInstall(){
    concealMisplacedMenuButtons();
    if(menuInstallQueued)return;
    menuInstallQueued=true;
    requestAnimationFrame(()=>{menuInstallQueued=false;installMenu()});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scheduleMenuInstall,{once:true});else scheduleMenuInstall();
  try{new MutationObserver(scheduleMenuInstall).observe(document.documentElement,{childList:true,subtree:true})}catch(_e){}
  setTimeout(installMenu,350);setTimeout(installMenu,1400);setInterval(updateMenuCount,10000);

let gdpMobileGuard=null,gdpMobileSearch=false,gdpMobileCarried=false;
function gdpMobileEditor(){const C=window.__mobileCompletion;if(!C?.active())return;const host=q('gdpOverlay'),dialog=host?.querySelector('.gdp-dialog');if(!dialog||dialog.querySelector('.mc-view'))return;const content=dialog.querySelector('.gdp-dialog-body'),foot=dialog.querySelector('.gdp-dialog-foot'),title=dialog.querySelector('h3')?.textContent||'Eintrag';if(!content)return;content.classList.add('mc-native-content');const v=window.__mobileUI.createView({kind:'form',title,subtitle:'Wünsche und Bedarfe',body:content,footer:foot?[...foot.children]:[],onBack:()=>window.__goalDecisionPlanning.closeOverlay()});v.root.classList.add('mc-view');dialog.replaceChildren(v.root);host.classList.add('mc-native-overlay');dialog.classList.add('mc-native-dialog');let carried=false;gdpMobileGuard?.release();gdpMobileGuard=window.__mobileUI.guardForm({root:v.root,extra:()=>carried});carried=gdpMobileCarried;gdpMobileCarried=false;}
function gdpMobileRender(options){const C=window.__mobileCompletion;if(!C?.active())return false;if(gdpMobileGuard?.root.isConnected)return true;const U=window.__mobileUI,all=rows(),items=filteredRows(),selected=items.find(r=>r.__key===S.selectedKey),body=C.node('div');const back=()=>{S.selectedKey='';render()};
 const more=()=>C.tools('Wünsche und Bedarfe',[{label:'PDF der gefilterten Einträge',onClick:()=>window.__goalDecisionPlanning.exportPdf()},{label:'Gefilterte Einträge in Berichte',onClick:()=>window.__goalDecisionPlanning.reportFiltered()},{label:'Aus Dokument erkennen',disabled:!editableContext(),onClick:()=>window.__goalDecisionPlanning.pickDocument()},{label:'Favoriten und Prüftermine',onClick:()=>{const n=C.node('div','mc-native-content');n.innerHTML=leftHtml(all);C.tools('Favoriten und Prüfungen',[n])}}]);
 const filters=()=>{const draft={...S};const b=C.node('div');const add=(key,label,opts)=>C.input(b,{label,options:opts},S[key]).onchange=e=>draft[key]=e.target.value;add('caseId','Fall',[[ALL_CASES,'Alle Fälle'],...caseContexts().map(c=>[c.id,c.label])]);add('tab','Eintragstyp',[['all','Alle Arten'],...ENTRY_TYPES.map(id=>[id,TYPE_INFO[id].label])]);add('status','Status',[['all','Alle Status'],...statusOptions()]);add('area','Lebensbereich',[['all','Alle Bereiche'],...areaOptions()]);add('review','Prüftermin',[['all','Alle'],['overdue','Überfällig'],['next30','Nächste 30 Tage'],['none','Ohne Prüftermin']]);add('sort','Chronologie',[['desc','Neueste zuerst'],['asc','Älteste zuerst']]);C.input(b,{label:'Abgeschlossene ausblenden',type:'checkbox'},S.hideCompleted).onchange=e=>draft.hideCompleted=e.target.checked;U.openFilter({title:'Planung filtern',content:b,onReset:()=>{U.closeSheet();window.__goalDecisionPlanning.resetFilters()},onApply:()=>{const id=draft.caseId;for(const k of ['tab','status','area','review','sort','hideCompleted'])S[k]=draft[k];S.selectedKey='';U.closeSheet();if(id!==S.caseId)window.__goalDecisionPlanning.setCase(id);else render()},applyLabel:'Anwenden'})};
 let footer=[],actions=[];if(selected){const title=C.node('h3','mc-detail-title',selected.title);body.append(title);const det=C.node('div','mc-native-content');det.innerHTML=detailHtml(selected,true);body.append(det);const native=det.querySelector('.gdp-inline-actions');if(native){const moreButtons=[...native.children];native.remove();actions=[{label:'Weitere Eintragsaktionen',icon:'more',iconOnly:true,onClick:()=>C.tools('Eintragsaktionen',moreButtons)}]}footer=[{label:'Bearbeiten',icon:'edit',primary:true,disabled:selected.__caseId!==currentCaseId(),onClick:()=>showEditor(selected.type,selected.id)}];}
 else{const search=C.node('div','mc-search'),inp=C.input(search,{label:'Wünsche und Bedarfe durchsuchen',type:'search',id:'gdpSearch'},S.query);search.hidden=!gdpMobileSearch&&!S.query;body.append(search,C.segments([['all','Alle'],...ENTRY_TYPES.map(id=>[id,TYPE_INFO[id].plural])].map(([value,label])=>({label,selected:S.tab===value,onClick:()=>window.__goalDecisionPlanning.setTab(value)}))));const count=C.node('div','mc-count',items.length+' Einträge'),list=C.node('div','mc-rows gdp-records');body.append(count,list);for(const r of items){const b=C.button({label:'Details: '+r.title,onClick:()=>{S.selectedKey=r.__key;render()}});b.className='mc-row';C.rowContent(b,{title:r.title||TYPE_INFO[r.type]?.label,meta:[TYPE_INFO[r.type]?.label,r.area,r.status,deDate(r.reviewDate)].filter(Boolean).join(' · '),preview:r.statement||r.description||''});list.append(b)}if(!items.length)list.append(C.node('p','mc-empty','Keine passenden Einträge.'));inp.oninput=()=>{S.query=inp.value;render({focusSearch:true})};actions=[{label:'Planung durchsuchen',icon:'search',iconOnly:true,onClick:()=>{gdpMobileSearch=!gdpMobileSearch;search.hidden=!gdpMobileSearch;if(gdpMobileSearch)inp.focus()}},{label:'Planung filtern',icon:'filter',iconOnly:true,onClick:filters},{label:'Weitere Planungsaktionen',icon:'more',iconOnly:true,onClick:more}];footer=[{label:'Neuer Eintrag',icon:'plus',primary:true,disabled:!editableContext(),onClick:()=>C.tools('Eintrag erfassen',ENTRY_TYPES.map(id=>({label:TYPE_INFO[id].label,onClick:()=>showEditor(id)})))}]}
 const file=C.node('input');file.type='file';file.id='gdpDocumentAnalysisInput';file.hidden=true;file.onchange=()=>window.__goalDecisionPlanning.analyzeDocument(file.files);body.append(file);U.mount('needs',U.createView({kind:selected?'detail':'list',title:'Wünsche und Bedarfe',subtitle:S.caseId===ALL_CASES?'Alle Fälle':caseContexts().find(c=>c.id===S.caseId)?.label||'Aktueller Fall',body,footer,actions,onBack:selected?back:undefined}),'mc-view gdp-shell');if(options?.focusSearch){const el=q('gdpSearch');el?.focus();el?.setSelectionRange(el.value.length,el.value.length)}return true;}
window.addEventListener('mobileCaseChatReturned',()=>{if(gdpMobileGuard?.root.isConnected)gdpMobileGuard.activate()});
})();
