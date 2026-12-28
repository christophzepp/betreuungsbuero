import type { Pool } from 'pg';
import { mkdir,open,stat,realpath } from 'node:fs/promises';
import { join,dirname,basename,resolve,sep } from 'node:path';
import type { MigrationIssue,MigrationResult } from '@betreuungsbuero/contracts/migration';
import { parseJson } from '@betreuungsbuero/contracts/json';
import { sqliteSnapshot,type SqliteSnapshot } from './migration-source.ts';
import { migrationObjects,fileChunks,containedFile,syncDirectory,durableText } from './migration-files.ts';
import { canonical,digest,scalar,textValue,textCell,jsonNumbersExact } from './migration-values.ts';
import { readPolicy,inspectRow,jsonbCompatible,inspectJson,jsonReferences } from './migration-policy.ts';
import { assertDurability,assertIsolatedTarget,installMigrationSchema,postgresMigrationReader } from './migration-target.ts';
import { compareMigration } from './migration-compare.ts';
import { verifyProjection,verifyObjects,verifySourceFiles,verifyArchive } from './migration-verify.ts';
const safeCodes=new Set(['SOURCE_OUTPUT_OVERLAP','CLI_ARGUMENTS','TARGET_CONFIG_PERMISSIONS','TARGET_CONFIG_INVALID','COMPARE_IDENTITY_MISMATCH','TARGET_SCHEMA_DRIFT','SOURCE_CHANGED','SOURCE_HASH_MISMATCH','SOURCE_NOT_SEALED','UNSAFE_DURABILITY','TARGET_NOT_EMPTY','TARGET_NOT_ISOLATED','SCHEMA_CHECKSUM_MISMATCH','POLICY_INVALID','SNAPSHOT_MANIFEST_INVALID','SOURCE_INTEGRITY','SOURCE_ENCODING_UNSUPPORTED']);
export function safeMigrationError(error:unknown) {const e=error as {message?:string;code?:string};return safeCodes.has(e?.message??'')?e.message!:/^[0-9A-Z]{5}$/.test(e?.code??'')?'DATABASE_'+e.code:'MIGRATION_FAILED';}
export async function migrateSqlite(pool:Pool,input:{snapshot:string;policy:string;output:string}) :Promise<MigrationResult> {
  const sourceRoot=await realpath(input.snapshot),outputRoot=join(await realpath(dirname(resolve(input.output))),basename(input.output));
  if(outputRoot===sourceRoot||outputRoot.startsWith(sourceRoot+sep))throw new Error('SOURCE_OUTPUT_OVERLAP');
  const policy=readPolicy(input.policy),policyIdentity=digest(canonical(policy));await installMigrationSchema(pool);
  const db=await pool.connect();let source:SqliteSnapshot|undefined,log:Awaited<ReturnType<typeof open>>|undefined,started=false,rows=0,issues=0;
  try {
    await db.query('BEGIN');await db.query('SET LOCAL search_path=public,pg_catalog');await db.query('SELECT pg_advisory_xact_lock(8010001)');await assertIsolatedTarget(db);
    if((await db.query('SELECT 1 FROM sf_migration_run')).rowCount)throw new Error('TARGET_NOT_EMPTY');
    for(const table of ['sf_source_tables','sf_source_objects','sf_source_rows','sf_cases','sf_document_references','sf_migration_issues'])if((await db.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount)throw new Error('TARGET_NOT_EMPTY');
    await mkdir(input.output,{mode:0o700});await syncDirectory(join(input.output,'..'));
    const objects=await migrationObjects(join(input.output,'objects'));
    source=await sqliteSnapshot(input.snapshot,chunks=>objects.write(chunks));
    const databasePath=await containedFile(input.snapshot,'source.sqlite');
    await objects.write(fileChunks(databasePath),{sha256:source.manifest.databaseSha256,bytes:(await stat(databasePath)).size});
    await durableText(join(input.output,'snapshot.json'),canonical(source.manifest)+'\n');
    log=await open(join(input.output,'diagnostics.ndjson'),'wx',0o600);
    await db.query("INSERT INTO sf_migration_run(source_identity,policy_identity,state) VALUES($1,$2,'importing')",[source.sourceIdentity,policyIdentity]);
    await db.query('COMMIT');started=true;
    await db.query('BEGIN');await db.query('SET LOCAL search_path=public,pg_catalog');await db.query('SELECT pg_advisory_xact_lock(8010001)');
    const report=async(issue:MigrationIssue)=>{issues++;const {code,...location}=issue;await db.query('INSERT INTO sf_migration_issues(location,code) VALUES($1,$2)',[location,code]);await log!.writeFile(canonical(issue)+'\n');};
    const schema=await source.reader.schemaObjects();for(let i=0;i<schema.length;i++){
      await db.query('INSERT INTO sf_source_objects VALUES($1,$2)',[i,schema[i]]);
      if(['view','trigger'].includes(schema[i].type))await report({code:'UNMIGRATED_SCHEMA_BEHAVIOR',row:i});
    }
    const tables=await source.reader.tables();
    for(let index=0;index<tables.length;index++){
      const table=tables[index],rule=Object.hasOwn(policy.tables,table.name)?policy.tables[table.name]:undefined;
      await db.query('INSERT INTO sf_source_tables VALUES($1,$2,$3)',[index,table.name,table]);
      if(!rule)await report({code:'UNKNOWN_TABLE',table:index});
      else {
        for(const name of Object.keys(rule.columns))if(!table.columns.some(c=>c.name===name))await report({code:'MISSING_COLUMN',table:index});
        for(let column=0;column<table.columns.length;column++)if(!Object.hasOwn(rule.columns,table.columns[column].name))await report({code:'UNKNOWN_COLUMN',table:index,column});
        const primary=table.columns.filter(c=>c.primaryKey).sort((a,b)=>a.primaryKey-b.primaryKey).map(c=>c.name);
        if(primary.length&&canonical(primary)!==canonical(rule.identity))await report({code:'IDENTITY_RULE_MISMATCH',table:index});
      }
      for await(const row of source.reader.rows(table.name)){
        rows++;await db.query('INSERT INTO sf_source_rows VALUES($1,$2,$3)',[table.name,row.ordinal,JSON.stringify(row.cells)]);
        for(const issue of inspectRow(table,row,index,policy))await report(issue);
        if(table.name===policy.caseJson.table){
          const id=row.cells[table.columns.findIndex(c=>c.name===policy.caseJson.id)],json=row.cells[table.columns.findIndex(c=>c.name===policy.caseJson.column)];
          try {const raw=textValue(json),value=parseJson(raw),identity=scalar(id);
            if(!identity||!jsonNumbersExact(raw)||!jsonbCompatible(identity)||!jsonbCompatible(value))throw new Error('JSONB_UNREPRESENTABLE');
            await db.query('INSERT INTO sf_cases(id,source_table,source_row,raw_json,data) VALUES($1,$2,$3,$4,$5)',[identity,table.name,row.ordinal,raw,JSON.stringify(value)]);
          }catch(error){if((error as {code?:string}).code?.match(/^[0-9A-Z]{5}$/))throw error;await report({code:'CASE_PROJECTION_BLOCKED',table:index,row:row.ordinal});}
        }
      }
    }
    for(const name of Object.keys(policy.tables))if(!tables.some(t=>t.name===name))await report({code:'MISSING_TABLE'});
    if(source.foreignKeyFailures())await report({code:'BROKEN_SQLITE_FOREIGN_KEY'});
    const target=postgresMigrationReader(db);
    for(let index=0;index<tables.length;index++){
      const table=tables[index],rules=policy.tables[table.name]?.columns;
      const identity=policy.tables[table.name]?.identity?.map(name=>table.columns.findIndex(c=>c.name===name));
      if(identity?.length&&identity.every(i=>i>=0)){
        const expression='jsonb_build_array('+identity.map(i=>`cells->${i}`).join(',')+')';
        if((await db.query(`SELECT 1 FROM sf_source_rows WHERE table_name=$1 GROUP BY ${expression} HAVING count(*)>1 LIMIT 1`,[table.name])).rowCount)await report({code:'DUPLICATE_IDENTITY',table:index});
      }
      for await(const row of target.rows(table.name))for(let column=0;column<table.columns.length;column++){
        const rule=rules?.[table.columns[column].name],ref=rule?.reference,cell=row.cells[column];
        if(rule?.json&&cell.type==='text')try{
          const parsed=inspectJson(textValue(cell),rule.json);
          for(const reference of jsonReferences(parsed.value,rule.json))if(!await target.find(reference.table,reference.column,textCell(reference.value)))await report({code:'BROKEN_JSON_REFERENCE',table:index,row:row.ordinal,column,path:reference.path});
        }catch{await report({code:'UNREADABLE_JSON_REFERENCE',table:index,row:row.ordinal,column});}
        if(!ref||cell.type==='null')continue;
        if(ref.allowEmpty&&scalar(cell)==='')continue;
        if(!await target.find(ref.table,ref.column,cell))await report({code:'BROKEN_REFERENCE',table:index,row:row.ordinal,column});
      }
    }
    const referenced=new Set<string>();
    for(let ordinal=0;ordinal<source.manifest.files.length;ordinal++){
      const reference=source.manifest.files[ordinal],key=canonical([reference.table,reference.id,reference.version]);let valid=true;
      if(referenced.has(key)){valid=false;await report({code:'DUPLICATE_DOCUMENT_REFERENCE',row:ordinal});}referenced.add(key);
      const descriptor=policy.documents.find(d=>d.table===reference.table);let found=false;
      if(descriptor&&tables.some(t=>t.name===descriptor.table)){
        const table=tables.find(t=>t.name===descriptor.table)!,column=table.columns.findIndex(c=>c.name===descriptor.id);
        for await(const row of target.rows(table.name))if(scalar(row.cells[column])===reference.id){
          found=true;
          const value=(name:string)=>scalar(row.cells[table.columns.findIndex(c=>c.name===name)]);
          if(value(descriptor.sha256)!==reference.sha256||value(descriptor.bytes)!==String(reference.bytes)||value(descriptor.path)!==reference.relativePath||(descriptor.version?value(descriptor.version):'current')!==reference.version){valid=false;await report({code:'DOCUMENT_METADATA_MISMATCH',row:ordinal});}
        }
      }
      if(!found){valid=false;await report({code:'UNKNOWN_DOCUMENT_REFERENCE',row:ordinal});}
      let object:string|null=null;
      try {const path=await containedFile(input.snapshot,reference.relativePath);object=(await objects.write(fileChunks(path),reference)).sha256;}
      catch{valid=false;await report({code:'DOCUMENT_BYTES_MISSING_OR_MISMATCH',row:ordinal});}
      await db.query('INSERT INTO sf_document_references VALUES($1,$2,$3,$4)',[ordinal,reference,object,valid?'retained':'blocked']);
    }
    for(const descriptor of policy.documents){const table=tables.find(t=>t.name===descriptor.table);if(!table)continue;
      const column=table.columns.findIndex(c=>c.name===descriptor.id);
      for await(const row of target.rows(table.name))if(!source.manifest.files.some(f=>f.table===table.name&&f.id===scalar(row.cells[column])))await report({code:'MISSING_DOCUMENT_REFERENCE',table:tables.indexOf(table),row:row.ordinal});
    }
    await db.query("UPDATE sf_migration_run SET state='verifying'");await assertDurability(db);await db.query('COMMIT');
    // Close and reopen the unchanged SQLite snapshot; compare against committed PostgreSQL rows.
    const identity=source.sourceIdentity;await source.close();source=await sqliteSnapshot(input.snapshot);if(source.sourceIdentity!==identity)throw new Error('SOURCE_CHANGED');
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await db.query('SET LOCAL search_path=public,pg_catalog');await db.query('LOCK TABLE sf_source_tables,sf_source_objects,sf_source_rows,sf_cases,sf_document_references IN SHARE MODE');
    for await(const issue of compareMigration(source.reader,postgresMigrationReader(db)))await report(issue);
    for await(const issue of verifyProjection(source.reader,db,policy))await report(issue);
    for await(const issue of verifyObjects(postgresMigrationReader(db),join(input.output,'objects')))await report(issue);
    for await(const issue of verifySourceFiles(source.reader,input.snapshot))await report(issue);
    for await(const issue of verifyArchive(db,join(input.output,'objects'),source.manifest.databaseSha256))await report(issue);
    const result:MigrationResult={schemaVersion:1,status:issues?'blocked':'verified',sourceIdentity:identity,policyIdentity,rows,tables:tables.length,issues,productionApproved:false};
    await source.close();source=undefined;
    await log.sync();await db.query('UPDATE sf_migration_run SET state=$1',[result.status]);await assertDurability(db);await db.query('COMMIT');
    await durableText(join(input.output,'result.json'),JSON.stringify(result,null,2)+'\n');return result;
  }catch(error){
    await db.query('ROLLBACK').catch(()=>{});if(started)await db.query("UPDATE sf_migration_run SET state='failed'").catch(()=>{});
    if(log){await log.writeFile(canonical({code:safeMigrationError(error)})+'\n').catch(()=>{});await log.sync().catch(()=>{});}throw new Error(safeMigrationError(error));
  }finally{try{await source?.close();}finally{try{await log?.close();}finally{db.release();}}}
}
