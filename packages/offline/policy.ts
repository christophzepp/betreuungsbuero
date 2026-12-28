import {requireValue,type Scope} from './vault-model.ts';
export type OfflinePolicy={allowed:boolean;hours:number;revision:number;grantedUntil:string;reason:string};
export function offlineLease(session:{offlinePolicy?:OfflinePolicy}):Pick<Scope,'lease'>{const p=session.offlinePolicy;if(!p)return {};const remaining=Date.parse(p.grantedUntil)-Date.now();requireValue(p.allowed===true&&Number.isSafeInteger(p.revision)&&p.revision>0&&remaining>0&&remaining<=7776000000,p.reason||'Offlinefreigabe fehlt.');return {lease:[p.grantedUntil,p.revision]};}
export function leaseCurrent(scope:Scope){return !scope.lease||Date.now()<Date.parse(scope.lease[0]);}
export function requireOfflineEdit(scope:Scope){requireValue(leaseCurrent(scope),'Offlinefrist abgelaufen. Vorhandene Arbeit bleibt zum Übertragen und Retten erhalten.');}
