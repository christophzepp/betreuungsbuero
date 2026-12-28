import type {IdentityFieldHistory} from '@betreuungsbuero/contracts/identity-history';
import {appendWorkbookSheet,workbookTextParts} from './workbook-sheet.ts';
export function identityHistorySheets(entries:Map<string,Buffer>,history:Record<string,IdentityFieldHistory[]>|undefined){
 if(!history)return;
 const versions=[['Frühere bekannte Verwaltungsangaben'],['Nur ausdrücklich ausgewählte gespeicherte Werte. Fehlende Felder werden nicht ergänzt.'],['Frühere Logobilder sind nicht gespeichert; ihre Metadaten ersetzen keine Bilddatei.'],['Auswahl','Revision','Zugang','Aktion','Bereich / Kennung','Zeitpunkt','Nicht ausgegebene unbekannte Felder']],proof=[['Ausgewählter Verwaltungsverlauf'],['Keine Zugangsdaten, Sitzungen, Geräte oder unbekannten Rohwerte.'],['Keine vollständige Sicherung und keine Importdatei.'],['Auswahl','Revision','Teil','JSON']];
 const rows:{target:string;revision:string;fields:Map<string,string>}[]=[],keys=new Set<string>();
 for(const [target,events]of Object.entries(history))for(const event of events){
  versions.push([target,String(event.revision),event.actor,event.action,event.target,event.at,String(event.omittedUnknownFields)]);
  const fields=new Map<string,string>();function field(value:unknown,path:string){if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length){for(const key of Object.keys(value))field((value as Record<string,unknown>)[key],path?path+'.'+key:key);return;}keys.add(path);fields.set(path,JSON.stringify(value));}for(const [key,value]of Object.entries(event.fields))field(value,key);
  rows.push({target,revision:String(event.revision),fields});workbookTextParts(JSON.stringify(event)).forEach((part,i)=>proof.push([target,String(event.revision),String(i+1),part]));
 }
 function suffix(index:number){let n=index+1,s='';while(n){n--;s=String.fromCharCode(97+n%26)+s;n=Math.floor(n/26);}return s;}
 function sheets(id:string,name:string,data:string[][]){for(let offset=4,index=0;offset<data.length||index===0;offset+=49996,index++)appendWorkbookSheet(entries,index?id+'-'+suffix(index):id,index?name+' '+(index+1):name,[...data.slice(0,4),...data.slice(offset,offset+49996)]);}
 sheets('identity-history','Verwaltungsfeldverlauf',versions);
 // Store event metadata once. A bounded field matrix avoids repeating it for every individual permission.
 const columns=[...keys].sort();for(let offset=0,index=0;offset<columns.length;offset+=45,index++){
  const part=columns.slice(offset,offset+45);sheets('identity-fields-'+suffix(index),'Verwaltungsfelder '+suffix(index).toUpperCase(),[['Bekannte frühere Feldwerte'],['Texte stehen in Anführungszeichen; true/false sind gespeicherte Wahrheitswerte.'],['(nicht gespeichert) bedeutet abwesend; "" bedeutet ausdrücklich leer. Auswahl und Revision verweisen auf den Verwaltungsfeldverlauf.'],['Auswahl','Revision',...part],...rows.map(r=>[r.target,r.revision,...part.map(k=>r.fields.get(k)??'(nicht gespeichert)')])]);
 }
 sheets('identity-history-proof','Verwaltungsverlaufsnachweis',proof);
}
