'use strict';
// Geliefertes HTML und echte Dialoge. Alle Antworten sind künstlich.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const fixture = fs.readFileSync(path.join(__dirname, 'qa-mobile-completion.cjs'),'utf8').split('(async()=>{const{browser,page}=await setup()')[0];
const setup = new Function('require','__dirname',fixture+';return setup;')(require,__dirname);
(async()=>{
  const {browser,page} = await setup();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    await page.setViewportSize({width:1366,height:960});
    await page.evaluate(async () => {
      const original=window.fetch, connections=[], admin='/api/admin/calendar-connections';
      window.davTest={calls:[],fail:true};
      window.fetch=async (url,options={})=>{
        const body = JSON.parse(options.body || '{}');
        const method = options.method || 'GET';
        if (String(url).startsWith(admin) || url === '/api/admin/feed-tokens') davTest.calls.push({url,method,body});
        if (url === admin && method === 'POST') {
          if (davTest.fail) return Response.json({error:'Testfehler beim Verbindungsaufbau'},{status:400});
          const {password,...connection}=body;
          Object.assign(connection,{enabled:true,id:body.provider,hasPassword:!!password,canManage:true,calendars:[]});
          connections.push(connection);
          return Response.json({connection},{status:201});
        }
        if (url === admin || url === '/api/calendar/connections') return Response.json({connections});
        if (url === '/api/admin/feed-tokens') return Response.json(method==='POST'
          ?{label:body.label,feedUrl:'https://buero.invalid/dav-feed/test/',token:'test-pass'}:{tokens:[]});
        if (String(url).startsWith(admin+'/')) {
          if (url.endsWith('/available-calendars')) return Response.json({
            calendars:[{id:'termine',name:'Bürokalender',selected:false}],
            taskLists:[{id:'aufgaben',name:'Aufgaben im Büro',selected:false},{id:'privat',name:'Privat',selected:false}]});
          if (url.endsWith('/available-addressbooks')) return Response.json({addressbooks:[{id:'kontakte',name:'Bürokontakte',remoteId:'/contacts/'}]});
          return Response.json({ok:true});
        }
        return original(url,options);
      };
      await openEinstellungenApp('kalender');
    });
    const button=(name)=>page.getByRole('button',{name,exact:true});
    const save=button('Speichern und Listen wählen');
    for (const [provider,label,base] of [['opentodo','OpenTodo','https://todo.invalid'],['nextcloud','Nextcloud','https://cloud.invalid/nc'],['caldav','CalDAV / CardDAV','https://dav.invalid/dav/']]) {
      await button('+ '+label).click();
      await page.locator('#calNewDavUrl').fill(base);
      await page.locator('#calNewDisplayName').fill('Test '+provider);
      await page.locator('#calNewUsername').fill('test@example.invalid');
      await page.locator('#calNewPassword').fill('fiktiv');
      await page.locator('#calNewScope').selectOption('personal');
      assert.equal(await page.locator('#calNewVisibility').inputValue(),'private');
      if (provider==='opentodo') {
        await save.click();
        await page.getByText('Testfehler beim Verbindungsaufbau').waitFor();
        assert.equal(await page.locator('#calNewDavUrl').inputValue(),base);
        assert.equal(await save.isEnabled(),true);
        await page.evaluate(()=>window.davTest.fail=false);
      }
      await save.click();
      const picker=page.locator('#calConnPicker-'+provider);
      await picker.getByText('Aufgaben im Büro',{exact:true}).waitFor();
      const last=await page.evaluate(()=>davTest.calls.filter(c=>c.method==='POST').at(-1).body);
      assert.equal(last.provider,provider);
      assert.equal(last.password,'fiktiv');
      assert.equal(last.davUrl,base);
      assert.equal(last.username,'test@example.invalid');
      assert.equal(last.scope,'personal');
      assert.equal(last.visibility,'private');
      assert.equal(await picker.locator('input[data-calpick]:checked').count(),0);
      assert.equal(await picker.getByText('Bürokalender',{exact:true}).isVisible(),provider!=='opentodo');
      if (provider!=='opentodo') await picker.locator('[value="termine"]').check();
      await picker.locator('[value="aufgaben"]').check();
      await picker.getByRole('button',{name:'Übernehmen',exact:true}).click();
      await picker.locator('[data-calpick]').first().waitFor({state:'hidden'});
      const selected=await page.evaluate(()=>davTest.calls.filter(c=>c.method==='PUT').at(-1));
      assert.equal(selected.url,'/api/admin/calendar-connections/'+provider+'/calendars');
      assert.deepEqual(selected.body.selectedIds,provider==='opentodo'?['aufgaben']:['termine','aufgaben']);
      const contacts=page.locator('[onclick*="pickAddressbooks"]').filter({hasText:'wählen'});
      if (provider==='opentodo') assert.equal(await contacts.count(),0);
      else {
        await contacts.last().click();
        await picker.locator('[data-abpick]').check();
        await picker.locator('#abMode-'+provider).selectOption('manual');
        await picker.getByRole('button',{name:'Übernehmen',exact:true}).click();
        await picker.locator('[data-abpick]').waitFor({state:'hidden'});
        const books=await page.evaluate(()=>davTest.calls.filter(c=>c.method==='PUT').at(-1));
        assert.equal(books.url,'/api/admin/calendar-connections/'+provider+'/addressbooks');
        assert.deepEqual(books.body,{selectedIds:['kontakte'],contactsSyncMode:'manual'});
      }
      console.log('PASS',label,'Anmeldung, Auswahl und speicherbare Listen');
    }
    await page.getByText('Mit vdirsyncer lesen').click();
    page.once('dialog',d=>d.accept('Lesetest'));
    await button('Lesezugang für vdirsyncer anlegen').click();
    const secret=page.locator('#feedTokenSecret');
    await secret.getByText('test-pass',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>davTest.calls.find(c=>c.method==='POST'&&c.url.endsWith('/feed-tokens')).body.readOnly),true);
    await button('Liste aktualisieren').click();
    assert.ok((await secret.textContent()).includes('https://buero.invalid/dav-feed/test/'));
    await secret.getByRole('button',{name:'Ausblenden'}).click();
    assert.equal(await secret.textContent(),'');
    console.log('PASS vdirsyncer Lesezugang und einmalige Anzeige');
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
