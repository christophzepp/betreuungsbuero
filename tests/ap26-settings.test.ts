import {identityAuthorize} from '../apps/server/identity-policy.ts';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity';
import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {identityFixture} from './helpers/identity-fixture.ts';
import {blankOfficeProfile,blankLetterhead,defaultTheme,defaultPolicy,type SettingsPage} from '@betreuungsbuero/contracts/settings';
import {parsePortableSettings,portableLogoBytes,portableSettingsChoices} from '@betreuungsbuero/contracts/portable-settings';
import {selectedSettings} from '../packages/application/settings-export.ts';
test('AP26 fieldwise setting export keeps blank and individual choices free of unselected data and secrets',async t=>{
 const f=await identityFixture(t),save=async(kind:string,value:unknown)=>f.services.settings.change('100',{scope:'office',kind,value,mutationId:randomUUID(),expectedRevision:await f.revision()});
 await save('profile',{...blankOfficeProfile(),companyName:'Gewähltes Büro',phone:'UNSELECTED-PHONE-SENTINEL',taxNumber:'UNSELECTED-TAX-SENTINEL'});
 await save('policy',{...defaultPolicy,exportFields:['officeProfile','theme']});await f.services.secrets.change('100',{meta:{id:'test-secret',scope:'office',owner:'office',area:'ai',label:'Synthetic'},value:'NEVER-EXPORT-SECRET-SENTINEL',action:'save',mutationId:randomUUID(),expectedRevision:await f.revision()});
 assert.deepEqual(await f.services.settings.exportSelected('100',[]),{schemaVersion:2,kind:'portable-settings',fields:[],values:{}});
 const out=await f.services.settings.exportSelected('100',['officeProfile.companyName','theme.preference']);assert.deepEqual(out.values,{'officeProfile.companyName':'Gewähltes Büro','theme.preference':'system'});for(const text of ['UNSELECTED-PHONE-SENTINEL','UNSELECTED-TAX-SENTINEL','NEVER-EXPORT-SECRET-SENTINEL','installationId','password','policy'])assert.ok(!JSON.stringify(out).includes(text));
 for(const fields of [['password'],['officeProfile'],['logo'],['theme.preference','theme.preference'],['officeProfile.__proto__']])await assert.rejects(f.services.settings.exportSelected('100',fields),e=>(e as {status:number}).status===403);
 await f.user('7',{onlineAllowed:true});const denied=await f.services.identity.user('7');assert.throws(()=>identityAuthorize(denied,'/portables-programm','GET'));await f.user('7',{onlineAllowed:true,permissions:{...emptyPermissions(),menuSettings:true,useFieldService:true,menuAdminFieldService:true}});identityAuthorize(await f.services.identity.user('7'),'/portables-programm','POST');
 await save('policy',defaultPolicy);await assert.rejects(f.services.settings.exportSelected('100',['officeProfile.companyName']),e=>(e as {status:number}).status===403);
});
test('AP26 changed settings, policy, logo or access cannot produce a mixed setting export',async()=>{
 const p:SettingsPage={canOffline:false,revision:1,profile:blankOfficeProfile(),letterhead:blankLetterhead(),theme:defaultTheme,timeZone:'Europe/Berlin',policy:{...defaultPolicy,exportFields:['officeProfile','logo']},logo:null,installationId:randomUUID(),environment:'production',technicalOfflineHours:0,technicalOfflineEvidence:''};
 for(const change of ['revision','policy','access','logo']){let reads=0,logos=0;const repo={async read(){reads++;if(reads>1&&change==='access')throw new Error('access revoked');return {...p,...(reads>1&&change==='revision'?{revision:2}:{}),...(reads>1&&change==='policy'?{policy:defaultPolicy}:{})};},async logo(){logos++;return change==='logo'&&logos>1?{mime:'image/png',sha256:'0'.repeat(64),data:'AAAA'}:null;}};await assert.rejects(selectedSettings(repo,'100',['logo','officeProfile.companyName']));}
});
test('AP26 settings format rejects unknown fields, hidden values, invalid types and oversized image dimensions',()=>{
 const blank={schemaVersion:2,kind:'portable-settings',fields:[],values:{}};assert.equal(portableSettingsChoices.length,27);assert.deepEqual(parsePortableSettings(blank),blank);
 for(const bad of [{...blank,values:{password:'secret'}},{...blank,token:'secret'},{...blank,fields:['password'],values:{password:'secret'}},{...blank,fields:['theme.preference'],values:{'theme.preference':{toString:()=> 'dark'}}},{...blank,fields:['theme.scheduleEnabled'],values:{'theme.scheduleEnabled':'yes'}}])assert.throws(()=>parsePortableSettings(bad));
 const big=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(big);big.write('IHDR',12);big.writeUInt32BE(100000,16);big.writeUInt32BE(1,20);assert.throws(()=>portableLogoBytes({mime:'image/png',data:big.toString('base64')}));assert.throws(()=>portableLogoBytes({mime:'image/svg+xml',data:Buffer.from('<svg/>').toString('base64')}));
});

test('AP26 each of the 27 allowed settings exports alone without inheriting another setting',async()=>{
 const p:SettingsPage={canOffline:false,revision:1,profile:blankOfficeProfile(),letterhead:blankLetterhead(),theme:defaultTheme,timeZone:'Europe/Berlin',policy:{...defaultPolicy,exportFields:['officeProfile','letterhead','theme','timeZone','logo']},logo:null,installationId:randomUUID(),environment:'production',technicalOfflineHours:0,technicalOfflineEvidence:'not-exported'};
 const repo={read:async()=>structuredClone(p),logo:async()=>null};for(const [key] of portableSettingsChoices){const out=await selectedSettings(repo,'100',[key]);assert.deepEqual(out.fields,[key]);assert.deepEqual(Object.keys(out.values),[key]);assert.ok(!JSON.stringify(out).includes(p.installationId));assert.ok(!JSON.stringify(out).includes('not-exported'));parsePortableSettings(out);}
});
