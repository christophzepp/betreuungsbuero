import {VaultRecovery,type RecoveryPorts} from './vault-recovery.ts';
import {parseFormDraft,type FormDraft} from './draft-state.ts';
import type {DraftSession} from './draft-transport.ts';
export type {RecoveryPorts} from './vault-recovery.ts';
export class DraftRecovery<W extends {target:object}=FormDraft> extends VaultRecovery<W>{
 constructor(origin:string,session:DraftSession,target:W['target'],ports?:RecoveryPorts,parse:(value:unknown)=>W=parseFormDraft as unknown as (value:unknown)=>W){super(origin,session,target,ports,parse);}
}
