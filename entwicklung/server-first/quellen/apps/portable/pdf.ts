import type {PdfSource} from './pdf-runtime.ts';
import {requireValue} from '@betreuungsbuero/offline/model';
declare const __PORTABLE_PDF_SHA__:string;
declare global{interface Window{BbPortablePdf?:{render(font:Uint8Array,input:PdfSource):Promise<Uint8Array>}}}
export const pdfBundleLimit=4*1024*1024;
export async function sha256(bytes:Uint8Array){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
export async function parsePdfBundle(input:Uint8Array,expected:string){
 const bytes=new Uint8Array(input);
 requireValue(bytes.length<=pdfBundleLimit&&bytes.length>=16&&await sha256(bytes)===expected,'Die PDF-Erweiterung gehört nicht zu dieser Programmfassung oder ist beschädigt.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),scriptSize=view.getUint32(8),fontSize=view.getUint32(12);
 requireValue(new TextDecoder().decode(bytes.subarray(0,8))==='BBPDF1\0\0'&&scriptSize>0&&scriptSize<=2*1024*1024&&fontSize>0&&fontSize<=1048576&&bytes.length===16+scriptSize+fontSize);
 return {script:new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(16,16+scriptSize)),font:bytes.slice(16+scriptSize)};
}
let font:Uint8Array|null=null;
export function pdfReady(){return !!font&&typeof window.BbPortablePdf?.render==='function';}
export async function openPdfBundle(file:File){
 requireValue(file.size<=pdfBundleLimit,'Die PDF-Erweiterung ist zu groß.');const parsed=await parsePdfBundle(new Uint8Array(await file.arrayBuffer()),__PORTABLE_PDF_SHA__);
 const url=URL.createObjectURL(new Blob([parsed.script],{type:'text/javascript'})),script=document.createElement('script');script.src=url;
 try{await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Die PDF-Erweiterung konnte nicht gestartet werden.')),10000);script.onload=()=>{clearTimeout(timeout);resolve();};script.onerror=()=>{clearTimeout(timeout);reject(Error('Die PDF-Erweiterung konnte nicht gestartet werden.'));};document.head.append(script);});requireValue(typeof window.BbPortablePdf?.render==='function','Die PDF-Erweiterung ist nicht verfügbar.');font=parsed.font;}
 finally{script.remove();URL.revokeObjectURL(url);}
}
export async function portablePdf(input:PdfSource){requireValue(pdfReady()&&font,'Bitte zuerst die zugehörige PDF-Erweiterung öffnen.');return window.BbPortablePdf!.render(font,input);}
