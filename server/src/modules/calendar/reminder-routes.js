'use strict';

const router = require('express').Router();
const { requireAuth, requireOnlineMode, requireViewCases, requireEditCases } = require('../../middleware/authentication');
const { logAction } = require('../../middleware/audit');
const service = require('./reminder-service');
const push = require('./reminder-push');
const office = require('../office/events');

router.use(requireAuth, requireOnlineMode, requireViewCases);
router.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  if (req.method!=='GET' && (!req.is('application/json') || req.get('Sec-Fetch-Site')==='cross-site')) {
    return res.status(403).json({error:'Bitte direkt in der Anwendung speichern.'});
  }
  next();
});
function handle(fn) {
  return (req,res)=>{
    try {
      res.json(fn(Number(req.session.userId),req.body||{},req));
    } catch (error) {
      const known=[400,403,404,409].includes(error.status);
      res.status(known ? error.status : 500).json({error:known ? error.message :
        'Bürofristen und Erinnerungen sind derzeit nicht verfügbar. Bitte die Serverkonfiguration prüfen.'});
    }
  };
}
router.get('/',handle(userId=>service.summary(userId)));
router.put('/settings',handle((userId,body,req)=>{
  const updated=service.setSettings(userId,body);
  logAction(req,'calendar.reminders.settings','office','1',{revision:updated.revision});
  office.emit('calendar',{method:'PUT'});
  return updated;
}));
router.post('/ack',handle((userId,body)=>{
  const result=service.acknowledge(userId,body);
  if (!result.repeated) office.emit('calendar',{method:'PATCH'});
  return result;
}));
router.patch('/office',requireEditCases,handle((userId,body,req)=>{
  const result=service.markOffice(userId,body);
  if (result.changed) {
    try {
      require('../cases/routes').broadcastCase(result.caseId,{type:'patch',scope:'stammdaten',
        patches:[{path:'fristen',value:result.fristen}],updatedBy:req.session.displayName},req);
    } catch { /* Andere Fenster können den verbindlichen Stand erneut laden. */ }
    office.emit('calendar',{method:'PATCH'});
  }
  return result;
}));
router.get('/devices',handle(userId=>({devices:push.devices(userId)})));
router.post('/devices/key',handle(userId=>{
  service.actor(userId);
  return {publicKey:push.publicKey()};
}));
router.post('/devices',handle((userId,body)=>push.enroll(userId,body)));
router.delete('/devices/:id',handle((userId,body,req)=>{
  push.revoke(userId,req.params.id);
  return {removed:true};
}));
// Nur eine boolesche Antwort für den Anmeldungskontext dieses Browsers. Keine Falldaten.
router.post('/display',handle((userId,body)=>({show:push.authorizeDisplay(userId,body.token)})));
module.exports=router;
