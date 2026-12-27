'use strict';
const fs=require('node:fs'),path=require('node:path');
const file=path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const css=read('frontend/excel-compare.css');
const js=['src/shared/excel-compare.js','frontend/excel-compare-reader.js',
  'frontend/excel-compare-ai.js','frontend/excel-compare.js'].map(read).join('\n');
if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unsicheres Ende des Moduls');
new (require('node:vm').Script)(js);
const original=fs.readFileSync(file,'utf8');
let html=require('./excel-compare-prompts.cjs')(original);

function before(anchor,insert){
  const pos=html.indexOf(anchor);
  if(pos<0||pos!==html.lastIndexOf(anchor))throw Error('Einbaupunkt für den Excel-Abgleich prüfen: '+anchor);
  if(html.slice(pos-insert.length,pos)!==insert)html=html.slice(0,pos)+insert+html.slice(pos);
}
before("    {match:(text,node)=>!!node?.hasAttribute?.('data-case-archive-menu'), optional:true},",
  "    {match:(text,node)=>!!node?.hasAttribute?.('data-case-compare-menu'), optional:true},\n");
before("  ['menuCaseOrgArchive',(text,node)=>!!node?.hasAttribute?.('data-case-archive-menu')],",
  "  ['menuCaseOrgCases',(text,node)=>!!node?.hasAttribute?.('data-case-compare-menu')],\n");
before("      'data-case-archive-menu':'Fallarchiv',","      'data-case-compare-menu':'Excel-Abgleich',\n");
before("      const existingArchive=box.querySelector('[data-case-archive-menu]');",
  "      const cmp=box.querySelector('[data-case-compare-menu]');\n"+
  "      if(window.__caseExcelCompare?.allowed()){if(!cmp)box.insertAdjacentHTML('beforeend',window.__caseExcelCompare.triggerHTML())}else cmp?.remove();\n");
const button=`        \${window.__caseExcelCompare?.allowed()?'<button type="button" class="btn light" data-excel-compare onclick="window.__caseExcelCompare.open()">Excel-Abgleich</button>':''}\n`;
before("        ${importMenuHTML('Einzelfallimport','importSingleFolder','importSingleZip')}",button);
before('        <details class="folder-zip-menu">\n          <summary class="btn light">Fall migrieren</summary>',button);
before("      eintrag('Umbenennen','',()=>window.__onlineCaseSync.rename(d.fall,d.label,d.az));",
  "      if(window.__caseExcelCompare?.allowed())eintrag('Excel-Abgleich','',()=>window.__caseExcelCompare.open(d.fall));\n");
before("add('Fälle importieren',cmImports);","if(window.__caseExcelCompare?.allowed())add('Excel-Abgleich',()=>window.__caseExcelCompare.open());");
before("if(c.id===window.__activeServerCaseId)add('Fall sichern',backupServerCase);",
  "if(!c.archived&&window.__caseExcelCompare?.allowed())add('Excel-Abgleich',()=>window.__caseExcelCompare.open(c.id));");

const live=read('frontend/excel-compare-live.js');
if(/<\/script/i.test(live))throw Error('Unsicheres Ende des Moduls');
new (require('node:vm').Script)(live);
const liveStart='  /* excel-compare:live */',liveEnd='  /* excel-compare:/live */\n';
const prior=html.indexOf(liveStart);
if(prior>=0){
  const finish=html.indexOf(liveEnd,prior);
  if(finish<0)throw Error('Einbaupunkt Echtzeitabgleich prüfen.');
  html=html.slice(0,prior)+html.slice(finish+liveEnd.length);
}
before('  window.__onlineRealtime={joinCase,leaveCase,flush:flushNow,',liveStart+'\n'+live+liveEnd);
before('  applyOverviewFristen(caseId,fristen){','  applyExcelComparison,\n');
before("    if(msg.caseId!=null&&['patch','blob-reload','contact','doku-entry','presence','editlock'].includes(msg.type)",
  "    if(msg.type==='excel-compare'){\n"+
  "      if(msg.caseId&&msg.caseId===window.__activeServerCaseId){\n"+
  "        window.__onlineCaseCache?.delete?.(msg.caseId);\n"+
  "        if(!applyExcelComparison(msg.caseId,msg.events))toast('Die Akte wurde abgeglichen. Bitte den Fall erneut öffnen.');\n"+
  "        else window.__renderOnlineCasesPanel?.().catch(()=>{});\n"+
  "      }\n"+
  "      return;\n"+
  "    }\n");
const begin='<!-- excel-compare:start -->',end='<!-- excel-compare:end -->\n';
const insertion=[begin,'<style id="case-excel-compare-style">',css,'</style>',
  '<script id="case-excel-compare-v1">',js,'</script>',end].join('\n');
const pos=html.indexOf('<script id="online-case-sync-script-v1">');
const start=html.indexOf(begin);
if(pos<0||start!==html.lastIndexOf(begin)||(start>=0&&html.indexOf(end,start)+end.length!==pos))
  throw Error('Einbaupunkt des Moduls prüfen.');
const output=html.slice(0,start<0?pos:start)+insertion+html.slice(pos);
if(process.argv.includes('--check')){
  if(original!==output)throw Error('Bitte den Excel-Abgleich neu bauen.');
}else if(original!==output)fs.writeFileSync(file,output);
