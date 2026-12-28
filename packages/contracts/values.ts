export const maxRevision = 2147483647; // PostgreSQL integer; exhaustion fails closed instead of wrapping.
// Version 1 transport values. Existing legacy spellings are never coerced here.
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value.slice(0, 4) !== '0000'
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function validInstant(value: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && validDay(value.slice(0, 10))
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
export function validZone(value: string) {
  if (!/^[A-Za-z][A-Za-z0-9_+\/-]*$/.test(value)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}
export function formRevision(value: string): number | null {
  if (value === '') return null;
  return /^[1-9]\d*$(?![\s\S])/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) <= maxRevision ? Number(value) : NaN;
}
