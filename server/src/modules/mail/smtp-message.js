'use strict';

const MailComposer = require('nodemailer/lib/mail-composer');

// Nodemailer 11 meldet ungültige Einträge separat. Vor dem Versand abbrechen,
// damit eine unvollständige Empfängerliste nicht als Erfolg verbucht wird.
// Kopfzeilen und SMTP-Umschlag nutzen denselben Parser, auch bei Kommas in Namen.
async function smtpMessage(options) {
  const message = new MailComposer({
    ...options,
    disableFileAccess: true,
    disableUrlAccess: true
  }).compile();
  const envelope = message.getEnvelope();
  const refused = message.getRefusedAddresses();
  if (!envelope.from || refused.from) {
    throw new Error('Bitte die Absenderadresse des Postfachs prüfen.');
  }
  if (!envelope.to.length || refused.to.length) {
    throw new Error('Bitte die Empfängeradressen in An, Cc und Bcc prüfen.');
  }
  return { envelope, raw: await message.build() };
}

module.exports = { smtpMessage };
