'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {XMLParser,XMLValidator}=require('fast-xml-parser');
const {html,fixture,PDFLib}=require('./helpers/asset-inventory.cjs');

function section(source,a,b) {
  const i=source.indexOf(a), j=source.indexOf(b,i+a.length);
  assert.ok(i>=0 && j>i,a);
  return source.slice(i,j);
}
function script(id) {
  const start='<script id="'+id+'">';
  return section(html,start,'</script>').slice(start.length);
}
const sr=script('schuldenregulierung-script-v1');
const code=[
  section(html,'function luBlank(','function parseGoalDecisionPlanning('),
  section(sr,'function srData(){','// ---- Zustand ----'),
  section(sr,'function srAssetCategory(','function srPersist(){'),
  section(sr,'function srPayoffIso(','function srMaybeSyncFrist('),
  section(html,'function scalarToText(','// Nur "true"/"false"'),
  section(html,'function lebensunterhaltToOdsRows(','function fristenToOdsRows('),
  section(script('excel-va-lu-writeback-v1'),'function xe(','/* ===== Fristen (03 - Fristen)'),
  section(html,'const XLSX={','async function classifyWorkbook(')+'; this.openBook=buffer=>XLSX.open(buffer);',
].join('\n');

function app(livelihood={income:[],expenses:[]}) {
  const c={TextEncoder,TextDecoder,Blob,Response,DecompressionStream,Uint8Array,DataView,
    console,todayIso:()=> '2024-01-31',deDate:x=>x,norm:v=>String(v||'').toLowerCase(),
    state:{caseData:{livelihood,person:{firstName:'Test'},schuldenregulierung:[]}}};
  c.window=c;
  vm.runInNewContext(code,c);
  return c;
}
function totals(c,l=c.state.caseData.livelihood) {
  const b=c.luBalance(l);
  return [b.income.total,b.expenses.total,b.available,b.open];
}

test('Beträge in Euro und Cent, deutsche Schreibweise und ungültige Werte',()=>{
  const c=app();
  for(const [raw,cents] of [['1.234,56 €',123456],['1.234',123400],['−1 234,56',-123456],
    ['+12,3',1230],['12.30',1230],['EUR 0,00',0],[0,0],[0.1+0.2,30]]){
    assert.equal(c.luMoneyCents(raw),cents,String(raw));
  }
  for(const raw of [null,undefined,'',false,'12,345','12,3,4','1.2.3','1abc',Infinity,1.005,'9007199254740992']) {
    assert.equal(c.luMoneyCents(raw),null,String(raw));
  }
});

test('Nur Monatsbeträge werden saldiert, einschließlich Korrekturen und ausdrücklicher Nullbeträge',()=>{
  const l={income:[
    {monthly:'1.234,50',frequency:'monatlich',total:'14.814'},
    {monthly:'-10,40'}, {monthly:0,amount:900}, {amount:0.1},
    {monthly:'',frequency:'jährlich',total:'120'}, {monthly:800,__luSpecial:true}],
    expenses:[{monthly:500},{monthly:'0,1'}, {monthly:'-20,20'}, {monthly:0,total:'500'},
      {monthly:'',frequency:'einmalig',total:'100'}, {monthly:20,__luSpecial:true}]};
  const before=JSON.stringify(l),c=app(l);
  assert.deepEqual(totals(c),[1224.2,479.9,744.3,1]);
  c.luSetDerived(c.state.caseData);
  assert.equal(c.state.caseData.derived.incomeMonthly,1224.2);
  assert.equal(c.state.caseData.derived.expensesMonthly,479.9);
  assert.equal(JSON.stringify(l),before);
  assert.deepEqual(totals(c,{expenses:[{monthly:1}]}),[0,1,-1,0]);
  assert.deepEqual(totals(c,{income:[{monthly:'',amount:42}]}),[0,0,0,0]);
  l.expenses.push({monthly:'1,999'});
  assert.deepEqual(totals(c),[1224.2,null,null,1]);
  assert.throws(()=>c.__luInjectSheet([]),/Monatsbeträge/);
});

function debt(id,rate='0,05',interval='jährlich'){
  return {id,status:'ratenzahlung',hauptforderung:'10,00',glaeubiger:id,
    ratenhoehe:rate,ratenintervall:interval,payments:[]};
}

test('Raten auf Monatsbasis und geschätztes Ende einschließlich Schaltjahr, Monatsende und Centrest',()=>{
  const c=app();
  for(const [interval,times,end] of [['täglich',365,'2024-02-01'],['wöchentlich',52,'2024-02-07'],
    ['14-tägig',26,'2024-02-14'],['monatlich',12,'2024-02-29'],['vierteljährlich',4,'2024-04-30'],
    ['halbjährlich',2,'2024-07-31'],['jährlich',1,'2025-01-31']]) {
    const d=debt('a',12,interval);
    assert.equal(c.monthlyRate(d),times,interval);
    assert.equal(c.srPayoffIso(d),end,interval);
  }
  const d={...debt('b','0,01','monatlich'),hauptforderung:'0,10',mahnkosten:'0,02',basisGezahlt:'0,01',payments:[{betrag:'0,04'}]};
  assert.equal(c.restschuld(d),0.07);
  assert.equal(c.srRemainingPayments(d),7);
  assert.equal(c.srPayoffIso(d),'2024-08-31');
  assert.equal(c.srRemainingPayments({...d,ratenhoehe:'0,03'}),3);
  assert.equal(c.srPayoffIso({...d,status:'pausiert'}),'');
  assert.equal(c.monthlyRate({ratenhoehe:13,ratenintervall:'monatlich'}),13);
  assert.equal(c.monthlyRate({hauptforderung:0,ratenhoehe:13,ratenintervall:'monatlich'}),0);
});

test('Nur laufende Raten einmal übernehmen und Restcent auf die Monatszeilen verteilen',()=>{
  const c=app({income:[{monthly:1}],expenses:[{monthly:0.10}]}),d=c.state.caseData;
  d.schuldenregulierung=[debt('a'),debt('b'),{...debt('c'),payments:[{betrag:'10,00'}]},
    {...debt('d'),status:'erledigt'},{...debt('e'),status:'pausiert'}];
  c.srSyncToLivelihood(); c.srSyncToLivelihood();
  assert.equal(c.srMonthlySum(d.schuldenregulierung),0.01);
  assert.deepEqual(totals(c),[1,0.11,0.89,0]);
  assert.deepEqual(Array.from(c.luReportRows(d.livelihood.expenses,'expenses'),r=>r.amount),[0.10,0.01,0]);
  d.schuldenregulierung=[debt('a','0,06')];
  c.srSyncToLivelihood();
  assert.deepEqual(totals(c),[1,0.11,0.89,0]);
  d.schuldenregulierung=[debt('a',1,'unbekannt')];
  c.srSyncToLivelihood();
  assert.deepEqual(totals(c),[1,null,null,0]);
});

test('Bestehende Spiegel mit Centbruchteilen bleiben ohne Änderung der Altdaten lesbar',()=>{
  const c=app({income:[],expenses:[{source:'schuldenregulierung',monthly:100/12},
    {source:'schuldenregulierung',monthly:100/12}]});
  const before=JSON.stringify(c.state);
  assert.deepEqual(totals(c),[0,16.67,-16.67,0]);
  assert.equal(JSON.stringify(c.state),before);
});

function sample(){
  return {income:[{category:'Rente',description:'Altersrente',monthly:'1.234,50',total:0},
    {category:'Rente',description:'Korrektur',monthly:'-10,20'},
    {description:'Besonderer Posten',monthly:100,__luSpecial:true}],
    expenses:[{category:'Wohnen',description:'Miete',creditor:'Haus $1 & $2',monthly:'500',status:'laufend',ratenzahlungBis:'2027-01-24'},
      {category:'Wohnen',description:'Gutschrift',monthly:'-0,10'},{category:'Wohnen',description:'Null',monthly:0}]};
}

test('ODS-Tabellenzeilen erhalten Nullen, Sonderposten, Vorzeichen und das Ratenende',()=>{
  const l=sample(),c=app(l),reloaded=c.parseLivelihood(c.lebensunterhaltToOdsRows(l));
  assert.deepEqual(totals(c,reloaded),[1224.3,499.9,724.4,0]);
  assert.equal(reloaded.income[0].total,0);
  assert.equal(reloaded.income[2].__luSpecial,true);
  assert.equal(reloaded.expenses[0].ratenzahlungBis,'2027-01-24');
  assert.equal(reloaded.expenses[2].monthly,0);
});

async function workbook(c,clear=false){
  const bytes=fs.readFileSync(path.resolve(__dirname,'../assets/templates/Stammdaten_blank.xlsx'));
  const archive=c.openBook(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const parts=['xl/workbook.xml','xl/_rels/workbook.xml.rels','[Content_Types].xml','xl/worksheets/sheet6.xml'];
  const entries=await Promise.all(parts.map(async name=>({name,data:await archive.read(name)})));
  assert.equal(c.__luInjectSheet(entries),true);
  if(clear){
    const l=c.state.caseData.livelihood;
    l.income=[];l.expenses=[];
    assert.equal(c.__luHasData(),false);
    c.luRememberEmpty(l);
    assert.equal(c.__luHasData(),true);
    assert.equal(c.__luInjectSheet(entries),true);
  }
  const xml=new TextDecoder().decode(entries[3].data);
  assert.equal(XMLValidator.validate(xml),true);
  const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,trimValues:false});
  const shared=parser.parse(new TextDecoder().decode(await archive.read('xl/sharedStrings.xml'))).sst.si;
  const text=t=>t?.['#text']??t;
  const grid=parser.parse(xml).worksheet.sheetData.row.map(({c:cells})=>{
    const row=[];
    for (const cell of [cells??[]].flat()) {
      const type=cell['@_t'],s=shared[cell.v];
      row[cell['@_r'].charCodeAt(0)-65]=type==='s'?text(s.t)??[s.r].flat().map(x=>text(x.t)).join(''):
        type==='inlineStr'?text(cell.is.t):cell.v==null?'':Number(cell.v);
    }
    return row;
  });
  const read=c.parseLivelihood(grid);
  assert.deepEqual(totals(c,read),totals(c));
  assert.equal(read.income.length,c.state.caseData.livelihood.income.length);
  assert.equal(read.expenses.length,c.state.caseData.livelihood.expenses.length);
  if(clear)return xml;
  assert.equal(read.expenses[0].ratenzahlungBis,'2027-01-24');
  assert.equal(read.expenses[0].creditor,'Haus $1 & $2');
  assert.ok(read.income.some(e=>e.__luSpecial===true&&e.monthly===100));
  return xml;
}

test('XLSX-Originalvorlage liefert dieselben Zeilen, Summen, Formeln und gespeicherten Ergebnisse',async()=>{
  const c=app(sample()),xml=await workbook(c);
  assert.match(xml,/<c r="F60"[^>]*><f>SUM\(F7:F59\)<\/f><v>1224.3<\/v>/);
  assert.match(xml,/<c r="M60"[^>]*><f>SUM\(M7:M59\)<\/f><v>499.9<\/v>/);
  assert.match(xml,/<c r="F62"[^>]*><f>F60-M60<\/f><v>724.4<\/v>/);
  assert.match(xml,/<c r="F66"[^>]*><v>100<\/v>/);
  assert.match(xml,/<c r="M9"[^>]*><v>0<\/v>/);
  assert.match(xml,/<c r="O7"[^>]*><is><t[^>]*>2027-01-24/);
});

test('Nach Löschen des letzten Postens sind auch die zuletzt belegten Excel-Zellen leer',async()=>{
  const xml=await workbook(app(sample()),true);
  assert.doesNotMatch(xml,/Altersrente|Gutschrift|Besonderer Posten/);
  assert.match(xml,/<f>F60-M60<\/f><v>0<\/v>/);
});

test('XLSX-Überlauf in einer Kategorie behält alle Positionen und die korrekte Differenz',async()=>{
  const l=sample();
  for(let i=0;i<5;i++)l.expenses.push({category:'Wohnen',description:'Zusatz '+i,monthly:1});
  const xml=await workbook(app(l));
  for(let i=0;i<5;i++)assert.equal(xml.split('Zusatz '+i).length,2);
  assert.match(xml,/<f>F\d+-M\d+<\/f><v>719.4<\/v>/);
});

test('Aus den Monatszeilen erzeugtes Vermögensverzeichnis enthält die saldierten PDF-Summen',async()=>{
  const l=sample(),c=app(l);
  const f=fixture({avi_income:c.luReportRows(l.income,'income'),avi_expenses:c.luReportRows(l.expenses,'expenses'),asset_inventory_items:[]});
  const pdf=await PDFLib.PDFDocument.load((await f.create()).bytes);
  const form=pdf.getForm();
  assert.equal(form.getTextField('vvz_income_total').getText(),'1.224,30');
  assert.equal(form.getTextField('vvz_expense_total').getText(),'499,90');
});

test('Fehlerhafter Altwert wird im PDF weder unbemerkt gerundet noch als Null ausgegeben',async()=>{
  const c=app({income:[{description:'Rente',monthly:'1,999'}],expenses:[]});
  const f=fixture({avi_income:c.luReportRows(c.state.caseData.livelihood.income,'income'),avi_expenses:[],asset_inventory_items:[]});
  await assert.rejects(f.create(),/Betrag prüfen/);
});
