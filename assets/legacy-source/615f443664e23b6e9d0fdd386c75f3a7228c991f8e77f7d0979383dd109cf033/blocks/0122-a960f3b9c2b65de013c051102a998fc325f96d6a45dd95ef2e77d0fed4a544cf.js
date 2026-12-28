
(function(){
  let addressbookEditorState=null;

    function addressbookContactByKey(key){return (state.caseData.contacts||[]).find(c=>(c.key||phase5ContactKey(c))===key)||null}
  function addressbookColLettersToNumber(ref){let n=0;for(const ch of String(ref||'').toUpperCase().match(/[A-Z]+/)?.[0]||'A')n=n*26+ch.charCodeAt(0)-64;return n}
    function firstFreeRowInCategory(cat){
    // Nutzt den tatsächlich beim Einlesen erkannten Zeilenbereich (siehe detectAddressbookBlocks),
    // nicht die feste Vorlagen-Zeilennummer, damit nachträglich in Excel eingefügte Zeilen
    // innerhalb der Kategorie korrekt berücksichtigt werden.
    const block=typeof addressbookBlockForCategory==='function'?addressbookBlockForCategory(cat.id):null;
    const firstRow=block?.firstRow??cat.firstRow,lastRow=block?.lastRow??cat.lastRow;
    const used=new Set((state.caseData.contacts||[]).filter(c=>c._category===cat.id).map(c=>c._row));
    for(let r=firstRow;r<=lastRow;r++)if(!used.has(r))return r;
    return null;
  }
  // Fuer den CSV-Import der Adressbuch-Liste (eigene IIFE weiter oben) exponiert: importierte
  // Kontakte bekommen damit direkt eine gueltige Excel-Zielzeile ihrer (per Rolle erratenen)
  // Kategorie und sind so ohne weiteren Editor-Schritt Excel-rueckschreibbar.
  window.__abFirstFreeRowInCategory=firstFreeRowInCategory;

  // Online-Backup ("Fall als Backup ziehen" / "... als ZIP sichern"): Kontakte kommen aus
  // case_contacts (Phase 2.2) und tragen _row/_category-Werte, die noch vom urspruenglichen
  // Import (einer ganz anderen Excel-Datei) stammen. Beim Schreiben in die frisch geladene leere
  // Vorlage (parsedAddressArchive, siehe loadBlankTemplatesIntoArchives) wuerden mehrere Kontakte
  // ohne Neuzuordnung auf dieselbe Zielzeile ihrer Kategorie treffen und sich beim Schreiben
  // gegenseitig ueberschreiben (phase4SetCell schreibt zeilenbasiert). Vergibt daher fuer jeden
  // aktuell geladenen Kontakt eine frische, kollisionsfreie Zeile innerhalb seiner Kategorie,
  // relativ zum gerade geladenen (leeren) Adressverzeichnis-Archiv, und markiert ihn zum
  // Schreiben. Kontakte ohne (mehr) gueltige Kategorie werden uebersprungen.
  function addressbookReflowAllForBlankTemplate(){
    const usedByCategory={};
    for(const c of state.caseData.contacts||[]){
      const cat=addressbookCategoryById(c._category);
      if(!cat)continue;
      const block=typeof addressbookBlockForCategory==='function'?addressbookBlockForCategory(cat.id):null;
      const firstRow=block?.firstRow??cat.firstRow,lastRow=block?.lastRow??cat.lastRow;
      const used=usedByCategory[cat.id]=usedByCategory[cat.id]||new Set();
      let row=null;
      for(let r=firstRow;r<=lastRow;r++){if(!used.has(r)){row=r;break}}
      if(row==null)continue;
      used.add(row);
      c._row=row;
      c._pendingWrite=true;
    }
  }
  window.addressbookReflowAllForBlankTemplate=addressbookReflowAllForBlankTemplate;

  window.openAddressbookContactEditor=function(key,initial){
    if(!parsedAddressArchive?.archive){toast('Bitte das Adressverzeichnis zunächst (erneut) einlesen, um Kontakte bearbeiten und exportieren zu können.');return false}
    let contact=null,category='',mode='new';
    if(key){
      contact=addressbookContactByKey(key);
      if(!contact){toast('Kontakt wurde nicht gefunden.');return false}
      // Fehlende/ungültige Excel-Zuordnung beim Öffnen nachziehen statt blockieren: Posteingang-
      // Kontakte und ältere Importe haben oft keinen _row bzw. eine freie Kategorie-Bezeichnung
      // statt einer gültigen Kategorie-ID. Auf eine echte Kategorie normalisieren (über die Rolle
      // erraten, sonst erste Kategorie) und eine freie Zeile zuweisen, damit ALLE Kontakte
      // (auch die vom Posteingang angelegten) bearbeitbar sind – online wie lokal.
      let catObj=contact._category?addressbookCategoryById(contact._category):null;
      if(!catObj){
        let guess='';
        try{if(typeof roleToCat==='function')guess=roleToCat(contact.role||contact._category||'')||'';}catch(_e){}
        catObj=guess?addressbookCategoryById(guess):null;
        if(!catObj&&typeof ADDRESSBOOK_CATEGORIES!=='undefined'&&ADDRESSBOOK_CATEGORIES[0])catObj=ADDRESSBOOK_CATEGORIES[0];
        if(catObj)contact._category=catObj.id;
      }
      if(catObj&&!contact._row){const r=firstFreeRowInCategory(catObj);if(r!=null)contact._row=r;}
      if(!contact._category){toast('Für diesen Kontakt konnte keine Kategorie ermittelt werden. Bitte das Adressverzeichnis erneut einlesen.');return false}
      category=contact._category;mode='edit';
    }
    const prefill=initial&&typeof initial==='object'?{...initial}:{};
    const linkedMeta=prefill._gdpLinkedMeta||null;
    delete prefill._gdpLinkedMeta;
    addressbookEditorState={
      mode,key,
      category:contact?category:String(prefill.category||''),
      form:contact?{...contact}:prefill,
      linkedMeta
    };
    document.getElementById('modalTitle').textContent=mode==='edit'?'Kontakt bearbeiten':'Neuer Kontakt';
    document.getElementById('modalBody').innerHTML=addressbookEditorHTML();
    // Nutzerwunsch: Speichern/Abbrechen/Schließen im Kontakt-Editor sollen NICHT das ganze Adressbuch
    // schließen, sondern zur Liste zurückkehren. Über das bestehende __baBack-Muster (siehe closeModal-
    // Wrapper): closeModal() ruft dann statt „Modal ausblenden" die Adressbuch-Liste erneut auf.
    window.__baBack=function(){try{if(window.showImportedAddressbook)window.showImportedAddressbook();}catch(_e){}};
    document.getElementById('modal').classList.remove('hidden');
    window.__mobileUI?.adoptContactForm();
    return true;
  };

  window.__abModernCategories=()=>ADDRESSBOOK_CATEGORIES.map(c=>({id:c.id,label:c.label}));
  window.__abModernSetupCombos=function(category){const cat=addressbookCategoryById(category)||ADDRESSBOOK_CATEGORIES.find(c=>c.id==='soziales');
    if(cat&&window.__finComboData){
      const clean=a=>(a||[]).filter(v=>v!=null&&v!=='');
      // v162 Vorrangregel (wie stammdatenSyncFinCombo): büroweit gepflegte Listen nicht überschreiben.
      const R162=window.__suggestionRegistry;
      const darf162=k=>!(R162&&typeof R162.mayOverwrite==='function')||R162.mayOverwrite(k);
      const reg=(k,vals)=>{if(!darf162('ab_'+k))return;const v=clean(vals);window.__finComboData['ab_'+k]=v.length?[['',v]]:[];};
      reg('status',cat.status);reg('role',cat.rolle);reg('salutation',cat.anrede);
      reg('title',ADDRESSBOOK_TITEL);reg('houseLetter',ADDRESSBOOK_HAUSBUCHSTABE);reg('mobileArea',ADDRESSBOOK_MOBILVORWAHL);
      reg('phoneArea',ADDRESSBOOK_FESTNETZVORWAHL);reg('faxArea',ADDRESSBOOK_FESTNETZVORWAHL);
      const sug=window.__stammdatenSuggestions||{};reg('plz',sug.plz);reg('ort',sug.ort);
    }
  };
  function addressbookEditorHTML(){
    const s=addressbookEditorState,cat=addressbookCategoryById(s.category),f=s.form||{};
    // fincombo-Datenvorschläge registrieren (Status/Rolle/Anrede kategorieabhängig; Titel/Zusatz/Vorwahl-
    // Mobil statisch; PLZ/Ort aus den Stammdaten-Wertelisten). Ersetzt die bisherigen <select>-Dropdowns.
    window.__abModernSetupCombos(s.category);
    const categorySelect=s.mode==='new'
      ?`<div class="wide"><label>Kategorie</label><select id="abCategory" onchange="addressbookEditorCategoryChanged(this.value)"><option value="">Bitte wählen …</option>${ADDRESSBOOK_CATEGORIES.map(c=>`<option value="${c.id}" ${c.id===s.category?'selected':''}>${esc(c.label)}</option>`).join('')}</select></div>`
      :`<div class="wide"><label>Kategorie</label><input value="${escAttr(cat?.label||'')}" disabled></div>`;
    if(!cat){
      return `<div class="addressbook-editor-grid">${categorySelect}<div class="addressbook-editor-note">Bitte zunächst eine Kategorie wählen. Die verfügbaren Rollen-, Status- und Anredewerte richten sich nach der gewählten Kategorie, damit die Vorgaben aus der Excel-Datei erhalten bleiben.</div></div><div class="button-row"><button class="btn secondary" onclick="closeModal()">Abbrechen</button></div>`;
    }
    return `<div class="addressbook-editor-grid">
      ${categorySelect}
      <div class="addressbook-editor-section">Grunddaten</div>
      <div><label>Status</label><input id="abStatus" data-combo="ab_status" autocomplete="off" value="${escAttr(f.status||'')}"></div>
      <div><label>Rolle</label><input id="abRole" data-combo="ab_role" autocomplete="off" value="${escAttr(f.role||'')}"></div>
      <div><label>Anrede</label><input id="abSalutation" data-combo="ab_salutation" autocomplete="off" value="${escAttr(f.salutation||'')}"></div>
      <div><label>Titel</label><input id="abTitle" data-combo="ab_title" autocomplete="off" value="${escAttr(f.title||'')}"></div>
      <div><label>Vorname</label><input id="abFirstName" value="${escAttr(f.firstName||'')}"></div>
      <div><label>Nachname</label><input id="abLastName" value="${escAttr(f.lastName||'')}"></div>
      <div class="wide"><label>Institution</label><input id="abInstitution" data-combo="sd_institution" autocomplete="off" value="${escAttr(f.institution||'')}"></div>
      <div class="addressbook-editor-section">Anschrift</div>
      <div><label>Straße</label><input id="abStreet" value="${escAttr(f.street||'')}"></div>
      <div style="display:grid;grid-template-columns:1fr 90px;gap:8px"><div><label>Hausnummer</label><input id="abHouse" data-combo="sd_hausnummer" autocomplete="off" value="${escAttr(f.house||'')}"></div><div><label>Zusatz</label><input id="abHouseLetter" data-combo="ab_houseLetter" autocomplete="off" value="${escAttr(f.houseLetter||'')}"></div></div>
      <div><label>PLZ</label><input id="abPostal" data-combo="ab_plz" autocomplete="off" value="${escAttr(f.postal||'')}"></div>
      <div><label>Ort</label><input id="abCity" data-combo="ab_ort" autocomplete="off" value="${escAttr(f.city||'')}"></div>
      <div><label>Postfach</label><input id="abPostbox" value="${escAttr(f.postbox||'')}"></div>
      <div class="addressbook-editor-section">Kontakt</div>
      <div style="display:grid;grid-template-columns:110px 1fr;gap:8px"><div><label>Vorwahl</label><input id="abPhoneArea" data-combo="ab_phoneArea" autocomplete="off" value="${escAttr(f.phoneArea||'')}"></div><div><label>Telefon</label><input id="abPhoneNumber" value="${escAttr(f.phoneNumber||'')}"></div></div>
      <div style="display:grid;grid-template-columns:110px 1fr;gap:8px"><div><label>Vorwahl Mobil</label><input id="abMobileArea" data-combo="ab_mobileArea" autocomplete="off" value="${escAttr(f.mobileArea||'')}"></div><div><label>Mobil</label><input id="abMobileNumber" value="${escAttr(f.mobileNumber||'')}"></div></div>
      <div><label>E-Mail</label><input id="abEmail" type="email" value="${escAttr(f.email||'')}"></div>
      <div style="display:grid;grid-template-columns:110px 1fr;gap:8px"><div><label>Vorwahl Fax</label><input id="abFaxArea" data-combo="ab_faxArea" autocomplete="off" value="${escAttr(f.faxArea||'')}"></div><div><label>Fax</label><input id="abFaxNumber" value="${escAttr(f.faxNumber||'')}"></div></div>
      <div class="addressbook-editor-section">Referenzen</div>
      <div><label>Aktenzeichen</label><input id="abFileNumber" value="${escAttr(f.fileNumber||'')}"></div>
      <div><label>Vorgangsnummer</label><input id="abProcessNumber" value="${escAttr(f.processNumber||'')}"></div>
      <div><label>Bankverbindung (IBAN)</label><input id="abIban" value="${escAttr(f.iban||'')}"></div>
      <div><label>Bankverbindung (BIC)</label><input id="abBic" value="${escAttr(f.bic||'')}"></div>
      <div class="wide"><label>Bankname</label><input id="abBankName" value="${escAttr(f.bankName||'')}"></div>
      <div class="addressbook-editor-note wide">Bezug zur betreuten Person und zum Betreuungsgericht wird automatisch aus den aktuellen Stammdaten übernommen.</div>
    </div>
    <div class="button-row doc-info-actions"><button class="btn secondary" onclick="closeModal()">Abbrechen</button><button class="btn" onclick="saveAddressbookContact()">Speichern</button></div>`;
  }

  window.addressbookEditorCategoryChanged=function(value){
    const mobile=document.documentElement.classList.contains('mobile-online-active');
    const typed=mobile?[...document.querySelectorAll('.mobile-contact-form input[id]')].map(el=>[el.id,el.value]):[];
    addressbookEditorState.category=value;
    document.getElementById('modalBody').innerHTML=addressbookEditorHTML();
    for(const [id,value] of typed){const el=document.getElementById(id);if(el)el.value=value}
    window.__mobileUI?.adoptContactForm();
  };

  /* Kopfloser Kontakt-Schreibweg fuer den Schnelldialog der Falluebersicht (2026-07-26).
     Pflichtfelder wie im Vollformular: Institution ODER Nachname. _category/_row/key muessen mit,
     sonst ist der Kontakt spaeter weder bearbeitbar noch exportierbar. firstFreeRowInCategory
     erwartet das KATEGORIE-OBJEKT (nicht die id) - siehe saveAddressbookContact. */
  window.__abQuickCreateContact=async function(caseId,rec){
    const r=Object.assign({},rec||{});
    if(!String(r.lastName||'').trim()&&!String(r.institution||'').trim())throw new Error('Bitte Nachname oder Institution angeben.');
    const cat=addressbookCategoryById(String(r._category||''));
    if(!cat)throw new Error('Bitte eine Kategorie wählen.');
    r._category=cat.id;
    if(!r.status)r.status=(cat.status&&cat.status[0])||'';
    if(!r._row){
      const row=firstFreeRowInCategory(cat);
      if(!row)throw new Error('In der Kategorie „'+cat.label+'“ sind alle vorgesehenen Zeilen belegt.');
      r._row=row;
    }
    r.phone=r.phone||'';r.mobile=r.mobile||'';r.fax=r.fax||'';
    r.key=phase5ContactKey(r);
    const jetzt=new Date().toISOString();
    r.createdAt=jetzt;r.updatedAt=jetzt;
    if(window.__appMode==='online'&&caseId){
      const res=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/contacts',
        {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:r})});
      if(!res.ok){let m='Kontakt konnte nicht gespeichert werden.';try{m=(await res.json()).error||m}catch(_e){}throw new Error(m)}
      const out=await res.json();if(out&&out.id)r.id=out.id;
    }
    const aktiv=typeof window.caseIdentityOf==='function'?String(window.caseIdentityOf(state)||''):'';
    const aktivSrv=String(window.__activeServerCaseId||'');
    if(String(caseId)===aktiv||String(caseId)===aktivSrv){
      const cd=state.caseData||(state.caseData={});
      cd.contacts=Array.isArray(cd.contacts)?cd.contacts:[];
      cd.contacts.push(r);
      if(typeof deriveCaseData==='function')deriveCaseData();
      if(typeof saveState==='function')saveState();
    }
    return r;
  };
  window.saveAddressbookContact=function(){
    const s=addressbookEditorState,cat=addressbookCategoryById(s.category);
    if(!cat){toast('Bitte eine Kategorie wählen.');return}
    const val=id=>document.getElementById(id)?.value.trim()||'';
    const firstName=val('abFirstName'),lastName=val('abLastName'),institution=val('abInstitution');
    if(!institution&&!lastName){toast('Bitte mindestens Institution oder Nachname angeben.');return}
    let row=s.mode==='edit'?s.form._row:firstFreeRowInCategory(cat);
    if(!row){toast(`In der Kategorie „${cat.label}“ sind alle vorgesehenen Zeilen belegt. Bitte in der Excel-Datei zusätzliche Zeilen ergänzen.`);return}

    const person=state.caseData.person||{},care=state.caseData.care||{},orig=s.mode==='edit'?s.form:{};
    const changedAt=new Date().toISOString();
    const rec={
      ...orig,
      status:val('abStatus')||cat.status[0],role:val('abRole'),salutation:val('abSalutation'),title:val('abTitle'),
      firstName,lastName,institution,
      street:val('abStreet'),house:val('abHouse'),houseLetter:val('abHouseLetter'),
      postal:val('abPostal'),city:val('abCity'),postbox:val('abPostbox'),
      phoneArea:val('abPhoneArea'),phoneNumber:val('abPhoneNumber'),
      mobileArea:val('abMobileArea'),mobileNumber:val('abMobileNumber'),
      email:val('abEmail'),
      faxArea:val('abFaxArea'),faxNumber:val('abFaxNumber'),
      fileNumber:val('abFileNumber'),processNumber:val('abProcessNumber'),
      iban:val('abIban'),bic:val('abBic'),bankName:val('abBankName'),
      clientFirstName:orig.clientFirstName??(person.firstName||''),clientLastName:orig.clientLastName??(person.lastName||''),
      clientStreet:orig.clientStreet??(person.street||''),clientHouse:orig.clientHouse??(person.house||''),clientHouseLetter:orig.clientHouseLetter??(person.houseLetter||''),
      clientPostal:orig.clientPostal??(person.postal||''),clientCity:orig.clientCity??(person.city||''),clientBirthDate:orig.clientBirthDate??(person.birthDate||''),
      courtNameRef:orig.courtNameRef??(care.courtName||''),courtFileNumberRef:orig.courtFileNumberRef??(care.fileNumber||''),
      _row:row,_category:cat.id,_pendingWrite:true,
      createdAt:orig.createdAt||orig.created_at||changedAt,
      updatedAt:s.mode==='edit'?changedAt:(orig.updatedAt||orig.updated_at||''),
      // id: server-vergebene ID fuer den Online-Modus (Phase 2.2) - beim Bearbeiten von der
      // bisherigen Eintragung uebernehmen, sonst geht sie verloren (rec ist ein komplett neues
      // Objekt, siehe gleiches Muster bei row/_row oben und zuvor bei documentationEntries).
      id:orig.id
    };
    rec.phone=[rec.phoneArea,rec.phoneNumber].filter(Boolean).join('/');
    rec.mobile=[rec.mobileArea,rec.mobileNumber].filter(Boolean).join('/');
    rec.fax=[rec.faxArea,rec.faxNumber].filter(Boolean).join('/');
    rec.key=phase5ContactKey(rec);

    const list=state.caseData.contacts=state.caseData.contacts||[];
    if(s.mode==='edit'){
      const idx=list.findIndex(c=>(c.key||phase5ContactKey(c))===s.key);
      if(idx>=0)list.splice(idx,1,rec);else list.push(rec);
    }else list.push(rec);
    deriveCaseData();
    saveState();
    if(s.linkedMeta&&typeof window.__goalDecisionPlanningLinkedActionSaved==='function'){
      window.__goalDecisionPlanningLinkedActionSaved(s.linkedMeta,{
        id:rec.id||rec.key,
        title:rec.institution||[rec.firstName,rec.lastName].filter(Boolean).join(' ')
      });
    }
    toast(s.mode==='edit'?'Kontakt wurde aktualisiert.':(window.__wieOnline()?'Kontakt wurde hinzugefügt.':'Kontakt wurde hinzugefügt. Für die dauerhafte Speicherung bitte „Adressbuch als Excel herunterladen“ verwenden.'));
    window.__mobileUI?.acceptContactForm();
    closeModal();
    if(typeof showImportedAddressbook==='function')showImportedAddressbook();
    if(typeof phase5UpdateAddressButtons==='function')phase5UpdateAddressButtons();
  };

  window.addressbookDownloadUpdated=async function(){
    try{
      if(!parsedAddressArchive?.archive){toast('Bitte das Adressverzeichnis zunächst erneut einlesen.');return}
      const sh=parsedAddressArchive.sheets.find(x=>norm(x.name).includes('adress'));
      if(!sh?.path)throw new Error('Adress-Tabellenblatt wurde nicht gefunden.');
      // Jedem Kontakt eine stabile ID geben (für die ID-Spalte AJ und eindeutige Zusammenführungen).
      if(typeof window.__abEnsureContactIds==='function')window.__abEnsureContactIds();
      const source=await parsedAddressArchive.archive.read(sh.path);
      if(!source)throw new Error('Tabellenblatt konnte nicht gelesen werden.');
      const xml0=new TextDecoder().decode(source);
      const iOpen=xml0.indexOf('<sheetData');
      const iOpenEnd=iOpen>=0?xml0.indexOf('>',iOpen)+1:-1;
      const iClose=xml0.indexOf('</sheetData>');
      if(iOpen<0||iClose<0)throw new Error('sheetData im Adressverzeichnis nicht gefunden.');
      let pre=xml0.slice(0,iOpenEnd);            // enthält bereits „<sheetData …>"
      const sd=xml0.slice(iOpenEnd,iClose);      // bisherige Zeilen (nur Prototyp-Quelle)
      let post=xml0.slice(iClose);               // beginnt mit „</sheetData>"

      /* Prototyp-Zeilen aus der Vorlage lesen (Kopfzeile, Slot-Stilkarte, je-Kategorie-Stile). */
      const rowXml=(n)=>{let m=sd.match(new RegExp('<row r="'+n+'"[^>]*>[\\s\\S]*?</row>'));if(m)return m[0];m=sd.match(new RegExp('<row r="'+n+'"[^>]*/>'));return m?m[0]:'';};
      const cat0=ADDRESSBOOK_CATEGORIES[0];
      const protoSlot=rowXml(cat0.firstRow);
      const slotStyle={};protoSlot.replace(/<c r="([A-Z]+)\d+"(?:\s+s="(\d+)")?[^>]*?\/?>/g,(m,col,s)=>{slotStyle[col]=(s==null?'5':s);return m;});
      // Kategorie-Kopfzeilen-Stile variieren je Block → aus der jeweiligen Vorlagenzeile lesen.
      const styleA=(n)=>{const m=rowXml(n).match(/<c r="A\d+"\s+s="(\d+)"/);return m?m[1]:'22';};
      const styleFill=(n)=>{const m=rowXml(n).match(/<c r="B\d+"\s+s="(\d+)"/);return m?m[1]:'20';};
      // Kopfzeile (Zeile 1) übernehmen; ID-Spalte AJ ergänzen, falls die Vorlage sie noch nicht führt.
      let headerRowXml=rowXml(1)||'<row r="1" spans="1:51"/>';
      headerRowXml=headerRowXml.replace(/spans="[^"]*"/,'spans="1:51"');
      if(!/r="AJ1"/.test(headerRowXml))headerRowXml=headerRowXml.replace('</row>','<c r="AJ1" s="1" t="inlineStr"><is><t xml:space="preserve">ID</t></is></c></row>');

      if(/\/>$/.test(headerRowXml))headerRowXml=headerRowXml.replace(/\/>$/, '></row>');
      for(const [key,col,label] of ADDRESSBOOK_EXTRA_COLUMNS)if(!headerRowXml.includes('r="'+col+'1"'))headerRowXml=headerRowXml.replace('</row>','<c r="'+col+'1" s="1" t="inlineStr"><is><t>'+label+'</t></is></c></row>');

      /* Kontakte den Kategorien zuordnen: Rolle → bestehende Kategorie (_category) → „Soziales". */
      /* Nutzerbefund 2026-07-21: der doppelt angezeigte Kontakt landete auch doppelt in DIESER Datei.
         Die Ursache sitzt im Echtzeit-Echo und ist dort behoben; hier steht die Entdoppelung als
         Sicherheitsnetz, weil eine ausgelieferte Excel keine Dublette enthalten darf. Entfernt nur
         Eintraege mit GLEICHER Datensatz-ID (= derselbe DB-Satz), nie namensgleiche Kontakte. */
      let contacts=(state.caseData.contacts||[]).filter(c=>c&&!c.__merged);
      if(typeof window.__abDedupeContactsById==='function')contacts=window.__abDedupeContactsById(contacts);
      const roleToCat={};ADDRESSBOOK_CATEGORIES.forEach(cat=>(cat.rolle||[]).forEach(r=>{const k=norm(r);if(k&&!(k in roleToCat))roleToCat[k]=cat.id;}));
      const byCat={};ADDRESSBOOK_CATEGORIES.forEach(cat=>byCat[cat.id]=[]);
      const DEF='soziales';
      contacts.forEach(c=>{let cid=roleToCat[norm(c.role||'')];if(!cid||byCat[cid]===undefined)cid=(c._category&&byCat[c._category]!==undefined)?c._category:DEF;byCat[cid].push(c);});

      /* Zell-/Wert-Hilfen. Telefon/Mobil/Fax bevorzugt granular; sonst kombiniertes Feld splitten
         (z. B. vCard-Import speichert nur „Vorwahl/Nummer"). */
      const colToField={};Object.entries(ADDRESSBOOK_COLUMNS).forEach(([f,col])=>colToField[col]=f);
      const ALLCOLS=Object.values(ADDRESSBOOK_COLUMNS);
      const xesc=(s)=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const splitPhone=(area,number,combined)=>{if((area!=null&&area!=='')||(number!=null&&number!==''))return [area||'',number||''];const s=String(combined==null?'':combined).trim();if(!s)return ['',''];const i=s.indexOf('/');if(i>=0)return [s.slice(0,i).trim(),s.slice(i+1).trim()];const m=s.match(/^(\+?\d{2,5})[\s.\-]+(.+)$/);if(m)return [m[1],m[2].trim()];return ['',s];};
      const colValue=(c,field)=>{
        const v=c[field];if(v!=null&&v!=='')return typeof v==='object'?JSON.stringify(v):v;
        const personFields={clientFirstName:'firstName',clientLastName:'lastName',clientStreet:'street',clientHouse:'house',clientHouseLetter:'houseLetter',clientPostal:'postal',clientCity:'city',clientBirthDate:'birthDate'};
        if(personFields[field])return state.caseData.person?.[personFields[field]]||'';
        if(field==='courtNameRef')return state.caseData.care?.courtName||'';
        if(field==='courtFileNumberRef')return state.caseData.care?.fileNumber||'';
        if(field==='phoneArea'||field==='phoneNumber'){const p=splitPhone(c.phoneArea,c.phoneNumber,c.phone);return field==='phoneArea'?p[0]:p[1];}
        if(field==='mobileArea'||field==='mobileNumber'){const p=splitPhone(c.mobileArea,c.mobileNumber,c.mobile);return field==='mobileArea'?p[0]:p[1];}
        if(field==='faxArea'||field==='faxNumber'){const p=splitPhone(c.faxArea,c.faxNumber,c.fax);return field==='faxArea'?p[0]:p[1];}
        return '';
      };
      const cellXml=(col,row,val,style)=>{const s=(style!=null&&style!=='')?` s="${style}"`:'';if(val==null||val==='')return `<c r="${col}${row}"${s}/>`;return `<c r="${col}${row}"${s} t="inlineStr"><is><t xml:space="preserve">${xesc(val)}</t></is></c>`;};

      /* Blatt neu aufbauen: Kopfzeile + je Kategorie graue Kopfzeile (volle Breite A:BD) + alle
         Kontakte dieser Kategorie. Blockgröße = max(Original-Slots, Kontaktanzahl) → wächst nur bei
         Überlauf, behält sonst das Original-Layout (Empfehlung A). */
      const rows=[headerRowXml];let rn=1;
      const merges=[];const ranges=[];
      ADDRESSBOOK_CATEGORIES.forEach(cat=>{
        rn++;const hR=rn;const lblS=styleA(cat.headerRow),fS=styleFill(cat.headerRow);
        const fill=ALLCOLS.slice(1).map(col=>`<c r="${col}${hR}" s="${fS}"/>`).join('');
        rows.push(`<row r="${hR}" spans="1:51"><c r="A${hR}" s="${lblS}" t="inlineStr"><is><t xml:space="preserve">${xesc(cat.label)}</t></is></c>${fill}</row>`);
        merges.push(`A${hR}:BD${hR}`);
        const list=byCat[cat.id]||[];
        const nSlots=Math.max((cat.lastRow-cat.firstRow+1),list.length);
        const first=hR+1;
        for(let i=0;i<nSlots;i++){rn++;const c=list[i];
          const cells=ALLCOLS.map(col=>{const st=slotStyle[col]!==undefined?slotStyle[col]:'5';const field=colToField[col];const val=c?(field==='id'?(c.id||''):colValue(c,field)):'';return cellXml(col,rn,val,st);}).join('');
          rows.push(`<row r="${rn}" spans="1:51">${cells}</row>`);
        }
        ranges.push({first,last:rn,header:hR,origFirst:cat.firstRow,origLast:cat.lastRow,origHeader:cat.headerRow});
      });
      // Abschließende leere Sammelzeile (entspricht Original R139; hält u. a. den A139-Validierungsbezug).
      rn++;const footR=rn;const flbl=styleA(139),ffill=styleFill(139);
      const footFill=ALLCOLS.slice(1).map(col=>`<c r="${col}${footR}" s="${ffill}"/>`).join('');
      rows.push(`<row r="${footR}" spans="1:51"><c r="A${footR}" s="${flbl}"/>${footFill}</row>`);
      merges.push(`A${footR}:BD${footR}`);
      ranges.push({first:footR,last:footR,header:footR,origFirst:139,origLast:139,origHeader:139});
      const lastRow=footR;

      // mergeCells auf volle Breite A:BD neu setzen (behebt den früheren A:AI-Fehler).
      post=post.replace(/<mergeCells[\s\S]*?<\/mergeCells>/,`<mergeCells count="${merges.length}">${merges.map(r=>`<mergeCell ref="${r}"/>`).join('')}</mergeCells>`);
      // Datenvalidierungen (x14) mitziehen. Die Vorlagen-Bereiche sind Teilbereiche einer Kategorie
      // (z. B. „C9:C21" statt „C3:C21", Fußzeile „A139"). Jeden Teilbereich der ihn enthaltenden
      // Kategorie zuordnen und Start-/End-Abstand erhalten, damit gewachsene Zeilen mit abgedeckt werden.
      post=post.replace(/<xm:sqref>([\s\S]*?)<\/xm:sqref>/g,(m,bodyS)=>{
        const parts=bodyS.trim().split(/\s+/).map(part=>{
          const mm=part.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);if(!mm)return part;
          const c1=mm[1],sr=+mm[2],c2=mm[3]||mm[1],er=mm[4]?+mm[4]:sr;
          const rg=ranges.find(r=>sr>=r.origFirst&&er<=r.origLast);
          if(!rg)return part;
          const ns=rg.first+(sr-rg.origFirst),ne=rg.last-(rg.origLast-er);
          return mm[4]?`${c1}${ns}:${c2}${ne}`:`${c1}${ns}`;
        });
        return `<xm:sqref>${parts.join(' ')}</xm:sqref>`;
      });
      pre=pre.replace(/<dimension ref="[^"]*"\/>/,`<dimension ref="A1:BD${lastRow}"/>`);

      const outXml=pre+rows.join('')+post;
      const replacements=new Map([[sh.path,new TextEncoder().encode(outXml)]]),entries=[];
      for(const name of Object.keys(parsedAddressArchive.archive.entries)){const data=replacements.get(name)||await parsedAddressArchive.archive.read(name);if(data)entries.push({name,data})}
      const zip=phase4ZipStore(entries),filename=`${fileTimestamp()} ${fileNamePerson()} Adressverzeichnis.xlsx`;
      const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');
      a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
      (state.caseData.contacts||[]).forEach(c=>{if(c)delete c._pendingWrite});
      saveState();
      toast(`Adressverzeichnis mit ${contacts.length} Kontakt(en) erstellt.`);
    }catch(e){console.error(e);toast('Adressbuch-Export fehlgeschlagen: '+(e.message||e))}
  };

  /* Sidebar-Button "Adressverzeichnis-Excel aktualisieren" mit derselben Rot/Grün-Statusanzeige
     wie "Stammdaten-Excel aktualisieren", plus Einbindung in die Schließen-Sicherung. */
  function addressbookPendingExcelCount(){try{return (state.caseData?.contacts||[]).filter(c=>c?._pendingWrite).length}catch(_e){return 0}}
  function addressbookSetButtonState(button,stateName,label){
    if(!button)return;
    button.classList.remove('sync-status-red','sync-status-green','sync-status-neutral');
    button.classList.add('sync-status-'+stateName);
    const mark=stateName==='red'?'!':stateName==='green'?'✓':'•';
    button.innerHTML=`<span>${label}</span><span class="sync-mark">${mark}</span>`;
  }
  window.addressbookUpdateSyncIndicators=function(){
    const pending=addressbookPendingExcelCount();
    const stateName=pending?'red':(parsedAddressArchive?'green':'neutral');
    document.querySelectorAll('[data-addressbook-excel-sync]').forEach(b=>addressbookSetButtonState(b,stateName,'Adressverzeichnis (Excel)'));
  };
  function addressbookInstallSyncButton(){
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      let b=box.querySelector('[data-addressbook-excel-sync]');
      if(!b){
        b=document.createElement('button');
        b.type='button';b.dataset.addressbookExcelSync='1';b.onclick=()=>addressbookDownloadUpdated();
      }
      // Gehört in das Sicherung-Sammelmenü, direkt hinter "Stammdaten-Excel aktualisieren".
      // Bei jedem Aufruf neu einsortieren, da die Installationsreihenfolge der verschiedenen
      // Sidebar-Erweiterungen variiert.
      const body=box.querySelector('.backup-status-body');
      const masterBtn=body?.querySelector('[data-v96-excel-sync]');
      if(masterBtn)masterBtn.insertAdjacentElement('afterend',b);
      else if(body)body.appendChild(b);
      else if(!b.isConnected)box.appendChild(b);
    });
    addressbookUpdateSyncIndicators();
  }
  const oldPhase5UpdateButtons=window.phase5UpdateAddressButtons;
  if(typeof oldPhase5UpdateButtons==='function'){
    window.phase5UpdateAddressButtons=function(){const r=oldPhase5UpdateButtons.apply(this,arguments);addressbookInstallSyncButton();return r};
  }
  const oldSaveStateV160=window.saveState;
  window.saveState=function(){const r=oldSaveStateV160.apply(this,arguments);queueMicrotask(addressbookUpdateSyncIndicators);queueMicrotask(()=>window.updateBackupStatusIndicator?.());return r};
  try{saveState=window.saveState}catch(_e){}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',addressbookInstallSyncButton);else addressbookInstallSyncButton();
  setTimeout(addressbookInstallSyncButton,250);
  setTimeout(addressbookInstallSyncButton,800);
  setTimeout(addressbookInstallSyncButton,2000);
  const oldEnterWorkspaceV160=window.enterWorkspace;
  if(typeof oldEnterWorkspaceV160==='function'){
    window.enterWorkspace=function(){const r=oldEnterWorkspaceV160.apply(this,arguments);addressbookInstallSyncButton();return r};
    try{enterWorkspace=window.enterWorkspace}catch(_e){}
  }

  /* Sammelmenü "Sicherung": fasst JSON-Datensicherung, Stammdaten-Excel und Adressverzeichnis-Excel
     in einem Dropdown zusammen (wie bei der KI-Direktverbindung) und bietet einen gemeinsamen
     ZIP-Download aller drei Sicherungen an. */
  window.updateBackupStatusIndicator=function(){
    if(typeof window.__runtimeMode==='function'&&window.__runtimeMode()==='online')return;
    const status=typeof window.v15772ClosingStatus==='function'?window.v15772ClosingStatus():null;
    const ok=!!status?.safe;
    document.querySelectorAll('[data-backup-status]').forEach(el=>{
      el.className=`ai-status-indicator ${ok?'verified':'error'}`;
      el.textContent=ok?'✓':'!';
      el.title=ok?'Alle Sicherungen sind aktuell.':'Es liegen nicht gesicherte Änderungen vor (JSON-Datensicherung, Stammdaten-Excel oder Adressverzeichnis-Excel).';
    });
  };
  setTimeout(()=>window.updateBackupStatusIndicator(),300);
  setTimeout(()=>window.updateBackupStatusIndicator(),1000);
  setTimeout(()=>window.updateBackupStatusIndicator(),2200);
  // Regelmäßige Neubewertung: Die drei Einzelstatus werden von mehreren, historisch gewachsenen
  // und nicht global erreichbaren Skriptblöcken aktualisiert. Ein kurzes Intervall stellt sicher,
  // dass der Sammelindikator zuverlässig grün wird, sobald alle drei Teile aktuell sind – nicht
  // erst nach einem Klick auf "Alle als ZIP herunterladen".
  setInterval(()=>window.updateBackupStatusIndicator(),1500);
  document.addEventListener('click',()=>setTimeout(()=>window.updateBackupStatusIndicator(),150),true);

  /* Führt fn() aus und fängt dabei den ausgelösten Blob-Download ab, statt ihn tatsächlich
     herunterzuladen. So lassen sich die bestehenden, bereits geprüften Exportfunktionen
     unverändert wiederverwenden und trotzdem zu einem gemeinsamen ZIP bündeln. */
  async function captureDownloadDuring(fn){
    let captured=null;
    const origCreateObjectURL=URL.createObjectURL,origRevoke=URL.revokeObjectURL,origClick=HTMLAnchorElement.prototype.click;
    URL.createObjectURL=function(blob){captured={blob,url:origCreateObjectURL.call(URL,blob)};return captured.url};
    URL.revokeObjectURL=function(){};
    HTMLAnchorElement.prototype.click=function(){};
    try{await fn()}
    finally{URL.createObjectURL=origCreateObjectURL;URL.revokeObjectURL=origRevoke;HTMLAnchorElement.prototype.click=origClick}
    if(!captured)return null;
    const bytes=new Uint8Array(await captured.blob.arrayBuffer());
    try{origRevoke.call(URL,captured.url)}catch(_e){}
    return bytes;
  }
  window.captureDownloadDuring=captureDownloadDuring;

  // Nutzerwunsch: die Entries-Sammel-Logik (JSON + Stammdaten-/Adressverzeichnis-Excel + CSV/ODS des
  // AKTUELL aktiven Falls) ist jetzt eine eigene, wiederverwendbare Funktion statt direkt in
  // downloadAllBackupsZip() zu stecken - window.downloadAllCasesZip() (Gesamtsicherung) delegiert bei
  // fehlender Mehrfall-Registry bisher komplett an downloadAllBackupsZip() und BRACH DABEI VORZEITIG AB
  // (early return), wodurch Büroorganisation/Zugangsdaten in genau diesem (haeufigsten) Einzelfall-
  // Szenario nie mit ins ZIP kamen - siehe dortiger Kommentar.
  async function collectSingleCaseBackupEntries(){
    const entries=[],stamp=fileTimestamp(),person=fileNamePerson();
    let masterBytesForOds=null,addressBytesForOds=null;
    const ensured=(window.__appMode==='local'&&window.__ensureLocalWorkbookArchives073)
      ?await window.__ensureLocalWorkbookArchives073({forBackup:true})
      :{masterCreated:false,addressCreated:false};
    const originalPicker=window.showSaveFilePicker;
    try{
      // Die native Dateiauswahl (showSaveFilePicker) würde einen eigenen, separaten Dialog
      // öffnen statt in das gemeinsame ZIP einzufließen; für diese eine Sicherung deaktivieren.
      window.showSaveFilePicker=undefined;
      const jsonBytes=await captureDownloadDuring(()=>exportProject());
      if(jsonBytes)entries.push({name:`${stamp} ${person} Datensicherung.json`,data:jsonBytes});
    }catch(e){console.error('JSON-Sicherung im Sammel-ZIP fehlgeschlagen',e)}
    finally{window.showSaveFilePicker=originalPicker}

    // Stammdaten und Adressverzeichnis sollen im Sammel-ZIP immer enthalten sein – auch wenn es
    // gerade nichts Neues zu schreiben gibt. Die jeweilige Update-Funktion liefert in diesem Fall
    // keinen Blob (sie bricht mit einem Hinweis-Toast ab), daher als Fallback die unveränderten,
    // aktuell geladenen Originalbytes verwenden.
    if(parsedMasterArchive?.archive){
      try{
        if(window.__appMode==='local'&&(ensured.masterCreated||state.files?.masterOrigin==='embedded')){
          const storageKey=typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02';
          localStorage.removeItem(storageKey+':last-stammdaten-excel-hash');
          localStorage.removeItem(storageKey+':last-doku-excel-hash');
        }
        masterBytesForOds=await captureDownloadDuring(()=>phase4DownloadUpdatedWorkbook())||new Uint8Array(parsedMasterArchive.archive.buffer);
        entries.push({name:`${stamp} ${person} Stammdaten.xlsx`,data:masterBytesForOds});
      }catch(e){console.error('Stammdaten-Excel im Sammel-ZIP fehlgeschlagen',e)}
    }

    if(parsedAddressArchive?.archive){
      try{
        // Im Online-Modus ist die geladene Vorlage immer leer (siehe loadBlankTemplatesIntoArchives) -
        // ohne Neuzuordnung der Zeilen wuerden die aus case_contacts geladenen Kontakte (mit
        // Zeilenwerten aus einem ganz anderen Ursprungs-Import) sich beim Schreiben gegenseitig
        // ueberschreiben (siehe addressbookReflowAllForBlankTemplate, gleiches Problem wie bei
        // backupServerCase). Im Lokal-Modus ist die Vorlage die real hochgeladene Datei, dort bleibt
        // die bisherige, auf tatsaechlich bearbeitete Zeilen (_pendingWrite) begrenzte Logik richtig.
        if(window.__appMode==='online'||ensured.addressCreated||state.files?.addressOrigin==='embedded')window.addressbookReflowAllForBlankTemplate();
        addressBytesForOds=await captureDownloadDuring(()=>addressbookDownloadUpdated())||new Uint8Array(parsedAddressArchive.archive.buffer);
        entries.push({name:`${stamp} ${person} Adressverzeichnis.xlsx`,data:addressBytesForOds});
        try{const _fb=(typeof window.__caseFotoBytes==='function')?window.__caseFotoBytes():null;if(_fb)entries.push({name:`${stamp} ${person} Passfoto.jpg`,data:_fb});}catch(_e){}
      }catch(e){console.error('Adressverzeichnis-Excel im Sammel-ZIP fehlgeschlagen',e)}
    }

    // CSV bleibt der bewusst flache Datensatz. ODS wird dagegen aus genau den oben fertig
    // befuellten XLSX-Bytes gespiegelt und traegt damit dieselben sichtbaren Blaetter/Zellen.
    // Fehlt im Lokal-Modus eine Excel-Arbeitsmappe, bleibt der alte direkte Daten-Fallback erhalten.
    try{
      const enc=new TextEncoder();
      const stammdatenRows=flattenStammdatenToRows(state.caseData||{});
      entries.push({name:`csv/${stamp} ${person} Stammdaten.csv`,data:enc.encode(rowsToCsv(stammdatenRows))});
      entries.push({name:`ods/${stamp} ${person} Stammdaten.ods`,data:await stammdatenToOdsBytes(state.caseData||{},masterBytesForOds)});
      const contactRows=contactsToRows(state.caseData?.contacts||[]);
      entries.push({name:`csv/${stamp} ${person} Adressverzeichnis.csv`,data:enc.encode(rowsToCsv(contactRows))});
      entries.push({name:`ods/${stamp} ${person} Adressverzeichnis.ods`,data:await adressverzeichnisToOdsBytes(state.caseData?.contacts||[],addressBytesForOds)});
      for(const e of curatedFachCsvEntries(state.caseData||{},n=>`csv/${stamp} ${person} ${n}.csv`))entries.push(e);
    }catch(e){console.error('CSV/ODS-Ausgabe im Sammel-ZIP fehlgeschlagen',e)}
    if(window.__appMode==='local'){
      const required=[/Datensicherung\.json$/,/Stammdaten\.xlsx$/,/Adressverzeichnis\.xlsx$/];
      const missing=required.filter(pattern=>!entries.some(entry=>pattern.test(entry.name)));
      if(missing.length)throw new Error('Die lokale Sicherung ist unvollständig: Fall-JSON, Stammdaten.xlsx und Adressverzeichnis.xlsx müssen enthalten sein.');
    }
    return entries;
  }
  window.__collectSingleCaseBackupEntries=collectSingleCaseBackupEntries;

  window.downloadAllBackupsZip=async function(){
    const entries=await collectSingleCaseBackupEntries();
    if(!entries.length){toast('Es gibt aktuell nichts zu sichern.');return}
    const stamp=fileTimestamp(),person=fileNamePerson();
    const zip=phase4ZipStore(entries),filename=`${stamp} ${person} Sicherung.zip`;
    const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'})),a=document.createElement('a');
    a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    window.updateBackupStatusIndicator();
    toast(`Sicherung heruntergeladen: ${entries.length} Datei(en) im ZIP „${filename}“.`);
  };

  /* Schließen-Sicherung: Der Browser soll nicht automatisch schließen, solange ungespeicherte
     Adressbuch-Änderungen noch nicht in eine aktualisierte Excel-Datei exportiert wurden.
     Der Abgleich mit der zentralen Schließen-Sicherung (v15772ClosingStatus) erfolgt in einem
     eigenen, weiter unten im Dokument stehenden Skriptblock, da diese Funktion erst dort final
     zugewiesen wird (spätere Zuweisungen überschreiben frühere). */
  window.addressbookPendingExcelCount=addressbookPendingExcelCount;
  window.addEventListener('beforeunload',event=>{
    if(!addressbookPendingExcelCount())return;
    event.preventDefault();
    event.returnValue='';
  });

  document.title=document.title.replace(/v1\.59\.\d+\b/,'v1.60.0');
  console.info('Version 1.60.0: Adressbuch-Editor (Kontakte anlegen/bearbeiten), Excel-Export des Adressverzeichnisses und Schließen-Sicherung aktiviert.');
})();
