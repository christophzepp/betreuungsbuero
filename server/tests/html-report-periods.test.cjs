'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
const source=fs.readFileSync(path.resolve(__dirname,'../frontend/report-periods.js'),'utf8');
const blank=()=>({fields:{},meta:{}});
const snapshot=(reportId,from,to)=>({reportId,sentAt:'2026-03-01T10:00:00Z',status:'sent',confirmedChannels:['post'],
  documentJsonSnapshot:{reportId,document:{meta:{periodFrom:from,periodTo:to}}}});
function context(care={},id='annual_assets'){
  const c={window:{},currentReport:id,SCHEMAS:{},state:{caseData:{care},reports:{[id]:blank()},ui:{}},
    document:{querySelectorAll:()=>[],getElementById:()=>null},saveState(){},renderReport(){},esc:String,
    setReportValue(k,f,value,source){c.state.reports[k].fields[f]={value,source}}};
  vm.createContext(c);
  vm.runInContext(source,c);
  return Object.assign(c,{api:c.window.__reportPeriods,report:c.state.reports[id]});
}
const periods=context().api;
function span(id,care,asOf='2026-05-04',history=[],shift=0,end=''){
  const {from,to}=periods.propose(id,care,asOf,history,shift,end);
  return [from,to];
}
test('0.8.1 · Einzeldatei enthält genau die getestete Implementierung und alle drei Kopfvarianten',()=>{
  assert.equal(html.split('/* report-periods:begin */').length,2);
  assert.ok(html.includes('/* report-periods:begin */\n'+source+'/* report-periods:end */'));
  assert.equal(html.split('window.__reportPeriods.tools(def.id,report.meta)').length-1,3);
  assert.ok(!html.includes('year:year,from:report.meta.periodFrom'));
  assert.ok(!html.includes('if(!report.meta.periodFrom&&d.care.reportPeriod)'));
  assert.ok(html.includes("fieldV156('care.accountingPeriod','Gerichtliches Rechnungsjahr (optional)')"));
  assert.ok(html.includes("stammdatenWriteField(doc,rn,careH,d.care.accountingPeriod"));
});
test('Kalenderjahr ist ein Jahr, vom Systemjahr unabhängige zurückliegende Fälle enden am letzten Betreuungstag',()=>{
  const care={startDate:'05.02.2020',reportPeriod:'01.01. - 31.12.'};
  for(const id of ['annual_assets','annual_noassets','accounting','remuneration','self_management','care_extension']){
    assert.deepEqual(span(id,care),['2026-01-01','2026-12-31'],id);
    assert.deepEqual(span(id,{...care,endDate:'08.05.2024'}),['2024-01-01','2024-05-08'],id);
    assert.deepEqual(span(id,{...care,endDate:'2030-12-04'}),['2026-01-01','2026-12-31'],id);
  }
  assert.deepEqual(span('annual_assets',{...care,takeoverDate:'01.03.2026',endDate:'2026-08-05'}),['2026-03-01','2026-08-05']);
});
test('Jahreswechsel, feste Grenzen, Vorjahr, Folgejahr, Schalttage und Jahrestag',()=>{
  const care={startDate:'2022-01-01',reportPeriod:'1.7. bis 30.6.'};
  assert.deepEqual(span('annual_assets',care,'2026-06-30'),['2025-07-01','2026-06-30']);
  assert.deepEqual(span('annual_assets',care,'2026-07-01'),['2026-07-01','2027-06-30']);
  assert.deepEqual(span('annual_assets',care,undefined,[],-1),['2024-07-01','2025-06-30']);
  assert.deepEqual(span('annual_assets',care,undefined,[],1),['2026-07-01','2027-06-30']);
  for(const v of ['01.07.2024 – 30.06.2025','2024-07-01 - 2025-06-30','1.7. bis 30.06.2025','1.7.2024–30.6.']){
    assert.deepEqual(span('annual_assets',{...care,reportPeriod:v}),['2024-07-01','2025-06-30'],v);
  }
  assert.deepEqual(span('annual_assets',{reportPeriod:'2024'}),['2024-01-01','2024-12-31']);
  assert.deepEqual(span('annual_assets',{reportPeriod:'01.03. — 29.02.'}),['2026-03-01','2027-02-28']);
  assert.deepEqual(span('annual_assets',{reportPeriod:'01.03. – 28.02.'},'2024-02-29'),['2023-03-01','2024-02-29']);
  assert.deepEqual(span('annual_assets',{reportPeriod:'01.03. – 28.02.'},'2024-03-01'),['2024-03-01','2025-02-28']);
  assert.deepEqual(span('annual_assets',{reportPeriod:'01.03.2023 – 28.02.2024'},'2024-02-29'),['2023-03-01','2024-02-28']);
  assert.deepEqual(span('annual_assets',{startDate:'12.08.2020',takeoverDate:'02.05.2022',nextAccountingDue:'01.07.2036'}),['2026-05-02','2027-05-01']);
  assert.deepEqual(span('annual_assets',{startDate:'01.03.2023'},'2024-02-10'),['2023-03-01','2024-02-29']);
});
test('Jahresnavigation folgt der aktuellen manuellen Wahl und endet mit Beginn und Betreuungsende',()=>{
  const y=Number(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date()).slice(0,4));
  for(const endDate of ['', '03.03.'+y]){
    const id='annual_noassets',care={startDate:'15.02.'+(y-2),reportPeriod:'01.07. - 30.06.',endDate};
    const {api,report}=context(care,id);
    api.seed(id);
    const original=report.meta.periodFrom;
    const n=Number(original.slice(-4))-(y-3);
    api.apply(-n);
    assert.equal(report.meta.periodFrom,care.startDate);
    assert.doesNotMatch(api.tools(id,report.meta),/Vorjahr/);
    assert.match(api.tools(id,report.meta),/Folgejahr/);
    for(let i=1;i<=n;i++){
      assert.ok(api.tools(id,report.meta).includes('apply('+(i-n)+')">Folgejahr'));
      api.apply(i-n);
    }
    assert.equal(report.meta.periodFrom,original);
    assert.equal(report.meta.periodSource.mode,'auto');
    assert.equal(api.tools(id,report.meta).includes('Folgejahr'),!endDate);
  }
});
test('Anfang und Abschluss folgen Beginn und Übernahme, keine vorgezogene Übernahme des Endes aus einem anderen Dokument',()=>{
  const care={startDate:'02.02.2024',takeoverDate:'2024-04-04',reportPeriod:'01.01.-31.12.',endDate:'30.06.2026'};
  assert.deepEqual(span('initial',care),['2024-04-04','2026-05-04']);
  assert.deepEqual(span('closing',care),['2024-04-04','2026-06-30']);
  assert.deepEqual(span('initial',{...care,endDate:'01.12.2024'}),['2024-04-04','2024-12-01']);
  assert.deepEqual(span('discharge',care,undefined,[],0,'2026-02-20'),['2024-04-04','2026-02-20']);
  assert.equal(care.endDate,'30.06.2026');
  assert.deepEqual(span('accounting',{...care,accountingPeriod:'01.07. - 30.06.'}),['2025-07-01','2026-06-30']);
});
test('Schlussbericht und Schlussrechnung nehmen nur bestätigten Versand des passenden Dokuments als Anschluss',()=>{
  const care={startDate:'08.01.2020',endDate:'2026-04-15',reportPeriod:'01.01.-31.12.'};
  const a=snapshot('annual_noassets','2025-01-01','2025-12-31'),b=snapshot('accounting','2025-03-01','2026-02-28');
  const later=snapshot('annual_assets','2025-12-01','2026-03-31');
  const history=[a,b,{...later,status:'prepared'},{...later,confirmedChannels:['print']},{...later,recipientType:'manual'},
    {...later,exportMode:'letterhead'},{...later,status:'cancelled'},{...later,sentAt:''},snapshot('accounting','2027-01-01','2027-12-31')];
  assert.deepEqual(span('closing',care,undefined,history),['2026-01-01','2026-04-15']);
  assert.deepEqual(span('accounting',care,undefined,history),['2026-03-01','2026-04-15']);
  assert.deepEqual(span('closing',care,undefined,[...history,later]),['2026-04-01','2026-04-15']);
  assert.deepEqual(span('closing',care,undefined,[]),['2020-01-08','2026-04-15']);
});
test('Fehlerhafte Stammdaten erzeugen keine erfundenen Zeiträume',()=>{
  for(const care of [{startDate:'31.02.2024'},{startDate:'01.03.2024',endDate:'01.02.2024'},
    {reportPeriod:'31.04.-30.04.'},{reportPeriod:'01.01.2026 - 31.12.2025'},{accountingPeriod:'x',reportPeriod:'01.01.-31.12.'},
    {startDate:'2023-01-01',reportPeriod:'2022'}]){
    const p=periods.propose('accounting',care,'2026-05-04');
    assert.ok(p.warning);
    assert.equal(p.from,'');
  }
  assert.equal(periods.iso('2026-02-29'),'');
  assert.equal(periods.iso('01.02'),'');
  assert.equal(periods.iso('29.2.2024'),'2024-02-29');
});
test('Änderungen aus Stammdaten aktualisieren nur automatische Vorschläge, alte Werte, manuelle Eingaben und Archiv bleiben erhalten',()=>{
  const care={startDate:'16.05.2024',reportPeriod:'2024'},id='annual_assets';
  const {api,report,window}=context(care,id);
  api.seed(id);
  assert.equal(report.meta.periodFrom,'16.05.2024');
  care.endDate='24.12.2024';
  api.seed(id);
  assert.equal(report.meta.periodTo,'24.12.2024');
  api.edit(id,'periodFrom','01.06.2024');
  api.edit(id,'periodTo','');
  api.seed(id);
  assert.equal(report.meta.periodFrom,'01.06.2024');
  assert.equal(report.meta.periodTo,'');
  report.meta={periodFrom:'01.01.2025',periodTo:'31.12.2026'};
  api.seed(id);
  assert.equal(report.meta.periodFrom,'01.01.2025');
  assert.match(api.tools(id,report.meta),/Aus Stammdaten übernehmen.*16.05.2024/);
  api.apply(0);
  assert.equal(report.meta.periodFrom,'16.05.2024');
  window.__reportSwapDepth={[id]:1};
  const archive=JSON.stringify(report);
  care.startDate='01.01.2022';api.seed(id);api.apply(0);
  assert.equal(JSON.stringify(report),archive);
});
test('Rechnungslegung übernimmt Altbestand ohne Kopf und überträgt manuelle Löschungen und Korrekturen ins ISO-Datum',()=>{
  const {api,state,report}=context({reportPeriod:'2024'},'accounting');
  state.accounting={periodFrom:'2023-06-20',periodTo:'2023-09-10'};
  api.seed('accounting');
  assert.equal(report.meta.periodFrom,'20.06.2023');
  api.edit('accounting','periodTo','');
  api.seed('accounting');
  assert.equal(state.accounting.periodTo,'');
  api.edit('accounting','periodTo','2026-02-31');
  assert.equal(state.accounting.periodTo,'');
  api.edit('accounting','periodTo','21.09.2023');
  assert.equal(state.accounting.periodTo,'2023-09-21');
  api.apply(0);
  assert.equal(state.accounting.periodFrom,'2024-01-01');
  assert.equal(state.accounting.periodTo,'2024-12-31');
});
test('Datumsfelder erhalten ISO, PDF-Felder deutsche Werte, bestehende Einzelangaben bleiben geschützt',()=>{
  const {api,report,SCHEMAS}=context({reportPeriod:'2024'},'self_management');
  SCHEMAS.self_management={sections:[{fields:[{id:'sm_period_from',type:'date'},{id:'pdf_0007',deriveKey:'periodTo'},{id:'pdf_0008',deriveKey:'periodFrom'}]}]};
  report.fields.pdf_0008={source:'manual',value:'01.02.2024'};
  api.seed('self_management');
  assert.equal(report.fields.sm_period_from.value,'2024-01-01');
  assert.equal(report.fields.pdf_0007.value,'31.12.2024');
  assert.equal(report.fields.pdf_0008.value,'01.02.2024');
  api.edit('self_management','periodTo','17.09.2024');
  assert.equal(report.fields.pdf_0007.value,'17.09.2024');
});
test('Ausgabe und Dokumentationsfilter verwenden den gesamten Zeitraum beider Jahre inklusive Grenzen',()=>{
  const meta={periodFrom:'01.03.2024',periodTo:'28.02.2025'};
  assert.equal(periods.printLabel('annual_noassets',meta),'01.03.2024 – 28.02.2025');
  assert.equal(periods.printLabel('free_document',meta),'');
  assert.deepEqual([{date:'29.02.2024'},{year:2024},{occurredAt:'2024-03-01T08:00:00Z'},{date:'28.2.2025'},{year:'2025',eventDate:'2025-03-01'}].map(e=>periods.includesEntry(e,meta)),[false,true,true,true,false]);
});
test('Online-Synchronisierung überträgt nur die drei Zeitraum-Eigenschaften gemeinsam und erfasst Löschungen',()=>{
  const start=html.indexOf("const periodKeys=['periodFrom','periodTo','periodSource'];");
  assert.ok(start>0);
  const c={clone:structuredClone};
  vm.runInNewContext(html.slice(start,html.indexOf('  function reportBaseline(id)',start)),c);
  const before={periodFrom:'01.06.2026',periodTo:'30.06.2026',updatedAt:'irrelevant'};
  assert.equal(c.periodPatches(before,{...before,updatedAt:'neu'}).length,0);
  const after={...before,periodTo:'',periodSource:{mode:'manual'}};
  const patches=c.periodPatches(before,after);
  assert.deepEqual(Array.from(patches,p=>p.path),['meta.periodFrom','meta.periodTo','meta.periodSource']);
  assert.equal(patches[1].value,'');
  assert.ok(html.includes('patches.push(...periodPatches(lastSyncedPeriods[reportId],period))'));
  assert.ok(html.includes('patches.push(...periodPatches(auftrag.period,period))'));
});
