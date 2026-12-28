
/* Gemeinsamer Modul-Fallwechsler (2026-07-20): aktiv umschalten + garantierter Restore, Muster wie
   Gesundheit (__hiSwitchCase). Fuer Modal-Module mit Inline-Editierung (Vermoegen, Lebensunterhalt),
   die waehrenddessen auch Rechnungslegung/Reports mitschreiben: der Zielfall ist die GANZE
   Modal-Sitzung aktiv (currentCaseId=Ziel), daher landet alles garantiert im richtigen Fall.
   Restore haengt an closeModal (Modal schliessen) UND goStart (Wegnavigieren). */
(function(){
  const esc=v=>String(v==null?'':v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const reg=Object.create(null);
  window.__moduleCaseSwitchRegister=function(key,reopen){ if(!reg[key])reg[key]={ret:null,switching:false}; reg[key].reopen=reopen; };
  window.__moduleCaseSwitcherHTML=function(key,label){
    const st=reg[key]; if(!st) return '';
    if(window.__appMode!=='online') return '';
    const cache=window.__onlineCaseCache; if(!cache||cache.size<2) return '';
    const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
    const items=[...cache.entries()].map(([id,e])=>({id,label:(e&&e.label)||'(ohne Bezeichnung)'})).sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
    const opts=items.map(it=>`<option value="${esc(it.id)}" ${it.id===activeId?'selected':''}>${esc(it.label)}</option>`).join('');
    const note=st.ret?' <span class="ab-return-note">– beim Schliessen zurueck zum Ursprungsfall</span>':'';
  return `<div class="review-field ab-case-switcher" style="padding:2px 2px 10px"><label>${esc(label||'Fall wechseln')}${note}</label><select class="mobile-case-picker-v171" onchange="window.__moduleCaseSwitchGo('${esc(key)}',this.value)">${opts}</select></div>`;
  };
  window.__moduleCaseSwitchGo=async function(key,id){
    const st=reg[key]; if(!st) return;
    const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||''); if(!id||id===activeId) return;
    if(!(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function')) return;
    st.switching=true;
    try{ if(st.ret===null)st.ret=activeId; await window.__onlineCaseSync.open(id); await new Promise(r=>setTimeout(r,140)); try{st.reopen&&st.reopen();}catch(_e){} }
    catch(_e){ if(window.toast)window.toast('Der Fall konnte nicht geladen werden.'); }
    finally{ st.switching=false; }
  };
  // Explicit report handoff keeps the selected case active after the modal closes.
  window.__moduleCaseSwitchKeep=function(key){const st=reg[key];if(!st||st.switching)return false;st.ret=null;return true};
  window.__moduleCaseSwitchRestore=function(){
    const active=window.__activeServerCaseId||'';
    for(const key in reg){ const st=reg[key]; if(st.switching) continue; const back=st.ret; if(!back) continue; st.ret=null;
      if(back!==active && window.__onlineCaseSync && typeof window.__onlineCaseSync.open==='function'){ window.__onlineCaseSync.open(back).catch(()=>{}); } }
  };
  window.__moduleCaseSwitchRegister('assets', function(){ if(window.openVermoegenModal)window.openVermoegenModal(); });
  window.__moduleCaseSwitchRegister('livelihood', function(){ if(window.openLebensunterhaltModal)window.openLebensunterhaltModal(); });
})();
