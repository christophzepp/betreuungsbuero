'use strict';
const fs=require('node:fs'),path=require('node:path');
const file=path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const read=ext=>fs.readFileSync(path.resolve(__dirname,'../frontend/actual-budget.'+ext),'utf8');
const css=read('css'),js=read('js');
if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unsicheres Ende des Moduls');
new (require('node:vm').Script)(js);
const original=fs.readFileSync(file,'utf8');
let html=original;
function hook(anchor,action){
  if(html.includes(action))return;
  if(!html.includes(anchor)||html.indexOf(anchor)!==html.lastIndexOf(anchor))throw Error('Einhängepunkt für Actual fehlt');
  const end=html.indexOf(anchor)+anchor.length;
  html=html.slice(0,end)+action+html.slice(end);
}
hook('onclick="window.__luLoadBenefits()">Leistungen aus Stammdaten laden</button>',
  `\n        \${window.__actualBudget?.allowed()?'<button type="button" class="btn light" onclick="window.__actualBudget.open()">Actual Budget</button>':''}`);
hook("add('Leistungen aus Stammdaten laden',lumLoadBenefits);","if(window.__actualBudget?.allowed())add('Actual Budget',window.__actualBudget.open);");
const begin='<!-- actual:begin -->',end='<!-- actual:end -->';
const insertion=[begin,'<style id="actual-budget-style">',css,'</style>','<script id="actual-budget-script">',js,'</script>',end].join('\n');
const pos=html.includes(begin)?html.indexOf(begin):html.lastIndexOf('</body>');
const next=html.includes(begin)?html.indexOf(end,pos)+end.length:pos;
if(pos<0||next<pos||html.indexOf(begin)!==html.lastIndexOf(begin))throw Error('Ungültiger Einbaupunkt für Actual');
const output=html.slice(0,pos)+insertion+html.slice(next);
if(process.argv.includes('--check')){
  if(original!==output)throw Error('Bitte das Actual-Modul neu bauen.');
}else if(original!==output) fs.writeFileSync(file,output);
