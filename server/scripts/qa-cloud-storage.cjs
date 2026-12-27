'use strict';
// Die vollständige Oberfläche mit synthetischen Zielen. Die HTTP-Verträge für Dateien
// und die Verbindungskontrolle stehen in document-cloud-storage.test.cjs.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=fs.readFileSync(path.join(__dirname,'qa-mobile-completion.cjs'),'utf8').split('(async()=>{const{browser,page}=await setup()')[0];
const setup=new Function('require','__dirname',fixture+';return setup;')(require,__dirname);
(async()=>{
  const {browser,page}=await setup();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(7500);
  try{
    await page.setViewportSize({width:1366,height:840});
    await page.evaluate(()=>{
      const previous=window.fetch;
      window.target={localFiles:true,mountId:''};
      const mounts=[{id:'a',kind:'onedrive',label:'Büro'},{id:'b',kind:'webdav',label:'Büro'},{id:'c',kind:'localdir',label:'NAS'}];
      window.fetch=async (url,opts={})=>{
        if(url==='/api/documents/mounts')return Response.json({mounts,storageTarget:target,storageAdmin:__currentUser.isAdmin,verwalten:true});
        if(url==='/api/documents/storage-target'){
          if(window.failSave)return Response.json({error:'Cloud-Test fehlgeschlagen'},{status:400});
          target=JSON.parse(opts.body);
          return Response.json(target);
        }
        return previous(url,opts);
      };
      openEinstellungenApp('explorer');
    });
    const checkbox=page.locator('#dokLocalFiles'),pick=page.locator('#dokCloudTarget'),status=page.locator('#dokTargetStatus');
    await checkbox.waitFor();
    assert.ok(await checkbox.isChecked());
    assert.ok(await pick.isDisabled());
    await checkbox.uncheck();
    await page.locator('#dokTargetSave').click();
    assert.match(await status.textContent(),/auswählen/);
    const labels=await pick.locator('option').allTextContents();
    assert.deepEqual(labels.slice(1),['Microsoft OneDrive · Büro','WebDAV / Nextcloud · Büro']);
    await pick.selectOption('b');
    await page.evaluate(()=>window.failSave=true);
    await page.locator('#dokTargetSave').click();
    await status.filter({hasText:'fehlgeschlagen'}).waitFor();
    assert.equal(await page.locator('#dokZielAktiv').textContent(),'Lokaler Dateispeicher');
    await page.evaluate(()=>window.failSave=false);
    await page.locator('#dokTargetSave').click();
    await status.filter({hasText:'gespeichert'}).waitFor();
    assert.equal(await page.locator('#dokZielAktiv').textContent(),'WebDAV / Nextcloud · Büro');
    assert.ok(await page.locator('#dokCfgBase').isDisabled());
    await page.evaluate(()=>openEinstellungenApp('systemzeit'));
    await page.evaluate(()=>openEinstellungenApp('explorer'));
    await checkbox.waitFor();
    assert.ok(!await checkbox.isChecked());
    assert.equal(await pick.inputValue(),'b');
    await checkbox.check();
    await page.locator('#dokTargetSave').click();
    await status.filter({hasText:'gespeichert'}).waitFor();
    assert.ok(await page.locator('#dokCfgBase').isEnabled());
    assert.deepEqual(errors,[]);
    console.log('PASS Büro-Speicherziel, verständliche Anbieternamen, Speichern, Fehler, Rückwechsel');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
