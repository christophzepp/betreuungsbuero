import type { Receipt } from './health-note.ts';
export type FollowUp = { jobId: string; kind: 'case-folder'; status: 'pending' | 'running' | 'retrying' | 'completed' | 'failed';
  attempts: number; errorCode: string | null; nextAttemptAt: string | null };
export type MutationStatus<R extends Receipt = Receipt> = { schemaVersion: 1; receipt: R; followUp: FollowUp };
// No expiry is enabled until supported offline/retry periods and migration windows are fixed.
export const mutationRetention = { version: 1, receipts: 'retain', outbox: 'retain', automaticDeletion: false,
  reason: 'Preserve replay identity, unresolved work and rollback references.' } as const;
