import {bankWindow,type BankWindow} from '@betreuungsbuero/contracts/finance-bank';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {orderDates} from '@betreuungsbuero/contracts/finance-orders';
import {multipleDetails,multipleFields} from './finance-orders-batch.ts';
import {invoiceForm} from './bank-invoice.ts';
import {debtIntervals} from '@betreuungsbuero/contracts/finance-fields';
import {randomUUID} from 'node:crypto';
import type {FintsScope,FintsView,Outcome,Standing} from '@betreuungsbuero/application/fints-ports';
import type {PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {esc,hidden} from './finance-html.ts';

// The route chooses the context. No posted field controls the destination.
type BankingPage=FintsScope & {office?:true};
const endpoint=(s:BankingPage)=>s.office?'/buero-bank':`/faelle/${s.caseId}/onlinebanking`;
export const bankingUrl=(s:BankingPage)=>`${endpoint(s)}?entry=${encodeURIComponent(s.entry)}`;
const ordersUrl=(s:BankingPage)=>s.office?bankingUrl(s)+'&amp;tab=orders':`/faelle/${s.caseId}/zahlungsauftraege`;
const statementUrl=(s:BankingPage)=>s.office?bankingUrl(s)+'&amp;tab=history':`/faelle/${s.caseId}/finanzen/bank?entry=${encodeURIComponent(s.entry)}`;
const fmtDate=(date:string)=>esc(date.split('-').reverse().join('.'));
const money=(value:string)=>esc(value.replace('.',','))+' EUR';
const iban=(value:string)=>esc(value.replace(/(.{4})(?=.)/g,'$1 '));
const post=(s:BankingPage,action:string,revision?:number)=>`<form method="post" action="${endpoint(s)}" autocomplete="off">${hidden('csrf',s.session)}${hidden('entry',s.entry)}${hidden('action',action)}${revision?hidden('revision',revision):''}`;
const finish=(label:string)=>`<button>${esc(label)}</button></form>`;

function login(view:FintsView){
 return `<fieldset><legend>Bankzugang</legend>
 <small>BLZ ${esc(view.blz)} · ${esc(view.host)}. Prüfen Sie die Bankadresse vor der PIN-Eingabe.</small>
 <div class="parts"><label>Benutzerkennung<input name="userId" required maxlength="100" autocapitalize="none" spellcheck="false"></label>
 <label>Kunden-ID (falls erforderlich)<input name="customerId" maxlength="100" autocapitalize="none" spellcheck="false"></label></div>
 <label>Onlinebanking-PIN<input name="pin" type="password" maxlength="99" required autocomplete="off"></label>
 <small>Die PIN gilt für diesen Vorgang. Die Bank fordert bei Bedarf eine TAN oder eine Freigabe in der App an.</small></fieldset>`;
}

function account(v:FintsView){
 return `<div class="account"><small>${esc(v.title)} · ${esc(v.institution)}</small><p><strong>${iban(v.iban)}</strong></p><small>${esc(v.holder)}${v.holder?' · ':''}${v.bound?'FinTS verbunden':'Noch kein FinTS-Zugang'}</small>
 ${v.balance&&v.balanceDay?`<p>Gespeicherter Saldo vom ${fmtDate(v.balanceDay)} · <strong>${money(v.balance)}</strong></p>`:''}</div>`;
}

function paymentFields(holder:string,order?:Partial<Standing>){
 return `<label>Auftraggebername<input name="debtorName" maxlength="70" required value="${esc(holder)}"></label>
 <label>Empfängername<input name="name" maxlength="70" required value="${esc(order?.name)}"></label>
 <div class="parts"><label>Empfänger-IBAN<input name="iban" maxlength="48" required value="${esc(order?.iban)}"></label>
 <label>BIC (falls erforderlich)<input name="bic" maxlength="11" value="${esc(order?.bic)}"></label></div>
 <div class="parts"><label>Betrag in EUR<input name="amount" inputmode="decimal" placeholder="0,00" required maxlength="12" value="${esc(order?.amount?.replace('.',','))}"></label>
 <label>Verwendungszweck<input name="purpose" maxlength="140" value="${esc(order?.purpose)}"></label></div>`;
}

function scheduleFields(order?:Standing){
 return `<fieldset><legend>Ausführung</legend><div class="parts">
 <label>Zeiteinheit<select name="unit"><option value="M">Monat</option><option value="W"${order?.unit==='W'?' selected':''}>Woche</option></select></label>
 <label>Abstand in Monaten oder Wochen<input name="interval" type="number" min="1" max="99" required value="${esc(order?.interval??1)}"></label>
 <label>Ausführungstag<input name="day" type="number" min="1" max="31" required value="${esc(order?.day??1)}" aria-describedby="day-${esc(order?.id??'create')}"></label></div>
 <small id="day-${esc(order?.id??'create')}">Monatstag 1 bis 31 oder Wochentag 1 (Montag) bis 7 (Sonntag). Datum und Tag müssen zusammenpassen.</small>
 <div class="parts"><label>Erste Ausführung<input name="first" type="date" required value="${esc(order?.first)}"></label>
 <label>Letzte Ausführung (optional)<input name="last" type="date" value="${esc(order?.last)}"></label></div></fieldset>`;
}

function payment(p:Standing|PaymentDraft){
 return `<p class="amount">${money(p.amount)}</p><dl>
 <dt>Empfänger</dt><dd>${esc(p.name)}<br>${iban(p.iban)} ${esc(p.bic)}</dd>
 <dt>Verwendungszweck</dt><dd>${esc(p.purpose||'Ohne Verwendungszweck')}</dd>
 ${'date' in p?`<dt>Auftraggeber</dt><dd>${esc(p.debtorName)}<br>${iban(p.debtorIban)}</dd><dt>Ausführung</dt><dd>${fmtDate(p.date)}</dd>`:
 `<dt>Rhythmus</dt><dd>${p.unit==='M'?`Alle ${p.interval} Monat(e) am ${p.day}.`:`Alle ${p.interval} Woche(n), Wochentag ${p.day}`}</dd>
 <dt>Laufzeit</dt><dd>Ab ${fmtDate(p.first)}${p.last?' bis '+fmtDate(p.last):' ohne Enddatum'}</dd>`}</dl>`;
}

export function seriesReview(s:BankingPage,draft:PaymentDraft,recurrence:{interval:string;through:string},fields:Record<string,string>){
  const dates=orderDates(draft.date,recurrence);
  const review=dates.map(d=>`<li>${esc(d.split('-').reverse().join('.'))} · ${esc(draft.amount.replace('.',','))} EUR</li>`).join('');
  return `<h2>Termine der Überweisungsserie prüfen</h2><p>${esc(draft.name)} · ${esc(draft.iban)} · ${esc(draft.purpose)}</p>
    <p>Fehlt der gewählte Tag, gilt der Monatsletzte. Für jeden Termin wird ein eigener Entwurf angelegt.</p>
    <ol>${review}</ol><form method="post">${hidden('csrf',s.session)}${hidden('entry',s.entry)}
    ${Object.entries(fields).filter(([k])=>k!=='reviewed').map(([k,v])=>hidden(k,v)).join('')}${hidden('reviewed','yes')}
    <button>${dates.length} Entwürfe speichern</button></form><a href="${bankingUrl(s)}&amp;tab=draft">Abbrechen</a>`;
 }

export function draftReview(s:BankingPage,p:PaymentDraft,id:string,revision:number,series?:{interval:string;through:string}){
 if(series)return `<p role="status">Die Überweisungsserie ist als Entwurf gespeichert. Die Bank hat noch keinen Auftrag erhalten.</p>
 <article><h2>Überweisungsserie</h2>${payment(p)}<p>${esc(series.interval)} bis ${fmtDate(series.through)}</p>
 <p>Prüfen Sie die einzelnen Termine in den Zahlungsaufträgen. Jede Überweisung muss separat freigegeben und an die Bank gesendet werden.</p>
 <a href="${ordersUrl(s)}">Zu den Zahlungsaufträgen</a></article>`;
 return `<p role="status">Entwurf gespeichert. Die Bank hat noch keinen Auftrag erhalten.</p>
 ${post(s,'approve',revision)}${hidden('id',id)}${hidden('mutationId',randomUUID())}
 <h2>Überweisung prüfen</h2>${payment(p)}<p>Nach der Freigabe starten Sie den Bankdialog gesondert.</p>
 ${finish('Geprüften Auftrag freigeben')}<p><a href="${ordersUrl(s)}">Zum Auftrag und zur Stornierung</a></p>`;
}

function pending(s:BankingPage,v:FintsView){
 return v.pending.map(p=>`<aside role="alert"><h2>Bankstatus eines Dauerauftrags ungeklärt</h2>
 <p>${esc(p.at)}</p><div class="review">${esc(p.details)}</div>
 <p>Prüfen Sie den Bestand bei der Bank. Bis zur Klärung bleiben Änderungen an Daueraufträgen gesperrt.</p></aside>
 ${v.canPay?`<details><summary>Prüfung dokumentieren und Sperre aufheben</summary>${post(s,'resolve',v.revision)}${hidden('id',p.id)}
 <label>Prüfergebnis mit Nachweis<textarea name="note" required maxlength="2000"></textarea></label>
 <p>Diese Dokumentation sendet keinen Auftrag an die Bank.</p>${finish('Klärung bestätigen')}</details>`:''}`).join('');
}

export function requestedWindow(q:URLSearchParams){
 if(!q.has('from')&&!q.has('through'))return;
 if(q.has('order')||(q.get('tab')??'sync')!=='sync')throw financeInvalid();
 return bankWindow({from:q.get('from'),through:q.get('through')});
}
function sync(s:BankingPage,v:FintsView,today:string,w?:BankWindow){
 if(w&&w.through>today)throw financeInvalid('Das Ende des Abrufs darf nicht in der Zukunft liegen.');
 const past=new Date(Date.parse(today)-29*86400000).toISOString().slice(0,10);
 return `${post(s,'sync',v.revision)}<h2>Umsätze abrufen</h2>
 <p><a href="${statementUrl(s)}">Gespeicherte Umsätze anzeigen</a></p>
 <p>Bei langen Abrufen sind mehrere Freigaben möglich. Wählen Sie den gewünschten Zeitraum. Wie weit die Buchungen zurückreichen, bestimmt Ihre Bank.</p>
 <div class="parts"><label>Von<input type="date" name="from" required value="${w?.from??past}" max="${today}"></label>
 <label>Bis<input type="date" name="through" required value="${w?.through??today}" max="${today}"></label></div>
 ${login(v)}${finish('Umsätze bei der Bank abrufen')}`;
}

export function overview(s:BankingPage,v:FintsView,tab:string,orderId?:string,invoice?:{action:string;values?:Record<string,string>},window?:BankWindow){
 const header=account(v);
 if(!v.bound)return header+`${post(s,'connect',v.revision)}<h2>Konto verbinden</h2>
 <p>Die Bank bestätigt, ob dieser Zugang das gewählte Konto enthält. Prüfen Sie danach die Zuordnung zum ${s.office?'Büro':'Fall'}. Bisherige Umsätze bleiben erhalten.</p>
 ${login(v)}${finish('Zugang und IBAN prüfen')}`;
 if(orderId&&v.batch)return header+`${post(s,'transfer',v.revision)}${hidden('orderId',orderId)}
 <h2>Freigegebene Sammelüberweisung</h2>${multipleDetails(v.batch,true)}
 <p>Alle Zahlungen werden als ein Auftrag an die Bank übermittelt. Prüfen Sie jeden Empfänger und die Gesamtsumme.</p>
 ${login(v)}${finish('Bankdialog für den Sammelauftrag starten')}<a href="${ordersUrl(s)}">Zurück zu den Zahlungsaufträgen</a>`;
 if(orderId&&v.transfer)return header+`${post(s,'transfer',v.revision)}${hidden('orderId',orderId)}
 <h2>Freigegebene Überweisung</h2>${payment(v.transfer)}${login(v)}${finish('Bankdialog starten')}<a href="${ordersUrl(s)}">Zurück zu den Zahlungsaufträgen</a>`;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
 const tabs=[['sync','Umsätze'],...(v.canPay?[['draft','Überweisung']]:[]),['standing','Daueraufträge']];
 const nav=`<nav aria-label="Onlinebanking">${tabs.map(([key,label])=>`<a href="${bankingUrl(s)}&amp;tab=${key}"${tab===key?' aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
 let body='';
 if(tab==='standing'){
  body=`${post(s,'list',v.revision)}<h2>Daueraufträge bei der Bank</h2><p>Die Bank führt diese Aufträge selbstständig aus.</p>
  ${v.canPay?`<p>Falls Ihre Bank keine Daueraufträge anbietet, können Sie eine <a href="${bankingUrl(s)}&amp;tab=draft#serie">Überweisungsserie vorbereiten</a> und jeden Termin einzeln freigeben.</p>`:''}
  ${login(v)}${finish('Bestand bei der Bank abrufen')}`;
  if(v.canPay&&!v.pending.length)body+=`<details><summary>Neuen Dauerauftrag einrichten</summary>${post(s,'create',v.revision)}${paymentFields(v.holder)}${scheduleFields()}${login(v)}${finish('Dauerauftrag prüfen')}</details>`;
 }else if(tab==='draft'&&v.canPay){
  body=`${invoice?invoiceForm(invoice.action,s.session,s.entry,v.revision):''}${post(s,'draft',v.revision)}${hidden('mutationId',randomUUID())}${hidden('id',randomUUID())}
  <h2>SEPA-Überweisung vorbereiten</h2><p>Sie speichern zuerst einen Entwurf. Die Freigabe und der Versand an die Bank folgen getrennt.</p>
  ${invoice?.values?'<p role="status">Bitte alle übernommenen Angaben mit dem Originalbeleg vergleichen. Es wurde noch kein Entwurf gespeichert.</p>':''}
  ${paymentFields(v.holder,invoice?.values)}<label>Ausführungsdatum<input type="date" name="date" required min="${today}" value="${today}"></label>
  <fieldset id="serie"><legend>Wiederholung</legend><div class="parts"><label>Rhythmus<select name="interval"><option value="">Einmalige Zahlung</option>${debtIntervals.map(v=>`<option>${esc(v)}</option>`).join('')}</select></label>
  <label>Serienende bei Wiederholung<input type="date" name="through" min="${today}"></label></div>
  <small>Eine Serie erstellt bis zu 100 einzelne Entwürfe. Prüfen Sie die Ausführungstage, insbesondere am Monatsende. Jede Zahlung erfordert eine eigene Freigabe.</small></fieldset>${finish('Als Entwurf speichern')}`;
  const start=s.office?post(s,'multiple',v.revision):`<form method="post" action="${ordersUrl(s)}">
  ${hidden('csrf',s.session)}${hidden('revision',v.revision)}${hidden('account',s.entry)}${hidden('action','create')}`;
  body+=`<details id="mehrere"><summary>Mehrere Empfänger oder Sammelüberweisung</summary>
  ${start}${hidden('mutationId',randomUUID())}${hidden('id',randomUUID())}
  <label>Auftraggebername<input name="debtorName" maxlength="70" required value="${esc(v.holder)}"></label>
  <label>Ausführungsdatum<input type="date" name="date" required min="${today}" value="${today}"></label>
  ${multipleFields()}${finish('Zahlungen prüfen')}</details>`;
 }else body=sync(s,v,today,window);
 return header+nav+pending(s,v)+body+`<p><a href="${ordersUrl(s)}">Zahlungsaufträge und Entwürfe</a></p>`;
}

export function challenge(s:BankingPage,o:Extract<Outcome,{type:'challenge'}>){
 const p=o.prompt;
 const titles={reconcile:'Abgleich prüfen',method:'TAN-Verfahren wählen',medium:'TAN-Medium wählen',tan:'TAN eingeben',push:'In der Banking-App freigeben',bind:'Kontozuordnung prüfen',send:'Auftrag verbindlich erteilen',vop:'Empfängerüberprüfung'};
 const buttons={reconcile:'Auswahl übernehmen',method:'Verfahren auswählen',medium:'Medium auswählen',tan:'TAN übermitteln',push:'Freigabestatus prüfen',bind:s.office?'Bürokonto bestätigen':'Konto mit diesem Fall verbinden',send:'Verbindlich an die Bank senden',vop:'Prüfergebnis bestätigen'};
 const image=p.image&&/^data:image\/(?:jpeg|png|gif);base64,[A-Za-z0-9+/]+=*$/.test(p.image)?`<img src="${esc(p.image)}" alt="Grafik der Bank für die TAN-Ermittlung">`:'';
 const optical=image&&(p.flicker||p.image?.startsWith('data:image/gif;'))&&p.kind==='tan'?`<details class="optical">
 <summary>Optische chipTAN anzeigen · Achtung, schnell blinkendes Licht</summary>
 <p>Richten Sie die Markierungen am TAN-Generator auf die beiden weißen Pfeile aus. Passen Sie die Breite an, bis die Markierungen übereinstimmen. Zum Stoppen schließen Sie diesen Abschnitt.</p>
 <fieldset><legend>Breite der Grafik</legend>${[160,200,240,280,320].map(size=>`<label class="check"><input type="radio" name="optical-size" value="${size}"${size===240?' checked':''}>${size} px</label>`).join('')}${image}</fieldset></details>`:'';
 const comparison=p.kind==='reconcile'&&p.preview?`<ol>${p.preview.map((t,i)=>`<li><small>${i===0?'Bank':'Bisherige Buchung '+i} · ${fmtDate(t.bookingDate)} · Wertstellung ${fmtDate(t.valueDate)}</small><div><strong>${esc(t.counterparty||'Buchung')}</strong><span class="amount">${money(t.amount)}</span></div>${esc(t.purpose)}<small>Kennung ${esc(t.id)}</small></li>`).join('')}</ol>`:'';
 let answer=hidden('answer','yes');
 if(p.kind==='method'||p.kind==='medium'||p.kind==='reconcile')answer=`<label>${titles[p.kind]}<select name="answer" required><option value="">Bitte wählen</option>${p.options?.map(option=>`<option value="${esc(option.value)}">${esc(option.label)}</option>`).join('')??''}</select></label>`;
 if(p.kind==='medium'&&!p.options?.length)answer='<label>Bezeichnung des TAN-Mediums<input name="answer" required maxlength="32" autocapitalize="none" spellcheck="false"></label><small>Geben Sie die genaue Bezeichnung aus dem Onlinebanking Ihrer Bank ein.</small>';
 if(p.kind==='tan')answer=`${optical?'':image}${p.flicker&&!image?'<p>Für chipTAN wählen Sie die manuelle Eingabe am Generator. Fehlen die Angaben dazu, brechen Sie ab und wählen ein anderes Verfahren.</p>':''}
 <label>TAN<input type="password" name="answer" autocomplete="off" required maxlength="64" autocapitalize="none"></label>`;
 if(p.kind==='vop')answer=`<p role="alert">Vergleichen Sie Name und IBAN mit einer verlässlichen Quelle. Brechen Sie bei Zweifeln ab.</p>
 <label class="check"><input type="checkbox" name="answer" value="yes" required>Ich habe das Ergebnis geprüft und möchte fortfahren.</label>`;
 return `<h2>${titles[p.kind]}</h2><div class="review">${esc(o.summary)}</div>
 ${optical}${post(s,'answer')}${hidden('token',o.token)}<p class="review">${esc(p.message)}</p>
 ${['send','tan','push'].includes(p.kind)?'<p>Prüfen Sie vor der Bestätigung alle Auftragsdaten und vergleichen Sie die Angaben auf Ihrem Freigabegerät.</p>':''}
 ${comparison}${answer}${finish(buttons[p.kind])}
 <form class="cancel" method="post" action="${endpoint(s)}">${hidden('csrf',s.session)}${hidden('entry',s.entry)}${hidden('action','cancel')}${hidden('token',o.token)}<button class="secondary">Dialog abbrechen</button></form>
 ${o.sent?'<p role="alert">Ein Abbruch widerruft keinen bereits gesendeten Auftrag. Prüfen Sie anschließend den Status bei der Bank.</p>':''}`;
}

export function completed(s:BankingPage,o:Extract<Outcome,{type:'done'}>,v?:FintsView){
 let body=`<p role="status">${esc(o.message)}</p><p><a href="/banking?tab=connect">Zugänge und Kontovorschläge prüfen</a> · <a href="/banking?tab=review">Umsatzprüfung</a></p>`;
 if(o.balance!==undefined)body+=`<article><h2>Kontostand${o.balanceDay?' vom '+fmtDate(o.balanceDay):''}</h2><p class="amount">${money(o.balance)}</p></article>`;
 if(o.transactions){
  const rows=o.transactions.toSorted((a,b)=>b.bookingDate.localeCompare(a.bookingDate)).slice(0,100);
  body+=`<h2>Abgerufene Umsätze</h2>${rows.length<o.transactions.length?'<p>Die letzten 100 Buchungen aus diesem Abruf</p>':''}
  <ol>${rows.map(t=>`<li><small>${fmtDate(t.bookingDate)} · Wertstellung ${fmtDate(t.valueDate)}</small>
  <div><strong>${esc(t.counterparty||'Buchung')}</strong><span class="amount">${money(t.amount)}</span></div>${esc(t.purpose)}</li>`).join('')}</ol>
  ${o.window?`<p><a href="${statementUrl(s)}&amp;from=${esc(o.window.from)}&amp;through=${esc(o.window.through)}">Gespeicherte Buchungen vom ${fmtDate(o.window.from)} bis ${fmtDate(o.window.through)}</a></p>`:''}
  <p><a href="${statementUrl(s)}">Alle gespeicherten Umsätze anzeigen</a></p>`;
 }
 if(o.orders&&v){
  body+=account(v)+pending(s,v)+`<h2>Daueraufträge bei der Bank (${o.orders.length})</h2>`;
  for(const order of o.orders){
   const original=hidden('listToken',o.listToken)+hidden('originalId',order.id);
   body+=`<article><h3>${esc(order.name)}</h3><small>Auftragskennung ${esc(order.id)}</small>${payment(order)}`;
   if(v.canPay&&!v.pending.length&&o.listToken)body+=`<details><summary>Dauerauftrag ändern</summary>${post(s,'edit',v.revision)}${original}${paymentFields(v.holder,order)}${scheduleFields(order)}${login(v)}${finish('Änderung prüfen')}</details>
   <details><summary>Dauerauftrag löschen</summary>${post(s,'delete',v.revision)}${original}${login(v)}<button class="danger">Löschung prüfen</button></form></details>`;
   body+='</article>';
  }
 }
 return body+`<nav><a href="${bankingUrl(s)}">Zum Onlinebanking</a><a href="${ordersUrl(s)}">Zahlungsaufträge</a></nav>`;
}
