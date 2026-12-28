
(function(){
  'use strict';
  const H=window.__housingV255;if(!H||window.__functionalPlanningProfileV255)return;window.__functionalPlanningProfileV255=true;
  const LABELS=H.domainLabels,keys=Object.keys(LABELS);
  const e=H.html,a=H.attr,t=H.text,today=H.today;
  function cd(){return H.ensureModels(H.data())}
  function profile(){return cd().goalDecisionPlanning.functionalProfile}
  function assessmentMap(){const map={};(profile().assessments||[]).forEach(item=>{if(item&&item.domain)map[item.domain]=item});return map}
  function needRecords(){return (cd().goalDecisionPlanning.records||[]).filter(record=>record&&record.type==='need'&&!/erreicht|abgeschlossen|verworfen/i.test(String(record.status||'')))}
  function field(id,label,value,type='text'){return `<div class="v255-field"><label for="${id}">${e(label)}</label><input id="${id}" type="${type}" value="${a(value||'')}"></div>`}
  function area(id,label,value,placeholder=''){return `<div class="v255-field"><label for="${id}">${e(label)}</label><textarea id="${id}" placeholder="${a(placeholder)}">${e(value||'')}</textarea></div>`}
  function select(id,label,value,options){return `<div class="v255-field"><label for="${id}">${e(label)}</label><select id="${id}"><option value="">Nicht erfasst</option>${options.map(([v,l])=>`<option value="${a(v)}" ${value===v?'selected':''}>${e(l)}</option>`).join('')}</select></div>`}
  function assessmentCard(key,item,needs){
    const linked=new Set(Array.isArray(item.linkedNeedIds)?item.linkedNeedIds:[]);
    return `<section class="v255-card v255-wide" data-fp-domain="${a(key)}"><h3>${e(LABELS[key])}</h3><div class="v255-grid">
      ${area(`fpRes_${key}`,'Fähigkeiten und Ressourcen',item.resources,'Konkrete Fähigkeiten, Stärken und selbständig mögliche Handlungen')}
      ${area(`fpImp_${key}`,'Beeinträchtigungen und Schwierigkeiten',item.impairments,'Konkrete funktionale Einschränkungen oder Schwierigkeiten')}
      ${field(`fpSource_${key}`,'Quelle / Grundlage',item.source)}${field(`fpDate_${key}`,'Stand der Einschätzung',item.assessedAt,'date')}
      <div class="v255-field v255-wide"><label>Verknüpfte vorhandene Bedarfe</label><select id="fpNeeds_${key}" multiple size="${Math.min(4,Math.max(2,needs.length||2))}">${needs.map(record=>`<option value="${a(record.id)}" ${linked.has(record.id)?'selected':''}>${e([record.area,record.title].filter(Boolean).join(' · '))}</option>`).join('')}</select><div class="v255-note">Die Verknüpfung schafft Zusammenhang, deutet einen Bedarf aber nicht automatisch in eine Fähigkeit oder Einschränkung um.</div></div>
      <div class="v255-wide v255-checks"><label><input id="fpUse_${key}" type="checkbox" ${item.includeInReports!==false?'checked':''}> Für Berichte verwenden</label><label><input id="fpActive_${key}" type="checkbox" ${item.active!==false?'checked':''}> Einschätzung ist aktuell</label></div>
    </div></section>`;
  }
  function profileHtml(){
    const fp=profile(),map=assessmentMap(),needs=needRecords(),d=fp.dailyLife||{},w=fp.wishExpression||{};
    return `<div class="v255-overlay" id="functionalProfileOverlayV255"><div class="v255-dialog"><div class="v255-dialog-head"><h2>Fähigkeiten &amp; Alltag</h2><span class="v255-status">Wünsche, Ziele &amp; Entscheidungsplanung</span><button type="button" class="btn light" onclick="window.closeFunctionalProfileV255()">×</button></div><div class="v255-dialog-body">
      <div class="v255-note" style="margin-bottom:12px">Hier wird der aktuelle Istzustand erfasst. Ziele und Bedarfe bleiben davon getrennt und können zur Nachvollziehbarkeit verknüpft werden.</div>
      <div class="v255-grid">${keys.map(key=>assessmentCard(key,map[key]||{},needs)).join('')}
        <section class="v255-card v255-wide"><h3>Gestaltung der Alltagssituation</h3><div class="v255-grid">
          ${area('fpDailySummary','Zusammenfassung des aktuellen Alltags',d.summary,'Wie gestaltet sich der gegenwärtige Alltag tatsächlich?')}
          ${area('fpDailyRoutine','Tagesablauf und Routinen',d.routine)}${area('fpDailyHousehold','Haushaltsführung',d.household)}${area('fpDailySelfCare','Selbstversorgung',d.selfCare)}${area('fpDailyOccupation','Beschäftigung / Tagesstruktur',d.occupation)}${area('fpDailySocial','Soziale Teilhabe und Interessen',d.socialParticipation)}${area('fpDailyAssistance','Regelmäßige Unterstützung',d.assistance)}
          ${field('fpDailySource','Quelle / Grundlage',d.source)}${field('fpDailyDate','Stand der Einschätzung',d.assessedAt,'date')}
          <div class="v255-wide v255-checks"><label><input id="fpDailyUse" type="checkbox" ${d.includeInReports!==false?'checked':''}> Für Berichte verwenden</label></div>
        </div></section>
        <section class="v255-card v255-wide"><h3>Kann die betreute Person persönliche Wünsche äußern?</h3><div class="v255-grid">
          ${select('fpWishStatus','Einschätzung',w.status,[['ja','Ja'],['nein','Nein'],['bedingt','Bedingt']])}${field('fpWishDate','Stand der Einschätzung',w.assessedAt,'date')}
          ${area('fpWishReason','Begründung bei nein / bedingt',w.reason,'Nur konkret belegte Einschränkungen angeben')}${area('fpWishSupport','Erforderliche Unterstützung',w.support,'z. B. einfache Sprache, Kommunikationshilfe, vertraute Person')}
          <div class="v255-field v255-wide"><label>Kommunikationswege</label><div class="v255-checks">${[['spoken','gesprochen'],['simple_language','einfache Sprache'],['writing','schriftlich'],['gesture','Gestik / Zeichen'],['device','Kommunikationsgerät'],['third_party','mit Unterstützung einer Person']].map(([v,l])=>`<label><input class="fpWishMethod" type="checkbox" value="${a(v)}" ${(Array.isArray(w.communicationMethods)?w.communicationMethods:[]).includes(v)?'checked':''}> ${e(l)}</label>`).join('')}</div></div>
          ${field('fpWishSource','Quelle / Grundlage',w.source)}<div class="v255-field"><label>&nbsp;</label><div class="v255-checks"><label><input id="fpWishUse" type="checkbox" ${w.includeInReports!==false?'checked':''}> Für Berichte verwenden</label></div></div>
        </div></section>
      </div></div><div class="v255-dialog-foot"><button class="btn secondary" onclick="window.closeFunctionalProfileV255()">Abbrechen</button><button class="btn" onclick="window.saveFunctionalProfileV255()">Speichern</button></div></div></div>`;
  }
  /* ===== „Fähigkeiten & Alltag“ in EINER Ebene (Nutzerwunsch 14.08.2026, Runde 2) =====
     Ansicht und Bearbeitung leben in derselben Karte: „Bearbeiten“ klappt die Karte in
     einen Inline-Editor um, „Speichern“/„Abbrechen“ kehren zur Ansicht zurück — kein
     Sprung mehr in das Gesamtformular (das hing in der versteckbaren .gdp-shell des
     Planungsmodals und öffnete sich deshalb nach dem ersten Mal nicht mehr).
     Brücken zum Planungsmodul: klickbare Bedarfs-Badges, „+ Bedarf“ (legt über
     __goalDecisionPlanningBridge.applyChange einen verknüpften Bedarf an) und der
     Herkunfts-Chip in der Planungsliste mit Rücksprung hierher. */
  let fpHubEditSet=new Set();
  function fpHubDatum(iso){const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return m?m[3]+'.'+m[2]+'.'+m[1]:String(iso||'')}
  function fpHubBadge(text,farbe,tinte){return `<span style="font-size:10.5px;background:${farbe};color:${tinte};border-radius:999px;padding:2px 9px;white-space:nowrap">${e(text)}</span>`}
  function fpHubTitel(bereich){return bereich==='daily'?'Gestaltung der Alltagssituation':bereich==='wish'?'Wunschäußerung':(LABELS[bereich]||bereich)}
  function fpHubFaellig(datum){try{return Boolean(t(datum))&&String(datum)<=today()}catch(_e){return false}}
  const FP_BASIS='width:100%;box-sizing:border-box;font:inherit;font-size:13px;color:var(--fph-feld-ink) !important;background:var(--fph-feld-bg) !important;border:1px solid var(--fph-feld-rand) !important;border-radius:8px;padding:7px 9px;color-scheme:var(--fph-schema)';
  const FP_IN=FP_BASIS+';height:36px';
  const FP_TA=FP_BASIS+';height:84px;min-height:56px;line-height:1.45;resize:vertical';
  function fpHubL(text){return `<label style="font-size:11px;font-weight:700;color:var(--fph-label);display:block;margin:0 0 3px">${e(text)}</label>`}
  function fpHubEingabe(id,label,wert,typ){return `<div>${fpHubL(label)}<input id="${id}" type="${typ||'text'}" style="${FP_IN}" value="${a(wert||'')}"></div>`}
  function fpHubText(id,label,wert,ph,voll){return `<div${voll?' style="grid-column:1/-1"':''}>${fpHubL(label)}<textarea id="${id}" style="${FP_TA}" placeholder="${a(ph||'')}">${e(wert||'')}</textarea></div>`}
  function fpHubSelect(id,label,wert,optionen){return `<div>${fpHubL(label)}<select id="${id}" style="${FP_IN}"><option value="">Nicht erfasst</option>${optionen.map(([v,l])=>`<option value="${a(v)}" ${wert===v?'selected':''}>${e(l)}</option>`).join('')}</select></div>`}
  function fpHubCheck(id,label,an){return `<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--fph-ink)"><input id="${id}" type="checkbox" style="width:15px;height:15px;min-width:0;padding:0;margin:0;border:none;border-radius:3px;accent-color:var(--fph-akzent) !important;flex:none;color-scheme:var(--fph-schema)" ${an?'checked':''}> ${e(label)}</label>`}
  function fpHubFuss(bereich){return `<div class="fp-hub-edit-actions-v255" style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px"><button class="btn secondary" type="button" style="font-size:12.5px;padding:6px 12px;background:var(--fph-btn2-bg) !important;color:#fff !important;border:0 !important" onclick="window.__fpHubAbbruchV255('${a(bereich)}')">Abbrechen</button><button class="btn" type="button" style="font-size:12.5px;padding:6px 12px;background:var(--fph-btn-bg) !important;color:#fff !important;border:0 !important" onclick="window.__fpHubSaveV255('${a(bereich)}')">Speichern</button></div>`}
  /* ===== Fähigkeiten & Alltag v260 (Nutzerwunsch 22.08.2026) =======================
     Werkzeugzeile mit Fallwechsler, Kennzahlenband mit Fortschrittsring, linke
     Seitenspalte (Fortschritt je Bereich, Prüfungen, Wirkung) und ein Arbeitsbereich
     mit Filter-Chips. Karten, Inline-Editor und Datenmodell bleiben unverändert. */
  const FP_ALLE_V260=[...keys,'daily','wish'];
  const FP_ICONS_V260={
    communication:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    orientation:'<circle cx="12" cy="12" r="9"/><path d="m15.2 8.8-5 1.4-1.4 5 5-1.4z"/>',
    mobility:'<circle cx="12" cy="4.4" r="1.7"/><path d="M6.5 8.6 12 10l5.5-1.4"/><path d="M12 10v4.6l3.8 5.4"/><path d="m12 14.6-3.8 5.4"/>',
    health_selfcare:'<path d="M12 20.5S4 15.6 4 9.9A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.7-8 10.6-8 10.6z"/>',
    housing_household:'<path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
    daily_social:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/>',
    work_education:'<path d="M4 7h16v13H4z"/><path d="M9 7V4h6v3"/><path d="M4 12h16"/>',
    authorities_law:'<path d="M4 20h16"/><path d="M6 20V9l6-4 6 4v11"/><path d="M10 20v-5h4v5"/>',
    finance_assets:'<path d="M5 6h14v12H5z"/><path d="M3 10h18"/><path d="M8 15h4"/>',
    daily:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    wish:'<path d="M12 3.5 14.4 9l5.6.5-4.3 3.9 1.3 5.6L12 16l-5 3 1.3-5.6L4 9.5 9.6 9z"/>'
  };
  function fpHubIconV260(bereich){return `<svg viewBox="0 0 24 24" aria-hidden="true">${FP_ICONS_V260[bereich]||FP_ICONS_V260.orientation}</svg>`}
  let fpHubFilterV260='alle',fpHubSucheV260='',fpHubSortV260='bericht',fpHubSelV260=keys[0];
  function fpHubDatensatzV260(bereich){
    const fp=profile();
    if(bereich==='daily')return fp.dailyLife||{};
    if(bereich==='wish')return fp.wishExpression||{};
    return assessmentMap()[bereich]||{};
  }
  function fpHubErfasstV260(bereich){
    const d=fpHubDatensatzV260(bereich);
    if(bereich==='daily')return Boolean(t(d.summary)||t(d.routine)||t(d.household)||t(d.selfCare)||t(d.occupation)||t(d.socialParticipation)||t(d.assistance));
    if(bereich==='wish')return Boolean(t(d.status));
    return Boolean(t(d.resources)||t(d.impairments));
  }
  function fpHubBedarfeZahlV260(bereich){const d=fpHubDatensatzV260(bereich);return Array.isArray(d.linkedNeedIds)?d.linkedNeedIds.length:0}
  function fpHubSuchtextV260(bereich){
    const d=fpHubDatensatzV260(bereich);
    return [fpHubTitel(bereich),d.resources,d.impairments,d.source,d.summary,d.routine,d.household,d.selfCare,
      d.occupation,d.socialParticipation,d.assistance,d.status,d.reason,d.support].map(v=>t(v)).join(' ').toLowerCase();
  }
  function fpHubPasstV260(bereich){
    const d=fpHubDatensatzV260(bereich),erfasst=fpHubErfasstV260(bereich);
    if(fpHubFilterV260==='erfasst'&&!erfasst)return false;
    if(fpHubFilterV260==='offen'&&erfasst)return false;
    if(fpHubFilterV260==='faellig'&&!fpHubFaellig(d.reviewDate))return false;
    if(fpHubFilterV260==='bedarf'&&!fpHubBedarfeZahlV260(bereich))return false;
    const suche=t(fpHubSucheV260).toLowerCase();
    return !suche||fpHubSuchtextV260(bereich).includes(suche);
  }
  function fpHubSortiertV260(liste){
    const kopie=[...liste];
    if(fpHubSortV260==='geaendert')return kopie.sort((a,b)=>t(fpHubDatensatzV260(b).assessedAt).localeCompare(t(fpHubDatensatzV260(a).assessedAt)));
    if(fpHubSortV260==='offen')return kopie.sort((a,b)=>Number(fpHubErfasstV260(a))-Number(fpHubErfasstV260(b)));
    if(fpHubSortV260==='pruefung')return kopie.sort((a,b)=>{
      const x=t(fpHubDatensatzV260(a).reviewDate)||'9999-99-99',y=t(fpHubDatensatzV260(b).reviewDate)||'9999-99-99';
      return x.localeCompare(y);
    });
    return kopie;
  }
  function fpHubZaehlerV260(){
    const erfasst=FP_ALLE_V260.filter(fpHubErfasstV260);
    return {
      alle:FP_ALLE_V260.length,
      erfasst:erfasst.length,
      offen:FP_ALLE_V260.length-erfasst.length,
      faellig:FP_ALLE_V260.map(fpHubDatensatzV260).filter(x=>fpHubFaellig(x.reviewDate)).length,
      bedarf:FP_ALLE_V260.filter(b=>fpHubBedarfeZahlV260(b)>0).length,
      bedarfe:FP_ALLE_V260.reduce((summe,b)=>summe+fpHubBedarfeZahlV260(b),0),
      aktuell:erfasst.filter(b=>b==='daily'||b==='wish'||fpHubDatensatzV260(b).active!==false).length,
      berichte:erfasst.filter(b=>fpHubDatensatzV260(b).includeInReports!==false).length
    };
  }
  let fpHubSwitcherAngemeldetV260=false;
  function fpHubRegisterSwitcherV260(){
    try{
      if(fpHubSwitcherAngemeldetV260||typeof window.__moduleCaseSwitchRegister!=='function')return;
      window.__moduleCaseSwitchRegister('ability',function(){try{const oeffnen=window.openFunctionalProfileHubV255;if(typeof oeffnen==='function')oeffnen()}catch(_e){}});
      fpHubSwitcherAngemeldetV260=true;
    }catch(_e){}
  }
  function fpHubCaseSwitcherHtmlV260(){
    try{
      fpHubRegisterSwitcherV260();
      if(!window.__wieOnline())return ''; /* Demo: Cache+open() aus der RAM-Registry (s. demoBoot) */
      const cache=window.__onlineCaseCache;if(!cache||cache.size<2)return '';
      const aktiv=t(window.__activeServerCaseId||'');
      const faelle=[...cache.entries()].map(([id,eintrag])=>({id,label:t(eintrag&&eintrag.label)||'(ohne Bezeichnung)'}))
        .sort((x,y)=>x.label.localeCompare(y.label,'de',{sensitivity:'base'}));
      return `<span class="fph-tool-label-v260">Fall</span><select class="fph-case-v260" aria-label="Fall wechseln" title="Fall wechseln – lädt das Fähigkeitsprofil dieses Falls zum Bearbeiten; beim Schließen wird zum Ursprungsfall zurückgeschaltet" onchange="window.__moduleCaseSwitchGo('ability',this.value)">${faelle.map(fall=>`<option value="${a(fall.id)}" ${fall.id===aktiv?'selected':''}>${e(fall.label)}</option>`).join('')}</select>`;
    }catch(_e){return ''}
  }
  function fpHubToolsHtmlV260(){
    const z=fpHubZaehlerV260();
    const sortierungen=[['bericht','Reihenfolge im Bericht'],['geaendert','zuletzt geändert'],['offen','offene Bereiche zuerst'],['pruefung','Prüfungen zuerst']];
    return `<div class="fph-tools-v260">${fpHubCaseSwitcherHtmlV260()}`
      +`<select aria-label="Sortierung" onchange="window.__fpHubSortV260(this.value)">${sortierungen.map(([wert,label])=>`<option value="${a(wert)}" ${fpHubSortV260===wert?'selected':''}>Sortierung: ${e(label)}</option>`).join('')}</select>`
      +`<input class="fph-search-v260" type="search" aria-label="Bereiche durchsuchen" placeholder="Ressource, Einschränkung, Quelle oder Bereich suchen …" value="${a(fpHubSucheV260)}" oninput="window.__fpHubSucheV260(this)">`
      +`<span class="fph-count-v260" id="fpHubCountV260">${z.alle} Bereiche</span></div>`;
  }
  function fpHubRingV260(anteil){
    const umfang=2*Math.PI*17,voll=Math.max(0,Math.min(1,anteil));
    return `<span class="fph-ring-v260"><svg viewBox="0 0 42 42" aria-hidden="true"><circle class="fph-ring-bahn-v260" cx="21" cy="21" r="17"/><circle class="fph-ring-wert-v260" cx="21" cy="21" r="17" stroke-dasharray="${(umfang*voll).toFixed(1)} ${umfang.toFixed(1)}"/></svg></span>`;
  }
  function fpHubTageV260(datum){
    try{
      const heute=new Date(today()+'T00:00:00Z').getTime(),ziel=new Date(t(datum)+'T00:00:00Z').getTime();
      if(!Number.isFinite(heute)||!Number.isFinite(ziel))return null;
      return Math.round((heute-ziel)/86400000);
    }catch(_e){return null}
  }
  /* ===== Liste + Lesebereich (Entwurf 2, Nutzerwunsch 22.08.2026 abends) ==========
     Links alle elf Bereiche als Zeilen (Status, Bedarfe und fällige Prüfung direkt an
     der Zeile), rechts der gewählte Bereich mit VOLLSTÄNDIGEM Text – Muster des
     E-Mail-Menüs. Die Liste ersetzt den früheren Kasten „Fortschritt je Bereich";
     die Prüfungen hängen als rote Markierung an der Zeile und als Prüfleiste im
     Lesebereich („Geprüft – Stand bestätigen" setzt die nächste Wiedervorlage in
     sechs Monaten und protokolliert die Prüfung im Profilverlauf). */
  const FP_WUNSCH_STATUS_V260={ja:'Ja',nein:'Nein',bedingt:'Bedingt'};
  const FP_WEGE_V260={spoken:'gesprochen',simple_language:'einfache Sprache',writing:'schriftlich',gesture:'Gestik / Zeichen',device:'Kommunikationsgerät',third_party:'mit Unterstützung einer Person'};
  const FP_ALLTAG_FELDER_V260=[['summary','Zusammenfassung des aktuellen Alltags'],['routine','Tagesablauf und Routinen'],['household','Haushaltsführung'],['selfCare','Selbstversorgung'],['occupation','Beschäftigung / Tagesstruktur'],['socialParticipation','Soziale Teilhabe und Interessen'],['assistance','Regelmäßige Unterstützung']];
  const FP_KNOPF_HELL_V260='font-size:12px;padding:5px 10px;background:var(--fph-btnl-bg) !important;color:var(--fph-btnl-ink) !important;border:1px solid var(--fph-btnl-rand) !important';
  const FP_KNOPF_V260='font-size:12.5px;padding:6px 12px;background:var(--fph-btn-bg) !important;color:#fff !important;border:0 !important';
  function fpHubZeileV260(bereich){
    const d=fpHubDatensatzV260(bereich),erfasst=fpHubErfasstV260(bereich),faellig=fpHubFaellig(d.reviewDate);
    const zustand=faellig?'due':erfasst?'done':'open';
    const zeichen=zustand==='done'?'<path d="m5 12 5 5L20 7"/>':zustand==='due'?'<path d="M12 7v6"/><path d="M12 16.6h.01"/>':'<circle cx="12" cy="12" r="7"/>';
    const marken=[];
    if(faellig)marken.push('<span class="fph-mini-v260 rot">fällig</span>');
    const nb=fpHubBedarfeZahlV260(bereich);
    if(nb)marken.push(`<span class="fph-mini-v260 lila">${nb} Bedarf${nb>1?'e':''}</span>`);
    if(erfasst&&d.includeInReports===false)marken.push('<span class="fph-mini-v260 grau">ohne Berichte</span>');
    return `<button type="button" class="fph-row-v260${bereich===fpHubSelV260?' aktiv':''}" onclick="window.__fpHubWaehleV260('${a(bereich)}')"><span class="fph-rowstate-v260 ${zustand}"><svg viewBox="0 0 24 24" aria-hidden="true">${zeichen}</svg></span><span class="fph-rowname-v260">${e(fpHubTitel(bereich))}</span><span class="fph-rowtags-v260">${marken.join('')}</span></button>`;
  }
  function fpHubListeHtmlV260(){
    const liste=fpHubSortiertV260(FP_ALLE_V260.filter(fpHubPasstV260));
    if(!liste.length)return '<div class="fph-listleer-v260">Kein Bereich passt zu Filter und Suche.</div>';
    if(fpHubSortV260!=='bericht')return liste.map(fpHubZeileV260).join('');
    const gruppe=n=>`<div class="fph-group-v260"><span>${n}</span><i></i></div>`;
    const leben=liste.filter(b=>b!=='daily'&&b!=='wish'),alltag=liste.filter(b=>b==='daily'||b==='wish');
    return (leben.length?gruppe('Lebensbereiche')+leben.map(fpHubZeileV260).join(''):'')
      +(alltag.length?gruppe('Alltag &amp; Wille')+alltag.map(fpHubZeileV260).join(''):'');
  }
  function fpHubBlockV260(label,wert,ton){
    if(!t(wert))return '';
    return `<article class="fph-blk-v260 ${a(ton||'neu')}"><h4>${e(label)}</h4><p>${e(wert)}</p></article>`;
  }
  function fpHubMetaBoxV260(label,wert){return `<div class="fph-metabox-v260"><b>${e(label)}</b><span>${e(wert||'—')}</span></div>`}
  function fpHubPruefleisteV260(bereich,reviewDate){
    if(!fpHubFaellig(reviewDate))return '';
    const tage=fpHubTageV260(reviewDate);
    const zusatz=tage&&tage>0?`überfällig seit ${tage} ${tage===1?'Tag':'Tagen'}`:'heute fällig';
    return `<div class="fph-alert-v260"><b>Prüfung fällig</b><span>Wiedervorlage ${e(fpHubDatum(reviewDate))} – ${e(zusatz)}. Einschätzung noch zutreffend?</span><span class="fph-alert-spacer-v260"></span><button class="btn light" type="button" style="${FP_KNOPF_HELL_V260}" title="Bestätigt den Stand ohne Änderung, setzt die nächste Wiedervorlage in sechs Monaten und protokolliert die Prüfung" onclick="window.__fpHubGeprueftV260('${a(bereich)}')">Geprüft – Stand bestätigen</button><button class="btn light" type="button" style="${FP_KNOPF_HELL_V260}" onclick="window.__fpHubEditV255('${a(bereich)}')">Einschätzung aktualisieren</button></div>`;
  }
  function fpHubBedarfBereichV260(bereich){
    const it=assessmentMap()[bereich]||{};
    const ids=Array.isArray(it.linkedNeedIds)?it.linkedNeedIds:[];
    const records=cd().goalDecisionPlanning.records||[];
    const chips=ids.map(id=>{const r=records.find(x=>x&&x.id===id);return r?`<button type="button" class="fph-need-v260" title="Im Planungsmodul öffnen" onclick="window.__fpHubZeigeBedarfeV255('${a(bereich)}')">${e(r.title)}${t(r.status)?` <small>(${e(r.status)})</small>`:''} ↗</button>`:''}).filter(Boolean).join('');
    return `<div class="fph-needs-v260"><h4>Verknüpfte Bedarfe aus „Bedarfe &amp; Wille“</h4>${chips||'<span class="fph-need-leer-v260">Noch keine –</span>'}<button class="btn light" type="button" style="${FP_KNOPF_HELL_V260};vertical-align:middle" title="Aus diesem Bereich einen Bedarf im Planungsmodul anlegen und verknüpfen" onclick="window.__fpHubBedarfAbleitenV255('${a(bereich)}')">+ Bedarf ableiten</button></div>`;
  }
  function fpHubLeseKopfV260(bereich){
    const i=FP_ALLE_V260.indexOf(bereich);
    return `<div class="fph-dhead-v260"><button type="button" class="fph-back-v262" title="Zurück zur Übersicht" aria-label="Zurück zur Übersicht" onclick="window.__fpHubZurueckV262()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><span class="fph-dicon-v260">${fpHubIconV260(bereich)}</span><div class="fph-dtitle-v260"><h3>${e(fpHubTitel(bereich))}</h3><div class="fph-dsub-v260">Bereich ${i+1} von ${FP_ALLE_V260.length}</div></div><div class="fph-dnav-v260"><button class="btn light" type="button" style="${FP_KNOPF_HELL_V260}" title="Vorheriger Bereich" onclick="window.__fpHubBlaetterV260(-1)">‹</button><button class="btn light" type="button" style="${FP_KNOPF_HELL_V260}" title="Nächster Bereich" onclick="window.__fpHubBlaetterV260(1)">›</button><button class="btn" type="button" style="${FP_KNOPF_V260}" onclick="window.__fpHubEditV255('${a(bereich)}')">Bearbeiten</button></div></div>`;
  }
  function fpHubLeseViewV260(bereich){
    const d=fpHubDatensatzV260(bereich),erfasst=fpHubErfasstV260(bereich);
    let bloecke='';
    if(!erfasst){
      bloecke=`<div class="fph-leer-v260">Noch nicht erfasst.<div style="margin-top:11px"><button class="btn light" type="button" style="${FP_KNOPF_HELL_V260}" onclick="window.__fpHubEditV255('${a(bereich)}')">Jetzt erfassen</button></div></div>`;
    }else if(bereich==='daily'){
      bloecke=`<div class="fph-blocks-v260">${FP_ALLTAG_FELDER_V260.map(([key,label])=>fpHubBlockV260(label,d[key],'neu')).join('')}</div>`;
    }else if(bereich==='wish'){
      const wege=(Array.isArray(d.communicationMethods)?d.communicationMethods:[]).map(w=>FP_WEGE_V260[w]||w).join(', ');
      bloecke=`<div class="fph-blocks-v260">${fpHubBlockV260(`Einschätzung: ${FP_WUNSCH_STATUS_V260[t(d.status)]||t(d.status)}`,t(d.reason)||'Ohne weitere Begründung erfasst.','neu')}${fpHubBlockV260('Erforderliche Unterstützung',d.support,'neu')}${fpHubBlockV260('Kommunikationswege',wege,'neu')}</div>`;
    }else{
      bloecke=`<div class="fph-blocks-v260">${fpHubBlockV260('Fähigkeiten und Ressourcen',d.resources,'res')}${fpHubBlockV260('Beeinträchtigungen und Schwierigkeiten',d.impairments,'imp')}</div>`;
    }
    const meta=`<div class="fph-meta-v260">${fpHubMetaBoxV260('Stand der Einschätzung',d.assessedAt?fpHubDatum(d.assessedAt):'')}${fpHubMetaBoxV260('Quelle / Grundlage',t(d.source))}${fpHubMetaBoxV260('Wiedervorlage',d.reviewDate?fpHubDatum(d.reviewDate):'keine hinterlegt')}</div>`;
    const bedarfe=(bereich==='daily'||bereich==='wish')?'':fpHubBedarfBereichV260(bereich);
    const abzeichen=[];
    if(erfasst&&bereich!=='daily'&&bereich!=='wish')abzeichen.push(d.active!==false?fpHubBadge('Einschätzung aktuell','var(--fph-ok-bg)','var(--fph-ok)'):fpHubBadge('zu prüfen','var(--fph-warn-bg)','var(--fph-warn-ink)'));
    if(erfasst)abzeichen.push(d.includeInReports!==false?fpHubBadge('wird in Berichte übernommen','var(--fph-blau-bg)','var(--fph-titel)'):fpHubBadge('nicht für Berichte','var(--fph-neutral-bg)','var(--fph-neutral-ink)'));
    return `<section data-fp-hub-card="${a(bereich)}" class="fph-lese-v260">${fpHubLeseKopfV260(bereich)}${fpHubPruefleisteV260(bereich,d.reviewDate)}${bloecke}${meta}${bedarfe}${abzeichen.length?`<div class="fph-tags-v260">${abzeichen.join('')}</div>`:''}<div class="fph-dfoot-v260">„Bearbeiten“ klappt diese Ansicht in den Editor um – gleiche Felder, eine Ebene; Speichern und Abbrechen kehren hierher zurück.</div></section>`;
  }
  function fpHubSubbarHtmlV260(){
    const z=fpHubZaehlerV260();
    const chip=(wert,label,zahl)=>`<button type="button" class="fph-chip-v260" aria-pressed="${fpHubFilterV260===wert?'true':'false'}" onclick="window.__fpHubFilterV260('${a(wert)}')">${e(label)}<span class="fph-chip-n-v260">${zahl}</span></button>`;
    return `<div class="fph-subbar-v260" id="fpHubSubbarV260">`
      +chip('alle','Alle',z.alle)+chip('erfasst','Erfasst',z.erfasst)+chip('offen','Noch offen',z.offen)
      +chip('faellig','Prüfung fällig',z.faellig)+chip('bedarf','Mit Bedarf',z.bedarf)
      +`<span class="fph-spacer-v260"></span><span class="fph-taste-v260">Blättern: ‹ › oder ↑ ↓</span></div>`;
  }
  function fpHubNeuzeichnenV260(){if(fpMobile&&window.__mobileCompletion?.active()){fpMobile.render();return}
    const liste=document.getElementById('fpHubListeV260'),lesen=document.getElementById('fpHubScrollV255');
    if(!liste||!lesen){window.openFunctionalProfileHubV255();return}
    liste.innerHTML=fpHubListeHtmlV260();
    lesen.innerHTML=fpHubLesenHtml();
    lesen.scrollTop=0;
    fpHubKachelnNeuzeichnen();
    const leiste=document.getElementById('fpHubSubbarV260');
    if(leiste)leiste.outerHTML=fpHubSubbarHtmlV260();
    const zaehler=document.getElementById('fpHubCountV260');
    const sichtbar=FP_ALLE_V260.filter(fpHubPasstV260).length;
    if(zaehler)zaehler.textContent=sichtbar===FP_ALLE_V260.length?`${FP_ALLE_V260.length} Bereiche`:`${sichtbar} von ${FP_ALLE_V260.length}`;
  }
  window.__fpHubFilterV260=function(wert){fpHubFilterV260=t(wert)||'alle';fpHubNeuzeichnenV260()};
  window.__fpHubSortV260=function(wert){fpHubSortV260=t(wert)||'bericht';fpHubNeuzeichnenV260()};
  window.__fpHubSucheV260=function(feld){fpHubSucheV260=t(feld&&feld.value);fpHubNeuzeichnenV260()};
  /* Telefon (Nutzerwunsch 30.08.2026): Auf dem kleinen Schirm zeigt das Modul genau EINE
     Ebene - entweder die Übersicht (Werkzeuge, Kacheln, Filter, Liste; alles rollt gemeinsam)
     oder den gewählten Bereich als ganzseitige Lese-/Bearbeitungsansicht. Am Schreibtisch
     ändert die Klasse nichts, dort stehen Liste und Lesebereich weiter nebeneinander. */
  function fpHubEbeneV262(lesen){
    const ov=document.getElementById('functionalProfileHubOverlayV255');
    if(ov)ov.classList.toggle('fph-lesen-v262',!!lesen);
  }
  window.__fpHubZurueckV262=function(){fpHubEbeneV262(false)};
  window.__fpHubWaehleV260=function(bereich){
    bereich=t(bereich);
    if(!FP_ALLE_V260.includes(bereich))return;
    if(fpHubEditSet.size){H.notify('Bitte zuerst die offene Bearbeitung speichern oder abbrechen.');return}
    /* Auch der bereits gewählte Bereich muss sich öffnen lassen - sonst wäre er auf dem
       Telefon der einzige, den man nicht aufrufen kann. */
    fpHubEbeneV262(true);
    if(bereich===fpHubSelV260)return;
    fpHubSelV260=bereich;fpHubNeuzeichnenV260();
  };
  window.__fpHubBlaetterV260=function(schritt){
    if(fpHubEditSet.size){H.notify('Bitte zuerst die offene Bearbeitung speichern oder abbrechen.');return}
    const liste=fpHubSortiertV260(FP_ALLE_V260.filter(fpHubPasstV260));
    if(!liste.length)return;
    const pos=Math.max(0,liste.indexOf(fpHubSelV260));
    fpHubSelV260=liste[(pos+(schritt<0?-1:1)+liste.length)%liste.length];
    fpHubNeuzeichnenV260();
  };
  /* „Geprüft – Stand bestätigen": Einschätzung bleibt unverändert, die Wiedervorlage
     wandert sechs Monate nach vorn, die Prüfung wird im Profilverlauf festgehalten. */
  window.__fpHubGeprueftV260=function(bereich){
    bereich=t(bereich)||fpHubSelV260;
    const fp=profile(),jetzt=new Date();
    const ziel=new Date(jetzt.getFullYear(),jetzt.getMonth()+6,jetzt.getDate());
    const pad=n=>String(n).padStart(2,'0');
    const datum=`${ziel.getFullYear()}-${pad(ziel.getMonth()+1)}-${pad(ziel.getDate())}`;
    if(bereich==='daily'){fp.dailyLife=fp.dailyLife&&typeof fp.dailyLife==='object'?fp.dailyLife:{};fp.dailyLife.reviewDate=datum}
    else if(bereich==='wish'){fp.wishExpression=fp.wishExpression&&typeof fp.wishExpression==='object'?fp.wishExpression:{};fp.wishExpression.reviewDate=datum}
    else{const satz=assessmentMap()[bereich];if(!satz)return;satz.reviewDate=datum}
    fp.updatedAt=new Date().toISOString();
    fp.history=Array.isArray(fp.history)?fp.history:[];
    fp.history.push({at:fp.updatedAt,action:`Bereich „${fpHubTitel(bereich)}“ geprüft – Stand bestätigt, nächste Wiedervorlage ${fpHubDatum(datum)}`,previousUpdatedAt:''});
    if(fp.history.length>50)fp.history=fp.history.slice(-50);
    syncPlanningProfileV255({save:false});try{saveState()}catch(_e){}
    fpHubKarteNeuzeichnen(bereich);
    H.notify(`„${fpHubTitel(bereich)}“ geprüft – nächste Wiedervorlage am ${fpHubDatum(datum)}.`);
  };
  function fpHubEditRahmen(bereich,titel,innen){
    return `<section data-fp-hub-card="${a(bereich)}" style="grid-column:1/-1;background:var(--fph-edit-bg);border:1px solid var(--fph-edit-rand);border-radius:12px;padding:12px 16px 13px;display:flex;flex-direction:column;gap:10px;min-width:0;box-shadow:inset 3px 0 0 var(--fph-akzent)">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h3 style="margin:0;font-size:14px;color:var(--fph-titel)">${e(titel)}</h3><span style="font-size:11px;color:var(--fph-muted)">Direktbearbeitung</span></div>
      <div class="fp-hub-editor-grid-v255" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px">${innen}</div>
    </section>`;
  }
  function fpHubBedarfsListe(key){
    const it=assessmentMap()[key]||{};
    const linked=new Set(Array.isArray(it.linkedNeedIds)?it.linkedNeedIds:[]);
    const offen=needRecords(),offenIds=new Set(offen.map(r=>r.id));
    const zu=(cd().goalDecisionPlanning.records||[]).filter(r=>r&&r.type==='need'&&linked.has(r.id)&&!offenIds.has(r.id));
    const alle=[...offen,...zu];
    if(!alle.length)return '<div style="font-size:12px;color:var(--fph-leer)">Noch keine Bedarfe im Planungsmodul vorhanden – über „+ Bedarf“ in der Kartenansicht lässt sich direkt einer ableiten.</div>';
    return `<div class="fp-hub-needs-list-v255" style="max-height:112px;overflow:auto;border:1px solid var(--fph-feld-rand);border-radius:8px;padding:6px 9px;display:flex;flex-direction:column;gap:4px;background:var(--fph-feld-bg)">${alle.map(r=>{
      const zuText=offenIds.has(r.id)?'':' <span style="color:var(--fph-leer)">(abgeschlossen)</span>';
      return `<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--fph-ink)"><input type="checkbox" class="fpHubNeed_${a(key)}" value="${a(r.id)}" style="width:14px;height:14px;min-width:0;padding:0;margin:0;border:none;border-radius:3px;accent-color:var(--fph-akzent) !important;flex:none;color-scheme:var(--fph-schema)" ${linked.has(r.id)?'checked':''}> <span>${e([r.area&&r.area!=='Nicht zugeordnet'?r.area:'',r.title].filter(Boolean).join(' · '))}${zuText}</span></label>`;
    }).join('')}</div>`;
  }
  function fpHubDomainEdit(key){
    const it=assessmentMap()[key]||{};
    return fpHubEditRahmen(key,LABELS[key],`
      ${fpHubText(`fpHubRes_${key}`,'Fähigkeiten und Ressourcen',it.resources,'Konkrete Fähigkeiten, Stärken und selbständig mögliche Handlungen')}
      ${fpHubText(`fpHubImp_${key}`,'Beeinträchtigungen und Schwierigkeiten',it.impairments,'Konkrete funktionale Einschränkungen oder Schwierigkeiten')}
      ${fpHubEingabe(`fpHubSource_${key}`,'Quelle / Grundlage',it.source)}
      ${fpHubEingabe(`fpHubDate_${key}`,'Stand der Einschätzung',it.assessedAt,'date')}
      ${fpHubEingabe(`fpHubReview_${key}`,'Wiedervorlage am',it.reviewDate,'date')}
      <div style="display:flex;align-items:flex-end;padding-bottom:9px;font-size:11.5px;color:var(--fph-hinweis)">Mit Datum erscheint der Bereich unter „Prüfungen &amp; Wiedervorlagen“ im Planungsmodul.</div>
      <div style="grid-column:1/-1">${fpHubL('Verknüpfte Bedarfe')}${fpHubBedarfsListe(key)}</div>
      <div style="grid-column:1/-1;display:flex;gap:16px;flex-wrap:wrap">${fpHubCheck(`fpHubUse_${key}`,'Für Berichte verwenden',it.includeInReports!==false)}${fpHubCheck(`fpHubActive_${key}`,'Einschätzung ist aktuell',it.active!==false)}</div>
      ${fpHubFuss(key)}`);
  }
  function fpHubDailyEdit(){
    const d=profile().dailyLife||{};
    return fpHubEditRahmen('daily','Gestaltung der Alltagssituation',`
      ${fpHubText('fpHubDailySummary','Zusammenfassung des aktuellen Alltags',d.summary,'Wie gestaltet sich der gegenwärtige Alltag tatsächlich?',true)}
      ${fpHubText('fpHubDailyRoutine','Tagesablauf und Routinen',d.routine)}
      ${fpHubText('fpHubDailyHousehold','Haushaltsführung',d.household)}
      ${fpHubText('fpHubDailySelfCare','Selbstversorgung',d.selfCare)}
      ${fpHubText('fpHubDailyOccupation','Beschäftigung / Tagesstruktur',d.occupation)}
      ${fpHubText('fpHubDailySocial','Soziale Teilhabe und Interessen',d.socialParticipation)}
      ${fpHubText('fpHubDailyAssistance','Regelmäßige Unterstützung',d.assistance)}
      ${fpHubEingabe('fpHubDailySource','Quelle / Grundlage',d.source)}
      ${fpHubEingabe('fpHubDailyDate','Stand der Einschätzung',d.assessedAt,'date')}
      ${fpHubEingabe('fpHubDailyReview','Wiedervorlage am',d.reviewDate,'date')}
      <div style="display:flex;align-items:flex-end;padding-bottom:9px;font-size:11.5px;color:var(--fph-hinweis)">Mit Datum erscheint der Bereich unter „Prüfungen &amp; Wiedervorlagen“ im Planungsmodul.</div>
      <div style="grid-column:1/-1">${fpHubCheck('fpHubDailyUse','Für Berichte verwenden',d.includeInReports!==false)}</div>
      ${fpHubFuss('daily')}`);
  }
  function fpHubWishEdit(){
    const w=profile().wishExpression||{};
    const wege=Array.isArray(w.communicationMethods)?w.communicationMethods:[];
    const optionen=[['spoken','gesprochen'],['simple_language','einfache Sprache'],['writing','schriftlich'],['gesture','Gestik / Zeichen'],['device','Kommunikationsgerät'],['third_party','mit Unterstützung einer Person']];
    return fpHubEditRahmen('wish','Wunschäußerung',`
      ${fpHubSelect('fpHubWishStatus','Kann die betreute Person persönliche Wünsche äußern?',w.status,[['ja','Ja'],['nein','Nein'],['bedingt','Bedingt']])}
      ${fpHubEingabe('fpHubWishDate','Stand der Einschätzung',w.assessedAt,'date')}
      ${fpHubText('fpHubWishReason','Begründung bei nein / bedingt',w.reason,'Nur konkret belegte Einschränkungen angeben')}
      ${fpHubText('fpHubWishSupport','Erforderliche Unterstützung',w.support,'z. B. einfache Sprache, Kommunikationshilfe, vertraute Person')}
      <div style="grid-column:1/-1">${fpHubL('Kommunikationswege')}<div style="display:flex;gap:12px;flex-wrap:wrap">${optionen.map(([v,l])=>`<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--fph-ink)"><input type="checkbox" class="fpHubWishMethod" value="${a(v)}" style="width:14px;height:14px;min-width:0;padding:0;margin:0;border:none;border-radius:3px;accent-color:var(--fph-akzent) !important;flex:none;color-scheme:var(--fph-schema)" ${wege.includes(v)?'checked':''}> ${e(l)}</label>`).join('')}</div></div>
      ${fpHubEingabe('fpHubWishSource','Quelle / Grundlage',w.source)}
      ${fpHubEingabe('fpHubWishReview','Wiedervorlage am',w.reviewDate,'date')}
      <div style="grid-column:1/-1">${fpHubCheck('fpHubWishUse','Für Berichte verwenden',w.includeInReports!==false)}</div>
      ${fpHubFuss('wish')}`);
  }
  function fpHubKachelnHtml(){
    const z=fpHubZaehlerV260();
    const kachel=(inhalt,filterWert)=>filterWert?`<button type="button" class="fph-kpi-v260" title="Klick filtert die Liste" onclick="window.__fpHubFilterV260('${filterWert}')">${inhalt}</button>`:`<div class="fph-kpi-v260">${inhalt}</div>`;
    const wert=(zahl,label,klasse)=>`<div style="min-width:0"><div class="fph-kpi-value-v260${klasse?' '+klasse:''}">${e(String(zahl))}</div><div class="fph-kpi-label-v260">${e(label)}</div></div>`;
    return `<div id="fpHubKachelnV255" class="fph-kpis-v260">`
      +kachel(fpHubRingV260(z.alle?z.erfasst/z.alle:0)+wert(z.erfasst+' / '+z.alle,'Bereiche erfasst'),'erfasst')
      +kachel(wert(z.aktuell,'Einschätzung aktuell','ok'))
      +kachel(wert(z.berichte,'für Berichte freigegeben'))
      +kachel(wert(z.bedarfe,'verknüpfte Bedarfe','lila'),'bedarf')
      +kachel(wert(z.faellig,'Prüfungen fällig',z.faellig?'rot':''),'faellig')
      +`</div>`;
  }
  function fpHubLesenHtml(){
    const bereich=fpHubSelV260;
    if(fpHubEditSet.has(bereich))return bereich==='daily'?fpHubDailyEdit():bereich==='wish'?fpHubWishEdit():fpHubDomainEdit(bereich);
    return fpHubLeseViewV260(bereich);
  }
  function fpHubHtml(){
    return `<div class="v255-overlay" id="functionalProfileHubOverlayV255"><div class="v255-dialog">
      <div class="v255-dialog-head" style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
        <div><h2 style="margin:0;display:flex;align-items:center;gap:10px"><span class="fph-head-icon-v260"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a4 4 0 0 0-4 4v1a4 4 0 0 0 0 8v1a4 4 0 0 0 8 0v-1a4 4 0 0 0 0-8V7a4 4 0 0 0-4-4Z"/><path d="M12 8v8"/></svg></span>Fähigkeiten &amp; Alltag</h2>
        <div style="font-size:12.5px;color:var(--fph-muted);margin-top:4px;max-width:680px">Der aktuelle Istzustand in neun Lebensbereichen, dazu Alltagsgestaltung und Wunschäußerung. Links wählen, rechts vollständig lesen und direkt bearbeiten.</div></div>
        <div style="display:flex;gap:8px;flex:none"><button class="btn secondary" type="button" style="background:var(--fph-btn2-bg) !important;color:#fff !important;border:0 !important" onclick="window.closeFunctionalProfileHubV255()">Schließen</button></div>
      </div>
      ${fpHubToolsHtmlV260()}
      ${fpHubKachelnHtml()}
      ${fpHubSubbarHtmlV260()}
      <div class="fph-main-v260">
        <nav class="fph-list-v260" id="fpHubListeV260" aria-label="Bereiche">${fpHubListeHtmlV260()}</nav>
        <section id="fpHubScrollV255" style="flex:1 1 auto;min-height:0;overflow:auto;padding:14px 18px 18px">${fpHubLesenHtml()}</section>
      </div>
    </div></div>`;
  }
  function fpHubKarteNeuzeichnen(bereich){
    if(t(bereich)&&FP_ALLE_V260.includes(t(bereich)))fpHubSelV260=t(bereich);
    fpHubNeuzeichnenV260();
  }
  function fpHubKachelnNeuzeichnen(){
    const knoten=document.getElementById('fpHubKachelnV255');
    if(knoten)knoten.outerHTML=fpHubKachelnHtml();
  }
  /* Telefon-Vollbild: Fußnavigation weg, Seite dahinter feststellen. `overflow:hidden` auf der
     Wurzel NULLT die Rollposition - deshalb vorher merken und beim Schließen zurückgeben. */
  let fpHubVollScrollY=0;
  /* Wurzelknoten defensiv holen: Der Prüfstand fährt dieses Modul in einer schlanken
     DOM-Attrappe ohne documentElement - ein harter Zugriff riss dort das ganze Modul ab. */
  function fpHubWurzel(){try{const w=document.documentElement;return (w&&w.classList)?w:null}catch(_e){return null}}
  function fpHubVollbildAn(){
    const w=fpHubWurzel();
    if(!w||!w.classList.contains('mobile-online-active'))return;
    fpHubVollScrollY=(typeof window!=='undefined'&&window.scrollY)||w.scrollTop||0;
    w.classList.add('fph-voll-v262');
  }
  function fpHubVollbildAus(){
    const w=fpHubWurzel();
    if(!w||!w.classList.contains('fph-voll-v262'))return;
    w.classList.remove('fph-voll-v262');
    const y=fpHubVollScrollY;fpHubVollScrollY=0;
    if(y)try{window.scrollTo(0,y)}catch(_e){}
  }
  window.openFunctionalProfileHubV255=function(){if(fpMobileRender())return;
    document.getElementById('functionalProfileHubOverlayV255')?.remove();
    document.body.insertAdjacentHTML('beforeend',fpHubHtml());
    fpHubVollbildAn();
  };
  window.closeFunctionalProfileHubV255=function(){if(window.__mobileCompletion?.active()&&document.querySelector('.fp-mobile')){fpHubEditSet=new Set();window.closeModal();return}
    fpHubEditSet=new Set();fpHubFilterV260='alle';fpHubSucheV260='';fpHubSortV260='bericht';
    document.getElementById('functionalProfileHubOverlayV255')?.remove();
    fpHubVollbildAus();
    try{if(typeof window.__moduleCaseSwitchRestore==='function')window.__moduleCaseSwitchRestore()}catch(_e){}
  };
  window.__fpHubEditV255=function(bereich){if(window.__mobileCompletion?.active()){fpMobileRender();fpMobile.edit(bereich||keys[0]);return}
    bereich=bereich||keys[0];
    fpHubEbeneV262(true);
    fpHubSelV260=FP_ALLE_V260.includes(bereich)?bereich:fpHubSelV260;
    fpHubEditSet.add(bereich);
    fpHubKarteNeuzeichnen(bereich);
    setTimeout(()=>{try{document.querySelector(`[data-fp-hub-card="${bereich}"]`)?.scrollIntoView({block:'nearest',behavior:'smooth'})}catch(_e){}},30);
  };
  window.__fpHubAbbruchV255=function(bereich){fpHubEditSet.delete(bereich);fpHubKarteNeuzeichnen(bereich)};
  function fpHubWert(id){return t(document.getElementById(id)?.value)}
  function fpHubHaken(id){return Boolean(document.getElementById(id)?.checked)}
  window.__fpHubSaveV255=function(bereich){
    const fp=profile(),now=new Date().toISOString(),vorher=fp.updatedAt||'';
    if(bereich==='daily'){
      fp.dailyLife={summary:fpHubWert('fpHubDailySummary'),routine:fpHubWert('fpHubDailyRoutine'),household:fpHubWert('fpHubDailyHousehold'),selfCare:fpHubWert('fpHubDailySelfCare'),occupation:fpHubWert('fpHubDailyOccupation'),socialParticipation:fpHubWert('fpHubDailySocial'),assistance:fpHubWert('fpHubDailyAssistance'),source:fpHubWert('fpHubDailySource'),assessedAt:fpHubWert('fpHubDailyDate'),reviewDate:fpHubWert('fpHubDailyReview'),includeInReports:fpHubHaken('fpHubDailyUse')};
    }else if(bereich==='wish'){
      fp.wishExpression={status:fpHubWert('fpHubWishStatus'),reason:fpHubWert('fpHubWishReason'),support:fpHubWert('fpHubWishSupport'),communicationMethods:[...document.querySelectorAll('.fpHubWishMethod:checked')].map(el=>el.value),source:fpHubWert('fpHubWishSource'),assessedAt:fpHubWert('fpHubWishDate'),reviewDate:fpHubWert('fpHubWishReview'),includeInReports:fpHubHaken('fpHubWishUse')};
    }else{
      const alt=assessmentMap()[bereich]||{};
      const sichtbar=[...document.querySelectorAll(`.fpHubNeed_${bereich}`)].map(el=>el.value);
      const gewaehlt=[...document.querySelectorAll(`.fpHubNeed_${bereich}:checked`)].map(el=>el.value);
      const unsichtbar=(alt.linkedNeedIds||[]).filter(id=>!sichtbar.includes(id));
      const satz={id:alt.id||H.uid('assessment'),domain:bereich,resources:fpHubWert(`fpHubRes_${bereich}`),impairments:fpHubWert(`fpHubImp_${bereich}`),linkedNeedIds:[...new Set([...gewaehlt,...unsichtbar])],source:fpHubWert(`fpHubSource_${bereich}`),assessedAt:fpHubWert(`fpHubDate_${bereich}`),reviewDate:fpHubWert(`fpHubReview_${bereich}`),active:fpHubHaken(`fpHubActive_${bereich}`),includeInReports:fpHubHaken(`fpHubUse_${bereich}`)};
      fp.assessments=Array.isArray(fp.assessments)?fp.assessments:[];
      const pos=fp.assessments.findIndex(x=>x&&x.domain===bereich);
      if(pos>=0)fp.assessments[pos]=satz;else fp.assessments.push(satz);
    }
    fp.updatedAt=now;fp.history=Array.isArray(fp.history)?fp.history:[];
    fp.history.push({at:now,action:`Bereich „${fpHubTitel(bereich)}“ aktualisiert`,previousUpdatedAt:vorher});
    if(fp.history.length>50)fp.history=fp.history.slice(-50);
    syncPlanningProfileV255({save:false});try{saveState()}catch(_e){}
    fpHubEditSet.delete(bereich);
    fpHubKarteNeuzeichnen(bereich);fpHubKachelnNeuzeichnen();
    H.notify(`„${fpHubTitel(bereich)}“ gespeichert und für die Berichte übernommen.`);
  };
  /* Brücke 1: Bedarfs-Badge → Planungsmodul mit vorgewähltem Eintrag. */
  window.__fpHubZeigeBedarfeV255=function(key){
    const ids=((assessmentMap()[key]||{}).linkedNeedIds)||[];
    if(!ids.length)return;
    window.closeFunctionalProfileHubV255();
    if(typeof window.openGoalDecisionPlanning==='function'){
      window.openGoalDecisionPlanning(ids[0]);
      setTimeout(()=>{try{document.querySelector('.gdp-record-block.expanded')?.scrollIntoView({block:'center'})}catch(_e){}},140);
    }
  };
  /* Brücke 2: „+ Bedarf“ — legt über die offizielle Planungs-Schnittstelle einen
     Bedarf an und verknüpft ihn mit dem Bereich. */
  window.__fpHubBedarfAbleitenV255=function(key){
    const it=assessmentMap()[key]||{},label=LABELS[key]||key;
    const basis=t(it.impairments)||t(it.resources);
    let areas=[];try{areas=window.__goalDecisionPlanningBridge?.options?.().areas||[]}catch(_e){}
    const area=areas.find(x=>H.norm(x)===H.norm(label))||areas.find(x=>H.norm(label).includes(H.norm(x))||H.norm(x).includes(H.norm(label)))||'';
    const beschreibung=[basis?`Ausgangslage: ${basis}`:'',`Abgeleitet aus „Fähigkeiten und Alltag“ – Bereich ${label}${it.assessedAt?`, Stand ${fpHubDatum(it.assessedAt)}`:''}.`].filter(Boolean).join('\n');
    const antwort=window.__goalDecisionPlanningBridge?.applyChange?.(cd(),{mode:'neu',entryType:'need',title:`Unterstützungsbedarf – ${label}`,description:beschreibung,area,source:t(it.source)||'Fähigkeiten & Alltag',status:'Offen'});
    if(!antwort||!antwort.ok||!antwort.record){H.notify((antwort&&antwort.error)||'Der Bedarf konnte nicht angelegt werden.');return}
    const fp=profile();fp.assessments=Array.isArray(fp.assessments)?fp.assessments:[];
    let satz=fp.assessments.find(x=>x&&x.domain===key);
    if(!satz){satz={id:H.uid('assessment'),domain:key,resources:t(it.resources),impairments:t(it.impairments),linkedNeedIds:[],source:t(it.source),assessedAt:t(it.assessedAt),active:it.active!==false,includeInReports:it.includeInReports!==false};fp.assessments.push(satz)}
    satz.linkedNeedIds=[...new Set([...(satz.linkedNeedIds||[]),antwort.record.id])];
    fp.updatedAt=new Date().toISOString();
    try{saveState()}catch(_e){}
    fpHubKarteNeuzeichnen(key);fpHubKachelnNeuzeichnen();
    H.notify(`Bedarf „${antwort.record.title}“ angelegt und mit „${label}“ verknüpft.`);
  };
  /* Brücke 3 (Gegenrichtung): Herkunfts-Auskunft + Rücksprung für den Chip in der
     Planungsliste. */
  window.__fpHerkunftV255=function(recordId){
    try{
      const map=assessmentMap();
      for(const key of keys){if((((map[key]||{}).linkedNeedIds)||[]).includes(recordId))return {domain:key,label:LABELS[key]||key}}
    }catch(_e){}
    return null;
  };
  window.__fpPrueftermineV255=function(){
    try{
      const map=assessmentMap(),fp=profile(),liste=[];
      for(const key of keys){const it=map[key]||{};if(t(it.reviewDate))liste.push({bereich:key,label:LABELS[key]||key,date:it.reviewDate})}
      if(t((fp.dailyLife||{}).reviewDate))liste.push({bereich:'daily',label:'Gestaltung der Alltagssituation',date:fp.dailyLife.reviewDate});
      if(t((fp.wishExpression||{}).reviewDate))liste.push({bereich:'wish',label:'Wunschäußerung',date:fp.wishExpression.reviewDate});
      return liste.sort((x,y)=>String(x.date).localeCompare(String(y.date))).slice(0,8);
    }catch(_e){return []}
  };
  window.__fpHubSprungV255=function(key){
    try{if(typeof window.closeModal==='function')window.closeModal()}catch(_e){}
    if(t(key)&&FP_ALLE_V260.includes(t(key)))fpHubSelV260=t(key);
    window.openFunctionalProfileHubV255();if(fpMobile&&window.__mobileCompletion?.active())fpMobile.detail(key);
    setTimeout(()=>{try{document.querySelector(`[data-fp-hub-card="${key}"]`)?.scrollIntoView({block:'center',behavior:'smooth'})}catch(_e){}},60);
  };
  /* Seitenleisten-Indikatoren (Nutzerwunsch 15.08.2026): Anzahl erfasster
     Fähigkeiten-Bereiche und Summe der vier Wohn-Eintragslisten, jeweils mit
     sprechendem Tooltip; 0 = neutraler Punkt (Muster: Gesundheits-Indikator). */
  function fpNavIndikatorenV255(){
    try{
      const map=assessmentMap();
      const erfasst=keys.filter(key=>{const it=map[key]||{};return t(it.resources)||t(it.impairments)}).length;
      document.querySelectorAll('[data-ability-count]').forEach(el=>{
        el.className='ai-status-indicator';
        el.textContent=erfasst?String(erfasst):'•';
        el.title=erfasst?(erfasst+' von '+keys.length+' Bereichen erfasst'):'Noch kein Fähigkeiten-Bereich erfasst';
      });
      const ac=cd().accommodation||{};
      const teile=[['housingSecurityEntries','Wohnsicherheit'],['accessibilityEntries','Barrierefreiheit'],['currentProblemEntries','Aktuelle Probleme'],['supportEntries','Unterstützungsformen']].map(([k,l])=>[l,(Array.isArray(ac[k])?ac[k]:[]).length]);
      const summe=teile.reduce((n,paar)=>n+paar[1],0);
      document.querySelectorAll('[data-housing-count]').forEach(el=>{
        el.className='ai-status-indicator';
        el.textContent=summe?String(summe):'•';
        el.title=summe?(summe+(summe===1?' Wohn-Eintrag':' Wohn-Einträge')+': '+teile.map(paar=>paar[0]+' '+paar[1]).join(', ')):'Noch keine Wohn-Einträge erfasst';
      });
    }catch(_e){}
  }
  window.__fpNavIndikatorenV255=fpNavIndikatorenV255;
  try{
    setTimeout(fpNavIndikatorenV255,1200);
    if(typeof setInterval==='function')setInterval(fpNavIndikatorenV255,1500);
    window.addEventListener('appLoginReady',()=>setTimeout(fpNavIndikatorenV255,900));
  }catch(_e){}
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.getElementById('functionalProfileHubOverlayV255')&&!document.getElementById('functionalProfileOverlayV255')){event.preventDefault();event.stopPropagation();window.closeFunctionalProfileHubV255()}},true);
  document.addEventListener('keydown',event=>{
    if(!document.getElementById('functionalProfileHubOverlayV255')||document.getElementById('functionalProfileOverlayV255'))return;
    if(/INPUT|SELECT|TEXTAREA/.test((document.activeElement&&document.activeElement.tagName)||''))return;
    if(fpHubEditSet.size)return;
    if(event.key==='ArrowDown'||event.key==='ArrowRight'){event.preventDefault();window.__fpHubBlaetterV260(1)}
    else if(event.key==='ArrowUp'||event.key==='ArrowLeft'){event.preventDefault();window.__fpHubBlaetterV260(-1)}
  },true);
  /* Alt-Formular bleibt als Fallback des Sidebar-Eintrags definiert (wird vom Hub
     nicht mehr aufgerufen). */
  window.openFunctionalProfileV255=function(){
    H.ensureModels(H.data());document.getElementById('functionalProfileOverlayV255')?.remove();const shell=document.querySelector('.gdp-shell');
    if(!shell){if(typeof window.openGoalDecisionPlanning==='function'){window.openGoalDecisionPlanning();setTimeout(window.openFunctionalProfileV255,80)}return}
    shell.insertAdjacentHTML('beforeend',profileHtml());
  };
  window.closeFunctionalProfileV255=function(){document.getElementById('functionalProfileOverlayV255')?.remove()};
  function get(id){return t(document.getElementById(id)?.value)}
  window.saveFunctionalProfileV255=function(){
    const fp=profile(),prior=JSON.parse(JSON.stringify(fp)),now=new Date().toISOString();
    fp.assessments=keys.map(key=>({id:(assessmentMap()[key]||{}).id||H.uid('assessment'),domain:key,resources:get(`fpRes_${key}`),impairments:get(`fpImp_${key}`),linkedNeedIds:[...(document.getElementById(`fpNeeds_${key}`)?.selectedOptions||[])].map(option=>option.value),source:get(`fpSource_${key}`),assessedAt:get(`fpDate_${key}`),active:Boolean(document.getElementById(`fpActive_${key}`)?.checked),includeInReports:Boolean(document.getElementById(`fpUse_${key}`)?.checked)}));
    fp.dailyLife={summary:get('fpDailySummary'),routine:get('fpDailyRoutine'),household:get('fpDailyHousehold'),selfCare:get('fpDailySelfCare'),occupation:get('fpDailyOccupation'),socialParticipation:get('fpDailySocial'),assistance:get('fpDailyAssistance'),source:get('fpDailySource'),assessedAt:get('fpDailyDate'),includeInReports:Boolean(document.getElementById('fpDailyUse')?.checked)};
    fp.wishExpression={status:get('fpWishStatus'),reason:get('fpWishReason'),support:get('fpWishSupport'),communicationMethods:[...document.querySelectorAll('.fpWishMethod:checked')].map(el=>el.value),source:get('fpWishSource'),assessedAt:get('fpWishDate'),includeInReports:Boolean(document.getElementById('fpWishUse')?.checked)};
    fp.updatedAt=now;fp.history=Array.isArray(fp.history)?fp.history:[];fp.history.push({at:now,action:'Fähigkeiten- und Alltagsprofil aktualisiert',previousUpdatedAt:prior.updatedAt||''});if(fp.history.length>50)fp.history=fp.history.slice(-50);
    syncPlanningProfileV255({save:false});try{saveState()}catch(_e){}window.closeFunctionalProfileV255();H.notify('Fähigkeiten- und Alltagsprofil gespeichert und für die Berichte übernommen.');
  };
  function unique(values){return [...new Map(values.map(t).filter(Boolean).map(value=>[H.norm(value),value])).values()]}
  function composeAssessment(kind){return unique((profile().assessments||[]).filter(item=>item&&item.active!==false&&item.includeInReports!==false&&t(item[kind])).map(item=>`${LABELS[item.domain]||item.domain}: ${t(item[kind])}`)).join('\n')}
  function composeDaily(){const d=profile().dailyLife||{};if(d.includeInReports===false)return '';return unique([d.summary,d.routine&&`Tagesablauf/Routinen: ${d.routine}`,d.household&&`Haushaltsführung: ${d.household}`,d.selfCare&&`Selbstversorgung: ${d.selfCare}`,d.occupation&&`Beschäftigung/Tagesstruktur: ${d.occupation}`,d.socialParticipation&&`Soziale Teilhabe: ${d.socialParticipation}`,d.assistance&&`Unterstützung: ${d.assistance}`]).join('\n')}
  function goalReportNotes(){const store=cd().goalDecisionPlanning,selected=new Set(store.reportSelections||[]);return unique((store.records||[]).filter(record=>record&&selected.has(record.id)&&t(record.reportNote)).map(record=>t(record.reportNote))).join('\n')}
  function selfManagedAssetsV255(){const budget=cd().budget||{},parts=[];if(t(budget.type))parts.push(t(budget.type));if(t(budget.amount))parts.push(`${t(budget.amount)} €`);if(t(budget.method))parts.push(t(budget.method));return parts.join(' · ')}
  function syncPlanningProfileV255(options={}){
    const fp=profile(),wish=fp.wishExpression||{};let changed=false;
    changed=H.setManaged('resources',composeAssessment('resources'),'planningProfile',['planningProfile'])||changed;
    changed=H.setManaged('impairments',composeAssessment('impairments'),'planningProfile',['planningProfile'])||changed;
    changed=H.setManaged('daily_life',composeDaily(),'planningProfile',['planningProfile'])||changed;
    changed=H.setManaged('can_express_wishes',wish.includeInReports===false?'':t(wish.status),'planningProfile',['planningProfile'])||changed;
    changed=H.setManaged('goal_notes',goalReportNotes(),'planningProfile',['planningProfile'])||changed;
    changed=H.setManaged('self_managed_assets',selfManagedAssetsV255(),'master',['master'])||changed;
    if(changed&&options.save!==false)try{saveState()}catch(_e){}
    if(changed&&options.render&&typeof currentReport!=='undefined'&&currentReport==='initial'&&typeof renderReport==='function')renderReport();
    return changed;
  }
  window.__syncInitialPlanningProfileV255=syncPlanningProfileV255;
  const oldContext=window.__goalDecisionPlanningBridge?.context;
  if(window.__goalDecisionPlanningBridge){window.__goalDecisionPlanningBridge.getProfile=()=>cloneV(profile());window.__goalDecisionPlanningBridge.saveProfile=input=>{cd().goalDecisionPlanning.functionalProfile=cloneV(input||{});H.ensureModels(cd());syncPlanningProfileV255({save:false});saveState();return profile()};window.__goalDecisionPlanningBridge.composeProfileReportFields=()=>({resources:composeAssessment('resources'),impairments:composeAssessment('impairments'),daily_life:composeDaily(),can_express_wishes:t(profile().wishExpression?.status),goal_notes:goalReportNotes()});if(typeof oldContext==='function')window.__goalDecisionPlanningBridge.context=function(){const result=oldContext.apply(this,arguments);return {...result,functionalProfile:cloneV(profile())}}}
  function cloneV(value){try{return JSON.parse(JSON.stringify(value))}catch(_e){return value}}
  if(typeof window.__gdpHasData==='function'){const oldHas=window.__gdpHasData;window.__gdpHasData=function(){if(oldHas())return true;const fp=profile();return Boolean((fp.assessments||[]).some(item=>t(item.resources)||t(item.impairments))||Object.values(fp.dailyLife||{}).some(t)||Object.values(fp.wishExpression||{}).some(value=>Array.isArray(value)?value.length:t(value)))};}
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.getElementById('functionalProfileOverlayV255')){event.preventDefault();event.stopPropagation();window.closeFunctionalProfileV255()}},true);
let fpMobile=null;
function fpMobileRender(){const C=window.__mobileCompletion;if(!C?.active())return false;
 if(!fpMobile)fpMobile=C.collection({id:'abilities',title:'Fähigkeiten & Alltag',marker:'fp-mobile',tabs:[{label:'Alle Bereiche',key:'state',value:''},{label:'Erfasst',key:'state',value:'yes'},{label:'Noch offen',key:'state',value:'no'}],unit:'Bereichen',subtitle:()=>{const p=cd().person||{};return[p.firstName,p.lastName].filter(Boolean).join(' ')},records:()=>FP_ALLE_V260.map(key=>{const d=fpHubDatensatzV260(key);return{id:key,raw:d,title:fpHubTitel(key),meta:[fpHubErfasstV260(key)?'Erfasst':'Noch offen',fpHubFaellig(d.reviewDate)?'Prüfung fällig':'',d.assessedAt?fpHubDatum(d.assessedAt):''].filter(Boolean).join(' · '),preview:d.resources||d.summary||d.reason||'',entries:[]}}),filters:[{key:'state',label:'Erfassung',options:[['yes','Erfasst'],['no','Noch offen']],match:(r,v)=>fpHubErfasstV260(r.id)===(v==='yes')},{key:'review',label:'Überprüfung',options:[['due','Fällig'],['planned','Prüftermin vorhanden']],match:(r,v)=>v==='due'?fpHubFaellig(r.raw.reviewDate):!!r.raw.reviewDate},{key:'needs',label:'Verknüpfte Bedarfe',options:[['yes','Mit Bedarf'],['no','Ohne Bedarf']],match:(r,v)=>!!r.raw.linkedNeedIds?.length===(v==='yes')}],detailBody:(body,r)=>{const n=C.node('div','mc-native-content');n.innerHTML=fpHubLeseViewV260(r.id);n.querySelector('.fph-dhead-v260')?.remove();n.querySelector('.fph-dfoot-v260')?.remove();body.append(n)},edit:r=>({title:fpHubTitel(r.id)+' bearbeiten',fields:[],body:body=>{fpHubSelV260=r.id;fpHubEditSet.add(r.id);const n=C.node('div','mc-native-content');n.innerHTML=r.id==='daily'?fpHubDailyEdit():r.id==='wish'?fpHubWishEdit():fpHubDomainEdit(r.id);n.querySelector('.fp-hub-edit-actions-v255')?.remove();body.append(n)},commit:()=>window.__fpHubSaveV255(r.id)}),actions:r=>[{label:'Vorheriger Bereich',icon:'up',onClick:()=>fpMobile.detail(FP_ALLE_V260[(FP_ALLE_V260.indexOf(r.id)+FP_ALLE_V260.length-1)%FP_ALLE_V260.length])},{label:'Nächster Bereich',icon:'down',onClick:()=>fpMobile.detail(FP_ALLE_V260[(FP_ALLE_V260.indexOf(r.id)+1)%FP_ALLE_V260.length])}],tools:()=>{const switcher=C.node('div');switcher.innerHTML=fpHubCaseSwitcherHtmlV260();return[switcher,{label:'Änderungsverlauf',onClick:()=>{const n=C.node('div');n.append(window.__mobileUI.section('Änderungsverlauf',(profile().history||[]).slice().reverse().map(h=>[fpHubDatum(h.at),h.action||''])));C.tools('Änderungsverlauf',[n])}}]}});return fpMobile.render();}

})();
(function(){
  'use strict';
  if(window.__initialDomainsImportCompatV255)return;window.__initialDomainsImportCompatV255=true;
  const H=window.__housingV255;if(!H)return;
  const t=H.text,clone=H.clone,norm=H.norm;
  function identity(cd){const p=cd?.person||{},c=cd?.care||{},file=t(c.fileNumber),name=[p.firstName,p.lastName].map(t).filter(Boolean).join(' '),birth=t(p.birthDate);return file||name||birth?[file,norm(name),birth].join('|'):''}
  function socialKey(item){return [item?.firstName,item?.lastName,item?.institution,item?.role,item?.detail,item?.birthDate].map(norm).join('|')}
  function profileHasData(fp){return Boolean((fp?.assessments||[]).some(item=>t(item?.resources)||t(item?.impairments))||Object.values(fp?.dailyLife||{}).some(value=>typeof value==='boolean'?value:t(value))||Object.values(fp?.wishExpression||{}).some(value=>Array.isArray(value)?value.length:(typeof value==='boolean'?value:t(value))))}
  const original=window.extractMaster||((typeof extractMaster==='function')?extractMaster:null);
  if(typeof original!=='function'||original.__v255)return;
  const wrapped=function(){
    const before=clone(H.data()),beforeIdentity=identity(before),result=original.apply(this,arguments),after=H.data(),afterIdentity=identity(after);
    if(beforeIdentity&&beforeIdentity===afterIdentity){
      const priorAccommodation=before.accommodation||{},nextAccommodation=after.accommodation=after.accommodation||{};
      ['housingSecurityEntries','accessibilityEntries','currentProblemEntries','supportEntries'].forEach(key=>{if(!(key in nextAccommodation)&&Array.isArray(priorAccommodation[key]))nextAccommodation[key]=clone(priorAccommodation[key])});
      ['currentResidence','housingSecurity','accessibility','currentProblems'].forEach(key=>{if(!(key in nextAccommodation)&&priorAccommodation[key]&&typeof priorAccommodation[key]==='object')nextAccommodation[key]=clone(priorAccommodation[key])});
      if(!Array.isArray(nextAccommodation.supportForms)&&Array.isArray(priorAccommodation.supportForms))nextAccommodation.supportForms=clone(priorAccommodation.supportForms);if(!('supportDetails' in nextAccommodation)&&'supportDetails' in priorAccommodation)nextAccommodation.supportDetails=priorAccommodation.supportDetails;
      const priorSocial=new Map((before.socialNetwork||[]).map(item=>[socialKey(item),item]));
      const extensionKeys=['contactClass','relationshipCode','sameHousehold','contactFrequency','lastContactDate','relationshipQuality','supportTypes','supportDescription','conflictStatus','conflictDescription','reportRelevant','reportNotes','verifiedAt','evidenceSource'];
      (after.socialNetwork||[]).forEach(item=>{const prior=priorSocial.get(socialKey(item));if(prior)extensionKeys.forEach(key=>{if(key in prior)item[key]=clone(prior[key])})});
      const beforeProfile=before.goalDecisionPlanning?.functionalProfile,afterProfile=after.goalDecisionPlanning?.functionalProfile;if(profileHasData(beforeProfile)&&!profileHasData(afterProfile)){after.goalDecisionPlanning=after.goalDecisionPlanning||{version:3,records:[],reportSelections:[]};after.goalDecisionPlanning.functionalProfile=clone(beforeProfile)}
      H.ensureModels(after);setTimeout(()=>window.__syncInitialDataDomainsV255?.({save:false}),0);
    }
    return result;
  };
  wrapped.__v255=true;window.extractMaster=wrapped;try{extractMaster=wrapped}catch(_e){}
})();
(function(){
  'use strict';
  const MASTER_NAME='Stammdaten (integrierte Vorlage).xlsx';
  const ADDRESS_NAME='Adressverzeichnis (integrierte Vorlage).xlsx';
  function localMode(){return window.__appMode==='local'&&!window.__demoModus&&!window.__fieldServiceMode}
  function uuid(){return globalThis.crypto?.randomUUID?.()||('local-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))}
  async function templateBook(kind,name){
    const bytes=await window.__curatedTemplateBytesAsync?.(kind);
    if(!bytes?.length)throw new Error(`Die integrierte Vorlage „${name}“ ist nicht verfügbar.`);
    return XLSX.workbook(new File([bytes],name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  }
  window.__ensureLocalWorkbookArchives073=async function(options={}){
    if(!localMode())return {masterCreated:false,addressCreated:false};
    state.files=state.files||{};
    let masterCreated=false,addressCreated=false;
    const mayRecoverMaster=state.files.masterOrigin==='embedded'||options.forBackup===true;
    const mayRecoverAddress=state.files.addressOrigin==='embedded'||options.forBackup===true;
    if(!parsedMasterArchive?.archive&&mayRecoverMaster){
      parsedMasterArchive=await templateBook('stammdaten',MASTER_NAME);
      state.files.master=state.files.master||MASTER_NAME;
      state.files.masterOrigin='embedded';
      masterCreated=true;
    }
    if(!parsedAddressArchive?.archive&&mayRecoverAddress){
      parsedAddressArchive=await templateBook('adressverzeichnis',ADDRESS_NAME);
      state.files.address=state.files.address||ADDRESS_NAME;
      state.files.addressOrigin='embedded';
      addressCreated=true;
    }
    if(masterCreated||addressCreated){
      try{saveState()}catch(_e){}
    }
    return {masterCreated,addressCreated};
  };
  async function createEmptyCase(){
    if(!localMode()){
      toast('Ein leerer Fall kann hier nur im lokalen Modus angelegt werden.');
      return false;
    }
    try{window.updateActiveCaseSnapshot?.()}catch(_e){}
    const previousUi=state?.ui||{};
    const clean=newState();
    clean.ui={
      aiDirect:previousUi.aiDirect,
      exportGlobal:previousUi.exportGlobal,
      navGroups:previousUi.navGroups,
      phase6:previousUi.phase6,
      addressbookViewV154:previousUi.addressbookViewV154,
      caseLoaded:true,
      localCaseId:uuid()
    };
    clean.files={master:MASTER_NAME,address:ADDRESS_NAME,masterOrigin:'embedded',addressOrigin:'embedded'};
    state=clean;
    parsedMasterArchive=null;
    parsedAddressArchive=null;
    await window.__ensureLocalWorkbookArchives073();
    try{normalizeState()}catch(_e){}
    try{ensureState()}catch(_e){}
    try{saveState()}catch(_e){}
    try{window.updateActiveCaseSnapshot?.()}catch(_e){}
    window.__startWizardConfirmed=true;
    try{renderCaseReview()}catch(_e){}
    try{updateCaseHeader()}catch(_e){}
    try{buildStartNav()}catch(_e){}
    try{updateStartImportRowState()}catch(_e){}
    setImportStatus('Leerer Fall angelegt. Die integrierten Stammdaten- und Adressvorlagen werden automatisch mitgesichert.','ok');
    toast('Leerer lokaler Fall angelegt.');
    return true;
  }
  window.__localEmptyCase073={create:createEmptyCase};
  async function restoreEmbeddedArchives(){
    const button=document.getElementById('startCreateEmptyCaseBtn');
    if(button)button.hidden=!localMode();
    if(localMode()&&state?.ui?.caseLoaded&&(state.files?.masterOrigin==='embedded'||state.files?.addressOrigin==='embedded')){
      try{
        await window.__ensureLocalWorkbookArchives073();
        updateStartImportRowState?.();
        window.updateActiveCaseSnapshot?.();
      }catch(error){console.warn('Integrierte Fallvorlagen konnten nicht geladen werden.',error)}
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',restoreEmbeddedArchives,{once:true});
  else setTimeout(restoreEmbeddedArchives,0);
})();
