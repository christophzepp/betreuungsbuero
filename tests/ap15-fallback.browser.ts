import {test,expect,type Page,type TestInfo} from '@playwright/test';
import {login} from './helpers/offline-browser.ts';
// Each independent area retains the standard 30-second budget and its own case.
async function checkFallback(page:Page,info:TestInfo,section:string,label:string,list=false){
 await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('AP15 Rückschaltung '+section+' '+info.project.name);await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page.getByRole('status')).toBeVisible();const id=new URL(page.url()).pathname.split('/')[2];
 await page.goto(`/faelle/${id}/betreuung/${section}${list?'?entry=new':''}`);await page.getByRole('link',{name:'Einfaches Formular öffnen',exact:true}).click();await expect(page.locator('[data-care-presentation="basic"]')).toBeVisible();expect(await page.locator('script[type="module"]').count()).toBe(0);
  await page.getByLabel(label,{exact:true}).fill('Rückweg '+section);await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');expect(page.url()).toContain('view=basic');
  if(list)await page.getByRole('link',{name:'Gespeicherten Eintrag öffnen',exact:true}).click();await expect(page.getByLabel(label,{exact:true})).toHaveValue('Rückweg '+section);
  await page.getByRole('link',{name:'Änderungshistorie öffnen'}).click();await expect(page.getByRole('main')).toContainText('Rückweg '+section);await page.getByRole('link',{name:'Zurück zum Bereich'}).click();
  if(list)await page.getByRole('link',{name:new RegExp('Rückweg '+section)}).first().click();await page.getByRole('link',{name:'Standardformular öffnen',exact:true}).click();await expect(page.getByLabel(label,{exact:true})).toHaveValue('Rückweg '+section);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('ap15-rueckschaltung.png'),fullPage:true});
}

test('AP15: native fallback saves, shows history and returns to the standard person form',async({page},info)=>checkFallback(page,info,'person','Vorname'));
test('AP15: native fallback saves, shows history and returns to the standard health form',async({page},info)=>checkFallback(page,info,'health','Blutgruppe'));
test('AP15: native fallback saves, shows history and returns to the standard income form',async({page},info)=>checkFallback(page,info,'income','Bezeichnung',true));
test('AP15: native fallback saves, shows history and returns to the standard housing form',async({page},info)=>checkFallback(page,info,'housing','Wohnform'));
test('AP15: native fallback saves, shows history and returns to the standard daily-life form',async({page},info)=>checkFallback(page,info,'daily-life','Tagesablauf'));
test('AP15: native fallback saves, shows history and returns to the standard planning form',async({page},info)=>checkFallback(page,info,'planning','Titel',true));
test('AP15: native fallback saves, shows history and returns to the standard approvals form',async({page},info)=>checkFallback(page,info,'approvals','Vorgang / Einzelheiten',true));
test('AP15: native fallback saves, shows history and returns to the standard contact-profile form',async({page},info)=>checkFallback(page,info,'contact-profile','Quelle der Einschätzung'));
test('AP15: native fallback saves, shows history and returns to the standard care-overview form',async({page},info)=>checkFallback(page,info,'care-overview','Übergabe an',true));
test('AP15: native fallback saves, shows history and returns to the standard documentation form',async({page},info)=>checkFallback(page,info,'documentation','Vorgangstext',true));
