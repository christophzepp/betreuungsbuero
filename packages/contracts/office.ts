import {officeRegisterKinds,officeRegisterLabels,officeRegisterFields,type OfficeField} from './office-register.ts';
import {remunerationInput} from './office-remuneration.ts';
import {Fault} from './health-note.ts';
import {validDay,maxRevision} from './values.ts';
import {keys,scheduleId,scheduleText} from './scheduling.ts';
export const officeKinds=['budget','transaction','invoice','vehicle','rate','trip','qualification',...officeRegisterKinds] as const;
export type OfficeKind=typeof officeKinds[number];
export const officeLabels:Record<OfficeKind,string>={budget:'Bürofinanzen',transaction:'Buchungen',invoice:'Ausgangsrechnungen',vehicle:'Fahrzeuge',rate:'Kilometersätze',trip:'Fahrten',qualification:'Qualifikationen',...officeRegisterLabels};
export const officeStateLabels:Record<string,string>={draft:'Entwurf',issued:'Ausgestellt',cancelled:'Storniert',credit:'Stornobeleg',entwurf:'Entwurf',eingereicht:'Eingereicht',geprueft:'Geprüft',genehmigt:'Genehmigt',ausgezahlt:'Ausgezahlt',abgelehnt:'Abgelehnt'};
export const officeActionLabels:Record<string,string>={save:'Gespeichert',remove:'Aus der Liste entfernt',issue:'Rechnung ausgestellt',cancel:'Rechnung storniert',payment:'Zahlung zugeordnet',tripStatus:'Fahrtstatus bestätigt',evidence:'Nachweis gespeichert',import:'Altbestand übernommen'};
export const officeChoiceLabel=(v:string)=>({ausgabe:'Ausgabe',einnahme:'Einnahme',monatlich:'Monatlich',jaehrlich:'Jährlich',halbjaehrlich:'Halbjährlich',einmalig:'Einmalig',geschaeftlich:'Geschäftlich',privat:'Privat',aktiv:'Aktiv',inaktiv:'Inaktiv',erforderlich:'Ja',nicht_erforderlich:'Nein',aufbewahren:'Ja',nicht_noetig:'Nein'} as Record<string,string>)[v]??v;
export const officeStateLabel=(i:OfficeItem)=>i.state==='draft'&&!['invoice','trip'].includes(i.value.kind)?'Gespeichert':officeStateLabels[i.state]??i.state;
export type {OfficeField} from './office-register.ts';
const f=(key:string,label:string,type:OfficeField['type']='text',required=false,options?:string[]):OfficeField=>({key,label,type,required,options});
export const officeFields:Record<OfficeKind,OfficeField[]>={
 ...officeRegisterFields,
 budget:[f('title','Posten','text',true),f('direction','Art','choice',true,['ausgabe','einnahme']),f('partner','Partner'),f('frequency','Häufigkeit','choice',true,['monatlich','jaehrlich','halbjaehrlich','einmalig']),f('amount','Gesamtbetrag','money',true),f('monthly','Manueller Monatsbetrag','money'),f('day','Datum','date'),f('account','Konto','choice',true,['geschaeftlich','privat']),f('personCode','Mitarbeiterkennung'),f('note','Notiz','area')],
 transaction:[f('title','Verwendungszweck','text',true),f('day','Buchungstag','date',true),f('amount','Betrag','money',true),f('counterparty','Gegenpartei'),f('account','Konto','choice',true,['geschaeftlich','privat']),f('source','Buchungsquelle'),f('externalId','Externe Buchungskennung'),f('budgetId','Zugeordneter Finanzposten'),f('note','Prüfnotiz','area')],
 invoice:[f('title','Verwendungszweck','text',true),f('recipient','Empfänger / Anschrift','area',true),f('issuer','Absender / Anschrift','area',true),f('day','Rechnungsdatum','date',true),f('due','Fällig am','date'),f('from','Leistungszeitraum von','date'),f('through','Leistungszeitraum bis','date'),f('caseId','Fallkennung'),f('caseLabel','Fallbezeichnung'),f('reportId','Berichtskennung'),f('qualificationId','Qualifikationsnachweis'),f('stage','Vergütungsstufe','choice',false,['','1','2']),f('overrideReason','Begründung der manuellen Einstufung','area'),f('amountReason','Begründung einer abweichenden berechneten Vergütung','area'),f('note','Rechnungstext','area')],
 vehicle:[f('title','Kennzeichen','text',true),f('model','Hersteller / Modell'),f('holder','Halter'),f('active','Status','choice',true,['aktiv','inaktiv']),f('note','Notiz','area')],
 rate:[f('title','Grundlage','text',true),f('from','Gültig ab','date',true),f('through','Gültig bis','date'),f('amount','Euro je Kilometer','money',true)],
 trip:[f('title','Fahrtanlass','text',true),f('day','Fahrtdatum','date',true),f('vehicleId','Fahrzeugkennung','text',true),f('caseId','Fallkennung'),f('caseLabel','Fallbezeichnung'),f('start','Startadresse','text',true),f('destination','Zieladresse','text',true),f('kilometers','Kilometer','money',true),f('overrideAmount','Manueller Erstattungsbetrag','money'),f('overrideReason','Begründung des manuellen Betrags','area'),f('note','Nachweis / Notiz','area')],
 qualification:[f('title','Qualifikation / Berufsabschluss','text',true),f('from','Gültig ab','date',true),f('through','Gültig bis','date'),f('stage','Ausdrückliche Einstufung','choice',false,['','A','B','C','1','2']),f('stageNote','Nachweis zur Einstufung','area'),f('hours','Wochenstunden','money'),f('tasks','Sonderaufgaben','area'),f('note','Notizen','area')],
};
export type OfficeLine={description:string;quantity:string;unitPrice:string};
export type OfficeTraining={title:string;day:string;institution:string;hours:string;note:string};
export type OfficeValue={kind:OfficeKind;[key:string]:unknown};
export type OfficeItem={id:string;owner:string;value:OfficeValue;state:string;revision:number;number:string;total:string;snapshot:Record<string,unknown>|null;deleted:boolean;canWrite:boolean;legacy:boolean;personName?:string};
export type OfficeGrant={actor:string;displayName:string;financeView:boolean;financeWrite:boolean;invoiceView:boolean;invoiceWrite:boolean;mileageApprove:boolean;qualificationAll:boolean;manage:boolean;personNames:boolean;documentsView:boolean;documentsWrite:boolean};
export type OfficeAssignment={code:string;account:string;active:boolean};
export type OfficePerson=OfficeAssignment & {id:string;name:string};
export type OfficeDirectory={revision:number;persons:OfficePerson[];accounts:{actor:string;name:string}[];history:{revision:number;actor:string;at:string;prior:OfficePerson|null;current:OfficePerson}[]};
export type OfficeReceipt={mutationId:string;id:string;revision:number;status:'committed';committedAt:string;assignment?:true;number?:string;reversalId?:string};
export type OfficePage={revision:number;grant:OfficeGrant;items:OfficeItem[];next:string|null};
export type OfficeCommand={mutationId:string;expectedRevision:number;id:string;action:'save'|'remove'|'issue'|'cancel'|'payment'|'tripStatus'|'assignPerson';person?:OfficeAssignment;owner?:string;value?:OfficeValue;reversalId?:string;reason?:string;day?:string;amount?:string;paymentId?:string;transactionId?:string;status?:string;signature?:string};
export const officeInvalid=(text='Büroangaben prüfen.')=>new Fault(422,'INVALID_INPUT',text);
export function officeKind(v:unknown):OfficeKind{if(!officeKinds.includes(v as OfficeKind))throw officeInvalid();return v as OfficeKind;}
export function officeMoney(v:unknown,optional=false){if(typeof v!=='string'||!(optional&&v===''||/^-?(?:0|[1-9]\d{0,14})\.\d{2}$/.test(v))||v==='-0.00')throw officeInvalid('Betrag als exakte Dezimalzahl mit zwei Nachkommastellen angeben.');return v;}
export function officeDay(v:unknown,optional=false){if(typeof v!=='string'||!(optional&&v===''||validDay(v)))throw officeInvalid('Kalendertag prüfen.');return v;}
export function officeValue(input:unknown):OfficeValue{
 if(!input||typeof input!=='object')throw officeInvalid();const kind=officeKind(Reflect.get(input,'kind')),fields=officeFields[kind],extra=kind==='invoice'?['lines','calculation']:kind==='qualification'?['trainings']:[];keys(input,['kind',...fields.map(f=>f.key),...extra]);const v=structuredClone(input) as OfficeValue;
 for(const field of fields){const value=scheduleText(v[field.key],field.type==='area'?10000:1000);if(field.required&&!value.trim())throw officeInvalid(field.label+' fehlt.');if(field.type==='date')officeDay(value,!field.required);if(field.type==='money')officeMoney(value,!field.required);if(field.options&&!field.options.includes(value))throw officeInvalid(field.label+' prüfen.');}
 if(v.from&&v.through&&String(v.from)>String(v.through)||v.due&&v.day&&String(v.due)<String(v.day))throw officeInvalid('Gültigkeitszeitraum prüfen.');
 for(const key of ['caseId','vehicleId','budgetId','qualificationId','transactionId'])if(v[key])v[key]=scheduleId(v[key]);
 if(kind==='trip'&&(String(v.kilometers).startsWith('-')||v.overrideAmount&&(!String(v.overrideReason).trim()||String(v.overrideAmount).startsWith('-'))))throw officeInvalid('Kilometer / begründete Erstattung prüfen.');
 if((kind==='rate'||kind==='budget')&&String(v.amount).startsWith('-'))throw officeInvalid('Betrag darf hier nicht negativ sein.');
 if(kind==='transaction'&&Boolean(v.source)!==Boolean(v.externalId))throw officeInvalid('Buchungsquelle und externe Kennung gemeinsam angeben.');
 if(kind==='invoice'){
  if(v.calculation!==null)v.calculation=remunerationInput(v.calculation);
  if(!Array.isArray(v.lines)||!v.lines.length||v.lines.length>100)throw officeInvalid('Eine bis 100 Rechnungspositionen angeben.');
  v.lines=v.lines.map(line=>{keys(line,['description','quantity','unitPrice']);if(!scheduleText(line.description,2000).trim()||!/^\d{1,6}\.\d{2}$/.test(String(line.quantity))||Number(line.quantity)<=0)throw officeInvalid('Rechnungsposition prüfen.');officeMoney(line.unitPrice);if(String(line.unitPrice).startsWith('-'))throw officeInvalid();return line;});
  if(v.stage&&!v.qualificationId&&!String(v.overrideReason).trim())throw officeInvalid('Manuelle Einstufung begründen.');
 }
 if(kind==='qualification'&&String(v.hours).startsWith('-'))throw officeInvalid('Wochenstunden dürfen nicht negativ sein.');
 if(kind==='qualification'){if(!Array.isArray(v.trainings)||v.trainings.length>100)throw officeInvalid();v.trainings=v.trainings.map(t=>{keys(t,['title','day','institution','hours','note']);if(!scheduleText(t.title,1000).trim())throw officeInvalid();officeDay(t.day,true);officeMoney(t.hours,true);if(String(t.hours).startsWith('-'))throw officeInvalid();scheduleText(t.institution,1000);scheduleText(t.note,10000);return t;});}
 return v;
}
export function officeCommand(input:unknown):OfficeCommand{
 keys(input,['mutationId','expectedRevision','id','action','person','value','owner','reversalId','reason','day','amount','paymentId','transactionId','status','signature'],['mutationId','expectedRevision','id','action']);const c=structuredClone(input) as OfficeCommand;
 const extras:Record<string,string[]>={assignPerson:['person'],save:['value','owner'],remove:[],issue:[],cancel:['reversalId','reason','day'],payment:['paymentId','day','amount','transactionId'],tripStatus:['status','signature']};
 if(!Object.hasOwn(extras,c.action))throw officeInvalid();keys(c,['mutationId','expectedRevision','id','action',...extras[c.action]]);
 c.id=scheduleId(c.id);c.mutationId=scheduleId(c.mutationId);if(!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision)throw officeInvalid();
 if(c.action==='assignPerson'){
  const p=c.person;keys(p,['code','account','active']);
  if(!p||typeof p.active!=='boolean'||!/^[A-Za-z0-9][A-Za-z0-9_. -]{0,62}[A-Za-z0-9]$|^[A-Za-z0-9]$/.test(scheduleText(p.code,64))||!scheduleText(p.account,200).trim()||/[\u0000-\u001f\u007f]/.test(p.account))throw officeInvalid('Eine Kontozuordnung und eine neutrale Mitarbeiterkennung mit höchstens 64 Zeichen angeben.');
 }
 if(c.action==='save'){c.value=officeValue(c.value);if(!scheduleText(c.owner,200).trim())throw officeInvalid('Zuständige Person fehlt.');}
 if(c.action==='cancel'){c.reversalId=scheduleId(c.reversalId);officeDay(c.day);if(!scheduleText(c.reason,2000).trim())throw officeInvalid('Stornogrund fehlt.');}
 if(c.action==='payment'){c.paymentId=scheduleId(c.paymentId);officeDay(c.day);officeMoney(c.amount);if(c.amount==='0.00')throw officeInvalid();if(c.transactionId)c.transactionId=scheduleId(c.transactionId);else if(c.transactionId!=='')throw officeInvalid();}
 if(c.action==='tripStatus'){if(!['entwurf','eingereicht','geprueft','genehmigt','ausgezahlt','abgelehnt'].includes(c.status??''))throw officeInvalid();scheduleText(c.signature,200);if(!c.signature?.trim())throw officeInvalid('Name zur Bestätigung fehlt.');}
 return c;
}
export function blankOffice(kind:OfficeKind):OfficeValue{const v:OfficeValue={kind};for(const f of officeFields[kind])v[f.key]=f.options?.[0]??(f.type==='money'&&f.required?'0.00':'');if(kind==='invoice'){v.lines=[{description:'',quantity:'1.00',unitPrice:'0.00'}];v.calculation=null;}if(kind==='qualification')v.trainings=[];return v;}
