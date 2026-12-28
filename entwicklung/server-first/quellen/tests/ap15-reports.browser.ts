import {test,expect,type Page} from '@playwright/test';
import {login} from './helpers/offline-browser.ts';
async function create(page:Page){await login(page);await page.goto('/fall-anlegen');await page.getByLabel('Fallname',{exact:true}).fill('Synthetische AP15 Berichtsvorbereitung');await save(page);return new URL(page.url()).pathname.split('/')[2];}
async function save(page:Page){await page.getByRole('button',{name:'Auf dem Server speichern',exact:true}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');}
test('AP15 reports: native preview, manual protection, stale source and approval selection survive reload',async({page,context},info)=>{
 const id=await create(page),base=`/faelle/${id}/betreuung/`;
 await page.goto(base+'person');await page.getByLabel('Postanschrift',{exact:true}).fill('Synthetische Teststraße 1');await save(page);
 await page.goto(base+'report-initial');const preview=page.getByRole('complementary',{name:'Berichtsvorbelegung'});await expect(preview).toContainText('Meldeanschrift');await expect(page.getByLabel('Meldeanschrift',{exact:true})).toHaveValue('');await page.getByRole('button',{name:'Vorbelegung übernehmen',exact:true}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');await expect(page.getByLabel('Meldeanschrift',{exact:true})).toHaveValue('Synthetische Teststraße 1');
 await page.goto(base+'person');await page.getByLabel('Postanschrift',{exact:true}).fill('Quelle für neuen Vorschlag');await save(page);await page.goto(base+'report-initial');
 await page.getByLabel('Meldeanschrift',{exact:true}).fill('Eigene Anschrift');await page.getByLabel('Berichtszeitraum von',{exact:true}).fill('2026-09-01');await page.getByRole('button',{name:'Vorbelegung übernehmen',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Änderungen zuerst speichern');await expect(page.getByLabel('Meldeanschrift',{exact:true})).toHaveValue('Eigene Anschrift');await save(page);
 const other=await context.newPage();await other.goto(base+'person');await other.getByLabel('Postanschrift',{exact:true}).fill('Geänderte Quelle');await save(other);await other.close();await page.reload();await expect(preview).toContainText('Eigener / geprüfter Wert geschützt');await expect(page.getByLabel('Meldeanschrift',{exact:true})).toHaveValue('Eigene Anschrift');
 await page.getByLabel('Meldeanschrift',{exact:true}).fill('');await save(page);await page.reload();await expect(preview).toContainText('Eigener / geprüfter Wert geschützt');await expect(page.getByLabel('Meldeanschrift',{exact:true})).toHaveValue('');
 await page.goto(base+'approvals?entry=new');await page.getByLabel('Art des Geschäfts',{exact:true}).fill('Synthetisches Geschäft');await page.getByLabel('Vorgang / Einzelheiten',{exact:true}).fill('Geprüfter Vorgang');await page.getByLabel('Notiz / Einschätzung',{exact:true}).fill('Interne Arbeitsnotiz');await save(page);
 await page.goto(base+'report-court_approval');const option=page.getByLabel('Genehmigung als Quelle',{exact:true}).locator('option').last();await page.getByLabel('Genehmigung als Quelle',{exact:true}).selectOption((await option.getAttribute('value'))!);await save(page);await expect(preview).toContainText('Änderung vorgeschlagen');await page.getByRole('button',{name:'Vorbelegung übernehmen',exact:true}).click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');await expect(page.getByLabel('Vorgang',{exact:true})).toHaveValue('Geprüfter Vorgang');await expect(page.getByLabel('Interne Arbeitsnotiz zur Begründung',{exact:true})).toHaveValue('Interne Arbeitsnotiz');await expect(page.getByLabel('Geprüfte Begründung',{exact:true})).toHaveValue('');
 await page.reload();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('ap15-berichtsvorbereitung.png'),fullPage:true});
});
test('AP15 reports: explicit period proposal respects takeover, end and unsaved changes',async({page})=>{
 const id=await create(page),base='/faelle/'+id+'/betreuung/';
 await page.goto(base+'care');
 for(const [key,day] of [['startDate','2023-11-30'],['takeoverDate','2024-01-15'],['endDate','2024-07-26'],['reportPeriod','2024']])
  await page.locator('[name="field.'+key+'"]').fill(day);
 await save(page);
 await page.goto(base+'report-annual_assets');
 const apply=page.getByRole('button',{name:'Beide Datumsfelder durch Vorschlag ersetzen'});
 const text=page.locator('[name="field.other_report"]');
 await expect(page.getByRole('complementary',{name:'Berichtsvorbelegung'})).toContainText('15.01.2024 – 26.07.2024');
 await text.fill('Unveröffentlichter Entwurf');await apply.click();
 await expect(page.getByRole('alert')).toContainText('Änderungen zuerst speichern');
 await expect(text).toHaveValue('Unveröffentlichter Entwurf');await save(page);
 await apply.click();await expect(page.getByRole('status')).toContainText('Auf dem Server bestätigt');
 await page.reload();
 await expect(page.getByLabel('Berichtszeitraum von',{exact:true})).toHaveValue('2024-01-15');
 await expect(page.getByLabel('Berichtszeitraum bis',{exact:true})).toHaveValue('2024-07-26');
 await expect(text).toHaveValue('Unveröffentlichter Entwurf');
 await expect(apply).toHaveCount(0);
});
