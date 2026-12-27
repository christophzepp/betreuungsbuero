import {careAliases} from './care-aliases.ts';
import {careSection,validCareValue,careInvalid,type CareCommand,type CareValue} from '@betreuungsbuero/contracts/care';
import {benefitMatches} from './care-benefits.ts';
import {directives} from '@betreuungsbuero/contracts/care-master';
import {at,object,text,type Stored,type Derived} from './care-values.ts';
export {at,object,text,type Stored,type Derived} from './care-values.ts';
const empty=(v:unknown)=>v===undefined||v===null||v===''||v==='--'||v==='–'||v==='—';
export function prefill(target:Stored,key:string,value:unknown,source:string):boolean {
  const previous=at(target,key.split('.')),origin=object(object(target.__sfCareOrigins)[key]);
  // A deliberate manual clear is an override, too. Never reclaim a manually changed generated value.
  return origin.source!=='manual'&&(empty(previous)||origin.source===source&&JSON.stringify(origin.value)===JSON.stringify(previous))&&JSON.stringify(previous)!==JSON.stringify(value);
}
export function careDerivations(data:Stored,command:CareCommand,record:Stored|null):Derived[]{
  if(!record)return [];
  const result:Derived[]=careAliases(data,command,record);
  const propose=(section:string,values:Stored,source:string,entry='')=>{
    const spec=careSection(section),base=at(data,spec.path),target=object(spec.list?Array.isArray(base)?base[Number(entry)]:undefined:base);
    const changes:Record<string,CareValue>={};
    for(const [key,value] of Object.entries(values)){const f=spec.fields.find(f=>f.key===key);if(f&&validCareValue(f,value)&&prefill(target,key,value,source))changes[key]=value;}
    if(Object.keys(changes).length)result.push({section,entry,action:entry==='new'?'add':'change',changes,source});
  };
  if(command.section==='task-areas'){
    const original=at(data,['care','taskAreaDetails']),list=Array.isArray(original)?[...original]:[];
    if(command.action==='add')list.push(record);else if(command.action==='remove')list.splice(Number(command.entry),1);else list[Number(command.entry)]=record;
    propose('care',{taskAreas:[...new Set(list.map(v=>text(object(v).name)).filter(Boolean))]},'aufgabenkreise');
  }
  if(command.action==='remove'){
    if(command.section==='income'){
      const source=`income:${text(record.__sfCareIdentity)}`;
      for(const [i,item] of (Array.isArray(data.benefits)?data.benefits:[]).entries()){
        const benefit=object(item),origins=object(benefit.__sfCareOrigins);
        if(benefit.__sfCareSource===source&&Object.entries(origins).every(([key,origin])=>object(origin).source===source&&JSON.stringify(object(origin).value)===JSON.stringify(benefit[key])))result.push({section:'benefits',entry:String(i),action:'remove',changes:{},source});
      }
    }
    return result.sort((a,b)=>Number(b.entry)-Number(a.entry));
  }
  if(command.section==='health-master'){
    const values:Stored={};for(const [key,dest] of [['careLevel','careLevel'],['insurer','insurance'],['insuranceNumber','insuranceNumber']])if(key in command.changes)values[dest]=record[key];
    propose('health',values,'stammdaten');
  }
  if(command.section==='health'&&'careLevel' in command.changes)propose('health-master',{careLevel:record.careLevel},'gesundheit');
  const directive=directives.find(([, , ,key])=>command.section===`provision-${key}`);
  if(directive){const [,status,location]=directive,raw=text(record.status),state=/nicht|kein|ohne/i.test(raw)?'nicht vorhanden':/vorbereit|geplant|beantragt/i.test(raw)?'in Vorbereitung':raw?'vorhanden':'unbekannt';
    propose('directives',{[status]:state,[location]:text(record.fileNumber)?`Az. ${text(record.fileNumber)}`:''},'stammdaten');}
  if(command.section==='insurances'&&/kranken|gesundheit/i.test(text(record.type)))propose('health',{insurance:record.institution,insuranceNumber:record.number},'versicherung');
  if(command.section==='housing'){
    const accommodation=object(data.accommodation),changes:Record<string,CareValue>={};
    for(const [current,legacy] of [['monthlyCost','basicRent'],['gasCosts','heatingCosts'],['heating','heatingType'],['hotWaterPreparation','hotWater']]){
      if(current in command.changes&&object(object(accommodation.__sfCareOrigins)[legacy]).source!=='manual'&&(empty(accommodation[legacy])||accommodation[legacy]===accommodation[current]))changes[legacy]=command.changes[current];
    }
    const costKeys=['monthlyCost','serviceCosts','electricityCosts','gasCosts'];
    if(costKeys.some(k=>k in command.changes)&&!empty(accommodation.totalHousingCost)){
      const prior=monthlyTotals(costKeys.map(k=>({monthly:accommodation[k]})),[]).income;
      const next=monthlyTotals(costKeys.map(k=>({monthly:record[k]})),[]).income;
      if(prior!==null&&next!==null&&text(accommodation.totalHousingCost)===prior&&object(object(accommodation.__sfCareOrigins).totalHousingCost).source!=='manual')changes.totalHousingCost=next;
    }
    if(Object.keys(changes).length)result.push({section:'housing-legacy',entry:'',action:'change',changes,source:'wohnen'});
  }
  if(command.section==='income'){
    const source=`income:${text(record.__sfCareIdentity)}`,benefits=Array.isArray(data.benefits)?data.benefits:[];
    const matches=benefits.map((v,i)=>({v:object(v),i})).filter(({v})=>benefitMatches(record,v)||benefitMatches(object((at(data,['livelihood','income']) as unknown[]|undefined)?.[Number(command.entry)]),v));
    if(matches.length>1)throw careInvalid('Die Leistung ist mehrfach verknüpft. Bitte die Zuordnung prüfen.');
    const entry=matches.length?String(matches[0].i):'new';
    propose('benefits',{category:record.category,benefitName:record.description,provider:record.provider,fileNumber:record.fileNumber,applicationDate:record.validFrom,validUntil:record.validTo,basis:record.basis,frequency:record.frequency,total:record.total,monthly:record.monthly},source,entry);
  }
  return result;
}
// Validation concerns only changed values. Unsupported historical values are never normalized on read.
export function validateCareResult(data:Stored,command:CareCommand,record:Stored){
  if(command.section==='custom-provisions'&&(command.action==='add'||'label' in command.changes)&&!text(record.label).trim())throw careInvalid('Bitte eine Bezeichnung für die Vorsorgeart angeben.');
  for(const [from,to] of [['from','to'],['validFrom','validTo'],['entryDate','endDate'],['periodStart','periodEnd']]){
    if((from in command.changes||to in command.changes)&&text(record[from])&&text(record[to])&&text(record[from])>text(record[to]))throw careInvalid('Das Ende liegt vor dem Beginn.');
  }
  if(command.section==='planning'&&'progress' in command.changes&&Number(record.progress)>100)throw careInvalid('Der Fortschritt muss zwischen 0 und 100 liegen.');
  if(command.section==='contact-profile'&&'turnusDays' in command.changes&&(Number(record.turnusDays)<1||Number(record.turnusDays)>3650))throw careInvalid('Der Kontaktturnus muss zwischen 1 und 3650 Tagen liegen.');
  if(command.section==='planning-report'&&'reportSelections' in command.changes){
    const store=object(data.goalDecisionPlanning),old=Array.isArray(store.reportSelections)?store.reportSelections:[],records=Array.isArray(store.records)?store.records:[];
    if((record.reportSelections as string[]).some(id=>!old.includes(id)&&records.filter(v=>object(v).id===id).length!==1))throw careInvalid('Ein neu ausgewählter Planungseintrag gehört nicht eindeutig zu diesem Fall.');
  }
  if(command.section==='abilities'&&'linkedNeedIds' in command.changes){const list=at(data,['goalDecisionPlanning','records']);
    const ids=new Set((Array.isArray(list)?list:[]).filter(x=>object(x).type==='need').map(x=>object(x).id));
    const previous=at(data,['goalDecisionPlanning','functionalProfile','assessments']);
    const oldLinks=Array.isArray(previous)?object(previous[Number(command.entry)]).linkedNeedIds:[];
    if((record.linkedNeedIds as string[]).some(id=>!ids.has(id)&&!(Array.isArray(oldLinks)&&oldLinks.includes(id))))throw careInvalid('Ein verknüpfter Bedarf gehört nicht zu diesem Fall.');}
}
export function monthlyTotals(income:unknown[],expenses:unknown[]){
  const round=(v:bigint)=>{const sign=v<0n?-1n:1n;return sign*((v*sign+6n)/12n);};
  const sum=(items:unknown[])=>{let cents=0n;for(const item of items){const row=object(item),v=row.monthly;if(empty(v))continue;if(typeof v==='number'&&Math.abs(v)>Number.MAX_SAFE_INTEGER/100)return null;
    const s=text(v);if(!/^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,2})?$/.test(s))return null;
    const [whole,fraction='']=s.replace(/^-/, '').split('.'),amount=(s.startsWith('-')?-1n:1n)*(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));
    if(row.source==='schuldenregulierung'&&row.__sfFinanceMonthlyTwelfths!=null){const raw=row.__sfFinanceMonthlyTwelfths;if(typeof raw!=='string'||! /^-?(0|[1-9][0-9]{0,20})$/.test(raw)||round(BigInt(raw))!==amount)return null;cents+=BigInt(raw);}else cents+=amount*12n;}
    return cents;};
  const format=(v:bigint|null)=>v===null?null:`${v<0n?'-':''}${(v<0n?-v:v)/100n}.${String((v<0n?-v:v)%100n).padStart(2,'0')}`;
  // Zwölftelcent erst je Spaltensumme runden. Der Saldo muss den sichtbaren Centbeträgen entsprechen.
  const a=sum(income),b=sum(expenses),received=a===null?null:round(a),spent=b===null?null:round(b);
  return {income:format(received),expenses:format(spent),available:format(received===null||spent===null?null:received-spent)};
}
