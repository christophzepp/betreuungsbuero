/* Arbeitszeiträume der Dokumente. Intern reine Kalendertage, im Briefkopf deutsch.
   Eine Versandfrist ist keine Angabe darüber, welche Tage der Bericht umfasst. */
window.__reportPeriods = (() => {
  'use strict';
  const yearly = new Set(['annual_assets','annual_noassets','accounting','self_management']);
  const ending = new Set(['closing','discharge']);
  const special = new Set([...yearly,...ending,'initial','remuneration','remuneration_pdf']);
  const keys = ['periodFrom','periodTo'];
  const text = v => /^[-–—\s]*$/.test(String(v ?? '')) ? '' : String(v).trim();
  function date(y,m,d) {
    if(y<1000 || y>9999 || m<1 || m>12 || d<1 || d>31)return '';
    const dt = new Date(Date.UTC(y,m-1,d));
    return dt.getUTCMonth()===m-1 ? dt.toISOString().slice(0,10) : '';
  }
  function iso(v) {
    const s = text(v);
    const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if(de)return date(+de[3],+de[2],+de[1]);
    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return m ? date(+m[1],+m[2],+m[3]) : '';
  }
  const german = v => iso(v).split('-').reverse().join('.');
  const add = (day,n) => new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  const later = (a,b) => a>b?a:b;
  const earlier = (a,b) => !a?b:!b?a:a<b?a:b;
  const year = day => Number(day.slice(0,4));
  let clock, zone;
  function today() {
    const tz = window.__officeTimeZone?.() || 'Europe/Berlin';
    if(!clock || zone!==tz){
      try{clock=new Intl.DateTimeFormat('sv-SE',{timeZone:tz})}
      catch(_e){clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'})}
      zone=tz;
    }
    return clock.format(new Date());
  }
  // Ohne Jahreszahl ist 29.02. in Nicht-Schaltjahren am Monatsende.
  function onYear(md,y) { return date(y,+md.slice(0,2),+md.slice(-2)) || (md==='02-29'?date(y,2,28):'') }
  function rule(value) {
    const s = text(value);
    if(/^[1-9]\d{3}$/.test(s))return {from:s+'-01-01',to:s+'-12-31'};
    const m = s.match(/^(\d{4}-\d\d?-\d\d?|\d\d?\.\d\d?\.?(?:\d{4})?)\s*(?:[-–—]|bis)\s*(\d{4}-\d\d?-\d\d?|\d\d?\.\d\d?\.?(?:\d{4})?)$/i);
    if(!m)return null;
    const one = iso(m[1]), two = iso(m[2]);
    function md(part,full) {
      if(full)return full.slice(5);
      const t=part.match(/^(\d\d?)\.(\d\d?)\.?$/);
      return t?date(2000,+t[2],+t[1]).slice(5):'';
    }
    const start = md(m[1],one), end = md(m[2],two);
    if(!start || !end)return null;
    if(!one&&!two)return {start,end};
    const rollover = start>end?1:0;
    const from = one || onYear(start,year(two)-rollover);
    const to = two || onYear(end,year(one)+rollover);
    return from && to && from<=to?{from,to}:null;
  }
  function cycle(r,anchor,shift) {
    const y = year(anchor) - (onYear(r.start,year(anchor))>anchor?1:0) + shift;
    if(y<1000||y>9999)return {};
    const from = onYear(r.start,y);
    // Ein wiederkehrendes März–Februar-Jahr umfasst auch den Schalttag.
    // Bei expliziten Jahreszahlen bleibt hingegen der eingetragene 28.02. maßgeblich.
    const annual=(!r.end || (r.start==='03-01' && r.end==='02-28'));
    if(annual&&y===9999)return {};
    const to = annual?add(onYear(r.start,y+1),-1):onYear(r.end,y+(r.end<r.start?1:0));
    return {from,to};
  }
  function documentRange(meta) {
    const from=iso(meta?.periodFrom), to=iso(meta?.periodTo);
    return from&&to&&from<=to?{from,to}:undefined;
  }
  const snapshotRange = e => documentRange(e?.documentJsonSnapshot?.document?.meta);
  function printLabel(id,meta) {
    const span=documentRange(meta);
    return special.has(id)&&span?german(span.from)+' – '+german(span.to):'';
  }
  function confirmed(history,ids,begin,end) {
    let last='';
    for(const entry of history||[]){
      if(entry?.status!=='sent'||!entry.sentAt||!ids.includes(entry.reportId))continue;
      if(!Array.isArray(entry.confirmedChannels)||!entry.confirmedChannels.some(v=>['mail','post','ebo','fax','email'].includes(v)))continue;
      const snap=entry.documentJsonSnapshot;
      if(snap?.reportId&&snap.reportId!==entry.reportId)continue;
      const target=entry.recipientType||snap?.exportOptions?.recipientType;
      if((target&&target!=='court')||entry.exportMode==='letterhead')continue;
      const span=snapshotRange(entry);
      if(span && span.to>=begin && span.to<end)last=later(last,span.to);
    }
    return last;
  }
  function propose(id,care={},asOf=today(),history=[],shift=0,stagedEnd='') {
    const begin = later(iso(care.startDate),iso(care.takeoverDate));
    const end = iso(stagedEnd) || iso(care.endDate);
    const result={begin,end,from:'',to:'',reason:'',warning:''};
    const bad=msg=>({...result,warning:msg});
    const range=(from,to,reason)=>({...result,from,to,reason});
    if(['startDate','takeoverDate','endDate'].some(k=>text(care[k])&&!iso(care[k])))
      return bad('Ungültiges Betreuungsdatum in den Stammdaten. Bitte prüfen.');
    if(begin&&end&&end<begin)return bad('Das Betreuungsende liegt vor dem Beginn oder der Übernahme.');
    const anchor = later(begin,iso(stagedEnd)||earlier(asOf,end));
    if(id==='initial')return range(begin,earlier(asOf,end)<begin?'':earlier(asOf,end),'Beginn bzw. Übernahme bis Stichtag');
    const terminal = ending.has(id) || (id==='accounting'&&end&&(end<=asOf||iso(stagedEnd)));
    const account = id==='accounting'||id==='self_management';
    const court = account && text(care.accountingPeriod);
    if(terminal&&!shift&&!(court&&rule(court)?.from)){
      const ids=id==='closing'?['annual_assets','annual_noassets']:id==='accounting'?['accounting']:[];
      const last=ids.length?confirmed(history,ids,begin,end||asOf):'';
      if(last)return range(add(last,1),end||asOf,'Anschluss an den bestätigten Versand bis '+german(last));
      if(ending.has(id)){
        if(!end)result.warning='Betreuungsende fehlt. Bitte Stichtag prüfen.';
        return range(begin,end||asOf,'Beginn bzw. Übernahme bis '+(end?'Betreuungsende':'heute'));
      }
    }
    const value = court || text(care.reportPeriod);
    const r = rule(value);
    if(value&&!r)return bad((court?'Rechnungsjahr':'Berichtszeitraum')+' in den Stammdaten prüfen, z. B. 01.07. – 30.06.');
    if(!r&&!begin)return {...bad('Beginn oder Zeitraum in den Stammdaten ergänzen.'),to:end};
    if(!r&&!special.has(id))return result;
    const fixed = !!r?.from;
    const candidate = fixed?r:cycle(r||{start:begin.slice(5)},anchor,shift);
    if(!candidate.from||!candidate.to)return bad('Ungültiges Berichtsjahr.');
    const from = later(candidate.from,begin);
    const to = earlier(candidate.to,end);
    if(!from||!to||from>to)return bad('Zeitraum liegt außerhalb der Betreuung. Bitte prüfen.');
    const reason = court?'Gerichtliches Rechnungsjahr':r?'Berichtszeitraum laut Stammdaten':'Betreuungsjahr ab Beginn bzw. Übernahme';
    // Ein ausdrücklich datierter gerichtlicher Zeitraum bleibt unverändert.
    if(!fixed && yearly.has(id)){
      result.cycleStart=candidate.from;
      result.previous=!begin||candidate.from>begin;
      result.next=(!end||candidate.to<end)&&!terminal;
    }
    if(!fixed && terminal&&!shift&&end&&end>to)return bad('Rechnungsjahr und Betreuungsende prüfen.');
    return range(from,to,reason);
  }
  function suggestion(id,shift=0) {
    return propose(id,state.caseData?.care||{},today(),state.ui?.exportHistory,shift,window.__reportPeriods.closingEnd?.(id));
  }
  function includesEntry(e,meta) {
    const from=iso(meta.periodFrom),to=iso(meta.periodTo);
    if(!from&&!to)return true;
    if(!e)return false;
    const day=iso(String(e.occurredAt||e.eventDate||e.date||e.datum||e.entryDate||'').split(/[T ]/)[0]);
    if(day)return (!from||day>=from)&&(!to||day<=to);
    return !!e.year&&(!from||Number(e.year)>=year(from))&&(!to||Number(e.year)<=year(to));
  }
  function fieldKey(field) {
    if(keys.includes(field?.deriveKey))return field.deriveKey;
    if(/^(?:sm|dis)_period_(from|to)$/.test(field?.id))return field.id.endsWith('from')?'periodFrom':'periodTo';
    return '';
  }
  function fieldValue(field,meta) {
    const key = fieldKey(field);
    if(!key)return undefined;
    return field.type==='date'?iso(meta?.[key]):german(meta?.[key]);
  }
  function sync(id,updateControls=false) {
    const report=state.reports[id],meta=report.meta;
    if(id==='accounting'&&state.accounting){
      for(const k of keys)state.accounting[k]=iso(meta[k]);
      if(updateControls)document.querySelectorAll('.acc-period-grid input[type="date"]').forEach((el,i)=>{if(keys[i])el.value=state.accounting[keys[i]]});
    }
    for(const section of SCHEMAS[id]?.sections||[])for(const field of section.fields||[]){
      const value=fieldValue(field,meta);
      if(value===undefined)continue;
      const old=report.fields?.[field.id];
      if(old?.cleared || (old&&old.source!=='master'&&old.source!=='empty') || value===(old?.value||''))continue;
      setReportValue(id,field.id,value,'master',true,false,true);
      if(updateControls){
        const el=document.getElementById('field_'+field.id);
        if(el&&el!==document.activeElement)el.value=value;
      }
    }
    if(id==='remuneration'){
      const entry=report.fields?.rem_sections, rows=entry?.value;
      if(entry?.source==='master'&&!entry.cleared&&Array.isArray(rows)&&rows[0]&&!rows.slice(1).some(row=>row.from||row.to)){
        const first={...rows[0],from:meta.periodFrom||'',to:meta.periodTo||''};
        if(first.from!==rows[0].from||first.to!==rows[0].to){
          setReportValue(id,'rem_sections',[first,...rows.slice(1)],'master',true,false,true);
          if(updateControls)for(const col of ['from','to']){
            const el=document.querySelector('[data-table="rem_sections"][data-row="0"][data-col="'+col+'"]');
            if(el)el.value=el.type==='date'?iso(first[col]):first[col];
          }
        }
      }
    }
  }
  function automatic(meta) {
    const p=meta.periodSource;
    return p?.mode==='auto'&&keys.every(k=>p[k]===meta[k]);
  }
  function assign(meta,s) {
    meta.periodFrom=german(s.from);
    meta.periodTo=german(s.to);
    meta.periodSource={mode:'auto',periodFrom:meta.periodFrom,periodTo:meta.periodTo};
  }
  function seed(id) {
    if(window.__reportSwapDepth?.[id] || /^buero_|^care_(?:application|change)_|^(free_document|letter_care_notice)$/.test(id))return;
    const report=state.reports[id],meta=report.meta||(report.meta={});
    if(id==='accounting'&&!meta.periodSource&&!meta.periodFrom&&!meta.periodTo&&state.accounting){
      for(const key of keys)if(iso(state.accounting[key]))meta[key]=german(state.accounting[key]);
    }
    if(automatic(meta)||(!meta.periodSource&&!meta.periodFrom&&!meta.periodTo)){
      if(!special.has(id)&&!text(state.caseData?.care?.reportPeriod)&&!meta.periodSource)return;
      const s=suggestion(id);
      if(s.from||s.to||automatic(meta))assign(meta,s);
    }
    sync(id);
  }
  function tools(id,meta) {
    if(window.__reportSwapDepth?.[id])return '';
    const s=suggestion(id);
    const from=iso(meta.periodFrom),to=iso(meta.periodTo);
    const auto=automatic(meta);
    const manual=meta.periodSource?.mode==='manual';
    let warning=s.warning;
    if((text(meta.periodFrom)&&!from)||(text(meta.periodTo)&&!to))warning='Bitte ein gültiges Datum als TT.MM.JJJJ eingeben.';
    else if(from&&to&&from>to)warning='Von liegt nach Bis. Bitte korrigieren.';
    else if((from&&from<s.begin)||(s.end&&to>s.end))warning='Zeitraum liegt außerhalb der Betreuung.';
    else if(special.has(id)&&(!from||!to)&&!warning)warning='Zeitraum unvollständig. Bitte fehlendes Datum ergänzen.';
    const preview=[german(s.from),german(s.to)].filter(Boolean).join(' – ');
    const different=from!==s.from||to!==s.to;
    const legacy=yearly.has(id)&&!auto&&!manual&&from.endsWith('-01-01')&&to.endsWith('-12-31')&&year(to)===year(from)+1;
    if(legacy&&!warning)warning='Dieser Zeitraum umfasst zwei Kalenderjahre. Bitte prüfen.';
    const hint=auto&&s.reason?'Vorschlag · '+s.reason:manual?'Manuell festgelegt':from||to?'Gespeicherter Zeitraum':'';
    const button=(label,n)=>'<button type="button" class="btn light" style="padding:3px 8px;font-size:12px" onclick="window.__reportPeriods.apply('+n+')">'+label+'</button>';
    const reset=preview&&(!auto||different)?button('Aus Stammdaten übernehmen'+(different?' · '+preview:''),0):'';
    // Gegen das tatsächlich sichtbare Jahr verschieben, auch nach erneutem
    // Öffnen oder nach dem Jahreswechsel. Die Null führt zurück zum Vorschlag.
    const shift=from&&s.cycleStart?
      year(from)-year(s.cycleStart)-(onYear(s.cycleStart.slice(5),year(from))>from?1:0):0;
    const navigate=s.previous||s.next;
    function move(step,label){
      if(!navigate)return '';
      const target=shift+step;
      const candidate=suggestion(id,target);
      if(!candidate.from||!candidate.to||(!target&&s.from===from&&s.to===to))return '';
      if(step>0&&candidate.from<=(from||s.from))return '';
      if(step<0&&candidate.from>=(from||s.from))return '';
      return button(label,target);
    }
    const previous=move(-1,'Vorjahr'),next=move(1,'Folgejahr');
    return '<div data-period-tools class="no-print" style="display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px;margin-top:6px;font-size:12px;font-weight:400;line-height:1.4">'+
      (warning?'<strong role="status">'+esc(warning)+'</strong>':'')+esc(hint)+reset+previous+next+'</div>';
  }
  function edit(id,key,value) {
    if(!keys.includes(key))return;
    function write(r) {
      r.meta=r.meta||{};
      r.meta[key]=value;
      r.meta.periodSource={mode:'manual'};
      r.meta.updatedAt=new Date().toISOString();
    }
    if(window.__reportSwapDepth?.[id]){
      window.__reportSwapMerken?.(id,write);
    }else{
      const report=state.reports[id];
      write(report);
      sync(id,true);
      document.querySelectorAll('[data-period-tools]').forEach(el=>{el.outerHTML=tools(id,report.meta)});
      document.querySelectorAll('[data-meta="'+key+'"]').forEach(el=>{if(el.value!==value)el.value=value});
      if(id==='accounting'&&!window.__accountingMobile?.batching())window.__accScheduleSync?.();
    }
    window.__reportSyncTouch?.(id);
  }
  function apply(shift) {
    const id=currentReport,report=state.reports[id];
    if(!report||window.__reportSwapDepth?.[id]||window.__mwReadOnly)return;
    const s=suggestion(id,shift);
    if(!s.from&&!s.to)return;
    assign(report.meta,s);
    if(shift)report.meta.periodSource={mode:'manual'};
    report.meta.updatedAt=new Date().toISOString();
    sync(id);
    window.__housingReportSyncV259?.sync(id,{save:false});
    window.__reportSyncTouch?.(id);
    if(id==='accounting')window.__accScheduleSync?.();
    saveState();
    renderReport();
  }
  function editField(id,control,value) {
    if(!['discharge','self_management'].includes(id))return false;
    const field=allSchemaFields(id).find(f=>f.id===control.dataset.field),key=fieldKey(field);
    if(!key)return false;
    // Ein direkt bearbeitetes Formularfeld führt denselben manuellen Zeitraum
    // wie der Kopf. Alte, separat eingegebene Formularwerte bleiben geschützt.
    setReportValue(id,field.id,value,'master',true,false,true);
    edit(id,key,control.type==='date'?german(value):value);
    saveState();
    return true;
  }
  return {iso,german,propose,rule,includesEntry,snapshotRange,printLabel,fieldValue,seed,tools,edit,editField,apply};
})();
