'use strict';

const store = require('./store');
const tools = require('./case-tools');
const {check} = require('./exchange');
const office = require('../office/events');

function notify(req,{caseId,fristen,entries}) {
  const cases = require('../cases/routes');
  const updatedBy = req.session.displayName;
  office.emit(fristen?'calendar':'todos',{method:'POST'},req.get('X-Window-Id') || null);
  if (!fristen) return;
  cases.broadcastCase(caseId,{type:'patch',scope:'stammdaten',patches:[{path:'fristen',value:fristen}],updatedBy},req);
  // Die Fristenliste wird im aufrufenden Fenster direkt gesetzt, der neue
  // Aktenvermerk erreicht wie die übrigen Fenster auch den Auslöser per WS.
  for (const note of entries || []) cases.broadcastCase(caseId,{type:'doku-entry',...note,updatedBy});
  require('../documents/materializations').current()?.markCaseDirty(caseId);
}

module.exports = function install(router,route) {
  router.post('/messages/:id/match',route('match',({id,body,change})=>change(a=>{
    a.rights('viewCases','editCases');
    const entry = store.get(a,id,body);
    check(entry.kind==='inbox' && !entry.caseId && !entry.simulation && !entry.eebReplyId,
      'Die Zuordnung dieser Nachricht kann nicht automatisch geändert werden.',409);
    const {caseId,assignment} = tools.matchImport(a,entry);
    if (!caseId) return {message:entry,matched:false};
    return {message:store.save(a,entry,{...entry,assignment},entry.files,entry.kind,caseId),matched:true};
  })));
  router.get('/messages/:id/plan',route(null,({a,id,req})=>{
    const entry = store.get(a,id,{revision:req.query.revision});
    return {plan:tools.plan(a,entry)};
  }));
  router.post('/messages/:id/plan',route('plan',({id,body,req,change})=>{
    const result = change(a=>{
      const entry = store.get(a,id,body);
      return tools.create(a,entry,body,req.get('X-Window-Id'));
    });
    if (!result.duplicate) {
      try {notify(req,result);}
      catch {result.refreshRequired=true;}
    }
    const {entries,...response} = result;
    return response;
  }));
};
