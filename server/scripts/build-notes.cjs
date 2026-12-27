'use strict';
// npm ci --prefix server/frontend/notes --ignore-scripts && node server/scripts/build-notes.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../frontend/notes');
const {buildSync}=require(path.join(root,'node_modules/esbuild'));
const file=path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const result=buildSync({absWorkingDir:root,entryPoints:['editor.js'],platform:'browser',format:'iife',bundle:true,
  minify:true,write:false,metafile:true,target:'es2021',alias:{'markdown-it':path.join(root,'node_modules/markdown-it/dist/markdown-it.cjs.js')}});
const script=result.outputFiles[0].text;
const packages=new Set(Object.keys(result.metafile.inputs).map(f=>f.match(/(?:^|\/)node_modules\/([^/]+)/)?.[1]).filter(Boolean));
const licenses=Array.from(packages).sort().map(name=>{
  const dir=path.join(root,'node_modules',name);
  return name+'\n'+fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(f=>/^LICENSE/i.test(f))),'utf8');
}).join('\n').replaceAll('*/','* /');
const css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const begin='<!-- notes:begin -->',end='<!-- notes:end -->';
const insertion=[begin,'<style id="case-notes-style-v1">',css,'</style>',
  '<script id="case-notes-script-v1">','/*\n'+licenses+'\n*/',script,'</script>',end].join('\n');
if (/<\/script/i.test(script+licenses) || /<\/style/i.test(css)) throw Error('Unsicherer HTML-Abschluss');
new vm.Script(script);
const original=fs.readFileSync(file,'utf8');
let html=original;
// Kleine, idempotente Einhängepunkte im bestehenden Doku-Modul. Die Fallauflösung
// und der Schreibweg bleiben in dessen privatem Geltungsbereich.
function hook(marker,addition){
  if(html.includes(addition))return;
  const index=html.indexOf(marker);
  if(index<0||index!==html.lastIndexOf(marker))throw Error('Einhängepunkt im Doku-Modul fehlt: '+marker);
  html=html.slice(0,index)+addition+html.slice(index+marker.length);
}
const afterRender="    shell.classList.toggle('fd-m-sheet',mobil&&!!fdState.sheet);";
hook(afterRender,afterRender+`
    const renderNotebooks=()=>window.__caseNotes?.notebooks(shell,mobil?screen:'desktop',()=>{
      const current=fdFallId(),target=dokuTargetV161(current,true);
      return target&&{caseId:current,caseData:target.caseData,serverCaseId:dokuServerCaseIdV166(current,target),
        label:fdMobilFallName(current),form:fdState.form};
    });
    if(!mobil)renderNotebooks();`);
const afterMobile='    window.__mobileUI?.adoptDocumentation(shell);';
hook(afterMobile,afterMobile+'\n    renderNotebooks();');
const afterApply='window.__caseNotes?.apply(rec,window.__caseNotes.capture())';
hook(afterApply,afterApply+';window.__caseNotes?.applyImport?.(rec,form,caseId,target.caseData,list)');
const rejectedCreate=`/doku-entries\`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:rec})});
          if(!res.ok){
            const rejection=await res.json().catch(()=>null);`;
hook(rejectedCreate,rejectedCreate+"\n            if(res.status===409&&rejection?.code==='duplicate_note_import')writeStarted=false;");
const pos=html.includes(begin)?html.indexOf(begin):html.lastIndexOf('</body>');
const next=html.includes(begin)?html.indexOf(end,pos)+end.length:pos;
if (pos<0 || next<pos || html.indexOf(begin)!==html.lastIndexOf(begin)) throw Error('Einbaupunkt für Notizen fehlt.');
const output=html.slice(0,pos)+insertion+html.slice(next);
if(process.argv.includes('--check')) {
  if(output!==original) throw Error('Bitte das Notizmodul neu bauen.');
} else if(output!==original) fs.writeFileSync(file,output);
