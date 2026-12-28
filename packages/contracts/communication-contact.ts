import {commKeys,commText,communicationInvalid,mailbox} from './communication-values.ts';
import {validDay} from './values.ts';
export const contactLists=['tags','groups','people','contactWays','addresses','customFields'];
export const caseContactFields=['role','status','fileNumber','processNumber','customerNumber','note','_category'];
const channels=['email','phone','mobile','post','fax','website','portal','messenger','other'];
function availability(d:Record<string,any>){
 if(d.preferredChannel&&!channels.includes(d.preferredChannel))throw communicationInvalid('Bevorzugten Kontaktweg prüfen.');
 for(const k of ['absentFrom','absentUntil'])if(d[k]&&!validDay(d[k]))throw communicationInvalid('Abwesenheitsdatum prüfen.');
 if(d.absentFrom&&d.absentUntil&&d.absentFrom>d.absentUntil)throw communicationInvalid('Abwesenheit endet vor ihrem Beginn.');
}
function rows(d:Record<string,any>,key:string,max:number,check:(r:Record<string,any>)=>void){
 if(d[key]===undefined)return;if(!Array.isArray(d[key])||d[key].length>max)throw communicationInvalid();const ids=new Set();
 for(const r of d[key]){if(!r||typeof r!=='object'||Array.isArray(r)||!commText(r.id,128)||ids.has(r.id))throw communicationInvalid('Einträge benötigen eindeutige Kennungen.');ids.add(r.id);check(r);}
}
export function validateContact(d:Record<string,any>){
 if(d.imageData){const m=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(d.imageData);if(!m||d.imageData.length>28000||m[2].length%4||!(m[1]==='png'?m[2].startsWith('iVBORw0KGgo'):m[2].startsWith('/9j/')))throw communicationInvalid('Kompaktes PNG- oder JPEG-Kontaktbild verwenden.');}if(d.imageKind!==undefined&&!['','photo','logo'].includes(d.imageKind))throw communicationInvalid();
 if(d._standardRecipients!==undefined){commKeys(d._standardRecipients,Object.keys(d._standardRecipients??{}),[]);for(const [purpose,id] of Object.entries(d._standardRecipients)){if(!/^(document|mail|role:(court|doctor|insurance)|report:[a-zA-Z0-9_.-]{1,150})$/.test(purpose)||typeof id!=='string'||id&&!d.people?.some((p:any)=>p.id===id))throw communicationInvalid('Standardempfänger benötigt einen vorhandenen Ansprechpartner.');}}
 availability(d);if(d.email)mailbox(d.email);
 for(const key of ['tags','groups'])if(d[key]!==undefined){if(!Array.isArray(d[key])||d[key].length>100||new Set(d[key]).size!==d[key].length)throw communicationInvalid();d[key].forEach((s:unknown)=>commText(s,240));}
 rows(d,'addresses',30,r=>{commKeys(r,['id','label','street','house','houseLetter','postal','city','postbox','country'],['id','label']);if(!commText(r.label,1000).trim())throw communicationInvalid('Anschrift benennen.');for(const v of Object.values(r))commText(v,1000);});
 const ways=(r:Record<string,any>)=>{commKeys(r,['id','type','label','value','preferred'],['id','type','value']);if(!channels.includes(r.type))throw communicationInvalid();if(r.preferred!==undefined&&typeof r.preferred!=='boolean')throw communicationInvalid();commText(r.value,2000);if(r.label!==undefined)commText(r.label,240);if(r.type==='email'&&r.value)mailbox(r.value);};
 rows(d,'contactWays',100,ways);
 rows(d,'people',100,r=>{commKeys(r,['id','name','department','role','email','phone','fax','salutation','preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substitutePersonId','contactWays'],['id','name']);if(!commText(r.name,1000).trim())throw communicationInvalid('Ansprechpartner benennen.');for(const [k,v] of Object.entries(r))if(k!=='contactWays')commText(v,2000);availability(r);if(r.email)mailbox(r.email);rows(r,'contactWays',100,ways);if(r.substitutePersonId&&(r.substitutePersonId===r.id||!d.people.some((p:any)=>p.id===r.substitutePersonId)))throw communicationInvalid('Vertretung des Ansprechpartners prüfen.');});
 rows(d,'customFields',100,r=>{commKeys(r,['id','label','type','value','options'],['id','label','value']);if(!commText(r.label,240).trim())throw communicationInvalid();if(r.preferred!==undefined&&typeof r.preferred!=='boolean')throw communicationInvalid();commText(r.value,2000);const type=r.type??'text';if(!['text','number','date','select'].includes(type))throw communicationInvalid();if(r.options!==undefined&&(!Array.isArray(r.options)||r.options.length>100||r.options.some((s:unknown)=>typeof s!=='string'||s.length>240)))throw communicationInvalid();if(r.value&&(type==='date'&&!validDay(r.value)||type==='number'&&!/^-?\d+(?:[.,]\d+)?$/.test(r.value)||type==='select'&&!r.options?.includes(r.value)))throw communicationInvalid('Zusatzfeld passt nicht zum gewählten Typ.');});
 if(d.preferredAddressId&&!d.addresses?.some((r:any)=>r.id===d.preferredAddressId))throw communicationInvalid('Bevorzugte Anschrift fehlt.');
}
