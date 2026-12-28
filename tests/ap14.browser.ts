import {test,expect} from '@playwright/test';
import {login,caseId} from './helpers/offline-browser.ts';
test('AP14: native creation, search, archive and restore preserve one case identity',async({page},info)=>{
  await login(page);await page.goto('/start');await page.getByRole('link',{name:'Fall anlegen',exact:true}).click();
  const title=`AP14 ${info.project.name} ${Date.now()}`;
  await page.getByLabel('Fallname',{exact:true}).fill(title);await page.getByLabel('Aktenzeichen',{exact:true}).fill('AZ-14');
  await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
  const id=new URL(page.url()).pathname.split('/')[2];
  await page.getByRole('link',{name:'Fall verwalten',exact:true}).click();await page.getByLabel('Archivstatus').selectOption('true');await page.getByRole('button',{name:'Auf dem Server speichern'}).click();
  await expect(page.getByRole('main')).toContainText('Archiviert');await page.getByRole('link',{name:'Zur Fallliste'}).click();
  await page.getByLabel('Name oder Aktenzeichen').fill(title);await page.getByLabel('Fallbestand').selectOption('archived');await page.getByRole('button',{name:'Suchen',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('1 freigegebene Treffer');
  await page.screenshot({path:info.outputPath('ap14-fallliste.png'),fullPage:true,caret:'initial'});await page.getByRole('link',{name:title,exact:true}).click();
  expect(new URL(page.url()).pathname).toBe(`/faelle/${id}/uebersicht`);
  await page.getByRole('link',{name:'Fall verwalten',exact:true}).click();await page.getByLabel('Archivstatus').selectOption('false');await page.getByRole('button',{name:'Auf dem Server speichern'}).click();
  await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(page.getByRole('main')).toContainText('Aktiv');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('AP14: reader catalogue, filter/export and per-area loading never reveal foreign cases',async({page})=>{
  await login(page,'reader');await page.goto('/start');await expect(page.getByRole('link',{name:'Fall anlegen',exact:true})).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('1 freigegebene Treffer');await expect(page.getByRole('list',{name:'Fälle'}).getByRole('link')).toHaveCount(1);
  const response=await page.request.get('/api/v2/cases/export?state=all');const result=await response.json();expect(result.total).toBe(1);expect(JSON.stringify(result)).not.toMatch(/Beta|healthInfo/);
  await page.getByRole('list',{name:'Fälle'}).getByRole('link').click();await page.getByRole('link',{name:'Dokumentation öffnen',exact:true}).click();
  await expect(page.getByRole('heading',{name:/Dokumentation ·/})).toBeVisible();await expect(page.getByRole('main').getByRole('list').getByRole('link')).toHaveCount(2);
  await page.goto(`/faelle/${caseId}/verwalten`);await expect(page.getByRole('alert')).toContainText('nicht freigegeben');
});
test('AP14: concurrent case edits keep the losing native form and show a conflict',async({page,context})=>{
  await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('AP14 conflict case');await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page.getByRole('status')).toBeVisible();
  const id=new URL(page.url()).pathname.split('/')[2];await page.goto(`/faelle/${id}/verwalten`);const mutation=await page.locator('[name=mutationId]').inputValue();
  const other=await context.newPage();await other.goto(`/faelle/${id}/verwalten`);await other.getByLabel('Fallname',{exact:true}).fill('AP14 confirmed other');await other.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(other.getByRole('status')).toBeVisible();
  await page.getByLabel('Fallname',{exact:true}).fill('AP14 own unsaved');await page.getByRole('button',{name:'Auf dem Server speichern'}).click();
  await expect(page.getByRole('alert')).toContainText('inzwischen geändert');await expect(page.getByLabel('Fallname',{exact:true})).toHaveValue('AP14 own unsaved');await expect(page.locator('[name=mutationId]')).toHaveValue(mutation);await expect(page.getByRole('button',{name:'Auf dem Server speichern'})).toBeDisabled();await other.close();
});
