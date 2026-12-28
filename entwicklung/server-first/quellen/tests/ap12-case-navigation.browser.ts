import { test, expect, type Page } from '@playwright/test';
import { login, caseId } from './helpers/offline-browser.ts';

const first = '/faelle/'+caseId+'/uebersicht';
const other = '22222222-2222-4222-8222-222222222222';
const second = '/faelle/'+other+'/uebersicht';
const link = (page:Page,name:string) => page.getByRole('link',{name,exact:true});
async function open(page: Page) {
  await login(page);
  await page.goto(first);
  await expect(page.locator('main code')).toHaveText(caseId);
}
test('AP12 fresh authorized lists and overview keep a single case and no previous navigation data',async({page,javaScriptEnabled})=>{
  const violations:string[]=[];
  page.on('console',m=>{ if(m.text().startsWith('Policy error '))violations.push(m.text()); });
  await page.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>console.warn('Policy error '+e.violatedDirective)));
  await open(page);
  const hits:string[]=[];
  page.on('response',r=>{if(['/start',second].includes(new URL(r.url()).pathname)&&r.status()===200)hits.push(r.request().resourceType());});
  await link(page,'Zur Fallliste').click();
  await expect(page.getByRole('heading',{name:'Fallliste',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await expect(page.locator('[data-case-change]')).toHaveCount(0);
  await link(page,'Referenzfall Beta').click();
  await expect(page.locator('main code')).toHaveText(other);
  await expect(page.locator('main')).not.toContainText('Referenzfall Alpha');
  await expect(page.locator('[data-case-change]')).toHaveAttribute('data-case-change',other);
  await expect(page.getByRole('navigation',{name:'Fallnavigation'}).getByRole('link',{name:'Gesundheitsnotiz'})).toHaveAttribute('href','/faelle/'+other+'/gesundheit');
  expect(hits).toEqual(javaScriptEnabled===false?['document','document']:['fetch','fetch']);
  if(javaScriptEnabled!==false) {
    expect(await page.evaluate(()=>history.state)).toBeNull();
    await expect(page.locator('main')).toBeFocused();
  }
  await page.goBack();
  await expect(page.getByRole('heading',{name:'Fallliste',exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.locator('main code')).toHaveText(caseId);
  await page.goForward();
  await expect(page.getByRole('heading',{name:'Fallliste',exact:true})).toBeVisible();
  await page.reload();
  await expect(link(page,'Referenzfall Alpha')).toBeVisible();
  expect(violations).toEqual([]);
});

test('AP12 superseded selection cannot replace a later case or a new search input',async({page,javaScriptEnabled})=>{
  await open(page);
  await link(page,'Zur Fallliste').click();
  await expect(link(page,'Referenzfall Alpha')).toBeVisible();
  if(javaScriptEnabled===false){
    await page.getByLabel('Name oder Aktenzeichen').fill('Referenzfall Beta');
    await page.getByRole('button',{name:'Suchen',exact:true}).click();
    await expect(link(page,'Referenzfall Alpha')).toHaveCount(0);
    return;
  }
  let release!:()=>void;
  const gate=new Promise<void>(r=>release=r);
  await page.route('**'+first,async route=>{
    const response=await route.fetch();
    await gate;
    await route.fulfill({response});
  });
  const click=async()=>{
    const sent=page.waitForRequest(r=>new URL(r.url()).pathname===first&&r.resourceType()==='fetch');
    await link(page,'Referenzfall Alpha').click();
    await sent;
  };
  try {
    await click();
    const search=page.getByLabel('Name oder Aktenzeichen');
    await search.fill('Spätere Eingabe');
    await expect(page.locator('[data-switch-pending]')).toHaveCount(0);
    await expect(search).toHaveValue('Spätere Eingabe');
    await search.fill('');
    await click();
    await link(page,'Referenzfall Beta').click();
    await expect(page.locator('main code')).toHaveText(other);
    release();
    await page.unrouteAll({behavior:'wait'});
    await expect(page.locator('main code')).toHaveText(other);
    await expect(page).toHaveURL(new RegExp(second+'$'));
  } finally {release();}
});

test('AP12 failed or mismatched response takes native path, expired session exposes no previous case',async({page,context,javaScriptEnabled})=>{
  await open(page);
  if(javaScriptEnabled!==false){
    await page.route('**/start',route=>route.fulfill({contentType:'text/html',body:'<main>Veraltete Antwort</main>'}),{times:1});
    await link(page,'Zur Fallliste').click();
    await expect(link(page,'Referenzfall Alpha')).toBeVisible();
    await link(page,'Referenzfall Alpha').click();
    await expect(page.locator('main code')).toHaveText(caseId);
  }
  await context.clearCookies();
  await link(page,'Zur Fallliste').click();
  await expect(page.getByRole('heading',{name:'Arbeitsplatz',exact:true})).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Referenzfall');
  await expect(page.locator('[data-case-change]')).toHaveCount(0);
});

test('AP12 switching stays in place above live notices and wide search controls leave results visible',async({page,javaScriptEnabled})=>{
  await open(page);
  const links=page.getByRole('navigation',{name:'Fall wechseln',exact:true});
  await expect(links.getByRole('link')).toHaveCount(3);
  const select=link(page,'Zur Fallliste');
  const current=link(page,'Diesen Arbeitsfall merken');
  await expect(current).toHaveAttribute('href','/arbeitsfaelle?fall='+caseId);
  await expect(select).toBeInViewport();
  if(javaScriptEnabled!==false){
    const before=await select.boundingBox();
    await page.locator('[data-case-change] aside').evaluateAll(nodes=>nodes.forEach(n=>n.removeAttribute('hidden')));
    expect(await select.boundingBox()).toEqual(before);
  }
  await select.click();
  const target=link(page,'Referenzfall Beta');
  await expect(target).toBeVisible();
  if(javaScriptEnabled!==false&&(page.viewportSize()?.width??0)>=1050){
    await expect(target).toBeInViewport();
    await expect(page.getByLabel('Sortierung',{exact:true})).toBeVisible();
  }
  await target.click();
  await expect(current).toHaveAttribute('href','/arbeitsfaelle?fall='+other);
  await expect(select).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
});
