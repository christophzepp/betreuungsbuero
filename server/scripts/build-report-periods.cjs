'use strict';
// Die aufgelösten Zeiträume müssen auch im rein lokalen Einzeldatei-Modus verfügbar sein.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const html=fs.readFileSync(file,'utf8');
const source=fs.readFileSync(path.join(__dirname,'../frontend/report-periods.js'),'utf8');
new vm.Script(source);
const begin='/* report-periods:begin */\n',end='/* report-periods:end */\n';
const start=html.indexOf(begin),spot=html.indexOf('function seedReport(reportId){const schema=SCHEMAS[reportId]');
if(spot<0||start!==html.lastIndexOf(begin)||/<\/script/i.test(source)||(start>=0&&html.indexOf(end)+end.length!==spot))throw new Error('Einbaupunkt für Berichtszeiträume prüfen.');
const updated=html.slice(0,start>=0?start:spot)+begin+source+end+html.slice(spot);
if(process.argv.includes('--check')){
  if(html!==updated)throw new Error('Berichtszeiträume und HTML stimmen nicht überein.');
}else if(html!==updated){
  if(fs.readFileSync(file,'utf8')!==html)throw new Error('HTML zwischenzeitlich geändert, bitte erneut starten.');
  fs.writeFileSync(file,updated);
}
