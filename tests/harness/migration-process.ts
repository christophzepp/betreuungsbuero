import type {Pool,PoolConfig} from 'pg';
import {drainingPool} from '../../tools/test-lab/draining-pool.ts';
import {migrateSqlite,safeMigrationError} from '@betreuungsbuero/persistence/migration-run';
process.once('message',async(input:{config:PoolConfig;snapshot:string;policy:string;output:string})=>{
  const managed=drainingPool(input.config);let inserts=0;
  const pool={async connect(){const client=await managed.pool.connect();return {release:()=>client.release(),async query(sql:string,values?:unknown[]){
    const result=await client.query(sql,values);
    if(sql.startsWith('INSERT INTO sf_source_rows')&&++inserts===3){process.send?.({held:true});await new Promise(()=>{});}return result;
  }};}} as unknown as Pool;
  try{await migrateSqlite(pool,input);}catch(error){process.send?.({error:safeMigrationError(error)});}finally{await managed.close();process.disconnect();}
});
