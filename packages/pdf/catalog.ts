import {readFile} from 'node:fs/promises';
import type {PdfTemplate} from '@betreuungsbuero/contracts/pdf-export';
import {pdfInvalid} from '@betreuungsbuero/contracts/pdf-export';
export async function pdfCatalog():Promise<PdfTemplate[]>{const data=JSON.parse(await readFile(new URL('../../assets/templates/catalog.v1.json',import.meta.url),'utf8'));if(data.schemaVersion!==1||!Array.isArray(data.templates))throw new Error('PDF_CATALOG_INVALID');return data.templates;}
export async function pdfTemplate(id:string){const template=(await pdfCatalog()).find(t=>t.id===id);if(!template)throw pdfInvalid('Dieser Vordruck ist nicht verfügbar.');return template;}
