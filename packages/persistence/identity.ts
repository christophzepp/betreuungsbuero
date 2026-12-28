import {identityHistoryArguments,identityHistoryRows} from './identity-history.ts';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {emptyPermissions,blankProfile,type IdentityUser,type IdentitySession} from '@betreuungsbuero/contracts/identity';
import type {IdentityRepository} from '@betreuungsbuero/application/identity';
import {assertOccRole} from './occ.ts';
export function identityFault(e:unknown):unknown{const code=(e as {code?:string}).code;const map:Record<string,ConstructorParameters<typeof Fault>>={P0403:[403,'WRITE_FORBIDDEN','Die Berechtigung für diesen Vorgang fehlt.'],P0404:[404,'NOT_FOUND','Eintrag nicht verfügbar.'],P0412:[412,'REVISION_CONFLICT','Der Stand wurde geändert. Eingaben erhalten und aktuellen Stand vergleichen.'],P0418:[428,'PASSWORD_CHECK_REQUIRED','Passphrase prüfen.'],P0422:[422,'INVALID_INPUT','Angaben und Grenzen prüfen.'],P0490:[409,'IDENTITY_CONFLICT','Vorgang steht im Konflikt mit dem gespeicherten Stand.'],23505:[409,'IDENTITY_CONFLICT','Kennung oder Benutzername ist bereits vergeben.'],23503:[422,'INVALID_INPUT','Die referenzierte Person oder der Fall ist nicht vorhanden.']};return code&&map[code]?new Fault(...map[code]):e;}
export function identityUser(r:any):IdentityUser{return {id:r.id,username:r.username,displayName:r.display_name,active:r.active,onlineAllowed:r.online_allowed,administrator:r.administrator,permissions:{...emptyPermissions(),...r.permissions},profile:{...blankProfile(),...r.profile},revision:r.revision,passwordConfigured:r.password_configured,legacy:r.legacy};}
export function postgresIdentity(pool:Pool):IdentityRepository{
 const call=async(name:string,args:unknown[])=>{await assertOccRole(pool);try{return (await pool.query(`SELECT public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) value`,args)).rows[0].value;}catch(e){throw identityFault(e);}};
 return {
  fieldHistory:(a,id,b)=>call('poc_identity_field_history',identityHistoryArguments(a,id,b)).then(identityHistoryRows),attempt:(k,n)=>call('poc_identity_attempt',[k,n]),credentials:n=>call('poc_identity_credentials',[n]),createSession:(a,v,id,h,c)=>call('poc_identity_session_create',[a,v,id,h,c]),
  async session(h,touch=true){const s=await call('poc_identity_session',[h,touch]);return s?{...s,deviceId:null,user:identityUser(s.user)} as IdentitySession:null;},logout:h=>call('poc_identity_logout',[h]),
  async user(a){const u=await call('poc_identity_self',[a]);if(!u)throw new Fault(401,'AUTH_REQUIRED','Bitte anmelden.');return identityUser(u);},
  async admin(a){const p=await call('poc_identity_admin',[a]);return {...p,users:p.users.map(identityUser)};},change:(a,c)=>call('poc_identity_change',[a,c]),
  async receipt(a,id){const r=await call('poc_identity_receipt',[a,id]);if(!r)throw new Fault(404,'NOT_FOUND','Vorgang nicht gefunden.');return r;},
  password:(...args)=>call('poc_identity_password',args),device:(...args)=>call('poc_identity_device_register',args),deviceRead:(...args)=>call('poc_identity_device',args),
 };
}
