
/* ===== Modul "Banken" (Hibiscus-Banking) - 2026-07-26, PLAN-Bankanbindung.md =====
   Fallakte-Modul: Konten des Falls (automatische IBAN- oder manuelle Kontozuordnung), Umsaetze,
   SVG-Statistiken, Ueberweisungen (Entwurf -> Freigabe -> Einreichung, einzeln oder als
   Sammelauftrag = EINE TAN je Konto) und Intervall-Zahlungen. Dazu das geteilte
   Einstellungs-Panel (Admin-Tab "Banking" + Einstellungen-Submenue). */
(function(){
'use strict';
const esc=s=>window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const att=s=>window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s).replace(/"/g,'&quot;');
const T=m=>{if(bmMobile()&&BM.busy&&/ungültig|größer 0|darf nicht|fehlgeschlagen|nicht verfügbar/i.test(String(m)))BM.error=String(m);if(typeof toast==='function')toast(m);else alert(m)};
const IC={
  bank:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>',
  send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
  reload:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  qr:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><line x1="14" y1="14" x2="14" y2="21"/><line x1="21" y1="14" x2="21" y2="21"/><line x1="17.5" y1="17.5" x2="17.5" y2="17.5"/></svg>',
  into:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  chevron:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>'
};
const ALLE_FAELLE='__all__';
const S={accounts:[],orders:[],recurring:[],txns:{},zeitraum:'6m',kontoFilter:'',suchtext:'',lade:false,fehler:'',payOpen:false,recOpen:false,payVor:null,recVor:null,invoiceBusy:'',caseSel:'',caseMap:{},caseList:[],officeMode:false,abschnitte:{umsaetze:true,ueberweisungen:true,intervalle:true}};
/* Banking mobil: dieselben Daten und Fachaktionen, eigenständige Touch-Ansichten. */
const BM={tab:'tx',detail:null,searchOpen:false,direction:'all',status:'all',recStatus:'all',scroll:0,limit:80,guard:null,view:null,busy:false,error:'',settings:false,loadedScope:''};
function bmMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
function bmVisible(){return bmMobile()&&!!document.getElementById('bkHost')&&!BM.settings}
function bmScope(){return JSON.stringify([S.officeMode,S.caseSel,S.zeitraum,window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId])}
function bmMatch(row){const q=S.suchtext.trim().toLocaleLowerCase('de');return !q||[row.empfaengerName,row.empfaengerIban,row.zweck,row.status,row.statusDetail,fallLabel(row.caseId)].join(' ').toLocaleLowerCase('de').includes(q)}
function bmNode(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function bmButton(label,fn,primary=false){return window.__mobileUI.button({label,onClick:fn,primary})}
function bmHtml(html){const el=bmNode('div');el.innerHTML=html;return el}
function bmNotice(text){return bmNode('p','bk-mobile-notice',text)}
function bmError(){let el=BM.view?.root.querySelector('.bk-mobile-error');if(!el){el=bmNode('div','bk-mobile-error');el.setAttribute('role','alert');BM.view?.content.prepend(el)}if(el){el.textContent=BM.error;el.hidden=!BM.error}}
function bmRows(){return BM.tab==='tx'?sichtTxns():BM.tab==='orders'?fallOrders():fallRecurring()}
function bmRemember(){if(BM.view?.root.dataset.mobileScreen==='list')BM.scroll=BM.view.content.scrollTop}
function bmBack(){BM.detail=null;BM.error='';zeichne()}
function bmMount(kind,title,subtitle,body,footer=[],actions=[],onBack){
 const ui=window.__mobileUI,v=ui.createView({kind,title,subtitle,body,footer,actions,onBack});
 v.root.classList.add('bk2','bk-mobile-view','mobile-module-view');v.root.dataset.mobileModule='banking';v.root.dataset.mobileTab=BM.tab;
 document.getElementById('bkHost')?.replaceChildren(v.root);BM.view=v;bmError();return v;
}
function bmDraw(){
 if(document.querySelector('[data-mobile-chat-layer]'))return;
 if(BM.settings)return;
 if(BM.guard?.active()&&BM.guard.root.dataset.mobileScreen==='form'&&(S.payOpen||S.recOpen))return;
 if(BM.guard){BM.guard.release();BM.guard=null}
 if(S.payOpen||S.recOpen){bmForm(S.recOpen?'rec':'pay');return}
 const subtitle=S.officeMode?'Bürokonten':alleFaelleAktiv()?'Alle sichtbaren Fälle':S.caseSel?fallLabel(S.caseSel):aktivFallLabel()||'Geöffneter Fall';
 if(S.lade||S.fehler&&BM.loadedScope!==bmScope()){
  const body=bmNode('div','bk-mobile-padded');body.append(bmNotice(S.lade?'Bankdaten werden geladen …':S.fehler));
  if(!S.lade)body.append(bmButton('Erneut laden',()=>ladeAlles()));bmMount('list','Banking',subtitle,body);return;
 }
 if(BM.detail){bmDetail(subtitle);return}
 const body=bmNode('div'),controls=bmNode('div','mobile-module-controls'),segments=bmNode('div','mobile-module-segments');
 for(const [id,label]of [['tx','Umsätze'],['orders','Aufträge'],['rec','Regelmäßig']]){const b=bmButton(label,()=>{BM.tab=id;BM.scroll=0;BM.limit=80;zeichne()});b.setAttribute('aria-pressed',String(id===BM.tab));segments.append(b)}
 controls.append(segments);
 const search=bmNode('div','mobile-module-search');search.hidden=!BM.searchOpen&&!S.suchtext;
 const input=bmNode('input');input.type='search';input.id='bkMobileSearch';input.placeholder='Name, Zweck oder Fall suchen';input.setAttribute('aria-label','Banking durchsuchen');input.value=S.suchtext;
 input.oninput=()=>{S.suchtext=input.value;BM.limit=80;drawRows()};search.append(input,bmButton('Suche löschen',()=>{S.suchtext='';input.value='';drawRows();input.focus()}));controls.append(search);
 const scope=bmButton((S.kontoFilter?(fallKonten().find(k=>k.iban===S.kontoFilter)?.hx?.name||'Gewähltes Konto'):'Alle Konten')+' · '+zeitraumDef().label,bmFilter);scope.classList.add('bk-mobile-scope');controls.append(scope);
 const cards=bmHtml(kartenHTML());cards.classList.add('bk-mobile-accounts');
 if(S.kontoFilter)[...cards.querySelectorAll('.bk2-card')].forEach((el,i)=>el.hidden=fallKonten()[i]?.iban!==S.kontoFilter);
 body.append(cards);
 if(S.fehler||S.scopeWarning)body.append(bmNotice(S.fehler||S.scopeWarning),bmButton('Erneut laden',()=>ladeAlles()));
 if(Object.keys(S.txnErrors||{}).length){body.append(bmNotice('Umsätze konnten für '+Object.values(S.txnErrors).join(' · ')+' nicht geladen werden. Summen und Auswertungen sind unvollständig.'),bmButton('Erneut laden',()=>ladeAlles()))}
 body.append(bmHtml(gekapptHinweisHTML()));
 if(S.invoiceBusy)body.append(bmNotice('Rechnung wird analysiert. Bitte warten …'));
 if(BM.tab==='rec')body.append(bmNotice('Fällige Intervallzahlungen erzeugen Entwürfe. Freigabe und Einreichung erfolgen unter „Aufträge“. Bank-Daueraufträge werden in Hibiscus oder im Onlinebanking verwaltet.'));
 const summary=bmNode('div','bk-mobile-summary'),rows=bmNode('div','bk-mobile-rows');rows.setAttribute('aria-live','polite');body.append(summary,rows);
 function drawRows(){const data=bmRows();summary.textContent=data.length+' '+(BM.tab==='tx'?'Umsätze':BM.tab==='orders'?'Aufträge':'Intervallzahlungen')+(S.suchtext||BM.direction!=='all'&&BM.tab==='tx'||BM.status!=='all'&&BM.tab==='orders'||BM.recStatus!=='all'&&BM.tab==='rec'?' · gefiltert':'');rows.replaceChildren();
  if(!data.length)rows.append(bmNotice('Keine passenden Einträge. Suche oder Filter anpassen.'));
  for(const row of data.slice(0,BM.limit)){
   const tx=BM.tab==='tx',b=bmNode('button','bk-mobile-row'),copy=bmNode('span','bk-mobile-copy'),amount=bmNode('strong','bk-mobile-amount',tx?fmtN(row.amount):fmt(row.betragCents));b.type='button';b.dataset.bankId=row.id;
   b.setAttribute('aria-label','Details: '+(tx?row.counterparty||'Buchung':row.empfaengerName));
   copy.append(bmNode('strong','',tx?row.counterparty||'Buchung':row.empfaengerName),bmNode('span','',tx?row.purpose:row.zweck),bmNode('small','',tx?[fmtDat(row.bookingDate),row._kontoName,alleFaelleAktiv()?row._caseLabel:''].filter(Boolean).join(' · '):BM.tab==='orders'?[fmtDat(row.termin||row.createdAt),row.status,alleFaelleAktiv()?fallLabel(row.caseId):''].filter(Boolean).join(' · '):[bankIntervallLabel(row.intervall),row.aktiv?'aktiv':'pausiert',fmtDat(row.nextDue)].filter(Boolean).join(' · ')));
   amount.classList.add(tx&&Number(row.amount)>=0?'positive':'negative');b.append(copy,amount);b.onclick=()=>{bmRemember();BM.detail={tab:BM.tab,id:row.id,iban:row._kontoIban};zeichne()};rows.append(b);
  }
  if(data.length>BM.limit)rows.append(bmButton('Weitere '+Math.min(80,data.length-BM.limit)+' anzeigen',()=>{BM.limit+=80;drawRows()}));
 }
 const footer=[];if(darfZahlen()&&!alleFaelleAktiv())footer.push(bmButton(BM.tab==='rec'?'Intervallzahlung anlegen':'Überweisung vorbereiten',()=>BM.tab==='rec'?A.recForm():A.payForm(),true));
 const v=bmMount('list','Banking',subtitle,body,footer,[{label:'Banking durchsuchen',icon:'search',iconOnly:true,onClick:()=>{BM.searchOpen=!BM.searchOpen;search.hidden=!BM.searchOpen&&!S.suchtext;if(!search.hidden)input.focus()}},{label:'Banking filtern',icon:'filter',iconOnly:true,onClick:bmFilter},{label:'Weitere Banking-Aktionen',icon:'more',iconOnly:true,onClick:bmMenu}]);
 v.header.after(controls);drawRows();v.content.scrollTop=BM.scroll;
 if(S.invoiceBusy){BM.guard=window.__mobileUI.guardForm({root:v.root});BM.guard.busy=true}
}
function bmFilter(){
 const ui=window.__mobileUI,body=bmNode('div','mobile-module-filter'),d={caseSel:S.caseSel,konto:S.kontoFilter,zeitraum:S.zeitraum,direction:BM.direction,status:BM.status,recStatus:BM.recStatus};
 const fields={};if(!S.officeMode)fields.caseSel=ui.field(body,'Fall',[['','Geöffneter Fall'],[ALLE_FAELLE,'Alle Fälle'],...fallAuswahl().map(f=>[f.id,f.label])],d.caseSel,v=>{d.caseSel=v;d.konto='';fields.konto.replaceChildren(new Option('Alle Konten',''));const target=v||String(window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId||'');S.accounts.filter(a=>target===ALLE_FAELLE?!!a.caseId:String(a.caseId||S.caseMap[normIban(a.iban)]?.caseId||'')===target).forEach(a=>fields.konto.append(new Option((a.name||'Konto')+' · '+fmtIban(a.iban),normIban(a.iban))));fields.konto.value=''});
 fields.konto=ui.field(body,'Konto',[['','Alle Konten'],...fallKonten().filter(k=>k.verbunden).map(k=>[k.iban,(k.hx?.name||k.label)+' · '+fmtIban(k.iban)])],d.konto,v=>d.konto=v);
 fields.zeitraum=ui.field(body,'Zeitraum der Umsätze',ZEITRAEUME.map(z=>[z.wert,z.label]),d.zeitraum,v=>d.zeitraum=v);
 if(BM.tab==='tx')fields.direction=ui.field(body,'Richtung',[['all','Ein- und Ausgänge'],['in','Eingänge'],['out','Ausgänge']],d.direction,v=>d.direction=v);
 if(BM.tab==='orders')fields.status=ui.field(body,'Auftragsstatus',[['all','Alle Status'],...['entwurf','freigegeben','eingereicht','ausgefuehrt','fehler','storniert'].map(s=>[s,s])],d.status,v=>d.status=v);
 if(BM.tab==='rec')fields.recStatus=ui.field(body,'Intervallstatus',[['all','Alle Intervallzahlungen'],['active','Aktiv'],['paused','Pausiert']],d.recStatus,v=>d.recStatus=v);
 body.append(bmNotice('Der Zeitraum begrenzt die Umsätze. Aufträge und Intervallzahlungen bleiben unabhängig davon erreichbar. Die Kontoauswahl folgt dem gewählten Fall.'));
 ui.openFilter({title:'Banking filtern',content:body,onReset:()=>{Object.assign(d,{caseSel:'',konto:'',zeitraum:'6m',direction:'all',status:'all',recStatus:'all'});Object.entries(fields).forEach(([key,el])=>el.value=d[key]);fields.caseSel?.onchange()},onApply:()=>{const reload=d.caseSel!==S.caseSel||d.zeitraum!==S.zeitraum;Object.assign(S,{caseSel:d.caseSel,kontoFilter:d.konto,zeitraum:d.zeitraum});Object.assign(BM,{direction:d.direction,status:d.status,recStatus:d.recStatus,scroll:0,limit:80,detail:null});if(reload)void ladeAlles();else zeichne()}});
}
function bmMenu(){
 window.__mobileUI.openSheet('Banking-Aktionen',body=>{
  body.classList.add('mobile-module-menu');const add=(label,fn)=>body.append(bmButton(label,()=>{window.__mobileUI.closeSheet();return fn()}));
  add('Umsätze abrufen',()=>A.sync());add('Auswertungen',bmCharts);
  const download=BM.tab==='tx'?A.downloadUmsaetze:BM.tab==='orders'?A.downloadUeberweisungen:A.downloadIntervalle;
  add('Gefilterte Liste als PDF',()=>download('pdf'));add('Gefilterte Liste als CSV',()=>download('csv'));
  if(darfZahlen()){
   if(!alleFaelleAktiv()){add('Überweisung aus Rechnung',()=>A.rechnung('pay'));add('Intervallzahlung aus Rechnung',()=>A.rechnung('rec'));}
   if(BM.tab==='orders'&&fallOrders().some(o=>o.status==='freigegeben'))add('Freigegebene Aufträge gesammelt einreichen',bmBatch);
   if(BM.tab==='rec')add('Fällige Entwürfe erzeugen',()=>A.recLauf());
  }
  if(!S.officeMode&&!S.caseSel)add('In Rechnungslegung übernehmen',()=>window.__mobileUI.openSheet('Umsätze übernehmen',b=>{b.classList.add('mobile-module-menu');b.append(bmNotice('Übernommen werden alle geladenen Umsätze des gewählten Kontos und Zeitraums. Suche und Richtungsfilter gelten für diese Übernahme nicht.'),bmButton('Übernahme starten',()=>{window.__mobileUI.closeSheet();return A.inRechnungslegung()},true))}));
  add('Banking-Einstellungen',()=>window.__bankOpenSettingsModal());
 });
}
function bmCharts(){const body=bmHtml(chartsHTML());body.classList.add('bk-mobile-padded');if(Object.keys(S.txnErrors||{}).length||Object.keys(S.txnGekappt||{}).length)body.prepend(bmNotice('Die zugrunde liegende Umsatzliste ist unvollständig.'));bmMount('detail','Auswertungen',zeitraumDef().label,body,[],[],bmBack)}
function bmDetail(subtitle){
 const d=BM.detail,tx=d.tab==='tx',rec=d.tab==='rec';
 const row=(tx?sichtTxns():rec?fallRecurring():fallOrders()).find(r=>String(r.id)===String(d.id)&&(!tx||r._kontoIban===d.iban));
 if(!row){BM.detail=null;bmDraw();return}
 const body=bmNode('div'),ui=window.__mobileUI,amount=tx?fmtN(row.amount):fmt(row.betragCents),title=tx?row.counterparty||'Buchung':row.empfaengerName;
 const hero=bmNode('section','bk-mobile-hero');hero.append(bmNode('small','',tx?'Buchung':rec?'Intervallzahlung':row.status),bmNode('h3','',title),bmNode('strong','bk-mobile-total',amount));body.append(hero);
 body.append(ui.section('Zahlungsdetails',tx?[['Buchungstag',fmtDat(row.bookingDate)],['Wertstellung',fmtDat(row.valueDate)],['Konto',row._kontoName],['Konto-IBAN',fmtIban(row._kontoIban)],['Gegenkonto',row.counterpartyIban||row.iban],['Verwendungszweck',row.purpose],['Saldo nach Buchung',row.balanceAfter==null?'Nicht verfügbar':fmtN(row.balanceAfter)],['Währung',row.currency||'EUR'],['Fall',row._caseLabel]]:[['Empfänger',row.empfaengerName],['Empfänger-IBAN',fmtIban(row.empfaengerIban)],['BIC',row.empfaengerBic],['Von Konto',fmtIban(row.kontoIban)],['Verwendungszweck',row.zweck],['Fall',S.officeMode?'Büro':fallLabel(row.caseId)]]));
 if(rec)body.append(ui.section('Ausführung',[['Rhythmus',bankIntervallLabel(row.intervall)],...BANK_SHORT_INTERVALS.has(row.intervall)?[]:[['Ausführungstag',row.ausfuehrungstag]],['Beginn',fmtDat(row.startDate)],['Ende',fmtDat(row.endDate)||'Unbefristet'],['Nächste Fälligkeit',fmtDat(row.nextDue)],['Status',row.aktiv?'Aktiv':'Pausiert'],['Notiz',row.notiz]]));
 else if(!tx)body.append(ui.section('Auftragsverlauf',[['Status',row.status],['Statusdetails',row.statusDetail],['Erstellt von',row.createdByName],['Freigegeben von',row.approvedByName],['Zahlungsreferenz',row.endToEndId],['Hibiscus-Auftrag',row.hibiscusAuftragId],['Zugeordneter Umsatz',row.matchedTxId],['Ausführung am',fmtDat(row.termin)],['Erstellt',fmtDat(row.createdAt)],['Freigegeben',fmtDat(row.approvedAt)],['Eingereicht',fmtDat(row.submittedAt)],['Quelle',row.source],['Quellverweis',row.sourceRef]]));
 const footer=[];const action=(label,fn,primary=false)=>footer.push(bmButton(label,fn,primary));
 if(tx){if(!S.officeMode&&row.id)action('In Handkasse übernehmen',()=>A.toHandkasse(row.id),true)}
 else if(rec){if(darfZahlen()){action(row.aktiv?'Pausieren':'Aktivieren',()=>A.recToggle(row.id,!row.aktiv),true);action('Löschen',()=>A.recLoeschen(row.id))}}
 else{if(darfZahlen()&&row.status==='entwurf')action('Freigeben',()=>A.freigeben(row.id),true);if(darfZahlen()&&row.status==='freigegeben')action('Einreichen',()=>A.einreichen(row.id),true);action('Giro-Code',()=>A.qr(row.id));
  const extra=bmNode('div','bk-mobile-padded');if(darfZahlen()&&['entwurf','freigegeben'].includes(row.status))extra.append(bmButton('Auftrag stornieren',()=>A.stornieren(row.id)));if(darfZahlen()&&['entwurf','storniert'].includes(row.status))extra.append(bmButton('Auftrag löschen',()=>A.loeschen(row.id)));body.append(extra);
 }
 bmMount('detail',tx?'Umsatz':rec?'Intervallzahlung':'Zahlungsauftrag',subtitle,body,footer,[],bmBack);
}
function bmBatch(){
 const rows=fallOrders().filter(o=>o.status==='freigegeben');if(!rows.length)return;
 window.__mobileUI.openSheet('Sammeleinreichung prüfen',body=>{body.classList.add('mobile-module-menu');body.append(bmNotice(rows.length+' sichtbare, freigegebene Aufträge · '+fmt(rows.reduce((sum,o)=>sum+Number(o.betragCents),0))));
  rows.forEach(o=>body.append(window.__mobileUI.section(o.empfaengerName,[['Betrag',fmt(o.betragCents)],['Von Konto',fmtIban(o.kontoIban)],['An IBAN',fmtIban(o.empfaengerIban)],['Zweck',o.zweck]])));
  body.append(bmButton('Einreichung bestätigen',()=>{window.__mobileUI.closeSheet();return A.batch()},true));
 });
}
function bmForm(kind){
 const rec=kind==='rec';BM.tab=rec?'rec':'orders';BM.detail=null;
 const raw=bmHtml(rec?recFormHTML():payFormHTML()),fields=raw.querySelector('.bk2-form'),body=bmNode('div','bk-mobile-fields');body.append(bmNotice(rec?'Fällige Zahlungen werden als Entwürfe angelegt.':'Entwurf vorbereiten. Freigabe und Einreichung folgen im Zahlungsauftrag.'),fields);
 const prefix=rec?'bkRec':'bkPay';for(const id of ['Name','Iban','Amt','Konto'])fields.querySelector('#'+prefix+id).required=true;
 fields.querySelector('#'+prefix+'Iban').inputMode='text';fields.querySelector('#'+prefix+'Iban').autocapitalize='characters';fields.querySelector('#'+prefix+'Amt').inputMode='decimal';
 const date=fields.querySelector('#'+prefix+(rec?'Start':'Dat'));date.required=true;
 const cancel=()=>BM.guard?BM.guard.leave(()=>{BM.guard=null;zeichne()}):bmBack();
 const v=bmMount('form',rec?'Neue Intervallzahlung':'Überweisung vorbereiten',S.officeMode?'Bürokonten':S.caseSel?fallLabel(S.caseSel):aktivFallLabel(),body,[bmButton('Abbrechen',cancel),bmButton(rec?'Intervall anlegen':'Entwurf anlegen',()=>rec?A.recSpeichern():A.paySpeichern(),true)],[],cancel);
 let viewportDraft=false;
 BM.guard=window.__mobileUI.guardForm({root:v.root,extra:()=>viewportDraft,discard:()=>{S.payOpen=false;S.recOpen=false;S.payVor=null;S.recVor=null;BM.guard=null;BM.formDirty=false}});
 viewportDraft=!!BM.formDirty;BM.formDirty=false;
}
async function bmRun(fn,args){
 if(BM.busy||S.invoiceBusy){T('Bitte den laufenden Vorgang abwarten.');return}
 BM.busy=true;BM.error='';bmError();const guard=BM.guard,root=BM.view?.root,disabled=[];
 if(guard)guard.busy=true;
 root?.setAttribute('aria-busy','true');root?.querySelectorAll('button,input,select,textarea').forEach(el=>{disabled.push([el,el.disabled]);el.disabled=true});
 try{return await fn(...args)}catch(e){BM.error=String(e.message||e);T(BM.error)}finally{BM.busy=false;if(guard)guard.busy=false;disabled.forEach(([el,was])=>el.disabled=was);root?.setAttribute('aria-busy','false');bmError();bmViewportChanged()}
}
function bmInstallActions(){
 for(const key of ['sync','freigeben','einreichen','batch','stornieren','loeschen','recToggle','recLoeschen','recLauf','inRechnungslegung','toHandkasse','paySpeichern','recSpeichern']){
  const original=A[key];A[key]=function(...args){if(!bmVisible())return original(...args);
   if(['paySpeichern','recSpeichern'].includes(key)){const invalid=[...BM.view.root.querySelectorAll('input,select')].find(el=>!el.disabled&&!el.checkValidity());if(invalid){invalid.reportValidity();return}}
   return bmRun(original,args);
  };
 }
 for(const key of ['payAbbruch','recAbbruch']){const original=A[key];A[key]=function(){if(bmVisible()&&BM.guard)return BM.guard.leave(()=>{BM.guard=null;zeichne()});return original()}}
 const qr=A.qr;A.qr=function(id){if(!bmVisible())return qr(id);const row=S.orders.find(o=>o.id===id);if(!row||!window.__bankSepaKit)return qr(id);
  const kit=window.__bankSepaKit,payload=kit.epc({bic:row.empfaengerBic||'',name:row.empfaengerName,iban:row.empfaengerIban,amount:(row.betragCents/100).toFixed(2),remittance:row.zweck});
  window.__mobileUI.openSheet('Giro-Code',body=>{body.classList.add('bk-mobile-qr');body.append(bmNotice(row.empfaengerName+' · '+fmt(row.betragCents)),bmHtml(kit.qrSvg(payload,232)),bmNotice('Mit der Banking-App abfotografieren.'))});
 };
}

function alleFaelleAktiv(){return S.caseSel===ALLE_FAELLE}
function fallLabel(caseId){
  const id=String(caseId||'');
  const f=(S.caseList||[]).find(x=>x&&String(x.id)===id);
  if(f)return String(f.label||f.name||id);
  for(const hit of Object.values(S.caseMap||{})){
    if(hit&&String(hit.caseId)===id)return String(hit.label||id);
  }
  return id?'Unbekannter Fall':'Büro / nicht zugeordnet';
}
const BANK_INTERVALS=(Array.isArray(window.__paymentIntervalOptions)&&window.__paymentIntervalOptions.length
  ?window.__paymentIntervalOptions
  :[
    {bank:'taeglich',label:'täglich'},{bank:'woechentlich',label:'wöchentlich'},
    {bank:'vierzehntaegig',label:'14-tägig'},{bank:'monatlich',label:'monatlich'},
    {bank:'vierteljaehrlich',label:'vierteljährlich'},{bank:'halbjaehrlich',label:'halbjährlich'},
    {bank:'jaehrlich',label:'jährlich'}
  ]).map(o=>[o.bank,o.label]);
const BANK_SHORT_INTERVALS=new Set(['taeglich','woechentlich','vierzehntaegig']);
function bankIntervallLabel(v){const o=BANK_INTERVALS.find(([wert])=>wert===v);return o?o[1]:String(v||'')}
const ZEITRAEUME=[
  {wert:'1d',label:'1 Tag',tage:1},
  {wert:'1w',label:'1 Woche',tage:7},
  {wert:'1m',label:'1 Monat',monate:1},
  {wert:'3m',label:'letzte 3 Monate',monate:3},
  {wert:'6m',label:'letzte 6 Monate',monate:6},
  {wert:'12m',label:'letzte 12 Monate',monate:12},
  {wert:'24m',label:'letzte 24 Monate',monate:24}
];
function zeitraumDef(){return ZEITRAEUME.find(e=>e.wert===S.zeitraum)||ZEITRAEUME[4]}
function zeitraumVon(){
  const d=new Date();d.setHours(0,0,0,0);
  const z=zeitraumDef();
  if(z.tage)d.setDate(d.getDate()-(z.tage-1));
  else{
    const tag=d.getDate();
    d.setDate(1);d.setMonth(d.getMonth()-z.monate);
    d.setDate(Math.min(tag,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));
  }
  return d;
}
function datumIsoLokal(d){
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function zeitraumSyncTage(){
  const z=zeitraumDef();
  return z.tage||Math.max(1,Math.ceil((Date.now()-zeitraumVon().getTime())/86400000)+1);
}

function fmt(cents){const n=(Number(cents)||0)/100;return n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}
function fmtN(n){return (Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}
function fmtIban(i){return String(i||'').replace(/(.{4})/g,'$1 ').trim()}
function normIban(i){return String(i||'').replace(/\s+/g,'').toUpperCase()}
function fmtDat(d){const m=String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return m?(m[3]+'.'+m[2]+'.'+m[1]):String(d||'')}
function ibanOk(iban){
  const s=normIban(iban);
  if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s))return false;
  const r=s.slice(4)+s.slice(0,4);let rest=0;
  for(const ch of r){const v=/[A-Z]/.test(ch)?String(ch.charCodeAt(0)-55):ch;for(const d of v)rest=(rest*10+(d.charCodeAt(0)-48))%97}
  return rest===1;
}

/* ---------- Demo-Modus (Nutzerentscheid 30.08.2026): Banking-Attrappe ----------
   Die Vorführung ZEIGT den Online-Modus - Banking gehört dazu. Ist __demoModus aktiv,
   beantwortet __bankDemoApi alle /api/bank/-Aufrufe (und die Fallliste des Wechslers)
   aus einem im RAM erzeugten Bestand: je Demofall ein Betreuungskonto mit drei Monaten
   fiktiver Umsätze (formal gültige Muster-IBANs), dazu zwei Aufträge und eine
   Intervall-Zahlung. Schreibwege verändern NUR diesen RAM-Bestand - beim Neuladen ist
   alles wieder im Ausgangszustand, ein echter Bankauftrag entsteht nie. */
let bkDemo=null;
function bkDemoStore(){
  if(bkDemo)return bkDemo;
  const reg=Array.isArray(window.caseRegistry)?window.caseRegistry:[];
  const heute=Date.now();
  const iso=(vorTagen)=>new Date(heute-vorTagen*86400000).toISOString().slice(0,10);
  const mod97=(s)=>{let r=0;for(let i=0;i<s.length;i++){r=(r*10+(s.charCodeAt(i)-48))%97;}return r;};
  const mkIban=(idx)=>{const bban='37040044'+'00532013'+String(10+idx);return 'DE'+String(98-mod97(bban+'131400')).padStart(2,'0')+bban;};
  /* posten: [Betrag, Gegenseite, Zweck, Buchungstag-im-Zyklus] - drei Monatszyklen. */
  const PROFILE=[
    {re:/Auerbach/,start:12408.32,posten:[[1462.35,'Deutsche Rentenversicherung Bund','Altersrente',2],[745.00,'AOK Muster - Pflegekasse','Pflegeleistung vollstationärer Anteil',4],[-2317.40,'Seniorenresidenz Rheinblick','Heimentgelt',6],[-25.00,'Friseursalon in der Residenz','Friseur',14]],einmal:[[-68.90,'Sanitätshaus Klein','Eigenanteil Rollator, Rechnung 24117',9]]},
    {re:/Kilic/,start:412.77,posten:[[563.00,'Jobcenter Musterstadt','Bürgergeld',1],[-480.00,'Wohnbau Musterstadt eG','Miete',3],[-89.00,'Stadtwerke Musterstadt','Abschlag Strom',5],[-45.90,'Muster-Mobilfunk GmbH','Mobilfunkvertrag',11]],einmal:[[-120.00,'Stadtwerke Musterstadt','Ratenzahlung Rückstand, Rate 1 von 6',8]]},
    {re:/Nowak/,start:2196.54,posten:[[1123.80,'Deutsche Rentenversicherung Bund','Erwerbsminderungsrente',2],[140.00,'Wohngeldstelle Musterstadt','Wohngeld',4],[-612.00,'Wohnbau Musterstadt eG','Miete',3],[-74.50,'Apotheke am Markt','Zuzahlungen',13]],einmal:[[-39.99,'Muster-Energie','Abschlag Gas Anpassung',7],[-291.00,'Betreuungsbüro Mustermensch','Betreuervergütung RE-2026-0231',3]]},
    {re:/Rothenberg/,start:918.20,posten:[[1074.00,'Grundsicherungsamt Landkreis Muster','Grundsicherung',1],[-980.00,'Wohnverbund Am Lindenhof','Kostenbeitrag Wohnen',4],[-135.00,'Wohnverbund Am Lindenhof','Barbetrag Auszahlung',10]],einmal:[[-41.50,'Apotheke am Markt','Sammelrechnung Zuzahlungen',6]]},
    {re:/Weidmann/,start:3541.08,posten:[[255.00,'Familienkasse Muster','Kindergeld',2],[189.40,'WfbM Musterwerkstätten','Werkstattentgelt',1],[930.00,'Grundsicherungsamt Landkreis Muster','Grundsicherung',3],[-32.90,'Musterstadt Verkehrsbetriebe','Sozialticket',5]],einmal:[[-129.00,'Optik Sehklar','Eigenanteil Brille',12]]}
  ];
  const accounts=[],txs={},map={};
  let idx=0;
  for(const fall of reg){
    const prof=PROFILE.find(pr=>pr.re.test(String(fall.label||'')));
    if(!prof)continue;
    const iban=mkIban(idx);
    const liste=[];
    let n=0;
    for(let monat=0;monat<3;monat++){
      for(const po of prof.posten){liste.push({t:monat*30+po[3],amount:po[0],cp:po[1],zweck:po[2]});}
    }
    for(const po of prof.einmal)liste.push({t:po[3],amount:po[0],cp:po[1],zweck:po[2]});
    liste.sort((a,b)=>a.t-b.t); /* aufsteigende Rücktage = absteigendes Datum */
    let saldo=prof.start;
    const rows=liste.map(e=>{
      const r={id:'demo-tx-'+idx+'-'+(++n),bookingDate:iso(e.t),valueDate:iso(e.t),amount:e.amount,
        currency:'EUR',counterparty:e.cp,counterpartyIban:'',purpose:e.zweck,
        balanceAfter:Math.round(saldo*100)/100,dedupeHash:'demo-h-'+idx+'-'+n,hibiscusId:'',imported:false};
      saldo=Math.round((saldo-e.amount)*100)/100;
      return r;
    });
    const nachname=String(fall.label||'').split(',')[0].trim()||('Fall '+(idx+1));
    accounts.push({id:'demo-bk-'+idx,iban:iban,bic:'GENODEM1MST',name:'Betreuungskonto '+nachname,
      holder:String(fall.label||''),enabled:true,saldo:prof.start,saldoDate:iso(0),currency:'EUR',
      caseId:fall.id,caseLabel:fall.label,assignmentMode:'auto',assignmentSource:'automatic',
      manualCaseId:null,automaticCaseId:fall.id,automaticCaseLabel:fall.label,
      assignmentUpdatedAt:null,assignmentUpdatedByName:null,canChangeAssignment:true,
      transactionCount:rows.length,unimportedCount:rows.length,
      transactionFrom:rows.length?rows[rows.length-1].bookingDate:'',transactionTo:rows.length?rows[0].bookingDate:''});
    txs[iban]=rows;map[iban]={caseId:fall.id,label:fall.label,source:'automatic'};
    idx++;
  }
  const wer=(window.__currentUser&&(window.__currentUser.displayName||window.__currentUser.username))||'Demo';
  const konto=(re)=>{const a=accounts.find(x=>re.test(String(x.caseLabel||'')));return a?a.iban:(accounts[0]?accounts[0].iban:'');};
  const fallId=(re)=>{const a=accounts.find(x=>re.test(String(x.caseLabel||'')));return a?a.caseId:null;};
  const naechsterMonatserster=(()=>{const d=new Date(heute);d.setDate(1);d.setMonth(d.getMonth()+1);return d.toISOString().slice(0,10);})();
  const fertig={accounts:accounts,txs:txs,map:map,nextId:1000,
    orders:accounts.length?[
      {id:'demo-o1',caseId:fallId(/Rothenberg/),source:'banking',sourceRef:'',kontoIban:konto(/Rothenberg/),empfaengerName:'Apotheke am Markt',empfaengerIban:'DE02120300000000202051',empfaengerBic:'',betragCents:4150,zweck:'Sammelrechnung Zuzahlungen Quartal',termin:'',endToEndId:'',status:'entwurf',statusDetail:'',hibiscusAuftragId:null,matchedTxId:null,createdByName:wer,createdAt:new Date(heute-86400000).toISOString(),approvedByName:null,approvedAt:null,submittedAt:null},
      {id:'demo-o2',caseId:fallId(/Weidmann/),source:'banking',sourceRef:'',kontoIban:konto(/Weidmann/),empfaengerName:'Optik Sehklar',empfaengerIban:'DE02500105170137075030',empfaengerBic:'',betragCents:12900,zweck:'Rechnung neue Brille, Eigenanteil',termin:'',endToEndId:'',status:'freigegeben',statusDetail:'',hibiscusAuftragId:null,matchedTxId:null,createdByName:wer,createdAt:new Date(heute-172800000).toISOString(),approvedByName:wer,approvedAt:new Date(heute-86400000).toISOString(),submittedAt:null}
    ]:[],
    recurring:accounts.length?[
      {id:'demo-r1',caseId:fallId(/Nowak/),kontoIban:konto(/Nowak/),empfaengerName:'Wohnbau Musterstadt eG',empfaengerIban:'DE02100500000054540402',empfaengerBic:'',betragCents:61200,zweck:'Miete',intervall:'monatlich',ausfuehrungstag:1,startDate:iso(90),endDate:null,nextDue:naechsterMonatserster,aktiv:true,notiz:''}
    ]:[],
    config:{url:'https://hibiscus.betreuungsbuero-mustermensch.de:8080/xmlrpc/',hasPassword:true,allowSelfSigned:true,syncEnabled:true,syncIntervalMin:60,lastSyncAt:new Date(heute-3600000).toISOString(),lastSyncStatus:'ok',accountCount:accounts.length}};
  if(reg.length)bkDemo=fertig; /* erst puffern, wenn die Fallliste da ist */
  return fertig;
}
window.__bankDemoApi=async function(method,url,body){
  if(!window.__demoModus)return undefined;
  method=String(method||'GET').toUpperCase();
  const u=String(url||''),qi=u.indexOf('?'),pfad=qi<0?u:u.slice(0,qi),q={};
  if(qi>=0)u.slice(qi+1).split('&').forEach(t=>{const e=t.split('=');q[decodeURIComponent(e[0])]=decodeURIComponent(e[1]||'');});
  if(pfad!=='/api/cases'&&pfad.indexOf('/api/bank/')!==0)return undefined;
  const st=bkDemoStore();
  const wer=(window.__currentUser&&(window.__currentUser.displayName||window.__currentUser.username))||'Demo';
  if(pfad==='/api/cases')return {cases:(Array.isArray(window.caseRegistry)?window.caseRegistry:[]).map(r=>({id:r.id,label:r.label}))};
  if(pfad==='/api/bank/accounts'&&method==='GET')return {accounts:st.accounts,assignableCases:st.accounts.map(a=>({id:a.caseId,label:a.caseLabel}))};
  if(pfad==='/api/bank/iban-case-map')return {map:st.map};
  if(pfad==='/api/bank/config'&&method==='GET')return Object.assign({},st.config,{accountCount:st.accounts.length});
  if(pfad==='/api/bank/config'&&method==='PUT'){Object.assign(st.config,{url:(body&&body.url)||st.config.url});return {ok:true};}
  if(pfad==='/api/bank/test')return {ok:true,konten:st.accounts.length,url:st.config.url};
  if(pfad==='/api/bank/accounts/refresh')return {ok:true,konten:st.accounts.length};
  if(pfad==='/api/bank/sync')return {ok:true,neu:0};
  if(pfad==='/api/bank/import-file'){const ib=String((body&&body.iban)||(st.accounts[0]&&st.accounts[0].iban)||'');return {ok:true,format:'csv',iban:ib,neu:0,uebersprungen:0};}
  if(pfad==='/api/bank/transactions'){
    const iban=String(q.iban||'').replace(/\s+/g,'').toUpperCase();
    let rows=(st.txs[iban]||[]).slice();
    const from=String(q.from||'').slice(0,10),to=String(q.to||'').slice(0,10),such=String(q.q||'').trim().toLowerCase();
    if(from)rows=rows.filter(r=>r.bookingDate>=from);
    if(to)rows=rows.filter(r=>r.bookingDate<=to);
    if(such)rows=rows.filter(r=>String(r.counterparty||'').toLowerCase().includes(such)||String(r.purpose||'').toLowerCase().includes(such));
    const gesamt=rows.length,limit=Math.max(1,Math.min(2000,parseInt(q.limit,10)||800));
    const teil=rows.slice(0,limit),gekappt=teil.length<gesamt;
    return {transactions:teil,gesamt:gesamt,geliefert:teil.length,limit:limit,limitMax:2000,gekappt:gekappt,scanGekappt:false,
      hinweis:gekappt?('Es wurden '+teil.length+' von '+gesamt+' Umsätzen geliefert.'):''};
  }
  if(pfad==='/api/bank/orders'&&method==='GET')return {orders:st.orders};
  if(pfad==='/api/bank/orders'&&method==='POST'){
    const b=body||{};
    const fehlt=!b.kontoIban?'Auftraggeber-Konto fehlt.':(!String(b.empfaengerName||'').trim()?'Empfängername fehlt.':(!(Math.round(Number(b.betragCents))>0)?'Der Betrag muss größer als 0 sein.':(!String(b.zweck||'').trim()?'Verwendungszweck fehlt.':null)));
    if(fehlt)throw new Error(fehlt);
    const ki=String(b.kontoIban||'').replace(/\s+/g,'').toUpperCase();
    const o={id:'demo-o'+(st.nextId++),caseId:(st.map[ki]||{}).caseId||null,source:b.source||'banking',sourceRef:String(b.sourceRef||''),kontoIban:b.kontoIban,empfaengerName:b.empfaengerName,empfaengerIban:b.empfaengerIban||'',empfaengerBic:b.empfaengerBic||'',betragCents:Math.round(Number(b.betragCents)),zweck:b.zweck,termin:b.termin||'',endToEndId:'',status:'entwurf',statusDetail:'',hibiscusAuftragId:null,matchedTxId:null,createdByName:wer,createdAt:new Date().toISOString(),approvedByName:null,approvedAt:null,submittedAt:null};
    st.orders.unshift(o);return {order:o};
  }
  let m=pfad.match(/^\/api\/bank\/orders\/([^/]+)\/(approve|cancel|submit)$/);
  if(m&&method==='POST'){
    const o=st.orders.find(x=>x.id===m[1]);if(!o)throw new Error('Auftrag nicht gefunden.');
    if(m[2]==='approve'){o.status='freigegeben';o.approvedByName=wer;o.approvedAt=new Date().toISOString();}
    else if(m[2]==='cancel'){o.status='storniert';}
    else {o.status='eingereicht';o.statusDetail='Vorführbetrieb - kein echter Bankauftrag';o.submittedAt=new Date().toISOString();}
    return {order:o};
  }
  if(pfad==='/api/bank/orders/submit-batch'){
    (body&&body.ids||[]).forEach(id=>{const o=st.orders.find(x=>x.id===id);if(o&&o.status==='freigegeben'){o.status='eingereicht';o.statusDetail='Vorführbetrieb - kein echter Bankauftrag';o.submittedAt=new Date().toISOString();}});
    return {ok:true};
  }
  m=pfad.match(/^\/api\/bank\/orders\/([^/]+)$/);
  if(m&&method==='PUT'){const o=st.orders.find(x=>x.id===m[1]);if(!o)throw new Error('Auftrag nicht gefunden.');Object.assign(o,body||{});return {order:o};}
  if(m&&method==='DELETE'){st.orders=st.orders.filter(x=>x.id!==m[1]);return {ok:true};}
  if(pfad==='/api/bank/recurring'&&method==='GET')return {recurring:st.recurring};
  if(pfad==='/api/bank/recurring'&&method==='POST'){
    const b=body||{},ki=String(b.kontoIban||'').replace(/\s+/g,'').toUpperCase();
    const r={id:'demo-r'+(st.nextId++),caseId:(st.map[ki]||{}).caseId||null,kontoIban:b.kontoIban||'',empfaengerName:b.empfaengerName||'',empfaengerIban:b.empfaengerIban||'',empfaengerBic:b.empfaengerBic||'',betragCents:Math.round(Number(b.betragCents))||0,zweck:b.zweck||'',intervall:b.intervall||'monatlich',ausfuehrungstag:Number(b.ausfuehrungstag)||1,startDate:b.startDate||new Date().toISOString().slice(0,10),endDate:b.endDate||null,nextDue:b.startDate||new Date().toISOString().slice(0,10),aktiv:true,notiz:b.notiz||''};
    st.recurring.push(r);return {recurring:r};
  }
  m=pfad.match(/^\/api\/bank\/recurring\/([^/]+)$/);
  if(m&&method==='PUT'){const r=st.recurring.find(x=>x.id===m[1]);if(!r)throw new Error('Intervall-Zahlung nicht gefunden.');if(body&&'aktiv' in body)r.aktiv=body.aktiv===true||body.aktiv==='true';return {recurring:r};}
  if(m&&method==='DELETE'){st.recurring=st.recurring.filter(x=>x.id!==m[1]);return {ok:true};}
  if(pfad==='/api/bank/recurring/run')return {ok:true,erzeugt:0};
  m=pfad.match(/^\/api\/bank\/accounts\/([^/]+)\/case$/);
  if(m&&method==='PUT'){
    const a=st.accounts.find(x=>String(x.id)===decodeURIComponent(m[1]));if(!a)throw new Error('Konto nicht gefunden.');
    const manuell=(body&&body.mode)==='manual';
    a.assignmentMode=manuell?'manual':'auto';a.manualCaseId=manuell?(body.caseId||null):null;
    a.caseId=manuell?(body.caseId||null):a.automaticCaseId;
    a.caseLabel=manuell?((st.accounts.find(x=>x.caseId===body.caseId)||{}).caseLabel||(body.caseId?String(body.caseId):null)):a.automaticCaseLabel;
    a.assignmentSource=manuell?'manual':'automatic';a.assignmentUpdatedAt=new Date().toISOString();a.assignmentUpdatedByName=wer;
    const ki=String(a.iban||'').replace(/\s+/g,'').toUpperCase();
    if(a.caseId)st.map[ki]={caseId:a.caseId,label:a.caseLabel||'',source:a.assignmentSource};else delete st.map[ki];
    return {ok:true,accountId:a.id,assignmentMode:a.assignmentMode,caseId:a.caseId,caseLabel:a.caseLabel,assignmentSource:a.assignmentSource};
  }
  m=pfad.match(/^\/api\/bank\/accounts\/([^/]+)$/);
  if(m&&method==='PUT'){const a=st.accounts.find(x=>String(x.id)===decodeURIComponent(m[1]));if(a&&body&&'enabled' in body)a.enabled=!!body.enabled;return {ok:true};}
  return {ok:true}; /* unbekannter Bank-Weg: wohlwollend bestätigen statt 403 aus dem Server */
};
async function api(method,url,body){
  if(window.__demoModus){const demo=await window.__bankDemoApi(method,url,body);if(demo!==undefined)return demo;}
  const res=await fetch(url,{method,credentials:'same-origin',
    headers:body!==undefined?{'Content-Type':'application/json'}:undefined,
    body:body===undefined?undefined:JSON.stringify(body)}).catch(e=>{if(bmMobile()&&BM.busy)BM.error=String(e.message||e);throw e});
  let data=null;try{data=await res.json()}catch(_e){}
  if(!res.ok){const message=(data&&data.error)||('Serverfehler ('+res.status+')');if(bmMobile()&&BM.busy)BM.error=message;throw new Error(message)}
  return data||{};
}
function darfZahlen(){
  try{
    const u=window.__currentUser;
    if(!u)return false;
    if(u.isAdmin)return true;
    if(typeof permissionValue==='function')return permissionValue(u,'initiatePayments')===true;
    const zweig=(u.permissions&&u.permissions[window.__appMode==='local'?'local':'online'])||{};
    return zweig.initiatePayments===true;
  }catch(_e){return false}
}
function darfVerwalten(){
  try{
    const u=window.__currentUser;
    if(!u)return false;
    if(u.isAdmin)return true;
    if(typeof permissionValue==='function')return permissionValue(u,'manageBankConnections')===true;
    const zweig=(u.permissions&&u.permissions[window.__appMode==='local'?'local':'online'])||{};
    return zweig.manageBankConnections===true;
  }catch(_e){return false}
}
function fallIbans(){
  /* Eine manuelle Kontozuordnung lebt am Serverkonto und muss deshalb auch ohne IBAN im
     Stammdaten-Blob als Fallkonto erscheinen. Die drei Quellen werden nach IBAN vereinigt:
     lokale Stammdaten, serverseitige IBAN-Landkarte und wirksame Konto-Fall-Zuordnung. */
  const alle=alleFaelleAktiv();
  const zielId=alle?'':String(S.caseSel||(window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'');
  const aktiveIds=new Set((S.caseList||[]).map(f=>String((f&&f.id)||'')).filter(Boolean));
  const out=new Map();
  const add=e=>{
    const iban=normIban(e&&e.iban);
    if(!iban||!ibanOk(iban))return;
    const alt=out.get(iban)||{iban:iban,label:'Konto',holder:'',bank:'',hx:null,caseId:'',caseLabel:''};
    out.set(iban,{
      iban:iban,
      label:String((e&&e.label)||alt.label||'Konto'),
      holder:String((e&&e.holder)||alt.holder||''),
      bank:String((e&&e.bank)||alt.bank||''),
      hx:(e&&e.hx)||alt.hx||null,
      caseId:String((e&&e.caseId)||alt.caseId||''),
      caseLabel:String((e&&e.caseLabel)||alt.caseLabel||fallLabel((e&&e.caseId)||alt.caseId)||'')
    });
  };
  if(S.officeMode){
    for(const a of S.accounts){
      if(a&& !String(a.caseId||''))add({
        iban:a.iban,label:a.name||'Bürokonto',holder:a.holder||'',bank:a.name||'',hx:a,
        caseId:'',caseLabel:'Büro / nicht zugeordnet'
      });
    }
    return Array.from(out.values());
  }
  if(!S.caseSel){
    const banks=(window.state&&window.state.caseData&&Array.isArray(window.state.caseData.banks))?window.state.caseData.banks:[];
    banks.forEach(b=>add({
      iban:b&&b.iban,
      label:String((b&&(b.type||b.institution))||'Konto'),
      holder:String((b&&b.accountHolder)||''),
      bank:String((b&&(b.institution||b.bankName))||''),
      caseId:zielId,caseLabel:aktivFallLabel()
    }));
  }
  if(alle){
    for(const [iban,hit] of Object.entries(S.caseMap)){
      if(hit&&hit.caseId&&(!aktiveIds.size||aktiveIds.has(String(hit.caseId))))add({
        iban:iban,label:'Konto',caseId:hit.caseId,caseLabel:hit.label||fallLabel(hit.caseId)
      });
    }
    for(const a of S.accounts){
      if(a&&a.caseId&&(!aktiveIds.size||aktiveIds.has(String(a.caseId))))add({
        iban:a.iban,label:a.name||'Konto',holder:a.holder||'',bank:a.name||'',hx:a,
        caseId:a.caseId,caseLabel:a.caseLabel||fallLabel(a.caseId)
      });
    }
  }
  if(zielId){
    for(const [iban,hit] of Object.entries(S.caseMap)){
      if(hit&&String(hit.caseId)===zielId)add({
        iban:iban,label:'Konto',caseId:hit.caseId,caseLabel:hit.label||fallLabel(hit.caseId)
      });
    }
    for(const a of S.accounts){
      if(a&&String(a.caseId||'')===zielId)add({
        iban:a.iban,label:a.name||'Konto',holder:a.holder||'',bank:a.name||'',hx:a,
        caseId:a.caseId,caseLabel:a.caseLabel||fallLabel(a.caseId)
      });
    }
  }
  return Array.from(out.values());
}
/* Name des GEOEFFNETEN Falls - der Wechsler zeigte nur „Geöffneter Fall", was bei mehreren
   Fenstern/Fällen keine Orientierung gibt (Nutzerhinweis 2026-07-26). Quelle wie fallAuswahl:
   die Server-Fallliste, die ohnehin schon geladen ist. */
function aktivFallLabel(){
  const aktiv=String((window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'');
  const hit=(S.caseList||[]).find(f=>f&&String(f.id)===aktiv);
  return String((hit&&hit.label)||'');
}
function fallAuswahl(){
  /* Alle sichtbaren Faelle ausser dem gerade geoeffneten (der ist die Standard-Option).
     Quelle ist bewusst /api/cases und NICHT die IBAN-Landkarte: sonst fehlt der Wechsler,
     solange kein anderer Fall eine Bankverbindung hat (Nutzerfund 2026-07-26). */
  const aktiv=String((window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'');
  const m=new Map();
  for(const f of (S.caseList||[])){
    const id=String((f&&f.id)||'');
    if(!id||id===aktiv)continue;
    m.set(id,String((f&&(f.label||f.name))||id));
  }
  /* Rueckfall: liefert /api/cases nichts (z. B. Rechte/Netz), bleibt die IBAN-Landkarte. */
  if(!m.size){
    for(const hit of Object.values(S.caseMap)){
      if(!hit||String(hit.caseId)===aktiv)continue;
      m.set(String(hit.caseId),String(hit.label||hit.caseId));
    }
  }
  return Array.from(m.entries()).map(([id,label])=>({id,label})).sort((a,b)=>a.label.localeCompare(b.label,'de'));
}
function fallKonten(){
  const eigene=fallIbans();
  return eigene.map(e=>{
    const hx=e.hx||S.accounts.find(a=>normIban(a.iban)===e.iban);
    return Object.assign({},e,{hx:hx||null,verbunden:!!hx});
  });
}

/* ---------- SVG-Statistiken (reine String-Bauer, testbar) ---------- */
function bkSvgLine(points,w,h){
  w=w||560;h=h||150;
  if(!points||points.length<2)return '<svg viewBox="0 0 '+w+' '+h+'" role="img"><text x="10" y="24" fill="#7b8fa0" font-size="12">Zu wenige Daten für den Verlauf.</text></svg>';
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const minY=Math.min.apply(null,ys),maxY=Math.max.apply(null,ys);
  const pad=28,padR=12,padT=14,padB=22;
  const sx=i=>pad+(w-pad-padR)*(i/(points.length-1));
  const span=(maxY-minY)||1;
  const sy=v=>padT+(h-padT-padB)*(1-((v-minY)/span));
  let d='';points.forEach((p,i)=>{d+=(i?'L':'M')+sx(i).toFixed(1)+' '+sy(p.y).toFixed(1)+' '});
  const nullY=(minY<0&&maxY>0)?sy(0):null;
  const letzte=points[points.length-1];
  return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Saldoverlauf">'
    +'<line x1="'+pad+'" y1="'+(h-padB)+'" x2="'+(w-padR)+'" y2="'+(h-padB)+'" stroke="#dbe6ee"/>'
    +(nullY!=null?'<line x1="'+pad+'" y1="'+nullY.toFixed(1)+'" x2="'+(w-padR)+'" y2="'+nullY.toFixed(1)+'" stroke="#e8b7b7" stroke-dasharray="3 4"/>':'')
    +'<path d="'+d.trim()+' L'+sx(points.length-1).toFixed(1)+' '+(h-padB)+' L'+sx(0).toFixed(1)+' '+(h-padB)+' Z" fill="#1f6fb2" opacity="0.08"/>'
    +'<path d="'+d.trim()+'" fill="none" stroke="#1f6fb2" stroke-width="2" stroke-linejoin="round"/>'
    +'<circle cx="'+sx(points.length-1).toFixed(1)+'" cy="'+sy(letzte.y).toFixed(1)+'" r="3.4" fill="#1f6fb2"/>'
    +'<text x="'+pad+'" y="'+(h-6)+'" fill="#7b8fa0" font-size="10">'+esc(points[0].label||'')+'</text>'
    +'<text x="'+(w-padR)+'" y="'+(h-6)+'" fill="#7b8fa0" font-size="10" text-anchor="end">'+esc(letzte.label||'')+'</text>'
    +'<text x="'+(w-padR)+'" y="'+Math.max(12,sy(letzte.y)-8).toFixed(1)+'" fill="#1f4e78" font-size="11" font-weight="700" text-anchor="end">'+esc(fmtN(letzte.y))+'</text>'
    +'</svg>';
}
function bkSvgBars(monate,w,h){
  w=w||560;h=h||150;
  if(!monate||!monate.length)return '<svg viewBox="0 0 '+w+' '+h+'"><text x="10" y="24" fill="#7b8fa0" font-size="12">Keine Umsätze im Zeitraum.</text></svg>';
  const pad=30,padR=8,padT=12,padB=22;
  const max=Math.max(1,...monate.map(m=>Math.max(m.ein,m.aus)));
  const bw=(w-pad-padR)/monate.length;
  let s='';
  monate.forEach((m,i)=>{
    const x=pad+i*bw;
    const hEin=(h-padT-padB)*(m.ein/max),hAus=(h-padT-padB)*(m.aus/max);
    s+='<rect x="'+(x+bw*0.14).toFixed(1)+'" y="'+((h-padB)-hEin).toFixed(1)+'" width="'+(bw*0.3).toFixed(1)+'" height="'+Math.max(0.8,hEin).toFixed(1)+'" rx="2" fill="#2f9e63"/>';
    s+='<rect x="'+(x+bw*0.52).toFixed(1)+'" y="'+((h-padB)-hAus).toFixed(1)+'" width="'+(bw*0.3).toFixed(1)+'" height="'+Math.max(0.8,hAus).toFixed(1)+'" rx="2" fill="#c2584e"/>';
    s+='<text x="'+(x+bw/2).toFixed(1)+'" y="'+(h-7)+'" fill="#7b8fa0" font-size="9.5" text-anchor="middle">'+esc(m.label)+'</text>';
  });
  return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Einnahmen und Ausgaben je Monat">'
    +'<line x1="'+pad+'" y1="'+(h-padB)+'" x2="'+(w-padR)+'" y2="'+(h-padB)+'" stroke="#dbe6ee"/>'+s+'</svg>';
}
function bkSvgTop(list,w){
  w=w||560;const zh=26,pad=8;
  if(!list||!list.length)return '<svg viewBox="0 0 '+w+' 40"><text x="10" y="24" fill="#7b8fa0" font-size="12">Keine Ausgaben im Zeitraum.</text></svg>';
  const h=list.length*zh+pad*2;
  const max=Math.max(1,...list.map(e=>e.summe));
  let s='';
  list.forEach((e,i)=>{
    const y=pad+i*zh;
    const bw=(w-230)*(e.summe/max);
    s+='<text x="6" y="'+(y+16)+'" fill="#3d566b" font-size="11.5">'+esc(String(e.name).slice(0,26))+'</text>';
    s+='<rect x="180" y="'+(y+5)+'" width="'+Math.max(2,bw).toFixed(1)+'" height="13" rx="3" fill="#5a8fc0"/>';
    s+='<text x="'+(184+Math.max(2,bw)).toFixed(1)+'" y="'+(y+16)+'" fill="#1f4e78" font-size="11" font-weight="700">'+esc(fmtN(e.summe))+'</text>';
  });
  return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Größte Empfänger">'+s+'</svg>';
}
function monatsDaten(txns){
  const map=new Map();
  const jetzt=new Date();
  const z=zeitraumDef();
  let anzahl=z.monate||1;
  if(z.wert==='1m'){
    const von=zeitraumVon();
    anzahl=(jetzt.getFullYear()-von.getFullYear())*12+jetzt.getMonth()-von.getMonth()+1;
  }else if(z.tage){
    const von=zeitraumVon();
    anzahl=(jetzt.getFullYear()-von.getFullYear())*12+jetzt.getMonth()-von.getMonth()+1;
  }
  for(let i=anzahl-1;i>=0;i--){
    const d=new Date(jetzt.getFullYear(),jetzt.getMonth()-i,1);
    map.set(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),{label:String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getFullYear()).slice(2),ein:0,aus:0});
  }
  for(const t of txns){
    const k=String(t.bookingDate||'').slice(0,7);
    if(!map.has(k))continue;
    const m=map.get(k);
    if(t.amount>=0)m.ein+=t.amount;else m.aus+=-t.amount;
  }
  return Array.from(map.values());
}
function topEmpfaenger(txns){
  const map=new Map();
  for(const t of txns){
    if(t.amount>=0)continue;
    const name=(t.counterparty||'').trim()||'(ohne Name)';
    map.set(name,(map.get(name)||0)+(-t.amount));
  }
  return Array.from(map.entries()).map(([name,summe])=>({name,summe})).sort((a,b)=>b.summe-a.summe).slice(0,6);
}
function saldoPunkte(txns,endSaldo){
  /* Rueckwaerts vom aktuellen Saldo, falls balance_after fehlt. */
  const sorted=txns.slice().sort((a,b)=>String(a.bookingDate).localeCompare(String(b.bookingDate)));
  if(!sorted.length)return [];
  let punkte=[];
  const mitSaldo=sorted.filter(t=>t.balanceAfter!=null);
  if(mitSaldo.length>=2){
    punkte=mitSaldo.map(t=>({x:t.bookingDate,y:Number(t.balanceAfter),label:fmtDat(t.bookingDate).slice(0,6)}));
  }else{
    let s=Number(endSaldo)||0;
    const rueck=[];
    for(let i=sorted.length-1;i>=0;i--){rueck.push({x:sorted[i].bookingDate,y:s,label:fmtDat(sorted[i].bookingDate).slice(0,6)});s-=Number(sorted[i].amount)||0}
    punkte=rueck.reverse();
  }
  if(punkte.length>60){const step=Math.ceil(punkte.length/60);punkte=punkte.filter((_,i)=>i%step===0||i===punkte.length-1)}
  return punkte;
}

/* ---------- Laden ---------- */
/* V212: `leise` laedt ohne die Ladeanzeige. Gedacht fuer den Reiterwechsel, wenn die Daten
   schon im Speicher stehen - dann wird sofort gezeichnet und nur nachgezogen. Alle
   bestehenden Aufrufe rufen weiter ohne Argument und verhalten sich unveraendert. */
let bankLoadSequence=0;
async function ladeAlles(leise){
  const seq=++bankLoadSequence,scope=bmScope(),current=()=>seq===bankLoadSequence&&scope===bmScope();
  S.fehler='';
  if(!leise||BM.loadedScope!==scope){S.lade=true;zeichne()}
  try{
    const [acc,ord,rec,map,faelle]=await Promise.all([
      api('GET','/api/bank/accounts'),api('GET','/api/bank/orders'),api('GET','/api/bank/recurring'),
      api('GET','/api/bank/iban-case-map').catch(e=>({map:{},loadError:String(e.message||e)})),api('GET','/api/cases').catch(e=>({cases:[],loadError:String(e.message||e)}))
    ]);
    if(!current())return;
    Object.assign(S,{accounts:acc.accounts||[],orders:ord.orders||[],recurring:rec.recurring||[],caseMap:map.map||{},caseList:(faelle.cases||[]).filter(f=>f&&!f.archived),scopeWarning:map.loadError||faelle.loadError?'Fallzuordnungen konnten nicht vollständig geladen werden. '+(map.loadError||faelle.loadError):''});
    const konten=fallKonten(),vonIso=datumIsoLokal(zeitraumVon()),txns={},gekappt={},errors={};
    if(S.kontoFilter&&!konten.some(k=>k.iban===S.kontoFilter))S.kontoFilter='';
    await Promise.all(konten.filter(k=>k.verbunden).map(async k=>{
      try{
        const r=await api('GET','/api/bank/transactions?iban='+encodeURIComponent(k.iban)+'&from='+vonIso+'&limit=2000');
        txns[k.iban]=r.transactions||[];
        if(r.gekappt)gekappt[k.iban]={gesamt:Number(r.gesamt)||0,geliefert:Number(r.geliefert)||(r.transactions||[]).length,hinweis:String(r.hinweis||'')};
      }catch(e){errors[k.iban]=(k.hx?.name||k.label||k.iban)+': '+String(e.message||e)}
    }));
    if(!current())return;
    Object.assign(S,{txns,txnGekappt:gekappt,txnErrors:errors});BM.loadedScope=scope;
  }catch(e){if(!current())return;S.fehler=String(e.message||e)}
  if(!current())return;
  S.lade=false;zeichne();indikator();
}

/* ---------- Ansicht ---------- */
/* V1.59.2 (Rechenkern-Audit B5): Meldung des Servers (gesamt/geliefert/gekappt) je Konto. */
function gekapptHinweisHTML(){
  const liste=Object.keys(S.txnGekappt||{});
  if(!liste.length)return '';
  const teile=liste.map(function(iban){
    const k=(fallKonten().find(function(x){return x.iban===iban})||{});
    const g=S.txnGekappt[iban]||{};
    return esc(((k.hx&&k.hx.name)||k.label||iban)+': '+(g.geliefert||0)+' von '+(g.gesamt||0)+' Umsätzen');
  });
  return '<div class="bk2-err">Die Umsatzliste ist unvollständig – der Server liefert höchstens 2000 Umsätze je Konto und Abruf ('+teile.join(' · ')+'). Summen und Auswertungen aus dieser Ansicht sind daher unvollständig; bitte den Zeitraum eingrenzen.</div>';
}
function sichtTxns(){
  let alle=[];
  for(const k of fallKonten()){
    if(S.kontoFilter&&k.iban!==S.kontoFilter)continue;
    const kontoName=(k.hx&&k.hx.name)||k.label||'Konto';
    alle=alle.concat((S.txns[k.iban]||[]).map(t=>Object.assign({
      _kontoIban:k.iban,_kontoName:kontoName,_caseId:k.caseId||'',
      _caseLabel:k.caseLabel||fallLabel(k.caseId)
    },t)));
  }
  if(S.suchtext){
    const q=S.suchtext.toLowerCase();
    alle=alle.filter(t=>(t.counterparty||'').toLowerCase().includes(q)
      ||(t.purpose||'').toLowerCase().includes(q)
      ||(t._caseLabel||'').toLowerCase().includes(q)
      ||(t._kontoName||'').toLowerCase().includes(q));
  }
  if(bmVisible()&&BM.direction!=='all')alle=alle.filter(t=>BM.direction==='in'?Number(t.amount)>=0:Number(t.amount)<0);
  return alle.sort((a,b)=>String(b.bookingDate).localeCompare(String(a.bookingDate)));
}
function fallOrders(){
  const ibans=new Set(fallIbans().map(b=>b.iban));
  return S.orders.filter(o=>ibans.has(normIban(o.kontoIban))
    &&(!S.kontoFilter||normIban(o.kontoIban)===normIban(S.kontoFilter))
    &&(!bmVisible()||bmMatch(o)&&(BM.status==='all'||o.status===BM.status)));
}
function fallRecurring(){
  const ibans=new Set(fallIbans().map(b=>b.iban));
  return S.recurring.filter(r=>ibans.has(normIban(r.kontoIban))
    &&(!S.kontoFilter||normIban(r.kontoIban)===normIban(S.kontoFilter))
    &&(!bmVisible()||bmMatch(r)&&(BM.recStatus==='all'||(BM.recStatus==='active')===!!r.aktiv)));
}
function kontoOptionen(sel){
  return fallKonten().filter(k=>k.verbunden).map(k=>'<option value="'+att(k.iban)+'"'+(normIban(sel)===k.iban?' selected':'')+'>'
    +esc((k.hx&&k.hx.name)||k.label)+' · '+esc(fmtIban(k.iban).slice(0,14))+'…'
    +(alleFaelleAktiv()?(' · '+esc(k.caseLabel||fallLabel(k.caseId))):'')+'</option>').join('');
}
function kartenHTML(){
  const konten=fallKonten();
  if(!konten.length)return '<div class="bk2-empty">'+(S.officeMode
    ?'Es sind noch keine Bürokonten zugeordnet. Ordne ein Hibiscus-Konto unter Einstellungen → Banking dem Büro zu.'
    :'Diesem Fall sind keine Bankkonten zugeordnet. Hinterlege eine IBAN in den Fall-Stammdaten oder ordne ein Hibiscus-Konto unter Einstellungen → Banking manuell zu.')+'</div>';
  return '<div class="bk2-cards">'+konten.map(k=>{
    if(!k.verbunden)return '<div class="bk2-card off"><div class="nm"><span class="bk2-dot"></span><span>'+esc(k.label)+'</span></div>'
      +'<div class="ib">'+esc(fmtIban(k.iban))+'</div><div class="sub">'
      +(alleFaelleAktiv()?('Fall: '+esc(k.caseLabel||fallLabel(k.caseId))+' · '):'')
      +'Nicht im Banking verbunden - in Hibiscus einrichten, dann „Konten aktualisieren" (Einstellungen → Banking).</div></div>';
    const a=k.hx;
    const cls=(a.saldo!=null&&a.saldo<0)?'neg':'pos';
    const punkte=saldoPunkte(S.txns[k.iban]||[],a.saldo);
    const spark=punkte.length>=2?bkSvgLine(punkte,240,54):'';
    return '<div class="bk2-card"><div class="nm"><span class="bk2-dot on"></span><span>'+esc(a.name||k.label)+'</span></div>'
      +'<div class="ib">'+esc(fmtIban(k.iban))+'</div>'
      +'<div class="sal '+cls+'">'+(a.saldo==null?'–':esc(fmtN(a.saldo)))+'</div>'
      +'<div class="sub">'+(alleFaelleAktiv()?('Fall: '+esc(k.caseLabel||fallLabel(k.caseId))+' · '):'')
      +'Stand '+esc(fmtDat(a.saldoDate)||'unbekannt')+'</div>'
      +(spark?'<div class="bk2-chart">'+spark+'</div>':'')
      +'</div>';
  }).join('')+'</div>';
}
function chartsHTML(){
  const txns=sichtTxns();
  const kSel=S.kontoFilter||((fallKonten().find(k=>k.verbunden)||{}).iban||'');
  const einKonto=fallKonten().find(k=>k.iban===(S.kontoFilter||kSel));
  const punkte=einKonto&&einKonto.verbunden?saldoPunkte(S.txns[einKonto.iban]||[],einKonto.hx?einKonto.hx.saldo:0):[];
  return '<div class="bk2-charts" id="bkStatsCharts">'
    +'<div class="bk2-panel bk2-chart"><div class="bk2-panel-t">Saldoverlauf'+(einKonto?(' · '+esc((einKonto.hx&&einKonto.hx.name)||einKonto.label)):'')+'</div>'+bkSvgLine(punkte)+'</div>'
    +'<div class="bk2-panel bk2-chart"><div class="bk2-panel-t">Einnahmen / Ausgaben je Monat</div>'+bkSvgBars(monatsDaten(txns))
    +'<div class="bk2-legend"><span><i style="background:#2f9e63"></i>Einnahmen</span><span><i style="background:#c2584e"></i>Ausgaben</span></div></div>'
    +'<div class="bk2-panel bk2-chart"><div class="bk2-panel-t">Größte Empfänger (Ausgaben)</div>'+bkSvgTop(topEmpfaenger(txns))+'</div>'
    +'</div>';
}
function umsatzErgebnisHTML(){
  const txns=sichtTxns().slice(0,400);
  const gesammelt=alleFaelleAktiv();
  const zeilen=txns.map(t=>'<tr><td>'+esc(fmtDat(t.bookingDate))+'</td>'
    +(gesammelt?'<td>'+esc(t._caseLabel||fallLabel(t._caseId))+'</td>':'')
    +'<td><div>'+esc(t.counterparty||'–')+'</div><div class="bk2-zweck">'+esc(String(t.purpose||'').slice(0,120))+'</div></td>'
    +'<td class="amt '+(t.amount<0?'neg':'pos')+'">'+esc(fmtN(t.amount))+'</td>'
    +'<td class="amt">'+(t.balanceAfter==null?'':esc(fmtN(t.balanceAfter)))+'</td>'
    +'<td>'+(!S.officeMode&&t.id?'<button type="button" class="bk2-btn" style="padding:3px 8px;font-size:11px" onclick="window.__bank.toHandkasse(\''+att(t.id)+'\')" title="Als Handkassen-Buchung in den '+(gesammelt?'zugehörigen':'angezeigten')+' Fall übernehmen">→ HK</button>':'')+'</td></tr>').join('');
  return txns.length?'<div class="bk2-scroll"><table class="bk2-tab"><thead><tr><th style="width:82px">Datum</th>'
    +(gesammelt?'<th style="width:170px">Fall</th>':'')
    +'<th>Empfänger / Verwendungszweck</th><th style="width:110px;text-align:right">Betrag</th><th style="width:110px;text-align:right">Saldo</th><th style="width:58px"></th></tr></thead><tbody>'+zeilen+'</tbody></table></div>'
    :'<div class="bk2-empty">Keine Umsätze im gewählten Zeitraum. Über „Jetzt abrufen" in den Banking-Einstellungen werden die Konten synchronisiert.</div>';
}
function umsatzExportName(ext){
  const id=S.officeMode
    ?(ext==='pdf'?'officeBankingUmsaetzePdf':'officeBankingUmsaetzeCsv')
    :(ext==='pdf'?'bankingUmsaetzePdf':'bankingUmsaetzeCsv');
  const vars={NAME:bankExportFallName(),KONTO:bankExportKontoName()};
  try{
    if(typeof window.__fnTplName==='function'){
      const n=window.__fnTplName(id,vars);
      if(n)return n+'.'+ext;
    }
  }catch(_e){}
  const d=new Date(),z=n=>String(n).padStart(2,'0');
  const basis=z(d.getFullYear()%100)+z(d.getMonth()+1)+z(d.getDate())+' '+z(d.getHours())+z(d.getMinutes())
    +' '+vars.NAME+' '+vars.KONTO+' Umsatzübersicht';
  return basis.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()+'.'+ext;
}
function bankExportFallName(){
  if(S.officeMode)return 'Büro';
  if(alleFaelleAktiv())return 'Alle Fälle';
  const fremd=S.caseSel&&(S.caseList.find(f=>String(f.id)===String(S.caseSel))||{});
  const label=String((fremd&&fremd.label)||aktivFallLabel()||'Fall').trim();
  const teile=/^([^,]+),\s*(.+)$/.exec(label);
  return teile?(teile[2]+' '+teile[1]):label;
}
function bankExportKontoName(){
  if(!S.kontoFilter)return 'Alle Konten';
  const k=fallKonten().find(x=>normIban(x.iban)===normIban(S.kontoFilter))||{};
  return String((k.hx&&k.hx.name)||k.label||fmtIban(S.kontoFilter)||'Konto');
}
async function bankOfficeCompanyName(){
  let profile=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||null;
  try{
    if(window.__officeProfile&&typeof window.__officeProfile.fetchProfile==='function'){
      profile=await window.__officeProfile.fetchProfile()||profile;
    }
  }catch(_e){}
  profile=(profile&&profile.profile)||profile||{};
  return String(profile.companyName||profile.company||profile.name||'Betreuungsbüro').trim()||'Betreuungsbüro';
}
function bankListenExportName(art,ext){
  const id=S.officeMode
    ?(art==='intervalle'
      ?(ext==='pdf'?'officeBankingIntervallePdf':'officeBankingIntervalleCsv')
      :(ext==='pdf'?'officeBankingUeberweisungenPdf':'officeBankingUeberweisungenCsv'))
    :(art==='intervalle'
      ?(ext==='pdf'?'bankingIntervallePdf':'bankingIntervalleCsv')
      :(ext==='pdf'?'bankingUeberweisungenPdf':'bankingUeberweisungenCsv'));
  const vars={NAME:bankExportFallName(),KONTO:bankExportKontoName()};
  try{
    if(typeof window.__fnTplName==='function'){
      const n=window.__fnTplName(id,vars);
      if(n)return n+'.'+ext;
    }
  }catch(_e){}
  const d=new Date(),z=n=>String(n).padStart(2,'0');
  const basis=z(d.getFullYear()%100)+z(d.getMonth()+1)+z(d.getDate())+' '+z(d.getHours())+z(d.getMinutes())
    +' '+vars.NAME+' '+vars.KONTO+' '+(art==='intervalle'?'Intervall-Überweisungen':'Überweisungen');
  return basis.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()+'.'+ext;
}
function bankKontoMeta(iban){
  const norm=normIban(iban);
  const k=fallKonten().find(x=>normIban(x.iban)===norm)
    ||S.accounts.find(x=>normIban(x.iban)===norm)||{};
  return {iban:norm,name:String((k.hx&&k.hx.name)||k.name||k.label||'Konto'),caseId:k.caseId||''};
}
function bankZeilenFall(row,meta){
  return fallLabel(row.caseId||meta.caseId)||bankExportFallName();
}
function umsatzExportDatei(inhalt,name,mime){
  const blob=inhalt instanceof Blob?inhalt:new Blob([inhalt],{type:mime});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function csvFeld(v){
  return '"'+String(v==null?'':v).replace(/"/g,'""').replace(/\r?\n/g,' ')+'"';
}
function umsatzCsv(){
  const txns=sichtTxns();
  const gesammelt=alleFaelleAktiv();
  const kopf=['Buchungstag','Valuta'].concat(gesammelt?['Fall']:[]).concat([
    'Konto','Konto-IBAN','Empfänger / Auftraggeber','Gegenkonto-IBAN',
    'Verwendungszweck','Betrag','Währung','Saldo nach Buchung']);
  const geld=v=>v==null?'':Number(v).toFixed(2).replace('.',',');
  const zeilen=txns.map(t=>[
    fmtDat(t.bookingDate),fmtDat(t.valueDate)
  ].concat(gesammelt?[t._caseLabel||fallLabel(t._caseId)]:[]).concat([
    t._kontoName,t._kontoIban,
    t.counterparty,t.counterpartyIban,t.purpose,geld(t.amount),t.currency||'EUR',
    geld(t.balanceAfter)
  ]).map(csvFeld).join(';'));
  return '\ufeff'+[kopf.map(csvFeld).join(';')].concat(zeilen).join('\r\n');
}
function bankUeberweisungenCsv(){
  const gesammelt=alleFaelleAktiv();
  const kopf=['Termin'].concat(gesammelt?['Fall']:[]).concat([
    'Konto','Konto-IBAN','Empfänger','Empfänger-IBAN','BIC','Verwendungszweck',
    'Betrag','Währung','Status','Quelle','Statusdetail','Erstellt','Aktualisiert'
  ]);
  const quelle=o=>o.source==='debt'?'Schuldenregulierung':o.source==='recurring'?'Intervall':'Manuell';
  const zeilen=fallOrders().map(o=>{
    const meta=bankKontoMeta(o.kontoIban);
    return [fmtDat(o.termin)||fmtDat(o.createdAt)]
      .concat(gesammelt?[bankZeilenFall(o,meta)]:[])
      .concat([meta.name,meta.iban,o.empfaengerName,o.empfaengerIban,o.empfaengerBic,o.zweck,
        (Number(o.betragCents||0)/100).toFixed(2).replace('.',','),'EUR',o.status,quelle(o),
        o.statusDetail||'',o.createdAt||'',o.updatedAt||''])
      .map(csvFeld).join(';');
  });
  return '\ufeff'+[kopf.map(csvFeld).join(';')].concat(zeilen).join('\r\n');
}
function bankIntervalleCsv(){
  const gesammelt=alleFaelleAktiv();
  const kopf=(gesammelt?['Fall']:[]).concat([
    'Konto','Konto-IBAN','Empfänger','Empfänger-IBAN','BIC','Verwendungszweck',
    'Betrag','Währung','Rhythmus','Ausführungstag','Beginn','Ende','Nächste Fälligkeit','Status'
  ]);
  const zeilen=fallRecurring().map(r=>{
    const meta=bankKontoMeta(r.kontoIban);
    return (gesammelt?[bankZeilenFall(r,meta)]:[])
      .concat([meta.name,meta.iban,r.empfaengerName,r.empfaengerIban,r.empfaengerBic,r.zweck,
        (Number(r.betragCents||0)/100).toFixed(2).replace('.',','),'EUR',
        bankIntervallLabel(r.intervall),BANK_SHORT_INTERVALS.has(r.intervall)?'':r.ausfuehrungstag,
        fmtDat(r.startDate),fmtDat(r.endDate),fmtDat(r.nextDue),r.aktiv?'aktiv':'pausiert'])
      .map(csvFeld).join(';');
  });
  return '\ufeff'+[kopf.map(csvFeld).join(';')].concat(zeilen).join('\r\n');
}
function pdfSicher(v){
  const s=String(v==null?'':v);
  if(typeof pdfSafeText==='function')return pdfSafeText(s);
  return s.replace(/[^\x20-\x7E\u00A0-\u00FF\u20AC]/g,' ');
}
function pdfKuerzen(text,font,size,maxWidth){
  let s=pdfSicher(text);
  if(font.widthOfTextAtSize(s,size)<=maxWidth)return s;
  while(s.length&&font.widthOfTextAtSize(s+'…',size)>maxWidth)s=s.slice(0,-1);
  return s+'…';
}
function pdfZeilen(text,font,size,maxWidth,maxLines){
  const woerter=pdfSicher(text).replace(/\s+/g,' ').trim().split(' ').filter(Boolean);
  const lines=[];let line='';
  while(woerter.length){
    const wort=woerter.shift(),probe=line?line+' '+wort:wort;
    if(font.widthOfTextAtSize(probe,size)<=maxWidth){line=probe;continue}
    if(line)lines.push(line);
    line=pdfKuerzen(wort,font,size,maxWidth);
    if(lines.length===maxLines-1&&woerter.length){line=pdfKuerzen(line+'…',font,size,maxWidth);break}
  }
  if(line)lines.push(line);
  return lines.slice(0,maxLines);
}
function bankPdfTabellenKopf(page,spalten,oben,bold,blue,light,line,W,m){
  const hoehe=24,schrift=8.2,basis=oben-16;
  page.drawRectangle({x:m,y:oben-hoehe,width:W-m*2,height:hoehe,color:light});
  page.drawLine({start:{x:m,y:oben},end:{x:W-m,y:oben},thickness:.55,color:line});
  page.drawLine({start:{x:m,y:oben-hoehe},end:{x:W-m,y:oben-hoehe},thickness:.55,color:line});
  spalten.forEach(sp=>{
    const text=pdfSicher(sp.titel);
    const x=sp.rechts!=null?sp.rechts-bold.widthOfTextAtSize(text,schrift):sp.x;
    page.drawText(text,{x:x,y:basis,size:schrift,font:bold,color:blue});
  });
  return oben-31;
}
function bankPdfZeilenflaeche(page,oben,hoehe,index,light,line,W,m){
  if(index%2===1){
    page.drawRectangle({x:m,y:oben-hoehe,width:W-m*2,height:hoehe,color:light,opacity:.45});
  }
  page.drawLine({start:{x:m,y:oben-hoehe},end:{x:W-m,y:oben-hoehe},thickness:.45,color:line});
}
function bankPdfFusszeilen(pdf,reg,firmenname,W,m,muted,line){
  const pages=pdf.getPages();
  const zeit=new Date().toLocaleString('de-DE');
  pages.forEach((page,index)=>{
    page.drawLine({start:{x:m,y:32},end:{x:W-m,y:32},thickness:.5,color:line});
    page.drawText(pdfKuerzen(firmenname,reg,7.5,360),{x:m,y:18,size:7.5,font:reg,color:muted});
    const rechts=pdfSicher('Seite '+(index+1)+' von '+pages.length+' · Erstellt am '+zeit);
    page.drawText(rechts,{x:W-m-reg.widthOfTextAtSize(rechts,7.5),y:18,size:7.5,font:reg,color:muted});
  });
}
async function umsatzPdf(){
  if(!window.PDFLib||!PDFLib.PDFDocument)throw new Error('Der lokale PDF-Baustein ist nicht geladen.');
  const txns=sichtTxns();
  if(!txns.length)throw new Error('Im gewählten Zeitraum sind keine Umsätze vorhanden.');
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const firmenname=await bankOfficeCompanyName();
  const blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.37,.45,.51);
  const line=PDFLib.rgb(.82,.87,.9),light=PDFLib.rgb(.95,.97,.98);
  const W=841.89,H=595.28,m=32;
  const betragRight=728,saldoRight=W-m,betragLeft=650;
  const rot=PDFLib.rgb(.67,.19,.17),gruen=PDFLib.rgb(.11,.45,.28);
  const mehrereFaelle=alleFaelleAktiv();
  const mehrereKonten=!S.kontoFilter&&new Set(txns.map(t=>t._kontoIban)).size>1;
  const einnahmen=txns.reduce((s,t)=>s+Math.max(0,Number(t.amount)||0),0);
  const ausgaben=txns.reduce((s,t)=>s+Math.max(0,-(Number(t.amount)||0)),0);
  const fall=S.officeMode?firmenname:mehrereFaelle?'Alle Fälle':S.caseSel
    ?String(((S.caseList.find(f=>String(f.id)===String(S.caseSel))||{}).label)||'Fall')
    :aktivFallLabel()||'Geöffneter Fall';
  const konten=Array.from(new Map(txns.map(t=>[t._kontoIban,t])).values())
    .map(t=>t._kontoName+' · '+fmtIban(t._kontoIban)).join(' | ');
  const von=fmtDat(datumIsoLokal(zeitraumVon())),bis=fmtDat(datumIsoLokal(new Date()));
  const datumX=m;
  const fallX=mehrereFaelle?92:null;
  const kontoX=mehrereKonten?(mehrereFaelle?202:92):null;
  const partnerX=mehrereFaelle?(mehrereKonten?302:225):(mehrereKonten?205:100);
  const zweckX=mehrereFaelle?(mehrereKonten?426:365):(mehrereKonten?350:285);
  const spalten=[{titel:'Datum',x:datumX}];
  if(mehrereFaelle)spalten.push({titel:'Fall',x:fallX});
  if(mehrereKonten)spalten.push({titel:'Konto',x:kontoX});
  spalten.push({titel:'Empfänger',x:partnerX},{titel:'Verwendungszweck',x:zweckX},
    {titel:'Betrag',rechts:betragRight},{titel:'Saldo',rechts:saldoRight});
  let page,y,seitenIndex=0,zeilenIndex=0;
  const neueSeite=()=>{
    seitenIndex+=1;
    page=pdf.addPage([W,H]);
    const ersteSeite=seitenIndex===1;
    page.drawText(ersteSeite?'Umsatzübersicht':'Umsatzübersicht · Fortsetzung',
      {x:m,y:H-38,size:ersteSeite?18:13,font:bold,color:blue});
    page.drawText(pdfKuerzen(fall+' · '+konten,reg,ersteSeite?9.5:8.6,W-m*2),
      {x:m,y:ersteSeite?H-57:H-54,size:ersteSeite?9.5:8.6,font:reg,color:muted});
    if(ersteSeite){
      page.drawText(pdfSicher('Zeitraum: '+von+' bis '+bis+(S.suchtext?' · Suche: „'+S.suchtext+'“':'')),
        {x:m,y:H-73,size:9,font:reg,color:muted});
      page.drawText(pdfSicher('Buchungen: '+txns.length+' · Einnahmen: '+fmtN(einnahmen)
        +' · Ausgaben: '+fmtN(ausgaben)+' · Veränderung: '+fmtN(einnahmen-ausgaben)),
        {x:m,y:H-89,size:9.2,font:bold,color:blue});
      page.drawText('Aus synchronisierten Hibiscus-Umsätzen erstellt; kein von der Bank herausgegebenes Originaldokument.',
        {x:m,y:H-105,size:8.2,font:reg,color:muted});
    }
    y=bankPdfTabellenKopf(page,spalten,ersteSeite?H-126:H-77,bold,blue,light,line,W,m);
  };
  neueSeite();
  for(const t of txns){
    const rowH=36;
    if(y-rowH<38)neueSeite();
    bankPdfZeilenflaeche(page,y,rowH,zeilenIndex,light,line,W,m);
    const hauptY=y-14;
    page.drawText(pdfSicher(fmtDat(t.bookingDate)),{x:datumX,y:hauptY,size:8.2,font:reg});
    if(mehrereFaelle)page.drawText(pdfKuerzen(t._caseLabel||fallLabel(t._caseId),reg,8.1,mehrereKonten?100:128),
      {x:fallX,y:hauptY,size:8.1,font:reg});
    if(mehrereKonten)page.drawText(pdfKuerzen(t._kontoName,reg,8.1,mehrereFaelle?90:105),
      {x:kontoX,y:hauptY,size:8.1,font:reg});
    page.drawText(pdfKuerzen(t.counterparty||'–',reg,8.2,zweckX-partnerX-10),
      {x:partnerX,y:hauptY,size:8.2,font:reg});
    pdfZeilen(t.purpose||'',reg,7.6,Math.max(105,betragLeft-zweckX-10),2).forEach((z,i)=>
      page.drawText(z,{x:zweckX,y:y-12-i*10,size:7.6,font:reg,color:muted}));
    const betrag=pdfSicher(fmtN(Number(t.amount)||0));
    page.drawText(betrag,{x:betragRight-bold.widthOfTextAtSize(betrag,8.2),y:hauptY,size:8.2,font:bold,
      color:Number(t.amount)<0?rot:gruen});
    if(t.balanceAfter!=null){
      const saldo=pdfSicher(fmtN(Number(t.balanceAfter)));
      page.drawText(saldo,{x:saldoRight-reg.widthOfTextAtSize(saldo,8.2),y:hauptY,size:8.2,font:reg});
    }
    y-=rowH;
    zeilenIndex+=1;
  }
  bankPdfFusszeilen(pdf,reg,firmenname,W,m,muted,line);
  return pdf.save({useObjectStreams:false});
}
async function bankListenPdf(art){
  if(!window.PDFLib||!PDFLib.PDFDocument)throw new Error('Der lokale PDF-Baustein ist nicht geladen.');
  const intervalle=art==='intervalle';
  const list=intervalle?fallRecurring():fallOrders();
  if(!list.length)throw new Error(intervalle
    ?'In der aktuellen Ansicht sind keine Intervall-Überweisungen vorhanden.'
    :'In der aktuellen Ansicht sind keine Überweisungen vorhanden.');
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const firmenname=await bankOfficeCompanyName();
  const blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.37,.45,.51);
  const line=PDFLib.rgb(.82,.87,.9),light=PDFLib.rgb(.95,.97,.98);
  const W=841.89,H=595.28,m=32,gesammelt=alleFaelleAktiv();
  const titel=intervalle?'Intervall-Überweisungen':'Überweisungen';
  const summe=list.reduce((s,x)=>s+(Number(x.betragCents)||0),0);
  const betragRight=intervalle?598:710;
  const statusX=intervalle?758:750;
  const kontoX=intervalle?(gesammelt?140:m):(gesammelt?210:105);
  const empfX=intervalle?(gesammelt?248:165):(gesammelt?330:230);
  const betragLeft=intervalle?536:644;
  const spalten=[];
  if(!intervalle)spalten.push({titel:'Termin',x:m});
  if(gesammelt)spalten.push({titel:'Fall',x:intervalle?m:95});
  spalten.push({titel:'Konto',x:kontoX},{titel:'Empfänger / Zweck',x:empfX},
    {titel:'Betrag',rechts:betragRight});
  if(intervalle){
    spalten.push({titel:'Rhythmus',x:610},{titel:'Nächste',x:688});
  }
  spalten.push({titel:'Status',x:statusX});
  let page,y,seitenIndex=0,zeilenIndex=0;
  const neueSeite=()=>{
    seitenIndex+=1;
    page=pdf.addPage([W,H]);
    page.drawText(pdfSicher(titel+(seitenIndex>1?' · Fortsetzung':'')),
      {x:m,y:H-38,size:seitenIndex===1?18:13,font:bold,color:blue});
    page.drawText(pdfKuerzen(bankExportFallName()+' · '+bankExportKontoName(),reg,9.5,W-m*2),
      {x:m,y:H-58,size:9.5,font:reg,color:muted});
    page.drawText(pdfSicher('Sichtbare Einträge: '+list.length+' · Summe: '+fmt(summe)),
      {x:m,y:H-76,size:9.2,font:bold,color:blue});
    y=bankPdfTabellenKopf(page,spalten,H-96,bold,blue,light,line,W,m);
  };
  neueSeite();
  for(const row of list){
    const rowH=36;
    if(y-rowH<38)neueSeite();
    bankPdfZeilenflaeche(page,y,rowH,zeilenIndex,light,line,W,m);
    const hauptY=y-14,detailY=y-25;
    const meta=bankKontoMeta(row.kontoIban);
    const status=intervalle?(row.aktiv?'aktiv':'pausiert'):String(row.status||'');
    if(intervalle){
      if(gesammelt)page.drawText(pdfKuerzen(bankZeilenFall(row,meta),reg,8.1,98),{x:m,y:hauptY,size:8.1,font:reg});
      page.drawText(pdfKuerzen(meta.name,reg,8.1,gesammelt?98:120),{x:kontoX,y:hauptY,size:8.1,font:reg});
      page.drawText(pdfKuerzen(row.empfaengerName||'–',bold,8.2,betragLeft-empfX-10),{x:empfX,y:hauptY,size:8.2,font:bold});
      page.drawText(pdfKuerzen(row.zweck||'',reg,7.5,betragLeft-empfX-10),{x:empfX,y:detailY,size:7.5,font:reg,color:muted});
      const betrag=pdfSicher(fmt(Number(row.betragCents)||0));
      page.drawText(betrag,{x:betragRight-bold.widthOfTextAtSize(betrag,8.2),y:hauptY,size:8.2,font:bold,color:PDFLib.rgb(.67,.19,.17)});
      page.drawText(pdfKuerzen(bankIntervallLabel(row.intervall),reg,8.1,72),{x:610,y:hauptY,size:8.1,font:reg});
      page.drawText(pdfSicher(fmtDat(row.nextDue)||'–'),{x:688,y:hauptY,size:8.1,font:reg});
    }else{
      page.drawText(pdfSicher(fmtDat(row.termin)||fmtDat(row.createdAt)||'–'),{x:m,y:hauptY,size:8.1,font:reg});
      if(gesammelt)page.drawText(pdfKuerzen(bankZeilenFall(row,meta),reg,8.1,103),{x:95,y:hauptY,size:8.1,font:reg});
      page.drawText(pdfKuerzen(meta.name,reg,8.1,gesammelt?102:114),{x:kontoX,y:hauptY,size:8.1,font:reg});
      page.drawText(pdfKuerzen(row.empfaengerName||'–',bold,8.2,betragLeft-empfX-10),{x:empfX,y:hauptY,size:8.2,font:bold});
      page.drawText(pdfKuerzen(row.zweck||'',reg,7.5,betragLeft-empfX-10),{x:empfX,y:detailY,size:7.5,font:reg,color:muted});
      const betrag=pdfSicher(fmt(Number(row.betragCents)||0));
      page.drawText(betrag,{x:betragRight-bold.widthOfTextAtSize(betrag,8.2),y:hauptY,size:8.2,font:bold,color:PDFLib.rgb(.67,.19,.17)});
    }
    page.drawText(pdfKuerzen(status,reg,8,W-m-statusX),{x:statusX,y:hauptY,size:8,font:reg});
    y-=rowH;
    zeilenIndex+=1;
  }
  bankPdfFusszeilen(pdf,reg,firmenname,W,m,muted,line);
  return pdf.save({useObjectStreams:false});
}
function abschnittKopf(key,titel,werkzeuge){
  const offen=S.abschnitte[key]!==false;
  return '<div class="bk2-panel-t bk2-section-head'+(offen?'':' is-collapsed')+'">'
    +'<button type="button" class="bk2-section-toggle'+(offen?' is-open':'')+'" aria-expanded="'+(offen?'true':'false')+'" onclick="window.__bank.abschnitt(\''+key+'\')">'+IC.chevron+'<span>'+esc(titel)+'</span></button>'
    +(offen&&werkzeuge?'<span class="bk2-tools">'+werkzeuge+'</span>':'')
    +'</div>';
}
function umsatzHTML(){
  const offen=S.abschnitte.umsaetze!==false;
  const werkzeuge='<input id="bkTxnSearch" type="search" placeholder="Suchen …" value="'+att(S.suchtext)+'" oninput="window.__bank.such(this.value)" style="width:170px">'
    +'<button type="button" class="bk2-btn" onclick="window.__bank.downloadUmsaetze(\'pdf\')" title="Aktuelle Umsatzübersicht als PDF herunterladen (kein Bank-Original)">'+IC.into+' PDF</button>'
    +'<button type="button" class="bk2-btn" onclick="window.__bank.downloadUmsaetze(\'csv\')" title="Aktuelle Umsätze als CSV herunterladen">'+IC.into+' CSV</button>'
    +(S.officeMode?'':'<button type="button" class="bk2-btn" onclick="window.__bank.inRechnungslegung()" title="Umsätze des gewählten Zeitraums in die Rechnungslegung übernehmen">'+IC.into+' In Rechnungslegung übernehmen</button>');
  return '<div class="bk2-panel">'
    +abschnittKopf('umsaetze','Umsätze',werkzeuge)
    +(offen?'<div id="bkTxnResults">'+umsatzErgebnisHTML()+'</div>':'')
    +'</div>';
}
function orderChip(o){
  return '<span class="bk2-chip '+esc(o.status)+'">'+esc(o.status)+'</span>';
}
function ordersHTML(){
  const kann=darfZahlen();
  const gesammelt=alleFaelleAktiv();
  const offen=S.abschnitte.ueberweisungen!==false;
  const orders=fallOrders();
  const offene=orders.filter(o=>['entwurf','freigegeben'].includes(o.status));
  const freigegeben=orders.filter(o=>o.status==='freigegeben');
  const zeilen=orders.slice(0,120).map(o=>{
    const btns=[];
    if(kann&&o.status==='entwurf')btns.push('<button type="button" class="bk2-iconbtn" title="Freigeben" onclick="window.__bank.freigeben(\''+att(o.id)+'\')">'+IC.check+'</button>');
    if(kann&&o.status==='freigegeben')btns.push('<button type="button" class="bk2-iconbtn" title="Bei Hibiscus einreichen" onclick="window.__bank.einreichen(\''+att(o.id)+'\')">'+IC.send+'</button>');
    if(kann&&['entwurf','freigegeben'].includes(o.status))btns.push('<button type="button" class="bk2-iconbtn" title="Stornieren" onclick="window.__bank.stornieren(\''+att(o.id)+'\')">'+IC.x+'</button>');
    if(kann&&['entwurf','storniert'].includes(o.status))btns.push('<button type="button" class="bk2-iconbtn" title="Löschen" onclick="window.__bank.loeschen(\''+att(o.id)+'\')">'+IC.trash+'</button>');
    btns.push('<button type="button" class="bk2-iconbtn" title="Giro-QR-Code (zum Abfotografieren in der Banking-App)" onclick="window.__bank.qr(\''+att(o.id)+'\')">'+IC.qr+'</button>');
    const quelle=o.source==='debt'?'Schuldenregulierung':o.source==='recurring'?'Intervall':'';
    return '<tr><td>'+esc(fmtDat(o.termin)||fmtDat(o.createdAt))+'</td>'
      +(gesammelt?'<td>'+esc(fallLabel(o.caseId))+'</td>':'')
      +'<td><div>'+esc(o.empfaengerName)+'</div><div class="bk2-zweck">'+esc(o.zweck)+(quelle?' · <span class="bk2-src">'+esc(quelle)+'</span>':'')+(o.statusDetail?'<br><span class="bk2-src">'+esc(o.statusDetail)+'</span>':'')+'</div></td>'
      +'<td class="amt neg">'+esc(fmt(o.betragCents))+'</td>'
      +'<td>'+orderChip(o)+'</td>'
      +'<td><div class="bk2-rowbtns">'+btns.join('')+'</div></td></tr>';
  }).join('');
  const werkzeuge='<button type="button" class="bk2-btn" onclick="window.__bank.downloadUeberweisungen(\'pdf\')" title="Sichtbare Überweisungen als PDF herunterladen">'+IC.into+' PDF</button>'
    +'<button type="button" class="bk2-btn" onclick="window.__bank.downloadUeberweisungen(\'csv\')" title="Sichtbare Überweisungen als CSV herunterladen">'+IC.into+' CSV</button>'
    +(kann&&!gesammelt?'<button type="button" class="bk2-btn" '+(S.invoiceBusy?'disabled':'')+' onclick="window.__bank.rechnung(\'pay\',this)" title="Rechnung als PDF oder Bild wählen, lokal per OCR lesen und mit dem gewählten KI-Dienst analysieren">'+IC.plus+' '+(S.invoiceBusy==='pay'?'Rechnung wird analysiert …':'Neue Überweisung aus Rechnung')+'</button>':'')
    +(kann&&!gesammelt?'<button type="button" class="bk2-btn" onclick="window.__bank.payForm()">'+IC.plus+' Neue Überweisung</button>':'')
    +(kann&&freigegeben.length>1?'<button type="button" class="bk2-btn primary" title="Alle freigegebenen Aufträge '+(gesammelt?'dieser Ansicht':'dieses Falls')+' gesammelt einreichen - eine TAN je Konto" onclick="window.__bank.batch()">'+IC.send+' '+freigegeben.length+' gesammelt einreichen (eine TAN)</button>':'')
    ;
  return '<div class="bk2-panel">'
    +abschnittKopf('ueberweisungen','Überweisungen',werkzeuge)
    +(offen?((S.payOpen?payFormHTML():'')
      +(orders.length?'<div class="bk2-scroll"><table class="bk2-tab"><thead><tr><th style="width:82px">Termin</th>'
        +(gesammelt?'<th style="width:170px">Fall</th>':'')
        +'<th>Empfänger / Zweck</th><th style="width:100px;text-align:right">Betrag</th><th style="width:104px">Status</th><th style="width:150px"></th></tr></thead><tbody>'+zeilen+'</tbody></table></div>'
        :'<div class="bk2-empty">'+(kann?'Noch keine Überweisungen. Der Weg: Entwurf anlegen → freigeben → einreichen. Die Ausführung samt TAN übernimmt der Hibiscus Payment Server.':'Keine Überweisungen vorhanden. Zum Erstellen wird das Recht „Überweisungen erstellen" benötigt.')+'</div>')
      +(offene.length?'':'')):'')
    +'</div>';
}
function payFormHTML(){
  const v=S.payVor||{};
  const heute=datumIsoLokal(new Date());
  return '<div class="bk2-panel" style="background:#f8fbfd;margin-bottom:10px"><div class="bk2-form">'
    +'<label>Von Konto<select id="bkPayKonto">'+kontoOptionen(v.kontoIban)+'</select></label>'
    +'<label>Empfängername<span class="bk2-fieldbtn"><input id="bkPayName" maxlength="70" value="'+att(v.empfaengerName||'')+'">'
    +'<button type="button" class="bk2-btn" title="Empfänger samt Bankverbindung aus dem Adressbuch übernehmen" onclick="window.__bank.pickEmpf(\'pay\')">'+IC.into+' Adressbuch</button></span></label>'
    +'<label>Empfänger-IBAN<input id="bkPayIban" value="'+att(v.empfaengerIban||'')+'" placeholder="DE…"></label>'
    +'<label>BIC (optional)<input id="bkPayBic" maxlength="11" value="'+att(v.empfaengerBic||'')+'"></label>'
    +'<label>Betrag (€)<input id="bkPayAmt" type="number" step="0.01" min="0.01" value="'+att(v.betrag||'')+'"></label>'
    +'<label>Ausführung am<input id="bkPayDat" type="date" value="'+att(v.termin||heute)+'"></label>'
    +'<label class="wide">Verwendungszweck<input id="bkPayZweck" maxlength="140" value="'+att(v.zweck||'')+'"></label>'
    +'</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px">'
    +'<button type="button" class="bk2-btn" onclick="window.__bank.payAbbruch()">Abbrechen</button>'
    +'<button type="button" class="bk2-btn primary" onclick="window.__bank.paySpeichern()">'+IC.check+' Als Entwurf speichern</button>'
    +'</div></div>';
}
function recurringHTML(){
  const kann=darfZahlen();
  const gesammelt=alleFaelleAktiv();
  const offen=S.abschnitte.intervalle!==false;
  const list=fallRecurring();
  const zeilen=list.map(r=>'<tr>'+(gesammelt?'<td>'+esc(fallLabel(r.caseId))+'</td>':'')
    +'<td><div>'+esc(r.empfaengerName)+'</div><div class="bk2-zweck">'+esc(r.zweck)+'</div></td>'
    +'<td class="amt neg">'+esc(fmt(r.betragCents))+'</td>'
    +'<td>'+esc(bankIntervallLabel(r.intervall))+(BANK_SHORT_INTERVALS.has(r.intervall)?'':' (Tag '+esc(String(r.ausfuehrungstag))+')')+'</td>'
    +'<td>'+esc(fmtDat(r.nextDue)||'–')+'</td>'
    +'<td>'+(r.aktiv?'<span class="bk2-chip ausgefuehrt">aktiv</span>':'<span class="bk2-chip storniert">pausiert</span>')+'</td>'
    +'<td><div class="bk2-rowbtns">'
    +(kann?'<button type="button" class="bk2-iconbtn" title="'+(r.aktiv?'Pausieren':'Aktivieren')+'" onclick="window.__bank.recToggle(\''+att(r.id)+'\','+(r.aktiv?'false':'true')+')">'+(r.aktiv?IC.x:IC.check)+'</button>':'')
    +(kann?'<button type="button" class="bk2-iconbtn" title="Löschen" onclick="window.__bank.recLoeschen(\''+att(r.id)+'\')">'+IC.trash+'</button>':'')
    +'</div></td></tr>').join('');
  const werkzeuge='<button type="button" class="bk2-btn" onclick="window.__bank.downloadIntervalle(\'pdf\')" title="Sichtbare Intervall-Überweisungen als PDF herunterladen">'+IC.into+' PDF</button>'
    +'<button type="button" class="bk2-btn" onclick="window.__bank.downloadIntervalle(\'csv\')" title="Sichtbare Intervall-Überweisungen als CSV herunterladen">'+IC.into+' CSV</button>'
    +(kann&&!gesammelt?'<button type="button" class="bk2-btn" '+(S.invoiceBusy?'disabled':'')+' onclick="window.__bank.rechnung(\'rec\',this)" title="Rechnung als PDF oder Bild wählen, lokal per OCR lesen und mit dem gewählten KI-Dienst analysieren">'+IC.plus+' '+(S.invoiceBusy==='rec'?'Rechnung wird analysiert …':'Neue Intervall-Zahlung aus Rechnung')+'</button>':'')
    +(kann&&!gesammelt?'<button type="button" class="bk2-btn" onclick="window.__bank.recForm()">'+IC.plus+' Neue Intervall-Zahlung</button>':'')
    +(kann?'<button type="button" class="bk2-btn" title="Fällige Intervall-Zahlungen jetzt als Entwürfe erzeugen (passiert sonst täglich automatisch)" onclick="window.__bank.recLauf()">'+IC.reload+' Fällige erzeugen</button>':'')
    ;
  return '<div class="bk2-panel">'
    +abschnittKopf('intervalle','Intervall-Zahlungen',werkzeuge)
    +(offen?('<div class="bk2-hint">Eine Intervall-Zahlung wird von <strong>dieser Software</strong> geplant: Fällige Beträge erscheinen als Entwürfe, werden hier freigegeben und gesammelt eingereicht - <strong>eine TAN je Konto und Lauf</strong>. Für völlig starre Zahlungen (Miete, Heimkosten) bleibt ein echter <strong>Bank-Dauerauftrag</strong> überlegen: einmal TAN, läuft auch ohne diese Software. Er wird direkt in Hibiscus oder im Onlinebanking angelegt.</div>'
      +(S.recOpen?recFormHTML():'')
      +(list.length?'<div class="bk2-scroll" style="max-height:220px"><table class="bk2-tab"><thead><tr>'
        +(gesammelt?'<th style="width:170px">Fall</th>':'')
        +'<th>Empfänger / Zweck</th><th style="width:100px;text-align:right">Betrag</th><th style="width:130px">Rhythmus</th><th style="width:96px">Nächste</th><th style="width:80px">Status</th><th style="width:70px"></th></tr></thead><tbody>'+zeilen+'</tbody></table></div>'
        :'<div class="bk2-empty">'+(gesammelt?'Keine Intervall-Zahlungen in den sichtbaren Fällen.':'Keine Intervall-Zahlungen für diesen Fall.')+'</div>')):'')
    +'</div>';
}
function recFormHTML(){
  const v=S.recVor||{};
  const heute=datumIsoLokal(new Date());
  const start=v.startDate||heute;
  const tag=v.ausfuehrungstag||Math.min(28,Math.max(1,parseInt(start.slice(8,10),10)||1));
  const intervall=v.intervall||'monatlich';
  const zeigtMonatstag=!BANK_SHORT_INTERVALS.has(intervall);
  return '<div class="bk2-panel" style="background:#f8fbfd;margin-bottom:10px"><div class="bk2-form">'
    +'<label>Von Konto<select id="bkRecKonto">'+kontoOptionen(v.kontoIban||'')+'</select></label>'
    +'<label>Empfängername<span class="bk2-fieldbtn"><input id="bkRecName" maxlength="70" value="'+att(v.empfaengerName||'')+'">'
    +'<button type="button" class="bk2-btn" title="Empfänger samt Bankverbindung aus dem Adressbuch übernehmen" onclick="window.__bank.pickEmpf(\'rec\')">'+IC.into+' Adressbuch</button></span></label>'
    +'<label>Empfänger-IBAN<input id="bkRecIban" value="'+att(v.empfaengerIban||'')+'" placeholder="DE…"></label>'
    +'<label>BIC (optional)<input id="bkRecBic" maxlength="11" value="'+att(v.empfaengerBic||'')+'"></label>'
    +'<label>Betrag (€)<input id="bkRecAmt" type="number" step="0.01" min="0.01" value="'+att(v.betrag||'')+'"></label>'
    +'<label>Rhythmus<select id="bkRecInt" onchange="window.__bank.recIntervall(this.value)">'+BANK_INTERVALS.map(([wert,label])=>'<option value="'+wert+'"'+(intervall===wert?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'
    +'<label id="bkRecTagLabel"'+(zeigtMonatstag?'':' style="display:none"')+'>Ausführungstag (1-28)<input id="bkRecTag" type="number" min="1" max="28" value="'+att(String(tag))+'"></label>'
    +'<label>Beginn<input id="bkRecStart" type="date" value="'+att(start)+'"></label>'
    +'<label>Ende (optional)<input id="bkRecEnde" type="date" value="'+att(v.endDate||'')+'"></label>'
    +'<label class="wide">Verwendungszweck - {MM.JJJJ} wird je Monat ersetzt<input id="bkRecZweck" maxlength="140" value="'+att(v.zweck||'')+'" placeholder="z. B. Taschengeld {MM.JJJJ}"></label>'
    +'</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px">'
    +'<button type="button" class="bk2-btn" onclick="window.__bank.recAbbruch()">Abbrechen</button>'
    +'<button type="button" class="bk2-btn primary" onclick="window.__bank.recSpeichern()">'+IC.check+' Intervall-Zahlung anlegen</button>'
    +'</div></div>';
}
function bodyHTML(){
  if(S.lade)return '<div class="bk2"><div class="bk2-empty">Bankdaten werden geladen …</div></div>';
  const andere=fallAuswahl();
  const selLabel=alleFaelleAktiv()?'Alle Fälle':(S.caseSel?((andere.find(f=>f.id===S.caseSel)||{}).label||'Fall'):'');
  /* Hinweis, wenn der gewaehlte Fremdfall gar kein Bankkonto hat - sonst wirkt die
     leere Ansicht wie ein Fehler. */
  const keineKonten=!S.officeMode&&!!S.caseSel&&!alleFaelleAktiv()&&!fallKonten().length;
  return '<div class="bk2">'
    +(S.fehler?'<div class="bk2-err">'+esc(S.fehler)+'</div>':'')
    +'<div class="bk2-head"><h4>'+(S.officeMode?'Bürokonten':(S.caseSel?('Konten: '+esc(selLabel)):(aktivFallLabel()?('Konten: '+esc(aktivFallLabel())):'Konten dieses Falls')))+'</h4><div class="bk2-tools">'
    +(!S.officeMode&&(andere.length||(S.caseList||[]).length>1)?'<select title="Fall wechseln" onchange="window.__bank.fall(this.value)">'
      +'<option value="">Geöffneter Fall'+(aktivFallLabel()?(': '+esc(aktivFallLabel())):'')+'</option>'
      +'<option value="'+ALLE_FAELLE+'"'+(alleFaelleAktiv()?' selected':'')+'>Alle Fälle</option>'
      +andere.map(f=>'<option value="'+att(f.id)+'"'+(S.caseSel===f.id?' selected':'')+'>'+esc(f.label)+'</option>').join('')+'</select>':'')
    +'<select title="Zeitraum" onchange="window.__bank.zeitraum(this.value)">'+ZEITRAEUME.map(z=>'<option value="'+z.wert+'"'+(S.zeitraum===z.wert?' selected':'')+'>'+z.label+'</option>').join('')+'</select>'
    +'<select onchange="window.__bank.konto(this.value)"><option value="">Alle Konten</option>'+fallKonten().filter(k=>k.verbunden).map(k=>'<option value="'+att(k.iban)+'"'+(S.kontoFilter===k.iban?' selected':'')+'>'
      +esc((k.hx&&k.hx.name)||k.label)+(alleFaelleAktiv()?(' · '+esc(k.caseLabel||fallLabel(k.caseId))):'')+'</option>').join('')+'</select>'
    +'<button type="button" class="bk2-btn" title="Umsätze bei Hibiscus abrufen" onclick="window.__bank.sync()">'+IC.reload+' Umsätze abrufen</button>'
    +'</div></div>'
    +(keineKonten?'<div class="bk2-hint">Diesem Fall ist noch kein Bankkonto zugeordnet. Das ist automatisch über eine IBAN in den Fall-Stammdaten oder manuell unter Einstellungen → Banking möglich.</div>':'')
    /* V1.59.2 (Rechenkern-Audit B5): unuebersehbar machen, dass die Liste unvollstaendig ist -
       eine still gekuerzte Umsatzliste, aus der jemand eine Summe ablieet, ist der eigentliche
       Schaden (gemessen: -30.005,00 statt -31.208,00 ohne jede Meldung). */
    +gekapptHinweisHTML()
    +'<div class="bk2-stats">'
    +kartenHTML()
    +chartsHTML()
    +'</div>'
    +umsatzHTML()
    +ordersHTML()
    +recurringHTML()
    +'</div>';
}
function zeichne(){
  const host=document.getElementById('bkHost');
  if(host){if(bmMobile())bmDraw();else host.innerHTML=bodyHTML();}
  /* Punkt 1: Die gemeinsame Filterleiste steht AUSSERHALB von #bkHost, kein Beobachter sieht
     sie. Konten und Zeitraum stehen erst nach ladeAlles() fest - deshalb hier ausdruecklich
     nachziehen. Bewusst ohne try/catch: ein Fehler dort soll sichtbar sein, nicht verschluckt. */
  if(typeof window.__bfFilterNachziehen==='function')window.__bfFilterNachziehen();
}
function bankingModalOeffnen(officeMode){
  if(bmVisible()&&(BM.guard?.active()||BM.busy||S.invoiceBusy)){T('Bitte die aktuelle Eingabe abschließen.');return}
  BM.guard?.release();Object.assign(BM,{tab:'tx',detail:null,scroll:0,limit:80,guard:null,settings:false,error:'',direction:'all',status:'all',recStatus:'all',searchOpen:false});
  S.officeMode=officeMode===true;
  S.caseSel='';
  S.kontoFilter='';
  S.suchtext='';
  S.payOpen=false;S.recOpen=false;S.payVor=null;S.recVor=null;S.invoiceBusy='';
  document.getElementById('modalTitle').textContent=S.officeMode?'Bürokonten & Zahlungsverkehr':'Banken & Zahlungsverkehr';
  document.getElementById('modalBody').innerHTML='<div id="bkHost"></div>';
  document.getElementById('modal').classList.remove('hidden');
  /* V212: Steht schon etwas im Speicher (z. B. weil der Ueberblick der Buerofinanzen die
     Zahlen geholt hat), sofort zeichnen und nur leise nachziehen - sonst stand hier bei
     jedem Reiterwechsel erneut „Bankdaten werden geladen …". */
  if(S.accounts.length||S.orders.length||S.recurring.length){ zeichne(); ladeAlles(true); }
  else ladeAlles();
}
window.openBankingModal=function(){bankingModalOeffnen(false)};
window.openOfficeBankingModal=function(){bankingModalOeffnen(true)};

/* ---------- Aktionen ---------- */
const A={};
A.zeitraum=v=>{if(bmMobile()&&(BM.guard?.active()||BM.busy))return;S.zeitraum=ZEITRAEUME.some(z=>z.wert===v)?v:'6m';ladeAlles()};
A.fall=v=>{if(bmMobile()&&(BM.guard?.active()||BM.busy))return;S.caseSel=v||'';S.kontoFilter='';S.payOpen=false;S.recOpen=false;S.payVor=null;S.recVor=null;ladeAlles()};
A.konto=v=>{if(bmMobile()&&(BM.guard?.active()||BM.busy))return;S.kontoFilter=v||'';zeichne()};
A.abschnitt=key=>{
  if(!Object.prototype.hasOwnProperty.call(S.abschnitte,key))return;
  S.abschnitte[key]=!S.abschnitte[key];
  zeichne();
};
A.such=v=>{
  S.suchtext=v||'';
  /* Das Suchfeld bleibt bestehen: Nur Ergebnisliste und suchabhaengige Statistiken werden
     ersetzt. Ein komplettes zeichne() wuerde das aktive Input nach jedem Zeichen entfernen. */
  const ergebnisse=document.getElementById('bkTxnResults');
  if(ergebnisse)ergebnisse.innerHTML=umsatzErgebnisHTML();
  const statistiken=document.getElementById('bkStatsCharts');
  if(statistiken)statistiken.outerHTML=chartsHTML();
};
A.sync=async()=>{
  try{T('Umsätze werden abgerufen …');const r=await api('POST','/api/bank/sync',{days:zeitraumSyncTage()});T(r.neu+' neue Umsätze übernommen.');await ladeAlles()}
  catch(e){T('Abruf fehlgeschlagen: '+e.message)}
};
A.downloadUmsaetze=async format=>{
  if(!sichtTxns().length){T('Im gewählten Zeitraum sind keine Umsätze zum Herunterladen vorhanden.');return}
  try{
    if(format==='csv'){
      umsatzExportDatei(umsatzCsv(),umsatzExportName('csv'),'text/csv;charset=utf-8');
      T('CSV-Umsatzübersicht wurde heruntergeladen.');
      return;
    }
    const bytes=await umsatzPdf();
    umsatzExportDatei(bytes,umsatzExportName('pdf'),'application/pdf');
    T('PDF-Umsatzübersicht wurde heruntergeladen.');
  }catch(e){T('Download fehlgeschlagen: '+String(e.message||e))}
};
A.downloadUeberweisungen=async format=>{
  if(!fallOrders().length){T('In der aktuellen Ansicht sind keine Überweisungen zum Herunterladen vorhanden.');return}
  try{
    if(format==='csv'){
      umsatzExportDatei(bankUeberweisungenCsv(),bankListenExportName('ueberweisungen','csv'),'text/csv;charset=utf-8');
      T('CSV-Liste der sichtbaren Überweisungen wurde heruntergeladen.');
      return;
    }
    const bytes=await bankListenPdf('ueberweisungen');
    umsatzExportDatei(bytes,bankListenExportName('ueberweisungen','pdf'),'application/pdf');
    T('PDF-Liste der sichtbaren Überweisungen wurde heruntergeladen.');
  }catch(e){T('Download fehlgeschlagen: '+String(e.message||e))}
};
A.downloadIntervalle=async format=>{
  if(!fallRecurring().length){T('In der aktuellen Ansicht sind keine Intervall-Überweisungen zum Herunterladen vorhanden.');return}
  try{
    if(format==='csv'){
      umsatzExportDatei(bankIntervalleCsv(),bankListenExportName('intervalle','csv'),'text/csv;charset=utf-8');
      T('CSV-Liste der sichtbaren Intervall-Überweisungen wurde heruntergeladen.');
      return;
    }
    const bytes=await bankListenPdf('intervalle');
    umsatzExportDatei(bytes,bankListenExportName('intervalle','pdf'),'application/pdf');
    T('PDF-Liste der sichtbaren Intervall-Überweisungen wurde heruntergeladen.');
  }catch(e){T('Download fehlgeschlagen: '+String(e.message||e))}
};
function bankInvoiceAiConfig(){
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c)throw new Error('Kein KI-Dienst ausgewählt. Bitte zuerst die KI-Direktverbindung konfigurieren.');
  if(typeof aiProviderKeyConfigured==='function'&&!aiProviderKeyConfigured(c.provider)){
    throw new Error('Für den gewählten KI-Dienst ist keine Direktverbindung konfiguriert.');
  }
  if(typeof window.providerCall!=='function'){
    throw new Error('Der gewählte KI-Dienst ist noch nicht vollständig geladen. Bitte die Ansicht neu öffnen.');
  }
  return c;
}
function bankInvoiceFileObject(file){
  return new Promise((resolve,reject)=>{
    const rd=new FileReader();
    rd.onload=()=>{
      const dataUrl=String(rd.result||'');
      resolve({name:file.name||'rechnung',mime:file.type||'application/octet-stream',dataUrl,data:dataUrl.split(',')[1]||''});
    };
    rd.onerror=()=>reject(new Error('Die Rechnungsdatei konnte nicht gelesen werden.'));
    rd.readAsDataURL(file);
  });
}
function bankInvoiceIso(value){
  const s=String(value||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
  const m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m?(m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')):'';
}
function bankInvoiceAmount(value){
  if(value==null||value==='')return '';
  if(typeof value==='number')return Number.isFinite(value)?value.toFixed(2):'';
  const n=(typeof financeParseGermanAmount==='function')?financeParseGermanAmount(value):Number(String(value).replace(/\./g,'').replace(',','.').replace(/[^\d.-]/g,''));
  return Number.isFinite(n)?Number(n).toFixed(2):'';
}
function bankInvoiceInterval(value){
  const s=String(value||'').toLowerCase().trim().replace(/[ä]/g,'ae').replace(/[ö]/g,'oe').replace(/[ü]/g,'ue').replace(/[\s_-]+/g,'');
  const map={taeglich:'taeglich',daily:'taeglich',woechentlich:'woechentlich',weekly:'woechentlich',
    vierzehntaegig:'vierzehntaegig',alle14tage:'vierzehntaegig',biweekly:'vierzehntaegig',
    monatlich:'monatlich',monthly:'monatlich',vierteljaehrlich:'vierteljaehrlich',quarterly:'vierteljaehrlich',
    halbjaehrlich:'halbjaehrlich',semiannual:'halbjaehrlich',jaehrlich:'jaehrlich',yearly:'jaehrlich'};
  const v=map[s]||'';
  return BANK_INTERVALS.some(([wert])=>wert===v)?v:'';
}
function bankInvoiceSchema(kind){
  const str={type:'string'},nullableNumber={type:['number','null']};
  const props={recipientName:str,recipientIban:str,recipientBic:str,amount:nullableNumber,purpose:str,
    invoiceNumber:str,confidence:{type:'number'},warnings:{type:'array',items:str}};
  if(kind==='rec'){
    Object.assign(props,{interval:str,startDate:str,endDate:str,executionDay:{type:'number'}});
  }else props.executionDate=str;
  return {type:'object',additionalProperties:false,required:Object.keys(props),properties:props};
}
async function bankInvoiceAnalyse(file,kind){
  const cfg=bankInvoiceAiConfig();
  let ocr='',ocrFehler='';
  try{
    if(typeof financeOcrFile!=='function')throw new Error('Lokale OCR ist nicht geladen.');
    ocr=await financeOcrFile(file);
  }catch(e){ocrFehler=String(e.message||e)}
  const fileObj=await bankInvoiceFileObject(file);
  const id=kind==='rec'?'banking.invoice.recurring':'banking.invoice.transfer';
  const basis=(typeof window.__aiTpl==='function')?window.__aiTpl(id):((window.AI_PROMPT_DEFAULTS||{})[id]||'');
  const prompt=basis+'\n\nDATEINAME: '+String(file.name||'Rechnung')
    +'\n\nLOKAL ERKANNTER OCR-TEXT'+(ocrFehler?' (OCR-Fehler: '+ocrFehler+')':'')+':\n'
    +(String(ocr||'').slice(0,18000)||'[kein lokaler Text erkannt; Originaldatei visuell auswerten]');
  const originals=typeof aiRunOriginalsChoice==='function'
    ?await aiRunOriginalsChoice('bankingInvoice',{bigBlock:true,moduleLabel:'Banking: Rechnungserkennung'})
    :true;
  window.__aiModuleKey='bankingInvoice';
  try{
    return await window.providerCall(prompt,bankInvoiceSchema(kind),cfg,[],'extract',originals?[fileObj]:[]);
  }catch(originalFehler){
    if(!String(ocr).trim())throw originalFehler;
    return window.providerCall(prompt,bankInvoiceSchema(kind),cfg,[],'extract');
  }
}
function bankInvoiceVorlage(obj,file,kind){
  obj=obj||{};
  const heute=datumIsoLokal(new Date());
  const warnings=Array.isArray(obj.warnings)?obj.warnings.map(x=>String(x||'').trim()).filter(Boolean):[];
  const konto=(S.kontoFilter&&fallKonten().some(k=>k.verbunden&&k.iban===S.kontoFilter))
    ?S.kontoFilter:((fallKonten().find(k=>k.verbunden)||{}).iban||'');
  const iban=normIban(obj.recipientIban||'');
  const betrag=bankInvoiceAmount(obj.amount);
  const zweck=String(obj.purpose||obj.invoiceNumber||'').trim().slice(0,140);
  if(!String(obj.recipientName||'').trim())warnings.push('Zahlungsempfänger nicht sicher erkannt');
  if(!iban)warnings.push('Empfänger-IBAN nicht sicher erkannt');
  else if(!ibanOk(iban))warnings.push('erkannte Empfänger-IBAN ist nicht prüfziffergültig');
  if(!betrag)warnings.push('Zahlbetrag nicht sicher erkannt');
  if(Number(obj.confidence)<0.65)warnings.push('geringe Gesamtzuverlässigkeit der Erkennung');
  const grund={kontoIban:konto,empfaengerName:String(obj.recipientName||'').trim().slice(0,70),
    empfaengerIban:iban,empfaengerBic:String(obj.recipientBic||'').replace(/\s+/g,'').toUpperCase().slice(0,11),
    betrag,zweck,source:'invoice-ai',sourceRef:String(file.name||'Rechnung')};
  if(kind==='rec'){
    let intervall=bankInvoiceInterval(obj.interval);
    if(!intervall){intervall='monatlich';warnings.push('kein sicherer Rhythmus erkannt; monatlich als bearbeitbarer Standard eingesetzt')}
    let start=bankInvoiceIso(obj.startDate)||heute;
    if(start<heute){start=heute;warnings.push('erster Termin lag in der Vergangenheit; Beginn auf heute gesetzt')}
    const tag=Math.min(28,Math.max(1,Math.round(Number(obj.executionDay)||Number(start.slice(8,10))||1)));
    Object.assign(grund,{intervall,ausfuehrungstag:String(tag),startDate:start,endDate:bankInvoiceIso(obj.endDate)});
  }else{
    let termin=bankInvoiceIso(obj.executionDate)||heute;
    if(termin<heute){termin=heute;warnings.push('Fälligkeit lag in der Vergangenheit; Ausführung auf heute gesetzt')}
    grund.termin=termin;
  }
  return {vor:grund,warnings:[...new Set(warnings)]};
}
A.rechnung=(kind)=>{
  if(S.invoiceBusy)return;
  const mobileInvoice=bmVisible(),invoiceScope=bmScope();
  const inp=document.createElement('input');
  inp.type='file';inp.accept='.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*';inp.hidden=true;
  if(mobileInvoice){inp.dataset.mobileSourceKind='bank-invoice';inp.dataset.mobileCaseId=S.officeMode?'':S.caseSel||String(window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId||'');inp.setAttribute('aria-label','Rechnung auswählen')}
  document.body.appendChild(inp);
  inp.oncancel=()=>inp.remove();
  inp.onchange=async()=>{
    const file=inp.files&&inp.files[0];inp.remove();if(!file)return;
    if(mobileInvoice&&(!bmVisible()||invoiceScope!==bmScope())){T('Der Banking-Bereich wurde gewechselt. Bitte die Rechnung dort erneut auswählen.');return}
    if(file.type!=='application/pdf'&&!/\.(pdf|png|jpe?g|webp)$/i.test(file.name)&&!/^image\//.test(file.type)){T('Bitte eine PDF- oder Bilddatei auswählen.');return}
    if(file.size>35*1024*1024){T('Die Rechnung ist größer als 35 MB. Bitte eine kleinere PDF- oder Bilddatei wählen.');return}
    S.invoiceBusy=kind;zeichne();
    T('Rechnung wird lokal per OCR gelesen und anschließend mit dem gewählten KI-Dienst analysiert …');
    try{
      const obj=await bankInvoiceAnalyse(file,kind);
      if(!obj)throw new Error('Der KI-Dienst hat keine Rechnungsdaten zurückgegeben.');
      const ergebnis=bankInvoiceVorlage(obj,file,kind);
      S.invoiceBusy='';
      if(kind==='rec')A.recForm(ergebnis.vor);else A.payForm(ergebnis.vor);
      T(ergebnis.warnings.length
        ?'Rechnungsdaten vorbereitet. Bitte prüfen: '+ergebnis.warnings.slice(0,4).join('; ')+'.'
        :'Rechnungsdaten erkannt und als bearbeitbarer Entwurf vorbereitet. Bitte vor dem Speichern prüfen.');
    }catch(e){
      S.invoiceBusy='';zeichne();
      T('Rechnungsanalyse fehlgeschlagen: '+String(e.message||e));
    }
  };
  inp.click();
};
A.payForm=(vor)=>{S.abschnitte.ueberweisungen=true;S.payOpen=true;S.payVor=vor||null;S.recOpen=false;S.recVor=null;zeichne()};
A.payAbbruch=()=>{S.payOpen=false;S.payVor=null;zeichne()};
A.paySpeichern=async()=>{
  const g=id=>document.getElementById(id);
  const iban=normIban(g('bkPayIban').value);
  if(!ibanOk(iban)){T('Die Empfänger-IBAN ist ungültig (Prüfziffer).');return}
  const cents=Math.round(parseFloat(String(g('bkPayAmt').value).replace(',','.'))*100);
  if(!isFinite(cents)||cents<=0){T('Bitte einen Betrag größer 0 angeben.');return}
  try{
    await api('POST','/api/bank/orders',{kontoIban:g('bkPayKonto').value,empfaengerName:g('bkPayName').value,
      empfaengerIban:iban,empfaengerBic:g('bkPayBic').value,betragCents:cents,zweck:g('bkPayZweck').value,
      termin:g('bkPayDat').value,source:(S.payVor&&S.payVor.source)||'manual',sourceRef:(S.payVor&&S.payVor.sourceRef)||''});
    S.payOpen=false;S.payVor=null;
    T('Überweisungs-Entwurf gespeichert.');
    await ladeAlles();
  }catch(e){T(e.message)}
};
A.freigeben=async(id)=>{try{await api('POST','/api/bank/orders/'+id+'/approve');T('Freigegeben.');await ladeAlles()}catch(e){T(e.message)}};
A.einreichen=async(id)=>{
  if(!confirm('Diesen Auftrag jetzt an den Hibiscus Payment Server übergeben? Die Ausführung (inkl. TAN-Verfahren) läuft gemäß der dortigen Konfiguration.'))return;
  try{await api('POST','/api/bank/orders/'+id+'/submit');T('Eingereicht.');dokuEintrag(id);await ladeAlles()}catch(e){T('Einreichung: '+e.message);await ladeAlles()}
};
A.batch=async()=>{
  const ids=fallOrders().filter(o=>o.status==='freigegeben').map(o=>o.id);
  if(ids.length<1)return;
  if(!confirm(ids.length+' freigegebene Aufträge gesammelt einreichen? Je Konto entsteht EIN Sammelauftrag (eine TAN).'))return;
  try{const r=await api('POST','/api/bank/orders/submit-batch',{ids});
    T(r.ok?'Alle Aufträge eingereicht.':'Teilweise fehlgeschlagen - Details an den Aufträgen.');
    ids.forEach(dokuEintrag);await ladeAlles()}
  catch(e){T(e.message);await ladeAlles()}
};
A.stornieren=async(id)=>{try{await api('POST','/api/bank/orders/'+id+'/cancel');await ladeAlles()}catch(e){T(e.message)}};
A.loeschen=async(id)=>{if(!confirm('Diesen Auftrag löschen?'))return;try{await api('DELETE','/api/bank/orders/'+id);await ladeAlles()}catch(e){T(e.message)}};
A.qr=(id)=>{
  const o=S.orders.find(x=>x.id===id);if(!o)return;
  if(!window.__bankSepaKit){T('QR-Baustein nicht geladen.');return}
  const payload=window.__bankSepaKit.epc({bic:o.empfaengerBic||'',name:o.empfaengerName,iban:o.empfaengerIban,amount:(o.betragCents/100).toFixed(2),remittance:o.zweck});
  const svg=window.__bankSepaKit.qrSvg(payload,232);
  const ov=document.createElement('div');
  ov.style.cssText='position:fixed;inset:0;background:#16283a99;z-index:220;display:flex;align-items:center;justify-content:center';
  ov.innerHTML='<div style="background:#fff;border-radius:12px;padding:22px;max-width:330px;text-align:center"><h4 style="margin:0 0 6px;color:#1f4e78;font-size:14px">Giro-Code</h4><div style="font-size:11.5px;color:#5b7183;margin-bottom:10px">'+esc(o.empfaengerName)+' · '+esc(fmt(o.betragCents))+'<br>Mit der Banking-App abfotografieren.</div>'+svg+'<div style="margin-top:12px"><button type="button" class="bk2-btn" onclick="this.closest(\'div[style*=fixed]\').remove()">Schließen</button></div></div>';
  ov.addEventListener('click',e=>{if(e.target===ov)ov.remove()});
  document.body.appendChild(ov);
};
A.recForm=(vor)=>{S.abschnitte.intervalle=true;S.recOpen=true;S.recVor=vor||null;S.payOpen=false;S.payVor=null;zeichne()};
A.recAbbruch=()=>{S.recOpen=false;S.recVor=null;zeichne()};
A.recIntervall=v=>{const label=document.getElementById('bkRecTagLabel');if(label)label.style.display=BANK_SHORT_INTERVALS.has(v)?'none':''};
A.recSpeichern=async()=>{
  const g=id=>document.getElementById(id);
  const iban=normIban(g('bkRecIban').value);
  if(!ibanOk(iban)){T('Die Empfänger-IBAN ist ungültig (Prüfziffer).');return}
  const cents=Math.round(parseFloat(String(g('bkRecAmt').value).replace(',','.'))*100);
  if(!isFinite(cents)||cents<=0){T('Bitte einen Betrag größer 0 angeben.');return}
  if(g('bkRecEnde').value&&g('bkRecEnde').value<g('bkRecStart').value){T('Das Ende darf nicht vor dem Beginn liegen.');return}
  try{
    await api('POST','/api/bank/recurring',{kontoIban:g('bkRecKonto').value,empfaengerName:g('bkRecName').value,
      empfaengerIban:iban,empfaengerBic:(g('bkRecBic')||{}).value||'',betragCents:cents,zweck:g('bkRecZweck').value,intervall:g('bkRecInt').value,
      ausfuehrungstag:g('bkRecTag').value,startDate:g('bkRecStart').value,endDate:g('bkRecEnde').value});
    S.recOpen=false;S.recVor=null;T('Intervall-Zahlung angelegt.');await ladeAlles();
  }catch(e){T(e.message)}
};
/* Banking #6: Empfaenger samt Bankverbindung aus dem Adressbuch uebernehmen.
   Quelle sind die Kontakte des ANGEZEIGTEN Falls - bei gewaehltem Fremdfall (Fallwechsler)
   vom Server nachgeladen, weil state.caseData nur den geoeffneten Fall haelt und Fall-Kontakte
   in einer eigenen Tabelle liegen (nicht im Stammdaten-Blob). Kontakte MIT Bankverbindung
   stehen oben; die uebrigen bleiben waehlbar (Name uebernehmen, IBAN von Hand). */
A.pickEmpf=async(ziel)=>{
  if(typeof window.__abContactPicker!=='function'){T('Adressbuch ist in dieser Ansicht nicht verfügbar.');return}
  let fallKontakte=null,fallLabel='Fall';
  if(S.caseSel){
    try{
      const r=await api('GET','/api/cases/'+encodeURIComponent(S.caseSel)+'/contacts');
      fallKontakte=(r.contacts||[]).map(x=>Object.assign({},(x&&x.data)||x||{},{id:x&&x.id}));
      fallLabel=((S.caseList.find(f=>f.id===S.caseSel)||{}).label)||'Fall';
    }catch(e){T('Kontakte des gewählten Falls nicht ladbar: '+String(e.message||e));return}
  }
  const kIban=c=>normIban((c&&c.iban)||'');
  const kName=c=>{c=c||{};
    const inst=String(c.institution||'').trim();
    const pers=[c.firstName,c.lastName].map(x=>String(x||'').trim()).filter(Boolean).join(' ');
    return (inst||pers||String(c.email||'')).slice(0,70);
  };
  window.__abContactPicker(function(c){
    const g=id=>document.getElementById(id);
    const pre=ziel==='rec'?'bkRec':'bkPay';
    const set=(id,v)=>{const el=g(id);if(el&&String(v||'').trim()!==''){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}};
    set(pre+'Name',kName(c));
    set(pre+'Iban',kIban(c));
    set(pre+'Bic',String((c&&c.bic)||'').trim());
    T(kIban(c)?'Empfänger und Bankverbindung übernommen – bitte prüfen.':'Empfängername übernommen – dieser Kontakt hat keine IBAN hinterlegt.');
  },{
    titel:'Empfänger aus dem Adressbuch übernehmen',
    fallKontakte:fallKontakte,fallLabel:fallLabel,
    vorne:c=>!!kIban(c),
    zusatz:c=>{const i=kIban(c);return i?(fmtIban(i)+((c&&c.bankName)?(' · '+c.bankName):'')):'ohne Bankverbindung'},
    suchExtra:c=>kIban(c),
    leer:'Keine Kontakte im Adressbuch dieses Falls.'
  });
};
A.recToggle=async(id,an)=>{try{await api('PUT','/api/bank/recurring/'+id,{aktiv:an===true||an==='true'});await ladeAlles()}catch(e){T(e.message)}};
A.recLoeschen=async(id)=>{if(!confirm('Diese Intervall-Zahlung löschen? Bereits erzeugte Aufträge bleiben bestehen.'))return;try{await api('DELETE','/api/bank/recurring/'+id);await ladeAlles()}catch(e){T(e.message)}};
A.recLauf=async()=>{try{const r=await api('POST','/api/bank/recurring/run');T(r.erzeugt+' Entwürfe aus fälligen Intervall-Zahlungen erzeugt.');await ladeAlles()}catch(e){T(e.message)}};
A.inRechnungslegung=async()=>{
  if(S.officeMode){T('Büro-Umsätze werden nicht in die Rechnungslegung eines Falls übernommen.');return}
  if(S.caseSel){T('Die Übernahme in die Rechnungslegung schreibt in den GEÖFFNETEN Fall - bitte zuerst über die Datenadministration in diesen Fall wechseln.');return}
  if(typeof window.__accImportBankTxns!=='function'){T('Die Rechnungslegung ist nicht geladen.');return}
  const konten=fallKonten().filter(k=>k.verbunden&&(!S.kontoFilter||k.iban===S.kontoFilter));
  if(!konten.length){T('Kein verbundenes Konto gewählt.');return}
  let neu=0,dub=0,kNeu=0;
  for(const k of konten){
    const r=window.__accImportBankTxns({iban:k.iban,kontoName:(k.hx&&k.hx.name)||k.label,bank:k.bank,bic:(k.hx&&k.hx.bic)||'',holder:k.holder||(k.hx&&k.hx.holder)||'',currency:(k.hx&&k.hx.currency)||k.currency||'EUR',rows:S.txns[k.iban]||[]});
    neu+=r.neu;dub+=r.dubletten;if(r.kontoNeu)kNeu++;
  }
  T(neu+' Buchungen in die Rechnungslegung übernommen'+(kNeu?(', '+kNeu+' Konto/Konten neu angelegt'):'')+(dub?(' ('+dub+' waren schon vorhanden)'):'')+'.');
};
/* ===== Rechnungslegung <-> Banking (2026-07-26) =============================================
   Zwei ZUSTANDSFREIE Leser fuer den Rechnungslegungs-Assistenten. Bewusst OHNE Zugriff auf den
   Modulstate S: S.caseSel ist der Fallwechsler DIESES Moduls und zeigt nicht zwingend auf den
   geoeffneten Fall; ausserdem sind S.accounts/S.caseMap leer, solange das Banken-Modul in
   diesem Fenster nie geoeffnet war (dann haette ein S-Zugriff faelschlich "keine Konten"
   gemeldet). Die Fall-Kennung kommt deshalb als Argument herein, die Daten frisch vom Server. */
async function bkKontenFuerFall(caseId){
  const ziel=String(caseId||'');
  if(!ziel)throw new Error('Ohne Fall-Kennung koennen keine Bankkonten gelesen werden.');
  const out=new Map();
  const add=e=>{
    const iban=normIban(e&&e.iban);
    if(!iban||!ibanOk(iban))return;
    const alt=out.get(iban)||{iban:iban,label:'Konto',holder:'',bank:'',bic:'',hx:null,caseId:'',caseLabel:'',saldo:null,saldoDate:'',currency:'EUR',quellen:[]};
    const q=(alt.quellen||[]).slice();
    if(e&&e.quelle&&q.indexOf(e.quelle)<0)q.push(e.quelle);
    out.set(iban,{
      iban:iban,
      label:String((e&&e.label)||alt.label||'Konto'),
      holder:String((e&&e.holder)||alt.holder||''),
      bank:String((e&&e.bank)||alt.bank||''),
      bic:String((e&&e.bic)||alt.bic||''),
      hx:(e&&e.hx)||alt.hx||null,
      caseId:String((e&&e.caseId)||alt.caseId||''),
      caseLabel:String((e&&e.caseLabel)||alt.caseLabel||''),
      saldo:(e&&e.saldo!=null&&e.saldo!=='')?Number(e.saldo):alt.saldo,
      saldoDate:String((e&&e.saldoDate)||alt.saldoDate||''),
      currency:String((e&&e.currency)||alt.currency||'EUR'),
      quellen:q
    });
  };
  /* Lokale Stammdaten gehoeren immer zum GEOEFFNETEN Fall - nur dann duerfen sie einfliessen. */
  if(ziel===String((window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'')){
    const banks=(window.state&&window.state.caseData&&Array.isArray(window.state.caseData.banks))?window.state.caseData.banks:[];
    banks.forEach(b=>add({
      iban:b&&b.iban,
      label:String((b&&(b.type||b.institution))||'Konto'),
      holder:String((b&&b.accountHolder)||''),
      bank:String((b&&(b.institution||b.bankName))||''),
      caseId:ziel,quelle:'Stammdaten'
    }));
  }
  const [acc,map]=await Promise.all([
    api('GET','/api/bank/accounts'),
    api('GET','/api/bank/iban-case-map').catch(()=>({map:{}}))
  ]);
  for(const [iban,hit] of Object.entries((map&&map.map)||{})){
    if(hit&&String(hit.caseId||'')===ziel)add({iban:iban,label:'Konto',caseId:hit.caseId,caseLabel:hit.label||'',quelle:'IBAN-Landkarte'});
  }
  const serverKonten=(acc&&acc.accounts)||[];
  for(const a of serverKonten){
    if(a&&String(a.caseId||'')===ziel)add({
      iban:a.iban,label:a.name||'Konto',holder:a.holder||'',bank:a.name||'',bic:a.bic||'',hx:a,
      caseId:a.caseId,caseLabel:a.caseLabel||'',saldo:a.saldo,saldoDate:a.saldoDate,
      currency:a.currency,quelle:'Banking-Verbindung'
    });
  }
  const konten=Array.from(out.values()).map(e=>{
    const hx=e.hx||serverKonten.find(a=>normIban(a&&a.iban)===e.iban)||null;
    return Object.assign({},e,{
      hx:hx,verbunden:!!hx,
      bic:e.bic||(hx&&hx.bic)||'',
      holder:e.holder||(hx&&hx.holder)||'',
      bank:e.bank||(hx&&hx.name)||'',
      saldo:(e.saldo!=null?e.saldo:(hx?hx.saldo:null)),
      saldoDate:e.saldoDate||(hx&&hx.saldoDate)||'',
      currency:e.currency||(hx&&hx.currency)||'EUR'
    });
  });
  konten.sort((x,y)=>String(x.iban).localeCompare(String(y.iban)));
  return {konten:konten,fehler:''};
}
window.__bankFallKonten=function(caseId){return bkKontenFuerFall(caseId)};
/* limit ausdruecklich mitsenden: der Server deckelt sonst auf 800 und sortiert booking_date
   DESC - es fielen also die AELTESTEN Buchungen weg (bei einer Jahresrechnungslegung genau der
   Jahresanfang), und zwar ohne jede Meldung. */
window.__bankTxnsForPeriod=async function(iban,vonIso,bisIso){
  const LIMIT=2000;
  const i=normIban(iban);
  if(!i)return {rows:[],gekappt:false,limit:LIMIT,mehr:0};
  const bau=(von,bis,lim)=>'/api/bank/transactions?iban='+encodeURIComponent(i)
    +(von?('&from='+encodeURIComponent(von)):'')
    +(bis?('&to='+encodeURIComponent(bis)):'')
    +'&limit='+lim;
  const r=await api('GET',bau(vonIso,bisIso,LIMIT));
  const rows=(r&&r.transactions)||[];
  /* Genau LIMIT Zeilen heisst NICHT automatisch, dass etwas fehlt - der Zeitraum kann exakt
     aufgehen. Der Server deckelt selbst bei 2000 (Math.min(2000,limit) in routes/bank.js), ein
     'limit+1' bringt also nichts, und eine Gesamtzahl oder ein hasMore liefert die Route nicht.
     Deshalb wird nachgefragt statt geraten - nur in diesem seltenen Randfall, hoechstens zwei
     zusaetzliche Abfragen:
       a) Liegt VOR dem aeltesten gelieferten Buchungstag noch etwas im Zeitraum? (limit=1)
       b) Hat der aelteste Tag selbst mehr Buchungen, als wir davon bekommen haben?
     Nur wenn eine der beiden Fragen ja ergibt, gilt der Abruf als gekappt. Ist es nicht
     entscheidbar (keine Buchungstage), wird zur sicheren Seite gewarnt. */
  let gekappt=false,mehr=0;
  if(rows.length>=LIMIT){
    const tage=rows.map(x=>String((x&&x.bookingDate)||'')).filter(Boolean).sort();
    const aeltester=tage[0]||'';
    if(!aeltester){gekappt=true}
    else{
      const d=new Date(aeltester+'T12:00:00');
      d.setDate(d.getDate()-1);
      const davor=isNaN(d)?'':d.toISOString().slice(0,10);
      if(davor&&(!vonIso||davor>=vonIso)){
        const p1=await api('GET',bau(vonIso,davor,1));
        const n1=((p1&&p1.transactions)||[]).length;
        if(n1>0){gekappt=true;mehr=n1}
      }
      if(!gekappt){
        const p2=await api('GET',bau(aeltester,aeltester,LIMIT));
        const n2=((p2&&p2.transactions)||[]).length;
        const haben=rows.filter(x=>String((x&&x.bookingDate)||'')===aeltester).length;
        if(n2>haben){gekappt=true;mehr=n2-haben}
        else if(n2>=LIMIT&&haben>=LIMIT){gekappt=true}
      }
    }
  }
  return {rows:rows,gekappt:gekappt,limit:LIMIT,mehr:mehr};
};
window.__bank=A;
/* Buerofinanzen Stufe 2, Punkt 1: Die gemeinsame Filterleiste liegt im Schalen-Block und
   kann S nicht sehen - nur window.* ueberquert Blockgrenzen. GESETZT wird weiter ueber das
   vorhandene window.__bank (A.konto/A.zeitraum); hier kommt nur der LESENDE Gegenpart dazu,
   samt der beiden Auswahllisten. Ohne ihn muesste die Leiste den Zustand raten. */
window.__bankFilter=function(){
  return {
    konto:S.kontoFilter,
    zeitraum:S.zeitraum,
    konten:fallKonten().filter(k=>k.verbunden).map(k=>({iban:k.iban,label:(k.hx&&k.hx.name)||k.label||fmtIban(k.iban)})),
    zeitraeume:ZEITRAEUME.map(z=>({wert:z.wert,label:z.label}))
  };
};
/* Punkt 3: Zaehlt fuer „Was liegt an" der Buerofinanzen - ueber DIESELBE Ladefunktion und
   dieselbe Kontenauswahl wie der Reiter „Konten & Zahlungen". Bewusst OHNE S.kontoFilter:
   der Ueberblick soll zeigen, was insgesamt aussteht, nicht was gerade gefiltert ist -
   sonst verschwindet Arbeit aus dem Blick, nur weil daneben ein Konto gewaehlt ist. */
window.__bankOffenZaehlen=async function(){
  const [acc,ord]=await Promise.all([api('GET','/api/bank/accounts'),api('GET','/api/bank/orders')]);
  const verbunden=(acc.accounts||[]).filter(a=>!a.caseId),ibans=new Set(verbunden.map(a=>normIban(a.iban)));
  const eigene=(ord.orders||[]).filter(o=>ibans.has(normIban(o.kontoIban))),mitSaldo=verbunden.filter(a=>a.saldo!=null);
  const counts=await Promise.all(verbunden.map(async a=>{const r=await api('GET','/api/bank/transactions?iban='+encodeURIComponent(a.iban)+'&from='+datumIsoLokal(zeitraumVon())+'&limit=2000');return(r.transactions||[]).length}));
  return {zurFreigabe:eigene.filter(o=>o.status==='entwurf').length,freigegeben:eigene.filter(o=>o.status==='freigegeben').length,saldo:mitSaldo.length?mitSaldo.reduce((sum,a)=>sum+Number(a.saldo),0):null,konten:verbunden.length,umsatzAnzahl:counts.reduce((sum,n)=>sum+n,0)};
};

/* Banking #5 (2026-07-26): Umsatz als Handkassen-Buchung uebernehmen. Schreibt in den im
   Fallwechsler ANGEZEIGTEN Fall - falluebergreifend sicher ueber window.__withCaseWrite
   (Voll-Blob-Cache-Sync). Dublettenschutz ueber sourceRef 'bank:<Transaktions-Id>'. */
window.__bank.toHandkasse=async function(txId){
  if(S.officeMode){try{toast('Büro-Umsätze können nicht in die Handkasse eines Falls übernommen werden.')}catch(_e){};return}
  let tx=null;
  tx=sichtTxns().find(x=>String(x.id)===String(txId))||null;
  if(!tx){try{toast('Umsatz nicht mehr in der Ansicht.')}catch(_e){}return}
  /* Fallwechsler des Banken-Moduls heisst caseSel ('' = geoeffneter Fall) - NICHT caseId,
     das gehoert einem anderen Modul-Block. */
  const zielId=alleFaelleAktiv()?(tx._caseId||''):(S.caseSel||(window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'');
  if(!zielId){try{toast('Dieser Umsatz ist keinem Fall zugeordnet.')}catch(_e){};return}
  const schreib=async function(){
    const cd=state.caseData||(state.caseData={});
    cd.handkasse=Array.isArray(cd.handkasse)?cd.handkasse:[];
    const ref='bank:'+String(tx.id);
    if(cd.handkasse.some(h=>h&&h.sourceRef===ref)){try{toast('Dieser Umsatz ist bereits in der Handkasse verbucht.')}catch(_e){};return false}
    cd.handkasse.push({id:'hk'+Date.now().toString(36)+Math.floor(Math.random()*46656).toString(36),
      date:String(tx.bookingDate||'').slice(0,10),type:(Number(tx.amount)||0)<0?'ausgabe':'einnahme',
      recipient:String(tx.counterparty||''),purpose:String(tx.purpose||'').slice(0,300),
      amount:Math.abs(Number(tx.amount)||0),sourceRef:ref});
    return true};
  let okFlag=null;
  if(typeof window.__withCaseWrite==='function'&&zielId){await window.__withCaseWrite(zielId,async function(){okFlag=await schreib()})}
  else{okFlag=await schreib();try{saveState()}catch(_e){}}
  if(okFlag)try{toast('Als Handkassen-Buchung übernommen ('+fmtN(Math.abs(Number(tx.amount)||0))+' €).')}catch(_e){}
};
/* Rueckfallweg ohne FinTS: MT940/CAMT-Datei -> Server-Parser -> bank_transactions (dedupe). */
window.__bankSettingsImportFile=function(btn){
  const inp=document.createElement('input');inp.type='file';inp.accept='.sta,.txt,.mt940,.940,.xml,.camt';
  if(bmMobile()){inp.dataset.mobileSourceKind='bank-statement';inp.dataset.mobileCaseId=S.officeMode?'':S.caseSel||String(window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId||'');inp.setAttribute('aria-label','Kontoauszug auswählen');document.body.append(inp);inp.hidden=true}
  inp.onchange=async function(){
    const f=inp.files&&inp.files[0];inp.remove();if(!f)return;
    const text=await f.text();
    const senden=async function(iban){return api('POST','/api/bank/import-file',iban?{text:text,iban:iban}:{text:text})};
    try{
      let r;
      try{r=await senden('')}
      catch(e1){
        if(/IBAN/i.test(String(e1.message||''))){
          const iban=prompt('Die Datei nennt keine Konto-IBAN. Bitte IBAN des Kontos eingeben:','');
          if(!iban)return;r=await senden(iban);
        }else throw e1;
      }
      /* V1.59.2 (Freigabe 4): Eine Datei kann jetzt mehrere Kontoauszuege enthalten; die Route
         spielt sie je Konto ein und meldet das in r.konten zurueck. Der alte Text nannte nur die
         erste IBAN - bei einer Sammeldatei waere das eine falsche Auskunft. */
      try{
        const konten=(r&&Array.isArray(r.konten))?r.konten:null;
        const wo=(konten&&konten.length>1)
          ?(konten.length+' Konten: '+konten.map(function(k){return String(k.iban||'').slice(0,8)+'… '+k.neu+' neu'}).join(', '))
          :(String(r.iban||'').slice(0,8)+'…: '+r.neu+' neu, '+r.uebersprungen+' bereits vorhanden');
        toast('Import ('+r.format.toUpperCase()+', '+wo+').');
      }catch(_e){}
      if(bmMobile()&&BM.settings&&document.getElementById('bkSettingsHost'))await window.__bankRenderSettings(document.getElementById('bkSettingsHost'),{});
      else if(bmVisible())await ladeAlles();
      else if(typeof lade==='function')lade();
    }catch(e){alert('Import fehlgeschlagen: '+String(e.message||e))}
  };
  if(bmMobile()){const change=inp.onchange;inp.onchange=()=>bmRun(change,[])}
  inp.click();
};


/* ---------- Schuldenregulierung -> Banking ---------- */
window.__bankOrderFromSrDialog=function(){
  const g=id=>document.getElementById(id);
  if(!g('srPayCdtrIban')){T('Zahlungsdialog nicht gefunden.');return}
  const intervall=(g('srPayIntervall')&&g('srPayIntervall').value)||'';
  const vor={empfaengerName:(g('srPayCdtrNm')&&g('srPayCdtrNm').value)||'',
    empfaengerIban:(g('srPayCdtrIban')&&g('srPayCdtrIban').value)||'',
    empfaengerBic:(g('srPayCdtrBic')&&g('srPayCdtrBic').value)||'',
    betrag:(g('srPayAmt')&&g('srPayAmt').value)||'',
    zweck:(g('srPayZweck')&&g('srPayZweck').value)||'',
    termin:(g('srPayDate')&&g('srPayDate').value)||'',
    kontoIban:(g('srPayDbtrIban')&&g('srPayDbtrIban').value)||'',
    source:'debt',sourceRef:(g('srPayDebtId')&&g('srPayDebtId').value)||''};
  if(intervall){
    vor.intervall=intervall;
    vor.ausfuehrungstag=(g('srPayIntervallTag')&&g('srPayIntervallTag').value)||String(Math.min(28,Math.max(1,parseInt(String(vor.termin).slice(8,10),10)||1)));
    vor.startDate=vor.termin;
    vor.endDate=(g('srPayIntervallEnde')&&g('srPayIntervallEnde').value)||'';
  }
  try{if(typeof window.__srPayClose==='function')window.__srPayClose()}catch(_e){}
  window.openBankingModal();
  /* Formular erst nach dem Laden oeffnen - ladeAlles() zeichnet sonst darueber. Ohne Intervall
     entsteht ein normaler Zahlungsentwurf, mit Intervall die vorbereitete Wiederholungszahlung. */
  const warte=setInterval(()=>{if(!S.lade){clearInterval(warte);if(intervall)A.recForm(vor);else A.payForm(vor)}},150);
  setTimeout(()=>clearInterval(warte),8000);
};

/* ---------- AutoDoku ---------- */
function dokuEintrag(orderId){
  /* Nutzt das bestehende 'transfer'-Preset der AutoDoku (Finanzen, Vermoegen & Schulden ->
     "Zahlung veranlasst"). sourceId+action sind PFLICHT - ohne sie steigt die Funktion
     wortlos aus (Nutzerfund 2026-07-26). caseId+caseLabel sorgen dafuer, dass der Eintrag
     im Fall der Ueberweisung landet, auch wenn per Fallwechsler ein anderer offen ist. */
  try{
    const o=S.orders.find(x=>x.id===orderId);
    if(!o||typeof window.createAutoDokuEntry!=='function')return;
    const hit=S.caseMap[normIban(o.kontoIban)]||null;
    window.createAutoDokuEntry({sourceModule:'transfer',sourceId:'bank-'+o.id,action:'submitted',
      payload:{caseId:(o.caseId||(hit&&hit.caseId)||''),caseLabel:(hit&&hit.label)||'',
        recipient:o.empfaengerName,actor:o.empfaengerName,amount:(o.betragCents/100),
        date:(o.termin||new Date().toISOString().slice(0,10)),
        purpose:o.zweck+' · eingereicht über Hibiscus Payment Server (End-to-End '+o.endToEndId+')'}});
  }catch(_e){}
}

/* ---------- Einstellungs-Panel (Admin-Tab + Einstellungen-Submenue, geteilt) ---------- */
window.__bankRenderSettings=async function(host,opts){
  opts=opts||{};
  if(!host)return;
  const kann=darfVerwalten();
  host.innerHTML='<p>Lade …</p>';
  let cfg=null,accounts=[],assignableCases=[],err='';
  try{cfg=await api('GET','/api/bank/config');const a=await api('GET','/api/bank/accounts');accounts=a.accounts||[];assignableCases=a.assignableCases||[]}
  catch(e){err=String(e.message||e)}
  if(err&&!cfg){host.innerHTML='<div class="bk2"><div class="bk2-err">'+esc(err)+'</div></div>';return}
  const officeAccounts=accounts.filter(a=>!a.caseId);
  const importAccount=officeAccounts.find(a=>(a.transactionCount||0)>0)||officeAccounts[0]||null;
  const importOptions=officeAccounts.map(a=>'<option value="'+att(a.iban)+'" data-from="'+att(a.transactionFrom||'')+'" data-to="'+att(a.transactionTo||'')+'" data-count="'+att(String(a.transactionCount||0))+'" data-open="'+att(String(a.unimportedCount||0))+'" '+(importAccount&&a.id===importAccount.id?'selected':'')+'>'
    +esc(a.name)+' · '+esc(String(a.transactionCount||0))+' Umsätze</option>').join('');
  const assignmentControl=a=>{
    const autoLabel=a.automaticCaseLabel||'Büro / nicht zugeordnet';
    const current=a.assignmentMode==='manual'?(a.manualCaseId?('case:'+a.manualCaseId):'office'):'auto';
    const canChange=kann&&a.canChangeAssignment!==false;
    if(!canChange){
      return '<div>'+esc(a.caseLabel||'Büro / nicht zugeordnet')+'</div><div class="bk2-zweck">'
        +esc(a.assignmentMode==='manual'?'manuell zugeordnet':('automatisch · '+autoLabel))+'</div>';
    }
    const opts=['<option value="auto" '+(current==='auto'?'selected':'')+'>Automatisch · '+esc(autoLabel)+'</option>',
      '<option value="office" '+(current==='office'?'selected':'')+'>Büro / nicht zugeordnet (manuell)</option>'];
    assignableCases.forEach(c=>opts.push('<option value="case:'+att(c.id)+'" '+(current==='case:'+c.id?'selected':'')+'>'+esc(c.label)+'</option>'));
    return '<select class="bk2-case-assign" data-bank-account-id="'+att(a.id)+'" aria-label="Konto einem Fall zuordnen" onchange="window.__bankSettingsAssignCase(\''+att(a.id)+'\',this.value,this)">'
      +opts.join('')+'</select><div class="bk2-zweck">'
      +esc(a.assignmentMode==='manual'?'Manuelle Zuordnung hat Vorrang.':'IBAN-Abgleich aus den Fall-Stammdaten.')+'</div>';
  };
  const kontoZeilen=accounts.map(a=>'<tr><td><input type="checkbox" '+(a.enabled?'checked':'')+' '+(kann?'':'disabled')+' onchange="window.__bankSettingsToggle(\''+att(a.id)+'\',this.checked)" style="width:auto"></td>'
    +'<td><div>'+esc(a.name)+'</div><div class="bk2-zweck">'+esc(fmtIban(a.iban))+'</div></td>'
    +'<td>'+assignmentControl(a)+'</td>'
    +'<td><strong>'+esc(String(a.transactionCount||0))+'</strong><div class="bk2-zweck">'+((a.transactionCount||0)>0?esc((a.unimportedCount||0)+' offen'):'keine')+'</div></td>'
    +'<td class="amt '+((a.saldo||0)<0?'neg':'pos')+'">'+(a.saldo==null?'–':esc(fmtN(a.saldo)))+'</td></tr>').join('');
  host.innerHTML='<div class="bk2"><div class="bk2-settings-grid">'
    +'<div class="bk2-panel"><div class="bk2-panel-t">Hibiscus Payment Server</div>'
    +'<div class="bk2-hint" style="margin-bottom:10px">Hibiscus läuft als eigener Dienst (z. B. Docker-Container) und spricht als <strong>registriertes FinTS-Produkt</strong> selbst mit den Banken - diese Software braucht deshalb keine eigene FinTS-Registrierung. Bankzugänge werden im Hibiscus-Webfrontend eingerichtet. Hier wird die separat veröffentlichte <strong>XML-RPC-Adresse</strong> eingetragen (z. B. <code>http://&lt;server&gt;:8017</code>, Nutzer „admin").</div>'
    +'<div class="bk2-form">'
    +'<label class="wide">XML-RPC-Server-URL<input id="bkCfgUrl" value="'+att(cfg.url||'')+'" '+(kann?'':'disabled')+' placeholder="http://192.168.178.175:8017"></label>'
    +'<label class="wide">Master-Passwort '+(cfg.hasPassword?'(gespeichert - leer lassen zum Behalten)':'')+'<input id="bkCfgPw" type="password" '+(kann?'':'disabled')+' placeholder="'+(cfg.hasPassword?'••••••••':'Master-Passwort')+'"></label>'
    +'<label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="bkCfgSelf" '+(cfg.allowSelfSigned?'checked':'')+' '+(kann?'':'disabled')+' style="width:auto"> Selbstsigniertes Zertifikat akzeptieren</label>'
    +'</div>'
    +(kann?'<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">'
      +'<button type="button" class="bk2-btn primary" onclick="window.__bankSettingsSave(this)">'+IC.check+' Speichern</button>'
      +'<button type="button" class="bk2-btn" onclick="window.__bankSettingsTest(this)">Verbindung testen</button>'
      +'<button type="button" class="bk2-btn" onclick="window.__bankSettingsRefresh(this)" title="Kontenstammdaten und aktuelle Salden neu laden">'+IC.reload+' Konten &amp; Salden aktualisieren</button>'
      +'</div>':'<div class="bk2-hint">Zum Ändern wird das Recht „Banking-Verbindung verwalten" benötigt.</div>')
    +'<div id="bkCfgMsg" style="margin-top:8px"></div>'
    +'</div>'
    +'<div class="bk2-panel"><div class="bk2-panel-t">Automatischer Abruf</div>'
    +'<div class="bk2-form">'
    +'<label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="bkCfgSync" '+(cfg.syncEnabled?'checked':'')+' '+(kann?'':'disabled')+' style="width:auto"> Umsätze automatisch abrufen</label>'
    +'<label>Intervall (Minuten)<input id="bkCfgInt" type="number" min="15" max="1440" value="'+att(String(cfg.syncIntervalMin||240))+'" '+(kann?'':'disabled')+'></label>'
    +'</div>'
    +'<div class="bk2-hint" style="margin-top:8px">Letzter Abruf: '+(cfg.lastSyncAt?esc(cfg.lastSyncAt)+' Uhr':'noch nie')+(cfg.lastSyncStatus?(' · '+esc(cfg.lastSyncStatus)):'')+'<br>Fällige Intervall-Zahlungen werden beim ersten Abruf des Tages als Entwürfe erzeugt - eingereicht wird immer von Hand.</div>'
    +'<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button type="button" class="bk2-btn" onclick="window.__bankSettingsSyncNow(this)">'+IC.reload+' Umsätze jetzt abrufen</button>'
    +'<button type="button" class="bk2-btn" onclick="window.__bankSettingsImportFile(this)" title="Rückfallweg ohne FinTS: von der Bank heruntergeladene Kontoauszugs-Datei einspielen (MT940 .sta oder CAMT.053 .xml)">'+IC.into+' Kontoauszug-Datei importieren</button></div>'
    +'</div>'
    +'</div>'
    +'<div class="bk2-panel"><div class="bk2-panel-t">Abgerufene Umsätze in Büro-Finanzen übernehmen</div>'
    +(importAccount?'<div class="bk2-form">'
      +'<label>Konto<select id="bkOffKonto" onchange="window.__bankSettingsAccountChanged()">'+importOptions+'</select></label>'
      +'<label>Von<input id="bkOffVon" type="date" value="'+att(importAccount.transactionFrom||'')+'" onchange="window.__bankSettingsPreviewOffice()"></label>'
      +'<label>Bis<input id="bkOffBis" type="date" value="'+att(importAccount.transactionTo||'')+'" onchange="window.__bankSettingsPreviewOffice()"></label>'
      +'<label>Als<select id="bkOffArt"><option value="geschaeftlich">Geschäftlich</option><option value="privat">Privat</option></select></label>'
      +'</div>'
      +'<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">'
      +'<button type="button" class="bk2-btn" onclick="window.__bankSettingsPreviewOffice()">'+IC.reload+' Umsätze anzeigen</button>'
      +'<button type="button" class="bk2-btn primary" id="bkOffImportBtn" onclick="window.__bankSettingsImportOffice(this)">'+IC.into+' In Büro-Finanzen übernehmen</button>'
      +'</div>'
      +'<div id="bkOffPreview" style="margin-top:10px"><div class="bk2-hint">Umsätze werden geladen …</div></div>'
      :'<div class="bk2-empty">Kein Bürokonto verfügbar.</div>')
    +'</div>'
    +'<div class="bk2-panel"><div class="bk2-panel-t">Konten ('+accounts.length+')</div>'
    +(accounts.length?'<div class="bk2-scroll" style="max-height:220px"><table class="bk2-tab"><thead><tr><th style="width:36px">Abruf</th><th>Konto</th><th>Zuordnung</th><th style="width:90px">Umsätze</th><th style="width:110px;text-align:right">Saldo</th></tr></thead><tbody>'+kontoZeilen+'</tbody></table></div>'
      :'<div class="bk2-empty">Noch keine Konten - Verbindung einrichten und „Konten aktualisieren" drücken.</div>')
    +'<div class="bk2-hint" style="margin-top:8px">Standard ist die automatische Zuordnung über die IBAN in den Fall-Stammdaten. Eine manuelle Auswahl hat Vorrang; mit „Automatisch" wird wieder der IBAN-Abgleich verwendet.</div>'
    +'</div>'
    +'</div>';
  if(importAccount)setTimeout(()=>{if(document.getElementById('bkOffKonto'))window.__bankSettingsPreviewOffice()},0);
};
function cfgMsg(html){const el=document.getElementById('bkCfgMsg');if(el)el.innerHTML=html}
function bankSettingsPayload(){
  const g=id=>document.getElementById(id);
  return {url:g('bkCfgUrl').value,password:g('bkCfgPw').value,
    allowSelfSigned:g('bkCfgSelf').checked,syncEnabled:g('bkCfgSync')?g('bkCfgSync').checked:false,
    syncIntervalMin:g('bkCfgInt')?g('bkCfgInt').value:240};
}
async function bankSettingsPersist(showMessage){
  await api('PUT','/api/bank/config',bankSettingsPayload());
  if(showMessage)cfgMsg('<div class="bk2-ok">Gespeichert.</div>');
}
window.__bankSettingsSave=async function(){
  try{
    await bankSettingsPersist(true);
  }catch(e){cfgMsg('<div class="bk2-err">'+esc(e.message)+'</div>')}
};
window.__bankSettingsTest=async function(){
  cfgMsg('<div class="bk2-hint">Verbindung wird geprüft …</div>');
  try{
    const r=await api('POST','/api/bank/test',bankSettingsPayload());
    cfgMsg('<div class="bk2-ok">Verbunden'+(r.url?' mit '+esc(r.url):'')+' - Hibiscus meldet '+r.konten+' Konto/Konten.</div>')
  }
  catch(e){cfgMsg('<div class="bk2-err">'+esc(e.message)+'</div>')}
};
window.__bankSettingsRefresh=async function(btn){
  try{
    await bankSettingsPersist(false);
    const r=await api('POST','/api/bank/accounts/refresh');cfgMsg('<div class="bk2-ok">'+r.konten+' Konto/Konten übernommen.</div>');
    const host=btn.closest('.bk2').parentElement;window.__bankRenderSettings(host,{});indikator()}
  catch(e){cfgMsg('<div class="bk2-err">'+esc(e.message)+'</div>')}
};
window.__bankSettingsSyncNow=async function(btn){
  cfgMsg('<div class="bk2-hint">Umsätze werden abgerufen …</div>');
  try{const r=await api('POST','/api/bank/sync',{days:60});
    cfgMsg('<div class="bk2-ok">Abruf abgeschlossen: '+r.gesamt+' Umsätze gelesen, '+r.neu+' neu gespeichert.</div>');
    const host=btn.closest('.bk2').parentElement;window.__bankRenderSettings(host,{})}
  catch(e){cfgMsg('<div class="bk2-err">'+esc(e.message)+'</div>')}
};
window.__bankSettingsToggle=async function(id,an){
  try{await api('PUT','/api/bank/accounts/'+encodeURIComponent(id),{enabled:!!an})}
  catch(e){T(e.message)}
};
window.__bankSettingsAssignCase=async function(id,value,select){
  const host=select&&select.closest('.bk2')&&select.closest('.bk2').parentElement;
  if(select)select.disabled=true;
  try{
    const payload=value==='auto'?{mode:'auto'}:(value==='office'?{mode:'manual',caseId:null}:{mode:'manual',caseId:String(value||'').replace(/^case:/,'')});
    const r=await api('PUT','/api/bank/accounts/'+encodeURIComponent(id)+'/case',payload);
    try{toast(r.assignmentMode==='manual'
      ?(r.caseLabel?'Konto manuell „'+r.caseLabel+'“ zugeordnet.':'Konto manuell als Büro / nicht zugeordnet geführt.')
      :'Automatische IBAN-Zuordnung wieder aktiviert.')}catch(_e){}
    if(host)await window.__bankRenderSettings(host,{});
    indikator();
  }catch(e){
    if(select)select.disabled=false;
    T(e.message);
  }
};
window.__bankSettingsAccountChanged=function(){
  const g=id=>document.getElementById(id),sel=g('bkOffKonto'),opt=sel&&sel.selectedOptions&&sel.selectedOptions[0];
  if(!opt)return;
  if(g('bkOffVon'))g('bkOffVon').value=opt.dataset.from||'';
  if(g('bkOffBis'))g('bkOffBis').value=opt.dataset.to||'';
  window.__bankSettingsPreviewOffice();
};
window.__bankSettingsPreviewOffice=async function(){
  const g=id=>document.getElementById(id);
  const host=g('bkOffPreview'),sel=g('bkOffKonto'),btn=g('bkOffImportBtn');
  if(!host||!sel||!sel.value)return;
  const opt=sel.selectedOptions&&sel.selectedOptions[0],count=Number(opt&&opt.dataset.count||0),offen=Number(opt&&opt.dataset.open||0);
  if(btn)btn.disabled=count===0;
  if(count===0){host.innerHTML='<div class="bk2-empty">Für dieses Konto wurden noch keine Umsätze abgerufen.</div>';return}
  host.innerHTML='<div class="bk2-hint">Buchungen werden geladen …</div>';
  try{
    const qs=new URLSearchParams({iban:sel.value,from:g('bkOffVon')?g('bkOffVon').value:'',to:g('bkOffBis')?g('bkOffBis').value:'',limit:'8'});
    const r=await api('GET','/api/bank/transactions?'+qs.toString()),rows=r.transactions||[];
    host.innerHTML='<div class="bk2-hint"><strong>'+count+' Umsätze abgerufen</strong> · '+offen+' noch nicht in Büro-Finanzen übernommen'
      +(opt&&opt.dataset.from?' · '+esc(opt.dataset.from)+' bis '+esc(opt.dataset.to):'')+'</div>'
      +(rows.length?'<div class="bk2-scroll" style="max-height:230px;margin-top:8px"><table class="bk2-tab"><thead><tr><th style="width:88px">Datum</th><th>Gegenüber / Zweck</th><th style="width:105px">Status</th><th style="width:110px;text-align:right">Betrag</th></tr></thead><tbody>'
        +rows.map(t=>'<tr><td>'+esc(t.bookingDate||'')+'</td><td><div>'+esc(t.counterparty||'—')+'</div><div class="bk2-zweck">'+esc(t.purpose||'')+'</div></td>'
          +'<td>'+(t.imported?'<span class="bk2-src">übernommen</span>':'offen')+'</td><td class="amt '+((t.amount||0)<0?'neg':'pos')+'">'+esc(fmtN(t.amount||0))+'</td></tr>').join('')
        +'</tbody></table></div>':'<div class="bk2-empty">Im gewählten Zeitraum liegen keine Umsätze.</div>');
  }catch(e){host.innerHTML='<div class="bk2-err">'+esc(e.message)+'</div>'}
};
window.__bankSettingsImportOffice=async function(btn){
  const g=id=>document.getElementById(id);
  if(!g('bkOffKonto')||!g('bkOffKonto').value){T('Kein Bürokonto verfügbar.');return}
  try{
    const r=await api('POST','/api/bank/import-office',{iban:g('bkOffKonto').value,from:g('bkOffVon').value,to:g('bkOffBis').value,konto:g('bkOffArt').value});
    T(r.neu>0?(r.neu+' Buchungen in die Büro-Finanzen übernommen ('+(r.dubletten||0)+' Dubletten übersprungen).'):(r.hinweis||'Nichts Neues zu übernehmen.'));
    const host=document.getElementById('bkSettingsHost');if(host)await window.__bankRenderSettings(host,{});
  }catch(e){T(e.message)}
};
window.__bankOpenSettingsModal=function(){
  /* Online abgeloest: aufgegangen im Bereich „Banking" (das Menue ruft __bankRenderSettings).
     Demo: der Einstellungsbereich „banking" ist online-only verdrahtet und liefe ins Leere -
     die Vorführung nimmt den direkten Modal-Weg, dessen Abrufe die Attrappe beantwortet. */
  if(!window.__adSnapshotId&&!window.__demoModus&&window.openEinstellungenApp)return window.openEinstellungenApp('banking');
  document.getElementById('modalTitle').textContent='Banking-Einstellungen';
  document.getElementById('modalBody').innerHTML='<div id="bkSettingsHost"></div>';
  document.getElementById('modal').classList.remove('hidden');
  window.__bankRenderSettings(document.getElementById('bkSettingsHost'),{});
};

/* ---------- Sidebar-Eintraege ---------- */
function fallakteButtonHTML(){
  return '<button type="button" class="service-accounts-btn no-print" data-bank-menu onclick="window.openBankingModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg">'+IC.bank+'</span><span>Banken</span></span><span class="ai-status-indicator" data-bank-status title="Keine verknüpften Konten für diesen Fall" style="margin-left:auto">0</span></button>';
}
function settingsButtonHTML(){
  return '<button type="button" class="service-accounts-btn no-print" data-bank-settings-menu onclick="window.__bankOpenSettingsModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg">'+IC.bank+'</span><span>Banking-Einstellungen</span></span><span class="ai-status-indicator" data-bank-status title="Keine verknüpften Konten für diesen Fall" style="margin-left:auto">0</span></button>';
}
function install(){
  if(!window.__wieOnline())return; /* Banking braucht den Server - in der Vorführung die RAM-Attrappe */
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    /* v183: NICHT mehr direkt in den Gruppenkoerper. Der MutationObserver der Seitenleiste
       beobachtet {childList:true} auf .sidebar-bottom - also nur deren DIREKTE Kinder. Ein
       Knopf, der als Enkelkind in den Gruppenkoerper gehaengt wird, loest kein Nachsortieren
       aus; er bleibt liegen, wo er eingefuegt wurde (am Ende der Gruppe), und die Matcher-
       Liste kommt nie zum Zug. Alle anderen Module haengen ihren Knopf an box - hier jetzt
       auch. regroup() zieht ihn danach an die in GROUPS festgelegte Stelle. */
    if(!box.querySelector('[data-bank-menu]')){
      box.insertAdjacentHTML('beforeend',fallakteButtonHTML());
    }
    if(!box.querySelector('[data-bank-settings-menu]')){
      box.insertAdjacentHTML('beforeend',settingsButtonHTML());
    }
  });
}
async function indikator(){
  try{
    if(!window.__wieOnline())return; /* Demo: api() antwortet aus __bankDemoApi */
    const r=await api('GET','/api/bank/accounts');
    const activeId=String((window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'');
    const fallIbanSet=new Set(fallIbans().map(k=>normIban(k.iban)).filter(Boolean));
    const count=(r.accounts||[]).filter(account=>{
      if(activeId)return String(account.caseId||'')===activeId;
      return fallIbanSet.has(normIban(account.iban));
    }).length;
    document.querySelectorAll('[data-bank-status]').forEach(el=>{
      el.className='ai-status-indicator';
      el.textContent=String(count);
      el.title=count===0?'Keine verknüpften Konten für diesen Fall.':count+(count===1?' verknüpftes Konto für diesen Fall.':' verknüpfte Konten für diesen Fall.');
    });
  }catch(_e){}
}
/* Banking-Einstellungen bleiben mit Originalfeldern, Rechten und Importwegen erreichbar. */
function bmInstallSettings(){
 const originalOpen=window.__bankOpenSettingsModal,originalRender=window.__bankRenderSettings;
 window.__bankOpenSettingsModal=function(){
  if(!bmMobile())return originalOpen();
  if(BM.busy||S.invoiceBusy)return;
  const enter=async()=>{
   if(!document.getElementById('bkHost'))document.getElementById('modalBody').innerHTML='<div id="bkHost"></div>';
   BM.settings=true;BM.detail=null;BM.error='';const host=bmNode('div','bk-mobile-settings');host.id='bkSettingsHost';
   const leave=()=>{const done=()=>{BM.settings=false;BM.guard=null;void ladeAlles()};if(BM.guard)BM.guard.leave(done);else done()};
   const v=bmMount('form','Banking-Einstellungen','Verbindung, Konten und Importe',host,[],[],leave);
   document.getElementById('modal').classList.remove('hidden');
   await window.__bankRenderSettings(host,{});
   if(host.isConnected){BM.guard=window.__mobileUI.guardForm({root:v.root,discard:()=>{BM.settings=false;BM.guard=null}});}
  };
  if(BM.guard?.active())return BM.guard.leave(enter);return enter();
 };
 window.__bankRenderSettings=async function(host,opts){
  if(!BM.settings||!bmMobile()||host?.id!=='bkSettingsHost')return originalRender(host,opts);
  const saved=[...host.querySelectorAll('input[id^=bkCfg]')].map(el=>({id:el.id,value:el.value,checked:el.checked}));
  await originalRender(host,opts);if(!host.isConnected)return;
  for(const item of saved){const el=host.querySelector('#'+item.id);if(el){el.value=item.value;el.checked=item.checked}}
  host.querySelectorAll('.bk2-tab').forEach(table=>{table.classList.add('mobile-keep-table');const headings=[...table.querySelectorAll('thead th')].map(th=>th.textContent);table.querySelectorAll('tbody tr').forEach(tr=>[...tr.children].forEach((td,i)=>td.dataset.label=headings[i]||'Abruf'))});
  host.querySelectorAll('input[type=checkbox]:not([id])').forEach(el=>el.setAttribute('aria-label','Kontoabruf aktivieren'));
  const save=host.querySelector('button[onclick*="__bankSettingsSave"]');if(save){BM.view.actionBar.replaceChildren(save);BM.view.actionBar.hidden=false}
 };
 for(const key of ['__bankSettingsSave','__bankSettingsTest','__bankSettingsRefresh','__bankSettingsSyncNow','__bankSettingsToggle','__bankSettingsAssignCase','__bankSettingsImportOffice']){
  const original=window[key];window[key]=async function(...args){if(!bmMobile()||!BM.settings)return original(...args);await bmRun(original,args);if(!BM.error&&['__bankSettingsSave','__bankSettingsRefresh'].includes(key))BM.guard?.accept()};
 }
}
bmInstallSettings();

bmInstallActions();

let bmLastMobile=false;
function bmViewportChanged(){
 const mobile=bmMobile();if(mobile===bmLastMobile)return;
 if(BM.busy||document.querySelector('[data-mobile-chat-layer]'))return;bmLastMobile=mobile;
 if(!document.getElementById('bkHost')||BM.settings)return;
 if(S.payOpen||S.recOpen){BM.formDirty=BM.guard?.dirty()||!BM.guard;const rec=S.recOpen,p=rec?'bkRec':'bkPay',get=s=>document.getElementById(p+s)?.value;
 const vor={kontoIban:get('Konto'),empfaengerName:get('Name'),empfaengerIban:get('Iban'),empfaengerBic:get('Bic'),betrag:get('Amt'),zweck:get('Zweck')};
 if(rec)Object.assign(vor,{intervall:get('Int'),ausfuehrungstag:get('Tag'),startDate:get('Start'),endDate:get('Ende')});else vor.termin=get('Dat');
 if(rec)S.recVor={...S.recVor,...vor};else S.payVor={...S.payVor,...vor};
 BM.guard?.release();BM.guard=null;
 }zeichne();
}
window.addEventListener('resize',()=>setTimeout(bmViewportChanged,0));
new MutationObserver(bmViewportChanged).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
window.addEventListener('keydown',event=>{if(event.key==='Escape'&&bmVisible()&&BM.guard?.active()&&!document.getElementById('mobileOnlineSheet')?.classList.contains('is-open')){
 event.preventDefault();event.stopImmediatePropagation();BM.guard.leave(()=>{BM.guard=null;zeichne()});
}},true);

window.__bankRefreshIndicator=indikator;
window.addEventListener('appLoginReady',()=>{install();indikator()});
setTimeout(()=>{install();indikator()},720);
setInterval(indikator,120000);
let indicatorCaseId=String((window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'');
setInterval(()=>{
  const currentCaseId=String((window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)||'');
  if(currentCaseId===indicatorCaseId)return;
  indicatorCaseId=currentCaseId;
  indikator();
},1000);
})();
