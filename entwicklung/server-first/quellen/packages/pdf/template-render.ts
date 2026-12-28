import {renderLetter} from './text-letter.ts';
import {coordinateRender} from './coordinate-render.ts';
import {createHash} from 'node:crypto';
import {PDFDocument,PDFName,PDFDict,PDFTextField,PDFCheckBox,PDFDropdown,PDFRadioGroup,PDFSignature} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type {PdfTemplate,PdfSnapshot} from '@betreuungsbuero/contracts/pdf-export';
import {assetForm} from './asset-form.ts';
import {appendSections,fit,pdfText} from './layout.ts';
export async function templateRender(snapshot:PdfSnapshot,template:PdfTemplate,source:Uint8Array|null,fontBytes:Uint8Array){
 if(template.mode==='coordinate'&&(!source||createHash('sha256').update(source).digest('hex')!==template.resource?.sha256))throw Error('PDF_COORDINATE_SOURCE');
 const pdf=source?await PDFDocument.load(source,{updateMetadata:false}):await PDFDocument.create();
 if(pdf.getPageCount()>100||snapshot.templateId!==template.id)throw new Error('PDF_TEMPLATE_INVALID');
 // Templates are installed local bytes; active PDF actions and remote-resource hooks never run.
 for(const [,object] of pdf.context.enumerateIndirectObjects())if(object instanceof PDFDict)for(const key of ['AA','A','JS','JavaScript','OpenAction','RichMediaContent','RichMediaSettings','XFA'])object.delete(PDFName.of(key));
 // Some inherited forms retain annotation references whose objects no longer exist.
 for(const page of pdf.getPages()){const annotations=page.node.Annots();if(annotations)for(let i=annotations.size()-1;i>=0;i--)if(!(pdf.context.lookup(annotations.get(i)) instanceof PDFDict))annotations.remove(i);}
 pdf.catalog.delete(PDFName.of('Names'));pdf.registerFontkit(fontkit);const font=await pdf.embedFont(fontBytes,{subset:true});
 const captured=new Date(snapshot.capturedAt);pdf.setCreationDate(captured);pdf.setModificationDate(captured);pdf.setTitle(pdfText(font,template.title));pdf.setCreator('Betreuungsbüro / PDF layout v1');pdf.setProducer('Betreuungsbüro / PDF layout v1');
 if(template.mode==='coordinate')return coordinateRender(pdf,font,template,snapshot.payload);
 let extra=template.mode==='asset'?await assetForm(pdf,font,template,snapshot.payload):[];
 if(template.mode==='acro'){
  const form=pdf.getForm();
  for(const field of form.getFields()){
   const meta=template.fields.find(f=>f.name===field.getName()),value=meta?snapshot.payload.values[meta.id]:undefined;
   if(value===undefined||field instanceof PDFSignature)continue;
   if(field instanceof PDFTextField){if(!field.acroField.getDefaultAppearance())field.acroField.setDefaultAppearance('/Helv 7 Tf 0 g');let text=pdfText(font,value);const widgets=field.acroField.getWidgets();if(widgets.some(w=>{const r=w.getRectangle();return !fit(text,font,r.width,r.height);})||field.getMaxLength()!==undefined&&text.length>field.getMaxLength()!){text='*';}if(widgets.some(w=>{const r=w.getRectangle();return (fit(text,font,r.width,r.height)?.lines.length??1)>1;}))field.enableMultiline();field.setText(text);field.setFontSize(7);field.updateAppearances(font);}
   else if(field instanceof PDFCheckBox){if(typeof value!=='boolean')throw new Error('PDF_FIELD_TYPE');if(value)field.check();else field.uncheck();}
   else if(field instanceof PDFDropdown||field instanceof PDFRadioGroup){if(typeof value!=='string'||value&&!field.getOptions().includes(value))throw new Error('PDF_FIELD_OPTION');if(value)field.select(value);else field.clear();}
   else throw new Error('PDF_FIELD_TYPE');
   // A separate widget must inherit the selected canonical value, not shadow it with stale legacy /V.
   for(const widget of field.acroField.getWidgets())if(widget.dict!==field.acroField.dict)widget.dict.delete(PDFName.of('V'));
  }
  for(const f of form.getFields())if(f instanceof PDFTextField&&!f.acroField.getDefaultAppearance())f.acroField.setDefaultAppearance('/Helv 7 Tf 0 g');
  form.updateFieldAppearances(font);
 }
 if(snapshot.payload.letterhead){
  if(template.mode!=='text'||!snapshot.payload.textDocument||source)throw Error('PDF_LETTER_TEMPLATE');
  await renderLetter(pdf,font,snapshot.payload);
 }else await appendSections(pdf,font,`${template.title}\n${snapshot.title}`,template.mode==='asset'?[...extra,...snapshot.payload.sections]:[{title:'Zuordnung',rows:[{text:template.mode==='acro'?'* im Vordruck verweist auf die vollständigen Angaben in dieser Anlage.':'Vordruck und vollständige Angaben gehören zusammen.'}]},...snapshot.payload.sections],template.mode==='asset'?undefined:snapshot.payload.signature);
 const bytes=await pdf.save({useObjectStreams:false,updateFieldAppearances:false});if(bytes.length>25000000)throw new Error('PDF_OUTPUT_LIMIT');return {bytes,pages:pdf.getPageCount()};
}
