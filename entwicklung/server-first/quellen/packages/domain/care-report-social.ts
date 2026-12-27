import {Fault} from '@betreuungsbuero/contracts';
import {record,list,text,norm,lines,join,address,inPeriod,day,type Stored} from './care-report-common.ts';
const family=(r:Stored)=>text(r.contactClass)?r.contactClass==='family':/famil|angehor|mutter|vater|eltern|sohn|tochter|\bkind\b|ehe|partner|geschwister|bruder|schwester|tante|onkel|gross|enkel|neffe|nichte|stief/.test(norm(join([r.role,r.detail,r.relationshipCode])));
const privateContact=(r:Stored)=>text(r.contactClass)?r.contactClass==='private':!family(r)&&/freund|bekannt|nachbar|bezugsperson|vertrauensperson|kontaktperson|verein|selbsthilfe|peer|mitbewohn|kolleg/.test(norm(join([r.role,r.detail,r.relationshipCode])));
const name=(r:Stored)=>join([r.title,r.firstName,r.lastName],' ')||text(r.fullName)||text(r.institution);
function documentationDay(raw:unknown){
 if(typeof raw!=='string')return '';
 const s=raw.trim(),parts=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
 if(parts)return day([parts[1],parts[2].padStart(2,'0'),parts[3].padStart(2,'0')].join('-'));
 // Preserve the written calendar day. Converting to UTC could cross a period boundary.
 if(s.includes('T')&&!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(s))return '';
 return day(s);
}
export function documentedTexts(entries:Stored[],target:string,from:string,to:string){return entries.filter(r=>{
 if(r.reportRelevant!==true||!text(r.reportSummary))return false;
 const date=documentationDay(r.occurredAt||r.date);
 if(date&&!inPeriod(date,from,to))return false;
 const explicit=r.reportTargets??[],topics=r.topicCodes??[];
 // Explicit destinations take precedence. Only a fallback selection needs topic codes.
 const invalid=()=>new Fault(503,'CARE_DATA_UNSUPPORTED','Eine Berichtsquelle hat ein unbekanntes oder mehrdeutiges Format.');
 if(!Array.isArray(explicit))throw invalid();
 if(explicit.length){
  if(!explicit.includes(target))return false;
 }else{
  if(!Array.isArray(topics))throw invalid();
  const allowed=target==='initial.social_notes'?['social_situation','family','social_contact']:['initial.contact_notes','annual.contact_description'].includes(target)?['contact','cooperation']:[];
  if(!topics.some(v=>allowed.includes(v)))return false;
 }
 if(!from&&!to)return true;
 if(!date)throw new Fault(503,'CARE_DATA_UNSUPPORTED','Das Datum eines freigegebenen Dokumentationseintrags ist unklar. Bitte vor der Vorbelegung den Eintrag und den Berichtszeitraum prüfen.');
 return true;
 }).map(r=>text(r.reportSummary));}
export function socialReport(data:Stored,entries:Stored[],from:string,to:string){const network=list(data.socialNetwork).filter(r=>!text(r.status)||norm(r.status)==='aktiv'),cp=record(data.contactProfile);
 const contact=(r:Stored)=>join([join([r.role,r.detail],' / '),name(r),address(r),r.phone||r.mobile,r.email],' – ');
 const facts=(r:Stored)=>{const support=r.supportTypes??[];if(!Array.isArray(support))throw new Fault(503,'CARE_DATA_UNSUPPORTED','Eine Berichtsquelle hat ein unbekanntes oder mehrdeutiges Format.');return join([r.contactFrequency&&`Kontakt: ${text(r.contactFrequency)}`,r.sameHousehold==='yes'?'gemeinsamer Haushalt':r.sameHousehold==='no'?'kein gemeinsamer Haushalt':'',r.relationshipQuality&&`Beziehungsqualität: ${text(r.relationshipQuality)}`,support.length||text(r.supportDescription)?`Unterstützung: ${join([support.map(v=>({emotional:'emotional',practical:'praktisch',household:'Haushalt',health:'Gesundheit/Pflege',finance:'Finanzen',mobility:'Mobilität',authorities:'Behörden'}[text(v)]??text(v))).join(', '),r.supportDescription],' – ')}`:'',r.conflictStatus&&r.conflictStatus!=='none'?`Konflikte: ${join([r.conflictStatus,r.conflictDescription],' – ')}`:'',r.reportRelevant===true?r.reportNotes:''],'; ');};
 const contacts=entries.filter(r=>r.countsAsPersonalContact!==false&&(r.countsAsPersonalContact===true||r.eventKind!=='contact'&&(r.source==='kontaktmonitor'||text(r.type).startsWith('Persönlicher Kontakt')))&&(!Array.isArray(r.participants)||r.participants.includes('cared_person'))).map(r=>day(r.date||r.occurredAt)).filter(Boolean).filter(d=>inPeriod(d,from,to)).sort();
 const turnus=Number(cp.turnusDays),turnusLabels:Record<number,string>={30:'monatlich',60:'alle zwei Monate',90:'vierteljährlich',120:'alle vier Monate',180:'halbjährlich',365:'jährlich'};
 return {relatives:lines(network.filter(family).map(contact)),social_contacts:lines(network.filter(privateContact).map(contact)),family_situation:lines(network.filter(family).flatMap(r=>facts(r)?[`${name(r)}: ${facts(r)}`]:[])),social_notes:lines([...network.filter(r=>r.reportRelevant===true&&text(r.reportNotes)).map(r=>`${name(r)}: ${text(r.reportNotes)}`),...documentedTexts(entries,'initial.social_notes',from,to)]),relationship:lines(Object.entries({understanding:'Verständigung',trust:'Vertrauen',cooperation:'Kooperation',participation:'Beteiligung',conflicts:'Konflikte',conflictDescription:'Konfliktbeschreibung'}).flatMap(([key,label])=>text(cp[key])?[`${label}: ${text(cp[key])}`]:[])),can_initiate_contact:text(cp.canInitiateContact),contact_limit_reason:['nein','bedingt'].includes(norm(cp.canInitiateContact))?join([cp.initiationLimitationReason,cp.initiationSupport],' – '):'',contact_notes:lines([cp.reportRemarks,...documentedTexts(entries,'initial.contact_notes',from,to)]),first_contact:contacts[0]??'',contact_count:String(contacts.length),future_contacts:Number.isInteger(turnus)&&turnus>=1&&turnus<=3650?(turnusLabels[turnus]??`alle ${turnus} Tage`):''};
}
export function allowanceReport(data:Stored,from:string,to:string){const items=[...list(data.benefits),...list(record(data.livelihood).income)].filter(r=>/pflegegeld(?!\s+für\s+pflegekinder)|pflegezulage|pflegezuschlag/i.test(join([r.category,r.type,r.benefit,r.benefitName,r.description]))&&inPeriod(r.validFrom||r.applicationDate,from,to,r.validTo||r.validUntil));
 const status=items.map(r=>norm(r.status||r.state)).filter(Boolean).at(-1)||'';
 if(/nicht beantragt|not.applied/.test(status))return 'nicht beantragt';if(/nicht einschlag|not.applicable/.test(status))return 'nicht einschlägig';if(/^(bewilligt|approved|laufend|aktiv)(?:$|\s)/.test(status))return 'bewilligt';if(/^(beantragt|applied|antrag)(?:$|\s)/.test(status))return 'beantragt';if(status)return '';
 return items.some(r=>/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text(r.monthly||r.amount))&&Number(r.monthly||r.amount)>0)?'bewilligt':'';
}
