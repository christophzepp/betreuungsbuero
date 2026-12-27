/* Die bereits geöffnete Akte aktualisieren, ohne noch einmal den Fallwechsel
   und dessen Berichtsvorbelegung aufzurufen. Nie einen ungesicherten Stand
   umbasieren. Nur die vom Server bestätigten Felder und Zeilen übernehmen. */
function applyExcelComparison(caseId,events){
  if(caseId!==currentCaseId||caseId!==window.__activeServerCaseId||!lastSyncedCaseData||
     stammdatenFlight||stammdatenDirty()||!Array.isArray(events)||!events.length)return false;
  const cd=state.caseData,rows=new Map();
  for(const event of events){
    if(event.type==='patch'&&event.scope==='stammdaten'){
      applyPatchesToObject(cd,event.patches);
      applyPatchesToObject(lastSyncedCaseData,clone(event.patches));
      continue;
    }
    const contact=event.type==='contact',key=contact?'contacts':'documentationEntries';
    const item=contact?event.contact:event.entry;
    if(!item?.id||!item.data)return false;
    const list=cd[key]??=[];
    if(!rows.has(key))rows.set(key,new Map(list.map((entry,i)=>[entry.id,i])));
    const map=rows.get(key);
    if(!map.has(item.id))map.set(item.id,list.length);
    list[map.get(item.id)]={...item.data,id:item.id};
  }
  // Das allgemeine remote-change löst eine Vorbelegung und Speicherung von
  // Berichtsfeldern aus. Hier wird nur die geöffnete Fallansicht aufgefrischt.
  updateCaseHeader();
  if(document.getElementById('startPage')&&!document.getElementById('startPage').classList.contains('hidden'))renderCaseReview();
  else deriveCaseData();
  if(rows.has('contacts'))window.phase5UpdateAddressButtons?.();
  return true;
}
