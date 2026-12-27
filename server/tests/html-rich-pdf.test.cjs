'use strict';
/* Echter Browserexport der vollständigen v0.7-HTML. Kein Produktivserver.
   PDF_QA_DIR=/tmp/pdf-qa PDF_QA_BROWSER=chromium node --test server/tests/html-rich-pdf.test.cjs
   Optional mit WebKit wiederholen. Die Dateien werden nur bei gesetztem Ziel geschrieben. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pdfjs = require('../assets/ocr/pdf.min.js');
pdfjs.GlobalWorkerOptions.workerSrc = require.resolve('../assets/ocr/pdf.worker.min.js');
const app = path.resolve(__dirname, '../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const browserName = process.env.PDF_QA_BROWSER || 'chromium';
const output = process.env.PDF_QA_DIR;

// Unabhängige Kontrolle der gespeicherten PDF-Bytes, einschließlich eingebetteter Schriften.
async function readPdf(bytes) {
  const doc = await pdfjs.getDocument({data: new Uint8Array(bytes), verbosity: 0}).promise;
  const items = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const text = await page.getTextContent();
      const ops = await page.getOperatorList();
      const strokes = [];
      ops.fnArray.forEach((op, index) => {
        if (op !== pdfjs.OPS.stroke || ops.fnArray[index - 1] !== pdfjs.OPS.constructPath) return;
        const [left, right, y1, y2] = ops.argsArray[index - 1][2] || [];
        if (left < right && y1 === y2) strokes.push({left, right, y: y1});
      });
      for (const t of text.items) {
        if (!t.str?.trim()) continue;
        items.push({page: p, text: t.str.trim(), x: t.transform[4], y: t.transform[5],
          width: t.width, size: t.height, font: page.commonObjs.get(t.fontName).name, strokes});
      }
    }
    const find = value => {
      const item = items.find(t => t.text === value);
      assert.ok(item, 'Text fehlt im PDF: ' + value);
      return item;
    };
    return {pages: doc.numPages, items, find, text: items.map(i => i.text).join(' ')};
  } finally { await doc.destroy(); }
}

function verifyBody(pdf) {
  const {find} = pdf;
  const start = find('Einstieg'), second = find('Folgezeile'), third = find('Drittzeile');
  const step = second.y - third.y;
  assert.ok(step >= 13 && step <= 20);
  assert.equal(start.y - second.y, 2 * step, 'eine vom Browser erzeugte Leerzeile');
  assert.equal(third.y - find('Viertzeile').y, 2 * step, 'zwei BR ergeben eine Leerzeile');
  const runs = ['Vorne', 'Fettdruck', 'Kursiv', 'Beides', 'Unterstrich', 'Gestrichen', 'Ende'].map(find);
  for (let i = 1; i < runs.length; i++) {
    assert.equal(runs[i].y, runs[0].y);
    assert.ok(runs[i].x >= runs[i - 1].x + runs[i - 1].width - 0.1, 'Überlappung bei ' + runs[i].text);
  }
  assert.match(runs[1].font, /Bold/);
  assert.match(runs[2].font, /Oblique/);
  assert.match(runs[3].font, /BoldOblique/);
  for (const [run, offset] of [[runs[4], -1.6], [runs[5], runs[5].size * 0.3]]) {
    assert.ok(run.strokes.some(s => Math.abs(s.left - run.x) < 0.1 &&
      Math.abs(s.right - run.x - run.width) < 0.1 && Math.abs(s.y - run.y - offset) < 0.1),
      'Linie auf erwarteter Höhe und Breite: ' + run.text);
  }
  assert.match(find('Maschine').font, /Courier/);
  assert.match(find('Serifen').font, /Times/);
  assert.ok(find('Überschrift').size > start.size);
  assert.ok(find('Einzug').x > start.x + 15);
  assert.ok(find('Rechts').x > start.x + 350);
  assert.equal(find('Mitte').y, find('Zentrum').y);
  assert.ok(find('Mitte').x > start.x + 140);
  for (const [prefix, text] of [['3.', 'Antrag'], ['4.', 'Anlage'], ['•', 'Unterpunkt']]) {
    const row = find(text);
    const marker = pdf.items.find(i => i.text === prefix && i.y === row.y && i.page === row.page);
    assert.ok(marker && marker.x + marker.width < row.x, 'Listenmarker ' + prefix);
  }
  assert.ok(find('Unterpunkt').x > find('Antrag').x);
  assert.equal(find('Anlage').x, find('Antrag').x);
  assert.ok(find('Endzelle').y < find('Startzelle').y);
}

test('v0.7 exportiert die Formate der Texteditoren in PDF', {timeout: 180000}, async t => {
  let engine;
  try {
    engine = require('playwright')[browserName];
    assert.ok(fs.existsSync(engine.executablePath()), 'Playwright-Browser fehlt: ' + browserName);
  } catch (error) {
    if (output || process.env.PDF_QA_BROWSER) throw error;
    return t.skip('Browserprüfung benötigt Playwright inklusive Chromium aus dem Hauptprojekt');
  }
  const browser = await engine.launch({headless: true});
  try {
    const page = await browser.newPage({serviceWorkers: 'block', locale: 'de-DE'});
    const url = 'http://pdf-qa.invalid/';
    await page.route('**/*', route => route.request().url() === url
      ? route.fulfill({contentType: 'text/html', body: fs.readFileSync(app)}) : route.abort());
    await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 90000});
    const editor = await page.evaluate(() => {
      Object.assign(OFFICE, {name: 'Musterbüro', address: 'Musterweg 1, 12345 Musterstadt',
        phone: '', email: '', iban: '', bank: '', bic: '', tax: ''});
      state.caseData = {person: {firstName: 'Eva', lastName: 'Testperson'}, care: {fileNumber: 'Musterakte'}};
      state.reports = {};
      const sample = 'Einstieg<div><br></div><div>Folgezeile</div><div>Drittzeile<br><br>Viertzeile</div>' +
        '<p>Vorne <strong>Fettdruck</strong> <em>Kursiv</em> <span style="font-weight:700;font-style:italic">Beides</span> ' +
        '<u>Unterstrich</u> <strike>Gestrichen</strike> Ende</p><h2>Überschrift</h2>' +
        '<div style="text-align:center">Mitte <b>Zentrum</b></div><div align="right">Rechts</div>' +
        '<div data-indent="2"><font face="Courier New">Maschine</font> <span style="font-family:Georgia">Serifen</span></div>' +
        '<blockquote>Einzug</blockquote><ol start="3"><li><b>Antrag</b><ul><li>Unterpunkt</li></ul></li><li>Anlage</li></ol>' +
        '<table><tr><th>Spalte</th><th>Inhalt</th></tr><tr><td>Wert</td><td>Startzelle<br>Folgezelle<br>Endzelle</td></tr></table>';
      const html = sanitizeRichHtml(sample);
      const data = fields => ({meta: {}, fields: Object.fromEntries(Object.entries(fields).map(([id, value]) => [id, {value}]))});
      state.reports.free_document = data({free_reference: 'Beispieltext', free_text: html});
      state.reports.letter_care_notice = data({letter_subject: 'Meldung', letter_body: html,
        letter_additions: '<p>Ergänzung <i>Nachtrag</i></p><p><br></p><p>Abschluss</p>'});
      state.reports.letter_bank_registration = data({letter_subject: 'Meldung',
        letter_body: '<p>Stichtag <b>XX.XX.XXXX</b></p>', letter_takeover_date: '2026-03-17',
        letter_additions: 'Vorab\r\n\r\n<Literal>\nNachher'});
      state.reports.buero_freidokument = data({bl_subject: 'Bürobetreff', bl_reference: 'Bürobezug',
        bl_recipient_name: 'Beispielstelle', bl_body: html});
      const notice = 'ErsterHinweis\n\nZweiterHinweis\n' + 'WeitererHinweis\n'.repeat(65) + 'LetzterHinweis';
      state.reports.care_application_zepp = data({caz_additional: notice});
      state.reports.care_change_zepp = data({ccz_change_reason: notice, ccz_additional: 'Zusatzhinweis'});
      state.ui.documentOptions ||= {};
      for (const id of ['care_application_zepp', 'care_change_zepp']) {
        getDocumentOptions(id); // Einmalige Migration der Unterschriftsvorgabe vor der Testauswahl.
        state.ui.documentOptions[id] = {signatureId: 'none', ownSignature: false};
      }
      window.qaPdf = async (id, mode) => {
        currentReport = id;
        const cfg = {subject: 'Begleitschreiben', body: 'Starttext\n\nZweittext\n' +
          Array.from({length: 95}, (_, i) => 'Zeile' + i).join('\n') + '\nEndtext', letterSignature: false};
        let bytes;
        if (mode === 'editor') {
          const container = document.getElementById('printArea') || document.body.appendChild(document.createElement('main'));
          container.id = 'printArea';
          container.innerHTML = renderRichTextControl({id: 'free_text'}, '');
          bindReportInputs();
          const field = container.querySelector('[data-richfield]');
          field.innerHTML = 'Eins<div><br></div><div>Zwei</div><p><font face="Times New Roman"><b><i>Beispiel</i></b></font></p>';
          const canvas = document.createElement('canvas');
          canvas.width = 75;
          canvas.height = 24;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#0a6149';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          field.insertAdjacentHTML('beforeend', '<img src="' + canvas.toDataURL('image/png') + '"><p>Drei</p>');
          field.dispatchEvent(new Event('input',{bubbles: true}));
          field.dispatchEvent(new Event('blur'));
          bytes = await freeDocumentCreateRichPdf(false);
        } else if (mode === 'letterhead' && id === 'free_document') bytes = await freeDocumentCreateRichPdf(true);
        else if (mode === 'letterhead') bytes = await createLetterheadPdf(cfg);
        else if (mode === 'plain') bytes = await createPlainLetterPdf(cfg);
        else if (mode === 'archive') {
          const data = {fields: {free_text: {value: '<div>Archivbeginn</div><div data-page-break="true"><br></div>' +
            '<p>Seitenwechsel</p><div>' + 'M'.repeat(220) + '</div>' +
            '<div>Absatz</div>'.repeat(70) + '<div>Archivende</div>'}}};
          bytes = await phase3ComponentBytes({type: 'archive', reportId: id, formStyle: 'letterhead', data}, cfg);
        } else bytes = await phase3ComponentBytes({type: 'current', reportId: id, formStyle: mode}, cfg);
        return new Promise(resolve => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob([bytes]));
        });
      };
      return {text: richPlainText(html), empty: sanitizeRichHtml('<div><br></div>'),
        cleaned: sanitizeRichHtml('<section><b onclick="test()" style="color:red;font-weight:bold">Test</b></section>')};
    });
    assert.match(editor.text, /^Einstieg\n\nFolgezeile\nDrittzeile\n\nViertzeile\n/);
    assert.equal(editor.empty, '');
    assert.doesNotMatch(editor.cleaned, /onclick|color|section/);
    async function render(id, mode) {
      const data = await page.evaluate(([id, mode]) => window.qaPdf(id, mode), [id, mode]);
      const bytes = Buffer.from(data, 'base64');
      if (output) {
        fs.mkdirSync(output, {recursive: true});
        fs.writeFileSync(path.join(output, id + '-' + mode + '.pdf'), bytes);
      }
      return readPdf(bytes);
    }
    for (const id of ['free_document', 'letter_care_notice', 'buero_freidokument']) {
      for (const mode of ['print', 'letterhead']) await t.test(id + ' ' + mode, async () => {
        const pdf = await render(id, mode);
        verifyBody(pdf);
        if (id === 'letter_care_notice') {
          assert.doesNotMatch(pdf.text, /; Az\.: Musterakte/);
          assert.match(pdf.find('Nachtrag').font, /Oblique/);
          assert.ok(pdf.find('Ergänzung').y - pdf.find('Abschluss').y >= 30);
        }
        if (id === 'buero_freidokument') {
          assert.match(pdf.text, /Beispielstelle/);
          assert.match(pdf.text, /Bürobetreff/);
          assert.match(pdf.text, /Bürobezug/);
          assert.doesNotMatch(pdf.text, /Testperson|Musterakte|Begleitschreiben|Starttext/);
        }
      });
    }
    for (const mode of ['print', 'letterhead']) await t.test('Klartextergänzung ' + mode, async () => {
      const pdf = await render('letter_bank_registration', mode);
      assert.ok(pdf.find('Vorab').y - pdf.find('<Literal>').y >= 26);
      assert.ok(pdf.find('<Literal>').y > pdf.find('Nachher').y);
      if (mode === 'letterhead') assert.match(pdf.find('17.03.2026').font, /Bold/);
    });
    await t.test('Manueller Seitenwechsel, langer Bezeichner und mehrseitiges Archiv', async () => {
      const pdf = await render('free_document', 'archive');
      assert.equal(pdf.find('Archivbeginn').page, 1);
      assert.equal(pdf.find('Seitenwechsel').page, 2);
      assert.ok(pdf.find('Archivende').page >= 3);
      const long = pdf.items.filter(i => /^M+$/.test(i.text));
      assert.equal(long.map(i => i.text).join('').length, 220);
      assert.ok(long.every(i => i.x >= 80 && i.x + i.width <= 518.1 && i.y >= 88));
      assert.equal(pdf.items.filter(i => i.text === 'Absatz').length, 70);
      assert.equal(await page.evaluate(() => state.reports.free_document.fields.free_text.value.startsWith('Einstieg')), true);
    });
    for (const mode of ['plain', 'letterhead']) await t.test('Langes Anschreiben ' + mode, async () => {
      const pdf = await render('annual_assets', mode);
      assert.ok(pdf.find('Starttext').y - pdf.find('Zweittext').y >= 30);
      assert.equal(pdf.items.filter(t => /^Zeile\d+$/.test(t.text)).length, 95);
      assert.ok(pdf.find('Endtext').page >= 3);
      assert.match(pdf.text, /Endtext Mit freundlichen Grüßen/);
    });
    for (const id of ['care_application_zepp', 'care_change_zepp']) await t.test('Lange Angaben ' + id, async () => {
      const pdf = await render(id, 'letterhead');
      // Die PDF darf den Feldtitel und die erste Zeile als einen Textlauf ausgeben.
      const first = pdf.items.find(i => /^(?:Ergänzende Hinweise: )?ErsterHinweis$/.test(i.text));
      assert.ok(first && first.y - pdf.find('ZweiterHinweis').y >= 30);
      if (id === 'care_application_zepp') assert.match(pdf.text, /Ergänzende Hinweise: ErsterHinweis/);
      assert.equal(pdf.items.filter(t => t.text === 'WeitererHinweis').length, 65);
      assert.ok(pdf.find('LetzterHinweis').page >= 2);
      assert.ok(pdf.items.filter(t => t.text.includes('Hinweis')).every(i => i.y >= 88));
      if (id === 'care_change_zepp') assert.match(pdf.text, /Zusatzhinweis/);
      assert.match(pdf.text, /Mit freundlichen Grüßen/);
    });
    await t.test('Eingabe, Verlassen des Editors, eingebettetes Bild und kombinierte Serifenschrift', async () => {
      const pdf = await render('free_document', 'editor');
      assert.ok(pdf.find('Eins').y - pdf.find('Zwei').y >= 30);
      assert.match(pdf.find('Beispiel').font, /Times-BoldItalic/);
      assert.ok(pdf.find('Beispiel').y - pdf.find('Drei').y >= 45);
      const saved = await page.evaluate(() => state.reports.free_document.fields.free_text.value);
      assert.match(saved, /Eins<div><br><\/div><div>Zwei/);
      assert.match(saved, /data:image\/png/);
    });
  } finally { await browser.close(); }
});
