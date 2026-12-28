import type {PoolClient} from 'pg';
import {isCareFollowUp} from '@betreuungsbuero/contracts/care-followups';
import {Fault} from '@betreuungsbuero/contracts';
import type {CareCommand} from '@betreuungsbuero/contracts/care';
import {linkedCareProposal} from '@betreuungsbuero/domain/care-linked';
import {careDerivations,text,type Stored} from '@betreuungsbuero/domain/care-derived';
export type CareWrite=(db:PoolClient,actor:string,c:CareCommand,source:string)=>Promise<{revision:number;entry:string;record:Stored|null}>;
export async function linkCare(db:PoolClient,actor:string,c:CareCommand,source:Awaited<ReturnType<CareWrite>>,write:CareWrite){
 const section=String(c.changes.targetSection),identity=text(source.record!.__sfCareIdentity),today=(await db.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'Europe/Berlin','YYYY-MM-DD') today")).rows[0].today;
 const changes=linkedCareProposal(source.record!,section,today),target=await write(db,actor,{...c,section,entry:'new',action:'add',expectedRevision:source.revision,changes},`planning:${identity}`);
 const targetId=text(target.record!.__sfCareIdentity),result=await db.query('SELECT public.poc_care_link($1,$2,$3,$4,$5,$6,$7) revision',[actor,c.caseId,target.revision,identity,section,targetId,c.mutationId]);
 if(result.rows[0].revision===null)throw new Fault(412,'REVISION_CONFLICT','Die Planung wurde inzwischen geändert.');
 return {...source,revision:result.rows[0].revision,result:{section,entry:target.entry,identity:targetId},targetRecord:target.record};
}
export async function retireLinkedCare(db:PoolClient,actor:string,c:CareCommand,previous:Stored,revision:number,write:CareWrite){
 if(c.section!=='planning'||c.action!=='remove'||!previous.__sfCareIdentity)return revision;
 const links=(await db.query('SELECT * FROM poc_care_links WHERE case_id=$1 AND source_id=$2',[c.caseId,previous.__sfCareIdentity])).rows;
 for(const link of links){const items=isCareFollowUp(link.target_section)?(await db.query("SELECT coalesce(jsonb_agg(data ORDER BY id),'[]') items FROM poc_care_followups WHERE case_id=$1 AND section=$2",[c.caseId,link.target_section])).rows[0].items:(await db.query('SELECT public.poc_care_collection(data,$2) items FROM poc_cases WHERE id=$1',[c.caseId,link.target_section])).rows[0].items;
  const matches=Array.isArray(items)?items.filter(v=>v?.__sfCareIdentity===link.target_id):[];
  if(matches.length!==1)continue;
  const same=(await db.query('SELECT $1::jsonb=$2::jsonb same',[matches[0],link.baseline])).rows[0].same;if(!same)continue;
  const command={...c,section:link.target_section,entry:isCareFollowUp(link.target_section)?'ref:'+link.target_id:String(items.indexOf(matches[0])),expectedRevision:revision,changes:{}};
  const snapshot=(await db.query('SELECT public.poc_care_snapshot($1,$2) data',[actor,c.caseId])).rows[0].data;
  const removed=await write(db,actor,command,'planning:'+previous.__sfCareIdentity);revision=removed.revision;
  for(const derived of careDerivations(snapshot,command,matches[0])){const result=await write(db,actor,{...command,...derived,expectedRevision:revision},derived.source);revision=result.revision;}
  const mirror='care:'+link.target_section+':'+link.target_id;
  const sources=(await db.query("SELECT source FROM poc_care_mirrors WHERE case_id=$1 AND (source=$2 OR starts_with(source,$2||':part:'))",[c.caseId,mirror])).rows;
  for(const row of sources)await db.query('SELECT public.poc_care_retire_mirror($1,$2,$3,$4)',[actor,c.caseId,row.source,c.mutationId]);
 }
 return revision;
}
