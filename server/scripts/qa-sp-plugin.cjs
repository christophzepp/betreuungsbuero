'use strict';
// Die Büroseite lädt das echte Plugin-ZIP vom temporären Express-Server.
// Das Host-API von Super Productivity wird im zweiten Browserfenster simuliert.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto'),express=require('express');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-sp-qa-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'db.sqlite3'),DOCUMENTS_DATA_ROOT:path.join(root,'files'),
  RUNTIME_SECRETS_DIR:path.join(root,'secrets'),ENCRYPTION_KEY:randomBytes(32).toString('hex')});
const db=require('../src/database');
const app=express(),routes=require('../src/integrations/extensions/routes');
app.use(express.json(),(req,res,next)=>{
  if (!req.headers.authorization) req.session={userId:1,isAdmin:true,mode:'online'};
  next();
});
app.use('/api/ext',routes);
app.use('/api/ext-tokens',routes.tokensRouter);
app.use('/api/sp-plugin',require('../src/integrations/sp-plugin/routes'));
db.exec(`INSERT INTO users (id,username,password_hash,is_admin,allow_online,active) VALUES(1,'qa','x',1,1,1);
  INSERT INTO todos(id,title,description,item_type) VALUES ('one','Check @morgen','Geheim','task'),('two','Einspruch','','deadline');`);
const fixture=fs.readFileSync(path.join(__dirname,'qa-mobile-completion.cjs'),'utf8').split('(async()=>{const{browser,page}=await setup()')[0];
const setup=new Function('require','__dirname',fixture+';return setup;')(require,__dirname);
function pluginScript(zip) {
  let pos=0;
  while (zip.readUInt32LE(pos)===0x04034b50) {
    const nameLen=zip.readUInt16LE(pos+26), len=zip.readUInt32LE(pos+18);
    const name=zip.subarray(pos+30,pos+30+nameLen).toString();
    const start=pos+30+nameLen+zip.readUInt16LE(pos+28);
    if (name==='plugin.js') return zip.subarray(start,start+len).toString();
    pos=start+len;
  }
  throw new Error('plugin.js fehlt.');
}
(async()=>{
  let browser,server;
  try {
    server=app.listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    const run=await setup();
    browser=run.browser;
    const page=run.page, errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.setViewportSize({width:1366,height:960});
    await page.exposeFunction('officeApi',async (path,options)=>{
      assert.ok(/^\/api\/(ext(-tokens)?|sp-plugin)(\/|$)/.test(path));
      const res=await fetch(base+path,options);
      return {data:await res.text(),status:res.status};
    });
    await page.evaluate(async()=>{
      const original=window.fetch;
      window.fetch=async (url,options={})=>{
        if (!String(url).startsWith('/api/sp-plugin') && !String(url).startsWith('/api/ext-tokens')) return original(url,options);
        const result=await officeApi(url,options);
        return new Response(result.data,{status:result.status});
      };
      await openEinstellungenApp('kalender');
    });
    await page.getByRole('button',{name:'Super Productivity einrichten'}).click();
    await page.locator('#extSpToken').click();
    const token=await page.locator('#extFreshTokenValue').textContent();
    assert.match(token,/^bbtasks_/);
    assert.ok((await page.locator('.ext-cards').textContent()).includes('Nur Aufgaben'));
    console.log('PASS Aufgaben-Zugang in den Büroeinstellungen');
    const zip=Buffer.from(await (await fetch(base+'/api/sp-plugin/download')).arrayBuffer());
    const plugin=await browser.newPage();
    plugin.on('pageerror',e=>errors.push(e.message));
    await plugin.route('**/*',async route=>{
      const req=route.request();
      if (req.url()==='https://sp.invalid/') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>SP-Test</title><body>Projekt</body>'});
      if (!req.url().startsWith('https://buero.invalid/api/ext/todos')) return route.abort();
      const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'PUT,GET,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization'};
      if (req.method()==='OPTIONS') return route.fulfill({status:204,headers});
      const result=await fetch(base+new URL(req.url()).pathname,{method:req.method(),headers:{Authorization:req.headers().authorization,
        'Content-Type':'application/json'},body:req.postData()||undefined});
      return route.fulfill({status:result.status,headers,contentType:'application/json',body:await result.text()});
    });
    await plugin.goto('https://sp.invalid/');
    plugin.setDefaultTimeout(6000);
    await plugin.evaluate(()=>{
      window.testSP={tasks:[{id:'p0',projectId:'test',title:'Privat'}],messages:[],data:{},hooks:{},updates:0};
      const h=testSP;
      window.PluginAPI={
        registerHook:(name,fn)=>h.hooks[name]=fn,registerHeaderButton:cfg=>h.sync=cfg.onClick,registerConfigHandler:fn=>h.configure=fn,
        onReady:fn=>h.ready=fn,onUnload:fn=>h.unload=fn,showSnack:notice=>h.messages.push(notice),
        setSecret:async(key,value)=>{h.secret=value},getSecret:async key=>h.secret||null,deleteSecret:async()=>h.secret=null,
        loadSyncedData:async key=>h.data[key]||null,persistDataSynced:async(value,key)=>h.data[key]=value,
        getTasks:async()=>h.tasks,getAllProjects:async()=>[{id:'test',title:'Büro'}],
        addTask:async task=>{const id='s'+h.tasks.length;h.tasks.push({...task,id,isDone:false});return id;},
        updateTask:async(id,patch)=>{Object.assign(h.tasks.find(t=>t.id===id),patch);h.updates++;}
      };
    });
    const start=()=>plugin.evaluate(source=>new Function('PluginAPI',source)(PluginAPI),pluginScript(zip));
    await start();
    await plugin.evaluate(async()=>{ await testSP.ready(); await testSP.sync(); });
    await plugin.locator('dialog input[name=base]').fill('https://buero.invalid');
    await plugin.locator('dialog input[name=token]').fill('kein-gültiges-token');
    await plugin.locator('dialog select').selectOption('test');
    await plugin.locator('dialog [type=submit]').click();
    await plugin.getByText('Anmeldung fehlgeschlagen.',{exact:false}).waitFor();
    assert.ok(!await plugin.evaluate(()=>testSP.secret));
    await plugin.locator('dialog input[name=token]').fill(token);
    await plugin.locator('dialog [type=submit]').click();
    await plugin.waitForFunction(()=>testSP.messages.at(-1)?.type==='SUCCESS');
    const first=await plugin.evaluate(()=>({tasks:testSP.tasks,data:testSP.data}));
    assert.deepEqual(first.tasks.map(t=>t.title).sort(),['Privat','Check @morgen','🔒 Frist'].sort());
    assert.doesNotMatch(JSON.stringify(first),/bbtasks_|Geheim|Einspruch/);
    await plugin.evaluate(()=>testSP.unload());
    await start();
    await plugin.evaluate(()=>testSP.ready());
    assert.equal(await plugin.evaluate(()=>testSP.tasks.length),3,'Nach einem Neustart keine zweite Kopie');
    assert.equal(await plugin.evaluate(()=>testSP.messages.at(-1).type),'SUCCESS');
    await plugin.evaluate(async()=>{await testSP.sync();});
    assert.equal(await plugin.evaluate(()=>testSP.updates),0);
    await plugin.evaluate(async()=>{
      testSP.tasks.find(t=>t.title==='Check @morgen').title='Neuer Büroeintrag';
      testSP.tasks.find(t=>t.title==='🔒 Frist').isDone=true;
      await testSP.sync();
    });
    assert.equal(db.prepare("SELECT title FROM todos WHERE id='one'").get().title,'Neuer Büroeintrag');
    assert.equal(await plugin.evaluate(()=>testSP.tasks.find(t=>t.title==='🔒 Frist').isDone),false);
    await plugin.evaluate(async()=>{testSP.tasks.find(t=>t.title==='Neuer Büroeintrag').isDone=true;await testSP.sync();});
    assert.equal(db.prepare("SELECT done FROM todos WHERE id='one'").get().done,1);
    assert.equal(db.prepare("SELECT count(*) n FROM todos").get().n,2);
    console.log('PASS Echtes Plugin-ZIP, Prüfung, Einrichtung, Abgleich, Fristschutz und lokale Geheimnisse');
    await plugin.evaluate(()=>testSP.configure());
    await plugin.getByRole('button',{name:'Trennen'}).click();
    assert.equal(await plugin.evaluate(()=>testSP.secret),null);
    await plugin.evaluate(()=>testSP.unload());
    assert.deepEqual(errors,[]);
    console.log('PASS Verbindung trennen und Plugin beenden');
  } finally {await browser?.close();server?.close();db.close();fs.rmSync(root,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
