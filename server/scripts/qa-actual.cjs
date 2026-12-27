'use strict';
// Offizieller Sync-Server in eigenem Testverzeichnis mit ausschließlich erfundenen Daten.
// ACTUAL_TEST_BIN auf das separat installierte build/bin/actual-server.js setzen.
const {spawn}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto'),{once}=require('node:events');
const express=require('express');
const api=require('@actual-app/api');
const sdk=require('../src/integrations/actual');
const bin=path.resolve(process.env.ACTUAL_TEST_BIN||'');
if(!bin.endsWith('actual-server.js') || !fs.existsSync(bin))throw Error('ACTUAL_TEST_BIN fehlt.');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'qa-actual-e2e-'));
const secret=()=>randomBytes(26).toString('hex');
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),
  DOCUMENTS_DATA_ROOT:path.join(root,'files'),ENCRYPTION_KEY:secret().padEnd(64,'0'),DEMO_PACKAGE_BUILD:'0'});
const db=require('../src/database');
const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'));
let server,office;
const local='127.0.0.1';

async function ui(browserType,mobile,base,url,token) {
  const b=await browserType.launch({headless:true});
  const page=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1400,height:950},isMobile:mobile,hasTouch:mobile,
    ...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}:{})});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.name));
  page.setDefaultTimeout(15000);
  await page.routeWebSocket(/^wss?:\/\//,()=>{});
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base)return r.abort();
    if(u.pathname==='/'||u.pathname.startsWith('/api/actual/'))return r.continue();
    if(u.pathname==='/api/cases')return r.fulfill({json:{cases:[{id:'a',label:'Lea Beispiel'}]}});
    return r.fulfill({json:{}});
  });
  const shot=async label=>{
    if(process.env.MOBILE_QA_OUTPUT)await page.screenshot({path:path.join(process.env.MOBILE_QA_OUTPUT,'actual-'+(mobile?'mobile':'desktop')+'-'+label+'.png')});
  };
  try {
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000});
    await page.locator('#modeIntroNext').click();
    await page.evaluate(mobile=>{
      window.__currentUser={id:1,isAdmin:true,displayName:'Testperson'};
      window.__appMode='online';window.__activeServerCaseId='a';
      if(mobile)AppTheme.setPreference('dark',{persist:false});
      for(const id of ['loginGateOverlay','modeIntroOverlay'])document.getElementById(id)?.remove();
      const start=document.getElementById('startPage');start.hidden=false;start.classList.remove('hidden');
      state.caseData.person={firstName:'Lea',lastName:'Beispiel'};
      state.caseData.livelihood={income:[{id:'pension',category:'Rente',monthly:'1.400,00'}],
        expenses:[{id:'rent',category:'Wohnen',monthly:'590,00'},{id:'rent2',category:'Wohnen',monthly:'5,00'}]};
      dispatchEvent(new Event('resize'));
    },mobile);
    if(mobile)await page.locator('#mobileOnlineShell').waitFor();
    await page.evaluate(()=>openLebensunterhaltModal());
    const before=await page.evaluate(()=>JSON.stringify(state.caseData.livelihood));
    const dlg=page.locator('#actual-budget');
    const btn=name=>dlg.getByRole('button',{name,exact:true});
    const open=async()=>{
      if(mobile)await page.getByRole('button',{name:'Weitere Lebensunterhaltsaktionen',exact:true}).click();
      await page.getByRole('button',{name:'Actual Budget',exact:true}).click();
      await dlg.waitFor();
    };
    await open();
    await dlg.getByLabel('Actual-Server').fill(url);
    await dlg.getByLabel('API-Schlüssel').fill(token);
    await btn('Verbindung prüfen').click();
    await btn('Euro-Budget verbinden').waitFor();
    assert.equal(db.prepare('SELECT count(*) n FROM actual_budget_links').get().n,0);
    await btn('Euro-Budget verbinden').click();
    const compare=async()=>{
      await dlg.locator('input[type=month]').fill('2026-04');
      await btn('Monat vergleichen').click();
      await dlg.locator('table').first().waitFor();
    };
    await compare();
    await shot('vergleich');
    assert.match(await dlg.innerText(),/Vermietung/);
    await dlg.locator('summary').click();
    await dlg.locator('select').first().selectOption('Wohnen');
    await btn('Zuordnung für diesen Fall speichern').click();
    await dlg.getByText('Kategorien für diesen Fall gespeichert.').waitFor();
    const row=dlg.locator('tr').filter({hasText:'Wohnen'}).first();
    assert.match(await row.textContent(),/595,00.*600,00.*\+5,00/);
    await shot('kategorien');
    assert.ok(await dlg.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await btn('Schließen').click();await open();await compare();
    assert.equal(await dlg.locator('select').first().inputValue(),'Wohnen');
    assert.equal(await page.evaluate(()=>JSON.stringify(state.caseData.livelihood)),before);
    await btn('Verbindung trennen').click();
    await btn('Jetzt trennen').click();
    await btn('Verbindung prüfen').waitFor();
    assert.equal(db.prepare('SELECT count(*) n FROM actual_budget_links').get().n,0);
    await page.evaluate(()=>{window.__activeServerCaseId='b';document.querySelector('#modal').append(document.createElement('span'));});
    await dlg.waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('PASS',browserType.name(),'Oberfläche, Prüfung, Monatsvergleich, Kategorien, Trennen und Fallwechsel');
  } catch(e) {
    await shot('fehler');
    console.error('Dialog', (await page.locator('#actual-budget').innerText({timeout:800}).catch(()=>'' )).slice(0,600));
    throw e;
  } finally {await b.close();}
}
async function main(){
 const free=require('node:net').createServer().listen(0,local);
 await once(free,'listening');
 const port=String(free.address().port);
 await new Promise(resolve=>free.close(resolve));
 const url='http://'+local+':'+port;
 process.env.ACTUAL_LAN_HOSTS=local+':'+port;
 let out='';
 server=spawn(process.execPath,[bin],{cwd:root,env:{PATH:process.env.PATH,ACTUAL_HOSTNAME:local,ACTUAL_PORT:port,ACTUAL_DATA_DIR:root},stdio:['ignore','pipe','ignore']});
 server.stdout.on('data',d=>out+=String(d));
 for(let i=0;i<150;i++){
   await new Promise(r=>setTimeout(r,100));
   if(server.exitCode!==null)throw Error('Testserver konnte nicht gestartet werden.');
   if(out.includes('Listening on '+local+':'+port))break;
 }
 assert.ok(out.includes('Listening on '+local+':'+port));
 const password=secret();
 const response=await fetch(url+'/account/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
 assert.equal(response.status,200);
 const dir=path.join(root,'source');fs.mkdirSync(dir);
 const engine=await api.init({serverURL:url,password,dataDir:dir});
 let account,category,payee;
 await api.runImport('Musterbudget',async()=>{
   const group=await api.createCategoryGroup({name:'Wohnen'});
   category=await api.createCategory({name:'Miete',group_id:group});
   payee=await api.createPayee({name:'Vermietung'});
   account=await api.createAccount({name:'Hauptkonto'});
   await api.addTransactions(account,[1,2,3,4].map(n=>({date:'2026-0'+n+'-03',payee,category,amount:n===4?-61234:-60000,cleared:true})));
 });
 const budget=(await api.getBudgets()).find(b=>b.state==='remote');
 assert.ok(budget,'Kein Testbudget');
 const token=(await engine.send('api-keys-create',{name:'Probe',fileIds:[budget.cloudFileId]})).key;
 const cfg={url,token};
 const result=await sdk.read(cfg,'2026-04','2026-04-20');
 assert.equal(result.report.expenses,61234);
 assert.equal(result.report.recurring[0].typical,60000);
 await api.addTransactions(account,[{date:'2026-04-16',category,amount:1234}]);
 await api.sync();
 const second=await sdk.read({...cfg,groupId:result.groupId,fileId:result.fileId},'2026-04','2026-04-20');
 assert.equal(second.report.expenses,60000);
 assert.equal(second.report.income,0);
 assert.equal(second.report.count,2);
 console.log('PASS offizieller Actual-Server und Client, Kategorie, Wiederholung, Gutschrift und neue Änderungen');
 db.prepare("INSERT INTO users (id,username,password_hash,is_admin,active,allow_online,is_demo) VALUES(1,'qa','x',1,1,1,0)").run();
 db.prepare("INSERT INTO cases(id,label,owner_user_id) VALUES('a','Lea Beispiel',1)").run();
 const app=express();
 app.use(express.json(),(req,res,next)=>{req.session={userId:1,isAdmin:true,mode:'online'};next();});
 app.use('/api/actual',require('../src/modules/finance/actual-routes'));
 app.get('/',(_,res)=>res.type('html').send(html));
 office=app.listen(0,local);await once(office,'listening');
 const base='http://'+local+':'+office.address().port;
 const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 await ui(chromium,false,base,url,token);
 await ui(webkit,true,base,url,token);
 await api.setPreference('defaultCurrencyCode','USD');
 await api.sync();
 await assert.rejects(sdk.read(cfg,'2026-04','2026-04-20'),{code:'CURRENCY'});
 await api.setPreference('defaultCurrencyCode','EUR');
 await api.sync();
 console.log('PASS Fremdwährung abgelehnt');
 await api.addTransactions(account,[{date:'2026-04-17',amount:-600,is_parent:true,subtransactions:[{amount:-100,category},{amount:-500,category}]}]);
 await api.sync();
 const after=await sdk.read(cfg,'2026-04','2026-04-20');
 assert.equal(after.report.expenses,60600);
 const passphrase=secret();
 await engine.send('key-make',{password:passphrase});
 await assert.rejects(sdk.read(cfg,'2026-04','2026-04-20'),{code:'KEY'});
 const encrypted=await sdk.read({...cfg,passphrase},'2026-04','2026-04-20');
 assert.ok(encrypted.encrypted);
 assert.equal(encrypted.report.expenses,60600);
 console.log('PASS geteilte Buchung und verschlüsseltes Budget');
 await api.shutdown();
}
main().catch(e=>{console.error(e.message.slice(0,800),e.stack?.split('\n').slice(-4));process.exitCode=1;}).finally(async()=>{
  if(office)office.close();
  if(server&&server.exitCode===null){server.kill();await once(server,'exit');}
  db.close();fs.rmSync(root,{recursive:true,force:true});process.exit(process.exitCode||0);
});
