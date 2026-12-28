import { useEffect, useState, type ReactNode } from 'react';
// Only invalidation metadata enters this connection; it never replaces a pending form draft.
export function LiveCase({ caseId, children }: { caseId: string | null; children: ReactNode }) {
  const [changed, setChanged] = useState(false), [unavailable, setUnavailable] = useState(false);
  const [denied, setDenied] = useState<'access' | 'session' | null>(null), [resume, setResume] = useState(0);
  useEffect(() => {
    setChanged(false); setUnavailable(false); setDenied(null); if (!caseId) return;
    const pageshow = (event: PageTransitionEvent) => { if (event.persisted) setResume(value => value + 1); };
    window.addEventListener('pageshow', pageshow);
    // The independent shell observes leaving even if this effect hydrates afterwards.
    if (document.documentElement.dataset.shellDeparting === 'true') return () => window.removeEventListener('pageshow', pageshow);
    const url = `/api/v2/cases/${encodeURIComponent(caseId)}/events`, abort = new AbortController(), source = new EventSource(url);
    const stop = () => { abort.abort(); source.close(); };
    const revoked = (kind: 'access' | 'session') => {
      if (abort.signal.aborted) return;
      stop(); setDenied(kind); setUnavailable(true);
      if (kind === 'access') window.dispatchEvent(new Event('bb:access-revoked'));
      // Preserve already entered values; fresh requests and writes still enforce current permissions.
    };
    const submit = (event: Event) => { if (!event.defaultPrevented) stop(); };
    const leaving = () => { stop(); setUnavailable(true); };
    window.addEventListener('beforeunload', leaving); window.addEventListener('pagehide', leaving);
    document.addEventListener('submit', submit);
    source.addEventListener('changes', event => {
      if (abort.signal.aborted) return;
      try { const page = JSON.parse((event as MessageEvent).data); if (page.events.length) setChanged(true); setUnavailable(false); }
      catch { setUnavailable(true); }
    });
    source.addEventListener('reset', () => { if (!abort.signal.aborted) { setChanged(true); source.close(); } });
    source.addEventListener('access-revoked', () => revoked('access'));
    source.addEventListener('session-expired', () => revoked('session'));
    source.addEventListener('unavailable', () => { if (!abort.signal.aborted) { setUnavailable(true); source.close(); } });
    source.onerror = () => {
      if (abort.signal.aborted) return;
      setUnavailable(true); void fetch(url, { signal: abort.signal }).then(async response => {
        if (abort.signal.aborted) return;
        if (response.status === 401) { revoked('session'); return; }
        if ([403, 404].includes(response.status)) { revoked('access'); return; }
        // A transport failure can still be followed by an authorized JSON replay.
        if (response.ok) { const page = await response.json(); if (!abort.signal.aborted && (page.reset === true || Array.isArray(page.events) && page.events.length)) setChanged(true); }
      }).catch(() => {});
    };
    return () => {
      stop(); window.removeEventListener('beforeunload', leaving); window.removeEventListener('pagehide', leaving);
      document.removeEventListener('submit', submit); window.removeEventListener('pageshow', pageshow);
    };
  }, [caseId, resume]);
  return <>{changed && <aside aria-live="polite" aria-label="Änderungshinweise">Der Serverstand hat sich geändert. Ihr Entwurf bleibt erhalten. <a href={typeof window === 'undefined' ? '' : window.location.pathname} target="_blank" rel="noreferrer">Aktuellen Stand in neuem Tab prüfen</a></aside>}
    {denied && <aside aria-live="polite" aria-label="Zugriffshinweis">{denied === 'access' ? 'Der Fallzugriff wurde entzogen.' : 'Die Sitzung ist abgelaufen.'} Ihre bereits eingegebenen Werte bleiben hier. <a href="/" target="_blank" rel="noreferrer">Anmeldung und Berechtigung in neuem Tab prüfen</a>.</aside>}
    {unavailable && <aside aria-live="polite" aria-label="Verbindungsstatus">Änderungshinweise sind unterbrochen. Beim Speichern wird die Ausgangsversion weiterhin geprüft.</aside>}{children}</>;
}
