'use strict';
// Maintainer step. The server never submits a search term to XRepository.
// Usage: node server/scripts/ebo-courts.cjs <genericode-3.7.xml> <genericode-3.8.xml>
const {XMLParser} = require('fast-xml-parser');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

function entries(filename, version) {
  const xml = fs.readFileSync(filename, 'utf8');
  assert.ok(xml.includes('urn:xoev-de:xjustiz:codeliste:gds.gerichte_'+version));
  const rows = new XMLParser({ignoreAttributes:false,parseTagValue:false,removeNSPrefix:true})
    .parse(xml).CodeList.SimpleCodeList.Row;
  const courts = {};
  for (const row of rows) {
    const {code,wert} = Object.fromEntries(row.Value.map(x=>[x['@_ColumnRef'],x.SimpleValue]));
    if (!/^Amtsgericht /u.test(wert) || /Grundbuch|Register|Mahnabteilung|Mahngericht|Mahnverfahren|Insolvenzgericht|Strafsachen|Vollstreckungsgericht/i.test(wert)) continue;
    assert.ok(/^[A-Z0-9]+$/.test(code) && !courts[code]);
    courts[code] = wert;
  }
  assert.ok(Object.keys(courts).length>600 && courts.R3201==='Amtsgericht Bonn');
  return courts;
}
const current=entries(process.argv[2],'3.7'), next=entries(process.argv[3],'3.8');
const delta={};
for(const id of new Set([...Object.keys(current),...Object.keys(next)])) {
  if(current[id]!==next[id]) delta[id]=next[id]||null;
}
fs.writeFileSync(path.join(__dirname,'../src/modules/ebo/courts.json'),JSON.stringify({'3.7':current,'3.8-delta':delta},null,2)+'\n');
