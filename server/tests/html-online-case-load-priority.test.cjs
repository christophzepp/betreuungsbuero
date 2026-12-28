'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertScriptInventory } = require('./helpers/html-scripts.cjs');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.resolve(__dirname, '../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const html = fs.readFileSync(htmlPath, 'utf8');

function scripts() {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html))) out.push({ attrs: match[1] || '', body: match[2] || '' });
  return out;
}

function scriptById(id) {
  const found = scripts().filter((script) => new RegExp(`\\bid=["']${id}["']`).test(script.attrs));
  assert.equal(found.length, 1, `Script ${id} muss genau einmal vorkommen`);
  return found[0].body;
}

function region(start, end) {
  const first = html.indexOf(start);
  assert.notEqual(first, -1, `Start fehlt: ${start}`);
  assert.equal(html.indexOf(start, first + start.length), -1, `Start nicht eindeutig: ${start}`);
  const last = html.indexOf(end, first + start.length);
  assert.notEqual(last, -1, `Ende fehlt: ${end}`);
  return html.slice(first, last);
}

test('HTML bleibt syntaktisch unverändert prüfbar', () => {
  assertScriptInventory(html, htmlPath);
});

test('Fallwechsler nutzt die freigegebenen Namen vor dem Laden der Akten und trennt Sitzungen', async () => {
  const context = {
    __appMode:'online', __currentUser:{id:1}, __onlineCaseCache:new Map(),
    __menuPermissionAllowed:()=>true, caseRegistry:[{id:'demo',label:'Demo'}]
  };
  context.window=context;
  const calls=[];
  context.priorityFetch=async url=>{
    calls.push(url);
    return Response.json({cases:[
      {id:'a',label:'Aktiv',fileNumber:'AZ 1',contactsCount:5},
      {id:'b',label:'Archiv',archived:true},
      {id:'c',label:'Archiviert',archivedAt:'2026-03-04'}
    ]});
  };
  vm.runInNewContext(region('  let serverCases=[];', '  // Online-Refresh priorisieren:')+
    region('  async function fetchServerCases(', '  async function fetchCaseState('),context);
  await context.fetchServerCases(true,true);
  assert.deepEqual([...context.__moduleCaseIndex().keys()],['a']);
  assert.deepEqual(Object.keys(context.__moduleCaseIndex().get('a')),['label','fileNumber']);
  assert.equal(context.__onlineCaseCache.size,0);
  assert.deepEqual(calls,['/api/cases']);
  context.__menuPermissionAllowed=()=>false;
  assert.equal(context.__moduleCaseIndex().size,0);
  context.__menuPermissionAllowed=()=>true;
  context.__currentUser={id:2};
  assert.equal(context.__moduleCaseIndex().size,0);
  let release;
  context.priorityFetch=()=>new Promise(resolve=>{release=resolve});
  const delayed=context.fetchServerCases(false,true);
  context.__currentUser={id:3};
  release(Response.json({cases:[{id:'stale',label:'Vorherige Sitzung'}]}));
  assert.equal((await delayed).length,0);
  assert.equal(context.__moduleCaseIndex().size,0);
  context.__demoModus=true;
  assert.equal((await context.fetchServerCases())[0].id,'demo');
  context.__demoModus=false;
  assert.equal(context.__moduleCaseIndex().size,0);
});

test('Online-Erstfall bekommt beim appLoginReady Vorrang vor optionalen GET-/api-Abrufen', async () => {
  const body = scriptById('app-login-ready-replay-script-v1');
  const listeners = {};
  const fetchCalls = [];
  const context = {
    window: {
      fetch: async (input) => {
        fetchCalls.push(input);
        return { ok: true };
      },
      addEventListener(type, listener) {
        listeners[type] = listeners[type] || [];
        listeners[type].push(listener);
      }
    },
    location: { href: 'http://localhost/' },
    CustomEvent: function CustomEvent(type, init) { return { type, detail: init && init.detail }; },
    URL,
    setTimeout,
    clearTimeout
  };
  vm.createContext(context);
  vm.runInContext(body, context);

  assert.equal(typeof context.window.fetch, 'function');
  assert.equal(context.window.__onlineInitialCaseFetchWrapped, true);
  assert.equal(listeners.appLoginReady.length, 1);
  listeners.appLoginReady[0]({ detail: { mode: 'online' } });
  assert.equal(context.window.__onlineInitialCaseBootActive, true);

  const delayed = context.window.fetch('/api/calendar/events');
  await Promise.resolve();
  assert.deepEqual(fetchCalls, [], 'optionale GET-/api-Aufrufe müssen bis zur Fallfreigabe warten');

  context.window.__onlineInitialCasePriorityDepth = 1;
  await context.window.fetch('/api/cases');
  context.window.__onlineInitialCasePriorityDepth = 0;
  assert.deepEqual(fetchCalls, ['/api/cases'], 'Prioritätsabrufe dürfen die Schranke umgehen');

  context.window.__onlineInitialCaseReadyResolve();
  await delayed;
  assert.deepEqual(fetchCalls, ['/api/cases', '/api/calendar/events']);
});

test('Online-Fallstart lädt den aktiven Fall vor Panel-Render und Hintergrund-Preload', () => {
  const body = scriptById('online-case-sync-script-v1');
  assert.match(body, /serverCasesFetchInFlight/);
  assert.match(body, /priorityFetch\('\/api\/cases'/);
  assert.match(body, /priorityFetch\(`\/api\/cases\/\$\{encodedCaseId\}\/load`/);
  const opening = region('  async function openServerCase(caseId,label,options={}){', '  function newCaseFormHTML(prefill)');
  assert.match(opening, /await prepareOnlineSuggestions\(\)/);
  assert.doesNotMatch(opening, /loadBlankTemplates|\/api\/templates|XLSX/);
  assert.match(body, /beginInitialCaseBoot\(\);/);
  assert.match(body, /finishInitialCaseBoot\(\);/);
  assert.match(
    body,
    /window\.__onlineInitialCaseBootActive=!!window\.__onlineInitialCaseBootActive;/,
    'Eine vom frühen Login-Replay bereits gestartete Fallschranke darf nicht ersetzt werden.'
  );

  const loginBlock = region(
    "  window.addEventListener('appLoginReady',async(e)=>{",
    '\n\n  const originalDeleteAllForServerSync'
  );
  const openIndex = loginBlock.indexOf('await openRememberedOrFirstOnlineCase();');
  const finishIndex = loginBlock.indexOf('finishInitialCaseBoot();');
  const panelIndex = loginBlock.indexOf('renderServerCasesPanel();');
  const preloadIndex = loginBlock.indexOf('setTimeout(function(){ try{preloadAllCasesIntoCache();}catch(_e){} },1200);');
  assert.ok(openIndex > -1, 'aktiver Fall muss explizit geöffnet werden');
  assert.ok(finishIndex > openIndex, 'Startschranke wird nach dem Fallladen freigegeben');
  assert.ok(panelIndex > finishIndex, 'Fallliste/Panel rendert erst nach dem Fallladen');
  assert.ok(preloadIndex > panelIndex, 'Hintergrund-Preload startet erst danach verzögert');
});
