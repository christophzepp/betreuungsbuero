import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
test('AP11: committed events announce a newer revision without replacing the native draft',async({page},testInfo)=>{
  await page.goto('/');await page.getByRole('button',{name:'Versuch öffnen'}).click();
  const caseId='11111111-1111-4111-8111-111111111111',url=`/api/v2/cases/${caseId}/health/note`;
  const current=await(await page.request.get(url)).json(),session=await(await page.request.get('/api/v2/offline-session')).json();
  await page.getByLabel('Notiz',{exact:true}).fill('Unsaved AP11 draft');
  const saved=await page.request.patch(url,{headers:{Origin:new URL(page.url()).origin,'X-CSRF-Token':session.csrf,'If-Match':`"${current.revision}"`,'Idempotency-Key':randomUUID()},data:{schemaVersion:1,changes:{note:'AP11 committed elsewhere'}}});expect(saved.status()).toBe(200);
  if(testInfo.project.name!=='chromium-no-js')await expect(page.getByLabel('Änderungshinweise',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Notiz',{exact:true})).toHaveValue('Unsaved AP11 draft');
  await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page.getByRole('alert')).toContainText('geändert');
  await expect(page.getByLabel('Notiz',{exact:true})).toHaveValue('Unsaved AP11 draft');
});
