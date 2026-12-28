import {carePlanningModules} from '@betreuungsbuero/contracts/care';
export function CarePlanningLinks({caseId,value}:{caseId:string;value:unknown}){
 if(!Array.isArray(value)||!value.length)return null;
 const paths:Record<string,string>={doku:'dokumentation',approval:'betreuung/approvals'};
 return <nav aria-label="Ausgewählte Arbeitsbereiche"><ul>{value.filter(v=>typeof v==='string'&&Object.hasOwn(carePlanningModules,v)).map(module=><li key={module}>{paths[module]?<a href={`/faelle/${caseId}/${paths[module]}`}>{carePlanningModules[module]} öffnen</a>:<span>{carePlanningModules[module]} · vorgemerkt, hier noch nicht verfügbar</span>}</li>)}</ul></nav>;
}
