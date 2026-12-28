import {test,expect,type Page} from '@playwright/test';
import {randomUUID,createHash} from 'node:crypto';
import {login} from './helpers/offline-browser.ts';
async function create(page:Page){await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('AP16 Abschluss '+randomUUID());await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page.getByRole('status')).toBeVisible();return new URL(page.url()).pathname.split('/')[2];}
async function add(page:Page,id:string,section:string,changes:Record<string,string>){
 const base=`/api/v2/cases/${id}/finance/${section}`,state=await(await page.request.get(base)).json(),session=await(await page.request.get('/api/v2/offline-session')).json();
 const response=await page.request.post(base,{headers:{origin:new URL(page.url()).origin,'x-csrf-token':session.csrf,'if-match':`"${state.revision}"`,'idempotency-key':randomUUID()},data:{action:'add',entry:'new',parent:'',reason:'',changes}});expect(response.status()).toBe(200);return response.json();
}
test('AP16 receipt paging preserves dirty form values and does not save until confirmation',async({page})=>{
 const id=await create(page),session=await(await page.request.get('/api/v2/offline-session')).json(),headers={origin:new URL(page.url()).origin,'x-csrf-token':session.csrf};
 for(let i=0;i<26;i++){
  const url=`/api/v2/cases/${id}/documents/${randomUUID()}/versions/${randomUUID()}`,content=Buffer.from('Künstlicher Beleg '+i);
  expect((await page.request.post(url,{headers,data:{schemaVersion:1,filename:`Testbeleg ${i}.txt`,bytes:content.length,sha256:createHash('sha256').update(content).digest('hex'),baseVersionId:null}})).status()).toBe(200);
  expect((await page.request.put(url,{headers:{...headers,'content-type':'application/octet-stream'},data:content})).status()).toBe(200);expect((await page.request.post(url+'/finalize',{headers})).status()).toBe(200);
 }
 await page.goto(`/faelle/${id}/finanzen/cash?entry=new`);await page.getByLabel('Buchungsdatum',{exact:true}).fill('2026-10-01');await page.getByLabel('Buchungsart',{exact:true}).selectOption('einnahme');await page.getByLabel('Verwendungszweck',{exact:true}).fill('Ungespeicherter Zweck');await page.getByLabel('Betrag in EUR',{exact:true}).fill('123.45');
 await expect(page.getByLabel('Beleg',{exact:true}).locator('option')).toHaveCount(26);const chosen=await page.getByLabel('Beleg',{exact:true}).locator('option').nth(1).getAttribute('value');await page.getByLabel('Beleg',{exact:true}).selectOption(chosen!);
 await page.getByRole('button',{name:'Weitere Belege anzeigen'}).click();await expect(page.getByLabel('Betrag in EUR',{exact:true})).toHaveValue('123.45');await expect(page.getByLabel('Verwendungszweck',{exact:true})).toHaveValue('Ungespeicherter Zweck');await expect(page.getByLabel('Beleg',{exact:true})).toHaveValue(chosen!);
 expect((await(await page.request.get(`/api/v2/cases/${id}/finance/cash`)).json()).total).toBe(0);
 await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page.getByRole('status')).toContainText('bestätigt');const saved=await(await page.request.get(`/api/v2/cases/${id}/finance/cash`)).json();expect(saved.total).toBe(1);
});
test('AP16 filters, debt takeover and office overview use native forms',async({page})=>{
 const id=await create(page),base=`/faelle/${id}/finanzen/`;
 for(const year of ['2025','2026'])await add(page,id,'cash',{date:year+'-10-01',type:'einnahme',purpose:'Referenz '+year,amount:'0.10'});
 await page.goto(base+'cash');await page.getByLabel('Jahr',{exact:true}).fill('2026');await page.getByRole('button',{name:'Auswahl anzeigen'}).click();await expect(page.getByRole('status')).toContainText('1 von 2');await expect(page.getByRole('main')).toContainText('0.20 EUR');await page.getByRole('link',{name:/2026-10-01 · einnahme/}).click();await expect(page.getByLabel('Verwendungszweck',{exact:true})).toHaveValue('Referenz 2026');
 await add(page,id,'debts-begin',{details:'Altgläubiger',amount:'100.10'});await add(page,id,'debts-end',{details:'Altgläubiger',amount:'80.00'});
 await page.goto(base+'debts');await page.getByRole('link',{name:'Vermögensschuld übernehmen'}).click();await page.getByLabel('Anfangsposition',{exact:true}).selectOption('0');await page.getByLabel('Abschlussposition',{exact:true}).selectOption('0');await page.getByLabel('Gläubiger',{exact:true}).fill('Geprüfter Gläubiger '+id);await page.getByLabel('Übernahmedatum',{exact:true}).fill('2026-10-01');await page.getByLabel('Begründung',{exact:true}).fill('Identität geprüft');await page.getByRole('button',{name:'Geprüfte Forderung übernehmen'}).click();await expect(page.getByRole('status')).toContainText('bestätigt');await expect(page.getByRole('main')).toContainText('80.00 EUR');
 await page.getByRole('link',{name:'Schuldenübersicht aller zugänglichen Fälle'}).click();await page.getByLabel('Gläubiger, Fall oder Aktenzeichen').fill(id);await page.getByRole('button',{name:'Auswahl anzeigen'}).click();await expect(page.getByRole('main')).toContainText('80.00 EUR');await page.getByRole('link',{name:new RegExp('Geprüfter Gläubiger '+id)}).click();await expect(page.getByLabel('Bereits gezahlt in EUR',{exact:true})).toHaveValue('20.10');expect(await page.evaluate(()=>document.scripts.length)).toBe(0);
});
