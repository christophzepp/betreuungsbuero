import {fileId,fileScope,fileObject,fileInvalid} from './files.ts';
export type ExplorerSettings={layout:'list'|'tiles';sort:'id'|'name'|'date'|'size'|'pages';direction:'asc'|'desc'};
export type ExplorerState={revision:number;settings:ExplorerSettings};
export type ExplorerCommand={scope:string;mutationId:string;expectedRevision:number;action:'settings'|'favorite'|'recent'|'clearRecent';settings?:ExplorerSettings;id?:string;favorite?:boolean};
export type ExplorerReceipt={scope:string;mutationId:string;revision:number;committedAt:string};
export const defaultExplorer=():ExplorerSettings=>({layout:'list',sort:'id',direction:'asc'});
export function explorerSettings(raw:unknown):ExplorerSettings{const v=fileObject(raw);if(Object.keys(v).sort().join()!=='direction,layout,sort'||!['list','tiles'].includes(v.layout)||!['id','name','date','size','pages'].includes(v.sort)||!['asc','desc'].includes(v.direction))throw fileInvalid('Ansicht und Sortierung prüfen.');return {layout:v.layout,sort:v.sort,direction:v.direction};}
export function explorerCommand(raw:unknown):ExplorerCommand{
 const c=fileObject(raw),extra:Record<string,string[]>={settings:['settings'],favorite:['id','favorite'],recent:['id'],clearRecent:[]};
 if(!Object.hasOwn(extra,c.action)||Object.keys(c).sort().join()!==['scope','mutationId','expectedRevision','action',...extra[c.action]].sort().join()||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=2147483647)throw fileInvalid();
 const result={...c,scope:fileScope(c.scope),mutationId:fileId(c.mutationId)} as ExplorerCommand;
 if(c.action==='settings')result.settings=explorerSettings(c.settings);if('id' in c)result.id=fileId(c.id);if(c.action==='favorite'&&typeof c.favorite!=='boolean')throw fileInvalid();return result;
}
