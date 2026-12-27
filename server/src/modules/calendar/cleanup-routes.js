'use strict';
const router = require('express').Router();
const { requireAuth, requireOnlineMode, requireViewCases, requireEditCases, requireCalendarConnections } = require('../../middleware/authentication');
const { inspect, stale } = require('./cleanup-plan');
const service = require('./cleanup-service');

router.use(requireAuth, requireOnlineMode, requireViewCases, requireEditCases, requireCalendarConnections);
router.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  if (req.method==='POST' && req.get?.('Sec-Fetch-Site')==='cross-site') {
    return res.status(403).json({error:'Bitte direkt in der Anwendung speichern.'});
  }
  if (req.method==='POST' && (!req.is('application/json') || !req.body || Array.isArray(req.body))) {
    return res.status(400).json({error:'Eine ausdrückliche Auswahl ist erforderlich.'});
  }
  next();
});
function handle(fn) {
  return async (req,res)=>{
    try { res.json(await fn(Number(req.session.userId),req,res)); }
    catch (error) {
      res.status(error.cleanup ? error.code : 500).json({error:error.cleanup ? error.message :
        'Die Prüfung wurde unterbrochen. Bitte vor weiteren Schritten den Verlauf prüfen.'});
    }
  };
}
// Nur die sichtbare Vorschau ausliefern, niemals die intern geladenen Originale.
router.get('/preview',handle(async actor=>(await inspect(actor)).plan));
router.get('/export',handle(async (actor,req,res)=>{
  const {plan}=await inspect(actor);
  if (plan.version!==req.query.version) stale();
  res.attachment('Kalenderpruefung-'+plan.today+'.json');
  return plan;
}));
router.get('/runs',handle(actor=>({runs:service.runs(actor)})));
router.post('/backup',handle((actor,req)=>service.prepare(actor,req.body)));
router.post('/apply',handle((actor,req)=>service.execute(actor,req.body)));
router.post('/rollback',handle((actor,req)=>service.execute(actor,req.body,true)));
module.exports = router;
