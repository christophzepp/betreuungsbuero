import type {IdentityFieldHistory} from './identity-history.ts';
import type {PortableSettings} from './portable-settings.ts';import type {IdentityUser} from './identity.ts';
export type IdentityWorkbookUser=Pick<IdentityUser,'id'|'username'|'displayName'|'active'|'onlineAllowed'|'administrator'|'permissions'|'profile'|'revision'|'legacy'>;
export type IdentityWorkbook=({kind:'settings';revision:number;selection:PortableSettings}|{kind:'users';revision:number;users:IdentityWorkbookUser[]})&{history?:Record<string,IdentityFieldHistory[]>};
