'use strict';

// Synthetische eEB-Eingänge. Kein Start des Servers und kein Netzwerkzugriff.
// Die exportierte Browserprobe setzt einen geöffneten, isolierten Testdialog voraus.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {PDFDocument} = require('@cantoo/pdf-lib');
const {buildXJustiz, parseXJustiz} = require('../src/modules/ebo/xjustiz');
const {pack, unpack} = require('../src/modules/ebo/bundle');

async function fixtures() {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Synthetische eEB-Anforderung. Keine gerichtliche Zustellung.');
  const document = {name:'Testbeschluss.pdf', bytes:Buffer.from(await pdf.save())};
  const date = '2026-04-30';
  return [true, false].map(complete => {
    const messageId = randomUUID();
    const xml = buildXJustiz({
      messageId, createdAt:date + 'T09:00:00Z', from:'Amtsgericht Bonn', to:'Betreuungsbüro Beispiel',
      ownRef:'TEST XVII 1/26', otherRef:'Testakte', files:[document.name], documentClasses:['007'],
      subject:complete ? 'Testzustellung mit eEB' : 'Testzustellung mit fehlender Anlage'
    }).replace('<tns:sonstige>Amtsgericht Bonn</tns:sonstige>',
      '<tns:gericht listVersionID="3.7"><code>R3201</code></tns:gericht>')
      .replace('</tns:datei>','</tns:datei><tns:ruecksendungEEB.erforderlich>true</tns:ruecksendungEEB.erforderlich>');
    const file = {name:'xjustiz_nachricht.xml', bytes:Buffer.from(xml)};
    assert.deepEqual(parseXJustiz(file.bytes).eebFiles,[document.name]);
    return {complete, date, messageId, name:complete?'eEB-Anforderung.zip':'eEB-Unvollstaendig.zip',
      bytes:pack(complete ? [file,document] : [file])};
  });
}

async function runEebFlow(page, folder) {
  const dialog = page.locator('dialog.ebo[open]');
  const action = key => dialog.locator('[data-do="' + key + '"]').first();
  const field = name => dialog.locator('[name="' + name + '"]');
  async function ready() {
    await page.locator('dialog.ebo[open]:not([aria-busy])').waitFor({state:'attached'});
    const error = dialog.locator('.eb-error:visible');
    if (await error.count()) throw Error(await error.innerText());
  }
  async function click(key) {
    await action(key).click();
    await ready();
  }
  for (const sample of await fixtures()) {
    await click('upload');
    await dialog.locator('[data-upload="incoming"]').setInputFiles({
      name:sample.name, mimeType:'application/zip', buffer:sample.bytes
    });
    await action('eeb-open').waitFor();
    await ready();
    await click('eeb-open');
    assert.equal(await action('eeb-positive').count(),sample.complete ? 1 : 0);
    await click(sample.complete ? 'eeb-positive' : 'eeb-negative');
    if (sample.complete) {
      assert.equal(await field('eebDate').inputValue(), '');
      await field('eebDate').fill(sample.date);
    } else {
      await field('eebCode').selectOption('2');
      assert.equal(await dialog.locator('#eb-eeb-reason').textContent(),'Inhalt der Sendung unklar oder unvollständig');
      await field('eebReason').fill('Testanlage fehlt');
    }
    assert.equal(await field('eebConfirm').isChecked(),false);
    await field('eebConfirm').check();
    const tag = sample.complete ? 'eeb-positiv' : 'eeb-negativ';
    if (folder) await page.screenshot({path:path.join(folder,tag + '.png')});
    await click('eeb-save');
    await action('eeb-source').waitFor();
    const waiting = page.waitForEvent('download');
    await click('package');
    const download = await waiting;
    const bytes = fs.readFileSync(await download.path());
    const files = await unpack([{name:'Antwort.zip',bytes}]);
    assert.deepEqual(files.map(f=>f.name),['xjustiz_nachricht.xml','Antwort.zip']);
    const meta = parseXJustiz(files[0].bytes);
    assert.equal(meta.messageType,'2200007');
    assert.equal(meta.replyTo,sample.messageId);
    if (sample.complete) assert.equal(meta.eeb.receivedOn,sample.date);
    else assert.equal(meta.eeb.reasonCode,'2');
    if (folder) fs.writeFileSync(path.join(folder,tag + '.zip'),bytes);
    await click('eeb-source');
    assert.equal(await action('eeb-open').count(),0);
    await click('eeb-answer');
    await action('eeb-source').waitFor();
    console.log('OK · ' + tag + ' vorbereitet und ZIP-Bezug geprüft');
  }
}

if (require.main === module) {
  const folder = process.argv[2];
  if (!folder) throw Error('Bitte einen Zielordner für die synthetischen Testpakete angeben.');
  fs.mkdirSync(folder,{recursive:true});
  fixtures().then(samples => {
    for (const sample of samples) {
      fs.writeFileSync(path.join(folder,sample.name),sample.bytes,{flag:'wx'});
      console.log('Erstellt · ' + sample.name);
    }
  }).catch(error => {console.error(error.message);process.exitCode=1;});
}

module.exports = {fixtures, runEebFlow};
