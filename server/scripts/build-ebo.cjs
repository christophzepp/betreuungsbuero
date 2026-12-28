'use strict';
// Rebuild just the mail extension and its explicit entry points. Other modules
// may be rebuilt independently in this shared single-file distribution.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const target=path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const read=ext=>fs.readFileSync(path.resolve(__dirname,'../frontend/ebo.'+ext),'utf8');
const js=read('js').replace('/* EBO_MODULES */',()=>['operations','cases','eeb'].map(name=>
  fs.readFileSync(path.resolve(__dirname,'../frontend/ebo-'+name+'.js'),'utf8')).join('\n')),css=read('css');
if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unsicheres Modulende');
new vm.Script(js);
const original=fs.readFileSync(target,'utf8');
let html=original;
function insert(before,after) {
  if(html.includes(after))return;
  const pos=html.indexOf(before);
  if(pos===-1 || html.lastIndexOf(before)!==pos)throw Error('eBO-Einbaupunkt nicht eindeutig: '+before.slice(0,100));
  html=html.slice(0,pos)+after+html.slice(pos+before.length);
}
function changeLine(anchor,replacement) {
  const pos=html.indexOf(anchor);
  if(pos===-1 || html.lastIndexOf(anchor)!==pos)throw Error('eBO-Einbaupunkt fehlt: '+anchor);
  html=html.slice(0,pos)+replacement+html.slice(html.indexOf('\n',pos));
}
changeLine('function openEboInbox(){','function openEboInbox(){return window.openEboMailbox()}');
changeLine('function phase4OpenEbo(id){',
  "function phase4OpenEbo(id){const e=phase4Find(id);if(e)window.openEboMailbox(e);else openEboInbox()}");
changeLine('window.__bdocSendOpenEbo=function(',
  "window.__bdocSendOpenEbo=function(id){const s=bdocStore().sends.find(x=>x.id===id);window.openEboMailbox({...s,office:true})};");
// No office-specific SAFE-ID or folder in the distributed HTML. Keep custom
// personal/office settings untouched. Login shortcut remains a separate action.
html=html.replace(/https:\/\/app\.ebo-connect\.de\/safeIds\/DE\.Justiz\.[a-z0-9.-]+\/ordner\/[a-z0-9-]+/ig,'https://app.ebo-connect.de/')
  .replaceAll('eBO-Posteingang ↗','eBO-Postfach');
const head='<span class="mx-count" id="mxListCount"></span>';
insert(head,head+"'+window.__eboButton('mx-btn')+'");
const accounts="    +(rows||'<div class=\"mx-empty\">Noch kein Konto eingerichtet.";
insert(accounts,"    +window.__eboButton('mx-btn')\n"+accounts);
const mini='Posteingang öffnen</button></div>\';\n  if(err)return \'<div class="mailmini-empty">';
insert(mini,"Posteingang öffnen</button></div>'+window.__eboButton('mailmini-openall');\n  if(err)return '<div class=\"mailmini-empty\">");
const empty="Postfach einrichten</button></div>'});mxMiniBusy=false;";
insert(empty,"Postfach einrichten</button></div>'+window.__eboButton('mailmini-openall')});mxMiniBusy=false;");
const mobile="function mxMobileListActions(){const ui=window.__mobileUI;ui.openSheet('E-Mail-Aktionen',body=>{body.classList.add('mobile-module-menu');";
insert(mobile,mobile+"if(window.__eboButton(''))body.append(ui.button({label:'eBO-Postfach',onClick:()=>{ui.closeSheet();window.openEboInbox()}}));");
const readPoint='  h+=mxCaseBarHTML(m);';
insert(readPoint,`  if(window.__eboButton('') && (m.attachments||[]).some(a=>/^xjustiz_nachricht\\.xml$/i.test(a.filename||''))){
    h+='<div class="mx-actions"><button type="button" class="mx-btn" onclick="window.__mx.eboImport()">Im eBO-Postfach übernehmen</button></div>';
  }
${readPoint}`);
const mx='window.__mxMiniRender=function(){';
insert(mx,`window.__mx.eboImport=function(){
  const m=MX.msg;
  if(!m || !m.__acc || !m.uid || m.__draftView)return;
  window.openEboMailbox({raw:'/api/mailbox/accounts/'+encodeURIComponent(m.__acc)+'/raw?folder='+encodeURIComponent(m.__folder)+'&uid='+encodeURIComponent(m.uid)});
};
${mx}`);
const marker='<!-- ebo-postfach-start -->',end='<!-- ebo-postfach-end -->',point='<style id="mailx-style">';
if(html.includes(marker)) {
  const start=html.indexOf(marker),stop=html.indexOf(end,start);
  if(stop<0 || html.lastIndexOf(marker)!==start)throw Error('Unvollständiges eBO-Modul');
  html=html.slice(0,start)+html.slice(stop+end.length+1);
}
insert(point,[marker,'<style id="ebo-style">',css,'</style>','<script id="ebo-postfach">',js,'</script>',end,point].join('\n'));
if(original!==html){
  if(process.argv.includes('--check'))throw Error('Bitte das eBO-Modul neu bauen.');
  if(fs.readFileSync(target,'utf8')!==original)throw Error('HTML zwischenzeitlich geändert, bitte erneut starten.');
  fs.writeFileSync(target,html);
}
