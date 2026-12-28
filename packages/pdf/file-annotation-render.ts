import {PDFDocument,PDFDict,PDFName,rgb,degrees,type PDFPage} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {fileGeometry} from '@betreuungsbuero/contracts/file-geometry';
import type {FileAnnotationSnapshot} from '@betreuungsbuero/contracts/file-export';
import {appendSections,pdfText} from './layout.ts';
function pageSpace(page:PDFPage){const crop=page.getCropBox(),media=page.getMediaBox(),x=Math.max(crop.x,media.x),y=Math.max(crop.y,media.y),width=Math.min(crop.x+crop.width,media.x+media.width)-x,height=Math.min(crop.y+crop.height,media.y+media.height)-y,r=((page.getRotation().angle%360)+360)%360;
 if(![0,90,180,270].includes(r)||![x,y,width,height].every(Number.isFinite)||width<=0||height<=0||width>20000||height>20000)throw Error('PDF_PAGE_GEOMETRY');
 const point=(a:number,b:number)=>{a/=100;b/=100;return r===0?{x:x+a*width,y:y+(1-b)*height}:r===90?{x:x+b*width,y:y+a*height}:r===180?{x:x+(1-a)*width,y:y+b*height}:{x:x+(1-b)*width,y:y+(1-a)*height};};return {point,rotation:r,width:r%180?height:width,height:r%180?width:height};
}
export async function fileAnnotationRender(snapshot:FileAnnotationSnapshot,source:Uint8Array,fontBytes:Uint8Array){
 if(source.length>25000000||!snapshot.annotations.length||snapshot.annotations.length>1000)throw Error('PDF_ANNOTATION_LIMIT');
 const pdf=await PDFDocument.load(source,{updateMetadata:false});if(pdf.getPageCount()<1||pdf.getPageCount()>100)throw Error('PDF_PAGE_LIMIT');
 // Remove action hooks and the name-tree entry points. This is not a sanitization or redaction guarantee.
 for(const [,object] of pdf.context.enumerateIndirectObjects())if(object instanceof PDFDict)for(const key of ['AA','A','JS','JavaScript','OpenAction','RichMediaContent','RichMediaSettings','XFA','Launch'])object.delete(PDFName.of(key));
 pdf.catalog.delete(PDFName.of('Names'));pdf.registerFontkit(fontkit);const font=await pdf.embedFont(fontBytes,{subset:true}),date=new Date(snapshot.capturedAt);if(!Number.isFinite(date.getTime()))throw Error('PDF_CAPTURE_TIME');pdf.setCreationDate(date);pdf.setModificationDate(date);pdf.setTitle(pdfText(font,'Kopie mit Anmerkungen: '+snapshot.filename));pdf.setCreator('Betreuungsbüro / Anmerkungskopie v1');pdf.setProducer('Betreuungsbüro / Anmerkungskopie v1');
 let index=0;for(const mark of snapshot.annotations){if(!Number.isInteger(mark.page)||mark.page<1||mark.page>pdf.getPageCount()||typeof mark.body!=='string'||mark.body.length>20000)throw Error('PDF_ANNOTATION_INVALID');const g=fileGeometry(mark.geometry),page=pdf.getPage(mark.page-1),space=pageSpace(page),color=rgb(parseInt(g.color.slice(1,3),16)/255,parseInt(g.color.slice(3,5),16)/255,parseInt(g.color.slice(5,7),16)/255);index++;
  if('points' in g){for(let n=1;n<g.points.length;n++)page.drawLine({start:space.point(...g.points[n-1]),end:space.point(...g.points[n]),color,thickness:1.5,...(g.dashed?{dashArray:[4,3]}:{})});}
  else if('type' in g&&g.type==='pin'){const p=space.point(g.x,g.y);page.drawCircle({...p,size:5,color});page.drawText(String(index),{x:p.x+6,y:p.y+2,font,size:8,color:rgb(0,0,0),rotate:degrees(space.rotation)});}
  else if('dataUrl' in g){const image=await pdf.embedPng(g.dataUrl);page.drawImage(image,{...space.point(g.x,g.y+g.height),width:g.width/100*space.width,height:g.height/100*space.height,rotate:degrees(space.rotation)});}
  else{const a=space.point(g.x,g.y),b=space.point(g.x+g.width,g.y+g.height);page.drawRectangle({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y),color,opacity:.18,borderColor:color,borderWidth:1});}
 }
 await appendSections(pdf,font,'Kopie mit Anmerkungen – '+snapshot.filename,[{title:'Eingefrorener Ausgangsstand',rows:[{text:'Originalversion: '+snapshot.versionId},{text:'SHA-256 des Originals: '+snapshot.sourceHash},{text:'Anmerkungsstand: '+snapshot.revision+' · '+snapshot.capturedAt},{text:'Das Original bleibt unverändert. Diese Kopie enthält keine Schwärzungen und bestätigt keine digitale Signatur des Originals.'}]},...snapshot.annotations.map((m,i)=>({title:(i+1)+'. Anmerkung · Seite '+m.page,rows:[{text:'Kennung: '+m.id+' · Zugang: '+m.actor},{text:m.body||'(Ohne Kommentartext)'}]}))]);
 const bytes=await pdf.save({useObjectStreams:false,updateFieldAppearances:false});if(bytes.length>25000000)throw Error('PDF_OUTPUT_LIMIT');return {bytes,pages:pdf.getPageCount()};
}
