import {reportPeriod} from '@betreuungsbuero/domain/care-reports';
import {careHistorySnapshot,checkCareHistory} from './care-workbook-history.ts';
import type {FinanceWorkbook} from '@betreuungsbuero/contracts/finance-workbook';
import {careDashboardReport} from './care-dashboard-export.ts';
import {careWorkbookSnapshot,checkCareWorkbook} from './care-workbook.ts';
import {careWorkbookProofChanges} from '@betreuungsbuero/contracts/care-workbook-proof';
import type {LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
import {legacyCareChanges,parseLegacyCareCommand,type LegacyCareCommand,type LegacyWorkbook} from '@betreuungsbuero/contracts/care-legacy-table';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
import {careTableRows,careTableChanges} from '@betreuungsbuero/contracts/care-table';
import {parseCareTable,careTableSection,type CareTableCommand} from '@betreuungsbuero/contracts/care-table';
import {parseAttachment,type CareAttachmentCommand,type CareAttachments,type CareAttachmentReceipt} from '@betreuungsbuero/contracts/care-attachments';
import type {SummaryQuery,CareSummary} from '@betreuungsbuero/contracts/care-summary';
import {Fault} from '@betreuungsbuero/contracts';
import type {CareDashboardQuery,CareDashboardPage} from '@betreuungsbuero/contracts/care-dashboard';
import {actorId,resourceId} from './access.ts';
import {careReference,parseCareCommand,careSection,careOffset,careInvalid,type CarePage,type CareCommand,type CareReceipt,type CareHistory} from '@betreuungsbuero/contracts/care';
export interface CareRepository {
  importLegacyTable(actor:string,command:LegacyCareCommand):Promise<import('@betreuungsbuero/contracts').Receipt>;
  importTable(actor:string,command:CareTableCommand):Promise<import('@betreuungsbuero/contracts').Receipt>;
  tableReceipt(actor:string,id:string,mutation:string):Promise<import('@betreuungsbuero/contracts').Receipt>;
  attachments(actor:string,id:string,section:string,entry:string,after:string):Promise<CareAttachments>;
  attach(actor:string,command:CareAttachmentCommand):Promise<CareAttachmentReceipt>;
  attachmentReceipt(actor:string,id:string,mutation:string):Promise<CareAttachmentReceipt>;
  legacyCase(actor:string,legacyId:string):Promise<string>;
  summary(actor:string,id:string,query:SummaryQuery):Promise<CareSummary>;
  dashboard(actor:string,query:CareDashboardQuery):Promise<CareDashboardPage>;
  read(actor:string,id:string,section:string,entry:string,cursor:number):Promise<CarePage>;
  change(actor:string,command:CareCommand):Promise<CareReceipt>;
  receipt(actor:string,id:string,mutation:string):Promise<CareReceipt>;
  history(actor:string,id:string,section:string,before:number):Promise<CareHistory[]>;
}
export type CareFiles={financeSnapshot?:(actor:string,id:string)=>Promise<FinanceWorkbook>;financeCheck?:(actor:string,model:FinanceWorkbook)=>Promise<void>;pdf:(report:FinanceReport)=>Promise<Uint8Array>;table:(rows:string[][],format:'csv'|'xlsx'|'ods',name:string)=>Promise<Uint8Array>;readTable:(bytes:Uint8Array)=>string[][];readLegacyTable?:(bytes:Uint8Array)=>LegacyWorkbook;legacyExport?:(model:LegacyCareExport)=>Promise<Uint8Array>};
export function care(repo:CareRepository,files?:CareFiles){const service={
  async originalWorkbook(actor:string|null,id:string,includeFinance=false,includeHistory=false){if(typeof includeHistory!=='boolean'||typeof includeFinance!=='boolean'||!files?.legacyExport)throw careInvalid('Originalarbeitsmappenausgabe fehlt.');const read=(section:string,entry='',cursor='0')=>service.read(actor,id,section,entry,cursor),model=await careWorkbookSnapshot(read,resourceId(id));if(includeFinance){if(!files.financeSnapshot||!files.financeCheck)throw careInvalid('Finanzarbeitsmappe ist nicht eingerichtet.');model.finance=await files.financeSnapshot(actorId(actor),resourceId(id));if(model.finance.revision!==model.revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde während der Ausgabe geändert.');}if(includeHistory)model.history=await careHistorySnapshot((section,before)=>service.history(actor,id,section,before),model.revision);const bytes=await files.legacyExport(model);await checkCareWorkbook(read,model);if(model.finance)await files.financeCheck!(actorId(actor),model.finance);if(model.history)await checkCareHistory((section,before)=>service.history(actor,id,section,before),model.revision,model.history);return bytes;},
  async workbookProofPreview(actor:string|null,id:string,section:string,bytes:Uint8Array,mutationId:string){const pages=await service.tablePages(actor,id,section);if(pages.some(p=>!p.canWrite))throw new Fault(403,'WRITE_FORBIDDEN','Keine Schreibberechtigung.');if(!files?.readLegacyTable)throw careInvalid('Verarbeitung ursprünglicher Arbeitsmappen fehlt.');return careWorkbookProofChanges(files.readLegacyTable(bytes),pages,mutationId);},
  async legacyTablePreview(actor:string|null,id:string,section:string,bytes:Uint8Array,mutationId:string){const page=await service.read(actor,id,section);if(!page.canWrite)throw new Fault(403,'WRITE_FORBIDDEN','Keine Schreibberechtigung.');if(!files?.readLegacyTable)throw careInvalid('Verarbeitung ursprünglicher Arbeitsmappen fehlt.');const book=files.readLegacyTable(bytes);if(book.sheets.some(s=>s.name==='Exportnachweis'))throw careInvalid('Diese Ausgabe enthält bereits Eintragskennungen. Bitte „Exportnachweis prüfen“ in der Tabellenbearbeitung verwenden, damit keine doppelten Listeneinträge entstehen.');return legacyCareChanges(book,page,mutationId);},
  importLegacyTable:(actor:string|null,value:unknown)=>repo.importLegacyTable(actorId(actor),parseLegacyCareCommand(value)),
  async dashboardExport(actor:string|null,q:CareDashboardQuery,format:'pdf'|'csv'|'xlsx'|'ods'){const page=await repo.dashboard(actorId(actor),q);if(!files)throw careInvalid('Ausgabeadapter fehlt.');const report=careDashboardReport(q,page,new Date().toISOString());return format==='pdf'?files.pdf(report):files.table([[report.title],[report.sections[0].total],report.tables![0].columns,...report.tables![0].rows],format,'Betreuungsübersicht');},
  async tableExport(actor:string|null,id:string,section:string){const pages=await service.tablePages(actor,id,section);if(!files)throw careInvalid('Tabellenverarbeitung fehlt in dieser Installation.');return files.table(careTableRows(pages),'xlsx','Fachangaben');},
  async tablePreview(actor:string|null,id:string,section:string,bytes:Uint8Array,mutationId:string){if(!files)throw careInvalid('Tabellenverarbeitung fehlt in dieser Installation.');return careTableChanges(files.readTable(bytes),await service.tablePages(actor,id,section),mutationId);},
  importTable:(actor:string|null,value:unknown)=>repo.importTable(actorId(actor),parseCareTable(value)),
  tableReceipt:(actor:string|null,id:string,mutation:string)=>repo.tableReceipt(actorId(actor),resourceId(id),resourceId(mutation)),
  async tablePages(actor:string|null,id:string,section:string){const spec=careTableSection(section),list=await service.read(actor,id,section),pages:CarePage[]=[];if(!spec.list)return [list];if(list.total>100)throw careInvalid('Für die Tabellenbearbeitung sind höchstens 100 Einträge je Abschnitt möglich.');let page=list;while(true){for(const item of page.items){const p=await service.read(actor,id,section,item.entry);if(p.revision!==list.revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde während der Ausgabe geändert.');pages.push(p);}if(!page.next)break;page=await service.read(actor,id,section,'',page.next);}if(!pages.length)throw careInvalid('Zuerst einen Eintrag im Fachformular anlegen.');return pages;},
  attachments:async(actor:string|null,id:string,section:string,entry:string,after='')=>{careSection(section);if(after)resourceId(after);return repo.attachments(actorId(actor),resourceId(id),section,entry,after);},
  attach:async(actor:string|null,value:unknown)=>repo.attach(actorId(actor),parseAttachment(value)),
  attachmentReceipt:async(actor:string|null,id:string,mutation:string)=>repo.attachmentReceipt(actorId(actor),resourceId(id),resourceId(mutation)),
  legacyCase:async(actor:string|null,legacyId:string)=>{const who=actorId(actor);if(typeof legacyId!=='string'||!legacyId||legacyId.length>500||legacyId.includes('\0'))throw careInvalid();return repo.legacyCase(who,legacyId);},
  summary:async(actor:string|null,id:string,query:SummaryQuery)=>repo.summary(actorId(actor),resourceId(id),query),
  dashboard:async(actor:string|null,query:CareDashboardQuery)=>repo.dashboard(actorId(actor),query),
  async read(actor:string|null,id:string,section:string,entry='',cursor='0',officeDay?:string){
    const spec=careSection(section);
    const bound=(input:string)=>{const parts=input.split('@');if(parts.length>2)throw careInvalid();return {value:parts[0],revision:parts.length===2?careOffset(parts[1]):null};};
    const target=bound(entry),pageCursor=bound(cursor);
    if(target.value&&target.value!=='new'){if(section==='documentation')resourceId(target.value);else if(!careReference(target.value))careOffset(target.value);}
    if(!spec.list&&target.value)throw careInvalid();
    let page:CarePage;
    try{page=await repo.read(actorId(actor),resourceId(id),section,target.value,careOffset(pageCursor.value));}
    catch(error){if(error instanceof Fault&&error.status===404&&target.revision!==null){const current=await repo.read(actorId(actor),resourceId(id),section,'',0);if(current.revision!==target.revision)throw new Fault(412,'REVISION_CONFLICT','Die Liste wurde inzwischen geändert. Der frühere Eintrag wurde nicht ausgewählt.');}throw error;}
    if(target.revision!==null&&target.revision!==page.revision||pageCursor.revision!==null&&pageCursor.revision!==page.revision)throw new Fault(412,'REVISION_CONFLICT','Die Liste wurde inzwischen geändert. Bitte den Bereich erneut öffnen; es wurde kein anderer Eintrag ausgewählt.');
    if(spec.list&&section!=='documentation')page.items=page.items.map(item=>({...item,entry:careReference(item.entry)?item.entry:`${item.entry}@${page.revision}`}));
    if(page.linkedEntries)page.linkedEntries=page.linkedEntries.map(item=>({...item,entry:item.available&&!careReference(item.entry)?item.entry+'@'+page.revision:item.entry}));
    if(page.next)page.next=`${page.next}@${page.revision}`;
    if(officeDay&&page.record&&['report-initial','report-closing','report-annual_assets','report-annual_noassets'].includes(section)){
      try{
        const master=await repo.read(actorId(actor),resourceId(id),'care','',0);
        if(master.revision===page.revision&&master.record){
          const suggested=reportPeriod(section,master.record.values,officeDay);
          if(suggested)page.periodProposal=suggested;
        }
      }catch(error){
        // No master-data permission or unavailable historic format. The existing
        // report remains usable and no master values are sent to the browser.
        if(!(error instanceof Fault)||!['WRITE_FORBIDDEN','CARE_DATA_UNSUPPORTED'].includes(error.code))throw error;
      }
    }
    return page;
  },
  change:async(actor:string|null,command:unknown)=>repo.change(actorId(actor),parseCareCommand(command)),
  receipt:async(actor:string|null,id:string,mutation:string)=>repo.receipt(actorId(actor),resourceId(id),resourceId(mutation)),
  history:async(actor:string|null,id:string,section:string,before='0')=>{careSection(section);return repo.history(actorId(actor),resourceId(id),section,careOffset(before));},
};return service;}
export type Care=ReturnType<typeof care>;
