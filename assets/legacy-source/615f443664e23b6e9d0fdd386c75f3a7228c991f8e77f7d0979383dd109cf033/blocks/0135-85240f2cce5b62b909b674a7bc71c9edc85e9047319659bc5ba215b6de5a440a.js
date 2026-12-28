
/* Version 1.57.15 – Aufgabenkreise, Exportdialoge und robuster XLSX-Export */
(function(){
  /* Aufgabenkreis-Zeilen dürfen während der Eingabe leer sein und deshalb nicht sofort verschwinden. */
  window.syncTaskAreas=function(){
    const care=state.caseData.care;
    care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];
    care.taskAreaDetails=care.taskAreaDetails.map(x=>({
      name:String(x?.name||''),
      consentReservation:!!x?.consentReservation,
      _draft:!!x?._draft
    }));
    care.taskAreas=care.taskAreaDetails.map(x=>String(x.name||'').trim()).filter(Boolean);
  };
  window.updateTaskArea=function(index,prop,value){
    const care=state.caseData.care;
    care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];
    while(care.taskAreaDetails.length<=index)care.taskAreaDetails.push({name:'',consentReservation:false,_draft:true});
    care.taskAreaDetails[index][prop]=prop==='consentReservation'?!!value:String(value||'');
    care.taskAreaDetails[index]._draft=!String(care.taskAreaDetails[index].name||'').trim();
    syncTaskAreas();seedAllReports();saveState();updateCaseHeader();
  };
  window.addTaskArea=function(){
    const care=state.caseData.care;
    care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];
    care.taskAreaDetails.push({name:'',consentReservation:false,_draft:true});
    renderCaseReview();saveState();
    requestAnimationFrame(()=>{
      const inputs=document.querySelectorAll('.task-area-row input[type="text"]');
      inputs[inputs.length-1]?.focus();
    });
  };
  window.removeTaskArea=function(index){
    const care=state.caseData.care;
    care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];
    care.taskAreaDetails.splice(index,1);syncTaskAreas();renderCaseReview();seedAllReports();saveState();
  };

  /* In Export- und Versanddialogen gibt es nur den zentralen Schließen-Button rechts unten. */
  function cleanDuplicateModalActions(){
    const modal=document.getElementById('modal'),body=document.getElementById('modalBody'),title=document.getElementById('modalTitle');
    if(!modal||modal.classList.contains('hidden')||!body)return;
    const label=(title?.textContent||'').trim().toLowerCase();
    // Die Einstellungsseite „Export- und Versandkonten" ist KEIN Export-/Versand-Aktionsdialog
    // (sie hat keinen zentralen Schließen-Button, sondern nur Abbrechen + Speichern in der Fußzeile).
    // Ihr Titel enthält aber „Versand", weshalb der Regex sie fälschlich als Exportdialog erkannte und
    // ihren einzigen Abbrechen-Button entfernte → man musste zwingend speichern. Sie ist eindeutig an
    // ihrer Speichern-Aktion erkennbar und wird hier ausgenommen.
    const isServiceSettings=!!body.querySelector('[onclick*="saveGlobalServiceSettings"]');
    const isExport=!isServiceSettings&&(/export|versand|pdf-paket|zusammenstellung/.test(label)||!!body.querySelector('.export-dialog-modes,.phase3-footer-actions,.phase4-send-grid,.kg-package-box'));
    if(!isExport)return;
    const toRemove=[...body.querySelectorAll('button')].filter(btn=>{
      const text=(btn.textContent||'').trim().toLowerCase();
      const oc=btn.getAttribute('onclick')||'';
      return (text==='schließen'||text==='abbrechen')&&/closeModal\s*\(/.test(oc);
    });
    if(!toRemove.length)return;
    // Das Entfernen selbst ist eine DOM-Änderung im beobachteten Bereich. Ohne
    // kurzzeitiges Abschalten würde der eigene MutationObserver sich dadurch
    // immer wieder selbst erneut auslösen (siehe Freeze beim Export von
    // PDF-Vorlagen).
    modalObserver.disconnect();
    toRemove.forEach(btn=>btn.remove());
    if(modal)modalObserver.observe(modal,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  }
  const modalObserver=new MutationObserver(cleanDuplicateModalActions);
  const modal=document.getElementById('modal');
  if(modal)modalObserver.observe(modal,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  document.addEventListener('click',()=>setTimeout(cleanDuplicateModalActions,0),true);

  function colLettersToNumber(ref){let n=0;for(const ch of String(ref||'').toUpperCase().match(/[A-Z]+/)?.[0]||'A')n=n*26+ch.charCodeAt(0)-64;return n}
  function sortSheetRows(doc){
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)return;
    const rows=[...sheetData.children].filter(x=>x.localName==='row').sort((a,b)=>(+a.getAttribute('r')||0)-(+b.getAttribute('r')||0));
    rows.forEach(row=>{
      const cells=[...row.children].filter(x=>x.localName==='c').sort((a,b)=>colLettersToNumber(a.getAttribute('r'))-colLettersToNumber(b.getAttribute('r')));
      cells.forEach(c=>row.appendChild(c));sheetData.appendChild(row);
    });
  }
  function updateSheetDimension(doc){
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const cells=[...doc.getElementsByTagNameNS(ns,'c')];if(!cells.length)return;
    let maxR=1,maxC=1;
    cells.forEach(c=>{const ref=c.getAttribute('r')||'A1',m=ref.match(/([A-Z]+)(\d+)/i);if(m){maxC=Math.max(maxC,colLettersToNumber(m[1]));maxR=Math.max(maxR,+m[2]||1)}});
    let letters='';for(let n=maxC;n;n=Math.floor((n-1)/26))letters=String.fromCharCode(65+(n-1)%26)+letters;
    let dim=doc.getElementsByTagNameNS(ns,'dimension')[0];
    if(!dim){dim=doc.createElementNS(ns,'dimension');doc.documentElement.insertBefore(dim,doc.documentElement.firstChild)}
    dim.setAttribute('ref',`A1:${letters}${maxR}`);
  }
  window.sortSheetRows=sortSheetRows;
  window.updateSheetDimension=updateSheetDimension;
  function numberToColLetters(n){let s='';while(n>0){const rem=(n-1)%26;s=String.fromCharCode(65+rem)+s;n=Math.floor((n-1)/26)}return s||'A'}
  window.numberToColLetters=numberToColLetters;

  /* Fügt `count` leere Zeilen direkt vor `fromRow` ein: alle Zeilen (und ihre Zellreferenzen)
     ab `fromRow` werden um `count` nach unten verschoben (absteigend verarbeitet, damit sich
     Zeilennummern nicht überschneiden). Dropdown-Validierungen (x14:dataValidations) werden
     mitgezogen. `growFromRow` (Default: fromRow) markiert den Beginn der „Wachstumszone“ des
     gerade erweiterten Abschnitts: Validierungsbereiche, die VOLLSTÄNDIG innerhalb
     [growFromRow, fromRow) liegen ODER über fromRow hinausreichen, werden verlängert (die neuen
     Zeilen erben die Auswahlliste) statt nur verschoben. Das ist nötig, weil manche Vorlagen die
     Validierung nur auf die ursprünglich befüllten Zeilen anwenden (z.B. "B32:B37" bei einer
     9-zeiligen Abschnittskapazität) statt auf den gesamten freien Bereich bis zum nächsten
     Abschnitt – ohne Wachstumszone würde die Prüfung auf „endet genau bei fromRow-1“ solche
     Bereiche fälschlich unverändert lassen. Bereiche komplett vor der Wachstumszone (andere,
     nicht betroffene Abschnitte) werden unverändert gelassen; Bereiche ab `fromRow` werden
     verschoben. */
  function stammdatenInsertRows(doc,fromRow,count,growFromRow){
    if(!count)return;
    const zoneStart=growFromRow??fromRow;
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)return;
    const rows=[...sheetData.getElementsByTagNameNS(ns,'row')].filter(r=>(+r.getAttribute('r')||0)>=fromRow).sort((a,b)=>(+b.getAttribute('r'))-(+a.getAttribute('r')));
    for(const row of rows){
      const newR=(+row.getAttribute('r'))+count;
      row.setAttribute('r',String(newR));
      for(const cell of [...row.getElementsByTagNameNS(ns,'c')]){
        const ref=cell.getAttribute('r')||'',m=ref.match(/^([A-Z]+)(\d+)$/i);
        if(m)cell.setAttribute('r',`${m[1]}${newR}`);
      }
    }
    for(const sqrefEl of [...doc.getElementsByTagNameNS('*','sqref')]){
      const text=(sqrefEl.textContent||'').trim();if(!text)continue;
      const tokens=text.split(/\s+/).map(token=>{
        const m=token.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i);if(!m)return token;
        const c1=m[1],r1=+m[2],c2=m[3]||m[1],r2=m[4]?+m[4]:r1;
        if(r1>=fromRow)return m[3]?`${c1}${r1+count}:${c2}${r2+count}`:`${c1}${r1+count}`;
        if(r2>=fromRow)return `${c1}${r1}:${c2}${r2+count}`;
        /* Bereich liegt komplett innerhalb der Wachstumszone (z.B. eine SGB-Validierung, die
           schon in der Vorlage kürzer war als die volle Abschnittskapazität): auf das ENDE der
           neuen Zone strecken (fromRow+count-1), nicht nur um `count` verlängern – sonst bekommen
           nur die ersten paar neu eingefügten Zeilen die Auswahlliste, während spätere reale
           Einträge (z.B. bei vielen Überlauf-Zeilen) leer ausgehen. */
        if(r1>=zoneStart&&r2<fromRow)return `${c1}${r1}:${c2}${fromRow+count-1}`;
        return token;
      });
      sqrefEl.textContent=tokens.join(' ');
    }
    updateSheetDimension(doc);
  }
  window.stammdatenInsertRows=stammdatenInsertRows;

  /* Gegenstück zu stammdatenInsertRows: entfernt `count` Zeilen ab `fromRow` PHYSISCH (nicht nur
     die Werte leeren) und rückt alles danach um `count` nach oben nach. Nötig, damit gelöschte
     Einträge (z.B. Bankdaten, Versicherungen) nicht als leere, aber weiterhin vorhandene Zeilen
     im Excel-Export zurückbleiben - der Nutzer möchte die Tabelle kompakt halten, nicht nur die
     Zellinhalte geleert sehen. Validierungsbereiche (x14:dataValidations) werden mitgezogen:
     Bereiche komplett nach dem entfernten Block verschieben sich nach oben; Bereiche, die in den
     entfernten Block hineinreichen, werden entsprechend gekürzt (bis hin zum vollständigen
     Entfernen, falls der ganze Bereich im gelöschten Block lag). */
  function stammdatenRemoveRows(doc,fromRow,count){
    if(!count)return;
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)return;
    const allRows=[...sheetData.getElementsByTagNameNS(ns,'row')];
    const toRemoveEnd=fromRow+count;
    for(const row of allRows){
      const rn=+row.getAttribute('r')||0;
      if(rn>=fromRow&&rn<toRemoveEnd)sheetData.removeChild(row);
    }
    const toShift=allRows.filter(row=>{const rn=+row.getAttribute('r')||0;return rn>=toRemoveEnd}).sort((a,b)=>(+a.getAttribute('r'))-(+b.getAttribute('r')));
    for(const row of toShift){
      const newR=(+row.getAttribute('r'))-count;
      row.setAttribute('r',String(newR));
      for(const cell of [...row.getElementsByTagNameNS(ns,'c')]){
        const ref=cell.getAttribute('r')||'',m=ref.match(/^([A-Z]+)(\d+)$/i);
        if(m)cell.setAttribute('r',`${m[1]}${newR}`);
      }
    }
    for(const sqrefEl of [...doc.getElementsByTagNameNS('*','sqref')]){
      const text=(sqrefEl.textContent||'').trim();if(!text)continue;
      const tokens=text.split(/\s+/).map(token=>{
        const m=token.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i);if(!m)return token;
        const c1=m[1],r1=+m[2],c2=m[3]||m[1],r2=m[4]?+m[4]:r1;
        if(r1>=toRemoveEnd)return m[3]?`${c1}${r1-count}:${c2}${r2-count}`:`${c1}${r1-count}`;
        if(r2<fromRow)return token;
        if(r2<toRemoveEnd){
          const newR2=fromRow-1;
          if(newR2<r1)return null;
          return newR2===r1?`${c1}${r1}`:`${c1}${r1}:${c2}${newR2}`;
        }
        const newR2=r2-count;
        return newR2===r1?`${c1}${r1}`:`${c1}${r1}:${c2}${newR2}`;
      }).filter(Boolean);
      sqrefEl.textContent=tokens.join(' ');
    }
    updateSheetDimension(doc);
  }
  window.stammdatenRemoveRows=stammdatenRemoveRows;

  /* Verschiebt EINE Zelle innerhalb derselben Zeile von Spalte `fromCol` nach `toCol` (reines
     Umbenennen der Zellreferenz, keine Zeilen-weite Operation) - genutzt, um die Spalten
     "Zuzahlungsbefreiung"/"Wertmarke" bei mehr als 7 Merkzeichen nach rechts auszuweichen, ohne
     das ganze Blatt spaltenweise verschieben zu müssen (das wäre bei einer einzelnen Datenzeile
     unnötig invasiv). Überschreibt eine eventuell schon vorhandene Zielzelle. */
  function stammdatenMoveCellInRow(doc,rowNum,fromCol,toCol){
    if(fromCol===toCol)return;
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)return;
    const row=[...sheetData.getElementsByTagNameNS(ns,'row')].find(r=>r.getAttribute('r')===String(rowNum));if(!row)return;
    const fromRef=fromCol+rowNum,toRef=toCol+rowNum;
    const cells=[...row.getElementsByTagNameNS(ns,'c')];
    const fromCell=cells.find(c=>c.getAttribute('r')===fromRef);if(!fromCell)return;
    const existingTarget=cells.find(c=>c.getAttribute('r')===toRef);
    if(existingTarget)row.removeChild(existingTarget);
    fromCell.setAttribute('r',toRef);
  }
  /* Verschiebt eine einzelne Zell-Referenz innerhalb der x14:dataValidations-Bereiche (für
     Einzelzell-Validierungen wie "J28"/"K28" bei Zuzahlungsbefreiung/Wertmarke). */
  function stammdatenMoveValidationCellRef(doc,oldRef,newRef){
    if(oldRef===newRef)return;
    for(const sqrefEl of [...doc.getElementsByTagNameNS('*','sqref')]){
      const text=(sqrefEl.textContent||'').trim();if(!text)continue;
      const tokens=text.split(/\s+/).map(t=>t===oldRef?newRef:t);
      sqrefEl.textContent=tokens.join(' ');
    }
  }
  /* Setzt das SPALTEN-ENDE eines Validierungsbereichs, der bei `fromCol${rowNum}` beginnt (z.B.
     "C28:...", Merkzeichen), unabhängig vom bisherigen Endpunkt fest auf `newToCol`. Wichtig:
     verlässt sich NICHT darauf, dass der bisherige Endpunkt einem erwarteten Wert entspricht (ein
     reiner alt->neu-Ersatz würde stillschweigend nichts tun, wenn die Quelldatei bereits einen
     abweichenden - z.B. von Hand angelegten oder aus einem älteren Exportstand stammenden -
     Endpunkt hat, der nicht zur aktuell berechneten Zielspaltenzahl passt). Dadurch bleibt die
     Merkzeichen-Auswahlliste auch dann korrekt, wenn sich die Spaltenzahl zwischen zwei Exporten
     NICHT ändert (delta=0), die Validierung im eingelesenen Blatt aber trotzdem nicht zur
     tatsächlichen Merkzeichen-Spaltenzahl passt. */
  function stammdatenSetColumnValidationEnd(doc,fromCol,rowNum,newToCol,newToRow){
    for(const sqrefEl of [...doc.getElementsByTagNameNS('*','sqref')]){
      const text=(sqrefEl.textContent||'').trim();if(!text)continue;
      const tokens=text.split(/\s+/).map(t=>{
        const m=t.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        if(m&&m[1]===fromCol&&m[2]===String(rowNum))return `${fromCol}${rowNum}:${newToCol}${newToRow}`;
        return t;
      });
      sqrefEl.textContent=tokens.join(' ');
    }
  }
  /* Kopiert die Formatierung (Rahmen etc.) EINER Zelle auf eine andere Spalte DERSELBEN Zeile -
     genutzt, damit neu angelegte Merkzeichen-Spalten (8, 9, ...) denselben Rahmen wie die
     ursprünglichen Merkzeichen-Spalten C-I bekommen, statt unformatiert/randlos zu wirken. */
  function stammdatenCloneCellStyle(doc,rowNum,templateCol,targetCol){
    if(templateCol===targetCol)return;
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)return;
    const row=[...sheetData.getElementsByTagNameNS(ns,'row')].find(r=>r.getAttribute('r')===String(rowNum));if(!row)return;
    const cells=[...row.getElementsByTagNameNS(ns,'c')];
    const templateCell=cells.find(c=>c.getAttribute('r')===templateCol+rowNum);if(!templateCell)return;
    const s=templateCell.getAttribute('s');if(s==null)return;
    const targetRef=targetCol+rowNum;
    let targetCell=cells.find(c=>c.getAttribute('r')===targetRef);
    if(!targetCell){targetCell=doc.createElementNS(ns,'c');targetCell.setAttribute('r',targetRef);row.appendChild(targetCell)}
    if(!targetCell.hasAttribute('s'))targetCell.setAttribute('s',s);
  }

  /* Zeilen, die über die ursprünglich befüllten Vorlagenzeilen hinaus neu beschrieben werden
     (sei es eine bereits vorhandene, aber nie formatierte Vorlagen-Leerzeile, oder eine komplett
     neu eingefügte Zeile), haben KEINE Zell-Formatierung (kein `s`-Attribut, keine Rahmenlinien) -
     sie sehen dadurch trotz vorhandenem Text wie eine "Leerzeile" aus, weil ihnen die Rahmen/
     Formatierung der übrigen Tabelle fehlen. Behebt das, indem die Spalten-Formatierung einer
     garantiert vorhandenen, korrekt formatierten Vorlagenzeile (typischerweise die erste
     Datenzeile des Abschnitts) auf die Zielzeile übertragen wird, bevor Werte hineingeschrieben
     werden. */
  function stammdatenCloneRowStyle(doc,templateRowNum,targetRowNum){
    if(!templateRowNum||templateRowNum===targetRowNum)return;
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)return;
    const rows=[...sheetData.getElementsByTagNameNS(ns,'row')];
    const templateRow=rows.find(r=>r.getAttribute('r')===String(templateRowNum));if(!templateRow)return;
    let targetRow=rows.find(r=>r.getAttribute('r')===String(targetRowNum));
    if(!targetRow){targetRow=doc.createElementNS(ns,'row');targetRow.setAttribute('r',String(targetRowNum));sheetData.appendChild(targetRow)}
    const spans=templateRow.getAttribute('spans');if(spans&&!targetRow.hasAttribute('spans'))targetRow.setAttribute('spans',spans);
    for(const tCell of [...templateRow.getElementsByTagNameNS(ns,'c')]){
      const m=(tCell.getAttribute('r')||'').match(/^([A-Z]+)\d+$/i);if(!m)continue;
      const s=tCell.getAttribute('s');if(s==null)continue;
      const col=m[1],ref=col+targetRowNum;
      let cell=[...targetRow.getElementsByTagNameNS(ns,'c')].find(c=>c.getAttribute('r')===ref);
      if(!cell){cell=doc.createElementNS(ns,'c');cell.setAttribute('r',ref);targetRow.appendChild(cell)}
      if(!cell.hasAttribute('s'))cell.setAttribute('s',s);
    }
  }
  window.stammdatenCloneRowStyle=stammdatenCloneRowStyle;

  /* ===== Rückschreiben der editierbaren Stammdaten (state.caseData) in „01 - Stammdaten“ =====
     Arbeitet mit derselben Header-Erkennung (XLSX.header) wie das Einlesen, damit Schreiben und
     Lesen robust zueinander bleiben. Array-Abschnitte wachsen bei Bedarf über die Vorlagenkapazität
     hinaus (stammdatenInsertRows); Person/Betreuung/Gesundheit/Wohnen sind Skalarfelder in einer
     festen Datenzeile je Abschnitt. */
  function stammdatenColIndex(headerInfo,...aliases){
    if(!headerInfo)return-1;
    for(const alias of aliases){const i=headerInfo.norm.indexOf(norm(alias));if(i>=0)return i}
    return-1;
  }
  function stammdatenClean(v){return(v==null||v==='--')?'':String(v)}
  function stammdatenWriteField(doc,rowNum,headerInfo,value,...aliases){
    const idx=stammdatenColIndex(headerInfo,...aliases);if(idx<0)return;
    phase4SetCell(doc,rowNum,numberToColLetters(idx+1),stammdatenClean(value),false);
  }
  window.stammdatenColIndex=stammdatenColIndex;
  window.stammdatenClean=stammdatenClean;
  window.stammdatenWriteField=stammdatenWriteField;
  function stammdatenSectionEnd(rows,start,nextLabels){
    for(let r=start;r<rows.length;r++){const a=norm(rows[r]?.[0]);if(nextLabels.some(p=>a.includes(norm(p))))return r}
    return rows.length;
  }
  /* Wächst eine Array-Sektion (falls nötig) und schreibt jeden state-Eintrag in eine Zeile;
     überzählige Vorlagenzeilen (mehr Zeilen als Einträge) werden geleert. Gibt den neu
     hinzugekommenen Zeilen-Shift zurück, den nachfolgende Abschnitte berücksichtigen müssen. */
  /* Wächst eine Array-Sektion (falls nötig) und schreibt jeden state-Eintrag in eine Zeile;
     überzählige Vorlagenzeilen (mehr Zeilen als Einträge) werden geleert. Gibt den neu
     hinzugekommenen Zeilen-Shift zurück, den nachfolgende Abschnitte berücksichtigen müssen.
     Wichtig: headerInfo.r ist die 0-indexierte Array-Position der Kopfzeile (wie von XLSX.header
     geliefert); die zugehörige EXCEL-Zeilennummer der Kopfzeile ist headerInfo.r+1, die der
     ersten Datenzeile also headerInfo.r+2 (nicht +1 – das war ein früherer Off-by-one-Fehler). */
  /* Schreibt die tatsächlich vorhandenen Einträge (list.length Zeilen). Kapazitätszeilen DANACH
     werden geleert, damit ein vom Nutzer gelöschter Eintrag nicht als Excel-Karteileiche
     zurückbleibt (z.B. Bankdaten/Vermögensverwaltung: Eintrag entfernen -> Zeile muss beim
     nächsten Export wirklich leer sein) – außer `isHintRow` erkennt die Zeile als unangetastete
     Vorlagen-Hinweiszeile (z.B. "Wohngeld"/"Arbeitgeber"/"Sonstiges" beim Leistungsbezug, die nie
     ein echter, gelöschter Eintrag war und deren Beschriftung erhalten bleiben soll). */
  function stammdatenWriteArraySection(doc,headerInfo,shift,nextSectionLabels,entries,columnDefs,isHintRow){
    if(!headerInfo)return 0;
    const rowsSnapshot=headerInfo.__rows;
    const dataStartIdx=headerInfo.r+1;
    const dataEndIdx=stammdatenSectionEnd(rowsSnapshot,dataStartIdx,nextSectionLabels);
    const capacity=Math.max(0,dataEndIdx-dataStartIdx);
    const list=entries||[];
    const needed=Math.max(0,(list.length+1)-capacity);
    const baseExcelRow=headerInfo.r+2+shift;
    let added=0;
    if(needed>0){stammdatenInsertRows(doc,baseExcelRow+capacity,needed,baseExcelRow);added=needed}
    for(let i=0;i<list.length;i++){
      const rn=baseExcelRow+i,entry=list[i]||{};
      stammdatenCloneRowStyle(doc,baseExcelRow,rn);
      for(const[prop,...aliases]of columnDefs)stammdatenWriteField(doc,rn,headerInfo,entry[prop],...aliases);
    }
    for(let i=list.length;i<capacity+added;i++){
      const rawRow=rowsSnapshot[dataStartIdx+i];
      if(rawRow&&isHintRow&&isHintRow(headerInfo,rawRow))continue;
      const rn=baseExcelRow+i;
      for(const[prop,...aliases]of columnDefs)stammdatenWriteField(doc,rn,headerInfo,'',...aliases);
    }
    /* Reine Wertleerung reicht nicht - der Nutzer möchte die Excel-Datei kompakt halten, d.h.
       gelöschte Einträge sollen die Zeile selbst verschwinden lassen, nicht nur ihren Inhalt.
       Abschnitte mit Vorlagen-Hinweiszeilen (aktuell nur Leistungsbezug, siehe isHintRow) werden
       davon ausgenommen, da dort das Entfernen von Zeilen die Wohngeld/Arbeitgeber/Sonstiges-
       Hinweise dauerhaft löschen würde. */
    let removed=0;
    if(!isHintRow){
      const currentCapacity=capacity+added;
      const desiredCapacity=list.length+1;
      if(currentCapacity>desiredCapacity){
        removed=currentCapacity-desiredCapacity;
        stammdatenRemoveRows(doc,baseExcelRow+desiredCapacity,removed);
      }
    }
    return added-removed;
  }
  /* Leistungsbezug-Vorlagenzeilen mit Kategorie-Hinweis ("Wohngeld"/"Arbeitgeber"/"Sonstiges"),
     aber sonst leer: wurden nie als echter Eintrag importiert (extractMaster überspringt sie) und
     sollen beim Leeren überzähliger Kapazitätszeilen nicht angetastet werden. */
  function stammdatenBenefitsHintRow(headerInfo,rawRow){
    const catIdx=stammdatenColIndex(headerInfo,'Leistungsbezug');
    if(catIdx<0||!String(rawRow[catIdx]||'').trim())return false;
    const otherAliasGroups=[['Antragsberechtigungsgrundlage'],['Art der Leistung'],['Antragsstellung am','Antragsstellung am…'],['Laufzeit bis','Laufzeit bis…'],['Leistungsträger'],['Aktenzeichen']];
    return !otherAliasGroups.some(aliases=>{const idx=stammdatenColIndex(headerInfo,...aliases);return idx>=0&&String(rawRow[idx]||'').trim()});
  }
  /* Für Abschnitte mit fester, bekannter Typmenge (Personenidentifikationsnummern, Vorsorge):
     vorhandene Zeilen werden per Typ-Label gematcht; nur wirklich neue, unbekannte Typen
     erzeugen eine neue Zeile. Neue Zeilen werden DIREKT NACH der letzten belegten Zeile
     eingefügt (nicht erst am Ende des Abschnitts) – das vermeidet eine sichtbare Lücke
     zwischen alten und neuen Einträgen. Vorhandene freie Zeilen werden zuerst genutzt, bevor
     das Blatt tatsächlich erweitert wird; danach bleibt wieder mindestens eine freie Zeile übrig. */
  function stammdatenWriteFixedTypeSection(doc,headerInfo,shift,nextSectionLabels,entries,typeMatcher,columnDefs){
    if(!headerInfo)return 0;
    const rowsSnapshot=headerInfo.__rows;
    const dataStartIdx=headerInfo.r+1;
    const dataEndIdx=stammdatenSectionEnd(rowsSnapshot,dataStartIdx,nextSectionLabels);
    const typeColIdx=stammdatenColIndex(headerInfo,'Art');
    const unmatched=[];
    const matchedIndices=new Set();
    let lastTypedIdx=dataStartIdx-1;
    for(let r=dataStartIdx;r<dataEndIdx;r++){
      if(String((rowsSnapshot[r]||[])[typeColIdx]||'').trim())lastTypedIdx=r;
    }
    for(const entry of entries||[]){
      let matchedIdx=-1;
      for(let r=dataStartIdx;r<dataEndIdx;r++){
        const label=(rowsSnapshot[r]||[])[typeColIdx];
        if(typeMatcher(entry,label)){matchedIdx=r;break}
      }
      if(matchedIdx>=0){
        matchedIndices.add(matchedIdx);
        const rn=matchedIdx+1+shift;
        for(const[prop,...aliases]of columnDefs)stammdatenWriteField(doc,rn,headerInfo,entry[prop],...aliases);
      }else unmatched.push(entry);
    }
    /* Vorlagenzeilen mit bekanntem Typ, für die aktuell kein Eintrag mehr vorliegt (z.B. vom
       Nutzer entfernt), werden geleert (nur die Datenspalten, nicht die Typ-Spalte A), damit
       keine veralteten Werte stehen bleiben. */
    for(let r=dataStartIdx;r<dataEndIdx;r++){
      if(matchedIndices.has(r))continue;
      const label=(rowsSnapshot[r]||[])[typeColIdx];if(!String(label||'').trim())continue;
      const rn=r+1+shift;
      for(const[prop,...aliases]of columnDefs)stammdatenWriteField(doc,rn,headerInfo,'',...aliases);
    }
    let added=0;
    if(unmatched.length){
      const blankRowsAvailable=Math.max(0,dataEndIdx-1-lastTypedIdx);
      const needed=Math.max(0,(unmatched.length+1)-blankRowsAvailable);
      const insertAtExcelRow=lastTypedIdx+2+shift;
      if(needed>0){stammdatenInsertRows(doc,insertAtExcelRow+blankRowsAvailable,needed,insertAtExcelRow);added=needed}
      const styleTemplateRow=dataStartIdx+1+shift;
      unmatched.forEach((entry,i)=>{
        const rn=insertAtExcelRow+i;
        stammdatenCloneRowStyle(doc,styleTemplateRow,rn);
        phase4SetCell(doc,rn,'A',stammdatenClean(entry.label||entry.type||''),false);
        for(const[prop,...aliases]of columnDefs)stammdatenWriteField(doc,rn,headerInfo,entry[prop],...aliases);
      });
    }
    return added;
  }
  const STAMMDATEN_HASH_KEY_V160=(typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02')+':last-stammdaten-excel-hash';
  function stammdatenRelevantSnapshot(){
    const d=state.caseData||{};
    return{person:d.person,care:d.care,health:d.health,benefits:d.benefits,identifiers:d.identifiers,insurances:d.insurances,banks:d.banks,assetManagement:d.assetManagement,accommodation:d.accommodation,provisions:d.provisions,socialNetwork:d.socialNetwork};
  }
  function stammdatenStableHash(){
    let text='';try{text=JSON.stringify(stammdatenRelevantSnapshot())}catch(_e){return''}
    let hash=2166136261;for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619)}
    return(hash>>>0).toString(16)+'-'+text.length;
  }
  window.stammdatenPendingExcelChanges=function(){
    if(!parsedMasterArchive?.archive)return false;
    let saved='';try{saved=localStorage.getItem(STAMMDATEN_HASH_KEY_V160)||''}catch(_e){}
    const current=stammdatenStableHash();
    return!!current&&current!==saved;
  };
  function stammdatenMarkSynced(){try{localStorage.setItem(STAMMDATEN_HASH_KEY_V160,stammdatenStableHash())}catch(_e){}}

  /* Hauptfunktion: schreibt alle editierbaren Stammdaten-Abschnitte in `doc` (bereits geparstes
     Sheet-XML von „01 - Stammdaten“). `rows` ist der VOR jeder Änderung eingelesene Zeilen-Snapshot
     (XLSX.sheet-Ergebnis), damit alle Abschnittspositionen konsistent zueinander bleiben. `shift`
     sammelt die durch vorherige (weiter oben im Blatt liegende) Zeilen-Einfügungen entstandene
     Verschiebung auf, damit spätere Abschnitte ihre tatsächliche aktuelle Zeile in `doc` finden.
     Gibt true zurück, wenn mindestens ein Abschnitt gefunden und geschrieben wurde. */
  function stammdatenApplyEdits(doc,rows){
    const d=state.caseData;let found=false,shift=0;
    const header=labels=>{const h=XLSX.header(rows,labels);if(h)h.__rows=rows;return h};

    const pH=header(['Vorname','Nachname']);
    if(pH){
      const rn=pH.r+2+shift;
      stammdatenWriteField(doc,rn,pH,d.person.firstName,'Vorname');
      stammdatenWriteField(doc,rn,pH,d.person.lastName,'Nachname');
      stammdatenWriteField(doc,rn,pH,d.person.birthName,'Geburtsname','Geburtsanme');
      stammdatenWriteField(doc,rn,pH,d.person.salutation,'Anrede');
      stammdatenWriteField(doc,rn,pH,d.person.title,'Titel');
      stammdatenWriteField(doc,rn,pH,d.person.gender,'Geschlecht');
      stammdatenWriteField(doc,rn,pH,d.person.nationality,'Nationalität 1');
      stammdatenWriteField(doc,rn,pH,d.person.nationality2,'Nationalität 2');
      stammdatenWriteField(doc,rn,pH,d.person.maritalStatus,'Familienstand');
      stammdatenWriteField(doc,rn,pH,d.person.maritalSince,'Familienstand seit','Familienstand seit…');
      stammdatenWriteField(doc,rn,pH,d.person.religion,'Religionszugehörigkeit');
      found=true;
    }

    const bH=header(['Geburtsdatum','Geburtsort']);
    if(bH){
      const rn=bH.r+2+shift;
      stammdatenWriteField(doc,rn,bH,d.person.birthDate,'Geburtsdatum');
      stammdatenWriteField(doc,rn,bH,d.person.birthPlace,'Geburtsort');
      stammdatenWriteField(doc,rn,bH,d.person.birthCountry,'Geburtsland');
      found=true;
    }

    const aH=header(['Straße','Hausnummer','PLZ','Ort']);
    if(aH){
      const rn=aH.r+2+shift;
      stammdatenWriteField(doc,rn,aH,d.person.street,'Straße');
      stammdatenWriteField(doc,rn,aH,d.person.houseNumber??d.person.house,'Hausnummer');
      stammdatenWriteField(doc,rn,aH,d.person.houseLetter,'Hausbuchstabe');
      stammdatenWriteField(doc,rn,aH,d.person.postalCode??d.person.postal,'PLZ');
      stammdatenWriteField(doc,rn,aH,d.person.city,'Ort');
      stammdatenWriteField(doc,rn,aH,d.person.postbox,'Postfach');
      stammdatenWriteField(doc,rn,aH,d.person.foreignCity,'Ort (Ausland)');
      stammdatenWriteField(doc,rn,aH,d.person.country,'Land');
      stammdatenWriteField(doc,rn,aH,d.person.institution,'Institution');
      /* Telefon/Mobil/Fax: seit dem Kontakt-Editor (person-contact-editor-v160) liegen Vorwahl und
         Nummer getrennt in person.landlineArea/landlineNumber etc. vor und werden hier auch
         getrennt in ihre jeweilige Excel-Spalte geschrieben. Fällt das (z.B. bei einem alten
         JSON-Stand ohne diese Felder) auf das frühere kombinierte Anzeigefeld zurück, in dem Fall
         wird die Vorwahlspalte beim Leeren des kombinierten Feldes mitgeleert, damit keine
         verwaiste alte Vorwahl ohne zugehörige Nummer stehen bleibt. */
      function writeSplitPhone(areaProp,numberProp,combinedVal,areaCol,numberCol){
        if(d.person[areaProp]!==undefined||d.person[numberProp]!==undefined){
          stammdatenWriteField(doc,rn,aH,d.person[numberProp],numberCol);
          stammdatenWriteField(doc,rn,aH,d.person[areaProp],areaCol);
        }else{
          stammdatenWriteField(doc,rn,aH,combinedVal,numberCol);
          if(!combinedVal)stammdatenWriteField(doc,rn,aH,'',areaCol);
        }
      }
      writeSplitPhone('landlineArea','landlineNumber',d.person.landline??d.person.phone,'Vorwahl Telefon','Telefon');
      writeSplitPhone('mobileArea','mobileNumber',d.person.mobile,'Vorwahl Mobil','Mobil');
      stammdatenWriteField(doc,rn,aH,d.person.email,'Mail');
      writeSplitPhone('faxArea','faxNumber',d.person.fax,'Vorwahl Fax','Fax');
      found=true;
    }

    const careH=header(['Behörde','Ort','Aktenzeichen']);
    if(careH){
      const careDataStartIdx=careH.r+1;
      const careDataEndIdx=stammdatenSectionEnd(rows,careDataStartIdx,['Aufgabenkreise']);
      const kindIdx=stammdatenColIndex(careH,'Behörde');
      for(let r=careDataStartIdx;r<careDataEndIdx;r++){
        const kind=norm((rows[r]||[])[kindIdx]);if(!kind)continue;
        const rn=r+1+shift;
        if(kind.includes('gericht')){
          stammdatenWriteField(doc,rn,careH,d.care.courtCity,'Ort');
          stammdatenWriteField(doc,rn,careH,d.care.fileNumber,'Aktenzeichen');
          stammdatenWriteField(doc,rn,careH,d.care.requestDate??d.care.preliminaryOrderDate,'eA vom','eA vom…');
          stammdatenWriteField(doc,rn,careH,d.care.handoverDate??d.care.officeHandoverDate,'Übergabe an Geschäftsstelle am','Übergabe an Geschäftsstelle am…');
          stammdatenWriteField(doc,rn,careH,d.care.orderDate,'Beschluss vom','Beschluss vom…');
          stammdatenWriteField(doc,rn,careH,d.care.startDate,'Betreuung seit','Betreuung seit…');
          stammdatenWriteField(doc,rn,careH,d.care.reportPeriod,'Berichtzeitraum','Berichtszeitraum');
          stammdatenWriteField(doc,rn,careH,d.care.endDate,'Betreuungsende am','Betreuungsende am…');
          stammdatenWriteField(doc,rn,careH,d.care.reviewDate,'Gerichtl. Überprüfung bis','Gerichtl. Überprüfung bis…');
          stammdatenWriteField(doc,rn,careH,d.care.takeoverDate,'Übernahme der Betreuung','Übernahme der Betreuung…');
          stammdatenWriteField(doc,rn,careH,d.care.homePlacement,'Heimunterbringung','Heimunterbringung / betreutes Wohnen');
          /* Vergütungsangaben (25.08.2026): drei eigene Spalten am ENDE der Gerichtszeilen-
             Kopfzeile. Fehlen sie der Mappe noch (Alt-Mappe, die nie durch den v255-Spalten-
             Nachrüster lief), werden sie nach dem Merkzeichen-Muster samt Kopfzelle nachgerüstet —
             sonst schriebe stammdatenWriteField still ins Leere und der erste Export einer
             Alt-Mappe verlöre genau diese drei Angaben. In die Excel kommt der KLARTEXT
             (__careVerguetungCodeZuText), nicht der interne Antrags-Code. */
          const vgKopfRn=careH.r+1+shift,vgVorlageCol=numberToColLetters(stammdatenColIndex(careH,'Aktenzeichen')+1);
          for(const[vgPath,vgLabel]of(window.__careVerguetungSpalten||[])){
            if(stammdatenColIndex(careH,vgLabel)<0){
              let vgLetzte=-1;for(let c=0;c<careH.row.length;c++){if(String(careH.row[c]??'').trim())vgLetzte=c}
              const vgCol=numberToColLetters(vgLetzte+2);
              stammdatenCloneCellStyle(doc,vgKopfRn,vgVorlageCol,vgCol);
              stammdatenCloneCellStyle(doc,rn,vgVorlageCol,vgCol);
              phase4SetCell(doc,vgKopfRn,vgCol,vgLabel,false);
              careH.row[vgLetzte+1]=vgLabel;careH.norm[vgLetzte+1]=norm(vgLabel);
            }
            stammdatenWriteField(doc,rn,careH,window.__careVerguetungCodeZuText(vgPath,d.care[vgPath.split('.')[1]]),vgLabel);
          }
        }else{
          stammdatenWriteField(doc,rn,careH,d.care.authorityCity,'Ort');
          stammdatenWriteField(doc,rn,careH,d.care.authorityFileNumber,'Aktenzeichen');
        }
      }
      found=true;
    }

    /* Aufgabenkreise: spaltenbasiert, bewusst nicht automatisch um weitere Spalten erweitert
       (würde praktisch das gesamte Sheet umschreiben) – bei Überschreitung nur Warnung.
       taskCell.r/.c sind 0-indexierte Array-Positionen; die Werte-Zeile liegt (als Array-Index)
       bei taskCell.r+1, als Excel-Zeilennummer also bei taskCell.r+2 (Einwilligungszeile +3). */
    const taskCell=XLSX.findCell(rows,'Umfang der Betreuung');
    if(taskCell){
      /* Die Spaltenbeschriftungen ("Aufgabenkreis 1".."Aufgabenkreis 9") stehen in DERSELBEN
         Zeile wie "Umfang der Betreuung" (taskCell.r), nicht in der Zeile darunter – die Zeile
         darunter enthält bereits die aktuell eingetragenen WERTE, nicht die Vorlagenkapazität.
         Vorher wurde fälschlich rows[taskCell.r+1] gelesen, wodurch die Kapazität auf die Anzahl
         der schon gefüllten Aufgabenkreise verkürzt wurde und "Hinzufügen" über diese Zahl
         hinaus stillschweigend nichts mehr schrieb. */
      const labelRow=rows[taskCell.r]||[];
      let capacity=0;for(let c=taskCell.c+1;c<60;c++){if(String(labelRow[c]??'').trim())capacity=c-taskCell.c;else if(capacity)break}
      if(!capacity)capacity=9;
      const details=d.care.taskAreaDetails||[];
      if(details.length>capacity)toast(`Achtung: ${details.length} Aufgabenkreise vorhanden, die Vorlage bietet aber nur ${capacity} Spalten. Überzählige Aufgabenkreise wurden NICHT in die Excel-Datei übernommen.`);
      const areaRow=taskCell.r+2+shift,consentRow=taskCell.r+3+shift;
      for(let i=0;i<capacity;i++){
        const col=numberToColLetters(taskCell.c+1+i+1),entry=details[i];
        phase4SetCell(doc,areaRow,col,stammdatenClean(entry?.name),false);
        phase4SetCell(doc,consentRow,col,entry?.consentReservation?'x':'',false);
      }
      found=true;
    }

    const healthH=header(['Pflegegrad','GdB']);
    if(healthH){
      const rn=healthH.r+2+shift;
      const headerRowNum=healthH.r+1+shift;
      stammdatenWriteField(doc,rn,healthH,d.health.careLevel,'Pflegegrad');
      stammdatenWriteField(doc,rn,healthH,d.health.disabilityDegree,'GdB');
      /* Die Vorlage sieht nur 7 Merkzeichen-Spalten (Spalten C-I) vor; Zuzahlungsbefreiung und
         Wertmarke stehen direkt dahinter. Braucht der Nutzer mehr als 7 Merkzeichen, weichen
         Zuzahlungsbefreiung/Wertmarke (samt ihrer Dropdown-Validierung und ihrem aktuellen Wert)
         entsprechend nach rechts aus, statt die überzähligen Merkzeichen stillschweigend zu
         verwerfen. Wird die Liste später wieder kürzer, rutschen sie automatisch zurück. */
      const marks=d.health.marks||[];
      const mzStartIdx=stammdatenColIndex(healthH,'Merkzeichen 1');
      const zbIdx=stammdatenColIndex(healthH,'Zuzahlungsbefreiung');
      const wmIdx=stammdatenColIndex(healthH,'Wertmarke');
      const zbVal=d.health.copaymentExemptionYear??d.health.copayExemption;
      const wmVal=d.health.valueStamp??d.health.valueMark;
      if(mzStartIdx>=0&&zbIdx>=0&&wmIdx>=0){
        const currentMzCount=zbIdx-mzStartIdx;
        const desiredMzCount=Math.max(7,marks.length);
        const delta=desiredMzCount-currentMzCount;
        /* stammdatenColIndex liest die ursprünglichen Spaltenüberschriften; nach dem Verschieben
           zeigen zbIdx/wmIdx also NICHT mehr auf die richtige Spalte - deshalb werden
           Zuzahlungsbefreiung/Wertmarke hier direkt über die neu berechnete Spalte geschrieben,
           statt erneut über stammdatenWriteField(...,'Zuzahlungsbefreiung'/'Wertmarke') aufzulösen. */
        if(delta!==0){
          const zbCol=numberToColLetters(zbIdx+1),wmCol=numberToColLetters(wmIdx+1);
          const newZbCol=numberToColLetters(zbIdx+1+delta),newWmCol=numberToColLetters(wmIdx+1+delta);
          stammdatenMoveCellInRow(doc,headerRowNum,zbCol,newZbCol);
          stammdatenMoveCellInRow(doc,headerRowNum,wmCol,newWmCol);
          stammdatenMoveCellInRow(doc,rn,zbCol,newZbCol);
          stammdatenMoveCellInRow(doc,rn,wmCol,newWmCol);
          stammdatenMoveValidationCellRef(doc,zbCol+rn,newZbCol+rn);
          stammdatenMoveValidationCellRef(doc,wmCol+rn,newWmCol+rn);
          if(delta<0){
            for(let colIdx=mzStartIdx+desiredMzCount;colIdx<mzStartIdx+currentMzCount;colIdx++){
              const col=numberToColLetters(colIdx+1);
              phase4SetCell(doc,rn,col,'',false);
              phase4SetCell(doc,headerRowNum,col,'',false);
            }
          }
        }
        /* Die Merkzeichen-Dropdown-Validierung ("C28:I29" o.ä.) muss auf die aktuell benötigte
           Spaltenzahl gesetzt werden - UNABHÄNGIG davon, ob sich delta gerade geändert hat. Sonst
           bleibt eine bereits beim Einlesen "falsche" Validierung (z.B. aus einer von Hand
           angelegten Testdatei oder einem älteren Exportstand, bei dem die Spaltenzahl zufällig
           schon zur aktuellen Merkzeichen-Anzahl passt) dauerhaft unkorrigiert, weil delta=0
           diesen Reparaturschritt sonst nie auslösen würde. */
        const firstMzCol=numberToColLetters(mzStartIdx+1);
        const lastMzCol=numberToColLetters(mzStartIdx+desiredMzCount);
        stammdatenSetColumnValidationEnd(doc,firstMzCol,rn,lastMzCol,rn+1);
        /* Neu angelegte Merkzeichen-Spalten (8, 9, ...) übernehmen sonst keine Formatierung -
           Rahmen der ersten Merkzeichen-Spalte (C) als Vorlage auf sie kopieren. */
        const mzStyleTemplateCol=numberToColLetters(mzStartIdx+1);
        for(let i=1;i<=desiredMzCount;i++){
          const col=numberToColLetters(mzStartIdx+i);
          if(i>7){stammdatenCloneCellStyle(doc,headerRowNum,mzStyleTemplateCol,col);stammdatenCloneCellStyle(doc,rn,mzStyleTemplateCol,col)}
          phase4SetCell(doc,rn,col,stammdatenClean(marks[i-1]),false);
          if(i>7)phase4SetCell(doc,headerRowNum,col,`Merkzeichen ${i}`,false);
        }
        phase4SetCell(doc,rn,numberToColLetters(zbIdx+1+delta),stammdatenClean(zbVal),false);
        phase4SetCell(doc,rn,numberToColLetters(wmIdx+1+delta),stammdatenClean(wmVal),false);
      }else{
        stammdatenWriteField(doc,rn,healthH,zbVal,'Zuzahlungsbefreiung');
        stammdatenWriteField(doc,rn,healthH,wmVal,'Wertmarke');
      }
      found=true;
    }

    const benH=header(['Leistungsbezug','Art der Leistung','Leistungsträger']);
    if(benH){
      const entries=(d.benefits||[]).map(e=>({...e,__category:e.category??e.type,__benefitName:e.benefitName??e.benefit,__applicationDate:e.applicationDate??e.from,__validUntil:e.validUntil??e.to}));
      shift+=stammdatenWriteArraySection(doc,benH,shift,['Personenidentifikationsnummern'],entries,[
        ['__category','Leistungsbezug'],['basis','Antragsberechtigungsgrundlage'],['__benefitName','Art der Leistung'],
        ['__applicationDate','Antragsstellung am','Antragsstellung am…'],['__validUntil','Laufzeit bis','Laufzeit bis…'],
        ['provider','Leistungsträger'],['fileNumber','Aktenzeichen']
      ],stammdatenBenefitsHintRow);
      found=true;
    }

    const idH=header(['Art','Nummer','Laufzeit bis','Status']);
    if(idH){
      shift+=stammdatenWriteFixedTypeSection(doc,idH,shift,['Versicherungen','Versicherung'],d.identifiers||[],
        (entry,label)=>norm(label)===norm(entry.type||''),
        [['number','Nummer'],['validUntil','Laufzeit bis'],['status','Status']]
      );
      found=true;
    }

    const insH=header(['Versicherung','Institutionsname','Versicherungsnummer']);
    if(insH){
      shift+=stammdatenWriteArraySection(doc,insH,shift,['Bankdaten'],d.insurances||[],[
        ['type','Versicherung'],['institution','Institutionsname'],['number','Versicherungsnummer']
      ]);
      found=true;
    }

    const bankH=header(['Kontoart','Institutionsname','IBAN','BIC']);
    if(bankH){
      shift+=stammdatenWriteArraySection(doc,bankH,shift,['Vermögensverwaltung'],d.banks||[],[
        ['type','Kontoart'],['institution','Institutionsname'],['iban','IBAN'],['bic','BIC']
      ]);
      found=true;
    }

    const amH=header(['Taschengeld-/Wochengeld-/Monatsgeld','Betrag in €','Verfügungsstellung via']);
    if(amH){
      shift+=stammdatenWriteArraySection(doc,amH,shift,['Wohnung und Aufenthalt'],d.assetManagement||[],[
        ['type','Taschengeld-/Wochengeld-/Monatsgeld'],['amount','Betrag in €'],['method','Verfügungsstellung via','Verfügungsstellung via…']
      ]);
      found=true;
    }

    const accH=header(['Unterkunftsart','Miete / Unterbringungskosten monatlich in €']);
    if(accH){
      const rn=accH.r+2+shift;
      stammdatenWriteField(doc,rn,accH,d.accommodation.type,'Unterkunftsart');
      stammdatenWriteField(doc,rn,accH,d.accommodation.monthlyCost??d.accommodation.basicRent,'Miete / Unterbringungskosten monatlich in €');
      stammdatenWriteField(doc,rn,accH,d.accommodation.serviceCosts,'Nebenkosten in €');
      stammdatenWriteField(doc,rn,accH,d.accommodation.electricityCosts,'Nebenkosten Strom in €');
      stammdatenWriteField(doc,rn,accH,d.accommodation.gasCosts,'Nebenkosten Gas in €');
      stammdatenWriteField(doc,rn,accH,d.accommodation.heating??d.accommodation.heatingType,'Heizung');
      stammdatenWriteField(doc,rn,accH,d.accommodation.hotWaterPreparation??d.accommodation.hotWater,'Warmwasseraufbereitung');
      found=true;
    }

    const provH=header(['Art','Status','Aktenzeichen']);
    if(provH){
      const provEntries=Object.entries(d.provisions||{}).map(([key,p])=>({key,label:p.label,status:p.status,fileNumber:p.fileNumber}));
      shift+=stammdatenWriteFixedTypeSection(doc,provH,shift,['Soziales Netzwerk'],provEntries,
        (entry,label)=>typeof provisionKey==='function'&&provisionKey(label)===entry.key,
        [['status','Status'],['fileNumber','Aktenzeichen']]
      );
      found=true;
    }

    const socialH=header(['Status','Rolle','Rollendetail','Vorname','Nachname']);
    if(socialH){
      shift+=stammdatenWriteArraySection(doc,socialH,shift,[],d.socialNetwork||[],[
        ['status','Status'],['role','Rolle'],['detail','Rollendetail'],['salutation','Anrede'],['title','Titel'],
        ['firstName','Vorname'],['lastName','Nachname'],['institution','Institution'],['birthName','Geburtsname'],
        ['birthDate','Geburtsdatum'],['birthPlace','Geburtsort'],['birthCountry','Geburtsland'],['nationality','Staatsangehörigkeit'],
        ['religion','Religionszugehörigkeit'],['street','Straße'],['house','Hausnummer'],['houseLetter','Hausbuchstabe'],
        ['postal','PLZ'],['city','Ort'],['postbox','Postfach'],['foreignAddress','Auslandsadresse'],
        ['phoneArea','Vorwahl Telefon'],['phone','Telefon'],['mobileArea','Vorwahl Mobil'],['mobile','Mobil'],
        ['email','Mail'],['faxArea','Vorwahl Fax'],['fax','Fax'],
        ['fileNumber','Aktenzeichen'],['reference','Vorgangsnummer'],['iban','Bankverbindung (IBAN)'],
        ['bic','Bankverbindung (BIC)'],['bankName','Bankname']
      ]);
      found=true;
    }

    return found;
  }

  async function rawDeflate(data){
    if(typeof CompressionStream==='undefined')return null;
    try{const cs=new CompressionStream('deflate-raw');return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(cs)).arrayBuffer())}catch(_){return null}
  }
  async function buildCompatibleZip(entries){
    const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;const dt=phase4DosTime();
    for(const ent of entries){
      const name=enc.encode(ent.name),data=ent.data instanceof Uint8Array?ent.data:new Uint8Array(ent.data),compressed=await rawDeflate(data),use=compressed&&compressed.length<data.length,packed=use?compressed:data,method=use?8:0,crc=phase4Crc32(data),flags=0x0800;
      const local=phase4Cat([phase4U32(0x04034b50),phase4U16(20),phase4U16(flags),phase4U16(method),phase4U16(dt.time),phase4U16(dt.date),phase4U32(crc),phase4U32(packed.length),phase4U32(data.length),phase4U16(name.length),phase4U16(0),name,packed]);locals.push(local);
      const central=phase4Cat([phase4U32(0x02014b50),phase4U16(0x0314),phase4U16(20),phase4U16(flags),phase4U16(method),phase4U16(dt.time),phase4U16(dt.date),phase4U32(crc),phase4U32(packed.length),phase4U32(data.length),phase4U16(name.length),phase4U16(0),phase4U16(0),phase4U16(0),phase4U16(0),phase4U32(0),phase4U32(offset),name]);centrals.push(central);offset+=local.length;
    }
    const centralSize=centrals.reduce((a,b)=>a+b.length,0),eocd=phase4Cat([phase4U32(0x06054b50),phase4U16(0),phase4U16(0),phase4U16(entries.length),phase4U16(entries.length),phase4U32(centralSize),phase4U32(offset),phase4U16(0)]);
    return phase4Cat([...locals,...centrals,eocd]);
  }
  window.phase4DownloadUpdatedWorkbook=async function(){
    try{
      if(!parsedMasterArchive?.archive){toast('Bitte die Stammdaten-Arbeitsmappe zunächst erneut einlesen.');return}
      const eligible=phase4History().filter(e=>['sent','printed'].includes(e.status));
      const stammdatenDirty=typeof window.stammdatenPendingExcelChanges==='function'&&window.stammdatenPendingExcelChanges();
      const dokuDirty=typeof window.dokuPendingExcelChanges==='function'&&window.dokuPendingExcelChanges();
      const replacements=new Map();
      let historyRowsWritten=0,stammdatenWritten=false,dokuWritten=false,healthWritten=false;
      const healthHasData=(typeof window.__hiHasHealthData==='function'&&window.__hiHasHealthData());
      const approvalsHasData=(typeof window.__apHasData==='function'&&window.__apHasData());let approvalsWritten=false;
      const hkHasData=(typeof window.__hkHasData==='function'&&window.__hkHasData());let hkWritten=false;
      const vaHasData=(typeof window.__vaHasData==='function'&&window.__vaHasData());let vaWritten=false;
      const luHasData=(typeof window.__luHasData==='function'&&window.__luHasData());let luWritten=false;
      const frxHasData=(typeof window.__frxHasData==='function'&&window.__frxHasData());let frxWritten=false;
      const gdpHasData=(typeof window.__gdpHasData==='function'&&window.__gdpHasData());let gdpWritten=false;
      const zusatzHasData=(typeof window.__zusatzblaetterHabenDatenV255==='function'&&window.__zusatzblaetterHabenDatenV255());let zusatzWritten=false;
      // Auch ohne Versandvorgänge/Stammdaten-/Doku-Änderungen laufen lassen, sobald es Fach-Blattdaten
      // (Gesundheit/Genehmigungen/Kassenbuch/Vermögen/Lebensunterhalt/Fristen/Bedarfe & Wille) zu injizieren gibt -
      // sonst würden diese Blätter (u.a. „03 - Fristen") nie in die Arbeitsmappe geschrieben.
      if(!eligible.length&&!stammdatenDirty&&!dokuDirty&&!healthHasData&&!approvalsHasData&&!hkHasData&&!vaHasData&&!luHasData&&!frxHasData&&!gdpHasData&&!zusatzHasData){toast('Es gibt weder bestätigte Versand-/Druckvorgänge noch geänderte Stammdaten/Dokumentation noch Fach-Blattdaten (Gesundheit/Genehmigungen/Kassenbuch/Vermögen/Lebensunterhalt/Fristen/Bedarfe & Wille) zu übernehmen.');return}

      if(eligible.length){
        const sh=parsedMasterArchive.sheets.find(x=>norm(x.name)===norm('02 - Betreuungsverlauf'));if(!sh?.path)throw new Error('Arbeitsmappe „02 - Betreuungsverlauf“ wurde nicht gefunden.');
        const oldRows=await XLSX.sheet(parsedMasterArchive,sh),existing=new Set(oldRows.map(r=>phase4RowKey((r||[]).slice(0,7))).filter(k=>k.replaceAll('\u241f','').trim()));
        let last=3;for(let i=3;i<oldRows.length;i++)if((oldRows[i]||[]).slice(0,7).some(v=>String(v??'').trim()))last=i+1;
        const rows=[];for(const e of eligible){const r=phase4ExcelRow(e),k=phase4RowKey(r);if(!existing.has(k)){existing.add(k);rows.push(r)}}
        if(rows.length){
          if(last+rows.length>500)throw new Error('Im Betreuungsverlauf sind nicht genügend freie Zeilen bis Zeile 500 vorhanden.');
          const source=await parsedMasterArchive.archive.read(sh.path);if(!source)throw new Error('Tabellenblatt konnte nicht gelesen werden.');
          const originalText=new TextDecoder('utf-8').decode(source),doc=new DOMParser().parseFromString(originalText,'application/xml');if(doc.querySelector('parsererror'))throw new Error('XML des Betreuungsverlaufs ist ungültig.');
          rows.forEach((r,i)=>{const rn=last+1+i;stammdatenCloneRowStyle(doc,last+1,rn);phase4SetCell(doc,rn,'A',r[0],true);for(let c=1;c<7;c++)phase4SetCell(doc,rn,String.fromCharCode(65+c),r[c],false)});
          sortSheetRows(doc);updateSheetDimension(doc);
          const serialized=new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,'');
          replacements.set(sh.path,new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+serialized));
          historyRowsWritten=rows.length;
        }
      }

      if(stammdatenDirty){
        const stSh=parsedMasterArchive.sheets.find(x=>norm(x.name)===norm('01 - Stammdaten'));
        if(stSh?.path){
          const stRows=await XLSX.sheet(parsedMasterArchive,stSh);
          const stSource=await parsedMasterArchive.archive.read(stSh.path);
          if(stSource){
            const stDoc=new DOMParser().parseFromString(new TextDecoder('utf-8').decode(stSource),'application/xml');
            if(!stDoc.querySelector('parsererror')&&stammdatenApplyEdits(stDoc,stRows)){
              sortSheetRows(stDoc);updateSheetDimension(stDoc);
              const stSerialized=new XMLSerializer().serializeToString(stDoc).replace(/^<\?xml[^>]*\?>/,'');
              replacements.set(stSh.path,new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+stSerialized));
              stammdatenWritten=true;
            }
          }
        }
      }

      if(dokuDirty){
        const dvSh=parsedMasterArchive.sheets.find(x=>norm(x.name)===norm('02 - Betreuungsverlauf'));
        if(dvSh?.path){
          const dvRows=await XLSX.sheet(parsedMasterArchive,dvSh);
          /* Falls der Versandhistorie-Block oben bereits eine geänderte Fassung dieses Blatts in
             `replacements` abgelegt hat, muss HIER darauf aufgebaut werden - sonst gingen die
             gerade angehängten Versandzeilen wieder verloren. `dvRows` (Header-/Altzeilen-Erkennung)
             bleibt bewusst die ursprüngliche, unveränderte Fassung, da Anhänge nie etwas verschieben. */
          const already=replacements.get(dvSh.path);
          const dvSource=already||await parsedMasterArchive.archive.read(dvSh.path);
          if(dvSource){
            const dvDoc=new DOMParser().parseFromString(new TextDecoder('utf-8').decode(dvSource),'application/xml');
            if(!dvDoc.querySelector('parsererror')&&typeof window.dokuWriteEntries==='function'&&window.dokuWriteEntries(dvDoc,dvRows,(state.caseData.documentationEntries||[]).filter(x=>!x.sourceExportId))){
              sortSheetRows(dvDoc);updateSheetDimension(dvDoc);
              const dvSerialized=new XMLSerializer().serializeToString(dvDoc).replace(/^<\?xml[^>]*\?>/,'');
              replacements.set(dvSh.path,new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+dvSerialized));
              dokuWritten=true;
            }
          }
        }
      }

      if(!replacements.size&&!healthHasData&&!approvalsHasData&&!hkHasData&&!vaHasData&&!luHasData&&!frxHasData&&!gdpHasData&&!zusatzHasData){toast('Es gab nichts zu aktualisieren.');return}

      const entries=[];
      for(const name of Object.keys(parsedMasterArchive.archive.entries)){const data=replacements.get(name)||await parsedMasterArchive.archive.read(name);if(data)entries.push({name,data})}
      // Gesundheit-Arbeitsblatt (Nutzerwunsch) append-only in die Arbeitsmappe injizieren – nach dem
      // Sammeln (die interne Validierung unten prüft nur replacements.keys(), nicht das neue Blatt).
      if(healthHasData&&typeof window.__hiInjectHealthSheet==='function'){try{if(window.__hiInjectHealthSheet(entries))healthWritten=true;}catch(_e){console.error(_e);}}
      if(approvalsHasData&&typeof window.__apInjectSheet==='function'){try{if(window.__apInjectSheet(entries))approvalsWritten=true;}catch(_e){console.error(_e);}}
      if(hkHasData&&typeof window.__hkInjectSheet==='function'){try{if(window.__hkInjectSheet(entries))hkWritten=true;}catch(_e){console.error(_e);}}
      if(vaHasData&&typeof window.__vaInjectSheet==='function'){try{if(window.__vaInjectSheet(entries))vaWritten=true;}catch(_e){console.error(_e);}}
      if(luHasData&&typeof window.__luInjectSheet==='function'){try{if(window.__luInjectSheet(entries))luWritten=true;}catch(_e){console.error(_e);}}
      if(frxHasData&&typeof window.__frInjectSheet==='function'){try{if(window.__frInjectSheet(entries))frxWritten=true;}catch(_e){console.error(_e);}}
      if(gdpHasData&&typeof window.__gdpInjectSheet==='function'){try{if(window.__gdpInjectSheet(entries))gdpWritten=true;}catch(_e){console.error(_e);}}
      /* „11 - Fähigkeiten & Alltag" und „12 - Wohnen": hingen bisher ausschliesslich am
         phase4ZipStore-Weg, den dieser Aktualisierer nicht nimmt - die Blaetter blieben in der
         erzeugten Mappe leer (Nutzerfund 30.08.2026). */
      if(zusatzHasData&&typeof window.__zusatzblaetterInjizierenV255==='function'){try{window.__zusatzblaetterInjizierenV255(entries);zusatzWritten=true;}catch(_e){console.error(_e);}}
      /* Dieser Pfad paketiert direkt mit buildCompatibleZip und umgeht den phase4ZipStore-Wrapper.
         Darum muss die gemeinsame Kuration (stabile sheetId + calcChain-Bereinigung) hier immer
         unmittelbar vor dem Packen laufen - auch wenn die Zusatzblätter keine Daten tragen. */
      const finalEntries=typeof window.__ordneUndKuriereArbeitsmappeV170==='function'?window.__ordneUndKuriereArbeitsmappeV170(entries):entries;
      const zip=await buildCompatibleZip(finalEntries);
      /* Vor dem Download intern erneut öffnen und alle geänderten Blätter zurücklesen. */
      const test=XLSX.open(zip.buffer.slice(zip.byteOffset,zip.byteOffset+zip.byteLength));
      const testBook={archive:test,sheets:parsedMasterArchive.sheets,shared:parsedMasterArchive.shared};
      for(const path of replacements.keys()){
        const shMeta=parsedMasterArchive.sheets.find(x=>x.path===path);
        const checked=shMeta?await XLSX.sheet(testBook,shMeta):[];
        if(!checked.length)throw new Error('Die erzeugte Arbeitsmappe konnte intern nicht validiert werden.');
      }
      const stamp=new Date().toISOString().slice(0,10).replaceAll('-',''),base=(state.files.master||'Stammdaten.xlsx').replace(/\.(xlsx|xlsm)$/i,''),filename=(function(){try{if(typeof window.__fnTplName==='function'){var _t=window.__fnTplName('excelAktualisiert',{BASIS:base});if(_t)return _t+'.xlsx';}}catch(_e){}return `${base}_aktualisiert_${stamp}.xlsx`;})();
      const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
      if(historyRowsWritten)eligible.forEach(e=>{const now=new Date().toISOString();e.excelExportedAt=now;e.excelPending=false;e.excelExportedChannels=e.excelExportedChannels||{};for(const channel of (typeof phase4Channels==='function'?phase4Channels(e):[]))e.excelExportedChannels[channel]=now});
      if(stammdatenWritten&&typeof stammdatenMarkSynced==='function')stammdatenMarkSynced();
      if(dokuWritten&&typeof window.dokuMarkSynced==='function')window.dokuMarkSynced();
      saveState();if(typeof v96UpdateSyncIndicators==='function')v96UpdateSyncIndicators();
      const parts=[];if(historyRowsWritten)parts.push(`${historyRowsWritten} Vorgang/Vorgänge in „02 - Betreuungsverlauf“`);if(stammdatenWritten)parts.push('die geänderten Stammdaten in „01 - Stammdaten“');if(dokuWritten)parts.push('die Falldokumentation in „02 - Betreuungsverlauf“');if(healthWritten)parts.push('die Gesundheitsdaten in „08 - Gesundheit“');if(approvalsWritten)parts.push('die Genehmigungen in „04 - BetrG Genehmigung“');if(hkWritten)parts.push('das Kassenbuch in „07 - Kassenbuch“');if(vaWritten)parts.push('das Vermögen in „05 - Vermögensaufstellung“');if(luWritten)parts.push('den Lebensunterhalt in „06 - Lebensunterhalt“');if(frxWritten)parts.push('die Fristen in „03 - Fristen“');if(gdpWritten)parts.push('Bedarfe, Wille, Ziele und Entscheidungen in „10 - Bedarfe & Wille“');
      toast(`Aktualisiert: ${parts.join(' und ')}.`);
      if(document.getElementById('phase4HistoryList'))showExportHistory();
    }catch(e){console.error(e);toast('Excel-Aktualisierung fehlgeschlagen: '+(e.message||e))}
  };

  /* Der Stammdaten-Excel-Sync-Indikator (aus dem v96-Skript, dort strict-mode-gekapselt und
     nicht überschreibbar) soll auch dann rot anzeigen, wenn nur bearbeitete Stammdatenfelder
     (nicht nur bestätigte Versandvorgänge) noch nicht zurückgeschrieben wurden. Da die dortige
     Funktion nicht erreichbar ist, übernimmt dieser eigenständige, periodisch laufende Check
     dieselbe Zielmarkierung – mit exakt derselben Logik wie v96PendingExcelCount für den
     Versandhistorie-Teil. */
  function stammdatenExcelSyncPending(){
    if(typeof window.stammdatenPendingExcelChanges==='function'&&window.stammdatenPendingExcelChanges())return true;
    try{
      for(const e of phase4History()){
        const channels=(typeof phase4Channels==='function'?phase4Channels(e):[])||[];
        if(e?.excelPending===false&&e?.excelExportedAt)continue;
        const done=e.excelExportedChannels||{};
        for(const c of channels)if(!done[c])return true;
      }
    }catch(_e){}
    return false;
  }
  function refreshStammdatenExcelSyncIndicator(){
    const pending=stammdatenExcelSyncPending();
    document.querySelectorAll('[data-v96-excel-sync]').forEach(b=>{
      if(pending){
        b.classList.remove('sync-status-green','sync-status-neutral');b.classList.add('sync-status-red');
        b.innerHTML='<span>Stammdaten (Excel)</span><span class="sync-mark">!</span>';
        b.title='Es liegen bearbeitete Stammdaten oder bestätigte Versandvorgänge vor, die noch nicht in die Excel-Datei übernommen wurden.';
      }else if(parsedMasterArchive){
        b.classList.remove('sync-status-red','sync-status-neutral');b.classList.add('sync-status-green');
        b.innerHTML='<span>Stammdaten (Excel)</span><span class="sync-mark">✓</span>';
        b.title='Alle Stammdaten und Versandvorgänge sind in der Excel-Datei aktuell.';
      }
    });
  }
  setInterval(refreshStammdatenExcelSyncIndicator,1500);
  document.addEventListener('click',()=>setTimeout(refreshStammdatenExcelSyncIndicator,150),true);

  setTimeout(()=>{cleanDuplicateModalActions();console.info('Version 1.57.15: Aufgabenkreise, Exportdialoge und XLSX-Ausgabe repariert.')},0);
})();
