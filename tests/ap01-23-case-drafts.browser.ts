import {test,expect,type Page} from '@playwright/test';
import {login,passphrase} from './helpers/offline-browser.ts';
const status=(p:Page)=>p.getByRole('status',{name:'Entwurfsstatus',exact:true});
async function start(p:Page){await p.getByRole('button',{name:'Entwurfsmodus starten',exact:true}).click();await expect(status(p)).toBeVisible();}
async function recovery(p:Page,unlock=false){await p.getByText('Verschlüsselte Entwurfssicherung und Rettung',{exact:true}).click();await p.getByLabel('Entwurfs-Passphrase (mindestens 12 Zeichen)',{exact:true}).fill(passphrase);await p.getByLabel('Dieses Gerät ist für meine vertraulichen Entwürfe freigegeben.',{exact:true}).check();await p.getByRole('button',{name:unlock?'Lokalen Entwurf entsperren':'Lokale Sicherung aktivieren',exact:true}).click();await expect(status(p)).toContainText('Aktueller Entwurf verschlüsselt');}
test('AP01–23 case creation restores encrypted after a lost reply without duplicate cases or lost later typing',async({page},info)=>{

 await login(page);await page.goto('/fall-anlegen');await start(page);const id=new URL(page.url()).searchParams.get('draft')!;expect(id).toBeTruthy();await recovery(page);
 await page.getByLabel('Fallname',{exact:true}).fill('Synthetischer Erstanlageentwurf');let key='';
 await page.route('**/api/v2/cases',async route=>{if(route.request().method()!=='POST')return route.continue();key=route.request().headers()['idempotency-key'];await route.fetch();await route.abort();});
 await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Kein bestätigter Abschluss');
 await page.getByLabel('Fallname',{exact:true}).fill('Spätere Änderung des Fallnamens');await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
 page.once('dialog',d=>d.accept());await page.reload();await page.unroute('**/api/v2/cases');await start(page);await recovery(page,true);
 await expect(page.getByLabel('Fallname',{exact:true})).toHaveValue('Spätere Änderung des Fallnamens');await expect(page.getByText(`Offener Vorgang: ${key}.`,{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(status(page)).toContainText('Auf dem Server bestätigt');
 let current=await(await page.request.get(`/api/v2/cases/${id}`)).json();expect(current.revision).toBe(1);expect(current.title).toBe('Synthetischer Erstanlageentwurf');
 await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(status(page)).toContainText('Keine offenen Eingaben');
 current=await(await page.request.get(`/api/v2/cases/${id}`)).json();expect(current.revision).toBe(2);expect(current.title).toBe('Spätere Änderung des Fallnamens');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('fallanlage-entwurf.png'),fullPage:true});
});
test('AP01–23 case management conflict preserves a concurrently changed file number',async({page},info)=>{
await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('Synthetischer Verwaltungstest');await page.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(page).toHaveURL(/uebersicht/);
 const id=new URL(page.url()).pathname.split('/')[2];await page.goto(`/faelle/${id}/verwalten`);await start(page);await page.getByLabel('Fallname',{exact:true}).fill('Eigener Fallname');
 const current=await(await page.request.get(`/api/v2/cases/${id}`)).json(),session=await(await page.request.get('/api/v2/offline-session')).json();const r=await page.request.patch(`/api/v2/cases/${id}`,{headers:{origin:new URL(page.url()).origin,'x-csrf-token':session.csrf,'if-match':`"${current.revision}"`,'idempotency-key':crypto.randomUUID()},data:{fields:{title:current.title,fileNumber:'Parallel vergeben'},archived:true}});expect(r.status()).toBe(200);
 await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Konflikt');await page.getByRole('button',{name:'Eigenen Entwurf auf diesen Serverstand aufsetzen',exact:true}).click();await expect(page.getByLabel('Aktenzeichen',{exact:true})).toHaveValue('Parallel vergeben');await expect(page.getByLabel('Archivstatus',{exact:true})).toHaveValue('true');
 await page.getByRole('button',{name:'Speichern und zur Fallübersicht',exact:true}).click();await expect(page).toHaveURL(/uebersicht$/);const saved=await(await page.request.get(`/api/v2/cases/${id}`)).json();expect(saved.title).toBe('Eigener Fallname');expect(saved.fileNumber).toBe('Parallel vergeben');expect(saved.archivedAt).toBeTruthy();
});
