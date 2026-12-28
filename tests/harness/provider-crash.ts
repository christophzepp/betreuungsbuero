import {Pool} from 'pg';
import {jobQueue} from '@betreuungsbuero/persistence/jobs';
process.once('message',async(input:any)=>{
  const pool=new Pool(input.database),q=jobQueue(pool),job=await q.claim(1000);if(!job||!await q.dispatch(job))throw new Error('NOT_CLAIMED');
  await fetch(input.endpoint,{method:'POST',headers:{'Idempotency-Key':job.effectKey},body:'synthetic-effect'});
  process.send?.({sent:true});await new Promise(()=>{});
});
