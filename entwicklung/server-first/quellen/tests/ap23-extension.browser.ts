import {test,expect,chromium} from '@playwright/test';import type {TestContext} from 'node:test';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {createHash,randomUUID} from 'node:crypto';import {integrationFixture} from './helpers/integration-fixture.ts';import {caseId} from '../tools/test-lab/fixture.ts';
test('AP23 real unpacked Chromium extension reads scoped server data, clears on disconnect/reload and never sends a domain write',async({},info)=>{
 test.setTimeout(90000);const clean:(()=>unknown)[]=[],f=await integrationFixture({after(fn:()=>unknown){clean.push(fn);}} as unknown as TestContext),profile=await mkdtemp(join(tmpdir(),'bb-extension-')),path=resolve('build/extension'),manifest=JSON.parse(await readFile(join(path,'manifest.json'),'utf8')),id=[...createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)].map(c=>String.fromCharCode(97+parseInt(c,16))).join(''),origin='chrome-extension://'+id;
 expect(manifest.permissions).toBeUndefined();expect(manifest.optional_host_permissions).toBeUndefined();expect(manifest.host_permissions).toBeUndefined();expect(manifest.content_scripts).toBeUndefined();expect(manifest.web_accessible_resources).toBeUndefined();const browser=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:['--disable-extensions-except='+path,'--load-extension='+path]});
 try{const grant=await f.issue('extension',{scopes:['cases:read'],origins:[origin]}),commands:string[]=[],page=await browser.newPage();let hold=false;let release!:()=>void,started!:()=>void,finished!:()=>void;const gate=new Promise<void>(r=>release=r),waiting=new Promise<void>(r=>started=r),delivered=new Promise<void>(r=>finished=r);await page.setViewportSize({width:380,height:680});await browser.route('https://office.invalid/**',async route=>{const req=route.request(),body=req.postData();expect(req.headers().origin).toBe(origin);if(body)commands.push(JSON.parse(body).operation);const response=await fetch(req.url().replace('https://office.invalid',f.server.origin),{method:req.method(),headers:req.headers(),...(body?{body}:{})});const bytes=Buffer.from(await response.arrayBuffer());if(hold){started();await gate;}await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:bytes});if(hold){hold=false;finished();}});await page.goto(origin+'/index.html');await expect(page.getByRole('heading',{name:'Fallnachschlagehilfe'})).toBeVisible();await page.getByLabel('Büroadresse (HTTPS)').fill('https://office.invalid');await page.getByLabel('Schnittstellenzugang',{exact:true}).fill(grant.token);await page.getByRole('button',{name:'Verbinden',exact:true}).click();try{await expect(page.getByRole('button',{name:'Referenzfall Alpha',exact:true})).toBeVisible({timeout:15000});}catch(e){await info.attach('extension-status.txt',{body:await page.locator('body').innerText(),contentType:'text/plain'});throw e;}expect(await page.getByLabel('Schnittstellenzugang',{exact:true}).inputValue()).toBe('');await page.getByRole('button',{name:'Referenzfall Alpha',exact:true}).click();await expect(page.locator('#case')).toBeVisible();await page.getByLabel('Betreuungsabschnitt',{exact:true}).selectOption('health');await page.getByRole('button',{name:'Abschnitt lesen',exact:true}).click();await expect(page.getByLabel('Gesundheitsnotiz',{exact:true})).toHaveValue('Künstliche Ausgangsnotiz');await expect(page.getByRole('link',{name:'Im Büroprogramm öffnen'})).toHaveAttribute('href','https://office.invalid/faelle/'+caseId+'/betreuung/health');expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});await page.screenshot({path:info.outputPath('extension-installed.png'),fullPage:true});
 hold=true;await page.getByRole('button',{name:'Abschnitt lesen',exact:true}).click();await waiting;await page.getByRole('button',{name:'Verbindung trennen und Angaben leeren'}).click();release();await delivered;await expect(page.locator('#values')).toBeEmpty();await expect(page.locator('#cases')).toBeEmpty();await page.reload();await expect(page.getByRole('button',{name:'Verbinden',exact:true})).toBeVisible();await expect(page.getByLabel('Schnittstellenzugang',{exact:true})).toHaveValue('');await page.getByLabel('Büroadresse (HTTPS)').fill('https://office.invalid');await page.getByLabel('Schnittstellenzugang',{exact:true}).fill(grant.token);await page.getByRole('button',{name:'Verbinden',exact:true}).click();await expect(page.getByRole('button',{name:'Referenzfall Alpha',exact:true})).toBeVisible();await f.services.integrations.change('100',{id:grant.id,action:'revoke',mutationId:randomUUID(),expectedRevision:await f.revision()});await page.getByRole('button',{name:'Suchen',exact:true}).click();await expect(page.locator('#status')).toContainText(/ungültig|widerrufen|abgelaufen/i);await expect(page.locator('#cases')).toBeEmpty();expect(commands.every(c=>['cases.list','care.read'].includes(c))).toBe(true);expect(commands.length).toBeGreaterThan(3);
 }finally{await browser.close();await rm(profile,{recursive:true,force:true});for(const fn of clean.reverse())await fn();}
});

test('AP23 bundled SP dialog lists tasks without saving credentials and transfers only a confirmed selection',async({page})=>{
 await page.route('http://127.0.0.1:4188/',r=>r.fulfill({contentType:'text/html',body:'<html><body></body></html>'}));
 await page.goto('http://127.0.0.1:4188/');
 await page.evaluate(()=>{
  document.body.replaceChildren();
  const host=window as any;
  host.items=[];host.saved={};
  host.PluginAPI={
   registerHeaderButton:({onClick}:any)=>{const b=document.createElement('button');b.textContent='Büroaufgaben';b.onclick=onClick;document.body.append(b);},
   getAllProjects:async()=>[{id:'p',title:'Testprojekt'}],
   getTasks:async()=>host.items,
   loadSyncedData:async(key:string)=>host.saved[key],
   persistDataSynced:async(data:string,key:string)=>{host.saved[key]=data;},
   addTask:async(item:any)=>{host.items.push({...item,id:'super-id',isDone:false});return 'super-id';},
  };
 });
 const id=randomUUID(),sourceId=randomUUID();
 const value={kind:'task',title:'Antrag <prüfen>',description:'Bleibt im Büro',location:'',url:'',color:'',caseId,visibility:'public',
  status:'open',priority:'normal',startDate:'2026-10-04',endDate:'2026-10-04',startTime:'',endTime:'',timeZone:'Europe/Berlin',
  disambiguation:'reject',allDay:true,recurrence:null,reminderMinutes:null,reminderTime:'',attachments:[]};
 await page.route('https://office.invalid/**',async route=>{
  const r=route.request(),headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type,x-bb-integration-version'};
  if(r.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(r.url().endsWith('/capabilities'))return route.fulfill({headers,json:{apiVersion:2,integrationVersion:r.headers()['x-bb-integration-version'],
   channel:'sp-plugin',scopes:['schedule:read'],caseIds:[caseId]}});
  expect(r.postDataJSON().operation).toBe('schedule.read');
  await route.fulfill({headers,json:{revision:7,entries:[{id,sourceId,value,syncState:'local',deleted:false}],next:null}});
 });
 await page.addScriptTag({path:'build/sp-plugin/plugin.js'});
 await page.getByText('Büroaufgaben',{exact:true}).click();
 const panel=page.getByRole('dialog',{name:'Büroaufgaben'});
 await panel.getByLabel('Büroserver').fill('https://office.invalid');
 await panel.getByLabel('Zugang').fill('synthetic-secret');
 await panel.getByLabel('Fallkennung').fill(caseId);
 await panel.getByLabel('Fällig von').fill('2026-01-01');
 await panel.getByLabel('Bis einschließlich').fill('2026-12-31');
 await panel.getByText('Aufgaben anzeigen').click();
 await expect(panel).toContainText('Antrag <prüfen>');
 expect(await page.evaluate(()=>(window as any).items.length)).toBe(0);
 await panel.getByText('In Projekt übernehmen').click();
 await expect(panel).toContainText('Bereits übernommen');
 const snapshot=await page.evaluate(()=>[(window as any).items,(window as any).saved]);
 expect(snapshot[0]).toHaveLength(1);
 expect(JSON.stringify(snapshot)).not.toMatch(/synthetic-secret|Bleibt im Büro/);
 await panel.getByText('Schließen').click();
 await expect(panel).toHaveCount(0);
 await page.getByText('Büroaufgaben',{exact:true}).click();
 await expect(panel.getByLabel('Zugang')).toHaveValue('');
});
