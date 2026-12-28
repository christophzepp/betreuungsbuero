
/* ===== Version 1.57: automatisierte Rechnungslegung ===== */
(function(){
'use strict';
const ACC_ID='accounting';
const ACC_DATA_VERSION=2;
const accBankFiles=new Map();
const accInvoiceFiles=new Map();
const accTextCache=new Map();
const accMoneyFmt=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
const accDateFmt=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});

function accEsc(v){try{return esc(v??'')}catch(_){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}}
function accAttr(v){try{return escAttr(v??'')}catch(_){return accEsc(v)}}
function accId(prefix='acc'){return prefix+'_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,9)}
function accNorm(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim()}
function accCompact(v){return String(v??'').replace(/\s+/g,' ').trim()}
function accNum(v){
  if(typeof v==='number')return Number.isFinite(v)?v:null;
  let s=String(v??'').trim();if(!s)return null;
  /* V1.59.2 (Rechenkern-Audit A8/A9) - Betragserkennung.
     A9: `\($` prueft auf eine oeffnende Klammer am ENDE der Zeichenkette; gemeint war die
         SCHLIESSENDE. Folge: '(1.234,56)' (Soll-Schreibweise vieler Auszuege) wurde als
         +1.234,56 gelesen - ein Soll als Haben. Ebenso fehlten das nachgestellte Minus
         ('1.234,56-' ergab NaN -> null -> Zeile still uebersprungen bzw. 0,00 EUR) und die
         ausgeschriebenen Kennzeichen ('1.234,56 SOLL' war positiv, weil \bS\b nicht greift).
     A8: Bei reinem Text ('H', 'Saldo', 'EUR') blieb nach dem Entfernen der Buchstaben ein
         leerer String uebrig; Number('') ist 0 und endlich, also lieferte accNum 0 statt null
         - entgegen dem Kommentar in accRecomputeBalances. Gemessen: Saldo-Zelle 'H' ->
         Anfangsbestand 100 statt 1000, Saldenabweichung 900,00 EUR; ein unlesbarer Betrag
         wurde zu einer 0,00-EUR-Buchung in der Rechnungslegung. Ohne Ziffer: null. */
  if(!/\d/.test(s))return null;
  const habenV1592=/(^|[^A-Za-z])(H|HABEN)([^A-Za-z]|$)/i.test(s);
  const neg=!habenV1592&&(/^-/.test(s)||/-\s*$/.test(s)||/^\(\s*[^()]*\d[^()]*\s*\)$/.test(s)||/(^|[^A-Za-z])(S|SOLL)([^A-Za-z]|$)/i.test(s));
  s=s.replace(/[()€$£\sA-Za-z]/g,'').replace(/-/g,'');if(!s)return null;
  if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');
  else if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
  const n=Number(s);if(!Number.isFinite(n))return null;const outV1592=neg?-Math.abs(n):n;return outV1592===0?0:outV1592;
}
function accMoney(v,currency='EUR'){const n=Number(v);if(!Number.isFinite(n))return '–';try{return new Intl.NumberFormat('de-DE',{style:'currency',currency:currency||'EUR'}).format(n)}catch(_){return n.toFixed(2)+' €'}}
/* V1.59.2 (Rechenkern-Audit C1/C2/C3) - Datumshelfer.
   C1: `new Date(x).toISOString()` liest ein LOKALES Datum als UTC. In Europe/Berlin wird aus
       lokaler Mitternacht der Vortag: 'Feb 1, 2026' -> 2026-01-31 und new Date(2026,0,1) ->
       2025-12-31 - das kippt ueber die Jahresgrenze der Rechnungslegung. Beide Stellen lesen
       jetzt die ORTSZEIT-Bestandteile.
   C3: ein nicht existierender Tag ('29.02.2025') wurde durchgereicht und spaeter als
       01.03.2025 gerendert. accIsoIfRealV1592 weist ihn ab. */
function accIsoLocalV1592(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function accIsoIfRealV1592(y,mo,d){if(!Number.isFinite(y)||!Number.isFinite(mo)||!Number.isFinite(d))return '';const t=new Date(y,mo-1,d,12);return (t.getFullYear()===y&&t.getMonth()===mo-1&&t.getDate()===d)?accIsoLocalV1592(t):''}
function accDate(v,yearHint){
  if(v instanceof Date&&!isNaN(v))return accIsoLocalV1592(v);
  if(typeof v==='number'&&Number.isFinite(v)&&v>0&&v<100000){const d=new Date(Date.UTC(1899,11,30)+Math.round(v*86400000));return d.toISOString().slice(0,10)}
  let s=String(v??'').trim();if(!s)return '';
  /* C2: die drei Muster verlangten Zeilenende - ein deutsches Datum MIT Uhrzeit
     ('01.02.2026 14:35', wie es CSV- und OCR-Quellen liefern) fiel in den Rueckfallzweig und
     wurde dort US-amerikanisch als 2026-01-02 gelesen, Tag und Monat vertauscht, voellig
     stumm. Eine angehaengte Uhrzeit wird jetzt abgeschnitten statt umgedeutet. */
  let m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[\sT,].*)?$/);if(m)return accIsoIfRealV1592(Number(m[1]),Number(m[2]),Number(m[3]));
  m=s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})(?:[\s,].*)?$/);if(m){let y=Number(m[3]);if(y<100)y+=y<70?2000:1900;return accIsoIfRealV1592(y,Number(m[2]),Number(m[1]))}
  m=s.match(/^(\d{1,2})[.\/-](\d{1,2})[.]?$/);if(m&&yearHint)return accIsoIfRealV1592(Number(yearHint),Number(m[2]),Number(m[1]));
  const d=new Date(s);return isNaN(d)?'':accIsoLocalV1592(d);
}
function accDateDE(v){if(!v)return '–';const d=new Date(v+'T12:00:00');return isNaN(d)?String(v):accDateFmt.format(d)}
function accDays(a,b){if(!a||!b)return 9999;return Math.abs((new Date(a+'T12:00:00')-new Date(b+'T12:00:00'))/86400000)}
function accHash(text){let h=2166136261;for(const c of String(text)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return (h>>>0).toString(36)}
function accLast4(iban){return String(iban||'').replace(/\s/g,'').slice(-4)||'ohne IBAN'}
function accSafeName(s){try{return safeName(s)}catch(_){return String(s||'Datei').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()}}
function accFullName(){try{return fullName()||'Betreute Person'}catch(_){return [state?.caseData?.person?.firstName,state?.caseData?.person?.lastName].filter(Boolean).join(' ')||'Betreute Person'}}
function accSave(){
  if(window.__accountingMobile?.batching())return;
  try{
    const a=accEnsure();
    if(state?.reports?.accounting){
      state.reports.accounting.meta=state.reports.accounting.meta||{};
      if(!state.reports.accounting.meta.periodFrom)state.reports.accounting.meta.periodFrom=a.periodFrom?accDateDE(a.periodFrom):'';
      if(!state.reports.accounting.meta.periodTo)state.reports.accounting.meta.periodTo=a.periodTo?accDateDE(a.periodTo):'';
      state.reports.accounting.meta.updatedAt=new Date().toISOString();
    }
    saveState();
    /* V1.59.0: Server-Sync des Rechnungslegungs-Arbeitsstands anstossen. Der Echtzeit-Block
       liegt SPAETER in der Datei - deshalb zur Laufzeit aufgeloest und typgeprueft. */
    try{if(typeof window.__accScheduleSync==='function')window.__accScheduleSync()}catch(_e){}
  }catch(e){console.error(e)}
}
function accToast(s){try{toast(s)}catch(_){console.info(s)}}

function accDefaultAssets(){return [
  ['Grundvermögen',''],['Erwerbsgeschäft',''],['Bargeld und Bankguthaben',''],['Forderungen',''],['Haushaltsgegenstände',''],['Kunstgegenstände und Schmuck',''],['Gebrauchsgegenstände',''],['Maschinen und Geräte',''],['Fahrzeuge',''],['Beteiligungen',''],['Sonstiges Vermögen','']
].map(([category,description])=>({id:accId('asset'),category,description,start:null,end:null}));}
function accEnsure(){
  state.accounting=state.accounting&&typeof state.accounting==='object'?state.accounting:{};
  const a=state.accounting;
  a.version=ACC_DATA_VERSION;a.periodFrom=a.periodFrom||accDate(state?.reports?.accounting?.meta?.periodFrom)||'';a.periodTo=a.periodTo||accDate(state?.reports?.accounting?.meta?.periodTo)||'';
  a.activeStep=Math.min(6,Math.max(1,Number(a.activeStep)||1));a.accounts=Array.isArray(a.accounts)?a.accounts:[];a.sources=Array.isArray(a.sources)?a.sources:[];a.invoices=Array.isArray(a.invoices)?a.invoices:[];
  a.assets=Array.isArray(a.assets)&&a.assets.length?a.assets:accDefaultAssets();a.liabilities=Array.isArray(a.liabilities)?a.liabilities:[];a.gifts=Array.isArray(a.gifts)?a.gifts:[];
  a.review=a.review&&typeof a.review==='object'?a.review:{issues:[],groups:[],aiGroups:[],chat:[]};a.settings=Object.assign({dateTolerance:21,amountTolerance:.02,receiptThreshold:50,autoAssignScore:86},a.settings||{});
  a.ui=Object.assign({accountFilter:'all',query:'',issueFilter:'all',invoiceFilter:'all'},a.ui||{});
  for(const account of a.accounts){
    account.id=account.id||accId('konto');account.transactions=Array.isArray(account.transactions)?account.transactions:[];account.sourceIds=Array.isArray(account.sourceIds)?account.sourceIds:[];account.currency=account.currency||'EUR';
    for(const t of account.transactions){t.id=t.id||accId('txn');t.assignments=Array.isArray(t.assignments)?t.assignments:[];t.currency=t.currency||account.currency||'EUR';}
  }
  for(const inv of a.invoices){inv.id=inv.id||accId('inv');inv.assignments=Array.isArray(inv.assignments)?inv.assignments:[];inv.suggestions=Array.isArray(inv.suggestions)?inv.suggestions:[];inv.receiptNos=inv.receiptNos&&typeof inv.receiptNos==='object'?inv.receiptNos:{};}
  a.review.issues=Array.isArray(a.review.issues)?a.review.issues:[];a.review.groups=Array.isArray(a.review.groups)?a.review.groups:[];a.review.aiGroups=Array.isArray(a.review.aiGroups)?a.review.aiGroups:[];a.review.chat=Array.isArray(a.review.chat)?a.review.chat:[];
  return a;
}
function accReport(){return accEnsure()}
function accFindAccount(id){return accReport().accounts.find(x=>x.id===id)}
function accFindTxn(id){for(const a of accReport().accounts){const t=a.transactions.find(x=>x.id===id);if(t)return {account:a,txn:t}}return null}
function accFindInvoice(id){return accReport().invoices.find(x=>x.id===id)}
function accReceiptNo(inv,accountId=''){return (accountId&&inv?.receiptNos?.[accountId])||inv?.receiptNo||''}

function accAccountKey(o){const iban=String(o?.iban||'').replace(/\s/g,'').toUpperCase();if(iban)return 'iban:'+iban;return 'fallback:'+accNorm([o?.bank,o?.name,o?.type].join('|'))}
function accTxnKey(t){return accHash([t.bookingDate,t.valueDate,Number(t.amount||0).toFixed(2),accNorm(t.counterparty),accNorm(t.purpose),accNorm(t.type)].join('|'))}
/* --- V1580: Abgleich Datei <-> Bankabruf --------------------------------------------------
   accTxnKey (oben) bleibt UNVERAENDERT der harte Schluessel des Datei-Imports: er enthaelt
   Buchungsart und Verwendungszweck und darf das auch, weil beim Datei-zu-Datei-Vergleich beide
   Seiten dieselbe Aufbereitung durchlaufen haben. Fuer den Vergleich Datei <-> Bankabruf ist er
   untauglich: der Datei-Weg bildet die Buchungsart ueber
   accDisplayBookingTypeV1575(originalType||accInferType(purpose),purpose) aus dem Auszugstext
   ('Dauerauftrag', 'Kartenzahlung', 'Rente / Pensionszahlung'), waehrend die Bankroute
   ueberhaupt kein Buchungsart-Feld liefert; und den Verwendungszweck schreibt nur der Datei-Weg
   ueber accNormalizePurposeV1576 um. Die Schluessel koennen deshalb systematisch nicht
   uebereinstimmen - eine Typangleichung allein wuerde das NICHT heilen. Verglichen wird hier
   nur, was beide Wege gleich liefern: Buchungstag + Betrag auf den Cent; der Zahlungspartner
   entscheidet fein und nur, wenn er auf beiden Seiten erkannt ist. */
function accDubPartyV1580(t){
  const s=accNorm((t&&t.counterparty)||'');
  if(!s||/^(nicht eindeutig erkannt|unbekannt|notprovided|keine angabe)$/.test(s))return '';
  return s;
}
function accDubBucketV1580(t){return String((t&&t.bookingDate)||'')+'|'+Number((t&&t.amount)||0).toFixed(2)}
function accTxnDubKeyV1580(t){return accHash(accDubBucketV1580(t)+'|'+accDubPartyV1580(t))}
function accDubIndexV1580(list){
  const idx=new Map();
  for(const t of (Array.isArray(list)?list:[])){if(!t)continue;const b=accDubBucketV1580(t);if(!idx.has(b))idx.set(b,[]);idx.get(b).push(t)}
  return idx;
}
/* benutzt = Menge der bereits als Gegenstueck verbrauchten Buchungen. Ein Gegenstueck zaehlt
   nur EINMAL: zwei betragsgleiche Zahlungen desselben Tages, von denen die Datei nur eine
   enthaelt, duerfen nicht beide als Dublette gelten - sonst verschwaende die zweite, echte
   Zahlung aus der Rechnungslegung. */
function accDubMatchV1580(idx,t,benutzt){
  if(!idx||!idx.size||!t)return null;
  const arr=idx.get(accDubBucketV1580(t));if(!arr||!arr.length)return null;
  const p=accDubPartyV1580(t);let schwach=null;
  for(const o of arr){
    if(!o||o===t||(o.id&&t.id&&o.id===t.id))continue;
    if(benutzt&&benutzt.has(o))continue;
    const q=accDubPartyV1580(o);
    if(p&&q){if(p===q||(q.length>=4&&p.indexOf(q)>=0)||(p.length>=4&&q.indexOf(p)>=0))return o;continue}
    /* Zahlungspartner auf einer Seite nicht erkannt (z. B. Bargeldabhebung): Tag + Betrag
       genuegen dann fuer den HINWEIS - schwaecherer Treffer, wird zuletzt genommen. */
    if(!schwach)schwach=o;
  }
  return schwach;
}
function accDubMarkV1580(t,hit,quelle){
  if(!t||!hit)return false;
  t.needsReview=true;
  t.reviewReason='Mögliche Dublette zu '+quelle+'. Bitte prüfen, ob es zwei getrennte Zahlungen sind.';
  return true;
}
/* Reihenfolge der Bankzeilen wiederherstellen: die Serverroute sortiert booking_date DESC,
   rowid DESC (neueste zuerst). Unveraendert durchgereicht bleiben mehrere Buchungen DESSELBEN
   Tages verdreht; accRecomputeBalances leitet den Anfangsbestand dann aus der LETZTEN statt der
   ersten Buchung des ersten Tages ab - falscher Anfangs- UND Endbestand und eine frei erfundene
   Saldenabweichung. Absteigend geliefert wird deshalb umgedreht, danach stabil nach Buchungstag
   aufsteigend sortiert. Bereits aufsteigende Uebergaben bleiben unveraendert. */
function accBankRowsAufsteigendV1580(rows){
  const list=(Array.isArray(rows)?rows:[]).filter(Boolean);
  const d=x=>String((x&&x.bookingDate)||'');
  let ab=false,auf=false;
  for(let i=1;i<list.length;i++){const p=d(list[i-1]),c=d(list[i]);if(!p||!c)continue;if(c<p)ab=true;else if(c>p)auf=true}
  const roh=(ab&&!auf)?list.slice().reverse():list.slice();
  return roh.map((r,i)=>({r:r,i:i})).sort((x,y)=>d(x.r).localeCompare(d(y.r))||(x.i-y.i)).map(o=>o.r);
}
/* Anzeige-Buchungsart fuer Bankzeilen: dieselbe Ableitung wie im Datei-Import, damit dieselbe
   Zahlung im Bericht nach § 1865 BGB nicht je nach Importweg unter zwei verschiedenen
   Buchungsarten steht. Ergibt der Verwendungszweck nichts Bestimmtes, bleibt es beim bisherigen
   Lastschrift/Gutschrift - der Bankabruf hat kein Buchungsart-Feld, aus dem mehr zu holen waere. */
function accBankTypeV1580(purpose,amount){
  const p=String(purpose||'');
  let typ='';
  try{typ=accDisplayBookingTypeV1575(accInferType(p),p)}catch(_e){typ=''}
  if(!typ||typ==='Sonstige Buchung')typ=(Number(amount)||0)<0?'Lastschrift':'Gutschrift';
  return typ;
}
/* Eine Bankzeile in die Schreibweise des Datei-Imports bringen (Buchungsart, Verwendungszweck,
   Zahlungspartner). Wird sowohl von der Vorschau (Zaehlung) als auch von der Uebernahme benutzt,
   damit beide dasselbe vergleichen. */
function accBankRowAlsTxnV1580(r){
  const amount=Number(r&&r.amount)||0;
  const zweck=accNormalizePurposeV1576(String((r&&r.purpose)||''));
  return {bookingDate:String((r&&r.bookingDate)||''),amount:amount,purpose:zweck,
    counterparty:accSmartEntityV1575(String((r&&r.counterparty)||'')),
    currency:String((r&&r.currency)||''),type:accBankTypeV1580(zweck,amount)};
}
// Zentrale Salden-Berechnung eines Kontos (Nutzerwunsch: Endbestand automatisch aus den Bewegungen).
// - Einnahmen/Ausgaben = Summe aller Plus-/Minus-Buchungen.
// - statementClosing = laufender Saldo der LETZTEN Buchung des Kontoauszugs (Saldo-/Kontostand-Spalte),
//   also die UNABHÄNGIGE Kontrollgröße der Bank. Bleibt getrennt vom gemeldeten Endbestand, damit die
//   Saldenabweichungs-Prüfung (fehlende/falsche Buchung) weiter greift statt trivial 0 zu werden.
// - openingBalance: falls noch nicht gesetzt und ein laufender Saldo vorhanden ist, aus dem Saldo der
//   ersten Buchung abzüglich ihres Betrags abgeleitet (= Saldo VOR der ersten Buchung).
// - closingBalance (das gemeldete Endbestand-Feld) = Anfangsbestand + Einnahmen + Ausgaben, automatisch,
//   AUSSER die/der Nutzer:in hat den Endbestand von Hand überschrieben (closingManual) – dann bleibt er.
function accRecomputeBalances(account){
  if(!account||!Array.isArray(account.transactions))return;
  // accNum() liefert bei leer/null/'' ZUVERLÄSSIG null (Number(null) wäre fälschlich 0=„finite“).
  account.income=account.transactions.reduce((s,t)=>s+(Number(t.amount)>0?Number(t.amount):0),0);
  account.expenses=account.transactions.reduce((s,t)=>s+(Number(t.amount)<0?Number(t.amount):0),0);
  const withBalance=account.transactions.filter(t=>accNum(t.balance)!==null);
  if(withBalance.length){
    const first=withBalance[0],last=withBalance[withBalance.length-1];
    /* V1.59.2 (Rechenkern-Audit A10): Anfangsbestand und Kontrollgroesse duerfen nur aus einer
       Saldo-Spalte abgeleitet werden, die den Bestand auch WIRKLICH abdeckt.
       - openingBalance = Saldo VOR der ersten Buchung: nur belastbar, wenn die erste Buchung MIT
         Saldo auch die chronologisch erste Buchung des Kontos ist. Sonst fehlt alles davor.
       - statementClosing = unabhaengige Kontrollgroesse der Bank: nur belastbar, wenn die letzte
         Buchung MIT Saldo auch die chronologisch letzte ist. Mischt man Datei-Import (mit Saldo)
         und Bankabruf (ohne Saldo), stammte sie sonst aus der Mitte des Zeitraums und erzeugte
         eine Phantom-Saldenabweichung (gemessen: 350,00 EUR ueber vier Buchungen).
       Statt einer erfundenen Zahl bleibt der Wert offen - accRunPlausibility meldet dann
       'Anfangsbestand fehlt' bzw. vergleicht gar nicht erst. */
    if(!account.openingManual&&accNum(account.openingBalance)===null&&account.transactions[0]===first)
      account.openingBalance=Number((accNum(first.balance)-(accNum(first.amount)||0)).toFixed(2));
    // Laufender Saldo der letzten Buchung überschreibt einen ggf. aus einer Kontoübersicht
    // übernommenen Wert (zuverlässigste Quelle). Ohne Saldo-Spalte bleibt ein evtl. beim Import
    // gesetzter statementClosing erhalten (siehe accMergeParsed) und wird NICHT gelöscht.
    if(account.transactions[account.transactions.length-1]===last)
      account.statementClosing=Number(accNum(last.balance).toFixed(2));
    else
      account.statementClosing=null;   /* deckt den Bestand nicht ab - lieber keine Zahl als eine falsche */
  }
  const op=accNum(account.openingBalance);
  if(!account.closingManual&&op!==null)
    account.closingBalance=Number((op+account.income+account.expenses).toFixed(2));
}
function accSortNumberAccount(account,index){
  account.transactions.sort((x,y)=>(x.bookingDate||'').localeCompare(y.bookingDate||'')||(x.valueDate||'').localeCompare(y.valueDate||'')||(x.importOrder||0)-(y.importOrder||0));
  account.transactions.forEach((t,i)=>{t.bookingNo=`U${index+1}/${String(i+1).padStart(3,'0')}`});
  accRecomputeBalances(account);
}
function accSyncBankAsset(){
  /* Imported cash positions retain their own opening/closing values. Only the designated
     account aggregate is recalculated from the accounting accounts. */
  const a=accReport(),row=a.assets.find(x=>x.source!=='vermoegensaufstellung'&&(x.autoFromAccounts===true||String(x.category||'')==='Bargeld und Bankguthaben'));
  if(!row)return;
  const opening=a.accounts.reduce((sum,x)=>sum+(Number(x.openingBalance)||0),0),closing=a.accounts.reduce((sum,x)=>sum+(Number(x.closingBalance)||0),0);
  /* V1.59.2 (Rechenkern-Audit, Zusatzbefund): ungerundet landete hier eine Float-Summe
     (gemessen 9700.289999999999) im <input type="number" step="0.01"> der Vermoegensuebersicht
     und im gespeicherten JSON. Auf Cent runden. */
  row.start=Math.round(opening*100)/100;row.end=Math.round(closing*100)/100;row.autoFromAccounts=true;
  row.description=a.accounts.length?a.accounts.map(x=>`${x.name||x.type||'Konto'} ${accLast4(x.iban)} (${x.bank||'Institut offen'})`).join('; '):'';
}
function accRenumber(){const a=accReport();a.accounts.forEach(accSortNumberAccount);accAssignReceiptNumbers();accSyncBankAsset();}
function accAssignReceiptNumbers(){
  const a=accReport();
  for(const inv of a.invoices){inv.receiptNo='';inv.receiptNos={}}
  a.accounts.forEach((account)=>{
    const assigned=[];
    for(const inv of a.invoices){
      const matches=(inv.assignments||[]).filter(x=>x.accountId===account.id);
      if(matches.length)assigned.push({inv,first:Math.min(...matches.map(x=>account.transactions.findIndex(t=>t.id===x.transactionId)).filter(x=>x>=0))});
    }
    assigned.sort((x,y)=>x.first-y.first||String(x.inv.invoiceDate||'').localeCompare(y.inv.invoiceDate||''));
    const byTxn=new Map();
    for(const x of assigned){
      const ass=(x.inv.assignments||[]).filter(z=>z.accountId===account.id),key=ass.map(z=>z.transactionId).sort().join('|')||x.inv.id;
      if(!byTxn.has(key))byTxn.set(key,[]);byTxn.get(key).push(x.inv);
    }
    let n=1;
    for(const list of byTxn.values()){
      const base='E'+String(n++).padStart(2,'0');
      list.forEach((inv,i)=>{const no=list.length>1?`${base}-${i+1}`:base;inv.receiptNos[account.id]=no;if(!inv.receiptNo)inv.receiptNo=no});
    }
  });
}
function accMergeParsed(parsed,source){
  const a=accReport(),accounts=Array.isArray(parsed?.accounts)?parsed.accounts:[parsed?.account||{}];let added=0,dupes=0;
  for(const pa of accounts){
    if(!pa||!(pa.transactions||parsed.transactions)?.length)continue;pa.transactions=pa.transactions||parsed.transactions||[];
    let account=a.accounts.find(x=>accAccountKey(x)===accAccountKey(pa));if(!account){account={id:accId('konto'),name:pa.name||pa.accountName||'Konto',type:pa.type||pa.accountType||'Girokonto',bank:pa.bank||source.bank||'',iban:String(pa.iban||'').replace(/\s/g,'').toUpperCase(),bic:pa.bic||'',currency:pa.currency||'EUR',holder:pa.holder||accFullName(),openingBalance:pa.openingBalance??null,closingBalance:pa.closingBalance??null,sourceIds:[],transactions:[]};a.accounts.push(account)}
    account.bank=account.bank||pa.bank||source.bank||'';account.name=account.name||pa.name||pa.accountName||'';account.type=account.type||pa.type||'';account.iban=account.iban||String(pa.iban||'').replace(/\s/g,'').toUpperCase();account.bic=account.bic||pa.bic||'';account.holder=account.holder||pa.holder||'';
    if(Number.isFinite(Number(pa.openingBalance)))account.openingBalance=Number(pa.openingBalance);if(Number.isFinite(Number(pa.closingBalance)))account.statementClosing=Number(pa.closingBalance);
    if(!account.sourceIds.includes(source.id))account.sourceIds.push(source.id);source.accountIds=Array.isArray(source.accountIds)?source.accountIds:[];if(!source.accountIds.includes(account.id))source.accountIds.push(account.id);source.accountId=source.accountIds[0]||account.id;
    /* Der harte accTxnKey-Filter gilt nur zwischen DATEI-Buchungen - so war es immer gemeint
       und so bleibt es. Bankbuchungen bleiben aussen vor: eine gleichlautende Datei-Buchung
       darf nicht stillschweigend verschluckt werden. Fuer diese Richtung ist der
       Pruefhinweis unten zustaendig (uebernehmen und markieren). */
    const existing=new Set(account.transactions.filter(x=>x&&x.source!=='fints').map(accTxnKey));
    /* Gegenrichtung zum Bankabruf (erst Banking, dann Datei): stand die Buchung schon aus dem
       Banking im Konto, wird die gleichlautende Datei-Buchung NICHT unterdrueckt - der
       Datei-Import laeuft unveraendert, accTxnKey bleibt sein einziger Filter -, sie bekommt
       aber einen Pruefhinweis, damit die Dublette nicht unbemerkt in den Bericht wandert. */
    const bankIdxV1580=accDubIndexV1580((account.transactions||[]).filter(x=>x&&x.source==='fints'));
    const bankBenutztV1580=new Set();
    for(const raw of pa.transactions){const t=accNormalizeTxn(raw,account,source);const key=accTxnKey(t);if(existing.has(key)){dupes++;continue}existing.add(key);const bankHitV1580=accDubMatchV1580(bankIdxV1580,t,bankBenutztV1580);if(bankHitV1580){bankBenutztV1580.add(bankHitV1580);accDubMarkV1580(t,bankHitV1580,'einer bereits aus dem Bankabruf übernommenen Buchung')}account.transactions.push(t);added++}
  }
  accRenumber();accRunPlausibility(false);accSave();return {added,dupes};
}

function accIsLikelyBicV1575(value){
  const s=String(value||'').replace(/\s/g,'').toUpperCase();
  return /^[A-Z]{4}DE[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/.test(s);
}
function accSmartEntityV1575(value){
  let s=accCompact(value);if(!s)return '';
  s=s.replace(/ENERGYGERMANYGMBH\b/ig,'Energy Germany GmbH').replace(/([A-ZÄÖÜa-zäöüß])GMBH\b/g,'$1 GmbH');
  const protectedWords={
    'gmbh':'GmbH','ag':'AG','kg':'KG','ohg':'OHG','gbr':'GbR','eg':'eG','e.v.':'e.V.','ev':'e.V.','se':'SE',
    'aok':'AOK','mvz':'MVZ','pvs':'PVS','ra':'RA','ard':'ARD','zdf':'ZDF','dradio':'DRadio','rewe':'REWE','penny':'PENNY',
    'iban':'IBAN','bic':'BIC','sepa':'SEPA','elv':'ELV','db':'DB','gc':'GC','kd-nr.':'Kd.-Nr.','rg-nr.':'RG-Nr.'
  };
  const lowerWords=new Set(['von','der','die','das','und','für','im','am','an','auf','bei','zu','zur','zum','des','den','dem','in','aus','mit','ohne']);
  function wordCase(word,index){
    const lead=(word.match(/^[("']+/)||[''])[0],trail=(word.match(/[),.;:'"]+$/)||[''])[0];
    let core=word.slice(lead.length,word.length-trail.length);if(!core)return word;
    const key=core.toLowerCase();
    if(protectedWords[key])return lead+protectedWords[key]+trail;
    if(/^\d+(?:[+&/.-]\d+)*$/.test(core)||/^[A-Z0-9]{2,3}$/.test(core))return lead+core.toUpperCase()+trail;
    if(index>0&&lowerWords.has(key))return lead+key+trail;
    const hyphen=core.split('-').map(part=>{
      if(!part)return part;
      const pk=part.toLowerCase();if(protectedWords[pk])return protectedWords[pk];
      if(/^[A-Z0-9]{2,3}$/.test(part)&&!/[a-zäöüß]/.test(part))return part.toUpperCase();
      return pk.charAt(0).toUpperCase()+pk.slice(1);
    }).join('-');
    return lead+hyphen+trail;
  }
  const words=s.split(/\s+/);
  return words.map((w,i)=>wordCase(w,i)).join(' ')
    .replace(/\bGmbh\b/g,'GmbH').replace(/\bE\.V\.\b/g,'e.V.').replace(/\bEg\b/g,'eG')
    .replace(/\bA\. G\.\b/g,'a. G.').replace(/\s+([,.;:])/g,'$1').trim();
}
function accDisplayBookingTypeV1575(type,purpose=''){
  const raw=accCompact(type),n=accNorm(raw+' '+purpose);
  if(/kartenzahl.*barauszahl/.test(n))return 'Kartenzahlung mit Barauszahlung';
  if(/gutsch.*dauerauftr/.test(n))return 'Gutschrift aus Dauerauftrag';
  if(/gutsch.*(?:ueberweisung|uberweisung)/.test(n))return 'Gutschrift per Überweisung';
  if(/sepa.*elv.*lastschrift/.test(n))return 'SEPA-ELV-Lastschrift';
  if(/ls.*wiedergutschrift|lastschrift.*wiedergutschrift/.test(n))return 'Lastschrift-Wiedergutschrift';
  if(/folgelastschrift/.test(n))return 'Folgelastschrift';
  if(/basislastschrift/.test(n))return 'Basislastschrift';
  if(/\blastschrift\b/.test(n))return 'Lastschrift';
  if(/dauerauftrag/.test(n))return 'Dauerauftrag';
  if(/bargeldauszahlung|girocard ga|auszahlung girocard/.test(n))return 'Bargeldauszahlung';
  if(/kartenzahlung|debitk|ec cash/.test(n))return 'Kartenzahlung';
  if(/echtzeit.*(?:ueberweisung|uberweisung)/.test(n))return 'Echtzeitüberweisung';
  if(/online.*(?:ueberweisung|uberweisung)/.test(n))return 'Online-Überweisung';
  if(/kontofuhrungs(?:entgelt|gebuhr)|kontofuehrungs(?:entgelt|gebuehr)|kontoführung(?:sentgelt|sgebühr)/.test(n))return 'Kontoführungsgebühren';
  if(/entgeltabschluss|entgeltabrechnung/.test(n))return 'Entgeltabschluss';
  if(/zins.*entgelt|entgelt.*zins/.test(n))return 'Zinsen und Entgelte';
  if(/\babschluss\b/.test(n))return 'Abschluss';
  if(/rente.*pension|pensionszahlung/.test(n))return 'Rente / Pensionszahlung';
  if(/\bgutschrift\b/.test(n))return 'Gutschrift';
  if(/(?:ueberweisung|uberweisung)/.test(n))return 'Überweisung';
  if(/manuelle buchung/.test(n))return 'Manuelle Buchung';
  if(!raw)return 'Sonstige Buchung';
  return accSmartEntityV1575(raw);
}
function accNormalizePurposeV1576(value){
  let s=accCompact(value);if(!s)return '';
  const replacements=[
    [/GUTSCHR\.?\s*UEBERW\.?\s*DAUERAUFTR/gi,'Gutschrift aus Dauerauftrag'],
    [/GUTSCHR\.?\s*(?:UEBERWEISUNG|UEBERW\.?)/gi,'Gutschrift per Überweisung'],
    [/KARTENZAHL\.?\s*MIT\s*BARAUSZAHL\.?/gi,'Kartenzahlung mit Barauszahlung'],
    [/SEPA[- ]?ELV[- ]?LASTSCHRIFT/gi,'SEPA-ELV-Lastschrift'],
    [/LS\s*WIEDERGUTSCHRIFT/gi,'Lastschrift-Wiedergutschrift'],
    [/ECHTZEIT[- ]?UEBERWEISUNG/gi,'Echtzeit-Überweisung'],
    [/ONLINE[- ]?UEBERWEISUNG/gi,'Online-Überweisung'],
    [/FOLGELASTSCHRIFT/gi,'Folgelastschrift'],
    [/BASISLASTSCHRIFT/gi,'Basislastschrift'],
    [/DAUERAUFTRAG/gi,'Dauerauftrag'],
    [/BARGELDAUSZAHLUNG/gi,'Bargeldauszahlung'],
    [/KARTENZAHLUNG/gi,'Kartenzahlung'],
    [/KONTOF(?:Ü|UE)HRUNGS(?:ENTGELT|GEB(?:Ü|UE)HR(?:EN)?)/gi,'Kontoführungsgebühren'],
    [/ENTGELTABRECHNUNG/gi,'Entgeltabrechnung'],
    [/ENTGELTABSCHLUSS/gi,'Entgeltabschluss'],
    [/PENSIONSZAHLUNG/gi,'Pensionszahlung'],
    [/UEBERWEISUNG/gi,'Überweisung'],
    [/ABSCHLUSS/gi,'Abschluss']
  ];
  for(const [re,to] of replacements)s=s.replace(re,to);
  return s.replace(/\s+([,.;:])/g,'$1').replace(/\s{2,}/g,' ').trim();
}

function accBankNameFromIbanV1577(iban,fallback=''){
  const compact=String(iban||'').replace(/\s/g,'').toUpperCase(),blz=compact.length>=12?compact.slice(4,12):'';
  const known={
    '57050120':'Sparkasse Koblenz',
    '51050015':'Nassauische Sparkasse',
    '55090500':'Sparda-Bank Südwest eG',
    '57092800':'Volksbank Rhein-Lahn-Limburg eG',
    '57040044':'Commerzbank AG'
  };
  return known[blz]||accSmartEntityV1575(fallback||'');
}
function accIsBankChargeV1577(type,purpose=''){
  const n=accNorm(`${type||''} ${purpose||''}`);
  return /entgeltabschluss|entgeltabrechnung|kontofuhrungs(?:entgelt|gebuhr)|bankentgelt|zins(?:en)? und entgelt|zinsabschluss|^abschluss(?: |$)/.test(n);
}
function accGenericBankChargePartyV1577(value,type='',purpose=''){
  const n=accNorm(value),typeN=accNorm(type),purposeN=accNorm(purpose);
  if(!n||/^(0+|notprovided|unbekannt|nicht eindeutig erkannt|-)$/.test(n))return true;
  if(/entgeltabschluss|entgeltabrechnung|kontofuhrungs|bankentgelt|zinsabschluss|^abschluss(?: |$)/.test(n))return true;
  if(typeN&&n===typeN)return true;
  if(purposeN&&(n===purposeN||purposeN.startsWith(n+' '))&&n.length<55)return true;
  return false;
}
function accApplySpecialTransactionRulesV1577(account,t){
  if(!t)return t;
  const bankCharge=accIsBankChargeV1577(t.originalType||t.type,t.purpose||'');
  if(!bankCharge)return t;
  const preciseBank=accBankNameFromIbanV1577(account?.iban,account?.bank)||'Kontoführendes Kreditinstitut';
  if(account&&preciseBank&&(!account.bank||/^(sparkasse|sparda-bank|volksbank\/raiffeisenbank|commerzbank)$/i.test(account.bank)))account.bank=preciseBank;
  const generic=accGenericBankChargePartyV1577(t.counterparty,t.type,t.purpose);
  if(!t.manual||generic){
    t.counterparty=preciseBank;
    t.confidence=1;
    t.needsReview=false;
    t.reviewReason='Kontoführungsentgelt bzw. Abschlussbuchung automatisch der kontoführenden Bank zugeordnet.';
  }
  /* V1.59.1 (Befund 4 der fachlichen Pruefung, ALTBESTAND): Eine vom Betreuer von Hand gesetzte
     Buchungsart darf hier nicht wieder ueberschrieben werden. Der counterparty-Zweig oben prueft
     t.manual laengst, die Typ-Ableitung tat es nicht - bei Bankentgelt-, Zins- und
     Abschlussbuchungen war die Korrektur nach jedem Neuladen still wieder weg (belegt in
     q_t3_typeloss: 3 von 8 Mustern). Den Marker setzt accUpdateTransaction bei key==='type';
     er reist im Paket mit (accPackTxnV1590 wirft ihn nicht weg). normalizedType bleibt
     ausserhalb der Klammer - das ist ein abgeleiteter Wert und soll weiter jedes Mal stimmen. */
  if(!t.typeManual){
    const n=accNorm(`${t.originalType||''} ${t.type||''} ${t.purpose||''}`);
    if(/kontofuhrungs(?:entgelt|gebuhr)/.test(n))t.type='Kontoführungsgebühren';
    else if(/entgeltabschluss|entgeltabrechnung/.test(n))t.type='Entgeltabschluss';
    else if(/zins/.test(n))t.type='Zinsen und Entgelte';
    else if(/abschluss/.test(n))t.type='Abschluss';
  }
  t.normalizedType='Bankentgelt/Zinsen';
  return t;
}
function accReceiptRequiredV1577(t,threshold){
  if(!(Number(t?.amount)<-Math.abs(threshold)))return false;
  if(accIsBankChargeV1577(t?.originalType||t?.type,t?.purpose||''))return false;
  return true;
}

function accNormalizeAccountingDataV1575(){
  const a=accReport();
  for(const account of a.accounts||[]){
    account.holder=accSmartEntityV1575(account.holder||'');
    account.bank=accBankNameFromIbanV1577(account.iban,account.bank||'');
    account.name=accSmartEntityV1575(account.name||'Girokonto');
    account.type=accSmartEntityV1575(account.type||'Girokonto');
    account.bic=accIsLikelyBicV1575(account.bic)?String(account.bic).replace(/\s/g,'').toUpperCase():'';
    for(const t of account.transactions||[]){
      t.originalType=t.originalType||t.type||'';
      t.type=accDisplayBookingTypeV1575(t.type,t.purpose);
      t.purpose=accNormalizePurposeV1576(t.purpose||'');
      t.normalizedType=accNormalizeType(t.type,t.purpose);
      t.counterparty=accSmartEntityV1575(t.counterparty||'');
      accApplySpecialTransactionRulesV1577(account,t);
    }
    // Endbestand beim Öffnen automatisch aus den Bewegungen aktualisieren (auch für ältere
    // Rechnungslegungen, die den Wert noch als Kontoauszug-Saldo gespeichert hatten).
    accRecomputeBalances(account);
  }
  for(const inv of a.invoices||[]){
    inv.documentType=inv.documentType||'Unbekannt';
    inv.selected=!!inv.selected;
    if(inv.issuer&&!accLooksGarbledV1575(inv.issuer))inv.issuer=accSmartEntityV1575(inv.issuer);
    else if(accLooksGarbledV1575(inv.issuer)){inv.issuer='';inv.warning=inv.warning||'Der lokal gelesene Rechnungssteller war nicht plausibel und wurde zur Prüfung geleert.'}
  }
}

/* V1.59.2 (Rechenkern-Audit A1): `importOrder:Date.now()+Math.random()` machte die Reihenfolge
   gleichtaegiger Buchungen ZUFAELLIG - innerhalb derselben Millisekunde entschied Math.random().
   Gemessen ueber fuenf Laeufe DESSELBEN Kontoauszugs: unterschiedliche Anfangsbestaende
   (1.000 vs. 900), vertauschte Belegnummern U1/001..003 und in einem Lauf eine gemeldete
   Saldenabweichung von 100,00 EUR, die es nicht gibt. Ersatz: der laufende Index im Konto. Das
   ist genau die Eingangsreihenfolge der Datei (accMergeParsed haengt jede uebernommene Buchung
   sofort an), deterministisch, und dieselbe Skala, die der Bankabruf
   (importOrder:konto.transactions.length) und das Auspacken vom Server (Array-Index) benutzen. */
function accImportOrderV1592(account){return (account&&Array.isArray(account.transactions))?account.transactions.length:0}
/* Ein Betrag, der in der Quelle steht, aber nicht lesbar ist, wird ueber `??0` zu 0,00 EUR. Das
   darf nicht still passieren - die Buchung wird uebernommen UND zur Pruefung markiert. */
function accAmountUnreadableV1592(raw,parsed){return parsed==null&&String((raw&&raw.amount!=null)?raw.amount:'').trim()!==''}
function accNormalizeTxn(raw,account,source){
  const amountRawV1592=accNum(raw.amount),amount=amountRawV1592??0,originalType=accCompact(raw.type||raw.bookingType||raw.transactionType),purpose=accCompact(raw.purpose||raw.description||raw.bookingText),displayType=accDisplayBookingTypeV1575(originalType||accInferType(purpose),purpose),resolved=accResolveCounterparty(raw.counterparty||raw.party||raw.recipient||raw.sender,displayType,purpose,account.bank,amount);
  const txn={id:raw.id||accId('txn'),bookingDate:accDate(raw.bookingDate||raw.date),valueDate:accDate(raw.valueDate||raw.valuta||raw.bookingDate||raw.date),type:displayType,originalType,normalizedType:accNormalizeType(displayType,purpose),counterparty:accSmartEntityV1575(resolved.name),counterpartyIban:String(raw.counterpartyIban||raw.iban||'').replace(/\s/g,'').toUpperCase(),purpose:accNormalizePurposeV1576(purpose),amount,currency:raw.currency||account.currency||'EUR',balance:Number.isFinite(accNum(raw.balance))?accNum(raw.balance):null,sourceId:source.id,sourceName:source.name,sourceRow:raw.sourceRow||'',original:raw.original||'',confidence:Math.min(1,Math.max(0,Number(raw.confidence??resolved.confidence))),needsReview:!!raw.needsReview||resolved.confidence<.7||accAmountUnreadableV1592(raw,amountRawV1592),reviewReason:raw.reviewReason||(accAmountUnreadableV1592(raw,amountRawV1592)?('Betrag der Quelle war nicht lesbar („'+accCompact(raw.amount)+'“) und wurde mit 0,00 € übernommen – bitte von Hand nachtragen.'):'')||resolved.reason||'',manual:false,importOrder:accImportOrderV1592(account),assignments:[]};
  return accApplySpecialTransactionRulesV1577(account,txn);
}
function accNormalizeType(type,purpose){const n=accNorm(type+' '+purpose);if(/bar geld|bargeld|girocard ga|auszahlung/.test(n))return 'Bargeld';if(/karte|debit|ec cash/.test(n))return 'Kartenzahlung';if(/lastschrift/.test(n))return 'Lastschrift';if(/dauerauftrag/.test(n))return 'Dauerauftrag';if(/echtzeit/.test(n))return 'Echtzeitüberweisung';if(/uberweisung|gutschrift/.test(n))return 'Überweisung';if(/abschluss|entgelt|gebuhr|zins/.test(n))return 'Bankentgelt/Zinsen';if(/rente|pension/.test(n))return 'Rente/Pension';return type||'Sonstige Buchung'}
function accInferType(text){return accNormalizeType('',text)}
function accResolveCounterparty(explicit,type,purpose,bank,amount){
  let name=accCompact(explicit),reason='',confidence=name?1:.35;
  const n=accNorm(type+' '+purpose),partyNorm=accNorm(name);
  const isCash=/bar geld|bargeld|girocard ga|auszahlung/.test(n);
  const isBankCharge=/abschluss|entgelt|kontofuhrung|zins|gebuhr/.test(n);
  if(isBankCharge&&accGenericBankChargePartyV1577(name,type,purpose)){
    name=bank||'Kontoführendes Kreditinstitut';confidence=.98;reason='Kontoführungsentgelt bzw. Abschlussbuchung der kontoführenden Bank zugeordnet.';
  }else if(isCash){
    const cashText=(name+' '+purpose);
    const place=(cashText.match(/(?:UHR\s+|\/\/)([A-ZÄÖÜ][A-ZÄÖÜ. -]{2,})(?:\s|\/|;|$)/i)?.[1]||cashText.match(/\b(ST\.?\s*GOARSH\.?|NASTÄTTEN|BOPPARD|WIRGES|KOBLENZ|[A-ZÄÖÜ][A-ZÄÖÜ-]{3,})\b/i)?.[1]||'').trim();
    name='Bargeldauszahlung – Geldautomat'+(place?' '+accSmartEntityV1575(accCompact(place)):'');confidence=.92;reason='Bargeldvorgang aus Buchungsart und Automatenangabe erkannt.';
  }else if(!name||/^(0+|notprovided|unbekannt|-)$/.test(partyNorm)){
    const cleaned=purpose.replace(/(?:EREF|MREF|CRED|IBAN|BIC|TAN|DATUM|KUNDENREFERENZ|END-TO-END).*$/i,'').replace(/\bDE\d{20}\b/g,'').trim();
    const first=cleaned.split(/\s{2,}|\||;/)[0];
    if(first&&first.length>2&&!/^\d/.test(first)){name=accCompact(first).slice(0,120);confidence=.58;reason='Beteiligter aus dem Buchungstext abgeleitet.'}
  }
  if(!name){name='Nicht eindeutig erkannt';confidence=.2;reason='Kein eindeutiger Zahlungspartner im Quelldatensatz.'}
  return {name:accSmartEntityV1575(name),confidence,reason};
}
function accDecodeBuffer(buffer){
  const bytes=new Uint8Array(buffer);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'')}
  catch(_){
    try{return new TextDecoder('windows-1252').decode(bytes).replace(/^\uFEFF/,'')}
    catch(__){return new TextDecoder('iso-8859-1').decode(bytes).replace(/^\uFEFF/,'')}
  }
}
function accDelimiter(text){const line=(text.split(/\r?\n/).find(x=>x.trim())||'');const candidates=[';','\t',','];return candidates.sort((a,b)=>(line.split(b).length-line.split(a).length))[0]}
function accParseDelimited(text,delimiter){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===delimiter&&!quoted){row.push(cell);cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>String(x).trim()))rows.push(row);row=[];cell=''}else cell+=c}row.push(cell);if(row.some(x=>String(x).trim()))rows.push(row);return rows}
const ACC_HEADERS={
 bookingDate:['buchungstag','buchungsdatum','bu tag','datum','date'],
 valueDate:['wertstellung','valutadatum','valuta','wert'],
 type:['umsatzart','buchungstext','buchungsart','vorgang','art'],
 purpose:['verwendungszweck','beschreibung','zweck','referenz','buchungstext'],
 counterparty:['begunstigter zahlungspflichtiger','name zahlungsbeteiligter','zahlungsbeteiligter','beteiligter'],
 sender:['sender','auftraggeber','zahlungspflichtiger'],
 recipient:['empfanger','begunstigter'],
 amount:['betrag','umsatz','amount'],
 debit:['soll','belastung','ausgabe'],
 credit:['haben','gutschrift','einnahme'],
 balance:['saldo nach buchung','kontostand','saldo'],
 currency:['wahrung','waehrung','currency'],
 accountIban:['iban auftragskonto','auftragskonto','iban kontoinhaber','iban'],
 counterpartyIban:['iban zahlungsbeteiligter','kontonummer iban'],
 bank:['bankname auftragskonto','bankname','institut'],
 bic:['bic auftragskonto','bic'],
 accountName:['bezeichnung auftragskonto','kontobezeichnung','kontoart'],
 holder:['kontoinhaber']
};
function accFindHeader(rows){let best=null;for(let r=0;r<Math.min(rows.length,40);r++){const norms=(rows[r]||[]).map(accNorm),hits=Object.values(ACC_HEADERS).filter(list=>list.some(x=>norms.includes(accNorm(x)))).length;if(!best||hits>best.hits)best={r,hits,norms,row:rows[r]}}return best&&best.hits>=2?best:null}
function accHeaderMap(header){
  const norms=header.map(accNorm),map={};
  for(const [key,list] of Object.entries(ACC_HEADERS)){
    let idx=-1;
    // Reihenfolge der Synonyme ist fachlich priorisiert; exakte Treffer gehen immer vor Teiltreffern.
    for(const synonym of list){const n=accNorm(synonym),hit=norms.findIndex(h=>h===n);if(hit>=0){idx=hit;break}}
    if(idx<0){
      for(const synonym of list){
        const n=accNorm(synonym);
        const hit=norms.findIndex(h=>h.startsWith(n+' ')||h.endsWith(' '+n)||h.includes(' '+n+' '));
        if(hit>=0){idx=hit;break}
      }
    }
    map[key]=idx;
  }
  return map;
}
function accCell(row,i){return i>=0?row[i]??'':''}
function accRowsToParsed(rows,sourceName){
  const h=accFindHeader(rows);
  if(!h)throw new Error('Es wurde keine belastbare Tabellenkopfzeile mit Buchungsdatum und Betrag erkannt.');
  const m=accHeaderMap(h.row),transactions=[];
  let account={name:'Girokonto',type:'Girokonto',bank:accDetectBank('',sourceName),iban:'',bic:'',holder:'',currency:'EUR'};
  for(let r=h.r+1;r<rows.length;r++){
    const row=rows[r]||[];
    if(!row.some(x=>String(x).trim()))continue;
    const date=accDate(accCell(row,m.bookingDate));
    let amount=accNum(accCell(row,m.amount));
    if(amount==null){
      const debit=accNum(accCell(row,m.debit)),credit=accNum(accCell(row,m.credit));
      if(debit!=null)amount=-Math.abs(debit);else if(credit!=null)amount=Math.abs(credit);
    }
    /* V1.59.2 (Rechenkern-Audit A8): accNum liefert bei unlesbarem Text jetzt null statt 0. Eine
       Zeile mit gueltigem Datum und GEFUELLTER, aber unlesbarer Betragsspalte darf weder still
       als 0,00 EUR uebernommen (bisher, ueber Number('')===0) noch still weggelassen werden. */
    let betragUnlesbarV1592='';
    if(amount==null&&date){
      const rohV1592=[accCell(row,m.amount),accCell(row,m.debit),accCell(row,m.credit)].map(x=>String(x??'').trim()).filter(Boolean).join(' / ');
      if(rohV1592){amount=0;betragUnlesbarV1592='Betrag der Quellzeile war nicht lesbar („'+rohV1592+'“) und wurde mit 0,00 € uebernommen – bitte von Hand nachtragen.'}
    }
    if(!date||amount==null)continue;
    const iban=String(accCell(row,m.accountIban)).replace(/\s/g,'').toUpperCase();
    if(iban&&/^DE\d{20}$/.test(iban))account.iban=iban;
    account.bank=accCompact(accCell(row,m.bank))||account.bank;
    account.bic=account.bic||accCompact(accCell(row,m.bic));
    const accountName=accCompact(accCell(row,m.accountName));if(accountName)account.name=accountName;
    account.holder=account.holder||accCompact(accCell(row,m.holder));
    account.currency=accCompact(accCell(row,m.currency))||account.currency;
    const generic=accCompact(accCell(row,m.counterparty));
    const sender=accCompact(accCell(row,m.sender)),recipient=accCompact(accCell(row,m.recipient));
    const counterparty=generic||(amount<0?(recipient||sender):(sender||recipient));
    transactions.push({
      bookingDate:date,
      valueDate:accDate(accCell(row,m.valueDate))||date,
      type:accCompact(accCell(row,m.type)),
      purpose:accCompact(accCell(row,m.purpose))||accCompact(accCell(row,m.type)),
      counterparty,
      counterpartyIban:accCompact(accCell(row,m.counterpartyIban)),
      amount,
      currency:accCompact(accCell(row,m.currency))||account.currency,
      balance:accNum(accCell(row,m.balance)),
      sourceRow:r+1,
      original:row.map(x=>String(x??'')).join(' | '),
      confidence:counterparty?.length>2?.98:.62,
      needsReview:!!betragUnlesbarV1592,
      reviewReason:betragUnlesbarV1592
    });
  }
  if(!transactions.length)throw new Error('In der Tabelle wurden keine Zeilen mit Datum und Betrag erkannt.');
  account.bank=accBankNameFromIbanV1577(account.iban,account.bank);
  return {accounts:[Object.assign(account,{transactions})],profile:`Tabellenimport: ${sourceName}`};
}
async function accParseCsv(file){const text=accDecodeBuffer(await file.arrayBuffer()),rows=accParseDelimited(text,accDelimiter(text));return accRowsToParsed(rows,file.name)}
async function accParseXlsx(file){const wb=await XLSX.workbook(file),parsed=[];for(const sh of wb.sheets){let rows=[];try{rows=await XLSX.sheet(wb,sh)}catch(_){continue}try{const p=accRowsToParsed(rows,`${file.name} / ${sh.name}`);parsed.push(...p.accounts)}catch(_){}}
  if(!parsed.length)throw new Error('In keinem Tabellenblatt wurde eine Umsatzliste erkannt.');return {accounts:parsed,profile:'XLSX-Import'};
}
function accDetectBank(text,name=''){const n=accNorm(text+' '+name);if(/sparkasse koblenz/.test(n))return 'Sparkasse Koblenz';if(/sparkasse rhein haardt/.test(n))return 'Sparkasse Rhein-Haardt';if(/commerzbank/.test(n))return 'Commerzbank AG';if(/naspa|napsa|nassauische sparkasse/.test(n))return 'Nassauische Sparkasse';if(/sparda bank sudwest/.test(n))return 'Sparda-Bank Südwest eG';if(/volksbank rhein lahn limburg/.test(n))return 'Volksbank Rhein-Lahn-Limburg eG';if(/sparkasse/.test(n))return 'Sparkasse';if(/volksbank|raiffeisen|wir machen den weg frei/.test(n))return 'Volksbank/Raiffeisenbank';if(/sparda/.test(n))return 'Sparda-Bank';return ''}
function accPdfMeta(text,fileName){
  const normalizedText=String(text||'').replace(/\u00a0/g,' ');
  const iban=(normalizedText.match(/\bDE\s*(?:\d[\s]?){20}\b/i)?.[0]||'').replace(/\s/g,'').toUpperCase();
  const labeledBic=(normalizedText.match(/\bBIC\s*:?\s*([A-Z]{4}DE[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/i)||[])[1]||'';
  const bic=accIsLikelyBicV1575(labeledBic)?labeledBic.toUpperCase():'';
  const bank=accBankNameFromIbanV1577(iban,accDetectBank(normalizedText,fileName));let holder='';
  const lines=normalizedText.split(/\r?\n/).map(accCompact).filter(Boolean),ibanLine=lines.findIndex(x=>iban&&x.replace(/\s/g,'').includes(iban));
  if(ibanLine>=0){
    const after=lines.slice(ibanLine+1,ibanLine+6).find(x=>x.length>3&&!/umsätze|druckansicht|konto|kontostand|iban|bic|eur|buchung|wertstellung|seite|servicekonto|girokonto/i.test(x)&&!/^[*+\-]?\s*[\d.,]+(?:\s*EUR)?$/i.test(x));
    const around=lines.slice(Math.max(0,ibanLine-3),ibanLine+5).find(x=>x.length>3&&!/iban|bic|konto|eur|sparkasse|bank|umsätze|druckansicht/i.test(x)&&!/^[*+\-]?\s*[\d.,]+(?:\s*EUR)?$/i.test(x));
    holder=after||around||'';
  }
  const amountPattern='([+\\-]?\\s*\\d{1,3}(?:\\.\\d{3})*,\\d{2}|[+\\-]?\\s*\\d+,\\d{2})';
  function labeledBalance(regexes){
    for(const re of regexes){
      const m=normalizedText.match(re);if(!m)continue;
      const n=accNum(m[1]);if(n!=null)return n;
    }
    return null;
  }
  const opening=labeledBalance([
    new RegExp('(?:Startsaldo|alter\\s+Kontostand)(?:\\s+vom)?(?:\\s+\\d{1,2}\\.\\d{1,2}\\.\\d{2,4})?\\s*:?\\s*'+amountPattern+'\\s*(?:EUR|€|[SH])?','i')
  ]);
  let closing=labeledBalance([
    new RegExp('(?:Endsaldo|neuer\\s+Kontostand)(?:\\s+vom)?(?:\\s+\\d{1,2}\\.\\d{1,2}\\.\\d{2,4})?\\s*:?\\s*'+amountPattern+'\\s*(?:EUR|€|[SH])?','i'),
    new RegExp('Kontostand\\s+(?:am|per)\\s+\\d{1,2}[.]\\d{1,2}[.]\\d{2,4}\\s*:?\\s*'+amountPattern+'\\s*(?:EUR|€)','i')
  ]);
  if(closing==null){
    const m=normalizedText.match(new RegExp('Kontostand(?:\\s+am|\\s+per)?[^\\n\\r]{0,80}?'+amountPattern+'\\s*(?:EUR|€)','i'));
    if(m)closing=accNum(m[1]);
  }
  return {iban,bic,bank:accSmartEntityV1575(bank),holder:accSmartEntityV1575(holder),openingBalance:opening,closingBalance:closing,name:'Girokonto',type:'Girokonto',currency:'EUR'};
}
function accPdfAmountMatches(text){const list=[],re=/([+\-]?\s*\d{1,3}(?:\.\d{3})*,\d{2}|[+\-]?\s*\d+,\d{2})\s*(EUR|€|[SH])\b/g;let m;while((m=re.exec(text))){let n=accNum(m[1]);if(m[2]==='S')n=-Math.abs(n);if(m[2]==='H')n=Math.abs(n);list.push({start:m.index,end:re.lastIndex,amount:n,unit:m[2]})}return list}
function accParsePdfBlock(block,amount,meta,index,yearHint){
  const tail=block.slice(-360);
  if(/(?:Kontostand(?:\s+am|\s+per)?|Startsaldo|Endsaldo|alter\s+Kontostand|neuer\s+Kontostand|Summe\s+der\s+Umsätze)[^\r\n]{0,120}$/i.test(tail))return null;
  const lines=block.split(/\r?\n/).map(accCompact).filter(Boolean).filter(x=>!/^(Seite|Download am|Buchung Wertstellung|Umsätze|Kontostand|IBAN|BIC|Kontoinhaber|erstellt am|Bitte beachten)/i.test(x));
  const dates=[...block.matchAll(/\b(\d{1,2}[.]\d{1,2}[.](?:\d{2,4})?)\b/g)].map(x=>accDate(x[1],yearHint)).filter(Boolean);
  const bookingDate=dates.length?dates[dates.length-1]:'',valueDate=dates.length>1?dates[dates.length-2]:bookingDate;
  const known=['FOLGELASTSCHRIFT','BASISLASTSCHRIFT','LASTSCHRIFT','DAUERAUFTRAG','BARGELDAUSZAHLUNG','KARTENZAHLUNG','KARTENZAHL. MIT BARAUSZAHL.','ECHTZEIT-UEBERWEISUNG','ECHTZEITÜBERWEISUNG','GUTSCHR. UEBERWEISUNG','GUTSCHRIFT','ÜBERWEISUNG','UEBERWEISUNG','RENTE PENSIONSZAHLUNG','ENTGELTABSCHLUSS','ABSCHLUSS','ZINSEN/ENTGELTE','BEZUEGE','AUSZAHLUNG GIROCARD'];
  const type=known.find(k=>accNorm(block).includes(accNorm(k)))||'';
  let party=lines.find(x=>!/^(?:\*|Auswahlkriterien|Summe der Umsätze)$/i.test(x)&&!/^\d{1,2}[.]\d{1,2}/.test(x)&&!/^DE\d{20}$/i.test(x.replace(/\s/g,''))&&!/[+\-]?\d+[.,]\d{2}\s*(?:EUR|€|[SH])/.test(x)&&!known.some(k=>accNorm(x)===accNorm(k))&&!/Valuta|Wertstellung|End-to-End|EREF|MREF|CRED|Datum|Uhrzeit|Filterparameter|Saldo|Kontoauszug|Umsätze vom|Umsätze seit/i.test(x));
  party=party||'';
  const purpose=lines.filter(x=>x!==party&&!/^[+\-]?\d+[.,]\d{2}/.test(x)).join(' ').slice(0,700);
  if(!bookingDate)return null;
  const suspicious=!type||!party||/^(Auswahlkriterien|Summe|DE\d+)/i.test(party);
  return {bookingDate,valueDate,type,purpose,counterparty:party,amount:amount.amount,currency:'EUR',sourceRow:`PDF-Block ${index+1}`,original:block.slice(0,1200),confidence:suspicious?.48:.78,needsReview:suspicious,reviewReason:suspicious?'Buchungsart oder Zahlungspartner im PDF nicht eindeutig getrennt.':''};
}
function accParsePdfText(text,fileName){
  const meta=accPdfMeta(text,fileName),matches=accPdfAmountMatches(text),transactions=[];let prev=0;
  const yearHint=Number((text.match(/\b(20\d{2})\b/)||[])[1])||new Date().getFullYear();
  for(let i=0;i<matches.length;i++){
    const m=matches[i],start=Math.max(prev,m.start-1400),block=text.slice(start,m.start);prev=m.end;
    const t=accParsePdfBlock(block,m,meta,i,yearHint);if(!t)continue;
    transactions.push(t);
  }
  const unique=[],seen=new Set();for(const t of transactions){const k=accHash([t.bookingDate,t.amount,accNorm(t.purpose),accNorm(t.counterparty)].join('|'));if(!seen.has(k)){seen.add(k);unique.push(t)}}
  const declaredCount=Number((text.match(/\b(\d{1,4})\s+Umsätze\b/i)||[])[1])||null;
  return {accounts:[Object.assign(meta,{transactions:unique})],profile:`PDF-Erkennung ${meta.bank||'allgemein'}`,declaredCount};
}

/* V1.57.4 – robuste lokale PDF-Textextraktion für textbasierte Bankauszüge.
   Die Auswertung bleibt im Browser und benötigt weder API-Schlüssel noch Upload. */
function accPdfObjectMapV1574(bytes){
  const latin=new TextDecoder('latin1').decode(bytes),map=new Map(),re=/(\d+)\s+(\d+)\s+obj\b/g;let m;
  while((m=re.exec(latin))){
    const id=Number(m[1]),start=m.index+m[0].length,end=latin.indexOf('endobj',start);if(end<0)break;
    const body=latin.slice(start,end),sm=/stream\r?\n/.exec(body);let dict=body,stream=null;
    if(sm){dict=body.slice(0,sm.index);const ss=start+sm.index+sm[0].length,es=latin.indexOf('endstream',ss);if(es>=0){let ee=es;while(ee>ss&&(bytes[ee-1]===10||bytes[ee-1]===13))ee--;stream=bytes.slice(ss,ee)}}
    map.set(id,{id,dict,stream});re.lastIndex=end+6;
  }
  return map;
}
async function accPdfDecodeStreamV1574(obj){
  if(!obj?.stream)return '';let bytes=obj.stream;
  if(/\/FlateDecode/.test(obj.dict)){
    let decoded=false;
    if(typeof DecompressionStream==='function')for(const format of ['deflate','deflate-raw']){try{const ds=new DecompressionStream(format);bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());decoded=true;break}catch(_){}}
    if(!decoded)return '';
  }
  return new TextDecoder('latin1').decode(bytes);
}
function accPdfUnicodeHexV1574(hex){let out='';for(let i=0;i+3<hex.length;i+=4)out+=String.fromCharCode(parseInt(hex.slice(i,i+4),16));return out}
function accPdfCMapV1574(text){
  const map=new Map();let section;
  const chars=/beginbfchar([\s\S]*?)endbfchar/g;
  while((section=chars.exec(text)))for(const m of section[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g))map.set(m[1].toUpperCase(),accPdfUnicodeHexV1574(m[2]));
  const ranges=/beginbfrange([\s\S]*?)endbfrange/g;
  while((section=ranges.exec(text)))for(const m of section[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]+)\])/g)){
    let first=parseInt(m[1],16),last=parseInt(m[2],16),width=m[1].length;
    if(m[3]){let dest=parseInt(m[3],16);for(let code=first;code<=last;code++,dest++)map.set(code.toString(16).toUpperCase().padStart(width,'0'),accPdfUnicodeHexV1574(dest.toString(16).padStart(m[3].length,'0')))}
    else{const values=[...m[4].matchAll(/<([0-9A-Fa-f]+)>/g)].map(x=>x[1]);for(let code=first,i=0;code<=last&&i<values.length;code++,i++)map.set(code.toString(16).toUpperCase().padStart(width,'0'),accPdfUnicodeHexV1574(values[i]))}
  }
  return map;
}
function accPdfDecodeHexV1574(hex,map){hex=String(hex||'').toUpperCase();let out='';const widths=[...new Set([...map.keys()].map(k=>k.length))].sort((a,b)=>b-a);if(!widths.length)widths.push(4,2);for(let i=0;i<hex.length;){let found=false;for(const w of widths){const key=hex.slice(i,i+w);if(key.length===w&&map.has(key)){out+=map.get(key);i+=w;found=true;break}}if(!found)i+=Math.min(4,hex.length-i)}return out}
function accPdfMatrixMulV1574(A,B){const[a,b,c,d,e,f]=A,[g,h,i,j,k,l]=B;return[a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f]}
function accPdfPointV1574(M,x,y){return{x:M[0]*x+M[2]*y+M[4],y:M[1]*x+M[3]*y+M[5]}}
function accPdfTokensV1574(source){
  let i=0;const out=[];
  function skip(){while(i<source.length){if(/\s/.test(source[i]))i++;else if(source[i]==='%'){while(i<source.length&&!/[\r\n]/.test(source[i]))i++}else break}}
  function literal(){i++;let value='',depth=1;while(i<source.length&&depth){let c=source[i++];if(c==='\\'){const n=source[i++],map={n:'\n',r:'\r',t:'\t',b:'\b',f:'\f'};if(map[n])value+=map[n];else if(/[0-7]/.test(n)){let oct=n;for(let k=0;k<2&&/[0-7]/.test(source[i]);k++)oct+=source[i++];value+=String.fromCharCode(parseInt(oct,8))}else if(n==='\r'&&source[i]==='\n')i++;else if(n!=='\r'&&n!=='\n')value+=n}else if(c==='('){depth++;value+=c}else if(c===')'){depth--;if(depth)value+=c}else value+=c}return{type:'string',value}}
  function hex(){i++;let value='';while(i<source.length&&source[i]!=='>')value+=source[i++];i++;return{type:'hex',value:value.replace(/\s/g,'')}}
  function array(){i++;const value=[];while(i<source.length){skip();if(source[i]===']'){i++;break}value.push(token())}return{type:'array',value}}
  function token(){skip();const c=source[i];if(c==='(')return literal();if(c==='<'&&source[i+1]!=='<')return hex();if(c==='[')return array();if(c==='/'){i++;let value='';while(i<source.length&&!/[\s\[\]<>()/]/.test(source[i]))value+=source[i++];return{type:'name',value}}if(c==='<'&&source[i+1]==='<'){i+=2;return{type:'operator',value:'<<'}}if(c==='>'&&source[i+1]==='>'){i+=2;return{type:'operator',value:'>>'}}let value='';while(i<source.length&&!/[\s\[\]<>()/]/.test(source[i]))value+=source[i++];if(!value&&i<source.length)value=source[i++];if(/^[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?$/.test(value))return{type:'number',value:Number(value)};return{type:'operator',value}}
  while(i<source.length){skip();if(i>=source.length)break;out.push(token())}return out;
}
function accPdfContentItemsV1574(content,fontMaps){
  const tokens=accPdfTokensV1574(content),operands=[],graphics=[[1,0,0,1,0,0]],items=[];let ctm=graphics[0],inText=false,font='',textMatrix=[1,0,0,1,0,0],buffer='',start=null;
  const textOf=value=>value?.type==='hex'?accPdfDecodeHexV1574(value.value,fontMaps[font]||new Map()):value?.type==='string'?value.value:'';
  const flush=()=>{const clean=buffer.replace(/\s+/g,' ').trim();if(clean&&start){const p=accPdfPointV1574(ctm,start.x,start.y);items.push({x:p.x,y:p.y,text:clean})}buffer='';start=null};
  for(const token of tokens){
    if(token.type!=='operator'){operands.push(token);continue}
    const op=token.value;
    if(op==='q'){graphics.push(ctm.slice());operands.length=0}
    else if(op==='Q'){ctm=graphics.pop()||[1,0,0,1,0,0];operands.length=0}
    else if(op==='cm'){const a=operands.splice(-6).map(x=>x.value);if(a.length===6)ctm=accPdfMatrixMulV1574(ctm,a);operands.length=0}
    else if(op==='BT'){inText=true;textMatrix=[1,0,0,1,0,0];buffer='';start=null;operands.length=0}
    else if(op==='ET'){flush();inText=false;operands.length=0}
    else if(inText&&op==='Tf'){operands.pop();const name=operands.pop();if(name?.type==='name')font=name.value;operands.length=0}
    else if(inText&&op==='Tm'){flush();const a=operands.splice(-6).map(x=>x.value);if(a.length===6){textMatrix=a;start=null}operands.length=0}
    else if(inText&&['Td','TD'].includes(op)){const a=operands.splice(-2).map(x=>x.value);if(a.length===2){textMatrix[4]+=a[0];textMatrix[5]+=a[1]}operands.length=0}
    else if(inText&&op==='T*'){operands.length=0}
    else if(inText&&op==='Tj'){const value=operands.pop();if(!start)start={x:textMatrix[4],y:textMatrix[5]};buffer+=textOf(value);operands.length=0}
    else if(inText&&op==='TJ'){const value=operands.pop();if(!start)start={x:textMatrix[4],y:textMatrix[5]};if(value?.type==='array')for(const part of value.value)if(part.type==='hex'||part.type==='string')buffer+=textOf(part);operands.length=0}
    else if(inText&&(op==="'"||op==='"')){const value=operands.pop();if(!start)start={x:textMatrix[4],y:textMatrix[5]};buffer+=textOf(value);operands.length=0}
    else operands.length=0;
  }
  return items;
}
function accPdfResourceDictV1574(dict,objects){const m=dict.match(/\/Resources\s+(\d+)\s+\d+\s+R/);return m?objects.get(Number(m[1]))?.dict||'':dict}
function accPdfFontRefsV1574(dict,objects){dict=accPdfResourceDictV1574(dict,objects);const found=dict.match(/\/Font\s*<<([\s\S]*?)>>/),out={};if(found)for(const m of found[1].matchAll(/\/(F\w*)\s+(\d+)\s+\d+\s+R/g))out[m[1]]=Number(m[2]);return out}
function accPdfContentRefsV1574(dict){const out=[],arr=dict.match(/\/Contents\s*\[([\s\S]*?)\]/);if(arr)for(const m of arr[1].matchAll(/(\d+)\s+\d+\s+R/g))out.push(Number(m[1]));else{const m=dict.match(/\/Contents\s+(\d+)\s+\d+\s+R/);if(m)out.push(Number(m[1]))}return out}
async function accExtractPdfLayoutV1574(file){
  const bytes=new Uint8Array(await file.arrayBuffer()),objects=accPdfObjectMapV1574(bytes);if(!objects.size)throw new Error('Die PDF-Struktur konnte lokal nicht gelesen werden.');
  const fontMaps={};
  for(const [id,obj] of objects){const m=obj.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);if(m){const cmapText=await accPdfDecodeStreamV1574(objects.get(Number(m[1])));if(cmapText)fontMaps[id]=accPdfCMapV1574(cmapText)}}
  const pageObjects=[...objects.values()].filter(x=>/\/Type\s*\/Page\b/.test(x.dict)&&!/\/Type\s*\/Pages\b/.test(x.dict));if(!pageObjects.length)throw new Error('Im PDF wurden keine Seitenobjekte gefunden.');
  const pages=[];let plain='';
  for(let pageIndex=0;pageIndex<pageObjects.length;pageIndex++){
    const page=pageObjects[pageIndex],refs=accPdfFontRefsV1574(page.dict,objects),maps={};for(const [name,id] of Object.entries(refs))maps[name]=fontMaps[id]||new Map();
    let content='';for(const id of accPdfContentRefsV1574(page.dict))content+='\n'+await accPdfDecodeStreamV1574(objects.get(id));
    const items=accPdfContentItemsV1574(content,maps).filter(x=>x.text.trim());items.sort((a,b)=>b.y-a.y||a.x-b.x);
    const lines=[];for(const item of items){let line=lines.find(x=>Math.abs(x.y-item.y)<1.6);if(!line){line={y:item.y,items:[]};lines.push(line)}line.items.push(item)}lines.sort((a,b)=>b.y-a.y);for(const line of lines)line.items.sort((a,b)=>a.x-b.x);
    pages.push({index:pageIndex+1,items,lines});plain+=`\n[Seite ${pageIndex+1}]\n`+lines.map(l=>l.items.map(x=>x.text).join('\t')).join('\n');
  }
  return{text:plain.trim(),pages,method:'PDF-Text lokal strukturiert extrahiert'};
}
function accPdfLineTextV1574(line){return(line?.items||[]).map(x=>x.text).join(' ').replace(/\s+/g,' ').trim()}
function accPdfAmountFromLineV1574(line){
  const parts=(line.items||[]).filter(x=>x.x>445).sort((a,b)=>a.x-b.x).map(x=>x.text.trim());if(!parts.length)return null;
  let s=parts.join('').replace(/\s/g,'').replace(/\u00a0/g,'');if(!/[,.]\d{2}(?:EUR|€)?$/i.test(s))return null;s=s.replace(/EUR|€/ig,'');return accNum(s);
}
function accPdfDatesFromLineV1574(line){return(line.items||[]).filter(x=>x.x>300&&x.x<445).flatMap(x=>[...x.text.matchAll(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g)].map(m=>accDate(m[0]))).filter(Boolean)}
function accPdfKnownTypeV1574(text){const types=['KARTENZAHL. MIT BARAUSZAHL.','ECHTZEIT-UEBERWEISUNG','GUTSCHR. UEBERW. DAUERAUFTR','GUTSCHR. UEBERWEISUNG','SEPA-ELV-LASTSCHRIFT','LS WIEDERGUTSCHRIFT','FOLGELASTSCHRIFT','BASISLASTSCHRIFT','BARGELDAUSZAHLUNG','KARTENZAHLUNG','ONLINE-UEBERWEISUNG','DAUERAUFTRAG','RENTE PENSIONSZAHLUNG','PENSIONSZAHLUNG','ENTGELTABSCHLUSS','ABSCHLUSS','LASTSCHRIFT','GUTSCHRIFT','UEBERWEISUNG','ÜBERWEISUNG'];const n=accNorm(text);return types.find(x=>n.includes(accNorm(x)))||''}
function accPdfPartyPurposeV1574(lines,bank,amount){
  const texts=lines.map(accPdfLineTextV1574).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean).filter(x=>!/^(?:BUCHUNG|WERTSTELLUNG|Seite\s+\d+|Umsätze\s+-\s+Druckansicht)$/i.test(x));
  let split=texts.findIndex((x,i)=>i>0&&(/\b(?:KD-?Nr|RG-?Nr|ReNr|Rechnung|Rechnungs-|Debitor|EREF|MREF|REF-|DATUM|Debitk|ASB-Beitrag|Versorgungsbezug|Mitgliedsnummer|a-conto|Miete\b|MIETE\b|\d{4}-\d{2}-\d{2}T|\|)\b/i.test(x)||!!accPdfKnownTypeV1574(x)));
  if(split<0)split=Math.min(1,texts.length);
  let party=texts.slice(0,split).join(' ').trim(),purpose=texts.slice(split).join(' ').trim();
  if(!party&&texts.length){party=texts[0];purpose=texts.slice(1).join(' ')}
  party=party.replace(/\s+/g,' ').trim();purpose=purpose.replace(/\s+/g,' ').trim();
  const type=accPdfKnownTypeV1574(purpose+' '+party)||accInferType(purpose);
  const partyIsOnlyBookingType=/^(?:ENTGELTABSCHLUSS|ABSCHLUSS|ZINSEN(?:\/ENTGELTE)?|KONTOF(?:Ü|UE)HRUNG(?:SENTGELT)?|BANKENTGELT)$/i.test(party);
  const resolved=accResolveCounterparty(partyIsOnlyBookingType?'':party,type,purpose,bank,amount);
  return{party:resolved.name,purpose,type,confidence:resolved.confidence,reviewReason:resolved.reason||''};
}
function accParseStructuredPdfV1574(layout,fileName){
  const metaText=layout.text.replace(/([+\-]?\s*\d[\d.]*)\s*,\s*(\d{2})\s*(EUR|€)/gi,'$1,$2 $3');
  const meta=accPdfMeta(metaText,fileName),transactions=[];
  const metaLines=layout.text.split(/\r?\n/).map(accCompact).filter(Boolean),metaIban=String(meta.iban||'').replace(/\s/g,'');
  const metaIbanLine=metaLines.findIndex(x=>metaIban&&x.replace(/\s/g,'').includes(metaIban));
  if(metaIbanLine>=0){const candidate=metaLines.slice(metaIbanLine+1,metaIbanLine+5).find(x=>x.length>3&&!/umsätze|druckansicht|konto|kontostand|iban|bic|eur|buchung|wertstellung|seite/i.test(x)&&!/^[*+\-]?\s*[\d.,]+(?:\s*EUR)?$/i.test(x));if(candidate)meta.holder=candidate;}
  for(const page of layout.pages){
    const amountLines=page.lines.map((line,index)=>({line,index,amount:accPdfAmountFromLineV1574(line),dates:accPdfDatesFromLineV1574(line)})).filter(x=>Number.isFinite(x.amount)&&x.dates.length>=1&&!/Kontostand|Startsaldo|Endsaldo|alter Kontostand|neuer Kontostand/i.test(accPdfLineTextV1574(x.line)));
    amountLines.sort((a,b)=>b.line.y-a.line.y);
    for(let i=0;i<amountLines.length;i++){
      const hit=amountLines[i],top=i===0?hit.line.y+24:(amountLines[i-1].line.y+hit.line.y)/2,bottom=i===amountLines.length-1?hit.line.y-24:(hit.line.y+amountLines[i+1].line.y)/2;
      const leftLines=page.lines.filter(l=>l.y<=top&&l.y>=bottom&&(l.items||[]).some(x=>x.x<330)).map(l=>({y:l.y,items:l.items.filter(x=>x.x<330)})).filter(l=>accPdfLineTextV1574(l));
      const combined=accPdfPartyPurposeV1574(leftLines,meta.bank,hit.amount);const dates=hit.dates;
      const bookingDate=dates[0]||'',valueDate=dates[1]||bookingDate;if(!bookingDate)continue;
      transactions.push({bookingDate,valueDate,type:combined.type,purpose:combined.purpose,counterparty:combined.party,amount:hit.amount,currency:'EUR',sourceRow:`PDF Seite ${page.index}`,original:leftLines.map(accPdfLineTextV1574).join(' | '),confidence:Math.max(.55,combined.confidence||.55),needsReview:(combined.confidence||0)<.7,reviewReason:combined.reviewReason});
    }
  }
  const declaredCount=Number((layout.text.match(/\b(\d{1,4})\s+Umsätze\b/i)||[])[1])||null;
  const filtered=transactions.filter(t=>!/^(?:Kontostand|Servicekonto|Girokonto|Umsätze)/i.test(t.counterparty||''));
  if(meta.closingBalance!=null&&meta.openingBalance==null&&filtered.length)meta.openingBalance=Math.round((Number(meta.closingBalance)-filtered.reduce((s,t)=>s+Number(t.amount||0),0))*100)/100;
  return{accounts:[Object.assign(meta,{transactions:filtered})],profile:`Lokale PDF-Strukturerkennung ${meta.bank||'allgemein'}`,declaredCount};
}
async function accReadPdfLocallyV1574(file){
  let layout=null,processed=null,parsed=null;
  try{layout=await accExtractPdfLayoutV1574(file);parsed=accParseStructuredPdfV1574(layout,file.name)}catch(error){console.warn('Strukturierte lokale PDF-Erkennung nicht verfügbar; einfacher Parser wird versucht.',error)}
  let count=(parsed?.accounts||[]).reduce((n,x)=>n+(x.transactions||[]).length,0),declared=parsed?.declaredCount||null;
  if(!parsed||count<1||(declared&&Math.abs(count-declared)>Math.max(2,declared*.05))){processed=await aiProcessSupplementalFileV45(file);const fallback=accParsePdfText(processed.text||'',file.name),fallbackCount=(fallback.accounts||[]).reduce((n,x)=>n+(x.transactions||[]).length,0);if(fallbackCount>count){parsed=fallback;count=fallbackCount}}
  if(!parsed||count<1)throw new Error('Im PDF wurden lokal keine vollständigen Umsätze erkannt. Bei einem reinen Scan kann optional die KI/OCR-Erkennung verwendet werden.');
  return{parsed,layout,processed,count,declared:parsed.declaredCount||declared,method:layout?.method||processed?.method||'PDF-Text lokal extrahiert'};
}

async function accAiParseBankFile(file,processed){
  const c=ensureAIConfig(),provider=c.provider;
  if(!aiProviderKeyConfigured(provider))throw new Error('Für die OCR-/KI-Erkennung ist noch keine KI-Direktverbindung konfiguriert.');
  const transactionProperties={
    bookingDate:{type:'string'},valueDate:{type:'string'},type:{type:'string'},counterparty:{type:'string'},counterpartyIban:{type:'string'},purpose:{type:'string'},amount:{type:'number'},currency:{type:'string'},balance:{type:['number','null']},confidence:{type:'number'},reviewReason:{type:'string'}
  };
  const accountProperties={
    bank:{type:'string'},accountName:{type:'string'},accountType:{type:'string'},holder:{type:'string'},iban:{type:'string'},bic:{type:'string'},currency:{type:'string'},openingBalance:{type:['number','null']},closingBalance:{type:['number','null']},transactions:{type:'array',items:{type:'object',additionalProperties:false,required:Object.keys(transactionProperties),properties:transactionProperties}}
  };
  const schema={type:'object',additionalProperties:false,required:['accounts'],properties:{accounts:{type:'array',items:{type:'object',additionalProperties:false,required:Object.keys(accountProperties),properties:accountProperties}}}};
  const prompt=window.__aiTpl('acc.bankfile')+`${file.name}`;
  window.__aiModuleKey='bankStatement';const obj=await providerCall(prompt,schema,c,[],'analysis',[processed]);
  return {accounts:(obj.accounts||[]).map(x=>({bank:x.bank,name:x.accountName,type:x.accountType,holder:x.holder,iban:x.iban,bic:x.bic,currency:x.currency,openingBalance:x.openingBalance,closingBalance:x.closingBalance,transactions:x.transactions||[]})),profile:'KI/OCR-Erkennung'};
}
async function accReadBankFile(file){
  const hash=accHash(file.name+'|'+file.size+'|'+file.lastModified),known=accReport().sources.find(x=>x.hash===hash||(x.name===file.name&&Number(x.size)===Number(file.size)));
  if(known){accBankFiles.set(known.id,file);known.fileAvailable=true;accSave();accToast(`Quelldatei „${file.name}“ wurde dem vorhandenen Import wieder zugeordnet.`);accRender();return}
  const source={id:accId('src'),name:file.name,size:file.size,type:(file.name.split('.').pop()||'').toLowerCase(),importedAt:new Date().toISOString(),status:'processing',method:'',warning:'',accountId:'',accountIds:[],hash,fileAvailable:true};
  accReport().sources.push(source);accBankFiles.set(source.id,file);accSave();accRender();
  try{
    let parsed,processed=null;const ext=source.type;
    if(ext==='csv'){
      try{parsed=await accParseCsv(file);source.method='CSV-Spaltenerkennung'}
      catch(localError){
        if(!aiProviderKeyConfigured(ensureAIConfig().provider))throw localError;
        processed=await aiProcessSupplementalFileV45(file);source.method='KI-Tabellenerkennung';parsed=await accAiParseBankFile(file,processed);source.warning='Das Tabellenformat war nicht eindeutig; die Zuordnung wurde mit der konfigurierten KI vorgenommen.';
      }
    }else if(['xlsx','xlsm'].includes(ext)){
      try{parsed=await accParseXlsx(file);source.method='XLSX-Spaltenerkennung'}
      catch(localError){
        if(!aiProviderKeyConfigured(ensureAIConfig().provider))throw localError;
        processed=await aiProcessSupplementalFileV45(file);source.method='KI-Tabellenerkennung';parsed=await accAiParseBankFile(file,processed);source.warning='Das Tabellenformat war nicht eindeutig; die Zuordnung wurde mit der konfigurierten KI vorgenommen.';
      }
    }else if(ext==='pdf'){
      const local=await accReadPdfLocallyV1574(file);parsed=local.parsed;processed=local.processed;source.method=local.method;source.warning='';
      if(local.layout?.text)accTextCache.set(source.id,local.layout.text);else if(processed?.text)accTextCache.set(source.id,processed.text);
      const count=(parsed.accounts||[]).reduce((n,x)=>n+(x.transactions||[]).length,0),declared=parsed.declaredCount||local.declared||null;
      const countMismatch=declared!=null&&Math.abs(count-declared)>1;
      const uncertain=(parsed.accounts||[]).reduce((n,x)=>n+(x.transactions||[]).filter(t=>(t.confidence??0)<.7||t.needsReview).length,0);
      source.warning=[countMismatch?`Im Dokument sind ${declared} Umsätze angegeben, lokal wurden ${count} erkannt. Bitte die Liste kontrollieren.`:'',uncertain?`${uncertain} Buchung(en) enthalten unsichere Angaben und sind zur Kontrolle markiert.`:''].filter(Boolean).join(' ');
    }else throw new Error('Unterstützt werden PDF, CSV, XLSX und XLSM.');
    const result=accMergeParsed(parsed,source);source.status='ready';source.profile=parsed.profile||'';source.transactions=result.added;source.duplicates=result.dupes;source.warning=[source.warning,result.dupes?`${result.dupes} Dublette(n) übersprungen.`:''].filter(Boolean).join(' ');accSave();accToast(`${file.name}: ${result.added} Buchungen übernommen.`);
  }catch(e){console.error(e);source.status='error';source.warning=e.message||String(e);accSave();accToast(`Import fehlgeschlagen: ${e.message||e}`)}finally{accRender()}
}
async function accImportBankFiles(input){const files=[...(input?.files||[])];if(input)input.value='';for(const file of files)await accReadBankFile(file)}
async function accRetrySourceLocal(id){const source=accReport().sources.find(x=>x.id===id),file=accBankFiles.get(id);if(!source||!file){accToast('Die Originaldatei ist nicht mehr in dieser Browsersitzung verfügbar. Bitte erneut auswählen.');return}source.status='processing';source.warning='';accSave();accRender();try{const local=await accReadPdfLocallyV1574(file);for(const account of accReport().accounts)account.transactions=account.transactions.filter(t=>t.sourceId!==id);source.accountIds=[];source.accountId='';source.method=local.method;const r=accMergeParsed(local.parsed,source),declared=local.parsed.declaredCount||local.declared||null;source.status='ready';source.transactions=r.added;source.duplicates=r.dupes;source.warning=declared!=null&&Math.abs(r.added-declared)>1?`Im Dokument sind ${declared} Umsätze angegeben, lokal wurden ${r.added} übernommen. Bitte kontrollieren.`:'';accSave();accToast(`${r.added} Buchungen lokal erkannt.`)}catch(e){source.status='error';source.warning=e.message;accSave();accToast(e.message)}accRender()}
async function accRetrySourceAI(id){const source=accReport().sources.find(x=>x.id===id),file=accBankFiles.get(id);if(!source||!file){accToast('Die Originaldatei ist nicht mehr in dieser Browsersitzung verfügbar. Bitte erneut auswählen.');return}source.status='processing';source.warning='';accSave();accRender();try{const processed=await aiProcessSupplementalFileV45(file),parsed=await accAiParseBankFile(file,processed);for(const account of accReport().accounts)account.transactions=account.transactions.filter(t=>t.sourceId!==id);source.accountIds=[];source.accountId='';source.method='KI/OCR-Erkennung';const r=accMergeParsed(parsed,source);source.status='ready';source.transactions=r.added;source.duplicates=r.dupes;accSave();accToast(`${r.added} Buchungen mit KI/OCR erkannt.`)}catch(e){source.status='error';source.warning=e.message;accSave();accToast(e.message)}accRender()}
function accDeleteSource(id){const a=accReport();if(!confirm('Diese Quelldatei und alle daraus importierten Buchungen entfernen?'))return;a.sources=a.sources.filter(x=>x.id!==id);for(const account of a.accounts){account.transactions=account.transactions.filter(t=>t.sourceId!==id);account.sourceIds=account.sourceIds.filter(x=>x!==id)}a.accounts=a.accounts.filter(x=>x.transactions.length||!x.sourceIds.length);accBankFiles.delete(id);accTextCache.delete(id);accRenumber();accRunPlausibility(false);accSave();accRender()}

/* --- V1581: Herkunftszeile fuer Bankabrufe ------------------------------------------------
   Der Dateiweg legt in accReadBankFile fuer JEDE Quelldatei einen Datensatz in a.sources an;
   die Buchungen tragen dessen id in sourceId. Der Bankabruf tat das nicht - in der
   Quellenliste stand nichts und die Herkunft einer Zahl war nicht mehr feststellbar. Fuer eine
   Rechnungslegung nach § 1865 BGB ist genau das wesentlich. Der Datensatz hat dieselben Felder
   wie eine Datei-Quelle, ist aber ausdruecklich als Abruf gekennzeichnet: type:'banking' (also
   NICHT 'pdf' - die Knoepfe „PDF lokal neu lesen"/„Mit KI verbessern" erscheinen nicht) und
   fileAvailable:false, denn es gibt keine Originaldatei, die man erneut auswaehlen koennte.
   Die Quellenliste liest nur name/method/size/transactions/warning/status - size 0 wird jetzt
   weggelassen statt als „0 KB" ausgewiesen. */
function accBankRowsSpanneV1581(rows){
  const d=(Array.isArray(rows)?rows:[]).map(x=>String((x&&x.bookingDate)||'')).filter(Boolean).sort();
  return {von:d[0]||'',bis:d[d.length-1]||''};
}
function accBankSourceNewV1581(opts){
  const o=opts||{};
  const von=accDate(o.periodFrom)||'',bis=accDate(o.periodTo)||'';
  const zeit=(von&&bis)?(accDateDE(von)+' bis '+accDateDE(bis)):'';
  const src={id:accId('src'),name:'Banking-Abruf'+(zeit?(' '+zeit):''),size:0,type:'banking',
    importedAt:new Date().toISOString(),status:'processing',
    method:'Banking-Abruf · serverseitig gespeicherte Umsätze, keine Originaldatei',
    warning:'',accountId:'',accountIds:[],hash:'',fileAvailable:false,
    origin:'banking',periodFrom:von,periodTo:bis,ibans:[],detail:''};
  accReport().sources.push(src);
  return src;
}
/* Fertigstellen - oder wieder verwerfen, wenn nichts uebernommen wurde: eine Herkunftszeile
   ohne zugehoerige Buchung waere in der Rechnungslegung irrefuehrend. */
function accBankSourceFinishV1581(src,info){
  const a=accReport(),i=info||{};
  if(!src)return null;
  if(!(Number(i.neu)>0)){a.sources=a.sources.filter(x=>x!==src);return null}
  const ibans=Array.from(new Set((i.ibans||[]).filter(Boolean)));
  src.status='ready';
  src.transactions=Number(i.neu)||0;
  src.duplicates=Number(i.dubletten)||0;
  src.ibans=ibans;
  src.accountIds=Array.from(new Set((i.accountIds||[]).filter(Boolean)));
  src.accountId=src.accountIds[0]||'';
  src.detail='Konten: '+(ibans.length?ibans.join(', '):'kein Konto')
    +((src.periodFrom&&src.periodTo)?(' · Zeitraum '+accDateDE(src.periodFrom)+' bis '+accDateDE(src.periodTo)):'')
    +' · abgerufen am '+accDateDE(String(src.importedAt).slice(0,10))
    +(src.duplicates?(' · '+src.duplicates+' bereits vorhanden'):'');
  return src;
}
/* Banking-Modul (2026-07-26): abgerufene Bank-Umsaetze in die Rechnungslegung uebernehmen.
   Bewusst als Export IM accounting-Block (IIFE!): nur hier sind accReport/accId/accSave &
   Co. erreichbar. Dedupe ueber den bankstabilen dedupeHash ('hx:'+Hibiscus-ID) - der
   inhaltsbasierte accTxnKey bricht, sobald die Bank den Verwendungszweck nachformatiert.
   payload={iban,kontoName,bank,holder,rows:[{bookingDate,valueDate,amount,counterparty,
   counterpartyIban,purpose,balanceAfter,dedupeHash}]} -> {kontoNeu,neu,dubletten} */
window.__accImportBankTxns=function(payload){
  const a=accReport();
  const norm=s=>String(s||'').replace(/\s+/g,'').toUpperCase();
  const iban=norm(payload&&payload.iban);
  if(!iban)return {kontoNeu:false,neu:0,dubletten:0};
  let konto=a.accounts.find(k=>norm(k.iban)===iban);
  let kontoNeu=false;
  if(!konto){
    konto={id:accId('konto'),name:String(payload.kontoName||'Bankkonto'),type:'Girokonto',
      bank:String(payload.bank||''),iban:iban,bic:String(payload.bic||''),
      holder:String(payload.holder||''),currency:String(payload.currency||'EUR'),openingBalance:null,closingBalance:null,
      openingManual:false,closingManual:false,sourceIds:[],transactions:[]};
    a.accounts.push(konto);kontoNeu=true;
  }
  konto.transactions=Array.isArray(konto.transactions)?konto.transactions:[];
  const seen=new Set(konto.transactions.map(t=>t&&t.dedupeHash).filter(Boolean));
  /* Rueckfall, wenn der Server eine Zeile ohne dedupe_hash liefert: inhaltlicher Vergleich
     gegen die BEREITS vorhandenen Bankbuchungen dieses Kontos (Stand VOR diesem Lauf). Zwei
     inhaltlich gleiche Zahlungen innerhalb DESSELBEN Abrufs bleiben damit beide erhalten,
     ein zweiter Abruf desselben Zeitraums verdoppelt aber nichts mehr. */
  const inhaltAltV1580=new Set(konto.transactions.filter(t=>t&&t.source==='fints').map(accTxnKey));
  /* Bereits aus Dateien eingelesene Buchungen desselben Kontos - fuer den Datei<->Bank-Abgleich. */
  const dateiIdxV1580=accDubIndexV1580(konto.transactions.filter(t=>t&&t.source!=='fints'));
  const modusV1580=String((payload&&payload.dateiDubletten)||'markieren');
  const benutztV1580=new Set();
  /* Herkunftszeile: entweder vom Aufrufer vorgegeben (Rechnungslegungs-Dialog: EINE Zeile fuer
     den ganzen Abruf ueber alle Konten) oder hier selbst angelegt (Push-Knopf im Banken-Modul,
     der je Konto einmal hereinkommt). */
  const spanneV1581=accBankRowsSpanneV1581(payload&&payload.rows);
  const quelleEigenV1581=(payload&&payload.sourceId)?null:accBankSourceNewV1581({
    periodFrom:(payload&&payload.periodFrom)||spanneV1581.von,
    periodTo:(payload&&payload.periodTo)||spanneV1581.bis});
  const quellIdV1581=(payload&&payload.sourceId)||(quelleEigenV1581?quelleEigenV1581.id:'');
  const quellNameV1581=(payload&&payload.sourceName)||(quelleEigenV1581?quelleEigenV1581.name:'Bankabruf (Hibiscus)');
  let neu=0,dubletten=0,dateiDub=0,markiert=0;
  for(const r of accBankRowsAufsteigendV1580(payload&&payload.rows)){
    if(!r)continue;
    if(r.dedupeHash&&seen.has(r.dedupeHash)){dubletten++;continue}
    const v=accBankRowAlsTxnV1580(r);
    const t={
      id:accId('txn'),bookingDate:v.bookingDate,valueDate:String(r.valueDate||r.bookingDate||''),
      type:v.type,originalType:'Bankabruf',normalizedType:accNormalizeType(v.type,v.purpose),
      counterparty:v.counterparty,counterpartyIban:norm(r.counterpartyIban),
      purpose:v.purpose,amount:v.amount,currency:String(v.currency||konto.currency||'EUR'),
      balance:(r.balanceAfter==null?null:Number(r.balanceAfter)),
      sourceId:quellIdV1581,sourceName:quellNameV1581,manual:false,importOrder:konto.transactions.length,
      confidence:1,needsReview:false,reviewReason:'',assignments:[],
      dedupeHash:String(r.dedupeHash||''),bankTxId:String(r.hibiscusId||''),source:'fints'};
    if(!r.dedupeHash&&inhaltAltV1580.has(accTxnKey(t))){dubletten++;continue}
    const hitV1580=accDubMatchV1580(dateiIdxV1580,t,benutztV1580);
    if(hitV1580){
      benutztV1580.add(hitV1580);
      dateiDub++;
      if(modusV1580==='ueberspringen')continue;
      if(accDubMarkV1580(t,hitV1580,'einer bereits eingelesenen Buchung aus '+String(hitV1580.sourceName||'einer bereits eingelesenen Datei')))markiert++;
    }
    konto.transactions.push(t);
    if(r.dedupeHash)seen.add(r.dedupeHash);
    neu++;
  }
  /* Konto <-> Quelle verknuepfen wie im Dateiweg (accMergeParsed) - sonst raeumt
     accDeleteSource beim Entfernen der Quelle das Konto nicht mit auf. */
  if(neu&&quellIdV1581){
    konto.sourceIds=Array.isArray(konto.sourceIds)?konto.sourceIds:[];
    if(konto.sourceIds.indexOf(quellIdV1581)<0)konto.sourceIds.push(quellIdV1581);
  }
  if(quelleEigenV1581)accBankSourceFinishV1581(quelleEigenV1581,{neu:neu,dubletten:dubletten,ibans:[iban],accountIds:[konto.id]});
  konto.transactions.sort((x,y)=>String(x.bookingDate).localeCompare(String(y.bookingDate))||((x.importOrder||0)-(y.importOrder||0)));
  try{if(typeof accRenumber==='function')accRenumber();if(typeof accRunPlausibility==='function')accRunPlausibility(false)}catch(_e){}
  accSave();
  try{accRender()}catch(_e){/* Modal evtl. nicht offen */}
  return {kontoNeu,neu,dubletten,dateiDub,markiert,kontoId:konto.id,sourceId:quellIdV1581};
};
function accAddAccountsFromMaster(){const a=accReport(),banks=state?.caseData?.banks||[];let n=0;for(const b of banks){const pa={iban:b.iban||'',bic:b.bic||'',bank:b.institution||'',name:b.type||'Konto',type:b.type||'Konto',holder:accFullName(),currency:'EUR'};if(a.accounts.some(x=>accAccountKey(x)===accAccountKey(pa)))continue;a.accounts.push(Object.assign({id:accId('konto'),transactions:[],sourceIds:[],openingBalance:null,closingBalance:null},pa));n++}accRenumber();accSave();accRender();accToast(n?`${n} Konto/Konten aus den Stammdaten ergänzt.`:'Keine neuen Konten in den Stammdaten gefunden.')}
/* Rechnungslegung: Vermögens-/Schuldenpositionen aus der Vermögensaufstellung (caseData.assets)
   übernehmen. Merge begin->Anfangsbestand (start), end->Endbestand (end) je Position (Schlüssel aus
   Vermögensart+Details+Institut); Schulden (debtsBegin/debtsEnd) -> liabilities. Unberührte Default-
   Vermögensliste wird beim ersten Import ersetzt, danach additiv mit Dedupe. Spiegelt accAddAccountsFromMaster. */
function accAddAssetsFromMaster(){
  const a=accReport(),A=(state&&state.caseData&&state.caseData.assets)||{};
  const key=x=>[x.category||'',x.details||'',x.institution||''].join('|').trim().toLowerCase();
  const aMap=new Map();
  for(const x of (A.begin||[])){const k=key(x);const m=aMap.get(k)||{category:x.category||'Sonstiges Vermögen',description:[x.details,x.institution].filter(Boolean).join(', '),start:null,end:null};m.start=accNum(x.amount);aMap.set(k,m);}
  for(const x of (A.end||[])){const k=key(x);const m=aMap.get(k)||{category:x.category||'Sonstiges Vermögen',description:[x.details,x.institution].filter(Boolean).join(', '),start:null,end:null};m.end=accNum(x.amount);aMap.set(k,m);}
  const dMap=new Map();
  for(const x of (A.debtsBegin||[])){const k=key(x);const m=dMap.get(k)||{creditor:x.institution||x.category||'',reason:[x.category,x.details].filter(Boolean).join(', '),rate:'',start:null,end:null};m.start=accNum(x.amount);dMap.set(k,m);}
  for(const x of (A.debtsEnd||[])){const k=key(x);const m=dMap.get(k)||{creditor:x.institution||x.category||'',reason:[x.category,x.details].filter(Boolean).join(', '),rate:'',start:null,end:null};m.end=accNum(x.amount);dMap.set(k,m);}
  const pristine=a.assets.every(r=>((r.start==null||r.start===0)&&(r.end==null||r.end===0)&&!String(r.description||'').trim()));
  if(pristine&&aMap.size)a.assets=[];
  let n=0;
  for(const m of aMap.values()){
    if(a.assets.some(r=>String(r.category||'').toLowerCase()===String(m.category||'').toLowerCase()&&String(r.description||'').toLowerCase()===String(m.description||'').toLowerCase()))continue;
    a.assets.push({id:accId('asset'),category:m.category,description:m.description,start:m.start,end:m.end,source:'vermoegensaufstellung'});n++;
  }
  let nl=0;
  for(const m of dMap.values()){
    if(a.liabilities.some(r=>String(r.reason||'').toLowerCase()===String(m.reason||'').toLowerCase()&&String(r.creditor||'').toLowerCase()===String(m.creditor||'').toLowerCase()))continue;
    a.liabilities.push({id:accId('liab'),creditor:m.creditor,reason:m.reason,rate:'',start:m.start,end:m.end});nl++;
  }
  try{accRenumber()}catch(_e){}
  accSave();accRender();
  accToast((n||nl)?`${n} Vermögenswert(e) und ${nl} Verbindlichkeit(en) aus der Vermögensaufstellung übernommen.`:'Keine neuen Positionen aus der Vermögensaufstellung gefunden.');
}
function accAddAccount(){const a=accReport();a.accounts.push({id:accId('konto'),name:'Neues Konto',type:'Girokonto',bank:'',iban:'',bic:'',holder:accFullName(),currency:'EUR',openingBalance:null,closingBalance:null,sourceIds:[],transactions:[]});accSave();accRender()}
function accSetAccount(id,key,value){const a=accFindAccount(id);if(!a)return;if(['openingBalance','closingBalance'].includes(key))value=accNum(value);if(key==='holder'||key==='bank')value=accSmartEntityV1575(value);if(key==='bic')value=accIsLikelyBicV1575(value)?String(value).replace(/\s/g,'').toUpperCase():'';a[key]=value;
  // Ein manuell eingetragener Endbestand/Anfangsbestand hat Vorrang vor der Auto-Berechnung; ein
  // geleertes Feld gibt die automatische Ermittlung wieder frei (accRecomputeBalances).
  if(key==='closingBalance')a.closingManual=Number.isFinite(value);
  if(key==='openingBalance')a.openingManual=Number.isFinite(value);
  accRenumber();accSave();accRender()}
function accRemoveAccount(id){const a=accFindAccount(id);if(!a||!confirm(`Konto „${a.name||accLast4(a.iban)}“ samt Buchungen entfernen?`))return;const st=accReport();st.accounts=st.accounts.filter(x=>x.id!==id);for(const s of st.sources)if(s.accountId===id)s.accountId='';for(const inv of st.invoices)inv.assignments=(inv.assignments||[]).filter(x=>x.accountId!==id);accRenumber();accSave();accRender()}
/* ===== Rechnungslegung <-> Banking (2026-07-26) =============================================
   Knopf A (Schritt 1) "Konto aus Banking uebernehmen": liest die diesem Fall zugeordneten
   Konten aus dem Banking-Menue (Stammdaten-IBAN + serverseitige IBAN-Landkarte + verbundene
   Bankkonten) und legt sie als Konten des Assistenten an.
   Knopf B (Schritt 2) "Buchungen aus Banking uebernehmen": holt die Umsaetze ALLER Fallkonten
   im Berichtszeitraum.

   ZEITRAUM (der Korrektheitskern): es gibt zwei getrennte Felder - oben im Dokument
   state.reports.accounting.meta.periodFrom/To (deutsches Freitextfeld, aus care.reportPeriod
   geseedet) und in Schritt 1 state.accounting.periodFrom/To (Datumsfeld). Vorrang hat der
   Kopf, weil ihn die/der Nutzende woertlich benennt und er die einzige fachlich abgeleitete
   Quelle ist; Schritt 1 ist ein Arbeitsfeld. Beide werden ueber accDate() nach ISO
   normalisiert und im Dialog ausdruecklich bestaetigt. Ohne lesbaren Zeitraum wird NICHT
   abgerufen und es gibt KEINEN Rueckfall auf "alles holen": ein deutscher Datumsstring als
   from=/to= wuerde serverseitig jede ISO-Buchung durchlassen (Vollabzug ohne Filter) und
   stillschweigend falsche Buchungen in eine Rechnungslegung nach Paragraph 1865 BGB ziehen.
   Nach der Uebernahme wird der aufgeloeste ISO-Zeitraum nach Schritt 1 zurueckgeschrieben,
   damit die Pruefung "ausserhalb des Zeitraums" (accRunPlausibility) als zweite
   Verteidigungslinie ueberhaupt greifen kann.

   DATENQUELLE: die zustandsfreien Leser window.__bankFallKonten / window.__bankTxnsForPeriod
   aus dem Banking-Block - NICHT dessen Modulstate S (S.caseSel ist ein eigener Fallwechsler
   und zeigt nicht zwingend auf den geoeffneten Fall).
   BETRAEGE: eins zu eins, ohne Umrechnung und ohne Math.abs. bank_transactions.amount ist
   REAL in EURO, Ausgaben sind NEGATIV - dieselbe Konvention wie accRecomputeBalances. */
const accBankPull={from:'',to:'',quelle:'',konten:[],treffer:[]};

function accBankingReady(){
  /* Demo-Modus 30.08.: Online ist die Grundlage der Vorführung - die Banking-Attrappe
     (banking-modul-v1) beantwortet dort alle Abrufe aus dem RAM. */
  if(window.__appMode!=='online'&&!window.__demoModus){
    accToast('Das Banking steht nur im Online-Betrieb zur Verfügung. Im lokalen Betrieb gibt es weder zugeordnete Bankkonten noch abgerufene Umsätze.');
    return '';
  }
  if(typeof window.__bankFallKonten!=='function'||typeof window.__bankTxnsForPeriod!=='function'){
    accToast('Das Banking-Modul ist in diesem Fenster nicht geladen. Bitte die Seite neu laden.');
    return '';
  }
  let caseId=String(window.__activeServerCaseId||'');
  /* Demo: es gibt keine Server-Fälle - die Registry-Kennung des offenen Falls übernimmt
     (dieselbe Kennung trägt die Attrappe an ihren Konten). */
  if(!caseId&&window.__demoModus){try{caseId=String((typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):'')||'');}catch(_e){}}
  if(!caseId){
    accToast('Es ist kein Fall geöffnet. Die Rechnungslegung gehört immer zum geöffneten Fall.');
    return '';
  }
  return caseId;
}
function accBankingKeineKonten(){
  accToast('Diesem Fall ist im Banking kein Bankkonto zugeordnet. Die Zuordnung entsteht automatisch über eine IBAN in den Fall-Stammdaten oder von Hand unter Einstellungen → Banking.');
}
function accBankingPeriod(){
  const a=accReport();
  const kopf=(state&&state.reports&&state.reports.accounting&&state.reports.accounting.meta)||{};
  const mk=(von,bis,quelle)=>({from:accDate(von)||'',to:accDate(bis)||'',roh:[String(von||''),String(bis||'')],quelle:quelle});
  return {
    kopf:mk(kopf.periodFrom,kopf.periodTo,'aus dem Berichtszeitraum oben im Dokument'),
    schritt1:mk(a.periodFrom,a.periodTo,'aus Schritt 1 des Assistenten')
  };
}
function accBankingPeriodText(p){
  if(p&&p.from&&p.to)return accDateDE(p.from)+' bis '+accDateDE(p.to);
  const roh=((p&&p.roh)||[]).filter(Boolean).join(' bis ');
  return roh?('nicht lesbar ('+roh+')'):'nicht eingetragen';
}
function accBankModal(titel,html){
  const t=document.getElementById('modalTitle'),b=document.getElementById('modalBody'),m=document.getElementById('modal');
  if(!t||!b||!m){accToast('Der Dialog konnte nicht geöffnet werden.');return false}
  t.textContent=titel;b.innerHTML=html;m.classList.remove('hidden');
  return true;
}

/* ---- Knopf A: Konten des Falls aus dem Banking uebernehmen (Schritt 1) ---- */
async function accAddAccountsFromBanking(){
  const caseId=accBankingReady();if(!caseId)return;
  let res=null;
  try{res=await window.__bankFallKonten(caseId)}
  catch(e){accToast('Die Bankkonten konnten nicht gelesen werden: '+((e&&e.message)||e));return}
  const konten=(res&&res.konten)||[];
  if(!konten.length){accBankingKeineKonten();return}
  accBankPull.konten=konten;
  const a=accReport(),vorhanden=new Set(a.accounts.map(accAccountKey));
  let offen=0;
  const zeilen=konten.map(function(k,i){
    const da=vorhanden.has('iban:'+k.iban);
    if(!da)offen++;
    const hinweis=da?'bereits in der Liste'
      :(k.verbunden?'neu':'neu · nicht im Banking verbunden — liefert derzeit keine Umsätze');
    return '<tr'+(da?' style="opacity:.55"':'')+'>'
      +'<td style="text-align:center"><input type="checkbox" id="accBkAcc_'+i+'"'+(da?' checked disabled':' checked')+'></td>'
      +'<td><strong>'+accEsc(k.bank||k.label||'Bankkonto')+'</strong><br><small>'+accEsc(k.iban)+(k.bic?(' · '+accEsc(k.bic)):'')+'</small></td>'
      +'<td>'+accEsc(k.holder||'—')+'</td>'
      +'<td style="text-align:right">'+(k.saldo!=null?accMoney(Number(k.saldo),k.currency||'EUR'):'—')+(k.saldoDate?('<br><small>'+accEsc(accDateDE(accDate(k.saldoDate)))+'</small>'):'')+'</td>'
      +'<td><small>'+accEsc(hinweis)+'</small></td>'
      +'</tr>';
  }).join('');
  accBankModal('Konten aus dem Banking übernehmen',
    '<p>Diesem Fall sind im Banking '+konten.length+' Konto/Konten zugeordnet. Angehakte Konten werden in Schritt 1 angelegt; bereits vorhandene Konten bleiben unverändert.</p>'
    +'<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th></th><th>Konto</th><th>Inhaber</th><th>Tagessaldo laut Bank</th><th>Status</th></tr></thead><tbody>'+zeilen+'</tbody></table></div>'
    +'<div class="acc-export-note">Der Tagessaldo wird nur zur Orientierung angezeigt und NICHT als Anfangs- oder Endbestand übernommen: er gilt zum Abrufzeitpunkt, nicht zum Stichtag des Berichtszeitraums. Anfangs- und Endbestand werden aus den Buchungen errechnet.</div>'
    +'<div class="button-row"><button class="btn secondary" onclick="closeModal()">Abbrechen</button>'
    +'<button class="btn" onclick="accApplyAccountsFromBanking()"'+(offen?'':' disabled')+'>Konten übernehmen</button></div>');
}
function accApplyAccountsFromBanking(){
  const a=accReport(),konten=accBankPull.konten||[];
  const vorhanden=new Set(a.accounts.map(accAccountKey));
  let neu=0,bekannt=0;
  konten.forEach(function(k,i){
    if(vorhanden.has('iban:'+k.iban)){bekannt++;return}
    const box=document.getElementById('accBkAcc_'+i);
    if(!box||!box.checked)return;
    a.accounts.push({
      id:accId('konto'),
      name:String(k.bank||k.label||'Bankkonto'),
      type:'Girokonto',
      bank:String(k.bank||''),
      iban:k.iban,
      bic:String(k.bic||''),
      holder:String(k.holder||'')||accFullName(),
      currency:String(k.currency||'EUR'),
      openingBalance:null,closingBalance:null,openingManual:false,closingManual:false,
      sourceIds:[],transactions:[]
    });
    vorhanden.add('iban:'+k.iban);neu++;
  });
  accRenumber();accSave();accRender();
  try{closeModal()}catch(_e){}
  accToast(neu
    ?(neu+' Konto/Konten aus dem Banking ergänzt'+(bekannt?(' ('+bekannt+' waren bereits vorhanden)'):'')+'.')
    :(bekannt?'Alle Bankkonten dieses Falls stehen bereits in der Liste.':'Es wurde kein Konto ausgewählt.'));
}

/* ---- Knopf B: Buchungen des Berichtszeitraums uebernehmen (Schritt 2) ---- */
function accImportFromBanking(){
  const caseId=accBankingReady();if(!caseId)return;
  const p=accBankingPeriod();
  const gleich=p.kopf.from===p.schritt1.from&&p.kopf.to===p.schritt1.to;
  const auswahl=gleich
    ?('<p>Maßgeblicher Berichtszeitraum: <strong>'+accEsc(accBankingPeriodText(p.kopf))+'</strong> — im Dokumentkopf und in Schritt 1 identisch.</p>'
      +'<input type="hidden" id="accBkPerPick" value="kopf">')
    :('<p>Im Dokument stehen zwei verschiedene Zeiträume. Bitte den maßgeblichen wählen — er entscheidet, welche Buchungen in die Rechnungslegung wandern.</p>'
      +'<label style="display:block;margin:.35rem 0"><input type="radio" name="accBkPer" value="kopf" checked> <strong>Berichtszeitraum oben im Dokument:</strong> '+accEsc(accBankingPeriodText(p.kopf))+'</label>'
      +'<label style="display:block;margin:.35rem 0"><input type="radio" name="accBkPer" value="schritt1"> <strong>Rechnungslegungszeitraum aus Schritt 1:</strong> '+accEsc(accBankingPeriodText(p.schritt1))+'</label>');
  accBankModal('Buchungen aus dem Banking übernehmen',
    auswahl
    +'<div class="acc-export-note">Es werden nur Buchungen gelesen, die serverseitig bereits vorliegen. Der Abruf bei der Bank selbst geschieht im Modul Banken über „Jetzt abrufen“. Der gewählte Zeitraum wird nach der Übernahme in Schritt 1 eingetragen, damit die Prüfung auf Buchungen außerhalb des Zeitraums greift.</div>'
    +'<div class="button-row"><button class="btn secondary" onclick="closeModal()">Abbrechen</button>'
    +'<button class="btn" onclick="accBankFetchPreview()">Buchungen suchen</button></div>');
}
async function accBankFetchPreview(){
  const caseId=accBankingReady();if(!caseId)return;
  const p=accBankingPeriod();
  let pick='kopf';
  const hid=document.getElementById('accBkPerPick');
  if(hid&&hid.value)pick=hid.value;
  else{const r=document.querySelector('input[name="accBkPer"]:checked');if(r)pick=r.value}
  const sel=pick==='schritt1'?p.schritt1:p.kopf;
  if(!sel.from||!sel.to){
    accToast(pick==='schritt1'
      ?'Der Rechnungslegungszeitraum in Schritt 1 ist leer oder nicht lesbar. Bitte beide Datumsfelder ausfüllen.'
      :'Der Berichtszeitraum oben im Dokument ist leer oder nicht lesbar. Bitte TT.MM.JJJJ eintragen.');
    return;
  }
  if(sel.from>sel.to){
    accToast('Der Zeitraum ist verdreht: '+accDateDE(sel.from)+' liegt nach '+accDateDE(sel.to)+'. Bitte den Berichtszeitraum korrigieren.');
    return;
  }
  const warnung=accDays(sel.from,sel.to)>1830
    ?'Der gewählte Zeitraum umfasst mehr als fünf Jahre. Bitte prüfen, ob das dem Berichtszeitraum entspricht.':'';
  const body=document.getElementById('modalBody');
  if(body)body.innerHTML='<p>Die Buchungen werden gelesen …</p>';
  let konten=[];
  try{const res=await window.__bankFallKonten(caseId);konten=(res&&res.konten)||[]}
  catch(e){try{closeModal()}catch(_e){}accToast('Die Bankkonten konnten nicht gelesen werden: '+((e&&e.message)||e));return}
  if(!konten.length){try{closeModal()}catch(_e){}accBankingKeineKonten();return}
  const a=accReport();
  const treffer=[];let gekappt=false;
  for(const k of konten){
    const eintrag={konto:k,rows:[],neu:0,dubletten:0,gut:0,last:0,fehler:'',dateiQuelle:'',dateiDub:0};
    try{
      const r=await window.__bankTxnsForPeriod(k.iban,sel.from,sel.to);
      eintrag.rows=(r&&r.rows)||[];
      if(r&&r.gekappt)gekappt=true;
    }catch(e){eintrag.fehler=(e&&e.message)||String(e)}
    const ziel=a.accounts.find(x=>accAccountKey(x)===('iban:'+k.iban))||null;
    const bekannt=new Set(ziel?(ziel.transactions||[]).map(t=>t&&t.dedupeHash).filter(Boolean):[]);
    if(ziel){
      const datei=(ziel.transactions||[]).find(t=>t&&t.source!=='fints'&&t.sourceName);
      eintrag.dateiQuelle=datei?String(datei.sourceName):'';
    }
    /* Index ueber die aus Dateien eingelesenen Buchungen dieses Kontos - damit die Vorschau
       VOR der Uebernahme sagen kann, wie viele Bankzeilen einer schon vorhandenen
       Datei-Buchung gleichen. */
    const dateiIdx=ziel?accDubIndexV1580((ziel.transactions||[]).filter(t=>t&&t.source!=='fints')):null;
    const dateiBenutzt=new Set();
    for(const row of eintrag.rows){
      const betrag=Number(row&&row.amount)||0;
      if(betrag>0)eintrag.gut+=betrag;else eintrag.last+=betrag;
      if(row&&row.dedupeHash&&bekannt.has(row.dedupeHash)){eintrag.dubletten++;continue}
      eintrag.neu++;
      const trefferDatei=dateiIdx?accDubMatchV1580(dateiIdx,accBankRowAlsTxnV1580(row),dateiBenutzt):null;
      if(trefferDatei){dateiBenutzt.add(trefferDatei);eintrag.dateiDub++}
    }
    treffer.push(eintrag);
  }
  if(gekappt){
    try{closeModal()}catch(_e){}
    accToast('Der Zeitraum liefert für mindestens ein Konto mehr als 2000 Buchungen. Es wurde NICHTS übernommen — bitte den Zeitraum in Teilzeiträume aufteilen und nacheinander übernehmen, sonst würde der Anfang des Zeitraums stillschweigend fehlen.');
    return;
  }
  const gesamtRows=treffer.reduce((s,e)=>s+e.rows.length,0);
  const fehlerhaft=treffer.filter(e=>e.fehler);
  if(!gesamtRows&&!fehlerhaft.length){
    try{closeModal()}catch(_e){}
    accToast('Keine Umsätze im Zeitraum '+accDateDE(sel.from)+' bis '+accDateDE(sel.to)+'. Umsätze werden im Modul Banken über „Jetzt abrufen“ von der Bank geholt; ohne eingerichtete Hibiscus-Verbindung liegen serverseitig noch keine Buchungen vor.');
    return;
  }
  accBankPull.from=sel.from;accBankPull.to=sel.to;accBankPull.quelle=sel.quelle;
  accBankPull.konten=konten;accBankPull.treffer=treffer;
  const gesamtNeu=treffer.reduce((s,e)=>s+e.neu,0);
  const gesamtDub=treffer.reduce((s,e)=>s+e.dubletten,0);
  const gesamtGut=treffer.reduce((s,e)=>s+e.gut,0);
  const gesamtDateiDub=treffer.reduce((s,e)=>s+(e.dateiDub||0),0);
  accBankPull.gesamtNeu=gesamtNeu;accBankPull.gesamtDateiDub=gesamtDateiDub;
  const gesamtLast=treffer.reduce((s,e)=>s+e.last,0);
  const zeilen=treffer.map(function(e){
    const k=e.konto;
    const zusatz=e.fehler
      ?('<br><small style="color:#b3261e">'+accEsc(e.fehler)+'</small>')
      :(k.verbunden?'':'<br><small style="color:#8a6d3b">nicht im Banking verbunden</small>')
        +(e.dateiQuelle?('<br><small style="color:#8a6d3b">enthält bereits Buchungen aus der Datei '+accEsc(e.dateiQuelle)+'</small>'):'')
        +(e.dateiDub?('<br><small style="color:#b3261e">davon gleichen <strong>'+e.dateiDub+'</strong> einer bereits eingelesenen Buchung dieses Kontos (Tag, Betrag und Zahlungspartner identisch)</small>'):'');
    return '<tr>'
      +'<td><strong>'+accEsc(k.bank||k.label||'Bankkonto')+'</strong><br><small>'+accEsc(k.iban)+'</small>'+zusatz+'</td>'
      +'<td style="text-align:right">'+e.rows.length+'</td>'
      +'<td style="text-align:right"><strong>'+e.neu+'</strong></td>'
      +'<td style="text-align:right">'+e.dubletten+'</td>'
      +'<td style="text-align:right">'+accMoney(e.gut)+'</td>'
      +'<td style="text-align:right">'+accMoney(e.last)+'</td>'
      +'</tr>';
  }).join('');
  accBankModal('Buchungen aus dem Banking übernehmen',
    '<p>Zeitraum <strong>'+accDateDE(sel.from)+' bis '+accDateDE(sel.to)+'</strong> ('+accEsc(sel.quelle)+', Grenztage eingeschlossen).</p>'
    +(warnung?('<div class="status-line warn">'+accEsc(warnung)+'</div>'):'')
    +'<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>Konto</th><th>gefunden</th><th>neu</th><th>schon da</th><th>Gutschriften</th><th>Lastschriften</th></tr></thead><tbody>'+zeilen
    +'<tr><td><strong>Summe</strong></td><td style="text-align:right"><strong>'+gesamtRows+'</strong></td><td style="text-align:right"><strong>'+gesamtNeu+'</strong></td><td style="text-align:right">'+gesamtDub+'</td><td style="text-align:right"><strong>'+accMoney(gesamtGut)+'</strong></td><td style="text-align:right"><strong>'+accMoney(gesamtLast)+'</strong></td></tr>'
    +'</tbody></table></div>'
    +'<div class="acc-export-note">Beträge werden unverändert übernommen: Lastschriften bleiben negativ, Gutschriften positiv. Bitte die beiden Summenspalten vor der Übernahme mit dem Kontoauszug abgleichen.</div>'
    +(gesamtDateiDub
      ?('<label style="display:block;margin:.5rem 0"><input type="checkbox" id="accBkDubSkip" checked onchange="accBkDubToggle()"> <strong>'+gesamtDateiDub+' Buchung(en) nicht übernehmen, weil sie einer bereits eingelesenen Buchung gleichen</strong> (gleicher Buchungstag, gleicher Betrag, gleicher Zahlungspartner).</label>'
        +'<div class="acc-export-note">Ohne Häkchen werden sie übernommen und als Prüfhinweis markiert — sie werden nie stillschweigend unterdrückt. Bitte am Kontoauszug prüfen, ob es wirklich zwei getrennte Zahlungen desselben Tages sind: eine doppelt gezählte Buchung fällt in der Rechnungslegung nicht auf, weil die Summen formal aufgehen.</div>')
      :'')
    +'<div class="button-row"><button class="btn secondary" onclick="closeModal()">Abbrechen</button>'
    +'<button class="btn" onclick="accApplyBankingTxns()"'+(gesamtNeu?'':' disabled')+'><span id="accBkApplyCnt">'+Math.max(0,gesamtNeu-gesamtDateiDub)+'</span> Buchungen übernehmen</button></div>');
}
/* Haekchen im Vorschaudialog umgestellt -> Knopfbeschriftung ehrlich nachziehen. */
function accBkDubToggle(){
  const el=document.getElementById('accBkApplyCnt');if(!el)return;
  const box=document.getElementById('accBkDubSkip');
  const gn=Number(accBankPull.gesamtNeu||0),gd=Number(accBankPull.gesamtDateiDub||0);
  el.textContent=String((!box||box.checked)?Math.max(0,gn-gd):gn);
}
function accApplyBankingTxns(){
  const treffer=accBankPull.treffer||[];
  if(typeof window.__accImportBankTxns!=='function'){accToast('Die Übernahme-Schnittstelle der Rechnungslegung fehlt.');return}
  const gesamtNeu=treffer.reduce((s,e)=>s+e.neu,0);
  if(!gesamtNeu){
    try{closeModal()}catch(_e){}
    accToast('Alle Buchungen dieses Zeitraums stehen bereits in der Rechnungslegung.');
    return;
  }
  /* Aufgeloesten Zeitraum NUR nach Schritt 1 zurueckschreiben (ISO) - erst dann kann die
     Pruefung "ausserhalb des Zeitraums" arbeiten. Der Berichtszeitraum OBEN IM DOKUMENT
     (state.reports.accounting.meta) ist die rechtlich massgebliche Angabe des Berichts nach
     § 1865 BGB und wird hier bewusst NICHT ueberschrieben; accSave() fuellt ihn nur, wenn er
     noch leer ist. Frueher lief das ueber accSetPeriod - das ersetzte die Eingabe der
     Betreuungsperson stillschweigend durch den gewaehlten Abrufzeitraum. */
  const a=accReport();
  if(accBankPull.from)a.periodFrom=accBankPull.from;
  if(accBankPull.to)a.periodTo=accBankPull.to;
  /* Wahl aus der Vorschau: gleichlautende Datei-Buchungen ueberspringen (Vorgabe) oder
     uebernehmen und markieren. Ohne Dialogfeld gilt die sichere Vorgabe. */
  const boxV1580=document.getElementById('accBkDubSkip');
  const modusV1580=(!boxV1580||boxV1580.checked)?'ueberspringen':'markieren';
  let neu=0,dub=0,kNeu=0,dateiDub=0,markiert=0;
  /* EINE Herkunftszeile fuer den ganzen Abruf - der Dialog kennt den maßgeblichen Zeitraum.
     Sie wird unten fertiggestellt oder wieder verworfen, wenn nichts uebernommen wurde. */
  const quelleV1581=accBankSourceNewV1581({periodFrom:accBankPull.from,periodTo:accBankPull.to});
  const quellIbansV1581=[],quellKontenV1581=[];
  for(const e of treffer){
    if(e.fehler||!e.rows.length)continue;
    const k=e.konto;
    const r=window.__accImportBankTxns({
      iban:k.iban,
      kontoName:String((k.hx&&k.hx.name)||k.bank||k.label||'Bankkonto'),
      bank:String(k.bank||''),
      bic:String(k.bic||''),
      holder:String(k.holder||'')||accFullName(),
      currency:String(k.currency||'EUR'),
      dateiDubletten:modusV1580,
      sourceId:quelleV1581.id,sourceName:quelleV1581.name,
      periodFrom:accBankPull.from,periodTo:accBankPull.to,
      rows:e.rows
    });
    neu+=(r&&r.neu)||0;dub+=(r&&r.dubletten)||0;if(r&&r.kontoNeu)kNeu++;
    dateiDub+=(r&&r.dateiDub)||0;markiert+=(r&&r.markiert)||0;
    if(r&&r.neu){if(k.iban)quellIbansV1581.push(k.iban);if(r.kontoId)quellKontenV1581.push(r.kontoId)}
  }
  /* Die Datei<->Bank-Erkennung sitzt jetzt in __accImportBankTxns (dort ist bekannt, welche
     Buchungen des Kontos aus einer Datei stammen). Sie vergleicht Buchungstag, Betrag und
     Zahlungspartner - nicht die Buchungsart und nicht den Verwendungszweck, weil die beiden
     Importwege die unterschiedlich schreiben. Uebersprungene und markierte Buchungen werden
     hier nur noch zusammengezaehlt und in der Abschlussmeldung benannt. */
  const quelleFertigV1581=accBankSourceFinishV1581(quelleV1581,{neu:neu,dubletten:dub,ibans:quellIbansV1581,accountIds:quellKontenV1581});
  accRenumber();accRunPlausibility(false);accSave();accRender();
  try{closeModal()}catch(_e){}
  accToast(neu+' Buchungen aus dem Banking übernommen'
    +(kNeu?(', '+kNeu+' Konto/Konten neu angelegt'):'')
    +(dub?(' ('+dub+' waren bereits vorhanden)'):'')
    +(dateiDub&&modusV1580==='ueberspringen'?(', '+dateiDub+' gleichlautende Buchung(en) aus einer Datei übersprungen'):'')
    +(markiert?(', '+markiert+' als mögliche Dublette markiert'):'')
    +', Zeitraum '+accDateDE(accBankPull.from)+' bis '+accDateDE(accBankPull.to)+'.'
    +(quelleFertigV1581?(' Herkunft „'+quelleFertigV1581.name+'“ steht in der Quellenliste von Schritt 2.'):''));
}
function accSetPeriod(key,value){const a=accReport();a[key]=value;state.reports=state.reports||{};state.reports.accounting=state.reports.accounting||{fields:{},meta:{}};state.reports.accounting.meta=state.reports.accounting.meta||{};state.reports.accounting.meta[key==='periodFrom'?'periodFrom':'periodTo']=value?accDateDE(accDate(value)||value):'';window.__housingReportSyncV259?.sync('accounting',{save:false});accSave();accRender()}
function accSetAsset(id,key,value){const row=accReport().assets.find(x=>x.id===id);if(!row)return;row[key]=['start','end'].includes(key)?accNum(value):value;accSave()}
function accAddAsset(){accReport().assets.push({id:accId('asset'),category:'Sonstiger Vermögenswert',description:'',start:null,end:null});accSave();accRender()}
function accRemoveAsset(id){accReport().assets=accReport().assets.filter(x=>x.id!==id);accSave();accRender()}
function accAddLiability(){accReport().liabilities.push({id:accId('liab'),creditor:'',reason:'',rate:'',start:null,end:null});accSave();accRender()}
function accSetLiability(id,key,value){const r=accReport().liabilities.find(x=>x.id===id);if(!r)return;r[key]=['start','end'].includes(key)?accNum(value):value;accSave()}
function accRemoveLiability(id){accReport().liabilities=accReport().liabilities.filter(x=>x.id!==id);accSave();accRender()}
function accAddGift(){accReport().gifts.push({id:accId('gift'),recipient:'',description:'',date:'',amount:null});accSave();accRender()}
function accSetGift(id,key,value){const r=accReport().gifts.find(x=>x.id===id);if(!r)return;r[key]=key==='amount'?accNum(value):value;accSave()}
function accRemoveGift(id){accReport().gifts=accReport().gifts.filter(x=>x.id!==id);accSave();accRender()}


function accLooksGarbledV1575(value){
  const s=String(value||'').trim();if(!s)return false;
  const weird=(s.match(/[�\uFFFD\x00-\x08\x0B\x0C\x0E-\x1F]|[ŸŽÐØÞ]/g)||[]).length;
  const letters=(s.match(/[A-Za-zÄÖÜäöüß]/g)||[]).length;
  return weird>0||letters<Math.min(3,Math.floor(s.length*.25))||(/[^\w\sÄÖÜäöüß.,&+()'’/:-]/.test(s)&&s.length>8);
}
function accTextQualityV1575(value){
  const s=String(value||'').replace(/\s+/g,' ').trim();if(!s)return 0;
  const letters=(s.match(/[A-Za-zÄÖÜäöüß]/g)||[]).length,weird=(s.match(/[�\uFFFD\x00-\x08\x0B\x0C\x0E-\x1F]|[ŸŽÐØÞ]/g)||[]).length;
  return Math.max(0,Math.min(1,(letters/Math.max(60,s.length*.35))-(weird/Math.max(1,s.length))*5));
}
function accFilenameIssuerV1575(file){
  const base=String(file?.name||'').replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').trim();
  const parts=base.split(/\s+-\s+|--+/).map(accCompact).filter(Boolean),caseLast=accNorm(state?.caseData?.person?.lastName||'');
  let candidates=parts.filter(x=>!caseLast||!accNorm(x).includes(caseLast)).filter(x=>!/^(re|rg|rechnung|beleg|mahnung|gutschrift)\b/i.test(x)&&!/\b\d{6,}\b/.test(x));
  return accSmartEntityV1575(candidates[0]||'');
}
function accDocumentTypeV1575(text,fileName=''){
  const n=accNorm(String(text||'').slice(0,6000)+' '+fileName);
  if(/mahnung|zahlungserinnerung/.test(n))return 'Mahnung';
  if(/gutschrift|credit note/.test(n))return 'Gutschrift';
  if(/rechnung|invoice|honorarnote|liquidation/.test(n))return 'Rechnung';
  if(/quittung|kassenbon|zahlungsbeleg|buchungsbeleg|kontoauszug/.test(n))return 'Buchungsbeleg';
  if(/bescheid|vertrag|anschreiben|nachweis/.test(n))return 'Sonstiger Beleg';
  return 'Unbekannt';
}
function accInvoiceHeuristic(text,file){
  const raw=String(text||'').replace(/\u0000/g,' ').replace(/\u00ad/g,'').replace(/[‐‑‒–—]/g,'-');
  const clean=raw.replace(/[ \t]+/g,' ').replace(/\r/g,'');
  const quality=accTextQualityV1575(clean);
  const lines=clean.split(/\n+/).map(accCompact).filter(x=>x.length>1&&!accLooksGarbledV1575(x));
  const normLines=lines.map(accNorm);
  const genericNo=/^(?:rechnung|rechnungs?nr|nummer|beleg|belegnr|datum|chnung|chnungs?nr|nr|invoice|mah?nung|zahlbetrag|gesamtbetrag)$/i;
  const cleanNo=v=>{
    let s=accCompact(v||'').replace(/^[#:\-–—.\s]+|[#:\-–—.,;\s]+$/g,'');
    s=s.replace(/^(?:rechnungs?(?:nummer|nr)?|beleg(?:nummer|nr)?|invoice(?:\s*no)?|rg-?nr|re-?nr)\s*[:#.-]?\s*/i,'');
    if(!s||genericNo.test(accNorm(s))||/^(?:datum|rechnungsdatum|gesamtbetrag|zahlbetrag|iban|bic|kundennummer)\b/i.test(s)||s.length<3||s.length>60||!/\d/.test(s))return '';
    if(/^(?:19|20)\d{6}$/.test(s))return '';
    return s;
  };
  const filenameIssuer=(()=>{
    let b=String(file?.name||'').replace(/\.[^.]+$/,'').replace(/_/g,' ').replace(/^\s*(?:19|20)?\d{6,8}\s*[-_ ]*/,'');
    const caseTokens=[state?.caseData?.person?.firstName,state?.caseData?.person?.lastName].filter(Boolean).map(accNorm);
    let parts=b.split(/\s+-\s+|--+/).map(accCompact).filter(Boolean);
    parts=parts.filter(p=>!caseTokens.some(t=>t&&accNorm(p)===t));
    b=parts.filter(p=>!/^\s*(?:re|rg|rechnung|mahnung|mahng|beleg|nr\.?|an\s+(?:si|kh))\b/i.test(p)).join(' ');
    b=b.replace(/\b(?:re|rg|rechnung|mahnung|mahng|beleg|nr\.?)\b.*$/i,'').replace(/^\s*(?:kh|si)\s+/i,'').trim();
    if(caseTokens.some(t=>t&&accNorm(b)===t))b='';
    return accSmartEntityV1575(b);
  })();
  const isLabelLine=s=>/^(?:rechnung|mahnung|gutschrift|datum|rechnungsdatum|rechnungsnummer|belegnummer|kundennummer|iban|bic|gesamtbetrag|zahlbetrag|betrag|seite|leistungsdatum|lieferdatum)\b/i.test(accNorm(s));
  const valueAfter=(patterns,validator=(v)=>v)=>{
    for(let i=0;i<lines.length;i++){
      for(const re of patterns){
        const m=lines[i].match(re);if(!m)continue;
        const same=accCompact(m[1]||lines[i].slice((m.index||0)+m[0].length));
        const vals=[same,lines[i+1]||'',lines[i+2]||''];
        for(const v of vals){const ok=validator(v);if(ok)return ok}
      }
    }
    return '';
  };
  let no=valueAfter([
    /(?:Rechnungs?[-\s]?(?:nummer|nr\.?|Nr\.?)|Invoice\s*(?:No\.?|#)|Beleg(?:nummer|nr\.?)|RG-?Nr\.?|ReNr\.?|Rechnung\s+Nr\.?)\s*[:#.-]?\s*(.*)$/i,
    /(?:^|\s)RE\s*[:#.-]?\s*([A-Z0-9][A-Z0-9.\/_-]{2,})/i,
    /(?:chnungs?(?:nummer|nr\.?)|chnungs-Nr\.?)\s*[:#.-]?\s*(.*)$/i
  ],cleanNo);
  if(!no){for(const l of lines.slice(0,80)){const m=l.match(/\b(?:RE|RG)[-\s:]?([A-Z0-9][A-Z0-9.\/_-]{3,})\b/i);if(m&&(no=cleanNo(m[1])))break}}

  const dateCandidates=[];
  const addDate=(v,score,ctx='')=>{const iso=accDate(v);if(!iso)return;const y=Number(iso.slice(0,4)),now=new Date().getFullYear();if(y<2000||y>now+2)return;dateCandidates.push({iso,score,ctx})};
  lines.forEach((l,i)=>{
    const labeled=/(?:Rechnungsdatum|Invoice\s*date|Ausstellungsdatum|Datum)\s*[:.-]?\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/i.exec(l);if(labeled)addDate(labeled[1],12,l);
    for(const m of l.matchAll(/\b(\d{1,2}[.]\d{1,2}[.]\d{2,4})\b/g))addDate(m[1],/rechnung|ausstellung|datum/i.test(l)?8:2,l);
  });
  const periodFrom=accReport().periodFrom,periodTo=accReport().periodTo;
  for(const d of dateCandidates){if(periodFrom&&d.iso>=periodFrom)d.score+=2;if(periodTo&&d.iso<=periodTo)d.score+=2;if(periodFrom&&d.iso<periodFrom){const gap=accDays(d.iso,periodFrom);if(gap<=365)d.score+=1;else d.score-=3}}
  dateCandidates.sort((a,b)=>b.score-a.score);const invoiceDate=dateCandidates[0]?.iso||'';

  const ibanCandidates=[];
  const validIban=s=>{s=String(s||'').replace(/\s/g,'').toUpperCase();if(!/^DE\d{20}$/.test(s))return '';let r=s.slice(4)+s.slice(0,4),mod=0;for(const ch of r.replace(/[A-Z]/g,c=>String(c.charCodeAt(0)-55))){mod=(mod*10+Number(ch))%97}return mod===1?s:''};
  for(const m of clean.matchAll(/\bDE\s*(?:\d[\s]?){20}\b/gi)){const v=validIban(m[0]);if(v)ibanCandidates.push(v)}
  const iban=ibanCandidates[0]||'';

  const amountCandidates=[];
  const amountRe=/([+\-]?\s*\d{1,3}(?:\.\d{3})*,\d{2}|[+\-]?\s*\d+[,\.]\d{2})\s*(?:EUR|€)?/gi;
  lines.forEach((l,i)=>{
    const nline=accNorm(l);for(const m of l.matchAll(amountRe)){
      const n=accNum(m[1]);if(n==null||Math.abs(n)<.01||Math.abs(n)>10000000)continue;
      let score=1;
      if(/(?:gesamtbetrag|rechnungsbetrag|zahlbetrag|endbetrag|zu zahlen|offener betrag|gesamtsumme|summe brutto|bruttobetrag|gesamt|forderung)/i.test(nline))score+=14;
      if(/(?:netto|umsatzsteuer|mwst|steuerbetrag|einzelpreis|satz|rabatt|skonto)/i.test(nline))score-=4;
      if(/(?:iban|bic|kundennummer|rechnungsnummer)/i.test(nline))score-=6;
      if(i>lines.length*.7)score+=1;
      amountCandidates.push({n:Math.abs(n),score,i,line:l});
    }
  });
  amountCandidates.sort((a,b)=>b.score-a.score||b.n-a.n);const total=amountCandidates[0]?.n??null;

  const ignore=/rechnung|invoice|datum|seite|telefon|fax|e-?mail|www\.|steuer|iban|bic|kundennummer|lieferadresse|rechnungsadresse|zahlbar|bankverbindung|leistungszeitraum|betrag|eingegangen|aktenzeichen|anschrift/i;
  const caseName=accNorm(accFullName()),caseLast=accNorm(state?.caseData?.person?.lastName||'');
  const issuerCandidates=[];
  if(filenameIssuer)issuerCandidates.push({x:filenameIssuer,score:9,source:'Dateiname'});
  lines.slice(0,60).forEach((x,i)=>{
    const n=accNorm(x);let score=0;if(ignore.test(x)||isLabelLine(x)||/^\d/.test(x)||x.length>140||x.length<3)return;
    if(caseName&&n.includes(caseName))score-=14;if(caseLast&&(n===caseLast||n.startsWith(caseLast+' ')))score-=10;
    if(/\b(?:GmbH|gGmbH|AG|e\.?K\.?|GbR|eGbR|Praxis|Apotheke|Klinik|Klinikum|Labor|Taxi|Versicherung|Krankenkasse|Rechtsanwalt|Dr\.?|MVZ|PVS|ZAD|Gemeinschaftsklinikum|Kreisverband)\b/i.test(x))score+=10;
    if(/[A-Za-zÄÖÜäöüß]{3,}/.test(x))score+=2;if(i<16)score+=4;if(/\d{5}\s+[A-Za-zÄÖÜäöüß]/.test(x))score-=4;
    if(/^(?:Sehr geehrte|Herr|Frau|Patient|Versicherte|Rechnung an)\b/i.test(x))score-=8;
    issuerCandidates.push({x,score,source:'Dokument'});
  });
  issuerCandidates.sort((a,b)=>b.score-a.score);
  let issuer=issuerCandidates[0]?.score>2?issuerCandidates[0].x:'';
  if((!issuer||accLooksGarbledV1575(issuer))&&filenameIssuer)issuer=filenameIssuer;
  issuer=accSmartEntityV1575(issuer);

  const customerRef=valueAfter([/(?:Kunden(?:nummer|nr\.?)|Debitor(?:ennummer)?|Vertrags(?:nummer|nr\.?)|Patientennummer|Mitgliedsnummer)\s*[:#.-]?\s*(.*)$/i],v=>{const m=accCompact(v).match(/[A-Z0-9][A-Z0-9.\/_-]{2,}/i);return m?m[0]:''});
  const confidence=Math.max(0,Math.min(1,(issuer?0.26:0)+(total!=null?0.34:0)+(no?0.18:0)+(invoiceDate?0.12:0)+(iban?0.04:0)+(quality>.35?0.06:0)));
  const missing=[];if(!issuer)missing.push('Rechnungssteller');if(total==null)missing.push('Gesamtbetrag');if(!no)missing.push('Rechnungsnummer');if(!invoiceDate)missing.push('Rechnungsdatum');
  return {documentType:accDocumentTypeV1575(clean,file?.name),issuer,invoiceNumber:no,invoiceDate,serviceDate:'',total,iban,customerRef,textSnippet:clean.slice(0,7000),confidence,notes:missing.length?`Nicht sicher erkannt: ${missing.join(', ')}.`:(quality<.25?'Die lokale Textebene ist unvollständig oder fehlerhaft.':'')};
}
async function accExtractInvoiceTextV1575(file){
  if(/pdf/i.test(file.type||'')||/\.pdf$/i.test(file.name||'')){
    try{
      const layout=await accExtractPdfLayoutV1574(file);
      if(accTextQualityV1575(layout.text)>.18)return {text:layout.text,method:layout.method||'PDF-Text lokal strukturiert extrahiert'};
    }catch(e){console.warn('Strukturierte Rechnungs-PDF-Auslesung fehlgeschlagen.',e)}
  }
  try{
    const p=await aiProcessSupplementalFileV45(file);
    return {text:p.text||'',method:p.method||'Lokale Textextraktion',processed:p};
  }catch(e){return {text:'',method:'Keine lokale Textebene',error:e}}
}
let accScriptPromisesV1575={};
function accLoadScriptV1575(src,key){
  if(accScriptPromisesV1575[key])return accScriptPromisesV1575[key];
  accScriptPromisesV1575[key]=new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=src;s.async=true;s.onload=resolve;s.onerror=()=>reject(new Error(`OCR-Komponente „${key}“ konnte nicht geladen werden.`));document.head.appendChild(s);
  });
  return accScriptPromisesV1575[key];
}
// WASM-SIMD-Erkennung (Nutzerwunsch): SIMD lässt den Prozessor viele Pixel je Befehl verrechnen
// (~2× schnellere OCR). Tesseract.js v5 lädt automatisch den SIMD-optimierten Kern, WENN der Browser
// SIMD unterstützt. Wir prüfen das explizit, protokollieren es und machen es sichtbar (window.__ocrSimd).
function accDetectSimdV1575(){
  if(typeof window.__ocrSimd==='boolean')return window.__ocrSimd;
  let ok=false;
  try{ok=typeof WebAssembly==='object'&&WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));}catch(_e){ok=false;}
  window.__ocrSimd=!!ok;
  try{console.info('OCR-Beschleunigung: WASM-SIMD '+(ok?'unterstützt – Tesseract nutzt den schnellen SIMD-Kern.':'NICHT unterstützt – Standard-Kern wird verwendet.'));}catch(_e){}
  return window.__ocrSimd;
}
window.__ocrSimdActive=accDetectSimdV1575;
async function accEnsureLocalOcrV1575(){
  accDetectSimdV1575();
  // OCR-/PDF-Bausteine bevorzugt vom EIGENEN Server (/ocr-assets, s. ui-feinheiten-v162),
  // mit CDN-Rückfall – Lokal-Modus liefert der Helfer direkt die CDN-Adressen.
  const oa=(typeof window.__ocrAssets==='function')?window.__ocrAssets():{primary:{tesseract:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',pdf:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',pdfWorker:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'},fallback:null};
  let pdfWorkerSrc=oa.primary.pdfWorker;
  if(!window.pdfjsLib){
    try{await accLoadScriptV1575(oa.primary.pdf,'PDF.js');}
    catch(e){if(!oa.fallback)throw e;await accLoadScriptV1575(oa.fallback.pdf,'PDF.js');pdfWorkerSrc=oa.fallback.pdfWorker;}
  }
  if(window.pdfjsLib)window.pdfjsLib.GlobalWorkerOptions.workerSrc=pdfWorkerSrc;
  if(!window.Tesseract){
    try{await accLoadScriptV1575(oa.primary.tesseract,'Tesseract.js');}
    catch(e){if(!oa.fallback)throw e;await accLoadScriptV1575(oa.fallback.tesseract,'Tesseract.js');}
  }
  if(!window.Tesseract)throw new Error('Die lokale OCR-Komponente ist nicht verfügbar.');
}
// Wiederverwendbarer OCR-Worker-POOL (Nutzerwunsch): Worker werden EINMAL erzeugt und danach
// wiederverwendet – spart je Datei ~1-2 s Modell-Ladezeit. Der Pool erlaubt bis zu N gleichzeitige
// Erkennungen (parallel); jede Erkennung hält „ihren" Worker exklusiv (korrekte Parameter + Fortschritt).
const _ocrPoolMax=Math.max(2,Math.min(((typeof navigator!=='undefined'&&navigator.hardwareConcurrency)||4)-1,4));
const _ocrSlots=[];const _ocrWaiters=[];
async function _ocrCreateSlot(){
  const slot={worker:null,busy:true,inv:null};
  const logger=m=>{const inv=slot.inv;if(inv&&Number.isFinite(m.progress)){inv.ocrProgress=Math.round(m.progress*100);inv.ocrStatus=m.status||'OCR';try{window.__workToast&&window.__workToast.update(inv.__ocrToastId||'ocr',{title:inv.__ocrToastTitle||'Texterkennung (OCR)',message:inv.ocrStatus,current:inv.ocrProgress,total:100});}catch(_e){}try{accRender()}catch(_e){}}};
  const mk=(typeof window.__ocrCreateWorker==='function')?((l)=>window.__ocrCreateWorker(l,1,{logger})):((l)=>Tesseract.createWorker(l,1,{logger}));
  try{slot.worker=await mk('deu+eng');}
  catch(firstError){console.warn('Deutsches OCR-Sprachpaket nicht ladbar; englisches Ersatzmodell.',firstError);slot.worker=await mk('eng');}
  _ocrSlots.push(slot);return slot;
}
async function acquireOcrSlot(){
  const free=_ocrSlots.find(s=>!s.busy);
  if(free){free.busy=true;return free;}
  if(_ocrSlots.length<_ocrPoolMax)return await _ocrCreateSlot();
  return await new Promise(res=>_ocrWaiters.push(res));
}
function releaseOcrSlot(slot){
  slot.inv=null;
  const w=_ocrWaiters.shift();
  if(w)w(slot); else slot.busy=false;
}
// Pool auch für andere OCR-Stellen (z. B. Finanzen/Kontoauszüge) nutzbar machen.
window.__ocrEnsureReady=accEnsureLocalOcrV1575;window.__ocrAcquireSlot=acquireOcrSlot;window.__ocrReleaseSlot=releaseOcrSlot;
async function accLocalOcrTextV1575(file,inv){
  await accEnsureLocalOcrV1575();
  const _slot=await acquireOcrSlot();_slot.inv=inv;const worker=_slot.worker;
  if(inv&&typeof inv==='object'){
    try{Object.defineProperty(inv,'__ocrToastId',{value:inv.__ocrToastId||('ocr-'+(inv.id||accHash(String(file?.name||'Datei')+'|'+String(file?.size||'')))),configurable:true});
      Object.defineProperty(inv,'__ocrToastTitle',{value:inv.__ocrToastTitle||('OCR: '+String(file?.name||'Datei')),configurable:true});
      window.__workToast&&window.__workToast.start(inv.__ocrToastId,{title:inv.__ocrToastTitle,message:'Texterkennung wird vorbereitet …',progress:.02});
    }catch(_e){}
  }
  const makeProcessed=(source,mode='gray')=>{
    const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});c.width=source.width;c.height=source.height;ctx.drawImage(source,0,0);const img=ctx.getImageData(0,0,c.width,c.height),d=img.data,hist=new Uint32Array(256);let sum=0;
    for(let i=0;i<d.length;i+=4){const g=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);hist[g]++;sum+=g}
    const total=c.width*c.height,mean=sum/Math.max(1,total);let lo=0,hi=255,acc=0;for(let i=0;i<256;i++){acc+=hist[i];if(acc>=total*.01){lo=i;break}}acc=0;for(let i=255;i>=0;i--){acc+=hist[i];if(acc>=total*.01){hi=i;break}}if(hi-lo<60){lo=Math.max(0,mean-90);hi=Math.min(255,mean+90)}
    let threshold=180;if(mode==='binary'){let sumB=0,wB=0,max=0,sumAll=0;for(let i=0;i<256;i++)sumAll+=i*hist[i];for(let i=0;i<256;i++){wB+=hist[i];if(!wB)continue;const wF=total-wB;if(!wF)break;sumB+=i*hist[i];const mB=sumB/wB,mF=(sumAll-sumB)/wF,between=wB*wF*(mB-mF)*(mB-mF);if(between>max){max=between;threshold=i}}}
    for(let i=0;i<d.length;i+=4){let g=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);g=Math.max(0,Math.min(255,(g-lo)*255/Math.max(1,hi-lo)));if(mean<100)g=255-g;if(mode==='binary')g=g>threshold?255:0;else g=Math.max(0,Math.min(255,(g-128)*1.35+128));d[i]=d[i+1]=d[i+2]=g;d[i+3]=255}ctx.putImageData(img,0,0);return c;
  };
  const crop=(source,x,y,w,h)=>{const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));ctx.drawImage(source,x,y,w,h,0,0,c.width,c.height);return c};
  const recognize=async(canvas,psm='3')=>{
    await worker.setParameters({preserve_interword_spaces:'1',user_defined_dpi:'300',tessedit_pageseg_mode:String(psm),tessedit_do_invert:'1'});
    const r=await worker.recognize(canvas,{rotateAuto:true});
    return {text:r.data?.text||'',confidence:Number(r.data?.confidence)||0,rotateRadians:Number(r.data?.rotateRadians)||0};
  };
  const pageIndexes=pages=>{
    if(pages<=20)return Array.from({length:pages},(_,i)=>i+1);
    const chosen=new Set();
    for(let i=1;i<=8;i++)chosen.add(i);
    for(let i=Math.max(1,pages-3);i<=pages;i++)chosen.add(i);
    const slots=8;
    for(let i=1;i<=slots;i++)chosen.add(Math.max(1,Math.min(pages,Math.round(1+i*(pages-1)/(slots+1)))));
    return [...chosen].sort((a,b)=>a-b);
  };
  let text='',pages=1,confidences=[];
  try{
    if(/pdf/i.test(file.type||'')||/\.pdf$/i.test(file.name||'')){
      let native='';try{const layout=await accExtractPdfLayoutV1574(file);native=layout.text||''}catch(_){}
      const pdf=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;pages=pdf.numPages;
      // Beschleunigung (Nutzerwunsch): Ist bereits eine vollständige Textebene vorhanden (digitales,
      // durchsuchbares PDF), wird die – langsame – Bild-OCR ÜBERSPRUNGEN und der eingebettete Text
      // direkt verwendet. Nur gescannte PDFs ohne Textebene durchlaufen die OCR-Pipeline.
      if(native.trim().length>=Math.max(400,pages*180)){
        if(inv){inv.ocrStatus='Textebene erkannt – OCR übersprungen';inv.ocrProgress=100;accRender()}
      if(!(inv&&inv.__ocrToastGrouped))try{window.__workToast&&window.__workToast.success(inv&&inv.__ocrToastId||'ocr','Textebene erkannt - OCR übersprungen.',{title:inv&&inv.__ocrToastTitle||'Texterkennung (OCR)'})}catch(_e){}
        text=`[PDF-Textebene]\n${native}`;confidences.push(96);
        return {text,pages,method:'PDF-Textebene (bereits durchsuchbar, ohne Bild-OCR)',ocrConfidence:96};
      }
      const indexes=pageIndexes(pdf.numPages);
      for(let pos=0;pos<indexes.length;pos++){
        const i=indexes[pos];if(inv){inv.ocrStatus=`OCR Seite ${i} (${pos+1} von ${indexes.length})`;inv.ocrProgress=Math.round(pos/indexes.length*100);accRender()}
        const page=await pdf.getPage(i),base=page.getViewport({scale:1}),scale=Math.min(3.5,Math.max(2.45,2850/Math.max(base.width,base.height))),viewport=page.getViewport({scale}),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);await page.render({canvasContext:ctx,viewport}).promise;
        const gray=makeProcessed(canvas,'gray'),full=await recognize(gray,'3');let pageText=full.text;confidences.push(full.confidence);
        const firstPass=accInvoiceHeuristic((native?native+'\n':'')+pageText,file),signalPage=/(?:rechnung|gutschrift|mahnung|bescheid|gesamtbetrag|zahlbetrag|erstattung|rückforderung|nachzahlung|offene\s+forderung)/i.test(pageText),needDetail=(signalPage||pos<2)&&(!firstPass.issuer||firstPass.total==null||!firstPass.invoiceNumber||!firstPass.invoiceDate||full.confidence<74);
        if(needDetail){
          const binary=makeProcessed(canvas,'binary'),top=crop(binary,0,0,binary.width,binary.height*.72),bottom=crop(binary,0,binary.height*.42,binary.width,binary.height*.58);
          const topR=await recognize(top,'6'),bottomR=await recognize(bottom,'11');pageText+=`\n[OCR-Kopfbereich]\n${topR.text}\n[OCR-Betragsbereich]\n${bottomR.text}`;confidences.push(topR.confidence,bottomR.confidence);
        }else if(full.confidence<58){const binary=makeProcessed(canvas,'binary'),retry=await recognize(binary,'6');if(retry.confidence>full.confidence-5){pageText+=`\n[OCR-Kontrastpass]\n${retry.text}`;confidences.push(retry.confidence)}}
        text+=`\n[Seite ${i}]\n${pageText}`;
      }
      if(native.trim())text=`[PDF-Textebene]\n${native}\n[Verbesserte OCR]\n${text}`;
      if(pdf.numPages>indexes.length)text+=`\n[Hinweis: Für die Metadatenerkennung wurden ${indexes.length} repräsentative von ${pdf.numPages} Seiten OCR-verarbeitet.]`;
    }else{
      const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),scale=Math.min(3,2400/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const gray=makeProcessed(canvas,'gray'),r=await recognize(gray,'3');text=r.text;confidences.push(r.confidence);if(r.confidence<65){const retry=await recognize(makeProcessed(canvas,'binary'),'6');text+=`\n[OCR-Kontrastpass]\n${retry.text}`;confidences.push(retry.confidence)}
    }
  }finally{releaseOcrSlot(_slot);}
  if(!text.trim())throw new Error('Die lokale OCR hat keinen verwertbaren Text erkannt.');
  const avg=confidences.length?confidences.reduce((s,x)=>s+x,0)/confidences.length:0;
  if(!(inv&&inv.__ocrToastGrouped))try{window.__workToast&&window.__workToast.success(inv&&inv.__ocrToastId||'ocr','Texterkennung abgeschlossen.',{title:inv&&inv.__ocrToastTitle||'Texterkennung (OCR)'})}catch(_e){}
  return {text,pages,method:`Lokale Hybrid-OCR (Tesseract.js, Ø ${Math.round(avg)} %)` ,ocrConfidence:avg};
}
function accAiDocumentSchemaV1575(){
  const props={
    fileName:{type:'string'},documentType:{type:'string',enum:['Rechnung','Buchungsbeleg','Sonstiger Beleg','Gutschrift','Mahnung','Unbekannt']},
    issuer:{type:'string'},invoiceNumber:{type:'string'},invoiceDate:{type:'string'},serviceDate:{type:'string'},
    total:{type:['number','null']},currency:{type:'string'},iban:{type:'string'},customerRef:{type:'string'},confidence:{type:'number'},notes:{type:'string'}
  };
  return {type:'object',additionalProperties:false,required:Object.keys(props),properties:props};
}
function accAiPromptV1575(files){
  const person=accFullName();
  return window.__aiTpl('acc.extract') + `${person}“ ist regelmäßig der Empfänger und darf nicht fälschlich als Aussteller übernommen werden.
- Extrahiere Rechnungs-/Belegnummer, Rechnungsdatum und Leistungsdatum als YYYY-MM-DD, Gesamt- oder Zahlbetrag, Währung, IBAN des Ausstellers sowie Kunden-, Vertrags-, Debitor- oder Patientennummer.
- Lies auch gedrehte, gescannte und mehrseitige Dokumente.
- Erfinde nichts. Nicht erkennbare Textwerte sind leer, ein unbekannter Betrag ist null.
- Normalisiere Namen in üblicher deutscher Groß-/Kleinschreibung; Firmenzusätze wie GmbH, AG, KG, e.V., MVZ und PVS korrekt schreiben.
- confidence unter 0.7 bei Unsicherheit und die konkrete Unsicherheit in notes nennen.
Dateien: ${files.map(x=>x.file.name).join(', ')}`;
}
async function accAiParseInvoiceBatchV1575(entries){
  const c=ensureAIConfig(),provider=c.provider;if(!aiProviderKeyConfigured(provider))throw new Error('Die ausgewählte KI-Verbindung ist noch nicht vollständig konfiguriert und geprüft.');
  const schema={type:'object',additionalProperties:false,required:['documents'],properties:{documents:{type:'array',items:accAiDocumentSchemaV1575()}}};
  window.__aiModuleKey='receipts';const obj=await providerCall(accAiPromptV1575(entries),schema,c,[],'extract',entries.map(x=>x.processed));
  return Array.isArray(obj?.documents)?obj.documents:[];
}
function accFriendlyAiErrorV1575(error){
  const m=String(error?.message||error||'Unbekannter Fehler');
  if(/401|unauthorized|api.?key/i.test(m))return 'Die KI hat den API-Schlüssel abgelehnt. Bitte die Verbindung erneut testen.';
  if(/413|too large|größer|size|maximum context|token/i.test(m))return 'Die Datei ist für diese Anfrage zu groß. Bitte einzeln senden oder eine kleinere PDF verwenden.';
  if(/429|rate.?limit|quota/i.test(m))return 'Das Anfrage- oder Kostenlimit des KI-Anbieters ist erreicht. Bitte später erneut versuchen.';
  if(/model|not supported|unsupported|text\.format/i.test(m))return 'Das ausgewählte Modell unterstützt diese Dokumentenanalyse nicht. Bitte in der KI-Direktverbindung ein aktuelles multimodales Modell wählen.';
  if(/failed to fetch|network|cors/i.test(m))return 'Die KI-Verbindung konnte vom Browser nicht erreicht werden. Bitte Internetverbindung, Endpunkt und Browserfreigabe prüfen.';
  return m.slice(0,700);
}
function accApplyInvoiceDataV1575(inv,data,method){
  if(!inv||!data)return;
  const normalized={
    documentType:['Rechnung','Buchungsbeleg','Sonstiger Beleg','Gutschrift','Mahnung','Unbekannt'].includes(data.documentType)?data.documentType:(inv.documentType||'Unbekannt'),
    issuer:accLooksGarbledV1575(data.issuer)?'':accSmartEntityV1575(data.issuer||''),
    invoiceNumber:accCompact(data.invoiceNumber||''),invoiceDate:accDate(data.invoiceDate||''),serviceDate:accDate(data.serviceDate||''),
    total:data.total==null?null:accNum(data.total),currency:accCompact(data.currency||'EUR').toUpperCase()||'EUR',
    iban:String(data.iban||'').replace(/\s/g,'').toUpperCase(),customerRef:accCompact(data.customerRef||''),
    confidence:Math.max(0,Math.min(1,Number(data.confidence)||0)),method:method||inv.method||'',notes:accCompact(data.notes||'')
  };
  Object.assign(inv,normalized);inv.status='ready';inv.ocrProgress=0;inv.ocrStatus='';
  inv.warning=normalized.notes||(!normalized.issuer||normalized.total==null?'Rechnungssteller oder Gesamtbetrag nicht sicher erkannt.':'');
}
async function accAddInvoices(input){
  const files=[...(input?.files||[])];if(input)input.value='';let rebound=0;
  for(const file of files){
    const known=accReport().invoices.find(x=>x.name===file.name&&Number(x.size)===Number(file.size));
    if(known&&!accInvoiceFiles.has(known.id)){accInvoiceFiles.set(known.id,file);known.fileAvailable=true;known.warning=String(known.warning||'').replace(/Originaldatei[^.]*\.?/gi,'').trim();rebound++;continue}
    if(known&&accInvoiceFiles.has(known.id)){accToast(`Beleg „${file.name}“ ist bereits vorhanden.`);continue}
    const inv={id:accId('inv'),name:file.name,size:file.size,fileHash:accHash(file.name+'|'+file.size+'|'+file.lastModified),fileAvailable:true,type:(file.name.split('.').pop()||'').toLowerCase(),documentType:'Unbekannt',selected:false,pages:1,addedAt:new Date().toISOString(),status:'processing',issuer:'',invoiceNumber:'',invoiceDate:'',serviceDate:'',total:null,currency:'EUR',iban:'',customerRef:'',confidence:0,warning:'',assignments:[],suggestions:[],receiptNo:'',receiptNos:{},ocrProgress:0,ocrStatus:''};
    accReport().invoices.push(inv);accInvoiceFiles.set(inv.id,file);accSave();accRender();
    try{
      if(inv.type==='pdf'){try{const pdf=await PDFLib.PDFDocument.load(await file.arrayBuffer(),{ignoreEncryption:true});inv.pages=pdf.getPageCount()}catch(_){}}
      const local=await accExtractInvoiceTextV1575(file);accTextCache.set(inv.id,local.text||'');const data=accInvoiceHeuristic(local.text||'',file);
      accApplyInvoiceDataV1575(inv,data,local.method||'Lokale Erkennung');
      if(!local.text||accTextQualityV1575(local.text)<.18)inv.warning='Keine verlässliche Textebene gefunden. Bitte „Lokal OCR“ oder die ausgewählte KI verwenden.';
      accSave();accToast(`Beleg „${file.name}“ lokal eingelesen.`);
    }catch(e){inv.status='error';inv.warning=e.message;accSave();accToast(`Beleg konnte nicht gelesen werden: ${e.message}`)}
    accRender();
  }
  if(rebound)accToast(`${rebound} Originaldatei(en) wurden vorhandenen Belegen wieder zugeordnet.`);
  accSave();accGenerateMatches();
}
async function accRetryInvoiceLocalV1575(id){
  const inv=accFindInvoice(id),file=accInvoiceFiles.get(id);if(!inv||!file){accToast('Originaldatei erneut auswählen.');return}
  inv.status='processing';inv.warning='';inv.ocrProgress=1;inv.ocrStatus='Lokale Erkennung wird vorbereitet';accRender();
  try{
    let local=await accExtractInvoiceTextV1575(file),data=accInvoiceHeuristic(local.text||'',file);
    if(data.confidence<.62||!data.issuer||data.total==null){
      if(!confirm('Die vorhandene Textebene reicht nicht aus. Soll die Datei jetzt lokal per OCR verarbeitet werden? Die OCR-Bibliotheken werden einmalig aus dem Internet geladen; der Dokumentinhalt bleibt im Browser.')){accApplyInvoiceDataV1575(inv,data,local.method);accSave();accRender();return}
      local=await accLocalOcrTextV1575(file,inv);data=accInvoiceHeuristic(local.text||'',file);
    }
    accTextCache.set(inv.id,local.text||'');accApplyInvoiceDataV1575(inv,data,local.method);accSave();accGenerateMatches();accToast('Belegdaten lokal aktualisiert.');
  }catch(e){inv.status='error';inv.ocrProgress=0;inv.ocrStatus='';inv.warning=e.message;accSave();accToast(e.message)}
  accRender();
}
async function accSendInvoiceToAIV1575(id){
  return accSendInvoicesToAIV1575([id]);
}
async function accSendInvoicesToAIV1575(modeOrIds='selected'){
  const a=accReport(),provider=ensureAIConfig().provider,providerName=providerLabel(provider);
  if(!aiProviderKeyConfigured(provider)){accToast('Bitte zuerst die ausgewählte KI-Direktverbindung speichern und testen.');return}
  let ids=[];
  if(Array.isArray(modeOrIds))ids=modeOrIds;
  else if(modeOrIds==='all')ids=a.invoices.map(x=>x.id);
  else if(modeOrIds==='incomplete')ids=a.invoices.filter(x=>!x.issuer||x.total==null||x.confidence<.7).map(x=>x.id);
  else ids=a.invoices.filter(x=>x.selected).map(x=>x.id);
  const invoices=ids.map(accFindInvoice).filter(Boolean),entries=invoices.map(inv=>({inv,file:accInvoiceFiles.get(inv.id)})).filter(x=>x.file);
  if(!entries.length){accToast('Keine ausgewählten Originaldateien verfügbar.');return}
  if(!confirm(`${entries.length} Originaldatei(en) werden zur Dokumentenerkennung an ${providerName} übertragen. Fortfahren?`))return;
  for(const x of entries){x.inv.status='processing';x.inv.warning='Übertragung an '+providerName+' läuft …'}accSave();accRender();
  let success=0,failed=0;
  for(let offset=0;offset<entries.length;offset+=3){
    const batch=entries.slice(offset,offset+3),prepared=[];
    for(const x of batch){
      try{prepared.push({...x,processed:await aiProcessSupplementalFileV45(x.file)})}
      catch(e){x.inv.status='error';x.inv.warning=accFriendlyAiErrorV1575(e);failed++}
    }
    if(!prepared.length)continue;
    try{
      const results=await accAiParseInvoiceBatchV1575(prepared);
      prepared.forEach((x,index)=>{
        const result=results.find(r=>accNorm(r.fileName)===accNorm(x.file.name))||results[index];
        if(!result){x.inv.status='error';x.inv.warning='Die KI hat für diese Datei kein Ergebnis zurückgegeben.';failed++;return}
        accApplyInvoiceDataV1575(x.inv,result,`${providerName}-Dokumentenerkennung`);x.inv.selected=false;success++;
      });
    }catch(batchError){
      for(const x of prepared){
        try{
          const results=await accAiParseInvoiceBatchV1575([x]),result=results[0];
          if(!result)throw new Error('Die KI hat kein Dokumentenergebnis zurückgegeben.');
          accApplyInvoiceDataV1575(x.inv,result,`${providerName}-Dokumentenerkennung`);x.inv.selected=false;success++;
        }catch(e){x.inv.status='error';x.inv.warning=accFriendlyAiErrorV1575(e);failed++}
      }
    }
    accSave();accRender();
  }
  accGenerateMatches();accSave();accRender();accToast(`${success} Datei(en) mit ${providerName} erkannt${failed?`, ${failed} fehlgeschlagen`:''}.`);
}
async function accRetryInvoiceAI(id){return accSendInvoiceToAIV1575(id)}
function accToggleInvoiceSelectionV1575(id,checked){const inv=accFindInvoice(id);if(!inv)return;inv.selected=!!checked;accSave();accRender()}
function accSelectInvoicesV1575(mode){
  const a=accReport();for(const inv of a.invoices)inv.selected=mode==='all'?true:mode==='none'?false:(!inv.issuer||inv.total==null||inv.confidence<.7);accSave();accRender();
}
async function accRecognizeSelectedInvoicesLocalV1576(){
  const a=accReport(),selected=a.invoices.filter(x=>x.selected),entries=selected.map(inv=>({inv,file:accInvoiceFiles.get(inv.id)})).filter(x=>x.file);
  if(!selected.length){accToast('Bitte zuerst mindestens einen Beleg auswählen.');return}
  if(!entries.length){accToast('Für die ausgewählten Belege sind keine Originaldateien mehr verfügbar.');return}
  const missing=selected.length-entries.length;
  if(!confirm(`${entries.length} ausgewählte Datei(en) werden lokal gelesen. Bei unzureichender Textebene wird automatisch OCR verwendet.${missing?` Für ${missing} Beleg(e) fehlt die Originaldatei.`:''} Fortfahren?`))return;
  for(const {inv} of entries){inv.status='processing';inv.warning='';inv.ocrProgress=1;inv.ocrStatus='Lokale Erkennung wird vorbereitet'}accSave();accRender();
  let success=0,failed=0;
  for(const {inv,file} of entries){
    try{
      let local=await accExtractInvoiceTextV1575(file),data=accInvoiceHeuristic(local.text||'',file);
      if(data.confidence<.62||!data.issuer||data.total==null){local=await accLocalOcrTextV1575(file,inv);data=accInvoiceHeuristic(local.text||'',file)}
      accTextCache.set(inv.id,local.text||'');accApplyInvoiceDataV1575(inv,data,local.method);inv.selected=false;success++;
    }catch(e){inv.status='error';inv.ocrProgress=0;inv.ocrStatus='';inv.warning=String(e?.message||e);failed++}
    accSave();accRender();
  }
  accGenerateMatches(false);accRunPlausibility(false);accSave();accRender();accToast(`${success} Beleg(e) lokal erkannt${failed?`, ${failed} fehlgeschlagen`:''}.`);
}
function accDeleteSelectedInvoicesV1576(){
  const a=accReport(),selected=a.invoices.filter(x=>x.selected);if(!selected.length){accToast('Bitte zuerst mindestens einen Beleg auswählen.');return}
  if(!confirm(`${selected.length} ausgewählte Beleg(e) einschließlich ihrer Zuordnungen löschen?`))return;
  const ids=new Set(selected.map(x=>x.id));a.invoices=a.invoices.filter(x=>!ids.has(x.id));for(const id of ids){accInvoiceFiles.delete(id);accTextCache.delete(id)}
  accRenumber();accRunPlausibility(false);accSave();accRender();accToast(`${ids.size} Beleg(e) gelöscht.`);
}
function accSetInvoice(id,key,value){const inv=accFindInvoice(id);if(!inv)return;if(key==='total')value=accNum(value);if(key==='issuer')value=accSmartEntityV1575(value);inv[key]=value;inv.manual=true;accSave();accGenerateMatches(false)}
function accRemoveInvoice(id){if(!confirm('Diesen Beleg und seine Zuordnungen entfernen?'))return;const a=accReport();a.invoices=a.invoices.filter(x=>x.id!==id);accInvoiceFiles.delete(id);accTextCache.delete(id);accRenumber();accSave();accRender()}
function accTokens(s){return new Set(accNorm(s).split(' ').filter(x=>x.length>2&&!['gmbh','ag','eg','und','co','der','die','das'].includes(x)))}
function accSimilarity(a,b){const A=accTokens(a),B=accTokens(b);if(!A.size||!B.size)return 0;let both=0;for(const x of A)if(B.has(x))both++;return both/Math.max(A.size,B.size)}
function accMatchScore(inv,t){
  let score=0,reasons=[];const amount=Math.abs(Number(t.amount||0)),total=Math.abs(Number(inv.total||0)),diff=Math.abs(amount-total),days=accDays(inv.invoiceDate,t.bookingDate);
  const exact=inv.total!=null&&diff<=Math.max(.02,total*.0005),near=inv.total!=null&&diff<=Math.max(1,total*.015);
  if(inv.total!=null){if(exact){score+=60;reasons.push('Betrag exakt')}else if(near){score+=44;reasons.push('Betrag nahezu passend')}else if(amount<total&&amount>0){score+=8;reasons.push('mögliche Rate')}}
  const entityTokens=s=>new Set(accNorm(s).split(' ').filter(x=>x.length>2&&!/^(?:gmbh|ag|eg|ev|und|der|die|das|von|dr|praxis|gruppe)$/.test(x)));
  const tokenSim=(a,b)=>{const A=entityTokens(a),B=entityTokens(b);if(!A.size||!B.size)return 0;let hit=0;for(const x of A)if(B.has(x)||[...B].some(y=>y.includes(x)||x.includes(y)))hit++;return hit/Math.max(A.size,B.size)};
  const sim=Math.max(accSimilarity(inv.issuer,t.counterparty+' '+t.purpose),tokenSim(inv.issuer,t.counterparty+' '+t.purpose));score+=sim*32;if(sim>.72)reasons.push('Rechnungssteller stimmt');else if(sim>.42)reasons.push('Rechnungssteller ähnlich');
  if(days<=3){score+=25;reasons.push('Datum sehr nah')}else if(days<=7){score+=22;reasons.push('Datum nah')}else if(days<=14){score+=18;reasons.push('Datum passend')}else if(days<=30){score+=12;reasons.push('Datum im üblichen Zahlungsfenster')}else if(days<=60)score+=6;
  const purposeNorm=accNorm(t.purpose+' '+t.counterparty),invoiceNo=accNorm(inv.invoiceNumber||''),customerRef=accNorm(inv.customerRef||'');
  if(invoiceNo&&invoiceNo.length>=3&&purposeNorm.includes(invoiceNo)){score+=50;reasons.push('Rechnungsnummer gefunden')}
  if(customerRef&&customerRef.length>=3&&purposeNorm.includes(customerRef)){score+=24;reasons.push('Kunden-/Vertragsnummer gefunden')}
  if(inv.iban&&t.counterpartyIban&&String(inv.iban).replace(/\s/g,'')===String(t.counterpartyIban).replace(/\s/g,'')){score+=50;reasons.push('IBAN stimmt')}
  if(exact&&days<=14){score+=12;reasons.push('Betrag und Datum gemeinsam eindeutig')}
  if(Number(t.amount)>=0)score-=80;
  return {score:Math.max(0,Math.min(100,Math.round(score))),reasons:[...new Set(reasons)],amountDiff:diff,days,exactAmount:exact,nearAmount:near,issuerSimilarity:sim};
}
function accCombination(items,target,tolerance=.02,maxItems=5){let best=null;function walk(start,chosen,sum){if(Math.abs(sum-target)<=tolerance&&chosen.length){best=chosen.slice();return true}if(chosen.length>=maxItems||sum>target+tolerance)return false;for(let i=start;i<items.length;i++){chosen.push(items[i]);if(walk(i+1,chosen,sum+items[i].amount))return true;chosen.pop()}return false}walk(0,[],0);return best}
function accGenerateMatches(render=true){
  const a=accReport(),all=[];for(const account of a.accounts)for(const t of account.transactions)if(Number(t.amount)<0)all.push({account,t});
  for(const inv of a.invoices){
    if(inv.status!=='ready')continue;
    const scored=all.map(x=>Object.assign({},x,accMatchScore(inv,x.t))).sort((x,y)=>y.score-x.score||x.days-y.days||x.amountDiff-y.amountDiff);
    inv.suggestions=scored.slice(0,12).map(x=>({accountId:x.account.id,transactionId:x.t.id,score:x.score,reasons:x.reasons,days:x.days,amountDiff:x.amountDiff,exactAmount:x.exactAmount,issuerSimilarity:x.issuerSimilarity}));
    if(!(inv.assignments||[]).length){
      const top=scored[0],second=scored[1],gap=(top?.score||0)-(second?.score||0),exactNear=top?.exactAmount&&top.days<=14;
      if(top&&((top.score>=a.settings.autoAssignScore&&gap>=6)||(exactNear&&top.score>=88&&gap>=3))){inv.assignments=[{accountId:top.account.id,transactionId:top.t.id,amount:Math.min(Math.abs(top.t.amount),Math.abs(inv.total||top.t.amount)),confidence:top.score/100,automatic:true,matchReason:top.reasons.join(', ')}]}
    }
    if(!(inv.assignments||[]).length&&inv.total&&inv.issuer){const candidates=scored.filter(x=>x.score>=28&&x.days<=120).slice(0,18).map(x=>({x,amount:Math.abs(Number(x.t.amount))}));const combo=accCombination(candidates,Math.abs(inv.total),Math.max(.02,Math.abs(inv.total)*.005),6);if(combo&&combo.length>1)inv.assignments=combo.map(y=>({accountId:y.x.account.id,transactionId:y.x.t.id,amount:y.amount,confidence:.74,automatic:true,installment:true,matchReason:'Teil-/Ratenzahlung'}))}
  }
  const unmatched=a.invoices.filter(x=>x.status==='ready'&&!(x.assignments||[]).length&&x.total);for(const account of a.accounts){for(const t of account.transactions.filter(x=>x.amount<0)){const cand=unmatched.filter(inv=>Math.max(accSimilarity(inv.issuer,t.counterparty+' '+t.purpose),0)>.35&&accDays(inv.invoiceDate,t.bookingDate)<=90).slice(0,12).map(inv=>({inv,amount:Math.abs(inv.total)}));const combo=accCombination(cand,Math.abs(t.amount),Math.max(.02,Math.abs(t.amount)*.005),6);if(combo&&combo.length>1)for(const y of combo)y.inv.assignments=[{accountId:account.id,transactionId:t.id,amount:y.amount,confidence:.76,automatic:true,combined:true,matchReason:'Sammelzahlung'}]}}
  accRenumber();accRunPlausibility(false);accSave();if(render)accRender();
}

function accSetMatchUiV1578(key,value){const a=accReport();a.ui[key]=value;accSave();accRender()}
function accMatchScopeInvoicesV1578(scope){const a=accReport();let list=a.invoices.filter(x=>x.status==='ready');if(scope==='selected')list=list.filter(x=>x.selected);else if(scope==='all'){}else list=list.filter(x=>!(x.assignments||[]).length);return list}
function accApplyBestMatchV1578(inv,mode='balanced'){
  const top=inv.suggestions?.[0],second=inv.suggestions?.[1];if(!top)return false;const gap=top.score-(second?.score||0),hit=accFindTxn(top.transactionId);if(!hit)return false;
  let ok=false;
  if(mode==='safe')ok=top.score>=86&&gap>=6;
  else if(mode==='balanced')ok=(top.score>=70&&gap>=4)||(top.exactAmount&&top.days<=14&&top.score>=84&&gap>=2);
  else if(mode==='amountDate'){
    const same=(inv.suggestions||[]).filter(s=>s.exactAmount&&Number(s.days)<=30);ok=!!top.exactAmount&&top.days<=30&&(same.length===1||gap>=3||top.issuerSimilarity>=.45);
  }else if(mode==='force')ok=top.score>=20;
  if(!ok)return false;
  inv.assignments=[{accountId:top.accountId,transactionId:top.transactionId,amount:Math.min(Math.abs(hit.txn.amount),Math.abs(inv.total||hit.txn.amount)),confidence:top.score/100,automatic:true,forced:mode==='force',matchReason:(top.reasons||[]).join(', ')}];return true;
}
function accBulkAutoAssignV1578(){
  const a=accReport(),scope=a.ui.matchScope||'unassigned',mode=a.ui.matchMode||'balanced',before=new Map(a.invoices.map(x=>[x.id,(x.assignments||[]).length]));
  accGenerateMatches(false);
  const generated=a.invoices.filter(x=>(before.get(x.id)||0)===0&&(x.assignments||[]).length>0).length;
  let targets=accMatchScopeInvoicesV1578(scope);if(scope==='unassigned')targets=a.invoices.filter(x=>x.status==='ready'&&(before.get(x.id)||0)===0&&!(x.assignments||[]).length);
  if(!targets.length&&generated===0){accToast(scope==='selected'?'Keine ausgewählten Belege vorhanden.':'Keine passenden Belege für diesen Umfang.');return}
  const overwrite=targets.filter(x=>(x.assignments||[]).length).length;if((mode==='force'||overwrite)&&targets.length&&!confirm(`${targets.length} Beleg(e) werden nach der gewählten Regel automatisch zugeordnet${overwrite?`; ${overwrite} bestehende Zuordnung(en) werden ersetzt`:''}. Fortfahren?`))return;
  let applied=generated;for(const inv of targets){if(accApplyBestMatchV1578(inv,mode))applied++}
  accRenumber();accRunPlausibility(false);accSave();accRender();accToast(`${applied} Beleg(e) automatisch zugeordnet.`);
}
function accAiMatchSchemaV1578(){return {type:'object',additionalProperties:false,required:['assignments'],properties:{assignments:{type:'array',items:{type:'object',additionalProperties:false,required:['invoiceId','matches','confidence','reason'],properties:{invoiceId:{type:'string'},matches:{type:'array',items:{type:'object',additionalProperties:false,required:['accountId','transactionId','amount'],properties:{accountId:{type:'string'},transactionId:{type:'string'},amount:{type:'number'}}}},confidence:{type:'number'},reason:{type:'string'}}}}}}}
function accAiMatchPromptV1578(items,mode){
  return window.__aiTpl('acc.match') + `${mode}.\nDATEN:\n${JSON.stringify(items)}`;
}
async function accAiAssignV1578(){
  const a=accReport(),scope=a.ui.matchScope||'unassigned',mode=a.ui.matchMode||'balanced',targets=accMatchScopeInvoicesV1578(scope),c=ensureAIConfig(),providerName=providerLabel(c.provider);if(!targets.length){accToast(scope==='selected'?'Keine ausgewählten Belege vorhanden.':'Keine unzugeordneten Belege vorhanden.');return}if(!aiProviderKeyConfigured(c.provider)){accToast('Bitte zuerst die KI-Direktverbindung konfigurieren und testen.');return}
  accGenerateMatches(false);if(!confirm(`${targets.length} Belegdatensätze und die jeweils besten Buchungskandidaten werden zur Zuordnungsprüfung an ${providerName} übertragen. Es werden keine Original-PDFs übertragen. Fortfahren?`))return;
  let applied=0,reviewed=0,failed=0;const threshold=mode==='safe'?.8:mode==='balanced'?.65:mode==='amountDate'?.55:.35;
  for(let offset=0;offset<targets.length;offset+=12){const batch=targets.slice(offset,offset+12),payload=batch.map(inv=>({invoiceId:inv.id,name:inv.name,issuer:inv.issuer,invoiceNumber:inv.invoiceNumber,invoiceDate:inv.invoiceDate,total:inv.total,iban:inv.iban,customerRef:inv.customerRef,candidates:(inv.suggestions||[]).slice(0,10).map(s=>{const h=accFindTxn(s.transactionId);return {accountId:s.accountId,transactionId:s.transactionId,score:s.score,reasons:s.reasons,bookingNo:h?.txn?.bookingNo,bookingDate:h?.txn?.bookingDate,counterparty:h?.txn?.counterparty,purpose:h?.txn?.purpose,amount:h?.txn?.amount}})}));
    try{const obj=await providerCall(accAiMatchPromptV1578(payload,mode),accAiMatchSchemaV1578(),c,[],'extract',[]);for(const r of obj.assignments||[]){reviewed++;const inv=accFindInvoice(r.invoiceId);if(!inv||Number(r.confidence)<threshold||!(r.matches||[]).length)continue;const valid=[];for(const m of r.matches){const h=accFindTxn(m.transactionId);if(h&&h.account.id===m.accountId&&Number(h.txn.amount)<0)valid.push({accountId:m.accountId,transactionId:m.transactionId,amount:Math.abs(Number(m.amount)||Math.min(Math.abs(h.txn.amount),Math.abs(inv.total||h.txn.amount))),confidence:Number(r.confidence),ai:true,matchReason:r.reason})}if(valid.length){inv.assignments=valid;applied++}}}catch(e){console.error('KI-Zuordnung fehlgeschlagen',e);failed+=batch.length}
  }
  accRenumber();accRunPlausibility(false);accSave();accRender();accToast(`${applied} Beleg(e) KI-gestützt zugeordnet${failed?`, ${failed} nicht geprüft`:''}.`);
}
function accAssignInvoice(id,value){const inv=accFindInvoice(id);if(!inv)return;if(!value){inv.assignments=[];accRenumber();accSave();accRender();return}const [accountId,transactionId]=value.split('|'),hit=accFindTxn(transactionId);if(!hit)return;inv.assignments=[{accountId,transactionId,amount:Math.min(Math.abs(hit.txn.amount),Math.abs(inv.total||hit.txn.amount)),confidence:1,manual:true}];accRenumber();accSave();accRunPlausibility(false);accRender()}
function accUpdateAssignmentAmount(invId,index,value){const inv=accFindInvoice(invId);if(!inv?.assignments?.[index])return;inv.assignments[index].amount=Math.abs(accNum(value)||0);accSave();accRunPlausibility(false)}

function accUpdateTransaction(accountId,txnId,key,value){const account=accFindAccount(accountId),t=account?.transactions.find(x=>x.id===txnId);if(!t)return;if(['amount','balance'].includes(key))value=accNum(value);if(['bookingDate','valueDate'].includes(key))value=accDate(value);if(key==='counterparty')value=accSmartEntityV1575(value);if(key==='type'){value=accDisplayBookingTypeV1575(value,t.purpose);t.typeManual=true;/* V1.59.1: Handeingabe markieren, s. accApplySpecialTransactionRulesV1577 */}if(key==='purpose')value=accNormalizePurposeV1576(value);t[key]=value;t.manual=true;if(key==='counterparty'){t.confidence=1;t.needsReview=false;t.reviewReason='Manuell bestätigt.'}accRenumber();accRunPlausibility(false);accSave();accRender()}
function accDeleteTransaction(accountId,txnId){const a=accFindAccount(accountId);if(!a||!confirm('Buchung entfernen?'))return;a.transactions=a.transactions.filter(x=>x.id!==txnId);for(const inv of accReport().invoices)inv.assignments=(inv.assignments||[]).filter(x=>x.transactionId!==txnId);accRenumber();accRunPlausibility(false);accSave();accRender()}
function accAddTransaction(accountId){const a=accFindAccount(accountId);if(!a)return;a.transactions.push(accNormalizeTxn({bookingDate:accReport().periodFrom||new Date().toISOString().slice(0,10),valueDate:'',type:'Manuelle Buchung',counterparty:'',purpose:'',amount:0,confidence:1},a,{id:'manual',name:'Manuell'}));accRenumber();accSave();accRender()}
function accSetUi(key,value){accReport().ui[key]=value;accSave();accRenderTransactionsOnly()}

function accRunPlausibility(render=true){const a=accReport(),issues=[];for(const [ai,account] of a.accounts.entries()){
    const opening=accNum(account.openingBalance),stmt=accNum(account.statementClosing);
    const expected=(opening!==null?opening:0)+Number(account.income||0)+Number(account.expenses||0);
    if(opening===null)issues.push({id:accId('iss'),severity:'warn',type:'balance_missing',accountId:account.id,title:`${account.name}: Anfangsbestand fehlt`,message:'Für die rechnerische Ermittlung des Endbestands wird der Anfangsbestand benötigt (z. B. aus dem ersten Kontoauszug übernehmen).'});
    else if(stmt!==null&&Math.abs(stmt-expected)>.02){const dev=stmt-expected;issues.push({id:accId('iss'),severity:'bad',type:'balance_mismatch',accountId:account.id,title:`${account.name}: Saldenabweichung ${accMoney(dev)}`,message:`Anfang ${accMoney(account.openingBalance)} + Einnahmen ${accMoney(account.income)} + Ausgaben ${accMoney(account.expenses)} = ${accMoney(expected)} (errechneter Endbestand); laut Kontoauszug ${accMoney(account.statementClosing)}. Vermutlich fehlt oder differiert eine Buchung.`});}
    const seen=new Map();for(const t of account.transactions){if(!t.counterparty||t.confidence<.7||/nicht eindeutig/.test(accNorm(t.counterparty)))issues.push({id:accId('iss'),severity:'bad',type:'counterparty',accountId:account.id,transactionId:t.id,title:`${t.bookingNo}: Zahlungspartner prüfen`,message:t.reviewReason||t.purpose});if(!t.bookingDate)issues.push({id:accId('iss'),severity:'bad',type:'date',accountId:account.id,transactionId:t.id,title:`${t.bookingNo}: Buchungstag fehlt`,message:t.original||''});const k=accTxnDubKeyV1580(t);if(seen.has(k))issues.push({id:accId('iss'),severity:'warn',type:'duplicate',accountId:account.id,transactionId:t.id,title:`${t.bookingNo}: mögliche Dublette`,message:`Ähnlich zu ${seen.get(k)}.`});else seen.set(k,t.bookingNo);
      if(accReceiptRequiredV1577(t,a.settings.receiptThreshold)){const assigned=a.invoices.some(inv=>(inv.assignments||[]).some(x=>x.transactionId===t.id));if(!assigned)issues.push({id:accId('iss'),severity:'info',type:'receipt_missing',accountId:account.id,transactionId:t.id,title:`${t.bookingNo}: kein Beleg zugeordnet`,message:`${accDateDE(t.bookingDate)} · ${t.counterparty} · ${accMoney(t.amount)}`})}
      if(a.periodFrom&&t.bookingDate<a.periodFrom||a.periodTo&&t.bookingDate>a.periodTo)issues.push({id:accId('iss'),severity:'warn',type:'outside_period',accountId:account.id,transactionId:t.id,title:`${t.bookingNo}: außerhalb des Zeitraums`,message:accDateDE(t.bookingDate)});
    }
  }
  for(const inv of a.invoices){const sum=(inv.assignments||[]).reduce((s,x)=>s+Number(x.amount||0),0);if(!(inv.assignments||[]).length)issues.push({id:accId('iss'),severity:'warn',type:'invoice_unassigned',invoiceId:inv.id,title:`Beleg „${inv.name}“ nicht zugeordnet`,message:[inv.issuer,accMoney(inv.total),accDateDE(inv.invoiceDate)].filter(Boolean).join(' · ')});else if(inv.total!=null&&Math.abs(Math.abs(inv.total)-sum)>.02)issues.push({id:accId('iss'),severity:'warn',type:'invoice_partial',invoiceId:inv.id,title:`${inv.receiptNo||inv.name}: Zuordnungssumme weicht ab`,message:`Rechnung ${accMoney(inv.total)}, zugeordnet ${accMoney(sum)}.`})}
  a.review.issues=issues;a.review.groups=accGroupIssues(issues);if(render){accSave();accRender()}return issues;
}
function accGroupIssues(issues){
  const map=new Map();
  for(const i of issues){
    const hit=i.transactionId?accFindTxn(i.transactionId):null;
    const key=[i.type,hit?.txn?.normalizedType||'',accNorm(hit?.txn?.counterparty||i.title).slice(0,45),i.accountId||''].join('|');
    if(!map.has(key)){
      map.set(key,{id:accId('grp'),type:i.type,severity:i.severity,title:i.title.replace(/^U\d+\/\d+:\s*/,''),accountId:i.accountId||'',issues:[],examples:[]});
    }
    const g=map.get(key);
    g.issues.push(i.id);
    if(g.examples.length<4)g.examples.push(i.message);
  }
  const rank={bad:0,warn:1,info:2};
  return [...map.values()].sort((x,y)=>(rank[x.severity]??9)-(rank[y.severity]??9));
}
function accIssueCounts(){const is=accReport().review.issues||[];return {bad:is.filter(x=>x.severity==='bad').length,warn:is.filter(x=>x.severity==='warn').length,info:is.filter(x=>x.severity==='info').length}}

function accAIContext(){const a=accReport(),summary={periodFrom:a.periodFrom,periodTo:a.periodTo,accounts:a.accounts.map(x=>({id:x.id,name:x.name,bank:x.bank,iban:x.iban,opening:x.openingBalance,closing:x.closingBalance,income:x.income,expenses:x.expenses,transactions:x.transactions.length})),issueGroups:a.review.groups.map(g=>({id:g.id,type:g.type,title:g.title,count:g.issues.length,examples:g.examples})),transactionGroups:[]};const groups=new Map();for(const account of a.accounts)for(const t of account.transactions){const key=[account.id,t.normalizedType,accNorm(t.counterparty).slice(0,45),Math.round(Math.abs(Number(t.amount||0))*100)/100].join('|');if(!groups.has(key))groups.set(key,{account:account.name,type:t.normalizedType,counterparty:t.counterparty,amount:t.amount,count:0,dates:[],examples:[]});const g=groups.get(key);g.count++;if(g.dates.length<5)g.dates.push(t.bookingDate);if(g.examples.length<3)g.examples.push({no:t.bookingNo,purpose:t.purpose})}summary.transactionGroups=[...groups.values()].sort((x,y)=>y.count-x.count).slice(0,120);return summary}
function accAIReviewSchema(){
  return {
    type:'object',
    additionalProperties:false,
    required:['summary','findings','questions'],
    properties:{
      summary:{type:'string'},
      findings:{
        type:'array',
        items:{
          type:'object',
          additionalProperties:false,
          required:['title','severity','explanation','groupKey','transactionNumbers','suggestedAction'],
          properties:{
            title:{type:'string'},
            severity:{type:'string',enum:['info','warn','bad']},
            explanation:{type:'string'},
            groupKey:{type:'string'},
            transactionNumbers:{type:'array',items:{type:'string'}},
            suggestedAction:{type:'string'}
          }
        }
      },
      questions:{
        type:'array',
        items:{
          type:'object',
          additionalProperties:false,
          required:['id','title','question','affectedGroup','examples'],
          properties:{
            id:{type:'string'},
            title:{type:'string'},
            question:{type:'string'},
            affectedGroup:{type:'string'},
            examples:{type:'array',items:{type:'string'}}
          }
        }
      }
    }
  };
}
function accBuildAIReviewPrompt(extra=''){
  return window.__aiTpl('acc.review') + `${JSON.stringify(accAIContext())}\n${extra}`;
}
async function accOpenAIReview(){const c=ensureAIConfig();if(!aiProviderKeyConfigured(c.provider)){showAISettings();accToast('Bitte zuerst die KI-Direktverbindung konfigurieren.');return}document.getElementById('modalTitle').textContent='KI-Plausibilitätsprüfung der Rechnungslegung';document.getElementById('modalBody').innerHTML='<div class="status-line">Die KI-Prüfung läuft. Das Ergebnis erscheint hier automatisch.</div>';document.getElementById('modal').classList.remove('hidden');try{window.__workToast&&window.__workToast.start('acc-ai-review',{title:'KI: Rechnungslegung',message:'Ähnliche Buchungen werden gruppiert und plausibilisiert …',progress:.12});}catch(_e){}try{const obj=await providerCall(accBuildAIReviewPrompt(),accAIReviewSchema(),c,[],'analysis',[]);const a=accReport();a.review.aiSummary=obj.summary||'';a.review.aiFindings=obj.findings||[];a.review.aiGroups=(obj.questions||[]).map((q,i)=>Object.assign({answer:'',status:'open',id:q.id||'q'+(i+1)},q));a.review.chat=[{role:'assistant',text:obj.summary||'Plausibilitätsprüfung abgeschlossen.',at:new Date().toISOString()}];accSave();try{window.__workToast&&window.__workToast.success('acc-ai-review','Plausibilitätsprüfung abgeschlossen.',{title:'KI: Rechnungslegung'});}catch(_e){}accRenderAIReview()}catch(e){try{window.__workToast&&window.__workToast.error('acc-ai-review','KI-Prüfung fehlgeschlagen: '+(e&&e.message||e),{title:'KI: Rechnungslegung'});}catch(_e){}document.getElementById('modalBody').innerHTML=`<div class="issues"><h3>KI-Prüfung fehlgeschlagen</h3><p>${accEsc(e.message)}</p></div><button class="btn secondary" onclick="closeModal()">Schließen</button>`}}
function accRenderAIReview(){const r=accReport().review,groups=r.aiGroups||[],findings=r.aiFindings||[];document.getElementById('modalTitle').textContent='KI-Plausibilitätsprüfung der Rechnungslegung';document.getElementById('modalBody').innerHTML=`<div class="acc-ai-summary">${accEsc(r.aiSummary||'')}</div><div class="acc-ai-findings">${findings.map(f=>`<div class="acc-ai-finding ${accAttr(f.severity)}"><strong>${accEsc(f.title)}</strong><p>${accEsc(f.explanation)}</p><small>${accEsc(f.suggestedAction||'')}</small></div>`).join('')||'<p>Keine zusätzlichen Auffälligkeiten gemeldet.</p>'}</div><h3>Gebündelte Rückfragen</h3>${groups.map((q,i)=>`<div class="acc-ai-question"><strong>${accEsc(q.title)}</strong><p>${accEsc(q.question)}</p>${q.examples?.length?`<div class="acc-ai-examples">Beispiele: ${q.examples.map(accEsc).join(' · ')}</div>`:''}<textarea id="accAIAnswer_${i}" placeholder="Eine Antwort für die gesamte Gruppe …">${accEsc(q.answer||'')}</textarea></div>`).join('')||'<div class="status-line ok">Es sind keine gebündelten Rückfragen offen.</div>'}<div class="button-row"><button class="btn" onclick="accSubmitAIReviewAnswers()" ${groups.length?'':'disabled'}>Antworten gemeinsam prüfen</button><button class="btn light" onclick="accOpenAIReview()">Prüfung neu starten</button><button class="btn secondary" onclick="closeModal()">Schließen</button></div>`}
async function accSubmitAIReviewAnswers(){const a=accReport(),groups=a.review.aiGroups||[];groups.forEach((q,i)=>q.answer=document.getElementById(`accAIAnswer_${i}`)?.value||q.answer||'');const answered=groups.filter(x=>x.answer.trim());if(!answered.length){accToast('Bitte mindestens eine Gruppenfrage beantworten.');return}const c=ensureAIConfig(),extra=`\nANTWORTEN DES NUTZERS AUF DIE GEBÜNDELTEN FRAGEN:\n${JSON.stringify(answered.map(x=>({id:x.id,question:x.question,answer:x.answer})))}\nBewerte die Antworten gemeinsam. Fasse zusammen, welche Gruppen plausibel geklärt sind und welche wenigen Gruppenfragen noch offen bleiben.`;try{window.__workToast&&window.__workToast.start('acc-ai-review',{title:'KI: Rechnungslegung',message:'Gruppenantworten werden gemeinsam ausgewertet …',progress:.18});}catch(_e){}try{const obj=await providerCall(accBuildAIReviewPrompt(extra),accAIReviewSchema(),c,[],'interview',[]);a.review.aiSummary=obj.summary||a.review.aiSummary;a.review.aiFindings=obj.findings||a.review.aiFindings;a.review.aiGroups=(obj.questions||[]).map((q,i)=>Object.assign({answer:'',status:'open',id:q.id||'q'+(i+1)},q));a.review.chat.push({role:'user',text:answered.map(x=>`${x.title}: ${x.answer}`).join('\n'),at:new Date().toISOString()},{role:'assistant',text:obj.summary||'',at:new Date().toISOString()});accSave();try{window.__workToast&&window.__workToast.success('acc-ai-review','Antworten ausgewertet.',{title:'KI: Rechnungslegung'});}catch(_e){}accRenderAIReview()}catch(e){try{window.__workToast&&window.__workToast.error('acc-ai-review','Auswertung fehlgeschlagen: '+(e&&e.message||e),{title:'KI: Rechnungslegung'});}catch(_e){}accToast(e.message);accRenderAIReview()}}

function accProgress(){
  const a=accReport(),tx=a.accounts.reduce((n,x)=>n+x.transactions.length,0),assigned=a.invoices.filter(x=>(x.assignments||[]).length).length;
  let points=0,total=8;
  if(a.periodFrom&&a.periodTo)points++;
  if(a.accounts.length)points++;
  if(a.sources.some(x=>x.status==='ready'))points++;
  if(tx)points++;
  if(!a.accounts.some(x=>x.transactions.some(t=>t.needsReview||!String(t.counterparty||'').trim())))points++;
  if(a.invoices.length)points++;
  if(!a.invoices.length||assigned===a.invoices.length)points++;
  if(a.review?.lastRun)points++;
  return Math.round(points/total*100);
}
function accTotals(){
  const a=accReport();let opening=0,closing=0,income=0,expenses=0,statement=0,difference=0,hasStatement=false;
  for(const x of a.accounts){
    opening+=Number(x.openingBalance)||0;closing+=Number(x.closingBalance)||0;income+=Number(x.income)||0;expenses+=Number(x.expenses)||0;
    // closing = automatisch errechneter Endbestand (Anfang + Bewegungen); difference = Abweichung
    // zum Kontoauszug-Endsaldo (nur Konten mit hinterlegtem Auszug-Saldo tragen dazu bei).
    const st=accNum(x.statementClosing);if(st!==null){hasStatement=true;statement+=st;difference+=st-(Number(x.closingBalance)||0);}
  }
  return {opening,closing,income,expenses,statement,hasStatement,difference};
}
function accStep(n){const a=accReport();a.activeStep=n;accSave();accRender()}
function accRender(){if(window.__accountingMobile?.batching())return;if(currentReport===ACC_ID&&typeof renderReport==='function')renderReport()}
function accRenderTransactionsOnly(){accRender()}
function accStatusBadge(status){const map={ready:['ok','Bereit'],processing:['warn','Wird verarbeitet'],error:['bad','Fehler']},x=map[status]||['','Unbekannt'];return `<span class="acc-status ${x[0]}">${x[1]}</span>`}
function accStepNav(){const a=accReport(),labels=['Zeitraum & Konten','Bankdaten importieren','Buchungen prüfen','Rechnungen & Belege','Zuordnung & Nummern','Prüfung & Ausgabe'];return `<div class="acc-stepper">${labels.map((x,i)=>`<button type="button" class="${a.activeStep===i+1?'active':''}" onclick="accStep(${i+1})"><span>${i+1}</span>${accEsc(x)}</button>`).join('')}</div>`}
function accSummaryBar(){const a=accReport(),t=accTotals(),assigned=a.invoices.filter(x=>(x.assignments||[]).length).length,c=accIssueCounts();return `<div class="acc-summarybar"><span><strong>${a.accounts.length}</strong> Konten</span><span><strong>${a.accounts.reduce((n,x)=>n+x.transactions.length,0)}</strong> Buchungen</span><span><strong>${a.invoices.length}</strong> Belege</span><span><strong>${assigned}</strong> zugeordnet</span><span class="${c.bad?'bad':''}"><strong>${c.bad+c.warn}</strong> Prüfhinweise</span><span><strong>${accMoney(t.difference)}</strong> Saldenabweichung</span></div>`}
function accInput(label,value,onchange,type='text',extra=''){return `<label class="acc-form-field"><span>${accEsc(label)}</span><input type="${type}" value="${accAttr(value??'')}" onchange="${onchange}" ${extra}></label>`}
function accStep1HTML(){const a=accReport();return `<div class="acc-toolbar"><button class="btn light" onclick="accAddAccountsFromMaster()">Konten aus Stammdaten übernehmen</button><button class="btn light" onclick="accAddAccount()">Konto manuell hinzufügen</button><button class="btn light" onclick="accAddAccountsFromBanking()" title="Liest die diesem Fall zugeordneten Bankkonten aus dem Banking-Menü (IBAN aus den Stammdaten, serverseitige Zuordnung und verbundene Konten)">Konto aus Banking übernehmen</button></div><div class="acc-period-grid">${accInput('Rechnungslegungszeitraum von',a.periodFrom,`accSetPeriod('periodFrom',this.value)`,'date')}${accInput('bis',a.periodTo,`accSetPeriod('periodTo',this.value)`,'date')}</div><div class="acc-account-grid">${a.accounts.map((x,i)=>`<article class="acc-account-card"><header><div><strong>Konto ${i+1}</strong><small>${accEsc(x.bank||'Bank noch nicht eingetragen')}</small></div><button class="acc-icon-danger" onclick="accRemoveAccount('${x.id}')" title="Konto entfernen">×</button></header><div class="acc-account-fields">${accInput('Kontobezeichnung',x.name,`accSetAccount('${x.id}','name',this.value)`)}${accInput('Kontoart',x.type,`accSetAccount('${x.id}','type',this.value)`,'text','data-combo="sd_kontoart" autocomplete="off"')}${accInput('Kreditinstitut',x.bank,`accSetAccount('${x.id}','bank',this.value)`)}${accInput('Kontoinhaber',x.holder,`accSetAccount('${x.id}','holder',this.value)`)}${accInput('IBAN',x.iban,`accSetAccount('${x.id}','iban',this.value)`)}${accInput('BIC',x.bic,`accSetAccount('${x.id}','bic',this.value)`)}${accInput('Anfangsbestand',x.openingBalance,`accSetAccount('${x.id}','openingBalance',this.value)`,'number','step="0.01" title="Wird aus dem ersten Kontoauszug übernommen (Saldo vor der ersten Buchung) und kann überschrieben werden."')}${accInput('Endbestand (automatisch)',x.closingBalance,`accSetAccount('${x.id}','closingBalance',this.value)`,'number','step="0.01" title="Wird automatisch aus Anfangsbestand + Einnahmen + Ausgaben errechnet. Ein eigener Eintrag überschreibt die Automatik; das Feld leeren stellt sie wieder her."')}</div><footer>${x.transactions.length} Buchungen · Einnahmen ${accMoney(x.income)} · Ausgaben ${accMoney(x.expenses)} · Endbestand ${accMoney(x.closingBalance)}${accNum(x.statementClosing)!==null?` · lt. Auszug ${accMoney(x.statementClosing)}${Math.abs(accNum(x.statementClosing)-(Number(x.closingBalance)||0))>.02?` · <span style="color:#b3261e;font-weight:600">Abweichung ${accMoney(accNum(x.statementClosing)-(Number(x.closingBalance)||0))}</span>`:''}`:''}</footer></article>`).join('')||'<div class="acc-empty">Noch kein Konto angelegt.</div>'}</div><details class="acc-subsection"><summary>Vermögensübersicht, Verbindlichkeiten und Schenkungen</summary><div class="acc-subbody"><h3>Vermögenswerte</h3><div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>Kategorie</th><th>Beschreibung</th><th>Beginn</th><th>Ende</th><th></th></tr></thead><tbody>${a.assets.map(r=>`<tr class="${r.autoFromAccounts?'acc-auto-asset':''}"><td><input data-combo="vaAssetCats" autocomplete="off" value="${accAttr(r.category)}" onchange="accSetAsset('${r.id}','category',this.value)" ${r.autoFromAccounts?'readonly title="Wird aus den Konten berechnet"':''}></td><td><input value="${accAttr(r.description)}" onchange="accSetAsset('${r.id}','description',this.value)" ${r.autoFromAccounts?'readonly title="Wird aus den Konten berechnet"':''}></td><td><input type="number" step="0.01" value="${accAttr(r.start??'')}" onchange="accSetAsset('${r.id}','start',this.value)" ${r.autoFromAccounts?'readonly title="Wird aus den Konten berechnet"':''}></td><td><input type="number" step="0.01" value="${accAttr(r.end??'')}" onchange="accSetAsset('${r.id}','end',this.value)" ${r.autoFromAccounts?'readonly title="Wird aus den Konten berechnet"':''}></td><td>${r.autoFromAccounts?'<span title="Automatisch aus den Konten">↻</span>':`<button onclick="accRemoveAsset('${r.id}')">×</button>`}</td></tr>`).join('')}</tbody></table></div><button class="btn light" onclick="accAddAsset()">Vermögenswert ergänzen</button> <button class="btn light" onclick="accAddAssetsFromMaster()" title="Vermögens- und Schuldenpositionen aus der Vermögensaufstellung (Stammdaten) übernehmen">Aus Vermögensaufstellung übernehmen</button><h3>Verbindlichkeiten</h3><div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>Gläubiger</th><th>Schuldgrund / Zinssatz</th><th>Beginn</th><th>Ende</th><th></th></tr></thead><tbody>${a.liabilities.map(r=>`<tr><td><input value="${accAttr(r.creditor)}" onchange="accSetLiability('${r.id}','creditor',this.value)"></td><td><input value="${accAttr(r.reason)}" onchange="accSetLiability('${r.id}','reason',this.value)"></td><td><input type="number" step="0.01" value="${accAttr(r.start??'')}" onchange="accSetLiability('${r.id}','start',this.value)"></td><td><input type="number" step="0.01" value="${accAttr(r.end??'')}" onchange="accSetLiability('${r.id}','end',this.value)"></td><td><button onclick="accRemoveLiability('${r.id}')">×</button></td></tr>`).join('')||'<tr><td colspan="5">Keine Verbindlichkeiten erfasst.</td></tr>'}</tbody></table></div><button class="btn light" onclick="accAddLiability()">Verbindlichkeit ergänzen</button><h3>Schenkungen</h3><div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>Empfänger</th><th>Beschreibung</th><th>Datum</th><th>Betrag</th><th></th></tr></thead><tbody>${a.gifts.map(r=>`<tr><td><input value="${accAttr(r.recipient)}" onchange="accSetGift('${r.id}','recipient',this.value)"></td><td><input value="${accAttr(r.description)}" onchange="accSetGift('${r.id}','description',this.value)"></td><td><input type="date" value="${accAttr(r.date)}" onchange="accSetGift('${r.id}','date',this.value)"></td><td><input type="number" step="0.01" value="${accAttr(r.amount??'')}" onchange="accSetGift('${r.id}','amount',this.value)"></td><td><button onclick="accRemoveGift('${r.id}')">×</button></td></tr>`).join('')||'<tr><td colspan="5">Keine Schenkungen erfasst.</td></tr>'}</tbody></table></div><button class="btn light" onclick="accAddGift()">Schenkung ergänzen</button></div></details>`}
function accStep2HTML(){const a=accReport();return `<div class="acc-upload-zone"><div><strong>Bankauszüge und Kontoübersichten hinzufügen</strong><p>PDF, CSV, XLSX oder XLSM. Tabellen werden lokal erkannt. PDFs werden lokal ausgelesen. Ist eine KI-Direktverbindung konfiguriert, wird die PDF zusätzlich zur robusten Struktur- und OCR-Erkennung an diesen Anbieter übertragen; andernfalls werden unsichere Felder zur manuellen Prüfung markiert.</p></div><label class="btn">Dateien auswählen<input type="file" multiple accept=".pdf,.csv,.xlsx,.xlsm,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onchange="accImportBankFiles(this)"></label></div><div class="acc-upload-zone"><div><strong>Buchungen aus dem Banking übernehmen</strong><p>Holt die Umsätze aller diesem Fall zugeordneten Bankkonten aus dem Banking-Menü — begrenzt auf den Berichtszeitraum, der vor der Übernahme angezeigt und bestätigt wird. Gelesen wird nur, was serverseitig bereits vorliegt; der Abruf bei der Bank selbst geschieht im Modul Banken.</p></div><button type="button" class="btn" onclick="accImportFromBanking()">Buchungen aus Banking übernehmen</button></div><div class="acc-source-list">${a.sources.map(s=>`<div class="acc-source-row"><div><strong>${accEsc(s.name)}</strong><small>${accEsc(s.method||s.type.toUpperCase())}${s.size?` · ${Math.round(s.size/1024)} KB`:''}${s.transactions!=null?` · ${s.transactions} Buchungen`:''}</small>${s.detail?`<small>${accEsc(s.detail)}</small>`:''}${s.warning?`<p>${accEsc(s.warning)}</p>`:''}</div>${accStatusBadge(s.status)}<div class="acc-source-actions">${s.type==='pdf'?`<button onclick="accRetrySourceLocal('${s.id}')">PDF lokal neu lesen</button>${aiProviderKeyConfigured(ensureAIConfig().provider)?`<button onclick="accRetrySourceAI('${s.id}')">Mit KI/OCR verbessern</button>`:''}`:''}<button class="danger" onclick="accDeleteSource('${s.id}')">Entfernen</button></div></div>`).join('')||'<div class="acc-empty">Noch keine Bankunterlagen eingelesen.</div>'}</div><div class="acc-export-note">Die <strong>erkannten</strong> Konten, Buchungen und Belegdaten werden dauerhaft gespeichert und stehen nach dem Neuladen des Falls unverändert wieder zur Verfügung. Die <strong>Originaldateien</strong> (PDF/CSV/XLSX) selbst werden aus Datenschutzgründen nicht gespeichert – „PDF lokal neu lesen“ und „Mit KI/OCR verbessern“ verlangen deshalb nach einem Neustart das erneute Auswählen der Datei.</div>`}
function accTxnRows(){const a=accReport(),q=accNorm(a.ui.query),list=[];for(const account of a.accounts){if(a.ui.accountFilter!=='all'&&a.ui.accountFilter!==account.id)continue;for(const t of account.transactions){if(q&&!accNorm([t.bookingNo,t.counterparty,t.purpose,t.type,t.amount].join(' ')).includes(q))continue;if(a.ui.issueFilter==='uncertain'&&!t.needsReview&&t.confidence>=.7)continue;if(a.ui.issueFilter==='unassigned'&&a.invoices.some(inv=>(inv.assignments||[]).some(x=>x.transactionId===t.id)))continue;list.push({account,t})}}return list}
function accStep3HTML(){const a=accReport(),rows=accTxnRows(),shown=rows.slice(0,500);return `<div class="acc-filterbar"><label>Suche<input value="${accAttr(a.ui.query)}" oninput="accSetUi('query',this.value)" placeholder="Buchungsnummer, Beteiligter, Zweck …"></label><label>Konto<select onchange="accSetUi('accountFilter',this.value)"><option value="all">Alle Konten</option>${a.accounts.map(x=>`<option value="${x.id}" ${a.ui.accountFilter===x.id?'selected':''}>${accEsc(x.name)} · ${accLast4(x.iban)}</option>`).join('')}</select></label><label>Status<select onchange="accSetUi('issueFilter',this.value)"><option value="all">Alle Buchungen</option><option value="uncertain" ${a.ui.issueFilter==='uncertain'?'selected':''}>Unsichere Beteiligte</option><option value="unassigned" ${a.ui.issueFilter==='unassigned'?'selected':''}>Ohne Beleg</option></select></label><span class="acc-hitcount">${rows.length} Treffer</span></div><div class="acc-table-wrap acc-transactions"><table class="acc-table"><thead><tr><th>Nr.</th><th>Buchung</th><th>Wertstellung</th><th>Buchungsart</th><th>Zahlungsbeteiligter</th><th>Verwendungszweck</th><th>Betrag</th><th>Saldo</th><th></th></tr></thead><tbody>${shown.map(({account,t})=>`<tr class="${t.needsReview||t.confidence<.7?'acc-row-uncertain':''}"><td><strong>${accEsc(t.bookingNo)}</strong><small>${accEsc(account.name)}</small></td><td><input type="date" value="${accAttr(t.bookingDate)}" onchange="accUpdateTransaction('${account.id}','${t.id}','bookingDate',this.value)"></td><td><input type="date" value="${accAttr(t.valueDate)}" onchange="accUpdateTransaction('${account.id}','${t.id}','valueDate',this.value)"></td><td><input value="${accAttr(t.type)}" onchange="accUpdateTransaction('${account.id}','${t.id}','type',this.value)"></td><td><input class="${t.needsReview||t.confidence<.7?'acc-uncertain':''}" value="${accAttr(t.counterparty)}" title="${accAttr(t.reviewReason)}" onchange="accUpdateTransaction('${account.id}','${t.id}','counterparty',this.value)"></td><td><textarea onchange="accUpdateTransaction('${account.id}','${t.id}','purpose',this.value)">${accEsc(t.purpose)}</textarea></td><td><input class="acc-num" type="number" step="0.01" value="${accAttr(t.amount)}" onchange="accUpdateTransaction('${account.id}','${t.id}','amount',this.value)"></td><td><input class="acc-num" type="number" step="0.01" value="${accAttr(t.balance??'')}" onchange="accUpdateTransaction('${account.id}','${t.id}','balance',this.value)"></td><td><button onclick="accDeleteTransaction('${account.id}','${t.id}')">×</button></td></tr>`).join('')||'<tr><td colspan="9">Keine passenden Buchungen.</td></tr>'}</tbody></table></div>${rows.length>500?'<div class="status-line warn">Aus Leistungsgründen werden die ersten 500 Treffer angezeigt. Bitte Filter verwenden.</div>':''}<div class="acc-toolbar">${a.accounts.map(x=>`<button class="btn light" onclick="accAddTransaction('${x.id}')">Buchung zu ${accEsc(x.name)} ergänzen</button>`).join('')}</div>`}
function accStep4HTML(){
  const a=accReport(),provider=ensureAIConfig().provider,providerName=providerLabel(provider),selected=a.invoices.filter(x=>x.selected).length,incomplete=a.invoices.filter(x=>!x.issuer||x.total==null||x.confidence<.7).length;
  const typeOptions=['Rechnung','Buchungsbeleg','Sonstiger Beleg','Gutschrift','Mahnung','Unbekannt'];
  return `<div class="acc-upload-zone"><div><strong>Rechnungen, Buchungsbelege und sonstige Belege hinzufügen</strong><p>Beliebig viele PDF- oder Bilddateien. Textbasierte PDFs werden zunächst lokal gelesen. Für Scans steht eine lokale OCR zur Verfügung; Originaldateien werden nur nach ausdrücklicher Bestätigung an die ausgewählte KI übertragen.</p></div><label class="btn">Belege auswählen<input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*" hidden onchange="accAddInvoices(this)"></label></div>
  <div class="acc-invoice-bulk"><div class="acc-invoice-bulk-info"><strong>${a.invoices.length} Datei(en) · ${selected} ausgewählt · ${incomplete} unvollständig</strong><span>Ausgewählte KI: ${accEsc(providerName)} · Externe Übertragung ausschließlich nach Bestätigung</span></div><div class="acc-invoice-bulk-actions"><button onclick="accSelectInvoicesV1575('incomplete')">Unvollständige wählen</button><button onclick="accSelectInvoicesV1575('all')">Alle wählen</button><button onclick="accSelectInvoicesV1575('none')">Auswahl leeren</button><button class="local" onclick="accRecognizeSelectedInvoicesLocalV1576()">Ausgewählte lokal erkennen / OCR</button><button class="primary" onclick="accSendInvoicesToAIV1575('selected')">Ausgewählte an ${accEsc(providerName)}</button><button onclick="accSendInvoicesToAIV1575('all')">Alle an ${accEsc(providerName)}</button><button class="danger" onclick="accDeleteSelectedInvoicesV1576()">Ausgewählte löschen</button></div></div>
  <div class="acc-invoice-list">${a.invoices.map(inv=>`<article class="acc-invoice-card ${inv.warning?'warn':''} ${inv.status==='processing'?'processing':''}"><header><div class="acc-invoice-card-head-main"><input class="acc-invoice-select" type="checkbox" ${inv.selected?'checked':''} onchange="accToggleInvoiceSelectionV1575('${inv.id}',this.checked)" title="Für Sammelerkennung auswählen"><div><strong>${accEsc(inv.name)}</strong><small>${inv.pages||1} Seite(n) · ${accEsc(inv.method||inv.type.toUpperCase())}</small></div></div>${accStatusBadge(inv.status)}</header><div class="acc-invoice-fields"><label class="acc-form-field"><span>Belegart</span><select class="acc-invoice-type-select" onchange="accSetInvoice('${inv.id}','documentType',this.value)">${typeOptions.map(x=>`<option value="${x}" ${inv.documentType===x?'selected':''}>${x}</option>`).join('')}</select></label>${accInput('Rechnungssteller / Aussteller',inv.issuer,`accSetInvoice('${inv.id}','issuer',this.value)`)}${accInput('Rechnungsnummer / Belegnummer',inv.invoiceNumber,`accSetInvoice('${inv.id}','invoiceNumber',this.value)`)}${accInput('Rechnungsdatum',inv.invoiceDate,`accSetInvoice('${inv.id}','invoiceDate',this.value)`,'date')}${accInput('Gesamtbetrag',inv.total,`accSetInvoice('${inv.id}','total',this.value)`,'number','step="0.01"')}${accInput('IBAN',inv.iban,`accSetInvoice('${inv.id}','iban',this.value)`)}${accInput('Kunden-/Vertragsnummer',inv.customerRef,`accSetInvoice('${inv.id}','customerRef',this.value)`)}</div>${inv.ocrProgress>0&&inv.status==='processing'?`<small>${accEsc(inv.ocrStatus||'Dokument wird verarbeitet …')}</small>`:''}${inv.warning?`<div class="acc-warning">${accEsc(inv.warning)}</div>`:''}<footer><span>${inv.receiptNo?`Beleg ${accEsc(inv.receiptNo)}`:'Noch keine Belegnummer'} · ${(inv.assignments||[]).length?'zugeordnet':'nicht zugeordnet'} · ${accInvoiceFiles.has(inv.id)?'Original verfügbar':'Original erneut auswählen'}</span><div class="acc-invoice-actions"><button class="local" onclick="accRetryInvoiceLocalV1575('${inv.id}')">Lokal erkennen / OCR</button><button class="primary" onclick="accSendInvoiceToAIV1575('${inv.id}')">Mit ${accEsc(providerName)} erkennen</button><button class="danger" onclick="accRemoveInvoice('${inv.id}')">Entfernen</button></div></footer></article>`).join('')||'<div class="acc-empty">Noch keine Rechnungen oder Belege eingelesen.</div>'}</div>`;
}
function accAssignmentOptions(inv){const a=accReport(),options=['<option value="">Nicht zugeordnet</option>'],used=new Set();for(const s of inv.suggestions||[]){const hit=accFindTxn(s.transactionId);if(!hit)continue;const value=s.accountId+'|'+s.transactionId;used.add(value);options.push(`<option value="${value}">${s.score}% · ${hit.txn.bookingNo} · ${accDateDE(hit.txn.bookingDate)} · ${accEsc(hit.txn.counterparty)} · ${accMoney(hit.txn.amount)}</option>`)}for(const account of a.accounts)for(const t of account.transactions){const value=account.id+'|'+t.id;if(used.has(value)||t.amount>=0)continue;options.push(`<option value="${value}">${t.bookingNo} · ${accDateDE(t.bookingDate)} · ${accEsc(t.counterparty)} · ${accMoney(t.amount)}</option>`)}return options.join('')}
function accStep5HTML(){
  const a=accReport();a.ui.matchScope=a.ui.matchScope||'unassigned';a.ui.matchMode=a.ui.matchMode||'balanced';const selected=a.invoices.filter(x=>x.selected).length;
  const cards=a.invoices.map(inv=>{
    const current=inv.assignments?.[0]?inv.assignments[0].accountId+'|'+inv.assignments[0].transactionId:'';
    const top=inv.suggestions?.[0]||null,reasons=top?(top.reasons||[]).slice(0,4):[],scoreClass=!top?'acc-score-none':top.score>=80?'acc-score-good':top.score>=55?'acc-score-mid':'acc-score-low';
    const score=top?`<div class="acc-match-score ${scoreClass}"><strong>Top-Treffer: ${top.score} %</strong><small>${accEsc(reasons.length?reasons.join(' · '):'Nur schwache Übereinstimmung')}</small></div>`:`<div class="acc-match-score ${scoreClass}"><strong>Keine sichere Empfehlung</strong><small>Bitte die Zuordnung manuell auswählen.</small></div>`;
    const installments=(inv.assignments||[]).length>1?`<div class="acc-installments"><strong>Teil- und Ratenzuordnung</strong>${inv.assignments.map((x,i)=>{const h=accFindTxn(x.transactionId);return `<label><span>${accEsc(h?.txn?.bookingNo||'Buchung')}</span><input type="number" step="0.01" value="${accAttr(x.amount)}" onchange="accUpdateAssignmentAmount('${inv.id}',${i},this.value)"></label>`}).join('')}</div>`:'';
    return `<article class="acc-match-card ${inv.selected?'acc-match-selected':''}"><div class="acc-match-invoice"><div class="acc-match-select-head"><input type="checkbox" ${inv.selected?'checked':''} onchange="accToggleInvoiceSelectionV1575('${inv.id}',this.checked)" title="Beleg für Sammelzuordnung auswählen"><div><strong>${accEsc(inv.receiptNo||'Ohne Nr.')} · ${accEsc(inv.issuer||inv.name)}</strong><span>${accDateDE(inv.invoiceDate)} · ${accMoney(inv.total)}${inv.invoiceNumber?` · ${accEsc(inv.invoiceNumber)}`:''}</span></div></div></div><div class="acc-match-select"><label>Zuordnung<select onchange="accAssignInvoice('${inv.id}',this.value)">${accAssignmentOptions(inv).replace(`value="${current}"`,`value="${current}" selected`)}</select></label>${installments}</div>${score}</article>`;
  }).join('');
  return `<div class="acc-match-toolbar-v1578"><div class="acc-match-toolbar-main"><button class="btn" onclick="accGenerateMatches()">Zuordnungsvorschläge neu berechnen</button><button class="btn light" onclick="accRenumber();accSave();accRender()">Buchungs- und Belegnummern neu vergeben</button><button class="btn light" onclick="accSelectInvoicesV1575('all')">Alle Belege wählen</button><button class="btn light" onclick="accSelectInvoicesV1575('none')">Auswahl leeren</button><span>${selected} ausgewählt</span></div><div class="acc-match-auto-grid"><label>Umfang<select onchange="accSetMatchUiV1578('matchScope',this.value)"><option value="unassigned" ${a.ui.matchScope==='unassigned'?'selected':''}>Nur unzugeordnete Belege</option><option value="selected" ${a.ui.matchScope==='selected'?'selected':''}>Nur ausgewählte Belege</option><option value="all" ${a.ui.matchScope==='all'?'selected':''}>Alle Belege, Zuordnungen ersetzen</option></select></label><label>Zuordnungsregel<select onchange="accSetMatchUiV1578('matchMode',this.value)"><option value="safe" ${a.ui.matchMode==='safe'?'selected':''}>Sicher – nur eindeutige Treffer</option><option value="balanced" ${a.ui.matchMode==='balanced'?'selected':''}>Ausgewogen – Betrag, Datum und Beteiligter</option><option value="amountDate" ${a.ui.matchMode==='amountDate'?'selected':''}>Betrag & Datum priorisieren</option><option value="force" ${a.ui.matchMode==='force'?'selected':''}>Erzwingen – besten Treffer übernehmen</option></select></label><button class="btn" onclick="accBulkAutoAssignV1578()">Automatisch zuordnen</button><button class="btn" onclick="accAiAssignV1578()">KI-gestützt zuordnen</button></div><div class="acc-match-toolbar-note">„Betrag & Datum priorisieren“ ordnet einen exakt passenden Betrag innerhalb des üblichen Zahlungsfensters auch dann zu, wenn der Rechnungssteller durch OCR abweichend erkannt wurde. „Erzwingen“ übernimmt stets den besten vorhandenen Treffer und sollte anschließend kontrolliert werden. Die KI-Zuordnung überträgt nur Metadaten und Kandidaten, keine Originaldokumente.</div></div>${accSuggestHintV1590()}<div class="acc-match-list">${cards||'<div class="acc-empty">Noch keine Belege vorhanden.</div>'}</div>`;
}
function accStep6HTML(){const a=accReport(),issues=accRunPlausibility(false),groups=a.review.groups||[],tot=accTotals();return `<div class="acc-final-grid"><div class="acc-balance-card"><h3>Gesamtabgleich</h3><dl><dt>Anfangsbestand</dt><dd>${accMoney(tot.opening)}</dd><dt>Einnahmen</dt><dd>${accMoney(tot.income)}</dd><dt>Ausgaben</dt><dd>${accMoney(tot.expenses)}</dd><dt>Endbestand (errechnet)</dt><dd>${accMoney(tot.closing)}</dd>${tot.hasStatement?`<dt>Endbestand lt. Kontoauszug</dt><dd>${accMoney(tot.statement)}</dd><dt class="total">Abweichung</dt><dd class="total ${Math.abs(tot.difference)>.02?'bad':'ok'}">${accMoney(tot.difference)}</dd>`:`<dt class="total">Abweichung</dt><dd class="total ok" title="Kein Kontoauszug-Endsaldo hinterlegt – keine Gegenprobe möglich">–</dd>`}</dl></div><div class="acc-final-actions"><button class="btn" onclick="accOpenAIReview()">KI-Plausibilitätsprüfung starten</button><button class="btn light" onclick="accRunPlausibility()">Lokale Prüfung aktualisieren</button>${(a.review.chat||[]).length?`<button class="btn light" onclick="accClearReviewChatV1590()" title="Der gespeicherte Prüf-Chat wird vollständig mitgesichert und geht in die Größenmessung ein.">Prüf-Chat leeren (${(a.review.chat||[]).length})</button>`:''}<button class="btn" onclick="window.__openAccountingExportV15730()">Rechnungslegung ausgeben</button></div></div><h3>Gebündelte Prüfhinweise</h3><div class="acc-issue-groups">${groups.map(g=>`<details class="acc-issue-group ${g.severity}" ${g.severity==='bad'?'open':''}><summary><span>${g.issues.length}×</span><strong>${accEsc(g.title)}</strong></summary><div>${g.examples.map(x=>`<p>${accEsc(x)}</p>`).join('')}</div></details>`).join('')||'<div class="status-line ok">Keine Auffälligkeiten erkannt.</div>'}</div>${a.review.aiSummary?`<div class="acc-ai-last"><strong>Letzte KI-Prüfung</strong><p>${accEsc(a.review.aiSummary)}</p><button class="btn light" onclick="accRenderAIReview();document.getElementById('modal').classList.remove('hidden')">Ergebnis öffnen</button></div>`:''}`}
function accWorkspaceHTML(){accNormalizeAccountingDataV1575();const a=accReport();let body='';if(a.activeStep===1)body=accStep1HTML();else if(a.activeStep===2)body=accStep2HTML();else if(a.activeStep===3)body=accStep3HTML();else if(a.activeStep===4)body=accStep4HTML();else if(a.activeStep===5)body=accStep5HTML();else body=accStep6HTML();return `<div class="acc-workspace">${accStepNav()}${accSummaryBar()}<section class="acc-step-body">${body}</section><div class="acc-step-footer"><button class="btn secondary" ${a.activeStep===1?'disabled':''} onclick="accStep(${Math.max(1,a.activeStep-1)})">Zurück</button><span>Schritt ${a.activeStep} von 6</span><button class="btn" ${a.activeStep===6?'disabled':''} onclick="accStep(${Math.min(6,a.activeStep+1)})">Weiter</button></div></div>`}

async function accPdfFonts(pdf){return {reg:await pdf.embedFont(PDFLib.StandardFonts.Helvetica),bold:await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold),italic:await pdf.embedFont(PDFLib.StandardFonts.HelveticaOblique)}}
function accPdfSafe(s){
  return String(s??'')
    .replace(/[\u0000-\u001F]/g,' ')
    .replace(/[–—]/g,'-')
    .replace(/…/g,'...')
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u20AC]/g,'?');
}
function accPdfWrap(text,font,size,width){
  const raw=accPdfSafe(text).trim();if(!raw)return [''];
  const words=raw.split(/\s+/),lines=[];let line='';
  const pushLongWord=word=>{let part='';for(const ch of word){const next=part+ch;if(part&&font.widthOfTextAtSize(next,size)>width){lines.push(part);part=ch}else part=next}return part};
  for(const word of words){
    const next=line?line+' '+word:word;
    if(font.widthOfTextAtSize(next,size)<=width){line=next;continue}
    if(line){lines.push(line);line=''}
    if(font.widthOfTextAtSize(word,size)<=width)line=word;else line=pushLongWord(word)
  }
  if(line)lines.push(line);return lines.length?lines:[''];
}
/* Angleichung an den Briefkopf (Nutzerentscheidung 06.09.2026): CI-Farbe und Bueroname der
   Tabellen-PDFs kommen aus der Briefkopf-Karte. Raster, Schrift und Aufbau bleiben unberuehrt -
   die Rechnungslegung ist ein Tabellenanhang, kein Brief. Ohne gepflegte Karte liefern beide
   Helfer exakt die heutigen Werte (Blau #1f4e78 und OFFICE.name), und ohne den Kartenblock
   (abgeschnittene Auslieferung, Pruefstand) faellt alles auf die bisherigen Literale zurueck. */
function accPdfCiFarbe(){
  try{
    const k=window.__briefkopfEffektiv&&window.__briefkopfEffektiv();
    const hex=k&&(typeof window.__briefkopfFarbe==='function'?window.__briefkopfFarbe(k,'ci'):k.farbe);
    const m=/^#?([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(String(hex||'').trim());
    if(m)return PDFLib.rgb(parseInt(m[1],16)/255,parseInt(m[2],16)/255,parseInt(m[3],16)/255);
  }catch(_e){}
  return PDFLib.rgb(.12,.31,.47);
}
function accPdfBueroName(){
  try{const n=window.__briefkopfWert&&window.__briefkopfWert('BÜRO');if(n)return String(n)}catch(_e){}
  return OFFICE.name;
}
function accPdfHeader(page,fonts,title,sub,pageNo){const {width,height}=page.getSize(),blue=accPdfCiFarbe(),muted=PDFLib.rgb(.35,.41,.46);page.drawText(accPdfSafe(accPdfBueroName()),{x:38,y:height-38,size:9,font:fonts.bold,color:blue});page.drawText(accPdfSafe(title),{x:38,y:height-62,size:17,font:fonts.bold,color:blue});page.drawText(accPdfSafe(sub||''),{x:38,y:height-78,size:8.5,font:fonts.reg,color:muted});page.drawText(`Seite ${pageNo}` ,{x:width-78,y:height-38,size:8,font:fonts.reg,color:muted});page.drawLine({start:{x:38,y:height-88},end:{x:width-38,y:height-88},thickness:1,color:blue});return height-108}
function accPdfText(page,text,x,y,width,fonts,size=8.5,line=11,bold=false,color){for(const l of accPdfWrap(text,bold?fonts.bold:fonts.reg,size,width)){page.drawText(l,{x,y,size,font:bold?fonts.bold:fonts.reg,color:color||PDFLib.rgb(.12,.16,.2)});y-=line}return y}
async function accBuildSummaryPdf(){const a=accReport();/* Der Dokumentkopf ist rechtlich massgeblich. Bankabrufe duerfen ihren abweichenden
  Abrufzeitraum behalten; fuer Wohnverlauf UND PDF-Kopf wird ausschliesslich der
  vollstaendige Dokumentzeitraum verwendet. */state.reports=state.reports||{};state.reports.accounting=state.reports.accounting||{fields:{},meta:{}};state.reports.accounting.meta=state.reports.accounting.meta||{};const accountingMeta=state.reports.accounting.meta,documentFrom=accDate(accountingMeta.periodFrom),documentTo=accDate(accountingMeta.periodTo);if(!documentFrom||!documentTo)throw new Error('Bitte zuerst den vollständigen Berichtszeitraum im Dokumentkopf eintragen.');try{if(typeof seedReport==='function')seedReport('accounting');window.__housingReportSyncV259?.sync('accounting',{save:false})}catch(_e){}const pdf=await PDFLib.PDFDocument.create(),fonts=await accPdfFonts(pdf),tot=accTotals(),blue=accPdfCiFarbe(),gray=PDFLib.rgb(.92,.94,.95);let pageNo=0,page,y;const newPage=(title='Rechnungslegung über die Verwaltung des Vermögens')=>{page=pdf.addPage([595.28,841.89]);pageNo++;y=accPdfHeader(page,fonts,title,`${accFullName()} · ${accDateDE(documentFrom)} bis ${accDateDE(documentTo)} · Az. ${state?.caseData?.care?.fileNumber||'–'}`,pageNo)};newPage();
  const rows=[['Übernommener Bestand',tot.opening],['Summe der Einnahmen',tot.income],['Summe der Ausgaben',tot.expenses],['Verbleibender Bestand',tot.closing]];for(const [label,val] of rows){page.drawRectangle({x:38,y:y-4,width:519,height:24,color:gray});page.drawText(label,{x:45,y:y+4,size:10,font:fonts.bold});page.drawText(accMoney(val),{x:455,y:y+4,size:10,font:fonts.bold,color:val<0?PDFLib.rgb(.7,.1,.1):blue});y-=31}y-=10;
  page.drawText('Kontenübersicht',{x:38,y,size:12,font:fonts.bold,color:blue});y-=18;const headers=['Konto','IBAN','Beginn','Einnahmen','Ausgaben','Ende'];const widths=[110,120,70,70,70,70],xs=[38];for(let i=0;i<widths.length-1;i++)xs.push(xs[i]+widths[i]);page.drawRectangle({x:38,y:y-4,width:510,height:18,color:blue});headers.forEach((h,i)=>page.drawText(h,{x:xs[i]+3,y:y+1,size:7.5,font:fonts.bold,color:PDFLib.rgb(1,1,1)}));y-=20;for(const account of a.accounts){if(y<100){newPage('Kontenübersicht')}const vals=[account.name,account.iban,accMoney(account.openingBalance),accMoney(account.income),accMoney(account.expenses),accMoney(account.closingBalance)];vals.forEach((v,i)=>page.drawText(accPdfSafe(String(v)).slice(0,23),{x:xs[i]+3,y,size:7.3,font:fonts.reg}));page.drawLine({start:{x:38,y:y-3},end:{x:548,y:y-3},thickness:.4,color:PDFLib.rgb(.75,.78,.8)});y-=17}y-=12;
  const assetStart=a.assets.reduce((s,x)=>s+(Number(x.start)||0),0),assetEnd=a.assets.reduce((s,x)=>s+(Number(x.end)||0),0),liabStart=a.liabilities.reduce((s,x)=>s+(Number(x.start)||0),0),liabEnd=a.liabilities.reduce((s,x)=>s+(Number(x.end)||0),0);page.drawText('Vermögensübersicht',{x:38,y,size:12,font:fonts.bold,color:blue});y-=18;for(const r of a.assets){if(!r.description&&!Number(r.start)&&!Number(r.end)&&!['Bargeld und Bankguthaben'].includes(r.category))continue;if(y<90)newPage('Vermögensübersicht');page.drawText(accPdfSafe(r.category),{x:42,y,size:8,font:fonts.bold});page.drawText(accPdfSafe(r.description||'entfällt').slice(0,45),{x:180,y,size:8,font:fonts.reg});page.drawText(accMoney(r.start),{x:410,y,size:8,font:fonts.reg});page.drawText(accMoney(r.end),{x:485,y,size:8,font:fonts.reg});y-=15}y-=4;page.drawText(`Summe Vermögen: ${accMoney(assetStart)} / ${accMoney(assetEnd)}`,{x:300,y,size:9,font:fonts.bold});y-=16;page.drawText(`Verbindlichkeiten: ${accMoney(liabStart)} / ${accMoney(liabEnd)}`,{x:300,y,size:9,font:fonts.bold});y-=30;
  const personal=String(reportFieldValue('accounting','personal_circumstances')||'').trim();if(personal){if(y<145)newPage('Persönliche Verhältnisse und Wohnsituation');page.drawText('Persönliche Verhältnisse und Wohnsituation',{x:38,y,size:12,font:fonts.bold,color:blue});y-=19;for(const line of accPdfWrap(personal,fonts.reg,8.7,510)){if(y<70)newPage('Persönliche Verhältnisse und Wohnsituation');page.drawText(line,{x:38,y,size:8.7,font:fonts.reg,color:PDFLib.rgb(.12,.16,.2)});y-=11.5}y-=22}
  if(y<150)newPage();y=accPdfText(page,'Beiliegende Einzelaufstellungen enthalten die im Abrechnungszeitraum getätigten Einnahmen und Ausgaben je Konto sowie das Belegverzeichnis.',38,y,510,fonts,9,13);y-=26;y=accPdfText(page,'Ich versichere die Richtigkeit und Vollständigkeit der vorstehenden Angaben und der beigefügten Aufstellungen über die Einnahmen und Ausgaben.',38,y,510,fonts,9,13);y-=55;page.drawLine({start:{x:38,y},end:{x:255,y},thickness:.8});page.drawLine({start:{x:330,y},end:{x:548,y},thickness:.8});page.drawText('Ort, Datum',{x:38,y:y-12,size:8,font:fonts.reg});page.drawText('Unterschrift des Betreuers',{x:330,y:y-12,size:8,font:fonts.reg});return await pdf.save()}
async function accBuildAccountPdf(account){
  const a=accReport(),accountingMeta=state?.reports?.accounting?.meta||{},documentFrom=accDate(accountingMeta.periodFrom),documentTo=accDate(accountingMeta.periodTo);
  if(!documentFrom||!documentTo)throw new Error('Bitte zuerst den vollständigen Berichtszeitraum im Dokumentkopf eintragen.');
  const pdf=await PDFLib.PDFDocument.create(),fonts=await accPdfFonts(pdf);
  const blue=accPdfCiFarbe(),blueSoft=PDFLib.rgb(.92,.95,.97),lineColor=PDFLib.rgb(.72,.78,.82),muted=PDFLib.rgb(.35,.42,.47),white=PDFLib.rgb(1,1,1),warnBg=PDFLib.rgb(1,.96,.95);
  const pageWidth=595.28,pageHeight=841.89,margin=38,right=pageWidth-margin,tableWidth=right-margin;
  const cols={date:{x:margin,w:60},ref:{x:margin+60,w:76},desc:{x:margin+136,w:256},amount:{x:margin+392,w:63},balance:{x:margin+455,w:64}};
  const txs=Array.isArray(account.transactions)?account.transactions:[];
  const openingNumber=Number(account.openingBalance),hasOpening=String(account.openingBalance??'').trim()!==''&&Number.isFinite(openingNumber);
  const closingNumber=Number(account.closingBalance),hasClosing=String(account.closingBalance??'').trim()!==''&&Number.isFinite(closingNumber);
  const income=txs.reduce((sum,t)=>sum+(Number(t.amount)>0?Number(t.amount):0),0),expenses=txs.reduce((sum,t)=>sum+(Number(t.amount)<0?Number(t.amount):0),0);
  let running=hasOpening?openingNumber:0,pageNo=0,page,y,rowIndex=0;
  const rightText=(text,xRight,yPos,size,font,color=PDFLib.rgb(.1,.15,.18))=>{text=accPdfSafe(text);page.drawText(text,{x:xRight-font.widthOfTextAtSize(text,size),y:yPos,size,font,color})};
  const drawTableHeader=()=>{
    const h=21;
    page.drawRectangle({x:margin,y:y-h+4,width:tableWidth,height:h,color:blue});
    const labels=[['Datum',cols.date],['Buchung / Beleg',cols.ref],['Bezeichnung',cols.desc],['Betrag',cols.amount],['Kontostand',cols.balance]];
    labels.forEach(([label,c],idx)=>{const size=idx===1?6.9:7.3;page.drawText(label,{x:c.x+3,y:y-9,size,font:fonts.bold,color:white})});
    y-=h;
  };
  const drawSummary=()=>{
    const startLabel=`Anfangsbestand am ${accDateDE(documentFrom)}`;
    const endLabel=`Endbestand am ${accDateDE(documentTo)}`;
    const items=[[startLabel,hasOpening?accMoney(openingNumber):'nicht angegeben'],['Einnahmen',accMoney(income)],['Ausgaben',accMoney(expenses)],[endLabel,hasClosing?accMoney(closingNumber):'nicht angegeben']];
    const boxH=42,boxW=tableWidth/4;
    page.drawRectangle({x:margin,y:y-boxH+5,width:tableWidth,height:boxH,color:blueSoft,borderColor:lineColor,borderWidth:.7});
    items.forEach(([label,value],i)=>{const x=margin+i*boxW;if(i)page.drawLine({start:{x,y:y-boxH+5},end:{x,y:y+5},thickness:.5,color:lineColor});const labelLines=accPdfWrap(label,fonts.reg,6.8,boxW-12).slice(0,2);labelLines.forEach((l,j)=>page.drawText(l,{x:x+6,y:y-8-j*8,size:6.8,font:fonts.reg,color:muted}));page.drawText(accPdfSafe(value),{x:x+6,y:y-28,size:8.8,font:fonts.bold,color:blue})});
    y-=boxH+10;
  };
  const newPage=(mode='transactions')=>{
    page=pdf.addPage([pageWidth,pageHeight]);pageNo++;
    const title=`Buchungsliste Konto ${account.name||account.type||''}`.trim();
    const sub=[account.bank,account.iban,account.holder||accFullName()].filter(Boolean).join(' · ');
    y=accPdfHeader(page,fonts,title,sub,pageNo);
    if(pageNo===1&&mode==='transactions')drawSummary();
    else if(mode==='transactions')page.drawText('Fortsetzung der Buchungsliste',{x:margin,y:y,size:8,font:fonts.italic,color:muted}),y-=17;
    if(mode==='transactions')drawTableHeader();
  };
  const drawCellBorders=(top,bottom,fill)=>{
    if(fill)page.drawRectangle({x:margin,y:bottom,width:tableWidth,height:top-bottom,color:fill});
    [margin,cols.ref.x,cols.desc.x,cols.amount.x,cols.balance.x,right].forEach(x=>page.drawLine({start:{x,y:bottom},end:{x,y:top},thickness:.35,color:lineColor}));
    page.drawLine({start:{x:margin,y:bottom},end:{x:right,y:bottom},thickness:.45,color:lineColor});
  };
  newPage('transactions');
  for(const t of txs){
    const invs=a.invoices.filter(inv=>(inv.assignments||[]).some(x=>x.transactionId===t.id)),receipt=invs.map(x=>accReceiptNo(x,account.id)).filter(Boolean).join(', ');
    const bookingRef=[t.bookingNo,receipt?`(${receipt})`:null].filter(Boolean).join(' ');
    const counterparty=String(t.counterparty||'').trim()||'Beteiligter nicht erkannt';
    const detail=[t.type,t.purpose].filter(x=>String(x||'').trim()).join(' · ');
    const counterLines=accPdfWrap(counterparty,fonts.bold,8.1,cols.desc.w-8);
    const detailLines=detail?accPdfWrap(detail,fonts.reg,7.2,cols.desc.w-8):[];
    const refLines=accPdfWrap(bookingRef,fonts.reg,7.3,cols.ref.w-7);
    const textLines=Math.max(counterLines.length+detailLines.length,refLines.length,1);
    const rowHeight=Math.max(25,textLines*9.1+8);
    if(y-rowHeight<54)newPage('transactions');
    const top=y,bottom=y-rowHeight,fill=t.needsReview||!String(t.counterparty||'').trim()?warnBg:(rowIndex%2?PDFLib.rgb(.975,.982,.987):white);
    drawCellBorders(top,bottom,fill);
    page.drawText(accDateDE(t.bookingDate),{x:cols.date.x+3,y:top-14,size:7.7,font:fonts.reg,color:PDFLib.rgb(.12,.17,.2)});
    refLines.forEach((l,i)=>page.drawText(l,{x:cols.ref.x+3,y:top-14-i*9,size:7.3,font:fonts.reg,color:PDFLib.rgb(.12,.17,.2)}));
    let yy=top-13;counterLines.forEach(l=>{page.drawText(l,{x:cols.desc.x+4,y:yy,size:8.1,font:fonts.bold,color:blue});yy-=9.4});detailLines.forEach(l=>{page.drawText(l,{x:cols.desc.x+4,y:yy,size:7.2,font:fonts.reg,color:PDFLib.rgb(.18,.23,.26)});yy-=8.7});
    const amount=Number(t.amount);const amountText=Number.isFinite(amount)?accMoney(amount):'–';
    rightText(amountText,cols.amount.x+cols.amount.w-4,top-14,7.8,fonts.bold,amount<0?PDFLib.rgb(.7,.08,.08):PDFLib.rgb(.08,.38,.18));
    const explicitBalance=String(t.balance??'').trim()!==''&&Number.isFinite(Number(t.balance));
    if(explicitBalance)running=Number(t.balance);else if(Number.isFinite(amount))running+=amount;
    rightText(Number.isFinite(running)?accMoney(running):'–',cols.balance.x+cols.balance.w-4,top-14,7.5,fonts.reg,PDFLib.rgb(.12,.17,.2));
    y=bottom;rowIndex++;
  }
  if(!txs.length){page.drawText('Für dieses Konto wurden noch keine Buchungen erfasst.',{x:margin+8,y:y-22,size:9,font:fonts.italic,color:muted});y-=42}
  const accountInvoices=a.invoices.filter(inv=>(inv.assignments||[]).some(x=>x.accountId===account.id));
  if(accountInvoices.length){
    if(y<205)newPage('receipts');else y-=18;
    page.drawText('Belegverzeichnis',{x:margin,y,size:12,font:fonts.bold,color:blue});y-=17;
    const receiptCols={receipt:{x:margin,w:55},booking:{x:margin+55,w:82},detail:{x:margin+137,w:300},total:{x:margin+437,w:82}};
    page.drawRectangle({x:margin,y:y-17,width:tableWidth,height:20,color:blue});
    [['Beleg',receiptCols.receipt],['Buchung',receiptCols.booking],['Rechnungssteller / Rechnung',receiptCols.detail],['Betrag',receiptCols.total]].forEach(([label,c])=>page.drawText(label,{x:c.x+3,y:y-9,size:7.2,font:fonts.bold,color:white}));y-=20;
    for(const inv of accountInvoices){
      const nos=(inv.assignments||[]).filter(x=>x.accountId===account.id).map(x=>account.transactions.find(t=>t.id===x.transactionId)?.bookingNo).filter(Boolean).join(', ');
      const detail=accPdfSafe(`${inv.issuer||inv.name||'Unbekannter Rechnungssteller'} · ${inv.invoiceNumber||'ohne Rechnungsnummer'}`);
      const detailLines=accPdfWrap(detail,fonts.reg,7.6,receiptCols.detail.w-8),bookingLines=accPdfWrap(nos||'–',fonts.reg,7.3,receiptCols.booking.w-7),rh=Math.max(23,Math.max(detailLines.length,bookingLines.length)*9+7);
      if(y-rh<54){newPage('receipts');page.drawText('Belegverzeichnis – Fortsetzung',{x:margin,y,size:11,font:fonts.bold,color:blue});y-=17;page.drawRectangle({x:margin,y:y-17,width:tableWidth,height:20,color:blue});[['Beleg',receiptCols.receipt],['Buchung',receiptCols.booking],['Rechnungssteller / Rechnung',receiptCols.detail],['Betrag',receiptCols.total]].forEach(([label,c])=>page.drawText(label,{x:c.x+3,y:y-9,size:7.2,font:fonts.bold,color:white}));y-=20}
      const top=y,bottom=y-rh;page.drawRectangle({x:margin,y:bottom,width:tableWidth,height:rh,color:rowIndex%2?PDFLib.rgb(.975,.982,.987):white});
      [margin,receiptCols.booking.x,receiptCols.detail.x,receiptCols.total.x,right].forEach(x=>page.drawLine({start:{x,y:bottom},end:{x,y:top},thickness:.35,color:lineColor}));page.drawLine({start:{x:margin,y:bottom},end:{x:right,y:bottom},thickness:.45,color:lineColor});
      page.drawText(accReceiptNo(inv,account.id)||'–',{x:receiptCols.receipt.x+3,y:top-14,size:7.7,font:fonts.bold,color:blue});bookingLines.forEach((l,i)=>page.drawText(l,{x:receiptCols.booking.x+3,y:top-14-i*9,size:7.3,font:fonts.reg}));detailLines.forEach((l,i)=>page.drawText(l,{x:receiptCols.detail.x+4,y:top-14-i*9,size:7.6,font:fonts.reg}));rightText(accMoney(inv.total),right-4,top-14,7.6,fonts.reg);y=bottom;rowIndex++;
    }
  }
  return await pdf.save();
}
async function accStampInvoicePdf(inv,account){const file=accInvoiceFiles.get(inv.id);if(!file)return null;let pdf;if(inv.type==='pdf'){pdf=await PDFLib.PDFDocument.load(await file.arrayBuffer(),{ignoreEncryption:true})}else{pdf=await PDFLib.PDFDocument.create();const bytes=new Uint8Array(await file.arrayBuffer()),img=/png/i.test(file.type||file.name)?await pdf.embedPng(bytes):await pdf.embedJpg(bytes),page=pdf.addPage([595.28,841.89]),scale=Math.min(520/img.width,760/img.height);page.drawImage(img,{x:38,y:40,width:img.width*scale,height:img.height*scale})}const fonts=await accPdfFonts(pdf),page=pdf.getPages()[0],{width,height}=page.getSize(),ass=(inv.assignments||[]).filter(x=>x.accountId===account.id),nos=ass.map(x=>account.transactions.find(t=>t.id===x.transactionId)?.bookingNo).filter(Boolean).join(', '),text=`Beleg ${accReceiptNo(inv,account.id)||'–'} · Buchung ${nos||'–'} · Konto ${accLast4(account.iban)}`;page.drawRectangle({x:width-255,y:height-48,width:220,height:27,color:PDFLib.rgb(.96,.98,1),borderColor:PDFLib.rgb(.12,.31,.47),borderWidth:1,opacity:.95});page.drawText(accPdfSafe(text).slice(0,70),{x:width-248,y:height-38,size:8,font:fonts.bold,color:PDFLib.rgb(.12,.31,.47)});return await pdf.save()}
async function accBuildReceiptsPdf(account){const a=accReport(),items=a.invoices.filter(inv=>(inv.assignments||[]).some(x=>x.accountId===account.id)).sort((x,y)=>accReceiptNo(x,account.id).localeCompare(accReceiptNo(y,account.id)));if(!items.length)return null;const out=await PDFLib.PDFDocument.create();for(const inv of items){const bytes=await accStampInvoicePdf(inv,account);if(!bytes)continue;const src=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true}),pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p))}return out.getPageCount()?await out.save():null}
async function accMergePdfs(bytesList){const out=await PDFLib.PDFDocument.create();for(const bytes of bytesList){const src=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true}),pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p))}return await out.save()}
function accDownload(bytes,name){if(typeof downloadPdfBytes==='function')return downloadPdfBytes(bytes,name);const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
async function accExportSummary(){try{accRunPlausibility(false);const bytes=await accBuildSummaryPdf();accDownload(bytes,`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegung.pdf`);closeModal();accToast('Gesamtübersicht erstellt.')}catch(e){console.error(e);accToast('PDF konnte nicht erstellt werden: '+e.message)}}
async function accExportAccount(accountId){try{const a=accFindAccount(accountId);if(!a)return;const bytes=await accBuildAccountPdf(a);accDownload(bytes,`${yymmdd()} ${accSafeName(accFullName())} Buchungsliste Konto ${accLast4(a.iban)}.pdf`);accToast('Buchungsliste erstellt.')}catch(e){accToast(e.message)}}
async function accExportReceipts(accountId){try{const a=accFindAccount(accountId);if(!a)return;const bytes=await accBuildReceiptsPdf(a);if(!bytes){accToast('Keine verfügbaren Originalbelege für dieses Konto.');return}accDownload(bytes,`${yymmdd()} ${accSafeName(accFullName())} Belege Konto ${accLast4(a.iban)}.pdf`);accToast('Gestempelte Beleg-PDF erstellt.')}catch(e){console.error(e);accToast('Beleg-PDF konnte nicht erstellt werden: '+e.message)}}
async function accExportPackage(){try{accRunPlausibility(false);try{window.__workToast&&window.__workToast.start('acc-export',{title:'Export: Rechnungslegung',message:'Rechnungslegungspaket wird erstellt …',progress:.12});}catch(_e){}const files=[],summary=await accBuildSummaryPdf(),accountPdfs=[];files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegung Übersicht.pdf`,bytes:summary});for(const account of accReport().accounts){try{window.__workToast&&window.__workToast.update('acc-export',{title:'Export: Rechnungslegung',message:`Konto ${accLast4(account.iban)} wird verarbeitet …`,progress:.35});}catch(_e){}const b=await accBuildAccountPdf(account);accountPdfs.push(b);files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Buchungsliste Konto ${accLast4(account.iban)}.pdf`,bytes:b});const receipts=await accBuildReceiptsPdf(account);if(receipts)files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Belege Konto ${accLast4(account.iban)}.pdf`,bytes:receipts})}try{window.__workToast&&window.__workToast.update('acc-export',{title:'Export: Rechnungslegung',message:'Gesamt-PDF und ZIP werden zusammengesetzt …',progress:.82});}catch(_e){}const total=await accMergePdfs([summary,...accountPdfs]);files.unshift({name:`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegung Gesamt.pdf`,bytes:total});if(typeof downloadZip==='function')downloadZip(files,`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegungspaket.zip`);else files.forEach(f=>accDownload(f.bytes,f.name));closeModal();try{window.__workToast&&window.__workToast.success('acc-export',`${files.length} Ausgabedateien erstellt.`,{title:'Export: Rechnungslegung'});}catch(_e){}accToast(`${files.length} Ausgabedateien erstellt.`)}catch(e){console.error(e);try{window.__workToast&&window.__workToast.error('acc-export','Paket konnte nicht erstellt werden: '+e.message,{title:'Export: Rechnungslegung'});}catch(_e){}accToast('Paket konnte nicht erstellt werden: '+e.message);accOpenExportDialog()}}
function accOpenExportDialog(){if(typeof window.__openAccountingExportV15730==='function')return window.__openAccountingExportV15730();const a=accReport();document.getElementById('modalTitle').textContent='Rechnungslegung ausgeben';document.getElementById('modalBody').innerHTML=`<p>Die Ausgabe wird aus den geprüften Konten, Buchungen und Belegzuordnungen erzeugt. Jede Buchungsliste wird je Konto getrennt erstellt.</p><div class="acc-export-grid"><button onclick="accExportSummary()"><strong>Gesamtübersicht</strong><small>Vermögensübersicht und Kontensummen als PDF</small></button><button onclick="accExportPackage()"><strong>Vollständiges Rechnungslegungspaket</strong><small>Gesamt-PDF, einzelne Kontenlisten und gestempelte Belege als ZIP</small></button>${a.accounts.map(x=>`<button onclick="accExportAccount('${x.id}')"><strong>Buchungsliste ${accEsc(x.name)}</strong><small>Konto ${accLast4(x.iban)} als eigene PDF</small></button><button onclick="accExportReceipts('${x.id}')"><strong>Belege ${accEsc(x.name)}</strong><small>Gestempelte Originalbelege als Sammel-PDF</small></button>`).join('')}</div><div class="acc-export-note">Originalbelege werden aus Datenschutzgründen nicht in der Fall-JSON gespeichert. Nach einem Neustart müssen sie für das Stempeln erneut ausgewählt werden. Bereits erfasste Metadaten und Zuordnungen bleiben erhalten.</div><div class="button-row"><button class="btn secondary" onclick="closeModal()">Schließen</button></div>`;document.getElementById('modal').classList.remove('hidden')}

/* ===== V1.59.0: Arbeitsstand der Rechnungslegung ueberlebt Reload und Fallwechsel =====
   BEFUND: state.accounting wurde ONLINE nirgends persistiert. stateForBrowserStorage() gibt im
   Online-Modus nur ui.aiDirect/ui.exportGlobal in den localStorage, flushStammdatenSync() patcht
   ausschliesslich state.caseData (+exportHistory/archives), und applyServerCaseToState() baut den
   state per newState() komplett neu auf. Jedes Oeffnen eines Falls warf Konten, eingelesene
   Buchungen, Belegzuordnungen und Pruefhinweise weg.
   LOESUNG: 'accounting' reist als vierter virtueller Top-Level-Schluessel im Server-Blob
   stammdaten_json mit (wie exportHistory/archives), aber ueber einen EIGENEN, traegen Sendeweg
   (siehe online-realtime-sync-script-v1). Gespeichert wird nur, was NICHT aus dem Bestand neu
   berechenbar ist; alles Abgeleitete entsteht beim Auspacken durch die vorhandene Kette
   accEnsure -> accNormalizeAccountingDataV1575 -> accRenumber -> accRunPlausibility neu.
   NICHT gespeichert werden die Originaldateien (accBankFiles/accInvoiceFiles/accTextCache) - das
   sind bewusst fluechtige Maps mit PDF-/Bild-Bytes; die daraus ERKANNTEN Daten bleiben erhalten. */
const ACC_PACK_VERSION_V1590=1;
/* Weggelassen, weil vollstaendig neu berechenbar:
   normalizedType -> accNormalizeType(type,purpose) in accNormalizeAccountingDataV1575
   sourceName     -> Nachschlag ueber sourceId in a.sources (beim Auspacken)
   importOrder    -> Array-Index beim Auspacken (der WERT Date.now()+Math.random() ist nicht
                     reproduzierbar, die REIHENFOLGE schon: es wird in bereits sortierter
                     Reihenfolge eingepackt, danach ist accSortNumberAccount idempotent)
   bookingNo      -> accSortNumberAccount (U<konto>/<lfd>)
   ABWEICHUNG vom Bauplan: 'type' wird NICHT weggelassen. Der Plan wollte es aus originalType neu
   ableiten; accUpdateTransaction(...,'type',...) schreibt aber NUR t.type und laesst t.originalType
   stehen - eine von Hand korrigierte Buchungsart waere nach jedem Neuladen still wieder weg.
   Genau der Datenverlust, der hier behoben werden soll. 'type' bleibt deshalb im Paket. */
const ACC_TXN_DROP_V1590=['normalizedType','sourceName','importOrder','bookingNo'];
const ACC_INV_DROP_V1590=['suggestions','receiptNo','receiptNos'];
const ACC_REVIEW_DROP_V1590=['issues','groups'];
function accPackTxnV1590(t){
  const out={};
  for(const k of Object.keys(t)){
    if(ACC_TXN_DROP_V1590.indexOf(k)>=0)continue;
    /* leere Zuordnungsliste stellt accEnsure() zuverlaessig wieder her (t.assignments=[]) -
       bei mehreren tausend Buchungen sind das sonst hunderte Kilobyte reines "[]" */
    if(k==='assignments'&&!(Array.isArray(t.assignments)&&t.assignments.length))continue;
    out[k]=t[k];
  }
  return out;
}
function accPackForServerV1590(){
  try{
    /* V1.59.1 (Pruefbefund F5): beim blossen Messen/Packen NICHTS anlegen. accEnsure() erzeugte
       state.accounting, wenn es fehlte - entgegen dem Kommentar direkt darunter. Folge: der
       Waechter "if(accPacked)" in migrateCurrentStateAsServerCase/frWithCase war tote Logik und
       jeder migrierte Fall bekam einen leeren Arbeitsbereich in den Blob geschrieben. */
    if(!(typeof state!=='undefined'&&state&&state.accounting&&typeof state.accounting==='object'&&!Array.isArray(state.accounting)))return null;
    const a=accEnsure();
    /* GENAU der Vergleicher aus accSortNumberAccount - ohne den state zu veraendern (die
       Sendefunktion darf beim blossen Messen/Packen nichts umsortieren). */
    const cmp=(x,y)=>(x.bookingDate||'').localeCompare(y.bookingDate||'')||(x.valueDate||'').localeCompare(y.valueDate||'')||(x.importOrder||0)-(y.importOrder||0);
    const out={
      v:ACC_PACK_VERSION_V1590,
      version:a.version,periodFrom:a.periodFrom,periodTo:a.periodTo,activeStep:a.activeStep,
      sources:a.sources,liabilities:a.liabilities,gifts:a.gifts,settings:a.settings,ui:a.ui,
      /* assets bleibt VOLLSTAENDIG im Paket (11 Zeilen, ~1 KB). Der Bauplan wollte die Zeile
         "Bargeld und Bankguthaben" weglassen; sie wird von accSyncBankAsset ohnehin beim
         Auspacken ueberschrieben, das Herausloesen einer einzelnen Array-Zeile waere nur ein
         Strukturrisiko ohne messbaren Gewinn. */
      assets:a.assets,
      accounts:(a.accounts||[]).map(function(acc){
        const o={};
        /* Kontokopf-Skalare bleiben VOLLSTAENDIG erhalten (wenige Konten, <200 Byte je Konto).
           ABWEICHUNG vom Bauplan: closingBalance/statementClosing sind NICHT bedingungslos neu
           berechenbar - accRecomputeBalances laesst closingBalance bei closingManual unangetastet
           und setzt statementClosing nur, wenn ueberhaupt eine Saldo-Spalte importiert wurde.
           income/expenses werden beim Auspacken ohnehin neu gerechnet, driften also nicht. */
        for(const k of Object.keys(acc))if(k!=='transactions')o[k]=acc[k];
        o.transactions=(Array.isArray(acc.transactions)?acc.transactions.slice():[]).sort(cmp).map(accPackTxnV1590);
        return o;
      }),
      invoices:(a.invoices||[]).map(function(inv){
        const o={};for(const k of Object.keys(inv))if(ACC_INV_DROP_V1590.indexOf(k)<0)o[k]=inv[k];return o;
      }),
      review:(function(){const r=a.review||{},o={};for(const k of Object.keys(r))if(ACC_REVIEW_DROP_V1590.indexOf(k)<0)o[k]=r[k];return o})()
    };
    return JSON.parse(JSON.stringify(out));
  }catch(e){console.error('accPackForServerV1590',e);return null}
}
/* raw==null/undefined LOESCHT den Arbeitsbereich, bevor accEnsure() einen frischen anlegt - das ist
   der Fallwechsel-Schutz (sonst zeigte Fall B die Rechnungslegung von Fall A). */
function accUnpackFromServerV1590(raw){
  const prevSuspend=window.__accSyncSuspended;
  window.__accSyncSuspended=true;
  try{
    if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
      let src=null;try{src=JSON.parse(JSON.stringify(raw))}catch(_e){src=null}
      if(src){
        delete src.v;
        state.accounting=src;
        const a=state.accounting;
        const names=new Map();
        for(const s of (Array.isArray(a.sources)?a.sources:[]))if(s&&s.id)names.set(s.id,s.name||'');
        for(const acc of (Array.isArray(a.accounts)?a.accounts:[])){
          const list=Array.isArray(acc&&acc.transactions)?acc.transactions:[];
          list.forEach(function(t,i){
            if(!t||typeof t!=='object')return;
            t.importOrder=i;                                   /* Reihenfolge = Array-Index */
            if(!t.sourceName)t.sourceName=names.get(t.sourceId)||'';
          });
        }
      }
    }else{
      try{delete state.accounting}catch(_e){state.accounting=undefined}
    }
    /* Genau die Kette, die accInstall() ohnehin faehrt, plus die lokale Pruefung: damit stehen
       Buchungs-/Belegnummern, Salden, die Vermoegenszeile "Bargeld und Bankguthaben" und die
       Pruefhinweise sofort wieder da. accGenerateMatches() laeuft hier bewusst NICHT: es dauert
       bei 2 Jahren ueber 10 Sekunden UND legt fuer Belege ohne Zuordnung selbst welche an - eine
       bewusst entfernte Zuordnung kaeme nach jedem Neuladen zurueck. Stattdessen der sichtbare
       Hinweis in Schritt 5 (accSuggestHintV1590). */
    accEnsure();
    accNormalizeAccountingDataV1575();
    accRenumber();
    accRunPlausibility(false);
  }catch(e){console.error('accUnpackFromServerV1590',e)}
  finally{window.__accSyncSuspended=prevSuspend}
  /* Sende-Baseline stempeln: der Wiederaufbau oben veraendert gepackte Felder (Salden,
     Vermoegenszeile). Ohne diesen Stempel schickte das erste saveState() nach dem Laden den
     kompletten Datensatz unnoetig erneut zum Server. */
  try{window.__accBaselineJson=JSON.stringify(accPackForServerV1590())}catch(_e){window.__accBaselineJson=null}
  return state.accounting;
}
/* Sichtbarkeit (Bauplan Schritt 9): nach einem Neuladen fehlen die Zuordnungsvorschlaege bewusst. */
function accSuggestHintV1590(){
  const a=accReport();
  const n=(a.invoices||[]).filter(x=>x&&x.status==='ready'&&!((x.suggestions||[]).length)).length;
  if(!n)return '';
  return `<div class="acc-match-toolbar-note" style="border-left:3px solid #b8860b;background:#fff8e6">Für ${n} Beleg${n===1?'':'e'} liegen derzeit keine Zuordnungsvorschläge vor. Nach dem Neuladen eines Falls werden Vorschläge aus Laufzeitgründen <strong>nicht</strong> automatisch neu berechnet – bereits getroffene Zuordnungen bleiben davon unberührt und sind vollständig gespeichert. Mit „Zuordnungsvorschläge neu berechnen“ oben lassen sie sich jederzeit erzeugen.</div>`;
}
/* review.chat waechst unbegrenzt und geht in die Groessenmessung des Sendewegs ein. Automatisches
   Kappen waere eine stille Kuerzung - deshalb ein sichtbarer Knopf statt einer Automatik. */
function accClearReviewChatV1590(){
  const a=accReport(),n=(a.review.chat||[]).length;
  if(!n){accToast('Der Prüf-Chat ist bereits leer.');return}
  if(!confirm(`Den gespeicherten Prüf-Chat mit ${n} Beiträgen löschen?\n\nKonten, Buchungen, Belege und Zuordnungen bleiben unverändert erhalten.`))return;
  a.review.chat=[];accSave();accRender();accToast('Prüf-Chat geleert.');
}

function accInstall(){
  const report=REPORTS.find(x=>x.id===ACC_ID);if(report){report.title='Rechnungslegung';report.pages='dynamisch je Konto'}
  SCHEMAS[ACC_ID]={sections:[{title:'Automatisierte Rechnungslegung',fields:[{id:'accounting_workspace',label:'Rechnungslegungs-Arbeitsbereich',type:'accountingWorkspace',full:true}]}]};
  accEnsure();accNormalizeAccountingDataV1575();accRenumber();accSave();
  const prevRenderField=window.renderField||renderField;window.renderField=function(f){if(f?.type==='accountingWorkspace')return `<div class="field full acc-field" data-wrap="${f.id}">${accWorkspaceHTML()}</div>`;return prevRenderField(f)};try{renderField=window.renderField}catch(_){ }
  const prevOpenExport=window.openExportDialog||openExportDialog;window.openExportDialog=function(){if(currentReport===ACC_ID)return accOpenExportDialog();return prevOpenExport.apply(this,arguments)};try{openExportDialog=window.openExportDialog}catch(_){ }
  const prevTotals=window.updateAccountingTotals||updateAccountingTotals;window.updateAccountingTotals=function(){if(currentReport===ACC_ID){accRenumber();return}return prevTotals.apply(this,arguments)};try{updateAccountingTotals=window.updateAccountingTotals}catch(_){ }
  const prevSignature=window.renderSignature||renderSignature;window.renderSignature=function(){if(currentReport===ACC_ID)return '';return prevSignature.apply(this,arguments)};try{renderSignature=window.renderSignature}catch(_){ }
  const prevCompletion=window.reportCompletion||reportCompletion;window.reportCompletion=function(id){if(id===ACC_ID)return accProgress();return prevCompletion.apply(this,arguments)};try{reportCompletion=window.reportCompletion}catch(_){ }
  if(typeof directPrompt==='function'){const prevPrompt=directPrompt;window.directPrompt=function(){let p=prevPrompt.apply(this,arguments);if(currentReport===ACC_ID)p+='\n\nFür die Rechnungslegung: Führe zusätzlich eine Plausibilitätsprüfung durch. Gruppiere ähnliche oder wiederkehrende Buchungsposten und stelle nur gebündelte Rückfragen, damit nicht jeder Posten einzeln abgefragt wird. Markiere falsche oder nicht sicher erkannte Einträge und gehe sie gruppenweise mit dem Nutzer durch.';return p};try{directPrompt=window.directPrompt}catch(_){}}
  document.title=document.title.replace(/v1\.(?:56|57)(?:\.\d+)?\b/,'v1.57.12');
  try{updateNavStatus()}catch(_){ }
  if(currentReport===ACC_ID){try{renderReport()}catch(e){console.error('Rechnungslegung konnte nicht neu gerendert werden',e)}}
  console.info('Version 1.57.9: Hybrid-OCR, stärkere Betrags-/Datumszuordnung sowie erzwungene und KI-gestützte Sammelzuordnung aktiviert.');
}

Object.assign(window,{ACC_ID,accBankFiles,accInvoiceFiles,accTextCache,accNorm,accCompact,accNum,accDate,accDateDE,accDays,accHash,accMoney,accSmartEntityV1575,accLooksGarbledV1575,accTextQualityV1575,accFilenameIssuerV1575,accDocumentTypeV1575,accApplyInvoiceDataV1575,accAiDocumentSchemaV1575,accAiPromptV1575,accBuildSummaryPdf,accBuildAccountPdf,accBuildReceiptsPdf,accMergePdfs,accDownload,accToast,accFindAccount,accReport,accFullName,accSafeName,accLast4,accRunPlausibility,accSave,accStep,accImportBankFiles,accRetrySourceLocal,accRetrySourceAI,accDeleteSource,accAddAccountsFromMaster,accAddAssetsFromMaster,accAddAccount,accSetAccount,accRemoveAccount,accSetPeriod,accAddAccountsFromBanking,accApplyAccountsFromBanking,accImportFromBanking,accBankFetchPreview,accApplyBankingTxns,accBkDubToggle,accSetAsset,accAddAsset,accRemoveAsset,accAddLiability,accSetLiability,accRemoveLiability,accAddGift,accSetGift,accRemoveGift,accSetUi,accUpdateTransaction,accDeleteTransaction,accAddTransaction,accAddInvoices,accRetryInvoiceAI,accRetryInvoiceLocalV1575,accSendInvoiceToAIV1575,accSendInvoicesToAIV1575,accToggleInvoiceSelectionV1575,accSelectInvoicesV1575,accRecognizeSelectedInvoicesLocalV1576,accDeleteSelectedInvoicesV1576,accSetInvoice,accRemoveInvoice,accGenerateMatches,accMatchScore,accInvoiceHeuristic,accLocalOcrTextV1575,accSetMatchUiV1578,accBulkAutoAssignV1578,accAiAssignV1578,accAssignInvoice,accUpdateAssignmentAmount,accRunPlausibility,accOpenAIReview,accRenderAIReview,accSubmitAIReviewAnswers,accOpenExportDialog,accExportSummary,accExportAccount,accExportReceipts,accExportPackage,accRenumber,accRender});
/* V1.59.0: der Rechnungslegungsblock ist eine IIFE - ohne diesen Export sind die Funktionen von
   aussen (Echtzeit-Block, applyServerCaseToState, frWithCase, Migration) NICHT erreichbar.
   Bewusst eine ZUSAETZLICHE Zeile statt einer Aenderung am Literal darueber. */
try{Object.assign(window,{__accPack:accPackForServerV1590,__accUnpack:accUnpackFromServerV1590,accClearReviewChatV1590})}catch(_e){}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',accInstall,{once:true});else accInstall();

/* Mobile Rechnungslegung. Originale Fachfunktionen, importierte Dateien und Exportdialoge
   bleiben maßgeblich; nur der Editor erhält einen eigenen Touch-Arbeitsablauf. */
const AM={root:null,body:null,original:null,screen:'list',selected:'',kind:'',form:null,guard:null,bindings:[],commit:null,batch:false,pending:false,busy:false,caseId:'',data:null,limit:60,searchOpen:false,receiptQuery:'',receiptStatus:'all',sub:'',modalRoot:null};
const AM_STEPS=['Zeitraum & Konten','Bankdaten importieren','Buchungen prüfen','Rechnungen & Belege','Zuordnung & Nummern','Prüfung & Ausgabe'];
function amEnabled(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
function amCase(){return String(window.__activeServerCaseId||window.__offenerFallId?.()||'')}
function amOwned(){return !!AM.root?.isConnected&&document.getElementById('reportContainer')?.contains(AM.root)&&currentReport===ACC_ID}
function amCanWrite(){return !window.__mwReadOnly&&(typeof permissionValue!=='function'||permissionValue(window.__currentUser,'editCases'))}
function amN(t,c,v){return window.__mobileUI.node(t,c,v)}
function amB(label,fn,extra={}){return window.__mobileUI.button({label,onClick:fn,...extra})}
function amBeforeRender(){
  if(AM.form&&amOwned()&&AM.caseId===amCase()){AM.pending=true;return true}
  if(AM.form)amRelease();
  if(AM.busy&&amOwned()){AM.pending=true;return true}
  if(amEnabled()&&currentReport===ACC_ID)queueMicrotask(amAdopt);
  return false;
}
function amRefresh(){if(AM.batch)return;if(AM.form){AM.pending=true;return}if(currentReport===ACC_ID)renderReport()}
function amRelease(){AM.guard?.release();AM.guard=null;AM.form=null;AM.bindings=[];AM.commit=null;AM.pending=false;AM.screen='list'}
function amBack(){if(AM.busy)return;const done=()=>{AM.screen='list';AM.selected='';AM.sub='';amRefresh()};if(AM.guard)return AM.guard.leave(done);done()}
function amStep(n){if(AM.busy)return;const run=()=>{AM.sub='';AM.selected='';AM.screen='list';AM.limit=60;accStep(n)};if(AM.guard)return AM.guard.leave(run);run()}
function amMount({title,body,kind='list',footer=[],actions=[],subtitle,onBack}){
  const view=window.__mobileUI.createView({kind,title,subtitle:subtitle||accFullName()+' · Schritt '+accReport().activeStep+' von 6',onBack:onBack||(document.getElementById('reportContainer')?.closest('.mcw-document-host')?()=>window.__mobileCaseWizard.inlineBack():window.__mobileDocumentEditor?.hasLibraryOrigin()?()=>window.__mobileDocumentEditor.back():undefined),body,footer,actions});
  view.root.classList.add('accounting-mobile-view','mobile-module-view');view.root.dataset.mobileModule='accounting';view.root.dataset.accountingStep=accReport().activeStep;view.root.dataset.mobileScreen=kind;
  document.getElementById('reportContainer').replaceChildren(view.root);AM.root=view.root;
  document.documentElement.classList.add('accounting-mobile-open');amPrepare(view.root);return view;
}
function amPrepare(root){
  root.querySelectorAll('table').forEach(table=>{table.classList.add('am-stacked-table');const headers=[...table.querySelectorAll('thead th')].map(x=>x.textContent);table.querySelectorAll('tbody tr').forEach(row=>[...row.cells].forEach((cell,i)=>{cell.dataset.label=headers[i]||'';const input=cell.querySelector('input,select,textarea');if(input&&!input.getAttribute('aria-label'))input.setAttribute('aria-label',headers[i]||'Wert')}))});
  root.querySelectorAll('input,select,textarea').forEach((e,i)=>{if(e.type==='file')return;const text=e.closest('label')?.querySelector('span')?.textContent||e.closest('label')?.childNodes[0]?.textContent||e.placeholder;if(text&&!e.getAttribute('aria-label'))e.setAttribute('aria-label',text.trim());if(!e.id)e.id='am-control-'+i});
  root.querySelectorAll('button').forEach(b=>{if(!b.type)b.type='button';if(b.textContent.trim()==='×'&&!b.title){b.title='Entfernen';b.setAttribute('aria-label','Entfernen')}});
}
function amAdopt(){
  if(!amEnabled()||currentReport!==ACC_ID||AM.form)return;
  const host=document.getElementById('reportContainer'),workspace=host?.querySelector('.acc-workspace');if(!workspace)return;
  AM.original=host.firstElementChild;AM.body=workspace.querySelector('.acc-step-body');AM.body.remove();workspace.closest('.section')?.remove();AM.caseId=amCase();AM.data=state.accounting;
  if(AM.sub==='assets')return amAssets();if(AM.sub==='document')return amDocument();
  if(AM.screen==='detail'&&AM.selected){if(amDetail(AM.kind,AM.selected))return;AM.screen='list';AM.selected=''}
  amList();
}
function amSummary(parent){const a=accReport(),t=accTotals(),bar=amN('div','am-summary');for(const [label,value] of [['Konten',a.accounts.length],['Buchungen',a.accounts.reduce((n,x)=>n+x.transactions.length,0)],['Belege',a.invoices.length]]){const item=amN('div');item.append(amN('small','',label),amN('strong','',String(value)));bar.append(item)}parent.append(bar);if(t.hasStatement&&Math.abs(t.difference)>.02)parent.append(amN('p','am-notice','Saldenabweichung: '+accMoney(t.difference)))}
function amList(){
  const step=accReport().activeStep,body=amN('div','am-content');amSummary(body);
  const sections=amN('nav','am-step-links');sections.append(amB(AM_STEPS[step-1],amStepMenu,{icon:'down'}));body.append(sections);
  const actions=[{label:'Schritt wählen',icon:'overview',iconOnly:true,onClick:amStepMenu},{label:'Weitere Rechnungslegungsaktionen',icon:'more',iconOnly:true,onClick:amMenu}];
  if(step===3||step===4||step===5)actions.unshift({label:'Rechnungslegung filtern',icon:'filter',iconOnly:true,onClick:amFilter});
  const footer=[];
  if(step===1){if(amCanWrite())body.append(amB('Zeitraum bearbeiten',()=>amOpenForm('Zeitraum bearbeiten',AM.body.querySelector('.acc-period-grid'))));const period=accReport();body.append(amN('p','am-period',accDateDE(period.periodFrom)+' – '+accDateDE(period.periodTo)));
    for(const [i,a] of accReport().accounts.entries())body.append(amRow(a.id,'account',a.name||'Konto '+(i+1),a.bank+' · '+accLast4(a.iban),accMoney(a.closingBalance),a.transactions.length+' Buchungen'));
    if(!accReport().accounts.length)body.append(amN('p','am-empty','Noch kein Konto angelegt.'));
    body.append(amB('Vermögen, Schulden und Schenkungen',()=>{AM.sub='assets';amAssets()},{icon:'arrow'}));if(amCanWrite())footer.push({label:'Konto hinzufügen',icon:'plus',primary:true,onClick:amNewAccount});
  }else if(step===3){amTransactions(body);if(amCanWrite())footer.push({label:'Buchung hinzufügen',icon:'plus',primary:true,onClick:amChooseAccount});
  }else if(step===4||step===5){amReceipts(body,step);if(step===4&&amCanWrite()){const file=AM.body.querySelector('.acc-upload-zone label.btn');if(file)footer.push(file)}
  }else{body.append(AM.body);if(step===2&&amCanWrite()){const label=body.querySelector('.acc-upload-zone label.btn');if(label)footer.push(label)}if(step===6)footer.push({label:'Ausgabe vorbereiten',icon:'file',primary:true,onClick:()=>window.accOpenExportDialog()})}
  footer.push({label:step===6?'Schritte':'Weiter',icon:step===6?'overview':'arrow',onClick:step===6?amStepMenu:()=>amStep(step+1)});
  amMount({title:'Rechnungslegung',body,footer,actions});
  if(!amCanWrite())amReadOnly(body);
}
function amRow(id,kind,title,subtitle,amount,preview){const b=amN('button','am-row');b.type='button';b.dataset.accountingId=id;b.dataset.accountingKind=kind;b.onclick=()=>amDetail(kind,id);const top=amN('div','am-row-top');top.append(amN('strong','',title),amN('strong','am-amount',amount));b.append(top,amN('small','',subtitle),amN('p','',preview||''));return b}
function amTransactions(body){
  const search=amN('input');search.type='search';search.placeholder='Beteiligter, Zweck, Buchungsnummer …';search.value=accReport().ui.query||'';search.setAttribute('aria-label','Buchungen durchsuchen');search.className='am-search';const rows=amN('div','am-rows'),count=amN('p','am-count');body.append(search,count,rows);
  const fill=()=>{const list=accTxnRows();count.textContent=list.length+' Buchungen';rows.replaceChildren();for(const {account,t} of list.slice(0,AM.limit))rows.append(amRow(t.id,'transaction',t.counterparty||t.type||'Buchung',accDateDE(t.bookingDate)+' · '+account.name,accMoney(t.amount,t.currency),t.purpose));if(list.length>AM.limit)rows.append(amB('Weitere '+Math.min(60,list.length-AM.limit)+' anzeigen',()=>{AM.limit+=60;fill()}));if(!list.length)rows.append(amN('p','am-empty','Keine passenden Buchungen.'))};
  search.oninput=()=>{accReport().ui.query=search.value;AM.limit=60;fill()};fill();
}
function amReceiptRows(){const a=accReport(),q=accNorm(AM.receiptQuery);return a.invoices.filter(inv=>(!q||accNorm([inv.name,inv.issuer,inv.invoiceNumber,inv.receiptNo,inv.total].join(' ')).includes(q))&&(AM.receiptStatus==='all'||AM.receiptStatus==='selected'?AM.receiptStatus==='all'||inv.selected:AM.receiptStatus==='unassigned'?!(inv.assignments||[]).length:AM.receiptStatus==='incomplete'?!inv.issuer||inv.total==null||inv.confidence<.7:inv.status===AM.receiptStatus))}
function amReceipts(body,step){
  const search=amN('input');search.type='search';search.className='am-search';search.placeholder='Aussteller, Belegnummer, Datei …';search.value=AM.receiptQuery;search.setAttribute('aria-label','Belege durchsuchen');const rows=amN('div','am-rows'),count=amN('p','am-count');body.append(search,count,rows);
  const fill=()=>{const list=amReceiptRows();count.textContent=list.length+' Belege · '+accReport().invoices.filter(x=>x.selected).length+' ausgewählt';rows.replaceChildren();for(const inv of list.slice(0,AM.limit)){const wrap=amN('div','am-select-row'),check=amN('input');check.type='checkbox';check.checked=!!inv.selected;check.setAttribute('aria-label','Beleg '+inv.name+' auswählen');check.disabled=!amCanWrite();check.onchange=()=>{accToggleInvoiceSelectionV1575(inv.id,check.checked);fill()};wrap.append(check,amRow(inv.id,step===5?'assignment':'receipt',inv.issuer||inv.name,(inv.invoiceNumber||inv.name)+' · '+accDateDE(inv.invoiceDate),accMoney(inv.total),(inv.assignments||[]).length?'Zugeordnet · Beleg '+accReceiptNo(inv):inv.status==='error'?'Erkennung fehlgeschlagen':'Noch nicht zugeordnet'));rows.append(wrap)}if(list.length>AM.limit)rows.append(amB('Weitere '+Math.min(60,list.length-AM.limit)+' anzeigen',()=>{AM.limit+=60;fill()}));if(!list.length)rows.append(amN('p','am-empty','Keine passenden Belege.'))};search.oninput=()=>{AM.receiptQuery=search.value;AM.limit=60;fill()};fill();
}
function amDetail(kind,id){
  const ui=window.__mobileUI,body=amN('div','am-detail'),a=accReport();let title='',footer=[],actions=[];
  if(kind==='account'){
    const index=a.accounts.findIndex(x=>x.id===id),account=a.accounts[index];if(!account)return false;title=account.name||'Konto';body.append(ui.section('Konto',[['Kreditinstitut',account.bank],['Kontoinhaber',account.holder],['IBAN',account.iban],['BIC',account.bic],['Kontoart',account.type],['Anfangsbestand',accMoney(account.openingBalance)],['Endbestand',accMoney(account.closingBalance)],['Endbestand lt. Auszug',account.statementClosing==null?'Nicht hinterlegt':accMoney(account.statementClosing)],['Einnahmen',accMoney(account.income)],['Ausgaben',accMoney(account.expenses)],['Buchungen',account.transactions.length]]));
    const card=AM.body.querySelectorAll('.acc-account-card')[index];if(amCanWrite()){footer.push({label:'Bearbeiten',icon:'edit',onClick:()=>amOpenForm('Konto bearbeiten',card.querySelector('.acc-account-fields'))},{label:'Buchung hinzufügen',icon:'plus',primary:true,onClick:()=>amTransactionForm(null,account)});actions.push({label:'Konto entfernen',icon:'close',iconOnly:true,onClick:()=>accRemoveAccount(id)})}
  }else if(kind==='transaction'){
    const hit=accFindTxn(id);if(!hit)return false;const {account,txn:t}=hit;title=t.bookingNo||'Buchung';body.append(ui.section(t.counterparty||'Buchung',[['Konto',account.name],['Buchungsdatum',accDateDE(t.bookingDate)],['Wertstellung',accDateDE(t.valueDate)],['Buchungsart',t.type],['Verwendungszweck',t.purpose],['Betrag',accMoney(t.amount,t.currency)],['Saldo',t.balance==null?'Nicht hinterlegt':accMoney(t.balance)],['Prüfhinweis',t.reviewReason||'Keiner'],['Quelle',t.sourceName||a.sources.find(s=>s.id===t.sourceId)?.name||t.sourceId]]));
    const linked=a.invoices.filter(inv=>(inv.assignments||[]).some(x=>x.transactionId===id));body.append(ui.section('Zugeordnete Belege',linked.length?linked.map(inv=>[inv.receiptNo||inv.name,inv.issuer+' · '+accMoney(inv.total)]):[['Belege','Noch kein Beleg zugeordnet']]));
    if(amCanWrite()){footer.push({label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>amTransactionForm(t,account)});actions.push({label:'Buchung entfernen',icon:'close',iconOnly:true,onClick:()=>accDeleteTransaction(account.id,id)})}
  }else{
    const index=a.invoices.findIndex(x=>x.id===id),inv=a.invoices[index];if(!inv)return false;title=inv.receiptNo||'Beleg';
    const card=AM.body.querySelectorAll(kind==='assignment'?'.acc-match-card':'.acc-invoice-card')[index];if(!card)return false;
    body.append(ui.section(inv.issuer||inv.name,[['Datei',inv.name],['Belegart',inv.documentType],['Nummer',inv.invoiceNumber],['Datum',accDateDE(inv.invoiceDate)],['Betrag',accMoney(inv.total)],['IBAN',inv.iban],['Kunden-/Vertragsnummer',inv.customerRef],['Original',accInvoiceFiles.has(inv.id)?'In dieser Sitzung verfügbar':'Bitte erneut auswählen'],['Erkennung',inv.method],['Hinweis',inv.warning]]));
    if(kind==='assignment'){const score=card.querySelector('.acc-match-score');if(score)body.append(score);const selection=card.querySelector('.acc-match-select');if(selection)body.append(selection);body.append(amN('p','am-notice','Zuordnung und Teilbeträge mit Speichern übernehmen.'));AM.screen='detail';AM.kind=kind;AM.selected=id;if(amCanWrite())return amOpenForm('Beleg zuordnen',body);amReadOnly(body);amMount({kind:'detail',title:'Belegzuordnung',body,onBack:amBack});return true}
    const original=accInvoiceFiles.get(id);if(original)body.append(amB('Original öffnen',()=>{const url=URL.createObjectURL(original);window.open(url,'_blank');setTimeout(()=>URL.revokeObjectURL(url),60000)}));
    const tools=card.querySelector('.acc-invoice-actions');if(tools&&amCanWrite())body.append(tools);
    if(amCanWrite())footer.push({label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>amOpenForm('Beleg bearbeiten',card.querySelector('.acc-invoice-fields'))});
  }
  AM.screen='detail';AM.kind=kind;AM.selected=id;amMount({kind:'detail',title,body,onBack:amBack,footer,actions});return true;
}
function amOpenForm(title,form,commit){
  if(!amCanWrite()||!form)return false;AM.form=form;AM.commit=commit;AM.bindings=[];AM.caseId=amCase();AM.data=state.accounting;AM.baseline=amDataSnapshot();
  // Keep actual controls; detach their inline setters until the explicit save.
  for(const input of form.querySelectorAll('input,select,textarea')){const change=input.onchange;if(change){AM.bindings.push({input,change,value:input.type==='checkbox'?input.checked:input.value});input.onchange=null;input.removeAttribute('onchange')}}
  const view=amMount({kind:'form',title,subtitle:accFullName()+' · Noch nicht gespeichert',body:form,onBack:amBack,footer:[{label:'Abbrechen',onClick:amBack},{label:'Speichern',icon:'check',primary:true,onClick:amSaveForm}]});
  AM.guard=window.__mobileUI.guardForm({root:view.root,discard:amRelease});return true;
}
function amDataSnapshot(){const a=state.accounting;return JSON.stringify([a.accounts,a.invoices,a.periodFrom,a.periodTo])}
function amSaveForm(){
  if(!AM.form||AM.busy||!amCanWrite())return;if(AM.caseId!==amCase()||AM.data!==state.accounting||AM.baseline!==amDataSnapshot()){accToast('Der Rechnungslegungsstand hat sich geändert. Ihre Eingaben bleiben erhalten; bitte vor dem erneuten Öffnen sichern.');return}
  const invalid=[...AM.form.querySelectorAll('input,select,textarea')].find(e=>!e.disabled&&!e.checkValidity());if(invalid){invalid.reportValidity();return}
  AM.batch=true;AM.busy=true;AM.guard.busy=true;
  try{if(AM.commit)AM.commit();else for(const b of AM.bindings){const value=b.input.type==='checkbox'?b.input.checked:b.input.value;if(value!==b.value)b.change.call(b.input,new Event('change'))}
    amRelease();accRenumber();accRunPlausibility(false);
  }catch(e){accToast('Speichern fehlgeschlagen: '+e.message);return}
  finally{AM.batch=false;AM.busy=false;if(AM.guard)AM.guard.busy=false}
  accSave();AM.screen='list';AM.selected='';amRefresh();
}
function amFields(spec){const form=amN('div','am-fields');for(const [key,label,value,type='text',setter] of spec){const wrap=amN('label','acc-form-field'),input=amN(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.name=key;input.value=value??'';input.setAttribute('aria-label',label);if(type==='number')input.step='0.01';if(setter)input.onchange=()=>setter(input.value);wrap.append(amN('span','',label),input);form.append(wrap)}return form}
function amTransactionForm(txn,account){const t=txn||{bookingDate:accReport().periodFrom||accIsoLocalV1592(new Date()),type:'Manuelle Buchung',amount:0},spec=[['bookingDate','Buchungsdatum',t.bookingDate,'date'],['valueDate','Wertstellung',t.valueDate,'date'],['type','Buchungsart',t.type],['counterparty','Zahlungsbeteiligter',t.counterparty],['purpose','Verwendungszweck',t.purpose,'textarea'],['amount','Betrag mit Vorzeichen',t.amount,'number'],['balance','Saldo (optional)',t.balance,'number']];const form=amFields(spec.map(x=>[...x.slice(0,3),x[3]||'text',txn?v=>accUpdateTransaction(account.id,txn.id,x[0],v):null]));
  amOpenForm(txn?'Buchung bearbeiten':'Neue Buchung',form,txn?null:()=>{const raw=Object.fromEntries([...form.querySelectorAll('[name]')].map(x=>[x.name,x.value]));account.transactions.push(accNormalizeTxn({...raw,confidence:1},account,{id:'manual',name:'Manuell'}))});
}
function amNewAccount(){const draft={id:accId('konto'),name:'',type:'Girokonto',bank:'',iban:'',bic:'',holder:accFullName(),currency:'EUR',openingBalance:null,closingBalance:null,sourceIds:[],transactions:[]},spec=[['name','Kontobezeichnung'],['type','Kontoart'],['bank','Kreditinstitut'],['holder','Kontoinhaber'],['iban','IBAN'],['bic','BIC'],['openingBalance','Anfangsbestand','number'],['closingBalance','Endbestand (optional)','number']],form=amFields(spec.map(([key,label,type])=>[key,label,draft[key],type||'text']));
  amOpenForm('Neues Konto',form,()=>{accReport().accounts.push(draft);for(const input of form.querySelectorAll('[name]'))if(input.value!=='')accSetAccount(draft.id,input.name,input.value)});
}
function amChooseAccount(){window.__mobileUI.openSheet('Konto für neue Buchung',body=>{body.classList.add('mobile-module-menu');for(const a of accReport().accounts)body.append(amB(a.name+' · '+accLast4(a.iban),()=>{window.__mobileUI.closeSheet();amTransactionForm(null,a)}));if(!accReport().accounts.length)body.append(amN('p','','Bitte zuerst ein Konto anlegen.'))})}
function amAssets(){const body=AM.body.querySelector('.acc-subsection');if(!body){AM.sub='';return amList()}body.open=true;amMount({kind:'form',title:'Vermögen, Schulden, Schenkungen',subtitle:'Änderungen werden bei Feldwechsel gespeichert',body,onBack:amBack,footer:[{label:'Fertig',primary:true,onClick:amBack}]});if(!amCanWrite())amReadOnly(body)}
function amDocument(){const body=AM.original;amMount({title:'Berichtskopf',subtitle:'Stammdaten und Berichtszeitraum',body,onBack:amBack,footer:[{label:'Fertig',primary:true,onClick:amBack}]});if(!amCanWrite())amReadOnly(body)}
function amStepMenu(){window.__mobileUI.openSheet('Arbeitsschritt wählen',body=>{body.classList.add('mobile-module-menu');AM_STEPS.forEach((label,i)=>body.append(amB((i+1)+'. '+label,()=>{window.__mobileUI.closeSheet();amStep(i+1)})))})}
function amFilter(){const step=accReport().activeStep,ui=window.__mobileUI,body=amN('div','am-filter');let account=accReport().ui.accountFilter||'all',status=step===3?accReport().ui.issueFilter||'all':AM.receiptStatus;
  const draw=()=>{body.replaceChildren();if(step===3)ui.field(body,'Konto',[['all','Alle Konten'],...accReport().accounts.map(x=>[x.id,x.name+' · '+accLast4(x.iban)])],account,v=>account=v);ui.field(body,step===3?'Buchungsstatus':'Belegstatus',step===3?[['all','Alle Buchungen'],['uncertain','Unsichere Beteiligte'],['unassigned','Ohne Beleg']]:[['all','Alle Belege'],['unassigned','Nicht zugeordnet'],['incomplete','Unvollständig'],['selected','Ausgewählt'],['error','Erkennungsfehler'],['processing','In Verarbeitung']],status,v=>status=v)};draw();ui.openFilter({title:step===3?'Buchungen filtern':'Belege filtern',content:body,onReset:()=>{account='all';status='all';draw()},onApply:()=>{if(step===3){accReport().ui.accountFilter=account;accReport().ui.issueFilter=status}else AM.receiptStatus=status;AM.limit=60;amRefresh()}})
}
function amMenu(){const ui=window.__mobileUI;ui.openSheet('Rechnungslegungsaktionen',body=>{
  body.classList.add('mobile-module-menu');const add=(label,fn)=>body.append(amB(label,()=>{ui.closeSheet();fn()}));
  add('Berichtskopf bearbeiten',()=>{AM.sub='document';amDocument()});add('Berichtswerkzeuge',amTools);add('Ausgabe vorbereiten',()=>window.accOpenExportDialog());
  const step=accReport().activeStep;
  if(amCanWrite()){
    const selector=step===1?'.acc-toolbar':step===4?'.acc-invoice-bulk-actions':step===5?'.acc-match-toolbar-v1578':null;
    const original=selector&&AM.body.querySelector(selector);
    if(original){for(const b of original.querySelectorAll('button'))add(b.textContent.trim(),()=>b.click());if(step===5){const settings=original.querySelector('.acc-match-auto-grid');for(const label of settings?.querySelectorAll('label')||[])body.append(label)}}
  }
})}
function amTools(){const ui=window.__mobileUI;ui.openSheet('Berichtswerkzeuge',body=>{body.classList.add('mobile-module-menu');for(const original of document.querySelectorAll('#workspace .topbar>button'))body.append(amB(original.textContent.replace(/\s+/g,' ').trim(),()=>{ui.closeSheet();original.click()}));const archive=document.getElementById('archiveDropBar');if(archive)body.append(amB('Archivfassungen auswählen',()=>{ui.closeSheet();ui.openSheet('Archivfassungen',b=>{const mark=document.createComment('archive-return');archive.before(mark);b.append(archive);AM.archiveRestore=()=>{mark.replaceWith(archive);AM.archiveRestore=null}},{cleanup:()=>AM.archiveRestore?.()})}))})}
function amReadOnly(body){body.querySelectorAll('input:not([type=search]),select,textarea,button:not(.am-row):not(.mobile-ui-button)').forEach(x=>x.disabled=true);body.prepend(amN('p','am-notice','Schreibgeschützte Ansicht.'))}
// Specialized dialogs keep all existing controls and event listeners, including export options.
function amAdaptModal(){
  if(!amEnabled()||currentReport!==ACC_ID||!amOwned()||AM.form)return;
  const modal=document.getElementById('modal'),host=document.getElementById('modalBody');if(!modal||modal.classList.contains('hidden')||modal.dataset.mobileChatLayer||!host||host.querySelector('.am-dialog'))return;
  const title=document.getElementById('modalTitle')?.textContent||'';
  if(!/Rechnungslegung|Banking|Bankkonten|Buchungen.*übernehmen/.test(title)&&host.dataset.accountingUnified!=='1')return;
  // Do not adopt another module merely because its title mentions Rechnungslegung.
  if(host.querySelector('.hk-view,.bk-mobile-view,.invoice-view'))return;
  const body=amN('div','am-dialog-content');body.append(...host.childNodes);const footer=body.querySelector('.accu-footer,.acc-export-footer,.acc-bk-footer,.acc-bank-actions')||[...body.querySelectorAll('.button-row')].at(-1);if(footer)footer.remove();
  const view=window.__mobileUI.createView({kind:'form',title:title||'Rechnungslegung',subtitle:accFullName(),onBack:()=>closeModal(),body,footer:footer?[footer]:[{label:'Zurück',onClick:()=>closeModal()}]});window.__mobileUI.mount('accounting',view,'am-dialog');amPrepare(view.root);AM.modalRoot=view.root;
}

// Guard asynchronous imports/OCR against navigation and duplicate touches. Their original
// implementations still own parsing, explicit AI consent, assignment and persistence.
function amWrapOperations(){
  for(const name of ['accImportBankFiles','accAddInvoices','accRetrySourceLocal','accRetrySourceAI','accRetryInvoiceLocalV1575','accSendInvoiceToAIV1575','accSendInvoicesToAIV1575','accRecognizeSelectedInvoicesLocalV1576','accAiAssignV1578','accOpenAIReview']){
    const original=window[name];if(typeof original!=='function'||original.__amBusy)continue;
    const wrapped=async function(){
      if(!amEnabled()||!amOwned())return original.apply(this,arguments);
      if(AM.busy||!amCanWrite())return;
      const root=AM.root,guard=window.__mobileUI.guardForm({root}),controls=[...root.querySelectorAll('button,input,select,textarea')].map(x=>[x,x.disabled]);
      AM.busy=true;guard.busy=true;root.setAttribute('aria-busy','true');controls.forEach(([x])=>x.disabled=true);
      const status=amN('p','am-notice','Vorgang läuft …');root.querySelector('.mobile-ui-body')?.prepend(status);
      try{return await original.apply(this,arguments)}
      finally{AM.busy=false;guard.busy=false;guard.release();controls.forEach(([x,disabled])=>x.disabled=disabled);root.setAttribute('aria-busy','false');status.remove();if(amOwned())amRefresh()}
    };wrapped.__amBusy=true;window[name]=wrapped;
  }
}
document.addEventListener('DOMContentLoaded',amWrapOperations,{once:true});

window.__accountingMobile={beforeRender:amBeforeRender,refresh:amRefresh,enabled:amEnabled,active:amOwned,batching:()=>AM.batch};
let amTick;
function amObserve(){clearTimeout(amTick);amTick=setTimeout(()=>{
  const root=document.documentElement;
  if(!amEnabled()){root.classList.remove('accounting-mobile-open');if(amOwned()&&!AM.form)renderReport();return}
  if(AM.form&&AM.caseId!==amCase()){amRelease();amRefresh();return}
  if(currentReport!==ACC_ID||document.getElementById('workspace')?.classList.contains('hidden'))root.classList.remove('accounting-mobile-open');
  else if(!amOwned()&&!AM.form&&document.querySelector('#reportContainer .acc-workspace'))amAdopt();
  amAdaptModal();
},40)}
window.addEventListener('resize',amObserve);window.addEventListener('mobileCaseChatReturned',()=>{AM.guard?.activate();amObserve()});
new MutationObserver(amObserve).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
document.addEventListener('DOMContentLoaded',()=>{const modal=document.getElementById('modal');if(modal)new MutationObserver(amObserve).observe(modal,{childList:true,subtree:true});amObserve()},{once:true});
})();

