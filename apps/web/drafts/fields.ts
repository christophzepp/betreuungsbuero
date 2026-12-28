import { values, type Target, type Values } from '@betreuungsbuero/offline/draft-state';
export function readFields(form: HTMLFormElement, target: Target): Values {
  const data = new FormData(form);
  return values(target.kind === 'health' ? { note: data.get('note') ?? '' } : { note: data.get('note') ?? '', freeDetail: data.get('freeDetail') ?? '',
    reportRelevant: data.has('reportRelevant'), topicCodes: data.getAll('topicCodes'), reportTargets: data.getAll('reportTargets') }, target.kind);
}
export function showFields(form: HTMLFormElement, value: Values) {
  for (const name of ['note', 'freeDetail'] as const) {
    const field = form.elements.namedItem(name);
    if (field instanceof HTMLTextAreaElement && value[name] !== undefined && field.value !== value[name]) field.value = value[name]!;
  }
  for (const name of ['topicCodes', 'reportTargets'] as const) {
    // Preserve historical values that were not part of the fresh server-rendered form.
    for (const code of value[name] ?? []) if (![...form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].some(f => f.value === code)) {
      const label = document.createElement('label'), input = document.createElement('input');
      input.type = 'checkbox'; input.name = name; input.value = code; label.append(input, document.createTextNode(` Wiederhergestellte Zuordnung: ${code}`)); form.append(label);
    }
  }
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) input.checked = input.name === 'reportRelevant' ? !!value.reportRelevant : (value[input.name as 'topicCodes' | 'reportTargets'] ?? []).includes(input.value);
}
