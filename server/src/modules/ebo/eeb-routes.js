'use strict';

const store = require('./store');
const { check, hash } = require('./exchange');
const { requestData, prepareEeb } = require('./eeb');

function context(actor, id, body) {
  actor.rights('sendMail');
  const source = store.get(actor, id, body);
  actor.caseCheck(source.caseId, true);
  // Teilimport und vollständiger Import derselben XJustiz-ID erhalten
  // gemeinsam höchstens eine festgeschriebene Antwort je Postfachnutzer.
  const dedup = hash('eeb-reply:' + String(source.messageId).toLowerCase());
  check(!store.existing(actor, dedup), 'Für diese Anforderung wurde bereits eine Antwort vorbereitet.', 409);
  return {source, dedup, read:file => store.file(actor, source, file.id)};
}

module.exports = function registerEeb(router, route) {
  router.get('/messages/:id/eeb', route(null, ({a,id}) => {
    const {source,read} = context(a,id);
    return requestData(source,read).preview;
  }));
  router.post('/messages/:id/eeb', route('eeb', ({id,body,change,req,reserve}) => change(actor => {
    const {source,dedup,read} = context(actor,id,body);
    reserve(require('./capacity').cost(source));
    const profile = store.profile(actor.uid);
    check(profile.revision === body.profileRevision, store.changes, 409);
    const {fields,file,preview} = prepareEeb(source,profile,body,read);
    check(!req.aborted, 'Vorbereitung abgebrochen.', 409);
    // Das neue Ausgangspaket und der Verweis im Eingang werden gemeinsam
    // festgeschrieben. Eingangsdateien und Lesestatus bleiben unverändert.
    const message = store.save(actor,null,fields,[file],'prepared',source.caseId,dedup);
    const updated = store.save(actor,source,{...source,...preview,eebReplyId:message.id},
      source.files,'inbox',source.caseId);
    return {message,source:updated};
  })));
};
