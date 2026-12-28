import type { NoteView } from './note-view.ts';
import type { DocumentationView } from './documentation-view.ts';
export type RevisionConflict = { schemaVersion: 1; expectedRevision: number } & (
  { resource: { operation: 'health.note.v1'; caseId: string }; current: NoteView }
  | { resource: { operation: 'documentation.edit.v1'; caseId: string; entryId: string }; current: DocumentationView }
);
