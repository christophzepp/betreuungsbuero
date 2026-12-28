import { test,expect } from '@playwright/test';
import { randomUUID,createHash } from 'node:crypto';
test('AP09: stored markup is inert in the isolated document preview',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'Versuch öffnen'}).click();
  const session=await(await page.request.get('/api/v2/offline-session')).json();
  const url=`/api/v2/cases/11111111-1111-4111-8111-111111111111/documents/${randomUUID()}/versions/${randomUUID()}`;
  const content=Buffer.from('<script>window.ap09Unsafe=true</script><img src="https://example.invalid/leak">');
  const headers={origin:new URL(page.url()).origin,'x-csrf-token':session.csrf};
  expect((await page.request.post(url,{headers,data:{schemaVersion:1,filename:'Vorschau.html',bytes:content.length,sha256:createHash('sha256').update(content).digest('hex'),baseVersionId:null}})).status()).toBe(200);
  expect((await page.request.put(url,{headers:{...headers,'content-type':'application/octet-stream'},data:content})).status()).toBe(200);
  expect((await page.request.post(url+'/finalize',{headers})).status()).toBe(200);
  const external:string[]=[];page.on('request',r=>{if(r.url().includes('example.invalid'))external.push(r.url());});
  const response=await page.goto(url+'/preview');expect(response!.headers()['content-security-policy']).toContain("sandbox; default-src 'none'");
  await expect(page.getByRole('heading',{name:'Vorschau.html'})).toBeVisible();await expect(page.locator('pre')).toContainText('<script>window.ap09Unsafe=true</script>');
  expect(await page.locator('script').count()).toBe(0);expect(await page.locator('img').count()).toBe(0);expect(external).toEqual([]);
});
