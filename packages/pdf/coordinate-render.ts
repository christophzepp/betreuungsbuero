import {annualHistoryPrint} from './annual-history-print.ts';
import {rgb,type PDFDocument,type PDFFont} from 'pdf-lib';import type {PdfTemplate,PdfPayload} from '@betreuungsbuero/contracts/pdf-export';import {pdfText,wrap,drawSignature} from './layout.ts';
export async function coordinateRender(pdf:PDFDocument,font:PDFFont,template:PdfTemplate,payload:PdfPayload){
 const map=template.overlay;if(!map||pdf.getPageCount()!==map.pages||pdf.getPages().some(p=>Math.abs(p.getWidth()-map.width)>.01||Math.abs(p.getHeight()-map.height)>.01))throw Error('PDF_COORDINATE_TEMPLATE');
 const pages=pdf.getPages();
 for(const [id,value] of Object.entries(payload.values).sort(([a],[b])=>a<b?-1:a>b?1:0)){
  const field=template.fields.find(f=>f.id===id);if(!field)throw Error('PDF_COORDINATE_UNMAPPED');
  const choices=map.checks[id];if(choices){let values:unknown;try{values=JSON.parse(String(value));}catch{throw Error('PDF_COORDINATE_CHOICE');}if(!Array.isArray(values)||!values.length||new Set(values).size!==values.length||(!field.multiple&&values.length>1)||values.some(v=>typeof v!=='string'||!field.options?.includes(v)||!choices[v]))throw Error('PDF_COORDINATE_CHOICE');
   for(const item of values){const point=choices[item]!;pages[point.page].drawText('X',{x:point.x+4,y:point.y+1.2,size:8.5,font,color:rgb(0,0,0)});if(point.strikeout){const r=point.strikeout,page=pages[point.page];if(![r.x,r.y,r.width].every(Number.isFinite)||r.x<0||r.y<0||r.width<=0||r.x+r.width>page.getWidth()||r.y>page.getHeight())throw Error('PDF_COORDINATE_STRIKEOUT');page.drawLine({start:{x:r.x,y:r.y},end:{x:r.x+r.width,y:r.y},thickness:.8,color:rgb(0,0,0)});}}continue;
  }
  const base=map.text[id],point=base?.alternate&&payload.values[base.alternate.field]===JSON.stringify([base.alternate.value])?{...base,y:base.alternate.y}:base;if(!point||typeof value!=='string')throw Error('PDF_COORDINATE_UNMAPPED');let text=pdfText(font,value);
  if(point.transform==='date'){if(!/^\d{4}-\d\d-\d\d$/.test(text))throw Error('PDF_COORDINATE_DATE');const [y,m,d]=text.split('-');text=d+'.'+m+'.'+y;}
  if(point.prefix)text=pdfText(font,point.prefix+text);
  const limit=point.maxLines??1;let lines:string[]|undefined,size=point.size;
  for(;size>=7;size-=.25){const candidate=wrap(text,font,size,point.width);if(candidate.length<=limit&&candidate.every(line=>font.widthOfTextAtSize(line,size)<=point.width+.001)){lines=candidate;break;}}
  if(!lines)throw Error('PDF_COORDINATE_OVERFLOW: '+field.label);
  for(const [index,line] of lines.entries())pages[point.page].drawText(line,{x:point.x,y:point.y-index*(point.lineHeight??size+1),size,font,color:rgb(0,0,0)});
 }
 if(payload.sections.length)throw Error('PDF_COORDINATE_UNMAPPED_SECTIONS');
 if(map.signature)await drawSignature(pdf,pages[map.signature.page],font,payload.signature,map.signature);else if(payload.signature.mode!=='blank')throw Error('PDF_COORDINATE_SIGNATURE');
 for(const [id,signature]of Object.entries(payload.additionalSignatures??{}).sort(([a],[b])=>a<b?-1:a>b?1:0)){const rect=map.additionalSignatures?.[id];if(!rect)throw Error('PDF_COORDINATE_SIGNATURE');await drawSignature(pdf,pages[rect.page],font,signature,rect);}
 if(payload.historicalSupplement){if(!['annual_assets_original_positions','annual_noassets_original_positions'].includes(template.id)||payload.historicalSupplement.reportId!==template.reportId)throw Error('PDF_HISTORICAL_TEMPLATE');annualHistoryPrint(pdf,font,payload.historicalSupplement);}
 const bytes=await pdf.save({useObjectStreams:false,updateFieldAppearances:false});if(bytes.length>25000000)throw Error('PDF_OUTPUT_LIMIT');return {bytes,pages:pdf.getPageCount()};
}
