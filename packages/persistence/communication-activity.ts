import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {commText} from '@betreuungsbuero/contracts/communication';
import type {ContactActivity,ContactActivityPage} from '@betreuungsbuero/contracts/communication-activity';
export async function contactActivity(pool:Pool,actor:string,id:string,after:string):Promise<ContactActivityPage>{
 let cursor:string[]|null=null;if(after){try{commText(after,12000);cursor=JSON.parse(Buffer.from(after,'base64url').toString('utf8'));if(!Array.isArray(cursor)||cursor.length!==3||cursor.some(x=>typeof x!=='string')||cursor[0]!==id)throw Error();}catch{throw new Fault(422,'INVALID_INPUT','Fortsetzung gehört nicht zu diesem Kontakt.');}}
 const rows=(await pool.query('SELECT public.poc_comm_contact_activity($1,$2,$3) items',[actor,id,cursor?JSON.stringify(cursor):null])).rows[0].items as ContactActivity[],more=rows.length>100;if(more)rows.pop();const last=rows.at(-1);return {items:rows,next:more&&last?Buffer.from(JSON.stringify([id,last.date,last.key])).toString('base64url'):null};
}
