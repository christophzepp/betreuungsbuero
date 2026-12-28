import { drainingPool } from '../../tools/test-lab/draining-pool.ts';
import { postgresDocuments } from '@betreuungsbuero/persistence/postgres-documents';
import { documentFiles } from '@betreuungsbuero/persistence/document-files';
import { documents } from '@betreuungsbuero/application/documents';
import type { Pool,PoolConfig } from 'pg';
import type { DocumentKey,UploadSpec } from '@betreuungsbuero/contracts/documents';
process.once('message',async (input:{options:PoolConfig;root:string;key:DocumentKey;spec:UploadSpec;hold:string})=>{
  const db=drainingPool(input.options);
  const checkpoint=async(point:string)=>{if(point===input.hold){process.send?.({held:point});await new Promise(()=>{});}};
  try {
    const pool={query:db.pool.query.bind(db.pool),async connect(){const client=await db.pool.connect();let outbox=false;return {release:()=>client.release(),async query(sql:string,values?:unknown[]){
      if(sql==='COMMIT'&&outbox)await checkpoint('db-before-commit');
      const result=await client.query(sql,values);if(sql.startsWith('INSERT INTO poc_outbox'))outbox=true;return result;
    }};}} as unknown as Pool;
    const store=await documentFiles(input.root,{checkpoint}),repo=postgresDocuments(pool),service=documents(repo,store);
    await service.reserve('editor',input.key,input.spec); await checkpoint('reserved');
    async function* bytes(){yield Buffer.from('Crash boundary synthetic bytes');}
    await service.upload('editor',input.key,bytes()); await checkpoint('uploaded');
    await repo.finalize('editor',input.key,async spec=>{const m=await store.inspect(input.key.versionId,spec);await checkpoint('before-commit');return m;});
    await checkpoint('committed'); await db.close(); process.disconnect();
  } catch(error) {process.send?.({error:String(error)});await db.close();process.disconnect();process.exitCode=1;}
});
