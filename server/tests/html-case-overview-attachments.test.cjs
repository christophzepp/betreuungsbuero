'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
const script=html.match(/<script id="case-overview-script-v1">([\s\S]*?)<\/script>/)[1];
const maps=html.slice(html.indexOf('const attMapCache='),html.indexOf('window.__attMapVergessen='));
function fixture(){
  const node=()=>({innerHTML:'',textContent:'',querySelector:()=>null,setAttribute(){},classList:{remove(){},contains(){return false}}});
  const nodes={modalBody:node(),modalTitle:node(),modal:node()},notices=[],calls=[];
  let mode='known',revision=0;
  const c={__appMode:'online',__currentUser:{id:1},__activeServerCaseId:'a',state:{caseData:{person:{firstName:'Test',lastName:'Fall'}}},
    __onlineCaseCache:new Map(),setTimeout(){},clearTimeout(){},setInterval(){},requestAnimationFrame(){},addEventListener(){},
    toast:msg=>notices.push(msg),__wieOnline:()=>true,__casePickerCurrentHint:()=>'',__kmSnapshot:async()=>({list:[]}),
    localStorage:{getItem:()=>null},document:{readyState:'loading',documentElement:node(),addEventListener(){},getElementById:id=>nodes[id]||null,
      querySelectorAll:()=>[],querySelector:s=>s==='#modalBody .cov-shell'&&nodes.modalBody.innerHTML.includes('cov-shell')?{}:null},
    __todoItemsAll:async({strict})=>{
      assert.equal(strict,true);
      if(mode==='list-fail')throw Error('Aufgaben nicht erreichbar.');
      return [{id:'todo',caseId:'a',title:'Aufgabe '+revision}];
    },
    __calEventsAll:async({strict})=>{
      assert.equal(strict,true);
      return [{id:'event::2026-09-11',masterId:'event',caseId:'a',title:'Termin '+revision}];
    },
    fetch:async (url,options={})=>{
      calls.push([options.method||'GET',url]);
      if(url.endsWith('/attachments-map')){
        const key=url.includes('/todos/')?'todo':'event';
        if(mode==='offline')throw new Error('Failed to fetch');
        if(mode==='denied')return new Response(null,{status:403});
        if(mode==='legacy')return new Response(null,{status:404});
        if(mode==='broken')return Response.json({map:{[key]:[{id:'invalid'}]}});
        return Response.json({map:mode==='empty'?{}:{[key]:[{id:'att',filename:key+'-Datei.txt'}]}});
      }
      if(url.endsWith('/attachments'))return new Response(null,{status:500});
      return Response.json({});
    }};
  c.window=c;c.__appState=()=>c.state;vm.createContext(c);vm.runInContext(maps+'\n'+script,c);
  return {c,notices,calls,async refresh(status){
    mode=status;revision++;
    await c.__caseOverview.refresh();
    c.__caseOverview.expandAll();
    return nodes.modalBody.innerHTML;
  }};
}
test('Anlagen in der Fallübersicht bleiben bei Ausfällen sichtbar. Erfolgreicher Leerbestand entfernt den alten Stand',async()=>{
  const {c,notices,calls,refresh}=fixture();
  const first=await refresh('known');
  assert.match(first,/todo-Datei\.txt/);assert.match(first,/event-Datei\.txt/);
  assert.doesNotMatch(first,/data-cov-planning-error/);
  for(const mode of ['offline','broken','legacy','denied','list-fail']){
    const next=await refresh(mode);
    assert.match(next,/data-cov-planning-error/);
    assert.match(next,/Erneut laden/);
    assert.match(next,/todo-Datei\.txt/);assert.match(next,/event-Datei\.txt/);
    if(mode!=='list-fail')assert.match(next,/Anlagen nicht bestätigt/);
    else assert.match(next,/Aufgaben konnten nicht aktualisiert werden/);
    await c.__caseOverview.exportOverview();
    assert.match(notices.at(-1),/vor dem Export aktualisieren/);
  }
  const empty=await refresh('empty');
  assert.match(empty,/Termin 7/);assert.match(empty,/Aufgabe 7/);
  assert.doesNotMatch(empty,/data-cov-planning-error|Datei\.txt|Anlagen nicht bestätigt/);
  assert.equal(calls.filter(([,url])=>url.endsWith('/attachments')).length,2,'Nur bei einem Server ohne Sammelroute Einzelabrufe zulassen');
  assert.ok(calls.every(([method])=>method==='GET'));
});
test('Nach einem Kontowechsel bleiben frühere Anlagendaten auf das ursprüngliche Konto beschränkt',async()=>{
  const {c,refresh}=fixture();
  assert.match(await refresh('known'),/todo-Datei\.txt/);
  c.__currentUser={id:2};
  const next=await refresh('offline');
  assert.match(next,/data-cov-planning-error/);
  assert.doesNotMatch(next,/Datei\.txt/);
});
