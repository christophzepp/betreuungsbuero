import { Pool,type PoolConfig } from 'pg';
import { readFile,stat,open,realpath } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { migrateSqlite,safeMigrationError } from './migration-run.ts';
import { sqliteSnapshot } from './migration-source.ts';
import { installMigrationSchema,postgresMigrationReader } from './migration-target.ts';
import { compareMigration } from './migration-compare.ts';
import { readPolicy } from './migration-policy.ts';
import { verifyProjection,verifyObjects,verifySourceFiles,verifyArchive } from './migration-verify.ts';
import { parseJson } from '@betreuungsbuero/contracts/json';
import { canonical,digest } from './migration-values.ts';
export async function migrationCli(args:string[]) {
  const [mode,...rest]=args;if(!['import','compare'].includes(mode)||rest.length!==8)throw new Error('CLI_ARGUMENTS');
  const options:Record<string,string>={};for(let i=0;i<rest.length;i+=2){if(!['--snapshot','--policy','--target','--output'].includes(rest[i])||options[rest[i]])throw new Error('CLI_ARGUMENTS');options[rest[i]]=rest[i+1];}
  if(Object.keys(options).length!==4)throw new Error('CLI_ARGUMENTS');
  const configPath=resolve(options['--target']),info=await stat(configPath);
  if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw new Error('TARGET_CONFIG_PERMISSIONS');
  const config=parseJson(await readFile(configPath,'utf8')) as PoolConfig;
  if(!config||!['127.0.0.1','::1'].includes(config.host??'')||typeof config.database!=='string'||!/^sf_ap10_[a-z0-9_]+$/.test(config.database)
    ||Object.keys(config).some(k=>!['host','port','user','password','database','ssl'].includes(k)))throw new Error('TARGET_CONFIG_INVALID');
  const policy=await readFile(options['--policy'],'utf8'),pool=new Pool({...config,max:2,connectionTimeoutMillis:5000,application_name:'ap10-isolated-migration'});
  try {
    if(mode==='import')return await migrateSqlite(pool,{snapshot:options['--snapshot'],policy,output:options['--output']});
    await installMigrationSchema(pool);const source=await sqliteSnapshot(options['--snapshot']),rules=readPolicy(policy),db=await pool.connect();let log:Awaited<ReturnType<typeof open>>|undefined;
    try{
      const run=(await db.query('SELECT * FROM sf_migration_run')).rows[0];if(run?.source_identity!==source.sourceIdentity||run.policy_identity!==digest(canonical(rules)))throw new Error('COMPARE_IDENTITY_MISMATCH');
      // compare output goes to stdout as safe locations; files are checked in the original import output.
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');await db.query('SET LOCAL search_path=public,pg_catalog');await db.query('LOCK TABLE sf_source_tables,sf_source_rows,sf_source_objects,sf_cases,sf_document_references IN SHARE MODE');let issues=0;const target=postgresMigrationReader(db);
      log=await open(join(options['--output'],'comparison-'+Date.now()+'.ndjson'),'wx',0o600);
      for(const stream of [compareMigration(source.reader,target),verifyProjection(source.reader,db,rules),verifyObjects(target,join(options['--output'],'objects')),verifySourceFiles(source.reader,options['--snapshot']),verifyArchive(db,join(options['--output'],'objects'),source.manifest.databaseSha256)])for await(const issue of stream){issues++;await log.writeFile(canonical(issue)+'\n');}
      if(issues)await db.query("UPDATE sf_migration_run SET state='blocked'");await db.query('COMMIT');await log.sync();
      return {schemaVersion:1,status:issues?'blocked':run.state,issues,productionApproved:false};
    }finally{await db.query('ROLLBACK').catch(()=>{});db.release();await log?.close();await source.close();}
  }finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(await realpath(resolve(process.argv[1]))).href){
  try{const result=await migrationCli(process.argv.slice(2));console.log(JSON.stringify(result));if(result.status!=='verified')process.exitCode=2;}
  catch(error){console.error(JSON.stringify({status:'failed',code:safeMigrationError(error),productionApproved:false}));process.exitCode=1;}
}
