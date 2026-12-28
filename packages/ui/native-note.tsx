// Keep native form controls outside React's textarea initialization: it can reset
// a pre-hydration selection even when the value has not changed. React owns the
// wrapper; the browser owns the control until this keyed server form is replaced.
function escaped(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}
export function NativeNote({ draftKey, initialNote, readOnly, id = 'note', name = 'note' }: { draftKey: string; initialNote: string; readOnly: boolean; id?: string; name?: string }) {
  // Every variable is escaped in its HTML context. Never accept caller-supplied markup.
  // HTML removes the first LF in a textarea; duplicate it to preserve the actual value.
  const text = (initialNote.startsWith('\n') ? '\n' : '') + escaped(initialNote);
  const html = `<textarea id="${escaped(id)}" name="${escaped(name)}" data-draft-key="${escaped(draftKey)}" maxlength="8000" rows="8"${readOnly ? ' readonly' : ''}>${text}</textarea>`;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
