import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PDFDocument,PDFCheckBox,PDFDropdown,PDFRadioGroup,PDFSignature} from 'pdf-lib';
const root=resolve(process.argv[2]??'.'),index=JSON.parse(await readFile(resolve(root,'assets/resources/index.json'),'utf8')),fields:Record<string,unknown>={};
// Mechanical inspection only: PDF JavaScript is never evaluated.
for(const r of index.resources.filter((r:any)=>r.kind==='template'&&r.mime==='application/pdf'&&r.bytes>0)){
 const pdf=await PDFDocument.load(await readFile(resolve(root,'assets/resources',r.file)),{updateMetadata:false});fields[r.id]=pdf.getForm().getFields().map(f=>({name:f.getName(),type:f instanceof PDFSignature?'signature':f instanceof PDFCheckBox?'checkbox':f instanceof PDFDropdown||f instanceof PDFRadioGroup?'select':'text',options:f instanceof PDFDropdown||f instanceof PDFRadioGroup?f.getOptions():[]}));
}
process.stdout.write(JSON.stringify(fields));
