import {careSection,validCareValue,careInvalid,type CareValue} from '@betreuungsbuero/contracts/care';
type Item=Record<string,unknown>;
const text=(v:unknown)=>typeof v==='string'?v:'';
const norm=(v:unknown[])=>v.map(x=>x??'').join('|').toLowerCase().replace(/\s+/g,' ').trim();
export const benefitKey=(b:Item)=>norm([b.category||b.type,b.benefitName||b.benefit,b.provider,b.fileNumber,b.applicationDate||b.from,b.validUntil||b.to]);
export const incomeKey=(b:Item)=>norm([b.category,b.description,b.provider,b.fileNumber,b.validFrom||b.from,b.validTo||b.to]);
export function benefitMatches(income:Item,benefit:Item){
 const source=text(income.__sfCareIdentity);
 return !!source&&(benefit.__sfCareSource===`income:${source}`||benefit.__sfCareIncome===source)
  ||!!benefit.__sfCareIdentity&&(income.__sfCareSource===`benefit:${benefit.__sfCareIdentity}`||income.__sfCareBenefit===benefit.__sfCareIdentity)
  ||!!income.id&&benefit.__livelihoodIncomeId===income.id
  ||!!income.__benefitKey&&income.__benefitKey===benefitKey(benefit)
  ||incomeKey(income)!=='|||||'&&incomeKey(income)===benefitKey(benefit);
}
export function incomeFromBenefit(b:Item):Record<string,CareValue>{
 const raw:Item={category:b.category??b.type,description:b.benefitName??b.benefit,provider:b.provider,fileNumber:b.fileNumber==='--'?'':b.fileNumber,frequency:b.frequency,total:b.total,monthly:b.monthly,validFrom:b.applicationDate??b.from,validTo:b.validUntil??b.to,basis:b.basis};
 const changes:Record<string,CareValue>={};
 for(const field of careSection('income').fields){let value=raw[field.key];if(value===undefined||value===null)continue;
  if(field.kind==='money'&&value!==''){
   const amount=String(value);if(!/^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,2})?$/.test(amount))throw careInvalid('Bitte den Leistungsbetrag vor der Übernahme prüfen.');
   const [whole,fraction='']=amount.split('.');value=`${whole}.${fraction.padEnd(2,'0')}`;
  }
  if(!validCareValue(field,value))throw careInvalid(`Bitte die Leistung vor der Übernahme prüfen: ${field.label}.`);
  changes[field.key]=value;
 }
 return changes;
}
