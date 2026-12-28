import {identityHistoryArguments,identityHistoryRows} from './identity-history.ts';
import type {Pool} from 'pg';
import {createHash} from 'node:crypto';
import {Fault} from '@betreuungsbuero/contracts';
import {defaultPolicy,defaultTheme,blankOfficeProfile,blankLetterhead} from '@betreuungsbuero/contracts/settings';
import type {SettingsRepository} from '@betreuungsbuero/application/settings';
import {identityFault} from './identity.ts';
import {assertOccRole} from './occ.ts';
export function postgresSettings(pool:Pool):SettingsRepository{const call=async(name:string,args:unknown[])=>{await assertOccRole(pool);try{return (await pool.query(`SELECT public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) value`,args)).rows[0].value;}catch(e){throw identityFault(e);}};return {
 fieldHistory:(a,id,b)=>call('poc_settings_field_history',identityHistoryArguments(a,id,b)).then(identityHistoryRows),async read(a){const p=await call('poc_settings_read',[a]),v=p.values;return {canOffline:p.canOffline,revision:p.revision,profile:v.profile??blankOfficeProfile(),letterhead:v.letterhead??blankLetterhead(),timeZone:v.timeZone?.timeZone??'Europe/Berlin',theme:p.personalTheme??v.theme??defaultTheme,policy:v.policy??structuredClone(defaultPolicy),logo:p.logo,installationId:p.installation.installation_id,environment:p.installation.environment,technicalOfflineHours:p.installation.technical_offline_hours,technicalOfflineEvidence:p.installation.technical_offline_evidence};},change:(a,c)=>call('poc_settings_change',[a,c]),async logo(a){const value=await call('poc_settings_logo',[a]);return value?{mime:value.mime,sha256:value.sha256,data:value.data.replace(/\r?\n/g,'')}:null;},
};}
// Only raster logos; no SVG, HTML, external URLs, or unbounded image dimensions.
export function logoValue(mime:string,data:string){const bad=()=>new Fault(422,'INVALID_INPUT','Logo als PNG oder JPEG mit maximal 1 MiB und 4096 × 4096 Pixeln wählen.');if(data.length>1398104||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data))throw bad();const b=Buffer.from(data,'base64');let w=0,h=0;
 if(mime==='image/png'&&b.length>=33&&b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&b.toString('ascii',12,16)==='IHDR'){w=b.readUInt32BE(16);h=b.readUInt32BE(20);}
 else if(mime==='image/jpeg'&&b.length>=4&&b[0]===255&&b[1]===216){let i=2;while(i+4<=b.length){if(b[i++]!==255)throw bad();const marker=b[i++];if(marker===217||marker===218)break;const n=b.readUInt16BE(i);if(n<2||i+n>b.length)throw bad();if([192,193,194].includes(marker)){if(n<8)throw bad();h=b.readUInt16BE(i+3);w=b.readUInt16BE(i+5);break;}i+=n;}}
 if(b.length>1048576||w<1||h<1||w>4096||h>4096)throw bad();return {mime,data,sha256:createHash('sha256').update(b).digest('hex')};
}
