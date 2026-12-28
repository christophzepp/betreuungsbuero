import {randomUUID} from 'node:crypto';
import type {BankWindow} from '@betreuungsbuero/contracts/finance-bank';
import type {BankReportPreview} from '@betreuungsbuero/contracts/finance-bank-report';
import type {FinanceTemplateData} from '@betreuungsbuero/contracts/finance-template';
import {esc,hidden} from './finance-html.ts';

const amount=(v:string)=>esc(v.replace('.',','))+' EUR';
const date=(v:string)=>esc(v.split('-').reverse().join('.'));
export function choosePeriod(id:string,p:BankReportPreview,query:URLSearchParams){
 const chosen=query.getAll('account');
 if(!p.accounts.length)return '<p>Für diesen Fall sind noch keine Bankkonten mit gespeicherten Auszügen verbunden. Bitte zuerst ein Konto verbinden oder einen Kontoauszug importieren.</p>';
 return `<p>${esc(p.title)}</p><p>Die Vorschau verwendet die gespeicherten Umsätze einschließlich beider Grenztage. Fehlende Zeiträume können Sie beim jeweiligen Bankkonto abrufen.</p>
 <form method="get"><h2>Berichtszeitraum</h2><div class="parts"><label>Von<input type="date" name="from" value="${esc(query.get('from'))}" required></label>
 <label>Bis<input type="date" name="through" value="${esc(query.get('through'))}" required></label></div>
 <fieldset><legend>Konten auswählen</legend>${p.accounts.map(a=>`<label class="check"><input type="checkbox" name="account" value="${esc(a.id)}"${chosen.includes(a.id)||!chosen.length?' checked':''}>${esc(a.name)} · ${esc(a.holder)}</label>
 <small>${a.balance&&a.balanceDate?'Gespeicherter Saldo vom '+date(a.balanceDate)+' · '+amount(a.balance)+' · ':''}<a href="/faelle/${id}/finanzen/bank?entry=ref%3A${a.id}">Zum Bankkonto</a></small>`).join('')}</fieldset>
 <p>Der gespeicherte Saldo dient zur Orientierung. Für den Bericht prüfen Sie Anfang und Ende am Kontoauszug. Die Handkasse wird separat ausgewiesen.</p>
 <button name="preview" value="1">Buchungen prüfen</button></form>`;
}

export function previewPeriod(id:string,p:BankReportPreview,w:BankWindow,csrf:string,draft?:URLSearchParams){
 const path='/faelle/'+id+'/rechnungslegung';
 const q=new URLSearchParams(w);
 for(const a of p.accounts)q.append('account',a.id);
 const value=(key:string,initial='')=>esc(draft?.get(key)??initial);
 const select=(key:string,label:string,choices:{key:string;label:string}[],required=false)=>
  `<label>${label}<select name="${key}"${required?' required':''}><option value="">Bitte wählen</option>
  ${choices.map(o=>`<option value="${esc(o.key)}"${draft?.get(key)===o.key?' selected':''}>${esc(o.label)}</option>`).join('')}</select></label>`;
 const position=(side:'begin'|'end',i:number)=>select(side+'.'+i,side==='begin'?'Anfangsvermögen':'Abschlussvermögen',
  [...p.options.filter(o=>o.side===side),{key:'new',label:'Noch nicht erfasst – neu aufnehmen'}]);
 return `<p>${esc(p.title)} · ${date(w.from)} bis ${date(w.through)}</p>
 <p><a href="${path}?${esc(q.toString())}">Konten und Zeitraum ändern</a></p>
 <p>Vergleichen Sie Buchungen und Summen mit den vollständigen Auszügen. Die Vorschau enthält nur gespeicherte Buchungen. Auch bei gleichen Salden können Umsätze fehlen.</p>
 <form method="post" action="${path}">${hidden('csrf',csrf)}${hidden('mutationId',draft?.get('mutationId')||randomUUID())}${hidden('revision',p.revision)}
 ${hidden('from',w.from)}${hidden('through',w.through)}${hidden('count',p.accounts.length)}
 <datalist id="belege">${p.documents.map(d=>`<option value="${esc(d.version)}">${esc(d.filename)}</option>`).join('')}</datalist>
 ${p.documents.length?'<p>Belege über den Dateinamen suchen oder die Kennung einer verfügbaren Dokumentversion dieses Falls eintragen. Zuordnungen aus früheren Berichten bitte erneut prüfen.</p>':''}
 ${p.accounts.map((a,i)=>`<article>${hidden('id.'+i,a.id)}${hidden('rows.'+i,a.transactions.length)}<h2>${esc(a.name)}</h2>
 <p>${a.transactions.length} Buchungen · Einnahmen ${amount(a.credit)} · Ausgaben ${amount(a.debit)} · Veränderung ${amount(a.difference)}</p>
 ${a.similar?`<p role="alert">${a.similar} weitere Buchungen mit gleichem Tag, Betrag, Namen und Zweck. Prüfen Sie, ob diese tatsächlich mehrfach vorkommen.</p>`:''}
 <details><summary>Buchungen und Belege (${a.transactions.length})</summary>
 <ol>${a.transactions.map((t,j)=>`<li><small>${date(t.bookingDate)} · Wertstellung ${date(t.valueDate)}</small>
 <div><strong>${esc(t.counterparty||'Buchung')}</strong><span>${amount(t.amount)}</span></div>${esc(t.purpose)}<small>Kennung ${esc(t.id)}</small>
 ${p.canWrite?`<label>Belegversion (optional)<input list="belege" maxlength="36" name="receipt.${i}.${j}" value="${value('receipt.'+i+'.'+j,t.suggestedReceipt)}"></label>`:''}</li>`).join('')}</ol></details>
 ${p.canWrite?`<div class="parts"><label>Anfangssaldo in EUR<input name="opening.${i}" inputmode="decimal" value="${value('opening.'+i)}" required></label>
 <label>Endsaldo in EUR<input name="closing.${i}" inputmode="decimal" value="${value('closing.'+i)}" required></label></div>
 <fieldset><legend>Vermögensverzeichnis</legend>
 ${select('category.'+i,'Konto übernehmen',[{key:'skip',label:'Nur Rechnungslegung'},{key:'Girokonto',label:'Als Girokonto'},{key:'Sparguthaben',label:'Als Sparguthaben'}],true)}
 <p>Bei Übernahme für beide Stichtage den vorhandenen Eintrag auswählen oder die neue Position bestätigen. Negative Salden werden als Schulden ausgewiesen. Änderungen gelten nur für diesen Finanzstand.</p>
 <div class="parts">${position('begin',i)}${position('end',i)}</div></fieldset>
 <label class="check"><input type="checkbox" required name="checked.${i}" value="yes">Vollständigkeit der Buchungen, Salden und Belegzuordnungen für dieses Konto geprüft</label>`:''}
 </article>`).join('')}
 ${p.canWrite?`<label>Bezeichnung<input name="label" maxlength="200" value="${value('label','Rechnungslegung '+w.from+' – '+w.through)}" required></label><button>Rechnungslegung festschreiben</button>`:''}</form>`;
}

export function periodDetail(s:FinanceTemplateData){
 const id=s.caseId,base='/api/v2/cases/'+id+'/finance-snapshots/'+s.snapshotId;
 return `<p>${esc(s.title)} · ${date(s.accounting.from!)} bis ${date(s.accounting.through!)} · Quellrevision ${s.sourceRevision}</p>
 <p>Dieser Finanzstand bleibt auch nach weiteren Abrufen unverändert.</p>
 <article><h2>Vermögensverzeichnis</h2>
 <p>Reinvermögen am Anfang ${amount(s.totals.netBegin)} · am Ende ${amount(s.totals.netEnd)}</p>
 <p>${(['begin','end'] as const).map(side=>`<a href="/faelle/${id}/pdf-ausgaben?template=tpl_v159_asset_inventory&amp;source=finance:${s.snapshotId}:${side}">Vordruck zum ${side==='begin'?'Anfang':'Ende'}</a>`).join(' · ')}</p>
 <p>${['pdf','csv','xlsx','ods'].map(format=>`<a href="${base}?kind=assets&amp;format=${format}">${format.toUpperCase()}</a>`).join(' · ')}</p></article>
 <h2>Rechnungslegung</h2><nav>${['pdf','csv','xlsx','ods'].map(format=>`<a href="${base}?kind=accounting&amp;format=${format}">${format.toUpperCase()}</a>`).join(' ')}
 <a href="/faelle/${id}/pdf-ausgaben?template=tpl_v159_accounting&amp;source=finance:${s.snapshotId}:end">Rechnungslegung als versionierte PDF-Ausgabe</a></nav>
 ${s.accounting.accounts.map(a=>`<article><h2>${esc(a.name)}</h2>
 <p>Anfang ${amount(a.openingBalance)} · Ende ${amount(a.closingBalance)}</p>
 <details><summary>${a.transactions.length} Buchungen und Belege</summary>
 <ol>${a.transactions.map(t=>`<li><small>${date(t.bookingDate)} · Saldo ${amount(t.balance)}</small><div><strong>${esc(t.counterparty||'Buchung')}</strong><span>${amount(t.amount)}</span></div>
 ${esc(t.purpose)}${t.documentId&&t.receiptVersion?`<p><a href="/api/v2/cases/${id}/documents/${esc(t.documentId)}/versions/${esc(t.receiptVersion)}/content">Beleg öffnen</a></p>`:t.receiptVersion?'<small>Belegversion '+esc(t.receiptVersion)+'</small>':''}</li>`).join('')}</ol></details></article>`).join('')}`;
}
