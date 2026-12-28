import { OfflineError, parseScope, requireValue } from './vault-model.ts';
import type { Envelope, Scope } from './vault-model.ts';
import { uuidPattern } from '@betreuungsbuero/contracts/values';
export const maxEnvelopeBytes = 4 * 1024 * 1024 + 4096;
const encoder = new TextEncoder();
function b64(bytes: Uint8Array) {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 32768) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32768)));
  return btoa(chunks.join(''));
}
function bytes(text: string, size?: number) {
  requireValue(typeof text === 'string' && text.length <= maxEnvelopeBytes - 4096 && /^[A-Za-z0-9+/]*={0,2}$/.test(text));
  const decoded = Uint8Array.from(atob(text), c => c.charCodeAt(0));
  requireValue(b64(decoded) === text && (size === undefined || decoded.length === size));
  return decoded;
}
export function parseEnvelope(value: unknown): Envelope {
  const e = value as Envelope;
  requireValue(e && typeof e === 'object' && Object.keys(e).sort().join(',') === 'ciphertext,format,generation,iterations,iv,kdf,salt,scope,vaultId');
  requireValue([1,2].includes(e.format) && uuidPattern.test(e.vaultId) && Number.isSafeInteger(e.generation) && e.generation >= 1);
  requireValue(e.kdf === 'PBKDF2-SHA256' && e.iterations === 600000);
  parseScope(e.scope); requireValue(e.format===2?!!e.scope.lease:e.scope.lease===undefined); bytes(e.salt, 16); bytes(e.iv, 12); requireValue(bytes(e.ciphertext).length >= 16);
  return e;
}
function aad(e: Omit<Envelope, 'ciphertext' | 'iv'>) {
  const { origin, installationId, actor, deviceId, mode } = e.scope;
  return encoder.encode(JSON.stringify([e.format, e.vaultId, e.generation, origin, installationId, actor, deviceId, mode, e.kdf, e.iterations, e.salt,...(e.format===2?e.scope.lease!:[])]));
}
async function derive(password: string, salt: string) {
  requireValue(password.length >= 12 && password.length <= 256, 'Bitte eine Passphrase mit 12 bis 256 Zeichen verwenden.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes(salt, 16), iterations: 600000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal<T = unknown>(work: T, key: CryptoKey, previous: Omit<Envelope, 'ciphertext' | 'iv'>, validate: (value: unknown) => T): Promise<Envelope> {
  validate(work);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(previous), tagLength: 128 }, key, encoder.encode(JSON.stringify(work)));
  return parseEnvelope({ ...previous, iv: b64(iv), ciphertext: b64(new Uint8Array(data)) });
}
export async function createVault<T = unknown>(work: T, scope: Scope, password: string, validate: (value: unknown) => T) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16))), key = await derive(password, salt);
  const envelope = await seal(work, key, { format: scope.lease?2:1, vaultId: crypto.randomUUID(), generation: 1, scope: parseScope(scope), kdf: 'PBKDF2-SHA256', iterations: 600000, salt }, validate);
  return { key, envelope, work };
}
export async function openVault<T = unknown>(value: unknown, password: string, origin: string, validate: (value: unknown) => T) {
  const envelope = parseEnvelope(value);
  requireValue(envelope.scope.origin === origin, 'Diese Arbeitskopie gehört zu einer anderen Serveradresse.');
  const key = await derive(password, envelope.salt);
  let plain: ArrayBuffer;
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(envelope.iv, 12), additionalData: aad(envelope), tagLength: 128 }, key, bytes(envelope.ciphertext)); }
  catch { throw new OfflineError('UNLOCK_FAILED', 'Passphrase falsch oder Arbeitskopie beschädigt.'); }
  return { key, envelope, work: validate(JSON.parse(new TextDecoder().decode(plain))) };
}
export type Vault<T = unknown> = { key: CryptoKey; envelope: Envelope; work: T };
export async function revise<T = unknown>(vault: Vault<T>, work: T, validate: (value: unknown) => T): Promise<Vault<T>> {
  const envelope = await seal(work, vault.key, { ...vault.envelope, generation: vault.envelope.generation + 1 }, validate);
  return { key: vault.key, envelope, work };
}
