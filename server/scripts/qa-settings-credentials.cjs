'use strict';
// Echte Einstellungsrouten mit einer frischen Testdatenbank. Die KI-Modellliste
// liefert ausschließlich die lokale Testfunktion. Ausgehende Browseraufrufe sind gesperrt.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-credentials-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.sqlite3'),DATA_DIR:path.join(root,'data'),
  RUNTIME_SECRETS_DIR:path.join(root,'secrets'),ENCRYPTION_KEY:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
const db=require('../src/database'),express=require('express'),app=express();
db.exec("INSERT INTO users (id,username,password_hash,is_admin,allow_online,active) VALUES(1,'qa-office','x',1,1,1),(2,'qa-person','x',0,1,1)");
db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online:{manageCredentials:true,useAi:true,sendMail:true}}));
app.use(express.json(),(req,res,next)=>{
  const userId=Number(req.get('X-Test-User'));
  req.session={userId,mode:'online',isAdmin:userId===1,canEditCases:true,canViewCases:true};next();
});
app.use('/api/admin',require('../src/modules/admin/routes'));
app.use('/api/my-settings',require('../src/modules/settings/my-settings-routes'));
app.use('/api/office-json',require('../src/modules/office/json-routes'));
app.use('/api',require('../src/modules/auth/routes'));
const code=fs.readFileSync(path.join(__dirname,'qa-mobile-completion.cjs'),'utf8').split('(async()=>{const{browser,page}=await setup()')[0];
const setup=new Function('require','__dirname',code+';return setup;')(require,__dirname);

(async()=>{
  let server,browser;
  try{
    server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    const fixture=await setup();browser=fixture.browser;
    const {page}=fixture;
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setViewportSize({width:1366,height:900});
    await page.exposeFunction('settingsFetch',async (id,url,options)=>{
      assert.ok([1,2].includes(id)&&url.startsWith('/api/'));
      const r=await fetch('http://127.0.0.1:'+server.address().port+url,{
        method:options.method,headers:{'X-Test-User':String(id),'Content-Type':'application/json'},body:options.body,redirect:'error'
      });
      return {text:await r.text(),status:r.status};
    });
    await page.evaluate(async()=>{
      const previous=window.fetch;
      window.fetch=async (url,options={})=>{
        if(!/^\/api\/(?:me$|office-json\/(?:rollen|einstellungs_vorgaben)|admin\/(?:users$|send-credentials|ai-config)|my-settings\/(?:ai|send))/.test(url))return previous(url,options);
        if(window.failConfig&&url==='/api/me')return Response.json({mode:'online',user:{id:1},aiConfig:{},sendCredentials:{},secretConfigurationAvailable:false});
        const r=await settingsFetch(__currentUser.id,url,{method:options.method||'GET',body:options.body});
        return new Response(r.text,{status:r.status,headers:{'Content-Type':'application/json'}});
      };
      window.__aiFetch=async (url,options)=>{
        if(url!=='https://api.openai.com/v1/models'||options?.headers?.Authorization!=='Bearer '+window.qaExpected)return Response.json({}, {status:401});
        window.modelRequests++;
        return Response.json({data:[{id:'gpt-4.1'},{id:'gpt-5.2'}]});
      };
      window.modelRequests=0;
      window.qaExpected='qa-office-secret';
      await openEinstellungenApp('rollen');
    });
    await page.locator('#einRolleNeuName').fill('Verwaltung');
    await page.locator('#einRolleNeuBeschreibung').fill('Koordination und Dokumentation');
    await page.locator('#einRolleNeu').click();
    await page.locator('[data-ein-rolle-bearbeiten]').first().waitFor();
    await page.locator('#einRollenVorlagen summary').click();
    await page.locator('[data-ein-vorlage]').nth(2).click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-ein-rolle-bearbeiten]').length===2);
    await page.locator('[data-ein-rolle-bearbeiten]').first().click();
    await page.locator('.set-rolle-edit-name').fill('Dokumentationsverwaltung'+('lang'.repeat(13)));
    await page.locator('.set-rolle-edit-ok').click();
    await page.waitForFunction(()=>document.querySelector('.set-rolle-kopf h5')?.innerText.startsWith('Dokumentations'));
    await page.locator('.set-rolle-rechte summary').nth(1).click();
    await page.locator('#einRollenVorlagen summary').click();
    for(const width of [1366,800,390,320]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(theme=>AppTheme.setPreference(theme,{persist:false}),width===1366||width===390?'light':'dark');
      await page.waitForTimeout(100);
      const data=await page.evaluate(()=>{
        const panel=document.querySelector('#einInhalt'),roles=document.querySelector('.set-rollen-seite');
        return {overflow:panel.scrollWidth-panel.clientWidth,rolesOverflow:roles.scrollWidth-roles.clientWidth,
          columns:getComputedStyle(roles.querySelector('.set-rollen')).gridTemplateColumns.split(' ').length,
          active:getComputedStyle(document.getElementById('einNavigationMobil').parentElement).display!=='none'};
      });
      if(process.env.MOBILE_QA_OUTPUT)await page.screenshot({path:path.join(process.env.MOBILE_QA_OUTPUT,'roles-'+width+'.png')});
      console.log(width,data);
      assert.ok(data.overflow<3&&data.rolesOverflow<3);
      assert.equal(data.active,width<761);
      if(width===1366)assert.ok(data.columns>=2);
      if(width<=390)assert.equal(data.columns,1);
    }
    console.log('PASS Rollen anlegen, bearbeiten, Vorlage, Rechte und Breiten von 320 bis 1366 Pixeln');
    await page.setViewportSize({width:1366,height:900});
    await page.evaluate(()=>__einSpringe('versand'));
    await page.locator('#globalSimpleFaxUsername').fill('Testfax');
    await page.locator('#globalSimpleFaxPassword').fill('qa-fax-password');
    await page.locator('#globalSimpleFaxLoginUrl').fill('https://example.invalid/login');
    await page.locator('#einSvcEinbettHost .doc-info-actions button').click();
    await page.waitForFunction(()=>document.querySelector('#sendSettingsStatus')?.innerText.includes('gespeichert'));
    await page.evaluate(()=>__einSpringe('rollen'));
    await page.evaluate(()=>__einSpringe('versand'));
    assert.equal(await page.locator('#globalSimpleFaxUsername').inputValue(),'Testfax');
    assert.equal(await page.locator('#globalSimpleFaxPassword').inputValue(),'');
    assert.doesNotMatch(await page.locator('#einInhalt').innerText(),/Dateinamen|Download-Ziel/);
    console.log('PASS Bürovorgabe gespeichert und nach erneutem Laden nur im Versandformular sichtbar');
    await page.evaluate(async()=>{
      const host=document.getElementById('einInhalt');host.innerHTML='<div id="testAdminHost"></div>';
      await __adminPanel.renderTabInto('send',document.getElementById('testAdminHost'));
    });
    assert.equal(await page.locator('#adminSendUser_simplefax').inputValue(),'Testfax');
    assert.doesNotMatch(await page.locator('#testAdminHost').innerText(),/Dateinamen|Download-Ziel/);
    console.log('PASS Online-Vorgaben der Administration');
    await page.evaluate(()=>{window.failConfig=true;__einSpringe('versand')});
    await page.locator('#einSvcEinbettHost [role=alert]').waitFor();
    assert.equal(await page.locator('#globalSimpleFaxUsername').count(),0);
    await page.evaluate(()=>window.failConfig=false);
    await page.locator('#einSvcEinbettHost button').click();
    assert.equal(await page.locator('#globalSimpleFaxUsername').inputValue(),'Testfax');
    console.log('PASS Nicht verfügbare Zugangsdaten laden kein leeres Formular');
    await page.evaluate(()=>__einSpringe('ki'));
    const key=page.locator('#aiCfgKey'),status=page.locator('#aiConfigProgress'),check=page.getByRole('button',{name:'Verbindung testen',exact:true});
    await key.fill('Bearer qa-office-secret');
    await page.locator('.ai-config-actions button').first().click();
    await page.waitForFunction(()=>document.querySelector('#aiConfigProgress')?.innerText.includes('gespeichert'));
    assert.equal(await key.inputValue(),'');
    assert.match(await key.getAttribute('placeholder'),/gesetzt|gespeichert/);
    await check.click();
    await page.waitForFunction(()=>window.modelRequests===1&&ensureAIConfig().openai.models.length>0);
    assert.match(await status.innerText(),/geladen/);
    await key.fill('••••');
    await check.click();
    assert.match(await status.innerText(),/vollständigen/);
    assert.equal(await page.evaluate(()=>window.modelRequests),1);
    await page.evaluate(async()=>{
      await fetch('/api/admin/ai-config/openai',{method:'DELETE'});
      const settings=await (await settingsFetch(2,'/api/me',{method:'GET'}));
      window.__currentUser=JSON.parse(settings.text).user;
      window.qaExpected='qa-person-secret';await __reloadOfficeCredentials();
      await openEinstellungenApp('ki');
    });
    await key.fill('qa-person-secret');
    await check.click();
    await page.waitForFunction(()=>window.modelRequests===2&&ensureAIConfig().openai.models.length>0);
    assert.equal(await key.inputValue(),'');
    assert.match(await key.getAttribute('placeholder'),/Gespeichert/);
    assert.ok(await page.evaluate(()=>!ensureAIConfig().openai.apiKey&&!__aiBueroSchluessel('openai')));
    console.log('PASS Büro- und persönlicher KI-Zugang nutzen das echte Speichern, Modellabfrage simuliert');
    assert.deepEqual(errors,[]);
  }finally{
    await browser?.close();
    if(server)await new Promise(resolve=>server.close(resolve));
    db.close();fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(err=>{console.error(err);process.exitCode=1});
