import {test, expect} from '@playwright/test';
import {login,caseId} from './helpers/offline-browser.ts';

test('Wide desktop case list keeps the first results in view after creating additional cases',async({page,javaScriptEnabled})=>{
 await login(page);
 for(let n=0;n<4;n++){
  await page.goto('/fall-anlegen');
  await page.getByLabel('Fallname',{exact:true}).fill('Musterfall Mehrfachauswahl '+n+' '+crypto.randomUUID());
  await page.getByRole('button',{name:'Auf dem Server speichern'}).click();
  await expect(page.getByRole('status')).toBeVisible();
 }
 await page.goto('/faelle/'+caseId+'/uebersicht');
 await page.getByRole('link',{name:'Zur Fallliste',exact:true}).click();
 const list = page.getByRole('list',{name:'Fälle'}),entries=list.getByRole('link');
 await expect(entries.nth(5)).toBeVisible();
 const target=entries.nth(3);
 for (const width of [1280,1050,1440,390]) {
   await page.setViewportSize({width,height:width===390?844:720});
   const info=await list.evaluate(node=>{
    const rect=(el:Element)=>[el.getBoundingClientRect().top,el.getBoundingClientRect().bottom].map(Math.round);
    return {results:[...node.querySelectorAll('a')].slice(0,6).map(rect),
     elements:[...document.querySelectorAll('main>*,.app-header')].slice(0,12).map(e=>[e.tagName,...rect(e)]),
     scrollWidth: document.documentElement.scrollWidth,viewport:innerWidth};
   });
   console.log(width,JSON.stringify(info));
   expect.soft(info.scrollWidth).toBeLessThanOrEqual(info.viewport);
   if(width>=1050 && javaScriptEnabled!==false)
    expect.soft(info.results[3][1]).toBeLessThanOrEqual(720);
 }
 const dest=await target.getAttribute('href');
 await target.click();
 await expect(page.locator('main code')).toHaveText(dest!.split('/')[2]);
});

test('Extra filters retain their selections and clear on a new unfiltered list',async({page})=>{
 await login(page);
 await page.goto('/faelle/'+caseId+'/uebersicht');
 await page.getByRole('link',{name:'Zur Fallliste',exact:true}).click();
 await expect(page.getByLabel('Sortierung',{exact:true})).toBeVisible();
 const toggle=page.locator('.case-find summary');
 const years=page.getByLabel('Archivjahr (optional)',{exact:true});
 await expect(years).toBeHidden();
 await toggle.click();
 await expect(years).toBeVisible();
 const master=page.getByLabel('Stammdaten',{exact:true});
 await master.selectOption('missing');
 await page.getByRole('button',{name:'Suchen',exact:true}).click();
 await expect(master).toBeVisible();
 await expect(master).toHaveValue('missing');
 await expect(toggle).toContainText('aktiv');
 await toggle.click();
 await expect(master).toBeHidden();
 await page.getByRole('button',{name:'Suchen',exact:true}).click();
 await expect(master).toBeVisible();
 await expect(master).toHaveValue('missing');
 await page.goto('/start');
 await expect(master).toBeHidden();
 await expect(master).toHaveValue('all');
});
