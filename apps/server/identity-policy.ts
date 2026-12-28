import {carePermissions,careAreaPermissions} from '@betreuungsbuero/contracts/care-permissions';
import {Fault} from '@betreuungsbuero/contracts';
import type {IdentityUser,Permission} from '@betreuungsbuero/contracts/identity';
// Server-side capabilities supplement the repositories' case and resource grants.
// Legacy menu switches remain restrictive even when a URL is entered directly.
export function identityAuthorize(user:IdentityUser,path:string,method:string,q=new URLSearchParams()){
 if(user.administrator)return;const needed:Permission[]=[],write=!['GET','HEAD','OPTIONS'].includes(method),need=(...keys:Permission[])=>needed.push(...keys);
 if(/^\/(faelle|api\/v2\/cases)(\/|$)/.test(path)||path==='/altfall'||path.startsWith('/betreuungsmonitor')){
  need('viewCases');if(write)need('editCases');
  if(/dokumentation|documentation/.test(path))need('menuDocumentation');
  if(/finanz|finance|bank|kontoauszug|ueberweisung|zahlungsauftraege|rechnungslegung/.test(path)){need('viewFinance');if(write)need('editFinance');}
  if(/documents|auszuege|exports|pdf-|vordrucke|editorversuch/.test(path)){need('viewDocuments');if(write)need('editDocuments');}
  if(/gesundheit|health/.test(path))need('menuCaseFileHealth');if(/verwalten|zustaendigkeit|assignments/.test(path))need('caseManagement');
 }
 const carePath=/^\/(?:faelle|api\/v2\/cases)\/[^/]+\/(?:betreuung|care)\/([^/]+)/.exec(path);
 if(carePath)need(...carePermissions(decodeURIComponent(carePath[1])));
 if(/\/(?:betreuungsstand|care-summary)$/.test(path))need(...(careAreaPermissions[q.get('area')??'gesundheit']??[]));
 if(path.startsWith('/betreuungsmonitor')||path==='/api/v2/care-dashboard')need(...careAreaPermissions[q.get('kind')==='overview'?'betreuungsuebersicht':'kontaktmonitor']);
 if(path==='/banking')need('viewBankData','viewFinance');
 if(path==='/start')need('viewCases');
 if(path==='/fall-anlegen')need('caseManagement');
 if(path==='/datei-arbeitsmappe'||/^\/(dateien|api\/v2\/files)(\/|$)/.test(path)){need('viewDocuments','menuFileExplorer');if(write)need('editDocuments');}
 if(/^\/(buero|api\/v2\/office)(\/|-|$)/.test(path)){need('menuOfficeOrganization');if(/invoice|verguetung|suggestions/.test(path))need('menuOfficeInvoices');else if(/trip|vehicle|rate/.test(path))need('menuOfficeMileage');else if(/qualification|prefill/.test(path))need('menuOfficeQualifications');else if(/budget|transaction|buero-bank/.test(path))need('menuOfficeFinance');}
 if(/^\/(kommunikation|api\/v2\/communication)(\/|$)/.test(path)){const kind=q.get('kind')??q.get('view')??'';if(/chat|ai/.test(path+' '+kind))need('useAi','menuAiCase');if(/mail/.test(path+' '+kind))need('menuEmail');if(/contact|address/.test(path+' '+kind))need('menuAddressbook');if(/send|dispatch/.test(path))need('sendMail');}
 if(path==='/organisation'||path.startsWith('/api/v2/scheduling')){const kind=q.get('kind');if(kind)need(kind==='event'?'menuCalendar':kind==='deadline'?'menuDeadlines':'menuTasks');else if(!['menuCalendar','menuTasks','menuDeadlines'].some(k=>user.permissions[k as Permission]))need('menuCalendar');}
 if(path==='/einstellungen'||path.startsWith('/api/v2/settings'))need('menuSettings');
 if(path==='/verwaltung'||path.startsWith('/api/v2/identity/admin'))throw new Fault(403,'WRITE_FORBIDDEN','Administration erforderlich.');
 if(path==='/portables-programm')need('menuSettings','useFieldService','menuAdminFieldService');
 if(path.startsWith('/aussendienst'))need('useFieldService','menuAdminFieldService');
 if(needed.some(k=>!user.permissions[k]))throw new Fault(403,'WRITE_FORBIDDEN','Die Freigabe für diesen Bereich fehlt.');
}
