import {careInvalid} from '@betreuungsbuero/contracts/care';
import type {CareImportMapping} from '@betreuungsbuero/contracts/care-import';
import {parseJson} from '@betreuungsbuero/contracts/json';
type Row=Record<string,unknown>;
const own=(v:object,k:string)=>Object.hasOwn(v,k);
function flag(v:unknown){if(v===true||v===1||v==='1')return true;if(v===false||v===0||v==='0')return false;throw careInvalid('Ein historisches Berechtigungsmerkmal ist ungeklärt.');}
function object(v:unknown):Row{if(!v||typeof v!=='object'||Array.isArray(v))throw careInvalid('Die historische Berechtigungsmatrix ist beschädigt.');return v as Row;}
export function careImportRights(users:Row[],access:Row[],cases:Row[],mapping:CareImportMapping){
 const managers:string[]=[],grants=new Map<string,{actor:string;write:boolean}[]>();
 if(users.length!==mapping.actors.length||new Set(users.map(u=>String(u.id))).size!==users.length)throw careInvalid('Nicht alle ursprünglichen Zugänge sind eindeutig zugeordnet.');
 const caseIds=new Set(cases.map(c=>String(c.id))),userIds=new Set(users.map(u=>String(u.id))),seen=new Set<string>();
 for(const a of access){const key=JSON.stringify([a.case_id,String(a.user_id)]);if(!caseIds.has(String(a.case_id))||!userIds.has(String(a.user_id))||!['read','write'].includes(String(a.level))||seen.has(key))throw careInvalid('Eine ursprüngliche Fallfreigabe ist ungeklärt.');seen.add(key);}
 for(const c of cases){if(c.owner_user_id!==null&&c.owner_user_id!==undefined&&!userIds.has(String(c.owner_user_id)))throw careInvalid('Eine ursprüngliche Eigentümerzuordnung fehlt.');grants.set(String(c.id),[]);}
 for(const u of users){const identity=mapping.actors.find(a=>a.legacyId===String(u.id));if(!identity)throw careInvalid('Eine ursprüngliche Benutzerkennung fehlt.');const admin=flag(u.is_admin??0),matrix=u.permissions_json?object(parseJson(String(u.permissions_json))):{};
  for(const mode of ['local','online'] as const){const allowed=flag(u[`allow_${mode}`]??(mode==='local'?1:0)),actor=identity[mode];if(allowed!==!!actor)throw careInvalid('Die Zuordnung muss die ursprüngliche lokale/Online-Zulassung erhalten.');if(!actor)continue;
   const branch=matrix[mode]===undefined?{}:object(matrix[mode]);
   const permission=(key:string,legacy:string|null,fallback:boolean)=>admin?true:own(branch,key)?flag(branch[key]):legacy&&u[legacy]!=null?flag(u[legacy]):fallback;
   const view=permission('viewCases','can_view_cases',true),edit=permission('editCases','can_edit_cases',true),all=permission('viewAllCases',null,false);
   if(view){
    const readPermissions=[['viewDocuments','can_view_documents'],['viewFinance','can_view_finance'],['docsAllCases',null],...['menuStammdaten','menuDocumentation','menuCaseFile','menuCaseFileHealth','menuCaseFileLivelihood','menuCaseFileHousing','menuCaseFileApprovals','menuCaseOrganization','menuCaseOrgCases','menuCaseOrgArchive','menuCaseOrgOverview','menuCaseOrgContactMonitor'].map(k=>[k,null])] as [string,string|null][];
    // Until AP22 supplies granular runtime capabilities, refuse a broader grant. Never drop a restriction.
    if(readPermissions.some(([key,column])=>!permission(key,column,true))||edit&&(!permission('editDocuments','can_edit_documents',true)||!permission('editFinance','can_edit_finance',true)))throw careInvalid('Die ursprünglichen bereichsbezogenen Einschränkungen benötigen einen passenden Rechteadapter; eine pauschale Fallfreigabe wäre zu weitgehend.');
   }
   if(view&&edit&&permission('caseManagement','allow_case_management',false))managers.push(actor);
   for(const c of cases){const share=access.find(a=>String(a.case_id)===String(c.id)&&String(a.user_id)===String(u.id)),owner=c.owner_user_id==null||String(c.owner_user_id)===String(u.id);
    if(view&&(admin||all||owner||share))grants.get(String(c.id))!.push({actor,write:edit&&(admin||owner||share?.level==='write')});
   }
  }
 }
 return {managers,grants};
}
