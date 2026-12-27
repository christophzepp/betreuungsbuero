'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'), 'utf8');
function region(start, end) {
  const i = html.indexOf(start), j = html.indexOf(end, i);
  assert.ok(i >= 0 && j > i, 'HTML-Bereich fehlt bei ' + start);
  return html.slice(i, j);
}
const code = [
  region('async function calSync(){', '\n\n/* ===== Anlagen an Termine'),
  region('async function todoSync(){', '\n\n/* ===== Anlagen an Aufgaben'),
  region('window.__calendarDoSync=async function(){', 'window.__calendarImportIcs='),
  region('window.__todoDoSync=async function(){', 'window.__todoImportIcs='),
  region('async function todoWorkClick(event){', 'function todoWorkChange(event){')
].join('\n');

function harness(responses) {
  const requests = [], refresh = [], messages = [], button = {dataset:{tw:'sync'}, disabled:false};
  const state = {root:{}, active:true, online:true};
  const context = {
    window:{
      openCalendarFullView:async () => refresh.push('calendar'),
      openTodoFullView:async () => refresh.push('todos')
    },
    isOnline:() => state.online,
    fetch:async (url, opts) => {
      requests.push([url, opts.method, opts.credentials]);
      return responses[url];
    },
    toast:(text, opts) => messages.push({text, type:opts?.type}),
    todoWork:{id:'task'},
    todoWorkRoot:() => state.root,
    todoWorkActive:() => state.active,
    todoWorkOpen:async () => refresh.push('workspace'),
    todoWorkMessage:text => messages.push({text, type:'workspace'})
  };
  vm.runInNewContext(code, context);
  const click = () => context.todoWorkClick({target:{closest:() => button}});
  return {context, requests, messages, refresh, button, state, click};
}
const reply = (data, ok = true) => ({ok, json:async () => data});
const calendar = '/api/calendar/sync', todos = '/api/todos/sync';

for (const [url, key, label, handler, refresh] of [
  [calendar, 'events', 'Kalender', '__calendarDoSync', 'calendar'],
  [todos, 'todos', 'Aufgaben', '__todoDoSync', 'todos']
]) {
  test(label + ' zeigt Teilfehler trotz HTTP 200 und aktualisiert übernommene Einträge', async () => {
    const h = harness({[url]:reply({[key]:[{id:'test'}], errors:['Verbindung prüfen.', 'Verbindung prüfen.', 'Ziel fehlt.']})});
    await h.context.window[handler]();
    assert.deepEqual(h.requests, [[url, 'POST', 'same-origin']]);
    assert.deepEqual(h.refresh, [refresh]);
    assert.deepEqual(h.messages.at(-1), {text:label+' nicht vollständig synchronisiert. Verbindung prüfen. Ziel fehlt.', type:'error'});
    assert.ok(!h.messages.some(m => m.text === label + ' synchronisiert.'));
  });

  test(label + ' meldet ungültige Antworten, HTTP-Fehler und fehlende Online-Verbindung ohne Erfolg', async () => {
    for (const response of [
      reply({error:'Zugriff fehlt.'}, false), reply({error:'Dienst nicht verfügbar.'}),
      reply({[key]:[], errors:'Fehler'}), reply({errors:[]}), reply(null),
      {ok:true, json:async () => { throw new SyntaxError('Kein JSON'); }}
    ]) {
      const h = harness({[url]:response});
      await h.context.window[handler]();
      assert.equal(h.messages.at(-1).type, 'error');
      assert.deepEqual(h.refresh, []);
      if (!response.ok) assert.match(h.messages.at(-1).text, /Zugriff fehlt/);
    }
    const h = harness({});
    h.state.online = false;
    await h.context.window[handler]();
    assert.match(h.messages.at(-1).text, /Online-Modus/);
    assert.deepEqual(h.requests, []);
  });
}

test('Kalender und Aufgaben bleiben unabhängig, auch bei parallelem Abruf und Netzfehler', async () => {
  const h = harness({[todos]:reply({todos:[],errors:[]})});
  let release;
  const hold = new Promise((resolve,reject) => {release = reject;});
  const fetch = h.context.fetch;
  h.context.fetch = (url,opts) => url===calendar ? hold : fetch(url,opts);
  const waiting = h.context.window.__calendarDoSync();
  await h.context.window.__todoDoSync();
  assert.equal(h.messages.at(-1).text, 'Aufgaben synchronisiert.');
  release(new Error('Verbindung abgebrochen.'));
  await waiting;
  assert.deepEqual(h.refresh, ['todos']);
  assert.deepEqual(h.messages.at(-1), {text:'Verbindung abgebrochen.',type:'error'});
  assert.ok(!h.messages.some(m => m.text==='Kalender synchronisiert.'));
});

test('Beide Datenwege liefern bei Erfolg auch mit älteren Antworten die unveränderte Liste', async () => {
  const events = [{id:'termin'}], tasks = [{id:'aufgabe'}];
  const h = harness({[calendar]:reply({events}), [todos]:reply({todos:tasks,errors:[]})});
  assert.equal(await h.context.calSync(),events);
  assert.equal(await h.context.todoSync(),tasks);
  await h.context.window.__calendarDoSync();
  assert.equal(h.messages.at(-1).text,'Kalender synchronisiert.');
  assert.deepEqual(h.refresh,['calendar']);
});

test('Aufgaben-Arbeitsbereich zeigt Teilfehler im Dialog und gibt seine Schaltfläche wieder frei', async () => {
  const h = harness({[todos]:reply({todos:[],errors:['Ziel überprüfen.']})});
  const request = h.click();
  assert.equal(h.button.disabled,true);
  await request;
  assert.equal(h.button.disabled,false);
  assert.deepEqual(h.refresh,['workspace']);
  assert.equal(h.messages.at(-1).type,'workspace');
  assert.match(h.messages.at(-1).text,/nicht vollständig synchronisiert.*Ziel überprüfen/);
  assert.ok(!h.messages.some(m=>m.text==='Aufgaben synchronisiert.'));
});

test('Eine verspätete Antwort öffnet keinen geschlossenen oder gewechselten Aufgabenbereich', async () => {
  for (const shift of ['close','replace']) {
    const h = harness({[todos]:reply({todos:[],errors:['Nicht verfügbar.']})});
    const request = h.click();
    if (shift==='close') h.state.active=false;
    else h.state.root={};
    await request;
    assert.equal(h.button.disabled,false);
    assert.deepEqual(h.refresh,[]);
    assert.equal(h.messages.length,1);
  }
});

test('Fehler beim Neuladen verdrängen keinen ursprünglichen Teilfehler', async () => {
  const h = harness({[calendar]:reply({events:[], errors:['Konto prüfen.']})});
  h.context.window.openCalendarFullView = async () => {throw new Error('Anzeige fehlgeschlagen.');};
  await h.context.window.__calendarDoSync();
  assert.match(h.messages.at(-1).text,/Konto prüfen.*Anzeige fehlgeschlagen/);
  assert.equal(h.messages.at(-1).type,'error');
  assert.ok(!h.messages.some(m => m.text==='Kalender synchronisiert.'));
});
