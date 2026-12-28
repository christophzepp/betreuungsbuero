import {initialCareDraft,careDraftOperations,parseCareDraft} from '../packages/offline/care-draft.ts';
import {DraftRecovery} from '../packages/offline/draft-recovery.ts';
import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {login,passphrase} from './helpers/offline-browser.ts';
const status=(p:Page)=>p.getByRole('status',{name:'Entwurfsstatus',exact:true});
async function create(p:Page){await login(p);await p.goto('/fall-anlegen');await p.getByLabel('Fallname',{exact:true}).fill('Synthetischer AP15-Entwurf');await p.getByRole('button',{name:'Auf dem Server speichern'}).click();await expect(p.getByRole('status')).toBeVisible();return new URL(p.url()).pathname.split('/')[2];}
async function start(p:Page){await p.getByRole('button',{name:'Entwurfsmodus starten',exact:true}).click();await expect(status(p)).toBeVisible();}
async function recovery(p:Page,unlock=false){await p.getByText('Verschlüsselte Entwurfssicherung und Rettung',{exact:true}).click();await p.getByLabel('Entwurfs-Passphrase (mindestens 12 Zeichen)',{exact:true}).fill(passphrase);await p.getByLabel('Dieses Gerät ist für meine vertraulichen Entwürfe freigegeben.',{exact:true}).check();await p.getByRole('button',{name:unlock?'Lokalen Entwurf entsperren':'Lokale Sicherung aktivieren',exact:true}).click();await expect(status(p)).toContainText('Aktueller Entwurf verschlüsselt');}
async function read(p:Page,id:string,section:string,entry=''){return (await p.request.get(`/api/v2/cases/${id}/care/${section}?entry=${encodeURIComponent(entry)}`)).json();}
async function change(p:Page,id:string,section:string,entry:string,action:string,changes:unknown){const current=await read(p,id,section,entry),s=await(await p.request.get('/api/v2/offline-session')).json();const response=await p.request.post(`/api/v2/cases/${id}/care/${section}`,{headers:{origin:new URL(p.url()).origin,'x-csrf-token':s.csrf,'if-match':`"${current.revision}"`,'idempotency-key':crypto.randomUUID()},data:{entry:entry.split('@')[0],action,changes}});expect(response.status()).toBe(200);return response.json();}
test('AP15 drafts: uncertain new documentation restores encrypted later typing and resolves creation exactly once',async({page})=>{
 const id=await create(page),api=`/api/v2/cases/${id}/care/documentation`;await page.goto(`/faelle/${id}/betreuung/documentation?entry=new`);await start(page);await recovery(page);
 await page.getByLabel('Vorgangstext',{exact:true}).fill('Einmal angelegter Vorgang');let mutation='';
 await page.route(`**${api}`,async route=>{if(route.request().method()!=='POST')return route.continue();mutation=route.request().headers()['idempotency-key'];await route.fetch();await route.abort();});
 await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Kein bestätigter Abschluss');
 await page.getByLabel('Interne Notiz',{exact:true}).fill('Später verschlüsselt geschriebener Text');await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
 page.once('dialog',d=>d.accept());await page.reload();await page.unroute(`**${api}`);await start(page);await recovery(page,true);
 await expect(page.getByLabel('Interne Notiz',{exact:true})).toHaveValue('Später verschlüsselt geschriebener Text');await expect(page.getByText(`Offener Vorgang: ${mutation}.`,{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(status(page)).toContainText('auf dem Server bestätigt');
 expect((await read(page,id,'documentation')).total).toBe(1);await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(status(page)).toContainText('Keine offenen Eingaben');
 const list=await read(page,id,'documentation'),saved=await read(page,id,'documentation',list.items[0].entry);expect(list.total).toBe(1);expect(saved.record.values.note).toBe('Später verschlüsselt geschriebener Text');
});
test('AP15 drafts: explicit conflict comparison keeps unrelated server changes',async({page})=>{
 const id=await create(page);await page.goto(`/faelle/${id}/betreuung/health`);await start(page);await page.getByLabel('Allergien',{exact:true}).fill('Eigene Allergie');
 await change(page,id,'health','','change',{bloodType:'AB',allergies:'Fremde Allergie'});await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Konflikt');
 await expect(page.locator('pre').filter({hasText:'Fremde Allergie'})).toBeVisible();await page.getByRole('button',{name:'Eigenen Entwurf auf diesen Serverstand aufsetzen',exact:true}).click();
 await expect(page.getByLabel('Blutgruppe',{exact:true})).toHaveValue('AB');await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(status(page)).toContainText('Keine offenen Eingaben');
 const saved=await read(page,id,'health');expect(saved.record.values.bloodType).toBe('AB');expect(saved.record.values.allergies).toBe('Eigene Allergie');
});
test('AP15 drafts: removed list entry remains decryptable but cannot overwrite another entry',async({page})=>{
 const id=await create(page),first=await change(page,id,'income','new','add',{description:'Zu entfernender Eintrag'});await page.goto(`/faelle/${id}/betreuung/income?entry=${first.entry}@${first.revision}`);await start(page);await recovery(page);
 await page.getByLabel('Bezeichnung',{exact:true}).fill('Eigener Entwurf des entfernten Eintrags');await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
 await change(page,id,'income',first.entry,'remove',{});await change(page,id,'income','new','add',{description:'Anderer Eintrag'});
 page.once('dialog',d=>d.accept());await page.reload();await expect(page.getByRole('alert')).toContainText('Liste wurde verändert');await start(page);await recovery(page,true);
 await expect(page.getByLabel('Bezeichnung',{exact:true})).toHaveValue('Eigener Entwurf des entfernten Eintrags');await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();
 await expect(page.getByText('Der bisherige Listeneintrag kann nicht sicher zugeordnet werden.',{exact:false})).toBeVisible();
 expect((await read(page,id,'income','0')).record.values.description).toBe('Anderer Eintrag');
 await change(page,id,'income','0','remove',{});page.once('dialog',d=>d.accept());await page.reload();await start(page);await recovery(page,true);
 await expect(page.getByLabel('Bezeichnung',{exact:true})).toHaveValue('Eigener Entwurf des entfernten Eintrags');expect((await read(page,id,'income')).total).toBe(0);
});
test('AP15 drafts: session loss retains fields and another account cannot take over the command',async({page,context})=>{
 const id=await create(page);await page.goto(`/faelle/${id}/betreuung/health`);await start(page);await recovery(page);await page.getByLabel('Gesundheitsnotiz',{exact:true}).fill('Eigene Notiz bei Sitzungsverlust');await context.clearCookies();
 await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('alert')).toContainText('erneut anmelden');
 const other=await context.newPage();await login(other,'reader');await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Zugang');
 await expect(page.getByLabel('Gesundheitsnotiz',{exact:true})).toHaveValue('Eigene Notiz bei Sitzungsverlust');await login(other);await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(status(page)).toContainText('auf dem Server bestätigt');await other.close();
});
test('AP15 drafts: browser process restart restores an invalid unfinished field without claiming server confirmation',async({browserName},info)=>{
 const {chromium,webkit}=await import('@playwright/test'),type=browserName==='webkit'?webkit:chromium,profile=info.outputPath('care-profile');await mkdir(profile,{recursive:true});
 let browser=await type.launchPersistentContext(profile,{headless:true,baseURL:'http://127.0.0.1:4188'});
 try{const p=await browser.newPage(),id=await create(p),url=`/faelle/${id}/betreuung/person`;await p.goto(url);await start(p);await recovery(p);await p.getByLabel('Geburtsdatum',{exact:true}).fill('noch zu klären');await expect(status(p)).toContainText('Aktueller Entwurf verschlüsselt');
  const cookies=await browser.cookies();await browser.close();browser=await type.launchPersistentContext(profile,{headless:true,baseURL:'http://127.0.0.1:4188'});await browser.addCookies(cookies);
  const reopened=await browser.newPage();await reopened.goto(url);await start(reopened);await recovery(reopened,true);await expect(reopened.getByLabel('Geburtsdatum',{exact:true})).toHaveValue('noch zu klären');await expect(status(reopened)).not.toContainText('auf dem Server bestätigt');
  expect(await reopened.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await reopened.screenshot({path:info.outputPath('ap15-wiederherstellung.png'),fullPage:true});
 }finally{await browser.close();}
});
test('AP15 drafts: stable entry reference survives preceding removal and rebases only its own fields',async({page})=>{
 const id=await create(page);await change(page,id,'income','new','add',{description:'Erster'});const second=await change(page,id,'income','new','add',{description:'Zweiter',provider:'Alt'});
 await page.goto(`/faelle/${id}/betreuung/income?entry=ref:${second.identity}`);await start(page);await recovery(page);await page.getByLabel('Bezeichnung',{exact:true}).fill('Eigene Änderung am Zweiten');await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
 await change(page,id,'income','0','remove',{});await change(page,id,'income',`ref:${second.identity}`,'change',{provider:'Neuer Träger'});
 await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Konflikt');await page.getByRole('button',{name:'Eigenen Entwurf auf diesen Serverstand aufsetzen',exact:true}).click();
 await expect(page.getByLabel('Leistungsträger',{exact:true})).toHaveValue('Neuer Träger');await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(status(page)).toContainText('Keine offenen Eingaben');
 const saved=await read(page,id,'income',`ref:${second.identity}`);expect(saved.record.values.description).toBe('Eigene Änderung am Zweiten');expect(saved.record.values.provider).toBe('Neuer Träger');expect((await read(page,id,'income')).total).toBe(1);
});

test('AP15 drafts: a positional legacy draft is reassigned only after explicit comparison, then survives encrypted recovery',async({page},info)=>{
 const id=await create(page);await change(page,id,'income','new','add',{description:'Erster'});const second=await change(page,id,'income','new','add',{description:'Ursprünglicher Zweiter',provider:'Alter Träger'});
 // Import a real encrypted package from the older positional draft format.
 const url=`/faelle/${id}/betreuung/income?entry=1@${second.revision}`;
 await change(page,id,'income','0','remove',{});await change(page,id,'income',`ref:${second.identity}`,'change',{provider:'Neuer Träger'});
 await page.goto(url);await start(page);
 const session=await(await page.request.get('/api/v2/offline-session')).json(),target={kind:'care' as const,caseId:id,section:'income',entryId:`1@${second.revision}`};
 const work=careDraftOperations.freeze(initialCareDraft(target,second.revision,{description:'Ursprünglicher Zweiter',provider:'Alter Träger'},{description:'Eigener positionaler Entwurf',provider:'Alter Träger'}));
 const envelope=await new DraftRecovery(new URL(page.url()).origin,session,target,undefined,parseCareDraft).export(work,passphrase);
 await page.getByText('Verschlüsselte Entwurfssicherung und Rettung',{exact:true}).click();await page.getByLabel('Entwurfs-Passphrase (mindestens 12 Zeichen)',{exact:true}).fill(passphrase);await page.getByLabel('Dieses Gerät ist für meine vertraulichen Entwürfe freigegeben.',{exact:true}).check();
 await page.getByLabel('Verschlüsselte Rettungsdatei',{exact:true}).setInputFiles({name:'rescue.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(envelope))});await page.getByRole('button',{name:'Rettungsdatei importieren',exact:true}).click();
 await expect(page.getByLabel('Bezeichnung',{exact:true})).toHaveValue('Eigener positionaler Entwurf');
 await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(page.getByRole('complementary',{name:'Formularentwurf'}).getByRole('alert')).toContainText('Konflikt');
 await page.getByText('Alten Entwurf nach Vergleich manuell zuordnen',{exact:true}).click();await page.getByRole('button',{name:'Aktuelle Einträge zur Zuordnung laden',exact:true}).click();
 await page.getByRole('button',{name:/Vergleichen:.*Ursprünglicher Zweiter/}).click();await expect(page.getByRole('button',{name:'Zuordnung übernehmen, noch nicht speichern',exact:true})).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('ap15-zuordnung.png'),fullPage:true});
 await page.getByLabel('Ich habe verglichen: Das ist der ursprüngliche Eintrag dieses Entwurfs.',{exact:true}).check();await page.getByRole('button',{name:'Zuordnung übernehmen, noch nicht speichern',exact:true}).click();
 expect((await read(page,id,'income',`ref:${second.identity}`)).record.values.description).toBe('Ursprünglicher Zweiter');
 await expect(page.getByLabel('Leistungsträger',{exact:true})).toHaveValue('Neuer Träger');await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');page.once('dialog',d=>d.accept());await page.reload();await start(page);await recovery(page,true);
 await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(status(page)).toContainText('Keine offenen Eingaben');
 const saved=await read(page,id,'income',`ref:${second.identity}`);expect(saved.record.values.description).toBe('Eigener positionaler Entwurf');expect(saved.record.values.provider).toBe('Neuer Träger');
});

test('AP15 drafts: module choices recover encrypted without dropping unchecked or later selected values',async({page})=>{
 const id=await create(page);const item=await change(page,id,'planning','new','add',{title:'Auswahlentwurf',links:['doku']});await page.goto(`/faelle/${id}/betreuung/planning?entry=ref:${item.identity}`);await start(page);await recovery(page);
 await page.getByLabel('Falldokumentation',{exact:true}).uncheck();await page.getByLabel('Genehmigungen',{exact:true}).check();await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');page.once('dialog',d=>d.accept());await page.reload();await start(page);await recovery(page,true);
 await expect(page.getByLabel('Falldokumentation',{exact:true})).not.toBeChecked();await expect(page.getByLabel('Genehmigungen',{exact:true})).toBeChecked();await page.getByRole('button',{name:'Speichern / offenen Auftrag prüfen',exact:true}).click();await expect(status(page)).toContainText('Keine offenen Eingaben');expect((await read(page,id,'planning',`ref:${item.identity}`)).record.values.links).toEqual(['approval']);
});

test('AP15 drafts: normalized report text restores encrypted and the preview action cannot bypass unsaved work',async({page})=>{
 const id=await create(page);await change(page,id,'person','','change',{address:'Synthetische Adresse'});await page.goto(`/faelle/${id}/betreuung/report-initial`);await start(page);await recovery(page);
 await page.getByLabel('Ziele',{exact:true}).fill('Eigener Berichtsentwurf');await expect(status(page)).toContainText('Aktueller Entwurf verschlüsselt');
 await page.getByRole('button',{name:'Vorbelegung übernehmen',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Entwurf zuerst speichern');expect((await read(page,id,'report-initial')).record.values.goals).toBe(null);
 page.once('dialog',d=>d.accept());await page.reload();await start(page);await recovery(page,true);await expect(page.getByLabel('Ziele',{exact:true})).toHaveValue('Eigener Berichtsentwurf');
 await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(status(page)).toContainText('auf dem Server bestätigt');expect((await read(page,id,'report-initial')).record.values.goals).toBe('Eigener Berichtsentwurf');
});
