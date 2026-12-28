import {test,expect} from '@playwright/test';
import {textTable} from '@betreuungsbuero/pdf/text-table';
import {login,caseId} from './helpers/offline-browser.ts';
test('AP01–23 original workbook preview and replay work without client scripts',async({page},info)=>{
 await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('Synthetische Altmappe');await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page).toHaveURL(/uebersicht/);const id=new URL(page.url()).pathname.split('/')[2];
 await page.goto(`/faelle/${id}/betreuung/doctors`);await page.getByRole('link',{name:'Ursprüngliche Excel-Arbeitsmappe übernehmen',exact:true}).click();
 const bytes=await textTable([['Ärzte / Behandler'],['Name','Fachrichtung','Telefon','E-Mail'],['Synthetische Praxis','Allgemein','00123','praxis@example.invalid'],['Notfallkontakte']],'xlsx','08 - Gesundheit');
 await page.getByLabel('Ursprüngliche Excel-Arbeitsmappe',{exact:true}).setInputFiles({name:'Altmappe.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(bytes)});await page.getByRole('button',{name:'Angaben prüfen',exact:true}).click();await expect(page.getByRole('heading',{name:'Ursprüngliche Angaben prüfen'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('altmappe-vorschau.png'),fullPage:true});
 expect((await(await page.request.get(`/api/v2/cases/${id}/care/doctors`)).json()).total).toBe(0);await page.getByRole('button',{name:'Geprüfte Angaben übernehmen',exact:true}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');const state=await(await page.request.get(`/api/v2/cases/${id}/care/doctors`)).json();expect(state.total).toBe(1);
 await page.getByRole('button',{name:'Denselben Vorgang erneut prüfen'}).click();expect((await(await page.request.get(`/api/v2/cases/${id}/care/doctors`)).json()).revision).toBe(state.revision);
});
test('AP01–23 historical payment route is native, read-only and denies users without bank rights',async({page})=>{
 await login(page);await page.goto('/faelle/'+caseId+'/zahlungsauftraege');await page.getByRole('link',{name:'Historische Zahlungsaufträge',exact:true}).click();await expect(page.getByRole('heading',{name:'Historische Zahlungsaufträge',exact:true})).toBeVisible();await expect(page.getByText('Keine historischen Aufträge in diesem Ausschnitt.',{exact:true})).toBeVisible();expect(await page.locator('form').count()).toBe(0);expect(await page.evaluate(()=>document.scripts.length)).toBe(0);
 await login(page,'reader');const denied=await page.goto('/faelle/'+caseId+'/zahlungsauftraege/altbestand');expect(denied!.status()).toBe(403);await expect(page.getByRole('alert')).toBeVisible();
});
test('AP01–23 native working-case list remembers and removes references without changing case revisions',async({page})=>{
 await login(page);const before=await(await page.request.get('/api/v2/cases/'+caseId)).json();await page.goto('/arbeitsfaelle?fall='+caseId);await page.getByRole('button',{name:'Als Arbeitsfall merken und öffnen'}).click();await expect(page).toHaveURL(new RegExp('/faelle/'+caseId+'/uebersicht'));await page.getByRole('link',{name:'Geöffnete Arbeitsfälle',exact:true}).click();await expect(page.getByRole('navigation',{name:'Arbeitsfälle'}).getByRole('link')).toHaveCount(1);
 await page.getByRole('button',{name:/Aus Arbeitsfällen entfernen:/}).click();await expect(page.getByText('Keine freigegebenen Arbeitsfälle gemerkt.',{exact:true})).toBeVisible();expect((await(await page.request.get('/api/v2/cases/'+caseId)).json()).revision).toBe(before.revision);
 const denied=await page.request.get('/arbeitsfaelle?fall=99999999-9999-4999-8999-999999999999');expect(denied.status()).toBe(404);
});
