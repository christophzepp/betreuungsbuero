import { observeCase } from './case-events.ts';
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
    const stop = observeCase(caseId, setChanged, setUnavailable, setDenied);
    const submit = (event: Event) => { if (!event.defaultPrevented) stop(); };
    const leaving = () => { stop(); setUnavailable(true); };
    window.addEventListener('beforeunload', leaving); window.addEventListener('pagehide', leaving);
    document.addEventListener('submit', submit);
    return () => {
      stop(); window.removeEventListener('beforeunload', leaving); window.removeEventListener('pagehide', leaving);
      document.removeEventListener('submit', submit); window.removeEventListener('pageshow', pageshow);
    };
  }, [caseId, resume]);
  return <>{changed && <aside aria-live="polite" aria-label="Änderungshinweise">Der Serverstand hat sich geändert. Ihr Entwurf bleibt erhalten. <a href={typeof window === 'undefined' ? '' : window.location.pathname} target="_blank" rel="noreferrer">Aktuellen Stand in neuem Tab prüfen</a></aside>}
    {denied && <aside aria-live="polite" aria-label="Zugriffshinweis">{denied === 'access' ? 'Der Fallzugriff wurde entzogen.' : 'Die Sitzung ist abgelaufen.'} Ihre bereits eingegebenen Werte bleiben hier. <a href="/" target="_blank" rel="noreferrer">Anmeldung und Berechtigung in neuem Tab prüfen</a>.</aside>}
    {unavailable && <aside aria-live="polite" aria-label="Verbindungsstatus">Änderungshinweise sind unterbrochen. Beim Speichern wird die Ausgangsversion weiterhin geprüft.</aside>}{children}</>;
}

// The overview remains readable with the independent script disabled.
export function HtmlCase({ caseId, children }: { caseId: string | null; children: ReactNode }) {
  if (!caseId) return children;
  return <>
    <nav className="case-switches" aria-label="Fall wechseln">
      <a href="/start">Zur Fallliste</a>
      <a href="/arbeitsfaelle">Geöffnete Arbeitsfälle</a>
      <a href={`/arbeitsfaelle?fall=${caseId}`}>Diesen Arbeitsfall merken</a>
    </nav>
    <div data-case-change={caseId}><aside hidden aria-live="polite" aria-label="Änderungshinweise">
      Der Serverstand hat sich geändert. Ihr Entwurf bleibt erhalten. <a href="" target="_blank" rel="noreferrer">Aktuellen Stand in neuem Tab prüfen</a>
    </aside>
    <aside hidden aria-live="polite" aria-label="Zugriffshinweis">
      <span hidden>Der Fallzugriff wurde entzogen.</span><span hidden>Die Sitzung ist abgelaufen.</span> Ihre bereits eingegebenen Werte bleiben hier. <a href="/" target="_blank" rel="noreferrer">Anmeldung und Berechtigung in neuem Tab prüfen</a>.
    </aside>
    <aside aria-live="polite" aria-label="Verbindungsstatus">
      Keine laufenden Änderungshinweise. Bitte die Fallübersicht bei Bedarf neu laden.
    </aside></div>
    {children}
  </>;
}
