import { Fault } from './errors.ts';
export function parseJson(source: string): unknown {
  let at = 0;
  const invalid = () => new Fault(422, 'INVALID_JSON', 'Ungültiges JSON.');
  const space = () => { while (/[ \t\r\n]/.test(source[at] ?? '') && at < source.length) at++; };
  function string(): string {
    const start = at++;
    while (at < source.length) {
      const c = source[at++];
      if (c === '\\') { at++; continue; }
      if (c === '"') { try { return JSON.parse(source.slice(start, at)); } catch { throw invalid(); } }
    }
    throw invalid();
  }
  function value(depth: number): void {
    if (depth > 64) throw invalid();
    space(); const c = source[at];
    if (c === '"') { string(); return; }
    if (c === '{' || c === '[') {
      const end = c === '{' ? '}' : ']'; at++; space(); const keys = new Set<string>();
      if (source[at] === end) { at++; return; }
      for (;;) {
        space();
        if (c === '{') {
          if (source[at] !== '"') throw invalid();
          const key = string();
          if (keys.has(key)) throw new Fault(422, 'AMBIGUOUS_INPUT', 'Ein Feld wurde mehrfach angegeben.');
          keys.add(key); space(); if (source[at++] !== ':') throw invalid();
        }
        value(depth + 1); space(); const next = source[at++];
        if (next === end) return;
        if (next !== ',') throw invalid();
      }
    }
    const token = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(source.slice(at));
    if (!token) throw invalid(); at += token[0].length;
  }
  value(0); space(); if (at !== source.length) throw invalid();
  try { return JSON.parse(source); } catch { throw invalid(); }
}
