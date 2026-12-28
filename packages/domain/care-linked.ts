import {careSection,validCareValue,careInvalid,type CareValue} from '@betreuungsbuero/contracts/care';
import {object,text,type Stored} from './care-derived.ts';
import {careLinkedSections} from '@betreuungsbuero/contracts/care-linked';
export function linkedCareProposal(source:Stored,section:string,today:string):Record<string,CareValue>{
 if(!Object.hasOwn(careLinkedSections,section))throw careInvalid();
 const title=text(source.title),body=[text(source.description),text(source.statement),text(source.reportNote)].filter(Boolean).join('\n\n'),will=text(object(source.decision).will),due=text(source.targetDate)||text(source.reviewDate)||today;
 const allowedWills=['Einwilligung','Widerstand','Beratungsbedarf','Einwilligung nach Beratung','Widerstand nach Beratung'];
 const proposals:Record<string,Record<string,CareValue>>={
  'linked-tasks':{title,description:body,responsible:text(source.responsible),priority:/hoch|dringend/i.test(text(source.priority))?'high':'normal',status:'draft',itemType:'task',startDate:'',dueDate:due},
  'linked-deadlines':{title,description:body,responsible:text(source.responsible),priority:'normal',status:'draft',baseDate:'',dueDate:due,category:text(source.area),institution:text(source.responsible),remindDays:0},
  'linked-calendar':{title,description:body,responsible:text(source.responsible),priority:'normal',status:'draft',date:due,startTime:'',endTime:'',timeZone:'',location:'',onlineUrl:'',allDay:false},
  approvals:{date:today,matter:title,wille:allowedWills.includes(will)?will:'',status:'beabsichtigt',note:[body,will&&!allowedWills.includes(will)?'Geäußerter Wille: '+will:''].filter(Boolean).join('\n\n')},
  appointments:{doctor:text(source.responsible),reason:title,from:due,to:'',note:body,recommendation:''},
  diagnoses:{icd:'',text:title,since:text(source.targetDate)||today},
  medications:{name:title,dose:'',schedule:body},doctors:{name:text(source.responsible)||title,field:text(source.area),phone:'',email:''},
  income:{category:text(source.area),description:[title,body].filter(Boolean).join('\n\n'),provider:text(source.responsible),frequency:'',total:'',monthly:''},
  expenses:{category:text(source.area),description:[title,body].filter(Boolean).join('\n\n'),creditor:text(source.responsible),frequency:'',total:'',monthly:'',status:'offen'},
 };
 const result=proposals[section];for(const [key,value] of Object.entries(result)){const field=careSection(section).fields.find(f=>f.key===key);if(!field||!validCareValue(field,value))throw careInvalid(`Die gespeicherte Quelle passt nicht in „${field?.label??key}“. Bitte vor der Übernahme prüfen; es wurde nichts gekürzt.`);}
 return result;
}
