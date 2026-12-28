import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFile,lstat } from 'node:fs/promises';
import { join } from 'node:path';
import type { MigrationReader } from '@betreuungsbuero/application/migration-ports';
import type { Cell,Table,LegacyRow,SnapshotManifest,SchemaObject } from '@betreuungsbuero/contracts/migration';
import { canonical,digest,identifier } from './migration-values.ts';
import { containedFile,hashFile } from './migration-files.ts';
import { parseJson } from '@betreuungsbuero/contracts/json';
export async function sqliteSnapshot(root:string,blobSink?:(chunks:AsyncIterable<Uint8Array>)=>Promise<unknown>) {
  const manifest=parseJson(await readFile(join(root,'snapshot.json'),'utf8')) as SnapshotManifest;
  const exact=(value:object,keys:string[])=>Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
  if(!manifest||manifest.schemaVersion!==1||manifest.purpose!=='isolated-migration-copy'||!Array.isArray(manifest.files)
    ||!exact(manifest,['schemaVersion','purpose','databaseSha256','files'])||typeof manifest.databaseSha256!=='string'||!/^[a-f0-9]{64}$/.test(manifest.databaseSha256)||manifest.databaseSha256.length!==64)throw new Error('SNAPSHOT_MANIFEST_INVALID');
  for(const ref of manifest.files)if(!ref||!['table','id','version','relativePath','sha256'].every(key=>typeof ref[key as keyof typeof ref]==='string')
    ||!exact(ref,['table','id','version','relativePath','bytes','sha256'])||ref.sha256.length!==64||!/^[a-f0-9]{64}$/.test(ref.sha256)||!Number.isSafeInteger(ref.bytes)||ref.bytes<0)throw new Error('SNAPSHOT_MANIFEST_INVALID');
  const path=await containedFile(root,'source.sqlite');
  for(const suffix of ['-wal','-shm','-journal'])await lstat(path+suffix).then(()=>{throw new Error('SOURCE_NOT_SEALED');},error=>{if(error.code!=='ENOENT')throw error;});
  if((await hashFile(path)).sha256!==manifest.databaseSha256)throw new Error('SOURCE_HASH_MISMATCH');
  const db=new DatabaseSync(path,{readOnly:true,allowExtension:false});
  const sourceIdentity=digest(canonical(manifest));
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN');
    if(db.prepare('PRAGMA encoding').get()?.encoding!=='UTF-8')throw new Error('SOURCE_ENCODING_UNSUPPORTED');
    const checks=db.prepare('PRAGMA integrity_check').all();if(checks.length!==1||checks[0].integrity_check!=='ok')throw new Error('SOURCE_INTEGRITY');
  } catch(error){db.close();throw error;}
  let catalog:Table[]|undefined;
  function tables():Table[] {
    return catalog??=db.prepare("SELECT name,sql FROM sqlite_schema WHERE type='table' ORDER BY name COLLATE BINARY").all().map(row=>{
      const name=String(row.name),quoted=identifier(name);
      const columns=db.prepare(`PRAGMA table_xinfo(${quoted})`).all().map(c=>({name:String(c.name),declaredType:String(c.type),notNull:c.notnull===1,defaultSql:c.dflt_value===null?null:String(c.dflt_value),primaryKey:Number(c.pk),hidden:Number(c.hidden)}));
      const foreignKeys=db.prepare(`PRAGMA foreign_key_list(${quoted})`).all().map(f=>({id:Number(f.id),sequence:Number(f.seq),table:String(f.table),from:String(f.from),to:f.to===null?null:String(f.to)}));
      return {name,sql:String(row.sql??''),columns,foreignKeys};
    });
  }
  function table(name:string){const t=tables().find(t=>t.name===name);if(!t)throw new Error('TABLE_NOT_FOUND');return t;}
  function order(t:Table){const pk=t.columns.filter(c=>c.primaryKey).sort((a,b)=>a.primaryKey-b.primaryKey);return (pk.length?pk:t.columns).map(c=>identifier(c.name)+' COLLATE BINARY').join(',');}
  function statement(t:Table) {
    const fields=t.columns.flatMap((c,i)=>{const q=identifier(c.name);return [`typeof(${q}) AS t${i}`,`CASE typeof(${q}) WHEN 'text' THEN CAST(${q} AS BLOB) WHEN 'blob' THEN length(${q}) ELSE ${q} END AS v${i}`];});
    const st=db.prepare(`SELECT ${fields.join(',')} FROM ${identifier(t.name)} ORDER BY ${order(t)}`);st.setReadBigInts(true);return st;
  }
  async function cell(t:Table,ordinal:number,column:number,type:string,value:unknown):Promise<Cell> {
    if(type==='null')return {type:'null'};
    if(type==='integer')return {type:'integer',value:String(value)};
    if(type==='real'){const bytes=Buffer.alloc(8);bytes.writeDoubleBE(Number(value));return {type:'real',value:bytes.toString('hex')};}
    if(type==='text')return {type:'text',value:Buffer.from(value as Uint8Array).toString('hex')};
    if(type!=='blob')throw new Error('SQLITE_TYPE_UNSUPPORTED');
    const bytes=Number(value);if(!Number.isSafeInteger(bytes)||bytes<0)throw new Error('BLOB_TOO_LARGE');
    const st=db.prepare(`SELECT substr(${identifier(t.columns[column].name)},?,?) AS part FROM ${identifier(t.name)} ORDER BY ${order(t)} LIMIT 1 OFFSET ?`),hash=createHash('sha256');
    async function* chunks(){for(let offset=0;offset<bytes;offset+=65536){const part=st.get(offset+1,65536,ordinal)?.part as Uint8Array;hash.update(part);yield part;}}
    if(blobSink)await blobSink(chunks());else for await(const _chunk of chunks()){/* Hash only. */}
    return {type:'blob',sha256:hash.digest('hex'),bytes};
  }
  const reader:MigrationReader={
    async schemaObjects(){return db.prepare('SELECT type,name,tbl_name AS tableName,sql FROM sqlite_schema ORDER BY type,name COLLATE BINARY').all() as SchemaObject[];},
    async tables(){return tables();},
    async *rows(name){const t=table(name);let ordinal=0;for(const row of statement(t).iterate()){
      const cells:Cell[]=[];for(let i=0;i<t.columns.length;i++)cells.push(await cell(t,ordinal,i,String(row['t'+i]),row['v'+i]));yield {ordinal:ordinal++,cells};
    }},
    async find(name,column,value){const t=table(name),index=t.columns.findIndex(c=>c.name===column);if(index<0)return false;
      // Exact tagged comparison also preserves INTEGER versus TEXT identity.
      for await(const row of reader.rows(name))if(canonical(row.cells[index])===canonical(value))return true;return false;
    },
    async documents(){return manifest.files;},
  };
  let closed=false;
  return {reader,manifest,sourceIdentity,root,foreignKeyFailures:()=>db.prepare('PRAGMA foreign_key_check').all().length,
    async close(){if(!closed){closed=true;try{db.exec('ROLLBACK');}finally{db.close();}}
      if((await hashFile(path)).sha256!==manifest.databaseSha256||digest(canonical(parseJson(await readFile(join(root,'snapshot.json'),'utf8'))))!==sourceIdentity)throw new Error('SOURCE_CHANGED');}};
}
export type SqliteSnapshot=Awaited<ReturnType<typeof sqliteSnapshot>>;
