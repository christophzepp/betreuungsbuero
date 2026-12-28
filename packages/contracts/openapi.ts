import {integrationSchemas,integrationPaths} from './integration-api.ts';
import {identityRoutes,identitySchemas,identityPaths} from './identity-api.ts';
import {officeRoutes,officeSchemas,officePaths} from './office-api.ts';
import {pdfRoutes,pdfSchemas,pdfPaths} from './pdf-api.ts';
import {fileRoutes,fileSchemas,filePaths} from './file-api.ts';
import {communicationRoutes,communicationSchemas,communicationPaths} from './communication-api.ts';
import {schedulingRoutes,schedulingSchemas,schedulingPaths} from './scheduling-api.ts';
import {financeRoutes,financeSchemas,financePaths} from './finance-api.ts';
import {careRoutes,careSchemas,carePaths} from './care-api.ts';
import { caseRoutes, caseSchemas, casePaths } from './case-api.ts';
import { documentRoutes, documentSchemas, documentPaths } from './document-api.ts';
import { schemas, targetOptions } from './definitions.ts';
import { errorStatuses } from './errors.ts';
import type { Schema } from './schema.ts';
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const string = { type: 'string' }, boolean = { type: 'boolean' };
const object = (properties: Record<string, Schema>, required = Object.keys(properties)): Schema => ({ type: 'object', additionalProperties: false, properties, required });
const receipt = { mutationId: ref('Uuid'), caseId: ref('Uuid'), status: { const: 'committed' }, revision: ref('Revision'), committedAt: ref('Instant'), followUp: object({ jobId: ref('Uuid'), status: { const: 'pending' } }) };
const receiptRequired = Object.keys(receipt).filter(key => key !== 'followUp');
const noteView = object({ caseId: ref('Uuid'), title: string, note: string, revision: ref('Revision'), canWrite: boolean });
const reportSnapshot = object({ schemaVersion: { const: 1 }, exportId: ref('Uuid'), caseId: ref('Uuid'), title: string, caseRevision: ref('Revision'), targetLabel: string,
  author: string, capturedAt: ref('Instant'), target: { enum: targetOptions.map(([key]) => key) }, from: ref('Day'), to: ref('Day'), selectionVersion: { enum: ['documentation-selection.v1','documentation-selection.v2'] },
  entries: { type: 'array', items: object({ entryId: ref('Uuid'), revision: ref('Revision'), date: ref('Day'), text: string }) },
  considered: { type: 'array', items: object({ entryId: ref('Uuid'), revision: ref('Revision') }) } });
const responses = {
  NoteView: noteView, Receipt: object(receipt, receiptRequired), DocumentationReceipt: object({ ...receipt, entryId: ref('Uuid'), operation: { const: 'documentation.edit.v1' } }, [...receiptRequired, 'entryId', 'operation']),
  DocumentationView: object({ caseId: ref('Uuid'), entryId: ref('Uuid'), title: string, revision: ref('Revision'), canWrite: boolean, fields: ref('DocumentationFields'), reportSummary: string, date: string, actor: string, attachmentCount: { type: 'integer', minimum: 0 } }),
  Error: object({ code: { type: 'string', enum: Object.keys(errorStatuses) }, message: string, retryable: boolean, retryAction: { enum: ['edit','authenticate','blocked','conflict','resolve','wait'] }, traceId: string, current: noteView, conflict: ref('RevisionConflict') }, ['code', 'message', 'retryable', 'traceId']),
  RevisionConflict: { oneOf: [
    object({ schemaVersion: { const: 1 }, expectedRevision: ref('Revision'), resource: object({ operation: { const: 'health.note.v1' }, caseId: ref('Uuid') }), current: ref('NoteView') }),
    object({ schemaVersion: { const: 1 }, expectedRevision: ref('Revision'), resource: object({ operation: { const: 'documentation.edit.v1' }, caseId: ref('Uuid'), entryId: ref('Uuid') }), current: ref('DocumentationView') }),
  ] },
  FollowUp: object({ jobId: ref('Uuid'), kind: { const: 'case-folder' }, status: { enum: ['pending','running','retrying','completed','failed'] }, attempts: { type: 'integer', minimum: 0, maximum: 5 }, errorCode: { type: ['string','null'] }, nextAttemptAt: { type: ['string','null'] } }),
  MutationStatus: object({ schemaVersion: { const: 1 }, receipt: ref('Receipt'), followUp: ref('FollowUp') }),
  DocumentationStatus: object({ schemaVersion: { const: 1 }, receipt: ref('DocumentationReceipt'), followUp: ref('FollowUp') }),
  ReportSnapshot: reportSnapshot,
  ReportRecord: object({ snapshot: ref('ReportSnapshot'), status: { enum: ['pending', 'ready', 'failed'] }, manifest: { type: ['object', 'null'], additionalProperties: true, description: 'Renderer provenance manifest; schemaVersion=1 when present.' }, failure: { type: ['string', 'null'] } }),
  EventPage: object({schemaVersion:{const:1},cursor:{type:'string',pattern:'^[0-9]+$'},reset:boolean,events:{type:'array',maxItems:100,items:object({cursor:string,type:string,revision:ref('Revision')})}}),
  OfflineSession: object({ actor: string, installationId: ref('Uuid'), csrf: string, draftRecoveryAllowed: boolean }),
};
const parameter = (name: string, location: string, schema: Schema) => ({ name, in: location, required: true, schema });
const json = (schema: Schema) => ({ 'application/json': { schema } });
const failureResponses = Object.fromEntries([...new Set(Object.values(errorStatuses))].map(status => [status, { description: Object.entries(errorStatuses).filter(([, n]) => n === status).map(([code]) => code).join(', '), content: json(ref('Error')) }]));
const headers = [parameter('Origin', 'header', string), parameter('X-CSRF-Token', 'header', string), parameter('If-Match', 'header', { type: 'string', pattern: '^"[1-9][0-9]*"$' }), parameter('Idempotency-Key', 'header', ref('Uuid'))];
const paths: Record<string, unknown> = {};
const coreApiRoutes = [
  {path:'api/v2/cases/:caseId/events',file:'routes/events.ts',read:'EventPage',id:'caseEvents'},
  { path: 'api/v2/cases/:caseId/mutations/:mutationId/status', file: 'routes/mutation-status.ts', read: 'MutationStatus', id: 'mutationStatus' },
  { path: 'api/v2/cases/:caseId/documentation/:entryId/mutations/:mutationId/status', file: 'routes/documentation-status.ts', read: 'DocumentationStatus', id: 'documentationStatus' },
  { path: 'api/v2/cases/:caseId/health/note', file: 'routes/note-api.ts', read: 'NoteView', write: 'NotePatch', receipt: 'Receipt', id: 'healthNote' },
  { path: 'api/v2/cases/:caseId/mutations/:mutationId', file: 'routes/receipt-api.ts', read: 'Receipt', id: 'noteReceipt' },
  { path: 'api/v2/cases/:caseId/documentation/:entryId', file: 'routes/documentation-api.ts', read: 'DocumentationView', write: 'DocumentationPatch', receipt: 'DocumentationReceipt', id: 'documentation' },
  { path: 'api/v2/cases/:caseId/documentation/:entryId/mutations/:mutationId', file: 'routes/documentation-receipt.ts', read: 'DocumentationReceipt', id: 'documentationReceipt' },
  { path: 'api/v2/cases/:caseId/exports/:exportId/:format', file: 'routes/report-download.ts', read: 'ReportRecord', id: 'reportDownload' },
] as const;
export const apiRoutes = [...identityRoutes,...officeRoutes,...pdfRoutes,...fileRoutes,...coreApiRoutes,...documentRoutes,...caseRoutes,...communicationRoutes,...schedulingRoutes,...financeRoutes,...careRoutes];
for (const route of coreApiRoutes) {
  const url = '/' + route.path.replace(/:([A-Za-z]+)/g, '{$1}');
  const parameters = [...route.path.matchAll(/:([A-Za-z]+)/g)].map(([, name]) => parameter(name, 'path', name === 'format' ? { enum: ['pdf', 'manifest'] } : ref('Uuid')));
  if(route.id==='caseEvents')parameters.push({...parameter('cursor','query',string),required:false} as typeof parameters[number],{...parameter('Last-Event-ID','header',string),required:false} as typeof parameters[number]);
  paths[url] = { parameters, get: { operationId: route.id + 'Read', responses: { ...failureResponses, 200: { description: 'Authorized current record; export format chooses PDF or provenance JSON.', content: { ...json(ref(route.read)), ...(route.id === 'caseEvents' ? {'text/event-stream':{schema:string}} : {}), ...(route.id === 'reportDownload' ? { 'application/pdf': {} } : {}) } } } },
    ...('write' in route ? { patch: { operationId: route.id + 'Change', parameters: headers, requestBody: { required: true, content: json(ref(route.write)) },
      responses: { ...failureResponses, 200: { description: 'Durably committed receipt; identical replay returns this receipt.', content: json(ref(route.receipt)) } } } } : {}) };
}
paths['/api/v2/offline-session'] = { get: { operationId: 'offlineIdentity', responses: { 200: { description: 'Authenticated installation identity and CSRF token.', content: json(ref('OfflineSession')) }, 401: { description: 'No session.', content: json(object({ code: { const: 'AUTH_REQUIRED' } })) } } } };
// Native forms are adapters to the same commands, with strict duplicate scalar checks.
const formSchemas: Record<string, Schema> = {
  health: object({ csrf: string, mutationId: ref('Uuid'), revision: { type: 'string', pattern: '^[1-9][0-9]*$(?![\\s\\S])' }, note: (schemas.NotePatch.properties as Record<string, Schema>).changes }),
  documentation: object({ csrf: string, mutationId: ref('Uuid'), revision: { type: 'string', pattern: '^[1-9][0-9]*$(?![\\s\\S])' }, ...(schemas.DocumentationFields.properties as Record<string, Schema>), reportRelevant: { const: 'yes' } }, ['csrf', 'mutationId', 'revision', 'freeDetail', 'note']),
  reports: object({ csrf: string, exportId: ref('Uuid'), target: { enum: targetOptions.map(([key]) => key) }, from: ref('Day'), to: ref('Day') }),
};
(formSchemas.health.properties as Record<string, Schema>).note = ((schemas.NotePatch.properties as Record<string, Schema>).changes.properties as Record<string, Schema>).note;
for (const [path, kind] of [['/faelle/{caseId}/gesundheit', 'health'], ['/faelle/{caseId}/dokumentation/{entryId}', 'documentation'], ['/faelle/{caseId}/auszuege', 'reports']]) {
  paths[path] = { parameters: [...path.matchAll(/\{([A-Za-z]+)\}/g)].map(([, name]) => parameter(name, 'path', ref('Uuid'))),
    post: { operationId: `${kind}Form`, parameters: [parameter('Origin', 'header', string)], requestBody: { required: true, content: { 'application/x-www-form-urlencoded': { schema: formSchemas[kind], encoding: kind === 'documentation' ? { topicCodes: { style: 'form', explode: true }, reportTargets: { style: 'form', explode: true } } : {} } },
      description: 'Scalars occur exactly once; absent checkbox=false, absent lists=[]; repeated list keys allowed. Same application commands as JSON. Draft is retained on failure.' },
      responses: { 303: { description: 'Committed change or reserved export; Location points to confirmation.', headers: { Location: { required: true, schema: string } } }, default: { description: 'HTML with visible error and retained draft.', content: { 'text/html': { schema: string } } } } } };
}
Object.assign(paths,integrationPaths(failureResponses),identityPaths(failureResponses),officePaths(failureResponses),pdfPaths(failureResponses),filePaths(failureResponses),documentPaths(failureResponses),casePaths(failureResponses),carePaths(failureResponses),communicationPaths(failureResponses),schedulingPaths(failureResponses),financePaths(failureResponses));
export const openapi = { openapi: '3.1.1', info: { title: 'Betreuungsbüro modular server contracts', version: '1.29.0',
  description: 'Implemented AP-03/AP-06/AP-07/AP-08/AP-09/AP-11/AP-14 routes. Not a claim that all v0.7 routes migrated. Authentication is injected; production setup belongs to AP-22. Unknown command fields and duplicate JSON keys are rejected. Schema version 1 retains existing wire shapes.' },
  security: [{ session: [] }], components: { securitySchemes: { integrationBearer:{type:'http',scheme:'bearer',description:'Opaque AP23 access: channel, scopes, explicit case/office/origin limits and maximum 90 days; current identity and resource rights still apply.'},session: { type: 'apiKey', in: 'cookie', name: '__Host-bb_session', description: 'AP22 opaque installed session: Secure, HttpOnly, SameSite=Strict, host-bound; 8 h absolute and 30 min idle. Native /anmelden uses a signed login challenge. Synthetic test adapters are excluded from the runtime.' } }, schemas: { ...integrationSchemas,...identitySchemas,...officeSchemas, ...schemas, ...responses, ...documentSchemas, ...caseSchemas,...careSchemas,...pdfSchemas,...fileSchemas,...communicationSchemas,...schedulingSchemas,...financeSchemas } }, paths };
