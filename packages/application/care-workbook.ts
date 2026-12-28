import {Fault} from '@betreuungsbuero/contracts';
import {careInvalid,careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {careWorkbookSections} from '@betreuungsbuero/contracts/care-legacy-export';
import type {LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
type Read=(section:string,entry?:string,cursor?:string)=>Promise<CarePage>;
export async function careWorkbookSnapshot(read:Read,caseId:string):Promise<LegacyCareExport>{
 const sections:LegacyCareExport['sections']=[];let revision:number|undefined,title='';
 function check(page:CarePage){if(revision===undefined){revision=page.revision;title=page.title;}if(page.caseId!==caseId||page.revision!==revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde während der Arbeitsmappenausgabe geändert. Bitte erneut ausgeben.');}
 for(const id of careWorkbookSections){
  const first=await read(id);check(first);const pages:CarePage[]=[];
  if(!careSection(id).list)pages.push(first);else{
   if(first.total>100)throw careInvalid('Originalarbeitsmappe: höchstens 100 Einträge je Fachabschnitt.');let page=first;
   while(true){check(page);for(const item of page.items){const record=await read(id,item.entry);if(id==='documentation'){if(record.caseId!==caseId||!record.record||record.section!==id)throw careInvalid('Dokumentationseintrag fehlt.');}else check(record);pages.push(record);}if(!page.next)break;page=await read(id,'',page.next);}
   if(pages.length!==first.total)throw new Fault(412,'REVISION_CONFLICT','Die Liste wurde während der Ausgabe geändert.');
  }
  sections.push({id,pages});
 }
 return {caseId,revision:revision!,title,sections};
}
export async function checkCareWorkbook(read:Read,model:LegacyCareExport){
 const conflict=()=>new Fault(412,'REVISION_CONFLICT','Der Fall oder seine Dokumentation wurde vor Abschluss der Ausgabe geändert.');
 for(const {id,pages} of model.sections){let page=await read(id);if(page.caseId!==model.caseId||page.revision!==model.revision)throw conflict();
  if(id==='documentation'){const entries:string[]=[];for(;;){if(page.caseId!==model.caseId||page.revision!==model.revision)throw conflict();entries.push(...page.items.map(i=>i.entry));if(!page.next)break;page=await read(id,'',page.next);}if(JSON.stringify(entries)!==JSON.stringify(pages.map(p=>p.record!.entry)))throw conflict();
   for(const original of pages){const current=await read(id,original.record!.entry);if(current.caseId!==model.caseId||current.revision!==original.revision||JSON.stringify(current.record?.values)!==JSON.stringify(original.record!.values))throw conflict();}
  }
 }
} 
