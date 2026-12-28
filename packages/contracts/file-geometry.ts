import {Fault} from './errors.ts';
export type FileBox={x:number;y:number;width:number;height:number;color:string};
export type FileGeometry=FileBox|{type:'pin';x:number;y:number;color:string}|{type:'path';points:[number,number][];color:string;dashed:boolean}|(FileBox&{type:'signature';dataUrl:string});
const fail=()=>{throw new Fault(422,'INVALID_INPUT','Position und Form der Anmerkung prüfen.');};
export function fileGeometry(value:unknown):FileGeometry{
 if(!value||typeof value!=='object'||Array.isArray(value))return fail();const g=value as Record<string,any>;
 const keys=g.type==='pin'?['type','x','y','color']:g.type==='path'?['type','points','color','dashed']:g.type==='signature'?['type','x','y','width','height','color','dataUrl']:['x','y','width','height','color'];
 if(Object.keys(g).sort().join()!==keys.sort().join()||typeof g.color!=='string'||!/^#[a-f0-9]{6}$/i.test(g.color))return fail();
 const coordinate=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
 if(g.type==='path'){if(typeof g.dashed!=='boolean'||!Array.isArray(g.points)||g.points.length<2||g.points.length>2048||g.points.some((p:unknown)=>!Array.isArray(p)||p.length!==2||!p.every(coordinate)))return fail();}
 else{if(!coordinate(g.x)||!coordinate(g.y))return fail();if(g.type!=='pin'&&(!coordinate(g.width)||!coordinate(g.height)||g.x+g.width>100.00001||g.y+g.height>100.00001))return fail();}
 if(g.type==='signature'){
  if(typeof g.dataUrl!=='string'||g.dataUrl.length>262166||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(g.dataUrl))return fail();
  let bytes:string;try{bytes=atob(g.dataUrl.slice(22));}catch{return fail();}
  const byte=(n:number)=>bytes.charCodeAt(n),uint=(n:number)=>byte(n)*16777216+byte(n+1)*65536+byte(n+2)*256+byte(n+3);
  if(bytes.length<45||bytes.length>196608||[137,80,78,71,13,10,26,10].some((v,i)=>byte(i)!==v)||uint(8)!==13||bytes.slice(12,16)!=='IHDR'||uint(16)<1||uint(16)>1024||uint(20)<1||uint(20)>1024)return fail();
 }
 return structuredClone(g) as FileGeometry;
}
export const isFileGeometry=(g:unknown):g is FileGeometry=>{try{fileGeometry(g);return true;}catch{return false;}};
