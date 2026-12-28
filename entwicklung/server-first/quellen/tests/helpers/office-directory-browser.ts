import {expect,type Page} from '@playwright/test';
export async function officeDirectoryBrowser(page:Page){
 await page.goto('/buero/budget');
 await page.getByRole('link',{name:'Mitarbeiterkennungen verwalten'}).click();
 const existing=page.getByRole('link',{name:/MA 21 · Testperson Leser/});
 if(await existing.count()){
  await existing.click();
  await page.getByLabel('Status',{exact:true}).selectOption('true');
 }else{
  await page.getByRole('link',{name:'Mitarbeiterkennung anlegen'}).click();
  await page.getByLabel('Neutrale Mitarbeiterkennung').fill('MA 21');
  await page.getByLabel('Aktives Konto').selectOption('reader');
 }
 await page.getByRole('button',{name:'Zuordnung speichern'}).click();
 await expect(page.getByRole('status')).toContainText('Zuordnung bestätigt');
 const directory=page.url();
 await page.goto('/buero/budget?entry=new');
 await page.getByLabel('Posten',{exact:true}).fill('Personalkosten synthetisch');
 await page.getByLabel('Gesamtbetrag').fill('52,00');
 await page.getByLabel('Mitarbeiterkennung',{exact:true}).selectOption('MA 21');
 await page.getByRole('button',{name:'Auf dem Server speichern'}).click();
 await expect(page.getByText('Testperson Leser',{exact:true})).toBeVisible();
 const budget=page.url();
 await page.goto(directory);
 await page.getByLabel('Status',{exact:true}).selectOption('false');
 await page.getByRole('button',{name:'Zuordnung speichern'}).click();
 await expect(page.getByRole('status')).toContainText('Zuordnung bestätigt');
 await expect(page.locator('ol')).toContainText('inaktiv');
 await page.goto('/buero/budget?entry=new');
 await expect(page.locator('[name=personCode] option[value="MA 21"]')).toHaveCount(0);
 await page.goto(budget);
 await expect(page.getByText('Testperson Leser',{exact:true})).toBeVisible();
}
