import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {requireValue} from '@betreuungsbuero/offline/vault-model';
import {isFileGeometry,type Point} from './file-mark-geometry.ts';
export type AnnotationTarget={kind:'file-annotation';scope:string;id:string;versionId:string};
export type AnnotationDraft={version:1;target:AnnotationTarget;annotationId:string;mutationId:string;revision:string;page:string;text:string;tool:string;color:string;coordinates:Record<'x'|'y'|'width'|'height',string>;dashed:boolean;points:Point[];signature:string;selection:string;dirty:boolean;pending:[string,string][]|null};
const tools=['rect','pin','freehand','frame','ellipse','triangle','line','arrow','arrow2','line2','signature'];
const keys=(v:object,w:string)=>Object.keys(v).sort().join(',')===w;
export function parseAnnotationDraft(value:unknown):AnnotationDraft{
 const d=value as AnnotationDraft;
 requireValue(d&&typeof d==='object'&&keys(d,'annotationId,color,coordinates,dashed,dirty,mutationId,page,pending,points,revision,selection,signature,target,text,tool,version')&&d.version===1,'Ungültige Markierungsrettung.');
 const t=d.target;requireValue(t&&keys(t,'id,kind,scope,versionId')&&t.kind==='file-annotation'&&(t.scope==='office'||uuidPattern.test(t.scope))&&uuidPattern.test(t.id)&&uuidPattern.test(t.versionId));
 requireValue(uuidPattern.test(d.annotationId)&&uuidPattern.test(d.mutationId)&&/^[1-9]\d{0,14}$/.test(d.revision)&&Number.isSafeInteger(Number(d.revision)));
 requireValue(typeof d.page==='string'&&d.page.length<=30&&typeof d.text==='string'&&d.text.length<=20000&&!d.text.includes('\0'));
 requireValue(tools.includes(d.tool)&&/^#[a-fA-F0-9]{6}$/.test(d.color)&&typeof d.dashed==='boolean'&&typeof d.dirty==='boolean'&&(d.selection===''||d.selection===d.annotationId));
 // Incomplete and temporarily invalid numeric fields must also be recoverable.
 requireValue(d.coordinates&&keys(d.coordinates,'height,width,x,y')&&Object.values(d.coordinates).every(v=>typeof v==='string'&&v.length<=100));
 requireValue(Array.isArray(d.points)&&d.points.length<=2048&&d.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=100)));
 requireValue(typeof d.signature==='string'&&(d.signature===''||isFileGeometry({type:'signature',x:0,y:0,width:10,height:10,color:d.color,dataUrl:d.signature})));
 requireValue(d.pending===null||Array.isArray(d.pending)&&d.pending.length===10&&d.pending.every(p=>Array.isArray(p)&&p.length===2&&p.every(s=>typeof s==='string')));
 if(d.pending){const p=Object.fromEntries(d.pending);requireValue(keys(p,'action,annotationId,geometry,id,mutationId,page,revision,scope,text,versionId')&&p.action==='annotation'&&p.scope===t.scope&&p.id===t.id&&p.versionId===t.versionId&&p.annotationId===d.annotationId&&p.mutationId===d.mutationId&&p.revision===d.revision&&p.page===d.page&&p.text===d.text&&p.geometry.length<=600000&&isFileGeometry(JSON.parse(p.geometry))&&/^[1-9]\d{0,5}$/.test(p.page)&&Number(p.page)<=100000&&d.dirty);}
 requireValue(new TextEncoder().encode(JSON.stringify(d)).length<=1500000,'Markierungsentwurf zu groß.');
 return structuredClone(d);
}
