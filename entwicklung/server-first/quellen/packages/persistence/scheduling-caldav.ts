import {caldavReviewValue,caldavIdentity} from './scheduling-caldav-review.ts';
import {providerFetch} from './provider-fetch.ts';
import type {ScheduleProvider} from '@betreuungsbuero/application/scheduling';
import {scheduleId,type ScheduleEntry,type ScheduleSource} from '@betreuungsbuero/contracts/scheduling';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';
import {Fault} from '@betreuungsbuero/contracts';
export type CaldavConfiguration={sourceId:string;collectionUrl:string;authorization:string};
// Comparison ignores only volatile calendar metadata, never event/alarm properties.
const comparable=(s:string)=>s.replace(/\r?\n[ \t]/g,'').split(/\r?\n/).filter(s=>s&&!/^(?:DTSTAMP|LAST-MODIFIED|CREATED|PRODID):/.test(s)).join('\n');
export function caldavScheduling(configurations:CaldavConfiguration[],request:typeof fetch=providerFetch):ScheduleProvider{
 const configs=new Map(configurations.map(c=>{const u=new URL(c.collectionUrl);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname))||u.username||u.password||u.search||u.hash||!u.pathname.endsWith('/')||/[\r\n]/.test(c.authorization)||!c.authorization)throw Error('SCHEDULING_CONFIG_INVALID');return [c.sourceId,c] as const;}));
 if(configs.size!==configurations.length)throw Error('SCHEDULING_CONFIG_DUPLICATE');
 function prepare(source:ScheduleSource,entry:ScheduleEntry){
  const c=configs.get(source.id);if(source.provider!=='caldav'||!c||source.id!==entry.sourceId||source.kind!==(entry.value.kind==='event'?'event':'task'))throw new Fault(503,'SCHEDULING_UNAVAILABLE','Kalenderanbieter nicht eingerichtet.');
  scheduleId(entry.id);
  if(entry.externalUid&&!entry.remoteId)throw new Fault(422,'INVALID_INPUT','Für eine übernommene UID fehlt die geprüfte Objektadresse.');
  const collection=new URL(c.collectionUrl),remoteId=entry.remoteId||entry.id+'.ics';
  if(/^https?:/i.test(source.remote)&&new URL(source.remote).href!==collection.href)
   throw new Fault(422,'INVALID_INPUT','Die CalDAV-Adresse stimmt nicht mit der gespeicherten Quelle überein.');
  if(remoteId.length>2000||!/^(?:[A-Za-z0-9_.-]|%[a-fA-F0-9]{2})+\.ics$/.test(remoteId)||remoteId.includes('..')||/%(?:2f|5c|2e|25|00|0d|0a)/i.test(remoteId))throw new Fault(422,'INVALID_INPUT','Anbieterkennung benötigt eine geprüfte Zuordnung.');const url=new URL(remoteId,collection);
  if(url.origin!==collection.origin||!url.pathname.startsWith(collection.pathname))throw Error('SCHEDULING_REMOTE_ID_INVALID');
  const body=entry.deleted?undefined:scheduleIcal(entry);if(body&&new TextEncoder().encode(body).length>1024*1024)throw new Fault(422,'INVALID_INPUT','Kalendereintrag überschreitet 1 MiB.');
  const headers:Record<string,string>={authorization:c.authorization,'content-type':'text/calendar; charset=utf-8'};
  if(entry.remoteId){if(!/^"[^"\r\n]+"$/.test(entry.etag))throw new Fault(422,'INVALID_INPUT','Ein starker Anbieter-Versionsstand ist erforderlich.');headers['if-match']=entry.etag;}else headers['if-none-match']='*';
  return {url,body,headers,remoteId};
 }
 async function read(url:URL,authorization:string){
  const response=await request(url,{method:'GET',headers:{authorization,accept:'text/calendar'},redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(response.status===404||response.status===410){await response.body?.cancel();return 'missing' as const;}
  if(response.status!==200){await response.body?.cancel();return null;}
  const etag=response.headers.get('etag'),reader=response.body?.getReader();if(!reader)return null;let bytes=0,raw='';const decoder=new TextDecoder('utf-8',{fatal:true});
  try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>1024*1024)throw Error('SCHEDULING_PROVIDER_SIZE');raw+=decoder.decode(part.value,{stream:true});}raw+=decoder.decode();}finally{await reader.cancel();}
  if(!etag||!/^"[^"\r\n]+"$/.test(etag)||etag.length>2000)return null;
  return {raw,etag};
 }
 return {async review(source,entry){
  const {url,headers,remoteId}=prepare(source,entry);
  if(entry.deleted||entry.value.recurrence||Object.keys(entry.exceptions).length)throw new Fault(422,'INVALID_INPUT','Nur einzelne aktive CalDAV-Einträge lassen sich so vergleichen.');
  const observed=await read(url,headers.authorization);
  if(observed==='missing')throw new Fault(409,'SCHEDULING_CONFLICT','Das CalDAV-Objekt wurde entfernt oder ist nicht mehr erreichbar. Der interne Eintrag bleibt erhalten. Zuordnung und Zugriffsrechte prüfen.');
  if(!observed)throw new Fault(409,'SCHEDULING_CONFLICT','Kein bestätigter CalDAV-Stand zum Vergleichen.');
  return {remoteId,etag:observed.etag,value:caldavReviewValue(entry,observed.raw)};
 },prepare(source,entry){prepare(source,entry);},async write(source,entry){
  const {url,body,headers,remoteId}=prepare(source,entry);
  if(entry.deleted&&!entry.remoteId)return {remoteId,etag:'locally-cancelled'};
  if(entry.remoteId){
   const current=await read(url,headers.authorization);
   if(!current||current==='missing'||current.etag!==entry.etag||!caldavIdentity(entry,current.raw))
    return {remoteId,etag:entry.etag,conflict:true};
  }
  const response=await request(url,{method:entry.deleted?'DELETE':'PUT',headers,body,redirect:'manual',signal:AbortSignal.timeout(15000)});await response.body?.cancel();
  if(response.status===412||response.status===409)return {remoteId,etag:entry.etag,conflict:true};
  if(![200,201,204].includes(response.status))throw Error('SCHEDULING_PROVIDER_UNCONFIRMED');
  const etag=entry.deleted?'deleted':response.headers.get('etag');if(!etag||!entry.deleted&&!/^"[^"\r\n]+"$/.test(etag)||etag.length>2000)throw Error('SCHEDULING_PROVIDER_UNCONFIRMED');
  if(!entry.deleted&&entry.value.kind==='followup'&&entry.value.endTime){
   // A successful PUT alone cannot confirm minute precision at the provider.
   const observed=await read(url,headers.authorization);
   if(!observed||observed==='missing'||observed.etag!==etag||!body||comparable(body)!==comparable(observed.raw))
    return {remoteId,etag,conflict:true};
  }
  return {remoteId,etag};
 },async reconcile(source,entry){
  const {url,body,headers,remoteId}=prepare(source,entry);
  const observed=await read(url,headers.authorization);
  if(observed==='missing')return entry.deleted?{remoteId,etag:'deleted'}:!entry.remoteId?{remoteId,etag:'',retry:true}:{remoteId,etag:entry.etag,conflict:true};
  if(!observed)return null;
  const {raw,etag}=observed;
  if(!entry.deleted&&body&&comparable(body)===comparable(raw))return {remoteId,etag};
  // Conditional retries keep the original ETag. A concurrently completed request
  // can therefore never be overwritten by this retry.
  if(entry.remoteId&&etag===entry.etag)return {remoteId,etag,retry:true};
  return {remoteId,etag,conflict:true};
 }};
}
