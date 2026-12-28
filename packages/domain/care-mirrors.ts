import {text,object,type Stored} from './care-derived.ts';
export function careMirrorSource(section:string,record:Stored):string|null{
 if(section==='contact-profile')return 'care:contact-profile';
 return ['appointments','hospital','procedures','approvals','planning','contacts'].includes(section)&&text(record.__sfCareIdentity)?`care:${section}:${text(record.__sfCareIdentity)}`:null;
}
export type CareMirror={source:string;legacyKey:string|null;fields:Record<string,string>};
export function careMirror(section:string,record:Stored,_today:string):CareMirror|null {
  const identity=text(record.__sfCareIdentity),id=text(record.id);let type='',date='',actor='',detail='',body='',legacyKey:string|null=null;
  if(['appointments','hospital','procedures'].includes(section)){
    type=({appointments:'Arzttermin',hospital:'Krankenhausaufenthalt',procedures:'Operation / Eingriff / Behandlung'} as Record<string,string>)[section];
    actor=text(record.doctor||record.clinic);detail=[record.procedure,record.doctor||record.clinic,record.reason||record.subject].map(text).filter(Boolean).join(' – ');
    date=text(record.from);body=[record.to?`Bis: ${text(record.to)}`:'',text(record.note),record.recommendation?`Empfehlung: ${text(record.recommendation)}`:''].filter(Boolean).join('\n');legacyKey=id?`hi_${section}_${id}`:null;
  }else if(section==='approvals'){
    type='Gerichtliche Genehmigung';date=text(record.umsetzungDate||record.decisionDate||record.date);detail=text(record.category);
    body=[text(record.matter),record.wille?`Wille: ${text(record.wille)}`:'',`Status: ${text(record.status)}`,text(record.note)].filter(Boolean).join('\n');
  }else if(section==='planning'){
    type=({wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Überprüfung'} as Record<string,string>)[text(record.type)]||'Betreuungsplanung';
    date=text(record.eventDate||object(record.decision).decisionDate);detail=text(record.title);
    body=[text(record.description),record.area?`Bereich: ${text(record.area)}`:'',record.status?`Status: ${text(record.status)}`:'',
      ...Object.entries(record.type==='goal'?object(record.smart):record.type==='decision'?object(record.decision):{}).map(([k,v])=>`${k}: ${text(v)}`)].filter(Boolean).join('\n');legacyKey=id?`gdp_${id}`:null;
  }else if(section==='contacts'){
    type='Persönlicher Kontakt';date=text(record.date);detail=text(record.art);body=text(record.note);actor='Betreute Person';
  }else if(section==='contact-profile'){
    type='Kontakt- und Zusammenarbeitsprofil';date=text(record.assessedAt);detail='Aktuelle Einschätzung';
    body=[record.understanding?`Verständigung: ${text(record.understanding)}`:'',record.cooperation?`Kooperation: ${text(record.cooperation)}`:'',text(record.reportRemarks)].filter(Boolean).join('\n');
  }else return null;
  if(!detail&&!body)return null;
  // Never truncate silently. Caller validates the generated snapshot before committing anything.
  return {source:section==='contact-profile'?'care:contact-profile':`care:${section}:${identity}`,legacyKey,
    fields:{type,date,occurredAt:date,year:date.slice(0,4),actor,detail,freeDetail:body,contactType:section==='contacts'?text(record.art):'',source:'care'}};
}
// Compose long source fields into complete, bounded documentation entries; never truncate a field.
export function careMirrors(section:string,record:Stored,today:string):CareMirror[]{
 const mirror=careMirror(section,record,today);if(!mirror)return [];
 const body=mirror.fields.freeDetail;if(body.length<=8000)return [mirror];
 const chunks:string[]=[];let offset=0;
 while(offset<body.length){let end=Math.min(offset+7900,body.length);
  if(end<body.length&&/[\uD800-\uDBFF]/.test(body[end-1]))end--;
  chunks.push(body.slice(offset,end));offset=end;
  if(chunks.length>64)throw new Error('Generated documentation exceeds the reviewed source limit');
 }
 return chunks.map((chunk,i)=>({...mirror,source:i?`${mirror.source}:part:${i+1}`:mirror.source,legacyKey:i?null:mirror.legacyKey,
  fields:{...mirror.fields,freeDetail:`[Teil ${i+1} von ${chunks.length}]\n${chunk}`}}));
}
