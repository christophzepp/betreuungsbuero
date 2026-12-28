import {test,expect,type Page} from '@playwright/test';
import {login,caseId} from './helpers/offline-browser.ts';
async function create(page:Page,label:string){await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill(label);await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');return new URL(page.url()).pathname.split('/')[2];}
test('AP15: all ten care areas can be saved and reloaded with native mobile-compatible forms',async({page},info)=>{
  const id=await create(page,`AP15 Bereiche ${info.project.name}`),base=`/faelle/${id}/betreuung/`;
  const cases=[['person','Vorname','Testperson',false],['health','Blutgruppe','A',false],['income','Bezeichnung','Synthetische Rente',true],['housing','Wohnform','Eigene Wohnung',false],['daily-life','Tagesablauf','Synthetischer Tagesablauf',false],['planning','Titel','Synthetischer Bedarf',true],['approvals','Vorgang / Einzelheiten','Synthetischer Antrag',true],['contact-profile','Quelle der Einschätzung','Gespräch',false],['care-overview','Übergabe an','Testperson',true],['documentation','Vorgangstext','Synthetischer Verlauf',true]] as const;
  for(const [section,label,value,list] of cases){await page.goto(base+section+(list?'?entry=new':''));await page.getByLabel(label,{exact:true}).fill(value);await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
    if(list)await page.getByRole('link',{name:'Gespeicherten Eintrag öffnen',exact:true}).click();else await page.reload();await expect(page.getByLabel(label,{exact:true})).toHaveValue(value);
  }
  await page.goto(base+'health');await page.getByLabel('Allergien',{exact:true}).fill('A'.repeat(1500));await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('status')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('ap15-gesundheit.png'),fullPage:true});
  await page.getByRole('link',{name:'Änderungshistorie öffnen'}).click();await expect(page.getByRole('heading',{level:1})).toContainText('Änderungsverlauf');await expect(page.getByRole('main')).toContainText('Blutgruppe');
});
test('AP15: concurrent source edits keep unsaved values and never replace an input while typing',async({page,context},info)=>{
  const id=await create(page,`AP15 Konflikt ${info.project.name}`),url=`/faelle/${id}/betreuung/health`;
  await page.goto(url);const second=await context.newPage();await second.goto(url);await page.getByLabel('Allergien',{exact:true}).fill('Eigene ungespeicherte Allergie');
  await second.getByLabel('Blutgruppe',{exact:true}).fill('B');await second.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(second.getByRole('status')).toBeVisible();
  await expect(page.getByLabel('Allergien',{exact:true})).toHaveValue('Eigene ungespeicherte Allergie');await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('inzwischen geändert');await expect(page.getByLabel('Allergien',{exact:true})).toHaveValue('Eigene ungespeicherte Allergie');await expect(page.getByRole('button',{name:'Auf dem Server speichern',exact:true})).toBeDisabled();await second.close();
});
test('AP15: read-only case access shows fields without edit actions',async({page})=>{
  await login(page,'reader');await page.goto(`/faelle/${caseId}/betreuung/health`);await expect(page.getByLabel('Gesundheitsnotiz',{exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Auf dem Server speichern'})).toHaveCount(0);
});
