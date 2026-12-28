import {Fault} from '@betreuungsbuero/contracts';
import {careSection,careInvalid,type CareHistory} from '@betreuungsbuero/contracts/care';
import {careWorkbookSections,type CareWorkbookHistory} from '@betreuungsbuero/contracts/care-legacy-export';
type ReadHistory=(section:string,before:string)=>Promise<CareHistory[]>;
const conflict=()=>new Fault(412,'REVISION_CONFLICT','Der Betreuungsverlauf wurde während der Ausgabe geändert oder ist nicht eindeutig fortsetzbar. Bitte erneut ausgeben.');
const limit=()=>careInvalid('Der Betreuungsverlauf überschreitet 10.000 Änderungen oder 4 MiB Daten. Es wird keine unvollständige Arbeitsmappe ausgegeben.');
/** Only the existing permission-filtered field history is exported; raw case blobs never enter this path. */
export async function careHistorySnapshot(read:ReadHistory,revision:number):Promise<CareWorkbookHistory>{
 const result:CareWorkbookHistory=[];let count=0,size=0;
 for(const section of careWorkbookSections){
  const entries:CareHistory[]=[],allowed=new Set(careSection(section).fields.map(f=>f.key));let before=0;
  for(;;){const page=await read(section,String(before));if(!Array.isArray(page)||page.length>10)throw conflict();if(!page.length)break;
   for(const raw of page){
    if(!raw||!Number.isSafeInteger(raw.revision)||raw.revision<1||raw.revision>999999999||before&&raw.revision>=before||section!=='documentation'&&raw.revision>revision)throw conflict();
    if(['at','actor','action','entry','source'].some(k=>typeof raw[k as keyof CareHistory]!=='string')||!raw.changes||typeof raw.changes!=='object'||Array.isArray(raw.changes))throw conflict();
    for(const [field,value]of Object.entries(raw.changes))if(!allowed.has(field)||!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='after,before'||value.before===undefined||value.after===undefined)throw conflict();
    // Whitelist the public record properties as well as the known field keys.
    const row:CareHistory={revision:raw.revision,at:raw.at,actor:raw.actor,action:raw.action,entry:raw.entry,source:raw.source,changes:raw.changes};const encoded=JSON.stringify(row);size+=Buffer.byteLength(encoded);if(++count>10000||size>4*1024*1024)throw limit();
    entries.push(JSON.parse(encoded));before=row.revision;
   }
  }
  result.push({section,entries});
 }
 if(Buffer.byteLength(JSON.stringify(result))>4*1024*1024)throw limit();return result;
}
export async function checkCareHistory(read:ReadHistory,revision:number,history:CareWorkbookHistory){if(JSON.stringify(await careHistorySnapshot(read,revision))!==JSON.stringify(history))throw conflict();}
