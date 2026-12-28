import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import type {PoolClient,PoolConfig} from 'pg';
export const identifier=(s:string)=>'"'+s.replaceAll('"','""')+'"';
export type TableProof={name:string;rows:number;sha256:string};
export async function tables(db:PoolClient){return (await db.query("SELECT n.nspname||'.'||c.relname name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' ORDER BY 1")).rows.map(r=>String(r.name));}
export const qualified=(name:string)=>name.split('.').map(identifier).join('.');
export async function fingerprints(db:PoolClient):Promise<TableProof[]>{
 await db.query("SET LOCAL TIME ZONE 'UTC'; SET LOCAL bytea_output='hex'; SET LOCAL extra_float_digits=3");
 const result:TableProof[]=[];
 for(const name of await tables(db)){
  const h=createHash('sha256');let rows=0;
  await db.query(`DECLARE backup_rows NO SCROLL CURSOR FOR SELECT to_jsonb(t)::text value FROM ${qualified(name)} t ORDER BY convert_to(to_jsonb(t)::text,'UTF8')`);
  try{for(;;){const batch=await db.query('FETCH 500 FROM backup_rows');if(!batch.rowCount)break;for(const row of batch.rows){h.update(Buffer.byteLength(row.value)+':'+row.value+'\n');rows++;}}}finally{await db.query('CLOSE backup_rows');}
  result.push({name,rows,sha256:h.digest('hex')});
 }return result;
}
// Do not inherit PG*, service files or connection URLs. Passwords never appear in argv or logs.
export function localDatabase(config:PoolConfig){
 if(!config.host||!config.user||!config.database||typeof config.password!=='string'||config.connectionString||config.ssl)throw Error('BACKUP_DB_EXPLICIT_CONNECTION_REQUIRED');
 // Remote databases need a separately specified, verified TLS profile; this initial tool is local-only.
 if(!['127.0.0.1','::1','localhost'].includes(config.host)&&!config.host.startsWith('/'))throw Error('BACKUP_DB_LOCAL_ONLY');
}
export async function pgTool(bin:string,name:'pg_dump'|'pg_restore',config:PoolConfig,args:string[]){
 localDatabase(config);
 const env:NodeJS.ProcessEnv={PATH:process.env.PATH,SYSTEMROOT:process.env.SYSTEMROOT,PGHOST:config.host,PGPORT:String(config.port??5432),PGUSER:config.user,PGDATABASE:config.database,PGPASSWORD:config.password as string,PGCONNECT_TIMEOUT:'10',PGSSLMODE:'disable',PGCLIENTENCODING:'UTF8'};
 await new Promise<void>((ok,fail)=>{const child=spawn(join(bin,name+(process.platform==='win32'?'.exe':'')),args,{env,stdio:['ignore','ignore','pipe']});let settled=false;
  const finish=(error?:Error)=>{if(settled)return;settled=true;clearTimeout(timer);error?fail(error):ok();};
  const timer=setTimeout(()=>{child.kill('SIGKILL');finish(Error('BACKUP_PG_TIMEOUT'));},15*60*1000);
  child.stderr.on('data',()=>{});child.on('error',()=>finish(Error('BACKUP_PG_TOOL_UNAVAILABLE')));child.on('close',code=>finish(code===0?undefined:Error('BACKUP_PG_TOOL_FAILED')));
 });
}
export async function requiredRoles(db:PoolClient){
 const rows=(await db.query(`SELECT DISTINCT r.rolname name,r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolbypassrls FROM pg_shdepend d JOIN pg_roles r ON r.oid=d.refobjid WHERE d.dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND d.refclassid='pg_authid'::regclass AND r.rolname<>current_user AND r.rolname NOT LIKE 'pg_%' ORDER BY 1`)).rows;
 for(const r of rows)if(r.rolsuper||r.rolcreaterole||r.rolcreatedb||r.rolreplication||r.rolbypassrls)throw Error('BACKUP_PRIVILEGED_ROLE_REQUIRES_PLAN');
 if(rows.length&&(await db.query('SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member OR r.oid=m.roleid WHERE r.rolname=ANY($1) LIMIT 1',[rows.map(r=>r.name)])).rowCount)throw Error('BACKUP_ROLE_MEMBERSHIP_REQUIRES_PLAN');
 return rows.map(r=>String(r.name));
}
