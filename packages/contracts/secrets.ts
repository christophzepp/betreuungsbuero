import {keys,scheduleText} from './scheduling.ts';
import {identityId,identityInvalid} from './identity.ts';
export const secretAreas=['ai','send','mail','maps','calendar','bank'] as const;
export type SecretArea=typeof secretAreas[number];
export type SecretMeta={editable:boolean;id:string;scope:'office'|'user';owner:string;area:SecretArea;label:string;revision:number;configured:boolean;fingerprint:string;testedAt:string|null;testState:'untested'|'valid'|'rejected'|'unavailable'};
export function secretMeta(input:unknown){keys(input,['id','scope','owner','area','label']);identityId(input.id);identityId(input.owner);if(!['office','user'].includes(String(input.scope))||!secretAreas.includes(input.area as SecretArea)||!scheduleText(input.label,200).trim())throw identityInvalid();return input as Pick<SecretMeta,'id'|'scope'|'owner'|'area'|'label'>;}
export type SecretEnvelope={version:1;keyId:string;iv:string;tag:string;data:string};
