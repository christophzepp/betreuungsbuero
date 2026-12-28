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
