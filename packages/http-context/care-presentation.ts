import {careSections,careAreas} from '@betreuungsbuero/contracts/care';
export function careBasicAreas(value:unknown):string[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.some(v=>typeof v!=='string'||!Object.hasOwn(careAreas,v))||new Set(value).size!==value.length)throw new Error('Invalid care presentation');return [...value];
}
export function basicCare(request:Request,areas:readonly string[]=[]){
 const url=new URL(request.url),match=/^\/faelle\/[^/]+\/betreuung\/([^/]+)(?:\/(?:verlauf|anlagen))?$/.exec(url.pathname),section=careSections.find(s=>s.id===match?.[1]);
 return !!section&&(areas.includes(section.area)||url.searchParams.get('view')==='basic');
}
