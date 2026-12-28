
/* Phase 3: zusaetzliche .csv/.ods-Ausgabe (und Wiedereinlesen) neben Excel, siehe Plan Abschnitt G.
   Bewusst nur echte function-Deklarationen (kein "name=function(){}") - mehrere Skriptbloecke in
   dieser Datei laufen im Strict Mode, wo eine Zuweisung an einen nie deklarierten Bezeichner sofort
   wirft; nur eine echte Deklaration ist selbst-hoisted und unabhaengig davon sicher aufrufbar. */

function scalarToText(v){
  if(v==null)return '';
  if(typeof v==='boolean')return v?'true':'false';
  return String(v);
}
// Nur "true"/"false" werden beim Wiedereinlesen zu echten Booleans - alles andere bleibt bewusst
// Text (wie bei echten Excel-Zellen ueblich in dieser App). Eine generische Zahlen-Rueckwandlung
// waere hier gefaehrlich: viele Felder sehen numerisch aus, muessen aber String bleiben (Vorwahlen
// wie "0176", PLZ, IBAN-nahe Ziffernfolgen) - eine fuehrende Null wuerde sonst stillschweigend
// verloren gehen. Ohne diese Rueckwandlung waere "false" als nicht-leerer String truthy und wuerde
// Boolean-Flags beim Wiedereinlesen unbemerkt auf "wahr" kippen.
function textToScalar(s){
  if(s==null)return '';
  if(s==='true')return true;
  if(s==='false')return false;
  return String(s);
}

/* ===== CSV (RFC4180) ===== */
function csvEscapeCell(value){
  const s=scalarToText(value);
  if(/[",\r\n]/.test(s))return '"'+s.replace(/"/g,'""')+'"';
  return s;
}
function rowsToCsv(rows){
  return (rows||[]).map(row=>row.map(csvEscapeCell).join(',')).join('\r\n');
}
function csvToRows(text){
  const rows=[];let row=[],cell='',inQuotes=false;
  const s=String(text||'').replace(/^﻿/,'');
  for(let i=0;i<s.length;i++){
    const ch=s[i];
    if(inQuotes){
      if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++}else inQuotes=false}
      else cell+=ch;
    }else if(ch==='"'){inQuotes=true}
    else if(ch===','){row.push(cell);cell=''}
    else if(ch==='\r'){if(s[i+1]!=='\n'){row.push(cell);cell='';rows.push(row);row=[]}}
    else if(ch==='\n'){row.push(cell);cell='';rows.push(row);row=[]}
    else cell+=ch;
  }
  if(cell!==''||row.length){row.push(cell);rows.push(row)}
  return rows;
}

/* Kleine, kuratierte Mehrblatt-XLSX fuer Exportpaare, die keine eigene Excel-Vorlage besitzen
   (derzeit: bueroweites Fahrtenbuch der Gesamtsicherung). Dieselbe fertige XLSX wird danach durch
   workbookBytesToOds in ODS gespiegelt; zwei unabhaengige Tabellenbauer koennen so nicht driften. */
function rowsToXlsxMulti(sheets){
  const safe=(sheets&&sheets.length?sheets:[{name:'Tabelle1',rows:[]}]),enc=new TextEncoder();
  const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const attr=s=>esc(s).replace(/"/g,'&quot;');
  const colName=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
  const cell=(ref,value,style)=>{
    const st=` s="${style}"`;
    if(value==null||value==='')return `<c r="${ref}"${st}/>`;
    if(typeof value==='number'&&Number.isFinite(value))return `<c r="${ref}"${st}><v>${value}</v></c>`;
    if(typeof value==='boolean')return `<c r="${ref}"${st} t="b"><v>${value?1:0}</v></c>`;
    return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
  };
  const entries=[];
  const sheetContentTypes=[],sheetRels=[],sheetDefs=[];
  safe.forEach((sheet,i)=>{
    const rows=(sheet.rows||[]).map(r=>Array.from(r||[])),cols=rows.reduce((m,r)=>Math.max(m,r.length),1),lastRow=Math.max(rows.length,1),lastCol=colName(cols-1);
    const widths=[];for(let c=0;c<cols;c++){let m=0;for(const row of rows)m=Math.max(m,String(row[c]??'').length);widths[c]=Math.min(55,Math.max(9,m+2))}
    const colsXml=widths.map((w,c)=>`<col min="${c+1}" max="${c+1}" width="${w}" customWidth="1"/>`).join('');
    const rowXml=rows.map((row,r)=>`<row r="${r+1}"${r===0?' ht="24" customHeight="1"':''}>${row.map((v,c)=>cell(colName(c)+(r+1),v,r===0?1:2)).join('')}</row>`).join('');
    const filter=rows.length>1?`<autoFilter ref="A1:${lastCol}${lastRow}"/>`:'';
    const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:'+lastCol+lastRow+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>'+colsXml+'</cols><sheetData>'+rowXml+'</sheetData>'+filter+'<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
    entries.push({name:`xl/worksheets/sheet${i+1}.xml`,data:enc.encode(xml)});
    sheetContentTypes.push(`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    sheetRels.push(`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`);
    sheetDefs.push(`<sheet name="${attr(sheet.name||'Tabelle'+(i+1))}" sheetId="${i+1}" r:id="rId${i+1}"/>`);
  });
  const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E78"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC9D3DC"/></left><right style="thin"><color rgb="FFC9D3DC"/></right><top style="thin"><color rgb="FFC9D3DC"/></top><bottom style="thin"><color rgb="FFC9D3DC"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const workbook='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>'+sheetDefs.join('')+'</sheets><calcPr calcId="191029" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>';
  const workbookRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheetRels.join('')+`<Relationship Id="rId${safe.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const types='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheetContentTypes.join('')+'</Types>';
  entries.push({name:'[Content_Types].xml',data:enc.encode(types)},{name:'_rels/.rels',data:enc.encode(rootRels)},{name:'xl/workbook.xml',data:enc.encode(workbook)},{name:'xl/_rels/workbook.xml.rels',data:enc.encode(workbookRels)},{name:'xl/styles.xml',data:enc.encode(styles)});
  return phase4ZipStore(entries);
}
window.__rowsToXlsxMulti=rowsToXlsxMulti;

/* ===== ODS (minimales OpenDocument Spreadsheet) ===== */
function odsEscXml(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function odsEscXmlAttr(s){return odsEscXml(s).replace(/"/g,'&quot;')}
function odsCellXml(value,styleName,extraAttrs){
  const styleAttr=styleName?` table:style-name="${styleName}"`:'';
  const attrs=extraAttrs||'';
  if(value==null||value==='')return `<table:table-cell${styleAttr}${attrs}/>`;
  if(typeof value==='number'&&Number.isFinite(value)){
    const n=String(value);
    return `<table:table-cell${styleAttr}${attrs} office:value-type="float" office:value="${n}"><text:p>${n}</text:p></table:table-cell>`;
  }
  if(typeof value==='boolean'){
    const b=value?'true':'false';
    return `<table:table-cell${styleAttr}${attrs} office:value-type="boolean" office:boolean-value="${b}"><text:p>${b}</text:p></table:table-cell>`;
  }
  const esc=odsEscXml(scalarToText(value));
  return `<table:table-cell${styleAttr}${attrs} office:value-type="string"><text:p>${esc}</text:p></table:table-cell>`;
}
// Spaltenbreite nach laengstem Inhalt der Spalte (inkl. Kopfzeile) - selbe grobe Heuristik wie
// Excels "Spaltenbreite automatisch anpassen", damit die ODS-Tabelle nicht wie eine rohe
// Textliste, sondern wie eine echte, sauber formatierte Tabelle wirkt.
function odsColumnWidthCm(maxChars){
  const cm=0.185*Math.max(1,maxChars)+0.35;
  return Math.min(9,Math.max(1.8,cm)).toFixed(2)+'cm';
}
// Nutzerwunsch Runde 8 ("ODS wird immer noch nicht 1 zu 1 nachgebaut"): rowsToOds() erzeugte
// bisher IMMER genau EIN flaches Tabellenblatt, waehrend die echte Stammdaten.xlsx mehrere,
// klar gegliederte Arbeitsblaetter enthaelt (01 - Stammdaten, 02 - Betreuungsverlauf, ...). Ein
// zellposition-genauer Nachbau dieser Vorlage waere ein eigenes, sehr grosses Infrastrukturprojekt
// (vergleichbare Kategorie Risiko wie ein eigener xlsx-Schreiber, siehe Kommentar bei
// phase4SetCell weiter oben) - stattdessen generalisiert auf ECHTE MEHRERE Tabellenblaetter in
// einer Datei ueber rowsToOdsMulti(sheets), mit sichtbaren, farbig hervorgehobenen Abschnitts-
// Trennzeilen je Sheet (siehe flattenStammdatenToSectionedRows unten). rowsToOds(sheetName,rows)
// bleibt als 1-Blatt-Kurzform bestehen (Adressverzeichnis-Export etc. bleiben unveraendert).
function odsSectionHeaderRowXml(label,colCount){
  const esc=odsEscXml(String(label??''));
  const covered=colCount>1?Array(colCount-1).fill('<table:covered-table-cell/>').join(''):'';
  return `<table:table-row table:style-name="rowSectionHeader"><table:table-cell table:style-name="cellSectionHeader" table:number-columns-spanned="${colCount}" office:value-type="string"><text:p>${esc}</text:p></table:table-cell>${covered}</table:table-row>`;
}
function rowsToOdsMulti(sheets){
  const safeSheets=(sheets&&sheets.length?sheets:[{name:'Tabelle1',rows:[]}]);
  let columnStylesXml='',tablesXml='';
  safeSheets.forEach((sheet,sheetIdx)=>{
    const safeRows=sheet.rows||[];
    const colCount=safeRows.reduce((max,row)=>Math.max(max,Array.isArray(row)?row.length:0),1);
    const colWidths=[];
    for(let c=0;c<colCount;c++){
      let maxChars=0;
      for(const row of safeRows){if(Array.isArray(row))maxChars=Math.max(maxChars,String(row[c]??'').length)}
      colWidths.push(odsColumnWidthCm(maxChars));
    }
    const colPrefix=`s${sheetIdx}col`;
    const columnsXml=colWidths.map((_,i)=>`<table:table-column table:style-name="${colPrefix}${i}"/>`).join('');
    columnStylesXml+=colWidths.map((w,i)=>`<style:style style:name="${colPrefix}${i}" style:family="table-column"><style:table-column-properties style:column-width="${w}"/></style:style>`).join('');
    const bodyRows=safeRows.map((row,rowIdx)=>{
      // Abschnitts-Trennzeile (siehe flattenStammdatenToSectionedRows): kein normales Zeilen-Array,
      // sondern ein Marker-Objekt - wird als eine einzige, ueber alle Spalten verbundene, farbig
      // hervorgehobene Kopfzeile gerendert statt als normale Datenzeile.
      if(row&&!Array.isArray(row)&&row.__sectionHeader!==undefined)return odsSectionHeaderRowXml(row.__sectionHeader,colCount);
      const isHeader=rowIdx===0;
      const rowStyleAttr=isHeader?' table:style-name="rowHeader"':'';
      const cellStyle=isHeader?'cellHeader':'cellData';
      return `<table:table-row${rowStyleAttr}>${row.map(cell=>odsCellXml(cell,cellStyle)).join('')}</table:table-row>`;
    }).join('');
    tablesXml+=`<table:table table:name="${odsEscXmlAttr(sheet.name||'Tabelle'+(sheetIdx+1))}">${columnsXml}${bodyRows}</table:table>`;
  });
  // Excel prueft beim ODS-Import strenger als die OASIS-Spezifikation es verlangt: styles.xml und
  // meta.xml sind laut Spezifikation optional, ohne sie zeigt Excel aber den "Wir haben ein Problem
  // ... reparieren?"-Dialog (LibreOffice oeffnet dieselbe Datei anstandslos). Beide Teile werden
  // daher immer mitgeschrieben, auch minimal, plus die zugehoerigen manifest.xml-Eintraege.
  const contentXml='<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">'+
    `<office:automatic-styles>${columnStylesXml}`+
    '<style:style style:name="rowHeader" style:family="table-row"><style:table-row-properties style:row-height="0.62cm" style:use-optimal-row-height="false"/></style:style>'+
    '<style:style style:name="rowSectionHeader" style:family="table-row"><style:table-row-properties style:row-height="0.55cm" style:use-optimal-row-height="false"/></style:style>'+
    '<style:style style:name="cellHeader" style:family="table-cell"><style:table-cell-properties fo:background-color="#1f4e78" fo:border="0.5pt solid #17395a" fo:padding="0.08cm" style:vertical-align="middle"/><style:text-properties fo:color="#ffffff" fo:font-weight="bold" fo:font-size="9pt"/></style:style>'+
    '<style:style style:name="cellSectionHeader" style:family="table-cell"><style:table-cell-properties fo:background-color="#dce6f1" fo:border="0.5pt solid #9bb3cc" fo:padding="0.1cm" style:vertical-align="middle"/><style:text-properties fo:color="#1f4e78" fo:font-weight="bold" fo:font-size="10pt"/></style:style>'+
    '<style:style style:name="cellData" style:family="table-cell"><style:table-cell-properties fo:border="0.5pt solid #c9d3dc" fo:padding="0.08cm" style:vertical-align="middle"/><style:text-properties fo:font-size="9pt"/></style:style>'+
    '</office:automatic-styles>'+
    '<office:body><office:spreadsheet>'+tablesXml+'</office:spreadsheet></office:body></office:document-content>';
  const stylesXml='<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">'+
    '<office:styles><style:default-style style:family="table-cell"><style:text-properties fo:font-family="Arial" fo:font-size="9pt"/></style:default-style></office:styles>'+
    '</office:document-styles>';
  const metaXml='<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.2">'+
    '<office:meta><meta:generator>Betreuungsbuero-Dokumentenassistent</meta:generator></office:meta>'+
    '</office:document-meta>';
  const manifestXml='<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'+
    '<manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>'+
    '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>'+
    '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>'+
    '<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>'+
    '</manifest:manifest>';
  const enc=new TextEncoder();
  const entries=[
    {name:'mimetype',data:enc.encode('application/vnd.oasis.opendocument.spreadsheet')},
    {name:'META-INF/manifest.xml',data:enc.encode(manifestXml)},
    {name:'content.xml',data:enc.encode(contentXml)},
    {name:'styles.xml',data:enc.encode(stylesXml)},
    {name:'meta.xml',data:enc.encode(metaXml)}
  ];
  return phase4ZipStore(entries);
}

/* Layouttreue ODS-Ausgabe fuer echte Excel-Arbeitsmappen.
   Der alte rowsToOdsMulti-Weg bleibt fuer reine Tabellen ohne Excel-Quelle bestehen. Sobald eine
   fertige XLSX vorliegt, werden zusaetzlich Spaltenbreiten, Zeilenhoehen, Zellstile und verbundene
   Bereiche aus dem OOXML uebernommen. XLSX und ODS teilen dadurch nicht nur Werte/Zellpositionen,
   sondern auch die sichtbare Grundstruktur der kuratierten Vorlage. */
function portableXmlChildren(node,name){return node?[...node.children].filter(el=>el.localName===name):[]}
function portableXmlFirst(node,name){return node?[...node.getElementsByTagNameNS('*',name)][0]||null:null}
function portableXlsxColor(node){
  if(!node)return '';
  let rgb=String(node.getAttribute('rgb')||'').replace(/^#/, '').toUpperCase();
  if(rgb.length===8)rgb=rgb.slice(2);
  return /^[0-9A-F]{6}$/.test(rgb)?'#'+rgb:'';
}
function portableA1Cell(ref){
  const m=String(ref||'').toUpperCase().match(/^([A-Z]+)(\d+)$/);if(!m)return null;
  let col=0;for(const ch of m[1])col=col*26+ch.charCodeAt(0)-64;
  return {row:Number(m[2])-1,col:col-1};
}
function portableA1Range(ref){
  const p=String(ref||'').split(':').map(portableA1Cell);if(!p[0])return null;
  return {start:p[0],end:p[1]||p[0]};
}
function portableBorderSpec(edge){
  if(!edge)return '';
  const style=String(edge.style||'');if(!style||style==='none')return '';
  const dashed=/dash|dot/i.test(style),width=/thick/i.test(style)?1.5:(/medium/i.test(style)?1:0.5);
  return `${width}pt ${dashed?'dashed':'solid'} ${edge.color||'#000000'}`;
}
function portableStyleCatalogXml(styles){
  return (styles||[]).map((st,i)=>{
    const cell=[],text=[],para=[];
    if(st.fill)cell.push(`fo:background-color="${odsEscXmlAttr(st.fill)}"`);
    if(st.vertical)cell.push(`style:vertical-align="${st.vertical==='center'?'middle':odsEscXmlAttr(st.vertical)}"`);
    if(st.wrap)cell.push('fo:wrap-option="wrap"');
    for(const edgeName of ['top','right','bottom','left']){
      const spec=portableBorderSpec(st.borders&&st.borders[edgeName]);
      if(spec)cell.push(`fo:border-${edgeName}="${spec}"`);
    }
    if(st.font){
      if(st.font.name)text.push(`fo:font-family="${odsEscXmlAttr(st.font.name)}"`);
      if(st.font.size)text.push(`fo:font-size="${Number(st.font.size)||9}pt"`);
      if(st.font.bold)text.push('fo:font-weight="bold"');
      if(st.font.italic)text.push('fo:font-style="italic"');
      if(st.font.color)text.push(`fo:color="${odsEscXmlAttr(st.font.color)}"`);
      if(st.font.underline)text.push('style:text-underline-style="solid" style:text-underline-width="auto"');
    }
    if(st.horizontal){
      const h=st.horizontal==='centerContinuous'?'center':st.horizontal;
      if(['left','center','right','justify'].includes(h))para.push(`fo:text-align="${h}"`);
    }
    return `<style:style style:name="xlsxCell${i}" style:family="table-cell">`+
      (cell.length?`<style:table-cell-properties ${cell.join(' ')}/>`:'')+
      (para.length?`<style:paragraph-properties ${para.join(' ')}/>`:'')+
      (text.length?`<style:text-properties ${text.join(' ')}/>`:'')+
      `</style:style>`;
  }).join('');
}
function rowsToOdsLayoutAware(sheets){
  const safeSheets=(sheets&&sheets.length?sheets:[{name:'Tabelle1',rows:[]}]);
  const styles=(safeSheets.find(s=>s.xlsxStyles&&s.xlsxStyles.length)||{}).xlsxStyles||[];
  let automaticStyles=portableStyleCatalogXml(styles),tablesXml='';
  safeSheets.forEach((sheet,sheetIdx)=>{
    const rows=sheet.rows||[],layout=sheet.layout||{},merges=layout.merges||[];
    let rowCount=rows.length,colCount=rows.reduce((m,r)=>Math.max(m,Array.isArray(r)?r.length:0),1);
    for(const key of Object.keys(layout.styleIds||{})){const [r,c]=key.split(',').map(Number);rowCount=Math.max(rowCount,r+1);colCount=Math.max(colCount,c+1)}
    for(const key of Object.keys(layout.rowHeights||{}))rowCount=Math.max(rowCount,Number(key)+1);
    for(const key of Object.keys(layout.columnWidths||{}))colCount=Math.max(colCount,Number(key)+1);
    for(const m of merges){rowCount=Math.max(rowCount,m.end.row+1);colCount=Math.max(colCount,m.end.col+1)}
    const covered=new Set(),mergeStarts=new Map();
    for(const m of merges){
      mergeStarts.set(`${m.start.row},${m.start.col}`,m);
      for(let r=m.start.row;r<=m.end.row;r++)for(let c=m.start.col;c<=m.end.col;c++)if(r!==m.start.row||c!==m.start.col)covered.add(`${r},${c}`);
    }
    let columnsXml='';
    for(let c=0;c<colCount;c++){
      const spec=(layout.columnWidths||{})[c]||{},styleName=`lsx${sheetIdx}c${c}`;
      let width=spec.width;
      if(!width){let maxChars=0;for(const row of rows)if(Array.isArray(row))maxChars=Math.max(maxChars,String(row[c]??'').length);width=odsColumnWidthCm(maxChars)}
      else width=Math.max(.25,Number(width)*.185+.35).toFixed(2)+'cm';
      automaticStyles+=`<style:style style:name="${styleName}" style:family="table-column"><style:table-column-properties style:column-width="${width}"/></style:style>`;
      columnsXml+=`<table:table-column table:style-name="${styleName}"${spec.hidden?' table:visibility="collapse"':''}/>`;
    }
    let body='';
    for(let r=0;r<rowCount;r++){
      const height=(layout.rowHeights||{})[r],rowStyle=height?`lsx${sheetIdx}r${r}`:'';
      if(height)automaticStyles+=`<style:style style:name="${rowStyle}" style:family="table-row"><style:table-row-properties style:row-height="${(Number(height)*.0352778).toFixed(3)}cm" style:use-optimal-row-height="false"/></style:style>`;
      const row=Array.isArray(rows[r])?rows[r]:[];let cells='';
      for(let c=0;c<colCount;c++){
        const key=`${r},${c}`;
        if(covered.has(key)){cells+='<table:covered-table-cell/>';continue}
        const merge=mergeStarts.get(key),styleId=(layout.styleIds||{})[key];
        const styleName=styleId!==undefined&&styles[styleId]?`xlsxCell${styleId}`:(r===0?'cellHeader':'cellData');
        let attrs='';
        if(merge){
          const cs=merge.end.col-merge.start.col+1,rs=merge.end.row-merge.start.row+1;
          if(cs>1)attrs+=` table:number-columns-spanned="${cs}"`;
          if(rs>1)attrs+=` table:number-rows-spanned="${rs}"`;
        }
        // Grosse technische Listenblaetter enthalten viele leere Standardzellen. ODS kann
        // identische Nachbarzellen verlustfrei komprimieren; das haelt Exportzeit und ZIP-Groesse
        // trotz identischer Zellmatrix beherrschbar.
        if(!merge&&(row[c]==null||row[c]==='')){
          let run=1;
          while(c+run<colCount){
            const nk=`${r},${c+run}`;if(covered.has(nk)||mergeStarts.has(nk))break;
            const nextId=(layout.styleIds||{})[nk],nextStyle=nextId!==undefined&&styles[nextId]?`xlsxCell${nextId}`:(r===0?'cellHeader':'cellData');
            if(nextStyle!==styleName||!(row[c+run]==null||row[c+run]===''))break;
            run++;
          }
          if(run>1){attrs+=` table:number-columns-repeated="${run}"`;c+=run-1}
        }
        cells+=odsCellXml(row[c],styleName,attrs);
      }
      body+=`<table:table-row${rowStyle?` table:style-name="${rowStyle}"`:''}>${cells}</table:table-row>`;
    }
    tablesXml+=`<table:table table:name="${odsEscXmlAttr(sheet.name||'Tabelle'+(sheetIdx+1))}">${columnsXml}${body}</table:table>`;
  });
  automaticStyles+=
    '<style:style style:name="cellHeader" style:family="table-cell"><style:table-cell-properties fo:background-color="#1f4e78" fo:border="0.5pt solid #17395a" fo:padding="0.08cm" style:vertical-align="middle"/><style:text-properties fo:color="#ffffff" fo:font-weight="bold" fo:font-size="9pt"/></style:style>'+
    '<style:style style:name="cellData" style:family="table-cell"><style:table-cell-properties fo:border="0.5pt solid #c9d3dc" fo:padding="0.08cm" style:vertical-align="middle"/><style:text-properties fo:font-size="9pt"/></style:style>';
  const contentXml='<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">'+
    `<office:automatic-styles>${automaticStyles}</office:automatic-styles><office:body><office:spreadsheet>${tablesXml}</office:spreadsheet></office:body></office:document-content>`;
  const stylesXml='<?xml version="1.0" encoding="UTF-8"?>\n<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2"><office:styles><style:default-style style:family="table-cell"><style:text-properties fo:font-family="Arial" fo:font-size="9pt"/></style:default-style></office:styles></office:document-styles>';
  const metaXml='<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.2"><office:meta><meta:generator>Betreuungsbuero-Dokumentenassistent</meta:generator></office:meta></office:document-meta>';
  const manifestXml='<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/></manifest:manifest>';
  const enc=new TextEncoder();
  return phase4ZipStore([
    {name:'mimetype',data:enc.encode('application/vnd.oasis.opendocument.spreadsheet')},
    {name:'META-INF/manifest.xml',data:enc.encode(manifestXml)},
    {name:'content.xml',data:enc.encode(contentXml)},
    {name:'styles.xml',data:enc.encode(stylesXml)},
    {name:'meta.xml',data:enc.encode(metaXml)}
  ]);
}
function rowsToOds(sheetName,rows){
  return rowsToOdsMulti([{name:sheetName,rows:rows||[]}]);
}
async function odsToSheets(bytes,options){
  const buf=bytes instanceof ArrayBuffer?bytes:(ArrayBuffer.isView(bytes)?bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength):bytes);
  const archive=XLSX.open(buf);
  if(!archive.entries['content.xml'])throw new Error('content.xml wurde in der ODS-Datei nicht gefunden.');
  const raw=await archive.read('content.xml');
  const xml=new TextDecoder().decode(raw);
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.querySelector('parsererror'))throw new Error('ODS-Inhalt ist kein gültiges XML.');
  const tableNs='urn:oasis:names:tc:opendocument:xmlns:table:1.0',textNs='urn:oasis:names:tc:opendocument:xmlns:text:1.0';
  const excluded=new Set(((options&&options.excludeSheets)||[]).map(norm)),sheets=[];
  for(const table of [...doc.getElementsByTagNameNS(tableNs,'table')]){
    const tableName=table.getAttributeNS(tableNs,'name')||table.getAttribute('table:name')||`Tabelle${sheets.length+1}`;
    if(excluded.has(norm(tableName)))continue;
    const rows=[];
    for(const rowEl of [...table.children].filter(el=>el.localName==='table-row')){
      const row=[];
      for(const cellEl of [...rowEl.children].filter(el=>el.localName==='table-cell'||el.localName==='covered-table-cell')){
        const repeat=Number(cellEl.getAttributeNS(tableNs,'number-columns-repeated')||1);
        const text=cellEl.localName==='covered-table-cell'?'':[...cellEl.getElementsByTagNameNS(textNs,'p')].map(p=>p.textContent).join('\n');
        for(let i=0;i<repeat;i++)row.push(text);
      }
      const rowRepeat=Math.max(1,Number(rowEl.getAttributeNS(tableNs,'number-rows-repeated')||1));
      for(let i=0;i<rowRepeat;i++)rows.push(row.slice());
    }
    sheets.push({name:tableName,rows});
  }
  return sheets;
}
async function odsToRows(bytes){
  const sheets=await odsToSheets(bytes);
  return sheets[0]?sheets[0].rows:[];
}

/* ===== XLSX -> ODS: sichtbare Arbeitsblätter als gemeinsamer Daten- und Zellvertrag =====
   Büroorganisation nutzte diesen Grundsatz bereits: erst die fertige Excel bauen, danach deren
   Zellmatrix in ODS abbilden. Stammdaten und Adressverzeichnis hatten dagegen eigene, flache
   ODS-Strukturen. Dadurch trugen beide Formate zwar ähnliche Daten, aber weder dieselben Blätter
   noch dieselben Zellpositionen. Dieser Konverter macht die fertige XLSX zur einzigen Quelle.
   Der Vertrag gilt fuer die Arbeitsblaetter. Die versteckten technischen „Daten"-Blaetter der
   Stammdaten-/Adressvorlagen enthalten je rund 27.600 Validierungszeilen und bleiben aus
   Performancegruenden Excel-only; sie tragen keine Arbeitsdaten. */
function portableTrimWorksheetRows(rows){
  const out=Array.from(rows||[],row=>{
    const r=Array.from(row||[],v=>v===undefined||v===null?'':v);
    while(r.length&&r[r.length-1]==='')r.pop();
    return r;
  });
  while(out.length&&!out[out.length-1].length)out.pop();
  return out;
}
async function portableReadXlsxStyles(book){
  try{
    const raw=await book.archive.read('xl/styles.xml');if(!raw)return [];
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(raw),'application/xml');
    if(doc.querySelector('parsererror'))return [];
    const fonts=portableXmlChildren(portableXmlFirst(doc,'fonts'),'font').map(node=>{
      const sz=portableXmlFirst(node,'sz'),name=portableXmlFirst(node,'name'),color=portableXmlFirst(node,'color');
      return {bold:!!portableXmlFirst(node,'b'),italic:!!portableXmlFirst(node,'i'),underline:!!portableXmlFirst(node,'u'),size:Number(sz&&sz.getAttribute('val'))||0,name:name&&name.getAttribute('val')||'',color:portableXlsxColor(color)};
    });
    const fills=portableXmlChildren(portableXmlFirst(doc,'fills'),'fill').map(node=>{
      const pf=portableXmlFirst(node,'patternFill');
      if(!pf||pf.getAttribute('patternType')!=='solid')return '';
      return portableXlsxColor(portableXmlFirst(pf,'fgColor'));
    });
    const borders=portableXmlChildren(portableXmlFirst(doc,'borders'),'border').map(node=>{
      const out={};for(const name of ['left','right','top','bottom']){const edge=portableXmlChildren(node,name)[0];if(edge)out[name]={style:edge.getAttribute('style')||'',color:portableXlsxColor(portableXmlFirst(edge,'color'))}}
      return out;
    });
    return portableXmlChildren(portableXmlFirst(doc,'cellXfs'),'xf').map(xf=>{
      const alignment=portableXmlChildren(xf,'alignment')[0];
      return {font:fonts[Number(xf.getAttribute('fontId'))]||null,fill:fills[Number(xf.getAttribute('fillId'))]||'',borders:borders[Number(xf.getAttribute('borderId'))]||null,horizontal:alignment&&alignment.getAttribute('horizontal')||'',vertical:alignment&&alignment.getAttribute('vertical')||'',wrap:!!(alignment&&alignment.getAttribute('wrapText')==='1')};
    });
  }catch(_e){return []}
}
async function portableReadSheetLayout(book,sh){
  const layout={columnWidths:{},rowHeights:{},styleIds:{},merges:[]};
  try{
    const raw=await book.archive.read(sh.path);if(!raw)return layout;
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(raw),'application/xml');
    if(doc.querySelector('parsererror'))return layout;
    const dimensionNode=portableXmlFirst(doc,'dimension'),dimension=portableA1Range(dimensionNode&&dimensionNode.getAttribute('ref'));
    const maxUsedCol=dimension?dimension.end.col+1:256;
    for(const col of [...doc.getElementsByTagNameNS('*','col')]){
      const min=Math.max(1,Number(col.getAttribute('min'))||1),max=Math.min(maxUsedCol,Math.max(min,Number(col.getAttribute('max'))||min)),width=Number(col.getAttribute('width'))||0,hidden=col.getAttribute('hidden')==='1';
      for(let c=min-1;c<max;c++)layout.columnWidths[c]={width,hidden};
    }
    for(const row of [...doc.getElementsByTagNameNS('*','row')]){
      const r=(Number(row.getAttribute('r'))||0)-1,ht=Number(row.getAttribute('ht'))||0;if(r>=0&&ht)layout.rowHeights[r]=ht;
      for(const cell of portableXmlChildren(row,'c')){
        const pos=portableA1Cell(cell.getAttribute('r'));if(pos&&cell.hasAttribute('s'))layout.styleIds[`${pos.row},${pos.col}`]=Number(cell.getAttribute('s'))||0;
      }
    }
    for(const merge of [...doc.getElementsByTagNameNS('*','mergeCell')]){const range=portableA1Range(merge.getAttribute('ref'));if(range)layout.merges.push(range)}
  }catch(_e){}
  return layout;
}
async function workbookBytesToPortableSheets(bytes,options){
  if(!bytes||!bytes.length)return [];
  const opt=options||{},excluded=new Set((opt.excludeSheets||['Daten']).map(norm));
  const file=new File([bytes],opt.fileName||'Arbeitsmappe.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const book=await XLSX.workbook(file),sheets=[],xlsxStyles=await portableReadXlsxStyles(book);
  const overrideByName=new Map((opt.sheetsOverride||[]).map(s=>[s.name,s]));
  for(const sh of book.sheets){
    if(excluded.has(norm(sh.name)))continue;
    const override=overrideByName.get(sh.name),rows=override?override.rows:await XLSX.sheet(book,sh);
    sheets.push({name:sh.name,rows:portableTrimWorksheetRows(rows),layout:await portableReadSheetLayout(book,sh),xlsxStyles});
    overrideByName.delete(sh.name);
  }
  for(const extra of overrideByName.values())sheets.push({name:extra.name,rows:portableTrimWorksheetRows(extra.rows),layout:{},xlsxStyles});
  return sheets;
}
async function workbookBytesToOds(bytes,options){
  const sheets=await workbookBytesToPortableSheets(bytes,options);
  if(!sheets.length)throw new Error('Die Excel-Arbeitsmappe enthält keine in ODS übertragbaren Arbeitsblätter.');
  return rowsToOdsLayoutAware(sheets);
}
window.__workbookBytesToPortableSheets=workbookBytesToPortableSheets;
window.__workbookBytesToOds=workbookBytesToOds;

/* ===== Stammdaten <-> flache Zeilen (Bereich/Pfad/Index/Feld/Wert) =====
   Generischer Baum-Flattener statt fester Feldliste je Abschnitt: state.caseData hat sich in dieser
   Datei mehrfach in Detailfeldern verschoben (siehe die Duplikate/Ueberschreibungen anderswo im
   Code) - ein Flattener, der einfach abbildet was GERADE tatsaechlich in state.caseData steht, kann
   dadurch nicht veralten. contacts/documentationEntries/derived haben eigene Exportwege bzw. sind
   rein abgeleitet und werden hier ausgeschlossen. */
const STAMMDATEN_FLAT_EXCLUDE=['contacts','documentationEntries','derived'];
function flattenStammdatenToRows(caseData){
  const rows=[['Bereich','Pfad','Index','Feld','Wert']];
  function walk(section,path,value){
    if(value==null)return;
    if(Array.isArray(value)){
      if(!value.length)rows.push([section,path,'','','']);
      value.forEach((item,idx)=>{
        if(item&&typeof item==='object'&&!Array.isArray(item)){
          const keys=Object.keys(item);
          if(!keys.length)rows.push([section,path,String(idx),'','']);
          for(const k of keys)rows.push([section,path,String(idx),k,scalarToText(item[k])]);
        }else{
          rows.push([section,path,String(idx),'',scalarToText(item)]);
        }
      });
    }else if(typeof value==='object'){
      const keys=Object.keys(value);
      if(!keys.length)rows.push([section,path,'','','']);
      for(const k of keys){
        const v=value[k];
        if(v&&typeof v==='object')walk(section,path?`${path}.${k}`:k,v);
        else rows.push([section,path,'',k,scalarToText(v)]);
      }
    }else{
      rows.push([section,path,'','',scalarToText(value)]);
    }
  }
  for(const [section,value] of Object.entries(caseData||{})){
    if(STAMMDATEN_FLAT_EXCLUDE.includes(section))continue;
    walk(section,'',value);
  }
  return rows;
}
function applyFlatRowsToStammdaten(rows){
  const target=JSON.parse(JSON.stringify(newState().caseData));
  if(!rows||rows.length<2)return target;
  const header=rows[0],col=name=>header.indexOf(name);
  const iSection=col('Bereich'),iPath=col('Pfad'),iIndex=col('Index'),iField=col('Feld'),iValue=col('Wert');
  for(let r=1;r<rows.length;r++){
    const row=rows[r];if(!row)continue;
    // Beim Reimport einer von stammdatenToOdsBytes() erzeugten ODS-Datei liefert odsToRows() fuer
    // die dort eingefuegten, ueber alle Spalten verbundenen Abschnitts-Trennzeilen (siehe
    // flattenStammdatenToSectionedRows) nur EINE Zelle zurueck (die uebrigen sind covered-table-
    // cell, kein table-cell) - ohne diese Pruefung wuerde row[iSection] auf den Abschnitts-
    // Anzeigetext zeigen und einen falschen, leeren Bereich-Schluessel in target anlegen. Echte
    // Datenzeilen haben immer exakt so viele Spalten wie die Kopfzeile.
    if(row.length<header.length)continue;
    const section=row[iSection]||'';
    if(!section||STAMMDATEN_FLAT_EXCLUDE.includes(section))continue;
    const path=row[iPath]||'',indexStr=row[iIndex]||'',field=row[iField]||'',value=textToScalar(row[iValue]);
    if(!(section in target))target[section]=indexStr!==''?[]:{};
    let container=target[section];
    if(path){
      for(const part of path.split('.')){
        if(typeof container[part]!=='object'||container[part]===null)container[part]=indexStr!==''?[]:{};
        container=container[part];
      }
    }
    if(indexStr!==''){
      if(!Array.isArray(container)){
        const parent=path?resolveFlatParent(target[section],path):target,key=path?path.split('.').pop():section;
        parent[key]=container=[];
      }
      const idx=Number(indexStr);
      while(container.length<=idx)container.push(field?{}:'');
      if(field){
        if(typeof container[idx]!=='object'||container[idx]===null)container[idx]={};
        container[idx][field]=value;
      }else{
        container[idx]=value;
      }
    }else if(field){
      container[field]=value;
    }
  }
  return target;
}
function resolveFlatParent(root,path){
  const parts=path.split('.');parts.pop();
  let node=root;for(const p of parts)node=node[p];
  return node;
}

// ===== Mehrblatt-ODS fuer die Stammdaten-Sicherung (Nutzerwunsch Runde 8) =====
// Deutsche Anzeigenamen je state.caseData-Top-Level-Schluessel, angelehnt an die Abschnitts-
// ueberschriften der Stammdaten-Pruefansicht (siehe clusterV156(...)-Aufrufe weiter oben). Nur
// Anzeigezweck - unbekannte/neue Schluessel fallen einfach auf ihren Rohnamen zurueck, kein
// Funktionsverlust bei Abweichungen.
const ODS_SECTION_LABELS={
  person:'Person, Identität, Kontakt und Anschrift',
  care:'Betreuungsverfahren',
  health:'Gesundheit, GdB und Befreiungen',
  accommodation:'Wohnung und laufende Wohnkosten',
  housing:'Wohnung und laufende Wohnkosten',
  benefits:'Aktuelle Leistungen, Wohngeld und Arbeitgeber',
  identifiers:'Personenidentifikationsnummern',
  insurances:'Versicherungen',
  banks:'Bankdaten',
  assetManagement:'Vermögensverwaltung',
  assets:'Vermögensaufstellung',
  provisions:'Vorsorge- und Sterbeangelegenheiten',
  socialNetwork:'Soziales Netzwerk',
  budget:'Haushaltsrechnung',
  livelihood:'Lebensunterhalt',
  history:'Verlauf',
  exportHistory:'Export- und Versandhistorie'
};
// Gruppiert die bereits bestehenden flachen Bereich/Pfad/Index/Feld/Wert-Zeilen (flattenStammda-
// tenToRows) nach ihrem Bereich und fuegt zwischen den Gruppen sichtbare, farbig hervorgehobene
// Abschnitts-Trennzeilen ein (Marker-Objekte {__sectionHeader}, siehe rowsToOdsMulti). Bewusst NUR
// fuer die ODS-Darstellung - flattenStammdatenToRows() selbst bleibt fuer CSV-Export und den
// bestehenden Reimport-Pfad (applyFlatRowsToStammdaten) unveraendert, Marker-Objekte werden dort
// nie erzeugt und koennen den Reimport daher nicht beeinflussen.
function flattenStammdatenToSectionedRows(caseData){
  const flat=flattenStammdatenToRows(caseData);
  const header=flat[0],dataRows=flat.slice(1);
  const order=[],bySection=new Map();
  for(const row of dataRows){
    const key=row[0]||'';
    if(!bySection.has(key)){bySection.set(key,[]);order.push(key)}
    bySection.get(key).push(row);
  }
  const out=[header];
  for(const key of order){
    out.push({__sectionHeader:ODS_SECTION_LABELS[key]||key||'(Sonstiges)'});
    out.push(...bySection.get(key));
  }
  return out;
}
// Betreuungsverlauf (state.caseData.documentationEntries) hatte bisher UEBERHAUPT keine CSV/ODS-
// Ausgabe (nur der bestehende Excel-Weg ueber "02 - Betreuungsverlauf"). Spalten identisch zur
// dortigen Kopfzeile (Jahr/Akteursgruppe/Akteursdetails/Vorgangsart/Vorgangsdetails/Freifeld/
// Kontaktart/Notizen, siehe documentation-module-data-v161).
// Betreuungsverlauf: konkretes Datum je Eintrag auflösen (Nutzerwunsch: statt nur Jahr).
// Priorität: explizites date-Feld → „Datum: TT.MM.JJJJ" im Freifeld (Alt-Konvention) → Jahr (Altbestand).
window.__dokuDatum=function(e){
  if(!e)return '';
  var d=String(e.date||'').trim();
  if(/^\d{2}\.\d{2}\.\d{4}$/.test(d))return d;
  if(/^\d{4}-\d{2}-\d{2}$/.test(d))return d.slice(8,10)+'.'+d.slice(5,7)+'.'+d.slice(0,4);
  var m=/(\d{2}\.\d{2}\.\d{4})/.exec(String(e.freeDetail||''));
  if(m)return m[1];
  var compact=/\b(\d{2})(\d{2})(\d{2})\b/.exec([e.freeDetail,e.note,e.detail,e.actor,e.type].map(function(v){return String(v||'')}).join(' '));
  if(compact){
    var yy=Number(compact[1]),mm=Number(compact[2]),dd=Number(compact[3]);
    if(mm>=1&&mm<=12&&dd>=1&&dd<=31){
      var yyyy=String(yy<70?2000+yy:1900+yy);
      return ('0'+dd).slice(-2)+'.'+('0'+mm).slice(-2)+'.'+yyyy;
    }
  }
  return String(e.year||'').trim();
};
window.__dokuYearOf=function(e){var s=window.__dokuDatum(e);var m=/(\d{4})$/.exec(s);return m?m[1]:String((e&&e.year)||'');};
// Setzt date (TT.MM.JJJJ) + year konsistent aus einer DE- oder ISO-Eingabe.
window.__dokuApplyDate=function(entry,input){
  var v=String(input==null?'':input).trim(),de='';
  if(/^\d{4}-\d{2}-\d{2}$/.test(v))de=v.slice(8,10)+'.'+v.slice(5,7)+'.'+v.slice(0,4);
  else if(/^\d{2}\.\d{2}\.\d{4}$/.test(v))de=v;
  if(de){entry.date=de;entry.year=de.slice(6);}
  else if(/^\d{4}$/.test(v)){entry.year=v;}
  return entry;
};
window.__dokuIso=function(d){d=String(d==null?'':d).trim();var m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d);if(m)return m[3]+'-'+m[2]+'-'+m[1];if(/^\d{4}-\d{2}-\d{2}$/.test(d))return d;return'';};
function documentationEntriesToOdsRows(entries){
  const rows=[['Datum','Akteursgruppe','Akteursdetails','Vorgangsart','Vorgangsdetails','Freifeld','Kontaktart','Notizen']];
  for(const e of entries||[])rows.push([window.__dokuDatum(e),e.actorGroup,e.actor,e.type,e.detail,e.freeDetail,e.contactType,e.note]);
  return rows;
}
// Baut die vollstaendige, mehrblaettrige Stammdaten-ODS-Datei (Blatt 1 "Stammdaten" mit Abschnitts-
// Gliederung, Blatt 2 "Betreuungsverlauf") - Ersatz fuer den bisherigen einzelnen
// rowsToOds('Stammdaten',flattenStammdatenToRows(...))-Aufruf an allen drei Sicherungs-Stellen.
// #29: Fach-Blatt-Zeilen für ODS/CSV der Gesamtsicherung – gleiche kuratierte Spalten/Struktur wie der
// Excel-Export, gelesen direkt aus state.caseData.* (die Modul-Funktionen vaData/luData/… sind
// IIFE-lokal und hier nicht erreichbar). scalarToText steht im selben Skript zur Verfügung.
function vermoegenToOdsRows(assets){
  const A=assets||{}; const rows=[['Zeitpunkt','Vermögensart','Details','Institut','Wert in €']];
  const add=(list,label)=>{(list||[]).forEach(it=>{if(!it||((it.amount==null||it.amount==='')&&!it.details&&!it.institution&&!it.category))return;rows.push([label,it.category||'',it.details||'',it.institution||'',scalarToText(it.amount)]);});};
  add(A.begin,'Anfangsvermögen');add(A.end,'Abschlussvermögen');add(A.debtsBegin,'Schulden (Anfang)');add(A.debtsEnd,'Schulden (Abschluss)');
  return rows;
}
function lebensunterhaltToOdsRows(l){
  const L=l||{}; const rows=[['Art','Kategorie','Bezeichnung','Leistungsträger / Gläubiger','Zahlungsfrequenz','Summe insg. €','Summe mtl. €','Status']];
  (L.income||[]).forEach(e=>{if(!e)return;rows.push(['Einkommen',e.category||'',e.description||e.type||'',e.provider||'',e.frequency||'',scalarToText(e.total),scalarToText((e.monthly!=null&&e.monthly!=='')?e.monthly:e.amount),'']);});
  (L.expenses||[]).forEach(e=>{if(!e)return;rows.push(['Ausgabe',e.category||'',e.description||'',e.creditor||'',e.frequency||'',scalarToText(e.total),scalarToText(e.monthly),e.status||'']);});
  return rows;
}
function fristenToOdsRows(fristen){
  const rows=[['Nr.','Status','Titel der Frist','Kategorie','Formular / Verfahren','Institution / Gegenüber','Auslöse-/Bescheiddatum','Fällig am','Wiederholung','Eintragen in','Wiedervorlage (Tage)','Priorität','Notiz']];
  (fristen||[]).slice().sort((a,b)=>String(a&&a.dueDate||'').localeCompare(String(b&&b.dueDate||''))).forEach((fr,i)=>{if(!fr)return;rows.push([i+1,fr.status==='erledigt'?'erledigt':'offen',fr.title||'',fr.category||'',fr.formName||'',fr.institution||'',fr.baseDate||'',fr.dueDate||'',fr.interval||'',fr.routing||'',scalarToText(fr.remindDays),fr.priority||'',fr.note||'']);});
  return rows;
}
function genehmigungenToOdsRows(approvals){
  const rows=[['Nr.','Antragsdatum','Art','Vorgang / Details','Wille der betroffenen Person','Status','Beschluss am','Umsetzung am']];
  (approvals||[]).forEach((e,i)=>{if(!e)return;rows.push([i+1,e.date||'',e.category||'',e.matter||'',e.wille||'',e.status||'',e.decisionDate||'',e.umsetzungDate||'']);});
  return rows;
}
function kassenbuchToOdsRows(handkasse){
  const rows=[['Nr.','Datum','Art','Empfänger','Verwendungszweck','Kategorie','Betrag in €','Intervall']];
  let nr=0;(handkasse||[]).forEach(e=>{if(!e)return;nr++;rows.push([nr,e.date||'',e.type==='einnahme'?'Einnahme':'Ausgabe',e.recipient||'',e.purpose||'',e.category||'',scalarToText(e.amount),e.interval||'']);});
  return rows;
}
function gesundheitToOdsRows(hi){
  const h=hi||{}; const rows=[['Gesundheitsübersicht','']];
  rows.push(['Blutgruppe',scalarToText(h.bloodType)]);
  rows.push(['Allergien / Unverträglichkeiten',scalarToText(h.allergies)]);
  rows.push(['Pflegegrad',scalarToText(h.pflegegrad)]);
  rows.push(['Anmerkungen zu den Diagnosen',scalarToText(h.diagnosesNotes)]);
  rows.push(['Sonstige Hinweise',scalarToText(h.notes)]);
  const diags=(h.diagnoses||[]).filter(d=>d&&(d.icd||d.text||d.since));
  if(diags.length){rows.push(['','']);rows.push(['Diagnosen: ICD/DSM','Erkrankung','seit']);diags.forEach(d=>rows.push([d.icd||'',d.text||'',d.since||'']));}
  const meds=(h.medications||[]).filter(m=>m&&(m.name||m.dose||m.schedule));
  if(meds.length){rows.push(['','']);rows.push(['Medikation: Medikament','Dosis / Stärke','Einnahme']);meds.forEach(m=>rows.push([m.name||'',m.dose||'',m.schedule||'']));}
  return rows;
}
const STAMMDATEN_GDP_HEADERS=[
  'ID','Art','Titel','Lebensbereich','Status','Beschreibung','Priorität','Verantwortlich',
  'Zieldatum','Prüftermin / Wiedervorlage','Quelle','Fortschritt (%)','Favorit',
  'Für Berichte ausgewählt','SMART-Gesamtformulierung','SMART - Spezifisch',
  'SMART - Messbar','SMART - Attraktiv','SMART - Realistisch','SMART - Terminiert',
  'Entscheidungsfrage','Geäußerter Wille','Erörterte Optionen','Erforderliche Unterstützung',
  'Ergebnis','Begründung','Entscheidungsdatum','Erstellt am','Geändert am',
  'Übergeordneter Eintrag','Schnellzugriffe (JSON)','Verknüpfte Folgeeinträge (JSON)',
  'Änderungsverlauf (JSON)','Fundstelle / Beleg','Konfidenz','Technische Zusatzdaten (JSON)'
];
const STAMMDATEN_GDP_TYPES={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Prüfung'};
function stammdatenExportDate(value){
  const raw=String(value==null?'':value).trim();
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return m?m[3]+'.'+m[2]+'.'+m[1]:raw;
}
function stammdatenExportJson(value){
  try{return value==null?'':JSON.stringify(value);}catch(_){return '';}
}
function goalDecisionPlanningToOdsRows(value){
  const data=value&&typeof value==='object'?value:{};
  const selected=new Set(Array.isArray(data.reportSelections)?data.reportSelections:[]);
  const rows=[STAMMDATEN_GDP_HEADERS.slice()];
  for(const record of Array.isArray(data.records)?data.records:[]){
    if(!record)continue;
    const smart=record.smart&&typeof record.smart==='object'?record.smart:{};
    const decision=record.decision&&typeof record.decision==='object'?record.decision:{};
    rows.push([
      record.id||'',STAMMDATEN_GDP_TYPES[record.type]||record.type||'',record.title||'',record.area||'',
      record.status||'',record.description||record.statement||'',record.priority||'',record.responsible||'',
      stammdatenExportDate(record.targetDate),stammdatenExportDate(record.reviewDate),record.source||'',
      record.progress==null?'':String(record.progress),record.favorite?'Ja':'Nein',
      selected.has(record.id)?'Ja':'Nein',smart.formulation||'',smart.specific||'',smart.measurable||'',
      smart.attractive||'',smart.realistic||'',smart.timeBound||'',decision.question||'',decision.will||'',
      decision.options||'',decision.support||'',decision.result||'',decision.reasoning||'',
      stammdatenExportDate(decision.decisionDate),stammdatenExportDate(record.createdAt),
      stammdatenExportDate(record.updatedAt),record.parentId||'',stammdatenExportJson(record.links||[]),
      stammdatenExportJson(record.linkedEntries||[]),stammdatenExportJson(record.history||[]),
      record.sourceReference||'',record.confidence==null?'':String(record.confidence),stammdatenExportJson(record)
    ]);
  }
  if(data.functionalProfile&&typeof data.functionalProfile==='object'){
    const profileRow=Array(STAMMDATEN_GDP_HEADERS.length).fill('');
    profileRow[0]='__functional_profile__';
    profileRow[1]='Profil';
    profileRow[2]='Fähigkeiten & Alltag';
    profileRow[5]='Strukturierte Einschätzungen, aktueller Alltag und Fähigkeit zur Wunschäußerung';
    profileRow[13]='Nein';
    profileRow[35]=stammdatenExportJson({__kind:'functionalProfile',functionalProfile:data.functionalProfile});
    rows.push(profileRow);
  }
  return rows;
}
function berichterstattungToOdsRows(){
  return [['Bereich','Inhalt']];
}
function flatStammdatenProjection(caseData,predicate){
  const rows=flattenStammdatenToRows(caseData||{});
  return [rows[0],...rows.slice(1).filter(predicate)];
}
function faehigkeitenAlltagToOdsRows(caseData){
  return flatStammdatenProjection(caseData,row=>row[0]==='goalDecisionPlanning'&&String(row[1]||'').startsWith('functionalProfile'));
}
function wohnenToOdsRows(caseData){
  return flatStammdatenProjection(caseData,row=>row[0]==='accommodation'||row[0]==='housing');
}
// Verbindliche Fachstruktur für XLSX-nahe ODS- und CSV-Sicherungen. Leere Listenblätter bleiben
// absichtlich erhalten, damit ein Rücksicherungsstand nicht von der aktuellen Datenmenge abhängt.
function canonicalStammdatenSheets(caseData){
  const cd=caseData||{};
  return [
    {name:'01 - Stammdaten',rows:flattenStammdatenToSectionedRows(cd)},
    {name:'02 - Betreuungsverlauf',rows:documentationEntriesToOdsRows(cd.documentationEntries)},
    {name:'03 - Fristen',rows:fristenToOdsRows(cd.fristen)},
    {name:'04 - BetrG Genehmigung',rows:genehmigungenToOdsRows(cd.approvals)},
    {name:'05 - Vermögensaufstellung',rows:vermoegenToOdsRows(cd.assets)},
    {name:'06 - Lebensunterhalt',rows:lebensunterhaltToOdsRows(cd.livelihood)},
    {name:'07 - Kassenbuch',rows:kassenbuchToOdsRows(cd.handkasse)},
    {name:'08 - Gesundheit',rows:gesundheitToOdsRows(cd.healthInfo)},
    {name:'09 - Berichterstattung',rows:berichterstattungToOdsRows()},
    {name:'10 - Bedarfe & Wille',rows:goalDecisionPlanningToOdsRows(cd.goalDecisionPlanning)},
    {name:'11 - Fähigkeiten & Alltag',rows:faehigkeitenAlltagToOdsRows(cd)},
    {name:'12 - Wohnen',rows:wohnenToOdsRows(cd)}
  ];
}
// Kuratierte Fach-Blätter 03 bis 10 für bestehende Aufrufer.
// Zusätzliche CSV-Dateien 02 bis 10; 01 - Stammdaten wird vom bestehenden Haupt-CSV erzeugt.
function curatedFachCsvEntries(caseData, mkName){
  const enc=new TextEncoder();
  return canonicalStammdatenSheets(caseData||{}).slice(1).map(s=>({name:mkName(s.name),data:enc.encode(rowsToCsv(s.rows))}));
}
window.__curatedFachCsvEntries=curatedFachCsvEntries;
async function stammdatenToOdsBytes(caseData,xlsxBytes){
  if(xlsxBytes&&xlsxBytes.length)return workbookBytesToOds(xlsxBytes,{fileName:'Stammdaten.xlsx',excludeSheets:['Daten']});
  return rowsToOdsMulti(canonicalStammdatenSheets(caseData||{}));
}
async function adressverzeichnisToOdsBytes(contacts,xlsxBytes){
  if(xlsxBytes&&xlsxBytes.length)return workbookBytesToOds(xlsxBytes,{fileName:'Adressverzeichnis.xlsx',excludeSheets:['Daten']});
  return rowsToOds('Adressverzeichnis',contactsToRows(contacts||[]));
}
window.__stammdatenToOdsBytes=stammdatenToOdsBytes;
window.__adressverzeichnisToOdsBytes=adressverzeichnisToOdsBytes;

/* Verbindlicher Tabellenvertrag (31.08.2026).
   - `source` ist der App-Datenpfad.
   - `target` ist Zelle, Zeilenbereich oder Spaltenvertrag im Zielblatt.
   - XLSX und ODS teilen Blattreihenfolge, Zellmatrix und die sichtbare Grundformatierung.
   - CSV bleibt bewusst die flache, layoutfreie Wertprojektion. */
const TABELLENVERTRAEGE_V170={
  version:'1.2.0',
  formats:{
    xlsx:{purpose:'Kuratierte Arbeitsmappe mit Formeln, Datenvalidierung und Drucklayout',dataContract:'fachdaten-v1'},
    ods:{purpose:'Mehrblatt-Arbeitsmappe mit identischer Blattreihenfolge, Zellmatrix, Breiten, Höhen, Zellstilen und verbundenen Bereichen; sichtbare Formelwerte statt Excel-Formeltechnik',dataContract:'fachdaten-v1'},
    csv:{purpose:'Eine UTF-8-Tabelle je Fachblatt; reine Werte',dataContract:'fachdaten-v1'},
    json:{purpose:'Verlustfreies, verschachteltes Restore- und Prüfformat',dataContract:'app-state-v1'}
  },
  workbooks:{
    office:{
      label:'Büroorganisation',
      order:{prefix:['Bürostammdaten','Organisation','Qualifikationen','Büro-Adressbuch','Betreuungsübersicht','Archiv','Kalender','Aufgaben','Fristen','Posteingang','Büro-Dokumente Archiv','Büro-Dokumente Versand','Finanzen','Ausgangsrechnungen','Eingangsrechnungen','Buchhaltung','Fahrzeuge'],dynamic:'Fahrtenbuch *',suffix:['Promptübersicht','Daten']},
      fields:[
        {sheet:'Bürostammdaten',source:'officeProfile',target:'B5:B20',mode:'fixed-cells'},
        {sheet:'Bürostammdaten',source:'officeBankAccounts[]',target:'A33:E*',columns:{A:'bankName',B:'iban',C:'bic',D:'accountHolder',E:'accountType'}},
        {sheet:'Bürostammdaten',source:'officeEmployees[] + users[]',target:'A43:AI*',columns:{A:'firstName',B:'lastName',C:'username',D:'displayName',E:'initials',F:'role/jobTitle',G:'email',H:'phone',I:'mobile',J:'joinedAt',K:'leftAt',L:'calendarColor',M:'notes',N:'isAdmin',O:'allowLocal',P:'allowOnline',Q:'allowModeSwitch',R_AE:'permissions',AF:'createdAt',AG:'active',AH:'maKennung',AI:'salutation'}},
        {sheet:'Bürostammdaten',source:'mailSignature',target:'A50 bzw. dynamisch verschoben'},
        {sheet:'Organisation',source:'officeJson.vertretungsplan + persons[]',target:'Vorlagen-Zellvertrag',mode:'operational-template'},
        {sheet:'Qualifikationen',source:'officeJson.qualifikationen',target:'A5:J*',mode:'table'},
        {sheet:'Büro-Adressbuch',source:'bueroAddress[]',target:'A5:*',mode:'table'},
        {sheet:'Betreuungsübersicht',source:'buActive[]',target:'A6:L*',columns:{A:'court',B:'fileNumber',C:'lastName',D:'firstName',E:'authority',F:'preliminaryOrderDate',G:'homePlacement',H:'startDate',I:'takeoverDate',J:'nextAccountingDue',K:'aenderungsart',L:'uebergabeAn'}},
        {sheet:'Archiv',source:'buArchive[]',target:'A6:L*',mode:'table'},
        {sheet:'Kalender',source:'calendarEvents[]',target:'Vorlagen-Tabelle',mode:'table'},
        {sheet:'Aufgaben',source:'todos[]',target:'Vorlagen-Tabelle',mode:'table'},
        {sheet:'Fristen',source:'fristenItems[]',target:'A5:J*',mode:'table'},
        {sheet:'Posteingang',source:'inboxDocuments[]',target:'Vorlagen-Tabelle',mode:'table'},
        {sheet:'Büro-Dokumente Archiv',source:'bdocArchives[]',target:'A5:*',mode:'table'},
        {sheet:'Büro-Dokumente Versand',source:'bdocSends[]',target:'A5:*',mode:'table'},
        {sheet:'Finanzen',source:'financeEntries[]',target:'A6:E* und I6:M*',mode:'two-tables'},
        {sheet:'Ausgangsrechnungen',source:'outgoingInvoices[]',target:'Vorlagen-Tabelle',mode:'table'},
        {sheet:'Eingangsrechnungen',source:'financeReceipts[]',target:'Vorlagen-Tabelle',mode:'table'},
        {sheet:'Buchhaltung',source:'financeTransactions[] + financeStatements[]',target:'Vorlagen-Tabelle',mode:'table'},
        {sheet:'Fahrzeuge',source:'vehicles[]',target:'Vorlagen-Tabelle',mode:'table'},
        {sheet:'Fahrtenbuch *',source:'trips[] + vehicles[] + users[]',target:'dynamische Jahresblöcke je Fahrzeug/Fahrer',mode:'dynamic-sheets'},
        {sheet:'Promptübersicht',source:'prompt catalog',target:'Vorlagen-Tabelle',mode:'reference'},
        {sheet:'Daten',source:'Vorschlagslisten und Validierungswerte',target:'technisches Hilfsblatt',formats:['xlsx','ods']}
      ],
      layout:{preserveTemplate:true,freeze:{'Qualifikationen':4,'Büro-Adressbuch':4,'Betreuungsübersicht':5,'Archiv':5,'Fristen':4,'Büro-Dokumente Archiv':4,'Büro-Dokumente Versand':4},filters:['Qualifikationen','Büro-Adressbuch','Betreuungsübersicht','Archiv','Fristen','Büro-Dokumente Archiv','Büro-Dokumente Versand']}
    },
    master:{
      label:'Stammdaten',
      order:{prefix:['01 - Stammdaten','02 - Betreuungsverlauf','03 - Fristen','04 - BetrG Genehmigung','05 - Vermögensaufstellung','06 - Lebensunterhalt','07 - Kassenbuch','08 - Gesundheit','09 - Berichterstattung','10 - Bedarfe & Wille','11 - Fähigkeiten & Alltag','12 - Wohnen'],suffix:['Daten']},
      fields:[
        {sheet:'01 - Stammdaten',source:'caseData ohne contacts/documentationEntries/derived',target:'kuratierte Vorlagenzellen in XLSX/ODS; Bereich/Pfad/Index/Feld/Wert in CSV'},
        {sheet:'02 - Betreuungsverlauf',source:'caseData.documentationEntries[]',target:'Datum,Akteursgruppe,Akteursdetails,Vorgangsart,Vorgangsdetails,Freifeld,Kontaktart,Notizen'},
        {sheet:'03 - Fristen',source:'caseData.fristen[]',target:'Nr. bis Notiz (13 Spalten)'},
        {sheet:'04 - BetrG Genehmigung',source:'caseData.approvals[]',target:'Nr. bis Umsetzung am (8 Spalten)'},
        {sheet:'05 - Vermögensaufstellung',source:'caseData.assets',target:'Zeitpunkt,Vermögensart,Details,Institut,Wert'},
        {sheet:'06 - Lebensunterhalt',source:'caseData.livelihood',target:'Art bis Status (8 Spalten)'},
        {sheet:'07 - Kassenbuch',source:'caseData.handkasse[]',target:'Nr. bis Intervall (8 Spalten)'},
        {sheet:'08 - Gesundheit',source:'caseData.healthInfo',target:'Übersicht, Diagnosen und Medikation'},
        {sheet:'09 - Berichterstattung',source:'caseData.reports + abgeleitete Berichtsdaten',target:'kuratierte Berichtsübersicht'},
        {sheet:'10 - Bedarfe & Wille',source:'caseData.goalDecisionPlanning',target:'36-spaltiger Fachvertrag'},
        {sheet:'11 - Fähigkeiten & Alltag',source:'caseData.goalDecisionPlanning.functionalProfile',target:'kuratierte XLSX-/ODS-Ansicht; Bereich/Pfad/Index/Feld/Wert in CSV'},
        {sheet:'12 - Wohnen',source:'caseData.accommodation + caseData.housing',target:'kuratierte XLSX-/ODS-Ansicht; Bereich/Pfad/Index/Feld/Wert in CSV'},
        {sheet:'Daten',source:'Vorschlagslisten und Validierungswerte',target:'technisches Hilfsblatt ohne Arbeitsdaten',formats:['xlsx']}
      ],
      layout:{preserveTemplate:true}
    },
    address:{
      label:'Adressverzeichnis',
      order:{prefix:['Adressverzeichnis'],suffix:['Daten']},
      fields:[{sheet:'Adressverzeichnis',source:'caseData.contacts[]',target:'identische sichtbare Zellmatrix in XLSX/ODS; eine CSV-Zeile je Kontakt gemäß CONTACT_COLUMN_LABELS'},{sheet:'Daten',source:'Vorschlagslisten und Validierungswerte',target:'technisches Hilfsblatt ohne Arbeitsdaten',formats:['xlsx']}],
      layout:{preserveTemplate:true,freeze:{'Adressverzeichnis':1},filters:['Adressverzeichnis']}
    },
    mileage:{
      label:'Fahrtenbuch',
      order:{prefix:['Fahrtenbuch'],suffix:['Fahrzeuge']},
      fields:[{sheet:'Fahrtenbuch',source:'mileageTrips[]',target:'Jahr bis Status (11 Spalten)'},{sheet:'Fahrzeuge',source:'mileageVehicles[]',target:'Kennzeichen, Hersteller / Modell, Status, Notiz'}],
      layout:{pairedFormats:['xlsx','ods'],sameCellMatrix:true,preserveWidthsHeightsStylesMerges:true}
    }
  }
};
window.__tabellenvertraegeV170=TABELLENVERTRAEGE_V170;

/* ===== Kontakte <-> flache Zeilen (wiederverwendet die bestehenden deutschen Excel-Spaltentitel,
   damit extractAddresses(rows) unveraendert wiederverwendbar ist) ===== */
const CONTACT_COLUMN_LABELS=[
  ['status','Status'],['role','Rolle'],['salutation','Anrede'],['title','Titel'],
  ['firstName','Vorname'],['lastName','Nachname'],['institution','Institution'],
  ['street','Straße'],['house','Hausnummer'],['houseLetter','Hausbuchstabe'],
  ['postal','PLZ'],['city','Ort'],['postbox','Postfach'],
  ['phoneArea','Vorwahl Telefon'],['phoneNumber','Telefon'],
  ['mobileArea','Vorwahl Mobil'],['mobileNumber','Mobil'],
  ['email','Mail'],['faxArea','Vorwahl Fax'],['faxNumber','Fax'],
  ['fileNumber','Aktenzeichen'],['processNumber','Vorgangsnummer'],
  ['iban','Bankverbindung (IBAN)'],['bic','Bankverbindung (BIC)'],['bankName','Bankname'],
  ['clientFirstName','Vorname der betreuten Person'],['clientLastName','Nachname der betreuten Person'],
  ['clientStreet','Straße der betreuten Person'],['clientHouse','Hausnummer der betreuten Person'],
  ['clientHouseLetter','Hausbuchstabe der betreuten Person'],['clientPostal','PLZ der betreuten Person'],
  ['clientCity','Wohnort der betreuten Person'],['clientBirthDate','Geburtsdatum der betreuten Person'],
  ['courtNameRef','Amtsgericht'],['courtFileNumberRef','Aktenzeichen Amtsgericht'],['id','ID'],
  ...ADDRESSBOOK_EXTRA_COLUMNS.map(([key,col,label])=>[key,label])
];
function contactsToRows(contacts){
  const rows=[CONTACT_COLUMN_LABELS.map(([,label])=>label)];
  for(const c of contacts||[])rows.push(CONTACT_COLUMN_LABELS.map(([key])=>(c[key]&&typeof c[key]==='object'?JSON.stringify(c[key]):scalarToText(c[key]))));
  return rows;
}

/* ===== Datei-Erkennung fuer Import: .xlsx/.xlsm laufen unveraendert ueber classifyWorkbook,
   .csv/.ods werden hier in dieselben Zeilen-Arrays uebersetzt. ===== */
async function classifyImportFile(file){
  const name=String(file?.name||'').toLowerCase();
  if(name.endsWith('.csv'))return {format:'csv',rows:csvToRows(await file.text())};
  if(name.endsWith('.ods')){
    const sheets=await odsToSheets(await file.arrayBuffer());
    return {format:'ods',sheets,rows:sheets[0]?sheets[0].rows:[]};
  }
  return {format:'xlsx'};
}

/* ===== Import-Einstiegspunkte fuer .csv/.ods, spiegeln importMaster/importAddress (Zeile ~4022/4048)
   moeglichst genau - nur der Schritt "Rohdaten -> state.caseData" unterscheidet sich (kein
   extractMaster/XLSX.sheet, da .csv/.ods eine andere Zeilenform als eine echte Excel-Datei haben).
   parsedMasterArchive/parsedAddressArchive bleiben bewusst null: es gibt kein Excel-Archiv, aus dem
   "Stammdaten-/Adressverzeichnis-Excel aktualisieren" schreiben koennte - dieser Pfad bleibt bis zum
   naechsten echten .xlsx-Import inaktiv (bestehendes Verhalten bei fehlendem Archiv, keine Aenderung
   noetig). */
async function importMasterFromRows(file,rows){
  setImportStatus('Stammdatenblatt wird gelesen ...');
  const rebuilt=applyFlatRowsToStammdaten(rows);
  const oldKey=caseIdentityFromData(),incomingKey=caseIdentityFromData(rebuilt),hadCase=caseHasData();
  const changed=!!(hadCase&&oldKey&&incomingKey&&oldKey!==incomingKey);
  const preservedContacts=changed?[]:clone(state.caseData.contacts||[]);
  const preservedAddressFile=changed?'':(state.files.address||'');
  if(changed)resetReportsForNewCase();else clearMasterSourcedReportFields();
  state.caseData=rebuilt;
  state.caseData.contacts=preservedContacts;
  if(changed){state.files.address='';parsedAddressArchive=null}else state.files.address=preservedAddressFile;
  state.files.master=file.name;
  state.ui=state.ui||{};
  state.ui.caseLoaded=true;
  parsedMasterArchive=null;
  saveState();
  refreshVisibleAfterImport();
  buildStartNav();
  const note=changed?' Der vorherige Fall und sämtliche zugehörigen Formularinhalte wurden aus Sicherheitsgründen vollständig ersetzt.':'';
  setImportStatus(`Stammdatenblatt „${file.name}“ erfolgreich eingelesen.${note}`,'ok');
  toast(changed?'Neuer Fall geladen – alte Formularinhalte wurden entfernt.':'Stammdaten und stammdatenbasierte Formularfelder wurden aktualisiert.');
}
async function importMasterFromOdsSheets(file,sheets){
  setImportStatus('Stammdatenblatt wird gelesen ...');
  const get=part=>{const s=(sheets||[]).find(x=>norm(x.name).includes(norm(part)));return s?s.rows:[]};
  extractMaster(get('stammdaten'),get('betreuungsverlauf'),get('vermogensaufstellung'),get('lebensunterhalt'),get('berichterstattung'),get('bedarfe & wille'));
  state.files.master=file.name;
  state.ui=state.ui||{};
  state.ui.caseLoaded=true;
  parsedMasterArchive=null;
  saveState();
  renderCaseReview();
  setImportStatus(`Stammdatenblatt „${file.name}“ erfolgreich eingelesen.`, 'ok');
}
async function importAddressFromRows(file,rows){
  setImportStatus('Adressverzeichnis wird gelesen ...');
  clearMasterSourcedReportFields();
  extractAddresses(rows);
  state.files.address=file.name;
  parsedAddressArchive=null;
  matchCourtAddress();
  seedAllReports();
  saveState();
  refreshVisibleAfterImport();
  setImportStatus(`Adressverzeichnis „${file.name}“ erfolgreich eingelesen und alle abhängigen Formularfelder aktualisiert.`,'ok');
  toast('Adressverzeichnis und abhängige Formularfelder wurden aktualisiert.');
}
async function importMasterAnyFormat(file){
  const name=String(file?.name||'').toLowerCase();
  if(name.endsWith('.csv')||name.endsWith('.ods')){
    const {rows,sheets}=await classifyImportFile(file);
    if(name.endsWith('.ods')&&(sheets||[]).some(s=>norm(s.name).includes('betreuungsverlauf')))return importMasterFromOdsSheets(file,sheets);
    return importMasterFromRows(file,rows);
  }
  return importMaster(file);
}
async function importAddressAnyFormat(file){
  const name=String(file?.name||'').toLowerCase();
  if(name.endsWith('.csv')||name.endsWith('.ods')){
    const {rows,sheets}=await classifyImportFile(file);
    const addressSheet=(sheets||[]).find(s=>norm(s.name).includes('adress'));
    if(addressSheet)return importAddressFromRows(file,addressSheet.rows);
    return importAddressFromRows(file,rows);
  }
  return importAddress(file);
}
// Nutzerwunsch Runde 16: Ordner-/ZIP-Import sollen neben XLSX auch ODS/CSV erkennen, mit
// Priorität XLSX > ODS > CSV, falls mehrere Formate desselben Falls vorliegen. ODS/CSV haben
// (anders als XLSX) keine Blattnamen zur inhaltsbasierten Stammdaten-/Adressverzeichnis-
// Erkennung (siehe classifyWorkbook) - stattdessen wird über den Dateinamen entschieden
// (funktioniert zuverlässig, da die App ihre eigenen CSV/ODS-Exporte immer als
// "... Stammdaten.csv"/"... Adressverzeichnis.ods" benennt, siehe rowsToCsv/stammdatenToOdsBytes).
// "files" ist ein Array echter File-Objekte (Ordnerauswahl oder aus einem ZIP-Archiv extrahiert -
// beide haben .name, daher reicht ein gemeinsamer Codeweg für Ordner- UND ZIP-Import).
// "keyFn(name)" ist optional und liefert einen Fall-Schlüssel für Mehrfall-Ordner (siehe
// caseKeyFromFilenameV161) - bei ZIP-Import (ein Aufruf je bereits nach Fall-Unterordner
// getrennter Dateiliste) wird kein keyFn übergeben, alle Kandidaten teilen sich dann denselben
// (leeren) Schlüssel, was für den ZIP-Anwendungsfall korrekt ist.
async function classifyMasterAddressCandidates(files,keyFn){
  const xlsx=files.filter(f=>/\.xls(x|m)$/i.test(f.name));
  const ods=files.filter(f=>/\.ods$/i.test(f.name));
  const csv=files.filter(f=>/\.csv$/i.test(f.name));
  const candidates=[];
  for(const f of xlsx){
    try{
      const c=await classifyWorkbook(f);
      if(c.isMaster||c.isAddress)candidates.push({file:f,book:c.book,isMaster:c.isMaster,isAddress:c.isAddress,format:'xlsx',key:keyFn?keyFn(f.name):null});
    }catch(error){console.warn(f.name,error)}
  }
  for(const group of [ods,csv]){
    for(const f of group){
      const lower=f.name.toLowerCase();
      const format=/\.ods$/i.test(f.name)?'ods':'csv';
      const key=keyFn?keyFn(f.name):null;
      const wantsMaster=/stammdaten/.test(lower),wantsAddress=/adress/.test(lower);
      if(!wantsMaster&&!wantsAddress)continue;
      const outranked=c=>c.format==='xlsx'||(c.format==='ods'&&format==='csv');
      if(wantsMaster&&candidates.some(c=>c.isMaster&&c.key===key&&outranked(c)))continue;
      if(wantsAddress&&candidates.some(c=>c.isAddress&&c.key===key&&outranked(c)))continue;
      try{
        const {rows,sheets}=await classifyImportFile(f);
        candidates.push({file:f,rows,sheets,isMaster:wantsMaster,isAddress:wantsAddress,format,key});
      }catch(error){console.warn(f.name,error)}
    }
  }
  return candidates;
}
// updateActiveCaseSnapshot() (siehe case-registry-v161) wird für importMaster/importAddress
// bereits automatisch mitaufgerufen (siehe dortiger Override) - importMasterFromRows/
// importAddressFromRows (ODS/CSV-Pfad) sind davon NICHT erfasst, daher hier manuell nachgezogen,
// damit Mehrfall-Erkennung/Fallregistrierung unabhängig vom Dateiformat konsistent funktioniert.
async function importMasterCandidate(c){
  if(!c)return;
  if(c.format==='xlsx'){await importMaster(c.file,c.book);return}
  if(c.format==='ods'&&(c.sheets||[]).some(s=>norm(s.name).includes('betreuungsverlauf'))){
    await importMasterFromOdsSheets(c.file,c.sheets);
  }else{
    await importMasterFromRows(c.file,c.rows);
  }
  try{if(typeof updateActiveCaseSnapshot==='function')updateActiveCaseSnapshot()}catch(_e){}
}
async function importAddressCandidate(c){
  if(!c)return;
  if(c.format==='xlsx'){await importAddress(c.file,c.book);return}
  const addressSheet=(c.sheets||[]).find(s=>norm(s.name).includes('adress'));
  await importAddressFromRows(c.file,addressSheet?addressSheet.rows:c.rows);
  try{if(typeof updateActiveCaseSnapshot==='function')updateActiveCaseSnapshot()}catch(_e){}
}
