import {test,expect} from '@playwright/test';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {textTable} from '@betreuungsbuero/pdf/text-table';
import {login} from './helpers/offline-browser.ts';
test('AP01–23 proof-sheet changes are native, scoped, previewed, persistent and replay-safe',async({page},info)=>{
 await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('Synthetischer Nachweis');await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page).toHaveURL(/uebersicht/);const id=new URL(page.url()).pathname.split('/')[2];
 const response=await page.request.get(`/faelle/${id}/arbeitsmappe?export=xlsx`);expect(response.status()).toBe(200);const book=readLegacyWorkbook(await response.body()),rows=book.sheets.find(s=>s.name==='Exportnachweis')!.rows.map(r=>Array.from({length:5},(_,i)=>r[i]?.text??''));
 rows.find(r=>r[0]==='person'&&r[2]==='firstName')![4]=JSON.stringify('Änne aus Nachweis');rows.find(r=>r[0]==='health'&&r[2]==='notes')![4]=JSON.stringify('Darf nicht mitgespeichert werden');
 const file={name:'Nachweis.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await textTable(rows,'xlsx','Exportnachweis'))};
 await page.goto(`/faelle/${id}/betreuung/person/tabelle`);await page.getByRole('link',{name:'Exportnachweis prüfen',exact:true}).click();await page.getByLabel('Arbeitsmappe mit Exportnachweis',{exact:true}).setInputFiles(file);await page.getByRole('button',{name:'Nachweisänderungen prüfen',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Nachweisänderungen prüfen'})).toBeVisible();await expect(page.getByText('Änne aus Nachweis',{exact:true})).toBeVisible();expect(await page.locator('script').count()).toBe(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('nachweis-vorschau.png'),fullPage:true});
 const read=async(section:string)=>(await(await page.request.get(`/api/v2/cases/${id}/care/${section}`)).json());expect((await read('person')).record.values.firstName).not.toBe('Änne aus Nachweis');
 await page.getByRole('button',{name:'Geprüfte Nachweisänderungen speichern'}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');const state=await read('person');expect(state.record.values.firstName).toBe('Änne aus Nachweis');expect((await read('health')).record.values.notes).not.toBe('Darf nicht mitgespeichert werden');
 await page.getByRole('button',{name:'Denselben Vorgang erneut prüfen'}).click();expect((await read('person')).revision).toBe(state.revision);
 await page.goto(`/faelle/${id}/betreuung/person/exportnachweis`);await page.getByLabel('Arbeitsmappe mit Exportnachweis').setInputFiles(file);await page.getByRole('button',{name:'Nachweisänderungen prüfen',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Revision');expect((await read('person')).revision).toBe(state.revision);
});
