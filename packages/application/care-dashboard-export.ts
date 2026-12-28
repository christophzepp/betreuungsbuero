import type {CareDashboardQuery,CareDashboardPage} from '@betreuungsbuero/contracts/care-dashboard';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
export function careDashboardReport(q:CareDashboardQuery,page:CareDashboardPage,capturedAt:string):FinanceReport{
 const contacts=q.kind==='contacts',title=contacts?'Kontaktmonitor':'Betreuungsübersicht';
 const columns=contacts?['Fall','Aktenzeichen','Gericht','Letzter Kontakt','Turnus in Tagen','Nächster Kontakt','Überwachung']:['Fall','Aktenzeichen','Vorname','Nachname','Gericht','Behörde','Beginn','Übernahme','Überprüfung','Nächste Rechnungslegung','Vorläufige Bestellung','Heimunterbringung','Änderungsmeldungen'];
 const rows=page.items.map(r=>contacts?[r.title,r.fileNumber,r.court,r.lastContact??'Nicht belegt',r.turnusDays===null?'Ungeklärt':String(r.turnusDays),r.dueDate??'Kein berechenbarer Termin',r.active?'Aktiv':'Ausgeschaltet']:[r.title,r.fileNumber,r.firstName,r.lastName,r.court,r.authority,r.startDate,r.takeoverDate,r.reviewDate,r.nextAccountingDue,r.preliminaryOrderDate,r.homePlacement,r.changes.map(c=>[c.type,c.handover].filter(Boolean).join(' · ')).join('\n')+(r.changes.length===25?'\nWeitere Meldungen im Fall prüfen.':'')]).map(row=>row.map(value=>value??''));
 const total=`Ausschnitt: ${page.items.length} von ${page.total} freigegebenen Treffern. ${page.next?'Weitere Fälle auf der nächsten Seite.':''} Stichtag: ${q.asOf}. Meldezeitraum: ${q.from||'offen'} bis ${q.to||'offen'}.`;
 return {id:capturedAt,caseId:'office',title,revision:1,day:q.asOf,capturedAt,tables:[{title,columns,rows,total}],sections:[{title,rows:rows.map(r=>r.map((v,i)=>columns[i]+': '+v)),total}]};
}
