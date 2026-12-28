
(function(){
  const ID='pension_application';
  if(!REPORTS.some(r=>r.id===ID)) REPORTS.push({
    id:ID,title:'Rentenantrag DRV (R0100)',icon:'R0100',group:'social',
    template:'R0100 - Antrag auf Versichertenrente',templateDate:'02/2025',pages:'22 Seiten',
    author:'Deutsche Rentenversicherung',authority:'Deutsche Rentenversicherung',
    sourceUrl:'',sourceLabel:'Vom Nutzer bereitgestellte amtliche PDF-Vorlage'
  });

  SCHEMAS[ID]={sections:[
    {title:'1. Beantragte Rente',fields:[
      {id:'drv_insurance_number',label:'Versicherungsnummer',type:'text',required:true},
      {id:'drv_reference_code',label:'Kennzeichen (soweit bekannt)',type:'text'},
      {id:'drv_pension_type',label:'Beantragte Rentenart',type:'checks',required:true,options:['Rente wegen Erwerbsminderung','Rente für Bergleute wegen verminderter Berufsfähigkeit','Rente für Bergleute ab 50','Erziehungsrente nach Tod des geschiedenen Ehegatten / früheren Lebenspartners','Erziehungsrente bei Rentensplitting','Regelaltersrente','Altersrente für besonders langjährig Versicherte','Altersrente für langjährig Versicherte','Altersrente für schwerbehinderte Menschen','Altersrente für langjährig unter Tage beschäftigte Bergleute','Knappschaftsausgleichsleistung']},
      {id:'drv_rehab_notice',label:'Antrag aufgrund eines Hinweises des Rentenversicherungsträgers nach Reha',type:'select',options:['','ja','nein']},
      {id:'drv_pension_scope',label:'Altersrente als',type:'select',options:['','Vollrente','Teilrente']},
      {id:'drv_partial_percent',label:'Teilrente in Prozent',type:'number'},
      {id:'drv_start_date',label:'Gewünschter Rentenbeginn',type:'date',required:true}
    ]},
    {title:'2. Angaben zur Person',fields:[
      {id:'drv_last_name',label:'Nachname',type:'text',required:true,sourcePath:'person.lastName'},
      {id:'drv_first_name',label:'Vorname',type:'text',required:true,sourcePath:'person.firstName'},
      {id:'drv_title',label:'Titel',type:'text',combo:'sd_titel'},
      {id:'drv_birth_name',label:'Geburtsname',type:'text'},
      {id:'drv_former_names',label:'Frühere Namen',type:'text'},
      {id:'drv_birth_date',label:'Geburtsdatum',type:'date',required:true,sourcePath:'person.birthDate'},
      {id:'drv_gender',label:'Geschlecht',type:'select',options:['','männlich','weiblich','ohne Eintrag','divers'],required:true,sourcePath:'person.gender'},
      {id:'drv_birth_place',label:'Geburtsort',type:'text',sourcePath:'person.birthPlace',combo:'sd_ort'},
      {id:'drv_birth_country',label:'Geburtsland',type:'text',combo:'sd_land'},
      {id:'drv_nationality',label:'Staatsangehörigkeit',type:'text',sourcePath:'person.nationality',combo:'sd_nationalitaet'},
      {id:'drv_street_house',label:'Straße und Hausnummer',type:'text',required:true,sourcePath:'person.address'},
      {id:'drv_address_addition',label:'Adresszusatz',type:'text'},
      {id:'drv_postal',label:'Postleitzahl',type:'text',required:true,sourcePath:'person.postalCode',combo:'sd_plz'},
      {id:'drv_city',label:'Wohnort',type:'text',required:true,sourcePath:'person.city',combo:'sd_ort'},
      {id:'drv_country',label:'Land',type:'text',combo:'sd_land'},
      {id:'drv_phone',label:'Telefon',type:'text'},
      {id:'drv_fax',label:'Telefax',type:'text'},
      {id:'drv_residence_1990',label:'Wohnsitz am 18.05.1990 (Ort, Bundesland, Staat)',type:'text',full:true},
      {id:'drv_last_residence_de',label:'Letzter Wohnsitz im Inland bei Aufenthalt im Ausland',type:'text',full:true},
      {id:'drv_immigration',label:'Zuzug aus dem Ausland?',type:'select',options:['','ja','nein']},
      {id:'drv_immigration_date',label:'Zuzug am',type:'date'},
      {id:'drv_immigration_from',label:'Zuzug aus',type:'text'},
      {id:'drv_immigration_to',label:'Zuzug nach',type:'text'},
      {id:'drv_marital_status',label:'Familienstand',type:'select',options:['','nicht verheiratet / nicht in Lebenspartnerschaft','verheiratet / wiederverheiratet / in Lebenspartnerschaft'],sourcePath:'person.maritalStatus'},
      {id:'drv_tax_id',label:'Steuerliche Identifikationsnummer',type:'text'}
    ]},
    {title:'3. Antragstellung durch andere Personen',fields:[
      {id:'drv_represented',label:'Antrag wird in Vertretung gestellt',type:'select',options:['','ja','nein'],required:true},
      {id:'drv_rep_name',label:'Name, Vorname / Dienststelle (ggf. Aktenzeichen)',type:'text',full:true},
      {id:'drv_rep_capacity',label:'Eigenschaft',type:'checks',options:['gesetzlicher Vertreter','Vormund','Betreuer','Bevollmächtigter']},
      {id:'drv_rep_street',label:'Straße und Hausnummer',type:'text'},
      {id:'drv_rep_address_addition',label:'Adresszusatz',type:'text'},
      {id:'drv_rep_postal',label:'Postleitzahl',type:'text',combo:'sd_plz'},
      {id:'drv_rep_city',label:'Wohnort',type:'text',combo:'sd_ort'},
      {id:'drv_rep_country',label:'Land',type:'text',combo:'sd_land'},
      {id:'drv_rep_phone',label:'Telefon',type:'text'},
      {id:'drv_rep_fax',label:'Telefax',type:'text'}
    ]},
    {title:'4. Zahlungsweg',fields:[
      {id:'drv_payment_country',label:'Zahlungsweg',type:'select',options:['','Konto in Deutschland','Konto außerhalb Deutschlands'],required:true},
      {id:'drv_iban',label:'IBAN',type:'text'},
      {id:'drv_bank_name',label:'Name des Geldinstituts',type:'text',combo:'sd_institution'},
      {id:'drv_account_holder',label:'Abweichender Kontoinhaber (Name, Vorname)',type:'text'},
      {id:'drv_account_holder_address',label:'Anschrift des abweichenden Kontoinhabers',type:'textarea',full:true}
    ]},
    {title:'5. Beitragszeiten im Inland',fields:[
      {id:'drv_missing_contribution_periods',label:'Fehlende Beitrags- oder Beschäftigungszeiten?',type:'select',options:['','ja','nein'],required:true},
      {id:'drv_contribution_details',label:'Fehlende Beitragszeiten / Tätigkeiten / Arbeitgeber / Krankenkasse',type:'textarea',full:true},
      {id:'drv_care_periods',label:'Nicht erwerbsmäßige Pflegezeiten',type:'textarea',full:true},
      {id:'drv_self_employed_periods',label:'Selbständige Tätigkeiten',type:'textarea',full:true},
      {id:'drv_ddr_periods',label:'Fehlende Zeiten in DDR / neuen Bundesländern bis 31.12.1991?',type:'select',options:['','ja','nein']},
      {id:'drv_pre2012_benefits',label:'Vor 01.01.2012 Übergangs-, Unterhalts- oder Eingliederungsgeld erhalten?',type:'select',options:['','ja','nein']},
      {id:'drv_vocational_training',label:'Zeiten der Berufsausbildung?',type:'select',options:['','ja','nein']},
      {id:'drv_vocational_training_details',label:'Angaben zu Berufsausbildung und Abschlussprüfung',type:'textarea',full:true}
    ]},
    {title:'6. Zeiten im Ausland oder bei internationalen Organisationen',fields:[
      {id:'drv_foreign_periods',label:'Fehlende Zeiten im Ausland?',type:'select',options:['','ja','nein']},
      {id:'drv_foreign_insurance',label:'Zeiten in ausländischem Versicherungssystem?',type:'select',options:['','ja','nein']},
      {id:'drv_foreign_details',label:'Zeiträume, Staat, Versicherungssystem und Versicherungsnummer',type:'textarea',full:true},
      {id:'drv_special_residence',label:'Gewöhnlicher Aufenthalt in den besonders abgefragten Staaten?',type:'select',options:['','ja','nein']},
      {id:'drv_displaced_person',label:'Vertriebener / Spätaussiedler?',type:'select',options:['','ja','nein']},
      {id:'drv_poland_periods',label:'Beitrags- oder Beschäftigungszeiten in Polen?',type:'select',options:['','ja','nein']},
      {id:'drv_international_org',label:'Beschäftigung bei internationaler Organisation?',type:'select',options:['','ja','nein']},
      {id:'drv_international_org_details',label:'Zeitraum, Ort und Organisation',type:'textarea',full:true}
    ]},
    {title:'7.-8. Anrechnungszeiten und Kinder',fields:[
      {id:'drv_crediting_periods',label:'Fehlende Anrechnungszeiten?',type:'select',options:['','ja','nein']},
      {id:'drv_child_raising',label:'Nicht vollständig angerechnete Kindererziehungszeiten?',type:'select',options:['','ja','nein']},
      {id:'drv_child_care',label:'Pflege eines pflegebedürftigen Kindes bis 18?',type:'select',options:['','ja','nein']},
      {id:'drv_child_care_details',label:'Zeitraum, Kindschaftsverhältnis und Nachweise',type:'textarea',full:true}
    ]},
    {title:'9. Sonstige Angaben',fields:[
      {id:'drv_public_pension_claim',label:'Eigene Versorgung nach beamtenrechtlichen / öffentlich-rechtlichen Vorschriften?',type:'select',options:['','ja','nein']},
      {id:'drv_public_pension_details',label:'Versorgungsdienststelle, Aktenzeichen und Bezugsbeginn',type:'textarea',full:true},
      {id:'drv_other_own_pension',label:'Weitere Rente aus eigener Versicherung?',type:'select',options:['','ja','nein']},
      {id:'drv_other_own_pension_details',label:'Zeitraum, Antrag, Träger und Versicherungsnummer',type:'textarea',full:true},
      {id:'drv_pension_equalization',label:'Versorgungsausgleich durchgeführt?',type:'select',options:['','ja','nein']},
      {id:'drv_foreign_pension_law',label:'Zeiten nach Fremdrentengesetz?',type:'select',options:['','ja','nein']},
      {id:'drv_accident_cause',label:'Erwerbsminderung / Schwerbehinderung durch Unfall oder andere Person verursacht?',type:'select',options:['','ja','nein']},
      {id:'drv_income_until_start',label:'Arbeitsentgelt bis Rentenbeginn?',type:'select',options:['','ja','nein']},
      {id:'drv_projection',label:'Arbeitsentgelt hochrechnen lassen?',type:'select',options:['','ja','nein']},
      {id:'drv_social_benefits_until_start',label:'Sozialleistungen bis Rentenbeginn?',type:'select',options:['','ja','nein']},
      {id:'drv_care_until_start',label:'Pflegetätigkeit bis Rentenbeginn?',type:'select',options:['','ja','nein']},
      {id:'drv_disability_status',label:'Schwerbehinderung beantragt oder festgestellt?',type:'select',options:['','nein','beantragt','festgestellt']}
    ]},
    {title:'10. Andere Leistungen',fields:[
      {id:'drv_other_benefits',label:'Andere bezogene oder beantragte Leistungen',type:'checks',options:['Hinterbliebenenrente','Unfallversicherungsleistung','Krankengeld','Übergangsgeld / Verletztengeld','Arbeitslosengeld / Bürgergeld / Einstiegsgeld','Versorgungsrente','Sozialhilfe / Grundsicherung','Kinderzuschlag','Elterngeld','Leistung der SVLFG','BAföG','Jugendhilfe','Sonstige Leistung']},
      {id:'drv_other_benefits_details',label:'Details zu Leistung, Zeitraum, Antrag, zahlender Stelle und Aktenzeichen',type:'textarea',full:true}
    ]},
    {title:'11.-12. Kranken- und Pflegeversicherung',fields:[
      {id:'drv_health_insurer',label:'Krankenkasse / Verwaltungsstelle für KVdR-Meldung',type:'text',combo:'sd_institution'},
      {id:'drv_health_insurer_address',label:'Anschrift der Krankenkasse',type:'textarea',full:true},
      {id:'drv_kvdr_status',label:'Meldung zur KVdR',type:'select',options:['','beigefügt','wird nachgereicht','wurde weitergeleitet']},
      {id:'drv_self_employed_after_start',label:'Hauptberufliche Selbständigkeit / versicherungsfreie Beschäftigung über Rentenbeginn hinaus?',type:'select',options:['','ja','nein']},
      {id:'drv_health_subsidy',label:'Zuschuss zur Krankenversicherung beantragt?',type:'select',options:['','ja','nein']},
      {id:'drv_care_insurance',label:'Pflegeversicherung',type:'textarea',full:true}
    ]},
    {title:'13.-14. Unterlagen, Erklärung und Unterschrift',fields:[
      {id:'drv_documents',label:'Beigefügte / nachzureichende Unterlagen',type:'textarea',full:true},
      {id:'drv_application_place',label:'Ort der Antragstellung',type:'text',required:true,combo:'sd_ort'},
      {id:'drv_application_date',label:'Datum der Antragstellung',type:'date',required:true},
      {id:'drv_declaration_confirmed',label:'Richtigkeit und Vollständigkeit bestätigt',type:'select',options:['','ja','nein'],required:true},
      {id:'drv_notes',label:'Interne Hinweise / offene Punkte',type:'textarea',full:true}
    ]}
  ]};

  OFFICIAL_TEMPLATE_REGISTRY[ID]={elementId:'tpl_drv_r0100',fileName:'R0100_Antrag_auf_Versichertenrente_02-2025.pdf',title:'Antrag auf Versichertenrente R0100',version:'02/2025',pages:22,authority:'Deutsche Rentenversicherung',mappingVersion:1,status:'core-mapping',tested:false,ready:true,mode:'acroform',pdfFieldCount:346,note:'Amtliche 22-seitige AcroForm-Vorlage. Kerndaten, Rentenart, Vertretung und Zahlungsweg sind angebunden; die umfangreichen Spezialfragen werden schrittweise weiter präzisiert.'};

  OFFICIAL_FIELD_MAPS[ID]={
    drv_insurance_number:'PAF_VSNR_trim',drv_reference_code:'PAF_AIGR',drv_partial_percent:'VERS_TR_1',drv_start_date:'VERS_RBDAT_1',
    drv_last_name:'VERS_N_1',drv_first_name:'VERS_VN_1',drv_title:'VERS_TITEL_1',drv_birth_name:'VERS_GN_1',drv_former_names:'VERS_FN_1',drv_birth_date:'VERS_GDAT_1',drv_birth_place:'VERS_GO_1',drv_birth_country:'VERS_GL_1',drv_nationality:'VERS_STAAT_1',drv_street_house:'VERS_ADR_1',drv_address_addition:'VERS_ADR_ZUSATZ_1',drv_postal:'VERS_PLZ_1',drv_city:'VERS_ORT_1',drv_country:'VERS_LAND_1',drv_phone:'TEL_1',drv_fax:'FAX_1',drv_tax_id:'IDNR_1',
    drv_rep_name:'VERT_Name_Vorname_Dienststelle',drv_rep_street:'VERT_Strasse',drv_rep_address_addition:'VERT_Adresszusatz',drv_rep_postal:'VERT_PLZ',drv_rep_city:'VERT_Wohnort1',drv_rep_country:'VERT_Land',drv_rep_phone:'TEL_2',drv_rep_fax:'FAX_2',
    drv_iban:'IBAN_1',drv_bank_name:'BANK_NAME_1',drv_account_holder:'KONTO_Name_Vorname',drv_health_insurer:'VERS_KKMELD_1'
  };
  OFFICIAL_CHECK_MAPS[ID]={
    drv_pension_type:{'Rente wegen Erwerbsminderung':'AW_RENTE_1','Rente für Bergleute wegen verminderter Berufsfähigkeit':'AW_RENTE_2','Rente für Bergleute ab 50':'AW_RENTE_3','Erziehungsrente nach Tod des geschiedenen Ehegatten / früheren Lebenspartners':'AW_RENTE_4','Erziehungsrente bei Rentensplitting':'AW_RENTE_5','Regelaltersrente':'AW_RENTE_6','Altersrente für besonders langjährig Versicherte':'AW_RENTE_7','Altersrente für langjährig Versicherte':'AW_RENTE_8','Altersrente für schwerbehinderte Menschen':'AW_RENTE_9','Altersrente für langjährig unter Tage beschäftigte Bergleute':'AW_RENTE_10','Knappschaftsausgleichsleistung':'AW_RENTE_11'},
    drv_rehab_notice:{'ja':'AW_RENTE1_1'},drv_pension_scope:{'Vollrente':'AW_VOLLRENTE_1'},drv_gender:{'männlich':'AW_GESCHLECHT','weiblich':'AW_GESCHLECHT','ohne Eintrag':'AW_GESCHLECHT','divers':'AW_GESCHLECHT'},drv_rep_capacity:{'gesetzlicher Vertreter':'AW_EIGENSCHAFT_1','Vormund':'AW_EIGENSCHAFT_1','Betreuer':'AW_EIGENSCHAFT_1','Bevollmächtigter':'AW_EIGENSCHAFT_1'}
  };

  // Dokumentbezogene Standardvorgaben: aktive Rentenversicherung aus dem Excel-Adressverzeichnis bevorzugen.
  try{
    state.ui=state.ui||{};state.ui.exportOptions=state.ui.exportOptions||{};
    if(!state.ui.exportOptions[ID]) state.ui.exportOptions[ID]={};
    const eo=state.ui.exportOptions[ID];
    if(!eo.recipientType) eo.recipientType='authority';
    if(!eo.subject) eo.subject=`Betreuung ${fullName()} - Antrag auf Versichertenrente - Az. ${state.caseData?.care?.fileNumber||''}`.replace(/\s+-\s+Az\.\s*$/,'');
    if(!eo.body) eo.body='Sehr geehrte Damen und Herren,\n\nanliegend übersende ich den Antrag auf Versichertenrente für die oben genannte betreute Person zur weiteren Bearbeitung.\n\nMit freundlichen Grüßen\n'+OFFICE.name;
  }catch(_e){}

  console.info('DRV-Rentenantrag R0100 Erweiterung v1.06 aktiv');
})();
