// Shared by the read-only HTML overview and the hydrated case pages.
export function observeCase(caseId: string, setChanged: (value: boolean) => void,
  setUnavailable: (value: boolean) => void, setDenied: (kind: 'access' | 'session') => void) {
  const url = `/api/v2/cases/${encodeURIComponent(caseId)}/events`, abort = new AbortController(), source = new EventSource(url);
  const {signal} = abort;
  // Closed streams can still be retained by the transport. Drop all callbacks into the old case now.
  const listen = (name:string, handler:EventListener) => source.addEventListener(name, handler, {signal});
  const stop = () => { abort.abort(); source.close(); };
  const revoked = (kind: 'access' | 'session') => {
    if (signal.aborted) return;
    stop(); setDenied(kind); setUnavailable(true);
    if (kind === 'access') window.dispatchEvent(new Event('bb:access-revoked'));
    // Preserve already entered values; fresh requests and writes still enforce current permissions.
  };
  listen('open', () => setUnavailable(false));
  listen('changes', event => {
    if (signal.aborted) return;
    try { const page = JSON.parse((event as MessageEvent).data); if (page.events.length) setChanged(true); setUnavailable(false); }
    catch { setUnavailable(true); }
  });
  listen('reset', () => { stop(); setChanged(true); });
  listen('access-revoked', () => revoked('access'));
  listen('session-expired', () => revoked('session'));
  listen('unavailable', () => { stop(); setUnavailable(true); });
  listen('error', () => {
    if (signal.aborted) return;
    setUnavailable(true); void fetch(url, {signal}).then(async response => {
      if (signal.aborted) return;
      if (response.status === 401) { revoked('session'); return; }
      if ([403, 404].includes(response.status)) { revoked('access'); return; }
      // A transport failure can still be followed by an authorized JSON replay.
      if (response.ok) { const page = await response.json(); if (!signal.aborted && (page.reset === true || Array.isArray(page.events) && page.events.length)) setChanged(true); }
    }).catch(() => {});
  });
  return stop;
}
