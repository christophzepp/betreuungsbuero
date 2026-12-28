import {createHash} from 'node:crypto';
import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {invalid} from '@betreuungsbuero/contracts/cases';
const name=(request:Request)=>new URL(request.url).protocol==='https:'?'__Host-bb-open-cases':'bb-open-cases';
const owner=(actor:string,installation:string)=>createHash('sha256').update(JSON.stringify([actor,installation])).digest('hex');
export function openCases(request:Request,actor:string,installation:string):string[]{
 try{const cookies=(request.headers.get('cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name(request)+'='));if(cookies.length!==1)return [];
  const raw=cookies[0].slice(name(request).length+1);if(raw.length>1500)return [];const v=JSON.parse(Buffer.from(raw,'base64url').toString());
  if(!Array.isArray(v)||v.length!==2||v[0]!==owner(actor,installation)||!Array.isArray(v[1])||v[1].length>12||v[1].some((id:unknown)=>typeof id!=='string'||!uuidPattern.test(id))||new Set(v[1]).size!==v[1].length)return [];return v[1];
 }catch{return [];}
}
export function changeOpenCases(current:string[],action:string,id:string){
 if(!['open','close','clear'].includes(action)||action!=='clear'&&!uuidPattern.test(id)||action==='clear'&&id)throw invalid();
 if(action==='clear')return [];const next=current.filter(v=>v!==id);if(action==='open'){if(next.length>=12)throw invalid();next.unshift(id);}return next;
}
export function openCasesCookie(request:Request,actor:string,installation:string,ids:string[]){
 return name(request)+'='+Buffer.from(JSON.stringify([owner(actor,installation),ids])).toString('base64url')+'; Path=/; HttpOnly; SameSite=Strict'+(new URL(request.url).protocol==='https:'?'; Secure':'');
}
