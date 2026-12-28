import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool,PoolConfig } from 'pg';
import { drainingPool } from './draining-pool.ts';
import { digest,canonical } from '@betreuungsbuero/persistence/migration-values';
import { hashFile } from '@betreuungsbuero/persistence/migration-files';
import type { MigrationPolicy,JsonRule,ColumnRule } from '@betreuungsbuero/contracts/migration';
export const migrationCase='fall_ä_0001',migrationDocument='dokument_alt_1';
const text:ColumnRule={types:['text']},integer:ColumnRule={types:['integer']};
const reference=(table:string,column:string):ColumnRule=>({types:['text'],reference:{table,column}});
const json=(rule:JsonRule):ColumnRule=>({types:['text'],json:rule});
export const migrationPolicy:MigrationPolicy={schemaVersion:1,caseJson:{table:'cases',id:'id',column:'stammdaten_json'},documents:[{table:'doc_files',id:'id',caseId:'case_id',bytes:'size',sha256:'sha256',path:'storage_relpath'},{table:'doc_versions',id:'id',version:'version',bytes:'size',sha256:'sha256',path:'storage_relpath'}],localOnlyUsers:{table:'users',online:'allow_online'},tables:{
  users:{identity:['id'],columns:{id:integer,username:text,password_hash:text,allow_online:{types:['integer'],values:['1']}}},
  cases:{identity:['id'],columns:{id:text,label:{types:['null','text']},created_by:{types:['integer'],reference:{table:'users',column:'id'}},stammdaten_json:json({type:'object',properties:{person:{type:'object',properties:{name:{type:'string'},birthDate:{type:'string',format:'day'}}},healthInfo:{type:'object',properties:{notes:{type:'string'}}},amount:{type:'string',format:'eur'},empty:{type:'string'},nullable:{type:'null'},items:{type:'array',items:{type:'object',properties:{id:{type:'string'},value:{type:'boolean'}}}}}})}},
  case_doku_entries:{identity:['id'],columns:{id:text,case_id:reference('cases','id'),data_json:json({type:'object',properties:{date:{type:'string',format:'day'},note:{type:'string'},fileId:{type:'string',reference:{table:'doc_files',column:'id'}}}})}},
  case_access:{identity:['user_id','case_id'],columns:{user_id:{types:['integer'],reference:{table:'users',column:'id'}},case_id:reference('cases','id')}},
  doc_files:{identity:['id'],columns:{id:text,case_id:reference('cases','id'),size:integer,sha256:text,storage_relpath:text}},
  doc_versions:{identity:['id'],columns:{id:text,file_id:reference('doc_files','id'),version:integer,size:integer,sha256:text,storage_relpath:text}},
  office_json:{identity:['key'],columns:{key:text,data_json:json({type:'object',properties:{enabled:{type:'boolean'},secretCiphertext:{type:'string'}}})}},
  intake_files:{identity:['id'],columns:{id:text,data:{types:['blob']}}},
  exact_values:{identity:['id'],columns:{id:integer,absent:{types:['null']},empty:text,unicode:text,large_integer:integer,real_number:{types:['real']},opaque:text}},
}};
export async function migrationSnapshot(root:string,mutate?:(db:DatabaseSync)=>void) {
  await mkdir(root,{mode:0o700});await mkdir(join(root,'files'));
  const db=new DatabaseSync(join(root,'source.sqlite'));
  try{
    db.exec(await readFile(new URL('../../tests/fixtures/migration.sql',import.meta.url),'utf8'));
    db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(91,'synthetic-user','DO_NOT_LOG_PASSWORD_HASH',1);
    const data={person:{name:'Synthetisch Ä',birthDate:'1980-02-29'},healthInfo:{notes:'Keine echten Falldaten.'},amount:'123456789012345.67',empty:'',nullable:null,items:[{id:'old-entry-01',value:false}]};
    db.prepare('INSERT INTO cases VALUES(?,?,?,?)').run(migrationCase,'Referenzfall',91,JSON.stringify(data));
    db.prepare('INSERT INTO cases VALUES(?,?,?,?)').run('legacy-id-without-uuid',null,91,JSON.stringify({...data,healthInfo:{notes:''}}));
    db.prepare('INSERT INTO case_access VALUES(?,?)').run(91,migrationCase);
    db.prepare('INSERT INTO case_doku_entries VALUES(?,?,?)').run('eintrag-alt',migrationCase,JSON.stringify({date:'2026-09-28',note:'synthetisch',fileId:migrationDocument}));
    const bytes=Buffer.from('Synthetic current document'),old=Buffer.from('Synthetic old document');
    await writeFile(join(root,'files/current.bin'),bytes);await writeFile(join(root,'files/old.bin'),old);
    db.prepare('INSERT INTO doc_files VALUES(?,?,?,?,?)').run(migrationDocument,migrationCase,bytes.length,digest(bytes),'files/current.bin');
    db.prepare('INSERT INTO doc_versions VALUES(?,?,?,?,?,?)').run('version_alt_1',migrationDocument,1,old.length,digest(old),'files/old.bin');
    db.prepare('INSERT INTO office_json VALUES(?,?)').run('settings',JSON.stringify({enabled:false,secretCiphertext:'DO_NOT_LOG_SECRET_CIPHERTEXT'}));
    db.prepare('INSERT INTO intake_files VALUES(?,?)').run('blob-old-id',Buffer.alloc(256*1024,37));
    db.prepare('INSERT INTO exact_values VALUES(?,?,?,?,?,?,?)').run(1,null,'','Ä',9223372036854775807n,0.125,'a\u0000b');
    mutate?.(db);
  }finally{db.close();}
  const current=await hashFile(join(root,'files/current.bin')),old=await hashFile(join(root,'files/old.bin'));
  const manifest={schemaVersion:1,purpose:'isolated-migration-copy',databaseSha256:(await hashFile(join(root,'source.sqlite'))).sha256,files:[{table:'doc_files',id:migrationDocument,version:'current',relativePath:'files/current.bin',...current},{table:'doc_versions',id:'version_alt_1',version:'1',relativePath:'files/old.bin',...old}]};
  await writeFile(join(root,'snapshot.json'),canonical(manifest)+'\n',{mode:0o600});return root;
}
export async function migrationTarget(admin:Pool,options:PoolConfig) {
  const database='sf_ap10_'+randomUUID().replaceAll('-','');
  await admin.query(`CREATE DATABASE "${database}"`);await admin.query(`COMMENT ON DATABASE "${database}" IS 'AP10 isolated migration target'`);
  const config={...options,database},managed=drainingPool(config);return {...managed,config,database};
}
