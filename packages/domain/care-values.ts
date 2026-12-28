import type {CareValue} from '@betreuungsbuero/contracts/care';
export type Stored=Record<string,unknown>;
export function object(v:unknown):Stored {return v&&typeof v==='object'&&!Array.isArray(v)?v as Stored:{};}
export function at(v:unknown,path:string[]):unknown {for(const k of path)v=object(v)[k];return v;}
export function text(v:unknown){return typeof v==='string'?v:typeof v==='number'?String(v):'';}
export type Derived={section:string;entry:string;action:'add'|'change'|'remove';changes:Record<string,CareValue>;source:string};
