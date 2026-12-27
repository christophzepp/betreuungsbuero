'use strict';
// Die 0.7-Einzeldatei funktioniert auch ohne nachgeladene Skripte.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const html = fs.readFileSync(file, 'utf8');
const begin = '<!-- calendar-plan:begin -->';
const end = '<!-- calendar-plan:end -->';
const marker = html.indexOf(begin);
const pos = marker >= 0 ? marker : html.lastIndexOf('</body>');
const next = marker >= 0 ? html.indexOf(end,marker)+end.length : pos;
if (pos<0 || next<pos || marker!==html.lastIndexOf(begin)) throw new Error('Kalender-Einbaupunkt nicht eindeutig.');
const chunks = ['plan.css','plan.js','reminders.js','cleanup.js'].map(name=>{
  const source = fs.readFileSync(path.join(__dirname,'../frontend/calendar-'+name),'utf8');
  const tag = name.endsWith('.css')?'style':'script';
  if (new RegExp('</'+tag,'i').test(source)) throw new Error('Ungültiger HTML-Abschluss in '+name);
  if (tag==='script') new vm.Script(source,{filename:name});
  return '<'+tag+' id="calendar-'+name.split('.')[0]+'-'+tag+'-v1" data-calendar-plan="'+name+'">\n'+source+'\n</'+tag+'>';
});
const updated = html.slice(0,pos)+[begin,...chunks,end].join('\n')+html.slice(next);
if (process.argv.includes('--check')) {
  if (html!==updated) throw new Error('Kalender-Dateien und HTML stimmen nicht überein.');
} else if (html!==updated) fs.writeFileSync(file, updated);
