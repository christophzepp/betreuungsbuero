import {test,expect} from '@playwright/test';
import {login,caseId} from './helpers/offline-browser.ts';
test('AP12 delayed hydration after leaving cannot start a live connection; restored page resumes without replacing its form',async({page:loginPage,context,browser,javaScriptEnabled,viewport,isMobile,hasTouch,userAgent,baseURL})=>{
 await login(loginPage);if(javaScriptEnabled===false){await expect(loginPage.getByLabel('Notiz',{exact:true})).toBeVisible();return;}
 const fresh=await browser.newContext({storageState:await context.storageState(),viewport,isMobile,hasTouch,userAgent,baseURL}),page=await fresh.newPage();
 let release!:()=>void,arrive!:()=>void;const gate=new Promise<void>(r=>release=r),arrived=new Promise<void>(r=>arrive=r);let events=0;
 await page.route('**/assets/root-*.js',async route=>{arrive();await gate;await route.continue();});
 try{
  await page.goto(`/faelle/${caseId}/gesundheit`,{waitUntil:'commit'});await arrived;
  await expect(page.locator('html')).toHaveAttribute('data-shell-load','loading');
  await page.getByLabel('Notiz',{exact:true}).fill('Entwurf während spätem Programmstart');
  page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/events'))events++;});
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  release();await expect(page.locator('html')).toHaveAttribute('data-shell-load','ready');
  // A second animation frame permits pending effects; this is a lifecycle barrier, not an arbitrary delay.
  await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));expect(events).toBe(0);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect.poll(()=>events).toBeGreaterThan(0);await expect(page.getByLabel('Notiz',{exact:true})).toHaveValue('Entwurf während spätem Programmstart');
 }finally{release();await fresh.close();}
});

test('AP12 read-only overview keeps a single subscription across history and signals unavailable notices without its guard',async({page,javaScriptEnabled})=>{
 await login(page);
 const url=`/faelle/${caseId}/uebersicht`;
 await page.addInitScript(()=>{
  let opens=0,active=0;
  Object.defineProperty(window,'EventSource',{value:class extends EventTarget{
   closed=false;
   constructor(){super();opens++;active++;queueMicrotask(()=>this.dispatchEvent(new Event('open')));}
   close(){if(!this.closed)active--;this.closed=true;}
  }});
  Object.defineProperty(window,'subscriptions',{get:()=>[opens,active]});
 });
 await page.goto(url);
 await expect(page.locator('html')).toHaveAttribute('data-html-overview','');
 await expect(page.locator('script[src*="entry.client"]')).toHaveCount(0);
 const notice=page.getByLabel('Verbindungsstatus',{exact:true});
 if(javaScriptEnabled===false){await expect(notice).toBeVisible();return;}
 const stats=()=>page.evaluate(()=>(window as Window & {subscriptions?:number[]}).subscriptions);
 await expect.poll(stats).toEqual([1,1]);
 await expect(notice).toBeHidden();
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
 await expect.poll(stats).toEqual([1,0]);
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
 await expect.poll(stats).toEqual([2,1]);
 await page.route('**/shell-assets/guard-*.js',route=>route.abort());
 await page.goto(url);
 await expect(page.getByRole('heading',{name:'Referenzfall Alpha'})).toBeVisible();
 await expect(notice).toBeVisible();
 expect(await stats()).toEqual([0,0]);
 await page.goto(`/faelle/${caseId}/gesundheit`);
 await expect(page.getByLabel('Notiz',{exact:true})).toBeVisible();
 await expect.poll(async()=> (await stats())?.[1]).toEqual(1);
});

test('AP12 overview filters submit without a client route bundle',async({page})=>{
 await login(page);
 await page.goto('/betreuungsmonitor?kind=overview');
 await expect(page.getByRole('heading',{name:'Betreuungsübersicht',exact:true})).toBeVisible();
 await expect(page.locator('html')).toHaveAttribute('data-html-overview','');
 await page.getByLabel('Übersicht',{exact:true}).selectOption('contacts');
 await page.locator('form').filter({has:page.locator('#kind')}).getByRole('button').first().click();
 await expect(page.getByRole('heading',{name:'Kontaktmonitor',exact:true})).toBeVisible();
});
