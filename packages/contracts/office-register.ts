export type OfficeField={key:string;label:string;type:'text'|'date'|'money'|'choice'|'area';required?:boolean;options?:string[]};
export const officeRegisterKinds=['inbox','document-archive','document-send','receipt'] as const;
export const officeRegisterLabels={inbox:'Posteingang (Dokumente)','document-archive':'Büro-Dokumente Archiv','document-send':'Büro-Dokumente Versand',receipt:'Eingangsrechnungen'};
const f=(key:string,label:string,type:OfficeField['type']='text',required=false,options?:string[]):OfficeField=>({key,label,type,required,options});
const caseFields=[f('caseId','Fallkennung'),f('caseLabel','Fallbezeichnung')];
export const officeRegisterFields:Record<typeof officeRegisterKinds[number],OfficeField[]>={
 inbox:[f('title','Kurzbeschreibung','text',true),...caseFields,f('day','Eingangsdatum','date'),f('sender','Absender'),f('filename','Dateiname (umbenannt)'),f('status','Dokumentstatus'),f('summary','Zusammenfassung','area'),f('retentionPaper','Papier-Original aufbewahren','choice',false,['','erforderlich','nicht_erforderlich']),f('retentionDigital','Digital aufbewahren','choice',false,['','aufbewahren','nicht_noetig']),f('retentionReason','Begründung der Aufbewahrung','area'),f('aiNotes','KI-Notizen','area')],
 'document-archive':[f('title','Dokumentbezeichnung','text',true),...caseFields,f('label','Archivbezeichnung'),f('at','Archiviert am (Originalangabe)'),f('subject','Betreff'),f('recipient','Empfänger'),f('body','Vollständiger Archivtext','area')],
 'document-send':[f('title','Dokumentbezeichnung','text',true),...caseFields,f('at','Versanddatum (Originalangabe)'),f('method','Ausgabeart'),f('recipient','Empfänger'),f('subject','Betreff')],
 receipt:[f('title','Belegbezeichnung','text',true),f('day','Rechnungsdatum','date'),f('invoiceNumber','Rechnungsnummer'),f('issuer','Aussteller / Lieferant'),f('amount','Rechnungsbetrag','money'),f('filename','Dateiname'),f('transactionId','Zugeordnete Kontobewegung'),f('budgetId','Zugeordneter Finanzposten'),f('status','Belegstatus'),f('note','Belegnotiz','area')],
};
