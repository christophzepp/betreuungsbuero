import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {spTasks,type SpApi} from '../apps/extension/sp-tasks.ts';
import {integrationFixture} from './helpers/integration-fixture.ts';
import {spPluginClient} from '@betreuungsbuero/contracts/integration-client';
import {caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {tableZip} from '../packages/pdf/table-zip.ts';

test('AP23 installed SP package matches its files, registers without background access and requests no editing hooks',async()=>{
 const folder='build/sp-plugin';
 const index=JSON.parse(await readFile(folder+'-package/manifest.json','utf8'));
 const zip=await readFile(folder+'-package/betreuungsbuero-sp.zip');
 assert.deepEqual(index.files.map((f:{path:string})=>f.path).sort(),['LICENSE','manifest.json','plugin.js']);
 const entries=await Promise.all(index.files.map(async(f:{path:string})=>({name:f.path,data:await readFile(folder+'/'+f.path)})));
 assert.equal(createHash('sha256').update(zip).digest('hex'),index.zipSha256);
 assert.ok(zip.equals(tableZip(entries)));
 const meta=JSON.parse(await readFile(folder+'/manifest.json','utf8'));
 assert.equal(meta.id,'betreuungsbuero-aufgaben-v2');
 assert.deepEqual(meta.hooks,[]);
 const buttons:string[]=[];
 runInNewContext(await readFile(folder+'/plugin.js','utf8'),{PluginAPI:{registerHeaderButton:({label}:{label:string})=>buttons.push(label)}});
 assert.deepEqual(buttons,['Büroaufgaben']);
});
test('AP23 SP checks case, grant, project, date, revision and host mapping before explicit import and completion',async t=>{
 const f=await integrationFixture(t),g=await f.issue('sp-plugin',{scopes:['schedule:read','schedule:write']});
 const origin='https://office.invalid',request:typeof fetch=(url,init)=>fetch(String(url).replace(origin,f.server.origin),init);
 const client=spPluginClient(origin,g.token,request);
 const from='2026-01-01',through='2026-12-31',query={caseId,from,through,after:''};
 const id=randomUUID(),sourceId='17171717-0000-4000-8000-000000000002';
 const value={kind:'task',title:'SP Test #tag',description:'Vertraulicher Text',location:'',url:'',color:'',caseId,visibility:'public',
  status:'open',priority:'normal',startDate:'2026-10-04',endDate:'2026-10-04',startTime:'',endTime:'',timeZone:'Europe/Berlin',
  disambiguation:'reject',allDay:true,recurrence:null,reminderMinutes:null,reminderTime:'',attachments:[]};
 const save=async(change:Record<string,string>)=>client.saveTask({id,action:'save',sourceId,value:{...value,...change},
  mutationId:randomUUID(),expectedRevision:(await client.tasks(query)).revision});
 const projectId='project',links=new Map<string,string>(),tasks:Awaited<ReturnType<SpApi['getTasks']>>=[];
 const api:SpApi={getAllProjects:async()=>[{id:projectId,title:'Test'}],getTasks:async()=>tasks,
  addTask:async task=>{
   assert.deepEqual(task,{projectId,title:value.title,dueDay:value.endDate,isIgnoreShortSyntax:true});
   const id=randomUUID();tasks.push({...task,id,isDone:false});return id;
  },loadSyncedData:async key=>links.get(key),persistDataSynced:async(data,key)=>{links.set(key,data);}};
 const model=spTasks(api,origin,g.token,request),read=()=>model.page(projectId,caseId,from,through);
 await save({visibility:'private'});
 assert.equal((await read()).choices.length,0);
 await save({});
 await assert.rejects(model.page(projectId,otherCaseId,from,through));
 await assert.rejects(model.page('missing',caseId,from,through));
 assert.equal((await model.page(projectId,caseId,from,'2026-05-01')).choices.length,0);
 const [first]=(await read()).choices;
 assert.equal(first.action,'import');
 await save({description:'Andere Version'});
 await assert.rejects(first.apply());
 assert.equal(tasks.length,0);
 const [fresh]=(await read()).choices;
 await fresh.apply();
 await assert.rejects(fresh.apply());
 assert.equal(tasks.length,1);
 for(const text of [g.token,caseId,value.title,value.description,id])assert.ok(!JSON.stringify([...links]).includes(text));
 tasks[0].isDone=true;
 const [done]=(await read()).choices;
 assert.equal(done.action,'complete');
 tasks[0].title='Geändert';
 await assert.rejects(done.apply());
 assert.equal((await read()).choices[0].action,'review');
 tasks[0].title=value.title;
 const limited=await f.issue('sp-plugin',{scopes:['schedule:read']});
 assert.equal((await spTasks(api,origin,limited.token,request).page(projectId,caseId,from,through)).choices[0].action,'waiting');
 await done.apply();
 const saved=(await client.tasks(query)).entries[0];
 assert.equal(saved.value.status,'done');
 assert.equal(saved.value.description,'Andere Version');
 assert.equal((await read()).choices.length,0);
 await assert.rejects(done.apply());
});
