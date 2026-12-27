'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('../scripts/build-online-suggestions.cjs');
const html = fs.readFileSync(process.env.QA_ONLINE_SUGGESTIONS_HTML ||
  path.resolve(__dirname, '../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'), 'utf8');

function section(content, start, end) {
  const pos = content.indexOf(start), next = content.indexOf(end, pos + start.length);
  assert(pos >= 0 && next >= 0, 'Fehlender Abschnitt ' + start);
  return content.slice(pos, next);
}

function app(mode) {
  const calls = [], timers = [], listeners = [];
  const fail = name => () => { calls.push(name); throw Error('Unerwarteter Zugriff: ' + name); };
  const ctx = vm.createContext({
    __appMode:mode, __finComboData:{}, parsedMasterArchive:null,
    norm: v => String(v).toLowerCase(), TextDecoder, TextEncoder,
    XLSX: {open:fail('open'),workbook:fail('workbook'),sheet:fail('sheet')},
    __onlineCaseSync:{loadBlankTemplates:fail('loadBlankTemplates')},
    __curatedTemplateBytes:fail('curatedTemplateBytes'), fetch:fail('fetch'),
    addEventListener(type, cb) { if (type==='appLoginReady') listeners.push(cb); },
    setTimeout(cb, delay) { timers.push({cb, delay}); }
  });
  ctx.window=ctx;
  const script = id => section(html, '<script id="'+id+'">', '</script>').split('>').slice(1).join('>');
  const run = text => vm.runInContext(text, ctx);
  run(script('stammdaten-suggest-v160'));
  const doku = script('documentation-module-ui-v161');
  run(section(doku,'function dokuColLettersV161(', '  function dokuFilterSuggestV161('));
  const inbox = script('inbox-script-v1');
  run(section(inbox,'function inboxDokuVocab()', '// D45: Auch der Fallbeginn'));
  run(section(inbox,'const INBOX_DATEN_FALLBACK=', 'function inboxHiFachOpts()'));
  run(script('master-zusatzblaetter-v255'));
  const warmup = listeners.slice();
  run(script('suggestion-registry-v1'));
  const init = async () => { await ctx.dokuBuildSuggestions();await ctx.__buildStammdatenSuggestions(); };
  return {ctx,calls,init,warmup,timers};
}

test('Der eingebettete Katalog entspricht allen sechs Bereichen der Blankovorlage', async () => {
  const result = await build(html);
  // Bei Abweichung keine 75 MB HTML im Testprotokoll ausgeben.
  assert(result === html,'Online-Wertelisten mit build-online-suggestions.cjs aktualisieren');
});

test('Online ohne Arbeitsmappe und vor dem ersten Fall stehen alle Listen bereit', async () => {
  const {ctx,calls,init,warmup,timers} = app('online');
  for(const onLogin of warmup)onLogin();
  for(const job of timers.filter(t=>t.delay===2500))await job.cb();
  await ctx.inboxEnsureDokuVocab();
  assert(ctx.inboxDokuVocab().actor.includes('Agentur für Arbeit'));
  // Selbst ein altes Archiv aus einem Import darf den Online-Katalog nicht beeinflussen.
  Object.defineProperty(ctx,'parsedMasterArchive',{get:()=>{calls.push('Archiv');throw Error('Archivzugriff');}});
  await init();
  assert.deepEqual(calls,[]);
  const d=ctx.__dokuSuggestions, s=ctx.__stammdatenSuggestions;
  assert.deepEqual(Object.fromEntries(Object.entries(d).map(([k,v])=>[k,v.length])),
      {year:81,actorGroup:7,actor:46,type:8,detail:76,contactType:14});
  for(const k of ['actorGroup','actor','type','detail','contactType']){
    assert.deepEqual(Array.from(ctx.__finComboData['doku_'+k][0][1]),Array.from(d[k]));
    assert.deepEqual(Array.from(ctx.inboxDokuVocab()[k]),Array.from(d[k]));
  }
  assert.equal(s.plz.length,27614);
  assert.equal(s.plz[0],'01001');
  assert.equal(s.ort.length,10462);
  assert(s.ort.includes('Koblenz'));
  assert.equal(s.hausnummer.length,500);
  assert(s.sgb_leistung.includes('Bürgergeld'));
});

test('Bürovorgaben, auch absichtlich leere, gelten in Formular und Posteingang', async () => {
  const {ctx,calls,init} = app('online');
  await init();
  const field = (key,values=[]) => ({key,groups:[{label:'',items:values.map(value=>({value}))}]});
  ctx.__suggestionRegistry.adopt({fields:{
    sd_plz:field('sd_plz'),sd_ort:field('sd_ort',['Testort']),
    doku_type:field('doku_type'),doku_actor:field('doku_actor',['Testrolle'])
  }});
  await init();
  await ctx.inboxEnsureDokuVocab();
  ctx.__dokuEnsureSuggestionDefaults();
  assert.equal(ctx.inboxDokuVocab().type,null);
  assert.equal(ctx.__finComboData.doku_type.length,0);
  assert.equal(ctx.__stammdatenSuggestLeer.plz,true);
  assert.equal(ctx.__finComboData.sd_plz.length,0);
  assert.deepEqual(Array.from(ctx.inboxDokuVocab().actor),['Testrolle']);
  assert.deepEqual(Array.from(ctx.__stammdatenSuggestions.ort),['Testort']);
  assert.equal(ctx.__finComboData.ab_plz[0][1].length,27614);
  ctx.__suggestionRegistry.adopt({fields:{}});
  assert.equal(ctx.__dokuSuggestions.type.length,8);
  assert.equal(ctx.__dokuSuggestions.actor.length,46);
  assert.equal(ctx.__stammdatenSuggestions.plz.length,27614);
  assert.deepEqual(calls,[]);
});

test('Lokal bleiben eigene Excel-Werte und der Abgleich älterer Mappen vorhanden', async () => {
  const {ctx,init,warmup,timers} = app('local');
  for(const onLogin of warmup)onLogin();
  assert.equal(timers.filter(t=>t.delay===2500).length,1);
  ctx.parsedMasterArchive={
    sheets:[{name:'01 - Stammdaten',path:'stamm'},{name:'Daten',path:'werte'}],
    archive:{read:async()=>new TextEncoder().encode('<x14:dataValidations><x14:dataValidation><xm:f>Daten!$B$1:$B$1</xm:f><xm:sqref>A28</xm:sqref></x14:dataValidation></x14:dataValidations>')}
  };
  ctx.XLSX.sheet=async()=>{const rows=[['','Lokale Pflegestufe']];rows[319]=['Lokale Vorgangsart'];return rows;};
  await init();
  assert.deepEqual(Array.from(ctx.__stammdatenSuggestions.pflegegrad),['Lokale Pflegestufe']);
  assert.deepEqual(Array.from(ctx.__dokuSuggestions.type),['Lokale Vorgangsart']);
});
