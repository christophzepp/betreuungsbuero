import type {Pool} from 'pg';
import type {EventReader} from '@betreuungsbuero/application/events';
import {Fault} from '@betreuungsbuero/contracts';
export function eventReader(pool:Pool):EventReader{return {async read(actor,caseId,cursor){
  try{return (await pool.query('SELECT public.poc_read_events($1,$2,$3) page',[actor,caseId,cursor])).rows[0].page;}
  catch(error){if((error as {code?:string}).code==='P0404')throw new Fault(404,'NOT_FOUND','Dieser Fall ist nicht verfügbar.');throw error;}
}};}
