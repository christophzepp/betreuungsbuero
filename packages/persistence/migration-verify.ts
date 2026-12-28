import type {Pool,PoolClient} from 'pg';
import {join} from 'node:path';
import type {MigrationReader} from '@betreuungsbuero/application/migration-ports';
import type {MigrationPolicy,MigrationIssue} from '@betreuungsbuero/contracts/migration';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {textValue,scalar,canonical,jsonNumbersExact} from './migration-values.ts';
import {hashFile,containedFile,snapshotFiles} from './migration-files.ts';
import {jsonbCompatible} from './migration-policy.ts';
export function* jsonDifferences(left:unknown,right:unknown,path:number[]=[]):Generator<number[]> {
  if(canonical(left)===canonical(right))return;
  if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right)){yield path;return;}
  const keys=[...new Set([...Object.keys(left),...Object.keys(right)])].sort();
  for(let i=0;i<keys.length;i++){const key=keys[i];if(!Object.hasOwn(left,key)||!Object.hasOwn(right,key)){yield [...path,i];continue;}yield* jsonDifferences((left as Record<string,unknown>)[key],(right as Record<string,unknown>)[key],[...path,i]);}
}
export async function* verifyProjection(reader:MigrationReader,db:Pool|PoolClient,policy:MigrationPolicy):AsyncIterable<MigrationIssue> {
  const tables=await reader.tables(),index=tables.findIndex(t=>t.name===policy.caseJson.table);if(index<0){yield {code:'CASE_TABLE_MISSING'};return;}
  const table=tables[index],idIndex=table.columns.findIndex(c=>c.name===policy.caseJson.id),jsonIndex=table.columns.findIndex(c=>c.name===policy.caseJson.column);let count=0;
  for await(const row of reader.rows(table.name)){
    let raw:string,value:unknown,id:string|null;
    try{raw=textValue(row.cells[jsonIndex]);value=parseJson(raw);id=scalar(row.cells[idIndex]);if(!id||!jsonNumbersExact(raw)||!jsonbCompatible(value)||!jsonbCompatible(id))throw new Error();}catch{yield {code:'CASE_PROJECTION_BLOCKED',table:index,row:row.ordinal};continue;}
    count++;const actual=(await db.query('SELECT id,raw_json,data,revision,source_table,source_row FROM sf_cases WHERE id=$1',[id])).rows[0];
    if(!actual){yield {code:'CASE_MISSING',table:index,row:row.ordinal};continue;}
    if(actual.raw_json!==raw||actual.revision!=='1')yield {code:'CASE_ARCHIVE_MISMATCH',table:index,row:row.ordinal};
    if(actual.source_table!==table.name||Number(actual.source_row)!==row.ordinal)yield {code:'CASE_SOURCE_REFERENCE_MISMATCH',table:index,row:row.ordinal};
    for(const path of jsonDifferences(value,actual.data))yield {code:'CASE_JSON_FIELD_MISMATCH',table:index,row:row.ordinal,column:jsonIndex,path};
  }
  if(Number((await db.query('SELECT count(*) n FROM sf_cases')).rows[0].n)!==count)yield {code:'CASE_COUNT_MISMATCH'};
}
export async function* verifyArchive(db:Pool|PoolClient,root:string,databaseSha256:string):AsyncIterable<MigrationIssue>{
  try{if((await hashFile(join(root,databaseSha256))).sha256!==databaseSha256)yield {code:'SOURCE_ARCHIVE_MISMATCH'};}catch{yield {code:'SOURCE_ARCHIVE_MISMATCH'};}
  const refs=(await db.query('SELECT ordinal,reference,object_sha256,state FROM sf_document_references ORDER BY ordinal')).rows;
  for(const ref of refs)if(ref.object_sha256!==ref.reference.sha256||ref.state!=='retained')yield {code:'DOCUMENT_STORAGE_REFERENCE_MISMATCH',row:ref.ordinal};
}
export async function* verifyObjects(reader:MigrationReader,root:string):AsyncIterable<MigrationIssue> {
  const seen=new Set<string>();
  async function matches(sha256:string,bytes:number){if(!/^[a-f0-9]{64}$/.test(sha256)||sha256.length!==64)return false;const key=sha256+':'+bytes;if(seen.has(key))return true;
    try{const actual=await hashFile(join(root,sha256));if(actual.sha256!==sha256||actual.bytes!==bytes)return false;seen.add(key);return true;}catch{return false;}}
  const tables=await reader.tables();
  for(let table=0;table<tables.length;table++)for await(const row of reader.rows(tables[table].name))for(let column=0;column<row.cells.length;column++){
    const cell=row.cells[column];if(cell.type==='blob'&&!await matches(cell.sha256,cell.bytes))yield {code:'BLOB_OBJECT_MISMATCH',table,row:row.ordinal,column};
  }
  const refs=await reader.documents();for(let row=0;row<refs.length;row++)if(!await matches(refs[row].sha256,refs[row].bytes))yield {code:'DOCUMENT_OBJECT_MISMATCH',row};
}
export async function* verifySourceFiles(reader:MigrationReader,root:string):AsyncIterable<MigrationIssue>{
  const refs=await reader.documents(),allowed=new Set(['snapshot.json','source.sqlite',...refs.map(r=>r.relativePath)]);let row=0;
  for await(const file of snapshotFiles(root)){if(!allowed.has(file))yield {code:'UNLISTED_SOURCE_FILE',row};row++;}
  for(let row=0;row<refs.length;row++)try{
    const actual=await hashFile(await containedFile(root,refs[row].relativePath));if(actual.sha256!==refs[row].sha256||actual.bytes!==refs[row].bytes)yield {code:'SOURCE_DOCUMENT_CHANGED',row};
  }catch{yield {code:'SOURCE_DOCUMENT_MISSING',row};}
}
