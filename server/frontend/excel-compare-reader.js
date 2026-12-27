/* Vergleich liest die Arbeitsmappen ausschließlich in lokale Objekte. Die
   interaktiven Importer wechseln die aktive Akte und speichern sie ab. */
(function () {
  'use strict';
  const empty = value => value == null || typeof value === 'string' && /^(?:[\s\u200b]*|--)$/.test(value.trim());
  const text = value => empty(value) ? '' : String(value).trim();
  const filled = row => row?.some(value => !empty(value));
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  // Auch in eingebetteten JSON-Feldern keine leeren Ersetzungen anbieten.
  function compact(value) {
    if (Array.isArray(value)) {
      const result = value.map(compact).filter(v => v !== undefined);
      return result.length ? result : undefined;
    }
    if (record(value)) {
      const result = {};
      for (const [k,v] of Object.entries(value)) {
        if (['__proto__','prototype','constructor','_pendingWrite','_row','row','caseId','_draft','_draftId'].includes(k)) continue;
        const item = compact(v);
        if (item !== undefined) result[k] = item;
      }
      return Object.keys(result).length ? result : undefined;
    }
    if (!empty(value) && (typeof value !== 'number' || Number.isFinite(value))) return value;
  }
  const yesNo = value => /^(ja|1|x|true|j)$/i.test(text(value)) ? true :
    /^(nein|0|false|n)$/i.test(text(value)) ? false : undefined;
  const code = (options, raw) => {
    const n = norm(raw);
    if (!n) return;
    return Object.entries(options).find(([key,label]) => norm(label) === n || norm(key) === n)?.[0];
  };
  function table(rows, ...labels) {
    const h = XLSX.header(rows, labels);
    if (!h) return;
    const col = (...aliases) => {
      for (const alias of aliases) {
        const index = h.norm.indexOf(norm(alias));
        if (index >= 0) return index;
      }
      return -1;
    };
    return {
      start:h.r+1, col,
      cell:(r,...names) => rows[r]?.[col(...names)],
      get:(r,...names) => text(rows[r]?.[col(...names)]),
      fields(r,map) {
        return Object.fromEntries(Object.entries(map).map(([field,label]) =>
          [field,text(rows[r]?.[col(...[].concat(label))])]));
      }
    };
  }
  const names = {salutation:'Anrede',title:'Titel',firstName:'Vorname',lastName:'Nachname',institution:'Institution'};
  const address = {street:'Straße',house:'Hausnummer',houseLetter:'Hausbuchstabe',postal:'PLZ',city:'Ort',postbox:'Postfach'};
  const phone = {phoneArea:'Vorwahl Telefon',phoneNumber:'Telefon',mobileArea:'Vorwahl Mobil',mobileNumber:'Mobil',
    email:['Mail','E-Mail'],faxArea:'Vorwahl Fax',faxNumber:'Fax'};
  const bank = {iban:['Bankverbindung (IBAN)','IBAN'],bic:['Bankverbindung (BIC)','BIC'],bankName:'Bankname'};
  const provisions = label => window.__provisionSheetMap?.().find(item =>
    norm(item.label) === norm(label) || norm(label) === 'totenfursorgevollmacht' && item.provKey === 'totenfuersorge');
  const combined = (...parts) => parts.filter(Boolean).join(' ');
  function readMaster(rows, {date, warn}) {
    const person = {}, care = {}, health = {}, d = {person,care,health};
    const identity = table(rows,'Vorname','Nachname');
    if (!identity || identity.col('Rolle') >= 0) warn('Spalten für Vorname und Nachname fehlen.');
    else {
      const r = identity.start;
      Object.assign(person, identity.fields(r, {firstName:'Vorname',lastName:'Nachname',salutation:'Anrede',
        title:'Titel',gender:'Geschlecht',birthName:['Geburtsname','Geburtsanme','Geburtsname der betroffenen Person'],
        nationality:['Nationalität 1','Nationalität','Staatsangehörigkeit 1'],nationality2:['Nationalität 2','Staatsangehörigkeit 2'],
        maritalStatus:'Familienstand',religion:['Religionszugehörigkeit','Religion']}));
      person.nationalities = [person.nationality,person.nationality2].filter(Boolean);
      person.maritalSince = date(identity.cell(r,'Familienstand seit'));
    }
    const birth = table(rows,'Geburtsdatum','Geburtsort');
    if (birth && birth.col('Rolle') < 0) {
      person.birthDate = date(birth.cell(birth.start,'Geburtsdatum'));
      Object.assign(person,birth.fields(birth.start,{birthPlace:'Geburtsort',birthCountry:'Geburtsland'}));
    }
    const contact = table(rows,'Straße','PLZ','Ort');
    if (contact && contact.col('Rolle') < 0) {
      const r = contact.start;
      Object.assign(person,contact.fields(r,{...address,...phone,foreignCity:['Ort (Ausland)','Auslandsort'],
        country:'Land',institution:'Institution',phoneCountryCode:'Ländervorwahl'}));
      person.city = cleanTown(person.city);
      person.houseNumber = person.house;
      person.postalCode = person.postal;
      person.landlineArea = person.phoneAreaCode = person.phoneArea;
      delete person.phoneArea;
      person.landlineNumber = person.phoneNumber;
      person.mobileAreaCode = person.mobileArea;
      person.faxAreaCode = person.faxArea;
      for (const [kind,label] of [['landline','Telefon'],['mobile','Mobil'],['fax','Fax']]) {
        const i = contact.col('Vorwahl '+label)-1;
        const cc = norm(rows[r-1]?.[i]).startsWith('landervorwahl') ? text(rows[r]?.[i]) : '';
        if (person[kind+'Number']) person[kind] = combined(cc,person[kind+'Area'],person[kind+'Number']);
      }
      person.phone = person.landline || person.mobile;
    }
    // Die Vorlagen enthalten auch in einer leeren Mappe Bezeichner in
    // Spalte A. Eine solche Überschrift allein ist nie ein neuer Eintrag.
    function each(h, callback) {
      if (!h) return;
      for (let r=h.start;r<rows.length;r++) {
        const row = rows[r] || [];
        if (/^\d+[a-z]?\.\s/i.test(text(row[0])) || norm(row[0]) === 'umfang der betreuung' ||
          /^(art nummer|versicherung institutionsname|kontoart institutionsname|taschengeld wochengeld monatsgeld betrag|unterkunftsart miete|art status|status rolle|pflegegrad gdb)\b/.test(norm(row.slice(0,2).join(' ')))) break;
        if (filled(row)) callback(r,row);
      }
    }
    const office = table(rows,'Behörde','Ort','Aktenzeichen');
    each(office, (r,row) => {
      const kind = norm(office.get(r,'Behörde'));
      if (kind.includes('gericht')) {
        care.courtCity = cleanTown(office.get(r,'Ort'));
        Object.assign(care,office.fields(r,{fileNumber:'Aktenzeichen',reportPeriod:['Berichtszeitraum','Berichtzeitraum'],
          accountingPeriod:['Gerichtliches Rechnungsjahr','Rechnungsjahr'],homePlacement:['Heimunterbringung','Heimunterbringung / betreutes Wohnen']}));
        for (const [k,col] of Object.entries({requestDate:'eA vom',handoverDate:'Übergabe an Geschäftsstelle am',
          orderDate:'Beschluss vom',startDate:'Betreuung seit',endDate:'Betreuungsende am',reviewDate:'Gerichtl. Überprüfung bis',
          takeoverDate:'Übernahme der Betreuung'})) care[k] = date(office.cell(r,col));
        care.preliminaryOrderDate = care.requestDate;
        care.officeHandoverDate = care.handoverDate;
        for (const [path,label] of window.__careVerguetungSpalten || []) {
          const value = row[office.col(label)];
          if (empty(value)) continue;
          const translated = window.__careVerguetungTextZuCode(path,value);
          if (translated == null) warn(label+' ist unbekannt und wurde ausgelassen.');
          else care[path.split('.')[1]] = translated;
        }
      } else if (kind.includes('behorde')) {
        care.authorityCity = cleanTown(office.get(r,'Ort'));
        care.authorityFileNumber = office.get(r,'Aktenzeichen');
      }
    });
    const tasks = XLSX.findCell(rows,'Umfang der Betreuung');
    if (tasks) {
      const items = rows[tasks.r+1] || [], consents = rows[tasks.r+2] || [];
      care.taskAreaDetails = [];
      for (let i=tasks.c+1;i<items.length;i++) if (!empty(items[i])) {
        care.taskAreaDetails.push({name:text(items[i]),consentReservation:yesNo(consents[i])});
      }
      care.taskAreas = care.taskAreaDetails.map(item => item.name);
    }
    const healthRow = table(rows,'Pflegegrad','GdB');
    if (healthRow) {
      Object.assign(health,healthRow.fields(healthRow.start,{careLevel:'Pflegegrad',disabilityDegree:'GdB',
        copayExemption:'Zuzahlungsbefreiung',valueMark:'Wertmarke'}));
      health.copaymentExemptionYear = health.copayExemption;
      health.valueStamp = health.valueMark;
      health.marks = (rows[healthRow.start] || []).filter((v,i) =>
        !empty(v) && norm(rows[healthRow.start-1]?.[i]).startsWith('merkzeichen')).map(text);
      health.marksText = health.marks.join(', ');
    }
    const benefits = table(rows,'Leistungsbezug','Art der Leistung','Leistungsträger');
    d.benefits = [];
    each(benefits, r => {
      const item = benefits.fields(r,{basis:'Antragsberechtigungsgrundlage',benefit:'Art der Leistung',provider:'Leistungsträger',fileNumber:'Aktenzeichen'});
      item.from = date(benefits.cell(r,'Antragstellung am','Antragsstellung am'));
      item.to = date(benefits.cell(r,'Laufzeit bis'));
      if (!compact(item)) return;
      item.category = item.type = benefits.get(r,'Leistungsbezug');
      item.applicationDate = item.from;
      item.validUntil = item.to;
      item.benefitName = item.benefit;
      const sgb = item.basis.match(/^([IVXLCDM]+)\s*\((\d+)\)\s*[-–]\s*(.*)$/i);
      if (sgb) [item.sgbRoman,item.sgbNumber,item.sgbName] = [sgb[1].toUpperCase(),sgb[2],sgb[3]];
      else item.sgbName = item.basis;
      d.benefits.push(item);
    });
    const ids = table(rows,'Art','Nummer','Laufzeit bis','Status');
    d.identifiers = [];
    each(ids,r => {
      const item = ids.fields(r,{type:'Art',number:'Nummer',status:'Status'});
      item.validUntil = date(ids.cell(r,'Laufzeit bis'));
      if (!(item.number || item.validUntil || item.status)) return;
      d.identifiers.push(item);
      const kind = norm(item.type);
      if (/steuer id/.test(kind)) person.taxId = item.number;
      if (/rv nummer|rentenversicherung/.test(kind)) person.pensionInsuranceNumber = item.number;
      if (/sozialverwaltungsstelle/.test(kind)) person.socialOfficeNumber = item.number;
      for (const [label,prefix] of [['personalausweis','idCard'],['aufenthaltstitel','residencePermit'],['beitragsservice','contribution']]) {
        if (!kind.includes(label)) continue;
        person[prefix+'Number'] = item.number;
        person[prefix+'Status'] = item.status;
        if (prefix !== 'contribution') person[prefix+'ValidUntil'] = item.validUntil;
      }
      person.identityCardNumber = person.idCardNumber;
    });
    const insurance = table(rows,'Versicherung','Institutionsname','Versicherungsnummer');
    d.insurances = [];
    each(insurance,r => {
      const item = insurance.fields(r,{type:'Versicherung',institution:'Institutionsname',number:'Versicherungsnummer',details:'Details'});
      if (!compact(item)) return;
      d.insurances.push(item);
      if (/gesundheit|kranken/.test(norm(item.type)) && !health.insurer) {
        Object.assign(health,{insurer:item.institution,insuranceNumber:item.number,insuranceType:item.type});
      }
    });
    const banks = table(rows,'Kontoart','Institutionsname','IBAN');
    d.banks = [];
    each(banks,r => {
      const item = banks.fields(r,{type:'Kontoart',institution:'Institutionsname',iban:'IBAN',bic:'BIC',accountHolder:'Kontoinhaber'});
      item.bankName = item.institution;
      d.banks.push(item);
    });
    function money(value) {
      if (empty(value)) return;
      const amount = luAmount(value);
      if (amount==null) warn('Ungültiger Betrag ausgelassen.');
      else return amount;
    }
    const management = table(rows,'Taschengeld-/Wochengeld-/Monatsgeld','Betrag in €');
    d.assetManagement = [];
    each(management,r => {
      const item = management.fields(r,{type:'Taschengeld-/Wochengeld-/Monatsgeld',amount:'Betrag in €',method:'Verfügungsstellung via'});
      item.amount = money(item.amount);
      if (compact(item)) d.assetManagement.push(item);
    });
    if (d.assetManagement.length) d.budget = {...d.assetManagement[0]};
    const home = table(rows,'Unterkunftsart','Miete / Unterbringungskosten monatlich in €');
    if (home) {
      d.accommodation = home.fields(home.start,{type:'Unterkunftsart',monthlyCost:'Miete / Unterbringungskosten monatlich in €',
        serviceCosts:'Nebenkosten in €',electricityCosts:'Nebenkosten Strom in €',gasCosts:'Nebenkosten Gas in €',
        heating:'Heizung',hotWaterPreparation:'Warmwasseraufbereitung'});
      const a = d.accommodation;
      for (const k of ['monthlyCost','serviceCosts','electricityCosts','gasCosts']) a[k] = money(a[k]);
      a.basicRent = a.monthlyCost;
      a.heatingType = a.heating;
      a.heatingCosts = a.gasCosts;
      a.hotWater = a.hotWaterPreparation;
    }
    const directives = table(rows,'Art','Status','Aktenzeichen / Aufbewahrungsort / Anmerkung') || table(rows,'Art','Status','Aktenzeichen');
    d.provisions = {};
    each(directives, r => {
      const label = directives.get(r,'Art');
      const status = directives.get(r,'Status'), fileNumber = directives.get(r,'Aktenzeichen','Aktenzeichen / Aufbewahrungsort / Anmerkung');
      if (!(status || fileNumber)) return;
      const key = provisions(label)?.provKey || provisionKey(label);
      if (key) d.provisions[key] = {label,status,fileNumber};
      else warn('Unbekanntes Vorsorgedokument in Zeile '+(r+1)+'.');
    });
    const social = table(rows,'Status','Rolle','Rollendetail','Vorname','Nachname');
    d.socialNetwork = [];
    each(social,r => {
      const item = social.fields(r,{...names,...address,...phone,...bank,status:'Status',role:'Rolle',detail:'Rollendetail',
        birthName:'Geburtsname',birthPlace:'Geburtsort',birthCountry:'Geburtsland',nationality:'Staatsangehörigkeit',
        religion:'Religionszugehörigkeit',foreignAddress:'Auslandsadresse',fileNumber:'Aktenzeichen',reference:'Vorgangsnummer'});
      item.birthDate = date(social.cell(r,'Geburtsdatum'));
      item.city = cleanTown(item.city);
      if (item.phoneNumber) item.phone = combined(item.phoneArea,item.phoneNumber);
      if (item.mobileNumber) item.mobile = combined(item.mobileArea,item.mobileNumber);
      item.fax = item.faxNumber;
      delete item.phoneNumber;
      delete item.mobileNumber;
      delete item.faxNumber;
      if (item.firstName || item.lastName || item.institution || item.role) d.socialNetwork.push(item);
    });
    return d;
  }

  function readContacts(rows, {warn,date}) {
    const h = table(rows,'Status','Rolle','Institution','PLZ','Ort');
    if (!h || h.col('Fälle','ID(merge)') >= 0) throw Error('Kein Falladressbuch.');
    const result = [], assigned = new Set();
    let category;
    for (let r=h.start;r<rows.length;r++) {
      const row = rows[r] || [];
      if (!filled(row)) continue;
      const status = h.get(r,'Status');
      if (norm(status)==='status') continue;
      if (status && !filled(row.slice(1))) {
        if (!ADDRESSBOOK_CATEGORIES.some(c=>c.status.some(s=>norm(s)===norm(status)))) {
          category = ADDRESSBOOK_CATEGORIES.find(c => norm(c.label) === norm(status))?.id;
        }
        continue;
      }
      const c = h.fields(r,{...names,...address,...phone,...bank,id:'ID',role:'Rolle',fileNumber:'Aktenzeichen',
        processNumber:'Vorgangsnummer',clientFirstName:'Vorname der betreuten Person',clientLastName:'Nachname der betreuten Person',
        clientStreet:'Straße der betreuten Person',clientHouse:'Hausnummer der betreuten Person',
        clientHouseLetter:'Hausbuchstabe der betreuten Person',clientPostal:'PLZ der betreuten Person',
        clientCity:'Wohnort der betreuten Person',courtNameRef:'Amtsgericht',courtFileNumberRef:'Aktenzeichen Amtsgericht'});
      c.clientBirthDate = date(h.cell(r,'Geburtsdatum der betreuten Person'));
      c.city = cleanTown(c.city);
      c.status = status;
      c._category = category;
      for (const k of ['phone','mobile','fax']) {
        if (c[k+'Number']) c[k] = [c[k+'Area'],c[k+'Number']].filter(Boolean).join('/');
      }
      try {
        for (const [k,,label] of ADDRESSBOOK_EXTRA_COLUMNS) {
          const raw = h.cell(r,label);
          if (empty(raw)) continue;
          if (['addresses','people','contactWays','tags','groups','customFields','_standardRecipients'].includes(k)) {
            const parsed = JSON.parse(raw);
            if (!(k === '_standardRecipients' ? record(parsed) : Array.isArray(parsed))) throw Error('Zusatzdaten');
            c[k] = parsed;
          } else c[k] = ['absentFrom','absentUntil'].includes(k) ? date(raw,true) : text(raw);
        }
        if (c.id && (assigned.has(c.id) || !/^[a-zA-Z0-9_-]{1,128}$/.test(c.id))) {
          warn('Zeile '+(r+1)+' hat eine doppelte oder ungültige Kontakt-ID und wurde ausgelassen.');
          continue;
        }
        if (!(c.id || c.role || c.institution || c.firstName || c.lastName || c.email || c.courtNameRef || c.phone || c.mobile)) {
          warn('Zeile '+(r+1)+' enthält keine zuordenbaren Kontaktdaten.');
          continue;
        }
        window.__abValidateImport?.(c);
      } catch {
        warn('Ungültige Kontaktdaten in Zeile '+(r+1)+'. Der Kontakt wurde ausgelassen.');
        continue;
      }
      if (c.id) assigned.add(c.id);
      result.push(c);
    }
    return result;
  }

  function readHistory(rows, {date}) {
    const h = table(rows,'Vorgangsart');
    if (!h) throw Error('Vorgangsart fehlt.');
    const result = [];
    for (let r=h.start;r<rows.length;r++) {
      const item = h.fields(r,{actorGroup:['Akteursgruppe','Akteursgruppe (das Gegenüber)'],
        actor:['Akteursdetails','Akteursdetails (das Gegenüber)'],type:'Vorgangsart',detail:'Vorgangsdetails',
        freeDetail:['weitere Vorgangsdetails (Freifeld)','Freifeld'],contactType:['Kontaktart','Kontaktart (Kontakt über…)'],note:'Notizen'});
      const stamp = h.cell(r,'Datum','Jahr');
      if (/^(19|20)\d\d$/.test(text(stamp))) item.year = text(stamp);
      else {
        item.date = date(stamp);
        if (item.date) item.year = item.date.slice(-4);
      }
      if (compact(item)) result.push(item);
    }
    return result;
  }

  const intervals = {weekly:'wöchentlich',biweekly:'14-tägig',monthly:'monatlich',quarterly:'vierteljährlich',
    halfyear:'halbjährlich',yearly:'jährlich'};
  const categories = {widerspruch:'Widerspruch / Rechtsmittel',antrag:'Antrag / Klage',anfangsbericht:'Anfangs-/Erstbericht',
    vermoegensverzeichnis:'Vermögensverzeichnis',jahresbericht:'Jahresbericht',rechnungslegung:'Rechnungslegung',
    verguetung:'Vergütung / Abrechnung',ueberpruefung:'Überprüfung / Verlängerung',genehmigung:'Betreuungsgerichtliche Genehmigung',
    behoerde:'Behörde / Sozialleistung',gesundheit:'Gesundheit / Reha / Pflege',steuer:'Steuer / Finanzamt',
    wiedervorlage:'Wiedervorlage / interne Prüfung',sonstige:'Sonstige Frist'};
  function readList(rows, kind, {warn,date}) {
    const h = kind === 'fristen' ? table(rows,'Fällig am','Status') :
      kind === 'approvals' ? table(rows,'Art','Status') : table(rows,'Datum','Art');
    if (!h || h.col('Fall','Fälle') >= 0) throw Error('Keine Falltabelle.');
    const result = [];
    for (let r=h.start;r<rows.length;r++) {
      if (!filled(rows[r])) continue;
      const get = (...names) => h.get(r,...names);
      const iso = (...names) => date(h.cell(r,...names),true);
      let item;
      if (kind === 'fristen') {
        item = h.fields(r,{title:['Titel der Frist','Titel'],status:'Status',category:'Kategorie',formName:'Formular / Verfahren',
          institution:'Institution / Gegenüber',note:'Notiz'});
        item.baseDate = iso('Auslöse-/Bescheiddatum','Bescheiddatum');
        item.dueDate = iso('Fällig am');
        item.category = code(categories,item.category) || item.category;
        item.routing = code({both:'Kalender + Aufgabe',calendar:'nur Kalender',todo:'nur Aufgabe',none:'nur Fristenliste'},
          get('Eintragen in','Eintrag in'));
        item.priority = code({high:'hoch',normal:'normal'},get('Priorität'));
        item.status = code({offen:'offen',erledigt:'erledigt'},item.status);
        item.interval = code(intervals,get('Wiederholung'));
        const days = get('Wiedervorlage (Tage vorher)','Wiedervorlage (Tage)','Erinnerung vor Fristablauf (Tage)');
        if (/^\d+$/.test(days)) item.remindDays = Number(days);
        if (!item.title && !item.dueDate) continue;
        if (!item.dueDate) warn('Fälligkeitsdatum in Zeile '+(r+1)+' fehlt.');
      } else if (kind === 'approvals') {
        item = h.fields(r,{category:'Art',matter:['Vorgang / Details','Details','Vorgang'],wille:['Wille der betroffenen Person','Wille'],note:['Notiz','Notizen']});
        item.date = iso('Antragsdatum','Antrag am');
        item.status = code(Object.fromEntries(window.__apStates || []),get('Status'));
        item.decisionDate = iso('Beschluss am','Beschluss');
        item.umsetzungDate = iso('Umsetzung am','Umsetzung');
        if (!item.status && get('Status')) warn('Unbekannter Genehmigungsstatus in Zeile '+(r+1)+'.');
        if (!item.category && !item.matter) continue;
      } else {
        item = h.fields(r,{recipient:'Empfänger',purpose:'Verwendungszweck',category:'Kategorie'});
        item.type = code({einnahme:'Einnahme',ausgabe:'Ausgabe'},get('Art'));
        item.date = iso('Datum');
        item.amount = luAmount(h.cell(r,'Betrag in €','Betrag'));
        item.interval = code(intervals,get('Intervall')) || code({quarterly:'Quartalsweise'},get('Intervall'));
        if (!item.type || item.amount == null) {
          warn('Buchungsart oder Betrag in Zeile '+(r+1)+' fehlt oder ist ungültig. Buchung ausgelassen.');
          continue;
        }
      }
      result.push(item);
    }
    return result;
  }

  function readAssets(rows, {warn}) {
    const result = {begin:[],end:[],debtsBegin:[],debtsEnd:[]};
    const h = table(rows,'Vermögensart','Details','Institut');
    if (!h) throw Error('Tabellenkopf fehlt.');
    const list = h.col('Zeitpunkt') >= 0;
    let debts = false;
    const groups = {};
    for (let r=h.start;r<rows.length;r++) {
      const row = rows[r] || [];
      if (norm(row[0]) === 'schuldenart') { debts=true; continue; }
      for (const offset of list?[1]:[0,5]) {
        const label = text(row[offset]);
        if (/insgesamt|^(gesamtvermögen|reinvermögen|summe|stichtag|schuldenart|vermögensart)\b/i.test(label)) continue;
        const key = list ? code({begin:'Anfangsvermögen',end:'Abschlussvermögen',debtsBegin:'Schulden (Anfang)',
          debtsEnd:'Schulden (Abschluss)'},row[0]) : offset === 0 ? (debts?'debtsBegin':'begin') : (debts?'debtsEnd':'end');
        if (!key) continue;
        const [details,institution] = [text(row[offset+1]),text(row[offset+2])];
        const raw = row[offset+3];
        if (!list && label && !details && !institution && empty(raw)) { groups[key] = label; continue; }
        if (empty(raw) && !details && !institution) continue;
        const amount = luAmount(raw);
        if (amount == null && !empty(raw)) { warn('Ungültiger Betrag in Zeile '+(r+1)+'. Position ausgelassen.'); continue; }
        result[key].push({category:label || groups[key],details,institution,amount});
      }
    }
    return result;
  }

  function readHealth(rows,{date}) {
    const info = {};
    const fields = {bloodType:'Blutgruppe',allergies:'Allergien / Unverträglichkeiten',pflegegrad:'Pflegegrad',
      diagnosesNotes:'Anmerkungen zu den Diagnosen',notes:'Sonstige Hinweise'};
    let recognized = false;
    for (let r=0;r<rows.length;r++) {
      const row = rows[r] || [], label = norm(row[0]);
      for (const [key,name] of Object.entries(fields)) if (label === norm(name)) {
        recognized = true;
        info[key] = text(row[1]);
      }
      if (label === 'gesundheitskasse' && norm(row[1]) === 'versichertennummer') {
        info.insurance = text(rows[r+1]?.[0]);
        info.insuranceNumber = text(rows[r+1]?.[1]);
      }
      const map = provisions(row[0]);
      if (map) {
        info[map.statusKey] = text(row[1]);
        info[map.locKey] = text(row[2]);
      }
      const section = ['icd dsm code','diagnosen icd dsm'].includes(label) ? ['diagnoses','icd','text','since'] :
        ['medikament','medikation medikament'].includes(label) ? ['medications','name','dose','schedule'] :
        label==='name' && norm(row[1])==='fachrichtung' ? ['doctors','name','field','phone','email'] :
        label==='name' && norm(row[1])==='beziehung' ? ['emergency','name','relation','phone','email'] : null;
      if (!section) continue;
      recognized = true;
      const [list,...keys] = section;
      info[list] = [];
      while (r+1<rows.length && filled(rows[r+1])) {
        const next = rows[r+1];
        if (/^(?:anmerkungen zu den diagnosen|medikation|arzte behandel|notfallkontakte|sonstige hinweise|vollmachten|diagnosen)/.test(norm(next[0])) ||
            norm(next[0])==='name' && ['fachrichtung','beziehung'].includes(norm(next[1]))) break;
        r++;
        info[list].push(Object.fromEntries(keys.map((k,i) => [k,k==='since' && !/^(?:19|20)\d\d$/.test(text(next[i]))?date(next[i],true):text(next[i])])));
      }
    }
    if (!recognized) throw Error('Gesundheitsblatt nicht erkannt.');
    return info;
  }

  function readPlanning(rows, {date, warn}) {
    const h = table(rows,'ID','Art','Titel');
    if (!h) throw Error('Planungskopf fehlt.');
    const result = {records:[],reportSelections:[]};
    for (let r=h.start;r<rows.length;r++) {
      if (!filled(rows[r])) continue;
      const get = label => h.get(r,label);
      const note = () => warn('Ungültige Zusatzdaten in Zeile '+(r+1)+' ausgelassen.');
      const raw = get('Technische Zusatzdaten (JSON)');
      let base = {};
      if (raw) {
        try {
          const value = JSON.parse(raw);
          if (record(value)) base = value;
          else note();
        } catch { note(); }
      }
      if (norm(get('Art')) === 'profil' || base.__kind === 'functionalProfile') {
        const profile = base.functionalProfile || base.profile;
        if (!record(profile)) { note(); continue; }
        const {assessments,dailyLife,wishExpression} = profile;
        result.functionalProfile = compact({assessments:Array.isArray(assessments)?assessments.filter(record):[],
          dailyLife:record(dailyLife)?dailyLife:{},wishExpression:record(wishExpression)?wishExpression:{}});
        continue;
      }
      // Der reguläre Import vergibt IDs und Belegungen für neue Objekte.
      // Für den Vergleich ausschließlich tatsächlich vorhandene Werte übernehmen.
      const source = rows[r].slice();
      if (raw) source[h.col('Technische Zusatzdaten (JSON)')] = JSON.stringify(base);
      const row = parseGoalDecisionPlanning([rows[h.start-1],source]).records[0];
      if (!row) { warn('Zuordnung für Zeile '+(r+1)+' fehlt.'); continue; }
      row.id = get('ID') || text(base.id);
      row.type = code({wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Prüfung'},
        get('Art') || base.type) || (norm(get('Art'))==='massnahme'?'measure':text(base.type));
      row.favorite = yesNo(get('Favorit')) ?? yesNo(base.favorite);
      row.targetDate = date(get('Zieldatum') || base.targetDate,true);
      row.reviewDate = date(get('Prüftermin / Wiedervorlage') || base.reviewDate,true);
      row.decision.decisionDate = date(get('Entscheidungsdatum') || base.decision?.decisionDate,true);
      for (const [k,label] of [['progress','Fortschritt (%)'],['confidence','Konfidenz']]) {
        const v = get(label) || text(base[k]);
        row[k] = v ? Number(v.replace(',','.')) : undefined;
        if (v && !Number.isFinite(row[k])) note();
      }
      for (const [k,label] of [['links','Schnellzugriffe (JSON)'],['linkedEntries','Verknüpfte Folgeeinträge (JSON)'],
        ['history','Änderungsverlauf (JSON)']]) {
        if (get(label)) {
          try {
            if (!Array.isArray(JSON.parse(get(label)))) throw Error();
          } catch { delete row[k]; note(); }
        }
      }
      result.records.push(row);
      if (row.id && yesNo(get('Für Berichte ausgewählt'))) result.reportSelections.push(row.id);
    }
    return result;
  }

  const split = value => text(value).split(';').map(text).filter(Boolean);
  function readProfile(rows, planning, {date,warn}) {
    const h = table(rows,'Bereich','Fähigkeiten und Ressourcen');
    if (!h) throw Error('Fähigkeiten und Alltag nicht erkannt.');
    const old = planning?.functionalProfile || {};
    const fp = {...old,assessments:[...old.assessments || []]};
    for (let r=h.start;r<rows.length;r++) {
      const row = rows[r];
      if (!filled(row)) break;
      const domain = code(window.__housingV255?.domainLabels || {},h.get(r,'Bereich'));
      if (!domain) { warn('Unbekannter Lebensbereich in Zeile '+(r+1)+'.'); continue; }
      const fields = h.fields(r,{resources:'Fähigkeiten und Ressourcen',impairments:'Beeinträchtigungen und Schwierigkeiten',source:'Quelle / Grundlage'});
      fields.assessedAt = date(h.cell(r,'Stand'),true);
      fields.reviewDate = date(h.cell(r,'Wiedervorlage am'),true);
      fields.linkedNeedIds = split(h.cell(r,'Verknüpfte Bedarfe')).map(title => {
        const found = planning?.records?.filter(row => row.type==='need' && norm(row.title)===norm(title));
        if (found?.length===1 && found[0].id) return found[0].id;
        warn('Bedarfsverknüpfung in Zeile '+(r+1)+' nicht eindeutig zuordenbar.');
      });
      const previous = fp.assessments.find(item => item.domain===domain);
      fields.active = yesNo(h.cell(r,'Einschätzung aktuell'));
      fields.includeInReports = yesNo(h.cell(r,'Für Berichte'));
      if (!previous && !compact({...fields,active:undefined,includeInReports:undefined}) &&
          fields.active !== false && fields.includeInReports !== false) continue;
      if (previous) Object.assign(previous,compact(fields));
      else fp.assessments.push({domain,...fields});
    }
    const common = {source:'Quelle / Grundlage',assessedAt:'Stand',reviewDate:'Wiedervorlage am',includeInReports:'Für Berichte'};
    const methods = {spoken:'gesprochen',simple_language:'einfache Sprache',writing:'schriftlich',gesture:'Gestik / Zeichen',
      device:'Kommunikationsgerät',third_party:'mit Unterstützung einer Person'};
    function section(key,title,labels) {
      const start = rows.findIndex(row => norm(row?.[0])===norm(title));
      if (start<0) return;
      const fields = {};
      for (let r=start+1;r<rows.length;r++) {
        const row = rows[r] || [];
        const k = code({...common,...labels},row[0]);
        if (!k) break;
        if (empty(row[1])) continue;
        if (k==='includeInReports') fields[k] = yesNo(row[1]);
        else if (k==='assessedAt' || k==='reviewDate') fields[k] = date(row[1],true);
        else if (k==='communicationMethods') fields[k] = split(row[1]).map(item => code(methods,item) || item);
        else if (k==='status' && /^(ja|nein|bedingt)$/.test(norm(row[1]))) fields[k] = norm(row[1]);
        else fields[k] = text(row[1]);
      }
      if (!old[key] && fields.includeInReports===true && !compact({...fields,includeInReports:undefined})) return;
      fp[key] = {...old[key],...compact(fields)};
    }
    section('dailyLife','Gestaltung der Alltagssituation',{summary:'Zusammenfassung des aktuellen Alltags',
      routine:'Tagesablauf und Routinen',household:'Haushaltsführung',selfCare:'Selbstversorgung',occupation:'Beschäftigung / Tagesstruktur',
      socialParticipation:'Soziale Teilhabe und Interessen',assistance:'Regelmäßige Unterstützung'});
    section('wishExpression','Wunschäußerung',{status:'Einschätzung',reason:'Begründung',support:'Erforderliche Unterstützung',
      communicationMethods:'Kommunikationswege'});
    return fp;
  }

  function readHousing(rows,{date,warn}) {
    const result = {};
    const sections = [
      ['housingSecurityEntries','Wohnsicherheit',{secured:'gesichert',at_risk:'gefährdet',temporary:'vorübergehend',unclear:'ungeklärt'}],
      ['accessibilityEntries','Barrierefreiheit',{accessible:'barrierefrei',partial:'teilweise barrierefrei',not_accessible:'nicht barrierefrei',unclear:'ungeklärt'}],
      ['currentProblemEntries','Aktuelle Probleme',{none:'keine',present:'vorhanden',unclear:'ungeklärt'}],
      ['supportEntries','Unterstützungsformen',{active:'aktiv',planned:'geplant',ended:'beendet',unknown:'ungeklärt'}]
    ];
    for (const [key,label,status] of sections) {
      const start = rows.findIndex(row => norm(row?.[0])===norm(label));
      if (start<0) continue;
      if (norm(rows[start+1]?.[0])!=='von' || norm(rows[start+1]?.[2])!=='status') {
        warn('Tabellenspalten zu „'+label+'“ fehlen.');
        continue;
      }
      result[key] = [];
      for (let r=start+2;r<rows.length;r++) {
        const row = rows[r];
        if (!filled(row) || sections.some(([,title])=>norm(row[0])===norm(title))) break;
        result[key].push({entryDate:date(row[0],true),endDate:date(row[1],true),status:code(status,row[2])||text(row[2]),
          details:text(row[3]),forms:split(row[4])});
      }
    }
    if (!Object.keys(result).length) throw Error('Wohnsituation nicht erkannt.');
    return result;
  }

  function readLife(rows,{date,warn}) {
    const flat = table(rows,'Art','Kategorie','Bezeichnung');
    if (!flat && !table(rows,'Bezeichnung','Zahlungsfrequenz')) throw Error('Lebensunterhalt nicht erkannt.');
    // Der bestehende Fachparser rechnet Excel-Seriennummern im Windows-
    // Datumssystem um. Abweichende Datumsbasis vor diesem Schritt auflösen.
    const source = flat ? rows.slice(flat.start-1) : rows;
    const col = flat ? 8 : 14;
    const life = parseLivelihood(source.map(row => {
      if (typeof row?.[col]!=='number') return row;
      const copy = row.slice();
      copy[col] = date(copy[col],true);
      return copy;
    }));
    for (const item of [...life.income,...life.expenses]) {
      for (const key of ['total','monthly']) if (!empty(item[key]) && !Number.isFinite(item[key])) {
        warn('Ungültiger Betrag ausgelassen.');
        delete item[key];
      }
      if (item.ratenzahlungBis) item.ratenzahlungBis = date(item.ratenzahlungBis,true);
    }
    return life;
  }

  // XLSX.sheet wandelt ein leeres <v/> sonst wie Number('') in 0 um.
  // Diese Sonderbehandlung gilt nur für die Vorschau, auch bei parallelem Import.
  async function comparisonRows(book,sheet,warn) {
    const local = Object.create(XLSX);
    local.xml = bytes => {
      const doc = XLSX.xml(bytes);
      if (doc.documentElement?.localName!=='worksheet' || XLSX.children(doc,'parsererror').length) throw Error();
      for (const cell of XLSX.children(doc,'c')) {
        const ref = cell.getAttribute('r') || '';
        if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/i.test(ref) || XLSX.row(ref)>1048576 || XLSX.col(ref)>16383) throw Error();
        const value = XLSX.children(cell,'v')[0];
        if (cell.getAttribute('t')==='e') {
          value?.remove();
          warn('Zellen mit Excel-Fehlerwerten wurden ausgelassen.');
        } else if (value && !value.textContent.trim()) value.remove();
      }
      return doc;
    };
    return local.sheet(book,sheet);
  }

  const sheets = [
    ['stammdaten',/stammdaten/], ['history',/betreuungsverlauf/], ['fristen',/fristen/],
    ['approvals',/genehmigung/], ['assets',/vermogensaufstellung/], ['livelihood',/lebensunterhalt/],
    ['handkasse',/kassenbuch|handkasse/], ['healthInfo',/gesundheit/], ['reporting',/berichterstattung/],
    ['goalDecisionPlanning',/bedarfe (und )?wille/], ['profile',/fahigkeiten (und )?alltag/], ['housing',/wohnen/]
  ];
  window.__readCaseExcelComparison = async function (files) {
    const list = Array.from(files || []);
    if (!list.length || list.length>2 || list.some(file=>!/\.(xlsx|xlsm)$/i.test(file?.name))) {
      throw Error('Bitte eine oder zwei Excel-Dateien (.xlsx oder .xlsm) auswählen.');
    }
    const books = {};
    for (const file of list) {
      let classified;
      try { classified = await classifyWorkbook(file); }
      catch { throw Error('Excel-Datei nicht lesbar. Bitte Format und Passwortschutz prüfen.'); }
      const kind = classified.isMaster ? 'master' : classified.isAddress ? 'address' : '';
      if (!kind) throw Error('Erwartet werden Stammdaten mit Betreuungsverlauf oder ein Adressverzeichnis.');
      if (classified.book.sheets.some(s=>/buro adressbuch|burostammdaten|betreuungsubersicht/.test(norm(s.name)))) {
        throw Error('Bitte die Arbeitsmappe eines einzelnen Falls auswählen. Büroübersichten sind ungeeignet.');
      }
      if (books[kind]) throw Error('Bitte höchstens eine Stammdatenmappe und ein Adressverzeichnis auswählen.');
      books[kind] = classified.book;
    }
    const warnings = new Set(), data = {};
    let contacts = [], documentationEntries = [];
    async function read(book, definitions) {
      if (!book) return;
      const selected = new Map();
      const metadata = XLSX.xml(await book.archive.read('xl/workbook.xml'));
      const date1904 = /^(1|true)$/i.test(XLSX.children(metadata,'workbookPr')[0]?.getAttribute('date1904'));
      for (const sheet of book.sheets) {
        const n = norm(sheet.name);
        if (n==='daten') continue;
        const key = definitions.find(([,pattern]) => pattern.test(n))?.[0];
        if (!key) { warnings.add('„'+sheet.name+'“ ist kein unterstütztes Fachblatt und wurde ausgelassen.'); continue; }
        if (selected.has(key)) throw Error('Mehrere gleichartige Fachblätter. Bitte die Excel-Datei prüfen.');
        selected.set(key,sheet);
      }
      // Vor dem Profil und den Wohnabschnitten müssen die zugehörigen
      // Stammdaten bzw. Bedarfe vorliegen, unabhängig von der Blattreihenfolge.
      for (const [key] of definitions) {
        const sheet = selected.get(key);
        if (!sheet) continue;
        const warn = msg => warnings.add('„'+sheet.name+'“ – '+msg);
        if (key==='reporting') { warn('Berichtsvorlagen und KI-Anweisungen bleiben unverändert.'); continue; }
        function date(value,iso=false) {
          if (empty(value)) return;
          const serial = typeof value==='number' ? Math.floor(value) : undefined;
          let day;
          if (serial!=null) {
            // Excel behandelt 1900 historisch als Schaltjahr. Die fiktive
            // Seriennummer 60 darf kein Geburtsdatum in der Akte erzeugen.
            if (serial>=0 && serial<2958466 && (date1904 || (serial>0 && serial!==60))) {
              const base = date1904 ? Date.UTC(1904,0,1) : Date.UTC(1899,11,serial<60?31:30);
              day = new Date(base + serial*86400000).toISOString().slice(0,10);
            }
          } else day = luExcelDate(value).replace(/^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z?$/,'$1');
          const stamp = Date.parse(day+'T00:00:00Z');
          if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10)!==day) {
            warn('Ungültige Datumsangabe ausgelassen.');
            return;
          }
          return iso ? day : fmtDEDate(day);
        }
        const ctx = {date,warn};
        try {
          const rows = await comparisonRows(book,sheet,warn);
          if (!rows.some(filled)) { warn('Blatt ist leer oder nicht lesbar.'); continue; }
          if (key==='stammdaten') Object.assign(data,readMaster(rows,ctx));
          else if (key==='contacts') contacts = readContacts(rows,ctx);
          else if (key==='history') documentationEntries = readHistory(rows,ctx);
          else if (key==='assets') data.assets = readAssets(rows,ctx);
          else if (key==='livelihood') data.livelihood = readLife(rows,ctx);
          else if (key==='healthInfo') data.healthInfo = readHealth(rows,ctx);
          else if (key==='goalDecisionPlanning') data.goalDecisionPlanning = readPlanning(rows,ctx);
          else if (key==='profile') {
            const profile = readProfile(rows,data.goalDecisionPlanning,ctx);
            data.goalDecisionPlanning = {...data.goalDecisionPlanning,functionalProfile:profile};
          } else if (key==='housing') data.accommodation = {...data.accommodation,...readHousing(rows,ctx)};
          else data[key] = readList(rows,key,ctx);
        } catch { warn('Blatt konnte nicht ausgewertet werden und wurde ausgelassen.'); }
      }
    }
    await read(books.master,sheets);
    await read(books.address,[['contacts',/adress/]]);
    return {stammdaten:compact(data)||{},contacts:compact(contacts)||[],documentationEntries:compact(documentationEntries)||[],
      hasMaster:!!books.master,hasAddress:!!books.address,warnings:[...warnings]};
  };
})();


