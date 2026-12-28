'use strict';
// Embed the shared desktop / phone picker in the existing library block.
const fs=require('node:fs'),path=require('node:path');
const file=path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html');
const read=ext=>fs.readFileSync(path.resolve(__dirname,'../frontend/document-picker.'+ext),'utf8');
const css=read('css'),js=read('js');
if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unsicheres Ende des Moduls');
new (require('node:vm').Script)(js);
const launch=`function navGroupsHTML(activeId=''){
  if(!canUseDocumentMenu())return '';
  return '<button type="button" class="dp-launch'+(activeId?' active':'')+'" data-document-picker'+(activeId?' aria-current="page"':'')+' aria-haspopup="dialog" onclick="window.openDocumentPicker(this)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7 M7 8h4 M7 12h2 M18 3l3 3-9 9-4 1 1-4z"/></svg><span>Dokumenteneditor</span><span class="disclosure-arrow" aria-hidden="true">▸</span></button>';
}
function canUseDocumentMenu(){
  const u=window.__currentUser;
  return (u?.isAdmin||(u?.canViewDocuments!==false&&u?.canViewCases!==false))
    && window.__menuPermissionAllowed?.('viewCases')!==false && window.__menuPermissionAllowed?.('viewDocuments')!==false;
}
`;
const mobileArchive=`window.__mobileOpenArchiveEntry=function(id){
 if(!window.__mobileCompletion?.active())return false;
 const c=configs.find(c=>c.id==='case-archive');adopt(c);const s=states.get(c.id);
 const card=s?.cards.find(el=>el.id==='archiveItemV152-'+id);
 if(!card)return false;s.selected=c.key(card);draw(c,s);return true;
};
`;
const original=fs.readFileSync(file,'utf8');
let html=original;
function replace(first,end,insert) {
  const pos=html.indexOf(first),next=html.indexOf(end,pos+first.length);
  if(pos===-1||next===-1||html.lastIndexOf(first)!==pos)throw Error('Fehlender oder mehrdeutiger Einbaupunkt '+first);
  html=html.slice(0,pos)+insert+html.slice(next);
}
const widgets=fs.readFileSync(path.resolve(__dirname,'../frontend/sidebar-widgets.js'),'utf8');
if(/<\/script/i.test(widgets))throw Error('Unsicheres Ende des Seitenleistenmoduls');
new (require('node:vm').Script)(widgets);
replace('// Beginn Seitenleisten-Widgets','/* Ruecksprung vom Google-/Microsoft-OAuth-', '// Beginn Seitenleisten-Widgets\n'+widgets+'\n');
replace('function navGroupsHTML(', 'function wireNavContainer(',launch);
// The remaining global sidebar search also renders custom form labels.
html=html.replace("+'<span>'+(o.icon||'')+'</span><span class=\"nav-search-hit-title\"",
    "+'<span>'+esc(String(o.icon||''))+'</span><span class=\"nav-search-hit-title\"")
  .replace(`attr:'data-report="'+r.id+'"`,`attr:'data-report="'+escAttr(r.id)+'"`)
  .replace(`data-doc-info="'+r.id+'" title="Infos zum Dokument"`,`data-doc-info="'+escAttr(r.id)+'" title="Infos zum Dokument"`);
if(html.includes('function v159ReportRows('))replace('/* Hierarchische Navigation entsprechend dem Vorlagenordner. */','setOnlyActiveNavGroup=function','');
if(!html.includes('window.__mobileOpenArchiveEntry=function(')){
  html=html.replace('window.__mobileOpenHistoryEntry=function(id){',mobileArchive+'window.__mobileOpenHistoryEntry=function(id){');
}
replace('window.__mobileOpenArchiveEntry=function(', 'window.__mobileOpenHistoryEntry=function(',mobileArchive);
html=html.replace("id: 'report-library', label: 'Dokumente'", "id: 'report-library', label: 'Dokumenteneditor'")
  .replace('im linken Menü geöffnet werden.', 'im Dokumenteneditor geöffnet werden.')
  .replace('bitte manuell in der Dokumentenliste öffnen.','bitte im Dokumenteneditor auswählen.');
replace('<!-- mobile-document-library-v1:', '</script>',[
  '<!-- mobile-document-library-v1: Dokumenteneditor auf Desktop und Smartphone -->',
  '<style id="mobile-document-library-style-v1">',css,'</style>',
  '<script id="mobile-document-library-v1">',js,''
].join('\n'));
if(process.argv.includes('--check')){
  if(original!==html)throw Error('Bitte die Dokumentenauswahl neu bauen.');
}else if(original!==html){
  if(fs.readFileSync(file,'utf8')!==original)throw Error('HTML zwischenzeitlich geändert, bitte erneut starten.');
  fs.writeFileSync(file,html);
}
