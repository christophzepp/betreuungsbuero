import {test,expect} from '@playwright/test';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {login,caseId} from './helpers/offline-browser.ts';
test('AP01–23 original template export is native, names its scope and returns readable committed values',async({page},info)=>{
 await login(page);await page.goto('/faelle/'+caseId+'/arbeitsmappe');await expect(page.getByRole('heading',{name:'Betreuungsbereiche als ursprüngliche Arbeitsmappe'})).toBeVisible();await expect(page.getByText(/Ohne diese Auswahl bleiben die Finanzblätter leer/)).toBeVisible();await expect(page.getByText(/Organisationsdaten des Büros sind nicht enthalten/)).toBeVisible();await expect(page.getByRole('link',{name:'Arbeitsmappe einschließlich Finanzangaben herunterladen'})).toHaveAttribute('href','?export=xlsx&finance=include');
 const download=page.waitForEvent('download');await page.getByRole('link',{name:'Betreuungsbereiche in Originalvorlage herunterladen'}).click();const file=await download;expect(file.suggestedFilename()).toBe('betreuungsbereiche-originalvorlage.xlsx');const stream=await file.createReadStream(),chunks:Buffer[]=[];for await(const chunk of stream!)chunks.push(chunk);const book=readLegacyWorkbook(Buffer.concat(chunks));expect(book.sheets.length).toBe(15);expect(book.sheets.at(-1)!.name).toBe('Exportnachweis');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await page.locator('script').count()).toBe(0);await page.screenshot({path:info.outputPath('original-arbeitsmappe.png'),fullPage:true});
 const denied=await page.request.get('/faelle/99999999-9999-4999-8999-999999999999/arbeitsmappe?export=xlsx');expect(denied.status()).toBe(404);
});
