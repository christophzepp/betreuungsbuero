import {communicationValue,communicationInvalid,type CommunicationValue} from './communication.ts';
const escape=(s:unknown)=>String(s??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
const unescape=(s:string)=>s.replace(/\\([nN\\,;:])/g,(_,c)=>/[nN]/.test(c)?'\n':c);
function split(s:string,separator=';'){const out=[''];let escaped=false;for(const c of s){if(c===separator&&!escaped)out.push('');else out[out.length-1]+=c;escaped=c==='\\'&&!escaped;}return out;}
function fold(line:string){let out='',width=0;for(const c of line){const size=new TextEncoder().encode(c).length;if(width+size>75){out+='\r\n ';width=1;}out+=c;width+=size;}return out;}
export function exportContactVcard(value:CommunicationValue,id=''){
 const v=communicationValue(value);if(v.kind!=='contact')throw communicationInvalid();const d=v.data,lines=['BEGIN:VCARD','VERSION:3.0','FN:'+escape(v.title),'N:'+escape(d.lastName)+';'+escape(d.firstName)+';;'+escape(d.title)+';'];
 if(id)lines.push('UID:'+escape(id));if(d.institution)lines.push('ORG:'+escape(d.institution));if(d.email)lines.push('EMAIL;TYPE=INTERNET:'+escape(d.email));for(const [k,type] of [['phone','VOICE'],['mobile','CELL'],['fax','FAX']])if(d[k])lines.push('TEL;TYPE='+type+':'+escape(d[k]));
 if(d.street||d.city)lines.push('ADR;TYPE=WORK:'+ [d.postbox,'',[d.street,d.house,d.houseLetter].filter(Boolean).join(' '),d.city,'',d.postal,d.country].map(escape).join(';'));
 const exportedWays=new Set([d.email,d.phone,d.mobile,d.fax].filter(Boolean));
 for(const way of d.contactWays??[])if(way.value&&!exportedWays.has(way.value)&&['email','phone','mobile','fax'].includes(way.type)){lines.push((way.type==='email'?'EMAIL;TYPE=INTERNET':'TEL;TYPE='+({phone:'VOICE',mobile:'CELL',fax:'FAX'} as Record<string,string>)[way.type])+':'+escape(way.value));exportedWays.add(way.value);}
 for(const a of d.addresses??[])lines.push('ADR;TYPE=WORK:'+ [a.postbox,'',[a.street,a.house,a.houseLetter].filter(Boolean).join(' '),a.city,'',a.postal,a.country].map(escape).join(';'));
 if(d.note)lines.push('NOTE:'+escape(d.note));if(d.tags?.length)lines.push('CATEGORIES:'+d.tags.map(escape).join(','));
 if(d.imageData){const [type,data]=d.imageData.split(',');lines.push((d.imageKind==='logo'?'LOGO':'PHOTO')+';ENCODING=b;TYPE='+(type.includes('png')?'PNG':'JPEG')+':'+data);}
 lines.push('X-BETREUUNGSBUERO-COMMUNICATION:'+escape(JSON.stringify({version:1,title:v.title,data:d})),'END:VCARD');return lines.map(fold).join('\r\n')+'\r\n';
}
type Property={key:string;params:string;raw:string;value:string};
function properties(raw:string):Property[]{return raw.replace(/\r\n|\r/g,'\n').replace(/\n[ \t]/g,'').trim().split('\n').slice(1,-1).map(line=>{const i=line.indexOf(':');if(i<1)throw communicationInvalid('Ungültige vCard-Zeile.');const [key,...params]=line.slice(0,i).split(';');return {key:key.slice(key.lastIndexOf('.')+1).toUpperCase(),params:params.join(';').toUpperCase(),raw:line.slice(i+1),value:unescape(line.slice(i+1))};});}
function standardValue(props:Property[]):{title:string;data:Record<string,any>}{let title='';const data:Record<string,any>={};
 for(const p of props){if(/ENCODING=(?:QUOTED-PRINTABLE|Q)/.test(p.params))throw communicationInvalid('Bitte die vCard als UTF-8 exportieren.');
  if(p.key==='FN')title=p.value;
  else if(p.key==='N'){const n=split(p.raw).map(unescape);data.lastName=n[0]??'';data.firstName=n[1]??'';data.title=n[3]??'';}
  else if(p.key==='ORG')data.institution=unescape(split(p.raw)[0]);
  else if(p.key==='NOTE')data.note=p.value;
  else if(p.key==='CATEGORIES')data.tags=split(p.raw,',').map(unescape);
  else if(p.key==='EMAIL'||p.key==='TEL'){const type=p.key==='EMAIL'?'email':/CELL/.test(p.params)?'mobile':/FAX/.test(p.params)?'fax':'phone',value=p.value.replace(/^(mailto|tel):/i,'');data[type]??=value;(data.contactWays??=[]).push({id:'way-'+(data.contactWays?.length??0),type,value,label:type});}
  else if(p.key==='ADR'){const a=split(p.raw).map(unescape),row={id:'address-'+(data.addresses?.length??0),label:/HOME/.test(p.params)?'Privat':'Anschrift',postbox:a[0]??'',street:a[2]??'',city:a[3]??'',postal:a[5]??'',country:a[6]??''};(data.addresses??=[]).push(row);if(data.addresses.length===1)for(const k of ['postbox','street','city','postal','country'])data[k]=row[k as keyof typeof row];}
  else if(['PHOTO','LOGO'].includes(p.key)&&/ENCODING=(B|BASE64)/.test(p.params)&&/TYPE=(PNG|JPEG)/.test(p.params)){data.imageData='data:image/'+(/TYPE=PNG/.test(p.params)?'png':'jpeg')+';base64,'+p.value;data.imageKind=p.key==='LOGO'?'logo':'photo';}
 }
 return {title,data};
}
export function importContactVcard(raw:string):CommunicationValue{
 if(raw.length>1000000)throw communicationInvalid('vCard ist zu groß.');const lines=raw.replace(/^\uFEFF/,'').replace(/\r\n|\r/g,'\n').replace(/\n[ \t]/g,'').trim().split('\n');if(lines.filter(l=>l.toUpperCase()==='BEGIN:VCARD').length!==1||lines[0].toUpperCase()!=='BEGIN:VCARD'||lines.at(-1)?.toUpperCase()!=='END:VCARD')throw communicationInvalid('Bitte genau eine vollständige vCard zur Prüfung einfügen.');
 const props=lines.slice(1,-1).map(line=>{const i=line.indexOf(':');if(i<1)throw communicationInvalid('Ungültige vCard-Zeile.');const [key,...params]=line.slice(0,i).split(';');return {key:key.slice(key.lastIndexOf('.')+1).toUpperCase(),params:params.join(';').toUpperCase(),raw:line.slice(i+1),value:unescape(line.slice(i+1))};});
 if(!props.some(p=>p.key==='VERSION'&&['3.0','4.0'].includes(p.value)))throw communicationInvalid('vCard-Version 3.0 oder 4.0 benötigt.');let title='Importierter Kontakt',data:Record<string,any>={};
 const extension=props.filter(p=>['X-BETREUUNGSBUERO-COMMUNICATION','X-BETREUUNGSBUERO-DATA'].includes(p.key));if(extension.length>1)throw communicationInvalid('Doppelte vCard-Zusatzdaten.');if(extension.length){let parsed;try{parsed=JSON.parse(extension[0].value);}catch{throw communicationInvalid('Beschädigte vCard-Zusatzdaten.');}if(parsed?.version!==1)throw communicationInvalid();if(extension[0].key==='X-BETREUUNGSBUERO-DATA'){data=structuredClone(parsed.contact);if(data&&Object.hasOwn(data,'centralContactId'))delete data.centralContactId;title=props.find(p=>p.key==='FN')?.value??title;}else{if(typeof parsed.title!=='string')throw communicationInvalid();title=parsed.title;data=parsed.data;}if(extension[0].key==='X-BETREUUNGSBUERO-COMMUNICATION'){
  // Only changed standard property groups override our lossless extension. Deletions count too.
  const baseline=properties(exportContactVcard({kind:'contact',caseId:'',visibility:'private',title,data}));
  const current=standardValue(props);
  const changed=(keys:string[])=>JSON.stringify(props.filter(p=>keys.includes(p.key)).map(p=>[p.key,p.params,p.raw]))!==JSON.stringify(baseline.filter(p=>keys.includes(p.key)).map(p=>[p.key,p.params,p.raw]));
  if(changed(['FN']))title=current.title||title;
  for(const [keys,fields] of [[['N'],['lastName','firstName','title']],[['ORG'],['institution']],[['NOTE'],['note']],[['CATEGORIES'],['tags']],[['ADR'],['postbox','street','house','houseLetter','city','postal','country','addresses','preferredAddressId']],[['PHOTO','LOGO'],['imageData','imageKind']]] as [string[],string[]][]){if(changed(keys))for(const k of fields){if(current.data[k]!==undefined)data[k]=current.data[k];else delete data[k];}}
  for(const group of [['EMAIL'],['TEL']])if(changed(group)){const types=group[0]==='EMAIL'?['email']:['phone','mobile','fax'];for(const k of types)data[k]=current.data[k]??'';const keep=(data.contactWays??[]).filter((w:any)=>!types.includes(w.type));const incoming=(current.data.contactWays??[]).filter((w:any)=>types.includes(w.type));data.contactWays=[...keep,...incoming.map((w:any,i:number)=>({...w,id:'vcard-'+group[0].toLowerCase()+'-'+i}))];}
 }}else{const standard=standardValue(props);title=standard.title||title;data=standard.data;}

 return communicationValue({kind:'contact',caseId:'',visibility:'private',title,data});
}
export function importContactVcards(raw:string):{raw:string;value:CommunicationValue;sourceId:string}[]{
 if(raw.length>1000000)throw communicationInvalid('vCard-Datei ist zu groß.');const lines=raw.replace(/^\uFEFF/,'').replace(/\r\n|\r/g,'\n').split('\n'),cards:string[]=[];let current:string[]|null=null;
 for(const line of lines){if(/^BEGIN:VCARD$/i.test(line)){if(current)throw communicationInvalid('Verschachtelte vCard benötigt eine geprüfte Projektion.');current=[line];}else if(/^END:VCARD$/i.test(line)){if(!current)throw communicationInvalid();current.push(line);cards.push(current.join('\r\n')+'\r\n');current=null;}else if(current)current.push(line);else if(line.trim())throw communicationInvalid();}
 if(current||!cards.length||cards.length>100)throw communicationInvalid('Eine vollständige Datei mit höchstens 100 Kontakten pro Übernahme verwenden.');return cards.map(raw=>({raw,value:importContactVcard(raw),sourceId:properties(raw).find(p=>p.key==='UID')?.value??''}));
}

export function prepareContactVcards(cards:ReturnType<typeof importContactVcards>,ids:string[]){
 if(cards.length!==ids.length||new Set(ids).size!==ids.length)throw communicationInvalid();const sources=new Map<string,string>(),warnings:string[]=[];
 cards.forEach((card,i)=>{if(card.sourceId){if(card.sourceId.length>2000||sources.has(card.sourceId))throw communicationInvalid('Doppelte oder unklare vCard-Herkunftskennung.');sources.set(card.sourceId,ids[i]);}});
 const items=cards.map((card,i)=>{const value=structuredClone(card.value),old=value.data.substituteContactId;if(old){const next=sources.get(old);if(next&&next!==ids[i])value.data.substituteContactId=next;else{delete value.data.substituteContactId;warnings.push(value.title+': Vertretung fehlt in dieser Datei oder verweist auf denselben Kontakt. Nach dem Import ausdrücklich auswählen.');}}return {id:ids[i],value};});return {items,warnings};
}
