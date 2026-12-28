
/* Version 0.95 – mehrere bestätigte Versandwege je Export */
function phase4Channels(e){
  if(!e)return [];
  if(!Array.isArray(e.confirmedChannels)){
    e.confirmedChannels=[];
    if((e.status==='sent'||e.status==='printed')&&e.channel)e.confirmedChannels=[e.channel];
  }
  return [...new Set(e.confirmedChannels.filter(c=>['mail','ebo','fax','post','print'].includes(c)))];
}
function phase4IsConfirmed(e,status,channel){return phase4Channels(e).includes(channel)}
function phase4ConfirmClass(e,status,channel){return phase4IsConfirmed(e,status,channel)?'confirmed':''}
function phase4StatusLabel(e){
  const cs=phase4Channels(e),sent=cs.filter(c=>c!=='print'),printed=cs.includes('print');
  if(sent.length&&printed)return `Versendet · ${sent.map(phase4ChannelLabel).join(', ')} + gedruckt`;
  if(sent.length)return `Versendet · ${sent.map(phase4ChannelLabel).join(', ')}`;
  if(printed)return 'Gedruckt';
  if(e.status==='cancelled')return 'Verworfen';
  if(e.status==='prepared')return `Vorbereitet${e.preparedChannel?' · '+phase4ChannelLabel(e.preparedChannel):''}`;
  return 'Erstellt';
}
function phase4DerivedStatus(e){
  const cs=phase4Channels(e);
  if(cs.some(c=>c!=='print'))return 'sent';
  if(cs.includes('print'))return 'printed';
  return e.preparedChannel?'prepared':'created';
}
function phase4RefreshConfirmButtons(id){
 const e=phase4Find(id);if(!e)return;
 document.querySelectorAll(`[data-phase4-confirm-id="${CSS.escape(id)}"]`).forEach(b=>{
  const yes=phase4Channels(e).includes(b.dataset.channel);
  b.classList.toggle('confirmed',yes);b.setAttribute('aria-pressed',yes?'true':'false');
 });
}
function phase4ExcelRow(e,channel){
 const c=phase4ExcelClassification(e),when=e.sentAtByChannel?.[channel]||e.sentAt||e.updatedAt||e.createdAt||Date.now(),dt=new Date(when);
 const yyyy=String(Number.isFinite(dt.getFullYear())?dt.getFullYear():new Date().getFullYear());
 const mm=('0'+((Number.isFinite(dt.getTime())?dt:new Date()).getMonth()+1)).slice(-2),dd=('0'+(Number.isFinite(dt.getTime())?dt:new Date()).getDate()).slice(-2);
 const date=dd+'.'+mm+'.'+yyyy;
 const note=[e.documentTitle,e.filename,e.recipient?`an ${e.recipient}`:'',e.subject?`Betreff: ${e.subject}`:''].filter(Boolean).join(' · ');
 return [date,c.actorGroup,c.actor,c.type,c.detail,note,phase4ExcelContact(channel)];
}
function phase4SyncCaseHistory(e){if(e&&(e.__buero||/^buero_/.test(String(e.reportId||''))))return;/* Büro-Dokumente nicht in die Falldokumentation schreiben */
 state.caseData=state.caseData||{};state.caseData.history=Array.isArray(state.caseData.history)?state.caseData.history:[];
 /* Bestätigte Versand-/Druckvorgänge sollen auch in der Falldokumentation sichtbar sein, nicht nur
    in der (separaten) Export- und Versandhistorie. Diese Einträge sind mit "sourceExportId"
    markiert und werden beim Excel-Export der Falldokumentation (dokuWriteEntries) bewusst
    AUSGESCHLOSSEN - sie landen bereits über den bestehenden "eligible"-Versandhistorie-Block in
    "02 - Betreuungsverlauf", ein zweites Schreiben hier würde doppelte Zeilen erzeugen. */
 state.caseData.documentationEntries=Array.isArray(state.caseData.documentationEntries)?state.caseData.documentationEntries:[];
 const cs=phase4Channels(e);
 e.excelRows={};
 const dokuKey=function(x){
  const dt=window.__dokuDatum?window.__dokuDatum(x):(x.date||x.year||'');
  return [dt,x.actorGroup,x.actor,x.type,x.detail,x.freeDetail||x.note].map(v=>String(v||'').trim().toLowerCase()).join('|');
 };
 const plannedHistory=[],plannedDoku=[],plannedKeys=new Set(),dokuContacts=[];
 let dokuBase=null;
 for(const channel of cs){
  const r=phase4ExcelRow(e,channel);e.excelRows[channel]=r;
  const sourceExportId=e.id+':'+channel;
  plannedHistory.push({year:String(r[0]||'').slice(-4),date:r[0],actorGroup:r[1],actor:r[2],type:r[3],detail:r[4],note:r[5],contact:r[6],sourceExportId});
  if(!dokuBase)dokuBase={year:String(r[0]||'').slice(-4),date:r[0],actorGroup:r[1],actor:r[2],type:r[3],detail:r[4],freeDetail:r[5],note:'',sourceExportId:e.id};
  if(r[6]&&!dokuContacts.includes(r[6]))dokuContacts.push(r[6]);
 }
 if(dokuBase){dokuBase.contactType=dokuContacts.join(' · ');plannedDoku.push(dokuBase);plannedKeys.add(dokuKey(dokuBase));}
 state.caseData.history=state.caseData.history.filter(x=>x.sourceExportId!==e.id&&!String(x.sourceExportId||'').startsWith(e.id+':'));
 state.caseData.documentationEntries=state.caseData.documentationEntries.filter(x=>{
  if(x.sourceExportId===e.id||String(x.sourceExportId||'').startsWith(e.id+':'))return false;
  return !plannedKeys.has(dokuKey(x));
 });
 plannedHistory.forEach(x=>state.caseData.history.push(x));
 plannedDoku.forEach(x=>state.caseData.documentationEntries.push(x));
 e.excelPending=cs.length>0;
}
phase4MarkStatus=function(id,status,channel){
 const e=phase4Find(id);if(!e||!channel)return;
 const cs=phase4Channels(e),idx=cs.indexOf(channel),adding=idx<0;
 if(adding)cs.push(channel);else cs.splice(idx,1);
 e.confirmedChannels=cs;e.sentAtByChannel=e.sentAtByChannel||{};
 if(adding)e.sentAtByChannel[channel]=new Date().toISOString();else delete e.sentAtByChannel[channel];
 e.status=phase4DerivedStatus(e);e.channel=cs[0]||'';e.sentAt=cs.length?new Date().toISOString():'';
 phase4Event(e,adding?'confirmed':'unconfirmed',adding?`${phase4ChannelLabel(channel)} bestätigt`:`Bestätigung ${phase4ChannelLabel(channel)} entfernt`);
 phase4SyncCaseHistory(e);saveState();phase4RefreshConfirmButtons(id);
 toast(adding?`✓ ${phase4ChannelLabel(channel)} wurde zusätzlich als Versandweg bestätigt.`:`Bestätigung für ${phase4ChannelLabel(channel)} wurde entfernt.`);
 if(document.getElementById('phase4HistoryList'))phase4RefreshHistory();
}
function phase4HistoryHTML(){
 const all=phase4History(),status=document.getElementById('phase4FilterStatus')?.value||'all',channel=document.getElementById('phase4FilterChannel')?.value||'all',q=(document.getElementById('phase4FilterSearch')?.value||'').toLowerCase();
 const list=all.filter(e=>{const cs=phase4Channels(e),ds=phase4DerivedStatus(e);return (status==='all'||ds===status||(status==='printed'&&cs.includes('print')))&&(channel==='all'||cs.includes(channel)||e.preparedChannel===channel)&&(!q||[e.documentTitle,e.filename,e.recipient,e.subject].join(' ').toLowerCase().includes(q))});
 if(!list.length)return '<div class="archive-empty">Keine passenden Export- oder Versandvorgänge vorhanden.</div>';
 return list.map(e=>{const ds=phase4DerivedStatus(e),cs=phase4Channels(e);return `<div class="phase4-history-item" data-phase4-history-id="${escAttr(e.id)}"><div class="phase4-history-head"><div><div class="phase4-history-title">${esc(e.documentTitle)}</div><div class="phase4-history-meta">${esc(phase4Date(e.createdAt))} · ${esc(phase4ModeLabel(e.exportMode))}<br>${esc(e.filename||'')}</div></div><span class="phase4-status ${escAttr(ds)}">${esc(phase4StatusLabel(e))}</span></div><div class="phase4-history-summary"><strong>Empfänger:</strong> ${esc(e.recipient||'–')}<br><strong>Betreff:</strong> ${esc(e.subject||'–')}${e.pages?`<br><strong>Seiten:</strong> ${e.pages}`:''}${cs.length?`<br><strong>Bestätigte Wege:</strong> ${esc(cs.map(phase4ChannelLabel).join(', '))}`:''}${e.note?`<br><strong>Notiz:</strong> ${esc(e.note)}`:''}${e.excelPending?'<br><strong>Excel:</strong> für „02 - Betreuungsverlauf“ vorgemerkt':''}</div><div class="phase4-history-actions"><button onclick="phase4Copy('${escAttr(e.id)}')">Kopieren</button><button onclick="phase4OpenMail('${escAttr(e.id)}')">Mail öffnen</button><button onclick="phase4OpenEbo('${escAttr(e.id)}')">eBO öffnen</button><button onclick="phase4OpenFax('${escAttr(e.id)}')">Fax öffnen</button><button data-phase4-confirm-id="${escAttr(e.id)}" data-status="sent" data-channel="mail" class="${phase4ConfirmClass(e,'sent','mail')}" onclick="phase4MarkStatus('${escAttr(e.id)}','sent','mail')">Mail versendet</button><button data-phase4-confirm-id="${escAttr(e.id)}" data-status="sent" data-channel="ebo" class="${phase4ConfirmClass(e,'sent','ebo')}" onclick="phase4MarkStatus('${escAttr(e.id)}','sent','ebo')">eBO versendet</button><button data-phase4-confirm-id="${escAttr(e.id)}" data-status="sent" data-channel="fax" class="${phase4ConfirmClass(e,'sent','fax')}" onclick="phase4MarkStatus('${escAttr(e.id)}','sent','fax')">Fax versendet</button><button data-phase4-confirm-id="${escAttr(e.id)}" data-status="sent" data-channel="post" class="${phase4ConfirmClass(e,'sent','post')}" onclick="phase4MarkStatus('${escAttr(e.id)}','sent','post')">Post versendet</button><button data-phase4-confirm-id="${escAttr(e.id)}" data-status="printed" data-channel="print" class="${phase4ConfirmClass(e,'printed','print')}" onclick="phase4MarkStatus('${escAttr(e.id)}','printed','print')">Gedruckt</button><button onclick="phase4EditNote('${escAttr(e.id)}')">Notiz</button><button class="danger" onclick="phase4Delete('${escAttr(e.id)}')">Löschen</button></div></div>`}).join('');
}
function showExportHistory(){
 const pending=phase4History().reduce((n,e)=>n+phase4Channels(e).length,0);
 document.getElementById('modalTitle').textContent='Export- und Versandhistorie';
 document.getElementById('modalBody').innerHTML=`<p style="margin-top:0;color:#5c6d78">Hier werden erstellte Ausgaben und bewusst bestätigte Versandwege für diesen Fall dokumentiert. Mehrere Versandwege können gleichzeitig bestätigt werden. Ein erneuter Klick hebt die jeweilige Bestätigung wieder auf.</p><div class="phase4-history-toolbar"><div><label>Status</label><select id="phase4FilterStatus" onchange="phase4RefreshHistory()"><option value="all">Alle</option><option value="created">Erstellt</option><option value="prepared">Vorbereitet</option><option value="sent">Versendet</option><option value="printed">Gedruckt</option><option value="cancelled">Verworfen</option></select></div><div><label>Versandweg</label><select id="phase4FilterChannel" onchange="phase4RefreshHistory()"><option value="all">Alle</option><option value="mail">Mail</option><option value="ebo">eBO</option><option value="fax">Fax</option><option value="post">Post</option><option value="print">Druck</option></select></div><div><label>Suche</label><input id="phase4FilterSearch" oninput="phase4RefreshHistory()" placeholder="Dokument, Empfänger, Betreff …"></div><button class="btn light excel-action" onclick="phase4DownloadUpdatedWorkbook()">Stammdaten-Excel aktualisieren</button></div><div class="phase4-excel-note ${parsedMasterArchive?'':'warn'}">${parsedMasterArchive?`${pending} bestätigte Versandwege können in die bereits eingelesene Arbeitsmappe <strong>„02 - Betreuungsverlauf“</strong> übernommen werden. Jeder bestätigte Weg wird als eigener Vorgang mit der passenden vordefinierten Kontaktart eingetragen.`:'Die ursprüngliche Stammdaten-Arbeitsmappe ist in dieser Browsersitzung nicht mehr verfügbar. Bitte lade sie auf der Startseite erneut ein.'}</div><div id="phase4HistoryList" class="phase4-history-list modal-scroll" style="margin-top:10px">${phase4HistoryHTML()}</div>`;
 document.getElementById('modal').classList.remove('hidden');
}
async function phase4DownloadUpdatedWorkbook(){
 try{
  if(!parsedMasterArchive?.archive){toast('Bitte die Stammdaten-Arbeitsmappe zunächst erneut einlesen.');return}
  const candidates=[];for(const e of phase4History())for(const channel of phase4Channels(e))candidates.push({e,channel,row:phase4ExcelRow(e,channel)});
  if(!candidates.length){toast('Es gibt noch keine bestätigten Versand- oder Druckvorgänge.');return}
  const sh=parsedMasterArchive.sheets.find(x=>norm(x.name)===norm('02 - Betreuungsverlauf'));if(!sh?.path)throw new Error('Arbeitsmappe „02 - Betreuungsverlauf“ wurde nicht gefunden.');
  const oldRows=await XLSX.sheet(parsedMasterArchive,sh),existing=new Set(oldRows.map(r=>phase4RowKey((r||[]).slice(0,7))).filter(k=>k.replaceAll('\u241f','').trim()));
  let last=3;for(let i=3;i<oldRows.length;i++)if((oldRows[i]||[]).slice(0,7).some(v=>String(v??'').trim()))last=i+1;
  const rows=[],written=[];for(const x of candidates){const k=phase4RowKey(x.row);if(!existing.has(k)){existing.add(k);rows.push(x.row);written.push(x)}}
  if(!rows.length){toast('Alle bestätigten Versandwege sind in der eingelesenen Arbeitsmappe bereits vorhanden.');return}
  if(last+rows.length>500)throw new Error('Im Betreuungsverlauf sind nicht genügend freie Zeilen bis Zeile 500 vorhanden.');
  const source=await parsedMasterArchive.archive.read(sh.path);if(!source)throw new Error('Tabellenblatt konnte nicht gelesen werden.');
  const doc=new DOMParser().parseFromString(new TextDecoder().decode(source),'application/xml');if(doc.querySelector('parsererror'))throw new Error('XML des Betreuungsverlaufs ist ungültig.');
  rows.forEach((r,i)=>{const rn=last+1+i;phase4SetCell(doc,rn,'A',r[0],true);for(let c=1;c<7;c++)phase4SetCell(doc,rn,String.fromCharCode(65+c),r[c],false)});
  const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,'');
  const replacements=new Map([[sh.path,new TextEncoder().encode(xml)]]),entries=[];
  for(const name of Object.keys(parsedMasterArchive.archive.entries)){const data=replacements.get(name)||await parsedMasterArchive.archive.read(name);if(data)entries.push({name,data})}
  const zip=phase4ZipStore(entries),stamp=new Date().toISOString().slice(0,10).replaceAll('-',''),base=(state.files.master||'Stammdaten.xlsx').replace(/\.(xlsx|xlsm)$/i,''),filename=(function(){try{if(typeof window.__fnTplName==='function'){var _t=window.__fnTplName('excelAktualisiert',{BASIS:base});if(_t)return _t+'.xlsx';}}catch(_e){}return `${base}_aktualisiert_${stamp}.xlsx`;})();
  const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
  const now=new Date().toISOString();for(const x of written){x.e.excelExportedChannels=x.e.excelExportedChannels||{};x.e.excelExportedChannels[x.channel]=now}saveState();toast(`${rows.length} Vorgang/Vorgänge wurden in „02 - Betreuungsverlauf“ eingetragen.`);if(document.getElementById('phase4HistoryList'))showExportHistory();
 }catch(e){console.error(e);toast('Excel-Aktualisierung fehlgeschlagen: '+(e.message||e))}
}
