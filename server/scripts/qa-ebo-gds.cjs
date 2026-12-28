'use strict';

// Offline-Test für macOS. Ausführung und Quellen in docs/schnittstellen/ebo-xjustiz.md.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { unzipSync } = require('fflate');
const { buildXJustiz, parseXJustiz } = require('../src/modules/ebo/xjustiz');
const { unpack } = require('../src/modules/ebo/bundle');

const XSD_SHA = '64c706a90444e75957fe1a9f83c1b19ed02429720f30fdf64225487a4aee12d7';
const SCH_SHA = 'd9e438c31348d8166c192296f914fde1f8999ba07e3ea0db22c03f8f9152e17a';
const rules = ['SCH-GDS-0006', 'SCH-GDS-0010', 'SCH-GDS-0011'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function approvedZip(file, digest, label) {
  const fail = 'Unbekanntes ' + label + '-Paket. Bitte die dokumentierte Fassung unverändert verwenden.';
  if (fs.statSync(file).size > 2_000_000) throw Error(fail);
  const bytes = fs.readFileSync(file);
  if (sha(bytes) !== digest) throw Error(fail);
  return unzipSync(bytes);
}

function setup(temp, xsdZip, schZip) {
  const xsds = approvedZip(xsdZip, XSD_SHA, 'XSD');
  const schemas = approvedZip(schZip, SCH_SHA, 'Schematron');
  for (const [name, bytes] of Object.entries(xsds)) {
    if (name.endsWith('.xsd')) fs.writeFileSync(path.join(temp, path.basename(name)), bytes, {flag:'wx'});
  }
  const sch = path.join(temp, 'xjustiz.gds_1_4.sch');
  const xsd = path.join(temp, 'xjustiz_0005_nachrichten_3_2.xsd');
  const binary = path.join(temp, 'check-gds');
  fs.writeFileSync(sch, schemas['XJustiz-3_6_2_Schematron/xjustiz.gds_1_4.sch'], {flag:'wx'});
  const compile = spawnSync('/usr/bin/clang', ['-fobjc-arc', '-framework', 'Foundation',
    '-fmodules-cache-path=' + path.join(temp, 'modules'), path.join(__dirname, 'qa-ebo-gds.m'), '-o', binary],
    {env:{...process.env, TMPDIR:temp}, timeout:60_000, stdio:'inherit'});
  if (compile.status !== 0) throw Error('Für den Mac-Test werden die Xcode Command Line Tools benötigt.');

  return (label, input, expected = '') => {
    const meta = parseXJustiz(input);
    if (meta.version !== '3.6.2') throw Error('Der GDS-Test erwartet XJustiz 3.6.2.');
    const options = {input, encoding:'utf8', timeout:20_000};
    const schema = spawnSync('/usr/bin/xmllint', ['--nonet','--noout','--schema',xsd,'-'], options);
    if (schema.status !== 0) throw Error(label + ' ist nicht XSD-gültig.');
    const checks = spawnSync(binary, [sch], options);
    if (checks.status !== 0) throw Error(label + ' konnte nicht ausgewertet werden.');
    const output = rules.map(id => id + (id === expected ? ' 0' : ' 1')).join('\n');
    if (checks.stdout.trim() !== output) throw Error(label + ' hat ein unerwartetes GDS-Ergebnis.\n' + checks.stdout);
    console.log('OK · ' + label + (expected ? ' · nur ' + expected + ' beanstandet' : ' · XSD und alle drei GDS-Regeln bestanden'));
  };
}

function controls(check) {
  const sample = buildXJustiz({
    messageId:randomUUID(), createdAt:'2026-12-28T12:00:00Z', from:'Teststelle', to:'Testgericht',
    subject:'Gegenprobe', otherRef:'neu', files:['Test.pdf']
  });
  const test = (label, xml, failure) => check(label, Buffer.from(xml), failure);
  const secret = value => sample.replace('</tns:identifikation>',
    '</tns:identifikation><tns:auswahl_vertraulichkeit>' + value + '</tns:auswahl_vertraulichkeit>');
  test('Normalfall', sample);
  test('Metadaten ohne Prozessbezug', sample.replace('</tns:dokument>',
    '<tns:justizinterneDaten><tns:nurMetadaten>true</tns:nurMetadaten></tns:justizinterneDaten></tns:dokument>'), rules[0]);
  test('Geheimhaltungsgrad fehlt im Kopf', secret('<tns:geheimhaltung><tns:geheimhaltungsgrad listVersionID="1.0">' +
    '<code>VS-NfD</code></tns:geheimhaltungsgrad></tns:geheimhaltung>'), rules[1]);
  const confidential = secret('<tns:vertraulichZuBehandeln>1</tns:vertraulichZuBehandeln>');
  test('Vertraulichkeitsgrund fehlt', confidential, rules[2]);
  test('Vertraulichkeit mit Grund', confidential.replace('</tns:nachrichtenkopf>',
    '<tns:auswahl_vertraulichkeit><tns:vertraulichZuBehandelnGrund>Test</tns:vertraulichZuBehandelnGrund>' +
    '</tns:auswahl_vertraulichkeit></tns:nachrichtenkopf>'));
}

async function main() {
  const [xsdZip, schZip, packageFile] = process.argv.slice(2);
  if (process.platform !== 'darwin') throw Error('Dieser Offline-Test benötigt macOS mit Foundation.');
  if (!schZip || process.argv.length > 5) throw Error('Aufruf mit XSD.zip SCH.zip und optional Test.zip');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-gds-test-'));
  try {
    const check = setup(temp, xsdZip, schZip);
    controls(check);
    if (packageFile) {
      if (fs.statSync(packageFile).size > 300_000_000) throw Error('Das Testpaket ist zu groß.');
      const bytes = fs.readFileSync(packageFile);
      const files = await unpack([{name:'Test.zip', bytes}]);
      const xml = files.find(file => file.name === 'xjustiz_nachricht.xml');
      if (!xml) throw Error('Im Testpaket fehlt xjustiz_nachricht.xml.');
      check('Testpaket', xml.bytes);
      console.log('SHA-256 Testpaket ' + sha(bytes));
    }
  } finally {
    fs.rmSync(temp, {recursive:true, force:true});
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
