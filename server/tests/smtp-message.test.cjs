'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { simpleParser } = require('mailparser');
const { smtpMessage } = require('../src/modules/mail/smtp-message');

const from = { name: 'Büro, Mitte', address: 'sender@example.org' };
const to = '"Müller, Dr. Lea" <lea@example.org>; Max <max@example.org>';

test('SMTP nimmt alle Adressen aus den Kopfzeilen und hält die Blindkopie privat', async () => {
  const content = Buffer.from([0, 1, 2, 255]);
  const { envelope, raw } = await smtpMessage({
    from, to, cc: 'team@example.org', bcc: 'private@example.org',
    subject: 'Anlage überprüfen', html: '<p>Erste Zeile</p><p>Zweite Zeile</p>',
    attachments: [{ filename: 'Prüfung.bin', content }]
  });
  assert.deepEqual(envelope, {
    from: from.address,
    to: ['lea@example.org', 'max@example.org', 'team@example.org', 'private@example.org']
  });
  const mail = await simpleParser(raw);
  assert.deepEqual(mail.to.value.map(entry => entry.address), envelope.to.slice(0, 2));
  assert.equal(mail.to.value[0].name, 'Müller, Dr. Lea');
  assert.equal(mail.cc.value[0].address, 'team@example.org');
  assert.equal(mail.bcc, undefined);
  assert.doesNotMatch(raw.toString(), /private@example.org/);
  assert.equal(mail.html.trim(), '<p>Erste Zeile</p><p>Zweite Zeile</p>');
  assert.equal(mail.attachments[0].filename, 'Prüfung.bin');
  assert.deepEqual(mail.attachments[0].content, content);
});

test('Mailparser erstellt aus einer reinen HTML-Nachricht eine lesbare Textfassung', async () => {
  const { raw } = await smtpMessage({ from, to, html: '<p>Erste Zeile</p><p>Zweite Zeile</p>' });
  const mail = await simpleParser(raw);
  assert.match(mail.text, /Erste Zeile\s+Zweite Zeile/);
});

test('SMTP lehnt fehlerhafte Absender und unvollständige Empfängerlisten vor dem Versand ab', async () => {
  await assert.rejects(smtpMessage({ from: 'Fehler', to }), /Absenderadresse/);
  await assert.rejects(smtpMessage({ from, to: '' }), /Empfängeradressen/);
  for (const field of ['to', 'cc', 'bcc']) {
    await assert.rejects(smtpMessage({ from, to, [field]: 'lea@example.org; Fehler' }), /Empfängeradressen/);
  }
});
