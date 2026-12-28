import type { documentationFields } from './definitions.ts';
import type { Value } from './schema.ts';
type DocumentationFields = Value<typeof documentationFields>;
export type DocumentationView = { caseId: string; entryId: string; title: string; revision: number; canWrite: boolean;
  fields: DocumentationFields; reportSummary: string; date: string; actor: string; attachmentCount: number };
