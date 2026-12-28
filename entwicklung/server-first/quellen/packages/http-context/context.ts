import type {OfficeBank} from '@betreuungsbuero/application/office-bank';
import type {Fints} from '@betreuungsbuero/application/fints-ports';
import type {Identity} from '@betreuungsbuero/application/identity';
import type {Settings} from '@betreuungsbuero/application/settings';
import type {Secrets} from '@betreuungsbuero/application/secrets';
import type {Office} from '@betreuungsbuero/application/office';
import type {PdfExports} from '@betreuungsbuero/application/pdf-exports';
import type {Files} from '@betreuungsbuero/application/files';
import type {Communication} from '@betreuungsbuero/application/communication';
import type {Scheduling} from '@betreuungsbuero/application/scheduling';
import type {Finance} from '@betreuungsbuero/application/finance';
import type {Care} from '@betreuungsbuero/application/care';
import type { Cases } from '@betreuungsbuero/application/cases';
import type { Shell } from '@betreuungsbuero/contracts/presentation';
import type {Events} from '@betreuungsbuero/application/events';
import type { Documents } from '@betreuungsbuero/application/documents';
import { createContext, RouterContextProvider } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import { retryAdvice } from '@betreuungsbuero/contracts/retry';
import type { HealthNotes } from '@betreuungsbuero/application/health-note';
import type { Documentation } from '@betreuungsbuero/application/documentation';
import type { Reports } from '@betreuungsbuero/application/reports';
export function reportsContext(ctx: AppContext) {
  if (!ctx.reports) throw new Fault(503, 'REPORTS_UNAVAILABLE', 'Der PDF-Versuch ist hier nicht eingerichtet.');
  return ctx.reports;
}
// Controls navigation only. The explorer checks its own grants and case access on every request.
export function caseCopySearchAllowed(actor:string|null,u:Pick<import('@betreuungsbuero/contracts/identity').IdentityUser,
  'id'|'active'|'onlineAllowed'|'administrator'|'permissions'>){
 return !!actor&&actor===u.id&&u.active&&u.onlineAllowed&&
  (u.administrator||u.permissions.viewCases&&u.permissions.viewDocuments&&u.permissions.menuFileExplorer);
}
export type AppContext = { allowCaseCopySearch?:boolean; banking?:import('@betreuungsbuero/application/banking-center').BankingCenter; officeBank?:OfficeBank; fints?:Fints; devicePolicy?:()=>Promise<Awaited<ReturnType<Settings['offline']>>>;identity?:Identity;settings?:Settings;secrets?:Secrets; office?:Office; pdf?:PdfExports; files?:Files; communication?:Communication; scheduling?:Scheduling; finance?:Finance; careBasicAreas?:string[]; care?:Care; cases?: Cases; installationId?: string; shell?: Shell; events?:Events; currentActor?:()=>string|null|Promise<string|null>; documents?: Documents; reports?: Reports; notes: HealthNotes; documentation?: Documentation; actor: string | null; csrf: string; traceId: string; origin: string; closeUnreadBody: () => void };
export function documentationContext(ctx: AppContext) {
  if (!ctx.documentation) throw new Fault(503, 'DOCUMENTATION_UNAVAILABLE', 'Der Dokumentationsversuch ist hier nicht eingerichtet.');
  return ctx.documentation;
}
const key = createContext<AppContext>();
export function createAppContext(value: AppContext) {
  const provider = new RouterContextProvider(); provider.set(key, value); return provider;
}
export function appContext(value: Pick<RouterContextProvider, 'get'>) { return value.get(key); }
export function publicFailure(error: unknown, ctx: AppContext) {
  ctx.closeUnreadBody();
  const fault = error instanceof Fault ? error : new Fault(503, 'RESULT_UNCONFIRMED', 'Der Vorgang ist nicht bestätigt. Bitte den Stand prüfen; dieselbe Vorgangskennung beibehalten.');
  const retry = retryAdvice(fault.status);
  return { status: fault.status, body: { code: fault.code, message: fault.message, retryable: retry.retryable, retryAction: retry.action, traceId: ctx.traceId, current: fault.current, conflict: fault.conflict } };
}
export function verifyWrite(request: Request, ctx: AppContext, csrf: unknown) {
  if (!ctx.actor) throw new Fault(401, 'AUTH_REQUIRED', 'Bitte erneut anmelden.');
  if (request.headers.get('origin') !== ctx.origin || typeof csrf !== 'string' || !csrf || csrf !== ctx.csrf) {
    throw new Fault(403, 'CSRF_REJECTED', 'Die Anfrage konnte nicht bestätigt werden. Bitte die Seite neu öffnen.');
  }
}
export async function readBody(request: Request, maxBytes = 65536): Promise<string> {
  if (Number(request.headers.get('content-length')) > maxBytes) throw new Fault(413, 'BODY_TOO_LARGE', 'Die Anfrage ist zu groß.');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Fault(413, 'BODY_TOO_LARGE', 'Die Anfrage ist zu groß.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}

export function documentsContext(ctx: AppContext) { if (!ctx.documents) throw new Fault(503, 'DOCUMENTS_UNAVAILABLE', 'Der Dokumentspeicher ist hier nicht eingerichtet.'); return ctx.documents; }

export function casesContext(ctx: AppContext) { if (!ctx.cases) throw new Fault(503, 'CASES_UNAVAILABLE', 'Die Fallverwaltung ist hier noch nicht eingerichtet.'); return ctx.cases; }

export function careContext(ctx:AppContext){if(!ctx.care)throw new Fault(503,'CARE_UNAVAILABLE','Die Betreuungsbereiche sind hier noch nicht eingerichtet.');return ctx.care;}

export function financeContext(ctx:AppContext):Finance{if(!ctx.finance)throw new Fault(503,'FINANCE_UNAVAILABLE','Fallfinanzen sind hier nicht eingerichtet.');return ctx.finance;}

export function schedulingContext(ctx:AppContext):Scheduling{if(!ctx.scheduling)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Der Organisationsbereich ist nicht eingerichtet.');return ctx.scheduling;}

export function communicationContext(ctx:AppContext):Communication{if(!ctx.communication)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Kommunikation ist hier nicht eingerichtet.');return ctx.communication;}

export function filesContext(ctx:AppContext):Files{if(!ctx.files)throw new Fault(503,'DOCUMENTS_UNAVAILABLE','Dateiverwaltung nicht eingerichtet.');return ctx.files;}

export function pdfContext(ctx:AppContext):PdfExports{if(!ctx.pdf)throw new Fault(503,'PDF_UNAVAILABLE','PDF-Ausgaben sind hier nicht eingerichtet.');return ctx.pdf;}

export function officeContext(ctx:AppContext):Office{if(!ctx.office)throw new Fault(503,'FINANCE_UNAVAILABLE','Büroverwaltung nicht eingerichtet.');return ctx.office;}

export async function officeToday(ctx:AppContext,now=new Date()){const zone=ctx.settings&&ctx.actor?(await ctx.settings.read(ctx.actor)).timeZone:'UTC';return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
