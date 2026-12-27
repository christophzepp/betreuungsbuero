'use strict';
// Entpackt nur beim Build die ausgelieferte leere Vorlage, niemals eine Fallakte.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseArgs } = require('node:util');
const { XMLParser } = require('fast-xml-parser');

function only(text, token) {
  const i = text.indexOf(token);
  if (i < 0 || text.lastIndexOf(token) !== i) throw Error('Einbaupunkt prüfen: ' + token);
  return i;
}

async function catalog(html) {
  // ZIP-Leser und Zellbereiche der lokalen Anwendung wiederverwenden.
  const source = html.slice(only(html, 'const XLSX={'), only(html, 'async function classifyWorkbook('));
  const bytes = fs.readFileSync(path.resolve(__dirname, '../assets/templates/Stammdaten_blank.xlsx'));
  const embedded = html.match(/stammdaten:\{name:'Stammdaten',b64:'([^']+)'/);
  if (!embedded || !bytes.equals(Buffer.from(embedded[1], 'base64'))) {
    throw Error('Stammdatenvorlagen des Servers und der App stimmen nicht überein.');
  }
  const archive = vm.runInNewContext(source + 'XLSX.open(buffer)', {
    buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    TextDecoder, Blob, Response, DecompressionStream
  });
  const parser = new XMLParser({ignoreAttributes:false, parseTagValue:false, trimValues:false});
  const read = async name => Buffer.from(await archive.read(name)).toString('utf8');
  const sheets = parser.parse(await read('xl/workbook.xml')).workbook.sheets.sheet;
  const rels = parser.parse(await read('xl/_rels/workbook.xml.rels')).Relationships.Relationship;
  function sheet(name) {
    const rid = sheets.find(s => s['@_name'] === name)?.['@_r:id'];
    const target = rels.find(r => r['@_Id'] === rid)?.['@_Target'];
    if (!target) throw Error('Tabellenblatt fehlt: ' + name);
    return read(path.posix.resolve('/xl', target).slice(1));
  }
  if (/<x14:dataValidations\b/.test(await sheet('01 - Stammdaten'))) {
    throw Error('Stammdaten enthalten neue Wertelisten. Vor dem Build mit den Softwarevorgaben abgleichen.');
  }
  const shared = parser.parse(await read('xl/sharedStrings.xml')).sst.si;
  const rows = parser.parse(await sheet('Daten')).worksheet.sheetData.row;
  const list = x => Array.isArray(x) ? x : x ? [x] : [];
  const text = s => s?.t?.['#text'] ?? s?.t ?? list(s?.r).map(run => text(run)).join('');
  const cells = new Map();
  for (const row of rows) for (const c of list(row.c)) {
    const val = c['@_t'] === 's' ? text(shared[c.v]) : c['@_t'] === 'inlineStr' ? text(c.is) : c.v;
    cells.set(c['@_r'], String(val ?? '').trim());
  }
  const result = {};
  for (const [, key, col, from, to] of html.matchAll(/\b(\w+):dokuExtractRangeV161\(rows,'([A-Z]+)',(\d+),(\d+)\)/g)) {
    const values = new Set();
    for (let i = Number(from); i <= Number(to); i++) {
      const v = cells.get(col + i);
      if (v) values.add(v);
    }
    if (!values.size || result[key]) throw Error('Leere oder doppelte Liste: ' + key);
    result[key] = [...values];
  }
  if (Object.keys(result).length !== 6) throw Error('Sechs Doku-Listen erwartet.');
  return result;
}

async function build(html) {
  const raw = fs.readFileSync(path.resolve(__dirname, '../frontend/online-suggestions.js'), 'utf8');
  const data = await catalog(html);
  const online = raw.replace('__DOKU_CATALOG__', () => JSON.stringify(data).replace(/</g,'\\u003c'));
  if (/<\/script/i.test(online)) throw Error('Ungültiger Skriptabschluss');
  new vm.Script(online);
  const changes = [];
  function replace(from, to, value) {
    const start = only(html, from);
    const end = html.indexOf(to, start + from.length);
    if (end < 0) throw Error('Fehlendes Ende: ' + to);
    changes.push({start, end, value});
  }
  function after(anchor, before, value) {
    replace(anchor, before, anchor + '\n' + value + '\n');
  }
  // Online keine (auch keine zuvor lokal geladene) Arbeitsmappe konsultieren.
  after('  async function stammdatenBuildSuggestions(){', '    try{', `    if(window.__appMode==='online'){
      // Softwarekatalog samt PLZ/Ort. Die Registry wendet danach ihre Büroauswahl an.
      const software=window.__stammdatenSuggestSoftware;
      if(software)window.__stammdatenSuggestions={...STAMMDATEN_SUGGEST_STATIC_V160,...software};
      stammdatenSyncFinCombo();
      return;
    }`);
  const marker = '  /* online-suggestions */';
  const doku = '  window.dokuBuildSuggestions=async function(){';
  replace(html.includes(marker) ? marker : doku, '    if(!parsedMasterArchive)return;',
    marker + '\n' + online + doku + "\n    if(window.__appMode==='online')return onlineDokuSuggestions();\n");
  after('  function dokuEnsureSuggestionDefaultsV161(){', '    const uniq=list=>',
    "    if(window.__appMode==='online')return window.__dokuSuggestions?.year?.length ? window.__dokuSuggestions : onlineDokuSuggestions();");
  const official = "    const d=(window.__appMode==='online'&&window.__onlineDokuDefaults)||window.__dokuSuggestions||{};";
  replace(html.includes(official) ? official : '    const d=window.__dokuSuggestions||{};', "    Object.keys(map).forEach(k=>register('doku_'", official+'\n');
  replace('async function inboxEnsureDokuVocab(){', '// D45: Auch der Fallbeginn', `async function inboxEnsureDokuVocab(){
  if(inboxDokuVocab().type)return;
  try{await window.dokuBuildSuggestions?.()}catch(_e){}
}
`);
  const warm = '/* online-suggestions: lokale Altvorlagen */';
  replace(html.includes(warm) ? warm : 'try{setTimeout(basisCacheV255,2500)}', 'function ergaenzeFehlendeBlaetterV255(entries){',
    warm + `
window.addEventListener?.('appLoginReady',()=>{
  if(window.__appMode==='local')setTimeout(()=>{if(window.__appMode==='local')basisCacheV255()},2500);
});
`);
  replace('window.__masterZusatzV255Api={', 'ergaenzeFehlendeBlaetterV255,', 'window.__masterZusatzV255Api={basisCacheV255,');
  // Die Datei enthält große Vorlagen. Nur einmal neu zusammensetzen.
  const parts = [];
  let pos = 0;
  for (const change of changes.sort((a,b) => a.start-b.start)) {
    if (pos > change.start) throw Error('Überschneidende Einbaupunkte');
    parts.push(html.slice(pos, change.start), change.value);
    pos = change.end;
  }
  return parts.join('') + html.slice(pos);
}

async function main() {
  const { values } = parseArgs({options:{html:{type:'string'},check:{type:'boolean'}}});
  const file = values.html || path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
  const before = fs.readFileSync(file, 'utf8');
  const after = await build(before);
  if (before === after) return;
  if (values.check) throw Error('Bitte die Online-Vorschläge neu einbetten.');
  if (fs.readFileSync(file, 'utf8') !== before) throw Error('HTML zwischenzeitlich geändert, bitte erneut starten.');
  fs.writeFileSync(file, after);
}
module.exports = {catalog, build};
if (require.main === module) main().catch(error=>{console.error(error);process.exitCode=1;});
