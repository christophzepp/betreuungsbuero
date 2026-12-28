import type {Pool,PoolClient} from 'pg';
import type {MailReturnRepository} from '@betreuungsbuero/application/communication-mail-return';
export function postgresMailReturns(pool:Pool,transaction:<T>(run:(db:PoolClient)=>Promise<T>)=>Promise<T>):MailReturnRepository{
 const columns='id,account_id AS "accountId",actor,folder,target_folder AS "targetFolder",message_id AS "messageId",to_char(due_at AT TIME ZONE \'UTC\',\'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"\') AS "dueAt",status,token';
 return {async returnList(actor,id){return (await pool.query(`SELECT ${columns} FROM poc_comm_mail_returns WHERE actor=$1 AND account_id=$2 AND public.poc_comm_allowed($1,account_id,true) ORDER BY CASE WHEN status IN ('unknown','paused','armed') THEN 0 ELSE 1 END,due_at,id LIMIT 100`,[actor,id])).rows;},
 async returnState(actor,id,job){return (await pool.query(`SELECT ${columns} FROM poc_comm_mail_returns WHERE actor=$1 AND account_id=$2 AND id=$3 AND public.poc_comm_allowed($1,account_id,true)`,[actor,id,job])).rows[0]??null;},
 async returnDue(limit){return (await pool.query(`SELECT ${columns} FROM poc_comm_mail_returns WHERE status='armed' AND due_at<=clock_timestamp() AND public.poc_comm_allowed(actor,account_id,true) AND EXISTS(SELECT 1 FROM poc_comm_items a WHERE a.id=account_id AND NOT a.deleted AND a.value->'data'->>'enabled'='true') ORDER BY due_at,id LIMIT $1`,[limit])).rows;},
 returnChange:(actor,c,token)=>transaction(async db=>(await db.query('SELECT public.poc_comm_mail_return_change($1,$2,$3) receipt',[actor,JSON.stringify(c),token??null])).rows[0].receipt),
 returnFinish:(actor,id,job,token)=>transaction(async db=>{await db.query('SELECT public.poc_comm_mail_return_finish($1,$2,$3,$4)',[actor,id,job,token]);})};
}
