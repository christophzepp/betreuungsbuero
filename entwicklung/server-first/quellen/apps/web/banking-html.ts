import {analyze,expectations,topics} from '@betreuungsbuero/application/banking-center';
import {expectationTypes,services,verdicts,accountSeq,type CenterAccount as Account,type MonitorFilter,type DirectoryEntry} from '@betreuungsbuero/contracts/banking-center';
import {validIban} from '@betreuungsbuero/contracts/finance-bank';
import {paymentTotal} from '@betreuungsbuero/contracts/finance-orders';
import {esc as e,hidden} from './finance-html.ts';
export const tabs={overview:'Konten',connect:'Zugänge',payments:'Zahlungen',review:'Umsatzprüfung',directory:'Banken'};
export const statuses={draft:'Freigabe offen',approved:'Freigegeben',due:'Fällig',unknown:'Unklar',submitted:'Übermittelt',
 executed:'Ausgeführt',rejected:'Abgelehnt',returned:'Zurückgegeben',cancelled:'Storniert',settled:'Geklärt'};
export type Filter=MonitorFilter & {tab:keyof typeof tabs;term:string;area:string;topic:string;status:string;page:number};
const date=(v:string)=>v?e(v.split('-').reverse().join('.')):'–';
const money=(v:string)=>v?e(v.replace('.',','))+' €':'–';
const base=(a:Account)=>'/faelle/'+a.cid;
const orders=(a:Account)=>a.office?live(a)+'&amp;tab=orders':base(a)+'/zahlungsauftraege';
const live=(a:Account)=>(a.office?'/buero-bank':base(a)+'/onlinebanking')+'?entry='+encodeURIComponent(a.entry);
const history=(a:Account)=>a.office?live(a)+'&amp;tab=history':base(a)+'/finanzen/bank?entry='+encodeURIComponent(a.entry);
const alias=(a:Account)=>a.events.find(x=>x.kind==='alias')?.item.alias??'';
const identity=(a:Account)=>({cid:a.cid,entry:a.entry,office:a.office,iban:a.iban,revision:a.revision,seq:accountSeq(a)});
const groupId=(a:Account)=>(a.office?'office':'cases')+a.iban.slice(4,12);
function valid(a:Account){return /^DE\d{20}$/.test(a.iban)&&validIban(a.iban);}
function select(data:Record<string,string>,active:string){
 return Object.entries(data).map(([v,t])=>`<option value="${e(v)}"${v===active?' selected':''}>${e(t)}</option>`).join('');
}
type Result=ReturnType<typeof analyze>;
type Row={a:Account;r:Result;matches:boolean;caseSearch?:boolean};
function url(f:Filter,changes:Partial<Filter>){
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries({...f,page:1,...changes}))if(v!==''&&k!=='today')q.set(k,String(v));
 return '/banking?'+e(q.toString());
}
function post(a:Account,csrf:string,op:string){
 return `<form method="post" autocomplete="off">${hidden('op',op)}${hidden('csrf',csrf)}${hidden('account',JSON.stringify(identity(a)))}`;
}
function badge(a:Account){
 const state=a.bound?'FinTS':a.provider.startsWith('hibiscus:')?'Hibiscus':a.provider.startsWith('file:')?'Datei':'Nicht verbunden';
 return `<span class="tag">${state}</span>`;
}
function links(a:Account,direct:boolean,caseSearch?:boolean){
 return `<nav class="actions">${a.manager&&direct&&valid(a)?`<a class="primary" href="${live(a)}">${a.bound?'Onlinebanking öffnen':'Konto verbinden'}</a>`:''}
 ${a.bound||a.provider?`<a href="${history(a)}">Umsätze</a><a href="${orders(a)}">Aufträge</a>`:''}
 ${a.office?'<a href="/buero-bank">Bürokonten</a>':`<a href="${base(a)}/finanzen/accounts?entry=${encodeURIComponent(a.entry)}">Fallkonto</a>
 <a href="${base(a)}/finanzen/debts">Schulden</a><a href="${base(a)}/rechnungslegung">Rechnungslegung</a>`}
 ${caseSearch&&!a.office?`<a href="/dateien?scope=${encodeURIComponent(a.cid)}&amp;search=eBO-Aktenkopie">eBO-Aktenkopien im Fall suchen</a>`:''}
 ${!a.office&&a.bound&&a.manager&&a.provider.startsWith('hibiscus:')?`<a href="${history(a)}#hibiscus">Rückkehr zu Hibiscus prüfen</a>`:''}</nav>`;
}
function name(a:Account){
 return `<div><strong>${e(a.title)}</strong> ${badge(a)}<small>${e(a.institution)} · ${e(a.iban.replace(/(.{4})(?=.)/g,'$1 ')||'IBAN fehlt')}${alias(a)?' · '+e(alias(a)):''}</small></div>`;
}
function rules(a:Account,f:Filter,csrf:string){
 const list=expectations(a);
 return `<details><summary>Monatliche Zahlungen überwachen (${list.length})</summary>
 <p>Die Prüfung sucht nach Buchungstext oder Gegenpartei im laufenden Monat. Fehlt eine eigene Regel, nutzt sie auch wiederkehrende Treffer aus beiden Vormonaten. Abweichende Buchungstage bitte prüfen.</p>
 ${list.map(r=>`<div class="rule">${expectationTypes[r.kind]} · ${e(r.match)} · ${r.due}. des Monats ab ${e(r.start)} · ${r.amount?money(r.amount):'variabel'}
 ${a.manager?post(a,csrf,'remove')+hidden('id',r.id)+'<button>Regel beenden</button></form>':''}</div>`).join('')}
 ${a.manager&&valid(a)?post(a,csrf,'expect')+`<div class="fields">
 <label>Zahlungsart<select name="kind">${select(expectationTypes,'')}</select></label>
 <label>Suchtext<input required name="match" minlength="3" maxlength="90" placeholder="z. B. Rentenservice"></label>
 <label>Betrag in € (optional)<input name="amount" inputmode="decimal"></label>
 <label>Tag des Monats<input name="due" required type="number" min="1" max="31" value="1"></label>
 <label>Ab Monat<input type="month" name="start" required value="${f.today.slice(0,7)}"></label></div>
 <button>Erwartung speichern</button></form>`:''}</details>`;
}
function overview({a,r,caseSearch}:Row,f:Filter,csrf:string,direct:boolean){
 return `<article><div class="split">${name(a)}<div class="balance"><strong>${money(a.balance)}</strong>
 <small>Saldo vom ${date(a.day)} · Abruf ${date(r.latest)}</small></div></div>
 ${r.notes.length?`<ul class="warnings">${r.notes.map(n=>`<li class="${n.topic}"><b>${topics[n.topic]}</b> ${e(n.text)}</li>`).join('')}</ul>`:'<p>Keine Hinweise für diese Auswahl.</p>'}
 ${links(a,direct,caseSearch)}${retrieval(a,f,r,direct)}${rules(a,f,csrf)}</article>`;
}
function retrieval(a:Account,f:Filter,r:Result,direct:boolean){
 if(!direct||!a.manager||!a.bound||!valid(a)||f.from>f.today)return '';
 const link=(w:{from:string;through:string},label:string)=>
    `<a href="${live(a)}&amp;from=${w.from}&amp;through=${w.through>f.today?f.today:w.through}">${label}</a>`;
 const gaps=r.missing.filter(g=>g.from<=f.today&&(g.from!==f.from||g.through!==f.through));
 return `<nav class="actions">${link(f,'Zeitraum bei der Bank abrufen')}${gaps.map(g=>link(g,'Lücke ab '+date(g.from)+' abrufen')).join('')}</nav>`;
}
function review({a,r,caseSearch}:Row,f:Filter,csrf:string,direct:boolean){
 const last=a.events.find(v=>v.kind==='sync')?.item;
 const query=e(new URLSearchParams({cid:a.cid,office:String(a.office),entry:a.entry,from:f.from,through:f.through}).toString());
 const labels={balance:'Saldenabweichung',retention:'Archivgrenze',incomplete:'Unvollständig'};
 return `<article>${name(a)}
 <p>${a.periodCount} Buchungen · Veränderung ${money(a.movement)}${a.report?' · Zeitraum bereits in einer Rechnungslegung enthalten':''}</p>
 <p>${r.missing.length?'Abruf offen für '+r.missing.map(s=>date(s.from)+' – '+date(s.through)).join(', '):'Zeitraum abgerufen. Vollständigkeit mit Originalauszügen prüfen.'}</p>
 ${last?`<p>Letzter Abruf · ${date(last.from!)} – ${date(last.through!)}${last.gaps?.map(g=>`<br>${labels[g.reason]} · ${date(g.from)} – ${date(g.through)}`).join('')??''}</p>`:''}
 ${r.difference!==undefined?`<p class="${r.difference===0n?'good':'warn'}">Soll/Ist-Vergleich · ${money(r.check!.item.opening!)} + Buchungen − ${money(r.check!.item.closing!)} = ${euro(r.difference)}</p>`:''}
 ${a.manager&&valid(a)?post(a,csrf,'verify')+hidden('from',f.from)+hidden('through',f.through)+`<div class="fields">
 <label>Anfangssaldo laut Auszug<input name="opening" required value="${e(r.check?.item.opening)}"></label>
 <label>Endsaldo laut Auszug<input name="closing" required value="${e(r.check?.item.closing)}"></label>
 <button>Salden abgleichen</button></div></form>`:''}
 <small>Große Exporte werden als ZIP mit nummerierten Teilen gespeichert.</small><nav class="actions"><b>Gesamter Zeitraum</b> <a href="/banking?${query}&amp;export=csv">CSV herunterladen</a>
 <a href="/banking?${query}&amp;export=pdf">PDF herunterladen</a></nav>${retrieval(a,f,r,direct)}${links(a,direct,caseSearch)}</article>`;
}
function euro(n:bigint){const v=(n<0n?-n:n).toString().padStart(3,'0');return (n<0n?'−':'')+v.slice(0,-2)+','+v.slice(-2)+' €';}
function connect({a,caseSearch}:Row,direct:boolean,bank?:DirectoryEntry){
 const meta=a.events.find(v=>v.item.capabilities)?.item;
 const suggestion=!a.bound&&a.manager&&a.events.some(v=>v.kind==='suggest');
 return `<article><div class="split">${name(a)}
 ${a.manager&&valid(a)?`<label class="inline"><input name="account" form="g${groupId(a)}" type="checkbox" value="${e(JSON.stringify(identity(a)))}"> Zuordnen</label>`:''}</div>
 ${suggestion?'<p class="good">Bei einem früheren Bankdialog erkannt. IBAN und Zugriffsrechte beim Verbinden erneut prüfen.</p>':''}
 <p>${valid(a)?'BLZ '+e(a.iban.slice(4,12))+' · '+e(bank?.host??'Kein aktives Bankziel'):'Deutsche IBAN prüfen'}</p>
 <small>${meta?'Zuletzt von der Bank gemeldet · '+meta.capabilities!.map(c=>e(services[c])).join(', ')+(meta.retentionDays?' · Historie laut Bank bis zu '+meta.retentionDays+' Tage':''):'Funktionen nach dem ersten Bankkontakt sichtbar.'}</small>
 ${links(a,direct,caseSearch)}</article>`;
}
function payments({a,r}:Row,f:Filter,csrf:string){
 return r.orders.filter(p=>!f.status||p.state===f.status).map(p=>{
 const o=p.order;
 return `<article><div class="split">${name(a)}<div class="balance"><strong>${paymentTotal(o.payments)}</strong>
 <small>${date(o.payments[0].date)} · ${e(p.caption)}</small></div></div>
 <p>${o.payments.length>1?'Sammelauftrag · '+o.payments.length+' Empfänger':e(o.payments[0].name)} · ${e(o.payments[0].purpose)}</p>
 ${p.state==='unknown'?'<p class="warn">Bankstatus unklar. Nicht erneut übermitteln. Im Auftragsjournal klären.</p>':''}
 ${o.payments.length>1?`<details><summary>Alle Beträge und Empfänger prüfen</summary><ol>${o.payments.map(t=>`<li>${e(t.name)} · ${money(t.amount)}<small>${e(t.iban)} · ${e(t.purpose)}</small></li>`).join('')}</ol></details>`:''}
 ${p.possibleReturn?'<p class="warn">Mögliche Rückgabe im Konto prüfen.</p>':''}
 <small>${p.proof?'Vermerk · '+e(verdicts[p.proof.status])+' · '+e(p.proof.note)+' · ':''}${o.booking?.exact?'Passende Buchung vom '+date(o.booking.date)+' · ':''}${e(o.id)}</small>
 <nav class="actions"><a href="${orders(a)}">Auftragsjournal</a><a href="${history(a)}">Buchungen prüfen</a>
 ${p.due&&o.state==='approved'&&a.canPay&&a.bound?`<a href="${live(a)}&amp;order=${o.id}">Versand prüfen</a>`:''}</nav>
 ${a.canPay&&['submitted','unknown','settled'].includes(o.state)?`<details><summary>Bankauskunft dokumentieren</summary>
 <p>Dieser Vermerk verändert weder die Versandsperre noch die Restschuld.</p>${post(a,csrf,'decision')}${hidden('id',o.id)}
 <div class="fields"><label>Ergebnis<select required name="status"><option value="">Bitte wählen</option>${select(verdicts,'')}</select></label>
 <label>Beleg oder Begründung<input required maxlength="300" name="note"></label><button>Vermerk speichern</button></div></form></details>`:''}</article>`;
 }).join('');
}

function range(f:Filter,area:boolean){
 return `<form class="filters" method="get">${hidden('tab',f.tab)}
 <div class="fields"><label>${f.tab==='directory'?'Bank, Ort oder BLZ':'Fall, Bank oder Zugangsname'}<input type="search" name="term" value="${e(f.term)}" maxlength="80"></label>
 ${f.tab==='directory'?'':`<label>Bereich<select name="area">${select(area?{'':'Alle Konten',cases:'Fälle',office:'Büro'}:{'':'Alle Fallkonten'},f.area)}</select></label>
 ${f.tab==='payments'?`<label>Auftragsstatus<select name="status">${select({'':'Alle Aufträge',...statuses},f.status)}</select></label>`:''}
 ${f.tab==='overview'?`<label>Hinweis<select name="topic">${select({'':'Alle Konten',...topics},f.topic)}</select></label>`:''}
 ${f.tab==='overview'||f.tab==='review'?`<label>Bericht ab<input type="date" name="from" required value="${f.from}"></label>
 <label>Bis einschließlich<input type="date" name="through" required value="${f.through}"></label>`:''}`}
 <button>Filtern</button></div>
 ${f.tab==='overview'?`<details><summary>Warnschwellen · ${f.days} Tage · ${money(f.floor)}</summary><div class="fields">
 <label>Abruf älter als (Tage)<input type="number" required min="1" max="365" name="days" value="${f.days}"></label>
 <label>Kontopuffer in €<input inputmode="decimal" required name="floor" value="${e(f.floor)}"></label></div></details>`:''}</form>`;
}
export function dashboard(accounts:Account[],directory:DirectoryEntry[],f:Filter,csrf:string,direct:boolean,office:boolean,saved:boolean,caseSearch=false){
 const term=f.term.toLowerCase(),banks=new Map(directory.map(b=>[b.blz,b]));
 const seen=new Set<string>();
 const all=accounts.filter(a=>(!f.area||a.office===(f.area==='office'))&&[a.title,a.institution,a.iban,alias(a)].some(t=>t.toLowerCase().includes(term)))
   .map(a=>{const r=analyze(a,f,!seen.has(a.cid));seen.add(a.cid);return {a,r,caseSearch,matches:r.notes.some(n=>n.topic===f.topic)};});
 const visible=f.tab==='overview'&&f.topic?all.filter(x=>x.matches):all;
 const count=(key:string)=>all.filter(x=>x.r.notes.some(n=>n.topic===key)).length;
 const metric=(title:string,value:number,topic='')=>`<a class="metric${topic===f.topic?' active':''}" href="${url(f,{tab:'overview',topic})}"><strong>${value}</strong>${e(title)}</a>`;
 const summary=`<div class="metrics">${metric('Konten',all.length)}${metric('Abruf prüfen',count('stale'),'stale')}${metric('Deckung prüfen',count('risk'),'risk')}${metric('Freigabe / Versand',count('approval'),'approval')}${metric('Zahlungsstatus',count('status'),'status')}${metric('Rechnungslegung',count('report'),'report')}</div>`;
 let content='',list:string[]=[];
 if(f.tab==='directory'){
  content='<p>Freigegebene Bankziele dieser Installation. Die verfügbaren Funktionen je Konto stehen unter Zugänge.</p>';
  list=directory.filter(b=>[b.blz,b.name,b.city].some(t=>t.toLowerCase().includes(term))).map(b=>
    `<article class="split"><div><strong>${e(b.name||b.blz)}</strong><small>${e(b.city)} · BLZ ${e(b.blz)}</small></div><code>${e(b.host)}</code></article>`);
 }else if(f.tab==='connect'){
   content=`<p>Konten bei derselben Bank können einen gemeinsamen Zugangsnamen erhalten. Die Bezeichnung ist persönlich. Jede IBAN muss beim Verbinden separat bestätigt werden. Keine PIN, TAN oder Anmeldekennung eintragen.</p>
   <nav class="actions"><a href="/start">Fallkonto in einer Akte anlegen</a>${office?'<a href="/buero-bank">Bürokonto anlegen</a><a href="/buero/transaction?bankarchiv=1">Büro-Altbestand</a>':''}</nav>`;
   const groups=new Map<string,Row[]>();
   for(const v of visible){const key=valid(v.a)?groupId(v.a):'invalid';if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(v);}
   list=[...groups].map(([key,rows])=>`<section><h2>${key==='invalid'?'IBAN ergänzen':(rows[0].a.office?'Büro':'Fälle')+' · BLZ '+rows[0].a.iban.slice(4,12)}</h2>
   ${rows.map(v=>connect(v,direct,banks.get(v.a.iban.slice(4,12)))).join('')}
   ${key!=='invalid'&&rows.some(x=>x.a.manager)?`<form id="g${key}" method="post" class="fields group" autocomplete="off">
   ${hidden('csrf',csrf)}${hidden('op','group')}<label>Zugangsname für markierte Konten<input name="alias" maxlength="60" placeholder="Leer lassen zum Aufheben"></label><button>Zuordnung speichern</button></form>`:''}</section>`);
 }else if(f.tab==='payments'){
   content='<p>Bei Zahlungsaufträgen mit mehreren Empfängern jede Position mit dem Auszug abgleichen. Übermittelte Aufträge bleiben bis zum Buchungsabgleich oder einer dokumentierten Bankauskunft offen. Unklare Aufträge immer zuerst bei der Bank klären.</p>';
   list=visible.flatMap(({a,r})=>r.orders.map(p=>({a,r,p}))).filter(({p})=>!f.status||p.state===f.status)
    .sort((v,w)=>Number(w.p.state==='unknown')-Number(v.p.state==='unknown')||v.p.order.payments[0].date.localeCompare(w.p.order.payments[0].date))
    .map(({a,r,p})=>payments({a,r:{...r,orders:[p]},matches:true},f,csrf));
 }else if(f.tab==='review'){
   content='<p>Vergleichen Sie die gewählte Periode mit den Kontoauszügen. Die Berechnung verwendet alle gespeicherten Buchungen im Zeitraum. Ein Abgleich ändert keine festgeschriebene Rechnungslegung.</p>';
   list=visible.map(v=>review(v,f,csrf,direct));
 }else{
   content='<p>Hinweise basieren auf gespeicherten Daten. Der Kontopuffer berücksichtigt offene Aufträge einschließlich Entwürfen. Kein automatischer Versand.</p>';
   list=visible.map(v=>overview(v,f,csrf,direct));
 }
 const start=(f.page-1)*25;
 return `<header><a href="/start">Betreuungsbüro</a><span>Stand ${date(f.today)}</span></header>
 <h1>Banking-Zentrale</h1>
 <nav class="tabs" aria-label="Banking">${Object.entries(tabs).map(([v,label])=>`<a ${v===f.tab?'aria-current="page"':''} href="${url(f,{tab:v as Filter['tab'],term:'',topic:'',status:''})}">${label}</a>`).join('')}</nav>
 ${!direct?'<p class="warn">FinTS ist nicht eingerichtet. Gespeicherte Daten bleiben verfügbar.</p>':''}
 ${saved?'<p role="status" class="good">Änderung gespeichert.</p>':''}
 ${f.tab==='overview'?summary:''}${range(f,office)}${content}
 <div class="split"><h2>${tabs[f.tab]} · ${list.length}</h2><a href="/banking?tab=${f.tab}">Filter zurücksetzen</a></div>
 ${list.slice(start,start+25).join('')||'<article>Keine passenden Einträge für diese Auswahl.</article>'}
 <nav class="actions">${start>0?`<a href="${url(f,{page:f.page-1})}">Vorherige Seite</a>`:''}${list.length>start+25?`<a href="${url(f,{page:f.page+1})}">Weitere Einträge</a>`:''}</nav>`;
}

