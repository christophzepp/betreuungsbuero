import {pdfInvalid,type PdfPayload} from '@betreuungsbuero/contracts/pdf-export';
import {tableZip} from './table-zip.ts';

const w='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.';
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function escape(value:string){
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/u.test(value))throw pdfInvalid('Die Arbeitskopie enthält ein ungültiges Zeichen.');
 return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
function paragraphs(value:string,size=22,strong=false){
 return value.replace(/\r\n?/g,'\n').split('\n').map(line=>{
  const text=line.split('\t').map(s=>'<w:t xml:space="preserve">'+escape(s)+'</w:t>').join('<w:tab/>');
  return '<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr>'+(strong?'<w:b/>':'')+'<w:sz w:val="'+size+'"/></w:rPr>'+text+'</w:r></w:p>';
 }).join('');
}
function relationships(entries:[string,string][]){
 return xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  entries.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
}
// Editable derivative, never a signature-bearing substitute for the frozen PDF.
export function workingCopy(payload:PdfPayload){
 if(!payload.textDocument)throw pdfInvalid('Für Originalvordrucke ist keine Textkopie verfügbar.');
 const h=payload.letterhead;
 const first=h?[h.heading,h.band,h.senderLine,h.information].filter(Boolean).join('\n'):'';
 const header=(v:string)=>xml+'<w:hdr xmlns:w="'+w+'">'+paragraphs(v,18)+'</w:hdr>';
 const footer=xml+'<w:ftr xmlns:w="'+w+'">'+(h?.footer?paragraphs(h.footer,16):'')+paragraphs('Arbeitskopie ohne Unterschrift',16)+'</w:ftr>';
 const content=payload.sections.map(s=>(s.title==='Dokumenttext'?'':paragraphs(s.title,22,true))+
   s.rows.map(row=>paragraphs(row.text+(row.amount?'\t'+row.amount:''))).join('')).join('');
 const document=xml+'<w:document xmlns:w="'+w+'" xmlns:r="'+rel+'"><w:body>'+content+
  '<w:sectPr><w:headerReference w:type="first" r:id="rId1"/><w:headerReference w:type="default" r:id="rId2"/>'+
  '<w:footerReference w:type="first" r:id="rId3"/><w:footerReference w:type="default" r:id="rId3"/>'+
  '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2850" w:right="1134" w:bottom="1587" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>';
 const contentTypes=xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
  '<Default Extension="xml" ContentType="application/xml"/>'+
  ['document','header1','header2','footer'].map(id=>'<Override PartName="/word/'+id+'.xml" ContentType="'+mime+(id==='document'?'document.main':id.startsWith('header')?'header':'footer')+'+xml"/>').join('')+'</Types>';
 return tableZip([
  {name:'[Content_Types].xml',data:contentTypes},
  {name:'_rels/.rels',data:relationships([['officeDocument','word/document.xml']])},
  {name:'word/document.xml',data:document},
  {name:'word/_rels/document.xml.rels',data:relationships([['header','header1.xml'],['header','header2.xml'],['footer','footer.xml']])},
  {name:'word/header1.xml',data:header(first)},{name:'word/header2.xml',data:header(h?.continuation??'')},
  {name:'word/footer.xml',data:footer}
 ]);
}
