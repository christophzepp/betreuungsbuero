
(function(){
  const V15775={
    years:Array.from({length:81},(_,i)=>String(2020+i)),
    groups:[
      'Betroffene Person / unmittelbares Umfeld','Gerichte, Betreuungsbehörden & Justiz','Sozialleistungsträger & öffentliche Stellen',
      'Gesundheit, Pflege & Rehabilitation','Wohnen, Energie & Kommunikation','Finanzen, Vermögen & Schulden',
      'Arbeit, Bildung & Teilhabe','Vorsorge, Nachlass & Sterbeangelegenheiten','Büroorganisation / interne Bearbeitung','Sonstige Akteure'
    ],
    actors:[
      'Agentur für Arbeit','Ambulanter Pflegedienst','Arbeitgeber:in / Ausbildungsbetrieb','Ausländerbehörde','Bank / Sparkasse','Bausparkasse',
      'Betreute Person','Betreutes Paar','Betreuungsbehörde','Betreuungsgericht (Amtsgericht)','Betreuungsverein','Bevollmächtigte:r / Vorsorgebevollmächtigte:r',
      'Einrichtungsträger (Heim, betreutes Wohnen, besondere Wohnform)','Einwohnermeldeamt / Bürgerbüro','Energie-/ Telefon-/ Internet-Dienstleister',
      'Fachärzt:innen','Familie / Angehörige','Familiengericht','Familienkasse','Finanzamt','Finanzdienstleister / Vermögensverwaltung','Finanzverwaltung',
      'Friedhofsverwaltung','Gesundheitsamt','Gerichtsvollzieher:in','Geschwister','Grundsicherungsamt','Hausärzt:in','Hospiz- / Palliativdienst',
      'Inkassounternehmen / Gläubiger','Integrationsamt','Jobcenter','Jugendamt','Kinder','Krankenhaus, Klinik, Psychiatrie','Krankenkasse / Pflegekasse',
      'Medizinischer Dienst','Nachbarschaft','Nachlassgericht','Partnerperson','Pflegeberatung / Pflegestützpunkt','Polizei / Ordnungsamt',
      'Psychotherapeut:innen','Rechtsanwält:in / Notar:in','Rechtspfleger:in','Reha-Einrichtungen','Reha-Träger','Rentenversicherung / DRV','Richter:in',
      'Sanitätshaus','Schuldnerberatungsstelle',
      'Schule / Bildungsträger / Hochschule','Selbsthilfegruppe','Sonstige Bezugsperson','Sozialamt (inkl. Grundsicherung, Hilfe zum Lebensunterhalt)',
      'Sozialdienst Klinik/Einrichtung','Sozialverwaltungsbehörde','Standesamt','Stationäre Pflegeeinrichtung / Wohnheim',
      'Strafgerichte / Strafvollstreckung / Staatsanwaltschaft','Tagesförderstätte','Tagespflege','Telefon- / Internet-Dienstleister',
      'Umzugsunternehmen','Verein, Selbsthilfegruppe, Peer-Struktur','Verfahrenspfleger:in','Vermieter:in / Wohnungsunternehmen / Hausverwaltung',
      'Vertrauensperson','Vorsorgeregister / Vorsorgedokumente','Wasser- / Abwasserbetrieb',
      'Versicherungen (Haftpflicht, Hausrat, private KV etc.)','Werkstatt für Menschen mit Behinderung','Wohngeldstelle'
    ],
    types:[
      'Alltagsorganisation & praktische Unterstützung','Anträge, Verfahren & Rechtliches','Arbeit, Beschäftigung, Bildung & Teilhabe',
      'Beratung, Abstimmung & Hilfeplanung','Betreuungsspezifischer Vorgang','Dokumenten- und Aktenbearbeitung','Finanzen, Vermögen & Schulden',
      'Gesundheit, Pflege & Rehabilitation','Kommunikation & Kontakt','Kontrolle, Prüfung & Nachverfolgung',
      'Wohnen, Aufenthalt & Unterbringung','Vorsorge, Nachlass & Sterbeangelegenheiten','Büroorganisation / interne Bearbeitung','Sonstiger Vorgang'
    ],
    details:[
      'Antragsstellung','Abschluss / Änderung / Kündigung Mietvertrag','Akteneinsicht beantragen / wahrnehmen','Anhörung (Vorbereitung / Teilnahme / Äußerung)',
      'Anmeldung / Teilnahme an Freizeit- und Teilhabeangeboten','Anschreiben','Antrag auf Einrichtung / Verlängerung / Aufhebung der Betreuung',
      'Arztbegleitung','Arztgespräch / Befundbesprechung','Arzttermin vereinbaren / absagen','Aufenthaltsbestimmung / Aufenthaltsentscheidung (Aufenthaltssache)',
      'Bargeldversorgung / Taschengeld auszahlen','Beendigung / Übergabe einer Betreuung','Begleitung zu Bank / Versicherung / Vermieter','Behördenbegleitung',
      'Beratungsgespräch','Berichterstattung','Beschwerde','Besuchsregelung / Urlaubsaufenthalt / Abwesenheit','Betreuungsanregung',
      'Dauerauftrag / Lastschrift einrichten / ändern / stoppen','Dokumentation von Vollmachten / Patientenverfügung / Vorsorgevollmacht',
      'Dokumentenorganisation (Ausweis, Versicherungskarte, Schwerbehindertenausweis, Bescheide)','Dokumentenversand','Einkauf / Besorgungen','Einspruch',
      'Einwilligung in medizinische Maßnahmen / Aufklärungsgespräch','Entlassungsmanagement / Überleitung','Erinnerung / Fristverlängerungsbitte',
      'Genehmigungsantrag','Haushaltsplan / Budgetbesprechung','Heimaufnahme / Heimvertrag','Hilfeplangespräch / Teilhabeplan / Gesamtplanverfahren',
      'Jahresbericht / Entwicklungsbericht','Klärung Arbeitsvertrag / Kündigung / Abmahnung','Kontakt / Koordination mit Pflegedienst / Einrichtung',
      'Kontakt zu Arbeitgeber:in / Betrieb','Kontoeröffnung / Kontoschließung','Krankenhausaufenthalt dokumentieren / begleiten','Krankenhausaufnahme organisieren',
      'Krisenintervention im Alltag','Mahnung / Inkasso bearbeiten','Mieterhöhung prüfen / verhandeln','Online-Banking einrichten / ändern',
      'Organisation von Haushaltshilfen / Fahrdiensten','Organisation von Hilfsmitteln (Rollator, Pflegebett, Hilfsmittelrezept)','Pflegeberatung / Pflegestützpunkt kontaktieren',
      'Organisation von Tagesstruktur / Beschäftigungsangebot','Pfändung / Kontopfändung bearbeiten','Pflegegrad-Antrag / Höherstufung','Pflegevisite / Pflegegespräch',
      'Privatschreiben','Qualitätsgespräch / Austausch mit Betreuungsverein / Aufsichtsstelle','Reha-/Teilhabe am Arbeitsleben (Integrationsfachdienst, WfbM etc.)',
      'Reha-Antrag','Reha-Maßnahme begleiten','Schadensmeldung an Versicherung','Schlüsselverwaltung / Zugänge (Wohnung, Tresor, Briefkasten)',
      'Schul- oder Ausbildungsangelegenheiten (Anmeldung, Gespräche, Absprachen)','Schuldenklärung / Ratenzahlungsvereinbarung','Sozialdienst kontaktieren / Entlassplan abstimmen','Stellungnahme',
      'Stellungnahmegesuch','Steuererklärung / Steuerbescheid bearbeiten','Sterbefallmeldung / Nachlassinformation','Übernahme einer neuen Betreuung / Erstgespräch / Aktenanlage',
      'Überweisung / Rechnung bezahlen','Umzug organisieren / begleiten','Unterkunftsangelegenheit (Sicherung Unterkunft, Mietrückstände etc.)',
      'Unterstützung bei Vereinsmitgliedschaften / Peergruppen','Vermögensübersicht erstellen / aktualisieren','Versicherungsvertrag abschließen / ändern / kündigen',
      'Wechsel der Einrichtung / Wohnform','Weiterbewilligungsantrag','Widerspruch','Wohnungsabnahme / Wohnungsübergabe','Wohnungsauflösung / Entrümpelung','Wohnungssuche'
    ],
    contacts:['Messenger / Chat','persönlich','persönlich (Hausbesuch)','persönlich (Betreuungsbüro)','persönlich (Gericht / Behörde)',
      'Schriftlich (Brief)','Schriftlich (Fax)','Schriftlich (Brief, Fax)','Schriftlich (E-Mail)','eBO','beA / besonderes elektronisches Anwaltspostfach',
      'Postzustellungsurkunde / förmliche Zustellung','Videtelefonie / Online-Gespräch','Krisengespräch / Deeskalation',
      'Erstkontakt / Kennenlerngespräch','Helferkonferenz / Fallbesprechung','Netzwerktreffen / Runder Tisch','telefonisch','Rückruf',
      'Sprachnachricht / Mailbox','Aktenvermerk / intern','über Dritte']
  };

  const actorGroups={
    'Betreute Person':'Betroffene Person / unmittelbares Umfeld','Betreutes Paar':'Betroffene Person / unmittelbares Umfeld',
    'Partnerperson':'Betroffene Person / unmittelbares Umfeld','Familie / Angehörige':'Betroffene Person / unmittelbares Umfeld',
    'Bevollmächtigte:r / Vorsorgebevollmächtigte:r':'Betroffene Person / unmittelbares Umfeld','Geschwister':'Betroffene Person / unmittelbares Umfeld','Kinder':'Betroffene Person / unmittelbares Umfeld','Nachbarschaft':'Betroffene Person / unmittelbares Umfeld',
    'Sonstige Bezugsperson':'Betroffene Person / unmittelbares Umfeld','Vertrauensperson':'Betroffene Person / unmittelbares Umfeld',
    'Betreuungsgericht (Amtsgericht)':'Gerichte, Betreuungsbehörden & Justiz','Betreuungsbehörde':'Gerichte, Betreuungsbehörden & Justiz',
    'Familiengericht':'Gerichte, Betreuungsbehörden & Justiz','Gerichtsvollzieher:in':'Gerichte, Betreuungsbehörden & Justiz',
    'Polizei / Ordnungsamt':'Gerichte, Betreuungsbehörden & Justiz','Rechtspfleger:in':'Gerichte, Betreuungsbehörden & Justiz',
    'Richter:in':'Gerichte, Betreuungsbehörden & Justiz','Strafgerichte / Strafvollstreckung / Staatsanwaltschaft':'Gerichte, Betreuungsbehörden & Justiz',
    'Verfahrenspfleger:in':'Gerichte, Betreuungsbehörden & Justiz',
    'Agentur für Arbeit':'Sozialleistungsträger & öffentliche Stellen','Ausländerbehörde':'Sozialleistungsträger & öffentliche Stellen',
    'Einwohnermeldeamt / Bürgerbüro':'Sozialleistungsträger & öffentliche Stellen','Familienkasse':'Sozialleistungsträger & öffentliche Stellen',
    'Grundsicherungsamt':'Sozialleistungsträger & öffentliche Stellen','Integrationsamt':'Sozialleistungsträger & öffentliche Stellen',
    'Jobcenter':'Sozialleistungsträger & öffentliche Stellen','Jugendamt':'Sozialleistungsträger & öffentliche Stellen',
    'Sozialamt (inkl. Grundsicherung, Hilfe zum Lebensunterhalt)':'Sozialleistungsträger & öffentliche Stellen',
    'Sozialverwaltungsbehörde':'Sozialleistungsträger & öffentliche Stellen','Wohngeldstelle':'Sozialleistungsträger & öffentliche Stellen',
    'Ambulanter Pflegedienst':'Gesundheit, Pflege & Rehabilitation','Fachärzt:innen':'Gesundheit, Pflege & Rehabilitation',
    'Gesundheitsamt':'Gesundheit, Pflege & Rehabilitation','Hausärzt:in':'Gesundheit, Pflege & Rehabilitation',
    'Hospiz- / Palliativdienst':'Gesundheit, Pflege & Rehabilitation','Krankenhaus, Klinik, Psychiatrie':'Gesundheit, Pflege & Rehabilitation',
    'Krankenkasse / Pflegekasse':'Gesundheit, Pflege & Rehabilitation','Medizinischer Dienst':'Gesundheit, Pflege & Rehabilitation',
    'Pflegeberatung / Pflegestützpunkt':'Gesundheit, Pflege & Rehabilitation','Psychotherapeut:innen':'Gesundheit, Pflege & Rehabilitation',
    'Reha-Einrichtungen':'Gesundheit, Pflege & Rehabilitation','Sanitätshaus':'Gesundheit, Pflege & Rehabilitation',
    'Sozialdienst Klinik/Einrichtung':'Gesundheit, Pflege & Rehabilitation','Stationäre Pflegeeinrichtung / Wohnheim':'Gesundheit, Pflege & Rehabilitation',
    'Tagespflege':'Gesundheit, Pflege & Rehabilitation',
    'Energie-/ Telefon-/ Internet-Dienstleister':'Wohnen, Energie & Kommunikation','Einrichtungsträger (Heim, betreutes Wohnen, besondere Wohnform)':'Wohnen, Energie & Kommunikation',
    'Telefon- / Internet-Dienstleister':'Wohnen, Energie & Kommunikation','Umzugsunternehmen':'Wohnen, Energie & Kommunikation',
    'Vermieter:in / Wohnungsunternehmen / Hausverwaltung':'Wohnen, Energie & Kommunikation','Wasser- / Abwasserbetrieb':'Wohnen, Energie & Kommunikation',
    'Bank / Sparkasse':'Finanzen, Vermögen & Schulden','Bausparkasse':'Finanzen, Vermögen & Schulden','Finanzamt':'Finanzen, Vermögen & Schulden',
    'Finanzdienstleister / Vermögensverwaltung':'Finanzen, Vermögen & Schulden','Finanzverwaltung':'Finanzen, Vermögen & Schulden',
    'Inkassounternehmen / Gläubiger':'Finanzen, Vermögen & Schulden','Rentenversicherung / DRV':'Finanzen, Vermögen & Schulden',
    'Schuldnerberatungsstelle':'Finanzen, Vermögen & Schulden','Versicherungen (Haftpflicht, Hausrat, private KV etc.)':'Finanzen, Vermögen & Schulden',
    'Arbeitgeber:in / Ausbildungsbetrieb':'Arbeit, Bildung & Teilhabe','Reha-Träger':'Arbeit, Bildung & Teilhabe',
    'Schule / Bildungsträger / Hochschule':'Arbeit, Bildung & Teilhabe','Tagesförderstätte':'Arbeit, Bildung & Teilhabe',
    'Werkstatt für Menschen mit Behinderung':'Arbeit, Bildung & Teilhabe',
    'Friedhofsverwaltung':'Vorsorge, Nachlass & Sterbeangelegenheiten','Nachlassgericht':'Vorsorge, Nachlass & Sterbeangelegenheiten',
    'Standesamt':'Vorsorge, Nachlass & Sterbeangelegenheiten','Vorsorgeregister / Vorsorgedokumente':'Vorsorge, Nachlass & Sterbeangelegenheiten',
    'Betreuungsverein':'Sonstige Akteure','Rechtsanwält:in / Notar:in':'Sonstige Akteure','Selbsthilfegruppe':'Sonstige Akteure',
    'Verein, Selbsthilfegruppe, Peer-Struktur':'Sonstige Akteure'
  };

  function optionHTML(values,value,blank){
    const list=(blank?['',...values]:values);
    return list.map(v=>`<option value="${escAttr(v)}"${v===value?' selected':''}>${v?esc(v):'— bitte auswählen —'}</option>`).join('');
  }
  function contactForChannel(channel){
    return ['fax','post','print'].includes(channel)?'Schriftlich (Brief, Fax)':'Schriftlich (E-Mail)';
  }
  function classify(entry){
    const hay=[entry?.recipient,entry?.documentTitle,entry?.subject,entry?.reportId,entry?.recipientEmail].join(' ').toLowerCase();
    let actor='';
    if(/hausarzt|hausärzt|allgemeinmedizin|arztpraxis|dr\.\s*med/.test(hay))actor='Hausärzt:in';
    else if(/facharzt|fachärzt|neurolog|psychiater|orthopäd|kardiolog|urolog|gynäkolog|augenarzt|hno|dermatolog/.test(hay))actor='Fachärzt:innen';
    else if(/psychotherap|psycholog/.test(hay))actor='Psychotherapeut:innen';
    else if(/krankenhaus|klinik|psychiatr|hospital/.test(hay))actor='Krankenhaus, Klinik, Psychiatrie';
    else if(/pflegedienst|ambulante pflege/.test(hay))actor='Ambulanter Pflegedienst';
    else if(/pflegeheim|seniorenheim|wohnheim|stationäre pflege/.test(hay))actor='Stationäre Pflegeeinrichtung / Wohnheim';
    else if(/rechtsanw|anwalt|anwält|notar|kanzlei/.test(hay))actor='Rechtsanwält:in / Notar:in';
    else if(/staatsanwaltschaft|strafgericht|justizvollzug|jva/.test(hay))actor='Strafgerichte / Strafvollstreckung / Staatsanwaltschaft';
    else if(/familiengericht/.test(hay))actor='Familiengericht';
    else if(/betreuungsbehörde/.test(hay))actor='Betreuungsbehörde';
    else if(/betreuungsgericht|amtsgericht|gericht/.test(hay))actor='Betreuungsgericht (Amtsgericht)';
    else if(/jobcenter|bürgergeld|sgb\s*ii/.test(hay))actor='Jobcenter';
    else if(/familienkasse|kindergeld|agentur für arbeit|arbeitsagentur/.test(hay))actor='Agentur für Arbeit';
    else if(/sozialamt|grundsicherung|hilfe zum lebensunterhalt/.test(hay))actor='Sozialamt (inkl. Grundsicherung, Hilfe zum Lebensunterhalt)';
    else if(/wohngeld/.test(hay))actor='Wohngeldstelle';
    else if(/jugendamt/.test(hay))actor='Jugendamt';
    else if(/ausländerbehörde|aufenthaltstitel/.test(hay))actor='Ausländerbehörde';
    else if(/krankenkasse|pflegekasse|aok|barmer|dak|techniker krankenkasse|tk\b/.test(hay))actor='Krankenkasse / Pflegekasse';
    else if(/deutsche rentenversicherung|rentenversicherung|\bdrv\b/.test(hay))actor='Rentenversicherung / DRV';
    else if(/versicherung/.test(hay))actor='Versicherungen (Haftpflicht, Hausrat, private KV etc.)';
    else if(/bank|sparkasse|iban|konto/.test(hay))actor='Bank / Sparkasse';
    else if(/vermieter|hausverwaltung|wohnungsunternehmen|miet/.test(hay))actor='Vermieter:in / Wohnungsunternehmen / Hausverwaltung';
    else if(/arbeitgeber|ausbildungsbetrieb/.test(hay))actor='Arbeitgeber:in / Ausbildungsbetrieb';
    else if(/schule|hochschule|bildungsträger/.test(hay))actor='Schule / Bildungsträger / Hochschule';
    else if(/betreuungsverein/.test(hay))actor='Betreuungsverein';
    let type='Anträge, Verfahren & Rechtliches',detail='Dokumentenversand';
    if(/weiterbewilligung/.test(hay)){detail='Weiterbewilligungsantrag'}
    else if(/widerspruch/.test(hay)){detail='Widerspruch'}
    else if(/einspruch/.test(hay)){detail='Einspruch'}
    else if(/jahresbericht|entwicklungsbericht/.test(hay)){detail='Jahresbericht / Entwicklungsbericht';type='Betreuungsspezifischer Vorgang'}
    else if(/vermögensübersicht|vermögensverzeichnis/.test(hay)){detail='Vermögensübersicht erstellen / aktualisieren';type='Finanzen, Vermögen & Schulden'}
    else if(/rechnung|überweisung|zahlung/.test(hay)){detail='Überweisung / Rechnung bezahlen';type='Finanzen, Vermögen & Schulden'}
    else if(/arzttermin/.test(hay)){detail='Arzttermin vereinbaren / absagen';type='Gesundheit, Pflege & Rehabilitation'}
    else if(/befund|arztgespräch/.test(hay)){detail='Arztgespräch / Befundbesprechung';type='Gesundheit, Pflege & Rehabilitation'}
    else if(/pflegegrad/.test(hay)){detail='Pflegegrad-Antrag / Höherstufung';type='Gesundheit, Pflege & Rehabilitation'}
    else if(/mietvertrag/.test(hay)){detail='Abschluss / Änderung / Kündigung Mietvertrag';type='Wohnen, Aufenthalt & Unterbringung'}
    else if(/stellungnahme/.test(hay)){detail='Stellungnahme'}
    else if(/antrag/.test(hay)){detail='Antragsstellung'}
    /* Beim Freidokument zusätzlich den eigentlichen Dokumenttext (als Klartext, Grußfloskeln
       bereits herausgefiltert) anhängen, damit er in der Falldokumentation/im Betreuungsverlauf
       nicht nur als Metadaten-Zeile, sondern mit Inhalt landet. */
    const freeText=entry?.reportId==='free_document'&&typeof window.freeTextForHistory==='function'?window.freeTextForHistory():'';
    return {year:String(new Date().getFullYear()),actorGroup:actorGroups[actor]||'Sonstige Akteure',actor,type,detail,
      note:[entry?.documentTitle,entry?.filename,entry?.recipient?`an ${entry.recipient}`:'',entry?.subject?`Betreff: ${entry.subject}`:'',freeText].filter(Boolean).join(' · '),
      contact:entry?.recipientEmail?'Schriftlich (E-Mail)':entry?.recipientFax?'Schriftlich (Brief, Fax)':'Schriftlich (E-Mail)'};
  }
  function currentDraft(entry){return Object.assign({},classify(entry),entry?.excelPreview||{})}
  function renderPreview(entry){
    const v=currentDraft(entry);
    return `<div class="v15775-history-preview" data-v15775-entry="${escAttr(entry.id)}"><h4>Vorschau für den Betreuungsverlauf</h4><div class="v15775-history-grid">
      <div class="v15775-history-field"><label>Datum</label><input type="date" id="v15775Date" data-field="date" value="${(function(){var _d=(window.__dokuDatum?window.__dokuDatum(v):'')||'';var _m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(_d);if(_m)return _m[3]+'-'+_m[2]+'-'+_m[1];var _y=/^(\d{4})$/.exec(_d);if(_y)return _y[1]+'-01-01';var _t=new Date();return _t.getFullYear()+'-'+('0'+(_t.getMonth()+1)).slice(-2)+'-'+('0'+_t.getDate()).slice(-2);})()}"></div>
      <div class="v15775-history-field"><label>Akteursgruppe</label><select id="v15775ActorGroup" data-field="actorGroup" onchange="v15775GroupChanged()">${optionHTML(V15775.groups,v.actorGroup,false)}</select></div>
      <div class="v15775-history-field"><label>Akteursdetails</label><select id="v15775Actor" data-field="actor" onchange="v15775ActorChanged()">${optionHTML(V15775.actors,v.actor,true)}</select></div>
      <div class="v15775-history-field"><label>Vorgangsart</label><select id="v15775Type" data-field="type">${optionHTML(V15775.types,v.type,false)}</select></div>
      <div class="v15775-history-field"><label>Vorgangsdetails</label><select id="v15775Detail" data-field="detail">${optionHTML(V15775.details,v.detail,false)}</select></div>
      <div class="v15775-history-field"><label>Kontaktart</label><select id="v15775Contact" data-field="contact" onchange="this.dataset.userChanged='1'">${optionHTML(V15775.contacts,v.contact,false)}</select></div>
      <div class="v15775-history-field wide"><label>Weitere Vorgangsdetails</label><textarea id="v15775Note" data-field="note">${esc(v.note||'')}</textarea></div>
    </div><div id="v15775HistoryHint" class="v15775-history-hint">Die Akteursgruppe wird beim Ändern der konkreten Rolle automatisch angepasst. Ohne sichere Erkennung bleibt „Akteursdetails“ leer.</div></div>`;
  }
  // Feldsuche erst über data-field (funktioniert auch mehrfach auf einer Seite, z. B. je Empfänger
  // beim Bulk-Versand), mit Rückfalloption auf die ursprüngliche ID für ältere Aufrufer.
  function readPreview(entry,channel){
    const box=document.querySelector(`.v15775-history-preview[data-v15775-entry="${CSS.escape(entry.id)}"]`);if(!box)return null;
    const field=(name,oldId)=>box.querySelector(`[data-field="${name}"]`)||box.querySelector('#'+oldId);
    const contact=field('contact','v15775Contact');
    if(contact&&!contact.dataset.userChanged&&channel)contact.value=contactForChannel(channel);
    var _dRaw=(field('date','v15775Date')||{}).value||'';var _dObj=window.__dokuApplyDate?window.__dokuApplyDate({},_dRaw):{};return {date:_dObj.date||'',year:_dObj.year||String(new Date().getFullYear()),actorGroup:field('actorGroup','v15775ActorGroup')?.value||'',
      actor:field('actor','v15775Actor')?.value||'',type:field('type','v15775Type')?.value||'',detail:field('detail','v15775Detail')?.value||'',
      note:field('note','v15775Note')?.value||'',contact:contact?.value||contactForChannel(channel)};
  }
  window.v15775ActorChanged=function(){
    const actor=document.getElementById('v15775Actor')?.value||'',group=document.getElementById('v15775ActorGroup'),hint=document.getElementById('v15775HistoryHint');
    if(actor&&actorGroups[actor]&&group){group.value=actorGroups[actor];if(hint){hint.classList.remove('warn');hint.textContent=`Die Rolle „${actor}“ wurde der Akteursgruppe „${actorGroups[actor]}“ zugeordnet.`}}
  };
  window.v15775GroupChanged=function(){
    const actor=document.getElementById('v15775Actor')?.value||'',group=document.getElementById('v15775ActorGroup')?.value||'',hint=document.getElementById('v15775HistoryHint');
    if(actor&&actorGroups[actor]&&actorGroups[actor]!==group&&hint){hint.classList.add('warn');hint.textContent=`Hinweis: Die gewählte Rolle ist in der Excel-Systematik normalerweise „${actorGroups[actor]}“ zugeordnet. Deine abweichende Auswahl bleibt dennoch erhalten.`}
    else if(hint){hint.classList.remove('warn');hint.textContent='Die Akteursgruppe wird beim Ändern der konkreten Rolle automatisch angepasst. Ohne sichere Erkennung bleibt „Akteursdetails“ leer.'}
  };
  // Empfängerbezogene Variante für den Bulk-Versand: mehrere Vorschau-Blöcke gleichzeitig auf einer
  // Seite, daher eindeutige Feld-IDs je Empfänger (Index) statt der einmaligen v15775*-IDs oben.
  function bulkFieldId(idx,field){return `v15775_b${idx}_${field}`}
  window.bulkFieldEl=function(idx,field){return document.getElementById(bulkFieldId(idx,field))};
  window.renderBulkPreview=function(entry,idx){
    const v=currentDraft(entry),id=f=>bulkFieldId(idx,f);
    return `<div class="v15775-history-preview" data-v15775-entry="${escAttr(entry.id)}" data-bulk-idx="${idx}"><div class="v15776-preview-actions"><button type="button" onclick="bulkApplyLocalProposal(${idx},'${escAttr(entry.id)}')">Regelvorschlag</button><button type="button" class="ai" onclick="bulkApplyAIProposal(${idx},'${escAttr(entry.id)}',this)">KI-Analyse</button></div><h4>Vorschau für den Betreuungsverlauf</h4><div class="v15775-history-grid">
      <div class="v15775-history-field"><label>Jahr</label><select id="${id('year')}" data-field="year">${optionHTML(V15775.years,v.year,false)}</select></div>
      <div class="v15775-history-field"><label>Akteursgruppe</label><select id="${id('actorGroup')}" data-field="actorGroup" onchange="bulkGroupChanged(${idx})">${optionHTML(V15775.groups,v.actorGroup,false)}</select></div>
      <div class="v15775-history-field"><label>Akteursdetails</label><select id="${id('actor')}" data-field="actor" onchange="bulkActorChanged(${idx})">${optionHTML(V15775.actors,v.actor,true)}</select></div>
      <div class="v15775-history-field"><label>Vorgangsart</label><select id="${id('type')}" data-field="type">${optionHTML(V15775.types,v.type,false)}</select></div>
      <div class="v15775-history-field"><label>Vorgangsdetails</label><select id="${id('detail')}" data-field="detail">${optionHTML(V15775.details,v.detail,false)}</select></div>
      <div class="v15775-history-field"><label>Kontaktart</label><select id="${id('contact')}" data-field="contact" onchange="this.dataset.userChanged='1'">${optionHTML(V15775.contacts,v.contact,false)}</select></div>
      <div class="v15775-history-field wide"><label>Weitere Vorgangsdetails</label><textarea id="${id('note')}" data-field="note" oninput="this.style.height='0px';this.style.height=Math.max(58,this.scrollHeight+2)+'px'">${esc(v.note||'')}</textarea></div>
    </div><div id="${id('hint')}" class="v15775-history-hint">Die Akteursgruppe wird beim Ändern der konkreten Rolle automatisch angepasst. Ohne sichere Erkennung bleibt „Akteursdetails“ leer.</div></div>`;
  };
  window.bulkActorChanged=function(idx){
    const actor=bulkFieldEl(idx,'actor')?.value||'',group=bulkFieldEl(idx,'actorGroup'),hint=bulkFieldEl(idx,'hint');
    if(actor&&actorGroups[actor]&&group){group.value=actorGroups[actor];if(hint){hint.classList.remove('warn');hint.textContent=`Die Rolle „${actor}“ wurde der Akteursgruppe „${actorGroups[actor]}“ zugeordnet.`}}
  };
  window.bulkGroupChanged=function(idx){
    const actor=bulkFieldEl(idx,'actor')?.value||'',group=bulkFieldEl(idx,'actorGroup')?.value||'',hint=bulkFieldEl(idx,'hint');
    if(actor&&actorGroups[actor]&&actorGroups[actor]!==group&&hint){hint.classList.add('warn');hint.textContent=`Hinweis: Die gewählte Rolle ist in der Excel-Systematik normalerweise „${actorGroups[actor]}“ zugeordnet. Deine abweichende Auswahl bleibt dennoch erhalten.`}
    else if(hint){hint.classList.remove('warn');hint.textContent='Die Akteursgruppe wird beim Ändern der konkreten Rolle automatisch angepasst. Ohne sichere Erkennung bleibt „Akteursdetails“ leer.'}
  };

  const baseClassification=window.phase4ExcelClassification;
  window.phase4ExcelClassification=function(entry){
    const p=entry?.excelPreview||classify(entry);return {actorGroup:p.actorGroup,actor:p.actor,type:p.type,detail:p.detail};
  };
  try{phase4ExcelClassification=window.phase4ExcelClassification}catch(_e){}

  const baseRow=window.phase4ExcelRow;
  window.phase4ExcelRow=function(entry,channel){
    const saved=entry?.excelPreviewByChannel?.[channel]||entry?.excelPreview;
    if(saved)return [saved.year,saved.actorGroup,saved.actor,saved.type,saved.detail,saved.note,saved.contact];
    const proposed=classify(entry);return [proposed.year,proposed.actorGroup,proposed.actor,proposed.type,proposed.detail,proposed.note,contactForChannel(channel||entry?.channel)];
  };
  try{phase4ExcelRow=window.phase4ExcelRow}catch(_e){}

  const baseMark=window.phase4MarkStatus;
  window.phase4MarkStatus=function(id,status,channel){
    const entry=typeof phase4Find==='function'?phase4Find(id):null;
    if(entry&&['sent','printed'].includes(status)){
      const preview=readPreview(entry,channel);
      if(preview){entry.excelPreview=Object.assign({},preview);entry.excelPreviewByChannel=entry.excelPreviewByChannel||{};entry.excelPreviewByChannel[channel]=Object.assign({},preview)}
    }
    return baseMark.apply(this,arguments);
  };
  try{phase4MarkStatus=window.phase4MarkStatus}catch(_e){}

  const basePost=window.showPostExportDialog;
  window.showPostExportDialog=function(){
    const result=basePost.apply(this,arguments);
    try{
      const entry=typeof phase4Find==='function'?phase4Find(window.phase4CurrentHistoryId||phase4CurrentHistoryId):null;
      const body=document.getElementById('modalBody');
      if(entry&&body&&!body.querySelector('.v15775-history-preview')){
        const summary=body.querySelector('.export-summary');
        if(summary)summary.insertAdjacentHTML('afterend',renderPreview(entry));
        else body.insertAdjacentHTML('afterbegin',renderPreview(entry));
      }
    }catch(error){console.error('Betreuungsverlauf-Vorschau konnte nicht eingefügt werden.',error)}
    return result;
  };
  try{showPostExportDialog=window.showPostExportDialog}catch(_e){}

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.75');
  console.info('Version 1.57.75: editierbare Betreuungsverlauf-Vorschau mit Excel-Dropdowns und verbesserter Akteurserkennung.');
})();
