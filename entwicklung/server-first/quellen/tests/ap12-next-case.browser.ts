import {test, expect, type Page} from '@playwright/test';
import {login,caseId} from './helpers/offline-browser.ts';

const ids=[caseId,'22222222-2222-4222-8222-222222222222'];
const overview=(id:string)=>'/faelle/'+id+'/uebersicht';
const next=(page:Page)=>page.getByRole('link',{name:'Nächster Arbeitsfall',exact:true});
async function remember(page:Page,id:string){
 await page.goto('/arbeitsfaelle?fall='+id);
 await page.getByRole('button',{name:'Als Arbeitsfall merken und öffnen'}).click();
 await expect(page.locator('main code')).toHaveText(id);
}
test('Direct path requests a fresh authorized target without a list or stored case data',async({page,javaScriptEnabled})=>{
 await login(page);
 await remember(page,ids[0]);
 await expect(next(page)).toHaveCount(0);
 await remember(page,ids[1]);
 await expect(next(page)).toHaveAttribute('href',overview(ids[0]));
 await expect(page.locator('body')).not.toContainText('Referenzfall Alpha');
 const calls:string[]=[];
 page.on('response',r=>{if([overview(ids[0]),'/start','/arbeitsfaelle'].includes(new URL(r.url()).pathname))calls.push(r.request().resourceType());});
 await next(page).click();
 await expect(page.locator('main code')).toHaveText(ids[0]);
 await expect(next(page)).toHaveAttribute('href',overview(ids[1]));
 await expect(page.locator('body')).not.toContainText('Referenzfall Beta');
 expect(calls).toEqual([javaScriptEnabled===false?'document':'fetch']);
 if(javaScriptEnabled!==false){
  await expect(page.locator('main')).toBeFocused();
  expect(await page.evaluate(()=>history.state)).toBeNull();
 }
 await page.goBack();await expect(page.locator('main code')).toHaveText(ids[1]);
 await page.goForward();await expect(page.locator('main code')).toHaveText(ids[0]);
});
test('Personal cases stay hidden when the user session changes or expires',async({page,context})=>{
 await login(page);
 await remember(page,ids[0]);await remember(page,ids[1]);
 await expect(next(page)).toHaveCount(1);
 const first=(await context.cookies()).find(c=>c.name==='poc_session')!;
 const reader=await context.browser()!.newContext({baseURL:new URL(page.url()).origin});
 try{
  const side=await reader.newPage();
  await login(side,'reader');
  const second=(await reader.cookies()).find(c=>c.name==='poc_session')!;
  expect(first.value===second.value).toBe(false);
  await context.addCookies([second]);
  await page.goto(overview(ids[0]));
  await expect(next(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Referenzfall Beta');
  await context.addCookies([first]);
  await page.goto(overview(ids[0]));
  await expect(next(page)).toHaveCount(1);
  await context.addCookies([second]);
  await next(page).click();
  await expect(page.getByRole('heading',{name:'Seite nicht verfügbar',exact:true})).toBeVisible();
  await expect(page.locator('main code')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Referenzfall Beta');
  await context.addCookies([first]);
  await page.goto(overview(ids[0]));
  await expect(next(page)).toHaveCount(1);
  await context.clearCookies();await next(page).click();
  await expect(page.locator('body')).not.toContainText('Referenzfall');
  await expect(page.getByRole('heading',{name:'Sitzung abgelaufen',exact:true})).toBeVisible();
 } finally {await reader.close();}
});

test('AP12 a disposed event source cannot retain its listeners or change the next case',async({page,javaScriptEnabled})=>{
 await login(page);
 await remember(page,ids[0]);
 if(javaScriptEnabled===false){await expect(next(page)).toHaveCount(0);return;}
 await page.addInitScript(()=>{
  const streams:EventTarget[]=[],counts:number[]=[];
  Object.defineProperty(window,'EventSource',{value:class extends EventTarget{
   index=streams.length;
   constructor(){super();streams.push(this);counts.push(0);queueMicrotask(()=>this.dispatchEvent(new Event('open')));}
   override addEventListener(name:string,listener:EventListenerOrEventListenerObject|null,options?:boolean|AddEventListenerOptions){
    super.addEventListener(name,listener,options);counts[this.index]++;
    if(typeof options==='object')options.signal?.addEventListener('abort',()=>{counts[this.index]--;},{once:true});
   }
   close(){}
  }});
  Object.defineProperty(window,'testEvents',{value:{streams,counts}});
 });
 await remember(page,ids[1]);
 const counts=()=>page.evaluate(()=>Reflect.get(window,'testEvents').counts as number[]);
 await expect.poll(counts).toEqual([7]);
 await next(page).click();
 await expect(page.locator('main code')).toHaveText(ids[0]);
 await expect.poll(counts).toEqual([0,7]);
 await page.evaluate(()=>{
  const streams=Reflect.get(window,'testEvents').streams as EventTarget[];
  for(const name of ['access-revoked','session-expired','unavailable','reset'])streams[0].dispatchEvent(new Event(name));
 });
 await expect(page.getByLabel('Verbindungsstatus',{exact:true})).toBeHidden();
 await expect(page.locator('main code')).toHaveText(ids[0]);
 await page.evaluate(()=>Reflect.get(window,'testEvents').streams[1].dispatchEvent(new Event('reset')));
 await expect.poll(counts).toEqual([0,0]);
});
