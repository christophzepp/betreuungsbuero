import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {OfficePerson} from '@betreuungsbuero/contracts/office';
import type {OfficeRepository} from '@betreuungsbuero/application/office';

const denied=()=>new Fault(403,'WRITE_FORBIDDEN','Die Personenzuordnung ist nicht freigegeben.');
const person=(p:{id:string;code:string;actor:string|null;name:string;active:boolean}):OfficePerson=>
 ({id:p.id,code:p.code,account:p.actor??'',name:p.name,active:p.active});
function limited(rows:unknown[]){
 if(rows.length>5000)throw new Fault(422,'REPORT_LIMIT','Zu viele Konten oder Mitarbeiterkennungen für eine vollständige Auswahl.');
}

export function officeDirectory(pool:Pool):Pick<OfficeRepository,'assignmentChoices'|'assignments'>{
 return {
  async assignmentChoices(actor){
   const row=(await pool.query(`SELECT (SELECT coalesce(jsonb_agg(x ORDER BY x.code),'[]') FROM (
     SELECT p.code,CASE WHEN g.person_names THEN p.name END AS name
     FROM poc_office_people p LEFT JOIN poc_office_grants a ON p.actor=a.actor
     WHERE p.active AND (p.actor IS NULL OR a.enabled) ORDER BY p.code LIMIT 5001
    ) x) choices FROM poc_office_grants g WHERE g.actor=$1 AND g.enabled AND public.poc_office_allowed($1,'budget',$1,true)`,[actor])).rows[0];
   if(!row)throw denied();
   limited(row.choices);
   return row.choices.map(({code,name}:{code:string;name:string|null})=>name?{code,name}:{code});
  },
  async assignments(actor,id,before){
   // Authorization, current account names and historical snapshots share one statement snapshot.
   const row=(await pool.query(`SELECT s.revision,
    (SELECT coalesce(jsonb_agg(p ORDER BY p.code),'[]') FROM (SELECT * FROM poc_office_people ORDER BY code LIMIT 5001) p) persons,
    (SELECT coalesce(jsonb_agg(a ORDER BY a.name,a.actor),'[]') FROM
      (SELECT actor,display_name name FROM poc_office_grants WHERE enabled LIMIT 5001) a) accounts,
    (SELECT coalesce(jsonb_agg(h ORDER BY h.revision DESC),'[]') FROM (
     SELECT revision,actor,at::text,prior,current_person FROM poc_office_person_history
      WHERE person_id=$2::uuid AND ($3=0 OR revision<$3) ORDER BY revision DESC LIMIT 50
    ) h) events
    FROM poc_office_state s JOIN poc_office_grants g ON g.actor=$1 AND g.enabled
    WHERE g.manage AND g.person_names AND public.poc_office_allowed($1,'budget',$1,true)`,[actor,id||null,before])).rows[0];
   if(!row)throw denied();
   limited(row.persons);limited(row.accounts);
   const persons:OfficePerson[]=row.persons.map(person);
   if(id&&!persons.some(p=>p.id===id))throw new Fault(404,'NOT_FOUND','Mitarbeiterkennung nicht gefunden.');
   const history=row.events.map((h:{revision:number;actor:string;at:string;prior:Parameters<typeof person>[0]|null;current_person:Parameters<typeof person>[0]})=>
    ({revision:h.revision,actor:h.actor,at:h.at,prior:h.prior?person(h.prior):null,current:person(h.current_person)}));
   return {revision:row.revision,accounts:row.accounts,persons,history};
  }
 };
}
