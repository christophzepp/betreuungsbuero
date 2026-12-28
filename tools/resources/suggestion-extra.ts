import type {PdfOverlay} from '../../packages/contracts/pdf-export.ts';
export const suggestionExtraLabels:Record<string,string>={
 'vordruck.absenderMobil':'Absender: Mobiltelefon','vordruck.absenderEmail':'Absender: E-Mail',
 sug_scope_extra1:'Zusätzlicher Aufgabenkreis 1: Text',sug_scope_extra2:'Zusätzlicher Aufgabenkreis 2: Text',
 sug_reason_personality_continued:'Persönlichkeitsveränderung: Fortsetzung',sug_reason_assets_continued:'Umgang mit Vermögen: Fortsetzung',sug_reason_other:'Sonstiger Grund: Text',
 sug_children_continued:'Kinder: Fortsetzung',sug_siblings_continued:'Geschwister: Fortsetzung',sug_relative_categories:'Genannte Angehörigengruppen',sug_relative_exception:'Ausnahme vom Einverständnis der Angehörigen',
 sug_urgency_statement:'Ausdrückliche Angabe zur Eilbedürftigkeit',sug_urgency_reasons:'Gewählte Gründe der Eilbedürftigkeit',sug_urgency_medical:'Eilige ärztliche Maßnahmen: Text',sug_urgency_other:'Sonstiger Eilgrund: Text',
 sug_powers:'Bekannte Vollmachten oder Verfügung',sug_power_other:'Sonstige Vollmacht oder Verfügung: Text',sug_powers_enclosed:'Beifügung der Vollmachten oder Verfügung',sug_court_attendance:'Anhörung bei Gericht',sug_appointment_contact:'Vermittlung eines Anhörungs- oder Untersuchungstermins'
};
export const suggestionExtraText:PdfOverlay['text']={
 'vordruck.absenderMobil':{page:0,x:111,y:676.5,width:186,size:9},'vordruck.absenderEmail':{page:0,x:361,y:676.5,width:161,size:9},
 sug_scope_extra1:{page:1,x:85,y:654.8,width:435,size:10},sug_scope_extra2:{page:1,x:85,y:633.2,width:435,size:10},
 sug_reason_personality_continued:{page:1,x:73,y:254,width:448,size:10},sug_reason_assets_continued:{page:1,x:73,y:210.7,width:448,size:10},sug_reason_other:{page:1,x:85,y:189.1,width:435,size:10},
 sug_children_continued:{page:2,x:73,y:568.3,width:448,size:10},sug_siblings_continued:{page:2,x:76,y:504.5,width:442,size:10},
 sug_urgency_medical:{page:3,x:73,y:741.4,width:448,size:10},sug_urgency_other:{page:3,x:85,y:698.1,width:435,size:10},
 sug_power_other:{page:3,x:85,y:568.3,width:435,size:10},sug_appointment_contact:{page:3,x:73,y:416.7,width:448,size:10}
};
export const suggestionExtraChecks:PdfOverlay['checks']={
 sug_relative_categories:{Ehepartner:{page:2,x:70.8,y:631},Eltern:{page:2,x:70.8,y:609.4},Kinder:{page:2,x:70.8,y:587.7},Geschwister:{page:2,x:70.8,y:524}},
 sug_relative_exception:{'mit Ausnahme der im Textfeld genannten Angehörigen':{page:2,x:106.5,y:403.4}},
 sug_urgency_statement:{'Die Angelegenheit ist eilbedürftig':{page:2,x:70.8,y:122}},
 sug_urgency_reasons:{'Prüfung oder Organisation der Verlegung in ein Alten- und Pflegeheim':{page:2,x:70.8,y:100.3},'Entscheidung über ärztliche Maßnahmen':{page:3,x:70.8,y:760.9},'Sonstiger Eilgrund':{page:3,x:70.8,y:695.9}},
 sug_powers:{Bankvollmacht:{page:3,x:70.8,y:631},Altersvorsorgevollmacht:{page:3,x:70.8,y:609.4},Betreuungsverfügung:{page:3,x:70.8,y:587.7},'Sonstige Vollmacht oder Verfügung':{page:3,x:70.8,y:566}},
 sug_powers_enclosed:{'Die genannten Vollmachten oder Verfügungen sind beigefügt':{page:3,x:70.8,y:544.4}},
 sug_court_attendance:{'kann kommen':{page:3,x:70.8,y:479.5},'kann nicht kommen':{page:3,x:70.8,y:457.9}}
};
