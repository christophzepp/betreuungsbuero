'use strict';
const db = require('../../database/index');
const { requireAuth, requireViewCases } = require('../../middleware/authentication');
const { nurSichtbare } = require('../cases/case-visibility');
const router = require('express').Router();
const privacy = require('./privacy').create(db);
const caseList = db.prepare("SELECT id,label FROM live_cases WHERE archived=0");
const rows = db.prepare("SELECT json_extract(stammdaten_json,'$.fristen') AS items FROM live_cases WHERE id=? AND json_valid(stammdaten_json)");
// Keine vollständigen Akten und keine versteckten Fallnamen an den Browser senden.
router.get('/',requireAuth,requireViewCases,(req,res)=>{
  const accessible = nurSichtbare(req.session,caseList.all(),'id');
  const counts = new Map(), deadlines=[], detail=req.query.detail==='1', cases=[];
  for(const {label} of accessible) counts.set(label,(counts.get(label)||0)+1);
  for (const {id:caseId,label:caseLabel} of accessible) {
    const caseDisplay=counts.get(caseLabel)>1?caseLabel+' · '+privacy.caseCode(caseId):caseLabel;
    if(detail)cases.push({caseId,caseLabel,caseDisplay});
    const raw = rows.get(caseId)?.items;
    if (typeof raw!=='string' || !raw.startsWith('[')) continue;
    for(const fr of JSON.parse(raw)){
      if(detail&&fr?.id){deadlines.push({caseId,caseLabel,caseDisplay,fr});continue;}
      if(!fr?.id || (!fr.dueDate && !fr.calEventId && !fr.todoId)) continue;
      const {id,title,category,dueDate,dueTime,status,calEventId,todoId,officeDeadline,critical} = fr;
      deadlines.push({caseId,caseLabel,caseDisplay,fr:{id,title,category,dueDate,dueTime,status,calEventId,todoId,officeDeadline,critical}});
    }
  }
  res.set('Cache-Control','private, no-store').json({deadlines,...(detail?{cases}:{})});
});
module.exports = router;
