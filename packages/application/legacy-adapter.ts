import { Fault } from '@betreuungsbuero/contracts';
import type { HealthNotes } from './health-note.ts';
import type { Documentation } from './documentation.ts';
// Explicit bridge for a migrated caller using the former payload shape. Never replaces the v0.7 router.
// Callers supply verified identity/revision/mutation context; no revision is invented for old clients.
export function legacyAdapters(notes: HealthNotes, documentation: Documentation) {
  return {
    async health(actor: string | null, identity: { caseId: string; mutationId: string; expectedRevision: number }, payload: unknown) {
      const p = payload as { patches?: { path: string; value: unknown }[] };
      if (!p || Object.keys(p).join(',') !== 'patches' || !Array.isArray(p.patches) || p.patches.length !== 1
        || Object.keys(p.patches[0] ?? {}).sort().join(',') !== 'path,value' || p.patches[0].path !== 'healthInfo.notes') {
        throw new Fault(422, 'AMBIGUOUS_INPUT', 'Die Änderung lässt sich keinem einzelnen freigegebenen Fachfeld zuordnen.');
      }
      return notes.change(actor, { schemaVersion: 1, ...identity, note: p.patches[0].value });
    },
    async documentation(actor: string | null, identity: { caseId: string; entryId: string; mutationId: string; expectedRevision: number }, payload: unknown) {
      // The old edit form's five explicit fields; attachments and unknown data stay in the repository.
      return documentation.change(actor, { schemaVersion: 1, ...identity, changes: payload });
    },
  };
}
