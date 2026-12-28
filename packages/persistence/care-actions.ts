import {linkCare} from './care-linked.ts';
import type {PoolClient} from 'pg';
import {careInvalid,type CareCommand,type CareReceipt} from '@betreuungsbuero/contracts/care';
import {at,object,prefill,text,type Stored} from '@betreuungsbuero/domain/care-derived';
import {benefitMatches,incomeFromBenefit} from '@betreuungsbuero/domain/care-benefits';
type Write=(db:PoolClient,actor:string,c:CareCommand,source:string)=>Promise<{revision:number;entry:string;record:Stored|null}>;
export async function careAction(db:PoolClient,actor:string,c:CareCommand,data:Stored,previous:Stored,write:Write){
 // The source write stamps an internal identity without changing a legacy ID. Every step shares the outer transaction.
 const source=await write(db,actor,{...c,action:'change',changes:{}},'manual');
 let revision=source.revision;const identity=text(source.record!.__sfCareIdentity);
 if(!identity)throw careInvalid('Die Quelle kann nicht eindeutig zugeordnet werden.');
 if(c.action==='link')return linkCare(db,actor,c,source,write);
 let target:{revision:number;entry:string;record:Stored|null},section:string;
 if(c.action==='import'){
  section='income';const income=at(data,['livelihood','income']);
  if(income!==undefined&&!Array.isArray(income))throw careInvalid('Die bestehenden Einnahmen haben ein unbekanntes Format.');
  const matches=(Array.isArray(income)?income:[]).map((v,i)=>({v:object(v),i})).filter(({v})=>benefitMatches(v,source.record!));
  if(matches.length>1)throw careInvalid('Mehrere Einnahmen gehören zu dieser Leistung. Bitte die Zuordnung prüfen.');
  const sourceKey=`benefit:${identity}`,base=matches[0]?.v??{},proposed=incomeFromBenefit(previous);
  const changes=Object.fromEntries(Object.entries(proposed).filter(([key,value])=>prefill(base,key,value,sourceKey)));
  target=await write(db,actor,{...c,section,entry:matches.length?String(matches[0].i):'new',action:matches.length?'change':'add',expectedRevision:revision,changes},sourceKey);
  revision=target.revision;
 }else{
  section='planning';const domains:Record<string,string>={communication:'Kommunikation',orientation:'Orientierung',mobility:'Mobilität',health_selfcare:'Gesundheit und Selbstversorgung',housing_household:'Wohnen und Haushalt',daily_social:'Alltag und soziale Teilhabe',work_education:'Arbeit und Bildung',authorities_law:'Behörden und Recht',finance_assets:'Finanzen und Vermögen'};
  const label=domains[text(previous.domain)];if(!label)throw careInvalid('Bitte zuerst einen gültigen Lebensbereich auswählen.');
  const linked=previous.linkedNeedIds??[];if(!Array.isArray(linked)||linked.some(v=>typeof v!=='string'))throw careInvalid('Die bisherigen Bedarfsverknüpfungen müssen geprüft werden.');
  target=await write(db,actor,{...c,section,entry:'new',action:'add',expectedRevision:revision,changes:{type:'need',title:`Unterstützungsbedarf – ${label}`,description:text(previous.impairments)||text(previous.resources),area:label,source:text(previous.source)||'Fähigkeiten und Alltag',status:'Offen'}},`ability:${identity}`);
  const linkedNeedIds=[...new Set([...linked,text(target.record!.id)])];
  const linkedResult=await write(db,actor,{...c,action:'change',expectedRevision:target.revision,changes:{linkedNeedIds}},'manual');revision=linkedResult.revision;
 }
 const result:NonNullable<CareReceipt['result']>={section,entry:target.entry,identity:text(target.record!.__sfCareIdentity)};
 return {...source,revision,result,targetRecord:target.record};
}
