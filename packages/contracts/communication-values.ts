import {Fault} from './health-note.ts';
import {uuidPattern} from './values.ts';
export const communicationInvalid=(message='Kommunikationsangaben prüfen.')=>new Fault(422,'INVALID_INPUT',message);
export function commKeys(v:unknown,keys:string[],required=keys):asserts v is Record<string,any>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k))||required.some(k=>!Object.hasOwn(v,k)))throw communicationInvalid();}
export function commText(v:unknown,max=2000):string{if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\uD800-\uDFFF]/u.test(v))throw communicationInvalid();return v;}
export function commId(v:unknown):string{if(typeof v!=='string'||!uuidPattern.test(v))throw communicationInvalid();return v.toLowerCase();}
export function mailbox(v:unknown):string{const s=commText(v,254);if(!/^[^\s<>@,;:]+@[^\s<>@,;:]+\.[^\s<>@,;:]+$/.test(s))throw communicationInvalid('E-Mail-Adresse prüfen.');return s;}
