export {reportPeriod} from './care-report-period.ts';
import {documentationDay} from './report-day.ts';
import {careReference,careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {isCareReport,type CareProposal} from '@betreuungsbuero/contracts/care-reports';
import {Fault} from '@betreuungsbuero/contracts';
import {record,list,text,norm,lines,reportSlot,proposalProtected,type Stored} from './care-report-common.ts';
import {planningReport} from './care-report-planning.ts';
import {healthReport,housingReport} from './care-report-health-housing.ts';
import {socialReport,allowanceReport,documentedTexts} from './care-report-social.ts';
export function reportProjection(data:unknown,section:string):NonNullable<CarePage['record']>{const saved=record(data),fields=record(saved.fields);record(saved.meta);
 return {entry:'',legacyId:null,values:Object.fromEntries(careSection(section).fields.map(f=>[f.key,reportSlot(saved,f.key)??null])),origins:Object.fromEntries(careSection(section).fields.flatMap(f=>{const origin=record(record(saved.__sfCareOrigins)[f.key]);return typeof origin.source==='string'?[[f.key,{source:origin.source}]]:[];})),extraFields:Object.keys(fields).filter(k=>!careSection(section).fields.some(f=>f.key===k||f.key.startsWith(k+'.'))).length};}
export function careReportSources(data:Stored,selected:unknown=''){
 // Editing a migrated approval can assign its first runtime UUID. Keep an
 // already selected legacy link resolvable without publishing duplicate choices.
 return list(data.approvals).flatMap(r=>{
  const stable='ref:'+String(r.__sfCareIdentity),old=text(r.id)?'legacy:'+String(r.id):'';
  const id=old&&old===selected?old:careReference(stable)?stable:old;
  return id&&id.length<=500?[{id,label:lines([r.category,r.matter]).slice(0,200),record:r}]:[];
 });
}
export function careReportProposals(section:string,data:Stored,report:Stored,documentation:Stored[],approval?:Stored):CareProposal[]{
 if(!isCareReport(section))throw new Error('Not a report section');
 const meta=record(report.meta),from=documentationDay(meta.periodFrom),to=documentationDay(meta.periodTo);
 const missing=(raw:unknown)=>raw===undefined||raw===null||raw==='';
 if(!from&&!missing(meta.periodFrom)||!to&&!missing(meta.periodTo)||from&&to&&from>to)
  throw new Fault(503,'CARE_DATA_UNSUPPORTED','Bitte den Berichtszeitraum prüfen. Ohne eindeutige Grenzen wurde keine Vorbelegung übernommen.');
 let values:Record<string,string>={};
 if(section==='report-initial'){
  const derived=record(data.derived),income=list(record(data.livelihood).income).map(r=>norm([r.category,r.description,r.provider].map(text).join(' '))).join(' ');
  const employment=text(derived.employment)?'Arbeitsverhältnis':/erwerbsminder/.test(income)?'erwerbsgemindert':/rente|pension/.test(income)?'Rente':/arbeitslos|alg 1|arbeitslosengeld/.test(income)?'arbeitslos':/tagesstruktur|werkstatt|beschaftigungsangebot/.test(income)?'Beschäftigungsangebot / Tagesstruktur':'';
  values={...healthReport(data),...housingReport(data,from,to),...planningReport(data),...socialReport(data,documentation,from,to),care_allowance:allowanceReport(data,from,to),employer_occupation:text(derived.employment),employment_status:employment};
 }else if(['report-annual_assets','report-annual_noassets'].includes(section))values={contact_description:documentedTexts(documentation,'annual.contact_description',from,to).join('\n'),other_report:documentedTexts(documentation,'annual.other_report',from,to).join('\n')};
 else if(section==='report-closing')values={changes_since_last:documentedTexts(documentation,'closing.changes_since_last',from,to).join('\n')};
 else {const candidates=careReportSources(data,meta.approvalId).filter(r=>r.id===meta.approvalId);if(text(meta.approvalId)&&!approval&&!candidates.length)throw new Fault(503,'CARE_DATA_UNSUPPORTED','Die verknüpfte Genehmigung fehlt. Bitte eine gültige Quelle wählen.');if(candidates.length>1)throw new Fault(503,'CARE_DATA_UNSUPPORTED','Die Genehmigungskennung ist nicht eindeutig.');approval=approval??candidates[0]?.record;if(approval)values={ca_art:text(approval.category),ca_vorgang:text(approval.matter),ca_wille:text(approval.wille),ca_beschluss:text(approval.decisionDate),ca_umsetzung:text(approval.umsetzungDate),'ca_begruendung.promptNotes':text(approval.note)};}
 const fields=careSection(section).fields,proposals=Object.entries(values).map(([key,value])=>({key,value,source:'care-report',protected:proposalProtected(report,key),tooLong:value.length>(fields.find(f=>f.key===key)?.max??0)}));
 if(JSON.stringify(proposals).length>500000)throw new Fault(422,'REPORT_LIMIT','Die Vorbelegung überschreitet die geprüfte Größe. Es wurde nichts übernommen.');return proposals;
}
