import { fields, type Field } from './dictionary.ts';
import { parseJson } from './json.ts';
import { validDay } from './values.ts';
// Read-only migration inspection. The exact source string is the archive, never reserialized/defaulted.
export function inspectLegacy(raw: string, scope: Field['scope']) {
  const issues: { path: string; code: string }[] = [];
  const issue = (path: string, code: string) => issues.push({ path, code });
  let value: unknown;
  try { value = parseJson(raw); }
  catch { issue('', 'INVALID_OR_AMBIGUOUS_JSON'); return { raw, issues, migrationApproved: false }; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) issue('', 'INVALID_ROOT');
  else {
    const known = fields.filter(f => f.scope === scope);
    function visit(value: unknown, path: string, depth: number) {
      const field = known.find(f => f.path === path);
      if (field) {
        if (field.rule.startsWith('legacy-date') && value !== '' && !validDay(value)) issue(path, 'UNRESOLVED_DATE');
        return;
      }
      if (!known.some(f => f.path.startsWith(path ? path + '.' : ''))) { issue(path, 'UNKNOWN_FIELD'); return; }
      if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 32) { issue(path, 'UNRESOLVED_CONTAINER'); return; }
      for (const [key, child] of Object.entries(value)) visit(child, path ? `${path}.${key}` : key, depth + 1);
    }
    visit(value, '', 0);
  }
  return { raw, issues, migrationApproved: false, requiresReview: issues.length > 0 };
}
