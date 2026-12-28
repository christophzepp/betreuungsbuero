import {Fault} from '@betreuungsbuero/contracts';
import type {FinanceReport,FinanceExportFormat} from '@betreuungsbuero/contracts/finance-report';
import {tableZip} from './table-zip.ts';
const fail=()=>new Fault(422,'REPORT_LIMIT','Die Tabellenausgabe enthält nicht darstellbare oder zu umfangreiche Werte.');
const xml=(value:string)=>{
  if(value.length>32767||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(value)||/[\ud800-\udfff]/u.test(value))throw fail();
  return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
};
const declaration='<?xml version="1.0" encoding="UTF-8"?>';
export async function financeTable(report:FinanceReport,format:FinanceExportFormat):Promise<Uint8Array>{
  if(!report.tables||!['csv','xlsx','ods'].includes(format))throw fail();
  const rows:string[][]=[['Finanzstand',report.title],['Schnappschuss',report.id],['Fall',report.caseId],['Stichtag',report.day],['Quellrevision',String(report.revision)],['Erfasst',report.capturedAt],['Beträge','Exakte Dezimalzeichenketten; Währung je Position. Keine Formeln; unbekannte Werte bleiben ausdrücklich ungeklärt.']];
  for(const table of report.tables)rows.push([], [table.title],table.columns,...table.rows, [table.total]);
  return textTable(rows,format,'Finanzstand');
}
export async function textTable(rows:string[][],format:FinanceExportFormat,sheetName='Tabelle'):Promise<Uint8Array>{
  if(!['csv','xlsx','ods'].includes(format)||!sheetName||sheetName.length>31||/[\[\]:*?\\/]/.test(sheetName))throw fail();
  if(rows.length>25000||rows.reduce((sum,row)=>sum+row.reduce((n,v)=>n+v.length,0),0)>4*1024*1024)throw fail();
  if(format==='csv'){
    // Quote every value and neutralize spreadsheet formula prefixes, including leading whitespace.
    const cell=(v:string)=>'"'+(/^[\s]*[=+\-@]/.test(v)?"'"+v:v).replaceAll('"','""')+'"';
    return Buffer.from('\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n');
  }
  if(format==='ods'){
    const paragraph=(v:string)=>v.split('\n').map(line=>'<text:p>'+xml(line).replace(/ +/g,s=>`<text:s text:c="${s.length}"/>`).replaceAll('\t','<text:tab/>').replaceAll('\r','&#13;')+'</text:p>').join('');
    const content=declaration+'<office:document-content office:version="1.3" xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:spreadsheet><table:table table:name="'+xml(sheetName)+'">'+rows.map(row=>'<table:table-row>'+row.map(v=>'<table:table-cell office:value-type="string">'+paragraph(v)+'</table:table-cell>').join('')+'</table:table-row>').join('')+'</table:table></office:spreadsheet></office:body></office:document-content>';
    return tableZip([{name:'mimetype',data:'application/vnd.oasis.opendocument.spreadsheet'},{name:'content.xml',data:content},{name:'META-INF/manifest.xml',data:declaration+'<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>'}]);
  }
  const column=(i:number)=>{let text='';for(i++;i;i=Math.floor((i-1)/26))text=String.fromCharCode(65+(i-1)%26)+text;return text;};
  // All cells are inline strings: identifiers, huge cent-exact values and untrusted text cannot be reinterpreted as formulas.
  const cell=(v:string)=>xml(v.replace(/_x([0-9a-f]{4})_/gi,'_x005F_x$1_')).replaceAll('\r','&#13;');
  const sheet=declaration+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map((row,i)=>`<row r="${i+1}">`+row.map((v,j)=>`<c r="${column(j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${cell(v)}</t></is></c>`).join('')+'</row>').join('')+'</sheetData></worksheet>';
  return tableZip([
    {name:'[Content_Types].xml',data:declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'},
    {name:'_rels/.rels',data:declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name:'xl/workbook.xml',data:declaration+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+xml(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {name:'xl/_rels/workbook.xml.rels',data:declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'},
    {name:'xl/worksheets/sheet1.xml',data:sheet}
  ]);
}
