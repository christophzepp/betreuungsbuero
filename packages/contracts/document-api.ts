import { uploadSpec } from './documents.ts';
import type { Schema } from './schema.ts';
const base = 'api/v2/cases/:caseId/documents/:documentId/versions/:versionId';
export const documentRoutes = [
  { path: base, file: 'routes/document-version.ts' },
  { path: base + '/finalize', file: 'routes/document-finalize.ts' },
  { path: base + '/:format', file: 'routes/document-content.ts' },
] as const;
const ref = (name: string) => ({ $ref: '#/components/schemas/' + name });
const object = (properties: Record<string, Schema>, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });
export const documentSchemas = {
  UploadSpec: uploadSpec.schema,
  BlobManifest: object({ schemaVersion: { const: 1 }, storageKey: { type: 'string' }, sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' }, bytes: { type: 'integer', minimum: 1 }, mediaType: { type: 'string' } }),
  DocumentReceipt: object({ mutationId: ref('Uuid'),caseId: ref('Uuid'),documentId: ref('Uuid'),versionId: ref('Uuid'),operation: { const: 'document.finalize.v1' },status: { const: 'committed' },revision: ref('Revision'),committedAt: ref('Instant'),sha256: { type: 'string' },followUp: object({ jobId: ref('Uuid'),status: { const: 'pending' } }) }),
  DocumentVersion: object({ caseId: ref('Uuid'),documentId: ref('Uuid'),versionId: ref('Uuid'),spec: ref('UploadSpec'),state: { enum: ['staged','available','blocked'] },manifest: { anyOf: [ref('BlobManifest'),{ type: 'null' }] },receipt: { anyOf: [ref('DocumentReceipt'),{ type: 'null' }] },errorCode: { type: ['string','null'] } }),
};
export function documentPaths(failures: Record<string, unknown>) {
  const path = '/' + base.replace(/:([A-Za-z]+)/g,'{$1}');
  const parameters = ['caseId','documentId','versionId'].map(name => ({ name, in: 'path', required: true, schema: ref('Uuid') }));
  const writeHeaders = ['Origin','X-CSRF-Token'].map(name => ({ name,in: 'header',required: true,schema: { type: 'string' } }));
  const response = (name: string) => ({ ...failures,200: { description: 'Durable state; reserved/staged is not yet available. Version ID is the immutable idempotency key.', content: { 'application/json': { schema: ref(name) } } } });
  return {
    [path]: { parameters,
      get: { operationId: 'documentVersionRead',responses: response('DocumentVersion') },
      post: { operationId: 'documentReserve',parameters: writeHeaders,requestBody: { required: true,content: { 'application/json': { schema: ref('UploadSpec') } },description: 'At most 4096 bytes. Explicit null predecessor creates a new document; replacements require the current version UUID.' },responses: response('DocumentVersion') },
      put: { operationId: 'documentUpload',parameters: writeHeaders,requestBody: { required: true,content: { 'application/octet-stream': { schema: { type: 'string',format: 'binary' } } },description: 'Raw stream, never Base64 JSON; exact reserved size and SHA-256, at most 1 GiB. Identical retry keeps the same version ID.' },responses: response('DocumentVersion') } },
    [path+'/finalize']: { parameters,post: { operationId: 'documentFinalize',parameters: writeHeaders,responses: response('DocumentReceipt'),description: 'Empty body. File and directory synced before atomic version, receipt, audit and outbox commit. Original receipt on replay.' } },
    [path+'/{format}']: { parameters: [...parameters,{ name: 'format',in: 'path',required: true,schema: { enum: ['content','preview','manifest'] } }],get: { operationId: 'documentContent',responses: { ...failures,200: { description: 'Attachment bytes, isolated escaped text preview, or restore metadata. Active PDF/HTML/image content is never embedded in the application.',content: { 'application/octet-stream': {},'text/html': { schema: { type: 'string' } },'application/json': { schema: ref('DocumentVersion') } } } } } },
  };
}
