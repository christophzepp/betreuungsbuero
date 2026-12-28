import type {Letterhead} from './settings.ts';
import {Fault,uuidPattern} from './health-note.ts';
export type PdfField={id:string;name:string;label:string;type:string;options?:string[];multiple?:boolean;sourcePath?:string;deriveKey?:string;page?:number};
export type PdfRect={page:number;x:number;y:number;width:number;height:number;label:string;nameLayout?:'inline'};
export type PdfOverlay={pages:number;width:number;height:number;text:Record<string,{page:number;x:number;y:number;width:number;size:number;maxLines?:number;lineHeight?:number;transform?:'date';prefix?:string;alternate?:{field:string;value:string;y:number}}>;checks:Record<string,Record<string,{page:number;x:number;y:number;strikeout?:{x:number;y:number;width:number}}|null>>;signature?:PdfRect;additionalSignatures?:Record<string,PdfRect>};
export type PdfTemplate={id:string;reportId:string;title:string;version:string;mode:'asset'|'acro'|'appendix'|'text'|'coordinate';resource:{sha256:string;file:string;bytes:number}|null;provenance:Record<string,unknown>;fields:PdfField[];defaults?:Record<string,string>;coordinates?:Record<string,PdfRect>;overlay?:PdfOverlay};
export type PdfSection={title:string;rows:{text:string;amount?:string}[]};
export type PdfSignature={mode:'blank'}|{mode:'name';value:string}|{mode:'image';value:string};
export type PdfHistoricalSupplement={schemaVersion:1;reportId:'annual_assets'|'annual_noassets';fields:Record<string,unknown>};
export type PdfPayload={textDocument?:true;letterhead?:Letterhead;historicalSupplement?:PdfHistoricalSupplement;values:Record<string,string|boolean>;sections:PdfSection[];signature:PdfSignature;additionalSignatures?:Record<string,PdfSignature>};
export type PdfSource={kind:'manual'}|{kind:'report'}|{kind:'finance';id:string;side:'begin'|'end'}|{kind:'archive';id:string;revision:number};
export type PdfExportRequest={includeLetterhead?:true;historicalSupplement?:true;exportId:string;caseId:string;caseRevision:number;templateId:string;source:PdfSource;values:Record<string,string|boolean>;signature:PdfSignature;additionalSignatures?:Record<string,PdfSignature>};
export type PdfSnapshot={schemaVersion:1;exportId:string;caseId:string;caseRevision:number;actor:string;title:string;capturedAt:string;templateId:string;source:PdfSource;sourceHash:string;payload:PdfPayload};
export type PdfRecipe={schemaVersion:1;renderer:string;mapping:string;font:string;template:string|null;lock:string;node:string;layout:'pdf-layout.v1'|'file-annotations.v1'};
export type PdfManifest={schemaVersion:1;sha256:string;bytes:number;pages:number;snapshotHash:string;recipeHash:string;recipe:PdfRecipe;createdAt:string};
export type PdfExportRecord={snapshot:PdfSnapshot;recipe:PdfRecipe;status:'pending'|'ready'|'failed';manifest:PdfManifest|null;failure:string|null};
export const pdfInvalid=(message='Die PDF-Auswahl ist ungültig.')=>new Fault(422,'PDF_INPUT_INVALID',message);
export function pdfRequest(value:unknown):PdfExportRequest{
 if(!value||typeof value!=='object'||Array.isArray(value))throw pdfInvalid();const r=value as PdfExportRequest;
 if(Object.keys(r).filter(k=>!['additionalSignatures','historicalSupplement','includeLetterhead'].includes(k)).sort().join(',')!=='caseId,caseRevision,exportId,signature,source,templateId,values'||!uuidPattern.test(r.exportId)||!uuidPattern.test(r.caseId)||!Number.isSafeInteger(r.caseRevision)||r.caseRevision<0||r.caseRevision>2147483647||typeof r.templateId!=='string'||!/^[a-z0-9_]{1,100}$/.test(r.templateId))throw pdfInvalid();
 if(!r.source||typeof r.source!=='object'||Array.isArray(r.source))throw pdfInvalid();const s=r.source,keys=Object.keys(s).sort().join(',');
 if(s.kind==='manual'||s.kind==='report'?keys!=='kind':s.kind==='finance'?keys!=='id,kind,side'||!uuidPattern.test(s.id)||!['begin','end'].includes(s.side):s.kind==='archive'?keys!=='id,kind,revision'||!uuidPattern.test(s.id)||!Number.isSafeInteger(s.revision)||s.revision<0:true)throw pdfInvalid();
 if(!r.values||typeof r.values!=='object'||Array.isArray(r.values)||Object.keys(r.values).length>600)throw pdfInvalid();
 for(const [k,v] of Object.entries(r.values))if(!/^[\w.-]{1,120}$/.test(k)||['__proto__','constructor','prototype'].includes(k)||typeof v!=='boolean'&&(typeof v!=='string'||v.length>30000||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)))throw pdfInvalid();
 if(r.includeLetterhead!==undefined&&r.includeLetterhead!==true)throw pdfInvalid('Bitte die Briefkopfauswahl prüfen.');
 if(r.historicalSupplement!==undefined&&(r.historicalSupplement!==true||!['annual_assets_original_positions','annual_noassets_original_positions'].includes(r.templateId)||!['archive','report'].includes(r.source.kind)))throw pdfInvalid('Die historische Anlage ist ausschließlich für gespeicherte Jahresberichte vorgesehen.');
 pdfSignature(r.signature);if(r.additionalSignatures!==undefined){const extras=r.additionalSignatures;if(!extras||typeof extras!=='object'||Array.isArray(extras)||Object.keys(extras).length>4)throw pdfInvalid();for(const [key,value]of Object.entries(extras)){if(!/^[a-z][a-z0-9_]{0,49}$/.test(key)||['constructor','prototype','__proto__'].includes(key))throw pdfInvalid();pdfSignature(value);}}
 if(JSON.stringify(r).length>2000000)throw pdfInvalid('Der Formularstand ist zu groß.');return {...r,caseId:r.caseId.toLowerCase(),exportId:r.exportId.toLowerCase(),source:'id' in r.source?{...r.source,id:r.source.id.toLowerCase()}:r.source};
}
// One canonical encoding for hashes, JSONB round trips and deterministic replay.
export function pdfCanonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(pdfCanonical).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+pdfCanonical((value as Record<string,unknown>)[k])).join(',')+'}';
 return JSON.stringify(value);
}

export const assetInputFields={avi_court:'Betreuungsgericht',avi_file_number:'Aktenzeichen',avi_person:'Name der betreuten Person',avi_birth:'Geburtsdatum',avi_date:'Stichtag',avi_gifts:'Schenkungen: Ja / Nein / Nicht bekannt',avi_gift_details:'Angaben zu Schenkungen',avi_place:'Ort',avi_signed_date:'Unterschriftsdatum',avi_notes:'Ergänzende Angaben'};
export function pdfSignature(g:unknown):asserts g is PdfSignature{
 if(!g||typeof g!=='object')throw pdfInvalid();const s=g as PdfSignature;if(!s||typeof s!=='object'||Array.isArray(s)||!['blank','name','image'].includes(s.mode)||Object.keys(s).sort().join(',')!==(s.mode==='blank'?'mode':'mode,value'))throw pdfInvalid();
 if(s.mode==='name'&&(typeof s.value!=='string'||!s.value.trim()||s.value.length>200))throw pdfInvalid();
 if(s.mode==='image'&&(typeof s.value!=='string'||s.value.length>350000||!/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(s.value)))throw pdfInvalid('Bitte eine PNG- oder JPEG-Unterschrift bis 256 KB wählen.');
}
