import { checkReceipt, parseWork, requireValue } from './model.ts';
import { revise } from './crypto.ts';
import type { Vault } from './crypto.ts';
import { commitVault } from './store.ts';
import { onlineSession } from './session.ts';
import { transmitMutation } from './mutation-client.ts';
// The command is durably frozen before any network write. Every retry uses that exact command.
export async function synchronize(vault: Vault, onStored: (value: Vault) => void): Promise<Vault> {
  requireValue(vault.work.phase === 'pending' || vault.work.phase === 'sending', 'Es liegt keine unbestätigte Änderung vor.');
  const session = await onlineSession();
  requireValue(session.actor === vault.envelope.scope.actor && session.installationId === vault.envelope.scope.installationId,
    'Angemeldeter Nutzer oder Installation passt nicht zur Arbeitskopie. Sie bleibt erhalten.');
  const resolveFirst = vault.work.phase === 'sending';
  if (vault.work.phase === 'pending') {
    const next = await revise(vault, parseWork({ ...vault.work, phase: 'sending' }));
    await commitVault(next.envelope, vault.envelope); vault = next; onStored(vault);
  }
  const command = vault.work.command!;
  const receipt = await transmitMutation({ url: `/api/v2/cases/${command.caseId}/health/note`, receiptUrl: `/api/v2/cases/${command.caseId}/mutations/${command.mutationId}`,
    mutationId: command.mutationId, expectedRevision: command.expectedRevision, csrf: session.csrf, resolveFirst,
    body: { schemaVersion: 1, changes: { note: command.note } }, accept: value => { checkReceipt(value, command); return value; } });
  const confirmed = await revise(vault, parseWork({ ...vault.work, phase: 'confirmed', receipt }));
  await commitVault(confirmed.envelope, vault.envelope);
  onStored(confirmed); return confirmed;
}
