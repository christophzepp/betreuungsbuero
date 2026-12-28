import { maxRevision } from './values.ts';
// Deliberately small schema vocabulary; the same declarations validate inputs and describe OpenAPI.
export type Schema = Record<string, unknown>;
export type Contract<T> = { schema: Schema; parse(value: unknown): T };
export type Value<C> = C extends Contract<infer T> ? T : never;
function contract<T>(schema: Schema, parse: (value: unknown) => T): Contract<T> { return { schema, parse }; }
export function reject(): never { throw new Error('Contract value rejected'); }
export function text(options: { max?: number; pattern?: RegExp; format?: string; check?: (v: string) => boolean } = {}): Contract<string> {
  const { max, pattern, format, check } = options;
  return contract({ type: 'string', ...(max === undefined ? {} : { maxLength: max, 'x-maxUtf16Length': max }),
    ...(pattern ? { pattern: pattern.source } : {}), ...(format ? { format } : {}) }, value => {
    if (typeof value !== 'string' || max !== undefined && value.length > max || pattern && !pattern.test(value) || check && !check(value)) return reject();
    return value;
  });
}
export const boolean = contract<boolean>({ type: 'boolean' }, v => typeof v === 'boolean' ? v : reject());
export const revision = contract<number>({ type: 'integer', minimum: 1, maximum: maxRevision }, v => Number.isSafeInteger(v) && Number(v) >= 1 && Number(v) <= maxRevision ? v as number : reject());
export function literal<const T extends string | number>(value: T): Contract<T> { return contract({ const: value, type: typeof value }, v => v === value ? value : reject()); }
export function choice<const T extends string>(values: readonly T[]): Contract<T> {
  return contract({ type: 'string', enum: [...values] }, v => typeof v === 'string' && values.includes(v as T) ? v as T : reject());
}
export function array<T>(item: Contract<T>, maxItems: number, uniqueItems = false): Contract<T[]> {
  return contract({ type: 'array', items: item.schema, maxItems, ...(uniqueItems ? { uniqueItems: true } : {}) }, v => {
    if (!Array.isArray(v) || v.length > maxItems) return reject();
    const parsed = Array.from(v, value => item.parse(value));
    if (uniqueItems && new Set(parsed.map(value => JSON.stringify(value))).size !== parsed.length) return reject();
    return parsed;
  });
}
export function object<const S extends Record<string, Contract<unknown>>>(shape: S): Contract<{ -readonly [K in keyof S]: Value<S[K]> }> {
  const keys = Object.keys(shape);
  return contract({ type: 'object', additionalProperties: false, required: keys, properties: Object.fromEntries(keys.map(k => [k, shape[k].schema])) }, value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return reject();
    const v = value as Record<string, unknown>;
    if (Object.keys(v).length !== keys.length || keys.some(k => !Object.hasOwn(v, k))) return reject();
    return Object.fromEntries(keys.map(k => [k, shape[k].parse(v[k])])) as { -readonly [K in keyof S]: Value<S[K]> };
  });
}
export function refine<T>(input: Contract<T>, annotation: Schema, accepts: (v: T) => boolean): Contract<T> {
  return contract({ ...input.schema, ...annotation }, v => { const parsed = input.parse(v); return accepts(parsed) ? parsed : reject(); });
}
