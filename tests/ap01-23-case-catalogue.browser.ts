import {test,expect} from '@playwright/test';
import {login} from './helpers/offline-browser.ts';
test('AP01–23 native batch archive exposes partial conflicts and retries original commands without overwriting',async({page},info)=>{
 await login(page);const session=await(await page.request.get('/api/v2/offline-session')).json(),prefix='Synthetischer Sammeltest '+info.project.name+' '+Date.now(),ids:string[]=[];
 const headers={origin:new URL(page.url()).origin,'x-csrf-token':session.csrf};
 for(const name of ['B','A']){const id=crypto.randomUUID();const r=await page.request.post('/api/v2/cases',{headers:{...headers,'idempotency-key':crypto.randomUUID()},data:{caseId:id,fields:{title:prefix+' '+name,fileNumber:''}}});expect(r.status()).toBe(200);ids.push(id);}
 await page.goto('/start?'+new URLSearchParams({q:prefix,sort:'name'}));await expect(page.getByRole('list',{name:'Fälle'}).getByRole('link').first()).toHaveText(prefix+' A');for(const name of ['A','B'])await page.getByLabel(prefix+' '+name+' auswählen',{exact:true}).check();
 const r=await page.request.patch(`/api/v2/cases/${ids[0]}`,{headers:{...headers,'if-match':'"1"','idempotency-key':crypto.randomUUID()},data:{fields:{title:prefix+' B geändert',fileNumber:''},archived:false}});expect(r.status()).toBe(200);
 await page.getByRole('button',{name:'Ausgewählte Fälle archivieren',exact:true}).click();await expect(page.getByRole('heading',{name:'1 von 2 Fällen bestätigt',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'Sammelauftrag'})).toContainText('inzwischen geändert');
 await page.getByRole('button',{name:'Denselben Sammelauftrag erneut prüfen',exact:true}).click();await expect(page.getByRole('heading',{name:'1 von 2 Fällen bestätigt',exact:true})).toBeVisible();
 const one=await(await page.request.get(`/api/v2/cases/${ids[0]}`)).json(),two=await(await page.request.get(`/api/v2/cases/${ids[1]}`)).json();expect(one.archivedAt).toBe(null);expect(one.title).toContain('geändert');expect(two.archivedAt).toBeTruthy();expect(two.revision).toBe(2);
 await page.goto('/start?'+new URLSearchParams({q:prefix,state:'archived'}));await page.getByLabel(prefix+' A auswählen',{exact:true}).check();await page.getByRole('button',{name:'Ausgewählte Fälle wiederherstellen',exact:true}).click();await expect(page.getByRole('heading',{name:'1 von 1 Fällen bestätigt'})).toBeVisible();expect((await(await page.request.get(`/api/v2/cases/${ids[1]}`)).json()).archivedAt).toBe(null);
});
test('AP01–23 quick actions reach native modules and preselect task and planning kinds',async({page},info)=>{
 await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('Synthetische Schnellaktionen');await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page).toHaveURL(/uebersicht/);const id=new URL(page.url()).pathname.split('/')[2];
 await page.getByText('Schnellaktionen',{exact:true}).click();const links=await page.locator('details').getByRole('link').evaluateAll(nodes=>nodes.map(n=>({name:n.textContent,href:n.getAttribute('href')!})));
 expect(links.length).toBeGreaterThan(25);for(const link of links){const response=await page.request.get(link.href);expect(response.status(),link.name??link.href).toBe(200);}
 await page.goto(`/organisation?caseId=${id}&kind=task&entry=new`);await expect(page.getByLabel('Eintragsart',{exact:true})).toHaveValue('task');
 await page.goto(`/faelle/${id}/betreuung/planning?entry=new&type=need`);await expect(page.getByLabel('Art',{exact:true})).toHaveValue('need');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('schnellaktion-bedarf.png'),fullPage:true});
});
