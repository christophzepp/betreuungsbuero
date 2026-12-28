'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { buildXJustiz, parseXJustiz } = require('../src/modules/ebo/xjustiz');

const data = {
  messageId: '01234567-89ab-cdef-8012-3456789abcde',
  createdAt: '2026-12-28T17:00:00.000Z',
  from: 'Büro Müller & Team', fromSafeId: 'DE.Test.Absender', to: 'Amtsgericht Bonn',
  toSafeId: 'DE.Test.Empfaenger', toCourtCode: 'R3201',
  ownRef: '000123', otherRef: '12 XVII 4/26', subject: 'Betreuung <Test> & Rückfrage',
  files: ['Anschreiben.pdf', 'Anlage_Änderung-01.PDF'], documentClasses: ['015', '001']
};
const build = overrides => buildXJustiz({ ...data, ...overrides });
const read = xml => parseXJustiz(Buffer.from(xml));
const bad = { code: 'EBO_XJUSTIZ_INVALID', status: 400 };

test('eBO erstellt GDS 0005005 und liest Kopf, Instanz und Dateireihenfolge', () => {
  const xml = build();
  assert.match(xml, /tns:nachricht\.gds\.uebermittlungSchriftgutobjekte\.0005005 /);
  assert.match(xml, /<tns:sachgebiet listVersionID="2.6">\s*<code>004<\/code>/);
  assert.match(xml, /<tns:gericht listVersionID="3.7">\s*<code>R3201<\/code>/);
  assert.match(xml, /<tns:dokumentklasse listVersionID="1.4">\s*<code>015<\/code>/);
  assert.match(xml, /Betreuung &lt;Test&gt; &amp; Rückfrage/);
  assert.doesNotMatch(xml, /DE.Test.Absender|xjustiz_nachricht.xml/);
  assert.equal(new Set([...xml.matchAll(/<tns:id>([^<]+)<\/tns:id>/g)].map(m => m[1])).size, 2);
  assert.deepEqual(read(xml), {
    messageId: data.messageId, from: data.from, fromCourtCode: '', fromSafeId: '',
    to: data.to, toSafeId: data.toSafeId, toCourtCode: 'R3201',
    ownRef: data.ownRef, otherRef: data.otherRef, subject: data.subject,
    files: data.files, version: '3.6.2', eebRequested: false, documentClasses: data.documentClasses,
    subjectArea: '004', priority: '', confidentialReason: '', replyTo: ''
  });
});

test('Priorität, vertraulicher Adressat und Bezug bleiben beim Import erhalten', () => {
  const replyTo='00000000-0000-4000-8000-000000000001';
  const xml=build({priority:'020', confidentialReason:'Nur an A & B',replyTo});
  assert.match(xml, /sendungsprioritaet listVersionID="1.2"/);
  const meta=read(xml);
  assert.equal(meta.priority,'020');
  assert.equal(meta.confidentialReason,'Nur an A & B');
  assert.equal(meta.replyTo,replyTo);
  assert.throws(()=>build({priority:'999'}),bad);
  assert.throws(()=>build({confidentialReason:'Zeilen\numbruch'}),bad);
});

test('Berliner Stichtage für Codeliste und 4.0.0, verfahrenseinleitende und unbekannte Aktenzeichen', () => {
  const december = build({ createdAt: '2026-12-30T23:00:00Z' });
  assert.match(december, /tns:gericht listVersionID="3.8"/);
  assert.equal(read(build({ toCourtCode: 'B1204' })).to, 'Amtsgericht Freiburg');
  assert.equal(read(december.replaceAll('R3201', 'B1204')).to, 'Amtsgericht Freiburg i. Br.');
  assert.equal(read(build({ createdAt: '2027-04-29T21:59:59Z' })).version, '3.6.2');
  for (const otherRef of ['neu', 'unbekannt', '']) {
    const xml = build({ createdAt: '2027-04-29T22:00:00Z', toCourtCode: '', to: 'Behörde', otherRef });
    const parsed = read(xml);
    assert.ok(xml.includes('<tns:aktenzeichen.' + (otherRef || 'unbekannt') + '>true'));
    assert.equal(parsed.otherRef, otherRef || 'unbekannt');
    assert.equal(parsed.to, 'Behörde');
    assert.equal(parsed.version, '4.0.0');
    assert.equal(parsed.toSafeId, data.toSafeId);
  }
});

test('Vor 3.6.2 werden die alten Kopf-Elemente gelesen. eEB an einem Dokument in einer Teilakte', () => {
  const parsed = read(`<nachricht.gds.uebermittlungSchriftgutobjekte.0005005 xmlns="http://www.xjustiz.de">
    <nachrichtenkopf xjustizVersion="3.5.1">
      <aktenzeichen.absender>04</aktenzeichen.absender>
      <aktenzeichen.empfaenger>0001</aktenzeichen.empfaenger>
      <auswahl_absender><absender.gericht listVersionID="3.7"><code xmlns="">R3201</code></absender.gericht></auswahl_absender>
      <auswahl_empfaenger><empfaenger.sonstige>B&#252;ro Beispiel</empfaenger.sonstige></auswahl_empfaenger>
      <eigeneNachrichtenID>${data.messageId}</eigeneNachrichtenID>
    </nachrichtenkopf>
    <grunddaten/>
    <schriftgutobjekte><akte><xjustiz.fachspezifischeDaten><inhalt>
      <teilakte><xjustiz.fachspezifischeDaten><inhalt><dokument>
        <xjustiz.fachspezifischeDaten>
          <anzeigename>Beschluss</anzeigename>
          <datei><dateiname>Beschluss.pdf</dateiname></datei>
          <datei><dateiname>Beschluss.pdf.pkcs7</dateiname></datei>
          <ruecksendungEEB.erforderlich>1</ruecksendungEEB.erforderlich>
        </xjustiz.fachspezifischeDaten>
      </dokument></inhalt></xjustiz.fachspezifischeDaten></teilakte>
    </inhalt></xjustiz.fachspezifischeDaten></akte></schriftgutobjekte>
  </nachricht.gds.uebermittlungSchriftgutobjekte.0005005>`);
  assert.equal(parsed.version, '3.5.1');
  assert.equal(parsed.messageId, data.messageId);
  assert.equal(parsed.ownRef, '04');
  assert.equal(parsed.otherRef, '0001');
  assert.equal(parsed.from, 'Amtsgericht Bonn');
  assert.equal(parsed.fromCourtCode, 'R3201');
  assert.equal(parsed.to, 'Büro Beispiel');
  assert.equal(parsed.subject, 'Beschluss');
  assert.equal(parsed.eebRequested, true);
  assert.deepEqual(parsed.files, ['Beschluss.pdf', 'Beschluss.pdf.pkcs7']);
});

test('Nur eindeutig referenzierte SAFE-IDs und XJustiz-Elemente werden berücksichtigt', () => {
  const xml = build().replace('xmlns:tns=', 'xmlns:andere="urn:test" xmlns:tns=')
    .replace('<tns:absender>', '<andere:absender><andere:aktenzeichen>fremd</andere:aktenzeichen></andere:absender><tns:absender>')
    .replace('</tns:informationen>', `<tns:auswahl_verweisGrunddaten>
       <tns:ref.rollennummer><tns:ref.rollennummer>42</tns:ref.rollennummer></tns:ref.rollennummer>
     </tns:auswahl_verweisGrunddaten></tns:informationen>`)
    .replace('</tns:verfahrensdaten>', `<tns:beteiligung>
       <tns:rolle><tns:rollennummer>42</tns:rollennummer></tns:rolle>
       <tns:beteiligter><tns:auswahl_beteiligter><tns:organisation>
         <tns:telekommunikation><tns:telekommunikationsart><code>008</code></tns:telekommunikationsart>
           <tns:verbindung>DE.Test.Absender</tns:verbindung></tns:telekommunikation>
       </tns:organisation></tns:auswahl_beteiligter></tns:beteiligter>
     </tns:beteiligung></tns:verfahrensdaten>`);
  assert.equal(read(xml).ownRef, data.ownRef);
  assert.equal(read(xml).fromSafeId, data.fromSafeId);
  assert.equal(read(xml.replace('>42<', '>77<')).fromSafeId, '');
  assert.equal(read(xml.replace('<code>008</code>', '<code>001</code>')).toSafeId, '');
});

test('Ungültige XML-Strukturen und unsichere Dateiverweise werden ohne Inhaltswiedergabe abgewiesen', () => {
  const xml = build();
  for (const value of [
    '<nachricht.test.0005005/>', xml + xml, xml.slice(0, -20), xml.replace('http://www.xjustiz.de', 'urn:test'),
    xml.replace('<tns:absender>', '<tns:absender/><tns:absender>'),
    xml.replace('<tns:auswahl_aktenzeichen>', '<tns:auswahl_aktenzeichen><tns:aktenzeichen.neu>true</tns:aktenzeichen.neu>'),
    xml.replace('<tns:gericht ', '<tns:sonstige>Vertraulich</tns:sonstige><tns:gericht '),
    xml.replace('<tns:grunddaten>', '<tns:grunddaten>' + '<tns:a>'.repeat(60) + '</tns:a>'.repeat(60)),
    xml.replace('Anschreiben.pdf', '../Vertraulich.pdf'),
    xml.replace('Anschreiben.pdf', 'Vertraulich&#47;A.pdf'),
    '<!DOCTYPE test [<!ENTITY x SYSTEM "file:///Vertraulich">]>' + xml,
    Buffer.from([255]), Buffer.alloc(2 * 1024 * 1024 + 1)
  ]) {
    assert.throws(() => read(value), err => err.code === bad.code && !err.message.includes('Vertraulich'));
  }
});

test('Unklare oder ungeeignete Ausgangsdaten werden vor der Paketbildung abgewiesen', () => {
  for (const input of [
    { from: '' }, { from: 'Firma\nA' }, { messageId: 'ungueltig' }, { createdAt: 'ungültig' },
    { subject: '✉' }, { subjectArea: '999' }, { toCourtCode: 'abc' }, { documentClasses: ['002'] },
    { files: [] }, { files: ['Beleg 1.pdf'] }, { files: ['Beleg.1.pdf'] }, { files: ['../Beleg.pdf'] },
    { files: ['Beleg.pdf', 'BELEG.PDF'] }, { files: ['A'.repeat(87) + '.pdf'] }
  ]) assert.throws(() => build(input), bad);
  assert.equal(read(build({ files: ['A'.repeat(86) + '.pdf'] })).files[0].length, 90);
});

// Optional die offiziellen, entpackten Schemata offline nachprüfen. Die
// Umgebungsvariablen zeigen jeweils auf xjustiz_0005_nachrichten_*.xsd.
for (const [year, key] of [[2026, 'EBO_XSD_362'], [2027, 'EBO_XSD_400']]) {
  const xsd = process.env[key];
  if (!xsd) continue;
  test('XJustiz gegen amtliche XSD prüfen (' + key + ')', () => {
    for (const toCourtCode of ['R3201', '']) {
      const input = build({
        createdAt: year + '-05-01T00:00:00Z', toCourtCode, otherRef: toCourtCode ? 'neu' : 'unbekannt',
        replyTo: '00000000-0000-4000-8000-000000000001', priority:'001', confidentialReason:'Nur zu Händen des Empfängers'
      });
      const result = spawnSync('xmllint', ['--nonet', '--noout', '--schema', xsd, '-'], { input, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
    }
  });
}

const { normalizeExtras, formatXJustizSubject, numberAttachments } = require('../src/modules/ebo/xjustiz');
const extras = {
  participants: [{ firstName: 'Test', lastName: 'Prüf-Fall' }, { organization: 'Stelle A & B' }, { lastName: 'Muster' }],
  relatedCases: [{ authority: 'Teststelle', reference: 'T 001' }, { courtCode: 'R3201', reference: 'Z 002' }],
  eventCodes: ['016', '029']
};
const historical = 'xjustiz_nachricht_' + data.messageId + '.xml';

test('Anlage 5.1 mit mehreren Instanzen und Beteiligten sowie Betreff aus drei Quellen', () => {
  const xml = build(extras);
  const meta = read(xml);
  assert.deepEqual(normalizeExtras(meta), extras);
  assert.equal(formatXJustizSubject(meta), 'Betreuungssachen · Antrag · Ergänzende Unterlage · ' + data.subject);
  assert.equal(formatXJustizSubject({subjectArea:'888',eventCodes:['999']}), 'Sachgebiet 888 · Ereignis 999');
  assert.match(xml, /ereignis listVersionID="1.14"/);
  assert.match(build({ createdAt: '2027-01-04T23:00:00Z', eventCodes: ['346'] }), /ereignis listVersionID="1.15"/);
  assert.throws(() => build({ eventCodes: ['346'] }), bad);
  const reordered = xml.replace(/(<tns:instanzdaten>[\s\S]*?<\/tns:instanzdaten>)(\s*<tns:instanzdaten>[\s\S]*?<\/tns:instanzdaten>)/, '$2$1');
  assert.deepEqual(read(reordered), meta);
  assert.match(xml, /<tns:aktenzeichen.freitext>12 XVII 4\/26<\/tns:aktenzeichen.freitext>/);
});

test('Grenzen und eindeutige Auswahl der Zusatzangaben', () => {
  for (const invalid of [
    {participants: [null]}, {participants: [{firstName: 'Test'}]}, {participants: [{lastName: '123'}]},
    {participants: [{organization: 'X', lastName: 'Test'}]}, {participants: Array(101).fill({lastName:'Test'})},
    {relatedCases: [{}]}, {relatedCases:[{reference:'A', authority:'B', courtCode:'R3201'}]},
    {relatedCases: [{reference:'A', authority:'B'.repeat(256)}]}, {relatedCases:Array(51).fill(extras.relatedCases[0])},
    {eventCodes: [1]}, {eventCodes: ['001','001']}, {eventCodes:['000']}, {eventCodes: ['348']},
    {eventCodes:Array.from({ length:11 }, (_, i) => String(100+i))}
  ]) assert.throws(() => normalizeExtras(invalid), bad);
  assert.deepEqual(normalizeExtras({}), { participants: [], relatedCases: [], eventCodes: [] });
});

test('Basisnachricht nur auf ausdrückliche Auswahl ohne Schriftgut', () => {
  const basis = { messageType: '0005006', files: [], documentClasses: [] };
  const xml = build(basis);
  assert.match(xml, /nachricht.gds.basisnachricht.0005006/);
  assert.doesNotMatch(xml, /schriftgutobjekte/);
  assert.deepEqual(read(xml).files, []);
  assert.equal(read(xml).messageType, '0005006');
  assert.throws(() => build({ messageType:'0005006' }), bad);
  assert.throws(() => build({ messageType:'0005007' }), bad);
  assert.throws(() => read(xml.replace('</tns:grunddaten>', '</tns:grunddaten><tns:schriftgutobjekte/>')), bad);
});

test('Nummerierung, Signaturzuordnung und alte XJustiz-Datei mit UUID', () => {
  const long = 'Ä'.repeat(80) + '.pdf';
  const names = [long, long + '.pkcs7', 'Grüße_01.TIFF', historical];
  const numbered = numberAttachments(names);
  assert.equal(numbered[1], numbered[0] + '.pkcs7');
  assert.equal(numbered[1].length, 90);
  assert.equal(numbered[2], '02_Grüße_01.TIFF');
  assert.equal(numbered[3], historical);
  assert.deepEqual(numberAttachments(numbered), numbered);
  const xml = build({ files: numbered });
  assert.match(xml, /<code>003<\/code>/);
  assert.ok(xml.includes('<tns:dateiname.bezugsdatei>' + numbered[0] + '</tns:dateiname.bezugsdatei>'));
  assert.deepEqual(read(xml).files, numbered);
  for (const files of [['a.pdf.p7s'], ['a.pdf','A.pdf.pkcs7'], ['xjustiz_nachricht.xml'], ['xjustiz_nachricht_123.xml'],
    ['a.b.pdf.p7s'], ['a.pdf','a.pdf.p7s','A.PDF.P7S'], ['a.pdf.pkcs7.p7s','a.pdf.pkcs7']]) {
    assert.throws(() => build({files}), bad);
  }
});

test('Positionen im übergeordneten Container bestimmen die Reihenfolge im Prüfvermerk', () => {
  const xml = build().replace(/(<tns:dokument>[\s\S]*?<\/tns:dokument>)(\s*<tns:dokument>[\s\S]*?<\/tns:dokument>)/, '$2$1');
  assert.deepEqual(read(xml).files, data.files);
  assert.deepEqual(read(xml).documentClasses, data.documentClasses);
  assert.deepEqual(read(xml.replace('>2</tns:nummerIm', '>1</tns:nummerIm')).files, [...data.files].reverse());
});

test('1000 Anlagen und ein historischer Eingang über 2 MiB, lokale Parsergrenze 8 MiB', () => {
  const files = numberAttachments(Array.from({ length: 1000 }, (_, i) => 'Anlage_' + i + '.pdf'));
  const xml = build({files});
  assert.deepEqual(read(xml.replace('</tns:grunddaten>', ' '.repeat(2 * 1024 * 1024) + '</tns:grunddaten>')).files, files);
  assert.throws(() => build({ files: [...files, 'extra.pdf'] }), bad);
  assert.throws(() => read(Buffer.alloc(8 * 1024 * 1024 + 1)), bad);
});

for (const [createdAt, key] of [['2026-12-28T15:00:00Z', 'EBO_XSD_362'], ['2027-04-30T00:00:00Z', 'EBO_XSD_400']]) {
  const xsd = process.env[key];
  if (!xsd) continue;
  test('Anlage 5.1, Signaturbezug, Vorgängerdatensatz und Basisnachricht gegen ' + key, () => {
    for (const variants of [
      { files: ['01_Antrag.pdf', '01_Antrag.pdf.pkcs7', '02_Bild.tif', historical] },
      { messageType: '0005006', files: [], documentClasses: [], otherRef: 'unbekannt', toCourtCode: '' }
    ]) {
      const input = build({ createdAt, ...extras, ...variants, priority:'020', confidentialReason:'Persönlich' });
      const result = spawnSync('xmllint', ['--nonet','--noout','--schema',xsd,'-'], {input,encoding:'utf8'});
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(normalizeExtras(read(input)), extras);
    }
  });
}

test('Historische Mehrfachangaben zu Aktenzeichen und Verfahrensgegenständen, Vertraulichkeit 3.5.1', () => {
  const xml = `<nachricht.gds.uebermittlungSchriftgutobjekte.0005005 xmlns="http://www.xjustiz.de">
    <nachrichtenkopf xjustizVersion="3.5.1">
      <aktenzeichen.absender>A</aktenzeichen.absender><aktenzeichen.absender>B</aktenzeichen.absender>
      <auswahl_absender><absender.sonstige>Test</absender.sonstige></auswahl_absender>
      <auswahl_empfaenger><empfaenger.sonstige>Behörde</empfaenger.sonstige></auswahl_empfaenger>
      <ereignis><code xmlns="">016</code></ereignis>
      <sendungsprioritaet><code xmlns="">001</code></sendungsprioritaet>
      <vertraulichkeit><vertraulichkeitsstufe><code xmlns="">001</code></vertraulichkeitsstufe>
        <vertraulichkeitsgrund>Persönlich</vertraulichkeitsgrund></vertraulichkeit>
    </nachrichtenkopf>
    <grunddaten><verfahrensdaten><instanzdaten>
      <verfahrensgegenstand><gegenstand>Erster</gegenstand></verfahrensgegenstand>
      <verfahrensgegenstand><gegenstand>Zweiter</gegenstand></verfahrensgegenstand>
    </instanzdaten></verfahrensdaten></grunddaten>
    <schriftgutobjekte/>
  </nachricht.gds.uebermittlungSchriftgutobjekte.0005005>`;
  const meta = read(xml);
  assert.equal(meta.ownRef, 'A, B');
  assert.equal(meta.priority, '001');
  assert.equal(meta.confidentialReason, 'Persönlich');
  assert.equal(formatXJustizSubject(meta), 'Antrag · Erster · Zweiter');
  assert.equal(read(xml.replace('3.5.1','3.2.1')).subject, meta.subject);
});

test('XJustiz 4.0 nimmt auch verzeichnete Ansichts-PDF auf', () => {
  const xml = build({ createdAt: '2027-04-30T12:00:00Z', files:['Ansicht.pdf'] });
  const result = read(xml.replaceAll('tns:dokument>', 'tns:ansichtsPDF>'));
  assert.deepEqual(result.files, ['Ansicht.pdf']);
});

test('Für einen Signaturzusatz schon vor dem XML-Export Platz reservieren', () => {
  const name = 'Z'.repeat(86) + '.pdf';
  const names = [name, name + '.pkcs7'];
  const finalNames = numberAttachments(names);
  assert.throws(() => build({files:names}), bad);
  assert.equal(finalNames[1].length, 90);
  assert.equal(finalNames[1], finalNames[0] + '.pkcs7');
  assert.deepEqual(read(build({files:finalNames})).files, finalNames);
});
