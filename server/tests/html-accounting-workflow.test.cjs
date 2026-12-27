'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const PDFLib=require('pdf-lib');
const browserPdf=new vm.Script(fs.readFileSync(require.resolve('pdf-lib/dist/pdf-lib.min.js'),'utf8'));
const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
const inline=id=>html.split('<script id="'+id+'">')[1].split('</script>')[0];
const periods=fs.readFileSync(path.resolve(__dirname,'../frontend/report-periods.js'),'utf8');
const script=inline('accounting-v157-script').replace('Object.assign(window,{ACC_ID,','Object.assign(window,{accTotals,accAIContext,ACC_ID,');
function context(instrument=false){
  const c={
    console,TextDecoder,Intl,setTimeout,clearTimeout,Uint8Array,ArrayBuffer,crypto:require('node:crypto').webcrypto,
    state:{reports:{accounting:{fields:{},meta:{periodFrom:'01.01.2026',periodTo:'31.12.2026'}}},caseData:{care:{},person:{}},accounting:{accounts:[]}},
    SCHEMAS:{},currentReport:'',saveState(){},messages:[],toast(v){c.messages.push(v)},confirm(){return true},
    reportFieldValue(){return ''},document:{readyState:'loading',documentElement:{},addEventListener(){},getElementById(){return null},querySelectorAll(){return []}},
    addEventListener(){},MutationObserver:class {observe(){}},fullName:()=> 'Anna Muster', OFFICE:{name:'Muster'},
    aiProviderKeyConfigured:()=>false,ensureAIConfig:()=>({})
  };
  c.window=c;
  vm.createContext(c);
  browserPdf.runInContext(c);
  vm.runInContext(periods,c);
  const check='function accRunPlausibility(render=true){';
  c.checkCount=0;
  vm.runInContext(instrument?script.replace(check,check+'window.checkCount++;'):script,c);
  return c;
}
const file=rows=>new File(['Buchungstag;Betrag;Saldo;Verwendungszweck;Name Zahlungsbeteiligter\n'+rows.join('\n')],'konto.csv');
async function load(c,f){
  await c.accImportBankFiles({files:[f]});
  const a=c.accReport();
  assert.ok(a.accounts.length,JSON.stringify([a.sources,c.messages]));
  return a.accounts[0];
}
function sample(){
  return file(['31.12.2025;10;110;Vorjahr;Alte Firma','01.01.2026;0,10;110,10;Erster;Muster AG','01.01.2026;0,20;110,30;Zweiter;Muster AG',
    '31.12.2026;-0,20;110,10;Letzter;Muster AG','01.01.2027;-20;90,10;Folgejahr;Neue Firma']);
}
test('CSV, Tagesreihenfolge und Salden stimmen an beiden Grenzen und nach erneutem Laden',async()=>{
  const c=context(),x=await load(c,sample());
  assert.equal(x.transactions.length,5);
  assert.equal(x.openingBalance,110);
  assert.equal(x.income,0.3);
  assert.equal(x.expenses,-0.2);
  assert.equal(x.closingBalance,110.1);
  assert.equal(c.accTotals().difference,0);
  assert.equal(c.accRunPlausibility(false).filter(i=>i.type==='outside_period').length,2);
  c.accSetPeriod('periodFrom','2026-03-01');
  c.accRenumber();
  assert.equal(x.openingBalance,110.3);
  assert.equal(x.income,0);
  const packed=JSON.parse(JSON.stringify(c.__accPack()));
  c.__accUnpack(packed);
  const after=c.accReport().accounts[0];
  assert.equal(after.transactions.length,5);
  assert.equal(after.closingBalance,110.1);
  assert.equal(after.statementClosing,110.1);
  assert.equal(after.transactions.filter(t=>t.bookingNo).length,1);
});
test('Mehrere Konten und Soll/Haben mit Nullen, gleichlautende Buchungen bleiben erhalten',async()=>{
  const c=context(),row='01.01.2026;0;7,18;DE11000000000000000001;Buchung';
  const f=new File([['Buchungstag;Soll;Haben;IBAN Auftragskonto;Verwendungszweck',row,row,
    '02.01.2026;7,20;0;DE11000000000000000002;Buchung'].join('\n')],'beide.csv');
  const first=await load(c,f);
  await load(c,f);
  assert.equal(c.accReport().sources.length,1);
  assert.equal(c.accReport().accounts.length,2);
  assert.equal(first.transactions.length,2);
  assert.equal(first.income,14.36);
  assert.equal(c.accReport().accounts[1].expenses,-7.2);
});


async function contents(bytes){
  const pdf=await PDFLib.PDFDocument.load(bytes);
  const fragments=[];
  for(const page of pdf.getPages()){
    const streams=page.node.Contents();
    for(let i=0;i<streams.size();i++){
      const raw=PDFLib.decodePDFRawStream(streams.lookup(i)).decode();
      for(const item of Buffer.from(raw).toString('latin1').matchAll(/<([0-9A-F]+)> Tj/g)){
        fragments.push(Buffer.from(item[1],'hex').toString('latin1'));
      }
    }
  }
  return fragments.join('\n');
}
test('PDF-Buchungsliste und Übersicht enthalten nur den Zeitraum und alle Positionen',async()=>{
  const c=context(),x=await load(c,sample());
  const a=c.accReport();
  a.gifts=[{recipient:'Ausserhalb',date:'2027-01-01',amount:3},{recipient:'Innerhalb',date:'2026-12-31',amount:1.55}];
  a.liabilities=[{creditor:'Testbank',reason:'Kredit',start:525.23,end:421.87}];
  const summary=await contents(await c.accBuildSummaryPdf());
  for(const name of ['Innerhalb','Testbank','421,87','110,10','1,55'])assert.ok(summary.includes(name),name);
  assert.doesNotMatch(summary,/Ausserhalb/);
  const list=await contents(await c.accBuildAccountPdf(x));
  assert.match(list,/Erster/);
  assert.match(list,/Letzter/);
  assert.doesNotMatch(list,/Vorjahr|Folgejahr|Alte Firma|Neue Firma/);
  c.accSetPeriod('periodFrom','2027-01-01');
  await assert.rejects(c.accBuildSummaryPdf(),/Berichtszeitraum/);
  await assert.rejects(c.accBuildAccountPdf(x),/Berichtszeitraum/);
});
test('Unklare Beträge, fehlender Anfang und manuelle Saldenfehler sind korrigierbar',async()=>{
  const c=context(),x=await load(c,file(['30.03.2026;;;Leer;Institut','31.03.2026;unbekannt;;Unklar;Institut']));
  assert.equal(c.accRunPlausibility(false).filter(i=>i.type==='amount').length,2);
  assert.equal(c.accTotals().opening,null);
  await assert.rejects(c.accBuildAccountPdf(x),/Betrag/);
  for(const t of x.transactions)c.accUpdateTransaction(x.id,t.id,'amount','-5,10');
  await assert.rejects(c.accBuildSummaryPdf(),/Anfangsbestand/);
  c.accSetAccount(x.id,'openingBalance','100');
  c.accSetAccount(x.id,'closingBalance','88,90');
  await assert.rejects(c.accBuildSummaryPdf(),/Endbestand/);
  c.accSetAccount(x.id,'closingBalance','');
  await c.accBuildSummaryPdf();
  assert.equal(x.closingBalance,89.8);
});
test('Neues Einlesen, Quelllöschung und Belegzuordnungen bleiben konsistent',async()=>{
  const c=context(),x=await load(c,file(['01.02.2026;-1;9;Buchung;Institut']));
  await load(c,file(['01.03.2026;-2;7;Buchung;Institut']));
  const a=c.accReport();
  assert.equal(a.sources.length,2);
  const inv={id:'inv',name:'Original.pdf',status:'ready',total:1};
  a.invoices.push(inv);
  c.accAssignInvoice(inv.id,x.id+'|'+x.transactions[0].id);
  await assert.rejects(c.accBuildReceiptsPdf(x),/Originalbeleg/);
  c.accSetPeriod('periodFrom','2026-03-01');
  assert.equal(await c.accBuildReceiptsPdf(x),null);
  c.accDeleteSource(a.sources[0].id);
  assert.equal(a.invoices.length,1);
  assert.equal(inv.assignments.length,0);
  assert.equal(x.transactions.length,1);
});
test('Ein später Dateizugriff kann keine Buchungen in einen anderen Fall schreiben',async()=>{
  const c=context(),f=sample();
  const importing=c.accImportBankFiles({files:[f]});
  c.state.accounting={accounts:[]};
  await importing;
  assert.equal(c.accReport().sources.length,0);
  assert.equal(c.accReport().accounts.length,0);
});


test('Manuelle Aufhebung bleibt erhalten, die Automatik verplant eine Buchung nur einmal und centgenau',async()=>{
  const c=context(),x=await load(c,file(['01.02.2026;-100;9;Rechnung A123;Muster AG']));
  const a=c.accReport();
  const inv={name:'Original.pdf',status:'ready',issuer:'Muster AG',invoiceDate:'2026-02-01',invoiceNumber:'A123',total:100};
  a.invoices.push({...inv,id:'a'},{...inv,id:'b'},{...inv,id:'c',total:100.01});
  c.accGenerateMatches();
  const assigned=()=>a.invoices.filter(y=>y.assignments.length);
  assert.equal(assigned().length,1);
  assert.equal(assigned()[0].assignments[0].transactionId,x.transactions[0].id);
  c.accAssignInvoice('a','');
  c.accGenerateMatches();
  assert.equal(assigned().length,1);
  assert.equal(assigned()[0].id,'b');
  c.accAssignInvoice('b','');
  c.accGenerateMatches();
  assert.equal(assigned().length,0);
  c.accBulkAutoAssignV1578();
  assert.equal(assigned().length,1);
  assert.equal(assigned()[0].total,100);
});
test('Mehrere gleich benannte Vermögenspositionen und Schulden werden pro Stichtag addiert',()=>{
  const c=context(),asset={category:'Test',details:'Anteil',institution:'Institut'};
  c.state.caseData.assets={begin:[{...asset,amount:0.1},{...asset,amount:0.2}],end:[{...asset,amount:2}],
    debtsBegin:[{...asset,amount:21},{...asset,amount:4}],debtsEnd:[{...asset,amount:13}]};
  c.accAddAssetsFromMaster();
  c.accAddAssetsFromMaster();
  const a=c.accReport();
  assert.equal(a.assets.length,1);
  assert.equal(a.assets[0].start,0.3);
  assert.equal(a.assets[0].end,2);
  assert.equal(a.liabilities.length,1);
  assert.equal(a.liabilities[0].start,25);
  assert.equal(a.liabilities[0].end,13);
});
function exportDialog(c){
  const files=[],eo={bcc:'alt@example.invalid'};
  Object.assign(c,{document:{...c.document,title:''},yymmdd:()=> '260101',withSignatureSuffix:s=>s,closeModal(){},getExportOptions:()=>eo,
    console:{...console,info(){},error:e=>c.messages.push(String(e))}});
  vm.runInContext(inline('v15734-accounting-standard-export'),c);
  vm.runInContext(inline('v15738-accounting-export-standard'),c);
  vm.runInContext(inline('v15748-accounting-unified-export-script'),c);
  c.accBindExportCase();
  c.accDownload=(bytes,name)=>files.push({bytes,name});
  c.downloadZip=(entries,name)=>files.push({entries,name});
  Object.assign(c.Sacc,{recipient:'blank',filename:'Anlage.pdf'});
  return files;
}
test('Exportdialog bricht bei fehlenden Belegen ab, bindet das Original und leert Falldaten beim Wechsel',async()=>{
  const c=context(),x=await load(c,sample()),a=c.accReport(),files=exportDialog(c);
  const inv={id:'a',name:'Beleg.pdf',status:'ready',total:0.2,type:'pdf'};
  a.invoices.push(inv);
  c.accAssignInvoice(inv.id,x.id+'|'+x.transactions[3].id);
  c.Sacc.mode='full';
  await c.accstdRun();
  assert.equal(files.length,0);
  assert.match(c.messages.join(' '),/Originalbeleg/);
  const doc=await PDFLib.PDFDocument.create();
  doc.addPage().drawText('Originalrechnung');
  c.accInvoiceFiles.set(inv.id,new File([await doc.save()],inv.name));
  await c.accstdRun();
  assert.equal(files.length,1,c.messages.join(' '));
  assert.equal(files[0].name,'Anlage.pdf');
  const text=await contents(files[0].bytes);
  assert.match(text,/Originalrechnung/);
  assert.match(text,/Beleg E01/);
  assert.match(text,/Letzter/);
  assert.equal(c.state.ui.exportOptions.accounting.bcc,'');
  c.Sacc.selected.add('Kontakt');
  c.Sacc.attachments.push({type:'external'});
  c.state.accounting={};
  c.accBindExportCase();
  assert.equal(c.Sacc.selected.size,0);
  assert.equal(c.Sacc.attachments.length,0);
  assert.equal(c.Sacc.filename,'');
});
test('Gleiche Zusammenstellung in Vorschau und Export, kollisionsfreie ZIP-Namen',async()=>{
  const c=context();
  await load(c,sample());
  const files=exportDialog(c),doc=await PDFLib.PDFDocument.create();
  doc.addPage().drawText('Zusatzblatt');
  const extra=await doc.save();
  c.accstdAttBytes=async()=>extra;
  c.createLetterheadPdf=async()=>extra;
  c.Sacc.mode='lists';
  c.Sacc.includeLetter=true;
  c.Sacc.attachments.push({name:'Anlage.pdf'});
  let preview;
  c.showDocumentPreview=async({label,generate})=>{
    assert.equal(label,'Rechnungslegung');
    preview=await generate();
  };
  await c.accuPreview();
  await c.accstdRun();
  assert.ok(preview,c.messages.join(' '));
  const result=await contents(files[0].bytes);
  assert.equal(result,await contents(preview));
  assert.equal(result.match(/Zusatzblatt/g).length,2);
  c.Sacc.attachmentOutput='separate';
  await c.accstdRun();
  assert.equal(files[1].name,'Anlage.zip');
  assert.equal(files[1].entries[1].name,'Anlage (2).pdf');
});


test('Bankumsätze ohne Kennung werden mit ihrer Häufigkeit abgeglichen, beide Datumsgrenzen gelten',()=>{
  const c=context(),txn={bookingDate:'2026-09-10',amount:'-7,50',purpose:'Abschlag',counterparty:'Musterbank'};
  const payload={iban:'DE11000000000000000003',rows:[{...txn,bookingDate:'2027-01-01'},txn,txn,{...txn,bookingDate:'2025-12-30'}]};
  assert.equal(c.__accImportBankTxns(payload).neu,4);
  assert.equal(c.__accImportBankTxns(payload).neu,0);
  assert.equal(c.accReport().accounts[0].transactions.length,4);
  assert.equal(c.accTotals().expenses,-15);
  assert.equal(c.accReport().sources.length,1);
  assert.equal(c.accAIContext().accounts[0].transactions,2);
});
test('Gegenläufige Saldenfehler in zwei Konten heben sich in der Prüfung nicht auf',async()=>{
  const c=context(),a=c.accReport();
  a.accounts=[
    {name:'Bank A',openingBalance:100,openingManual:true,statementClosing:105,transactions:[]},
    {name:'Bank B',openingBalance:100,openingManual:true,statementClosing:95,transactions:[]}
  ];
  assert.equal(c.accRunPlausibility(false).filter(x=>x.type==='balance_mismatch').length,2);
  assert.equal(c.accTotals().difference,10);
  await assert.rejects(c.accBuildSummaryPdf(),/Saldenabweichung/);
});
test('Unlesbare Soll-Position und leerer Buchungstag werden zur Prüfung vorgelegt',async()=>{
  const c=context();
  const x=await load(c,new File([['Buchungstag;Soll;Haben;Verwendungszweck','01.01.2026;unbekannt;0;Unklar',';1,20;0;Fehlt'].join('\n')],'konto.csv'));
  assert.equal(x.transactions.length,2);
  const types=c.accRunPlausibility(false).map(i=>i.type);
  assert.ok(types.includes('amount'));
  assert.ok(types.includes('date'));
});


test('Ein Prüfablauf je Gesamtausgabe, neue Prüfung nach Änderungen und unveränderte Einzel-PDF',async()=>{
  const c=context(true),a=c.accReport();
  a.accounts=[1,2,3].map(i=>({id:'K'+i,openingBalance:100,openingManual:true,name:'Konto '+i,transactions:[
    {id:'T'+i,bookingDate:'2026-03-01',amount:-20,counterparty:'Firma '+i,purpose:'Test',type:'Lastschrift'}
  ]}));
  const parts=await c.accBuildOutputParts('full');
  assert.equal(c.checkCount,1);
  assert.equal(parts.length,4);
  for(const part of parts){
    assert.equal(c.accPdfPageCount(part.bytes),1);
    assert.equal(await c.accMergePdfs([part.bytes]),part.bytes);
  }
  assert.equal(c.accPdfPageCount(await c.accMergePdfs(parts.map(p=>p.bytes))),4);
  a.accounts[2].transactions[0].amount=null;
  await assert.rejects(c.accBuildOutputParts('lists'),/Betrag/);
  assert.equal(c.checkCount,2);
  await assert.rejects(c.accBuildOutputParts('receipts'),/Betrag/);
  assert.equal(c.checkCount,3);
  await assert.rejects(c.accBuildOutputParts('full'),/Betrag/);
  assert.equal(c.checkCount,4);
});
test('Mehrseitige Originale werden pro Konto nur einmal gelesen und getrennt gestempelt',async()=>{
  const c=context(true),a=c.accReport();
  a.accounts=[1,2].map(i=>({id:'K'+i,openingBalance:100,openingManual:true,name:'Konto '+i,transactions:[
    {id:'T'+i,bookingDate:'2026-03-01',amount:-20,counterparty:'Firma '+i,purpose:'Test',type:'Lastschrift'},
    {id:'Alt'+i,bookingDate:'2025-03-01',amount:-10,counterparty:'Alt',purpose:'Vorjahr',type:'Lastschrift'}
  ]}));
  a.invoices=[{id:'scan',status:'ready',issuer:'Institut',name:'Beleg.pdf',type:'pdf',total:50,assignments:[
    {accountId:'K1',transactionId:'T1',amount:20},{accountId:'K2',transactionId:'T2',amount:20},
    {accountId:'K1',transactionId:'Alt1',amount:10}
  ]}];
  const doc=await PDFLib.PDFDocument.create();
  doc.addPage().drawText('Seite eins');
  doc.addPage().drawText('Seite zwei');
  c.accInvoiceFiles.set('scan',new File([await doc.save()],'scan.pdf'));
  const loadPdf=c.PDFLib.PDFDocument.load;
  let loads=0;
  c.PDFLib.PDFDocument.load=async function(...args){loads++;return loadPdf.apply(this,args)};
  const parts=await c.accBuildOutputParts('full');
  assert.equal(c.checkCount,1);
  assert.equal(loads,2);
  assert.equal(parts.length,5);
  for(const i of [1,2]){
    const list=parts[2*i-1],receipt=parts[2*i];
    assert.equal(c.accPdfPageCount(receipt.bytes),2);
    const text=await contents(receipt.bytes);
    assert.match(text,/Seite zwei/);
    assert.ok(text.includes('Buchung U'+i+'/001'));
    assert.ok(!text.includes('Buchung U'+(3-i)+'/001'));
    assert.doesNotMatch(await contents(list.bytes),/Vorjahr/);
  }
});
test('Während der Ausgabe geänderte Buchungen verhindern ein gemischtes PDF',async()=>{
  const c=context(),x=await load(c,sample());
  const output=c.accBuildOutputParts('full');
  x.transactions[1].amount=123;
  await assert.rejects(output,/während der Ausgabe geändert/);
});

