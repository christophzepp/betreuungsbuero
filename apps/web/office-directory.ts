import {randomUUID} from 'node:crypto';
import {officeContext,type AppContext} from '@betreuungsbuero/http-context';
import {officeInvalid,type OfficePerson} from '@betreuungsbuero/contracts/office';
import {choice,esc,field,hidden,officeHtml} from './office-html.ts';

const description=(p:OfficePerson)=>esc(`${p.code} · ${p.name} · ${p.active?'aktiv':'inaktiv'}`);
export async function officeAssignments(ctx:AppContext,q:URLSearchParams){
 const s=officeContext(ctx),target=q.get('person')!,before=q.get('before');
 if([...q.keys()].some(k=>!['person','before','mutation'].includes(k)||q.getAll(k).length!==1)||
    !target||before!==null&&!/^[1-9][0-9]{0,9}$/.test(before))throw officeInvalid();
 const id=['list','new'].includes(target)?'':target,d=await s.assignments(ctx.actor,id,Number(before));
 let body='<p><a href="/buero/budget">Zurück zu den Finanzposten</a></p>';
 if(q.has('mutation')){
  const r=await s.receipt(ctx.actor,q.get('mutation')!);
  if(!r.assignment||r.id!==id)throw officeInvalid();
  body+=`<p role="status">Zuordnung bestätigt · Revision ${r.revision}</p>`;
 }
 body+=`<p>Bürostand ${d.revision}. Ohne Namensfreigabe erscheint bei den Finanzposten nur die Mitarbeiterkennung.</p>`;
 const byAccount=new Map(d.accounts.map(a=>[a.actor,a.name]));
 if(target==='list'){
  body+='<p><a href="?person=new">Mitarbeiterkennung anlegen</a></p>';
  if(!d.persons.length)body+='<p>Es sind noch keine Mitarbeiterkennungen angelegt.</p>';
  for(const p of d.persons)body+=`<article><a href="?person=${p.id}">${description(p)}</a>${!p.account?' · ohne Konto':!byAccount.has(p.account)?' · Konto inaktiv':byAccount.get(p.account)!==p.name?' · Kontoname geändert':''}</article>`;
 }else{
  const p=d.persons.find(x=>x.id===id),account=p?.account??'';
  const bound=new Set(d.persons.map(x=>x.account));
  const options:[string,string][]=d.accounts.filter(a=>!bound.has(a.actor)).map(a=>[a.actor,a.name+' · '+a.actor]);
  body+='<p><a href="?person=list">Alle Zuordnungen</a></p>';
  body+='<p>Die Kennung und das verknüpfte Konto bleiben fest verbunden. Beim Aktivieren oder Aktualisieren wird der aktuelle Kontoname auch für ältere Finanzposten angezeigt. Inaktive Zuordnungen bleiben in bisherigen Posten erhalten.</p>';
  body+=`<form method="post" action="/buero/budget">${hidden('csrf',ctx.csrf)}${hidden('id',id||randomUUID())}${hidden('mutationId',randomUUID())}${hidden('revision',d.revision)}${hidden('action','assignPerson')}`;
  body+=p?`<p>Gespeichert · ${description(p)}</p>${hidden('code',p.code)}`:field('code','Neutrale Mitarbeiterkennung (z. B. MA 7)','');
  if(account){
   const current=byAccount.get(account);
   body+=hidden('account',account)+`<p>Konto · ${esc(current??'deaktiviert')} (${esc(account)})</p>`;
   body+=current?choice('active','Status',String(p!.active),[['true','Aktiv · Kontonamen übernehmen'],['false','Inaktiv']]):hidden('active','false');
  }else{
   body+=choice('account','Aktives Konto','',[['','Konto auswählen'],...options])+hidden('active','true');
   if(!options.length)body+='<p>Alle aktiven Konten sind bereits zugeordnet.</p>';
  }
  body+=`<button${account?(!byAccount.has(account)&&!p?.active?' disabled':''):options.length?'':' disabled'}>${account&&!byAccount.has(account)?'Zuordnung deaktivieren':'Zuordnung speichern'}</button></form>`;
  if(p){
   body+='<h2>Änderungsverlauf</h2><ol>';
   for(const h of d.history)body+=`<li>Revision ${h.revision} · ${esc(h.at)} · ${esc(h.actor)}<br>${h.prior?description(h.prior)+' → ':'Angelegt · '}${description(h.current)}</li>`;
   body+='</ol>';
   if(d.history.length===50)body+=`<a href="?person=${p.id}&amp;before=${d.history.at(-1)!.revision}">Ältere Änderungen</a>`;
  }
 }
 return officeHtml('Mitarbeiterkennungen',body);
}
