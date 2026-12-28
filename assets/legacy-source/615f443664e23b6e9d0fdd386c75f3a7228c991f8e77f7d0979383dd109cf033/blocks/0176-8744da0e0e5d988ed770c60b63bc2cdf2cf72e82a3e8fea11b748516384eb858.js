
(()=>{
'use strict';

const normalize=v=>String(v||'')
  .toLocaleLowerCase('de')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'')
  .replace(/\s+/g,' ')
  .trim();

function appState(){
  try{
    if(typeof state!=='undefined' && state)return state;
  }catch(_e){}
  return window.state||null;
}

function accountingBody(){
  const b=document.getElementById('modalBody');
  return b&&b.dataset.accountingUnified==='1'?b:null;
}

function contacts(){
  const list=appState()?.caseData?.contacts;
  return Array.isArray(list)
    ? list.filter(c=>normalize(c.status)==='aktiv')
    : [];
}

function isPerson(c){
  return !!String(c?.firstName||c?.lastName||'').trim();
}

function contactType(c){
  const explicit=String(c?.contactType||c?.kind||c?.type||'').trim();
  if(explicit)return explicit;
  return isPerson(c)?'Person':'Institution';
}

function contactName(c,format='firstLast'){
  if(isPerson(c)){
    const first=String(c?.firstName||'').trim();
    const last=String(c?.lastName||'').trim();
    const person=format==='lastFirst'
      ? [last,first].filter(Boolean).join(', ')
      : [first,last].filter(Boolean).join(' ');
    const title=String(c?.title||'').trim();
    return [title,person].filter(Boolean).join(' ').trim();
  }
  return String(c?.institution||c?.role||'Kontakt').trim();
}

function contactSearch(c){
  return normalize([
    contactName(c,'firstLast'),
    contactName(c,'lastFirst'),
    c?.role,
    c?.institution,
    c?.city,
    c?.postal,
    c?.email,
    c?.fileNumber,
    c?.processNumber,
    c?.street,
    contactType(c)
  ].filter(Boolean).join(' '));
}

function plausibleRole(v){
  const s=String(v||'').trim();
  if(!s || s.length<2 || s.length>100)return '';
  if(/@/.test(s))return '';
  if(/^[A-Z]{2}\d{8,}$/i.test(s))return '';
  if(/^\+?[\d\s()/.-]{6,}$/.test(s))return '';
  if(/^[\d\s./-]+$/.test(s))return '';
  return s;
}

function values(key){
  return [...new Set(
    contacts()
      .map(c=>{
        if(key==='role')return plausibleRole(c.role);
        if(key==='city')return String(c.city||'').trim();
        if(key==='institution')return String(c.institution||'').trim();
        if(key==='contactType')return contactType(c);
        return '';
      })
      .filter(Boolean)
  )].sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'}));
}

function esc(v){
  return String(v)
    .replace(/&/g,'&amp;')
    .replace(/"/g,'&quot;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;');
}

function options(vals,label){
  return `<option value="">${label}</option>`+
    vals.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
}

function ensurePanel(b,bar){
  let panel=b.querySelector('.accu-filter-panel[data-v15761="1"]');
  if(panel)return panel;

  b.querySelectorAll('.accu-filter-panel').forEach(x=>x.remove());

  panel=document.createElement('div');
  panel.className='accu-filter-panel';
  panel.dataset.v15761='1';
  panel.innerHTML=`
    <label>Ort
      <select data-accu-filter="city">${options(values('city'),'Alle Orte')}</select>
    </label>
    <label>Rolle
      <select data-accu-filter="role">${options(values('role'),'Alle Rollen')}</select>
    </label>
    <label>Institution
      <select data-accu-filter="institution">${options(values('institution'),'Alle Institutionen')}</select>
    </label>
    <label>Kontaktart
      <select data-accu-filter="contactType">${options(values('contactType'),'Alle Kontakte')}</select>
    </label>
    <label>Sortieren nach
      <select data-accu-filter="sort">
        <option value="suggested">Vorschläge zuerst</option>
        <option value="name">Name</option>
        <option value="institution">Institution</option>
        <option value="city">Ort</option>
        <option value="role">Rolle</option>
      </select>
    </label>
    <label>Reihenfolge
      <select data-accu-filter="direction">
        <option value="asc">A–Z</option>
        <option value="desc">Z–A</option>
      </select>
    </label>
    <label>Namensdarstellung
      <select data-accu-filter="nameFormat">
        <option value="firstLast">Vorname Nachname</option>
        <option value="lastFirst">Nachname, Vorname</option>
      </select>
    </label>
    <div class="actions">
      <button type="button" data-accu-filter-reset>Filter zurücksetzen</button>
    </div>`;
  bar.insertAdjacentElement('afterend',panel);
  return panel;
}

function cardText(card){
  return normalize(card.dataset.search || [
    card.querySelector('strong')?.textContent,
    card.querySelector('small')?.textContent
  ].filter(Boolean).join(' '));
}

function contactForCard(card){
  const hay=cardText(card);
  let best=null, score=-1;
  for(const c of contacts()){
    let s=0;
    const names=[contactName(c,'firstLast'),contactName(c,'lastFirst')].map(normalize);
    const institution=normalize(c.institution);
    const city=normalize(c.city);
    const role=normalize(plausibleRole(c.role));
    const email=normalize(c.email);
    const file=normalize(c.fileNumber);

    if(names.some(name=>name&&hay.includes(name)))s+=10;
    if(institution&&hay.includes(institution))s+=7;
    if(email&&hay.includes(email))s+=6;
    if(file&&hay.includes(file))s+=4;
    if(city&&hay.includes(city))s+=2;
    if(role&&hay.includes(role))s+=2;

    if(s>score){score=s;best=c}
  }
  return score>=4?best:null;
}

function updateVisibleName(card,c,format){
  if(!c)return;
  const strong=card.querySelector('strong');
  if(!strong)return;
  const starred=strong.textContent.trim().startsWith('★');
  strong.textContent=(starred?'★ ':'')+contactName(c,format);
}

function naturalLeftHeight(b){
  const main=b.querySelector('.accu-address-main');
  return main?Math.ceil(main.scrollHeight):0;
}

function syncBulkHeight(b){
  const bulk=b.querySelector('.accu-bulk');
  if(!bulk)return;

  if(matchMedia('(max-width:850px)').matches){
    bulk.style.height='';
    bulk.style.minHeight='';
    return;
  }

  bulk.style.height='auto';
  bulk.style.minHeight='0';

  requestAnimationFrame(()=>{
    const height=naturalLeftHeight(b);
    if(height>0){
      bulk.style.height=`${height}px`;
      bulk.style.minHeight=`${height}px`;
    }
  });
}

let resizeObserver=null;
let observedMain=null;

function observeHeight(b){
  const main=b.querySelector('.accu-address-main');
  if(!main)return;

  if(!resizeObserver){
    resizeObserver=new ResizeObserver(()=>{
      const current=accountingBody();
      if(current)syncBulkHeight(current);
    });
  }

  if(observedMain!==main){
    if(observedMain)resizeObserver.unobserve(observedMain);
    observedMain=main;
    resizeObserver.observe(main);
  }

  syncBulkHeight(b);
}

function apply(b){
  const panel=b.querySelector('.accu-filter-panel[data-v15761="1"]');
  const get=name=>panel?.querySelector(`[data-accu-filter="${name}"]`)?.value||'';

  const query=normalize(b.querySelector('#accuSearch')?.value);
  const city=normalize(get('city'));
  const role=normalize(get('role'));
  const institution=normalize(get('institution'));
  const selectedType=normalize(get('contactType'));
  const sort=get('sort')||'suggested';
  const direction=get('direction')==='desc'?-1:1;
  const nameFormat=get('nameFormat')||'firstLast';

  const list=b.querySelector('#accuContacts');
  const cards=[...(list?.querySelectorAll('.accu-contact')||[])];

  cards.forEach((card,index)=>{
    const c=contactForCard(card);
    const fallbackTitle=(card.querySelector('strong')?.textContent||'').replace(/^★\s*/,'').trim();

    const data={
      name:normalize(c?contactName(c,nameFormat):fallbackTitle),
      institution:normalize(c?.institution||fallbackTitle),
      city:normalize(c?.city),
      role:normalize(plausibleRole(c?.role)),
      contactType:normalize(c?contactType(c):''),
      all:normalize([cardText(card),contactSearch(c||{})].join(' '))
    };

    if(card.dataset.v15761Original==null)card.dataset.v15761Original=String(index);
    card.dataset.v15761Name=data.name;
    card.dataset.v15761Institution=data.institution;
    card.dataset.v15761City=data.city;
    card.dataset.v15761Role=data.role;
    card.dataset.v15761ContactType=data.contactType;

    updateVisibleName(card,c,nameFormat);

    card.hidden=![
      !query||data.all.includes(query),
      !city||data.city===city,
      !role||data.role===role,
      !institution||data.institution===institution,
      !selectedType||data.contactType===selectedType
    ].every(Boolean);
  });

  if(list){
    cards.sort((a,z)=>{
      if(sort==='suggested'){
        const aStar=a.querySelector('strong')?.textContent.trim().startsWith('★')?0:1;
        const zStar=z.querySelector('strong')?.textContent.trim().startsWith('★')?0:1;
        if(aStar!==zStar)return (aStar-zStar)*direction;
        return (Number(a.dataset.v15761Original)-Number(z.dataset.v15761Original))*direction;
      }

      const property={
        name:'v15761Name',
        institution:'v15761Institution',
        city:'v15761City',
        role:'v15761Role'
      }[sort]||'v15761Name';

      return String(a.dataset[property]||'')
        .localeCompare(String(z.dataset[property]||''),'de',{
          sensitivity:'base',
          numeric:true
        })*direction;
    }).forEach(card=>list.appendChild(card));
  }

  const hit=b.querySelector('.accu-hit-count');
  if(hit)hit.textContent=`${cards.filter(card=>!card.hidden).length} Treffer`;

  observeHeight(b);
  syncBulkHeight(b);
}

document.addEventListener('click',event=>{
  const b=accountingBody();
  if(!b)return;

  const bar=event.target.closest('.accu-filterbar');
  if(bar&&b.contains(bar)){
    event.preventDefault();
    event.stopImmediatePropagation();

    const panel=ensurePanel(b,bar);
    const open=!panel.classList.contains('open');
    panel.classList.toggle('open',open);

    const first=bar.querySelector('span:first-child');
    if(first)first.innerHTML=`${open?'⌄':'›'} &nbsp; Filter &amp; Sortierung`;

    bar.setAttribute('aria-expanded',String(open));
    apply(b);
    requestAnimationFrame(()=>syncBulkHeight(b));
    return;
  }

  const reset=event.target.closest('[data-accu-filter-reset]');
  if(reset&&b.contains(reset)){
    event.preventDefault();
    const panel=b.querySelector('.accu-filter-panel[data-v15761="1"]');
    panel?.querySelectorAll('select').forEach(select=>select.selectedIndex=0);
    const search=b.querySelector('#accuSearch');
    if(search)search.value='';
    apply(b);
  }
},true);

document.addEventListener('input',event=>{
  const b=accountingBody();
  if(!b||!b.contains(event.target))return;
  if(event.target.matches('#accuSearch'))apply(b);
},true);

document.addEventListener('change',event=>{
  const b=accountingBody();
  if(!b||!b.contains(event.target))return;
  if(event.target.matches('.accu-filter-panel[data-v15761="1"] select'))apply(b);
},true);

window.addEventListener('resize',()=>{
  const b=accountingBody();
  if(b)syncBulkHeight(b);
});

document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.70');
})();
