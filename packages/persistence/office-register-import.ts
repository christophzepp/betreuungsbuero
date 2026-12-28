import {originalInboxName} from './office-register-name.ts';
import {readFile,lstat} from 'node:fs/promises';import {createHash} from 'node:crypto';import {parseFragment} from 'parse5';
import {blankOffice,officeValue,type OfficeValue} from '@betreuungsbuero/contracts/office';import {canonical} from './migration-values.ts';
export const officeRegisterSourceKinds={'register-inbox':'inbox','register-archive':'document-archive','register-send':'document-send','register-receipt':'receipt'} as const;
const collections={inboxDocuments:'register-inbox',bdocArchives:'register-archive',bdocSends:'register-send',financeReceipts:'register-receipt'} as const;
const hash=(v:Uint8Array|string)=>createHash('sha256').update(v).digest('hex'),fail=(text:string)=>new Error('OFFICE_REGISTER_IMPORT_'+text);
export async function officeRegisterSource(filename:string){
 const info=await lstat(filename);if(!info.isFile()||info.isSymbolicLink()||info.size>16*1024*1024)throw fail('REGULAR_JSON_COPY_REQUIRED');const bytes=await readFile(filename),data=JSON.parse(bytes.toString());
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!Object.hasOwn(collections,k))||!Object.keys(data).length)throw fail('EXPLICIT_COLLECTIONS_REQUIRED');
 const rows:{key:string;table:string;data:Record<string,unknown>}[]=[];
 for(const [collection,table]of Object.entries(collections)){if(!Object.hasOwn(data,collection))continue;const entries=data[collection];if(!Array.isArray(entries)||entries.length>10000)throw fail('COLLECTION_LIMIT');for(const [n,row]of entries.entries()){if(!row||typeof row!=='object'||Array.isArray(row))throw fail('ROW_OBJECT_REQUIRED');rows.push({key:collection+':'+n,table,data:row});}}
 if(rows.length>10000)throw fail('ROW_LIMIT');const databaseSha256=hash(bytes);rows.sort((a,b)=>a.key.localeCompare(b.key,'en'));if(hash(await readFile(filename))!==databaseSha256)throw fail('SOURCE_CHANGED');return {databaseSha256,rows,identity:hash(canonical({databaseSha256,rows}))};
}
const text=(v:unknown)=>{if(v===undefined||v===null)return '';if(typeof v!=='string'&&typeof v!=='number'&&typeof v!=='boolean')throw fail('AMBIGUOUS_TEXT');return String(v);};
function day(v:unknown){const s=text(v),m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);return m?m[3]+'-'+m[2]+'-'+m[1]:s;}
function amount(v:unknown){if(v===null||v===undefined||v==='')return '';if(typeof v!=='string'&&typeof v!=='number')throw fail('AMBIGUOUS_AMOUNT');const s=String(v);if(!/^-?(0|[1-9]\d*)(\.\d{1,2})?$/.test(s))throw fail('AMBIGUOUS_AMOUNT');const [whole,fraction='']=s.split('.'),out=whole+'.'+fraction.padEnd(2,'0');if(typeof v==='number'&&!Number.isSafeInteger(Number(BigInt(out.replace('.','')))))throw fail('UNSAFE_NUMERIC_AMOUNT');return out;}
function htmlText(value:unknown){const fragment=parseFragment(text(value));function visit(n:any):string{return n.nodeName==='#text'?n.value:(n.childNodes??[]).map(visit).join('');}return visit(fragment).replace(/\s+/g,' ').trim();}
// All current field values are derived from the source. Only identity mappings and a
// missing display title are supplied explicitly by the reviewed owner-side plan.
export function verifyOfficeRegisterProjection(table:string,row:Record<string,any>,mapped:OfficeValue){
 if(!Object.hasOwn(officeRegisterSourceKinds,table))return;const kind=officeRegisterSourceKinds[table as keyof typeof officeRegisterSourceKinds],v=blankOffice(kind);
 const mappedId=(source:unknown,target:unknown)=>{if(text(source)){if(typeof target!=='string'||!target)throw fail('EXPLICIT_LINK_MAPPING_REQUIRED');return target;}if(target!=='')throw fail('UNEXPECTED_LINK_MAPPING');return '';};
 if(kind==='inbox'){const retention=row.retention??{};if(typeof retention!=='object'||Array.isArray(retention))throw fail('RETENTION_OBJECT_REQUIRED');Object.assign(v,{title:text(row.shortDesc)||mapped.title,caseId:mappedId(row.caseId||row.caseLabel,mapped.caseId),caseLabel:text(row.caseLabel),day:day(row.receivedDate),sender:text(row.sender),filename:originalInboxName(row),status:text(row.status),summary:text(row.summary),retentionPaper:text(retention.paper),retentionDigital:text(retention.digital),retentionReason:text(retention.reason),aiNotes:text(row.aiNotes)});}
 if(kind==='document-archive'){const field=(k:string)=>row.fields?.[k]?.value;Object.assign(v,{title:text(row.docTitle)||mapped.title,caseId:mappedId(row.caseId||row.caseLabel,mapped.caseId),caseLabel:text(row.caseLabel),label:text(row.label),at:text(row.atDE||row.at),subject:text(field('bl_subject')),recipient:text(field('bl_recipient_name')),body:htmlText(field('bl_body'))});}
 if(kind==='document-send')Object.assign(v,{title:text(row.docTitle)||mapped.title,caseId:mappedId(row.caseId||row.caseLabel,mapped.caseId),caseLabel:text(row.caseLabel),at:text(row.atDE||row.at),method:text(row.method),recipient:text(row.recipient),subject:text(row.subject)});
 if(kind==='receipt')Object.assign(v,{title:mapped.title,day:day(row.invoiceDate),invoiceNumber:text(row.invoiceNumber),issuer:text(row.issuer),amount:amount(row.totalAmount),filename:text(row.filename),transactionId:mappedId(row.matchedTransactionId,mapped.transactionId),budgetId:mappedId(row.matchedEntryId,mapped.budgetId),status:text(row.status),note:''});
 officeValue(v);if(canonical(v)!==canonical(mapped))throw fail('SOURCE_PROJECTION_CHANGED');
}
