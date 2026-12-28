
(()=>{
'use strict';
const norm=v=>String(v||'').toLocaleLowerCase('de').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function body(){const b=document.getElementById('modalBody');return b&&b.dataset.accountingUnified==='1'?b:null}
function ensurePanel(){
  const b=body(),bar=b?.querySelector('.accu-filterbar');if(!bar)return null;
  let p=b.querySelector('.accu-filter-panel');if(p)return p;
  p=document.createElement('div');p.className='accu-filter-panel';
  p.innerHTML=`<label>Ort<input id="accuV155City" type="search" placeholder="Ort"></label><label>Rolle<input id="accuV155Role" type="search" placeholder="Rolle"></label><label>Institution<input id="accuV155Institution" type="search" placeholder="Institution"></label><label>Sortierung<select id="accuV155Sort"><option value="default">Vorschläge / Reihenfolge</option><option value="name">Name</option><option value="city">Ort</option><option value="role">Rolle</option></select></label><label>Richtung<select id="accuV155Dir"><option value="asc">Aufsteigend</option><option value="desc">Absteigend</option></select></label><div class="actions"><button type="button" id="accuV155Reset">Filter zurücksetzen</button></div>`;
  bar.insertAdjacentElement('afterend',p);
  p.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',apply));
  p.querySelector('#accuV155Reset').addEventListener('click',()=>{p.querySelectorAll('input').forEach(x=>x.value='');p.querySelectorAll('select').forEach(x=>x.selectedIndex=0);const q=b.querySelector('#accuSearch');if(q)q.value='';apply()});
  return p;
}
function metadata(card){const strong=card.querySelector('strong')?.textContent.replace(/^★\s*/,'')||'',small=card.querySelector('small')?.textContent||'',chunks=small.split(' · ');return{name:strong,all:strong+' '+small,city:chunks[0]||'',role:chunks[chunks.length-1]||'',institution:strong}}
function apply(){
  const b=body();if(!b)return;
  const p=ensurePanel(),q=norm(b.querySelector('#accuSearch')?.value),city=norm(p?.querySelector('#accuV155City')?.value),role=norm(p?.querySelector('#accuV155Role')?.value),inst=norm(p?.querySelector('#accuV155Institution')?.value),cards=[...b.querySelectorAll('#accuContacts .accu-contact')];
  cards.forEach((c,i)=>{const m=metadata(c);if(c.dataset.orig===undefined)c.dataset.orig=String(i);c.dataset.name=norm(m.name);c.dataset.city=norm(m.city);c.dataset.role=norm(m.role);c.dataset.institution=norm(m.institution);c.hidden=!((!q||norm(m.all).includes(q))&&(!city||c.dataset.city.includes(city))&&(!role||c.dataset.role.includes(role))&&(!inst||c.dataset.institution.includes(inst)))});
  const sort=p?.querySelector('#accuV155Sort')?.value||'default',dir=p?.querySelector('#accuV155Dir')?.value==='desc'?-1:1,list=b.querySelector('#accuContacts');
  if(list){const ordered=[...cards].sort((a,z)=>sort==='default'?((+a.dataset.orig)-(+z.dataset.orig))*dir:(a.dataset[sort]||'').localeCompare(z.dataset[sort]||'','de',{sensitivity:'base'})*dir);ordered.forEach((c,i)=>{if(list.children[i]!==c)list.appendChild(c)})}
  const visible=cards.filter(c=>!c.hidden).length,hit=b.querySelector('.accu-hit-count');if(hit)hit.textContent=visible+' Treffer';
}
function install(){
  const b=body();if(!b)return;
  const p=ensurePanel(),bar=b.querySelector('.accu-filterbar');
  if(bar&&!bar.dataset.bound){bar.dataset.bound='1';bar.setAttribute('role','button');bar.setAttribute('tabindex','0');const toggle=()=>{p.classList.toggle('open');const first=bar.querySelector('span:first-child');if(first)first.innerHTML=(p.classList.contains('open')?'⌄':'›')+' &nbsp; Filter &amp; Sortierung'};bar.addEventListener('click',toggle);bar.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}})}
  const q=b.querySelector('#accuSearch');if(q&&!q.dataset.v155){q.dataset.v155='1';q.removeAttribute('oninput');q.addEventListener('input',apply)}
  apply();
}
const originalOpen=window.__openAccountingExportV15730||window.accOpenExportDialog;
function wrappedOpen(){const r=originalOpen&&originalOpen.apply(this,arguments);setTimeout(install,0);return r}
if(originalOpen){window.__openAccountingExportV15730=wrappedOpen;window.accOpenExportDialog=wrappedOpen;try{accOpenExportDialog=wrappedOpen}catch(_e){}}
window.accuFilter=apply;window.accuFilterControl=apply;
const oldSelect=window.accuSelect;window.accuSelect=function(m){if(m==='visible'){const b=body();if(b){b.querySelectorAll('#accuContacts .accu-contact:not([hidden]) input[type=checkbox]').forEach(cb=>{if(!cb.checked){cb.checked=true;cb.dispatchEvent(new Event('change',{bubbles:true}))}});return}}return oldSelect?oldSelect(m):undefined};
document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.55');
})();
