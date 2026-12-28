import {uuidPattern} from '@betreuungsbuero/contracts/values';
export class OfflineError extends Error {
  constructor(public code: string, message: string) { super(message); }
}
export type Scope = { lease?:[string,number]; origin: string; installationId: string; actor: string; deviceId: string; mode: 'poc' | 'form-draft' };
export type Envelope = { format: 1|2; vaultId: string; generation: number; scope: Scope;
  kdf: 'PBKDF2-SHA256'; iterations: 600000; salt: string; iv: string; ciphertext: string };
export function requireValue(ok: unknown, message = 'Die Arbeitskopie hat ein ungültiges oder nicht unterstütztes Format.'): asserts ok {
  if (!ok) throw new OfflineError('INVALID_PACKAGE', message);
}
export function parseScope(value: unknown): Scope {
  const s = value as Scope;
  requireValue(s && typeof s === 'object' && ['actor,deviceId,installationId,mode,origin','actor,deviceId,installationId,lease,mode,origin'].includes(Object.keys(s).sort().join(',')));
  requireValue(typeof s.origin === 'string' && s.origin.length < 300 && new URL(s.origin).origin === s.origin);
  requireValue(uuidPattern.test(s.installationId) && uuidPattern.test(s.deviceId) && typeof s.actor === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s.actor) && ['poc', 'form-draft'].includes(s.mode));
  if(s.lease!==undefined)requireValue(Array.isArray(s.lease)&&s.lease.length===2&&typeof s.lease[0]==='string'&&Number.isFinite(Date.parse(s.lease[0]))&&Number.isSafeInteger(s.lease[1])&&s.lease[1]>0);
  return s;
}
