import { Fault, uuidPattern } from '@betreuungsbuero/contracts';
export function actorId(actor: string | null): string {
  if (typeof actor !== 'string' || !actor.trim()) throw new Fault(401, 'AUTH_REQUIRED', 'Bitte erneut anmelden.');
  return actor;
}
export function resourceId(value: string): string {
  if (typeof value !== 'string' || value.length !== 36 || !uuidPattern.test(value)) throw new Fault(404, 'NOT_FOUND', 'Eintrag nicht gefunden.');
  return value;
}
// A repository must obtain this grant from its authoritative store, inside a write transaction.
// No client roles, cached grants or submitted canWrite flags are accepted.
export function requireCaseGrant(grant: { can_write: boolean } | undefined, write = false) {
  if (!grant) throw new Fault(404, 'NOT_FOUND', 'Eintrag nicht gefunden oder nicht freigegeben.');
  if (write && grant.can_write !== true) throw new Fault(403, 'WRITE_FORBIDDEN', 'Für diesen Fall fehlt das Schreibrecht.');
}
