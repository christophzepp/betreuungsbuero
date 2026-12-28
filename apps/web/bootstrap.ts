// Independent of route chunks/React. Owns only html[data-shell-*] and navigation guards;
// it never reads case fields into storage or changes form values.
const html = document.documentElement;
let hydrated = html.dataset.shellLoad === 'ready', submitting = false, revoked = false, checking = false;
let versionAbort: AbortController | undefined;
let versionTimer: ReturnType<typeof setTimeout> | undefined;
function stopVersion() { clearTimeout(versionTimer); versionAbort?.abort(); }
const dirty = new Set<HTMLFormElement>();
const meaningful = (field: Element): field is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement =>
  (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)
  && field.type !== 'hidden' && !field.disabled && !!field.name;
function changed(form: HTMLFormElement) {
  if (form.dataset.draftControlled === 'true') return form.dataset.draftDirty === 'true';
  if (form.dataset.unsaved === 'true') return true;
  return [...form.elements].filter(meaningful).some(field => {
    if (field instanceof HTMLSelectElement) return [...field.options].some(option => option.selected !== option.defaultSelected);
    if (field instanceof HTMLInputElement && ['checkbox', 'radio'].includes(field.type)) return field.checked !== field.defaultChecked;
    return field.value !== field.defaultValue;
  });
}
function track(event: Event) {
  const field = event.target;
  if (!(field instanceof Element) || !meaningful(field) || !field.form || field.form.method.toLowerCase() !== 'post') return;
  if (changed(field.form)) dirty.add(field.form); else dirty.delete(field.form);
}
function failure() { html.dataset.shellLoad = 'failed'; }
window.addEventListener('error', event => {
  const target = event.target;
  if (target instanceof HTMLScriptElement || target instanceof HTMLLinkElement) failure();
}, true);
window.addEventListener('unhandledrejection', failure);
window.addEventListener('bb:hydrated', () => { hydrated = true; if (html.dataset.shellLoad !== 'failed') html.dataset.shellLoad = 'ready'; });
window.addEventListener('bb:access-revoked', () => { revoked = true; });
function rescan() { for (const form of document.forms) { if (changed(form)) dirty.add(form); else dirty.delete(form); } }
window.addEventListener('bb:draft-state', rescan);
document.addEventListener('DOMContentLoaded', rescan);
document.addEventListener('input', track);
document.addEventListener('change', track);
document.addEventListener('reset', event => { if (event.target instanceof HTMLFormElement) dirty.delete(event.target); });
window.addEventListener('beforeunload', event => { html.dataset.shellDeparting = 'true'; stopVersion(); if (dirty.size && !submitting) { event.preventDefault(); event.returnValue = ''; } });
function pending() { html.dataset.shellDeparting = 'true'; stopVersion(); html.dataset.shellNavigation = 'pending'; setTimeout(() => { if (html.dataset.shellNavigation === 'pending') html.dataset.shellNavigation = 'slow'; }, 8000); }
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (!link || link.download || link.hasAttribute('download') || link.target && link.target !== '_self') return;
  const target = new URL(link.href);
  if (!['http:', 'https:'].includes(target.protocol) || target.pathname === location.pathname && target.search === location.search && target.hash) return;
  if (dirty.size && !confirm('Dieses Formular enthält ungespeicherte Eingaben. Seite wirklich verlassen und diese Eingaben verwerfen?')) { event.preventDefault(); return; }
  submitting = true; pending();
});
document.addEventListener('submit', event => {
  if (event.defaultPrevented) return;
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || form.target && form.target !== '_self') return;
  submitting = true; pending();
});
async function version() {
  if (checking || submitting || revoked || document.visibilityState === 'hidden') return;
  checking = true;
  const abort = new AbortController(); versionAbort = abort;
  const timer = setTimeout(() => abort.abort(), 5000);
  try {
    const response = await fetch('/ui-version', { cache: 'no-store', signal: abort.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Unavailable');
    const value = await response.json();
    if (typeof value.release !== 'string' || !['standard', 'basic'].includes(value.mode) || typeof value.legacyEditor !== 'boolean' || value.writeContract !== 1) throw new Error('Unconfirmed version');
    html.dataset.shellVersion = value.release === html.dataset.release && value.mode === html.dataset.presentation && String(value.legacyEditor) === html.dataset.legacyEditor ? 'current' : 'changed';
    html.dataset.shellConnection = 'ready';
  } catch { if (!submitting) html.dataset.shellConnection = 'failed'; }
  finally { clearTimeout(timer); checking = false; }
}
function scheduleVersion() { clearTimeout(versionTimer); versionTimer = setTimeout(() => { void version(); }, 250); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleVersion(); else stopVersion(); });
window.addEventListener('focus', scheduleVersion);
window.addEventListener('blur', stopVersion);
// A fresh SSR response already carries the current release; only a restored page needs checking.
window.addEventListener('pageshow', event => { if (event.persisted) { delete html.dataset.shellDeparting; scheduleVersion(); } submitting = false; delete html.dataset.shellNavigation; });
window.addEventListener('pagehide', () => { html.dataset.shellDeparting = 'true'; submitting = true; stopVersion(); });
// Do not wait for DOMContentLoaded: a pending module request can delay that event.
html.dataset.shellLoad ??= 'loading';
setTimeout(() => { if (!hydrated) failure(); }, 8000);
