import {embeddedPdfReports,importedReport} from './care-report-import.ts';
import {careInvalid} from '@betreuungsbuero/contracts/care';
import {isCareReport} from '@betreuungsbuero/contracts/care-reports';
import {sqliteArchiveInstant,type CareImportMapping,type CareImportPlan,type CareImportCase} from '@betreuungsbuero/contracts/care-import';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {careImportRights} from './care-import-rights.ts';
type Row=Record<string,unknown>;
export type CareImportTables=Record<string,Row[]>;
function object(v:unknown):Row{if(!v||typeof v!=='object'||Array.isArray(v))throw careInvalid('Ein Altbestand hat ein unbekanntes Objektformat.');return structuredClone(v) as Row;}
function json(v:unknown):Row{if(typeof v!=='string')throw careInvalid('Ein ursprünglicher JSON-Text fehlt.');return object(parseJson(v));}
function array(v:unknown):Row[]{if(v===undefined)return [];if(!Array.isArray(v)||v.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw careInvalid('Eine ursprüngliche Fachliste ist beschädigt.');return structuredClone(v);}
function merge(target:Row,source:Row){for(const [key,value] of Object.entries(source)){if(Object.hasOwn(target,key)&&JSON.stringify(target[key])!==JSON.stringify(value))throw careInvalid('Mehrere Bestände enthalten abweichende Angaben zum selben Feld.');Object.defineProperty(target,key,{value:structuredClone(value),enumerable:true,configurable:true,writable:true});}return target;}
const txt=(v:unknown)=>typeof v==='string'?v:typeof v==='number'?String(v):'';
export function projectCareImport(tables:CareImportTables,mapping:CareImportMapping):Omit<CareImportPlan,'mappingIdentity'|'sourceRows'>{
 const rows=tables.cases??[];if(rows.length!==mapping.cases.length||new Set(rows.map(r=>r.id)).size!==rows.length)throw careInvalid('Die Fallzuordnung ist nicht vollständig.');
 const {managers,grants}=careImportRights(tables.users??[],tables.case_access??[],rows,mapping);
 const monitors=(tables.office_json??[]).filter(r=>r.key==='kontaktmonitor');if(monitors.length>1)throw careInvalid('Der Kontaktmonitor ist mehrfach vorhanden.');
 const monitorEntries=monitors.length?array(json(monitors[0].data_json).entries):[];
 const caseIds=new Set(rows.map(r=>txt(r.id)));
 for(const name of ['case_reports','case_doku_entries','case_contacts','betreuung_overview_entries'])for(const row of tables[name]??[])if(!caseIds.has(txt(row.case_id)))throw careInvalid('Ein ursprünglicher Datensatz hat keine eindeutige Fallzuordnung.');
 if(monitorEntries.some(r=>!caseIds.has(txt(r.caseId)))||new Set(monitorEntries.map(r=>txt(r.caseId))).size!==monitorEntries.length)throw careInvalid('Der alte Kontaktmonitor muss ausdrücklich einer vorhandenen Fallkennung zugeordnet werden.');
 const cases:CareImportCase[]=rows.map(row=>{const id=txt(row.id),binding=mapping.cases.find(c=>c.legacyId===id);if(!binding)throw careInvalid('Eine Fallkennung ist nicht zugeordnet.');
  const data=json(row.stammdaten_json),title=txt(row.label),fileNumber=txt(row.file_number);if(!title.trim()||title.length>200||fileNumber.length>100)throw careInvalid('Eine Fallbezeichnung muss vor der Übernahme geprüft werden.');
  const h=data.healthInfo===undefined?{}:object(data.healthInfo);if(h.notes===undefined)h.notes='';if(typeof h.notes!=='string')throw careInvalid('Die Gesundheitsnotiz hat ein unbekanntes Format.');data.healthInfo=h;
  const profile=data.contactProfile===undefined?{}:object(data.contactProfile),monitor=monitorEntries.find(r=>txt(r.caseId)===id);
  if(monitor){const values=Object.fromEntries(['turnusDays','baseline','active','lastContact','lastArt'].filter(k=>Object.hasOwn(monitor,k)).map(k=>[k,monitor[k]]));merge(profile,values);data.contactProfile=profile;}
  const overview=array(data.careOverviewEntries);
  for(const item of (tables.betreuung_overview_entries??[]).filter(r=>txt(r.case_id)===id)){const next={id:txt(item.id),periodStart:txt(item.period_start),aenderungsart:txt(item.aenderungsart),uebergabeAn:txt(item.uebergabe_an)},matches=overview.filter(r=>r.periodStart===next.periodStart);if(matches.length>1)throw careInvalid('Ein Meldezeitraum ist mehrfach vorhanden.');if(matches.length)merge(matches[0],next);else overview.push(next);}
  if(overview.length)data.careOverviewEntries=overview;
  const rawDocs=(tables.case_doku_entries??[]).filter(r=>txt(r.case_id)===id),embedded=array(data.documentationEntries),docs=new Map<string,Row>();
  for(const d of rawDocs){const key=txt(d.id);if(!key||docs.has(key))throw careInvalid('Eine alte Dokumentationskennung ist nicht eindeutig.');docs.set(key,json(d.data_json));}
  for(const d of embedded){const key=txt(d.id);if(!key)throw careInvalid('Ein eingebetteter Dokumentationseintrag benötigt eine ausdrückliche Kennungszuordnung.');if(docs.has(key))merge(docs.get(key)!,d);else docs.set(key,d);}
  if(binding.documentation.length!==docs.size)throw careInvalid('Die Dokumentationszuordnung ist nicht vollständig.');
  const documentation=[...docs].map(([legacyId,value])=>{const mapped=binding.documentation.find(d=>d.legacyId===legacyId);if(!mapped)throw careInvalid('Eine Dokumentationskennung ist nicht zugeordnet.');return {legacyId,runtimeId:mapped.runtimeId,data:value};});
  // The exact source string and any embedded representation remain in immutable import evidence.
  delete data.documentationEntries;
  const reports:CareImportCase['reports']=[];
  // The normalized AP15 store drives the editor and AP20 report snapshots.
  // Some older installations kept report data embedded in stammdaten_json.
  const embeddedReports=data.reports===undefined?{}:object(data.reports);
  const knownReports=new Map<string,Row>();
  const addressed=new Set<string>();
  for(const [name,value] of Object.entries(embeddedReports)){
   if(isCareReport('report-'+name))knownReports.set(name,importedReport(name,value));
  }
  for(const r of (tables.case_reports??[]).filter(r=>txt(r.case_id)===id)){
   const name=txt(r.report_id);
   if(!embeddedPdfReports.has(name)&&!isCareReport('report-'+name))continue;
   if(addressed.has(name))throw careInvalid('Ein Bericht ist mehrfach vorhanden.');
   addressed.add(name);
   const report=importedReport(name,json(r.data_json),Object.hasOwn(embeddedReports,name)?embeddedReports[name]:undefined);
   if(embeddedPdfReports.has(name))embeddedReports[name]=report;
   else knownReports.set(name,report);
  }
  for(const [name,report] of knownReports){
   reports.push({section:'report-'+name,data:report});
   delete embeddedReports[name];
  }
  if(Object.keys(embeddedReports).length)data.reports=embeddedReports;
  else delete data.reports;
  if(![undefined,null,false,true,0,1,'0','1'].includes(row.archived as never))throw careInvalid('Der ursprüngliche Archivstatus muss geprüft werden.');
  const archived=row.archived===true||row.archived===1||row.archived==='1',archivedAt=archived?sqliteArchiveInstant(row.archived_at):null;if(archived&&!archivedAt)throw careInvalid('Der Archivstatus besitzt keinen belegten Zeitpunkt.');
  return {legacyId:id,runtimeId:binding.runtimeId,title,fileNumber,archivedAt,data,raw:structuredClone(row),documentation,reports,grants:grants.get(id)!};
 });
 return {version:1,sourceIdentity:mapping.sourceIdentity,cases,managers};
}
