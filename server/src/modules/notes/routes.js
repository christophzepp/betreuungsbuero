'use strict';
const router = require('express').Router();
const { requireAuth, requireOnlineMode } = require('../../middleware/authentication');
const service = require('./service');

router.use(requireAuth,requireOnlineMode,(req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  if (req.method!=='GET' && (!req.is('application/json') || req.get('Sec-Fetch-Site')==='cross-site')) {
    return res.status(403).json({error:'Bitte direkt in der Anwendung speichern.'});
  }
  next();
});
function handle(fn) {
  return async(req,res)=>{
    try { res.json(await fn(Number(req.session.userId),req.params,req.body||{},req)); }
    catch (error) {
      const code=service.errorCode(error);
      const status=[400,403,409].includes(error.status)?error.status:
        ['INVALID_CONFIG','INVALID_NOTE'].includes(code)?400:['CONFLICT','UNCERTAIN','EXTERNAL_NOTE'].includes(code)?409:502;
      res.status(status).json({code,error:service.safe[code]});
    }
  };
}
router.get('/connections',handle(uid=>service.connections(uid)));
router.put('/connections/:name',handle((uid,{name},body)=>service.configure(uid,name,body,'save')));
router.post('/connections/:name/test',handle((uid,{name},body)=>service.configure(uid,name,body,'test')));
router.post('/connections/joplin/folders',handle((uid,p,body)=>service.configure(uid,'joplin',body,'folders')));
router.delete('/connections/:name',handle((uid,{name},body)=>service.disconnect(uid,name,body.revision)));
const casePath='/cases/:caseId/:name';
router.get(casePath,handle((uid,{caseId,name})=>service.caseStatus(uid,caseId,name)));
router.put(casePath,handle((uid,{caseId,name},body,req)=>service.setFolder(uid,caseId,name,body,req)));
for (const action of ['folders','notes','preview']) {
  router.post(casePath+'/'+action,handle((uid,{caseId,name},body,req)=>service.browse(uid,caseId,name,body,action,req)));
}
router.get('/entries/:id',handle((uid,{id})=>service.preview(uid,id)));
router.post('/entries/:id/:name',handle((uid,{id,name},body,req)=>service.send(uid,id,name,body,null,req)));
router.post('/entries/:id/:name/pause',handle((uid,{id,name},body)=>service.pause(uid,id,name,body.destinationRevision)));
router.post('/entries/:id/:name/unlink',handle((uid,{id,name},body)=>service.unlink(uid,id,name,body)));
module.exports=router;
