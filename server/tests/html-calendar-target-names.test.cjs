'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

test('Kalenderziele zeigen Dienst, Konto und Liste ohne technische Wiederholungen',async()=>{
  const js=fs.readFileSync(path.resolve(__dirname,'../frontend/calendar-plan.js'),'utf8');
  const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
  const embedded=html.match(/<script id="calendar-plan-script-v1"[^>]*>([\s\S]+?)<\/script>/);
  assert.ok(embedded && embedded[1].trim()===js.trim(),'Die ausgelieferte Datei muss den geprüften Kalendercode enthalten.');
  const methods={},dialog={setAttribute(){},addEventListener(){},showModal(){this.open=true}};
  const targets=[
    ['microsoft','event','Microsoft 365 / Outlook'],['microsoft','task','Microsoft To Do'],
    ['google','event','Google Kalender'],['google','task','Google Tasks'],
    ['nextcloud','task','Nextcloud'],['icloud','event','Apple iCloud'],
    ['vikunja','task','Vikunja (CalDAV)'],['vikunja-api','task','Vikunja (API)'],
    ['openproject','task','OpenProject'],['caldav','event','CalDAV'],['nicht-bekannt','event','Externe Verbindung']
  ];
  const payload=targets.map(([provider,kind])=>({provider,displayName:provider,name:kind==='task'?'Aufgabenliste':'Kalender',kind}));
  payload.push({provider:'google',displayName:'Büro <A>',name:'Eingang',kind:'task'});
  const c={location:{hash:''},window:{__appMode:'online',addEventListener(){}},
    document:{addEventListener:(k,fn)=>methods[k]=fn,createElement:()=>dialog,body:{append(){}}},
    fetch:async url=>({ok:url==='/api/calendar/privacy',json:async()=>({targets:payload})})};
  vm.runInNewContext(js,c);
  await methods.click({target:{closest:()=>({dataset:{kp:'privacy'}})},preventDefault(){},stopPropagation(){}});
  assert.equal(dialog.open,true);
  const names=[...dialog.innerHTML.matchAll(/<h3>(.*?)<\/h3>/g)].map(m=>m[1]);
  assert.deepEqual(names,[...targets.map(([,kind,name])=>name+' · '+(kind==='task'?'Aufgabenliste':'Kalender')),
    'Google Tasks · Büro &lt;A&gt; · Eingang · Aufgabenliste']);
});
